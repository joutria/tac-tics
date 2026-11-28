/* Enemy AI: utility scoring with one turn of lookahead.
   For the active unit it weighs every tile it can walk to and every ability it could use from there, then where
   to stand afterwards. Standing spots are scored by the damage the players could deal there on their next turn,
   counting only abilities that will be off cooldown (so foes strike while your big abilities are recharging),
   with line of sight and height (so they hide behind obstacles and look for high ground). It also reads how the
   players have been fighting this battle and adapts. It uses no randomness, so saves and co-op replay it exactly. */
import { inWater, nativeSwimmer, swimProblem } from "./swim";
import { ABILITIES, type Ability } from "../data/abilities";
import { abilityAvailable, areaTiles, damagePreview, directionBonus, guardAbility, hiddenFrom, maxRange, previewEffects, pushOutcome, pushTiles, stuck, throwOutcome, unitAbilities } from "./combat";
import { bodyGap, cellsOf, coversPos, manhattan, movable, NEIGHBOURS, nearestCell, Pos, samePos, sightBlock, tileAt } from "./grid";
import { BLAST_DAMAGE, OIL_BLAST, burning, charged, flareArea } from "./terrain";
import { reachable } from "./movement";
import { pullLever } from "./levers";
import { cowering, isBorder, yielding } from "./escape";
import { hasLineOfSight } from "./sight";
import { actionCost, manaCost, RULES } from "./rules";
import { statusOf, STATUS, type Status } from "./status";
import { activeUnit, applyCommand, BattleState, FACINGS, type Facing, bodiesInWay, Command, isFoe, moveRules, nearestOf, onMap, roundOf, sizeOf, unitAt, unitGap, type AiKind, type Temper, type Unit } from "./state";

interface Weights {
  /** How much a point of expected incoming damage hurts a standing spot. */
  caution: number;
  /** How much a point of damage this unit could deal from a spot next turn helps it. */
  offense: number;
  /** Preferred distance to the nearest enemy (0 = adjacent). */
  idealDistance: number;
  /** Cost per tile away from that distance. */
  spacing: number;
}

const WEIGHTS: Record<AiKind, Weights> = {
  caster: { caution: 0.8, offense: 1, idealDistance: 4, spacing: 2 },
  bruiser: { caution: 0.35, offense: 1.2, idealDistance: 1, spacing: 3 },
  skirmisher: { caution: 0.6, offense: 1, idealDistance: 2, spacing: 2 },
};

/** How a foe's temper bends its AiKind weights. Party units in the simulator have no temper and play as before. */
interface TemperRule {
  /** Multiplies caution. */
  caution: number;
  /** Multiplies the value of attacking this turn, against the safety of not attacking. */
  attack: number;
  /** Bonus for standing behind (full) or beside (half) the nearest enemy. */
  flank: number;
  /** Takes cover and tall grass into account. */
  hides: boolean;
}
export const TEMPERS: Record<Temper, TemperRule> = {
  bold: { caution: 0.4, attack: 1.5, flank: 1, hides: false },
  flanker: { caution: 0.6, attack: 1.3, flank: 6, hides: false },
  steady: { caution: 0.8, attack: 1.2, flank: 2, hides: true },
  wary: { caution: 1, attack: 1, flank: 0, hides: true },
};
const NO_TEMPER: TemperRule = { caution: 1, attack: 1, flank: 0, hides: true };
const temperOf = (u: Unit) => (u.temper ? TEMPERS[u.temper] : NO_TEMPER);
/** From this round on everyone grows bolder each round, so nobody waits forever. */
export const BOLD_FROM_ROUND = 3;

const key = (p: Pos) => `${p.x},${p.y}`;
const avg = (r: { min: number; max: number }) => (r.min + r.max) / 2;

/** Can an ability cast from `at` reach `to` (range with height, line of sight)? Ignores who stands there. A caster
    of `size` 2 (a giant, `at` its corner) casts from its tile closest to `to`. */
function reaches(s: BattleState, ab: Ability, at: Pos, to: Pos, ignore: string[], size = 1): boolean {
  const from = nearestCell(at, size, to);
  const d = manhattan(from, to);
  if (d < ab.range[0] || d > maxRange(s, ab, from, to)) return false;
  if (!ab.los || d === 0) return true;
  return hasLineOfSight(s.map, from, to, bodiesInWay(s, ignore, to));
}

