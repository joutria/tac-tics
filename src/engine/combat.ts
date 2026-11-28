/* Abilities in play: who can be targeted, how far an ability reaches, and how much it hurts.

   Damage = a roll inside the ability's range
            x (1 + Strength or Magic / 100)
            x height bonus   (+5% per level above the target, at most +15%)
            x direction      (+15% from behind, +5% from the side)
            x 0.6 for a Guard's free hit
            x element wheel  (1.5 strong, 0.75 weak, 1.25 opposite)
            x critical       (5% chance, x1.5)
            x (1 - resistance % of the target to that element)
            x 0.75 if the attacker is Weakened
   rounded down, then a Shield on the target soaks what it can. Attacks always hit. Area attacks hit everyone in the area, allies included, but not the caster.

   Falls: a unit pushed down a drop takes damage for every level it falls (see fallDamage). Shove is free (0 AP),
   once a turn, for everyone, and cannot move heavy units such as bosses. */
import { ABILITIES, type Ability } from "../data/abilities";
import { elementMultiplier } from "../data/elements";
import { bodyGap, cellsOf, coversPos, HIDE_RANGE, inside, manhattan, movable, NEIGHBOURS, nearestCell, Pos, samePos, standable, swimmable, TERRAIN, tileAt, type Terrain, type Tile } from "./grid";
import { swimProblem } from "./swim";
import { rngInt, rngNext } from "./rng";
import { takenFactor, yielding } from "./escape";
import { absorb, addStatus, POISON_HEAL_FACTOR, removeStatus, STATUS, statusOf, WEAKEN_FACTOR, type StatusId } from "./status";
import { EXECUTIONER_FACTOR, GUARD_FACTOR } from "../data/jobs";
import { hasLineOfSight } from "./sight";
import { actionCost, manaCost, RULES } from "./rules";
import { canStep } from "./movement";
import { burning, chainBolt, explode, giveFire, soak, takeFire, touchTile, type TerrainFx, type TerrainHit } from "./terrain";
import { pullLever, pullProblem } from "./levers";
import { bodiesInWay, isFoe, nearestOf, sizeOf, unitAt, unitGap, type BattleState, type Unit } from "./state";

/* Pacing (FFTA-style, 2026-11-21): positional bonuses are a nudge, not a kill switch. Standing high, hitting
   from behind and Guard all used to stack into one-turn knockouts, which made camping the only safe play. */
/** Damage bonus per level above the target, and the most it can add. */
export const HEIGHT_PER_LEVEL = 0.05, HEIGHT_CAP = 0.15;
/** Damage multipliers from behind and from the side. */
export const BACK_BONUS = 1.15, SIDE_BONUS = 1.05;
/** A Guard's free hit on a unit stepping next to it deals this share of the ability's damage. */
export const GUARD_STRIKE = 0.6;
export const CRIT_CHANCE = 0.05;
export const CRIT_MULT = 1.5;
export const DOWNED_TURNS = 2;
export const REVIVE_HP = 0.25;
/** A unit can be helped up this many times per battle; the next time it falls it is out for good. */
export const MAX_REVIVES = 2;
/** Each Help up costs this share of the unit's starting max HP, for the rest of the battle. */
export const REVIVE_MAX_HP_COST = 0.25;
export const PUSH_HIT = 3;
/** Fall damage per level dropped, before the pusher's Strength, the landing and the target's defences. */
export const FALL_PER_LEVEL = 4;
/** How hard the landing is. Grass is soft, ice is hard. */
export const LANDING: Partial<Record<Terrain, number>> = { grass: 0.85, ice: 1.25, water: 0.4 };
/** Agility cuts fall damage by 1% per point, at most this share. */
export const FALL_AGI_CAP = 0.4;
/** A shove moves 2 tiles instead of 1 when the shover's Strength beats the target's by this much. */
export const SHOVE_STRONG = 10;
/** A giant takes this many tiles off every push: a plain Shove cannot move it, a strong one moves it 1. */
export const GIANT_PUSH_RESIST = 1;

export interface Hit {
  unit: string;
  damage: number;
  heal: number;
  crit: boolean;
  downed: boolean;
  died: boolean;
  revived: boolean;
  rooted: boolean;
  pushedTo?: Pos;
  /** Extra damage from a push: slamming into something, and falling down drops. */
  bump?: number;
  fall?: number;
  /** Levels fallen during a push. */
  fell?: number;
  /** What a push slammed the unit into. */
  slammed?: Blocker;
  /** Had a pushed unit fall on it from above. */
  crushed?: boolean;
  /** Max HP the unit lost for good by being helped up. */
  maxHpLost?: number;
  /** Damage a Shield soaked. */
  shielded?: number;
  /** Statuses this hit put on the unit, and ones it washed off. */
  statuses?: StatusId[];
  cleansed?: StatusId[];
  /** Dealt by the terrain rather than the ability itself: a barrel blast or a bolt chained through water. */
  source?: "blast" | "chain" | "sap" | "impact";
  /** Hold back stopped this hit at 1 HP (or kept a downed unit from being finished). */
  held?: boolean;
  /** Knelt and left the fight, spared. */
  spared?: boolean;
  /** Help up freed it from Root. */
  freed?: boolean;
  /** A push on ice slid one tile further. */
  slid?: boolean;
}

/** Everyone can Shove and Help up; the party can also Spare a yielding foe. */
/** Quick actions every unit has; each character may also have one of its own (UnitSpec.quick). Foes do not Throw
    for now: in AI runs it cut the Normal clear rate from 27% to 18%. */
