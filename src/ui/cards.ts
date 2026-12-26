// What everything in the park is. One row per kind of thing, person or place: its name, one line for the label you get by
// tapping it, and what the card adds. Everything the pop-up hints and the side-job list used to say lives here.
// To give something new a card, add a row with its `kind`. A kind without a row still gets a name and a line (cardOf).
import type { GameState } from "../sim/state";
import { CREW } from "../sim/crew";
import { isBusy, owlStuck } from "../sim/messes";
import { clockText } from "../render/timeofday";
import type { PrankId } from "../sim/world";

export type Text = string | ((s: GameState) => string);
export type Card = {
  name: string;
  line: string; // the label in the world: one line
  more?: Text; // what the card adds: a line or two, plain enough to know where to try it
  grab?: Text; // what Grab does with it
  mischief?: Text; // what the Mischief button does with it
  tricks?: PrankId[]; // tricks it has a part in (its scrapbook page keeps a "?" until they've come off)
  pic?: { r?: number; yaw?: number; pitch?: number; y?: number }; // how to photograph a place: metres across, and from where
};

const CARRY = "puts it down. Pressed for longer, it throws it.";
const pocket = "puts it in a pocket. Your paws stay free.";
const busyNow = (s: GameState) => { const n = s.w.crew.filter(isBusy).map((c) => CREW[c.id].name); return n.length ? ` Busy right now: ${n.join(", ")}.` : " Nobody's busy right now."; };
const box = (name: string, more: string, tricks: PrankId[] = [], yaw = 3): Card => ({ name, line: "A big switch. Nobody's watching it.", more: `${more} A mechanic turns up to switch it back on after a minute or so.`, grab: "switches it off, or on again.", tricks, pic: { r: 1.6, yaw } });