/** Can it reach any tile of a body of `size` standing at `spot`? */
const reachesBody = (s: BattleState, ab: Ability, at: Pos, spot: Pos, size: number, ignore: string[], casterSize = 1) =>
  cellsOf(spot, size).some((c) => reaches(s, ab, at, c, ignore, casterSize));

/** Expected damage the players could deal to `u` if it stood on `spot`, on their next turns. */
function threatAt(s: BattleState, u: Unit, spot: Pos, enemyReach: Map<string, Pos[]>): number {
  let total = 0;
  for (const h of s.units) {
    if (h.life !== "up" || !isFoe(h, u) || cowering(h)) continue;
    let best = 0;
    for (const id of h.abilities) {
      const ab = ABILITIES[id]!;
      if (!ab.damage || h.cooldowns[id] || !canAffordNext(h, ab)) continue; // learned: abilities on cooldown are not a threat next turn
      const dummy = { ...u, pos: spot };
      for (const from of enemyReach.get(h.id) ?? [h.pos]) {
        if (!reachesBody(s, ab, from, spot, sizeOf(u), [h.id, u.id], sizeOf(h)) || hiddenFrom(s, h, dummy, from)) continue;
        const hitsPerTurn = Math.min(ab.perTurn, Math.floor(h.maxAp / actionCost(ab)));
        best = Math.max(best, avg(damagePreview(s, h, dummy, ab, from)) * hitsPerTurn);
      }
    }
    total += best;
  }
  return total;
}

/** Will the unit have the mana for `ab` when its next turn starts? */
const canAffordNext = (u: Unit, ab: Ability) => manaCost(ab) <= Math.min(u.maxMana, (u.mana ?? 0) + RULES.mana.regen + (u.regen ?? 0)) || !manaCost(ab);

/** Damage this unit could deal next turn if it stood on `spot`: in reach now, or a short walk away. */
function offenseAt(s: BattleState, u: Unit, spot: Pos): number {
  let best = 0;
  for (const id of u.abilities) {
    const ab = ABILITIES[id]!;
    if (!ab.damage || (u.cooldowns[id] ?? 0) > 1 || !canAffordNext(u, ab)) continue;
    const wet = !!swimProblem(s.map, u, ab, spot);
    for (const o of s.units) {
      if (o.life !== "up" || !isFoe(u, o)) continue;
      const dmg = avg(damagePreview(s, u, o, ab, spot));
      if (!wet && reachesBody(s, ab, spot, o.pos, sizeOf(o), [u.id], sizeOf(u))) best = Math.max(best, dmg);
      else if (bodyGap(spot, sizeOf(u), o.pos, sizeOf(o)) <= u.maxMp + ab.range[1]) best = Math.max(best, dmg * 0.6);
    }
  }
  return best;
}

