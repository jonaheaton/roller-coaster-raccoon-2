// Wires sim, render, input and debug together and runs a fixed-timestep loop.
import { type Command, createState, step, type Who } from "./sim/state";
import { createRenderer } from "./render/three-renderer";
import { createInput } from "./input/input";
import { createCameraControl } from "./render/camera-control";
import { createStyle, STYLE_IDS, type StyleId } from "./render/styles";
import { clockText, parseTime, TIME_HOURS, timeNameOf, type TimeName } from "./render/timeofday";
import { hourOf } from "./sim/state";
import { EVENTS, nextEvent } from "./sim/schedule";
import { installDebug } from "./debug";
import { createSession, DEFAULT_RELAY, type NetStatus } from "./net/session";
import { joinUrl } from "./net/client";
import qrcode from "qrcode-generator";
import { binCrash, binUp, broomSound, balloonsAway, clank, crunch, fizz, popBalloon, screech, kaboom, popOne, glug, soapSqueak, popOutSound, powerUp, mopSound, splurt, blip, bump, caughtSound, chitterSound, coinsSound, fanfare, growl, gulp, hmm, honk, shriek, splash, fireworksSound, thwack, isMuted, scrabble, toggleMute, unlockAudio, whistle, whoosh, yelp } from "./assets/audio";
import { CAROUSEL, COAT_HOOK, FOUNTAIN, OPERATOR, TICKET_WINDOW, type PrankId, WAYPOINTS, disguised, route } from "./sim/world";
import { setupFeedback } from "./feedback";
import { BACKLOT, BIN_SPOTS, BUMPER, CONDIMENTS, DROP, DUCKS, FERRIS, LAYOUT, MOLES, POPCART, SEESAW, STRIKER, TOSS } from "./sim/level";
import { OWL, OWL_MOVER, owlCar } from "./sim/nightowl";
import { ZOO, inPen, inYard } from "./sim/zoo";
import { FEST, festAim } from "./sim/festival";
import { mischiefLabel } from "./sim/mischief";
import { watchProps } from "./render/props-view";
import { PROP_SOUNDS, bonkSound, fartSound, knockSound, squirtSound, tumble, useSound } from "./assets/mischief-audio";
import { skipTo } from "./sim/schedule";
import { CREW } from "./sim/crew";
import { GUS, MO, binsUp, DIAL, INES, KNOT, LID, inFoam, isBusy, messAmount, owlStuck, tangled, messOf, messReach } from "./sim/messes";
import { BINS, BREAKER, BUSHES, JUNCTION, RIDE_BOXES, STOCK, BUTTON, CAMERAS, CASH, CRANK, DESK, JACKPOT, LEVERS, MANHOLES, MOLE_HOLES, RING_PEG, TILL, carAngle, duckSpots, grabLabel, inBush, inOffice } from "./sim/attractions";

declare const __BUILD__: string;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? Math.floor(Math.random() * 1e9)); // randomness outside sim is fine
const testMode = params.has("test");

const state = createState(seed, params.has("size") ? { crowd_size: Number(params.get("size")) } : {}); // ?size: crowd test
let active: Who = 0;
const container = document.getElementById("game")!;
const cam = createCameraControl();
// Looks: cel shading is the game's look. Other looks stay reachable for comparison by URL only:
// ?style=greybox (the original)|toon|diorama|paper|poster|clay|comic. ?style=night is the
// old Night Carnival mock-up, now just the toon look at night.
// Time of day: ?time=night|morning|day|afternoon|evening or an hour freezes the clock;
// otherwise it follows the park clock and cycles through the day as the round goes on.
const styleParam = params.get("style");
const styleId: StyleId = styleParam === "night" ? "toon" : styleParam && (STYLE_IDS as string[]).includes(styleParam) ? styleParam as StyleId : "cel"; // cel shading is the default look (Jonah, 2026-12-14)
let frozenHour: number | null = parseTime(params.get("time") ?? (styleParam === "night" ? "night" : null));
const renderer = createRenderer(container, cam, createStyle(styleId), () => frozenHour, { cast: params.has("cast") });
const timeSelect = document.getElementById("time-select") as HTMLSelectElement;
timeSelect.value = params.get("time") && params.get("time")! in TIME_HOURS ? params.get("time")! : "cycle";
timeSelect.addEventListener("change", () => {
  const u = new URL(location.href);
  if (timeSelect.value === "cycle") u.searchParams.delete("time"); else u.searchParams.set("time", timeSelect.value);
  history.replaceState(null, "", u.toString());
  frozenHour = timeSelect.value === "cycle" ? null : TIME_HOURS[timeSelect.value as TimeName];
});
/** Stacked, each raccoon has one job (Jonah: the two-raccoon teamwork is the heart of it): the bottom one is the legs
 *  (it moves the stack), the top one is the hands and mouth (grab, throw, chitter, hop off). Solo, you swap between them. */
const hands = (): Who => active;
const input = createInput(container, cam, () => !!state.raccoons[hands()].holding);
function remap(cmds: Command[]): Command[] { return cmds; } // (solo used to drive both halves of a stack at once)
const queue: Command[] = [];
let autopilot: ((s: typeof state) => Command[]) | null = null; // tests and recorded walkthroughs drive the raccoon through window.__game.drive

const $ = (id: string) => document.getElementById(id)!;
$("build").textContent = `build ${__BUILD__}`;
const muteBtn = $("mute");
muteBtn.textContent = isMuted() ? "🔇" : "🔊";
muteBtn.onclick = () => { muteBtn.textContent = toggleMute() ? "🔇" : "🔊"; };
$("zoom").addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); const n = cam.cycleZoom(); toast(`Zoom: ${n}. (Pinch on the right side to zoom too.)`, 1400); });

// ---- Online play ----
const netLabel: Record<NetStatus, string> = {
  offline: "", connecting: "Connecting…", unreachable: "Couldn't reach the game server. Try again in a minute.",
  disconnected: "Lost the connection", waiting: "Waiting for your friend…", connected: "🦝🦝 Friend connected",
  full: "That room already has two raccoons", versions: "Your phones have different versions of the game. Close it and open it again on both.",
  "host-left": "Your friend's game closed", "friend-left": "Your friend left",
};
const session = createSession({
  relay: params.get("relay") ?? DEFAULT_RELAY,
  onStatus(st) {
    $("net").textContent = netLabel[st];
    $("net").classList.toggle("hidden", !netLabel[st] || state.phase !== "playing");
    if (session.role === "host") $("host-status").textContent = st === "connected" ? "Your friend is here! Tap Start." : netLabel[st];
    if (session.role === "guest") $("guest-status").textContent = st === "connected" ? "Joined! Waiting for your friend to start…" : netLabel[st];
    if ((st === "friend-left" || st === "disconnected") && session.role === "host") $("btn-swap").classList.remove("hidden");
    if (st === "connected" && session.role === "host") { active = 0; $("btn-swap").classList.add("hidden"); }
  },
});
if (session.role === "solo" && params.get("room")) {
  const code = params.get("room")!.toUpperCase();
  $("menu-solo").classList.add("hidden");
  $("menu-guest").classList.remove("hidden");
  $("title").classList.add("in-lobby");
  $("guest-code").textContent = code;
  $("join").addEventListener("click", () => {
    if (!testMode) unlockAudio();
    $("join").classList.add("hidden");
    active = 1;
    session.join(code);
  });
}
$("host").addEventListener("click", () => {
  const code = session.host();
  // The link carries the host's look (and frozen time, if any) so the friend sees the same park.
  const url = joinUrl(code) + `&style=${styleId}` + (params.get("time") ? `&time=${encodeURIComponent(params.get("time")!)}` : "")
    + (params.get("relay") ? `&relay=${encodeURIComponent(params.get("relay")!)}` : "");
  $("menu-solo").classList.add("hidden");
  $("menu-host").classList.remove("hidden");
  $("title").classList.add("in-lobby");
  $("room-code").textContent = code;
  ($("room-link") as HTMLInputElement).value = url;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  $("qr").innerHTML = qr.createImgTag(5, 0);
  $("share").addEventListener("click", async () => {
    try { if (navigator.share) await navigator.share({ title: "Roller Coaster Raccoon", text: "Be my raccoon partner!", url }); else throw 0; }
    catch { await navigator.clipboard?.writeText(url).catch(() => {}); $("share").textContent = "Copied"; }
  });
});
$("host-start").addEventListener("click", () => start());

function swap() {
  if (state.phase !== "playing" || session.friendHere) return;
  queue.push({ type: "move", who: active, dx: 0, dz: 0 }); // the one you leave behind stops
  active = active === 0 ? 1 : 0;
  blip(440, 60);
}
input.onSwap(swap);

function showPlaying() {
  $("title").classList.add("hidden");
  for (const id of ["hud", "controls"]) $(id).classList.remove("hidden");
  if (!session.online || (session.role === "host" && !session.friendHere)) $("btn-swap").classList.remove("hidden");
  $("net").classList.toggle("hidden", !session.online);
  document.body.classList.add("playing");
}
function start() {
  if (session.role === "guest") return; // the host starts the game
  if (!testMode) unlockAudio();
  queue.push({ type: "start" });
  showPlaying();
}
$("start").addEventListener("click", start);
if (params.get("autostart") && !session.online) start(); // used by tests and direct links
window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return; // typing a note, not starting
  if (e.key === "Enter" && state.phase !== "playing" && !session.online) start();
});