export const QUICK_SHARED = ["shove", "jump", "throw", "dip", "pull"];
export const unitAbilities = (u: Unit) => [...u.abilities, "helpUp", ...(u.team === "heroes" ? ["spare"] : []),
  // Giants do not Jump.
  ...QUICK_SHARED.filter((q) => (u.team === "heroes" || q !== "throw") && (sizeOf(u) <= 1 || q !== "jump")), ...(u.quick ? [u.quick] : [])];
/** Thrown crates hit for this (x Strength), and fly this far (+1 with Strength 10 or more). */
export const THROW_HIT = 6;
export const THROW_RANGE = 3;

/** Max reach after height: ranged abilities gain 1 per level above the target, lose 1 per level below. */
export function maxRange(s: BattleState, ab: Ability, from: Pos, to: Pos, caster?: Unit): number {
  if (ab.range[1] <= 1 || ab.jump) return ab.range[1];
  const diff = (tileAt(s.map, from)?.h ?? 0) - (tileAt(s.map, to)?.h ?? 0);
  // Aim (a quick action) adds 1 to the next ranged ability.
  const aim = caster?.aiming && !ab.quick ? 1 : 0;
  return Math.max(1, ab.range[1] + diff + aim);
}

export function abilityAvailable(u: Unit, id: string): string | null {
  const ab = ABILITIES[id];
  if (!ab || !unitAbilities(u).includes(id)) return "unknown ability";
  if (u.ap < actionCost(ab)) return "not enough AP";
  if ((u.mana ?? 0) < manaCost(ab)) return "not enough mana";
  if (RULES.cooldowns && u.cooldowns[id]) return `on cooldown for ${u.cooldowns[id]} more turn(s)`;
  if ((u.usedThisTurn[id] ?? 0) >= ab.perTurn) return "already used this turn";
  if (ab.quick && u.usedThisTurn.quick) return "quick action already used this turn";
  return null;
}

/** What a Dip from `p` would coat the next attack with: fire first, then Sap, on the tile or next to it. */
export function dipSource(s: BattleState, p: Pos): "burn" | "poison" | null {
  const near = [{ x: 0, y: 0 }, ...NEIGHBOURS].map((d) => tileAt(s.map, { x: p.x + d.x, y: p.y + d.y }));
  if (near.some((t) => burning(s, t))) return "burn";
  if (near.some((t) => t?.surface === "sap")) return "poison";
  return null;
}

/** Guard: the ability a guarding unit strikes with, the hardest-hitting single-target attack that reaches an
    adjacent tile and that it has the AP for. Null when it has none (then it cannot Guard). */
export function guardAbility(u: Unit): string | null {
  let best: string | null = null, bestAvg = 0;
  for (const id of unitAbilities(u)) {
    const ab = ABILITIES[id];
    if (!ab?.damage || ab.quick || ab.area !== "single" || (ab.target !== "foe" && ab.target !== "any") || ab.range[0] > 1 || ab.range[1] < 1 || actionCost(ab) > u.ap || manaCost(ab) > (u.mana ?? 0)) continue;
    const avg = (ab.damage.min + ab.damage.max) / 2;
    if (avg > bestAvg) { best = id; bestAvg = avg; }
  }
  return best;
}

/** A unit standing (up) in tall grass is hidden from enemies more than HIDE_RANGE tiles from it, until it attacks
    (then it is seen until its next turn). */
export function hiddenFrom(s: BattleState, viewer: Unit, u: Unit, from: Pos = viewer.pos): boolean {
  // A giant is far too big to hide (and tramples the grass anyway); a giant viewer looks from its nearest tile.
  return u.life === "up" && sizeOf(u) <= 1 && !u.revealed && isFoe(viewer, u) && tileAt(s.map, u.pos)?.terrain === "tallgrass"
    && bodyGap(from, sizeOf(viewer), u.pos, 1) > HIDE_RANGE;
}

/** Why a cast is not allowed, or null when it is. `from` lets the AI test casts from other tiles. */
export function castProblem(s: BattleState, u: Unit, id: string, target: Pos, at: Pos = u.pos): string | null {
  const avail = abilityAvailable(u, id);
  if (avail) return avail;
  const ab = ABILITIES[id]!;
  if (!inside(s.map, target)) return "outside the map";
  // A giant casts from whichever of its tiles is closest to the target.
  const from = nearestCell(at, sizeOf(u), target);
  const d = manhattan(from, target);
  if (d < ab.range[0] || d > maxRange(s, ab, from, target, u)) return "out of range";
  if ((ab.jump || ab.step) && u.rooted) return "rooted";
  const wet = swimProblem(s.map, u, ab, at);
  if (wet) return wet;
  const occupant = unitAt(s, target);
  const other = occupant && occupant.id !== u.id ? occupant : undefined;
  if (other && hiddenFrom(s, u, other, at)) return "hidden in tall grass";
  if (ab.los && d > 0 && !hasLineOfSight(s.map, from, target, bodiesInWay(s, [u.id], target))) return "no line of sight";
  switch (ab.target) {
    case "foe": if ((!other || !isFoe(u, other)) && !(movable(tileAt(s.map, target)?.prop) && (ab.damage || ab.push))
      && !(tileAt(s.map, target)?.prop === "door" && ab.damage)) return "needs an enemy";
      if (ab.shove && other && (other.heavy || pushTiles(ab, u, other) <= 0)) return "too heavy to shove";
      break;
    case "unit": if (ab.push && !other && movable(tileAt(s.map, target)?.prop)) break;
      if (!other || other.life !== "up") return "needs a unit"; if (ab.push && (other.heavy || pushTiles(ab, u, other) <= 0)) return "too heavy to shove"; break;
    case "prop": { const p = tileAt(s.map, target)?.prop; if (p !== "crate" && p !== "barrel") return "needs a crate or barrel"; break; }
    case "ally": { const t = coversPos(at, sizeOf(u), target) ? u : other; if (!t || isFoe(u, t) || t.life !== "up") return "needs a standing ally"; break; }
    // Help up also frees a standing ally from Root or Stun.
    case "downedAlly": if (!other || isFoe(u, other) || !(other.life === "downed" || (ab.revive && other.life === "up" && other.id !== u.id && stuck(other)))) return "needs a downed, rooted or stunned ally"; break;
    case "yielding": if (!other || !isFoe(u, other) || !yielding(other)) return "needs a yielding foe"; break;
    case "emptyTile": {
      const tile = tileAt(s.map, target);
      if (!standable(tile) || occupant) return "needs an empty tile";
      if (ab.jump) { const why = jumpProblem(s, u, from, target); if (why) return why; }
      if (ab.step && !canStep(s.map, from, target, u.jump)) return "too steep";
      break;
    }
    case "lever": { const why = pullProblem(s, target); if (why) return why; break; }
    case "any": break;
  }
  if (ab.dip && !cellsOf(at, sizeOf(u)).some((c) => dipSource(s, c))) return "needs fire or Sap next to you";
  if (ab.combo) {
    const why = comboProblem(s, u, ab, at);
    if (why) return why;
    if (ab.combo.onPartner && other?.id !== ab.combo.partner) return "needs the combo partner";
  }
  return null;
}

