#!/usr/bin/env python3
"""Cut the board's scenery and props out of the Ninja Adventure tilesets (CC0, the pack the board tiles come from).

  python3 -I tools/pack-art.py <download-dir>

<download-dir> must hold these sheets from the full Ninja Adventure Asset Pack by Pixel-boy and AAA (CC0 1.0,
https://pixel-boy.itch.io/ninja-adventure-asset-pack, folder Backgrounds/Tilesets/). A mirror that the cloud can reach:
https://media.githubusercontent.com/media/series-ai/jam-ready-assets/HEAD/ninja-adventure/2D/top-down-rpg/Backgrounds/Tilesets/<name>

  TilesetNature.png  TilesetVillageAbandoned.png  TilesetHouse.png  TilesetElement.png  tileset_camp.png

Every sprite is cropped from a box on a sheet, trimmed to its pixels and given a soft shadow under its foot; nothing is
redrawn. A few are put together from pack pieces: the mines' Sap crystal clusters (three crystal sprites), the closed
gate (the pack's iron gateway with a run of its own fence bars across the opening), the wooden door (the pack's house
door cut out of its wall) and the charred stump (the pack's
stump, darkened). Writes public/art/iso/<key>.png at the pack's 1x size (the board draws them at 2x) and
src/render/pack-art.ts, which lists each picture's foot pixel and which rocks and trees each region uses."""
import os
import sys
from PIL import Image, ImageDraw, ImageEnhance

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "public", "art", "iso")
TS = os.path.join(ROOT, "src", "render", "pack-art.ts")
SHADOW = (20, 27, 27, 80)


def trim(im):
    box = im.getbbox()
    return im.crop(box) if box else im


