# Crowd test: can a phone handle every guest being a person?

**Update (later on 2026-12-15):** the crowd is now part of the game (SPEC changelog). `?crowd` shows a panel over the
real game's crowd; `&size=2` doubles it. The tables below are from the first prototype.

The planner gives every guest a name and a routine: about 1,300 people over the week, and up to ~170 in the park at
once (Saturday afternoon). The game has 15 guests today. This test asks whether the game can carry the planner's crowd,
before we build it for real. It is a prototype layered on the game and only switches on with `?crowd`.

## The idea being tested: sleep/wake
- **Asleep** (far from both raccoons): a guest's position comes straight from their routine and the clock. Almost free,
  and both phones can work it out themselves, so nothing about sleeping guests has to be sent between them.
- **Awake** (within 12 m of either raccoon): the guest walks for itself, keeps its distance from others, and scatters
  when a raccoon gets close. Only these need simulating properly and sending to the other phone.
- **Batched drawing:** every guest drawn together in a few draws (body, legs, head, hat, shadow), instead of one full
  model each (today's way). The batched guests are rough stand-ins (they test the cost, not the look).

Code: `src/sim/crowd.ts` (sim, deterministic), `src/render/crowd-view.ts` (both drawing modes), `src/crowd-test.ts`
(the on-screen panel). Saturday's real guest groups come from the planner build (`src/sim/crowd-week.json`, the whole week).

## Part 1: no phone needed (`npm run crowd:bench`)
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

## Part 2: in a browser (`npm run crowd:perf`)
The real park, camera at the fountain, ×1 and ×2, both drawing modes. Software rendering here (no graphics chip), so
frame rates only compare the two modes; draws and CPU time are real.

| mode | size | draws (whole scene) | crowd CPU per frame |
|---|---|---|---|
| batched | ×1 | 325 | 0.8 ms |
| batched | ×2 | 322 | 0.6 ms |
| separate (today's way) | ×1 | 605 | 5.9 ms |
| separate | ×2 | 1242 | 14.4 ms |

Today's way would already eat most of a phone's 16.7 ms frame at ×1. Screenshots: `playtest/out/crowd-*.png`.

## Part 3: on your phone (the real answer)
Open https://jonaheaton.github.io/roller-coaster-raccoon-2/?crowd&autostart=1 . A panel at the top left shows guests in and
awake, fps (and the slowest 5% of frames), crowd CPU per frame, draws, what two-player would send, and an agree-check code.

1. Run to the fountain plaza (busiest spot). Wait ~10 s for the numbers to settle.
2. Note fps at ×1 in **batched**, then **separate**. Then ×2 for both. Try 9pm too (fewer people, dark).
3. Note your phone model, and whether Low Power Mode is on (it caps at 30 fps).
4. Look: does a park this full feel lively, or cluttered and hard to read?
5. Optional, two phones (e.g. yours and an Android): open the same link on both, tap Start, and don't move. After 10 s the
   agree-check shows a code; the same code on both means they agree exactly on where every guest is (different codes
   mean they'd drift apart in two-player). Phone browsers can differ in their maths, which is what this catches.

**Good enough to build it:** batched ×1 holds ~55+ fps on your phone, and ×2 stays above 30.
**If not:** shrink the visible crowd (draw ~1 in 2 far away), simpler distant figures, or a smaller wake radius.

## What this test doesn't cover yet
- Batched guests are plain shapes: real outfits, faces and walking limbs will cost more draws (maybe 10-15 total, still
  tiny) and more triangles.
- Guests walk in straight lines (through hedges); the real thing follows paths.
- The game's own 15 guests are still there underneath; real guest jobs (eating, startling, pointing, luring) would move
  onto the awake guests.