function positionScore(s: BattleState, u: Unit, spot: Pos, enemyReach: Map<string, Pos[]>, w: Weights): number {
  const tr = temperOf(u);
  const threat = threatAt(s, u, spot, enemyReach);
  const hpRatio = u.hp / u.maxHp;
  // Hurt units play safer; long fights make everyone bolder, so nobody hides forever.
  const late = Math.max(0, roundOf(s) - BOLD_FROM_ROUND);
  const enemies = s.units.filter((h) => h.life === "up" && isFoe(h, u));
  // When a friend is already trading blows, the rest commit instead of hanging back.
  const engaged = s.units.some((f) => f.id !== u.id && f.life === "up" && !isFoe(f, u) && enemies.some((h) => unitGap(h, f) <= 1));
  const gapTo = (h: Unit) => bodyGap(h.pos, sizeOf(h), spot, sizeOf(u));
  const caution = w.caution * tr.caution * (hpRatio < 0.5 ? 1.6 : 1) * Math.max(0.1, 1 - late * 0.15) * (engaged && u.temper ? 0.7 : 1);
  const offense = offenseAt(s, u, spot) * w.offense;
  const near = enemies.reduce<Unit | undefined>((b, h) => (!b || gapTo(h) < gapTo(b) ? h : b), undefined);
  const nearest = near ? gapTo(near) : 99;
  // Adapting: against players who keep fighting from range, everyone presses in; against melee, casters back off.
  const style = s.habits.ranged - s.habits.melee;
  let ideal = w.idealDistance;
  if (style >= 3) ideal = Math.max(1, ideal - 1);
  if (style <= -3 && w.idealDistance > 1) ideal += 1;
  const spacing = Math.abs(nearest - ideal) * w.spacing;
  const height = (tileAt(s.map, spot)?.h ?? 0) * (tr.hides ? 3 : 1.5);
  // Cover next to it, or tall grass to hide in (ranged attackers lose it from beyond HIDE_RANGE). Bold foes and
  // flankers do not care.
  const cover = !tr.hides ? 0 : (NEIGHBOURS.some((d) => { const t = tileAt(s.map, { x: spot.x + d.x, y: spot.y + d.y }); return !!t && sightBlock(t) > 0; }) ? 2 : 0)
    + (tileAt(s.map, spot)?.terrain === "tallgrass" ? 1 : 0);
  // Flankers work round to the back or side of the nearest enemy.
  const flank = near && nearest <= Math.max(2, ideal) ? (directionBonus(near, nearestCell(spot, sizeOf(u), nearestOf(near, spot))) - 1) * 4 * tr.flank : 0;
  // Fire under its feet, or a barrel next to it that the players could set off.
  // Sap hurts the party and feeds foes; oil could go up; charged water may stun.
  const ground = tileAt(s.map, spot);
  const hazard = (burning(s, ground) ? 8 : 0)
    + (nearBarrel(s, spot) ? BLAST_DAMAGE * 0.5 : 0)
    + (ground?.surface === "sap" ? (u.team === "heroes" ? 6 : -4) : 0)
    + (ground?.surface === "oil" ? 2 : 0)
    + (NEIGHBOURS.some((d) => charged(s, tileAt(s.map, { x: spot.x + d.x, y: spot.y + d.y }))) ? 4 : 0)
    // Swimming: no footing, fewer moves, and the water may carry a bolt. Water creatures do not mind.
    + (inWater(s.map, u, spot) && !nativeSwimmer(u) ? 3 + (charged(s, ground) ? 6 : 0) : 0)
    + guardDanger(s, u, spot);
  return -threat * caution + offense - spacing + height + cover + flank - nearest * late - hazard;
}

/** An enemy on Guard next to `spot` would strike on the way in: its average hit (approximate, ignores the path). */
function guardDanger(s: BattleState, u: Unit, spot: Pos): number {
  let v = 0;
  for (const g of s.units) {
    if (!g.guard || g.life !== "up" || !isFoe(g, u) || bodyGap(g.pos, sizeOf(g), spot, sizeOf(u)) !== 1) continue;
    if (unitGap(g, u) === 1) continue; // already next to it: no hit
    const d = ABILITIES[g.guard]?.damage;
    if (d) v += (d.min + d.max) / 2;
  }
  return v;
}

/** Value of casting `ab` on `target` from `from`: expected damage, kills, finishing downed foes, healing. */
const nearBarrel = (s: BattleState, p: Pos) => {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(s.map, { x: p.x + dx, y: p.y + dy })?.prop === "barrel") return true;
  return false;
};

/** Setting off a barrel: the blast's damage on enemies around it, minus on friends (the caster counts too). */
function blastValue(s: BattleState, u: Unit, at: Pos, from: Pos): number {
  const area: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) area.push({ x: at.x + dx, y: at.y + dy });
  return areaValue(s, u, area, from, BLAST_DAMAGE);
}

/** `dmg` and a Burn to everyone on `area`: plus for enemies, minus for friends (the caster, from `from`, too). */
function areaValue(s: BattleState, u: Unit, area: Pos[], from: Pos, dmg: number): number {
  let v = 0;
  for (const o of s.units) {
    if (o.life !== "up") continue;
    const here = o.id === u.id ? from : o.pos;
    if (!area.some((q) => coversPos(here, sizeOf(o), q))) continue;
    v += isFoe(u, o) ? Math.min(dmg, o.hp) + 3 + (dmg >= o.hp ? 25 : 0) : -(dmg * 1.5 + 5);
  }
  return v;
}

