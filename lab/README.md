# Robot playtest lab

Bots play whole rounds without a screen, through the same Commands a player's thumbs send, and the lab measures what happened. Use it to find dead ends, stuck spots, exploits, jobs nobody does and slow stretches, and to compare numbers before and after a change. It can't tell whether the game is fun: ask a person to play.

```
npm run lab                                        # the five personalities and fuzz, 4 rounds each
npm run lab -- --bot chaos,team --rounds 20 --seed 1 --minutes 20
npm run lab -- --bot probe --job bear,rats --rounds 10   # one job at a time
npm run lab -- --rounds 24 --compare lab/baseline.json   # what changed since the baseline?
npm run lab -- --rounds 24 --save lab/baseline.json      # make a new baseline
npm run lab -- --set guard_sight_range=14 --rounds 24 --compare lab/baseline.json   # what does this number do?
npm run lab -- --help
```

Results go to `lab/out/` (not in git): `report.md` to read, `summary.json` to compare, `rounds.json` with everything. `lab/baseline.json` says in its `batch` part which settings made it; use the same length of round; the seeds may differ. A round that crashes is listed at the top of `report.md` and in `summary.json` (`crashes`), is left out of the numbers, and stops `--save`. The same seed gives the same round (only the speed numbers differ). Each process plays one game at a time because some of the sim's collision boxes are shared; `--workers` starts at most two processes. A 20-minute round takes roughly 15 to 25 s of computer time.

## Comparing

Rounds with different seeds differ a lot, so `--compare` marks a row **look** only when both are true: the difference is big enough to care about (15% of the time to the ride, 30 points of a job's done rate, and so on; see `compareRows` in `report.ts`), and shuffling the rounds between the two batches gives a gap like it less than 1% of the time. The baseline keeps every round's values for this. A baseline in the old format is refused.

- **False alarms:** 40 random splits of the same 24 seeds into 8 against 8 gave 0.15 flags a comparison on average, 2 at most, and none in 36 of 40. The size of the difference alone would have flagged 9 to 16 rows in the four splits checked.
- **Rounds needed: 24 a side** (24 rounds of all six bots take roughly half an hour on an idle machine). Chance of flagging a real change, from resampling real rounds:

| change | 8 a side | 12 | 16 | 24 |
|---|---|---|---|---|
| a job goes from done in 50% of rounds to 100%, or back | 11 to 15% | 39 to 46% | 76 to 81% | 96 to 99% |
| a job goes from 100% to 70% | 0% | 5% | 13% | 53% |
| chaos gets caught twice as often | 74% | 94% | 98% | 100% |
| careful takes 25% longer to the ride | 72% | 94% | 99% | 100% |
| the beginner takes 25% longer | 4% | 5% | 10% | 11% |

So with 8 rounds only drastic changes show, and the beginner's times are too scattered to compare at all. No flag never proves that nothing changed.

`baseline-before-fixes.json` and `baseline-after-fixes.json` are 8-round records in the old format, kept to read. `--compare` refuses them.

## The bots

| bot | plays like |
|---|---|
| careful | notepad order, routes bend round officers it can see, hides up trees |
| chaos | side jobs in a random order, the finale after 75% of the round |
| speedrunner | 15 coins, coat, ticket, ride |
| beginner | must come across a place before it can use it; slow (about 0.7 s), wobbly, 15% wrong buttons, tries side jobs it happens to be near |
| team | both raccoons at once: single jobs in parallel, two-raccoon jobs together; finale after 75% |
| probe, probeteam | one job (`--job`), up to six tries |
| messer | no list: wanders the first area pressing whatever the Mischief button says, uses what it picks up, runs when chased (never finishes; look at `mischief` in rounds.json: presses, words, reactions, things tidied) |
| messers | the same, two players |
| fuzz | random input in interesting places, for the "should never happen" checks |

Everyone but team, probeteam and fuzz holds one raccoon at a time and has to swap. Buttons are pressed at least 0.25 s after the thing they react to, and the stick is corrected about 4 to 10 times a second with some wobble. The bots never touch the state. They are better than a thumb in two ways: letting go of the stick is exact, on the very tick they arrive, and turning on the spot (`face()`) uses a 12% push, smaller than the touch stick can give (it starts at about 15%).

**The living park.** Chaos and team tip the food-court bins and jump on the condiment table now and then when they're near (half the time the ketchup goes east, otherwise somewhere between east and south; both cross Barb's beat); they also stuff a duck in the fountain's drain, and run off with the mechanic's toolbox if it's standing near; the beginner tips bins and squirts ketchup by accident when right beside them; careful and the speedrunner never do. The report has how long messes lasted (median, longest, share that hit mess_max_time; messes still there at the end of a round are counted but not timed), how much of the time the crew had nothing to do, how long officers spent wading, who went down in each kind of mess, how many repairs were stopped by taking the toolbox, and for each ride's power box how often it was switched off and how long the mechanic took to put it back on. Cut rides aren't counted as messes. The crew's idle time is an average over everybody, so it moves when a worker is added. Everyone's busy is a side job too; its bot starts with the fountain and the balloons, then the bins and the ketchup. Chaos undoes the balloon cart's knot when it's near, and the report has how long the Night Owl stood still for it. Popcorn avalanche is a two-raccoon job like the others, and chaos sets the cart off again now and then; wading in popcorn is counted apart from wading in litter. Foam party is a side job like the others, and a bot being chased near the foam usually runs into it: the report has how much soap was taken, how long there was foam, and how many chases that got into the foam ended with the raccoon shaken off. A baseline made before these existed still compares on everything else.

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