/** A combo needs its partner standing on the caster's side within reach. */
export function comboProblem(s: BattleState, u: Unit, ab: Ability, from: Pos = u.pos): string | null {
  if (!ab.combo) return null;
  const p = s.units.find((x) => x.id === ab.combo!.partner);
  if (!p || p.life !== "up" || isFoe(u, p)) return "the combo partner is not standing";
  if (bodyGap(from, sizeOf(u), p.pos, sizeOf(p)) > ab.combo.reach) return "the combo partner is too far";
  return null;
}

/** Jump: 1 tile, or 2 in a straight line over a gap (a tile you cannot stand on) or a unit. It climbs up to Jump + 1
    levels and may drop any height; Lock does not hold it. */
function jumpProblem(s: BattleState, u: Unit, from: Pos, to: Pos): string | null {
  const d = manhattan(from, to);
  if (d === 2) {
    if (from.x !== to.x && from.y !== to.y) return "jumps go straight";
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const t = tileAt(s.map, mid);
    if (standable(t) && !unitAt(s, mid)) return "jump 2 only over a gap or a unit";
    if (t && t.h > Math.max(tileAt(s.map, from)!.h, tileAt(s.map, to)!.h) + 1) return "too high to jump over";
  }
  if (tileAt(s.map, to)!.h - tileAt(s.map, from)!.h > u.jump + 1) return "too high";
  return null;
}

export function areaTiles(ab: Ability, target: Pos): Pos[] {
  if (ab.area === "single") return [target];
  if (ab.area === "square1") {
    const out: Pos[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push({ x: target.x + dx, y: target.y + dy });
    return out;
  }
  return [target, ...NEIGHBOURS.map((d) => ({ x: target.x + d.x, y: target.y + d.y }))];
}

/** One thing that scales an attack's damage, for the forecast's breakdown: what it is and by how much. */
export type DamagePart = { why: "str" | "mag" | "height" | "back" | "side" | "strong" | "weak" | "res" | "retreat" | "flee" | "weaken"
  | "executioner" | "guarded" | "guardStrike" | "rules"; f: number };

/** Everything that changes the damage except the roll and the critical, factor by factor (the stat first, always
    there; the rest only when they change something). damageFactor multiplies them in this order. */
export function damageParts(s: BattleState, caster: Unit, target: Unit, ab: Ability, at: Pos = caster.pos): DamagePart[] {
  if (!ab.damage) return [];
  const stat = ab.damage.stat === "str" ? caster.str : caster.mag;
  // Giants: the caster's tile closest to the target, and the target's tile closest to that.
  const from = nearestCell(at, sizeOf(caster), nearestOf(target, at));
  const up = (tileAt(s.map, from)?.h ?? 0) - (tileAt(s.map, nearestOf(target, from))?.h ?? 0);
  const dir = directionBonus(target, from), el = elementMultiplier(ab.element, target.element);
  const parts: DamagePart[] = [{ why: ab.damage.stat, f: 1 + stat / 100 }];
  const add = (why: DamagePart["why"], f: number) => { if (f !== 1) parts.push({ why, f }); };
  add("height", 1 + Math.min(HEIGHT_CAP, Math.max(0, up) * HEIGHT_PER_LEVEL));
  add(dir > SIDE_BONUS ? "back" : "side", dir);
  add(el > 1 ? "strong" : "weak", el);
  add("res", 1 - (target.res[ab.element] ?? 0) / 100);
  add(target.escape === "flee" ? "flee" : "retreat", takenFactor(target));
  add("weaken", statusOf(caster, "weaken") ? WEAKEN_FACTOR : 1);
  add("executioner", caster.passive === "executioner" && target.hp < target.maxHp / 2 ? EXECUTIONER_FACTOR : 1);
  add("guarded", guardedBy(s, target) ? GUARD_FACTOR : 1);
  add("guardStrike", caster.guardStrike ? GUARD_STRIKE : 1);
  add("rules", caster.team === "heroes" ? RULES.damage : RULES.foeDamage);
  return parts;
}

export function damageFactor(s: BattleState, caster: Unit, target: Unit, ab: Ability, at: Pos = caster.pos): number {
  return damageParts(s, caster, target, ab, at).reduce((a, p) => a * p.f, 1);
}

/** Job passives: Executioner hits foes under half HP harder; Guard shields the allies standing next to it. */
function passiveFactor(s: BattleState, caster: Unit, target: Unit): number {
  return (caster.passive === "executioner" && target.hp < target.maxHp / 2 ? EXECUTIONER_FACTOR : 1) * (guardedBy(s, target) ? GUARD_FACTOR : 1);
}

/** Guard (a job passive) shields the allies standing next to it. */
function guardedBy(s: BattleState, target: Unit): boolean {
  return s.units.some((g) => g.passive === "guard" && g.id !== target.id && g.life === "up" && !isFoe(g, target) && unitGap(g, target) === 1);
}

/** Where the attack lands relative to the way the target faces. */
export function directionBonus(target: Unit, from: Pos): number {
  const f = { N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } }[target.facing];
  // Measured from the middle of the target's body (a giant's middle is between its four tiles).
  const half = (sizeOf(target) - 1) / 2;
  const d = { x: from.x - target.pos.x - half, y: from.y - target.pos.y - half };
  const dot = f.x * d.x + f.y * d.y;
  const cross = Math.abs(f.x * d.y - f.y * d.x);
  if (dot > cross) return 1;          // in front
  if (-dot > cross) return BACK_BONUS;      // behind
  return dot === 0 && cross === 0 ? 1 : SIDE_BONUS; // side
}

