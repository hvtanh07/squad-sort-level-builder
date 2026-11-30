# Squad Sort Level Builder

A level builder for Squad Sort, built on the rules in the [Squad Sort GDD](https://hvtanh07.github.io/gdd-squad-sort/) and on the game's own level files (version 3). The 40 built-in levels (Level001 – Level040) are the game's own level files, kept byte for byte in `design/game/` and playtested by `node design/game.mjs`. The 40 levels designed earlier stay in `design/levels40.mjs` and `design/out/part_*.json` but are no longer built in. The 12 sample levels from the game (Level030 – Level041) are kept in `src/data/samples.json` (Import → **Add the 12 sample levels** to look at them) and in `tests/fixtures/`.

**Tool:** https://hvtanh07.github.io/squad-sort-level-builder/

## Run it

You need Node.js 20 or newer.

```sh
npm install
npm run dev      # opens the builder at http://localhost:5173
npm test         # format round trip, game rules, all levels can be won
npm run build    # writes dist/index.html, one file that opens without a server
```

Every push to `main` runs the tests, builds, and publishes `dist/` to the `gh-pages` branch, which GitHub Pages serves.

## Features

- **Levels:** list, filter, new, duplicate, reorder, delete. Edits are saved in the browser. **Reset to built-in levels** brings back the 40 levels.
- **Design:** Floor tool (Center Floor tiles), Top and Bottom containers, House, Erase. Drag a container to move it. Click a buddy to paint it with the brush color, Shift+click to make it a hidden “?” buddy. Undo and redo.
- **Inspector:** Level (every field of the file, plus the design notes: target tier and challenge), Container (side, position, buddies front to back, hidden flags, House color, the other fields), Check (format problems, solver, bot playtest with the tier's target win rates), JSON (live text, apply, copy, download), Help.
- **Play test:** tap a container to select its front group, then a container or the floor. Tap a floor buddy to select its color group. Undo and Remove boosters, Hint (the solver's next move), Show hidden (designer view), a bot that plays one move or the whole level (Newbie, Casual, Skilled, Expert or the Solver).
- **Import / export:** one or many LevelNNN.json files, a pasted level, a list, or several level objects pasted one after another. Export one level, all levels as a .zip of LevelNNN.json files (the game's exact text layout), or the project file with the design notes.
- **Report:** a table of all levels with tier, challenge, size and bot win rates, also as CSV.

## Level format

The tool reads and writes the same keys, in the same order and the same text layout as the game files (1-space indent, Windows line ends, `0.0` floats, no newline at the end). The tests check that the 12 sample files come out byte for byte the same.

| Key | Meaning in the tool |
| --- | --- |
| `waitingCells` | Center Floor tiles `[x, y]`. y grows downward. |
| `containers[].side` | `0` top container: opens down onto tile `(x, y+1)`. `1` bottom container: opens up onto tile `(x, y-1)`. True for every container of the 12 samples. |
| `containers[].x`, `y` | The container's cell. |
| `pets` | Buddy colors from the back of the tube to the front: the last one stands at the opening. Up to 4. Fewer than 4 = empty spaces. |
| `hidden` | `1` = hidden “?” buddy, one flag per pet. In the samples the front buddy is never hidden. |
| `features` `CurtainFeatureData` | A House (GDD 1.4). `UnlockColorIndex` = the color whose squad opens it. |
| `difficulty` | `0` Normal, `1` Hard, `2` Super Hard (Level034 = 1, Level039 = 2). Easy and Normal levels both write 0. |
| `levelDuration` | Time limit; 0 in every sample. Kept and editable. |
| `holes`, `cell`, `offset`, `offsetSide`, `keyColors`, `keyColorIndex`, `keyPetIndex` | Empty or 0 in every sample. Kept and editable; the play test does not use them. |

Colors: 0 Red, 1 Blue, 2 Green, 3 Yellow, 4 Pink, 5 Orange, 6 Purple, 7 Cyan follow the GDD's 8 colors. 8 and 11 appear in the sample files but have no name in the GDD; the tool shows them as “Color 8” (brown) and “Color 11” (white). Every color has exactly 4 buddies (one squad) in every sample.

## Rules used by the play test and the bots

From the GDD, sections 1.1, 1.2 and 1.4:

- Tap a container: its front group (the same color at the opening) is selected. Closed Houses and hidden buddies cannot be selected.
- Entry rule: a group enters a container only if it is empty or its buddy at the opening has the same color.
- Container → container needs free Center Floor tiles to walk through. **Assumption:** at least 1 free tile. Buddies of the same color on the floor join on the way. What does not fit stays: first in the old container (GDD example 2), then on the floor (GDD example 1).
- Container → floor: the group walks onto the nearest free tiles. **Assumption:** with fewer free tiles than buddies, the rest stay in the container.
- Floor → container: the whole floor group of that color, up to the free spaces.
- 4 of one color in a container = squad: the container clears and leaves the board (seen in the gameplay video).
- Hidden buddy: shows its color when it becomes the front buddy.
- Locked Container (`LockedFeatureData`, `Count`): frozen under ice; cannot be selected or entered; each squad cleared anywhere lowers the counter by 1; at 0 it works as normal.
- Restricted Container (`RestrictedFeatureData`, `BlockColorIndex`): its blocked color can never enter; its own front group can still walk out. **The JSON names of both elements are a guess** (no game file has them yet); change them in `src/format.js`.
- House: closed until the squad of `UnlockColorIndex` clears. **Assumption:** all Houses of that color open together (Level039 has 6 Houses that all open on color 1).
- Win: every buddy is in a cleared squad (empty containers may stay; Level030 has 4 empty spaces). Lose: no legal move left.
- Undo rewinds one move. Remove: tap a buddy you can see, its container is filled with that color by swapping, and clears (GDD 1.5).

## Bots and difficulty

`src/bots.js`. Bots 1-4 see only what a player sees: hidden buddies and buddies in closed Houses are unknown to them. The solver sees everything and proves that a level can be won.

| Bot | Plays |
| --- | --- |
| Newbie | A random legal move. |
| Casual | Finishes a squad or stacks on a matching color when it can, otherwise random; 25% of the time a random move. |
| Skilled | Looks one move ahead with a board score (clean stacks, free floor tiles, cleared squads), avoids positions it has seen. |
| Expert | Looks 3 moves ahead (6 best moves per step) with the same score. |
| Solver | Best-first search over every position, with full information. |

A playtest runs Newbie 100, Casual 100, Skilled 60 and Expert 30 games (250 moves each at most). Difficulty score D = 100 × (0.1 × Newbie losses + 0.2 × Casual losses + 0.3 × Skilled losses + 0.4 × Expert losses).

Target win rates per tier (`design/lib.mjs` `BANDS`), set after running the bots on the 12 sample levels:

| Tier | Newbie | Casual | Skilled | Expert |
| --- | --- | --- | --- | --- |
| Easy | ≥ 50% | ≥ 85% | ≥ 95% | ≥ 95% |
| Normal | 5–70% | 30–95% | ≥ 80% | ≥ 95% |
| Hard | ≤ 12% | ≤ 40% | 20–75% | ≥ 80% |
| Super Hard | ≤ 4% | ≤ 15% | ≤ 35% | 30–80% |

The sample levels (`node design/samples.mjs`): the Normal ones score D 1–28 (Level037: 45), Level039 (difficulty 2) scores 49 and Level034 (difficulty 1) scores 76. So the bots rate Level034 harder than Level039: its 23 hidden buddies make the Expert guess.

## The 40 designed levels

`design/levels40.mjs` holds each level's tier and challenge (written first), then the layout and parameters that make that challenge. `node design/run.mjs [from] [to] [seeds]` fills the containers from seeds, keeps the first filling whose win rates fall in the tier's band, and writes `design/out/part_*.json`; `node design/merge.mjs` joins them into `src/data/levels.json` (the built-in levels) and `design/out/report.json`.

Built-in levels keep the tier of their `difficulty` field (Hard at 14, 24, 34; Super Hard at 19, 29, 39) even where the bots score them differently; the report shows the bots' tier beside it. Levels 25–40 also get the two new elements: `node design/elements.mjs [from] [to]` tries every place an element can go on the game's level, keeps the ones that are solvable and where Skilled and Expert still win as before, and picks the one that raises D the most; `node design/elements-fit.mjs N` tries pairing an element with one floor change; `node design/elements-part.mjs` writes the changed files to `design/game-elements/` and a part file for `merge.mjs`. To build in the designed levels again, run `node design/run.mjs` for them and `node design/merge.mjs` (the newest part file wins per level).

Layout notation in `levels40.mjs`: rows of 3-character cells, `T4` top container with 4 buddies, `B3` bottom container with 3, lowercase `t`/`b` = House, `.` floor tile, `__` nothing.

## Code

- `index.html`: page markup.
- `src/main.js`: the builder UI. `src/worker.js`: bot playtest off the main thread.
- `src/format.js`: the level format, reading, writing, checks, zip export.
- `src/engine.js`: game rules and the Remove booster.
- `src/bots.js`: the 4 bots, the solver and the difficulty score.
- `src/render.js`: draws a level as SVG.
- `src/data/levels.json`: the 40 built-in levels with their design notes and bot results. `src/data/samples.json`: the 12 sample levels.
- `design/`: the game's 40 levels (`game/`), the earlier designed levels as code (`levels40.mjs`) and the playtest scripts.
- `tests/`: Vitest tests.