/** How the party's side plays when the AI runs it (the simulator): `mercy` spares yielding foes. */
export interface AiOptions { mercy?: boolean; /** Skip turning at the end of a turn (the sim's --noface, to compare). */ noFace?: boolean }

/** Battle goals (goals.ts): foes go for a survivor, and the party for a courier before it gets away. */
const GOAL_TARGET = { ward: 14, runner: 22 };
const goalTarget = (o: Unit) => (o.ward ? GOAL_TARGET.ward : o.runner ? GOAL_TARGET.runner : 0);

function actionValue(s: BattleState, u: Unit, ab: Ability, from: Pos, target: Pos, opts: AiOptions = {}): number {
  let v = 0;
  if (ab.spare) { const o = unitAt(s, target); return opts.mercy && o && yielding(o) ? 30 : 0; }
  if (ab.throwProp) {
    // A thrown crate hurts whoever it hits; a thrown barrel blows up where it lands.
    const o = throwOutcome(s, u, from, target);
    if (o.kind === "barrel") return blastValue(s, u, o.land, from);
    const hit = o.unit ? s.units.find((x) => x.id === o.unit) : undefined;
    if (!hit) return 0;
    return isFoe(u, hit) ? Math.min(o.damage, hit.hp) + (o.damage >= hit.hp ? 25 : 0) : -(o.damage * 1.5 + 5);
  }
  if (ab.push && ab.area === "single" && movable(tileAt(s.map, target)?.prop) && !unitAt(s, target)) return objectPushValue(s, u, ab, from, target);
  let flared = false;
  const seen = new Set<string>(); // a giant under several tiles of the area counts once
  for (const p of areaTiles(ab, target)) {
    if ((ab.damage || ab.element === "fire") && tileAt(s.map, p)?.prop === "barrel") v += blastValue(s, u, p, from);
    if (ab.element === "fire" && tileAt(s.map, p)?.surface === "oil" && !flared) { flared = true; v += areaValue(s, u, flareArea(s, p), from, OIL_BLAST); }
    const o = unitAt(s, p);
    if (!o || seen.has(o.id)) continue;
    seen.add(o.id);
    const enemy = isFoe(u, o);
    if (ab.alliesOnly && enemy) continue;
    if (ab.foesOnly && !enemy) continue;
    if (ab.cleanse && !enemy && o.life === "up") v += 5 * o.statuses.filter((x) => x.turns > 0 && !["shield", "regen"].includes(x.id)).length;
    if (ab.damage) {
      const dmg = avg(damagePreview(s, u, o, ab, from));
      if (enemy) {
        if (o.life === "downed") v += dmg > 0 ? 45 : 0;
        else v += Math.min(dmg, o.hp) + (dmg >= o.hp ? 25 : 0) + (1 - o.hp / o.maxHp) * 8 + (u.hunts === "healer" && isHealer(o) ? 12 : 0) + goalTarget(o);
      } else if (o.id !== u.id) v -= dmg * 1.5 + 5; // casters are spared by their own area attacks
    }
    if (ab.heal && !enemy && o.life === "up") v += Math.min(avg(ab.heal) * RULES.heal, o.maxHp - o.hp);
    if (ab.revive && !enemy && o.life === "downed") v += 40;
    if (ab.revive && !enemy && o.life === "up" && o.id !== u.id) v += (statusOf(o, "stun") ? 20 : 0) + (o.rooted ? 8 : 0);
    if (ab.root && enemy && o.life === "up") v += 6;
    if (ab.push && enemy && o.life === "up") {
      // What the push itself does: a fall or a slam is damage (and can down), and a shove that moves nothing is worthless.
      const out = pushOutcome(s, u, o, nearestCell(from, sizeOf(u), target), pushTiles(ab, u, o));
      const extra = Math.min(out.fall + out.bump, o.hp);
      const moved = !samePos(out.to, o.pos);
      v += extra + (out.fall + out.bump >= o.hp ? 25 : 0) + (ab.shove ? (moved ? 1 : -1) : 4);
      // Whoever it is slammed into or lands on, and a barrel it sets off.
      const hit = out.other ? s.units.find((x) => x.id === out.other) : undefined;
      if (hit && out.splash) v += isFoe(u, hit) ? Math.min(out.splash, hit.hp) : -(out.splash * 1.5 + 5);
      if (out.blocker === "barrel" && out.at) v += blastValue(s, u, out.at, from);
    }
    if (ab.status && o.life === "up" && (o.id !== u.id || !ab.damage)) v += statusValue(ab.status, o, enemy);
    if (ab.also && o.life === "up" && (o.id !== u.id || !ab.damage)) v += statusValue(ab.also, o, enemy);
  }
  const partner = ab.partnerStatus && ab.combo ? s.units.find((x) => x.id === ab.combo!.partner && x.life === "up") : undefined;
  if (partner) v += statusValue(ab.partnerStatus!, partner, false);
  return v;
}