/** Damage window shown before acting (no critical). */
export function damagePreview(s: BattleState, caster: Unit, target: Unit, ab: Ability, from: Pos = caster.pos) {
  const f = damageFactor(s, caster, target, ab, from);
  return { min: Math.floor((ab.damage?.min ?? 0) * f), max: Math.floor((ab.damage?.max ?? 0) * f) };
}

/** Applies a cast to the state (which is already a private copy) and reports what happened. */
export function resolveCast(s: BattleState, caster: Unit, ab: Ability, target: Pos, fx: TerrainFx[] = [], hold = false): Hit[] {
  if (!hold) return resolveCastNow(s, caster, ab, target, fx);
  // Hold back: everything this cast does (the hit, a push, a fall, a slam, a blast) stops short of downing anyone.
  for (const u of s.units) u.held = true;
  try { return resolveCastNow(s, caster, ab, target, fx); } finally { for (const u of s.units) delete u.held; }
}

function resolveCastNow(s: BattleState, caster: Unit, ab: Ability, target: Pos, fx: TerrainFx[]): Hit[] {
  const hits: Hit[] = [];
  const from = nearestOf(caster, target);
  if (ab.teleport) { caster.pos = { ...target }; return hits; }
  if (ab.aim) { caster.aiming = true; return hits; }
  if (ab.pull) { pullLever(s, target, fx); return hits; }
  if (ab.dip) { caster.dipped = cellsOf(caster.pos, sizeOf(caster)).map((c) => dipSource(s, c)).find(Boolean) ?? false; return hits; }
  if (ab.spare) {
    const u = unitAt(s, target);
    if (!u) return hits;
    u.life = "spared";
    hits.push({ unit: u.id, damage: 0, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false, spared: true });
    return hits;
  }
  const ground: TerrainHit[] = [];
  const credit = (u: Unit, h: { downed: boolean; died: boolean }) => { if ((h.downed || h.died) && isFoe(caster, u)) caster.downs += 1; };
  const hurtByTerrain = (u: Unit, dmg: number, h: TerrainHit) => { hurt(u, dmg, h); credit(u, h); };
  const struck = new Set<string>();
  for (const p of areaTiles(ab, target)) {
    touchTile(s, ab, from, p, fx, ground, hurtByTerrain, caster.str);
    const u = unitAt(s, p);
    // An area attack hits allies caught in it, but never the one who casts it (so it can be used point-blank).
    // A giant under several tiles of the area is still hit once.
    if (!u || struck.has(u.id)) continue;
    struck.add(u.id);
    if ((u.id === caster.id && ab.damage) || (ab.alliesOnly && isFoe(caster, u)) || (ab.foesOnly && !isFoe(caster, u))) continue;
    const hit: Hit = { unit: u.id, damage: 0, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false };
    if (ab.revive && u.life === "up") {
      if (u.rooted) { u.rooted = false; hit.freed = true; }
      if (statusOf(u, "stun")) { removeStatus(u, "stun"); hit.cleansed = ["stun"]; }
    }
    if (ab.revive && u.life === "downed") {
      // Each revive leaves a scar: max HP drops by a quarter of the starting max, and the unit stands with a
      // quarter of what is left. Two revives at most; see hurt().
      const lost = Math.min(u.maxHp - 1, Math.round(u.baseHp * REVIVE_MAX_HP_COST));
      u.maxHp -= lost; hit.maxHpLost = lost;
      u.revives += 1;
      u.life = "up"; u.hp = Math.max(1, Math.ceil(u.maxHp * REVIVE_HP)); u.downedTurns = 0; hit.revived = true;
    }
    if (ab.heal && u.life === "up") {
      const [rolled, rng] = rngInt(s.rng, ab.heal.min, ab.heal.max); s.rng = rng;
      const roll = Math.round(rolled * RULES.heal);
      const amount = statusOf(u, "poison") ? Math.floor(roll * POISON_HEAL_FACTOR) : roll;
      hit.heal = Math.min(amount, u.maxHp - u.hp); u.hp += hit.heal;
    }
    if (ab.damage) {
      let [roll, rng] = rngInt(s.rng, ab.damage.min, ab.damage.max); s.rng = rng;
      const [c, rng2] = rngNext(s.rng); s.rng = rng2;
      hit.crit = c < CRIT_CHANCE;
      const raw = Math.max(0, Math.floor(roll * damageFactor(s, caster, u, ab, from) * (hit.crit ? CRIT_MULT : 1)));
      hit.damage = absorb(u, raw);
      if (raw > hit.damage) hit.shielded = raw - hit.damage;
      const hpBefore = u.hp;
      hurt(u, hit.damage, hit);
      if (hit.held) hit.damage = hpBefore - u.hp;
    }
    if (ab.root && u.life === "up") { u.rooted = true; hit.rooted = true; }
    // Water puts out fire, on anyone it touches.
    if (ab.element === "water" && u.life === "up" && statusOf(u, "burn")) { removeStatus(u, "burn"); hit.cleansed = ["burn"]; }
    if (ab.cleanse && u.life === "up") {
      const bad = u.statuses.filter((x) => !STATUS[x.id].good).map((x) => x.id);
      for (const id of bad) removeStatus(u, id);
      if (bad.length) hit.cleansed = [...(hit.cleansed ?? []), ...bad];
    }
    // Dipped in fire or Sap: the attack sets enemies it hits burning, or poisons them.
    if (caster.dipped && ab.damage && hit.damage > 0 && u.life === "up" && isFoe(caster, u) && addStatus(u, { id: caster.dipped, turns: 2, power: 3 }))
      hit.statuses = [...(hit.statuses ?? []), caster.dipped];
    if (ab.status && u.life === "up" && addStatus(u, ab.status)) hit.statuses = [...(hit.statuses ?? []), ab.status.id];
    if (ab.also && u.life === "up" && addStatus(u, ab.also)) hit.statuses = [...(hit.statuses ?? []), ab.also.id];
    const extra: Hit[] = [];
    if (ab.push && u.life === "up") push(s, caster, u, from, pushTiles(ab, caster, u), hit, extra, fx, ground, hurtByTerrain);
    credit(u, hit);
    hits.push(hit);
    for (const e of extra) { credit(s.units.find((x) => x.id === e.unit)!, e); hits.push(e); }
  }
  if (ab.throwProp) throwProp(s, caster, from, target, hits, fx, ground, hurtByTerrain);
  // A combo's gift to the partner (Lighthouse Wall's shield on Guijo).
  const partner = ab.partnerStatus && ab.combo ? s.units.find((x) => x.id === ab.combo!.partner && x.life === "up") : undefined;
  if (partner && addStatus(partner, ab.partnerStatus!))
    hits.push({ unit: partner.id, damage: 0, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false, statuses: [ab.partnerStatus!.id] });
  // Aim and Dip last until the next ability that is not a quick action.
  if (!ab.quick) { caster.aiming = false; if (ab.damage) caster.dipped = false; }
  if (ab.element === "bolt" && ab.damage) chainBolt(s, caster, hits, fx, ground, hurtByTerrain);
  // Sap-fed cards cost the caster some HP, never the last one.
  if (ab.selfHurt && caster.life === "up" && caster.hp > 1) {
    const cost = Math.min(ab.selfHurt, caster.hp - 1);
    caster.hp -= cost;
    hits.push({ unit: caster.id, damage: cost, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false, source: "sap" });
  }
  for (const g of ground) {
    hits.push({ unit: g.unit, damage: g.damage, heal: 0, crit: false, downed: g.downed, died: g.died, revived: false, rooted: false,
      source: g.source,
      ...(g.shielded ? { shielded: g.shielded } : {}), ...(g.burned ? { statuses: ["burn" as const] } : {}) });
  }
  return hits;
}

