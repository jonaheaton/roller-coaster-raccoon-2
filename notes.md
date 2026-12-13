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

## 2026-12-13: Feel pass after Jonah's first phone playtest
- Feedback: joystick mostly natural; climbing awkward, "sliding on things"; wants camera control; jumping needs more testing.
- Climbing: climb now rises, then scoots smoothly onto the top (was a 0.5 m pop). Walking pauses briefly at ledges before dropping off (running goes straight over), so you stop sliding off narrow tops. Movement eases in and out over 0.07 s, and the model turns smoothly.
- Camera: orbit camera. Touch: drag the right half to turn, pinch to zoom, double-tap to reset. Desktop: mouse drag, wheel, Q/E, C. Movement is relative to the camera. Anything between the camera and your raccoon fades out.
- Jumping: coyote time (0.1 s), jump buffering (0.15 s), faster falls (1.6x gravity), and a blob shadow straight under each raccoon to judge landings.
- Tests: 19 headless checks pass (added jump height, jump onto counter, buffered jump, coyote jump, ledge pause, smooth climb-over). Playwright full scenario passes on all three viewports with no console errors; added camera-turned and faded-stand screenshots.
- Open: is the ledge pause too sticky or not enough? Does the camera drag fight the joystick? Ask Jonah.
