# Build notes

Append a dated entry with every commit: what changed, why, what was tested, what is still open.

## 2026-12-13: Milestone 1, greybox park
- Fresh restart of Roller Coaster Raccoon (the Godot v1 lives in jonaheaton/roller-coaster-raccoon). SPEC.md approved by Jonah today.
- Scaffolded from the vibe-gamedev template: three.js + TypeScript + Vite, pure deterministic sim in `src/sim/`.
- Sim: two raccoons with walk, sprint (push the stick to the edge), jump, auto-climb (jump at a climbable edge, or keep pushing into it for 0.25 s) and chitter. Collision is axis-aligned boxes from `src/sim/level.ts`.
- Park block greyboxed: dumpster yard, snack stand with awning, fountain (top basin deliberately out of solo reach for the stacking prank), carousel with lamp-post route to its roof, ticket booth, coaster queue and station, coaster on the skyline.
- Phone controls: dynamic left-thumb stick, Jump / Chitter buttons (Grab is a placeholder), Swap raccoon, rotate-to-landscape hint. Keyboard: WASD/arrows, Shift, Space, X, Tab.
- Notepad shows a movement checklist for playtesting the greybox (not the real pranks yet).
- Tested: `npm test` (12 headless climb-route and determinism checks pass), check_stack PASS, Playwright full scenario PASS on desktop, portrait and landscape phone (DPR 3), no console errors. Fixed after looking at screenshots: the near fence hid the raccoons (now see-through), camera was too far for phones, notepad too big.
- Not verified: how it feels on a real phone, frame rate on a real GPU (headless software rendering shows 7–9 fps, which says nothing).
- Next: Jonah plays on his phone; then milestone 2, two phones in the same park via the relay.