export function hurt(u: Unit, dmg: number, hit: Pick<Hit, "downed" | "died" | "held">) {
  if (dmg <= 0) return;
  if (u.held && u.life !== "up") { hit.held = true; return; }
  if (u.life === "downed") { u.life = "dead"; hit.died = true; return; }
  if (u.held && dmg >= u.hp) { u.hp = Math.min(u.hp, 1); hit.held = true; return; }
  u.hp -= dmg;
  if (u.hp <= 0) {
    u.hp = 0;
    // Already helped up the most times allowed: this fall is permanent.
    if (u.revives >= MAX_REVIVES) { u.life = "dead"; hit.died = true; return; }
    u.life = "downed"; u.downedTurns = DOWNED_TURNS; hit.downed = true;
  }
}

/** Where a thrown crate or barrel goes: straight away from the thrower, up to THROW_RANGE tiles (+1 with Strength
    10+), flying over drops but stopped by walls more than 1 level up, rocks, trees and objects. It stops on the
    first unit in its way and hits it. A barrel always goes off where it ends; a crate breaks on a unit and sinks in water. */
export function throwOutcome(s: BattleState, thrower: Unit, from: Pos, at: Pos): { land: Pos; unit?: string; damage: number; kind: "crate" | "barrel"; sinks: boolean } {
  const kind = tileAt(s.map, at)!.prop as "crate" | "barrel";
  const step = Math.abs(at.x - from.x) >= Math.abs(at.y - from.y) ? { x: Math.sign(at.x - from.x), y: 0 } : { x: 0, y: Math.sign(at.y - from.y) };
  const range = THROW_RANGE + (thrower.str >= 10 ? 1 : 0);
  let cur = at, sinks = false;
  for (let i = 0; i < range; i++) {
    const n = { x: cur.x + step.x, y: cur.y + step.y };
    const t = tileAt(s.map, n);
    if (!t || t.prop || t.h > tileAt(s.map, cur)!.h + 1) break;
    const v = unitAt(s, n);
    if (v && v.id !== thrower.id) {
      const damage = kind === "crate" ? Math.floor(THROW_HIT * (1 + Math.max(0, thrower.str) / 100)) : 0;
      return { land: n, unit: v.id, damage, kind, sinks: false };
    }
    if (t.terrain === "water") { cur = n; sinks = true; break; }
    if (!TERRAIN[t.terrain].walkable) break;
    cur = n;
  }
  return { land: cur, damage: 0, kind, sinks };
}

