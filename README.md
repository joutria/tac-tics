# Tac-tics

**A turn-based tactics roguelike for one or two players.** Grid fights on isometric maps with heights, water and
things to push (Dofus, Final Fantasy Tactics Advance), companions with their own voices, values and quests (Baldur's
Gate), and runs through three Sap-ruined regions that you can save and continue at any moment. It shares its world
with [Evolvlings](https://github.com/joutria/Evolvlings). Spanish and English. Free, made for friends.

**▶ Play it in the browser: https://joutria.github.io/tac-tics/** · Android app:
[tac-tics.apk](https://github.com/joutria/tac-tics/releases/tag/app-latest)

<p align="center"><img src="docs/screenshots/title.png" width="720" alt="Title screen"></p>

## Contents

- [What's in the game](#whats-in-the-game)
- [How to play](#how-to-play)
- [Controls](#controls) (keyboard, controller, phone)
- [Co-op: play with a friend](#co-op-play-with-a-friend)
- [Run it locally](#run-it-locally)
- [Rules in detail](#rules-in-detail)
- [Credits and licences](#credits-and-licences)

## What's in the game

### A run, start to finish

You start a run with one hero and a difficulty. Each region is a branching route of stops: battles, elites, rivals,
camp fires, shops and a boss at the end. Between stops the party walks a strip of the region's terrain to a fork with
one signpost per path. Recruit companions on the way (up to 4 fight at once, 6 travel with you), level up, pick perks,
gear and rewards, and carry what you unlocked into the next run. If the hero falls, the run is over.

<p align="center">
  <img src="docs/screenshots/travel-fork.png" width="560" alt="The party at a fork with three signposts">
  <img src="docs/screenshots/route-map.png" width="210" alt="The route map of a region">
</p>

### Three regions

| Region | What waits there |
| --- | --- |
| **The Sap-ruined town** | Meadows, ponds and ruins. Sap-touched creatures, goblins and human raiders, ogre brutes leading the elites, and the boss: a Sap-Swollen Cañín that fills 2x2 tiles in its lair, the Hollow. |
| **The Broken Reservoir** | Frozen shores and a spillway with a drawbridge; a floodgate can flood whole fights. Frost versions of the town's creatures, ratfolk thieves and storm mages, troll brutes, and the boss Broken Mira. |
| **The Sap Mines** | Shafts, forges and swapping gates under the mountain. Ember foes, natives like Tiznajo, Topacio and Petardín, the 2x2 Yunquerón, and the boss Blackened Forja in the Heart of the mine. |

<p align="center">
  <img src="docs/screenshots/mines-forge.png" width="400" alt="The forge map in the Sap Mines">
  <img src="docs/screenshots/mines-heart.png" width="400" alt="The Heart of the mine, the boss lair">
</p>

### Heroes and companions

- **Starting heroes** (pick one at the camp between runs): the **hero of Light** (magic, from the start), the
  **Vanguard** (fire, melee; opens after your first run) and the **Scout** (air, bow; opens after you clear the first
  region). Each has its own pair of jobs.
- **Companions** join at camp fires and after battles, two per region: **Remanso** and **Guijo** in the town,
  **Centella** and **Moheda** at the reservoir, **Eco** and **Ceniza** in the mines. Each one has values: they approve
  or disapprove of what you do (sparing, finishing foes, spending Sap shards...), can leave or come back as a rival,
  and has a personal quest with a good ending. Pairs of companions unlock combos.
- **Travellers from Evolvlings** cross over in later runs: **Tila**, the lamplighter, **Nim**, who draws maps, and
  **Unísona**, who only joins when Tila and Nim are both in the party.

<p align="center"><img src="docs/screenshots/camp-heroes.png" width="360" alt="The camp's Heroes station"></p>

### Battles

- One **move** and one **action** a turn, in any order, plus a free **quick action**. Heavy spells cost mana, which
  refills a little each turn. A turn timeline shows who acts next.
- **Height, facing and sight matter.** High ground hits harder and reaches farther, hits from behind hurt more, rocks,
  trees and crates block line of sight, tall grass hides you.
- **Interactive terrain.** Shove or hurl crates, barrels and boulders into foes, set oil on fire, freeze water, swim,
  pull **levers** to open **gates** or lower **drawbridges** (foes pull them too), and break or burn down **wooden
  doors** that block the way and the view.
- **A target card** (like FFTA) before every hit: damage, critical chance and HP before and after.
- **Mercy.** Foes under 25% HP raise a white flag. Spare them for gifts and help later, or finish them. Two meters,
  **Mercy / Severity** and **Purity / Sap**, follow your choices, open twin versions of the hero's cards and decide
  the ending.

<p align="center">
  <img src="docs/screenshots/battle.png" width="560" alt="A battle on the meadow">
  <img src="docs/screenshots/target-card.png" width="560" alt="The target card while aiming">
</p>

### Before each fight

- **Pre-battle talk.** The foes speak and march onto the field, then you **place your party** on the gold tiles.
- **Ambushes** skip that: a red warning, foes on your flanks, and they act first.
- **Battle goals** on some fights: **protect** a wounded survivor, **survive** for a few rounds, or **catch** a Sap
  courier before it gets away. Meeting the goal pays extra.

<p align="center">
  <img src="docs/screenshots/pre-battle-talk.png" width="400" alt="A foe talks before the fight">
  <img src="docs/screenshots/ambush.png" width="400" alt="Ambush warning">
</p>
<p align="center">
  <img src="docs/screenshots/goal-protect.png" width="400" alt="A protect goal: keep the survivor alive">
  <img src="docs/screenshots/levers.png" width="400" alt="A lever and two gates on the ruins map">
</p>

### Across runs

The camp between runs keeps your **starting kits**, **journal pages** opened by milestones, a **chronicle** of past
runs, the heroes you have unlocked, keepsakes from companions' good endings, and rivals from bad ones. The rival who
ended a run comes back as your **nemesis** in the next. Winning a Hard run opens the **Sap tiers**, harder steps on top
of Hard with a twist each.

## How to play

1. Open the game and press **New game** (or **Continue** to pick up a saved run). Choose **Easy**, **Normal** or **Hard**.
2. At each fork, pick a signpost. Battles, elites and rivals are fights; camp fires heal and let companions talk;
   shops sell gear. **Route map** (M) shows the whole region.
3. Before a fight, read the talk (tap to skip), place your party on the gold tiles and press **Fight!**
4. On your turn: tap a blue tile to **move**, or pick an ability and tap a red target to **act**. The first tap shows a
   preview (range, target card, where a pushed rock will stop); the second tap does it. **End turn**, then pick which
   way to face.
5. Win by downing every foe that still fights (or by meeting the goal). Downed allies can be helped up for 2 turns.
6. After a win, choose **Spare** or **Finish** for each foe left, take your rewards, and walk on. Beat the region's
   boss to go to the next one.

Every move is saved, so you can close the page at any time and **Continue** exactly where you were. **Undo** takes back
a move until you act; **Rewind** (1 per battle on Normal, 3 on Easy) takes back a whole turn. Hold any button or
ability (or hover it with a mouse) to read what it does.

## Controls

### Phone and tablet

The game is made to be played on a phone, on its side or upright.

| Do this | To |
| --- | --- |
| Tap a tile, unit or sign | Preview it (range, target card, path) |
| Tap it again, or **Confirm** | Do it |
| Hold a button, ability or unit | Read its help window |
| Drag with one finger | Pan the board |
| Pinch with two fingers | Zoom |
| ↺ ↻ buttons (top right) | Rotate the view |
| ☰ menu | Danger zone, flat view, sound, Español / English |

<p align="center">
  <img src="docs/screenshots/phone-side.png" width="560" alt="A battle on a phone on its side">
  <img src="docs/screenshots/phone-upright.png" width="190" alt="A battle on a phone held upright">
</p>

### Keyboard, mouse and controller

The mouse works like a finger (click to preview, click again to act, hover for help, wheel to zoom, drag to pan).

| | Keyboard | Controller (standard layout) |
| --- | --- | --- |
| Route map | M | Select / Back |
| Move between signs, nodes, panel buttons | Arrow keys | D-pad or left stick |
| Pick, confirm | Enter or Space | A |
| Back, cancel | Escape | B |
| Battle: move the tile cursor | Arrow keys (along the screen's diagonals) | D-pad |
| Battle: act on the cursor tile (first press previews, second acts) | Enter | A |
| Battle: choose an ability | 1 to 9, or Tab to cycle | X to cycle |
| Battle: end turn, then choose which way to face (arrows pick, press again to end) | T | Start |
| Battle: start the fight after placing the party | T | Start |
| Battle: rotate the view | Q / E | LB / RB |
| Battle: danger zone | | Y |
| Battle: Hold back on or off | H | LT |
| Talk: next line | Enter or T | A |
| After a win: Spare / Finish | Arrow keys, Enter | D-pad, A |
| Hero sheet: swap a card and its twin | Arrow keys, Enter | D-pad, A |
| Pick a sign at the fork | 1 to 3 | |

## Co-op: play with a friend

Two players share one journey over a direct link, each on their own device, and each leads half of the party.

**To host:**

1. On the title screen, open **Co-op** and press **Host a room**. You get a 4-letter **room code**.
2. Tell your friend the code. When they join, the screen says **Connected**.
3. Press **Play**. It starts a new journey, or continues yours if you have one saved.

**To join:**

1. On the title screen, open **Co-op**, type the host's code under **Room code** and press **Join**.
2. You play the host's journey; your own saved run stays untouched.

**While playing:** the host picks the path at forks; each player places and controls their own heroes (the host keeps
the leader, the rest alternate); foes are run by the host's game. Undo and rewind are off in co-op. If the friend
drops out, the host plays the whole party. A co-op journey is tied to that friend: after a reload it only carries on
when the same friend joins again (a new game leaves it behind).

<p align="center">
  <img src="docs/screenshots/coop-menu.png" width="260" alt="The Co-op menu">
  <img src="docs/screenshots/coop-host.png" width="260" alt="The host's room code">
  <img src="docs/screenshots/coop-guest.png" width="460" alt="The friend's view during a co-op battle">
</p>

Both devices need an internet connection; rooms connect through the free PeerJS service and then talk directly
(WebRTC). Some strict networks (offices, schools) block direct links.

## Run it locally

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone https://github.com/joutria/tac-tics.git
cd tac-tics
npm install
npm run dev        # play at the address Vite prints (http://localhost:5173)
npm run build      # production build in dist/ (type check + Vite)
npm run preview    # serve the production build
```

The game starts in Spanish or English from your browser's language; switch it from the ☰ menu. Add `?coop=local`
to the address to test co-op with two tabs of one browser (no internet needed).

For development:

```sh
npm test           # engine tests (Vitest)
npm run typecheck  # TypeScript
npm run check      # data checker: texts in both languages, abilities, elements, maps, art files
npm run simulate   # AI against AI over 200 fights, for balance
npm run simulate:run -- 100 normal --log sim.json   # whole AI runs, optionally written as a play log
npm run analyze -- playlog.json sim.json            # sum up play logs (exported from Stats, or from the simulator)
```

Every push to `master` is built and published to GitHub Pages by `.github/workflows/pages.yml`.

## Rules in detail

The full rules, for players who want the numbers and for anyone changing the game.

### Combat rules

- **Turn timeline.** Faster units act sooner and more often. A turn where you only move (no action used) comes back sooner. **Wait** passes your turn, before you move or act, to act right after the next character.
- **Move and Act.** Each turn holds one Move (up to the unit's Movement) and one Act, in any order, plus one free
  quick action. The basic attack costs no mana; every other card costs mana (20 at most, half of it at the start of a
  battle, +5 each turn), and the big cards also have cooldowns (`src/engine/rules.ts`). **Lock:** leaving a tile next to foes costs 1 extra MP for each of them whose Agility is at least yours.
- **Damage** is a roll inside the ability's range (steady 7 to 9, or a 0 to 20 gamble), then x (1 + Strength or Magic / 100), +5% per level of height above the target (at most +15%), +15% from behind or +5% from the side, the element wheel (x1.5 strong, x0.75 weak, x1.25 opposite), a 5% critical (x1.5), and the target's resistance. Attacks always hit. Area attacks hit allies too.
- **Reach and height.** Ranged abilities gain 1 range per level above the target and lose 1 per level below (never under 1). Rocks, trees and units block line of sight; high ground sees over them.
- **Cooldowns and limits** per ability; the map shows the range in red and valid targets in bright red, and hovering a target previews the damage.
- **Downed, not dead.** At 0 HP a unit is downed for 2 of its turns; an ally can **Help up** (25% HP). Hitting a downed unit kills it. A side with nobody standing loses.
- **Enemy AI** scores every tile and ability with one turn of lookahead: it counts the damage you could deal next turn (ignoring your abilities on cooldown), hides out of your line of sight, takes high ground, shoves crates, barrels and rocks into the party when they line up, focuses wounded or downed units, and adapts if you keep fighting from range or up close.
- **View:** rotate in 90 degree steps, zoom, drag to pan, and undo moves until you use an ability.
- **Objects.** Every rock on a map (`r`), and the crates and barrels some maps have (`C` and `B` after a tile in the map
  rows), can be pushed with Shove or Hurl: a crate slides, a rock rolls up to 5 tiles and flattens crates in its way
  (leaving bare dirt behind), and either one hurts the unit it runs into (more for rocks, longer slides and drops;
  `IMPACT` in `src/engine/terrain.ts`). A
  barrel explodes when it hits someone or falls a level. Water swallows whatever slides in. Hovering the target shows
  where the object stops and who it hits.
- **Help.** Hovering or focusing any action, spell or button opens a help window with its AP, range, area, damage,
  cooldown, why it can't be used right now, and its key. Each cast shows its name in a callout, like in FFTA.

### Sparing and mercy

- **Yielding.** A foe under 25% of its HP, or one that is fleeing, shows a white flag (over its head and in the turn
  bar). Bosses never yield. A foe that is not Savia-marked stops fighting under the flag; once only such foes are left,
  the party has won. A marked foe under the flag keeps fighting and runs for the edge when it can.
- **Spare** (1 AP, 1 to 2 tiles, the party only): the yielding foe kneels and leaves. A spared foe never becomes a
  rival; only foes that get away on their own do (they show a running figure while they head for the edge).
- **Hold back** (the Hold back button, H, or the left trigger): while it is on, a hit that would down a foe stops at 1 HP
  instead, falls and slams included, and nobody downed is finished off. The forecast says so.
- **After a win**, every foe still on the map, downed or yielding, gets a Spare or Finish choice.
- **What it pays.** Each spared foe hands over a gift at once (coins, a Savia shard or a heal), and joins the run's
  spared list. At later stops one of them may come back, once each: it fights beside the party for one battle, warns
  of an ambush (which is then called off), or minds a shop stall at 25% off. The more you spare, the likelier.
  Numbers in `MERCY` (`src/data/mercy.ts`). Remanso likes sparing and dislikes finishing a yielding foe.
- **The Sap pulls back.** While the hero is Sap-touched (Purity/Sap at -20 or lower), spared foes stop coming back
  to help (`relapses()` in `src/run/run.ts`).
- `npm run simulate:run -- 100 normal --mercy` plays runs that spare every foe they can, to compare with the default.

### Alignment, twin cards and endings

- **Two meters**, each from -100 to +100, shown under the header and on the hero sheet (🎒 Gear), with ticks at 20 and 50:
  **Mercy / Severity** and **Purity / Sap**. Each has three bands (20 or more on a side, or the middle), which gives
  nine alignments: Lantern, Shepherd, Graft / Warden, Wanderer, Bargainer / Purifier, Hunter, Crown.
- **What moves them** (`SHIFT` in `src/data/alignment.ts`): spare a foe Mercy +5, finish a yielding, fleeing or downed
  foe -3, help an ally up +2 (at most 8 per meter per fight); spare a rival +10, finish one -10; burn shards at a rest's
  fire Purity +5, buy Sap-forged (epic) gear with shards Sap +5; each tagged twin card used moves its side by 1, once
  per card per fight. The spoils line after a fight says what moved, and crossing 20 or 50 is said once.
- **Lock-in.** When a meter reaches 50 on one side, it locks: the other side's signature twins close for the rest of
  the run. The hero sheet warns from 40. Switch to locking when a region's boss falls instead with
  `ALIGN.lockAt = "regionEnd"`.
- **Twin cards** (`src/data/twins.ts`). From level 6, each of the hero's cards has a twin with the same AP cost; swap
  them for free on the hero sheet between stops. Tagged twins also need 20 on their side, and the job cards' signature
  twins need 50. A worn twin whose side drops below the mark fights as the original until it is open again. Sap twins
  hit harder but cost the hero HP.
- **Hero ending.** After the last boss, the epilogue opens with the hero's ending: a full one for each corner (Lantern,
  Graft, Purifier, Crown), a variant of the nearest corner plus a line of its own for each edge, and the regular ending
  for the Wanderer. Companion endings follow as before.

### Between battles: travel scenes and the route map

- **Travel scenes.** Between two stops the party walks a strip of terrain made for the region they are in, drawn in
  the same isometric pixel art as the battles. They set out from where they were (the arena they just fought on, a
  camp fire, a shop stall, a clearing, or the region's gate) and stop at a fork with one signpost per path they can take.
  Picking a fight keeps them walking until they reach the arena, where the foes are waiting. A walk can be skipped
  with a tap, Space, Enter or A.
- **Terrain.** Strips are stitched from a pool of small handmade pieces per region (`PIECES` in `src/run/travel.ts`),
  mirrored and flipped, with the region's scenery on the sides. They come from the run seed, so a reload shows the same walk.
- **Ambushes.** About 3 in 10 plain fights and elites (from the second layer on) are ambushes: the foes hide until the
  party arrives, start 2 or 3 tiles from it on its flanks and behind it, and all act before anyone in the party.
  Rivals and bosses never ambush. `AMBUSH_CHANCE` in `src/run/run.ts`.
- **Route map.** M, the 🗺 button, or Select/Back on a controller opens the region's run map as a small isometric
  world, also during battles (view only). Stops that can be picked glow; drag to see the rest on a phone.

### Phone app (Android)

The Android app is a [Capacitor](https://capacitorjs.com) shell (`android/`, `capacitor.config.json`) that opens the
live game on GitHub Pages. Every start online loads the newest build; the game's service worker (written by
`vite.config.ts` as `dist/sw.js`) keeps every file of the last build on the phone, so it also plays offline. The game
says "Game updated" when the build changed, and checks again when it comes back from the background after 10 minutes
(`src/app/update.ts`). Saves stay in the app between updates.

- Download: the `tac-tics.apk` on the [app-latest release](https://github.com/joutria/tac-tics/releases/tag/app-latest),
  built by `.github/workflows/android.yml` when the app shell changes. Game changes need no new APK.
- Build it yourself: `npx cap sync android`, then `cd android && ./gradlew assembleDebug` (needs JDK 21 and the
  Android SDK). Icons and splash screens come from the hero's sprite: `python3 -I tools/app-icon.py`.
- First start needs a connection (offline it shows `app-shell/offline.html`).
- Every APK is signed with the same debug key (`android/app/tac-tics-debug.keystore`, not a secret) and numbered by
  the CI run, so a newer APK installs over the old one and keeps the saves. An APK built before this key (November
  2026) has to be uninstalled once, which clears its saves.

### How the code is laid out

| Path | What it holds |
| --- | --- |
| `src/engine/` | The rules, with no DOM: grid and heights (`grid.ts`), walking and Lock (`movement.ts`), line of sight (`sight.ts`), battle state, timeline and commands (`state.ts`), damage and abilities (`combat.ts`), enemy AI (`ai.ts`), seeded random (`rng.ts`), saves (`save.ts`) |
| `src/data/` | Game data: the element wheel from Evolvlings (`elements.ts`), abilities, maps (`maps/`), units |
| `src/render/iso.ts` | Isometric drawing and turning clicks into tiles |
| `src/ui/icons.ts` | The 16x16 pixel icon set, and the swap that turns emoji in any text into these icons |
| `src/run/travel.ts` | Travel scenes: the walk pieces per region, building the strip, the party's paths |
| `src/ui/worldmap.ts` | The route map as an isometric map of tiles |
| `src/i18n/text.ts` | Every text in Spanish and English |
| `src/main.ts` | The game screen: battle, travel, camp, menus and input |
| `src/run/` | A run: route map, party, rewards, rivals, alignment, deploy, legacy between runs |
| `src/net/` | Co-op: the shared battle sync (`coop.ts`) and the PeerJS room link (`peer.ts`) |
| `src/ui/title.ts` | Title screen, Co-op menu, options and credits |
| `src/run/playlog.ts`, `src/ui/stats.ts` | Play log: run, battle and choice events kept on the device, the Stats panel, export |
| `tools/check.ts` | Data checker |
| `tools/analyze-log.ts` | Sums up exported play logs and simulator logs |
| `tools/simulate.ts` | AI-against-AI balance simulator |
| `tools/iso-tiles.py` | Angles the Evolvlings top-down tiles into isometric ones (placeholder art) |
| `public/art/` | Tiles and creature sheets |

### Play log

The game keeps a log of what the player does in a run (difficulty, nodes picked and what else was open, every
battle's rounds, turns, abilities used, damage, rewinds, who downed the hero, mercy deeds, reward/perk/shop picks,
companion approval, how the run ended). It stays in the browser's storage, capped at 5000 events, and is never sent
anywhere. On the map, 📊 Stats shows a summary and can export the log as a JSON file, switch logging off, or clear it.
Exported files from several players can be pooled with `npm run analyze`, and the run simulator writes the same
format so AI runs and real runs can be compared side by side.

### Design rules for the engine

- **Every change is a command.** `applyCommand(state, command)` returns a new state and never changes its input.
- **Only seeded random.** The random state lives in the battle state, so the same setup and the same commands always give the same battle.
- **A save is the setup plus the command list.** Loading replays it, so you can quit at any moment and resume exactly. Co-op sends the same commands between the host's room and the friend who joins (src/net/coop.ts): the host checks each order and passes it on, foes are planned only by the host, and a fingerprint after every command catches any drift. Rooms are a 4-letter code over a direct WebRTC link (PeerJS, src/net/peer.ts); add `?coop=local` to test with two tabs of one browser.
- **The AI uses no randomness** and only reads the battle state, so it replays exactly too.
- **The engine knows nothing about the isometric view.** It works on a square grid with a height per tile; only `src/render/` draws diamonds.

### Maps

Maps are text rows in `src/data/maps/`, two characters per tile: terrain (`g` grass, `d` dirt, `w` water, `r` a pushable rock on dirt, `t` tree) and height `0` to `3`. A unit can climb 1 level per step and drop 2. Rocks and trees block movement and sight; water blocks movement only. Higher ground sees over obstacles.

## Credits and licences

Made by Jose ([joutria](https://github.com/joutria)). The world, characters and story are original to Tac-tics and
[Evolvlings](https://github.com/joutria/Evolvlings).

All third-party art, sound and fonts are free to use; the full list with links, authors and what each file is used for
is in **[CREDITS.md](CREDITS.md)** and on the title screen's Credits page. In short:

| Pack | Author | Licence |
| --- | --- | --- |
| [Ninja Adventure Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack): tiles, creatures, rocks, trees, props, gates, camp | Pixel-boy and AAA | CC0 1.0 |
| [24x32 characters](https://opengameart.org/content/24x32-characters-16x16-tiles): the party's sprites and portraits | Svetlana Kushnariova | CC-BY 3.0 |
| [JS Actors - Aeon Warriors](https://opengameart.org/content/js-actors-aeon-warriors-field-battle-sprites): human foes | JosephSeraph | CC-BY 3.0 |
| [Ratfolk](https://opengameart.org/content/ratfolk), [Orcs](https://opengameart.org/content/orcs), [Trolls](https://opengameart.org/content/trolls-0): beast folk and brutes | Svetlana Kushnariova, Redshrike, AntumDeluge, Reemax | CC-BY 3.0 / OGA-BY 3.0 |
| [PIPOYA FREE RPG Character Sprites](https://pipoya.itch.io/pipoya-free-rpg-character-sprites-32x32): goblins, survivors | Pipoya | Free licence (no resale of the assets) |
| [Golden UI](https://opengameart.org/content/golden-ui), [496 RPG icons](https://opengameart.org/content/496-pixel-art-icons-for-medievalfantasy-rpg), campfire, water, leaves and lever packs | Buch, 7Soul1, Idylwild, abetusk, FunnyDude and others | CC0 1.0 |
| Music and sound: [4 Chiptunes](https://opengameart.org/content/4-chiptunes-adventure), [512 sound effects](https://opengameart.org/content/512-sound-effects-8-bit-style), [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | Juhani Junkala, Kenney | CC0 1.0 |
| Fonts: [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans), [Jacquard 12](https://fonts.google.com/specimen/Jacquard+12) | Stefie Justprince, The Soft Type Project | SIL OFL 1.1 |

The 16x16 board icons (`src/ui/icons.ts`) and the oil and sap puddles (`src/render/puddle.ts`) are original. When you
add art or sound from another pack, add a row to `CREDITS.md` with its licence and keep any attribution a CC-BY pack
asks for.