/** Pushing a crate, barrel or rock: worth the damage it does to whoever it runs into, and any blast it sets off. */
function objectPushValue(s: BattleState, u: Unit, ab: Ability, from: Pos, target: Pos): number {
  const me = s.units.find((x) => x.id === u.id)!;
  const moved = samePos(me.pos, from) ? s : { ...s, units: s.units.map((x) => (x.id === u.id ? { ...x, pos: { ...from } } : x)) };
  const fx = previewEffects(moved, { ...me, pos: { ...from } }, ab, target);
  let v = 0;
  for (const sp of fx.splashes) {
    const o = s.units.find((x) => x.id === sp.unit);
    if (!o || !sp.damage) continue;
    if (isFoe(u, o)) v += o.life === "downed" ? 45 : Math.min(sp.damage, o.hp) + (sp.damage >= o.hp ? 25 : 0);
    else v -= sp.damage * 1.5 + 5;
  }
  for (const b of fx.blasts) v += blastValue(s, u, b, from);
  return v;
}

/** What leaving a status on `o` is worth, in points of damage. Bad ones help on enemies and hurt on friends. */
function statusValue(st: Status, o: Unit, enemy: boolean): number {
  const good = STATUS[st.id].good;
  if (good === enemy) return enemy ? -st.power : -6; // a buff on a foe, or a debuff on a friend
  if (statusOf(o, st.id)) return 1; // already has it: refreshing is worth little
  switch (st.id) {
    case "burn": case "poison": return Math.min(st.power * st.turns, o.hp) * 0.8;
    case "stun": return 18;
    case "slow": return st.power * 3;
    case "weaken": return 8;
    case "shield": return o.hp < o.maxHp ? st.power * 0.6 : st.power * 0.3;
    case "regen": return Math.min(st.power * st.turns, o.maxHp - o.hp + st.power) * 0.6;
  }
}

const isHealer = (o: Unit) => o.abilities.some((id) => !!ABILITIES[id]?.heal);

function candidateTargets(s: BattleState, ab: Ability): Pos[] {
  if (ab.teleport) return [];
  const spots = new Map<string, Pos>();
  for (const o of s.units) {
    if (!onMap(o)) continue;
    // Every tile of a giant can be aimed at (the closest one may be the only one in reach).
    for (const c of cellsOf(o.pos, sizeOf(o))) spots.set(key(c), c);
    if (ab.area === "square1") for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const p = { x: o.pos.x + dx, y: o.pos.y + dy }; spots.set(key(p), p); }
    else if (ab.area !== "single") for (const d of NEIGHBOURS) { const p = { x: o.pos.x + d.x, y: o.pos.y + d.y }; spots.set(key(p), p); }
  }
  if (ab.throwProp) s.map.tiles.forEach((t, i) => { if (t.prop === "crate" || t.prop === "barrel") { const p = { x: i % s.map.w, y: Math.floor(i / s.map.w) }; spots.set(key(p), p); } });
  if (ab.push && ab.area === "single") s.map.tiles.forEach((t, i) => { if (movable(t.prop)) { const p = { x: i % s.map.w, y: Math.floor(i / s.map.w) }; spots.set(key(p), p); } });
  if (ab.damage) s.map.tiles.forEach((t, i) => { if (t.prop === "barrel") { const p = { x: i % s.map.w, y: Math.floor(i / s.map.w) }; spots.set(key(p), p); } });
  return [...spots.values()];
}

