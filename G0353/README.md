# G0353 — Rhythm Road

Single-screen 2D HTML5 Canvas rhythm game where you switch lanes in time with musical cues.

## Controls
- **Switch Lanes**: `A` / `D`, `ArrowLeft` / `ArrowRight`, `1`–`4`, or click/tap a lane
- **Pause / Resume**: `P`
- **Mute / Unmute**: `M`
- **Restart / Retry**: `R` or `RETRY` button

## Level 1 Test Record

| Scenario | Inputs | Observed Result |
| --- | --- | --- |
| **Fresh Load** | Open `G0353/index.html` | 960×540 logical canvas renders 4 lanes, active step-1 obstacle in lane 1, inactive later hazards in lanes 2 & 0, HUD at `0/8`, `0`, `0.0s`, and `START GAME` overlay. |
| **First Hint** | Click `START GAME` | Overlay hides; `SWITCH LANE (D / →)` appears over lane 2 and clears after the first successful cue hit (`firstHintCleared = true`). |
| **Incorrect Action** | Stay in lane 1 (miss > 3 cues) | Each missed cue increments `misses` and shows `MISS`; on the 4th miss, `LEVEL 1 FAILED` appears with `"Too many missed cues (4 misses; max 3)."`. |
| **Restart** | Press `R` or click `RETRY` | Resets `score = 0`, `hits = 0`, `misses = 0`, `elapsedTime = 0`, `cueQueue`, `lanePads`, and `firstHintCleared = false`. |
| **Winning Sequence** | Switch lanes to match `[2, 1, 0, 2, 3, 2, 1, 0]` | Hits `8/8` cues, freezes HUD readout, and displays `LEVEL 1 COMPLETE!` with `NEXT LEVEL` button. |

## Step 19 Regression Test Record (L1 → L2)

| Check | Status | Notes |
| --- | --- | --- |
| **Syntax & Static Check** | Passed (`node --check G0353/game.js`) | Exit code 0 after all Step 18 edits. |
| **Pointer Coordinate Mapping** | Passed (Node check at `960×540` & `480×270`) | Top-left maps to `(0, 0)`, bottom-right maps to `(960, 540)`. |
| **Sprite Bounds & Near Miss** | Passed (Node bounds check) | `validOverlap: true`, `nearMissOverlap: false`; double credit prevented by `!note.hit && !note.missed`. |
| **Boundary Cases & Three Restarts** | Verified by code inspection | `selectLane` clamps `0..3` and triggers `invalidCueTimer` on out-of-bounds; `resetGame()` clears `notes`, `cueQueue`, `heldKeys`, and timers on each restart; single `requestAnimationFrame(loop)` at init. |
| **Live Browser Playthrough (L1 → L2, Mute, 3 Restarts)** | **Unrun** (Chrome DevTools unavailable) | `DevToolsActivePort` not found in environment; run locally via `python -m http.server 8053 --directory G0353` to verify audio & live canvas rendering. |

## Release Documentation (Step 20)

### Winning Steps
- **Level 1**: Click **START GAME**, switch lanes (`A`/`D`, `←`/`→`, `1`–`4`, or click lane) to avoid the static obstacle in lane 1 and hit at least `5/8` musical cues (with `<= 3` misses) in `[2, 1, 0, 2, 3, 2, 1, 0]`. Click **NEXT LEVEL** on completion.
- **Level 2**: Switch between dual simultaneous target lanes while avoiding dynamic horizontal hazards; hit at least `14/16` targets (with `<= 4` misses) to complete Level 2.

### AI Assistance & Team Changes
- **AI Assistance**: Built iteratively across Steps 01–20 with AI assistance for HTML5 Canvas layout, Web Audio API cue synthesis, state/HUD management, Level 1 & Level 2 mechanics, and regression documentation.
- **Static Release**: Uses relative paths (`style.css`, `game.js`) with zero external dependencies and no debug overlays.

### Open Issues
- Live browser playthrough and audio verification remain **Unrun** in this environment because Chrome DevTools remote debugging (`DevToolsActivePort`) was unavailable.
