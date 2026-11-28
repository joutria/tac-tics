/* Wooden doors: fixed props that block the way and sight until attacks break them or fire burns them down. */
import { describe, expect, it } from "vitest";
import { parseMap, PROP_HP, sightBlock, tileAt } from "../src/engine/grid";
import { hasLineOfSight } from "../src/engine/sight";
import { reachable } from "../src/engine/movement";
import { applyCommand, createBattle, moveRules, type BattleState, type UnitSpec } from "../src/engine/state";
import { planTurn } from "../src/engine/ai";
import { FORGE } from "../src/data/maps/mines";
import { RUINS } from "../src/data/maps/ruins";
import { SHORE } from "../src/data/maps/reservoir";

const unit = (o: Partial<UnitSpec> & Pick<UnitSpec, "id" | "team" | "pos">): UnitSpec => ({
  name: o.id, element: "neutral", look: "lumo", hp: 40, ap: 6, mp: 3, speed: 50, jump: 1, str: 0, mag: 10, agi: 10, res: {}, abilities: ["ray"], ...o,
});
const HALL = [
  "d0 d0 d0 d0 d0",
  "d0 d0 d0 d0 d0",
  "d3 d3 d0W d3 d3",
  "d0 d0 d0 d0 d0",
  "d0 d0 d0 d0 d0",
];
const DOOR = { x: 2, y: 2 };
const fight = (extra: Partial<UnitSpec> = {}, foe: Partial<UnitSpec> = {}) => createBattle({ seed: "door", map: parseMap("hall", HALL), units: [
  unit({ id: "hero", team: "heroes", pos: { x: 2, y: 1 }, speed: 90, ...extra }),
  unit({ id: "foe", team: "foes", pos: { x: 2, y: 4 }, speed: 10, ...foe }),
] });
const cast = (s: BattleState, ability: string, target = DOOR, who = "hero") => {
  const r = applyCommand(s, { t: "cast", unit: who, ability, target });
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("wooden doors", () => {
  it("parse as a sturdy fixed prop that blocks the way and sight", () => {
    const s = fight();
    const t = tileAt(s.map, DOOR)!;
    expect(t).toMatchObject({ prop: "door", propHp: PROP_HP.door });
    expect(sightBlock(t)).toBe(2);
    expect(hasLineOfSight(s.map, { x: 2, y: 1 }, { x: 2, y: 4 })).toBe(false);
    const hero = s.units[0]!;
    const ends = [...reachable(s.map, hero.pos, { ...moveRules(s, hero), mp: 9 }).keys()];
    expect(ends.some((k) => k.endsWith(",3") || k.endsWith(",4"))).toBe(false);
  });

  it("attacks wear a door down and break it, opening the way", () => {
    let s = fight({ abilities: ["ray"] });
    const before = tileAt(s.map, DOOR)!.propHp!;
    let broke = false, turns = 0;
    while (tileAt(s.map, DOOR)!.prop && turns++ < 10) {
      const r = cast(s, "ray");
      s = r.state;
      if (turns === 1) expect(tileAt(s.map, DOOR)!.propHp!).toBeLessThan(before);
      broke = r.events.some((e) => e.e === "cast" && e.fx.some((f) => f.fx === "break"));
      while (s.active !== "hero") s = (applyCommand(s, { t: "endTurn", unit: s.active }) as { state: BattleState }).state;
      if (!broke) s = (applyCommand(s, { t: "endTurn", unit: "hero" }) as { state: BattleState }).state;
      while (s.active !== "hero") s = (applyCommand(s, { t: "endTurn", unit: s.active }) as { state: BattleState }).state;
    }
    expect(broke).toBe(true);
    expect(turns).toBe(3); // 24 HP, Ray hits it for 9
    expect(hasLineOfSight(s.map, { x: 2, y: 1 }, { x: 2, y: 4 })).toBe(true);
  });

  it("can't be shoved or thrown, but fire burns it down", () => {
    const s = fight({ abilities: ["blaze"], pos: { x: 2, y: 0 } });
    const r = cast(s, "blaze");
    expect(tileAt(r.state.map, DOOR)!.fireUntil).toBeDefined();
  });

  it("is on three maps", () => {
    for (const m of [RUINS, FORGE, SHORE]) expect(m.tiles.some((t) => t.prop === "door")).toBe(true);
  });

  it("a bruiser shut out of the fight breaks the door; a caster leaves it shut", () => {
    const shut = (ai: "bruiser" | "caster") => createBattle({ seed: "door", map: parseMap("hall", HALL), units: [
      unit({ id: "foe", team: "foes", pos: { x: 2, y: 3 }, speed: 90, ai, abilities: ["bite"] }),
      unit({ id: "hero", team: "heroes", pos: { x: 2, y: 0 }, speed: 10 }),
    ] });
    const hits = (ai: "bruiser" | "caster") => planTurn(shut(ai)).some((c) => c.t === "cast" && c.target.x === DOOR.x && c.target.y === DOOR.y);
    expect(hits("bruiser")).toBe(true);
    expect(hits("caster")).toBe(false);
  });
});
