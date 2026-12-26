// Looking: everything has a card, every fact of the old pop-up hints is on one, every side job has a clue in the world,
// a tap isn't a drag, and the scrapbook keeps what it's given (and does without a storage).
import { type GameState, createState, step } from "../src/sim/state";
import { PRANK_IDS, dropFood, type Thing } from "../src/sim/world";
import { KINDS, PROP_KINDS, spill } from "../src/sim/props";
import { startMess } from "../src/sim/messes";
import { CARDS, PIC_OF, STORY, TRICKS, TRICK_PAGE, cardOf, nextGoal, say, storyMore } from "../src/ui/cards";
import { FIXED, addLookables, around, lookables, pick, type Project } from "../src/ui/look";
import { SAYINGS, glints } from "../src/ui/clues";
import { createScrapbookStore } from "../src/ui/scrapbook-store";
import { TAP, createTapper } from "../src/input/tap";

let fails = 0;
const check = (n: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${n} ${info === "" ? "" : JSON.stringify(info)}`); if (!ok) fails++; };
const fresh = () => { const s = createState(4); step(s, [{ type: "start" }]); for (let i = 0; i < 60; i++) step(s); return s; };
const words = (k: string, s: GameState) => { const c = cardOf(k); return [c.name, c.line, say(c.more, s), say(c.grab, s), say(c.mischief, s)].join(" "); };

{ // ---- cards ----
  const s = fresh(), things: Thing[] = ["corndog", "icecream", "popcorn", "hat", "coat", "ring", "coin", "moneybag", "keys", "keycard", "tag", "fish", "peel", "ball", "duck", "toolbox", "soap", "drink", "ketchup", "cap", "acorn"];
  check("everything a raccoon can carry has a card", things.every((k) => k in CARDS), things.filter((k) => !(k in CARDS)));
  for (const k of things) dropFood(s.w, k, 0, 0, 20, 0, 0, 0, false);
  for (const k of ["litter", "ketchup", "overflow", "popcorn", "balloons"] as const) startMess(s.w, k, s.t, k === "ketchup" ? { dir: 0, len: 3 } : undefined);
  for (const m of s.w.messes.list) m.age = 2000; s.w.moods!.brawl = { x: -8, z: 18, until: 1e9 }; s.w.att.rats = [{ x: 0, z: 0, tx: 0, tz: 0 }];
  (["beachball", "gumballs", "splat", "fart"] as const).forEach((k, i) => spill(s.w, k, i, 20, 1, 0));
  check("every loose thing says on its card what Mischief does with it", PROP_KINDS.filter((k) => KINDS[k].word && !["water", "wall", "fart"].includes(k)).every((k) => say(CARDS[k === "crate" ? "bigcrate" : k]?.mischief, s).length > 5), PROP_KINDS.filter((k) => KINDS[k].word && !say(CARDS[k === "crate" ? "bigcrate" : k]?.mischief, s)));
  const kinds = new Set(lookables(s, 0).map((q) => q.kind)), none = [...kinds].filter((k) => !(k in CARDS));
  check("so has everything there is to look at in the park", none.length === 0, `${kinds.size} kinds ${none}`);
  const shown = new Set([...kinds, "ticket", "foam", "partner"]); check("no card is out of reach", Object.keys(CARDS).every((k) => shown.has(k)), Object.keys(CARDS).filter((k) => !shown.has(k)));
  check("labels fit: names to 24 letters, lines to 62", Object.values(CARDS).every((c) => c.name.length <= 24 && c.line.length <= 62), Object.entries(CARDS).filter(([, c]) => c.name.length > 24 || c.line.length > 62).map(([k]) => k));
  check("cards are short: 330 letters at most", Object.keys(CARDS).every((k) => say(CARDS[k].more, s).length <= 330), Object.keys(CARDS).filter((k) => say(CARDS[k].more, s).length > 330));
  check("a kind without a card still gets a name and a line", cardOf("flower-pot").name === "Flower pot" && cardOf("trashCan").name === "Trash can" && cardOf("").name.length > 0 && cardOf("constructor").line.length > 5);
  check("every trick has a name and a page with a picture", PRANK_IDS.every((id) => TRICKS[id] && TRICK_PAGE[id].line && TRICK_PAGE[id].pic in CARDS)); check("stand-in pictures are of places that are always there", Object.values(PIC_OF).every((k) => FIXED.some((q) => q.kind === k)), Object.values(PIC_OF).filter((k) => !FIXED.some((q) => q.kind === k)));
  check("the story says what's next, all the way", STORY.every((id) => { for (const p of STORY) s.w.pranks[p] = STORY.indexOf(p) < STORY.indexOf(id) ? 1 : -1; return nextGoal(s) === id && storyMore(id, s).length > 20; }));
}
{ // ---- nothing in the old hints is lost: [old hint, card, what it said] ----
  const s = fresh(), OLD: [string, string, RegExp][] = [
    ["wish", "fountain", /top basin.*too high for one.*stack/i], ["hat", "pembrook", /drop on him from above/i], ["lost", "coat", /stack.*wearing it/i], ["lost", "tickets", /lost and found.*coat on the hook/i], ["ticket", "tickets", /humans only.*coins/i], ["ride", "operator", /humans only.*ticket/i],
    ["bush", "bush", /walk right past.*close/i], ["manhole", "manhole", /sewer/i], ["sewer", "manhole", /nobody can see you.*/i], ["pole", "pole", /keep pushing.*wires/i], ["wire", "pole", /never look up/i], ["tree", "tree", /wait for an officer to pass/i], ["ferris", "ferris", /deck.*scoops.*jump to get out/i], ["ride", "drop", /pockets empty/i], ["drop", "drop", /yellow ring/i],
    ["bumper", "bumper", /coins.*mind the cars/i], ["breaker", "breaker", /top one of two raccoons.*handle/i], ["stock", "stock", /nothing left to sell.*lunch and dinner/i], ["junction", "junction", /too high for one.*switch/i], ["ridebox", "box:ferris", /mechanic.*a minute/i], ["zap", "wires", /zap you.*junction box/i], ["keys", "keys", /manhole.*STAFF ONLY/i], ["bins", "bins", /one good tug.*pat/i],
    ["duck", "duck", /size of a drain/i], ["balloons", "balloons", /one knot.*stack.*jump/i], ["owlstuck", "tangle", /stuck.*ines/i], ["popcart", "popcart", /lid.*heat.*too far apart for one/i], ["crunch", "popcornmess", /skip right over.*wade/i], ["soap", "soap", /fountain, running over/i], ["cart", "mo", /soap on that cart/i], ["foam", "foam", /as good as a bush/i], ["toolbox", "toolbox", /nothing gets mended/i], ["condiments", "condiments", /off the end of the snack stand's counter.*facing/i],
    ["zoo", "zoo", /monkeys, penguins, and bruno/i], ["monkeyhouse", "monkeys", /chitter at them/i], ["poolgate", "poolgate", /10:30 am and 3:30 pm/i], ["beargate", "beargate", /lever in the keepers' yard.*holds.*other lifts/i], ["yardgate", "yardgate", /keycard.*clipboard.*vet cart.*pen/i], ["keycard", "keycard", /keepers' yard gate/i], ["pen", "pen", /latch lifts from inside/i],
    ["owlsupport", "owlpost", /keep pushing.*arm onto the rail/i], ["owlstation", "owlstation", /train stops, step into a car/i], ["owlrail", "owlpost", /never look up.*snack/i], ["owlride", "owlstation", /long way down/i], ["pinata", "pinata", /too high for one.*stack/i], ["dunktank", "dunktank", /noon to 2:30.*red target/i], ["cottoncart", "cotton", /crank.*runs off the park lights/i], ["fwrack", "fireworks", /9 o'clock.*fuse/i], ["office", "cage", /latch on the inside/i], ["backdoor", "staffdoor", /coat, and that hat/i], ["backlot hint", "staffdoor", /sewer.*seesaw/i],
    // the side-job list
    ["job duck", "duckpond", /crown.*float past/i], ["job rings", "toss", /peg.*closer.*counter/i], ["job striker", "striker", /mallet rack/i], ["job moles", "moles", /on the table.*land on 5/i], ["job brake", "brake", /next car up stops at the very top/i], ["job brake", "purse", /somebody has to pull it while somebody rides/i], ["job jackpot", "jackpot", /standing under it, by the yellow ring/i], ["job jackpot", "moneybag", /bursts/i], ["job cameras", "desk", /stroll right past one/i],
    ["job door", "button", /stands on it.*cage.*open/i], ["job door", "cage", /cash box/i], ["job seesaw", "seesaw", /sat on that end.*jumped off the crate/i], ["job bucket", "crank", /one to turn it, and one in the bucket/i], ["job bucket", "jar", /tall shelf/i], ["job blackout", "breaker", /after dark, officers would hardly see/i], ["job blackout", "breaker", /rides don't/i], ["job hangry", "snackstand", /11:30 to 2, dinner 5:30 to 7:30/i], ["job hangry", "stock", /officers rush to a fight/i], ["job stuck", "box:ferris", /both officers/i],
    ["job sewer", "dale", /slipped.*fly right off/i], ["job sewer", "icecream", /slippery.*officers too/i], ["job snatch", "owlpost", /riders' snacks/i], ["job skydrop", "owlpost", /drop one on the bins/i], ["job joyride", "owl", /whole lap/i], ["job monkeys", "peel", /flying\. not you/i], ["job penguins", "fish", /open the pool gate.*fountain/i], ["job tagged", "tag", /officer catches you.*quarantine pen/i], ["job tagged", "vetcart", /ear tags/i], ["job bear", "bruno", /trail of snacks.*food court/i], ["job bear", "bearlever", /only stays up while you hold it/i], ["job bear", "clipboard", /keepers' yard gate/i],
    ["job pinata", "pinata", /whack it till it bursts/i], ["job dunk", "ball", /red target/i], ["job dunk", "dunktank", /sees nothing up there/i], ["job cotton", "cotton", /stuck fast, so lead one through/i], ["job fireworks", "fireworks", /officers too\. one show's worth/i], ["job foam", "fountain", /drain at the bottom/i], ["job foam", "foam", /right under one's nose/i], ["job foam", "mo", /mop up ketchup/i], ["job popcorn", "popcart", /one held on while the other turned it up/i], ["job busy", "pat", /all broke at once.*busy right now/i], ["job busy", "gus", /longer than a spill/i], ["job rats", "bins", /three or so.*rats, if the sewer were open/i], ["job rats", "rats", /till/i],
    // and what used to be tacked on to messages
    ["bagged", "partner", /sack.*racket right beside the officer/i], ["stacked", "partner", /below walks.*on top does the grabbing/i], ["splash", "lake", /bridge/i], ["tag note", "tag", /not to the alley/i], ["corn dog", "corndog", /can't walk past/i], ["popcorn", "popcorn", /crowd round/i], ["selling", "guest", /sell a snack/i], ["gentleman", "hat", /cheaper tickets/i],
  ];
  const lost = OLD.filter(([, k, re]) => !(k in CARDS) || !re.test(words(k, s)));
  check(`every fact in the old hints and the side-job list is on a card`, lost.length === 0, `${OLD.length} checked; lost: ${lost.map(([a, k]) => `${a}/${k}`)}`);
}
{ // ---- clues ----
  const s = fresh(), side = PRANK_IDS.filter((id) => !STORY.includes(id)), said = new Set(SAYINGS.map((q) => q.job));
  check("somebody says something useful about every side job", side.every((id) => said.has(id)), side.filter((id) => !said.has(id)));
  check("...in a bubble short enough to read", SAYINGS.every((q) => q.text.length <= 52), SAYINGS.filter((q) => q.text.length > 52).map((q) => q.text));
  check("...and in a place where guests go", SAYINGS.filter((q) => q.who === "guest").every((q) => !!q.at && s.w.crowd!.agents.length > 0));
  // Which side jobs make something glint? (Doing one stops its glint.)
  const before = JSON.stringify(glints(s)); const glinting = side.filter((id) => { s.w.pranks[id] = 1; const now = JSON.stringify(glints(s)); s.w.pranks[id] = -1; return now !== before; });
  check("every side job has something that glints or steams (rats once the sewer's open)", side.every((id) => glinting.includes(id)), side.filter((id) => !glinting.includes(id)));
  check("glints are where things are", glints(s).every((g) => Number.isFinite(g.x + g.y + g.z) && g.y < 16));
  const h = JSON.stringify(s); glints(s); lookables(s, 0); SAYINGS.forEach((q) => q.when?.(s)); check("looking changes nothing in the game", JSON.stringify(s) === h);
}
{ // ---- picking what a tap meant ----
  const s = fresh(), flat: Project = (x, y, z) => ({ x: 195 + x * 30, y: 400 + z * 30 - y * 20, perM: 30, dist: 14 });
  const S = (kind: string, x: number, z: number, r: number, y = 0) => ({ kind, x, y, z, r });
  check("a person in front of a big thing", pick([S("stand", 0, 0, 3), S("guest", 0.6, 0.5, 0.5)], flat, 195 + 20, 400 + 14)?.kind === "guest"); check("the big thing beside them", pick([S("stand", 0, 0, 3), S("guest", 2.4, 0.5, 0.5)], flat, 185, 400)?.kind === "stand");
  check("a small thing is as big as a fingertip", pick([S("coin", 0, 0, 0.1)], flat, 195 + 20, 400)?.kind === "coin"); check("nothing there", pick([S("coin", 0, 0, 0.1)], flat, 260, 400) === null); check("behind the camera", pick([S("x", 0, 0, 5)], () => null, 195, 400) === null);
  const near = around(lookables(s, 0), s.raccoons[0]); check("the keyboard goes from the nearest thing to the next, one of each kind", near.length > 1 && new Set(near.map((q) => q.kind)).size === near.length);
  addLookables(() => [S("flower-pot", 1, 1, 0.4)]); check("another part of the game can add things to look at", lookables(s, 0).some((q) => q.kind === "flower-pot"));
}
{ // ---- tap or drag ----
  const go = (stick: boolean, path: [number, number][], ms: number) => { const t = createTapper(); t.down(1, 100, 100, 0, stick); for (const [x, y] of path) t.move(1, 100 + x, 100 + y); return t.up(1, ms) !== null; };
  check("a quick press is a tap", go(false, [], 90) && go(true, [], 90)); check("a trembling finger still taps", go(false, [[4, 3], [6, -5]], 180)); check("a drag of the camera isn't", !go(false, [[12, 0]], 90)); check("...even if it comes back", !go(false, [[30, 0], [0, 0]], 150)); check("a long press isn't", !go(false, [], TAP.time + 1));
  check("on the stick's side it has to be quicker and stiller", !go(true, [[8, 0]], 90) && !go(true, [], 250) && go(false, [[8, 0]], 250)); check("a tap never moves the raccoon (the stick starts at 8 px)", TAP.stickMove < 8);
  const t = createTapper(); t.down(1, 0, 0, 0, false); t.down(2, 50, 0, 10, false); check("a pinch is no tap, by either finger", t.up(1, 80) === null && t.up(2, 90) === null);
  t.down(1, 0, 0, 0, true); t.move(1, 40, 0); t.down(2, 300, 200, 500, false); check("a tap while the other thumb walks is one", t.up(2, 600)?.x === 300 && t.up(1, 700) === null); t.down(3, 0, 0, 0, false); t.cancel(3); check("a cancelled touch is nothing", t.up(3, 10) === null);
}
{ // ---- the scrapbook ----
  const kept = new Map<string, string>(), shelf = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  const a = createScrapbookStore(() => shelf); check("a new thing is new once", a.see("keycard") && !a.see("keycard")); a.pull("duck", 4); a.pull("duck", 9);
  const b = createScrapbookStore(() => shelf); check("it's all there next time", b.has("keycard") && b.pulled("duck") && b.tricks()[0][1] === 4 && b.seen().join() === "keycard");
  const boom = () => { throw new Error("private mode"); }, c = createScrapbookStore(boom as never); check("no storage: it works till the game is closed", c.see("keys") && c.has("keys") && c.pull("duck", 4));
  for (const junk of ["{", "[]", "null", "{\"seen\":3,\"tricks\":[1]}", "{\"seen\":[1,\"keys\"],\"tricks\":{\"nope\":2,\"duck\":\"x\"}}"]) { kept.set("rcr-scrapbook", junk); const d = createScrapbookStore(() => shelf); if (d.tricks().length || d.seen().some((k) => typeof k !== "string")) check(`junk in the storage: ${junk}`, false); }
  check("junk in the storage does no harm", true);
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
