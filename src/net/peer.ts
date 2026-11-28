/* The direct link between two players' browsers (WebRTC through PeerJS). A free public PeerJS server only helps
   the two find each other with the room code; after that, the game's messages go straight between them.
   PeerJS is loaded only when someone opens a room, so solo play never downloads it. */
import type { CoopMessage, Link } from "./coop";

/** Letters that can't be mistaken for each other when read out loud or typed on a phone. */
const CODE_LETTERS = "ACDEFHJKLMNPRTUVWXY";
const CODE_LENGTH = 4;
/** Room codes live in one shared namespace on the PeerJS server: a prefix keeps ours apart from other apps. */
const PREFIX = "tac-tics-room-";

export function newRoomCode(random = Math.random): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]).join("");
}

/** What a player typed, cleaned up: upper case, no spaces; null when it can't be a code. */
export function readRoomCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[^A-Z]/g, "");
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : null;
}

export type RoomStatus = "opening" | "waiting" | "connected" | "closed" | "taken" | "notFound" | "failed";

export interface Room {
  code: string;
  close(): void;
}

type DataConnection = { on(ev: string, fn: (x?: unknown) => void): void; send(x: unknown): void; close(): void; open: boolean };
type PeerLike = { on(ev: string, fn: (x?: any) => void): void; connect(id: string, o?: object): DataConnection; destroy(): void };

function wrap(conn: DataConnection, status: (s: RoomStatus) => void): Link {
  const queue: CoopMessage[] = [];
  let fn: ((m: CoopMessage) => void) | null = null;
  conn.on("data", (d) => { const m = d as CoopMessage; if (fn) fn(m); else queue.push(m); });
  conn.on("close", () => status("closed"));
  return {
    send: (m) => { if (conn.open) conn.send(m); },
    onMessage: (f) => { fn = f; while (queue.length) f(queue.shift()!); },
    close: () => conn.close(),
  };
}

async function makePeer(id?: string): Promise<PeerLike> {
  const { Peer } = await import("peerjs");
  return (id ? new Peer(id) : new Peer()) as unknown as PeerLike;
}

/** Opens a room and waits for one friend. `joined` gets the link when they arrive (again if they reconnect). */
export async function hostRoom(joined: (link: Link) => void, status: (s: RoomStatus) => void, tries = 3): Promise<Room> {
  status("opening");
  const code = newRoomCode();
  const peer = await makePeer(PREFIX + code);
  let current: DataConnection | null = null;
  return new Promise((ok) => {
    peer.on("open", () => { status("waiting"); ok({ code, close: () => peer.destroy() }); });
    peer.on("connection", (conn: DataConnection) => {
      current?.close();
      current = conn;
      conn.on("open", () => { status("connected"); joined(wrap(conn, status)); });
    });
    peer.on("error", (e: { type?: string }) => {
      // Someone else has this code: pick another.
      if (e?.type === "unavailable-id" && tries > 1) { peer.destroy(); hostRoom(joined, status, tries - 1).then(ok); return; }
      status(e?.type === "unavailable-id" ? "taken" : "failed");
    });
  });
}

/** Joins a friend's room by its code. */
export async function joinRoom(code: string, status: (s: RoomStatus) => void): Promise<{ link: Link; room: Room }> {
  status("opening");
  const peer = await makePeer();
  return new Promise((ok, fail) => {
    peer.on("error", (e: { type?: string }) => { status(e?.type === "peer-unavailable" ? "notFound" : "failed"); fail(e); });
    peer.on("open", () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on("open", () => { status("connected"); ok({ link: wrap(conn, status), room: { code, close: () => peer.destroy() } }); });
    });
  });
}

/* For testing on one machine without the PeerJS server: with `?coop=local` in the address, two tabs of the same
   browser talk over a BroadcastChannel instead. */
export const localRooms = () => typeof location !== "undefined" && new URLSearchParams(location.search).get("coop") === "local";

function channelLink(code: string, me: "host" | "guest"): Link & { opened: Promise<void> } {
  const ch = new BroadcastChannel(PREFIX + code);
  let fn: ((m: CoopMessage) => void) | null = null;
  const queue: CoopMessage[] = [];
  let ready: () => void = () => {};
  const opened = new Promise<void>((ok) => { ready = ok; });
  ch.onmessage = (e) => {
    const d = e.data as { from: string; knock?: boolean; msg?: CoopMessage };
    if (d.from === me) return;
    if (d.knock) { if (me === "host") ch.postMessage({ from: me, knock: true }); ready(); return; }
    if (fn) fn(d.msg!); else queue.push(d.msg!);
  };
  if (me === "guest") ch.postMessage({ from: me, knock: true });
  return {
    opened,
    send: (msg) => ch.postMessage({ from: me, msg }),
    onMessage: (f) => { fn = f; while (queue.length) f(queue.shift()!); },
    close: () => ch.close(),
  };
}

export async function hostLocalRoom(joined: (link: Link) => void, status: (s: RoomStatus) => void): Promise<Room> {
  const code = newRoomCode();
  const link = channelLink(code, "host");
  status("waiting");
  link.opened.then(() => { status("connected"); joined(link); });
  return { code, close: () => link.close() };
}

export async function joinLocalRoom(code: string, status: (s: RoomStatus) => void): Promise<{ link: Link; room: Room }> {
  status("opening");
  const link = channelLink(code, "guest");
  await link.opened;
  status("connected");
  return { link, room: { code, close: () => link.close() } };
}