function throwProp(s: BattleState, thrower: Unit, from: Pos, at: Pos, hits: Hit[], fx: TerrainFx[], ground: TerrainHit[],
  hurtByTerrain: (v: Unit, dmg: number, h: TerrainHit) => void) {
  const o = throwOutcome(s, thrower, from, at);
  const src = tileAt(s.map, at)!;
  const hp = src.propHp, fire = takeFire(s, src);
  delete src.prop; delete src.propHp;
  if (!samePos(o.land, at)) fx.push({ fx: "slide", at, to: o.land });
  if (o.kind === "barrel") {
    const t = tileAt(s.map, o.land)!;
    t.prop = "barrel"; t.propHp = hp;
    explode(s, o.land, fx, ground, hurtByTerrain);
    return;
  }
  if (o.unit) {
    const v = s.units.find((x) => x.id === o.unit)!;
    const h: Hit = { unit: v.id, damage: 0, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false };
    const taken = absorb(v, o.damage);
    if (o.damage > taken) h.shielded = o.damage - taken;
    h.damage = Math.min(taken, v.hp); h.bump = taken;
    hurt(v, taken, h);
    if ((h.downed || h.died) && isFoe(thrower, v)) thrower.downs += 1;
    hits.push(h);
    fx.push({ fx: "break", at: o.land });
    return;
  }
  if (o.sinks) return;
  const t = tileAt(s.map, o.land)!;
  t.prop = "crate"; t.propHp = hp; giveFire(t, fire);
}

/** Tiles a Shove moves the target: 1, or 2 when the shover is much stronger. */
export const shoveDistance = (caster: Unit, target: Unit) => caster.str >= target.str + SHOVE_STRONG ? 2 : 1;
/** Tiles a push ability moves `target` before anything stops it: a giant shrugs off GIANT_PUSH_RESIST of them. */
export const pushTiles = (ab: Ability, caster: Unit, target: Unit) =>
  Math.max(0, (ab.shove ? shoveDistance(caster, target) : ab.push ?? 0) - (sizeOf(target) > 1 ? GIANT_PUSH_RESIST : 0));

/** Damage for falling `levels` levels onto `land`. It grows with the drop, the pusher's Strength (which grows
    with level) and a hard landing, and shrinks with the target's Agility, its Stone resistance and job passives
    (Executioner on the pusher adds, a Guard next to the target cuts). */
export function fallDamage(s: BattleState, pusher: Unit, target: Unit, levels: number, land: Terrain): number {
  if (levels <= 0) return 0;
  const agi = 1 - Math.min(FALL_AGI_CAP, Math.max(0, target.agi) / 100);
  const res = 1 - (target.res.stone ?? 0) / 100;
  return Math.max(1, Math.floor(FALL_PER_LEVEL * levels * (1 + Math.max(0, pusher.str) / 100) * (LANDING[land] ?? 1) * agi * res
    * passiveFactor(s, pusher, target)));
}

/** What a pushed unit slams into, and how hard each kind hits (times PUSH_HIT per tile it could not travel). */
export type Blocker = "edge" | "rock" | "tree" | "water" | "step" | "crate" | "barrel" | "unit" | "lever" | "gate" | "door";
export const SLAM: Record<Exclude<Blocker, "step">, number> = { edge: 1, rock: 1.5, tree: 1.5, water: 0.5, crate: 1, barrel: 1, unit: 1, lever: 1, gate: 1.25, door: 1.25 };
/** A step up hits harder the taller it is: +25% per level of the wall. */
export const STEP_SLAM_PER_LEVEL = 0.25;
/** A unit something is slammed into takes this share of the slam. */
export const SLAM_SHARE = 0.5;

export interface PushOutcome {
  to: Pos; bump: number; fall: number; fell: number;
  /** What stopped the push early, where it is, and the unit there if any. */
  blocker?: Blocker; at?: Pos; other?: string;
  /** Damage the unit slammed into takes (before its Shield). */
  splash: number;
  /** Fell onto a unit below: it takes the full fall (`splash`), the faller half, and it is knocked to `otherTo` if it can be. */
  landedOn?: boolean;
  otherTo?: Pos;
  /** Ended on ice and slid one tile further. */
  slid?: boolean;
}

/** Where a push would leave `u` and what it would cost, without changing anything. Straight away from `from`:
    going down drops costs fall damage on landing; being stopped early costs PUSH_HIT per tile left, harder against
    rock, trees and tall walls, softer against water. A crate takes the slam too, a barrel goes off, and a unit
    in the way takes half. */
/** Rooted or stunned: Help up can free it. */
export const stuck = (u: Unit) => u.rooted || !!statusOf(u, "stun");