export const CARDS: Record<string, Card> = {
  // ---- things you can carry ----
  corndog: { name: "Corn dog", line: "Hot, crispy, and somebody else's.", more: "Officer Barb can't walk past one. Neither can the rats, or Bruno.", grab: CARRY, mischief: "eats it (and then stand back), or throws it at whoever's in front.", tricks: ["snack"] },
  icecream: { name: "Ice cream", line: "Melting. Very slippery.", more: "Leave it where somebody walks and down they go. Officers too, and things fall out of their pockets.", grab: CARRY, mischief: "eats it (and then stand back), or throws it at whoever's in front.", tricks: ["snack"] },
  popcorn: { name: "Popcorn", line: "Everyone wants some.", more: "Put it down and guests come over and crowd round it.", grab: CARRY, mischief: "eats it (and then stand back), or throws it at whoever's in front.", tricks: ["snack"] },
  hat: { name: "Top hat", line: "Mr. Pembrook's pride and joy.", more: "It would look good going round and round on the carousel. On top of a trench coat it makes a proper gentleman: cheaper tickets, and staff hold doors open.", grab: CARRY, mischief: "sends it flying, like a frisbee.", tricks: ["hat"] },
  coat: { name: "Trench coat", line: "Man-sized. Or two raccoons, one on top of the other.", more: "Stack with your partner while one of you holds it and you're wearing it. People see a man, as long as he behaves himself where officers can see. It won't fit down a manhole.", grab: "puts it down.", mischief: "pulls it over your head. BOO!", tricks: ["lost", "ticket"] },
  ring: { name: "Ring", line: "Goes round a bottle. Allegedly.", more: "For the bottles at the ring toss. The closer you stand, the better your aim; the counter will hold a raccoon.", grab: "throws it the way you face.", mischief: "throws it.", tricks: ["rings"] },
  coin: { name: "Coin", line: "Finders keepers.", more: "Run over it and it's yours. Coins buy a ticket for the coaster." },
  moneybag: { name: "Jackpot bag", line: "It bursts if it hits the ground.", more: "Be right underneath when it falls.", tricks: ["jackpot"] },
  keys: { name: "Dale's keys", line: "Jingly.", more: "They fit every manhole in the park, and the STAFF ONLY door at the back. Just walk up to it.", grab: pocket, tricks: ["sewer"] },
  keycard: { name: "Keycard", line: "STAFF ONLY: ZOO.", more: "Fits the keepers' yard gate at the zoo. Just walk up to it.", grab: pocket, tricks: ["bear"] },
  tag: { name: "Zoo ear tag", line: "\"If found, return to zoo.\"", more: "Wear it when an officer catches you and the van takes you to the zoo's quarantine pen, inside the keepers' yard, not to the alley.", grab: pocket, tricks: ["tagged"] },
  fish: { name: "Bucket of fish", line: "Smells wonderful. Penguins think so too.", more: "Open the pool gate and carry it past. They follow it anywhere, in a line. A parade round the fountain would be something.", grab: CARRY, mischief: "slaps whoever's in front with a fish.", tricks: ["penguins"] },
  peel: { name: "Banana peel", line: "A classic.", more: "Whoever steps on it goes flying. Not you.", grab: CARRY, mischief: "throws it.", tricks: ["monkeys"] },
  ball: { name: "Softball", line: "Made for throwing at something.", more: "There's a red target at the dunk tank that's just asking for it.", grab: CARRY, mischief: "throws it, at whoever's in front if there is anybody.", tricks: ["dunk"] },
  duck: { name: "Rubber duck", line: "Squeak!", more: "About the size of a drain. The fountain's, say.", grab: CARRY, mischief: "squeaks it.", tricks: ["foam", "busy"] },
  toolbox: { name: "Toolbox", line: "Nothing gets mended without it.", more: "Gus and Ines put theirs down while they work. Take it and the job stops, and they come after you.", grab: CARRY, mischief: "rattles it. Loudly.", tricks: ["busy"] },
  soap: { name: "Soap", line: "Slippery little thing.", more: "A little goes a long way in a sink. What about a whole fountain, running over?", grab: CARRY, mischief: "blows bubbles.", tricks: ["foam"] },
  ticket: { name: "Coaster ticket", line: "Admit one adult.", more: "For the Raccoonator, at the back of the park. Walk up to the ride operator in the coat. It's safe with the two of you: nobody takes it off you.", tricks: ["ride"] },

  // ---- loose things (sim/props.ts), and what you can pick up near them ----
  drink: { name: "Big cold drink", line: "Somebody only had a sip.", more: "Three good squirts in it. An officer with it in their eyes has to stop and wipe.", grab: CARRY, mischief: "squirts it the way you face." },
  ketchup: { name: "Ketchup", line: "Splurt.", more: "Officers slip on it, once each, and then go on tiptoe. Mo parks the cart to mop it up.", grab: "picks up a bottle, or puts it down.", mischief: "squirts a bottle the way you face. Three goes.", tricks: ["busy", "foam"], pic: { r: 5 } },
  cap: { name: "Sun hat", line: "Several sizes too big.", more: "Yours now. Wear it, and your paws are free for another.", grab: CARRY, mischief: "puts it on. With one on already, it's a frisbee." },
  acorn: { name: "Acorn", line: "The tree's, strictly speaking.", grab: CARRY, mischief: "throws it, at whoever's in front if there is anybody." },
  sign: { name: "Sign", line: "THIS WAY. Or that way.", more: "Run at it and it goes over by itself.", mischief: "knocks it over.", pic: { r: 2, yaw: 0.5 } },
  pot: { name: "Flower pot", line: "Somebody waters this every day.", mischief: "tips it over. Soil everywhere.", pic: { r: 1.8 } },
  stroller: { name: "Stroller", line: "Nobody in it but a teddy.", more: "Good wheels. It goes a long way, downhill especially, and people don't look where they're going.", mischief: "gives it a shove.", pic: { r: 2.2, yaw: 0.9 } },
  hotdogcart: { name: "Hot-dog cart", line: "On wheels. Who puts a kitchen on wheels?", more: "Heavy. Climb on and you can ride it, if somebody shoves. When it hits something, hot dogs fly.", mischief: "gives it a shove.", pic: { r: 2.6, yaw: 0.9 } },
  balloon: { name: "Balloon", line: "On a string. Tied in a knot. Hm.", mischief: "lets the air out. PFFFFT.", pic: { r: 3, y: 1 } },
  bunch: { name: "Balloon stand", line: "Six balloons, one raccoon with claws.", mischief: "pops one. It's loud.", pic: { r: 4, y: 1.4 } },
  cone: { name: "Traffic cone", line: "Very important. Probably.", mischief: "kicks it.", pic: { r: 1.6 } },
  barrel: { name: "Barrel", line: "Round, heavy, and at the top of a hill.", more: "Heavy enough to hold something down, too.", mischief: "rolls it. Mind out below.", pic: { r: 2.2 } },
  ballbin: { name: "Bin of beach balls", line: "They'd like to be free.", mischief: "tips them all out.", pic: { r: 2.4 } },
  beachball: { name: "Beach ball", line: "Boing.", more: "Walk into it, or give it a proper kick.", mischief: "kicks it.", pic: { r: 2 } },
  gumball: { name: "Gumball machine", line: "A coin a go. Or one good shake.", mischief: "shakes the gumballs out.", pic: { r: 2.6 } },
  gumballs: { name: "Gumballs", line: "All over the path.", more: "People can't stand up in these. You can.", pic: { r: 3 } },
  cards: { name: "Postcard rack", line: "Wish you were here.", mischief: "spins it, much too fast.", pic: { r: 2.6, y: 0.4 } },
  suitcase: { name: "Suitcase", line: "Packed very, very full.", more: "It bursts if it hits something.", mischief: "sends it sliding.", pic: { r: 1.8 } },
  boxes: { name: "Stack of presents", line: "One on top of the other. For now.", mischief: "topples it.", pic: { r: 2.6, y: 0.3 } },
  bigcrate: { name: "Wooden crate", line: "Sturdy. Not nailed down.", more: "Climb on it to reach things. Heavy enough to hold something down, and it slides if you put your shoulder into it.", mischief: "pushes it along a bit.", pic: { r: 2.4, yaw: 0.7 } },
  bell: { name: "Bell", line: "Ring for attention.", mischief: "rings it. And again.", pic: { r: 1.6, y: 0.5 } },
  pigeons: { name: "Pigeons", line: "Rivals.", more: "They always come back.", mischief: "scatters them. So does running through.", pic: { r: 2.6 } },
  splat: { name: "Ketchup splat", line: "Somebody's going to step in that.", more: "Officers as well.", pic: { r: 2 } },
  fart: { name: "A smell", line: "It was the other raccoon.", more: "It clears a crowd, officers too, chase or no chase. It takes a snack.", pic: { r: 3 } },

  // ---- people ----
  guest: { name: "Guest", line: "Here for a nice day out.", more: "Give them a fright and whatever they're eating goes flying. In the coat, the top one can sell a snack to anybody with empty hands.", grab: "takes the snack right out of their hand.", mischief: "unties their laces. If you can reach a hat, it takes that instead.", tricks: ["snack"] },
  barb: { name: "Officer Barb", line: "She has never let a raccoon go. She does love a corn dog.", more: "She only sees what's in her light, and never looks up. Leave a corn dog where she'll find it and she sees nothing else for a while. If she bags your partner, chitter right beside her.", tricks: ["lost"] },
  dale: { name: "Officer Dale", line: "Keys on his belt. Jingles when he walks.", more: (s) => `${s.w.att.keysDropped ? "He's lost his keys once already." : "His keys open every manhole and the staff door. If he slipped on something, they'd fly right off."} From noon he sits on the dunk tank for charity. If he bags your partner, chitter right beside him.`, tricks: ["sewer", "dunk", "cotton"] },
  pembrook: { name: "Mr. Pembrook", line: "Owns the park. Very fond of his hat.", more: "He marches over to any racket and glares about, but never up. Something could drop on him from above: the carousel roof, off the lamp post beside it.", tricks: ["hat"] },
  operator: { name: "Ride operator", line: "Humans only. With a ticket.", more: "She lets anybody on who looks like a man and has a ticket. Officers mustn't see the coat misbehave on the way.", tricks: ["ride"] },
  pat: { name: "Pat, janitor", line: "Sweeps up. Won't tell on you.", more: (s) => `Pat stands bins up and sweeps litter. The four of them, Pat, Mo, Gus and Ines, fix whatever breaks. What if it all broke at once?${busyNow(s)}`, tricks: ["busy"] },
  mo: { name: "Mo, janitor", line: "Mops. Leaves the cart standing about.", more: (s) => `There's a bar of soap on that cart. Mo parks it to mop up ketchup.${busyNow(s)}`, tricks: ["foam", "busy"] },
  gus: { name: "Gus, mechanic", line: "Fixes rides and plumbing. Slowly.", more: (s) => `He puts the toolbox down to work. Drains, power boxes and balloons take him and Ines longer than a spill takes a janitor.${busyNow(s)}`, tricks: ["busy"] },
  ines: { name: "Ines, mechanic", line: "Has a very long pole.", more: (s) => `She gets balloons out of the Night Owl's rail. She puts the toolbox down to work.${busyNow(s)}`, tricks: ["busy"] },
  partner: { name: "Your partner", line: "The other brains of the outfit.", more: "Close enough, and Stack puts one of you on the other's shoulders. The one below walks. The one on top does the grabbing and the noise, and reaches much higher. If an officer has them in a sack, chitter: make a racket right beside the officer.", mischief: "chitters, when it's the only thing that helps." },

  // ---- animals ----
  bruno: { name: "Bruno the bear", line: "A big nose with a bear behind it.", more: "He'd follow a trail of snacks anywhere, and the food court after that. His gate has a bolt, worked from the keepers' yard.", tricks: ["bear"], pic: { r: 5 } },
  penguins: { name: "Penguins", line: "Always up for a walk. Always up for fish.", more: (s) => `At ${clockText(s.t.feeding_hour_1)} and ${clockText(s.t.feeding_hour_2)} a keeper leaves a bucket of fish by the pool gate.`, tricks: ["penguins"], pic: { r: 5 } },
  monkeys: { name: "Monkey house", line: "They're watching you.", more: "Chitter at them (the button already says so) and see what comes back. It's slippery stuff.", mischief: "chitters at them.", tricks: ["monkeys"], pic: { r: 7 } },
  rats: { name: "Rats", line: "Cousins, sort of.", more: "They come up for food by the bins. Everybody leaves in a hurry, and nobody minds the till.", tricks: ["rats"], pic: { r: 3 } },

  // ---- hiding and climbing ----
  bush: { name: "Bush", line: "Room for one raccoon.", more: "Officers walk right past, unless they come very close or you've got the coat.", mischief: "rustles it. People come to see what's in there. So do officers.", pic: { r: 2.4 } },
  tree: { name: "Tree", line: "Nobody looks up.", more: "Keep pushing into the trunk to climb. Up in the leaves you can wait for an officer to pass.", mischief: "shakes it. Something may fall out.", pic: { r: 5, y: 1.6 } },
  pole: { name: "Telephone pole", line: "Goes all the way up.", more: "Keep pushing into it to climb, then walk along the wires. Officers never look up. The wires hum a bit: there's a zapper.", pic: { r: 6, y: 2.4 } },
  wires: { name: "Phone wires", line: "A road in the sky. Bzzzz.", more: (s) => (s.w.att.wiresLive ? "They'll zap you. The switch is in the junction box, high on the pole in the dumpster alley." : "The zapper's off: quite safe to walk. Jump to come down."), pic: { r: 6, y: 4 } },
  junction: { name: "Junction box", line: "The wires' anti-raccoon zapper. Rude.", more: "Too high for one raccoon. The top one of two can reach the switch.", grab: "switches the zapper off, or on again.", pic: { r: 2, y: 2 } },
  ivy: { name: "Ivy", line: "A way over the wall.", more: "Push into it and climb.", pic: { r: 4 } },
  lamp: { name: "Lamp post", line: "Good view from the top.", more: "Climb it and jump off onto something. The carousel's roof is right beside one.", mischief: "rattles it.", pic: { r: 3.6, y: 1.4, yaw: -0.8 } },
  tunnel: { name: "Old tunnel", line: "Dark, and nobody can see in.", pic: { r: 6 } },
  manhole: { name: "Manhole", line: "The sewer. Nobody can see you down there.", more: (s) => (s.w.att.sewerOpen ? "Down you go, push toward another manhole to scurry along, and up again. One comes up in the staff backlot. The coat won't fit." : "Locked, all of them. Officer Dale has the key on his belt. One comes up in the staff backlot."), grab: (s) => (s.w.att.sewerOpen ? "goes down, and climbs out again." : "rattles the lid."), tricks: ["sewer"], pic: { r: 2 } },
  dumpster: { name: "Dumpster", line: "Home sweet home.", pic: { r: 3.4 } },
  crate: { name: "Crate", line: "Something to climb on.", pic: { r: 2 } },
  bench: { name: "Bench", line: "Somebody left it warm.", mischief: "tips it up, and anybody by it.", pic: { r: 3, yaw: 0.7 } },
  trashcan: { name: "Trash can", line: "Dinner, to the right sort of animal.", mischief: "pushes it over.", pic: { r: 2, yaw: 0.7 } },
  car: { name: "Parked car", line: "Nobody's in.", pic: { r: 5, yaw: 3.14, pitch: 0.5 } },
  lake: { name: "Lake", line: "Wet. Raccoons don't swim in this park.", more: "There's a bridge.", mischief: "splashes whoever's near.", pic: { r: 13, pitch: 0.7 } },
  gate: { name: "Front gate", line: "They don't check for raccoons.", pic: { r: 7, y: 1.5 } },

  // ---- the plaza and the food court ----
  fountain: { name: "Fountain", line: "Coins in the top basin!", more: "Too high for one raccoon. Climb in, both of you, and Stack: the top one can reach. And there's a drain at the bottom, about the size of a rubber duck.", grab: "the top one of two takes the coins.", mischief: "splashes whoever's near.", tricks: ["wish", "foam"], pic: { r: 5, y: 1 } },
  snackstand: { name: "Snack stand", line: "Lunch 11:30 to 2, dinner 5:30 to 7:30.", more: "If it had nothing left at a mealtime, hungry would turn to angry. Its stock is in the crate round the side. If the food court ever cleared out, nobody would be minding the till.", mischief: "rings the bell on the counter, or knocks on the wall.", tricks: ["hangry", "rats"], pic: { r: 5.4, y: 1 } },
  stock: { name: "Stock crate", line: "Everything the snack stand has.", more: (s) => `${s.w.att.stock === 0 ? "SOLD OUT, until the delivery comes." : s.w.att.stock > 0 ? `${s.w.att.stock} left in there.` : "One snack at a time, till there's nothing left to sell."} Lunch and dinner are when people would mind most. Officers rush to a fight, and nobody walks their beats.`, grab: "takes a snack.", tricks: ["hangry"], pic: { r: 1.6, yaw: -0.9 } },
  bins: { name: "Food-court bins", line: "Wobbly.", more: "One good tug and Pat's busy for ages. Snacks piled up here, three or so, would bring up rats, if the sewer were open. The Night Owl's rail passes right over them: bombs away.", mischief: "tips all three over.", tricks: ["rats", "skydrop", "busy"], pic: { r: 2.6 } },
  condiments: { name: "Condiment table", line: "Big squishy pump bottles.", more: "Land on them hard, off the end of the snack stand's counter, and they squirt the way you're facing.", tricks: ["busy", "foam"], pic: { r: 2.4 } },
  duckpond: { name: "Duck pond", line: "Hook a duck. The one with the crown wins.", more: "Wait for one to float past. The golden one wins coins; the others you can walk off with.", grab: "picks a duck as it goes by.", mischief: "splashes whoever's near.", tricks: ["duck", "foam"], pic: { r: 3 } },
  tickets: { name: "Ticket window", line: "Coaster tickets. Humans only.", more: (s) => `${s.t.ticket_price} coins, or ${s.t.ticket_price_gentleman} for a gentleman in a top hat. The two of you in the trench coat might pass. The Lost and Found is round the back, and there's a coat on the hook.`, grab: "in the coat, buys a ticket. Otherwise: \"RACCOON!\"", mischief: "rings the bell, or knocks on the wall.", tricks: ["ticket", "lost"], pic: { r: 4, y: 1.2 } },

  // ---- rides ----
  carousel: { name: "Carousel", line: "Round and round goes whatever's on it.", more: "Mr. Pembrook would chase his hat round it all day. The roof can be reached from the lamp post beside it, with a jump.", tricks: ["hat"], pic: { r: 9, y: 1.6 } },
  coaster: { name: "The Raccoonator", line: "Front row, please.", more: "Humans only, with a ticket. The operator stands at the entrance.", tricks: ["ride"], pic: { r: 11, y: 2.5 } },
  ferris: { name: "Ferris wheel", line: "Stand on the deck and a car scoops you up.", more: "Jump to get out. There's a purse on some lost balloons up at the very top; the car would have to stop there. The brake is in the backlot's ride control.", tricks: ["brake", "stuck"], pic: { r: 15, y: 6.5, pitch: 0.25 } },
  purse: { name: "Balloon purse", line: "Stuck at the top of the Ferris wheel.", more: "You'd need a car that stops right there. The brake lever's in the backlot, so somebody has to pull it while somebody rides.", grab: "takes it, from a car stopped at the top.", tricks: ["brake"], pic: { r: 4, y: 13.5, pitch: 0.2 } },
  drop: { name: "Drop tower", line: "Hold on to your hat.", more: "Stand on the yellow ring while it's down. Pockets empty themselves at the top. The money bag up there hangs from a lever in the backlot's ride control.", tricks: ["jackpot"], pic: { r: 12, y: 6, pitch: 0.25 } },
  bumper: { name: "Bumper cars", line: "Coins on the floor. Mind the cars.", pic: { r: 10 } },
  "box:ferris": box("Ferris wheel power", "Riders would be stuck at the top, and both officers would run to help.", ["stuck"]),
  "box:drop": box("Drop tower power", "It stops dead."),
  "box:bumper": box("Bumper car power", "They stop dead.", [], 1.9),
  "box:owl": box("Night Owl power", "It stops wherever it is.", [], 3.9),
  owl: { name: "Night Owl", line: "A coaster hanging from a rail, over the plaza.", more: (s) => (owlStuck(s.w, s.t) ? "Stuck: there are balloons in its rail. A mechanic's on it." : "Riders bring snacks. When the train stops at the station, step in and stay on for a whole lap."), tricks: ["snatch", "joyride"], pic: { r: 5, y: 6.2, pitch: 0.15 } },
  owlpost: { name: "Night Owl post", line: "Tall, green and climbable.", more: "Keep pushing into it to climb, then walk out along the arm onto the rail. Officers never look up. From there you can reach down to riders' snacks, or drop one on the bins.", grab: "up on the rail, snatches a snack as a car goes by.", tricks: ["snatch", "skydrop"], pic: { r: 8, y: 3.6, pitch: 0.25 } },
  owlstation: { name: "Night Owl station", line: "Climb up. No ticket needed.", more: "When the train stops, step into a car. Getting off halfway round is a long way down.", tricks: ["joyride"], pic: { r: 8, y: 3.4, pitch: 0.25 } },

  // ---- games ----
  toss: { name: "Ring toss", line: "Three bottles. Surely one's easy.", more: "Rings hang on the peg. The closer you stand, the better your aim; the counter will hold a raccoon.", grab: "takes a ring, then throws it.", tricks: ["rings"], pic: { r: 5 } },
  striker: { name: "High striker", line: "Hit the pad hard, ring the bell.", more: "You're too light for the hammer. But if you fell on it from high enough, say off the mallet rack beside it...", tricks: ["striker"], pic: { r: 5.4, y: 1.8 } },
  moles: { name: "Whack-a-mole", line: "They pop up when you get on the table.", more: (s) => `Land on ${s.t.mole_hits} of them before the time runs out.`, tricks: ["moles"], pic: { r: 3 } },
  popcart: { name: "Popcorn cart", line: "Rattles when it's hot.", more: "The lid's at one end, the heat's at the other. Too far apart for one raccoon, but if one held on while the other turned it up... It runs off the park lights.", grab: "holds the lid down, or turns the heat to MAX.", tricks: ["popcorn"], pic: { r: 2.4 } },

  // ---- the staff backlot ----
  staffdoor: { name: "STAFF ONLY", line: "It opens for officers, keys and Mr. Pembrook.", more: "Dale's keys fit. So would somebody who looked like Mr. Pembrook: a coat, and that hat. There are other ways in: up from the sewer, or over the wall off the seesaw.", tricks: ["door", "cameras"], pic: { r: 4, y: 1.4 } },
  desk: { name: "Security desk", line: "All the cameras, on little screens.", more: "They go off for a while, and then you can stroll right past one. The screens show where the officers are, too.", grab: "switches the cameras off for a while.", tricks: ["cameras"], pic: { r: 1.7, yaw: -2, pitch: 0.7 } },
  camera: { name: "Security camera", line: "It's looking at you. Or it will be.", more: "If it sees a raccoon, the nearest officer comes running. The desk in the backlot switches them off.", tricks: ["cameras"], pic: { r: 1.6, y: 3, yaw: 2.84, pitch: 0.05 } },
  brake: { name: "BRAKE lever", line: "For the Ferris wheel.", more: "The next car up stops at the very top for a while. Better if somebody's in it.", grab: "pulls it.", tricks: ["brake"], pic: { r: 2 } },
  jackpot: { name: "JACKPOT lever", line: "For the money bag on the drop tower.", more: (s) => `The bag falls ${s.t.jackpot_delay} seconds later. Somebody ought to be standing under it, by the yellow ring.`, grab: "pulls it.", tricks: ["jackpot"], pic: { r: 2 } },
  crank: { name: "Crank", line: "It winds the bucket up.", more: "It takes one to turn it, and one in the bucket.", grab: "turns it.", tricks: ["bucket"], pic: { r: 2 } },
  bucket: { name: "Bucket on a rope", line: "Raccoon-sized.", more: "If somebody turned the crank, it would go up to the tall shelf.", tricks: ["bucket"], pic: { r: 2.6 } },
  jar: { name: "Coin jar", line: "On the tall shelf. Of course it is.", more: "The bucket beside it goes up that far, if somebody works the crank.", grab: "takes it.", tricks: ["bucket"], pic: { r: 3, y: 3.6, pitch: 0.4 } },
  button: { name: "Yellow button", line: "PRESS AND HOLD.", more: "While somebody stands on it, the cage in Mr. Pembrook's office is open. Too far away to do both.", tricks: ["door"], pic: { r: 1.5, yaw: -1.57, pitch: 0.8 } },
  cage: { name: "Mr. Pembrook's office", line: "A cash box, behind a cage.", more: "It opens while somebody stands on the yellow button. Shut in? There's a latch on the inside: cages only keep people OUT.", grab: "lifts the latch, from inside.", tricks: ["door"], pic: { r: 4 } },
  cash: { name: "Cash box", line: "Petty cash. Very petty.", grab: "takes it.", tricks: ["door"], pic: { r: 1.4, yaw: -1.57, pitch: 0.35 } },
  breaker: { name: "Park lights breaker", line: "DO NOT TOUCH. High on the wall.", more: "The top one of two raccoons could reach the handle. Lamps, cameras, cotton candy and popcorn all run off it. The rides don't. After dark, officers would hardly see a thing.", grab: "pulls the handle.", tricks: ["blackout"], pic: { r: 3, y: 1.8, yaw: -1.57 } },
  seesaw: { name: "Seesaw", line: "One end's right by the backlot wall.", more: "If one of you sat on that end and the other jumped off the crate onto this one: up and over.", tricks: ["seesaw"], pic: { r: 4.4 } },

  // ---- the zoo ----
  zoo: { name: "Wildside Zoo", line: "Monkeys, penguins, and Bruno the bear.", pic: { r: 7, y: 1.6 } },
  poolgate: { name: "Penguin pool gate", line: "Not even locked.", more: (s) => `Penguins only leave for fish. A keeper brings a bucket at ${clockText(s.t.feeding_hour_1)} and ${clockText(s.t.feeding_hour_2)}.`, grab: "opens it, or shuts it.", tricks: ["penguins"], pic: { r: 3 } },
  beargate: { name: "Bruno's gate", line: "A latch out here, a bolt somewhere else.", more: "The bolt is worked by a lever in the keepers' yard. One raccoon holds that up while the other lifts this.", grab: "lifts the latch.", tricks: ["bear"], pic: { r: 3.4 } },
  bearlever: { name: "Bolt lever", line: "Goes to Bruno's gate.", more: "It only stays up while you hold it, so somebody else has to be at the gate.", grab: "holds it up, or lets go.", tricks: ["bear"], pic: { r: 2 } },
  yardgate: { name: "KEEPERS ONLY", line: "A keycard lock.", more: "The keeper's card is clipped to the clipboard on the vet cart, by the zoo's arch. It opens from the inside too: animals with an ear tag are brought to the pen in there.", grab: "opens or shuts it, with the card or from inside.", tricks: ["bear", "tagged"], pic: { r: 3.4 } },
  pen: { name: "Quarantine pen", line: "For animals with an ear tag.", more: "A paw fits through the bars: the latch lifts from inside.", grab: "lifts the latch.", tricks: ["tagged"], pic: { r: 3.6 } },
  vetcart: { name: "Vet cart", line: "Yellow ear tags, help yourself.", more: "An officer who catches a raccoon with a tag sends it to the zoo, not the alley: into the pen, inside the keepers' yard.", grab: "clips on a tag.", tricks: ["tagged"], pic: { r: 2.4, yaw: 3.14 } },
  clipboard: { name: "Clipboard", line: "Somebody's keycard is clipped to it.", more: "STAFF ONLY: ZOO. It fits the keepers' yard gate.", grab: "takes the keycard.", tricks: ["bear"], pic: { r: 1.4, y: 1 } },

  // ---- Festival Green ----
  pinata: { name: "Piñata", line: "Full of something. Too high for one.", more: "Stack up underneath and the top one can whack it till it bursts.", grab: "whacks it.", tricks: ["pinata"], pic: { r: 3.4, y: 2.1, pitch: 0.2 } },
  dunktank: { name: "Dunk tank", line: "Officer Dale, noon to 2:30. Three throws a dollar.", more: "Throw anything at the red target while he's on the plank. He sees nothing up there: he's waving. Whatever is in his pockets goes flying.", grab: "throws what you're holding, if you face the target.", tricks: ["dunk"], pic: { r: 5, y: 1.2 } },
  cotton: { name: "Cotton-candy cart", line: "It has a big crank. It's very sticky.", more: "Turn the crank and a pink cloud comes out. An officer who walked into it would be stuck fast, so lead one through. It runs off the park lights.", grab: "turns the crank.", tricks: ["cotton"], pic: { r: 3 } },
  fireworks: { name: "Fireworks", line: "Set for 9 o'clock. The fuse is right here.", more: "Everybody stops and stares up, officers too. One show's worth of rockets a day.", grab: "lights the fuse.", tricks: ["fireworks"], pic: { r: 3 } },
  balloons: { name: "Balloon cart", line: "The whole bunch hangs on one knot.", more: "Stack beside it, or jump for the knot off the top of the cart. The wind's blowing toward the Night Owl.", grab: "undoes the knot.", tricks: ["busy"], pic: { r: 4, y: 1.6, yaw: 2.4, pitch: 0.4 } },
  pavilion: { name: "Party pavilion", line: "Somebody's birthday. There's cake.", pic: { r: 5, y: 1.4, pitch: 0.3 } },
  stage: { name: "Stage", line: "The band's on a break.", pic: { r: 6 } },
  giftshop: { name: "Gift shop", line: "Everything's shaped like a raccoon. Cheek.", mischief: "knocks on the wall.", pic: { r: 5, y: 1.2 } },

  // ---- messes ----
  litter: { name: "Litter", line: "Wrappers everywhere.", more: "Officers have to wade through it. You don't.", tricks: ["busy"], pic: { r: 4 } },
  overflow: { name: "Flood", line: "The fountain's drain is blocked.", more: "People slip in it. You don't. A bit of soap in there would be something.", tricks: ["foam", "busy"], pic: { r: 8, yaw: 0.9, pitch: 0.6 } },
  foam: { name: "Foam", line: "You could lose a raccoon in there.", more: "As good as a bush: officers walk right past unless they come close. Try it right under one's nose.", tricks: ["foam"], pic: { r: 8, yaw: 0.9, pitch: 0.6 } },
  popcornmess: { name: "Popcorn, everywhere", line: "Knee-deep.", more: "You skip right over it. Officers have to wade.", tricks: ["busy"], pic: { r: 7 } },
  tangle: { name: "Tangled balloons", line: "The Night Owl's stuck.", more: "Riders' snacks come down on the bins below. Ines is on her way with the long pole.", tricks: ["busy"], pic: { r: 5, y: 6.4, pitch: 0.15 } },
  brawl: { name: "A brawl", line: "Over the last corn dog, probably.", more: "Both officers have their hands full. Their beats are empty.", tricks: ["hangry"], pic: { r: 5 } },
};