// The notepad: the round's pranks, in order. The first one not done yet is bold.
const PRANKS: { id: PrankId; label: string }[] = [
  { id: "snack", label: "Snag a snack" },
  { id: "wish", label: "Make a wish" },
  { id: "hat", label: "Hat trick" },
  { id: "lost", label: "Lost property" },
  { id: "ticket", label: "A ticket, please" },
  { id: "ride", label: "Ride in the front row" },
];
const prankDone = (id: PrankId) => state.w.pranks[id] >= 0;
// Side jobs around the park (Park 2.0): optional, for coins. The hint shows for the one you're nearest.
const loft = { x: BACKLOT.loft[0], z: BACKLOT.loft[1] };
const SIDE: { id: PrankId; label: string; at: { x: number; z: number }; hint: string }[] = [
  { id: "duck", label: "Duck pond", at: DUCKS, hint: "Grab the golden duck (the one with the crown) as it floats past." },
  { id: "rings", label: "Ring toss", at: TOSS, hint: "Take a ring from the peg, face the bottles and tap Throw. Closer is easier: try standing on the counter." },
  { id: "striker", label: "High striker", at: STRIKER, hint: "Climb the mallet rack, then jump off onto the red pad. Land hard enough and the bell rings." },
  { id: "moles", label: "Whack-a-mole", at: MOLES, hint: "Hop on the table, then jump and land on 5 moles before time runs out." },
  { id: "brake", label: "Ferris wheel brake", at: FERRIS, hint: "Two-raccoon job: one rides a car (stand on the deck), the other pulls the BRAKE lever in the backlot's ride control as that car nears the top. Stopped up there? Grab the balloon purse." },
  { id: "jackpot", label: "Drop tower jackpot", at: DROP, hint: "Two-raccoon job: one pulls the JACKPOT lever in ride control (backlot); the other waits on the yellow ring by the tower and catches the bag. Miss it and it bursts!" },
  { id: "cameras", label: "Eyes on the cameras", at: DESK, hint: "At the security desk in the backlot, Grab to switch the cameras off for a while, then sneak past one." },
  { id: "door", label: "Hold the door", at: CASH, hint: "Two-raccoon job: one stands on the yellow button in the backlot to open the cage in Pembrook's office; the other runs in and grabs the cash box. (Shut in? The cage has a latch on the inside.)" },
  { id: "seesaw", label: "Seesaw launch", at: { x: SEESAW.at[0], z: SEESAW.at[1] }, hint: "Two-raccoon job: one sits on the seesaw's end by the backlot wall; the other jumps off the crate onto the far end. Up and over!" },
  { id: "bucket", label: "Bucket lift", at: loft, hint: "Two-raccoon job (backlot): one stands in the bucket, the other turns the crank. Step off onto the tall shelf and grab the coin jar." },
];
SIDE.unshift(
  { id: "blackout", label: "Lights out", at: BREAKER, hint: "Two-raccoon job, staff only: the park lights breaker is on the backlot's east wall, too high for one raccoon. Get both of you inside, stack under it, and the top one pulls the handle. Lamps, cameras and the snack machines die, the officers come to check, and after dark they can hardly see. The rides keep running. Flip it back any time." },
  { id: "hangry", label: "Hangry park", at: STOCK, hint: "At a mealtime (lunch 11:30 to 2, dinner 5:30 to 7:30), leave the park with nothing to eat. Empty the snack stand's stock crate (round its side: Grab, carry the snack off, come back for more; quicker with two) until it's SOLD OUT, or bring the rats up into the food court. Hungry turns angry, a brawl breaks out at the food court, and both officers rush over to break it up. Their beats are empty, the backlot's wide open." },
  { id: "stuck", label: "Stuck at the top", at: RIDE_BOXES.ferris, hint: "Every ride has its own power box beside it. Flip the Ferris wheel's: the riders are stuck up top and both officers run over to help. (A mechanic gets it going again after a minute or so.)" },
  { id: "sewer", label: "Dale's keys", at: { x: 22, z: 4 }, hint: "The manholes are locked. Officer Dale carries the keys: drop an ice cream where he walks, and when he slips his keyring flies off. Grab it and use it on any manhole (it opens the staff door too)." },
  { id: "snatch", label: "Drive-by snack", at: OWL.supports[0], hint: "Climb a Night Owl support (the tall green posts by the plaza) up to the rail. Stand on the rail and Grab as a car swings by underneath: the rider's snack is yours." },
  { id: "skydrop", label: "Bombs away", at: BINS, hint: "The Night Owl's rail passes right by the food-court bins. Carry a snack up there, face the bins and Drop it over the edge. (Food on the bins is what the rats want…)" },
  { id: "joyride", label: "Night Owl joyride", at: OWL.station, hint: "Climb the Night Owl's station tower (north of the fountain). When the train stops, step into a car and ride a whole lap." },
  { id: "monkeys", label: "Monkey business", at: { x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 2 }, hint: "In the zoo (west of the lake), stand in front of the monkey house and Chitter. The monkeys go bananas and pelt the path with banana peels: officers slip on them. You can pick a peel up and put it somewhere better." },
  { id: "penguins", label: "Penguin parade", at: ZOO.poolGate, hint: "At penguin feeding time (10:30 and 3:30, watch the clock) a keeper leaves a fish bucket by the penguin pool. Open the pool gate, pick up the bucket and walk: the penguins follow you in a line. Lead them to the fountain." },
  { id: "tagged", label: "Caught on purpose", at: ZOO.vetCart, hint: "Take an ear tag from the zoo's vet cart, then let an officer catch you while you're wearing it. Animal control brings tagged animals back to the zoo: straight into the quarantine pen, inside the keepers' yard." },
  { id: "bear", label: "Bear necessities", at: ZOO.bearGate, hint: "Two-raccoon job. Inside the keepers' yard, one raccoon holds the bolt lever up; at the same moment the other lifts the bear gate's latch. (Into the yard: get caught wearing an ear tag, or bring the keeper's keycard from the vet cart's clipboard.) Bruno follows his nose: a snack trail, or the food court." },
  { id: "pinata", label: "Piñata party", at: FEST.pinata, hint: "Festival Green, inside the front gate: the piñata hangs in the party pavilion, too high for one raccoon. Stack under it and the top one whacks it (Grab) until it bursts. Coins everywhere, and the guests all dive in." },
  { id: "dunk", label: "Dunk Dale", at: FEST.target, hint: "From noon to 2:30 Officer Dale sits on the charity dunk tank on Festival Green (he sees nothing up there, he's waving at the crowd). If a brawl calls him away, he comes back after. Grab a softball from the bucket by the target (or bring anything), stand a few steps in front of the red target and face it: the button says Throw. SPLASH, and his keyring flies out." },
  { id: "cotton", label: "Sticky situation", at: FEST.cart, hint: "Turn the crank on the cotton-candy cart (Festival Green). With the power on, a sticky pink cloud billows out for a while: an officer who walks into it is stuck fast. Lead one through it." },
  { id: "fireworks", label: "Fireworks", at: FEST.fuse, hint: "The fireworks rack by Festival Green's east fence goes off at 9 pm, and every officer stops to stare up. Or light the fuse (Grab) whenever you like… but there's only one show's worth of rockets." },
  { id: "foam", label: "Foam party", at: FOUNTAIN, hint: "Stuff a rubber duck from the duck pond into the fountain's drain. While Mo's busy mopping (ketchup will do it: jump off the snack counter onto the condiment table), borrow the soap off the cart and drop it in the water. Then hide in the foam, right under an officer's nose." },
  { id: "popcorn", label: "Popcorn avalanche", at: POPCART, hint: "Two-raccoon job: one holds the popcorn cart's lid down, the other turns the heat to MAX. Don't let go until it blows. (No park lights, no popcorn.)" },
  { id: "busy", label: "Everyone's busy", at: { x: 0, z: 14 }, hint: "Pat, Mo, Gus and Ines fix whatever breaks. Get all four of them working at once. Janitors do spills, mechanics do rides and plumbing. Start with the mechanics: their jobs take longest. (Borrowing a toolbox keeps one busy longer still.)" },
  { id: "rats", label: "Rat panic", at: BINS, hint: "Pile three snacks by the food-court bins (beside the snack stand; if the bins are tipped over, one will do). Once the sewer is open, rats come up for them, the guests flee and the food court is roped off. Then raid the unattended till." },
);
const BACKLOT_HINT = "Getting into the backlot: the staff door opens for Mr. Pembrook (the coat plus his hat), or come up the sewer (Grab at a manhole), or launch off the seesaw.";
// The notepad sits folded up as a small pill with just the current goal. Tap it to open the full list;
// tap the tab line to switch to the side jobs; tap anywhere else on it to fold it again. It folds itself after a while.
let notePage: "pranks" | "side" = "pranks", noteOpenUntil = 0, noteGoal = "";
const NOTE_OPEN_MS = 9000;
document.getElementById("notepad")?.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  const open = performance.now() < noteOpenUntil;
  if (!open) { noteOpenUntil = performance.now() + NOTE_OPEN_MS; notePage = "pranks"; }
  else if ((e.target as HTMLElement).closest(".tab")) { notePage = notePage === "pranks" ? "side" : "pranks"; noteOpenUntil = performance.now() + NOTE_OPEN_MS; }
  else noteOpenUntil = 0;
  noteHtml = "";
});
let noteHtml = "", clockShown = "", coinsShown = -1, grabShown = "", stackShown = "";
const timeIcon: Record<TimeName, string> = { night: "🌙", morning: "🌅", day: "☀️", afternoon: "🌤️", evening: "🌇" };
// One-time nudges when you first get near each prank's locked thing (client only).
const HINTS: { id: PrankId; near: () => { x: number; z: number }; r: number; text: () => string }[] = [
  { id: "wish", near: () => FOUNTAIN, r: 5, text: () => "Coins in the top basin! Too high for one raccoon. Climb in together and Stack." },
  { id: "hat", near: () => state.w.owner, r: 5, text: () => "Mr. Pembrook's top hat… if only something dropped on him from above." },
  { id: "lost", near: () => COAT_HOOK, r: 4, text: () => "Grab the trench coat off the Lost & Found hook. Two stacked raccoons could fill it." },
  { id: "ticket", near: () => TICKET_WINDOW, r: 4, text: () => `Coaster tickets: ${state.t.ticket_price} coins. Humans only.` },
  { id: "ride", near: () => OPERATOR, r: 5, text: () => "The ride operator only lets humans on. With a ticket." },
];
const hinted = new Set<string>();
type Me = (typeof state.raccoons)[number];
const near2 = (r: Me, x: number, z: number, d: number) => Math.hypot(r.x - x, r.z - z) < d;
const PLACE_HINTS: { id: string; when: (r: Me) => boolean; text: string }[] = [
  { id: "bush", when: (r) => inBush(r), text: "Hiding in a bush: officers walk right past unless they come close." },
  { id: "manhole", when: (r) => MANHOLES.some((m) => near2(r, m.x, m.z, 1.2)), text: "A manhole! Grab to go down the sewer. Push toward the next manhole to scurry along, Grab to climb out." },
  { id: "sewer", when: (r) => !!r.sewer, text: "In the sewer. Nobody can see you down here. Push the stick toward a manhole to go; Grab to climb out." },
  { id: "pole", when: (r) => LAYOUT.climb.poles.some(([x, z]) => near2(r, x, z, 0.9)), text: "Telephone pole: keep pushing into it to climb all the way up, then walk the wires." },
  { id: "wire", when: (r) => r.y > 4.4 && r.y < 4.9 && r.grounded, text: "On the wires! Officers never look up. Jump off to come down (it's a drop)." },
  { id: "tree", when: (r) => r.y > 2 && LAYOUT.climb.trees.some(([x, z]) => near2(r, x, z, 1.2)), text: "Up a tree, out of sight. A good place to wait while an officer passes." },
  { id: "ferris", when: (r) => near2(r, FERRIS.x, FERRIS.z + 2, 2.5), text: "Stand on the Ferris wheel's deck and a car scoops you up. Jump to get out (careful at the top)." },
  { id: "ride", when: (r) => !!r.ride, text: "Going up! Jump to get out. Riding over the top, you might find pocket change." },
  { id: "drop", when: (r) => near2(r, DROP.x, DROP.z, 3), text: "The drop tower: stand on the yellow ring while it's down. Hold on to your hat." },
  { id: "bumper", when: (r) => near2(r, BUMPER.x, BUMPER.z, 5), text: "Coins turn up on the bumper-car floor. Mind the cars!" },
  { id: "breaker", when: (r) => near2(r, BREAKER.x, BREAKER.z, 2.5), text: "The park lights breaker, too high for one raccoon. Stack under it: the top raccoon can pull the handle." },
  { id: "stock", when: (r) => near2(r, STOCK.x, STOCK.z, 2), text: "The snack stand's stock crate. Take every snack and the stand is SOLD OUT until the delivery: at mealtime, that makes a hungry park…" },
  { id: "junction", when: (r) => near2(r, JUNCTION.x, JUNCTION.z, 2.5), text: "The phone wires' junction box, with an anti-raccoon zapper inside. Too high for one: stack under it and the top raccoon can switch it off." },
  { id: "ridebox", when: (r) => Object.values(RIDE_BOXES).some((b) => near2(r, b.x, b.z, 1.6)), text: "This ride's own power box. Grab to switch it off (or on again). It'll be a minute before a mechanic turns up." },
  { id: "zap", when: (r) => r.stun > 0 && r.y > 1.5, text: "ZAP! The wires are armed. The junction box on the alley pole switches the zapper off…" },
  { id: "keys", when: (r) => r.holding === "keys", text: "Officer Dale's keys! Use them on a manhole (Grab) to open the sewer. They fit the staff door, too." },
  { id: "bins", when: (r) => near2(r, BINS.x, BINS.z, 2.5), text: "The food-court bins. Wobbly. One good tug and Pat will be here all afternoon." },
  { id: "duck", when: (r) => r.holding === "duck", text: "A rubber duck. About the size of a drain. The fountain's drain, say." },
  { id: "balloons", when: (r) => near2(r, KNOT.x, KNOT.z, 2.6) && !messOf(state.w, "balloons"), text: "The balloon cart. The whole bunch hangs on one knot, up out of reach. Stack by it… or jump for it off the top of the cart." },
  { id: "owlstuck", when: (r) => owlStuck(state.w, state.t) && (r.y > 4.4 || near2(r, OWL.station.x, OWL.station.z, 5)), text: "The Night Owl's stuck: balloons in its rail, over the food court. A mechanic's on it. You can hop off and come back." },
  { id: "popcart", when: (r) => near2(r, POPCART.x, POPCART.z, 2.4) && !messOf(state.w, "popcorn"), text: "The popcorn cart. The lid's at one end, the heat's at the other. Too far apart for one raccoon… but one can hold on while the other goes round." },
  { id: "crunch", when: (r) => { const m = messOf(state.w, "popcorn"); return !!m && near2(r, m.x, m.z, messReach(m, state.t)); }, text: "Knee-deep in popcorn. You skip right over it; officers have to wade." },
  { id: "soap", when: (r) => r.holding === "soap", text: "Soap. A little goes a long way in a sink. What about a whole fountain, running over?" },
  { id: "cart", when: (r) => state.w.crew.some((c) => c.cart && c.soap && near2(r, c.cart.x, c.cart.z, 2)), text: "Mo's cart, left all on its own, with a bar of soap on top. Finders keepers." },
  { id: "foam", when: (r) => inFoam(state.w, r, state.t), text: "Down in the foam: as good as a bush. Officers walk right past unless they come close." },
  { id: "toolbox", when: (r) => state.w.items.some((i) => i.kind === "toolbox" && !i.flying && near2(r, i.x, i.z, 2.2)), text: "The mechanic's toolbox, just sitting there. Nothing gets mended without it…" },
  { id: "condiments", when: (r) => near2(r, CONDIMENTS.x, CONDIMENTS.z, 2.2), text: "The condiment table, with big squishy pump bottles. Climb the counter, jump off the end and land on them. Mind which way you're facing…" },
  { id: "zoo", when: (r) => near2(r, ZOO.entrance.x, ZOO.entrance.z, 3), text: "Wildside Zoo! Monkeys, penguins, and Bruno the bear. The keepers' yard is locked… from the outside." },
  { id: "monkeyhouse", when: (r) => r.y < 1 && Math.abs(r.x - ZOO.monkeys.x) < ZOO.monkeys.w / 2 + 1 && r.z > ZOO.monkeys.frontZ && r.z < ZOO.monkeys.frontZ + 4, text: "The monkeys are watching you. Chitter at them and see what happens…" },
  { id: "poolgate", when: (r) => near2(r, ZOO.poolGate.x, ZOO.poolGate.z, 2.2), text: "The penguin pool. At feeding time (10:30 and 3:30) a keeper leaves a bucket of fish here. Penguins follow fish anywhere…" },
  { id: "beargate", when: (r) => near2(r, ZOO.bearGate.x, ZOO.bearGate.z, 2.2) && state.w.zoo.bear.mode === "home", text: "Bruno's gate. The bolt is worked by a lever inside the keepers' yard: one raccoon holds it while the other lifts this latch." },
  { id: "yardgate", when: (r) => near2(r, ZOO.yardGate.x, ZOO.yardGate.z, 2) && !inYard(r.x, r.z), text: "KEEPERS ONLY, a keycard lock. The vet cart has a clipboard… and animal control drops tagged animals in the quarantine pen in there." },
  { id: "keycard", when: (r) => r.holding === "keycard", text: "The keeper's keycard! Grab at the keepers' yard gate to open it." },
  { id: "pen", when: (r) => inPen(r.x, r.z), text: "The quarantine pen. Your paws fit through the bars: Grab at the door to lift the latch, then let your partner in through the yard gate." },
  { id: "owlsupport", when: (r) => r.y < 1 && OWL.supports.some((p) => near2(r, p.x, p.z, 1.0)), text: "A Night Owl support: keep pushing into it to climb all the way up, then walk out along the arm onto the rail." },
  { id: "owlstation", when: (r) => near2(r, OWL.station.x, OWL.station.z, 2.6) && r.y < OWL.seatY + 0.1, text: "The Night Owl's station. Climb the tower; when the train stops, step into a car. Stay on for a whole lap!" },
  { id: "owlrail", when: (r) => r.y > OWL.railY - 0.2 && r.grounded, text: "On the Night Owl's rail: a path in the sky, and officers never look up. When a car swings by underneath, Grab to snatch the rider's snack." },
  { id: "owlride", when: (r) => r.grounded && Math.abs(r.y - OWL.seatY) < 0.05 && [0, 1, 2].some((k) => { const c = owlCar(state.w.movers, k); return near2(r, c.x, c.z, 0.8); }), text: "Riding the Night Owl! Stay aboard for a whole lap. Jumping off up here is a long way down." },
  { id: "festival", when: (r) => near2(r, 0, 36.5, 5), text: "Festival Green! A piñata, the dunk tank (Officer Dale's on it from noon to 2:30), a cotton-candy machine and the fireworks rack." },
  { id: "pinata", when: (r) => near2(r, FEST.pinata.x, FEST.pinata.z, 2.2) && state.w.fest.pinata >= 0, text: "The piñata. Too high for one raccoon: stack up under it and the top one whacks it." },
  { id: "dunktank", when: (r) => near2(r, FEST.target.x, FEST.target.z + 2, 2.5), text: "The dunk tank. There's a bucket of softballs: hit the red target and whoever's on the plank goes SPLASH." },
  { id: "cottoncart", when: (r) => near2(r, FEST.crank.x, FEST.crank.z, 1.8), text: "A cotton-candy machine with a big crank. It runs off the park's power…" },
  { id: "fwrack", when: (r) => near2(r, FEST.fuse.x, FEST.fuse.z, 2), text: "The fireworks rack, set for 9 pm. There's a fuse right here…" },
  { id: "office", when: (r) => inOffice(r) && state.w.att.cage === 0, text: "Shut in with Mr. Pembrook's portrait! There's a latch on this side of the cage: Grab by the door and you're out." },
  { id: "backdoor", when: (r) => near2(r, BACKLOT.door[0], BACKLOT.door[1], 3), text: "STAFF ONLY. The door opens for Mr. Pembrook… or someone who looks like him (coat + top hat)." },
];
/** The next thing to try for a prank, from what's happening right now (shown under it on the notepad). */
function nextStep(id: PrankId): string {
  const w = state.w, rs = state.raccoons, o = w.owner, st = w.stack;
  const holding = (k: string) => rs.some((r) => r.holding === k);
  const price = st?.coat && rs[st.top].holding === "hat" ? state.t.ticket_price_gentleman : state.t.ticket_price;
  switch (id) {
    case "snack": return "Chitter near a guest with food. It flies: catch it, or grab it off the ground.";
    case "wish": return st ? "Under the top basin? The top raccoon grabs the coins." : "Climb into the fountain together, then Stack. The top one can reach the top basin.";
    case "hat":
      if (holding("hat")) return "Got it! Drop the hat on the merry-go-round's spinning platform.";
      if (w.items.some((it) => it.kind === "hat")) return "His hat's loose! Grab it before he does.";
      if (o.mode === "lured") return "He's glaring at the spot. Get above him (lamp post, then jump to the carousel roof) and walk off the edge onto him!";
      return "Chitter near Mr. Pembrook and he marches over to the noise. Tip: chitter from up on the carousel roof (climb the lamp post, then jump).";
    case "lost": return "The trench coat hangs on the ticket booth's back door, on Barb's beat. Barb can't resist a corn dog: drop one where she'll see it.";
    case "ticket":
      if (!st?.coat) return holding("coat") ? "Stack with your partner while holding the coat to wear it." : "Get the coat back on: grab it, then Stack.";
      if (w.coins < price) return `Tickets cost ${price} coins (you have ${w.coins}). In the coat, sell snacks to guests with empty hands.` + (holding("hat") ? "" : " Wearing Pembrook's hat gets a gentleman's discount.");
      return `Walk the coat to the TICKETS window (front of the booth) and Buy: ${price} coins.`;
    case "ride": return "Walk the coat to the ride operator at the coaster entrance. Don't misbehave where Barb can see!";
  }
  return "";
}
function hud() {
  const hr = frozenHour ?? hourOf(state);
  // The next scheduled event rides along in the clock chip (once the park has any).
  const ne = EVENTS.length && state.phase === "playing" ? nextEvent(state) : null;
  const c = `${timeIcon[timeNameOf(hr)]} ${clockText(hr)}` + (ne ? (ne.phase === "on" ? ` · ${ne.e.name} now!` : ` · ${ne.e.name} ${clockText(ne.at)}`) : "");
  if (c !== clockShown) { $("clock").textContent = c; clockShown = c; }
  const next = PRANKS.find((p) => !prankDone(p.id))?.id;
  const step = next ? nextStep(next) : "";
  const sideDone = SIDE.filter((p) => prankDone(p.id)).length;
  const meR = state.raccoons[active];
  const nearest = SIDE.filter((p) => !prankDone(p.id)).sort((a, b) => Math.hypot(a.at.x - meR.x, a.at.z - meR.z) - Math.hypot(b.at.x - meR.x, b.at.z - meR.z))[0];
  const inBacklot = Math.hypot(meR.x - 32, meR.z + 10) < 14;
  const open = performance.now() < noteOpenUntil;
  if (next !== noteGoal) { if (noteGoal) { $("notepad").classList.remove("pop"); void $("notepad").offsetWidth; $("notepad").classList.add("pop"); } noteGoal = next ?? ""; }
  $("notepad").classList.toggle("pill", !open);
  const html = !open
    ? `📋 ${PRANKS.find((p) => p.id === next)?.label ?? "All done!"}${sideDone ? ` · ${sideDone}/${SIDE.length} side` : ""}`
    : notePage === "pranks"
    ? PRANKS.map((p) => (prankDone(p.id) ? `<div><s>${p.label}</s></div>` : p.id === next ? `<div class="next">${p.label}</div><div class="step">${step}</div>` : `<div>${p.label}</div>`)).join("")
      + `<div class="tab">Side jobs ${sideDone}/${SIDE.length} ▸</div>`
    : SIDE.map((p) => (prankDone(p.id) ? `<div><s>${p.label}</s></div>` : p === nearest ? `<div class="next">${p.label}</div><div class="step">${p.hint}${["brake", "jackpot", "cameras", "door", "bucket", "blackout"].includes(p.id) && !inBacklot ? " " + BACKLOT_HINT : ""}${p.id === "busy" ? ` Busy right now: ${state.w.crew.filter(isBusy).map((c) => CREW[c.id].name).join(", ") || "nobody"}.` : ""}</div>` : `<div>${p.label}</div>`)).join("")
      + `<div class="tab">◂ Pranks</div>`;
  if (html !== noteHtml) { $("note-text").innerHTML = html; noteHtml = html; }
  if (state.w.coins !== coinsShown) {
    $("coins").textContent = `🪙 ${state.w.coins}` + (state.w.ticket ? " 🎟️" : "");
    if (coinsShown >= 0) { $("coins").classList.add("pop"); setTimeout(() => $("coins").classList.remove("pop"), 180); }
    coinsShown = state.w.coins;
  }
  // The Grab button says what it will do (for the top raccoon when you drive a stack).
  const me = state.raccoons[hands()];
  const st = state.w.stack;
  const atWindow = Math.hypot(me.x - TICKET_WINDOW.x, me.z - TICKET_WINDOW.z) <= state.t.window_reach;
  const inCoatTop = disguised(state.w, me.id) && st?.top === me.id;
  const buyer = inCoatTop && me.holding && me.holding !== "hat" && me.holding !== "coat" && state.w.guests.some((gu) => !gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) <= 1.4);
  const extra = grabLabel(state.w, me, state.t);
  const g = atWindow && inCoatTop && !state.w.ticket ? "Buy" : buyer ? "Sell" : extra ?? (me.holding === "ring" || (me.holding && me.holding !== "coat" && festAim(me, me.facing, state.t)) ? "Throw" : me.holding ? "Drop" : "Grab");
  if (g !== grabShown) { $("btn-grab").textContent = g; grabShown = g; }
  // So does the Mischief button, with a little hop whenever it changes.
  const mw = mischiefLabel(state.w, me, state.t) ?? "Chitter";
  if (mw !== mischiefShown) { const el = $("btn-chitter"); el.textContent = mw; el.classList.toggle("on", mw !== "Chitter"); if (mischiefShown) { el.classList.remove("hop"); void el.offsetWidth; el.classList.add("hop"); } mischiefShown = mw; }
  // Dim Grab when there is nothing within reach to grab.
  const top = st?.top === me.id;
  const canGrab = !!me.holding || !!extra || atWindow || (top && Math.hypot(me.x - FOUNTAIN.x, me.z - FOUNTAIN.z) <= FOUNTAIN.reach && !prankDone("wish"))
    || state.w.items.some((it) => Math.hypot(it.x - me.x, it.z - me.z) < state.t.grab_reach + 0.3 && it.y - me.y < (top ? 2.2 : 1.2) && it.y - me.y > -1)
    || state.w.guests.some((gu) => gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) < state.t.grab_reach + 0.4);
  const legs = st?.bottom === active; // the bottom of a stack only walks
  $("btn-grab").classList.toggle("dim", !canGrab || legs);
  $("btn-chitter").classList.toggle("dim", legs);
  $("btn-jump").classList.toggle("dim", legs);
  // The Stack button shows when your partner is close enough to climb on, or to hop off.
  const mine = state.raccoons[active], other = state.raccoons[active === 0 ? 1 : 0];
  const ready = (q: typeof mine) => !q.caught && q.stun <= 0 && !q.climb && q.grounded; // same test as the sim's tryStack
  const canStack = !st && ready(mine) && ready(other) && Math.hypot(mine.x - other.x, mine.z - other.z) <= state.t.stack_range && Math.abs(mine.y - other.y) <= 0.35;
  const label = st ? (st.bottom === active ? "Unstack" : "Hop off") : canStack ? "Stack" : "";
  if (label !== stackShown) { $("btn-stack").textContent = label; $("btn-stack").classList.toggle("hidden", !label); stackShown = label; }
  // Nudges.
  for (const h of PLACE_HINTS) {
    if (hinted.has(h.id) || !h.when(mine)) continue;
    hinted.add(h.id); toast(h.text, 4600); break;
  }
  for (const h of HINTS) {
    if (hinted.has(h.id) || prankDone(h.id)) continue;
    const p = h.near();
    if (Math.hypot(mine.x - p.x, mine.z - p.z) < h.r) { hinted.add(h.id); toast(h.text(), 4200); break; }
  }
  document.body.classList.toggle("riding", state.w.finale >= 0);
  if (state.phase === "done") showResults();
}

