/* Co-op battles, whatever carries the messages (a direct browser link, a relay, a test loopback).

   The host owns the truth. Both sides keep the same setup and command list, and the rules are deterministic, so
   sending commands is enough: nobody sends whole states. The guest asks for a command, the host checks it (is it
   the guest's unit, do the rules allow it), adds it to the list and tells both sides. Foe turns are planned only
   by the host, then sent like any other command. Every commit carries a fingerprint of the state after it, so a
   guest that drifted apart notices at once and asks for the whole list again. */
import type { Pos } from "../engine/grid";
import { activeUnit, applyCommand, type BattleSetup, type BattleState, type Command, createBattle } from "../engine/state";

export type Side = "host" | "guest";

/** Bump when the messages or the rules change in a way two builds can't share. */
export const COOP_VERSION = 1;

export type CoopMessage =
  /** First words of the guest. */
  | { m: "hello"; version: number; name: string; player?: string }
  /** The host's answer: the whole fight so far and who plays which hero. No setup: there is no fight right now. */
  | { m: "sync"; version: number; setup: BattleSetup | null; commands: Command[]; owners: Record<string, Side>; name: string }
  /** The run around the fights (route, party, purse), sent whenever it changes outside a fight. The guest shows it. */
  | { m: "run"; run: unknown }
  /** The guest wants to play this. */
  | { m: "ask"; id: number; cmd: Command }
  /** Command number `seq` (its index in the list) is now part of the fight. `ask` names the guest's request. */
  | { m: "commit"; seq: number; cmd: Command; print: number; ask?: number }
  /** The host turned down a guest's request. */
  | { m: "refuse"; id: number; error: string }
  /** The list is cut back to `length` commands (Undo of moves in the current turn). */
  | { m: "rewind"; length: number; print: number }
  /** The guest's copy is out of step; the host answers with "sync". */
  | { m: "resync" }
  /** Host: the party is being placed before a fight; `zone` is where heroes may stand. */
  | { m: "placing"; setup: BattleSetup; owners: Record<string, Side>; zone: Pos[] }
  /** Guest: move one of my heroes to `to` while placing. */
  | { m: "place"; unit: string; to: Pos }
  /** Leaving. `reason` "locked": the host's run is a co-op run with someone else. */
  | { m: "bye"; reason?: "locked" | "version" };

/** What carries messages. The transport only has to deliver them in order, like a reliable data channel. */
export interface Link {
  send(msg: CoopMessage): void;
  onMessage(fn: (msg: CoopMessage) => void): void;
  close(): void;
}

/** Two links joined to each other, for tests and for playing both sides on one device. */
export function loopback(): [Link, Link] {
  const make = () => {
    let fn: ((msg: CoopMessage) => void) | null = null;
    const queue: CoopMessage[] = [];
    return {
      deliver(msg: CoopMessage) { if (fn) fn(structuredClone(msg)); else queue.push(structuredClone(msg)); },
      listen(f: (msg: CoopMessage) => void) { fn = f; while (queue.length) f(queue.shift()!); },
    };
  };
  const a = make(), b = make();
  let open = true;
  return [
    { send: (msg) => open && b.deliver(msg), onMessage: (f) => a.listen(f), close: () => { open = false; } },
    { send: (msg) => open && a.deliver(msg), onMessage: (f) => b.listen(f), close: () => { open = false; } },
  ];
}