/** A name out of a kind nobody has written a card for yet ("flower-pot" is a "Flower pot"). */
export const plainName = (kind: string) => { const w = kind.split(":")[0].replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase() || "thing"; return w[0].toUpperCase() + w.slice(1); };
/** The card for a kind; never nothing. */
export function cardOf(kind: string): Card {
  return Object.hasOwn(CARDS, kind) ? CARDS[kind] : { name: plainName(kind), line: "Hm. Wonder what happens if..." };
}
export const say = (x: Text | undefined, s: GameState) => (typeof x === "function" ? x(s) : x ?? "");

/** The name each finished trick gets in the scrapbook and on the stamp across the screen. */
export const TRICKS: Record<PrankId, string> = {
  snack: "Snag a snack", wish: "Make a wish", hat: "Hat trick", lost: "Lost property", ticket: "A ticket, please", ride: "Front row",
  blackout: "Lights out", hangry: "Hangry park", stuck: "Stuck at the top", sewer: "Dale's keys", snatch: "Drive-by snack", skydrop: "Bombs away", joyride: "Night Owl joyride",
  monkeys: "Monkey business", penguins: "Penguin parade", tagged: "Caught on purpose", bear: "Bear necessities", pinata: "Piñata party", dunk: "Dunk Dale", cotton: "Sticky situation",
  fireworks: "Fireworks", foam: "Foam party", popcorn: "Popcorn avalanche", busy: "Everyone's busy", rats: "Rat panic",
  duck: "Golden duck", rings: "Ring toss", striker: "High striker", moles: "Whack-a-mole", brake: "Ferris wheel brake", jackpot: "Drop tower jackpot", cameras: "Eyes on the cameras",
  door: "Hold the door", seesaw: "Seesaw launch", bucket: "Bucket lift",
};
/** What a trick's scrapbook page shows a picture of, and what it says about it. */
export const TRICK_PAGE: Record<PrankId, { pic: string; line: string }> = {
  snack: { pic: "corndog", line: "Somebody's lunch. Yours now." }, wish: { pic: "fountain", line: "Two raccoons high, up to the elbows in wishes." }, hat: { pic: "hat", line: "Round and round it went, and round went Mr. Pembrook." },
  lost: { pic: "coat", line: "Found." }, ticket: { pic: "ticket", line: "\"One adult, please.\"" }, ride: { pic: "coaster", line: "Two raccoons in a trench coat, front row." },
  blackout: { pic: "breaker", line: "Click. And the whole park went dark." }, hangry: { pic: "brawl", line: "Nothing to eat, and everybody to blame." }, stuck: { pic: "box:ferris", line: "Lovely view. Shame about the wheel." },
  sewer: { pic: "keys", line: "One bunch of keys, a whole new underground." }, snatch: { pic: "owlpost", line: "Never eat on a coaster." }, skydrop: { pic: "bins", line: "From the rail, right on the bins." }, joyride: { pic: "owl", line: "All the way round, no ticket." },
  monkeys: { pic: "monkeys", line: "You started it. They finished it." }, penguins: { pic: "penguins", line: "Four penguins, one bucket, once round the fountain." }, tagged: { pic: "tag", line: "Home to the zoo. Whoops, wrong animal." }, bear: { pic: "bruno", line: "Bruno went out for lunch." },
  pinata: { pic: "pinata", line: "Happy birthday, whoever you were." }, dunk: { pic: "dunktank", line: "SPLASH, went the long arm of the law." }, cotton: { pic: "cotton", line: "An officer, stuck on candy." }, fireworks: { pic: "fireworks", line: "Everybody looked up. Everybody." },
  foam: { pic: "foam", line: "Right under an officer's nose." }, popcorn: { pic: "popcart", line: "It rained popcorn." }, busy: { pic: "gus", line: "Pat, Mo, Gus and Ines, all at once." }, rats: { pic: "rats", line: "The cousins came to dinner." },
  duck: { pic: "duckpond", line: "The one with the crown." }, rings: { pic: "toss", line: "Clink." }, striker: { pic: "striker", line: "DING!" }, moles: { pic: "moles", line: "Bop, bop, bop, bop, bop." }, brake: { pic: "purse", line: "Stopped at the very top. What a view. What a purse." },
  jackpot: { pic: "drop", line: "One pulled, one caught." }, cameras: { pic: "camera", line: "Nothing to see here." }, door: { pic: "cash", line: "One on the button, one in the till." }, seesaw: { pic: "seesaw", line: "Up, and over." }, bucket: { pic: "jar", line: "Going up!" },
};

