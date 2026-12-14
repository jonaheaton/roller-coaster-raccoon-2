# Brief: realism-leaning art and animation styles

Same game as before (read /home/claude/research/brief.md for context and the JSON format to return).
Jonah has seen 15 stylized/cartoon samples and now wants to explore the REALISM side: different
gradations and different kinds of realism, in both rendering and motion. He asked specifically what
GTA 6's style is. Our constraints still apply: everything built in code in three.js (no artists, no scanned
assets, no photos), runs in a phone browser, readable at 390 px wide, comedic raccoon pranks.

For each style return the same JSON fields as brief.md, plus:
 "realism": 1-5 (5 = photoreal),
 "kind": what kind of realism (e.g. photoreal cinematic, grounded stylized, realistic animal behaviour,
         painterly realism, documentary/handheld, miniature/tilt-shift, etc.),
 "fakeable": what we can honestly fake procedurally in three.js on a phone and what we can't.
