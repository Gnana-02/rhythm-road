# G0353 — Rhythm Road

Single-screen 2D HTML5 Canvas rhythm game where you switch lanes in time with musical cues.

## Controls
- **Switch Lanes**: `A` / `D`, `ArrowLeft` / `ArrowRight`, `1`–`4`, or click/tap a lane
- **Pause / Resume**: `P`
- **Restart / Retry**: `R` or `RETRY` button

## Level 1 Test Record

| Scenario | Inputs | Observed Result |
| --- | --- | --- |
| **Fresh Load** | Open `G0353/index.html` | 960×540 logical canvas renders 4 lanes, active step-1 obstacle in lane 1, inactive later hazards in lanes 2 & 0, HUD at `0/8`, `0`, `0.0s`, and `START GAME` overlay. |
| **First Hint** | Click `START GAME` | Overlay hides; `SWITCH LANE (D / →)` appears over lane 2 and clears after the first successful cue hit (`firstHintCleared = true`). |
| **Incorrect Action** | Stay in lane 1 (miss > 3 cues) | Each missed cue increments `misses` and shows `MISS`; on the 4th miss, `LEVEL 1 FAILED` appears with `"Too many missed cues (4 misses)."`. |
| **Restart** | Press `R` or click `RETRY` | Resets `score = 0`, `hits = 0`, `misses = 0`, `elapsedTime = 0`, `cueQueue`, `lanePads`, and `firstHintCleared = false`. |
| **Winning Sequence** | Switch lanes to match `[2, 1, 0, 2, 3, 2, 1, 0]` | Hits `8/8` cues, freezes HUD readout, and displays `LEVEL 1 COMPLETE!` with hit count, elapsed time, and final score. |