/** The story: the one line at the top of the screen. */
export const STORY: PrankId[] = ["snack", "wish", "hat", "lost", "ticket", "ride"];
export const STORY_LINE: Partial<Record<PrankId, string>> = { ...TRICKS, ride: "Ride in the front row" };
export const nextGoal = (s: GameState): PrankId | undefined => STORY.find((id) => s.w.pranks[id] < 0);
/** What tapping the story line says, from what's going on right now. */
export function storyMore(id: PrankId, s: GameState): string {
  const w = s.w, rs = s.raccoons, o = w.owner, st = w.stack, holding = (k: string) => rs.some((r) => r.holding === k);
  const price = st?.coat && rs[st.top].holding === "hat" ? s.t.ticket_price_gentleman : s.t.ticket_price;
  switch (id) {
    case "snack": return "Hold down the button above Grab, whatever it says, and you chitter. Do it near a guest with food and the food flies: catch it, or grab it off the ground.";
    case "wish": return st ? "Under the top basin? The top one of you takes the coins." : "There are coins in the fountain's top basin. Climb in together, then Stack: the top one can reach.";
    case "hat":
      if (holding("hat")) return "Got it! It belongs on the carousel, going round and round.";
      if (w.items.some((it) => it.kind === "hat")) return "His hat's loose! Get to it before he does.";
      if (o.mode === "lured") return "He's glaring at the spot. Get above him (the lamp post, then a jump to the carousel roof) and walk off the edge onto him!";
      return "Mr. Pembrook marches over to any racket. Make one up on the carousel's roof (climb the lamp post beside it, then jump), and drop in on him.";
    case "lost": return "The trench coat hangs behind the ticket booth, by the plaza, on Barb's beat. She can't resist a corn dog: drop one where she'll see it.";
    case "ticket":
      if (!st?.coat) return holding("coat") ? "Stack with your partner while one of you holds the coat, and you're wearing it." : "Back into the coat: pick it up, then Stack.";
      if (w.coins < price) return `Tickets cost ${price} coins and you have ${w.coins}. In the coat, you can sell snacks to guests with empty hands.${holding("hat") ? "" : " In Mr. Pembrook's hat it's cheaper."}`;
      return `Walk the coat to the ticket window, at the front of the booth: ${price} coins.`;
    case "ride": return "Walk the coat up to the ride operator at the back of the park. Don't misbehave where an officer can see!";
    default: return "";
  }
}

/** Kinds that aren't there any more (or not yet) when their scrapbook page is opened: a place to photograph instead. */
export const PIC_OF: Record<string, string> = { splat: "condiments", fart: "bush", beachball: "pavilion", gumballs: "snackstand", litter: "bins", ketchup: "condiments", overflow: "fountain", foam: "fountain", popcornmess: "popcart", tangle: "bins", brawl: "snackstand", rats: "bins", pinata: "pavilion", cash: "cage", jar: "crank", purse: "ferris", clipboard: "vetcart", bucket: "crank", bruno: "beargate", penguins: "poolgate" };