function enemyReachMap(s: BattleState, u: Unit): Map<string, Pos[]> {
  const m = new Map<string, Pos[]>();
  for (const h of s.units) {
    if (h.life !== "up" || !isFoe(h, u)) continue;
    const rules = { ...moveRules(s, h), mp: h.maxMp, blocked: (p: Pos) => { const o = unitAt(s, p); return !!o && o.id !== h.id && o.id !== u.id; } };
    m.set(h.id, [h.pos, ...[...reachable(s.map, h.pos, rules).values()].map((r) => r.path[r.path.length - 1]!)]);
  }
  return m;
}

interface Plan { value: number; moveTo: Pos | null; ability: string | null; target: Pos | null }

/** How many (unit, foe) pairs on each side can close to striking distance within two turns' walk. */
function reachPairs(s: BattleState, side: Unit): { ours: number; theirs: number } {
  let ours = 0, theirs = 0;
  const up = s.units.filter((o) => o.life === "up" && onMap(o));
  for (const h of up) {
    const ends = new Set<string>([key(h.pos)]);
    for (const r of reachable(s.map, h.pos, { ...moveRules(s, h), mp: h.maxMp * 2 }).values()) ends.add(key(r.path[r.path.length - 1]!));
    for (const o of up) {
      if (!isFoe(h, o)) continue;
      const near = cellsOf(o.pos, sizeOf(o)).some((c) => NEIGHBOURS.some((d) => ends.has(key({ x: c.x + d.x, y: c.y + d.y }))));
      if (!near) continue;
      if (isFoe(h, side)) theirs++; else ours++;
    }
  }
  return { ours, theirs };
}

/** What pulling the lever at `at` is worth to `u`: a gate shut or a bridge raised in the party's face, or a way
    opened to it, counted as pairs that can (or no longer can) come to blows. Bruisers want ways opened, everyone
    else would rather cut the enemy off. */
export const LEVER_PAIR_VALUE = 4;
function leverValue(s: BattleState, u: Unit, at: Pos): number {
  const before = reachPairs(s, u);
  const after = structuredClone(s);
  pullLever(after, at, []);
  const now = reachPairs(after, u);
  const bold = u.ai === "bruiser" ? 1.2 : 0.8;
  return LEVER_PAIR_VALUE * ((now.ours - before.ours) * bold - (now.theirs - before.theirs) * (2 - bold));
}

/** What a blow on the wooden door at `at` is worth to `u`: the pairs that could come to blows once it is broken
    (weighed like a lever), times the share of the door this blow takes off. Bruisers break doors to get at the
    party; the others would sooner keep one shut. */
function doorValue(s: BattleState, u: Unit, at: Pos, dmg: number): number {
  const t = tileAt(s.map, at);
  if (t?.prop !== "door") return 0;
  const before = reachPairs(s, u);
  const after = structuredClone(s);
  const gone = tileAt(after.map, at)!;
  delete gone.prop; delete gone.propHp;
  const now = reachPairs(after, u);
  const bold = u.ai === "bruiser" ? 1.2 : 0.8;
  const opened = LEVER_PAIR_VALUE * ((now.ours - before.ours) * bold - (now.theirs - before.theirs) * (2 - bold));
  return opened * Math.min(1, dmg / Math.max(1, t.propHp ?? 1));
}