let mischiefShown = "";
let resultsShown = false, debugUsed = false; // shortcut runs (tests, completeGoal) don't set a best time
function showResults() {
  if (resultsShown) return;
  resultsShown = true;
  const secs = Math.round(state.w.finale / state.t.ticksPerSecond);
  const fmt = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  let best = Number(localStorage.getItem("rcr-best") ?? 0);
  const record = !debugUsed && !testMode && (!best || secs < best);
  if (record) { best = secs; try { localStorage.setItem("rcr-best", String(secs)); } catch { /* private mode */ } }
  const done = PRANKS.filter((p) => prankDone(p.id)).length;
  const ev = state.w.ev, sideDone = SIDE.filter((p) => prankDone(p.id)).length;
  // Awards: the funniest things that happened this round (up to three).
  const awards: [boolean, string][] = [
    [ev.caught === 0, "👻 <b>Ghost</b>: never bagged once"],
    [ev.ratPanics > 0, "🐀 <b>Pied Piper</b>: closed the food court with rats"],
    [(ev.bearOut ?? 0) > 0, "🐻 <b>Bear necessities</b>: let Bruno loose in the park"],
    [(ev.herds ?? 0) > 0, "🐧 <b>Pied Penguin</b>: led a penguin parade"],
    [(ev.dunks ?? 0) > 1, "💦 <b>Splash zone</b>: dunked Dale more than once"],
    [state.w.pranks.fireworks >= 0, "🎆 <b>Early show</b>: set the fireworks off yourself"],
    [ev.snatches >= 2, `🦉 <b>Night Owl</b>: snatched ${ev.snatches} snacks from riders`],
    [ev.breakers > 0, "⚡ <b>Lights Out</b>: blacked out the whole park"],
    [ev.slips >= 3, `🍦 <b>Slippery Customers</b>: ${ev.slips} people slipped and fell`],
    [ev.zaps >= 3, `🔌 <b>Live Wire</b>: zapped ${ev.zaps} times`],
    [ev.doorOpens > 0, "🎩 <b>The Gentleman</b>: waved through the staff door as Mr. Pembrook"],
    [ev.sales >= 2, `🌭 <b>Businessman</b>: sold ${ev.sales} stolen snacks`],
    [ev.caught >= 5, `🚐 <b>Frequent Flyer</b>: rode the animal-control van ${ev.caught} times`],
    [sideDone >= 8, `🏆 <b>Overachiever</b>: ${sideDone} side jobs`],
  ];
  const won = awards.filter(([ok]) => ok).slice(0, 3).map(([, t]) => t);
  $("res-text").innerHTML = `Two raccoons in a trench coat rode The Raccoonator, and Officer Barb is still scratching her head.<br>`
    + `Time: <b>${fmt(secs)}</b>${record ? " (best yet!)" : ` · Best: ${fmt(best)}`}<br>Pranks: ${done} of ${PRANKS.length} · Side jobs: ${sideDone} of ${SIDE.length} · Coins left: ${state.w.coins}<br>`
    + `Bagged: ${ev.caught} · Officers tripped: ${state.w.guards.length ? ev.slips : 0} · Guests startled: ${ev.startles}`
    + (won.length ? `<br><br>${won.join("<br>")}` : "");
  $("results").classList.remove("hidden");
  coinsSound();
}
$("res-again").addEventListener("click", () => {
  const u = new URL(location.href);
  for (const k of ["seed", "room", "autostart"]) u.searchParams.delete(k);
  location.href = u.toString();
});

