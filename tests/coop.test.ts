/* Co-op battles over a link: the host checks and commits, the guest follows, both stay identical. */
import { describe, expect, it } from "vitest";
import { parseMap } from "../src/engine/grid";
import { planTurn } from "../src/engine/ai";
import { activeUnit, type BattleSetup, type Command, type UnitSpec } from "../src/engine/state";
import { CoopBattle, type CoopMessage, fingerprint, type Link, loopback, splitParty } from "../src/net/coop";

const unit = (o: Partial<UnitSpec> & Pick<UnitSpec, "id" | "team" | "pos">): UnitSpec => ({
  name: o.id, element: "neutral", look: "lumo", hp: 40, ap: 6, mp: 3, speed: 50, jump: 1, str: 0, mag: 10, agi: 10, res: {}, abilities: ["ray"], ...o,
});
const setup = (): BattleSetup => ({ seed: "coop", map: parseMap("coop", ["g0 g0 g0 g0 g0 g0", "g0 g0 g0 g0 g0 g0", "g0 g0 g0 g0 g0 g0", "g0 g0 g0 g0 g0 g0"]), units: [
  unit({ id: "a", team: "heroes", pos: { x: 0, y: 0 }, speed: 90 }),
  unit({ id: "b", team: "heroes", pos: { x: 0, y: 2 }, speed: 80 }),
  unit({ id: "foe", team: "foes", pos: { x: 5, y: 3 }, speed: 10 }),
] });

function pair() {
  const [h, g] = loopback();
  const log = { host: [] as string[], guest: [] as string[], refused: [] as string[], drift: 0 };
  const host = new CoopBattle("host", h, "Host", { applied: (c, _s, by) => log.host.push(`${by}:${c.t}`) },
    { setup: setup(), owners: splitParty(["a", "b"]) });
  const guest = new CoopBattle("guest", g, "Guest", {
    applied: (c, _s, by) => log.guest.push(`${by}:${c.t}`), refused: (_c, e) => log.refused.push(e), drift: () => log.drift++,
  });
  return { host, guest, log };
}
const end = (unit: string): Command => ({ t: "endTurn", unit });