export function pushOutcome(s: BattleState, pusher: Unit, u: Unit, from: Pos, tiles: number): PushOutcome {
  if (sizeOf(u) > 1) return giantPushOutcome(s, pusher, u, from, tiles);
  const open = (t: Tile | undefined): t is Tile => standable(t) || swimmable(t);
  const dx = u.pos.x - from.x, dy = u.pos.y - from.y;
  const step = Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  let at = { ...u.pos }, fell = 0, slid = false;
  const out: PushOutcome = { to: at, bump: 0, fall: 0, fell: 0, splash: 0 };
  if (!step.x && !step.y) return out;
  for (let i = 0; i < tiles; i++) {
    const n = { x: at.x + step.x, y: at.y + step.y };
    const here = tileAt(s.map, at)!, next = tileAt(s.map, n);
    // Pushed units can be shoved down any drop, but never up a step. Into water they splash in and swim.
    const other = unitAt(s, n);
    const free = open(next) && (!other || other.id === u.id) && next.h <= here.h;
    if (!free && other && open(next) && next.h < here.h) {
      // Falling onto someone below: they break the fall and take the full blow, the faller takes half. If the
      // tile beyond them is free and not higher, they are knocked onto it and the faller lands in their place;
      // otherwise the faller bounces back onto the ledge.
      const crush = fallDamage(s, pusher, u, fell + here.h - next.h, next.terrain);
      const b = { x: n.x + step.x, y: n.y + step.y }, beyond = tileAt(s.map, b);
      out.landedOn = true; out.blocker = "unit"; out.other = other.id; out.at = n; out.splash = crush;
      // A giant below is not knocked aside: the faller bounces back.
      if (sizeOf(other) <= 1 && open(beyond) && !unitAt(s, b) && beyond.h <= next.h) { out.otherTo = b; at = n; }
      out.to = at; out.fell = fell + here.h - next.h; out.fall = Math.floor(crush / 2);
      return out;
    }
    if (!free) {
      const left = PUSH_HIT * (tiles - i);
      let kind: Blocker, mult: number;
      if (!next) { kind = "edge"; mult = SLAM.edge; }
      else if (next.prop) { kind = next.prop; mult = SLAM[next.prop]; }
      else if (other) { kind = "unit"; mult = SLAM.unit; out.other = other.id; }
      else if (!TERRAIN[next.terrain].walkable) { kind = next.terrain as Blocker; mult = SLAM[kind as keyof typeof SLAM] ?? 1; }
      else { kind = "step"; mult = 1 + STEP_SLAM_PER_LEVEL * (next.h - here.h); }
      out.blocker = kind; out.at = n;
      out.bump = Math.floor(left * mult);
      if (kind === "unit") out.splash = Math.floor(out.bump * SLAM_SHARE);
      if (kind === "crate" || kind === "door") out.splash = out.bump;
      break;
    }
    fell += here.h - next.h;
    at = n;
    // Ice: a push that ends on it slides one tile further (once).
    if (i === tiles - 1 && next.terrain === "ice" && !slid) { slid = true; out.slid = true; tiles++; }
  }
  out.to = at; out.fell = fell;
  out.fall = fallDamage(s, pusher, u, fell, tileAt(s.map, at)!.terrain);
  return out;
}

/** A push on a giant: its whole body moves, straight away from the pusher (measured from the middle of the body).
    Every tile it moves onto must be free and no higher than the tile it leaves, or the push stops there and slams
    it, as for anyone. It falls by how much its highest tile drops. Nobody is knocked aside by it. */
function giantPushOutcome(s: BattleState, pusher: Unit, u: Unit, from: Pos, tiles: number): PushOutcome {
  const size = sizeOf(u), half = (size - 1) / 2;
  const dx = u.pos.x + half - from.x, dy = u.pos.y + half - from.y;
  const step = Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  let at = { ...u.pos }, fell = 0;
  const out: PushOutcome = { to: at, bump: 0, fall: 0, fell: 0, splash: 0 };
  if ((!step.x && !step.y) || tiles <= 0) return out;
  const top = (p: Pos) => Math.max(...cellsOf(p, size).map((c) => tileAt(s.map, c)?.h ?? 0));
  for (let i = 0; i < tiles; i++) {
    const n = { x: at.x + step.x, y: at.y + step.y };
    // The tiles the body moves onto (its leading edge), each with the tile of its own it leaves.
    const lead = cellsOf(n, size).filter((c) => !coversPos(at, size, c));
    let stop: { kind: Blocker; mult: number; at: Pos; other?: string } | null = null;
    for (const c of lead) {
      const here = tileAt(s.map, { x: c.x - step.x, y: c.y - step.y })!, next = tileAt(s.map, c);
      const other = unitAt(s, c);
      if (!next) { stop = { kind: "edge", mult: SLAM.edge, at: c }; break; }
      if (next.prop) { stop = { kind: next.prop, mult: SLAM[next.prop], at: c }; break; }
      if (other && other.id !== u.id) { stop = { kind: "unit", mult: SLAM.unit, at: c, other: other.id }; break; }
      if (!TERRAIN[next.terrain].walkable) { const k = next.terrain as Blocker; stop = { kind: k, mult: SLAM[k as keyof typeof SLAM] ?? 1, at: c }; break; }
      if (next.h > here.h) { stop = { kind: "step", mult: 1 + STEP_SLAM_PER_LEVEL * (next.h - here.h), at: c }; break; }
    }
    if (stop) {
      out.blocker = stop.kind; out.at = stop.at;
      if (stop.other) out.other = stop.other;
      out.bump = Math.floor(PUSH_HIT * (tiles - i) * stop.mult);
      if (stop.kind === "unit") out.splash = Math.floor(out.bump * SLAM_SHARE);
      if (stop.kind === "crate" || stop.kind === "door") out.splash = out.bump;
      break;
    }
    fell += Math.max(0, top(at) - top(n));
    at = n;
  }
  out.to = at; out.fell = fell;
  out.fall = fallDamage(s, pusher, u, fell, tileAt(s.map, at)!.terrain);
  return out;
}

