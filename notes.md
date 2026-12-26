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

## 2026-12-13: Milestone 2, online two-player (host-authoritative)
- "Play with a friend" makes a 4-letter room, a join link and a QR code (Share button uses the phone's share sheet). The friend opens the link and taps Join: no accounts.
- Host runs the real sim and sends snapshots 20 times a second (net_tick_rate). Guest runs the sim locally too, so its own raccoon responds instantly; it sends its commands to the host and eases toward the host's snapshots (snaps if more than 1.5 m apart). Guest can only ever control raccoon 2.
- Relay: `relay/` (stateless Python WebSocket relay from the adding-multiplayer skill). Default URL wss://roller-coaster-raccoon-relay.fly.dev, override with `?relay=`. NOT DEPLOYED YET: until it is, Play with a friend shows "Couldn't reach the game server".
- Swap is hidden while a friend is connected, and comes back if they leave. Status pill shows connection state.
- Tests: `npm run relay` in one shell, then `npm run test:multiplayer`: two phone-sized browsers, 14 checks pass (one-tap join, guest controls raccoon 2, both see each other move within 0.6 m, chitter crosses over, leave handling, no console errors). Movement tests and playtest still pass.
- Open: real phones over the internet (latency), Fly cold start delay after idle, host going to sleep or switching apps ends the game for the guest.

## 2026-12-13: Relay live on Fly.io
- Jonah deployed `relay/` to Fly as roller-coaster-raccoon-relay (wss://roller-coaster-raccoon-relay.fly.dev), scale-to-zero.
- The milestone 2 Pages deploy had timed out on GitHub's side; an empty commit (68d665e) redeployed it.
- Verified on the live site from two tabs in the browser on Jonah's Mac: room created through the Fly relay, guest joined in one tap and started with the host, guest raccoon moved 2.45 m on the host with both copies agreeing, chitter crossed over, host raccoon moved 1.75 m on the guest with both agreeing, no console errors.
- Not verified: two real phones on different networks; first-join delay after the relay has been idle.

## 2026-12-13: Art style exploration (5 looks)
- Jonah: graphics are "super blocky"; wants 4 or 5 distinct looks with pros and cons to choose from.
- New render-only park models (`src/assets/park.ts`): striped snack stand with SNACKS sign and bulb string, round fountain with water and coins in the top bowl, carousel with turning bobbing horses and a scalloped striped roof, iron lamp posts, ticket kiosk, slatted benches, rope queue, coaster station sign "THE RACCOONATOR", hedge-and-railing perimeter, a proper coaster with twin rails, ties, supports and a moving train, tiled paths, varied grass, trees, bushes, trash cans, balloons. Collision is unchanged (still the boxes), so the round fountain and carousel have invisible square corners for now.
- Styles (`src/render/styles.ts`), chosen with `?style=` or the Look menu on the title screen: toon (cel shading + ink outlines, golden hour), diorama (soft rounded toy look + tilt-shift blur), night (dark blue night, warm lamp light, bloom), paper (grainy paper materials, muted pastels, brown cut edges, vignette), retro (chunky pixels, limited colours, dithering). Default stays greybox until Jonah picks.
- Screenshots: `node scripts/style-shots.mjs` (3 identical views per style) in playtest/out/styles/.
- Tests: npm test passes, playtest passes, style shots have no console errors. Performance on a real phone not measured; post-processing styles (diorama, night, retro) cost more.

## 2026-12-13: Time of day for every look
- Jonah: wants night, early morning, daytime, afternoon and early evening versions of each look, with time cycling during the game.
- Sim: `hourOf(state)` derives the park clock from the tick (tunables day_length_minutes = 12, start_hour = 7), so host and guest always agree. Tests: starts at start_hour, +6 h after a quarter cycle, wraps after a full cycle.
- Render: `src/render/timeofday.ts` keyframes (pre-dawn, dawn, early morning, mid-morning, midday, afternoon, golden hour, early evening, dusk, night) blended by hour: sky, fog, sun/moon colour, height and direction, fill light, lamp level, glow. Lamp post, stand, carousel and booth point lights and every bulb fade on toward evening; bloom only runs when lamps glow (off in daylight to save phones).
- Looks now set only palette, materials, a colour grade and post effects. Night Carnival folded into the night phase of every look (?style=night still opens toon at night). Pocket Retro skips glow.
- Title screen: Look and Time menus (Time: cycles during play, or freeze one of the five). Clock pill in the HUD. `?time=` freezes it (name or hour); `__game.setHour()` for screenshots.
- Tests: npm test (25 checks) pass, playtest pass, multiplayer two-browser test pass, 20 look x time screenshots with no console errors. Retro at early evening crushes toward red with its limited colours.

## 2026-12-13: The human cast, in every look
- Jonah asked what people would look like in each look. New `src/assets/people.ts`: Officer Barb (guard: police cap, badge, belt, flashlight), Mr. Pembrook (owner: top hat, purple tailcoat, white moustache, cane, watch chain), ride operator (visor, striped vest, clipboard), and four guests (corn dog and sunglasses, camera, cotton candy, a kid with a propeller cap and balloon). Chunky toy proportions, dot eyes, a range of skin tones, idle bob and head turns.
- Materials now accept raw colours, graded per look (muted for paper, bolder for retro), and get the look's outlines.
- Render only: shown as a lineup on the plaza with `?cast=1`. They become sim entities (with routines, sight and chasing) when guests and the guard are built.
- Tests: npm test and playtest pass; cast shots in all four looks by day and evening, no console errors.

## 2026-12-13: Three new looks, Pocket Retro retired
- Jonah: hates Pocket Retro; Toon, Diorama and Paper are "okay but not exactly" it. Asked for 3 more after research, with sub-agents brainstorming first.
- Three research agents pitched 12 directions (cozy indie 3D; illustrative and painterly; park sims and toy-like hits). Picked the three most distinct from the existing looks and each other:
  - Attraction Poster (vintage Disneyland posters, Firewatch): two flat "inks" per colour with hard shadows, no outlines, strong colour fog that layers the distance, screen-print grain and a slightly mis-registered dark plate.
  - Claymation (Aardman, a real-time clay rendering report): waxy sheen, thumbprint bump map, warm plasticine palette, and boxes rebuilt with more segments so a static wobble puffs them into lumpy, pillowy shapes.
  - Funny Pages (Spider-Verse, Hi-Fi Rush): two-tone shading with ink outlines, Ben-Day halftone dots only in the shadows, newsprint tint, tiny colour misregistration.
- Not built, for later if wanted: Felt Puppet Park, Jelly Bean Midway (glossy), Neon Midway (Tunic-style bloom), Moebius line + hatching, Storybook watercolour (expensive), Pencil & Pop (grey world with spot colour), Sunday Sketchbook (flat Goose-style), Faceted Postcard (Monument Valley).
- Removed Pocket Retro from the menu and code.
- First pass bugs fixed from screenshots: per-channel posterize wrecked Poster's dusk (replaced by two-step shading); Funny Pages dotted everything (dots now only below a darkness threshold); Claymation looked like Toon from afar (more geometry so the wobble shows).
- Tests: npm test, playtest, multiplayer two-browser test pass; all six looks shot at five times of day, three views and the cast, no console errors.

## 2026-12-13: Real animation-style samples (shape, proportion, motion)
- Jonah: the six looks were "mostly a variation of colour palette, not really of animation style". Correct: they shared every model and every movement. He picked the families to explore: Pixar-style 3D, stop-motion, anime/Ghibli, flat graphic (Goose), hand-drawn sketchy; and asked for style samples (raccoon, guard, snack stand) rather than the whole park.
- New `samples.html` (`src/samples/`): one 7-second scene played in each style: raccoon sneaks in, guard strolls and stops ("?"), raccoon hops onto the counter and grabs the corn dog, guard double-takes ("!"), raccoon hops down and runs, guard lunges. Each style builds its own models and sets its own acting (squash and stretch, follow-through, bounce, waddle, size of the take, blinking), plus its own marks, set dressing, lighting and post effects.
  - Pixar: rounded appealing shapes, big glossy eyes with lids, brows and highlights, fur sheen, warm key plus cool rim, full squash/stretch and a big take.
  - Stop-motion: lumpy clay with thumbprints, felt clothes and awning, egg eyes and a toothy Aardman grin, crooked cardboard set, painted backdrop; animated on twos at 12 fps with frame-to-frame jitter.
  - Anime/Ghibli: painted cumulus sky, swaying grass, two-tone cel shading with thin brown lines; tanuki-like raccoon with a pointed muzzle, tall slim guard with anime eyes and a swaying ponytail, sweat drop on the "!".
  - Flat graphic: three flat tones per surface, no lighting or texture, flat blob shadows, bean-and-dot characters, snappy waddle.
  - Hand-drawn: watercolour washes on paper, sepia ink outlines and creases that redraw 8 times a second, pencil hatching in shadows.
- `scripts/sample-shots.mjs` takes stills and 15 fps frame sequences; clips encoded with ffmpeg.
- Tests: npm test and playtest pass (game unchanged); all five samples render with no console errors. Fixed from screenshots: Pixar awning facing the wrong way, flat style framed too tight, hand-drawn hatching everywhere with faint ink.

## 2026-12-13: Current game style added to the animation comparison
- Jonah noticed the original style was missing from the comparison. Added `src/samples/current.ts`: the same scene built from the game's own factories (makeRaccoon, makeGuard, dressBox, trees) in the original flat-shaded look, moving only as the game does now (bob, tail wag, head turn, small hop; no leg cycle, squash or facial acting). Listed first as the baseline on samples.html and on the comparison page.
- `Person` from people.ts now also exposes its head, arms and legs so samples can pose them.
- Tests: npm test and playtest pass; sample renders with no console errors.

## 2026-12-13: Toy park sample and a 20-style catalog
- Jonah asked how Sneaky Sasquatch's style would be classified (toy-like stylized low-poly), wanted it added as a sample, and wanted ~20 distinct styles researched with references and pros/cons (he shared Gemini's list of 20).
- New `src/samples/toy.ts`: chunky rounded toy shapes, solid colours, no textures or outlines, soft bright light; dot-eyed blocky guard; lumbering bob and waddle, small squash, surprise hop. Second in the samples menu.
- Four Sonnet research agents (2D-led, 3D shader, tactile/motion-led, comparable prank games) produced JSON in `docs/style-research/`. Merged into 20 styles (`catalog-20.js`) plus 7 "also looked at". Corrections to Gemini's list: Banner Saga is hand-drawn, not rotoscoped; Cuphead runs at 24 fps with every frame drawn; Shredder's Revenge is pixel art; Child of Light's Steam ID was wrong.
- Reference images: agents could only fetch page text, not view screenshots. The page links to official store pages and sites (where the screenshots are) instead of copying studio images.
- Tests: npm test, playtest pass; toy sample renders with no console errors; catalog page checked at 390 px.
- Open: Jonah picks which catalog styles get clips next. Reference links were fetched by agents but not eyeballed; Dishonored and Borderlands Steam pages sit behind age gates.

## 2026-12-13: Eight more style samples (strong fits and phone-cheap)
- Jonah asked for clips of every catalog style with a strong fit or a low phone cost, strong fits first. Four agents built them in parallel (brief in docs/style-research/build-brief.md), each in its own file:
  - Strong fits: `cel` (three-band toon, ink hulls, swapped drawn faces, smooth cartoon acting), `twos` (held drawings on a 24 fps timing sheet with smears, focus lines and a sweat drop; camera stays smooth), `paper` (hinged paper cards that billboard to the camera and card-flip to turn; swapped drawn faces), `squishy` (spring-driven jelly bodies, floppy limbs, the guard trips and faceplants).
  - Phone-cheap: `hose` (noodle limbs rebuilt per frame, everything bounces on one beat, old-film post pass), `thick` (unlit fills, constant-width thick outlines, pose-to-pose snaps with a freeze-frame hit), `lowres` (rendered at about 1/4.5 resolution with nearest upscale and pixel-snapped motion), `voxel` (merged cube parts, travel only by hops, cube-confetti burst).
- My fixes after review: voxel and twos SNACKS signs were clipped at the top of frame (shrunk/lowered, and moved to the counter front for twos); squishy hid the floating "!" after the faceplant.
- Tests: npm test and playtest pass; every new sample renders with no console errors; clips recorded at 15 fps.
- Open: motion can only be judged by watching or playing; Jonah to pick favourites (or mixes) for a playable round. Portrait framing of the samples page is only partly checked (the style bar now has 15 links and covers part of the scene on a phone).

## 2026-12-14: Realism side of the style catalog
- Jonah asked to explore more realistic styles (e.g. GTA 6) at different gradations before committing. Two Sonnet agents researched realism in games (docs/style-research/realism.json) and what realism tricks three.js can do on a phone (realism-tech.json). GTA 6 launched Nov 19, 2026 (checked by web search).
- Catalog grew from 20 to 28 with 8 realism styles (realism.js): cinematic, found footage, miniature diorama, grounded stylized, real animal in a stylized world, theme-park sim, painted realism, muted minimal.
- Built three clips (agents were cut off overnight by a rate limit and resumed): `cinematic` (golden-hour sky-lit PBR, shell fur, 9k wind grass, planted-foot IK gaits, focus pull, grade), `cctv` (night CCTV at 12.5 fps with distortion, compression, REC and timestamp overlay), `miniature` (painted figurines on a model baseboard, flocked grass, tilt-shift, 15 fps stepping).
- Tests: npm test and playtest pass; all three render with no console errors; page checked at 390 px.
- Open: cinematic and miniature are slow to render in software GL and probably heavy on phones (unmeasured). Miniature's SNACKS sign is lost in the tilt-shift blur.

## 2026-12-14: Classic cel shading in the game
- Jonah is leaning toward classic cel shading and wanted to play it next to the current look.
- New `src/assets/cel.ts`: constant-width ink outlines (welded hull, view-space push, no raycast), the sample's raccoon (drawn face and mouth decals swapped per state, 4 legs, ringed tail, player scarf with a flap), render-only acting from sim state (trot bob, squash on landing, stretch in the air, tucked legs, scrabbling climb, head into turns, sprung tail, faces: blink, glance, set jaw, shock when falling, grin on chitter), and a stepped-band sky dome with curly clouds recoloured from the time of day.
- `styles.ts`: new `cel` look (toon recipe, saturated palette, navy ink). `three-renderer.ts`: cel uses PCF (hard, unblurred) shadows, ink outlines, cel raccoons and the sky.
- UI: "Classic Cel Shading" in the title Look menu; a 🎨 button (solo only) swaps between original and cel and drops straight back into play (`autostart=1`). Hidden when online, since switching reloads.
- Tests: npm test, playtest and check_stack pass; style shots of original vs cel at day and evening; a scripted walk/jump/land run and the swap button checked with no console errors.
- Open: guests and staff (cast) use toon materials but not the drawn-face treatment; swapping looks restarts the checklist; phone frame rate unmeasured.

## 2026-12-14: Cel by default, shared look online, a turning merry-go-round
- Jonah liked cel shading: it's now the default (`?style=greybox` for the original). He noticed a friend joined his cel game in the original look; invite links now carry `style` (and `time` if frozen), and the multiplayer test checks the link.
- The merry-go-round only spun in the drawing. Now the sim turns it (`carousel_spin` 0.35 rad/s, `carouselAngle(s)` from the tick): a grounded raccoon on the platform is rotated round the centre and turns with it, and the renderer draws the ride at the same angle during play (idles on the title screen).
- Jonah could walk from the lamp post onto the carousel roof. Boxes can now be `jumpOnly`; the carousel roof is, so from the lamp you must jump for it (push-climbing still works mid-air). Checklist hint now says "jump from the lamp post".
- Tests: movement tests updated (lamp to roof needs a jump; jump works; carousel carries a rider 0.7 rad in 2 s at constant radius and facing; ground does not spin); npm test and playtest pass. Multiplayer test: link, join, control, chitter, swap and disconnect pass; its distance and agreement checks are timing-sensitive on this 2-core software-GL box (cel renders slowly so the real-time loop runs fewer ticks), worth rechecking on real phones.

## 2026-12-14: Carousel fixes from Jonah's phone playtest
- Jonah: merry-go-round speed is good. But he reached the carousel roof without jumping, and stood on thin air between the lamp and the carousel; the carousel floor had jagged pink and yellow streaks.
- Thin air: the sim treated the carousel floor, pole and roof as squares while they're drawn as circles, so the roof's corners were invisible floor. Boxes can now be `round` (cylinder of diameter w); collision, standing and climb landing spots use the circle. The carousel parts are round.
- No jump needed: walking diagonally off the lamp counted as "in the air", which my jump-only rule allowed. Jump-only ledges now need a buffered jump or upward motion (vy > 0); falling or stepping off something doesn't count. The lamp moved from (6.6, 1.6) (next to the old invisible corner) to (6.35, -2), just outside the round roof's edge.
- Streaks: z-fighting, not shadows. The gold trim was a capped cylinder whose top face sat exactly on the floor's top face; now it's an open band.
- Tests: walking off the lamp in 14 directions never reaches the roof; jumping toward it from -40 to +40 degrees does; movement tests updated; npm test and playtest pass.

## 2026-12-14: One look
- Jonah: keep cel shading, no other styles for a while; controls feel pretty good. Removed the 🎨 look button and the title Look menu (Time menu stays). `?style=` still works for comparisons.
- Tests: npm test and playtest pass; title and play screens checked.

## 2026-12-14: Answers from Jonah's phone session
- Merry-go-round speed is good; the jump from the lamp to the roof works.
- Controls "feel like they're pretty good" (closes the ledge, jumping, climbing and camera-vs-buttons questions for now).
- Cel shading is the look; no other styles for a while.

## 2026-12-14: Guests, Officer Barb, Snag a snack, playtest notes (MVP pranks step 1 and 2)
- Jonah asked for steps 1 and 2 together plus the feedback button, then a break while he and review agents playtest, then steps 3 to 5.
- Sim (src/sim/world.ts, pure and deterministic, its own RNG state inside the world so it can be sent over the network):
  - 15 guests on a hand-placed path network (tests check every path clears obstacles); they wander, wait at spots, buy food at the snack stand, eat it over 40 s.
  - Guest 0 waits outside the dumpster yard with a corn dog (the spec's first 30 seconds).
  - Chitter startles guests within 7 m: they jump, food flies toward the noise (catchable in the air), and they point "RACCOON!", which Barb hears within 13 m.
  - Grab: pick up food, drop it, or snatch it from a guest's hand. First food in a raccoon's paws completes Snag a snack (+5 coins).
  - Officer Barb: patrol loop with look-around pauses; sight cone (8 m, 70 degrees) blocked by walls; never looks above 1.6 m; suspicion fills faster up close; chase at 4.2 m/s (raccoon sprint is 5); catch within 0.8 m if the raccoon is at most 1 m up; carries it to the front gate (food dropped), 1 s daze; investigates chitters and pointing guests; gives up after 5 s out of sight or reach, and then ignores a raccoon she can't reach for 12 s.
- Network: the host sends the (rounded) world in each snapshot; the guest replaces its world and keeps stepping it between snapshots; holding/caught/stun on the guest's own raccoon always come from the host.
- Render: people from people.ts with drawn cel faces (normal, blink, squint, shock, yell, happy, chew), walk cycles, startle jump, pointing + "RACCOON!" bubble, eating; Barb's ground cone (yellow to red), "?" meter that fills, "!" in a chase, hat hop, carry pose; food meshes in hands, mouths, air and on the ground; coin bursts; dizzy stars.
- Performance: draw calls went from 1,500-2,700 to about 280-535 by merging static pieces per node (src/render/merge.ts, vertex colours), flattening scenery, blob shadows for people, merged coaster bulbs, and ink-outline LOD for people beyond 11 m. Adaptive quality steps down (resolution, outlines, shadows) if play stays under 40 fps for 4 s; ?quality=N forces, ?fps shows fps and draws. Real phone fps unmeasured.
- UI: prank notepad (later pranks listed as coming soon), coins pill, Grab/Drop label, toasts, new procedural sounds; 📝 playtest note (posts a prefilled GitHub issue, or Share; saved in localStorage; pauses solo play; adds build, position, Barb state, fps, draws, quality, device).
- Tests: tests/world.test.ts (paths, corn dog, catch/grab/drop/snatch, coins once, Barb sees/chases/catches/carries/releases, never looks up, walls block, gives up on dumpster, investigates chitter, determinism over 100 s, guests wander); playtest PASS (completeGoal plays Snag a snack through the real rules); multiplayer test adds world sync checks (guests, Barb, coins, notepad) which pass; its old timing-sensitive movement check is flaky on this machine.

## 2026-12-14 — Review fixes for guests + Officer Barb
- Barb routes with Dijkstra over the path network (navTo) in every walking mode, with stuck safety nets (carry releases at the gate after 3 s stuck, patrol skips a waypoint, etc.). New Barb-only waypoints inside the dumpster yard (19-22) fix her freezing there.
- walkTo no longer pins a walker that's already squeezed against a box.
- Barb gives up on raccoons she can't reach (fountain, ledges) and ignores them for guard_ignore_time instead of looping chases. Chitter alerts her out to guard_hear_radius.
- Guest phone: world keeps walking between snapshots, but grabs, chitters and events come only from the host (no double sounds/toasts). Items glide between snapshots.
- Grab carries the player's intent (drop flag) so lag can't turn a pick-up into a drop. Dazed or carried raccoons can't jump, chitter or grab.
- Food meshes are cached per kind (no leak); held food is 1.8x bigger. Coin burst appears over the raccoon who snagged the snack (w.snackBy).
- UI from the phone UX review: Grab dims when nothing is in reach; notepad hides "coming soon" lines; long toasts wrap; game pauses while a phone is upright (solo); feedback form compacts on short screens, closes on backdrop tap, no autofocus on phones; Enter in the note box no longer starts the game; Swap label shortened; white rim on Barb's cone; adaptive quality threshold lowered to 27 fps.
- Tested: npm test (all pass), fuzz 10 x 20 min (no stuck/inside-wall issues), playtest PASS. Multiplayer: world sync + chitter pass; movement-timing checks still flaky on this 2-core software-GL box.
- Open: Barb balance (random-walk bots get caught 45-100 times per 20 min; waiting on gameplay agent), vision cone not clipped by walls, snapshot size ~3.5 KB.

## 2026-12-14 — Barb balance (gameplay agent report)
- Release grace (guard_release_grace 6 s) + Barb returns to the far end of her beat: the gate re-catch loop is gone (re-catches within 10 s: 1021 → 11 for the careless bot).
- notice_fill_time 1.5. Unreachable raccoons: suspicion capped at 0.8, stare guard_stare_time 4 s, then ignore. Blocked chases count as "lost" (escape by ducking behind the carousel now takes chase_give_up_time, not 1.5 s).
- Barb escapes tight spots (e.g. behind the coaster queue rail) via escapeSpot before routing; fixed a fuzz-found patrol freeze there.
- Bot catches/10 min: naive 9.6, naive+chitter 11.0, sprint-away 7.1, path-flee 6.0, climber 5.8.
- Tests: npm test pass (new: no chase on a dumpster, grace after release); fuzz 10 x 20 min clean.
- Not changed: Barb enters the dumpster yard more now (she can route in when chasing/investigating). Design call for Jonah; added to PLAYTEST.

## 2026-12-14 — Steps 3 to 5: stacking, Make a wish, Hat trick, Lost property, A ticket please, the coaster finale
- Jonah playtested steps 1-2: "everything works well". Asked for steps 3-5.
- Sim: Stack command (R / Stack button): the presser climbs on its partner (stack_range 1.3 m, same level). Bottom = legs (stacked_walk_speed, no jump/climb/grab/chitter); top = hands (grab with stack_reach_bonus, chitter, Jump hops off). Opposite sticks for stack_wobble_time topple it. Barb catching either half topples it. State lives in w.stack so it syncs with the world.
- Trench coat: hangs on a Lost & Found hook by the booth's back door (plaza side). A stack where either raccoon holds it wears it; Barb's "?" doesn't fill for it. Grabbing (except buying), chittering, hopping off or toppling where Barb can see blows it (coat falls, sus jumps to disguise_blown_suspicion). Unstacking anywhere drops the coat.
- Make a wish: stack inside the fountain (both climb in), top grabs under the basin: +10.
- Hat trick: Mr. Pembrook strolls the east plaza and carousel. Chitter near him: he marches to the nearest standable spot below the noise and glares for 6 s. A raccoon falling past his head takes the hat; he's shocked 1.3 s, yells for Barb, then follows it (snatches it back if he reaches you, picks it up off the ground). Drop it on the carousel platform: it rides round, +5, and he chases it round the ring for 20 s, then sulks bareheaded.
- A ticket, please: the disguised stack's top grabs at the booth window with 15+ coins. Undisguised: clerk shrieks, Barb hears.
- Finale: disguised + ticket within 1.8 m of the operator → front-row ride (camera follows the car, Barb stares at the coaster), results card after 14 s with time and best time (localStorage). Undisguised raccoons near her: "Humans only! RACCOON!" and Barb hears.
- Render/UI: Pembrook and the operator, speech bubbles, kids saying "That man looks weird", coat worn over the stack (bottom raccoon hidden; feet and striped tail poke out), hat and folded coat items, coat on its hook, basin coins vanish after the wish, notepad lists all six (next one bold), one-time hints near each locked thing, Buy label at the window, Stack/Hop off button, solo stack control (stick drives the bottom, buttons act for the top), controls hidden during the ride.
- Tests: tests/pranks.test.ts (stacking rules, wish, lure/snatch/carousel/chase/sulk, take-back, coat, disguise, blown, ticket, operator, finale, caught while stacked, determinism). Playtest full PASS; progression plays all six goals through the real rules. Multiplayer: guest stacks onto host, sees the stack ride, results card on both phones; the old host-raccoon timing check is still flaky on this machine. Fuzz 3 seeds x 10 min with random stacking: no issues.
- Not built: throwing (hold B). The hat goes onto the carousel by dropping it there.

## 2026-12-14 — Review fixes for steps 3 to 5 (gameplay bots + code/phone review agents)
- Gameplay bots: a scripted team finished the whole round in 30/30 seeds (median 70 s with full knowledge; humans will be far slower); no prank completed by random play in 20 x 10 min.
- Fixed: the coat now really falls on the floor when a stack comes apart (it used to be caught at once, so a blown disguise cost nothing). Hat snatch needs a fall from 1.85 m+ (a lamp or a roof); a jump off a bench used to work 20/20. Things landing inside a box pop out to open floor (a hat could fall inside the snack stand for good). Pembrook gives up looking for an unreachable hat after owner_follow_time (25 s) and sulks; shock time 2 s (owner_shock_time). He won't be lured into the dumpster yard. Barb never grabs a disguised stack, even mid-chase. Wobble only counts after the top's stick has been let go once. Buying a ticket with full paws is fine. Boarding needs a clear line to the operator. Barb's beat now stops at the ticket booth, right by the Lost & Found hook (Lost property had no tension). The disguise respects Barb's release grace.
- Multiplayer: the guest's in-between world steps no longer do catches, hat snatches or boarding (host only); its raccoon snaps to the host's position when its stack role changes; speech, last prank and stack restored after local steps.
- UI: toasts moved to bottom centre (they hid speech bubbles), speech bubbles scale with camera distance, one kid remark at a time, chase camera for the ride (and notepad hidden), Stack button uses the sim's exact test, shortcut/test runs don't save a best time, coat hint says Grab.
- Barb bots after the patrol change: path-fleeing bot 6.9 catches/10 min (8/10 runs in 3–8), careless walker 10.3.
- Tests: npm test all pass (new checks for each fix), playtest full + progression PASS, multiplayer PASS.
- Open: SPEC's "shuffled guard route each round" isn't built (seeds barely vary the round); throwing isn't built; notepad can cover bubbles on the left.

## 2026-12-14 — Step A: disguise look, what stolen things are for, better hints
- Jonah's playtest feedback: trouble stealing Pembrook's hat (needs better hints); saw himself standing on thin air (the fountain was a 6 m square under a round model; now a cylinder, as are the pillar and basin).
- Coat: lathe-turned shape with shoulders, lapels, turned-up collar, belt and buckle, double-breasted buttons, sleeves with paws out of the cuffs, tail out of the back vent; shuffling feet, sway and bob when walking; the top raccoon sways with it. Pembrook's hat is worn on the head when the top raccoon holds it in the coat.
- Sim: corn dog lures Barb (snack mode: walks to it, eats 10 s, sees nothing); ice cream slip trap (Barb drops a carried raccoon, Pembrook loses his hat, guests drop food); popcorn crowds guests; selling snacks in the coat (+3, not misbehaving); gentleman's ticket 10 coins; Pembrook double-take.
- UI: notepad shows the next step under the current prank (Hat trick has four stages); Grab says Sell/Buy; toasts for slips, Barb eating, sales; Barb eating (corn dog in hand) and slipped (flat on her back) poses.
- Tests: new prank tests for each; npm test, playtest full + progression, multiplayer all pass; fuzz 2 seeds x 8 min clean.

## 2026-12-14 — Park 2.0 map draft (for Jonah's review, nothing built)
- src/sim/park-layout.json holds the draft layout as data (fence outline, gate, outside alley/street, hills, lake, curving paths, rides, buildings, games, people, poles/wires/trees/ivy walls, bushes); scripts/park2_map.py draws docs/park2/map.svg from it. Shared with Jonah as a Design canvas, "Park 2.0 map draft".
- Open questions: size (~3x today's), ride placement, how dramatic the terrain should be, anything to add before building.

## 2026-12-14 — Park 2.0 stage 1: new layout, hills, two officers, the van
- Jonah approved the v2 map and asked for stage 1.
- Layout from src/sim/park-layout.json (the map's source too): smooth fence (wall segments, new "seg" collision shape), front gate gap with posts, three climbable ivy patches, outer walls round the alley and street, the lake as a polygon nobody walks into (and can be seen across). Snack stand, fountain, carousel, booth, coaster entrance moved to the map's spots; prank constants now come from the layout.
- Path network generated from the layout's paths (points every 4 m, links between paths within 4.5 m with nothing in the way): 91 points, all connected. People's walkability uses a 0.2 m grid built once (fast route finding).
- Terrain is render-only: groundAt() (src/render/terrain.ts) from the ridge/slope/ripple/creek/lake formula, flattened under every building, ride and plaza; everything drawn is lifted by it. Officers' cones lie over the hills.
- Two officers (w.guards): Barb on the west beat, Dale (new model) on the east. Catch = sack for 3 s (caught_bag_time) then the animal-control van (drawn at the nearest of 3 stops) drops you dazed in the alley; partner chitter within 2.5 m (rescue_radius) or ice cream frees you. Officers ignore anything outside the fence. Old carry-to-gate removed.
- Tests: all suites rewritten for the new spots (+ checks: start/release outside, gate open, beats walkable, sack + van under 5 s, nearest van stop, rescue, outside ignored, two beats). Playtest full + progression PASS. Multiplayer PASS (one run had the usual slow-machine timing misses). Fuzz 3 seeds x 10 min per officer: no stuck officers; fixed guests clipping a bench on the fountain ring. Careless wandering bot: 11 catches / 10 min.
- Open: bridges, tunnels, sewer, poles and wires, climbable trees, hiding in bushes (stage 2). Ride spots are empty grass until stage 3.

## 2026-12-14 — Park 2.0 stages 2 to 4: climbing, hiding, sewer, rides, games, backlot puzzles
- Jonah asked for "steps 3-5"; confirmed as Park 2.0 stages 2, 3 and 4 (all the rest of the plan).
- New sim module src/sim/attractions.ts (rides, games, backlot, sewer, throwing, bushes, lake splash) and render module src/render/park2-view.ts. Collision shapes for everything in level.ts; moving and opening boxes (drop ring, bucket, staff door, office cage) set each tick by setDynamic and carry anyone standing on them. Wall segments are now flat-ended (a wide tunnel roof had invisible round ends).
- Movement: tall telephone poles climb all the way; wire assist keeps you on a wire; launched raccoons (seesaw, bumper knock) don't steer in the air; landing speed recorded for the striker, seesaw and moles.
- Officers: can't see into bushes (beyond 2.5 m), the sewer, the tunnel or Ferris cars; can't catch riders or raccoons underground. Cameras radio the nearest officer anywhere. Guests stay off the staff path.
- Ground: structure pads (one flat pad per ride, game and the backlot), a level tunnel floor, a lake-bridge deck for groundAt (the ground mesh uses terrainAt), the creek no longer dips under paths (footbridges drawn at each crossing).
- HUD: notepad has a second page (tap) with side jobs and the nearest one's hint; Grab button labels (Go down, Climb out, Pick duck, Take ring, Throw, Cameras off, Brake wheel, Jackpot!, Crank, Take cash, Take jar, Grab purse); place hints; toasts for found change, monitors and camera alarms.
- Tests: new tests/park2.test.ts (poles, wires, trees, bushes, sewer, coat vs manhole, bridge, lake splash, tunnel sight, Ferris/drop/bumper, staff door and gentleman, cameras on/off, determinism) all pass; old suites pass. Progression playtest PASS with all 16 goals (side jobs are played through the real rules: rings, moles, seesaw, bucket, brake, jackpot, cameras, door). Full playtest PASS. Multiplayer: everything passes except the timing-sensitive "guest and host agree" check, which failed twice then agreed exactly on an instrumented rerun (the old build flakes on a different timing check here).
- Draw calls on the test machine (844x390, cel): 345 to 659 depending on the view, up from 221 to 461.
- Open: whether coins need a new use (there's now much more money than the 15-coin ticket); the staff tunnel was dropped; rides have no other riders except the bumper cars.
- Follow-up (same day): pole on the midway path moved (guests brushed it in a 10-run officer/guest fuzz; now clean). Sewer now shows glowing eyes under the grate and yellow arrows toward the connected manholes. The camera rises with you on the Ferris wheel and wires. Debug teleport clears rides and the sewer.
- Multiplayer check "guest and host agree on guest raccoon" fails on this machine with this build (guest 1.4 m behind after a snap-back); the instrumented rerun agreed exactly. Both browser pages run near 3 to 4 fps in software rendering here, so the sims drift apart under the 250 ms frame cap. Needs a check on two real phones.

## 2026-12-14 — Zoom, a folded notepad, and a real walk cycle (Jonah's playtest)
- Jonah: no way to zoom; the notepad takes up a big part of the screen; the raccoon is "just a blob that moves". He picked from a brainstorm: zoom presets + wider pinch + smart camera; collapsed notepad pill.
- Zoom: 🔍 button cycles close/normal/far; pinch range 3 to 30 m (was 5 to 18); the camera eases out 1.2 to 1.45x when you're up high or riding, in to 0.72x in the tunnel and backlot.
- Notepad: a pill showing just the current prank (📋 Snag a snack · n/10 side). Tap opens the full list for 9 s; tap the tab line for side jobs; tap again to fold. It pops when the goal changes.
- Walk cycle bug: the renderer passed the raccoon's speed in metres per tick (60 times too small), so the cel raccoon's trot never switched on. Fixed, and the gait now advances with distance (no skating), trots with diagonal pairs, gallops when sprinting, lifts its paws, waddles, nods and swings its tail. Checked by reading leg angles while walking (about ±0.7 rad) and side-view frames.

## 2026-12-14 — Fixed Jonah's GitHub bugs #1 and #2
- #1 "Stuck on the wall" (x=-20.9 y=2.2 z=24.2): climbing an ivy patch near its end landed the raccoon where the ivy tucks under the 4 m fence, so every move counted as "into a wall". Ivy landings now keep clear of the ends, and a raccoon already overlapping a wall may always move away from it (a general unstick). Regression tests in tests/park2.test.ts.
- #2 "Arrows aren't visible at this time of day": the sewer's yellow arrows vanished on yellow paving in daylight. Now big white arrows with a dark rim, drawn on top of everything, bobbing.

## 2026-12-14 — Solo stacks need a swap; walkthrough dropped
- Jonah did the Hat trick himself, so the recorded walkthrough was stopped (the drive hook it needed, window.__game.drive, stays for tests and future recordings).
- Jonah: stacked, the bottom raccoon moves and the top acts, and solo you should have to swap (or have a friend). Solo stacks now control only the selected raccoon; the bottom's Grab, Chitter and Jump dim; a toast explains on stacking.
- Puzzle map (draft for Jonah, nothing built): Whiteboard "Roller Coaster Raccoon puzzle map", https://claude.ai/artifact/XMSjXkYh4aP4bVZaVwCqSK. Lanes: main line (built), power (live wires, a breaker only a stack reaches, blackout chaos), keys (ice cream slips Dale, keyring unlocks sewers and the staff door), rat chaos chain (food pile, rats, panic, food court closed, loop), and prizes with an obvious and an "aha" use (ring, duck, bell, plush mole, coat, hat). Open questions are on the board. Jonah's rules: dual-use items, chaos builds on chaos, wires and sewers unlocked over time, stacking at the heart.

## 2026-12-14 — Power, keys and the rat chain (built), then back to design
- Built as in SPEC's changelog. Tests: tests/park2.test.ts gains the zap (and landing clear of the wire), breaker out of reach alone, stack pulls it, officers run to the Ferris wheel, rides stop, flip back on; locked manholes, Dale's keyring from an ice-cream slip, unlocking the sewer, keyring opens the staff door; rats only with the sewer open, panic drops food, rats eat, till then free snack, food court reopens. Old wire and sewer tests now turn the power off / unlock the sewer. npm test, full playtest and progression (19 goals) pass.
- Jonah (23:35-23:39): the puzzle map isn't ambitious enough; wants many more ideas where both raccoons work at once, variations, how puzzles interact, possibly new park sections (a zoo, releasing a bear); stop building and do design first; the design doc should be illustrated (mock-ups, maps of where each raccoon is, animation) rather than boxes and arrows.
- Design doc v2: new page "Puzzle ideas v2" on the puzzle-map whiteboard (https://claude.ai/artifact/XMSjXkYh4aP4bVZaVwCqSK#page-p2): twelve ideas, each with a looping top-down mock-up (a small embedded page) and what each raccoon does at the same moment, the aha, what it leads to and variations. Sections: the zoo (bear, monkeys, penguins), rides as machines (carousel slingshot, bumper-car remote, Ferris roof hop), the park's systems (Pembrook gives orders, fireworks at noon, parade float), chain reactions (geyser, walkie-talkie, the grand domino as a second ending). Open questions on the page. Nothing in v2 is built; waiting on Jonah's picks.

## 2026-12-15 — Polish pass (Jonah: "polishing work of the existing game")
- Checklist scoring (making-games-fun): weakest were big-moment feedback (a prank only got a toast), charm and reactions (silent officers, a frozen raccoon when idle), and the ending (time and counts only).
- Prank or side job done: a yellow stamp slams in with the name and coins, a fanfare plays, and confetti bursts from the raccoon. Hard landings kick up dust, live wires throw sparks, the lake splashes (one draw call for all particles).
- Officers talk: a line whenever they change what they're doing ("HEY! YOU!", "Gotcha!", "Where'd it go?", "WHOA!", "Ooh, a corn dog!", "What was that?"). The staff greeting ("Evening, Mr. Pembrook!") now shows as a bubble at the staff door (it was never drawn).
- The raccoon, left standing, looks around and now and then scratches behind its ear.
- Results card: bagged / officers tripped / guests startled, and up to three awards (Ghost, Pied Piper, Lights Out, Slippery Customers, Live Wire, The Gentleman, Businessman, Frequent Flyer, Overachiever).
- Tests, full playtest and progression pass; screenshots checked (banner with confetti, "Gotcha!", results card).

## 2026-12-15 — Puzzle design page 3 (design only, no game code)
- Whiteboard "Roller Coaster Raccoon puzzle map", new page "Puzzle ideas v3: wilder": 10 co-op patterns table, a park daily-schedule timeline (events as puzzle windows), 12 new ideas with animated mock-ups (caught on purpose, lost kid, gift-shop statues, mascot suit, guess your weight, Zoltar, dunk tank, balloon kite, House of Mirrors, piñata, haunted house, cotton-candy cloud) and 3 open questions.
- Mock-ups snapshot-checked locally (scratch/board3, gitignored).
- Open: Jonah picks which ideas to build.

## 2026-12-15 — Expanded park map (design only)
- Whiteboard page 4 "Expanded park map": the current layout drawn to scale plus three proposed areas (Wildside Zoo northwest, Spooky Hollow east, Festival Green south with the main gate moved south), 25 new places or props from the page 2 and 3 ideas, the parade route, and a table linking each new place to its puzzle ideas.
- Open: Jonah to confirm the area placement and the gate move before SPEC.md changes.

## 2026-12-15 — More coasters (design only)
- Page 4 of the whiteboard: six optional coaster tracks drawn on the expanded map (A Timber Twister round the lake, B Night Owl suspended over the plaza, C Ridge Runner mine train through the old tunnel with a backlot siding, D Creek Run log flume, E Ladybug Loop kiddie coaster in the zoo, F Thunderbolt launch in Spooky Hollow), a side view of what a track over the park adds, an illustrated card for each, and a question on which two or three to keep.

## 2026-12-15 — Foundations 1: fewer draw calls
- New `npm run perf`: draw calls and triangles at 8 spots x 2 zooms (scripts/perf.mjs, writes playtest/out/perf.json). `window.__game.renderInfo()` exposes the last frame's counts.
- Baseline: mean 519 draws, worst 754 (gate, close). Now: mean 383, worst 633 (fountain, far zoom).
- Changes (render only): fixed attraction parts and low props (benches, counters, crates) flattened into a few meshes; the shadow box follows the player and grows with the zoom (was a fixed box over the whole park); props under 0.3 m don't cast shadows; tiny people details (nose, cheeks, badges) hidden beyond ~22 m; new distance culler (src/render/cull.ts) skips small things deeper in the fog than its far end, through layers so it never fights .visible. Slower phones (quality 2 and 3) get thicker fog, so the culler does more there. In today's park the culler barely triggers (1 unit); it is there for the bigger park.
- Tested: npm test passes; before/after screenshots at 4 spots look the same apart from shadow framing.

## 2026-12-15 — Foundations 2: moving platforms
- New src/sim/movers.ts: a mover is a track (points with a deck height, closed loop or out-and-back), some cars (round collision boxes, kind "car") and optional stations. Its place along the track lives in w.movers, so snapshots and the state hash carry it. Standing on a car carries you (and turns you with it); standing in a car's way shoves you clear, and a car at 2.5 m/s or more knocks you flying (new tunables mover_knock_speed/up/stun, ev.knocks). Powered movers stop in a blackout. Movers come from a "movers" list in park-layout.json (none yet).
- Stand-in drawing in src/render/movers-view.ts (plain cars, optional rail); checked with a temporary demo loop over the plaza, then removed.
- Tests: tests/movers.test.ts (riding, corners, stations, blackout, out-and-back, knocked flying, determinism), added to npm test. All suites pass.
- Open: guests and officers walk through cars for now; the walk grid (geom.ts) covers only x -43..45, z -34..34 and must grow with the park.

## 2026-12-15 — Foundations 3: the park's schedule
- New src/sim/schedule.ts: events at set park hours ("soon", "on", "off" worked out from the sim clock, so no extra state and both phones agree), announced as they start (note + ev.events), the next one shown in the clock chip. The world has a clock shift so tests and `window.__game.skipTo(hour)` can jump the sim clock (setHour still only freezes the picture). hourOf now comes from schedule.ts. Events come from a "schedule" list in park-layout.json (none yet, so nothing shows in the game).
- Tests: tests/schedule.test.ts (phases, over midnight, warnings, skip ahead, starts once at the right tick, announcement, determinism), in npm test.
- Checks: npm test all pass (6 suites); playtest full PASS, screenshots look right (fading, shadows, HUD); perf mean 383 / worst 633 draws. Multiplayer: the notepad check was stale since the notepad became a pill (now checks the pill moved on); the old "guest and host agree on guest raccoon" check still fails on this machine (host -35.3 vs guest -36.6, same as before these changes; believed to be software-rendering frame-rate drift) and "guest chitter reaches host" failed once in three runs. Worth watching on two real phones.

## 2026-12-15 — The Night Owl (Park 3.0 slice 1)
- src/sim/nightowl.ts: the loop (smoothed from 10 points in park-layout.json "night_owl", 83 m), rail walkway boxes 7 m up, 6 climbable supports with arms onto the rail, a climbable station tower whose top is the boarding platform (5.4 m, seat height), the train as a mover (3 cars, gentle: they shove but never knock you down, waits at the station, stops in a blackout). Riders' snacks (w.owl.snacks) refill while the train waits.
- Side jobs: Drive-by snack (Grab when a car with a snack passes within owl_snatch_reach; label "Snatch snack"), Bombs away (a snack falling from skydrop_height+ lands on the food-court bins), Night Owl joyride (a whole lap aboard). Drops from high up now fall (held 0.65 m out); falling things pass through ride cars.
- Render: indigo box beam with a grated walkway in fadeable chunks, supports with arms and braces, the station stair tower with a NIGHT OWL sign, gondola cars with owl eyes, a rider and a visible snack. HUD hints for supports, station, rail, riding; an award (snatched 2+ snacks); sounds.
- Tests: tests/nightowl.test.ts (climb to the rail, walk it, unseen, station + joyride, blackout, snatch, bombs away, short drop doesn't count, determinism). pranks.test's park helper now looks for floors below the rail. All 7 suites pass. Progression: all 22 goals reachable through the real rules. Perf: mean 412 / worst 698 draws (was 383 / 633 before the Night Owl; still under the old 519 / 754).
- Fuzz (8 runs): deterministic; only the fuzz's own height bound tripped (raccoons on the rail at 7 m; bound raised to 7.6 m), plus one guest brushing the lamp at (-2, 14) once in one run (transient).
- PLAYTEST.md: Night Owl question added at the top; merged stacking + coat, so still 15.

## 2026-12-15 — Main breaker moved into the backlot (Jonah)
- Jonah: the blackout box shouldn't be in the alley; it belongs in employees-only. BREAKER moved from the alley's telephone pole (-36.6, 10) to the inside of the backlot's east wall (34.6, -11), facing into the room, still at 2.0 m (top of a stack reaches it). BREAKER now carries the wall's normal; render, shortcut and test use it. Sign reads MAIN POWER and sits above the handle.
- Consequence: a blackout (and the safe wires) now needs a way into the backlot first (gentleman at the staff door, the sewer, or the seesaw). The cameras don't cover the breaker. Notepad hint and the backlot hint updated.
- Tests: all 7 suites pass.

## 2026-12-15 — Wildside Zoo (Park 3.0 slice 2)
- Jonah: "work on the Woodside zoo next" (Wildside Zoo on the map). Built northwest where the expanded map put it; the open questions on the map tab weren't answered, so that placement is a guess he can still change.
- Land: fence now wraps the zoo; old fence line lake-Ferris removed; zoo entrance arch by the lake; loop path; ground plane widened (x -64..68); outer trees kept out of the zoo; the animal-control van has a zoo stop at a service gate on the west road. Walk grid grown to x -62..68, z -42..46 and built by marking cells round each obstacle (grid vs exact check: 0.7% boundary cells differ, as before).
- Sim: src/sim/zoo.ts (layout, collision, gates as moving boxes, state, two penguin feedings on the schedule) and src/sim/zoo-life.ts (penguins following a breadcrumb trail and walking it home, Bruno with the officers' route finder, monkeys' peel volley, lever hold, gates, ear tag catch and release). New things: tag, fish (bucket), peel (slips like ice cream). Four side jobs: monkeys, penguins, tagged, bear. The bear reuses the food-court closure (fixed a crash path: the closure assumed rats).
- Render: src/render/zoo-view.ts (arch, bear pit with moat, island, rocks, cave, railing, swinging gates, Bruno with walk cycle, penguin pool with ice and glass wall, 4 waddling penguins, monkey house with bars and 3 monkeys that leap and shriek, keepers' yard chain-link fence, shed, bolt lever, quarantine pen, vet cart, signs). HUD hints, awards, sounds, debug shortcuts.
- Tests: tests/zoo.test.ts (land and routes, peels and a slip, feeding bucket, parade to the fountain in a line, eating and going home, locked yard, keys, ear tag, caught into the pen, latches, lever + latch, Bruno to the food court with officers after him, back home, determinism). Schedule test no longer assumes it owns the event list. All 8 suites pass. Progression: all 26 goals reachable. Full playtest PASS; two-phone test fully passed this run. Perf: mean 441 draws over 10 spots (zoo spots 283-482), worst 690.
- Known: the PENGUINS sign by the pool reads only from one side; the zoo's yard fence is dense-looking.

## 2026-12-15 — Polish pass (zoo and Night Owl)
- Weak spots found from the last screenshots and a read-through: the zoo was silent (no animal sounds), officers chasing Bruno or penguins said the generic "What was that?", guests never stopped at the animals, the PENGUINS sign read from one side only, and the keepers' yard fence looked like a dark wall.
- Changes: animal sounds (Bruno growls when he gets out and when he eats a snack, penguins honk while out, monkeys shriek when they throw); officers have their own lines for the bear ("BEAR!!", "Who let Bruno out?!") and the penguins ("Penguins?!", "Back to the zoo, you lot!") through a new guard cue; guests now have "look" spots at the penguin pool, the bear pit and the monkey house; zoo signs are two-sided and low ones sit on posts; the yard fence is lighter with fewer bars.
- Tests: all 8 suites pass.

## 2026-12-15 — Festival Green: the expanded front of the park (Park 3.0 slice 3)
- Jonah: "Run a polish pass, then work on the expanded front of the park. Add some more scenery too." (Polish pass logged above.)
- Land: the south fence now bulges out to the new gate at (0, 42.8); the street (z 46.6), its telephone poles and wires (now along z 44.2, still linked to the alley pole and the east road), the front van stop, the alley and the boundary walls moved south; the boundary now runs behind a row of houses. Terrain: flatter south of the old gate, a level strip for the street, and the height grid now covers the zoo and the street (it was clamped before). Ground plane grown to z 63.
- Fix found on the way: the old ivy patch on the south fence would have been left inside the park; replaced by one on the alley fence. Fence pieces running along an ivy patch are now clipped where the ivy takes over, so a raccoon on the ivy is never inside a tall fence piece (the ivy-wedge regression test moved to the new patch).
- Sim: src/sim/festival.ts (layout, collision incl. houses and parked cars, state, Dunk Dale and Fireworks on the schedule, the cloud, daily resets). New officer modes: "gaze" (fireworks: blind, standing still) and "dunk" (dunk-tank duty: festival.ts moves him; blind). Throws aim at the dunk target. Guests rush the piñata (lure -2).
- Render: src/render/festival-view.ts (stage, pavilion with striped canopy, party table and cake, star piñata that swings and bursts into candy, glass dunk tank with plank that drops, ladder, target, splash; cotton-candy cart, crank and billowing cloud; balloon cart; gift shop; fireworks rack and bursts in a ring round each raccoon so some are in view; flower beds; bunting; houses, picket fences, parked cars, street lamps, a bus stop, WELCOME! sign). Officer poses for the plank, the water, the cloud and staring up; new lines. Sounds: splash, fireworks, thwack.
- Tests: tests/festival.test.ts (land and routes, piñata needs a stack and bursts, Dale's shift, blind on the plank, a throw dunks him and his keys fly, he climbs back on and goes back on patrol, cloud needs power, an officer gets stuck, fireworks by fuse and at 9 pm, daily reload). Schedule test's own events moved clear of the real schedule. All 9 suites pass. Progression: all 30 goals reachable (the dunk shortcut found a real bug: Dale's duty never came back after an interrupted day). Full playtest PASS; two-phone test PASS (local relay). Perf: mean 466 draws over 13 spots, worst 699 (was 441 / 690 over 10).
- Known: the fireworks are low (5.5-8 m) so they're in the usual camera view; they look like bright blobs rather than a real show. Dale walks to the tank blind (he's "off duty"), which is a free window of up to ~20 s.

## 2026-12-15 — Polish, and playing upright
- Jonah: "do a polishing step", "these flower beds look kind of bleh", and "allowing us to work in horizontal or vertical mode".
- Flower beds rebuilt: a domed soil mound with an uneven ring of stones, leafy clumps, flowers in drifts of one colour at varied sizes, tall spikes in the middle and a shrub (was a grey disc with evenly spaced lollipop flowers). Party tent: a pennant valance instead of balls along its edge.
- Dunk tank: a bucket of three softballs by the target; thrown ones come back after a few seconds (so the job no longer needs you to bring something). Guests have "look" spots at the stage, the dunk tank and the party.
- Upright phones: no more "turn your phone sideways" overlay or pause. Stick zone is the lower-left when the screen is taller than wide; HUD wraps left of the round top buttons; toasts move near the top; buttons a bit bigger; the camera's vertical field of view opens up (to ~70° on a 390x844 phone) so the sideways view stays about 36°. Checked at 390x844, DPR 3, with real touch events: the stick walks the raccoon, no console errors.
- Tests: world tests' item counts ignore the softballs (they're always in the bucket now). All 9 suites pass; full playtest PASS (its phone-portrait shots now show the game).

## 2026-12-15 — Natural trees and bushes; two distinct raccoons
- Jonah: "make the bushes and trees more realistic" and "make the two raccoons more distinct looking".
- New src/assets/foliage.ts: noise-displaced leaf clusters (icosphere detail 2, big lumps plus fine roughness), three greens derived from each look's foliage colour (shade/mid/sun by height in the crown), tapering trunks with root flares and 2-3 limbs, species mix (broadleaf, pine with drooping tiers, birch with white bark and dark marks). Outer trees, bushes (low wide mounds, flowers or berries on two in three), climbable trees (stout trunk, four limbs from the crook, crown above so a sitting raccoon stays visible) and the front-garden trees across the street all use it.
- Raccoons (cel look, the default): player 2 is smaller (0.72 vs 0.8), rounder, warm brown fur with a cream belly and lighter tail rings, shorter ears, and a teal bobble hat with a cream brim and pom-pom; player 1 is the classic grey, a bit bigger and longer-bodied. Scarves unchanged (orange / teal). Collision sizes unchanged.
- Checks: all 9 suites pass; full playtest PASS; perf mean 464 draws, worst 701 (no change).

## 2026-12-15 — Performance pass
- Jonah: "Figure out how to improve performance please".
- Measured first: a CPU profile while walking shows the game's own JavaScript is ~5% of the time; the rest is waiting on drawing. So the cuts are all on the graphics side. New scratch tool: frame time under software rendering at four spots (it tracks GPU work), plus a draw-call breakdown by object (window.__game.renderInfo().top).
- Baseline: 302 ms/frame mean (software renderer, 844x390 at 2x), Festival Green 871 draws / 645k tris.
- 1. No offscreen copy in daytime: the default look rendered into an offscreen buffer and copied it to the screen every frame just in case the night-time bloom was on. Now it draws straight to the screen unless the bloom (or a look's own effect) is active. The renderer's antialias flag is now off, which matches what was actually shown before (the offscreen buffer never had antialiasing). 302 -> 266.
- 2. Shadows: redrawn every other frame (a shadow one frame behind isn't visible), shadow map 2048 -> 1536 (the shadow box follows you, so still ~4-5 cm per texel close up). 266 -> 236.
- 3. Detail culling: the fog culler only hid things past the fog's end (95 m), so from Festival Green it still drew the zoo animals 70 m away (culled 1 of 213). Small things now drop out at a distance by size (35 m + 12 m per metre of radius, with a metre of slack against flicker; sooner on the lower quality steps). Festival Green draws 848 -> ~585.
- 4. The ground's path ribbons, plazas and road dashes are merged by material (the vertex-coloured grass stays separate; merging it first turned the grass white, caught in a screenshot).
- 5. Sharp-screen phones start at quality 1 (1.5x resolution instead of 2x): 230 -> 165 ms/frame in the same test, ~28% less. If the phone holds 55+ fps for 8 s it steps up to full sharpness once; the old step-down under 27 fps is unchanged. ?quality=N still forces a level.
- Tried and kept as it was: smaller leaf clusters (120k fewer triangles, no measurable change, and the rounder leaves were just asked for).
- Checks: all 9 suites pass; full playtest PASS; two-phone test PASS on re-runs (the old "guest raccoon agree"/"guest chitter" flake showed once); perf audit mean 457 draws (13 spots), worst 700. Real phones are the real test: the 📝 note reports fps.

## 2026-12-15 — Puzzle planner (design tool)
- Jonah wants to plan puzzles without building every piece: an interactive map, a day/week schedule you can tap to see the park at that moment, and toggles like "bear loose". Answers: the game always starts on Sunday; toggles are free but warn when a combination can't happen; first version includes everything.
- Built planning/plan.json (10 new places, 12 events: 4 built + garbage pickup + one per weekday idea; 21 states; 38 puzzles: 31 built as chains + 7 weekday/combo ideas) and scripts/build-planner.ts (npm run plan), which validates the plan and pulls real positions from the game's modules and event times from tunables. Page: planning/page.html -> planning/out/index.html, published as the "Raccoon puzzle planner" artifact.
- Page: day chips, a 7 am to 7 am timeline (lanes of events, night band, drag or tap), SVG park map (pan, pinch, zoom; officers on their beats by time, guests along paths, the bear/penguins/officers moved by states, zones, markers, the sewer when open), tap a place for the puzzles that use it. Tabs: Now (events, states, warnings, what's possible), Toggles (scheduled / raccoon-made / ideas, overrides marked, warnings), Puzzles (possible/blocked with reasons, "comes from" links to the events and puzzles that make what's missing, "leads to"), Week (grid of events by day). Checked at 390x844 and 1280x800, no console errors.
- Items (Jonah: "a section for the items we can acquire, what each does and where it's found"): plan.json now has 17 items (15 in the game, 2 weekday ideas: Tuesday's lunchbox, Saturday's mascot head), each with what it does, where it's found, when it's available (e.g. the fish bucket only at feeding), and whether it's earned rather than found (Dale's keys, the hat, the moneybag). New Items tab: available-now badge, found-at markers on the map, "got by" and "used in" puzzles; the Now tab lists what you can pick up right now; place cards list items there; puzzle checks use real availability (a food counts as "a snack"). The build checks every item's places and states.

## 2026-12-15 — Planner: restricted areas, staff, hats, water rides, networks, scuba
- Jonah's brainstorm (several messages): restricted areas with their own keys/shortcuts and their own controls; disconnect the wires from the rides (the wires are booby-trapped instead); a dress and hats that unlock things; water rides; mechanics, janitors, entertainers and Animal Control; sewer and wires open further areas; scuba gear; chaos as lasting states (not a meter) that end when staff fix them.
- plan.json: 16 restricted areas (3 built: backlot, zoo yard, sewer; 13 ideas incl. carousel booth, Ferris motor house, phone junction box, flume pump house, boathouse, kitchen, staff building, janitor's closet, PA booth, green room, workshop, lake bottom, submarine ride), each with ways in (items, states, network access) and controls (which states they make). 8 staff (2 mechanics, 2 janitors, 3 entertainers, Animal Control). 15 new chaos/idea states with "ends when X fixes it (~N s)". 22 new items (6 hats, the dress, scuba, tools, traps, lures). 4 new rides drawn on the map. 13 new idea puzzles built on the areas, networks and chaos windows. The chaos meter idea was dropped on Jonah's word.
- Page: Areas tab (locked / you can get in, each way in checked against the current state, controls), area rings on the map (teal if you can get in now), staff on the map walking to whatever's broken in their line, "Chaos right now" in Now with who ends it and what it opens meanwhile, new rides drawn as dashed blue. Steps can need an area (any way in works). Build validates areas, ways in, staff homes.

## 2026-12-15 — Planner: messes, guest systems, the idea web
- Jonah: brainstorm ~15 ways to make a big mess, what each needs and what it unlocks (food fights, bins, vomit from turbo rides incl. a new Scrambler, fountain overflow...), and make the planner better at showing how ideas interact. Still exploration, not building.
- 19 messes in plan.json (states with mess: cause, recipe of items/states/areas, what it opens while it lasts, who cleans it and how long): litter everywhere, food fight, Scrambler sick, dizzy carousel, seasick swans, tummy trouble (hot sauce: restroom queue), clogged toilets, fountain overflow, bumper car breakout, popcorn avalanche, paint everywhere (paw-print trails, fake trails), garbage truck spill, ice cream river, glitter bomb, mud slide, water balloon war, pigeon party, condiment carnage, balloon cart release. New: the Scrambler (ride + control box area), lunch rush (daily) and Monday repaint events, rubber ducks / day-old bread / hot sauce items, 5 mess puzzles (Fake trail, Green path, Pigeon hat, Start a food fight, Duck flood), messes as new ways into areas (restroom flood -> locker room vent; pigeon mess -> PA booth).
- Guest systems the messes run on (systems in plan.json): hunger and litter, nausea, restroom needs, mood, crowds, messes that spread and track. Each with the lever a raccoon pulls.
- Page: Messes tab (each mess: toggle onto the map, needs, opens, cleaned by, puzzles, its web; then the guest systems) and a Web tab: pick anything (search box) and see what leads into it and what it opens, linked both ways with curves, tap to follow the chain, "Show on map". Mess zones get their own colours (brown, sick green, paint purple, mud).

## 2026-12-15 — Planner: guest moods, attendance, named guests, security ladder, who chaos gets, map layers
- Jonah: guests have emotions like Roller Coaster Tycoon (happy, sad, angry, disappointed, tired...) that drive fights, vandalism and leaving; guests filter in and out by time and day and have names and personalities; the park is open 6 am to ~1:30 am; more guards get hired as incidents pile up (start with two); chaos shouldn't only target officers; the map needs views you can toggle.
- 8 guest moods as states that follow automatically from their causes (two passes, so hungry turns angry), each with what it makes guests do (8 behaviours: brawl, vandalism, complaint queue, crying kids, walkouts, bench nappers, stampede, chain-reaction sickness) and who calms it; guests on the map take their mood's colour. 5 mood puzzles (Hangry park, Vending machine jackpot, Nap snatch, Complaints department, Drop it!).
- Attendance curve by hour (open 6 am to 1:30 am, closed band on the timeline) and by day (busiest Sat/Sun; school trip and Friday band crowds added). 18 named regulars with personalities (12 traits), days, hours, favourite spot, what they carry and a story; shown on the map when in, in a new Guests tab with an hourly attendance chart, and in Now.
- Security ladder by "incidents so far" (stepper in Toggles): Barb and Dale, then Officer Ruiz (4), Hector the night watchman (8), Officer Pike and Biscuit the beagle (12), a camera drone (16), each with a route.
- Who it gets: 44 chaos states list who they hit: guests (and which personalities in particular), janitors, mechanics, entertainers, other staff, Pembrook, animals, and officers; shown in Chaos, Toggles, the Web, and on each guest's card ("chaos that gets Hal in particular").
- Map: labels stay the same size on screen at any zoom; Layers button with 14 layers and 4 views (Everything, People, Getting in, Chaos).

## 2026-12-15 — Planner: every guest is a person
- Jonah: why only 18 named regulars? Every guest should have a name, a personality, something about them, and a routine (when they usually arrive and leave, what they like to do), with a little random variation day to day.
- planning/people.mjs (shared by the build and the page) generates 1,301 people in 477 groups (families, grandparent outings, teenagers, couples, people on their own, friends, night owls, the Friday band crowd, Ms. Ito's class of 34 plus the Monroe twins). Each person: name, age, job or school year, 1-2 personalities, what they love, a quirk, what they carry (linked to items when it is one), sometimes a hat you could snatch. Each group: usual days (regular, now and then, or just once this week), usual arrival and stay, favourite stops; each day is seeded, so it wobbles (arrive earlier or later, a stop skipped or swapped, a spur-of-the-moment extra, lunch and dinner when they're in). The 18 storied regulars are groups in the same system.
- "Now and then" visits are tuned per day and time of day so the crowd follows the planned curve (peaks within ~10% except Sunday morning, which runs ~20% over). The tuning is precomputed in the build so the page loads in under a second.
- Map: every dot is a guest, walking between their stops (straight lines); zoom in and tap one to open their card with today's routine, where they are now, their group, and the chaos that gets them in particular. Guests tab: In now / Today / Regulars / Everyone, plus search (names, jobs, hats, personalities).
- Open: guests don't yet react to broken rides or closed stands (their routine could skip them and they'd turn disappointed); paths are straight lines, not along the park paths.

## 2026-12-15 — Crowd test (prototype, behind ?crowd)
- Jonah asked for a test of whether the game can carry the planner's crowd (every guest a person, ~170 in at once on Saturday).
- Correction to what I told him: two-player is host-authoritative (the host sends the whole world 20x a second), not lockstep. So the big cost of a big crowd is sending it, not simulating it.
- Added: src/sim/crowd.ts (sleep/wake crowd: asleep = position from routine and clock; awake within 12 m of a raccoon = steering, personal space, scatter; fmath only), src/render/crowd-view.ts (batched InstancedMesh vs one model per guest), src/crowd-test.ts (on-screen panel: fps and slowest 5%, crowd CPU, draws, KB/s for two-player both ways, an agree-check code at 10 s), the planner build now writes Saturday's groups to src/sim/crowd-day.json, renderer exposes scene/style/outline for overlays. npm run crowd:bench (Node) and npm run crowd:perf (browser, software GL). docs/CROWD-TEST.md has the results and the phone steps.
- Results: sim 0.04 ms per step for the real Saturday (×1); send 586 KB/s today's way vs 48 KB/s sleep/wake (worst case); batched drawing adds a few draws and <1 ms CPU, separate models add ~300 draws and ~6 ms CPU at ×1 (14 ms at ×2). Two runs agree exactly.
- Tested: npm test, npm run playtest (pass), crowd:bench, crowd:perf, screenshots. Open: real numbers from Jonah's phone (PLAYTEST q15; merged the officers and getting-caught questions to stay at 15).

## 2026-12-15 — Jonah's phone run of the crowd test
- Jonah: "mostly working fine": even at ×3 crowd the lowest he saw was about 45 fps. Guests walk into the water, through hedges and through the bear enclosure (expected: straight lines, no boundaries yet). Not yet known: which drawing mode, which phone. Removed PLAYTEST q15.

## 2026-12-15 — Crowd stage 1: guests follow the paths
- Jonah saw crowd-test guests walking into the lake, hedges and the bear pen; and said go ahead with the full crowd (paths, real looks, lean two-player data, crowd replaces the 15 guests).
- Each group's day is now laid out on the game's own waypoint network (staff-only backlot excluded): shortest walks between stops at walking pace (1.1 m/s), a stop is skipped if they'd arrive after it ends, stays last until the planned end (at least 4 s), and the group walks back out to the gate. Group members stand apart only where it's walkable. Awake guests slide along anything in the way; one that can't get back to its route goes back to sleep after 3 s once the raccoons have gone.
- Also fixed: in the first crowd test, sleeping guests zipped between stops (up to ~10 m/s) because a whole planner day is squeezed into 12 real minutes. Now they walk, and reach about 44% of their planned stops (566 of 1,297 on Saturday). Design point for Jonah: a guest's whole visit lasts only 2-3 real minutes.
- tests/crowd.test.ts (in npm test): no routine position inside anything all day (10,424 samples), awake guests never inside anything, two runs identical. crowd:bench ×1: sim 0.06 ms/step, sleep/wake send 57 KB/s worst case.

## 2026-12-15 — Crowd stage 2: batched guests with the real looks
- crowd-view "batched" now bakes each of the six real guest looks (assets/people.ts) into instanced pieces: body (everything but the legs, colours baked into vertices) and two legs that swing when the guest walks, each with a cel ink shell (instanced version of the cel ink shader) and the drawn face. About 40 draws for any crowd size.
- crowd:perf (software GL, camera by the lake): batched ×1 ~350 draws for the whole scene and 1.2 ms crowd CPU; separate ×1 ~2,700 draws and 10 ms. Close-up screenshots of both modes look alike (same outfits, faces, ink); blush is left out of the batched ones (too faint to see).

## 2026-12-15 — Crowd stages 3 and 4: the crowd is the game's guests
- In the game (sim/world.ts stepCrowdWorld): the crowd for the current day (planner week, Sunday = day 0, days turn at 6 am) is rebuilt from the clock on each phone. A sleeping guest's position comes from its routine; within crowd_wake_radius (8 m) of a raccoon it becomes a full Guest (id 100000 + index, ag = index) that walks its routine with the game's walk (sliding round things) and does everything the old guests did (startle, fling food, point, popcorn, piñata); once both raccoons are 12 m away and it isn't busy, it goes back to sleep (or after 3 s of trying). Only the host wakes and sleeps guests; the other phone gets them from snapshots. guest_count is now 1 (the scripted corn-dog guest); tests that need the old 15 use tests/classic.ts (guest_count 15, crowd_size 0).
- Routines now head for the gate in time to be out by the planned leaving time (the park is empty by 3 am); stops reached ~34%.
- Two-player (net/pack.ts): crowd never sent; guests sent as arrays (about a third the size). In-test snapshot 6.5 KB with 35 awake guests vs 12 KB in the old format (~128 KB/s at 20 Hz; the old game with 15 guests was ~146 KB/s). The rest of the world is now the bulk of a snapshot.
- Drawing: up to 16 full guest models (busy guests first, then nearest the camera; 10 or 6 on lower quality levels), the rest of the crowd (awake or asleep) batched; people-view now pools models as guests come and go. crowd:perf at the plaza at 2 pm: no crowd 439 draws, crowd ×1 ~600-750, ×2 ~600; separate models ×1 ~1,650.
- ?crowd is now a panel over the real game crowd: guests in, awake, fps, draws, real two-player KB/s, agree-check at 10 s; ?size=0.5..3 reloads with that crowd_size.
- Tests: tests/crowd.test.ts now also covers the game: guests in at 2 pm, waking near a raccoon, a chitter startling crowd guests, everyone back asleep after the raccoons leave, two phones agreeing (host snapshot to a remote phone), the crowd through a day and Monday's crowd the next day. npm test (10 files) and npm run playtest pass.
- Seen in screenshots: (1) the park is nearly empty for the first game minutes (7-8:30 am; about 20 in at 8 am), (2) groups bunch up at popular stops (many share the same waypoint).
- test:multiplayer: updated for the crowd (compares the first guest, the crowd's count and every sleeping guest's position on both phones). It caught that the debug "Snag a snack" shortcut found no guest early in a crowd round (the corn-dog guest stands by a manhole, which the shortcut avoided): it now falls back to any calm guest. 24/24 checks pass on two runs.

## 2026-12-15 — Longer day, faster guests, more gates, shorter plans
- Jonah (after trying the crowd: "pretty good"): a park day should last longer, guests could move faster or the park stay open longer, maybe 2-3 entrances, and guests could plan less per visit since they come back on other days. Asked; he chose: 18-minute days, two more gates (zoo + east), more early visitors, 1.4 m/s. (Also answers the old "is 12 minutes about right" playtest question.)
- Tunables: day_length_minutes 12 -> 18, guest_walk_speed 1.1 -> 1.4 (the crowd uses it).
- park-layout.json guest_gates: Zoo gate (-57,-23) and East gate (35.2,11.8), with paths to the zoo walk and the midway lane; level.ts puts gateposts there, festival-view a sign; the fence stays shut (guests only appear and leave there). Planner places gate_zoo / gate_east.
- Planner (people.mjs): early-bird groups (arrive 6-7:45, stay 45 min to 2 h); each group has a usual gate and leaves by the gate nearest its last stop; each visit picks 2-4 favourites (shuffled per day) plus lunch/dinner, with walking time between stops at the real pace (1.5x straight-line distance), stays share the rest. Attendance curve at 7 and 8 am raised (0.25, 0.4). crowd-week.json carries the gates and each group's in/out gate.
- Results: Sunday 7 am ~23 guests in (was ~5), 8 am ~35; stops reached ~95% (406/426 Saturday ×1, was ~34%). Bench ×1 sim 0.03 ms/step, sleep/wake send 36 KB/s worst case. tests/zoo.test.ts: cleared guests' snacks in the bear test (a guest on the new zoo-gate path dropped a snack by the pit and Bruno stopped to eat it). npm test, playtest, test:multiplayer (24/24 on rerun; the raccoon-position check is timing-flaky, also on older builds) pass.
- Open: the new gates are posts and a sign over the hedge (no visible opening); guests pop in and out there.

## 2026-12-18 — Power split (Jonah approved)
- att.power is gone: att.lights (backlot breaker: lamps, cameras, cotton-candy machine; officers investigate the breaker; w.dark at night when off, guardSees uses guard_dark_sight_range), att.ridePower {ferris, drop, bumper, owl} (power boxes beside each ride, level.ts RIDE_BOXES, solid "powerbox" boxes; one raccoon flips; Ferris: officers run over, new prank "stuck"), att.wiresLive (junction box on the alley pole at (-36.6, 10), y 2, stack top). Lever and desk messages updated; renderer: every park lamp and bulb follows the lights breaker, glow drops; boxes have a sign and a lamp (green running / red off), the junction box a red blinking lamp while armed. Side jobs: "Lights out" (was Blackout), "Stuck at the top"; hints for the junction box and the ride boxes; debug completeGoal("stuck").
- Tests: park2 power block rewritten (zapper armed zaps; junction box needs a stack and turns only the zapper off; lights breaker needs a stack, officers go to it, rides keep running, dark only at night; Ferris box: one raccoon, officers to the wheel, only the wheel stops). festival/movers/nightowl tests use lights / ridePower.owl. npm test passes. Screenshots: the Ferris box and its sign/lamp; 10 pm lights on vs off (lamps' glow gone).

## 2026-12-18 — Zoo keycard (Jonah approved)
- New thing "keycard": clipped to the vet cart's clipboard (ZOO.clipboard, the cart's +x end); Grab there gives it (once: zoo.cardTaken), anywhere else on the cart still gives an ear tag. The yard gate opens from outside only with the keycard; Dale's keys get "None of Dale's keys fit: the keepers use a keycard." Drawn: clipboard with a blue card (hidden once taken), a held keycard model. Hints and the Bear necessities job text updated. zoo.test: keys don't fit, clipboard gives the keycard, it opens the yard. npm test passes.

## 2026-12-18 — Guest moods (hungry, angry) and Hangry park
- src/sim/moods.ts: w.moods {hungerT, brawl, brawlNext, by}. hungerT counts mealtime ticks with foodShut (stock 0 or food court closed), falls 3x faster otherwise; parkHungry / parkAngry (hungerT >= hangry_time); moodOf(guest) = angry for angry_share of guests by id hash, else hungry if not holding food. Brawls: host only; officers get mode "brawl" (navTo at 1.6x, then stand and watch the fight; guardSees false within 3 m of it; they ignore noises); guests near it are startled (drop snacks); pays "hangry" to the raccoon who emptied the stock.
- attractions: STOCK crate (level.ts, solid crate box) with a.stock (-1 = full) and a.restock; labels Take snack / Sold out; foodShut().
- Render: crate with snacks on top (fewer as you take them), SOLD OUT board over the counter, mood bubbles for the nearest 4 full-model guests ("I'm starving…" / "GRRR!") and angry guests' fists up, a tumbling dust cloud with stars and arms at the brawl; angry/hungry guests rank up for full models. Officers' "brawl" lines.
- main: side job Hangry park (hint), stock hint, coins, completeGoal("hangry").
- tests/moods.test.ts (in npm test): stock crate, sold out, restock; no hunger at 9:30; lunch + sold out -> hungry guests; angry ~half; brawl, officers rush and get there, blind there; back to beats after; hunger passes after restock; deterministic. All 11 test files pass. Screenshot checked (food court mid-brawl).

## 2026-12-18 — Independent review: fixes
- Jonah asked for subagents to check the work for slop. Three code/doc reviewers and one playtester ran independently.
- Fixed (sim): sleeping crowd guests all faced the same way (facing was never set while asleep); brawl placement and the officers' head-turn used Math.cos/sin (now fmath); a brawl, lights out or a stopped Ferris wheel left an officer's snackId set, which could hide a corn dog from both officers for good (now cleared); officers in brawl mode are now blind all the way there (one rule, not two); the brawl note says who actually comes, brawls don't start during the finale, coins go to whoever shut the food (rats included); awakeCount no longer counts the scripted guest; one parkHours() clock helper instead of four copies; stale comments; the crowd prototype (stepCrowd, netCost, CROWD constants) removed; magic numbers moved to tunables (crowd_food_share, crowd_back_on_route, crowd_give_up, crowd_min_stay, hunger_recover, brawl_rush, brawl_scatter) and added to SPEC with blackout_coins.
- Fixed (render/UI): the keycard stayed drawn after it was taken (it had been merged into the static scenery); full-model choice gets a head start for guests already full (no flicker at the cut-off) and reuses its arrays; crowd-view no longer allocates per guest per frame; mood bubbles are a pool of four (they used to pile up per guest), kid remarks are cleaned up when a guest model is recycled; the panel's agree-check is taken at a fixed tick and shows it; hints say Hangry park works at lunch or dinner and with one raccoon; the "Sold OUT?!" line only when it is; mealtime note says Dinnertime at dinner.
- Fixed (tests/scripts): crowd.test rewritten against the real game (escape hatches removed: both phones must have exactly the same awake guests after a snapshot; new checks: guests face the way they walk, a guest and the moods survive the compact snapshot, whole-game determinism with the crowd); moods.test has a run with the real crowd (angry crowd guests, a brawl, officers blind on the way); crowd-bench measures the real game step and snapshot (x1: 0.1 ms per step, about 170 KB/s worst case).
- Fixed (docs/planner): SPEC body no longer describes the old blackout; a "The crowd and moods" section; the guests line; keycard "one per round" (it was wrongly "one per day"); planner puzzles that only need a ride's power now need that ride's state (ferris_stuck, drop_off, owl_off), lights_off duplicate removed, bear puzzle uses the keycard, Lights out / Stuck at the top named as in the game, map dims only at night; CROWD-TEST.md rewritten for the in-game crowd; PLAYTEST q15 for this week's jobs.
- Tested: npm test (11 files) passes.
- Open: occasional slow game steps in the bench (4 to 14 ms, not investigated); two-player snapshots are mostly the rest of the world (~170 KB/s at x1), worth slimming; older tunables still missing from SPEC's table (gravity, climb_*, step_height, raccoon_radius/height, item_gravity, zap_stun, rat_*, closed_time, till_coins, sewer_coins); lights out in daytime only kills cameras and the cotton candy; the power boxes have no locks; only hungry and angry moods exist.

## 2026-12-18 — Independent playtest: fixes
- An independent playtest agent drove the build in a headless browser (report findings: most features worked as described; evidence numbers for crowd, gates, power boxes, breaker, zapper, keycard and Hangry park).
- Fixed: a lost WebGL context left the game grey for good (now a "tap to reload" note, and a reload when the context comes back); the "HANGRY" note was overwritten by the first brawl on the same tick (brawls now wait 2.5 s after it); brawls kept starting after lunch had ended (now only while it's still a mealtime with no food; test proves the old code failed it); long Grab labels overflowed the button ("Power off/on", "Wires off/on"); "The bumper cars stops dead" grammar; the sight cone on a dark night is drawn at the dark range, and hidden while an officer is at a brawl (blind); lights out at night now also dims the moonlight, not just the lamps.
- Also noticed my own earlier "lights off at night" screenshot was invalid (it changed a copy of the state, not the game); re-shot with the real breaker: clearly darker now.
- Tested: npm test (11 files), npm run playtest pass; test:multiplayer 24/24 on most runs; "guest chitter reaches host" fails about 1 run in 3, also on the build from before today (7824f92), so it's an older timing flake in the test.
- Open (playtest): the east gate has a path but no visible turnstile opening; overlapping speech bubbles in crowds; portrait notepad covers ~60% of the screen; picking up Dale's keys right as they land didn't work once (unverified); brawls take up ~75% of the restock window (balance question for Jonah).

## 2026-12-18 — Jonah's GitHub issues #3 and #4
- #4 joyride: a raccoon who hopped on the Night Owl a moment after it left only rode ~89% of the lap, so it never counted. New tunable `joyride_share` 0.75 (SPEC row): most of a lap counts. Tested: boarding 1.5 s late, riding to the station, gives the joyride.
- #4 dropping: a snack dropped from a ride car landed on the car itself and rode on with it. Drops now ignore ride cars and fall to the ground. Tested: corndog dropped from a car lands at y 0.
- #3 east/zoo gates: the fence now has a real 2.8 m opening at each guest gate (hedge cut, `clipGates` in level.ts) filled with a full-height iron turnstile gate (`turnstile` box, drawn in assets/park.ts). Tested: a raccoon running and jumping at each gate from outside stays out; npm test, playtest pass. Screenshot of the east gate shows the framed opening; I could not get a clean debug-camera angle on the zoo gate.
- Open: does the turnstile read as a gate on Jonah's phone?

## 2026-12-22 — Relay config
- Committed the `relay/fly.toml` that Fly generated on 2026-12-13: adds `primary_region` and an empty `[build]`; port, HTTPS, auto stop/start and VM size are unchanged.
- Not tested or redeployed; config and notes only.

## 2026-12-23 — Living park, slice 1: design draft (docs only)
- New docs/LIVING-PARK-1.md for Jonah to approve: the cleanup crew (Pat, Mo, Gus, Ines), five messes (litter, ketchup, fountain overflow, balloons, popcorn), what they touch, three side jobs, starting numbers, build steps, five decisions. No game code; SPEC.md unchanged until he agrees.
- Checked against the code with throwaway scripts (walking distances, beats, the Night Owl rail over the bins, snapshot size). npm test and playtest not run: nothing in the game changed.
- Found: the popcorn cart is only a position in park-layout.json (nothing drawn or solid); the food-court bins are placed on top of the stock crate (from coordinates, not a screenshot); the planner has two states with the id mess_popcorn; raccoons don't slip on ice cream though SPEC says whoever steps on it does.
- Jonah approved it the same evening, with the recommended option for all five decisions. SPEC.md updated.
- Open: build waits for the robot lab's baseline and the network branch.

## 2026-12-23 — Smaller two-player messages
- The host now sends only what changed (src/net/delta.ts, pack.ts), with a whole snapshot on join, on request and every 5 s. Plaza at 2 pm: 191 to 28 KB/s; festival 131 to 16; zoo 138 to 19; backlot 121 to 14 (`npm run net:bench`, before WebSocket compression).
- New world fields sync by themselves; only the crowd is left out. A guest that misses a message asks for a whole one. Phones with different versions now say so (the version includes a hash of the world's fields).
- Fixed: a third person opening the room link disconnected the real guest (the relay sends "full" to everyone; it now names a seat).
- Tests: new tests/net.test.ts. The "guest chitter reaches host" flake was the test waiting 0.5 s while software graphics ran at 2 frames a second; it and the position checks now wait for the news.
- Open: not tried on real phones; no automatic reconnect after a dropped connection.

## 2026-12-24 — Robot playtest lab
- New `lab/` (not in the game bundle): bots that play whole rounds through Commands (careful, chaos, speedrunner, beginner, team, single-job probe, random fuzz), with metrics, a report and `--compare lab/baseline.json`. Run `npm run lab`; see lab/README.md. All 32 pranks and jobs are scripted.
- Batch: 150 rounds plus 128 single-job rounds, no crashes. Every job can be done. Speedrun 73 s. The bots can't judge fun, and they know the whole map.
- Bugs found and reproduced (fixes follow): a coat dropped at the ticket window can't be picked up, so the round can't be finished; poles at (-27.3, -19) and (40, -14) lead out of the world; thrown items pass through the fence; Bombs away works from about 1.75 m of rail; the keycard spot is tiny; raccoons stop dead on slanted walls.
- Questions for Jonah: is a 73 s finale OK; should Hangry park end Dunk Dale for the day; should the first snack be this risky; how should a raccoon get out of the office cage?
- Tested: npm test (with the new tests/lab.test.ts), build, playtest.

## 2026-12-24 — Two-player and lab fixes from an independent review
- Two-player: a friend whose connection drops and who reloads gets their seat back at once (each tab has a random id; before, "room full" for up to a minute while the relay held the old connection). A stranger can't take it. The seat goes to whoever says hello with the right version, so an old phone no longer holds it. The friend's raccoon stops when they leave, or after half a second without a move. Commands from the other phone are checked field by field. The version now also covers the tunables, the map and the planner's guests. The host hears about its own lost connection after a version mix-up, and gets Swap back.
- Lab: `--compare` flags only what is big enough and unlikely to be luck (shuffle test on every round's values). Same code, other seeds: 0.15 flags a comparison on average (was 9 to 16 rows). With guard_sight_range 14 and guard_chase_speed 5.5 it flags catches for careful, chaos and fuzz, and careful's time. Stuck spells at the end of a round count; crashed rounds are in the report and summary; new `--set NAME=N`.
- lab/baseline.json is still in the old format and is refused until it's made again: `npm run lab -- --rounds 24 --seed 1 --save lab/baseline.json`.
- Docs: "Two phones" in LIVING-PARK-1, the numbers in CROWD-TEST, comparing and thumb limits in lab/README.
- Tested: npm test (new cases in net.test and lab.test), build, playtest, test:multiplayer (now also a stranger and a reload in real browsers).
- Open: a friend who comes back in a new tab (not a reload) still waits until the relay lets the old seat go; no automatic reconnect; not tried on real phones.
- Then: a friend who drops and taps the link again (a new tab, so a new tab id) also gets straight back in, once the old tab has been quiet for a second. Tested in tests/net.test.ts.

## 2026-12-24 — Fixes for what the playtest lab found
Regression tests for all of these are in tests/fixes.test.ts (each one fails on the old code).
- **Lost coat at the ticket window (the round couldn't be finished).** The clerk took every empty-pawed Grab within window_reach. Now, with free paws, a coat, hat, keys, keycard or fish bucket in reach comes before anything fixed (window, levers, gates, power boxes, crates, manholes), and the button's label agrees; those fixed things all work with full paws too, so nothing is lost. In the coat, buying the ticket still comes first. Checked by dropping all four story items on every bit of ground a raccoon can get to: 7,395 of 205,920 drops were lost before (near gates, levers, manholes and the vet cart too), 0 now. A sold-out snack crate no longer blocks a snack lying beside it.
- **Raccoons could leave the world.** A leap or fall off the poles at (-27.3, -19), (40, -14) and (-28, -11), and also off the taller house roofs across the street, cleared the fence or the 6 m boundary walls. Now nobody crosses the edge of the park and its streets (`inPlay` in level.ts, straight up from the fence line), the boundary walls are 60 m high, and a raccoon that still got out is put back at the nearest open ground in the park, dazed (release_stun_time). The people's paths, the planner and the van don't use any of this. The east boundary moved 0.7 m out, clear of the easternmost house (climbing it left you partly inside the wall). Compared 180 random 10 s runs from every pole and roof, old against new: the same to the last digit except at those walls.
- **Thrown and dropped things flew through walls.** 120 of 121 throws at the fence went through it, half of them to where nobody can go. Now a tall wall (fence, boundary, gate, backlot, keepers' yard, office, ivy, booth, houses and other buildings) stops a flying thing and it drops at the foot on the near side; so does the edge of the world. Low things (counters, the dunk tank, ring-toss table), trees, lamps, roofs' edges and ride cars are still flown past as before. Setting something down can't push it through a wall either. Last resort: a coat, hat, keys, keycard or fish bucket lying where no raccoon could reach it moves to the nearest open ground (checked when it lands and once a second). 15,223 throws and drops from all over the ground: 0 end out of reach (310 of 12,650 before).
- **Bombs away** worked from 1.75 m of the rail; a drop facing any other way stayed on the rail or an arm. On the rail a drop now goes over the nearest edge to the way you face (up to rail_drop_reach, 1.3 m). All 5,328 drops tried (whole loop, 16 facings, both edges) fall; from the rail over the bins, every one facing them counts (12 of 48 before).
- **Keycard at the vet cart**: the spot that offered it was 0.05 m2 against 1.43 for the ear tags. Now 0.68 against 1.13: round the clipboard's (east) end of the cart (clipboard_reach, 0.9 m). Label and Grab use the same test.
- **Stuck on slanted walls.** Movement tried x, then z, so a slanted or round wall stopped you dead. Pushing at one at an angle now keeps the part of the step that runs along it (fences, backlot, gates, bridge rails, poles you can't climb, the lake shore). 45 degrees off square: 46% of pushes stopped dead before, 2% now (the rest are real corners); the typical one keeps 98% of its sideways speed (22% before). Never on anything climbable, so climbing is unchanged: 13,755 pushes at every climbable thing from 16 sides, none that climbed before fails to now. Within about 8 degrees of square on, or wedged in a corner, you stand still. Walking in the open is the same to the last digit. No measurable cost per step in the open; a few hundredths of a millisecond against a wall.
- Seen while testing, not changed: pushing at an ivy wall or the bear-pit rail about 40 degrees off square can skid along it instead of climbing (the push timer starts over whenever a step just fits in the gap). It was like that before.
- **Small ones.** A raccoon freed from the sack lands on open ground beside the officer, never inside the ticket booth or behind a fence (1,787 of 6,836 rescues tried close to walls landed inside something before). The sold-out crate and the easternmost house are covered above.
- **Lab, before and after** (8 seeds, 20 minutes; old numbers in lab/baseline-before-fixes.json, new ones in lab/baseline.json): coats lost at the window 2 to 0, raccoons outside the world 4 to 0 (7 to 0 in 30 fuzz rounds), chaos stuck 1.5 to 0 s a round. Fuzz can still end a fall with a shoulder in the lake's edge or standing on a bridge rail over the water (flagged "inside a solid box"); it can walk off, as before.
- The beginner bot finished 63% before and 75% now. The lost coats were the game's fault; the rest is the bot: it only learns where the coaster entrance is by wandering near it, and two of eight never did in 20 minutes. Also fixed in the bot: after buying the ticket it stood still, steering the top of the stack instead of the legs.

## 2026-12-24 — Four decisions from Jonah
- **Dunk Dale and brawls.** A brawl used to end Dale's dunk-tank duty for the day. Now it calls him away (`duty: "away"`) and he walks back when it's over if it's still before 2:30; if not, he's off duty and back on his beat. Tests: two brawls in a row, a dunk after them, and a brawl running past the end of his slot.
- **The office cage has a latch on the inside.** Grab by the cage ("Lift latch") opens it for office_latch_time (2.5 s), full paws or not, for whoever is inside; a yellow latch shows on the bars, with a short hint. Checked from 581 spots outside with empty paws, throwing keys and holding a tag: it's never offered, never opens, and nothing gets thrown in. The lab's "shut in the office" check is gone, and its rescue now lifts the latch.
- **First snack.** Barb now starts by the Ferris wheel (barb_start_stop 4) and comes within sight of the first guest about 40 s in, not at 0 s. Caught within 30 s, 24 seeds each: careful 16 to 0, speedrunner 24 to 0, beginner 4 to 0. By a minute the beginner is caught as often as before or more (9 of 24 against 5), so her beat still bites. Tried stops 3 to 8; 7 and 8 were no better than before, 5 and 6 bring her to the plaza at 20 to 30 s, when a slower player is just getting there. The moods test puts her back at stop 0, because it gives her 12 s to reach the food court.
- **The 73-second finish stays** as it is: recorded in SPEC, no code change.
- The office (roof and walls) and the tall shelf beside it now fade when they hide your raccoon: before, you couldn't see yourself or the latch in there on a phone. Looked at on a 390 px screenshot.
- **Lab after the four changes** (now lab/baseline.json; the one after the bug fixes is lab/baseline-after-fixes.json). Caught a round: careful 0.9 to 0.1, speedrunner 1 to 0, beginner 3.6 to 3.9, chaos 4 to 3.8, team 4.4 to 4. Speedrunner 73 to 65 s, only because it's no longer caught on the way. Beginner finishes 7 of 8 (75% to 88%); the eighth never wandered past the coaster (the bot's rule, not the game). Nothing impossible seen in 48 rounds. The team bot is still caught within 30 s in all eight rounds, as before.
- Tested: npm test, build, playtest (screenshots looked at), the latch and its hint on a 390 px screenshot.

## 2026-12-24 — "Before" numbers for the living park
- lab/baseline.json is now 24 rounds of each bot (seeds 1 to 24, 20 minutes) on build d81bae2, before any of the living park. 144 rounds, no crashes. Compare with `npm run lab -- --rounds 24 --compare lab/baseline.json`.

## 2026-12-24 — Living park, step 1: Pat the janitor and litter
- **The bin corner.** The bins were drawn inside the stock crate, with a Night Owl post in front of the food pile. Now three solid bins stand in a row west of the crate with the pile in front (BINS -14.9, 12.3, radius 2.0). The roped-off circle moved 1 m west to take them in (the brawl stays where it was). A tree and a bush moved west: they stood between the camera and the bins. A snack dropped from about 3 m of the Night Owl's rail lands on the pile. The snack stand, till, crate, rats, brawl and Bruno's raid still pass their tests.
- **New:** src/sim/messes.ts (tipping, litter, limits) and src/sim/crew.ts (Pat), each driven by a table, so other messes and workers are added there. Officers wade; wading doesn't count as being stuck. Tipped bins are two of the rats' three snacks. SPEC.md has the rules and numbers.
- **Look and sound:** src/render/mess-view.ts (bins and litter, instanced), Pat in people.ts, crash, broom and bin-up sounds. Not heard by anyone yet: the sounds were only checked to run.
- **Cost:** Pat 12 draw calls close up, 6 at the normal zoom; bins and litter 4 or 5. Two-player: 27.7 to 28.3 KB/s in the plaza, 0.3 to 0.9 more elsewhere.
- **Lab:** chaos, team and beginner tip bins; mess lifetimes, crew idle share and wading are in the report. 4 rounds each of chaos, team, beginner and fuzz: messes lasted 93 to 97 s (median), 157 s at most, none hit the 4-minute limit, crew idle 73 to 96%, officers waded 0 to 1.6 s a round. Nothing impossible seen. lab/baseline.json not touched.
- PLAYTEST.md: two new questions; money went into "Whole round", stolen things into "Stacking and the coat".
- Tested: npm test (new tests/messes.test.ts), build, playtest, test:multiplayer, screenshots at 390 px.
- Open: officers hardly ever wade (one comes, looks and leaves), so litter as a place to run to is unproven. Near the food court Pat is on the job about 6 s after the crash.

## 2026-12-24 — Pat and the bins against the "before" numbers
- 24 rounds of each bot on f57b33b compared with lab/baseline.json: 0 of 63 differences flagged, no crashes, no impossible events. Messes last about 95 to 103 s (longest 188 s), none reached the 4-minute limit. Officers wade 0 to 3 s a round, so litter hardly works as an escape yet.

## 2026-12-24 — Fix: people shuffling on the spot
- Two of the careful bot's 24 rounds with Pat stalled (953 s and 308 s): Mr. Pembrook, lured by a chitter from the carousel roof, stood still for minutes. Not Pat's doing: an old bug in navTo, which officers and the crew use too. Where the straight way just grazes a wall it opened and closed as they walked, so they turned back and forth for good.
- Now, the second time that happens on the way to the same goal, they go straight on for 3 s and slide past the corner. 1,116 lures round the carousel: 11 never arrived before, 0 now. Both rounds play normally again. Test in tests/fixes.test.ts (fails on the old code).

## 2026-12-24 — Living park, step 2: Mo and ketchup
- **The condiment table** stands off the east end of the snack stand's counter, 0.75 m high against the counter's 1.1. A jump off the counter lands at about 10 m/s and squirts it; a hop on the table lands at 8.9 and doesn't (ketchup_stomp_speed 9.5). Barb's way past the counter now goes round the table, across the usual lane. The bush at (-3, 13) moved to (-3.7, 10.6), off the lane.
- **Can a thumb do it?** Simulated jumps with the stick held down all the way, never let go: walking, 88% squirt from the last 1.7 m of the counter with the stick up to 15 degrees off (73% at 30). Running, which is what a thumb at the edge of the stick does, was 29%: it flew over. stomp_drift now takes most of the sideways speed while dropping onto the table fast enough: 85%. Aiming by turning the stick in the air: 73 to 100% still land, depending on the direction, if you turn 0.4 s after the jump.
- **Slipping once** is general (messes.ts `slick`, `slipsIn`; world.ts `stepSlicks`): a slick mess only has to say where it's slippery.
- **Mo** and the cart; whose job is whose (bins Pat, ketchup Mo, the other if they're busy).
- **Route finding (crew only).** Somebody at a corner could go back and forth for ever between a straight line that was just clear and one that just wasn't: Mo did, by the lake. The crew now stick to a line once they've set off on it. Officers and Mr. Pembrook use the old way and could in principle do the same; not seen, not changed.
- **Cost:** the whole crew, both messes, the cart, the bins and the table: 35 draw calls at most in three views, against a budget of 60. Two-player 28.8 KB/s in the plaza (28.3 after step 1).
- **Lab** (6 rounds each of chaos, team, fuzz): ketchup lasted 71 to 79 s (median), 0.8 to 0.9 officers down in each, 0.7 to 1.9 guests; no mess hit the limit; nothing impossible seen.
- **Why officers hardly wade through litter** (looked at, nothing changed): neither beat goes through it (0% of the time), an officer is within earshot of the bins 23% of the time, and the one who comes stays about 6 s.
- Tested: npm test (new tests/ketchup.test.ts), build, playtest, test:multiplayer, 390 px screenshots. The bush check in park2.test.ts uses another bush: a lamp now stands between the officer and the moved one.
- Open: nobody has heard the sounds or played it on a phone.

## 2026-12-24 — Mo and the ketchup against the "before" numbers
- 24 rounds of each bot on 3890105 (step 2 merged with the walking fix) compared with lab/baseline.json: 0 of 55 differences flagged, no crashes, no mess reached the 4-minute limit. Ketchup puts about 0.8 officers down each time; Mr. Pembrook never slipped. Litter still slows officers for only 0 to 2 s a round. The two "inside a solid box" reports are the known lake edge.
- Held back from the live game until Jonah has tried Pat.

## 2026-12-24 — Mo and the ketchup live; a louder crash
- Step 2 of the living park is live (96acce0).
- The bins' crash now carries 25 m (crash_hear_radius). In 60 test crashes through the day: 13 m brought an officer 15 times, 20 m 33, 25 m 50, 30 m 58. She arrives after about 8 s (13 at most) and wades for about 7 s. Tests in tests/messes.test.ts.
- Open: does it work as a lure in play? For Jonah.

## 2026-12-25 — Living park step 3: Gus, the fountain, the toolbox, ride power
- Ducks can be carried from the pond and stuffed in the fountain's drain; Gus the mechanic clears it and switches cut rides back on; his toolbox can be taken once per repair. SPEC.md has the rules and what differs from the design.
- **Does switching rides back on break a job?** No box is exempt. No job needs a box to stay off. Lab bots, one job at a time, 6 rounds each, gave the same times with the mechanic on and off: brake 100 s, jackpot 87, stuck 14, snatch 30, skydrop 15, joyride 30, blackout 72, cameras 66, bear 81, cotton 54 (all 6 of 6). With the ride's box already cut at the start, brake, jackpot, stuck, snatch and joyride were 0 of 6 without the mechanic (these bots don't switch it back on themselves) and 6 of 6 with; skydrop doesn't care.
- **Time until a cut ride runs again:** Ferris wheel 81 to 85 s, the others 67 to 74 s; 131 to 166 s if the fountain is flooded first, 149 to 184 s if his toolbox is taken as well.
- **Lab** (6 rounds each of chaos, team, careful, speedrunner): all finished, nothing impossible seen, no mess hit the limit. A flood lasts 137 s (median) and puts 1.7 to 1.8 officers and 4 to 7 guests down. Toolbox taken 9 times by chaos and 4 by team, back in his hands 6 and 3 times. careful 105 s and speedrunner 64 s to the ride.
- **Cost:** everything from steps 1 to 3 in one close view: 54 draw calls at most (budget 60), 49 at the default distance. Gus is about 12, the toolbox up to 6. Two-player: 29.4 KB/s in the plaza (28.8 after step 2), 15 to 21 elsewhere.
- Tested: npm test (new tests/gus.test.ts), build, playtest, test:multiplayer, 390 px screenshots.
- Test scripts: wait for phase "playing" after `__game.start()`; on a busy machine, commands sent before it are ignored.
- Open: nobody has heard the sounds or played it on a phone. Balloons, popcorn and Ines won't fit in the 6 draw calls left without savings.

## 2026-12-25 — Gus against the "before" numbers
- 24 rounds of each bot on 39242e1 (steps 1 to 3 and the louder crash) compared with lab/baseline.json: 1 of 64 differences flagged, the chaos bot's longest quiet spell, 98 to 61 s. No crashes, no mess at the 4-minute limit; the two "inside a solid box" reports are the known lake edge. Each flood puts about 1.7 officers and 5 to 6 guests down.
- With the louder crash officers wade 8.1 s a round against the chaos bot (1.9 before) and 2.1 s against the team (0.9 before).

## 2026-12-25 — Living park: drawing costs less
- Everything from steps 1 to 3 in one staged close view: 54 draw calls before, 23 after. The worst of four staged views is now 29 (the zoomed-out one; it was 43). Budget still 60.
- How: each crew member is now one skinned mesh plus one ink shell, its parts following the same nodes as before, so the animation code didn't change (`fuseFigure` in src/render/merge.ts): Pat, Mo and Gus went from 12 to 14 draws each to 3 to 5. The toolbox's parts fuse into one (6 to 3) and the water is drawn once instead of front and back.
- Officers, Mr. Pembrook and the operator could be fused the same way; not done.
- Fixed on the way: a patch of path poked through the overflow when zoomed right in.
- Tested: before and after screenshots at the same four spots, working, slipping and toolbox poses.

## 2026-12-25 — Living park step 4: soap and foam
- Soap on Mo's cart; dropped in the overflowing fountain it makes foam, which hides a raccoon exactly as a bush does; side job Foam party. SPEC.md has the rules and what differs from the design.
- **Which carts have soap:** all of them, and Mo's is the only one. Alone, the lab's bot did Foam party 6 times out of 6 with just that cart (51 to 141 s from the start of a round; 4 of the 6 were caught once on the way), so Pat didn't get a cart. The hint names Mo and the ketchup.
- **Does hiding in it work?** 33 staged chases, the raccoon running round into the water and then keeping still: with foam 33 shaken off, without 33 caught. In the lab's rounds only 2 chases got that far (1 shaken off), too few to say anything.
- **Lab** (6 rounds each of chaos, team, careful, speedrunner): all finished, nothing impossible seen. Foam party done in 3 of 6 chaos rounds and 6 of 6 team rounds. Foam up 75 s and 120 s a round. careful 105 s and speedrunner 64 s, as before.
- **Cost:** foam is 2 draw calls; the worst staged view with everything from steps 1 to 4 is 31 (budget 60). Two-player 29.5 KB/s in the plaza (29.4 before).
- Tested: npm test (new tests/soap.test.ts), build, playtest, test:multiplayer, 390 px screenshots.
- Found, not fixed: `playtest.mjs --scenario progression` can't complete hangry and dunk through completeGoal. The same on step 3's build, and the lab's bots do both jobs, so it looks like the helper in main.ts and not the game.
- Open: nobody has heard the sounds or played it on a phone.

## 2026-12-25 — Foam against the "before" numbers
- 24 rounds of each bot on be9caa2 (steps 1 to 4) compared with lab/baseline.json: 4 of 71 differences flagged. Three are the new job itself (Foam party done by chaos 75%, team 100%, beginner 38%); the fourth is the chaos bot's longest quiet spell, 98 to 61 s. No crashes, no mess at the 4-minute limit.
- One "may be trapped": team seed 22, raccoon 0 at (-36.4, 8.5), in the alley. Traced: it can walk off north or west. The bot leant on a wall for over a minute, then left by itself.
- Few chases reach the foam (8 in 144 rounds, 3 shaken off): too few to say whether it's a good place to hide.

## 2026-12-25 — Every goal can be completed by the test helper again
- `playtest.mjs --scenario progression` failed on hangry and dunk, and now and then on others. It was the helper (completeGoal in src/main.ts) and the script, not the game: hangry stopped waiting half a second before the brawl starts; dunk didn't cope with Dale being called off to that brawl, or tripping on the way; the officers were only told to look away for 10 s, so one caught the raccoon during the penguin parade; and the script asked for goals before the round had begun.
- All 33 goals complete on 10 seeds. It takes about 20 s, so `npm run playtest` runs it now, and names any goal that fails.
- Noticed, not changed: with a loose coin just out of pocketing range (0.6 to 1 m), Grab picks it up in the mouth like a snack.

## 2026-12-25 — Living park step 5: the popcorn cart
- Popcorn cart by the Midway, popcorn avalanche, side job for two. SPEC.md has the rules and what differs from the design.
- **Where it stands:** 5 m east of its place on the map, 2.9 m from the nearest path and 3.2 m from the nearest beat. About 15 m of Dale's beat runs through the popcorn. Its nearest neighbour among the messes (the flood) ends 9 m away, so nobody is ever in two at once.
- **How forgiving is it?** Simulated thumbs, 200 tries each: wobbly aim, a reaction delay, and the stick released up to 0.3 s after pressing Grab. As first built, 0.1 s late worked first time 52% (one player swapping) and 42% (two players, with stray brushes of the stick while holding); 0.3 s late, 14% and 12%. With the grip (popcorn_grip_time) it's 99.5 to 100% in every case. This is a simulation: no real thumb has tried it.
- **Lab bots:** one job at a time, done 8 of 8 alone (37 to 66 s from the start) and 8 of 8 as two (20 to 24 s). 6 rounds each of chaos, team, careful, speedrunner: all finished, nothing impossible seen, Popcorn avalanche done in every chaos and team round; popcorn lasted 88 to 97 s (median). careful 105 s and speedrunner 64 s, as before.
- In 12 staged avalanches through the day an officer was called in 9, and waded for about 26 s; none came while Dale sat at the dunk tank. 0 to 9 guests came for the good bits.
- **Cost:** the cart is 3 draw calls and the popcorn 2; the worst staged view with everything from steps 1 to 5 is 32 (budget 60, target 40). Two-player 29.5 KB/s in the plaza, as before.
- Caught by the tests: the crew ask what Grab would do at a spot as raccoon "-1", which the cart took for "nobody's holding me"; Mo and Gus then left the cart and the toolbox in worse places. Fixed.
- completeGoal's snack now waits for a guest to come by.
- Tested: npm test (new tests/popcorn.test.ts), build, playtest (with every goal), test:multiplayer, 390 px screenshots.
- Open: nobody has heard the sounds or played it on a phone.

## 2026-12-25 — Popcorn against the "before" numbers
- 24 rounds of each bot on 8b93c05 (steps 1 to 5) compared with lab/baseline.json: 7 of 74 differences flagged. Five are the new jobs themselves (Popcorn avalanche: chaos 92%, team 88%). The chaos bot's longest quiet spell went from 98 to 55 s. The team bot is caught more: 3.8 to 5.3 a round (SPEC aims for 3 to 8). No crashes, no mess at the 4-minute limit, nothing impossible seen.
- To watch: Dunk Dale is done less than in the baseline by every bot that tries (chaos 25 to 17%, beginner 25 to 8%, team 38 to 25%). Not flagged, so it may be luck; for the reviewer.

## 2026-12-25 — Loose change goes in the purse
- Grab on a coin just out of reach (0.6 to 1 m), or a coin caught in the air (the piñata's), used to end up in the raccoon's mouth. It's pocketed now, like any other coin. Nothing used a carried coin: the wish, the lost coat, the ring toss and the ticket count the purse or look for their own things.
- Tested: three checks in tests/world.test.ts.

## 2026-12-25 — Living park step 6: Ines, balloons, Everyone's busy. The slice is complete
- Balloon cart's knot, balloons in the Night Owl's rail, Ines the second mechanic, side job Everyone's busy. SPEC.md has the rules and what differs from the design. The rat chain needed nothing new: only the riders' snacks landing on the bins.
- **What the balloons cost the Night Owl's jobs** (lab bots, 6 of 6 every time). Balloons as the round starts: rail blocked about 93 s, snatch done at 120 s instead of 30, joyride 120 instead of 30, Bombs away 15 as always. Nobody ever fixing it: 234 s, and snatch and joyride at 261 s. The coaster and the story don't use the Night Owl.
- **Cut rides with two mechanics:** 66 to 87 s when Gus is free (as before); 72 to 103 s with the fountain flooded (it was 131 to 166); 130 to 152 s with the fountain and the balloons both going.
- **Everyone's busy:** duck at 0 s, balloons at 15, bins at 30, ketchup at 40 gives 54 s with all four busy. With three started together, the fourth can be up to 35 s late (fountain, balloons), 55 (bins) or 75 (ketchup). In any random order about 15 s apart it came off 49 times in 60; about 30 s apart, 19 in 60, so doing the mechanics' jobs first matters. No luck in it: the same timing gives the same result. Lab bots with only this job: 8 of 8 alone (61 to 64 s) and 8 of 8 as two (57 to 58 s).
- **Lab** (6 rounds each of chaos, team, careful, speedrunner): all finished, nothing impossible seen, no mess hit the limit. Everyone's busy in 4 of 6 chaos rounds and 6 of 6 team rounds. The Night Owl stood still about 185 to 203 s a round for bots that let balloons go nearly twice a round.
- **Everything at once** (five messes, foam, rides cut, dark night, sewer open): speedrunner rides at 65 to 71 s, careful at 113 to 172 s (105 s normally); ten minutes of it and no worker stuck.
- **Cost:** worst of nine staged views 36 draw calls (budget 60, target 40). In the test browser, which draws on the processor, a frame with everything going took about 16% longer than a quiet one, down from about 29% after giving popcorn, foam and balloons fewer triangles. No phone has been measured. Two-player 30.0 KB/s in the plaza; whole snapshot 19 KB at most (limit 64).
- Caught by the tests: the train's stopping place has to be exact to the millimetre, or it crept on the other phone.
- Tested: npm test (new tests/ines.test.ts), build, playtest (every goal), test:multiplayer, 390 px screenshots.
- Open: nobody has heard any of the living park's sounds or played it on a phone. PLAYTEST.md question 1 is now a ten-minute tour of it.
- After review: the Everyone's busy hint now says to start with the mechanics' jobs, because they take longest (in a random order about 30 s apart it only worked 19 times in 60).

## 2026-12-25 — Independent review of the living park, and fixes
- A fresh reviewer found no soft locks, lost story items, repeatable payouts, stuck crew or crashes. Fixed, with tests that fail on the old code:
  - The popcorn grip let go at once on a second try (an old count wasn't reset).
  - A flood brought up to 3 officers: slipping guests threw ice cream and the next ones slipped on that, loudly. Now one at most in 14 test floods.
  - Two phones: the friend's raccoon stood up to 0.9 m from where the host had it after holding the lid or dial, and stayed off. Now 0.
  - "Something under the drains is sniffing…" came back every 8 s over other messages. Now once per pile, and only when nothing else is being said.
  - "Splat!" no longer covers other messages, and only shows for slips nearby. The toolbox hint no longer says "he" (Ines is a she).
  - Lab: a chase that ends with the officer slipping in the flood no longer counts as a foam chase that failed.
- Dunk Dale: chance. On the baseline's 24 seeds he was dunked in 21 of 72 rounds before the living park and 21 of 72 after it.
- Known: the lab's "longest quiet spell" also counts guests slipping by themselves as something happening.

## 2026-12-25 — The whole living park against the "before" numbers
- 24 rounds of each bot on 7f5f880 (all six steps and the review's fixes) compared with lab/baseline.json: 9 of 79 differences flagged. No crashes, no mess at the 4-minute limit, nothing impossible seen. Everyone's busy: chaos 63%, team 96%, beginner 25%. The chaos bot's longest quiet spell: 98 to 54 s.
- Flagged: the beginner's ring toss, 46 to 4%. Looked into: a bot doing only that job wins it 12 of 12 times, and on 24 fresh seeds the beginner did it in 25% of rounds (6 of 8 tries). The beginner has the same 20 minutes and more to do, so older jobs (moles, striker, snatch, joyride) get fewer tries.
- Balloons stop the Night Owl for 128 s a round with chaos and 173 s with the team.
- Next: Jonah plays it (PLAYTEST.md, question 1) before slice 2, guest moods.

## 2026-12-25 — Jonah's playtest of the living park
- Likes how much more alive the park feels.
- Too many instructions: he feels he has to read them, and then they go away.
- The side jobs read as a long, unsequenced laundry list, with not enough fun in between. Puzzles should stay, but be stumbled on while messing about, not worked through.
- It has to be fun without the puzzles: more plain, basic chaos everywhere (push carts over, push bins over).
- The Grab button doesn't change often enough. It should turn into something different at nearly everything, or there should be two buttons, so there are two things to do with an item. It isn't clear what a held item is for beyond carrying and dropping it.
- Measured on 95a10e8: with free paws, the Grab button offers something special on 279 of 17,285 walkable half-metre spots inside the park (1.6%). There are 29 side jobs plus 6 story steps in the notepad and about 45 pop-up place hints.
- So: guest moods (docs/LIVING-PARK-2.md, branch work/moods-spec) wait. A pass on basic chaos and fewer instructions comes first, once Jonah agrees the design.

## 2026-12-25 — Messing about: agreed design
- docs/MESSING-ABOUT.md, agreed with Jonah the same evening. He also asked for a way to see what he's carrying and to tap it to learn about it, because hints showed once and couldn't be found again. So: a held-item slot, pockets, cards, a scrapbook.
- Being built in two halves: mischief (sim, props, button) and looking (slot, pockets, cards, scrapbook, hints out).

## 2026-12-25 — Messing about, the looking half: slot, pockets, cards, scrapbook, clues; hints out
- What there is and the rules: SPEC.md, "Looking closer". How to add to it, where every old hint went, how each side job can be stumbled on, and what pockets made easier: docs/LOOKING.md. New code is in src/ui/, src/sim/pockets.ts, src/input/tap.ts, src/render/pictures.ts and clue-view.ts.
- **The diamond** over the raccoon was the marker for which raccoon is yours, nothing to do with the item. It's a ring on the ground now.
- **Text nobody asked for, first five minutes** (lab/lines.ts, 8 seeds each; hints counted for raccoon 0 only, so the old figures are on the low side): beginner 14.8 to 0.3 lines a round, chaos 25.4 to 1.1. Reactions: 6.6 to 6.4 and 15.1 to 15.9. What's left is "something under the drains is sniffing" and "hungry has turned to hangry". Not counted: remarks in speech bubbles, at most one every 14 s or so.
- **Cost:** draw calls the same on average at the perf script's 24 views (467), at most 7 more at one of them; the glints are one call, a remark one more. Two-player: 30.0 KB/s in the plaza (30.0 before).
- **Pockets and the jobs:** lab bots with one job each (sewer, tagged, bear, rats; 4 seeds alone and 4 as two) took the same time as before, within 5 s. 24 rounds of all the bots: no crashes. docs/LOOKING.md lists what got easier on paper.
- Tested: npm test (new: tests/pockets.test.ts, tests/look.test.ts), build, playtest (all 35 goals, and the new hands-on scenario playtest/scenarios/looking.mjs in three screen sizes), test:multiplayer, 390 px screenshots.
- Open: nobody has played it on a phone. Whether taps get in the way of the stick, and whether glints and remarks are enough without the list, is for Jonah (PLAYTEST.md, question 2). Hangry park is the side job least likely to be stumbled on.

## 2026-12-26: Looking half merged into next
- Merged work/looking (held slot, pockets, cards, tap anything, scrapbook, clues; hints and side-job list gone). Only the SPEC changelog conflicted; all entries kept.
- Tested on the merged tree: `npm test`, `npm run playtest` (portrait, landscape and desktop) and `npm run test:multiplayer` pass; keycard card and scrapbook looked at in landscape.
- Open: not on main yet. It goes live together with the Mischief half, after bot rounds on both. Nobody has tried tapping on a real phone.

## 2026-12-26 — Messing about, the mischief half
- New: `src/sim/props.ts` (loose things: 16 kinds that move and 7 parts of the park that shake, splash or ring), `src/sim/mischief.ts` (the button's rules, held-item uses, the fart, laces and hats), `src/render/props-view.ts` (all of them in 3 fused meshes and one for spills), `src/assets/mischief-audio.ts` (a sound for each kind), `scripts/label-map.ts`, bots `messer` and `messers`, `tests/mischief.test.ts`.
- "Tip bins" moved from Grab to Mischief. Keyboard: X taps or holds, Z always chitters.
- Labels in the first area with nobody about: 1.5 to 47.6% of spots; longest walk without a new word 32.2 to 4.8 m; 30 different words.
- Lab: the messer alone for 8 minutes, 6 seeds: 20 to 25 goes a minute, 19 to 35 reactions a minute, 7 catches in 47 minutes (1 in the first minute). Two messers: 46 to 49 goes, 49 to 64 reactions, 15 catches in 48 minutes. No thing left the park, got inside a wall or kept rolling. In 15 rounds of the five personalities (seeds 11 to 13) everyone rode the coaster. Too few rounds to compare with the baseline.
- Two phones: the plaza bench 30.0 to 32.2 KB/s. Two raccoons pressing Mischief every second for a minute: 42.2 KB/s on a busier walk that costs 36.7 without it (10.3 after compression). Things at rest cost nothing between whole snapshots.
- Draw calls at 7 staged views, people left out: 13 to 24 more than 6fe6566, and about 90,000 to 120,000 more triangles (15 to 20%).
- Found by testing: the host threw away the guest's Mischief presses (session.ts lists the commands it takes); two solid things stood a little too close to the fountain and snagged raccoons. A test now checks the gaps.
- Open: nobody has played it. How it sounds hasn't been judged by ear. Phone frame rate not measured. Guests walk through crates left on a path.

## 2026-12-26: The two halves of Messing about, merged on work/mischief
- Every loose thing and new item has a card with a Mischief line and can be tapped; messing with something puts it in the scrapbook. Keys, the keycard and ear tags live in pockets, so their Mischief uses (Jingle and so on) were dropped. The glow on the button the first time counts any mischief, not only a chitter. The snack line now says to hold the button down to chitter.
- Measured on the merged build: see docs/MESSING-ABOUT.md, section 6. Two raccoons messing about every second go over the 36 KB/s target (40.1; that walk costs more than the plaza bench even without mischief).
- Bottles, hats, acorns and spills have no shadows, to stay within 60 draws.
- Tested: npm test (1,030 checks), playtest with the looking scenario in three screen sizes (now with a prop's card, slot, pockets and Mischief together), test:multiplayer.
- Open: not played on a phone, not heard by ear, no phone frame rate; the 24-round lab comparison is still to do.

## 2026-12-26: Mischief half merged; two fixes from the bot rounds
- Merged work/mischief (Mischief button, about 25 kinds of thing to mess with, new `messer` bot). 24-round lab against the baseline: 144 rounds, 0 crashes, everyone who should finish does, chaos bot's longest quiet spell 98 to 45 s.
- Fixed: a flower pot stood flush against the fountain, where raccoons climb out, and snagged them (49 s of stuck time over the batch). Moved it, and a test now keeps solid things off the rim: chaos bot stuck 1.14 to 0.29 s a round. Squirted ketchup could land outside the fence; it can't now.
- `npm run test:multiplayer` starts its own relay now. It failed three times only because none was running.
- Catches are up for bots: chaos 3.75 a round on the live build (8 rounds), 4.58 with the looking half, 5.38 with both (24 rounds each); beginner 3.88, 4.75, 5.42. Each step is within luck. Officers don't notice them more often, and it isn't noise (these bots never press Mischief, and deafening the officers changed nothing). Best guess: things are in the way when a bot runs. Not tuned; Jonah to judge.
- Two raccoons pressing Mischief every second cost 40.1 KB/s, over the 36 target (9.8 compressed). Plaza otherwise 31.6.
- Tested: npm test, playtest, test:multiplayer (30 checks) on this build. Open: no real phone yet, sounds unheard, guests walk through a crate left on a path.