/** The best next step for the active unit: a move and a cast, or a final reposition (ability null). */
export function bestStep(s: BattleState, opts: AiOptions = {}): Plan {
  const u = activeUnit(s);
  const w = WEIGHTS[u.ai ?? "skirmisher"];
  const tr = temperOf(u);
  const enemyReach = enemyReachMap(s, u);
  const posCache = new Map<string, number>();
  const posScore = (p: Pos) => {
    const k = key(p);
    if (!posCache.has(k)) posCache.set(k, positionScore(s, u, p, enemyReach, w));
    return posCache.get(k)!;
  };
  const rules = moveRules(s, u);
  const spots: { p: Pos; cost: number }[] = [{ p: u.pos, cost: 0 }, ...[...reachable(s.map, u.pos, rules).values()].map((r) => ({ p: r.path[r.path.length - 1]!, cost: r.cost }))];
  const bestAfter = (from: Pos, mpLeft: number) => {
    let best = posScore(from);
    if (mpLeft > 0) for (const r of reachable(s.map, from, { ...rules, mp: mpLeft }).values()) best = Math.max(best, posScore(r.path[r.path.length - 1]!));
    return best;
  };

  // Doing nothing but repositioning.
  let plan: Plan = { value: -Infinity, moveTo: null, ability: null, target: null };
  for (const sp of spots) {
    const v = posScore(sp.p);
    if (v > plan.value) plan = { value: v, moveTo: samePos(sp.p, u.pos) ? null : sp.p, ability: null, target: null };
  }
  const idle = plan.value;

  for (const id of unitAbilities(u)) {
    if (abilityAvailable(u, id)) continue;
    const ab = ABILITIES[id]!;
    if (ab.pull) {
      // A lever: worth the same from any tile next to it, so it is weighed once per lever.
      s.map.tiles.forEach((t, i) => {
        if (t.link?.kind !== "lever") return;
        const at = { x: i % s.map.w, y: Math.floor(i / s.map.w) };
        let worth: number | null = null;
        for (const sp of spots) {
          if (manhattan(sp.p, at) !== 1 || !reaches(s, ab, sp.p, at, [u.id], sizeOf(u))) continue;
          worth ??= leverValue(s, u, at);
          if (worth <= 0) return;
          const v = worth + bestAfter(sp.p, u.mp - sp.cost);
          if (v > plan.value && v > idle) plan = { value: v, moveTo: samePos(sp.p, u.pos) ? null : sp.p, ability: id, target: at };
        }
      });
      continue;
    }
    if (ab.damage && ab.area === "single" && (ab.target === "foe" || ab.target === "any")) {
      // A wooden door in the way: worth a blow if breaking it opens a way the unit wants.
      s.map.tiles.forEach((t, i) => {
        if (t.prop !== "door") return;
        const at = { x: i % s.map.w, y: Math.floor(i / s.map.w) };
        let worth: number | null = null;
        for (const sp of spots) {
          if (!reaches(s, ab, sp.p, at, [u.id], sizeOf(u))) continue;
          worth ??= doorValue(s, u, at, ab.damage!.max) * tr.attack;
          if (worth <= 0) return;
          const v = worth + bestAfter(sp.p, u.mp - sp.cost);
          if (v > plan.value && v > idle) plan = { value: v, moveTo: samePos(sp.p, u.pos) ? null : sp.p, ability: id, target: at };
        }
      });
    }
    const targets = candidateTargets(s, ab);
    for (const sp of spots) {
      if (swimProblem(s.map, u, ab, sp.p)) continue;
      for (const t of targets) {
        if (!reaches(s, ab, sp.p, t, [u.id], sizeOf(u))) continue;
        const occupant = unitAt(s, t);
        if (occupant && hiddenFrom(s, u, occupant, sp.p)) continue;
        const pushable = !occupant && !!ab.push && ab.area === "single" && movable(tileAt(s.map, t)?.prop);
        if (ab.target === "foe" && !pushable && (!occupant || !isFoe(u, occupant))) continue;
        if (ab.target === "ally" && (!occupant || isFoe(u, occupant) || occupant.life !== "up")) continue;
        if (ab.target === "downedAlly" && (!occupant || isFoe(u, occupant) || !(occupant.life === "downed" || (ab.revive && occupant.id !== u.id && stuck(occupant))))) continue;
        if (ab.target === "yielding" && (!occupant || !isFoe(u, occupant) || !yielding(occupant))) continue;
        let act = actionValue(s, u, ab, sp.p, t, opts);
        if (act <= 0) continue;
        if (ab.damage) act *= tr.attack;
        const v = act + bestAfter(sp.p, u.mp - sp.cost);
        if (v > plan.value && v > idle) plan = { value: v, moveTo: samePos(sp.p, u.pos) ? null : sp.p, ability: id, target: t };
      }
    }
  }
  return plan;
}

/** A retreating or fleeing unit heads for the nearest edge and leaves if it can reach it this turn.
    A retreating one still takes a shot first if it can do so without moving. */