/** A small, stable fingerprint of a battle state (FNV-1a over its JSON). Same state, same number, on any device. */
export function fingerprint(s: BattleState): number {
  const text = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Splits the party between the two players: the host keeps the first hero (the leader), then they alternate. */
export function splitParty(heroIds: string[]): Record<string, Side> {
  return Object.fromEntries(heroIds.map((id, i) => [id, i % 2 === 0 ? "host" : "guest"]));
}

/** The unit a command acts for. */
export const actorOf = (cmd: Command) => cmd.unit;

/** Who may send this command now: the owner of the active hero, or the host for foes and after-battle choices. */
export function whoPlays(s: BattleState, cmd: Command, owners: Record<string, Side>): Side {
  if (cmd.t === "settle" || s.winner) return "host";
  const u = activeUnit(s);
  if (u.team === "foes") return "host";
  return owners[u.id] ?? "host";
}

export interface CoopEvents {
  /** A command became part of the fight (the screen animates it). */
  applied?(cmd: Command, state: BattleState, by: Side): void;
  /** The host turned down one of this player's commands. */
  refused?(cmd: Command, error: string): void;
  /** The whole fight was (re)loaded: after joining, a rewind or a resync. */
  reset?(state: BattleState): void;
  /** The guest's copy drifted from the host's (a bug worth reporting); it has asked for a resync. */
  drift?(): void;
  /** The other player arrived or left. */
  peer?(name: string | null): void;
  /** Host only: may this player join? (A co-op run continues only with its own friend.) */
  accept?(player: string | null): boolean;
  /** Guest only: the host turned this player away. */
  turnedAway?(reason: "locked" | "version"): void;
  /** Guest only: the host's run changed (between fights). */
  run?(run: unknown): void;
  /** Guest only: the fight is over and the host is back on the road. */
  ended?(): void;
  /** Guest only: the host is placing the party (again after each move). */
  placing?(setup: BattleSetup, zone: Pos[]): void;
  /** Host only: the guest wants one of their heroes somewhere else while placing. */
  placeAsk?(unit: string, to: Pos): void;
}

/** One player's side of a co-op battle. */
export class CoopBattle {
  setup: BattleSetup | null;
  /** True while a fight is on. */
  get fighting() { return !!this.state; }
  commands: Command[] = [];
  owners: Record<string, Side>;
  state: BattleState | null;
  peerName: string | null = null;
  /** Host: the guest's player id, from their hello. */
  peerPlayer: string | null = null;
  private asks = new Map<number, Command>();
  private nextAsk = 1;
  /** Host: the last run snapshot, so a guest who joins late sees it at once. */
  private lastRun: unknown = null;
  /** Host: the placing in progress, if any. */
  private place: { setup: BattleSetup; zone: Pos[] } | null = null;

  constructor(readonly side: Side, private link: Link, readonly name: string, private on: CoopEvents = {},
    host?: { setup?: BattleSetup; commands?: Command[]; owners?: Record<string, Side> }, readonly player?: string) {
    this.setup = host?.setup ?? null;
    this.owners = host?.owners ?? {};
    this.state = null;
    if (host?.setup) this.load(host.setup, host.commands ?? []);
    link.onMessage((msg) => this.receive(msg));
    if (side === "guest") link.send({ m: "hello", version: COOP_VERSION, name, player });
  }

  /** It's this player's turn to give orders. While no guest is connected the host plays the whole party, so a
      dropped link never leaves a fight stuck. */
  myTurn(): boolean {
    const s = this.state;
    if (!s || s.winner) return false;
    const u = activeUnit(s);
    return u.team === "heroes" && (this.hostAlone() || (this.owners[u.id] ?? "host") === this.side);
  }

  private hostAlone() { return this.side === "host" && !this.peerName; }

  /** Plays a command. The host applies it at once; the guest asks the host and waits for the commit. */
  play(cmd: Command): { ok: true } | { ok: false; error: string } {
    const s = this.state;
    if (!s) return { ok: false, error: "not connected" };
    if (whoPlays(s, cmd, this.owners) !== this.side && !this.hostAlone()) return { ok: false, error: "not your unit" };
    if (this.side === "host") return this.commit(cmd, "host");
    const r = applyCommand(s, cmd);  // check locally first, so an obvious mistake doesn't wait for the network
    if (!r.ok) return r;
    const id = this.nextAsk++;
    this.asks.set(id, cmd);
    this.link.send({ m: "ask", id, cmd });
    return { ok: true };
  }

  /** Host only: the party is being placed. The guest sees each change and may move their own heroes. */
  placing(setup: BattleSetup, owners: Record<string, Side>, zone: Pos[]) {
    if (this.side !== "host") return;
    this.owners = owners; this.place = { setup, zone };
    if (this.peerName) this.link.send({ m: "placing", setup, owners, zone });
  }

  /** Guest only: asks the host to move one of the guest's heroes while placing. */
  askPlace(unit: string, to: Pos) {
    if (this.side === "guest" && this.owners[unit] === "guest") this.link.send({ m: "place", unit, to });
  }

  /** Host only: a fight begins (or is reloaded). The guest gets all of it. */
  begin(setup: BattleSetup, commands: Command[], owners: Record<string, Side>) {
    if (this.side !== "host") return;
    this.owners = owners; this.place = null;
    this.load(setup, commands);
    if (this.peerName) this.sync();
  }

  /** Host only: the fight is over (the party left the arena). */
  end() {
    if (this.side !== "host" || !this.setup) return;
    this.setup = null; this.state = null; this.commands = []; this.place = null;
    if (this.peerName) this.sync();
  }

  /** Host only: the run changed between fights. */
  shareRun(run: unknown) {
    if (this.side !== "host") return;
    this.lastRun = run;
    if (this.peerName && !this.setup) this.link.send({ m: "run", run });
  }

  /** Host only: cut the fight back to `length` commands (Undo). */
  rewind(length: number) {
    if (this.side !== "host" || !this.setup) return;
    this.load(this.setup, this.commands.slice(0, length));
    this.link.send({ m: "rewind", length, print: fingerprint(this.state!) });
    this.on.reset?.(this.state!);
  }

  leave() { this.link.send({ m: "bye" }); this.link.close(); }

  private load(setup: BattleSetup, commands: Command[]) {
    let s = createBattle(setup);
    for (const cmd of commands) {
      const r = applyCommand(s, cmd);
      if (!r.ok) throw new Error(`co-op list broken: ${r.error}`);
      s = r.state;
    }
    this.setup = setup; this.commands = [...commands]; this.state = s;
  }

  private commit(cmd: Command, by: Side, ask?: number): { ok: true } | { ok: false; error: string } {
    const r = applyCommand(this.state!, cmd);
    if (!r.ok) return r;
    this.state = r.state;
    this.commands.push(cmd);
    this.link.send({ m: "commit", seq: this.commands.length - 1, cmd, print: fingerprint(r.state), ask });
    this.on.applied?.(cmd, r.state, by);
    return { ok: true };
  }

  private sync() {
    if (this.lastRun !== null) this.link.send({ m: "run", run: this.lastRun });
    this.link.send({ m: "sync", version: COOP_VERSION, setup: this.setup, commands: this.commands, owners: this.owners, name: this.name });
    if (this.place && !this.setup) this.link.send({ m: "placing", setup: this.place.setup, owners: this.owners, zone: this.place.zone });
  }

  private receive(msg: CoopMessage) {
    if (msg.m === "bye") {
      if (this.side === "guest" && msg.reason) this.on.turnedAway?.(msg.reason);
      this.peerName = null; this.peerPlayer = null; this.on.peer?.(null); return;
    }
    if (this.side === "host") {
      if (msg.m === "hello") {
        if (msg.version !== COOP_VERSION) { this.link.send({ m: "bye", reason: "version" }); return; }
        if (this.on.accept && !this.on.accept(msg.player ?? null)) { this.link.send({ m: "bye", reason: "locked" }); return; }
        this.peerName = msg.name; this.peerPlayer = msg.player ?? null; this.on.peer?.(msg.name); this.sync();
      } else if (msg.m === "resync") this.sync();
      else if (msg.m === "place") { if (this.place && this.owners[msg.unit] === "guest") this.on.placeAsk?.(msg.unit, msg.to); }
      else if (msg.m === "ask") {
        if (!this.state) { this.link.send({ m: "refuse", id: msg.id, error: "no fight" }); return; }
        const error = whoPlays(this.state!, msg.cmd, this.owners) !== "guest" ? "not your unit" : null;
        const r = error ? { ok: false as const, error } : this.commit(msg.cmd, "guest", msg.id);
        if (!r.ok) this.link.send({ m: "refuse", id: msg.id, error: r.error });
      }
      return;
    }
    // Guest.
    if (msg.m === "run") this.on.run?.(msg.run);
    else if (msg.m === "placing") { this.owners = msg.owners; this.on.placing?.(msg.setup, msg.zone); }
    else if (msg.m === "sync") {
      const first = this.peerName === null;
      this.owners = msg.owners; this.peerName = msg.name; this.asks.clear();
      if (first) this.on.peer?.(msg.name);
      if (!msg.setup) {
        const had = !!this.setup;
        this.setup = null; this.state = null; this.commands = [];
        if (had) this.on.ended?.();
        return;
      }
      this.load(msg.setup, msg.commands);
      this.on.reset?.(this.state!);
    } else if (msg.m === "commit") {
      if (!this.state || msg.seq !== this.commands.length) { this.link.send({ m: "resync" }); return; }
      const r = applyCommand(this.state, msg.cmd);
      if (msg.ask !== undefined) this.asks.delete(msg.ask);
      if (!r.ok || fingerprint(r.state) !== msg.print) { this.on.drift?.(); this.link.send({ m: "resync" }); return; }
      this.state = r.state; this.commands.push(msg.cmd);
      this.on.applied?.(msg.cmd, r.state, msg.ask !== undefined ? "guest" : "host");
    } else if (msg.m === "refuse") {
      const cmd = this.asks.get(msg.id);
      this.asks.delete(msg.id);
      if (cmd) this.on.refused?.(cmd, msg.error);
    } else if (msg.m === "rewind") {
      if (!this.setup) return;
      this.load(this.setup, this.commands.slice(0, msg.length));
      if (fingerprint(this.state!) !== msg.print) { this.on.drift?.(); this.link.send({ m: "resync" }); return; }
      this.on.reset?.(this.state!);
    }
  }
}