describe("co-op", () => {
  it("the guest joins and gets the fight so far and its heroes", () => {
    const { host, guest } = pair();
    expect(guest.peerName).toBe("Host");
    expect(host.peerName).toBe("Guest");
    expect(guest.owners).toEqual({ a: "host", b: "guest" });
    expect(fingerprint(guest.state!)).toBe(fingerprint(host.state!));
  });

  it("each player orders only their own heroes, in turn", () => {
    const { host, guest, log } = pair();
    expect(activeUnit(host.state!).id).toBe("a");
    expect(host.myTurn()).toBe(true);
    expect(guest.myTurn()).toBe(false);
    expect(guest.play(end("a"))).toEqual({ ok: false, error: "not your unit" });
    expect(host.play({ t: "move", unit: "a", to: { x: 1, y: 0 } }).ok).toBe(true);
    expect(host.play(end("a")).ok).toBe(true);
    expect(guest.myTurn()).toBe(true);
    expect(host.play(end("b")).ok).toBe(false);
    expect(guest.play({ t: "move", unit: "b", to: { x: 1, y: 2 } }).ok).toBe(true);
    expect(guest.play(end("b")).ok).toBe(true);
    expect(log.host).toEqual(["host:move", "host:endTurn", "guest:move", "guest:endTurn"]);
    expect(log.guest).toEqual(log.host);
    expect(fingerprint(guest.state!)).toBe(fingerprint(host.state!));
  });

  it("foes are played by the host and reach the guest like any command", () => {
    const { host, guest } = pair();
    while (activeUnit(host.state!).team === "heroes") {
      const id = activeUnit(host.state!).id;
      expect((id === "a" ? host : guest).play(end(id)).ok).toBe(true);
    }
    for (const c of planTurn(host.state!)) host.play(c);
    expect(guest.commands).toEqual(host.commands);
    expect(fingerprint(guest.state!)).toBe(fingerprint(host.state!));
  });

  it("the host refuses a forged request for its own hero", () => {
    const [h, g] = loopback();
    new CoopBattle("host", h, "Host", {}, { setup: setup(), owners: splitParty(["a", "b"]) });
    const got: CoopMessage[] = [];
    g.onMessage((m) => got.push(m));
    g.send({ m: "hello", version: 1, name: "Cheat" });
    g.send({ m: "ask", id: 7, cmd: end("a") });
    expect(got.at(-1)).toEqual({ m: "refuse", id: 7, error: "not your unit" });
  });

  it("an undo on the host rewinds the guest too", () => {
    const { host, guest } = pair();
    host.play({ t: "move", unit: "a", to: { x: 2, y: 0 } });
    host.rewind(0);
    expect(guest.commands).toEqual([]);
    expect(guest.state!.units.find((u) => u.id === "a")!.pos).toEqual({ x: 0, y: 0 });
  });

  it("a guest that missed a commit asks again and catches up", () => {
    const [h, g] = loopback();
    let drop = true;
    const lossy: Link = { send: (m) => { if (drop && m.m === "commit") { drop = false; return; } h.send(m); }, onMessage: h.onMessage, close: h.close };
    const host = new CoopBattle("host", lossy, "Host", {}, { setup: setup(), owners: splitParty(["a", "b"]) });
    const guest = new CoopBattle("guest", g, "Guest");
    host.play({ t: "move", unit: "a", to: { x: 1, y: 0 } }); // lost
    host.play(end("a"));                                    // out of order: the guest resyncs
    expect(guest.commands).toEqual(host.commands);
    expect(guest.myTurn()).toBe(true);
  });

  it("a different build is turned away", () => {
    const [h, g] = loopback();
    const host = new CoopBattle("host", h, "Host", {}, { setup: setup(), owners: {} });
    const got: CoopMessage[] = [];
    g.onMessage((m) => got.push(m));
    g.send({ m: "hello", version: 999, name: "Old" });
    expect(got).toEqual([{ m: "bye", reason: "version" }]);
    expect(host.peerName).toBeNull();
  });

  it("between fights the guest sees the host's run; a fight begins and ends for both", () => {
    const [h, g] = loopback();
    const seen: unknown[] = [];
    let ended = 0, resets = 0;
    const host = new CoopBattle("host", h, "Host");
    host.shareRun({ node: 1 });                  // before the guest arrives: kept for later
    const guest = new CoopBattle("guest", g, "Guest", { run: (r) => seen.push(r), ended: () => ended++, reset: () => resets++ });
    expect(seen).toEqual([{ node: 1 }]);
    expect(guest.fighting).toBe(false);
    expect(guest.play(end("a")).ok).toBe(false);
    host.shareRun({ node: 2 });
    host.begin(setup(), [], splitParty(["a", "b"]));
    host.shareRun({ node: 3 });                  // not sent during a fight
    expect(seen.at(-1)).toEqual({ node: 2 });   // the sync for the fight carries the latest run too
    expect(seen).not.toContainEqual({ node: 3 });
    expect(guest.fighting).toBe(true);
    expect(resets).toBe(1);
    host.play(end("a"));
    expect(guest.commands).toHaveLength(1);
    host.end();
    expect(ended).toBe(1);
    expect(guest.fighting).toBe(false);
    host.shareRun({ node: 4 });
    expect(seen.at(-1)).toEqual({ node: 4 });
  });

  it("while the guest is away the host plays the whole party", () => {
    const [h, g] = loopback();
    const host = new CoopBattle("host", h, "Host", {}, { setup: setup(), owners: splitParty(["a", "b"]) });
    expect(host.play(end("a")).ok).toBe(true);
    expect(host.myTurn()).toBe(true);           // b is the guest's, but nobody is there
    expect(host.play(end("b")).ok).toBe(true);
    const guest = new CoopBattle("guest", g, "Guest");
    expect(guest.commands).toEqual(host.commands);
  });

  it("while placing, the guest sees the party and may ask to move only their own heroes", () => {
    const [h, g] = loopback();
    const asked: string[] = [];
    const host = new CoopBattle("host", h, "Host", { placeAsk: (u, to) => asked.push(`${u}@${to.x},${to.y}`) });
    const zone = [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }];
    host.placing(setup(), splitParty(["a", "b"]), zone);  // before the guest arrives: sent on joining
    const seen: number[] = [];
    const guest = new CoopBattle("guest", g, "Guest", { placing: (s, z) => seen.push(s.units.length, z.length) });
    expect(seen).toEqual([3, 3]);
    guest.askPlace("b", { x: 0, y: 1 });
    guest.askPlace("a", { x: 0, y: 1 });                 // the host's hero: not even sent
    expect(asked).toEqual(["b@0,1"]);
    host.begin(setup(), [], splitParty(["a", "b"]));
    guest.askPlace("b", { x: 0, y: 0 });                 // placing is over
    expect(asked).toHaveLength(1);
  });

  it("a co-op run lets only its own friend back in", () => {
    const [h, g] = loopback();
    const host = new CoopBattle("host", h, "Host", { accept: (p) => p === "friend-1" });
    let away: string | null = null;
    new CoopBattle("guest", g, "Stranger", { turnedAway: (r) => { away = r; } }, undefined, "someone-else");
    expect(away).toBe("locked");
    expect(host.peerName).toBeNull();
    const [h2, g2] = loopback();
    const host2 = new CoopBattle("host", h2, "Host", { accept: (p) => p === "friend-1" });
    new CoopBattle("guest", g2, "Friend", {}, undefined, "friend-1");
    expect(host2.peerPlayer).toBe("friend-1");
  });
});
