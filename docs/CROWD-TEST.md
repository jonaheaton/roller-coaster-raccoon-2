# Crowd test: can a phone handle every guest being a person?

The crowd is part of the game now (SPEC: "The crowd and moods"). Far from both raccoons a guest follows its routine
(worked out from the clock on each phone, never sent); within crowd_wake_radius (8 m) of a raccoon it becomes a full
guest, and it goes back to its routine once both raccoons are 4 m further away. Up to 16 guests are full models; the
rest are drawn batched with the six real guest looks. `?crowd` shows a test panel over the game's crowd; `&size=2`
doubles the crowd (0.5 to 3).

Code: `src/sim/crowd.ts` (routines on the path network), `src/sim/world.ts` (stepCrowdWorld: waking and sleeping),
`src/render/crowd-view.ts` (batched drawing), `src/crowd-test.ts` (the panel). The guests come from the planner build
(`src/sim/crowd-week.json`, the whole week).

## Now (2026-12-18, `npm run crowd:bench`, the real game step)
Saturday 2 pm, two raccoons running laps through the busy middle for 60 s, run twice.

| crowd | in park | awake (mean) | game step (mean, worst) | two-player send, busiest second (2026-12-24) | two runs agree |
|---|---|---|---|---|---|
| ×0.5 | 68 | 7 | 0.26, 13.9 ms | 29 KB/s | yes |
| ×1 | 171 | 22 | 0.10, 4.2 ms | 62 KB/s | yes |
| ×2 | 341 | 46 | 0.13, 3.4 ms | 79 KB/s | yes |
| ×3 | 506 | 67 | 0.16, 4.3 ms | 165 KB/s | yes |

The game step is cheap on average, with occasional slow steps (not yet investigated). Two-player
sends only what changed since 2026-12-23 (it was 119 to 277 KB/s): on average about 28 KB/s in the plaza at ×1
(`npm run net:bench`), before WebSocket compression. Awake guests are now the largest part. The busiest second
includes a whole snapshot, which goes out every 5 s.

## The first prototype (2026-12-15, kept as a record)
### Part 1: no phone needed (the prototype's own sim, since removed)
Saturday 2 pm, two raccoons running laps through the busy middle for 60 s, run twice to check the runs agree.

| crowd | in park | awake | sim per step | send/s today's way | send/s sleep/wake | two runs agree |
|---|---|---|---|---|---|---|
| ×0.5 | 74 | 31 | 0.04 ms | 274 KB/s | 20 KB/s | yes |
| ×1 (real Saturday) | 159 | 77 | 0.04 ms | 586 KB/s | 48 KB/s | yes |
| ×2 | 312 | 149 | 0.09 ms | 1154 KB/s | 93 KB/s | yes |
| ×3 | 477 | 228 | 0.16 ms | 1770 KB/s | 138 KB/s | yes |

(2026-12-15, this machine; phones are perhaps 3-6x slower.) Simulation is not the problem. Sending is: the game's
two-player mode has the host send the whole world 20 times a second, and with every guest in it that is ~0.6 MB a
second, too much for phones on mobile data and for the relay. Sending only awake guests cuts it ~12x (and this is the worst case: both raccoons in the busiest spot, half the crowd awake); sending changes
in a compact binary form instead of JSON would cut it a lot more.

### Part 2: in a browser (`npm run crowd:perf`)
The real park, camera at the fountain, ×1 and ×2, both drawing modes. Software rendering here (no graphics chip), so
frame rates only compare the two modes; draws and CPU time are real.

| mode | size | draws (whole scene) | crowd CPU per frame |
|---|---|---|---|
| batched | ×1 | 325 | 0.8 ms |
| batched | ×2 | 322 | 0.6 ms |
| separate (today's way) | ×1 | 605 | 5.9 ms |
| separate | ×2 | 1242 | 14.4 ms |

Today's way would already eat most of a phone's 16.7 ms frame at ×1. Screenshots: `playtest/out/crowd-*.png`.

## On your phone
Open https://jonaheaton.github.io/roller-coaster-raccoon-2/?crowd&autostart=1 (add `&size=2` for twice the crowd,
`&time=night` for night). The panel at the top left shows guests in and awake, fps (and the slowest 5% of frames),
draws, what two-player sends, and an agree-check code taken at tick 1200 (20 s in).

1. Run to the fountain plaza (busiest spot). Wait ~10 s for the numbers to settle.
2. Note fps in **batched**, then **separate** (one full model per guest, for comparison), at ×1 and ×2.
3. Note your phone model, and whether Low Power Mode is on (it caps at 30 fps).
4. Two phones (e.g. an iPhone and an Android): open the same link on both, start, don't move. Compare the agree-check
   codes when both show the same tick (@1200): the same code means they agree exactly on where every sleeping guest is.

Jonah's first run (2026-12-15, prototype): about 45 fps at worst at ×3.

## Not covered yet
- The occasional slow game steps in the bench (4 to 14 ms).
- Two-player sending at ×2 and ×3 on real mobile data.