let toastTimer = 0;
function toast(text: string, ms = 2600) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add("hidden"), ms);
}

// Sounds and messages come from diffing counters in state, never from the sim itself.
const seen = state.raccoons.map((r) => ({ jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught }));
const seenEv = { ...state.w.ev };
let binsSeen = 3, nextStroke = 0, nextPop = 0, nextCrunch = 0, bunchSeen = -1;
let noteSeen = 0;
const celebrated = new Set<string>(Object.entries(state.w.pranks).filter(([, v]) => v >= 0).map(([k]) => k));
let celTimer = 0;
const propNews = watchProps(), misSeen = [-1e9, -1e9];
/** Each kind of thing has a sound of its own, quieter from further off. */
function mischiefSounds() {
  const me = state.raccoons[active], near = (p: { x: number; z: number }) => Math.max(0, 1 - Math.hypot(p.x - me.x, p.z - me.z) / 22);
  let n = 0;
  for (const { p, what } of propNews(state)) { const k = near(p); if (k <= 0 || ++n > 5) continue; if (p.kind === "fart") fartSound(k); else if (what === "start") PROP_SOUNDS[p.kind]?.(k); else if (what === "knock") knockSound(k); else tumble(p.kind, k); }
  state.raccoons.forEach((r, i) => { if (r.misT > misSeen[i] && state.tick - r.misT < 30) { if (r.misK === "squirt") squirtSound(near(r)); else useSound(r.misK, near(r)); } misSeen[i] = r.misT; });
  if (state.w.ev.hits > seenEv.hits) bonkSound(1);
}
function sounds() {
  mischiefSounds();
  state.raccoons.forEach((r, i) => {
    const p = seen[i];
    if (r.jumps > p.jumps) blip(520, 70);
    if (r.climbs > p.climbs) scrabble();
    if (r.chitters > p.chitters) chitterSound(i === 0 ? 1 : 0.85);
    if (r.caught && !p.caught) toast(i === active || !session.friendHere ? "Bagged! The animal-control van is coming. (Partner: chitter at the officer to free you!)" : "Your partner's been bagged! Chitter at the officer to free them!", 3200);
    Object.assign(p, { jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught });
  });
  const ev = state.w.ev; // read fresh: on the guest phone the whole world is replaced by snapshots
  if (ev.startles > seenEv.startles) yelp();
  if (ev.flings > seenEv.flings) whoosh();
  if (ev.catches > seenEv.catches || ev.snags > seenEv.snags) gulp();
  const label = (id: string) => PRANKS.find((p) => p.id === id)?.label ?? id;
  const T = state.t;
  const paid: Record<string, number> = { snack: T.snack_coins, wish: T.wish_coins, hat: T.hat_coins, duck: T.duck_coins, rings: T.rings_coins, striker: T.striker_coins, moles: T.moles_coins,
    brake: T.brake_coins, jackpot: T.jackpot_coins, cameras: T.cameras_coins, door: T.cash_coins, seesaw: T.seesaw_coins, bucket: T.jar_coins, blackout: T.blackout_coins, stuck: T.stuck_coins, hangry: T.hangry_coins, sewer: T.sewer_coins, snatch: T.snatch_coins, skydrop: T.skydrop_coins, joyride: T.joyride_coins, monkeys: T.monkey_coins, penguins: T.penguin_coins, bear: T.bear_coins, tagged: T.tagged_coins, pinata: T.pinata_coins, dunk: T.dunk_coins, cotton: T.cotton_coins, fireworks: T.fireworks_coins, foam: T.foam_job_coins, popcorn: T.popcorn_job_coins, busy: T.busy_job_coins };
  const label2 = (id: string) => SIDE.find((p) => p.id === id)?.label ?? label(id);
  // A finished prank or side job: a stamp across the screen, a fanfare (and confetti from the renderer).
  const fresh = (Object.keys(state.w.pranks) as PrankId[]).filter((id) => state.w.pranks[id] >= 0 && !celebrated.has(id));
  if (fresh.length) {
    for (const id of fresh) celebrated.add(id);
    if (state.phase === "playing" && state.w.finale < 0) {
      const id = fresh[fresh.length - 1], c = paid[id] ?? 0;
      $("cel-title").textContent = `${label2(id).toUpperCase()}!`;
      $("cel-sub").textContent = c ? `+${c} coins` : SIDE.some((p) => p.id === id) ? "Side job done" : "Prank done";
      $("celebrate").classList.add("show"); clearTimeout(celTimer); celTimer = window.setTimeout(() => $("celebrate").classList.remove("show"), 2100);
      fanfare();
    }
  }
  if (ev.coinPops > seenEv.coinPops && !fresh.length) coinsSound();
  else if (state.w.note.until > state.tick && state.w.note.until !== noteSeen) toast(state.w.note.text, 3000);
  noteSeen = state.w.note.until;
  if (ev.change > seenEv.change) coinsSound();
  if (ev.bells > seenEv.bells) { blip(1320, 120); blip(1760, 200); }
  if (ev.launches > seenEv.launches || ev.throws > seenEv.throws || ev.jackpots > seenEv.jackpots) whoosh();
  if (ev.bonks > seenEv.bonks) { bump(); yelp(); }
  if (ev.whacks > seenEv.whacks || ev.squeaks > seenEv.squeaks) blip(880, 60);
  if (ev.levers > seenEv.levers || ev.monitors > seenEv.monitors) bump();
  if (ev.manholes > seenEv.manholes) blip(220, 120);
  if (ev.alarms > seenEv.alarms) whistle();
  if (ev.doorOpens > seenEv.doorOpens) { hmm(); toast("\"Evening, Mr. Pembrook! Go right in.\"", 2600); }
  if ((ev.tips ?? 0) > (seenEv.tips ?? 0)) binCrash();
  if ((ev.squirts ?? 0) > (seenEv.squirts ?? 0)) splurt();
  if ((ev.plugs ?? 0) > (seenEv.plugs ?? 0)) glug();
  if ((ev.soaps ?? 0) > (seenEv.soaps ?? 0)) soapSqueak();
  if ((ev.foams ?? 0) > (seenEv.foams ?? 0)) fizz();
  if ((ev.unplugs ?? 0) > (seenEv.unplugs ?? 0)) popOutSound();
  if ((ev.repowered ?? 0) > (seenEv.repowered ?? 0)) powerUp();
  if ((ev.toolsTaken ?? 0) > (seenEv.toolsTaken ?? 0)) { yelp(); if (state.raccoons.some((r) => r.holding === "toolbox")) toast("Got the mechanic's toolbox! No tools, no repairs. Keep moving.", 2800); }
  if ((ev.balloons ?? 0) > (seenEv.balloons ?? 0)) balloonsAway();
  if ((ev.snagged ?? 0) > (seenEv.snagged ?? 0)) screech();
  { // balloons popping under the pole
    const b = messOf(state.w, "balloons"), n = b && tangled(state.w, state.t) ? Math.ceil(messAmount(b, state.t) * state.t.balloon_count - 1e-9) : -1, me = state.raccoons[active];
    if (n >= 0 && n < bunchSeen) popBalloon(Math.max(0.1, 1 - Math.hypot(me.x - OWL.along(60).x, me.z - OWL.along(60).z) / 25)); bunchSeen = n;
  }
  if ((ev.avalanches ?? 0) > (seenEv.avalanches ?? 0)) kaboom();
  { // The popcorn cart rumbling away, and boots crunching through what comes out of it.
    const me = state.raccoons[active], now = performance.now(), P = state.w.popper, m = messOf(state.w, "popcorn"), d = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z);
    if (P.heat >= 0 && d(POPCART) < 14 && now > nextPop && state.phase === "playing") { popOne(); nextPop = now + (P.lid >= 0 ? 260 - Math.min(190, P.t) : 420); }
    const g = m && state.w.guards.find((q) => ["patrol", "investigate", "chase", "return"].includes(q.mode) && Math.hypot(q.x - m.x, q.z - m.z) < messReach(m, state.t) && d(q) < 12);
    if (g && now > nextCrunch && state.phase === "playing") { crunch(1 - d(g) / 13); nextCrunch = now + 330; }
  }
  { // Whichever janitor is working nearest, if you're close enough to hear them, and each bin being stood back up.
    const up = binsUp(state.w, state.t), me = state.raccoons[active], now = performance.now(), d = (c: { x: number; z: number }) => Math.hypot(c.x - me.x, c.z - me.z);
    if (up > binsSeen) binUp();
    binsSeen = up;
    const c = state.w.crew.filter((q) => q.mode === "work").sort((a, b) => d(a) - d(b))[0];
    if (c && d(c) < 14 && now > nextStroke && state.phase === "playing") { (c.id === MO ? mopSound : c.id === GUS || c.id === INES ? clank : broomSound)(1 - d(c) / 15); nextStroke = now + 600; } // (as fast as the strokes in people-view)
  }
  if (ev.splashes > seenEv.splashes) { yelp(); toast("Splash! Raccoons don't swim in this park. Use the bridge.", 2200); }
  if (ev.bursts > seenEv.bursts) bump();
  if (ev.breakers > seenEv.breakers) { bump(); whoosh(); }
  if (ev.zaps > seenEv.zaps) { yelp(); bump(); }
  if ((ev.snatches ?? 0) > (seenEv.snatches ?? 0)) { gulp(); yelp(); }
  if ((ev.skydrops ?? 0) > (seenEv.skydrops ?? 0)) whoosh();
  if ((ev.peels ?? 0) > (seenEv.peels ?? 0)) { shriek(); whoosh(); }
  if ((ev.bearOut ?? 0) > (seenEv.bearOut ?? 0)) growl();
  if ((ev.dunks ?? 0) > (seenEv.dunks ?? 0)) splash();
  if ((ev.fireworks ?? 0) > (seenEv.fireworks ?? 0)) fireworksSound();
  if ((ev.cotton ?? 0) > (seenEv.cotton ?? 0)) { thwack(2.5); thwack(3); }
  if ((ev.whacks ?? 0) > (seenEv.whacks ?? 0)) thwack(state.w.fest?.pinata === -1 ? 0.7 : 1);
  if ((ev.bearSnacks ?? 0) > (seenEv.bearSnacks ?? 0)) { gulp(); growl(); }
  { // Penguins honk now and then while they're out and about.
    const out = state.w.zoo?.penguins.filter((p) => p.mode !== "home").length ?? 0;
    if (out && state.tick % 47 === 0) honk(0.9 + (state.tick % 3) * 0.1);
  }
  if (ev.unlocks > seenEv.unlocks) { blip(660, 80); blip(990, 140); }
  if (ev.ratPanics > seenEv.ratPanics) { yelp(); whistle(); }
  if (ev.stacks > seenEv.stacks) {
    scrabble();
    const solo = !session.friendHere, onTop = state.w.stack?.top === active;
    const how = solo ? (onTop ? " You're the hands: Grab, Chitter, Throw. Swap 🦝 to the bottom one to walk." : " You're the legs: you walk. Swap 🦝 to the top one to grab or chitter.") : "";
    toast((state.w.stack?.coat ? "Two raccoons in a trench coat. Totally a human." : "Stacked!") + how, solo ? 4200 : 2600);
  }
  if (ev.unstacks > seenEv.unstacks) blip(330, 80);
  if (ev.topples > seenEv.topples) { bump(); if (ev.blown === seenEv.blown) toast(state.w.items.some((it) => it.kind === "coat" && it.flying) ? "The stack toppled! The coat fell off." : "The stack toppled!", 2200); }
  if (ev.blown > seenEv.blown) { whistle(); toast("Disguise blown! Barb saw that.", 2400); }
  if (ev.hats > seenEv.hats) { yelp(); if (state.raccoons.some((r) => r.holding === "hat")) toast("Got the hat! Now drop it on the merry-go-round.", 3200); }
  if (ev.hatBack > seenEv.hatBack) { hmm(); toast("Mr. Pembrook got his hat back.", 2200); }
  if (ev.lured > seenEv.lured) hmm();
  if (ev.refused > seenEv.refused) yelp();
  if (ev.slips > seenEv.slips) { // (only worth a word if it's near, and nothing else is being said)
    const me = state.raccoons[active], near = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z) < 18, quiet = $("toast").classList.contains("hidden") && state.w.note.until <= state.tick;
    const officer = state.w.guards.some((g) => g.mode === "slip" && near(g)), someone = officer || state.w.guests.some((g) => g.startled > 0 && near(g)) || state.w.crew.some((c) => c.mode === "slip" && near(c)) || (state.w.owner.mode === "shocked" && near(state.w.owner));
    if (someone) { bump(); yelp(); if (quiet) toast(officer ? "Splat! An officer goes down." : "Splat! Someone slipped.", 2200); }
  }
  if (ev.barbSnacks > seenEv.barbSnacks) { gulp(); toast("Officer Barb can't resist a corn dog. She's busy for a bit!", 3000); }
  if (ev.sales > seenEv.sales) { coinsSound(); toast(`Sold! +${state.t.sell_coins} coins`, 1800); }
  if (ev.buys > seenEv.buys) { coinsSound(); toast("A ticket, please ✓  Now to the coaster!", 3000); }
  if (ev.boards > seenEv.boards) { whistle(); toast("All aboard! Front row. 🎢", 3000); }
  if (ev.snags > seenEv.snags && state.w.pranks.lost >= 0 && state.raccoons.some((r) => r.holding === "coat") && !hinted.has("coat-held")) {
    hinted.add("coat-held"); toast("Lost property ✓  Stack up while holding the coat to wear it.", 3600);
  }
  if (ev.notices > seenEv.notices) { whistle(); toast(`${state.w.guards.find((g) => g.mode === "chase")?.id === 1 ? "Officer Dale" : "Officer Barb"} spotted you. Run!`, 2000); }
  if (ev.heard > seenEv.heard) hmm();
  if (ev.caught > seenEv.caught) caughtSound();
  if (ev.released > seenEv.released) bump();
  Object.assign(seenEv, ev);
}

