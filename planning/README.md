# Puzzle planner

Live page: https://claude.ai/artifact/WWE3YgrMkncCGUNEDpdLvL (artifact slug eeeda10a-143f-454c-b7fa-0da4b4653f91)

A what-if machine for designing puzzles without building them: pick a weekday and a time, flip world
states (bear loose, power off, ...), and the park map shows who is where and which puzzles are possible,
what blocks the rest, and which events or puzzles make the missing pieces.

- `plan.json` is the plan: restricted areas (ways in, controls), staff, new rides, items (what each does, where it's found, when it's available), extra places, weekly events, world states (with what they need, what ends
  them, and how they change the map) and puzzles as chains of steps (where, needs, makes).
- `page.html` is the page template. `npm run plan` (scripts/build-planner.ts) checks the plan (every
  place, state and item must exist), joins it with the real park layout and the game's own positions and
  tunable event times, and writes `out/index.html`, which is republished to the artifact.
- Rules of the week: a round starts at 7:00 on Sunday; one park day is 18 real minutes; the timeline
  runs 7 am to 7 am (the game's crowd turns over at 6 am). Purple = idea, teal = built.

## Guests
planning/people.mjs makes every guest (names, personalities, routines) from a fixed seed, so the week is the same each build. It is shared by scripts/build-planner.ts (which tunes how often "now and then" groups come so the crowd follows `attendance.hours`) and the page (inlined). The 18 storied regulars stay in plan.json `guests`; `party` lists their group, `class` makes the school trip, `joins` adds a group to another.