def with_shadow(im, foot=3, scale=0.62):
    """Pad the sprite and lay a soft oval shadow under its foot. Returns the picture and its foot pixel."""
    w, h = im.size
    pad = 2
    out = Image.new("RGBA", (w, h + pad), (0, 0, 0, 0))
    sh = Image.new("RGBA", out.size, (0, 0, 0, 0))
    rx, ry = max(3, w * scale / 2), max(2, min(4, w / 8))
    fy = h - foot + 1
    ImageDraw.Draw(sh).ellipse([w / 2 - rx, fy - ry, w / 2 + rx, fy + ry], fill=SHADOW)
    out.alpha_composite(sh)
    out.alpha_composite(im)
    return out, (w // 2, h - foot)


class Sheets:
    def __init__(self, folder):
        self.folder, self.cache = folder, {}

    def __call__(self, name, box):
        if name not in self.cache:
            self.cache[name] = Image.open(os.path.join(self.folder, name)).convert("RGBA")
        return trim(self.cache[name].crop(box))


NAT, VA, HOUSE, EL, CAMP = "TilesetNature.png", "TilesetVillageAbandoned.png", "TilesetHouse.png", "TilesetElement.png", "tileset_camp.png"

# Boxes on the sheets (x0, y0, x1, y1), in the sheets' own pixels.
TREES = {
    "town": [(NAT, (0, 0, 32, 32)), (NAT, (32, 0, 64, 32)), (NAT, (256, 0, 288, 32)), (NAT, (96, 0, 128, 32)),
             (NAT, (288, 0, 320, 32)), (NAT, (96, 128, 128, 160))],
    "frost": [(NAT, (128, 0, 160, 32)), (NAT, (160, 0, 192, 32)), (NAT, (192, 0, 224, 32)), (NAT, (64, 0, 96, 32))],
    "hollow": [(VA, (64, 96, 96, 128)), (VA, (64, 144, 96, 176)), (NAT, (64, 0, 96, 32)), (NAT, (224, 0, 256, 32))],
}
# Mines: clusters of the pack's crystals (orange is Sap; the pink one stands for the deep, purple Sap).
CRYSTAL = {"sap": (0, 224, 16, 240), "teal": (16, 224, 32, 240), "deep": (32, 224, 48, 240), "green": (48, 224, 64, 240)}
MINE_TREES = [["sap", "sap", "sap"], ["sap", "deep", "sap"], ["deep", "deep", "deep"]]

ROCKS = {
    "town": {"s": [(NAT, (272, 272, 288, 288)), (NAT, (288, 272, 304, 288)), (NAT, (304, 272, 320, 288)), (NAT, (272, 208, 288, 224))],
             "m": [(NAT, (256, 128, 288, 160)), (NAT, (208, 128, 240, 160))],
             "l": [(NAT, (240, 224, 272, 256)), (NAT, (240, 256, 272, 288)), (NAT, (240, 160, 272, 192))]},
    "frost": {"s": [(NAT, (64, 192, 80, 208)), (NAT, (80, 192, 96, 208)), (NAT, (144, 192, 160, 208)), (NAT, (128, 192, 144, 208))],
              "m": [(NAT, (112, 192, 128, 208)), (NAT, (96, 192, 112, 208)), (NAT, (160, 192, 176, 208))],
              "l": [(NAT, (0, 192, 32, 224)), (NAT, (32, 192, 64, 224))]},
    "hollow": {"s": [(VA, (48, 80, 64, 96)), (NAT, (288, 272, 304, 288)), (NAT, (304, 272, 320, 288))],
               "m": [(VA, (48, 56, 64, 80)), (NAT, (288, 144, 304, 160))],
               "l": [(NAT, (240, 224, 272, 256)), (NAT, (240, 256, 272, 288))]},
    "mine": {"s": [(NAT, (64, 224, 80, 240)), (NAT, (80, 224, 96, 240)), (NAT, (64, 240, 80, 256)), (NAT, (80, 256, 96, 272))],
             "m": [(NAT, (96, 224, 112, 240)), (NAT, (96, 240, 112, 256)), (NAT, (96, 272, 112, 288)), (NAT, (64, 272, 80, 288))],
             "l": [(NAT, (112, 224, 144, 256)), (NAT, (144, 224, 176, 256)), (NAT, (112, 256, 144, 288)), (NAT, (144, 256, 176, 288))]},
}

PROPS = {
    "obj-crate": (CAMP, (64, 80, 80, 96)),
    "obj-crate-hurt": (HOUSE, (320, 240, 336, 256)),   # the pack's open, lidless crate: a crate that has been broken into
    "obj-barrel": (HOUSE, (288, 232, 304, 256)),
    "obj-tent-0": (CAMP, (64, 0, 112, 48)),
    "obj-tent-1": (CAMP, (112, 0, 160, 48)),
    "obj-gate-open": (HOUSE, (172, 183, 197, 208)),
}


def wooden_door(get):
    """The pack's tall wooden house door, cut out of its wall: the wall's orange around the arch is dropped, and so is
    the dark wall edge left standing beside it."""
    door = get(HOUSE, (448, 80, 464, 111)).copy()
    px = door.load()
    w, h = door.size
    for y in range(h):
        for x in range(w):
            if px[x, y][:3] in ((243, 140, 76), (230, 106, 58)):
                px[x, y] = (0, 0, 0, 0)
    for y in range(h):
        for x in (0, w - 1):
            inward = x + 1 if x == 0 else x - 1
            if px[x, y][3] and px[inward, y][3] == 0:
                px[x, y] = (0, 0, 0, 0)
    return trim(door)


def crystal_cluster(get, kinds):
    """Three crystals from one foot: the middle one stands back and higher, the other two in front of it."""
    a, b, c = (get(NAT, CRYSTAL[k]) for k in kinds)
    w, h = 30, 26
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(b, ((w - b.width) // 2, 0))
    out.alpha_composite(a, (1, h - a.height))
    out.alpha_composite(c.transpose(Image.FLIP_LEFT_RIGHT), (w - c.width - 1, h - c.height))
    return trim(out)


def closed_gate(get):
    """The pack's gateway with a stretch of the same fence's bars (and rails) filling the opening."""
    gate = get(HOUSE, (172, 183, 197, 208)).copy()
    bars = get(HOUSE, (161, 194, 176, 208))
    gate.alpha_composite(bars, (5, gate.height - bars.height))
    return gate


# Things that lie flat on the ground are angled onto the tile like the board's ground tiles (tools/iso-tiles.py):
# turned 45 degrees and squashed to half height. These come out at screen size (drawn at 1x, not 2x).
FLAT = {
    "flat-firepit": (CAMP, (160, 48, 192, 80), 66),
    "flat-bedroll-0": (CAMP, (128, 80, 160, 112), 64),
    "flat-bedroll-1": (CAMP, (160, 80, 192, 112), 64),
}


def to_ground(square, width):
    big = square.resize((square.width * 4, square.height * 4), Image.NEAREST)
    rot = big.rotate(45, resample=Image.NEAREST, expand=True)
    return trim(rot.resize((width, width // 2), Image.NEAREST))


def charred(im):
    return ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(0.45)).enhance(0.55)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    get = Sheets(sys.argv[1])
    looks = {}

    def save(key, im, foot=3, shadow=True):
        pic, anchor = with_shadow(im, foot) if shadow else (im, (im.width // 2, im.height - foot))
        pic.save(os.path.join(OUT, f"{key}.png"))
        looks[key] = anchor

    for f in os.listdir(OUT):   # the old hand-drawn scenery goes; the lists below are the whole set
        if f.startswith(("rock-", "tree-")):
            os.remove(os.path.join(OUT, f))
    trees = {}
    for region, boxes in TREES.items():
        trees[region] = []
        for i, (sheet, box) in enumerate(boxes):
            save(f"tree-{region}-{i}", get(sheet, box), foot=4)
            trees[region].append(f"tree-{region}-{i}")
    trees["mine"] = []
    for i, kinds in enumerate(MINE_TREES):
        save(f"tree-mine-{i}", crystal_cluster(get, kinds), foot=2)
        trees["mine"].append(f"tree-mine-{i}")
    save("tree-mine-3", get(NAT, (64, 0, 96, 32)), foot=4)   # a dead tree in the mines' mouth
    trees["mine"].append("tree-mine-3")
    rocks = {}
    for region, by_size in ROCKS.items():
        rocks[region] = {}
        for z, boxes in by_size.items():
            rocks[region][z] = []
            for i, (sheet, box) in enumerate(boxes):
                save(f"rock-{region}-{i}-{z}", get(sheet, box), foot=2)
                rocks[region][z].append(f"rock-{region}-{i}-{z}")
    for key, (sheet, box) in PROPS.items():
        save(key, get(sheet, box), foot=2, shadow=not key.startswith("obj-bedroll"))
    for key, (sheet, box, width) in FLAT.items():
        im = to_ground(get(sheet, box), width)
        im.save(os.path.join(OUT, f"{key}.png"))
        looks[key] = (im.width // 2, im.height // 2)   # the middle of the angled square sits on the tile's centre
    save("obj-gate", closed_gate(get), foot=1)
    save("obj-door", wooden_door(get), foot=2)
    looks["obj-gate-open"] = (looks["obj-gate-open"][0], looks["obj-gate-open"][1] + 1)   # same foot as the closed gate
    stump = get(NAT, (64, 128, 80, 144))
    save("obj-stump", charred(stump), foot=3)

    lines = [
        "/* Generated by tools/pack-art.py from the Ninja Adventure tilesets (CC0). Do not edit by hand. */",
        "",
        "/** Each picture's foot: the pixel (at the sprite's own 1x size) that sits on the tile's centre. */",
        "export const FOOT: Record<string, [number, number]> = {",
        *[f'  "{k}": [{x}, {y}],' for k, (x, y) in sorted(looks.items())],
        "};",
        "",
        "/** Rock pictures by region and size (s, m, l). */",
        "export const PACK_ROCKS: Record<string, Record<\"s\" | \"m\" | \"l\", string[]>> = {",
        *[f'  {r}: {{ ' + ", ".join(f'{z}: [{", ".join(chr(34) + k + chr(34) for k in ks)}]' for z, ks in zs.items()) + " }," for r, zs in rocks.items()],
        "};",
        "",
        "/** Tree pictures by region (the mines' \"trees\" are Sap crystals). */",
        "export const PACK_TREES: Record<string, string[]> = {",
        *[f'  {r}: [{", ".join(chr(34) + k + chr(34) for k in ks)}],' for r, ks in trees.items()],
        "};",
        "",
    ]
    with open(TS, "w") as fh:
        fh.write("\n".join(lines))
    print(len(looks), "pictures; wrote", TS)


if __name__ == "__main__":
    main()
