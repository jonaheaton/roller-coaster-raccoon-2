# Brief: build animation-style samples for Roller Coaster Raccoon

Repo: /home/claude/roller-coaster-raccoon-2 (three.js + TypeScript + Vite). Read AGENTS.md first.
`samples.html` plays one 7-second scene in many styles: a raccoon sneaks up to a snack stand, a guard
strolls in and gets suspicious ("?"), the raccoon hops on the counter and grabs a corn dog, the guard
does a double-take ("!"), the raccoon hops down and runs, the guard lunges after it.

Read these before writing anything:
- src/samples/types.ts (SampleStyle, Rig, StandRig, Pose contract)
- src/samples/stage.ts (choreography, timings, camera, how quantize/frame/post are called; the camera uses raw time, everything else uses quantize(t) if given)
- src/samples/anim.ts (shared animateRaccoon/animateGuard with "Acting" knobs; you may instead write your own pose code inside your file)
- src/samples/kit.ts (helpers), and src/samples/toy.ts, pixar.ts, stopmo.ts, sketch.ts as examples (stopmo shows quantize; sketch shows a post pass and frame hook)

Your job: replace the placeholder file(s) you are assigned (src/samples/<id>.ts) with a real style. Keep the
exported const name, `id` and the file name. Choose a clear `name`.

What a good sample is:
- DISTINCT from the existing samples in BOTH look and motion. Each style must have its own models (raccoon,
  guard, snack stand with SNACKS sign and a corn dog on the counter), its own way of moving, its own "?"/"!"
  marks, set dressing, lighting, and post effects if the style needs them. Jonah previously rejected samples
  that were only palette changes, so the MOTION must clearly differ where the style calls for it.
- Raccoon must read as a raccoon (grey, mask, ringed tail). Guard reads as a security guard (navy uniform, cap).
- Readable on a phone and plausible to run on a mid-range phone. Everything built in code, no image files.
- Do not reproduce any copyrighted character; evoke the style only.

Rules:
- Edit ONLY your assigned file(s). Do not edit main.ts, stage.ts, anim.ts, kit.ts, types.ts or other styles
  (other agents are working in parallel). Put helpers inside your own file. Do not commit or push.
- Build to your own folder and use your own port so you don't collide with others:
    cd /home/claude/roller-coaster-raccoon-2
    npx vite build --outDir /tmp/dist-<id> --emptyOutDir
    CHROME_PATH=/usr/bin/google-chrome STYLES=<id> TIMES=1.2,2.9,3.3,4.25,4.6,5.6 \
      node scripts/with_server.mjs --serve /tmp/dist-<id> --port <PORT> -- node scripts/sample-shots.mjs
  Stills land in playtest/out/samples/<id>-<t>.png. LOOK at them (Read tool) and iterate until the style is
  right: framing, nothing clipped or invisible, raccoon and guard readable, motion poses visible in stills.
  For motion-led styles, also check intermediate times (e.g. 3.45, 4.15, 5.2, 6.0) to confirm the motion.
  Rendering uses software GL on 2 shared CPU cores, so keep test batches small.
- `npx tsc --noEmit -p .` must pass for your file (ignore errors in other agents' files if they are mid-edit).
- Finish with: the style name, 3 lines on how it looks, 3 lines on how it moves, anything you could not get
  right, and the paths of 2 representative stills. Keep the report short.
