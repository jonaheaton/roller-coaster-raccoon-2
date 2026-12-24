# Robot playtest lab

Bots play whole rounds without a screen, through the same Commands a player's thumbs send, and the lab measures what happened. Use it to find dead ends, stuck spots, exploits, jobs nobody does and slow stretches, and to compare numbers before and after a change. It can't tell whether the game is fun: ask a person to play.

```
npm run lab                                        # the five personalities and fuzz, 4 rounds each
npm run lab -- --bot chaos,team --rounds 20 --seed 1 --minutes 20
npm run lab -- --bot probe --job bear,rats --rounds 10   # one job at a time
npm run lab -- --rounds 8 --compare lab/baseline.json    # what changed since the baseline?
npm run lab -- --rounds 8 --save lab/baseline.json       # make a new baseline
npm run lab -- --help
```

Results go to `lab/out/` (not in git): `report.md` to read, `summary.json` to compare, `rounds.json` with everything. `lab/baseline.json` says in its `batch` part which settings made it; compare with the same ones. Older ones are kept: `baseline-before-fixes.json` (before the bug fixes of 2026-12-24) and `baseline-after-fixes.json` (after them, before that day's four design changes). The same seed gives the same round (only the speed numbers differ). Each process plays one game at a time because some of the sim's collision boxes are shared; `--workers` starts at most two processes. A 20-minute round takes roughly 15 to 25 s of computer time.

## The bots

| bot | plays like |
|---|---|
| careful | notepad order, routes bend round officers it can see, hides up trees |
| chaos | side jobs in a random order, the finale after 75% of the round |
| speedrunner | 15 coins, coat, ticket, ride |
| beginner | must come across a place before it can use it; slow (about 0.7 s), wobbly, 15% wrong buttons, tries side jobs it happens to be near |
| team | both raccoons at once: single jobs in parallel, two-raccoon jobs together; finale after 75% |
| probe, probeteam | one job (`--job`), up to six tries |
| fuzz | random input in interesting places, for the "should never happen" checks |

Everyone but team, probeteam and fuzz holds one raccoon at a time and has to swap. Players react after at least 0.25 s, correct the stick about 4 to 10 times a second with some wobble, and never touch the state.

## What the bots know that a player doesn't

- The map: every bot plans with a full collision grid (the beginner too, once it sets off).
- Where every person and thing is, at any distance, when a job needs it (Mr. Pembrook, Dale, a dropped hat). Avoiding officers is limited to 16 m, but through walls.
- Officer Dale's beat, to put an ice cream on a corner of it.
- How each job works. They follow scripts in `jobs.ts`, so they say nothing about whether the hints are clear. The beginner's times are not a real beginner's times.
- `team` coordinates perfectly.

A job that a bot fails means the bot can't, until someone checks the game.

## Files

`crew.ts` hands and skills (walk, climb, jump, stack, throw, flee), `nav.ts` routes, `jobs.ts` how each job is done, `bots.ts` personalities, `round.ts` one measured round, `report.ts` summary, report and compare, `run.ts` the command line. `npm run lab:typecheck` checks the types; `tests/lab.test.ts` is part of `npm test`.

When a job or place changes in the game, change its script in `jobs.ts`. When a new job is added, add a script there or it won't be measured.