let noteOpen = false; // solo play pauses while a playtest note is being written
const feedback = setupFeedback({
  state: () => state, active: () => active, role: () => session.role, room: () => session.room, build: __BUILD__,
  style: styleId, hour: () => frozenHour ?? hourOf(state), fps: () => fpsAvg, drawCalls: () => renderer.info().calls, quality: () => quality,
  onOpen: () => { input.pause(true); noteOpen = true; }, onClose: () => { input.pause(false); noteOpen = false; },
});
void feedback;

installDebug(() => state, {
  start, queue: (c) => queue.push(c), redraw: () => { renderer.render(state, active); hud(); },
  getActive: () => active, swap, cam,
  drive: (fn: ((s: typeof state) => Command[]) | null) => { autopilot = fn; },
  renderInfo: () => ({ ...renderer.info(), top: renderer.breakdown() }),
  net: () => ({ role: session.role, room: session.room, status: session.status }),
  setHour: (h: number | null) => { frozenHour = h; },
  goals: {
    list: () => [...SIDE, ...PRANKS].map((p) => ({ id: p.id, label: p.label, done: prankDone(p.id) })),
    complete(id: string): boolean {
      // Each prank played through the real sim rules (teleports only to skip the walking).
      const t = state.t, A = active, B: Who = active === 0 ? 1 : 0;
      const put = (who: Who, x: number, z: number, y = 0) => Object.assign(state.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, caught: false, stun: 0, ride: null, sewer: null, launched: false });
      // (keep the officers from interrupting the shortcut, all the way through; getting caught is the point of "tagged")
      const calm = () => { if (id !== "tagged") for (const g of state.w.guards) g.grace = [600, 600]; };
      const go = (cmds: Command[], n = 1) => { for (let i = 0; i < n; i++) { calm(); step(state, i ? [] : cmds); } };
      const unstackFirst = () => { if (state.w.stack) go([{ type: "stack", who: state.w.stack.top as Who }], 40); };
      debugUsed = true;
      const grace0 = state.w.guards.map((g) => [...g.grace] as [number, number]);
      for (const g of state.w.guards) g.grace = [600, 600];
      try { return run(); } finally { state.w.guards.forEach((g, i) => { g.grace = grace0[i]; }); }
      function run(this: void): boolean {
      if (id === "snack") {
        const calm = (g: (typeof state.w.guests)[number]) => g.startled === 0 && Math.hypot(g.x - TILL.x, g.z - TILL.z) > 3 && !MANHOLES.some((m) => Math.hypot(g.x - m.x, g.z - m.z) < 2) && !state.w.items.some((it) => Math.hypot(g.x - it.x, g.z - it.z) < 2);
        unstackFirst();
        // (After a rat panic, or with the crowd somewhere else, there may be nobody about just now: wait on the entry plaza for somebody.)
        for (let k = 0; k < 40 && !prankDone("snack"); k++) {
          const gu = state.w.guests.find((g) => g.food && calm(g)) ?? state.w.guests.find(calm) ?? state.w.guests.find((g) => g.startled === 0);
          state.raccoons[A].holding = null;
          if (!gu) { put(A, 0, 20); go([], t.ticksPerSecond); continue; }
          if (!gu.food) { gu.food = "corndog"; gu.bites = 1e4; } // (nobody's eating: someone buys a corn dog)
          put(A, gu.x - Math.sin(gu.facing) * 0.6, gu.z - Math.cos(gu.facing) * 0.6);
          go([{ type: "grab", who: A }]); if (!prankDone("snack")) go([], 30);
        }
      } else if (id === "wish") {
        unstackFirst();
        put(A, FOUNTAIN.x + 1.3, FOUNTAIN.z + 0.4, 0.6); put(B, FOUNTAIN.x + 1.4, FOUNTAIN.z - 0.3, 0.6);
        go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]);
        go([{ type: "stack", who: A }], 40);
      } else if (id === "hat") {
        unstackFirst();
        const o = state.w.owner;
        state.raccoons[A].holding = null;
        put(A, o.x, o.z, 2.4); Object.assign(state.raccoons[A], { grounded: false, vy: -1 });
        go([], 2);
        if (state.raccoons[A].holding !== "hat") return false;
        put(A, CAROUSEL.x + 2, CAROUSEL.z, CAROUSEL.y);
        go([{ type: "grab", who: A, drop: true }], 5);
      } else if (id === "lost") {
        unstackFirst();
        state.raccoons[A].holding = null;
        put(A, COAT_HOOK.x, COAT_HOOK.z - 0.45);
        go([{ type: "grab", who: A }]);
      } else if (id === "ticket" || id === "ride") {
        if (!prankDone("lost")) (window.__game.completeGoal as (g: string) => boolean)("lost");
        if (state.w.coins < t.ticket_price && !state.w.ticket) { if (!prankDone("snack")) (window.__game.completeGoal as (g: string) => boolean)("snack"); if (!prankDone("wish")) (window.__game.completeGoal as (g: string) => boolean)("wish"); }
        if (!state.w.stack?.coat) {
          unstackFirst();
          const coat = state.w.items.find((it) => it.kind === "coat");
          if (coat && state.raccoons[A].holding !== "coat") { state.raccoons[A].holding = null; put(A, coat.x, coat.z, coat.y > 0.5 ? 0 : coat.y); go([{ type: "grab", who: A }]); }
          put(B, state.raccoons[A].x + 0.5, state.raccoons[A].z, state.raccoons[A].y);
          go([{ type: "stack", who: B }]);
        }
        const st = state.w.stack;
        if (!st?.coat) return false;
        if (id === "ticket") { put(st.bottom as Who, TICKET_WINDOW.x, TICKET_WINDOW.z + 0.4); go([], 1); go([{ type: "grab", who: st.top as Who }]); }
        else {
          if (!state.w.ticket) { (window.__game.completeGoal as (g: string) => boolean)("ticket"); }
          const s2 = state.w.stack!;
          put(s2.bottom as Who, OPERATOR.x, OPERATOR.z + 1.4); go([], 3);
        }
      } else if (SIDE.some((p) => p.id === id)) {
        unstackFirst();
        for (const r of state.raccoons) { r.holding = null; r.ride = null; r.sewer = null; }
        const tps = t.ticksPerSecond, a = state.w.att;
        const fallOnto = (who: Who, x: number, z: number, y: number) => { put(who, x, z, y); Object.assign(state.raccoons[who], { grounded: false, vy: -1 }); for (let i = 0; i < 90 && !state.raccoons[who].grounded; i++) go([]); };
        if (id === "blackout") {
          put(A, BREAKER.x + BREAKER.nx * 0.5, BREAKER.z + BREAKER.nz * 0.5); put(B, BREAKER.x + BREAKER.nx * 0.9, BREAKER.z + BREAKER.nz * 0.9);
          go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); go([{ type: "stack", who: A }], 40);
          if (!state.w.att.lights) { put(A, BREAKER.x + BREAKER.nx * 0.5, BREAKER.z + BREAKER.nz * 0.5); put(B, BREAKER.x + BREAKER.nx * 0.9, BREAKER.z + BREAKER.nz * 0.9); go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); go([{ type: "stack", who: A }], 40); } // power back on afterwards
        } else if (id === "hangry") {
          skipTo(state, 12);
          for (let i = 0; i < 40 && state.w.att.stock !== 0; i++) { put(A, STOCK.x, STOCK.z); state.raccoons[A].holding = null; go([{ type: "grab", who: A }]); }
          state.raccoons[A].holding = null; put(A, 30, 25);
          for (let i = 0; i < (t.hangry_time + 5) * tps && state.w.pranks.hangry < 0; i++) go([]);
        } else if (id === "stuck") {
          if (state.w.att.ridePower.ferris) { put(A, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z); go([{ type: "grab", who: A }]); }
          put(A, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z); go([{ type: "grab", who: A }]); put(A, 30, 25); // power back on afterwards
        } else if (id === "sewer") {
          const dale = state.w.guards[1];
          if (!state.w.att.keysDropped) { state.w.items.push({ id: state.w.nextId++, kind: "icecream", x: dale.x, y: 0, z: dale.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 }); go([], 100); }
          const keys = state.w.items.find((it) => it.kind === "keys");
          if (keys) { put(A, keys.x, keys.z, keys.y); go([{ type: "grab", who: A }]); }
          if (state.raccoons[A].holding !== "keys") return false;
          const mh = MANHOLES[2]; put(A, mh.x, mh.z + 0.3); go([{ type: "grab", who: A }]);
        } else if (id === "rats") {
          if (!state.w.att.sewerOpen) (window.__game.completeGoal as (g: string) => boolean)("sewer");
          for (let k = 0; k < 3; k++) state.w.items.push({ id: state.w.nextId++, kind: "corndog", x: BINS.x + (k - 1) * 0.4, y: 0, z: BINS.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 });
          go([], 3);
          put(A, TILL.x, TILL.z + 0.3); go([{ type: "grab", who: A }]);
          for (const r of state.raccoons) r.holding = null;
        } else if (id === "snatch" || id === "skydrop") {
          const railNear = (x: number, z: number) => { let best = OWL.along(0), bd = 1e9; for (let k = 0; k < OWL.len; k += 0.25) { const p = OWL.along(k); const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };
          const p = railNear(BINS.x, BINS.z);
          put(A, p.x, p.z, OWL.railY);
          if (id === "snatch") for (let i = 0; i < 40 * tps && !prankDone("snatch"); i++) go(grabLabel(state.w, state.raccoons[A], t) === "Snatch snack" ? [{ type: "grab", who: A }] : []);
          else {
            state.raccoons[A].holding = "corndog"; state.raccoons[A].facing = Math.atan2(BINS.x - p.x, BINS.z - p.z);
            go([{ type: "grab", who: A }], Math.round(2 * tps));
          }
        } else if (id === "joyride") {
          for (let i = 0; i < 40 * tps && state.w.movers[OWL_MOVER].wait <= 0; i++) go([]);
          const c = owlCar(state.w.movers, 0);
          put(A, c.x, c.z, c.y);
          for (let i = 0; i < 40 * tps && !prankDone("joyride"); i++) go([]);
          go([{ type: "jump", who: A }], Math.round(3 * tps));
        } else if (id === "monkeys") {
          put(A, ZOO.monkeys.x, ZOO.monkeys.frontZ + 2.5);
          go([{ type: "chitter", who: A }], Math.round(2 * tps));
        } else if (id === "tagged") {
          put(A, ZOO.vetCart.x, ZOO.vetCart.z + 0.9); go([{ type: "grab", who: A }]);
          const g = state.w.guards[0], r = state.raccoons[A];
          Object.assign(g, { x: r.x + 0.5, z: r.z, mode: "chase", target: A, timer: 0, grace: [0, 0], lost: 0, path: [], navTick: 0 });
          for (let i = 0; i < 30 * tps && !prankDone("tagged"); i++) go([]);
          go([], Math.round(2 * tps));
        } else if (id === "penguins") {
          skipTo(state, t.feeding_hour_1 - 0.02); go([], Math.round(2 * tps));
          put(A, ZOO.poolGate.x + 0.7, ZOO.poolGate.z); go([{ type: "grab", who: A }]);
          const fish = state.w.items.find((it) => it.kind === "fish");
          if (fish) { put(A, fish.x, fish.z + 0.3); go([{ type: "grab", who: A }]); }
          const r = state.raccoons[A];
          for (const p of [...route(r.x, r.z, 2, 9.5).map((i) => WAYPOINTS[i]), { x: 2, z: 9.5 }])
            for (let i = 0; i < 40 * tps && Math.hypot(r.x - p.x, r.z - p.z) > 0.35 && !prankDone("penguins"); i++) { const d = Math.hypot(p.x - r.x, p.z - r.z); go([{ type: "move", who: A, dx: (p.x - r.x) / d, dz: (p.z - r.z) / d, sprint: false }]); }
          go([{ type: "grab", who: A, drop: true } as Command], 30);
        } else if (id === "pinata") {
          put(A, FEST.pinata.x + 0.4, FEST.pinata.z); put(B, FEST.pinata.x + 0.4, FEST.pinata.z);
          go([{ type: "stack", who: A }]);
          for (let k = 0; k < t.pinata_whacks + 1 && !prankDone("pinata"); k++) go([{ type: "grab", who: A }], 10);
          unstackFirst();
        } else if (id === "dunk") {
          // (Dale may be off breaking up a brawl over an empty snack stand: restock it, and call the fight off.)
          if (state.w.moods?.hungerT) { a.stock = -1; a.restock = 0; state.w.moods.hungerT = 0; if (state.w.moods.brawl) state.w.moods.brawl.until = state.tick; go([], 2); }
          // (Something may call him off or trip him up on the way: then there's always the next day.)
          for (let day = 0; day < 4 && !(state.w.fest.duty === "seated" || state.w.fest.duty === "wet"); day++) {
            skipTo(state, t.dunk_hour + 0.01);
            for (let i = 0; i < 10 && state.w.fest.duty !== "walk"; i++) { Object.assign(state.w.guards[1], { mode: "patrol", target: -1, timer: 0 }); if (state.w.zoo) state.w.zoo.bear.out = Math.min(state.w.zoo.bear.out, 1); go([], 2); }
            for (let i = 0; i < 120 * tps && state.w.fest.duty === "walk"; i++) go([]);
          }
          put(A, FEST.target.x, FEST.target.z + 3); state.raccoons[A].holding = "popcorn"; state.raccoons[A].facing = Math.PI;
          go([{ type: "throw", who: A }], 90);
        } else if (id === "cotton") {
          a.lights = true;
          put(A, FEST.crank.x, FEST.crank.z); go([{ type: "grab", who: A }]);
          put(A, 30, 25);
          const g = state.w.guards[0];
          Object.assign(g, { x: FEST.cart.x - 4, z: FEST.cart.z, mode: "investigate", tx: FEST.cart.x, tz: FEST.cart.z, path: [], navTick: 0, timer: 0 });
          for (let i = 0; i < 8 * tps && !prankDone("cotton"); i++) go([]);
        } else if (id === "fireworks") {
          put(A, FEST.fuse.x, FEST.fuse.z); go([{ type: "grab", who: A }], 30);
        } else if (id === "bear") {
          put(A, ZOO.lever.x, ZOO.lever.z); put(B, ZOO.bearGateOut.x, ZOO.bearGateOut.z);
          go([{ type: "grab", who: A }]); go([{ type: "grab", who: B }]);
          for (let i = 0; i < 120 * tps && !prankDone("bear"); i++) go([]);
        } else if (id === "foam") {
          const at = (secs: number, ok: () => boolean) => { for (let i = 0; i < secs * tps && !ok(); i++) go([]); return ok(); }, mo = state.w.crew[MO], kind = (k: string) => state.w.messes.list.find((m) => m.kind === k);
          for (const g of state.w.guards) Object.assign(g, { x: 30 + g.id, z: 20, mode: "pause", timer: 60 * tps });
          put(B, -37, 20); put(A, -8.3, 14, 1.35); at(40, () => !(state.w.messes.rest.ketchup! > 0) && !(state.w.messes.rest.overflow! > 0));
          if (!mo.cart) { fallOnto(A, CONDIMENTS.x, CONDIMENTS.z, 3); put(A, -37, 21); at(60, () => !!mo.cart); }
          if (!mo.cart) return false;
          put(A, mo.cart.x, mo.cart.z); go([{ type: "grab", who: A }]); if (state.raccoons[A].holding !== "soap") return false;
          put(A, FOUNTAIN.x + 5, FOUNTAIN.z); go([{ type: "grab", who: A, drop: true } as Command], 30);
          if (!kind("overflow")) { state.w.att.away.push(3); state.raccoons[A].holding = "duck"; put(A, FOUNTAIN.x, FOUNTAIN.z + 3.6); go([{ type: "grab", who: A }]); }
          if (!at(15, () => (kind("overflow")?.foam ?? 0) > 5 * tps)) return false;
          put(A, FOUNTAIN.x + 5, FOUNTAIN.z); Object.assign(state.w.guards[0], { x: FOUNTAIN.x + 10, z: FOUNTAIN.z, mode: "pause", timer: 5 * tps, path: [] }); go([], 5 * tps);
        } else if (id === "busy") {
          const w = state.w, idle = () => w.crew.every((c) => c.job < 0 && c.mode !== "slip"), ks = ["litter", "ketchup", "overflow", "balloons"] as const;
          a.closed = Math.min(a.closed, 1); for (let i = 0; i < 400 * tps && !(idle() && ks.every((k) => !messOf(state.w, k) && !(state.w.messes.rest[k]! > 0)) && a.closed === 0); i++) go([]);
          a.away.push(3); state.raccoons[A].holding = "duck"; put(A, FOUNTAIN.x, FOUNTAIN.z + 3.6); go([{ type: "grab", who: A }]);
          put(A, KNOT.x + 0.9, KNOT.z); put(B, KNOT.x + 1, KNOT.z); go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); unstackFirst();
          go([], 14 * tps); state.w.items = state.w.items.filter((it) => Math.hypot(it.x - BINS.x, it.z - BINS.z) > 4 || !["corndog", "icecream", "popcorn"].includes(it.kind));
          put(A, BIN_SPOTS[1].x, BIN_SPOTS[1].z + 0.8); go([{ type: "mischief", who: A }]); fallOnto(A, CONDIMENTS.x, CONDIMENTS.z, 3);
          put(A, 30, 25); put(B, 31, 25); for (let i = 0; i < 60 * tps && !prankDone("busy"); i++) go([]);
        } else if (id === "popcorn") {
          a.lights = true; for (let i = 0; i < 300 * tps && (messOf(state.w, "popcorn") || state.w.messes.rest.popcorn! > 0); i++) go([]);
          state.w.items = state.w.items.filter((it) => Math.hypot(it.x - POPCART.x, it.z - POPCART.z) > 3 || !["corndog", "icecream", "popcorn", "coin"].includes(it.kind));
          put(A, LID.x - 0.3, LID.z + 0.95); put(B, DIAL.x + 0.4, DIAL.z); go([{ type: "grab", who: A }]); go([{ type: "grab", who: B }], (t.popcorn_hold_time + 0.5) * tps);
        } else if (id === "duck") {
          const d = duckSpots(state.tick + 1, t)[0], ang = Math.atan2(d.x - DUCKS.x, d.z - DUCKS.z);
          put(A, DUCKS.x + Math.sin(ang) * 1.72, DUCKS.z + Math.cos(ang) * 1.72); go([{ type: "grab", who: A }]);
        } else if (id === "rings") {
          for (let k = 0; k < 8 && !prankDone("rings"); k++) {
            put(A, RING_PEG.x, RING_PEG.z - 0.3); go([{ type: "grab", who: A }]);
            put(A, TOSS.x, TOSS.z, 1.0); state.raccoons[A].facing = 0; go([{ type: "throw", who: A }], 90);
          }
        } else if (id === "striker") fallOnto(A, STRIKER.x, STRIKER.z, 3.0);
        else if (id === "moles") {
          put(A, MOLES.x, MOLES.z, 0.8); go([], 2);
          for (let k = 0; k < 40 && !prankDone("moles"); k++) {
            for (let i = 0; i < 120 && a.moles.hole < 0; i++) go([]);
            const h = MOLE_HOLES[a.moles.hole];
            if (h) fallOnto(A, h.x, h.z, 1.5);
          }
        } else if (id === "seesaw") {
          put(B, SEESAW.at[0] + SEESAW.len / 2 - 0.35, SEESAW.at[1], 0.3);
          fallOnto(A, SEESAW.at[0] - SEESAW.len / 2 + 0.35, SEESAW.at[1], 2.8);
          go([], 90);
        } else if (id === "bucket") {
          put(A, BACKLOT.bucket[0], BACKLOT.bucket[1], 0.3); put(B, CRANK.x, CRANK.z);
          go([{ type: "grab", who: B }], Math.round(3.3 * tps));
          go([{ type: "move", who: A, dx: 1, dz: 0 }], 30); go([{ type: "move", who: A, dx: 0, dz: 0 }], 5);
          go([{ type: "grab", who: A }]);
        } else if (id === "brake") {
          put(A, FERRIS.x, FERRIS.z, 0.3);
          for (let i = 0; i < 60 * tps && !state.raccoons[A].ride; i++) go([]);
          const ride = state.raccoons[A].ride;
          if (!ride) return false;
          for (let i = 0; i < 60 * tps && Math.abs(((carAngle(state.w, ride.car) - Math.PI + 9 * Math.PI) % (2 * Math.PI)) - Math.PI) > 0.25; i++) go([]);
          put(B, LEVERS.brake.x, LEVERS.brake.z); go([{ type: "grab", who: B }]);
          for (let i = 0; i < 20 * tps && !(a.ferrisStop >= 0 && Math.abs(a.ferris - a.ferrisStop) < 0.01); i++) go([]);
          go([{ type: "grab", who: A }]);
          go([{ type: "jump", who: A }], 2);
        } else if (id === "jackpot") {
          put(B, LEVERS.drop.x, LEVERS.drop.z); go([{ type: "grab", who: B }]);
          put(A, JACKPOT.x, JACKPOT.z); go([], Math.round((t.jackpot_delay + 2) * tps));
        } else if (id === "cameras") {
          put(B, DESK.x, DESK.z + 0.6); go([{ type: "grab", who: B }]);
          const c = CAMERAS[0]; put(A, c.x + Math.sin(c.facing) * 2.5, c.z + Math.cos(c.facing) * 2.5); go([], 3);
        } else if (id === "door") {
          const o = BACKLOT.office;
          put(B, BUTTON.x, BUTTON.z); put(A, o.at[0] - o.w / 2 - 0.7, o.at[1]); go([], 3);
          go([{ type: "move", who: A, dx: 1, dz: 0 }], 40); go([{ type: "move", who: A, dx: 0, dz: 0 }], 3);
          go([{ type: "grab", who: A }]);
        }
        void CASH;
      } else return false;
      return prankDone(id as PrankId);
      }
    },
  },
});