/** Applies a push. Extra hits (the unit slammed into, a barrel's blast) go to `extra` and the terrain lists. */
function push(s: BattleState, pusher: Unit, u: Unit, from: Pos, tiles: number, hit: Hit, extra: Hit[],
  fx: TerrainFx[], ground: TerrainHit[], hurtByTerrain: (v: Unit, dmg: number, h: TerrainHit) => void) {
  const o = pushOutcome(s, pusher, u, from, tiles);
  if (o.otherTo) { const v = s.units.find((x) => x.id === o.other); if (v) v.pos = { ...o.otherTo }; }
  if (!samePos(o.to, u.pos)) { u.pos = { ...o.to }; hit.pushedTo = { ...o.to }; }
  soak(s, u);
  if (o.fell) hit.fell = o.fell;
  if (o.slid) hit.slid = true;
  if (o.blocker) hit.slammed = o.blocker;
  for (const [kind, dmg] of [["fall", o.fall], ["bump", o.bump]] as const) {
    if (!dmg || u.life !== "up") continue;
    const taken = absorb(u, dmg);
    if (dmg > taken) hit.shielded = (hit.shielded ?? 0) + dmg - taken;
    hit[kind] = taken;
    const hpBefore = u.hp;
    hurt(u, taken, hit);
    hit.damage += hpBefore - u.hp;
  }
  if (!o.at) return;
  const t = tileAt(s.map, o.at);
  if ((o.blocker === "crate" || o.blocker === "door") && t?.prop === o.blocker) {
    t.propHp = (t.propHp ?? 0) - o.splash;
    if (t.propHp <= 0) { delete t.prop; delete t.propHp; fx.push({ fx: "break", at: o.at }); }
  } else if (o.blocker === "barrel" && t?.prop === "barrel") {
    explode(s, o.at, fx, ground, hurtByTerrain);
  } else if (o.blocker === "unit" && o.splash) {
    const v = s.units.find((x) => x.id === o.other);
    if (!v || v.life !== "up") return;
    const h: Hit = { unit: v.id, damage: 0, heal: 0, crit: false, downed: false, died: false, revived: false, rooted: false };
    if (o.otherTo) { v.pos = { ...o.otherTo }; h.pushedTo = { ...o.otherTo }; }
    const taken = absorb(v, o.splash);
    if (o.splash > taken) h.shielded = o.splash - taken;
    if (o.landedOn) { h.fall = taken; h.crushed = true; } else h.bump = taken;
    const hpBefore = v.hp;
    hurt(v, taken, h);
    h.damage = hpBefore - v.hp;
    extra.push(h);
  }
}

/** Where things end up if `caster` uses `ab` on `target` now: units pushed and crates slid, with the damage a
    push into something adds, and barrels that would go off. Runs the cast on a copy; push results never depend
    on the roll, so this is exact for movement. */
export interface MovePreview {
  moves: { from: Pos; to: Pos; unit?: string; bump: number; fall: number; fell: number; slammed?: Blocker }[];
  blasts: Pos[];
  /** Units hurt by having someone slammed into them. */
  splashes: { unit: string; damage: number }[];
}
export function previewEffects(s: BattleState, caster: Unit, ab: Ability, target: Pos): MovePreview {
  const copy = structuredClone(s);
  const me = copy.units.find((u) => u.id === caster.id)!;
  const before = new Map(copy.units.map((u) => [u.id, { ...u.pos }]));
  const fx: TerrainFx[] = [];
  const hits = resolveCast(copy, me, ab, target, fx);
  const out: MovePreview = { moves: [], blasts: fx.filter((f) => f.fx === "explode" || f.fx === "flare").map((f) => f.at), splashes: [] };
  if (ab.push) for (const h of hits) {
    const from = before.get(h.unit)!, to = h.pushedTo ?? from;
    if (h.unit === caster.id || h.source) continue;
    // A unit slammed into or fallen on (not the one pushed) shows as a splash, plus a move if it was knocked aside.
    if (!areaTiles(ab, target).some((p) => samePos(p, from))) {
      out.splashes.push({ unit: h.unit, damage: (h.bump ?? 0) + (h.fall ?? 0) });
      if (h.pushedTo) out.moves.push({ from, to, unit: h.unit, bump: 0, fall: 0, fell: 0 });
      continue;
    }
    // A push stopped early by a wall, a unit or a step hurts PUSH_HIT per tile it could not travel; drops add a fall.
    out.moves.push({ from, to, unit: h.unit, bump: h.bump ?? 0, fall: h.fall ?? 0, fell: h.fell ?? 0, ...(h.slammed ? { slammed: h.slammed } : {}) });
  }
  for (const f of fx) if (f.fx === "slide") out.moves.push({ from: f.at, to: f.to, bump: 0, fall: 0, fell: 0 });
  // A thrown crate's hit on whoever was in its way, and a pushed object's.
  if (ab.throwProp) for (const h of hits) if (h.bump && !h.source) out.splashes.push({ unit: h.unit, damage: h.bump });
  for (const h of hits) if (h.source === "impact") out.splashes.push({ unit: h.unit, damage: h.damage });
  return out;
}
