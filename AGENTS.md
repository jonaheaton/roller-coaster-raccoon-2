# AGENTS.md

Project rules for any coding agent (Claude Code, Codex, others). Keep this file short. Game-specific design lives in SPEC.md.

## Source of truth
- SPEC.md is the design. If a request conflicts with it, say so and update SPEC.md (with a Changelog entry) once agreed.
- notes.md is the build log. Append a dated entry in every commit: what changed, what was tested, what is open.

## Stack
- Static site: HTML + TypeScript, built with Vite to `dist/`. No backend except an optional stateless multiplayer relay.
- three.js for 3D or Phaser for 2D, installed through npm (no CDN in the shipped game).
- Models, sprites, music and sound effects are built in code (`src/assets/`). Image-model textures are generated at build time by script and committed; the game never calls a paid API.

## Architecture
- `src/sim/` is pure and deterministic: seeded RNG (`rng.ts`), fixed timestep, no DOM, no Math.random, no Date. Use `fmath.ts` for trig if replays or lockstep multiplayer exist.
- `src/render/` and `src/input/` never mutate state; they read state and send commands.
- `window.__game` (src/debug.ts) must stay working: ready, start, step, getState, setState, command, plus listGoals/completeGoal when the game has goals.
- Every gameplay number is a named tunable in `src/sim/tunables.ts`, matching SPEC.md.

## Playtest questions
- docs/PLAYTEST.md holds questions only Jonah can answer by playing. Never more than 15: merge or drop before adding. When he answers, log it in notes.md and remove the question.

## Working style
- Work independently on implementation details. Ask only about design and taste.
- Commit and push after every working increment so the live preview updates.
- The title screen in index.html must always load and start the game.
- Mobile first: touch controls, readable at 390 px wide, test at device pixel ratio 3.
- Before saying anything is done, run `npm test` and `npm run playtest` and look at the screenshots in playtest/out/.
- Chrome for Playwright: set CHROME_PATH if `npx playwright install chromium` is blocked.

## Never
- Commit API keys or print their values.
- Delete old version folders or SPEC history.
- Claim the game looks good or is fun. Report evidence and ask a human to play.