function escapeTurn(start: BattleState, run: (c: Command) => boolean, now: () => BattleState) {
  const u = activeUnit(start), id = u.id;
  if (u.escape === "retreat") {
    const shot = bestStep(start);
    if (!shot.moveTo && shot.ability && shot.target) run({ t: "cast", unit: id, ability: shot.ability, target: shot.target });
  }
  const s = now();
  if (s.winner || s.active !== id) return;
  const me = activeUnit(s);
  // Reached the edge last turn: leave now.
  if (!me.moved && isBorder(s, me.pos)) { run({ t: "escape", unit: id }); return; }
  const edge = (p: Pos) => Math.min(p.x, p.y, s.map.w - 1 - p.x, s.map.h - 1 - p.y);
  let best: { p: Pos; d: number; cost: number } = { p: me.pos, d: edge(me.pos), cost: 0 };
  for (const r of reachable(s.map, me.pos, moveRules(s, me)).values()) {
    const p = r.path[r.path.length - 1]!, d = edge(p);
    if (d < best.d || (d === best.d && r.cost < best.cost)) best = { p, d, cost: r.cost };
  }
  if (!samePos(best.p, me.pos)) run({ t: "move", unit: id, to: best.p });
}

function guardWorth(s: BattleState, me: Unit): boolean {
  if (!guardAbility(me) || (inWater(s.map, me) && !nativeSwimmer(me))) return false;
  return s.units.some((o) => o.life === "up" && isFoe(me, o) && unitGap(o, me) > 1 && unitGap(o, me) <= o.maxMp + 1);
}

/** The way to face at the end of a turn (FFTA's Wait): the side that leaves the fewest foes at its back or side,
    the nearest ones counting most. Ties keep the way it already faces. Also the player's suggested facing. */
/** Turning at the end of a turn, unless the sim asks for the old way (facing only where it last stepped or struck). */
const faceCmd = (s: BattleState, opts: AiOptions): { face?: Facing } => {
  if (opts.noFace) return {};
  const u = activeUnit(s), f = bestFacing(s, u);
  return f === u.facing ? {} : { face: f };
};

export function bestFacing(s: BattleState, u: Unit): Facing {
  const foes = s.units.filter((o) => o.life === "up" && isFoe(u, o));
  let best = u.facing, bestScore = Infinity;
  for (const f of [u.facing, ...FACINGS.filter((x) => x !== u.facing)]) {
    const me = { ...u, facing: f };
    let score = 0;
    for (const o of foes) {
      const gap = Math.max(1, unitGap(o, u));
      score += (directionBonus(me, nearestCell(o.pos, sizeOf(o), nearestOf(u, o.pos))) - 1) / (gap * gap);
    }
    if (score < bestScore - 1e-9) { best = f; bestScore = score; }
  }
  return best;
}

/** Plays the active unit's whole turn and returns the commands, ending with endTurn (or escape). */
export function planTurn(start: BattleState, opts: AiOptions = {}): Command[] {
  const cmds: Command[] = [];
  let s = start;
  const id = activeUnit(s).id;
  const run = (c: Command) => { const r = applyCommand(s, c); if (r.ok) { s = r.state; cmds.push(c); return true; } return false; };
  // Under the white flag and not running: it stops fighting and waits to see what the party does.
  if (cowering(activeUnit(s))) { run({ t: "endTurn", unit: id }); return cmds; }
  if (activeUnit(s).escape !== "none") {
    escapeTurn(s, run, () => s);
    if (!s.winner && s.active === id) run({ t: "endTurn", unit: id });
    return cmds;
  }
  for (let i = 0; i < 8 && !s.winner && s.active === id; i++) {
    const plan = bestStep(s, opts);
    if (plan.moveTo) run({ t: "move", unit: id, to: plan.moveTo });
    if (!plan.ability || !plan.target) break;
    if (!run({ t: "cast", unit: id, ability: plan.ability, target: plan.target })) break;
  }
  if (!s.winner && s.active === id) {
    // Spend leftover MP on the safest spot.
    const plan = bestStep({ ...s, units: s.units.map((u) => (u.id === id ? { ...u, ap: 0 } : u)) });
    if (plan.moveTo) run({ t: "move", unit: id, to: plan.moveTo });
    // Guard when an enemy could walk up to it before its next turn; otherwise keep the shorter delay.
    if (!s.winner && s.active === id && guardWorth(s, activeUnit(s))) run({ t: "guard", unit: id, ...faceCmd(s, opts) });
    if (!s.winner && s.active === id) run({ t: "endTurn", unit: id, ...faceCmd(s, opts) });
  }
  return cmds;
}
