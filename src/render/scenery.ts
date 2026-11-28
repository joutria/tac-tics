/* Which rock and tree pictures the board shows. Each region has its own set, cut from the Ninja Adventure tilesets
   (CC0) by tools/pack-art.py: the town's green woods and grey and brown rocks, the frozen reservoir's snowy trees and
   stones, the Sap Hollow's mossy and dead trees, the mines' gem-studded rock and Sap crystals. Each rock or tree picks one by where it stands (sceneryLook), so a map looks the
   same every time; a rock keeps its picture when it rolls. Rocks come in three sizes, each with its own pictures. */
import { rockSizeOf, sceneryLook, type Pos, type RockSize, type Tile } from "../engine/grid";
import { FOOT, PACK_ROCKS, PACK_TREES } from "./pack-art";

export type Biome = "town" | "frost" | "hollow" | "mine";

/** A picture and the pixel (at 1x) that sits on the tile's centre. */
interface Look { key: string; ax: number; ay: number }

const look = (key: string): Look => { const [ax, ay] = FOOT[key] ?? [8, 14]; return { key, ax, ay }; };

/** The Ninja Adventure pack's own rock and tree (the first ones the board had) stay in the town's mix. */
const PACK_ROCK: Look = { key: "obj-rock", ax: 9, ay: 15 };
const PACK_TREE: Look = { key: "obj-tree", ax: 16, ay: 28 };

/** Rock pictures by region and size (small stone, medium rock, big boulder: grid.ts RockSize). */
const bySize = (biome: Biome, extra: Partial<Record<RockSize, Look[]>> = {}): Record<RockSize, Look[]> => {
  const r = PACK_ROCKS[biome]!;
  return { s: [...(extra.s ?? []), ...r.s.map(look)], m: [...(extra.m ?? []), ...r.m.map(look)], l: [...(extra.l ?? []), ...r.l.map(look)] };
};
export const ROCKS: Record<Biome, Record<RockSize, Look[]>> = {
  town: bySize("town", { m: [PACK_ROCK] }),
  frost: bySize("frost"),
  hollow: bySize("hollow"),
  mine: bySize("mine"),
};
export const TREES: Record<Biome, Look[]> = {
  town: [PACK_TREE, PACK_TREE, ...PACK_TREES.town!.map(look)],
  frost: PACK_TREES.frost!.map(look),
  hollow: PACK_TREES.hollow!.map(look),
  mine: PACK_TREES.mine!.map(look),
};

/** The props cut from the same pack (crates, barrels, the gate, camp things), drawn by iso.ts. */
export const PROP_IMAGES = Object.keys(FOOT).filter((k) => /^(obj|flat)-/.test(k));

/** Every picture above, for loadImages. */
export const SCENERY_IMAGES: string[] = [...new Set([...[...Object.values(ROCKS).flatMap((r) => Object.values(r)), ...Object.values(TREES)].flat().map((l) => l.key), ...PROP_IMAGES])];

/** The region a map belongs to, from its id (travel strips carry their region in theirs). */
export function biomeOf(mapId: string): Biome {
  if (/hollow/.test(mapId)) return "hollow";
  if (/shore|spillway|reservoir/.test(mapId)) return "frost";
  if (/mine|shaft|forge|seam|heart/.test(mapId)) return "mine";
  return "town";
}

/** The picture for the rock or tree on tile `t` at `p`. */
export function sceneryFor(kind: "rock" | "tree", mapId: string, t: Tile, p: Pos): Look {
  const list = kind === "rock" ? ROCKS[biomeOf(mapId)][rockSizeOf(t)] : TREES[biomeOf(mapId)];
  return list[sceneryLook(t, p, list.length)]!;
}
