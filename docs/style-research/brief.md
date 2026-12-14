# Shared brief for animation-style research

Game: "Roller Coaster Raccoon", a phone-first, 2-player online co-op browser game (three.js, TypeScript, all models/animation built in code, no artists, no image files beyond what code generates). Two raccoons sneak around an amusement park pulling Goose-style pranks on guards, guests and snack stands. Low-poly 3D world, third-person orbit camera, phone screens 390 px wide, must run smoothly on mid-range phones. The owner wants to compare ~20 genuinely DISTINCT animation/art styles, judged on both how the game LOOKS (rendering) and how things MOVE (animation: timing, frame rate, squash/stretch, rigs, acting).

For EACH style you cover, return a JSON object:
{
 "id": "kebab-case",
 "name": "short style name",
 "looks": "1-2 sentences, your own words: rendering traits",
 "moves": "1-2 sentences, your own words: animation/motion traits (frame rate, easing, squash, rig type, acting)",
 "references": [ {"game": "...", "year": 2019, "url": "official Steam store page or official site/press kit URL that you FETCHED and confirmed loads and shows screenshots"} ],   // 2-3 games
 "howMade": [ {"title": "...", "url": "dev blog, GDC talk, postmortem or interview explaining the technique; fetched and confirmed"} ], // 0-2
 "threejs": "how we would approximate it in three.js procedurally (shaders, post passes, rig tricks, frame stepping), 1-3 sentences",
 "buildEffort": "low|medium|high",
 "phoneCost": "low|medium|high (GPU/CPU cost on a mid-range phone)",
 "pros": ["3 short bullets specific to OUR game"],
 "cons": ["3 short bullets specific to OUR game"]
}

Rules:
- Write descriptions in your own words; do not copy text from pages.
- Only include URLs you actually fetched successfully (Steam store pages are ideal because they show official screenshots). If WebFetch is blocked for a site, you may try the Web_Research MCP tool if available; otherwise drop the URL.
- Prefer styles that are distinct from each other in BOTH look and motion. Flag near-duplicates.
- Be honest about what is hard to do procedurally without hand-drawn assets.
- Final answer: a JSON array only, then at most 5 lines of notes (duplicates spotted, surprises).