const TICK_MS = 1000 / state.t.ticksPerSecond;
let acc = 0, last = performance.now();
// Frames per second, averaged over about two seconds (for feedback notes and ?fps).
let fpsAvg = 60, fpsShownAt = 0;
const fpsEl = params.has("fps") ? document.body.appendChild(Object.assign(document.createElement("div"), { id: "fps" })) : null;
// Adaptive quality: if the frame rate stays under 27 (iPhones in Low Power Mode cap at 30) for a few seconds of play, step down
// (lower resolution, then fewer outlines, then no shadows). ?quality=N forces a level.
// Phones with sharp screens start one step down (1.5x resolution: hard to tell apart at phone size, and
// about a third fewer pixels to draw than 2x) and step up to full sharpness once, if they keep a smooth
// 55+ fps for a while.
const phoneStart = !params.has("quality") && !testMode && matchMedia("(pointer: coarse)").matches && window.devicePixelRatio > 1.5;
let quality = params.has("quality") ? Number(params.get("quality")) : phoneStart ? 1 : 0, slowFor = 0, fastFor = 0, promoted = false, hostSteps = 0;
if (quality) renderer.setQuality(quality);
function frame(now: number) {
  const dt = Math.min(250, now - last);
  if (dt > 0) fpsAvg += (1000 / dt - fpsAvg) * 0.03;
  if (state.phase === "playing" && !testMode && !params.has("quality") && quality < 3 && !document.hidden) {
    slowFor = fpsAvg < 27 ? slowFor + dt : 0;
    if (slowFor > 4000) { quality++; renderer.setQuality(quality); slowFor = 0; fastFor = 0; fpsAvg = 50; promoted = true; }
    fastFor = phoneStart && !promoted && quality === 1 && fpsAvg > 55 ? fastFor + dt : 0;
    if (fastFor > 8000) { quality = 0; renderer.setQuality(0); promoted = true; fastFor = 0; }
  }
  if (fpsEl && now - fpsShownAt > 500) { fpsEl.textContent = `${fpsAvg.toFixed(0)} fps · ${renderer.info().calls} draws`; fpsShownAt = now; }
  acc += dt;
  last = now;
  input.frame(dt / 1000);
  if (session.role === "guest") {
    const wasPlaying = state.phase === "playing";
    session.reconcile(state);
    if (!wasPlaying && state.phase === "playing") showPlaying();
  }
  const snapEvery = Math.round(state.t.ticksPerSecond / state.t.net_tick_rate);
  if (noteOpen && !session.online) acc = 0; // the world waits while you write
  while (acc >= TICK_MS) {
    const mine = remap(autopilot ? autopilot(state) : input.poll(active));
    if (session.role === "guest") session.sendCommands(mine, now);
    step(state, [...queue.splice(0), ...mine, ...(session.role === "host" ? session.takeRemote() : [])]);
    if (session.role === "host" && ++hostSteps % snapEvery === 0) session.sendSnapshot(state); // counted in steps, so the "done" phase (tick frozen) still goes out
    acc -= TICK_MS;
  }
  sounds();
  crowdTest?.update(state, dt);
  renderer.render(state, active);
  if (state.phase !== "title") hud();
  window.__game.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// ?crowd: the crowd test (a whole Saturday of planner guests, sleep/wake). Loaded only when asked for.
let crowdTest: { update(s: typeof state, dtMs: number): void } | null = null;
if (params.has("crowd")) import("./crowd-test").then((m) => { crowdTest = m.startCrowdTest(renderer, params) });

document.addEventListener("visibilitychange", () => { last = performance.now(); acc = 0; });
if ("serviceWorker" in navigator && !testMode && location.hostname !== "localhost") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
