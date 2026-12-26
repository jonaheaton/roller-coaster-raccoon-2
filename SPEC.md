# Roller Coaster Raccoon

**Pitch:** Two raccoons, one on each phone, sneak through a small theme park pulling off a list of pranks that take teamwork, ending with both of them stacked in a trench coat to buy a ticket for the roller coaster.
**Genre:** other (co-op stealth-mischief puzzle; mixes puzzle and party-multiplayer)
**Renderer:** three.js (3D), TypeScript, static site
**Time of day:** the park clock cycles through night, early morning, daytime, afternoon and early evening during a round (Decided, Jonah 2026-12-13). Every look has all five lightings, blended smoothly. Lamps and bulbs come on toward evening.
**Art direction:** Classic cel shading (Decided, Jonah 2026-12-14): bright saturated colours, three hard light bands, ink outlines, a painted stepped sky, round characters with drawn faces and squash-and-stretch acting; chunky readable shapes, three-quarter overhead camera that follows your raccoon; you can turn and zoom it (anything blocking the view fades out).
**Platforms:** Phone first, landscape. Desktop works too (keyboard or gamepad). Every build must be playable from a link on Jonah's phone.

## Player fantasy
You and a friend are the smartest, sneakiest raccoons in the park. Humans are a puzzle to be played with: you startle them, distract them, steal their hats and fool them. You feel clever together, never cruel.

## Core loop
1. Mess about, and look closer at whatever takes your fancy. One line at the top says where the story goes next; tapping it says more. (Until 2026-12-25: a notepad with a list of pranks.)
2. Scout the spot: where the guard looks, who is carrying what, what can be climbed.
3. Make a plan with your partner (one distracts, one acts).
4. Try it. A guard notices you, there's a chase, and you get away or get tossed out at the gate.
5. Payoff: the human reacts, the prank is ticked off, and it often unlocks a new trick or area for the next prank.

## First 30 seconds
- Tap Start. You're a raccoon in a dumpster behind the snack stand. Your partner pops out of the bin next to you (or, in solo, a second raccoon you can swap to).
- A guest walks by with a corn dog. The story line says "Snag a snack."
- The only button lit up is Chitter. Tap it: the guest jumps and the corn dog goes flying. Catch it. Coins pop, the line gets crossed out, and the guard turns around. Run.
- Within 30 seconds you've used two verbs, gotten a laugh and learned that guards are trouble.

## Session shape
- One park, one round of about 10 to 15 minutes with two players (about 20 with one).
- No timer and no game over. Getting caught means you're carried to the front gate and dropped, and you lose what you were holding (about 15 seconds lost).
- The round ends with the finale: both raccoons stacked in a trench coat, riding the roller coaster in the front row while the guard watches, baffled.
- Why play again: a shuffled guard route and guest set each round, a "how fast can we do it" time on the results card, and later, new parks.

## Progression
- Within a round, pranks chain: each solved prank leaves something permanent (a ladder down, a gate open, a new item) that later pranks need.
- Across rounds in the MVP: only a best time and a sticker book of solved pranks. Real progression (new parks, more tricks) is in Later.

## Controls
| Action | Touch | Mouse | Keyboard |
|---|---|---|---|
| Move | Left-thumb virtual stick | none | WASD / arrows |
| Sprint | Push stick to the edge | none | Shift |
| Jump / climb | Right button A (climb is automatic when jumping at a climbable edge) | none | Space |
| Grab / drop / use | Right button B (context label shows what it will do) | Click | F (E turns the camera) |
| Throw held item | Hold B, release | none | Hold E |
| Chitter | Right button C | none | X |
| Stack / unstack (with partner nearby) | Button appears when partners are close | none | R |
| Swap raccoon (solo only) | Swap button | none | Tab |
| Turn camera | Drag on the right half of the screen | Drag | Q / E |
| Zoom camera | 🔍 button (close, normal, far) or pinch on the right half (3 to 30 m); the camera also pulls back when you're high up and closes in in the tunnel and backlot | 🔍 button or wheel | none |
| Reset camera | Double-tap where there's nothing to look at | none | C |
| Look at something | Tap it (a label; tap that for its card) | Click it | L (again for the next thing), I for the card |
| What you carry | Tap the slot or a pocket | Click | I |
| Scrapbook | Tap the 📖 button | Click | N |
| Close a card | Tap the card | Click | Escape |

Phones work held sideways or upright (since 2026-12-15). Upright, the stick lives in the lower-left (the left 60% of the bottom 45% of the screen) and a drag anywhere else turns the camera; the HUD wraps under the round buttons, messages sit near the top, and the camera widens its view so you still see about as much to each side.

## Systems
- **Raccoons (two).** Same verbs: move, sprint, jump, climb, grab, throw, chitter, stack. Carry one item each in the mouth, and keys, keycard and ear tag in pockets.
- **Stacking.** When the raccoons are next to each other (stack_range), Stack (R) makes the one who pressed it climb onto the other's shoulders. The bottom one is the legs: it walks at stacked_walk_speed and can't jump, climb or grab. The top one is the hands and mouth: it grabs and chitters with stack_reach_bonus of extra reach, and its Jump hops it off. Either player's Stack button unstacks. In solo play the stick drives the bottom raccoon and the buttons act for the top one. If the two players push their sticks in opposite directions for stack_wobble_time, the stack topples. Barb catching either raccoon topples the stack.
- **Trench coat disguise.** Found mid-round (Lost property). A stack where either raccoon holds the coat wears it. Stacked raccoons in the coat count as a human: Barb's "?" doesn't fill for them and guests don't point. Misbehaving where Barb can see (grabbing anything except buying a ticket, chittering, unstacking, toppling) blows the disguise: the coat falls off, the stack topples and her "?" jumps to disguise_blown_suspicion. Unstacking anywhere drops the coat on the ground. Kids point and say "that man looks weird" as a joke with no effect.
- **Guards.** Two officers since Park 2.0 (Barb west, Dale east), each with a visible patrol route and a sight cone (the area she can see) shown on the ground. A "?" fills while she watches an undisguised raccoon. When it's full she chases, and she gives up after you're out of sight for a few seconds. If one catches you, you go in her sack and the animal-control van drops you in the dumpster alley outside the park a few seconds later (your partner can free you first).
- **Guests.** The crowd: the planner's named guests (about 1,300 over a week, up to ~180 in at once) follow their daily routines along the paths and through three gates. Within crowd_wake_radius of a raccoon a guest becomes a full guest (see The crowd and moods below). Chitter makes everyone nearby look and makes a startled guest drop food. Guests don't chase; they point, which pulls the guard over.
- **Named characters.** Mr. Pembrook (the pompous owner, has a hat) and the ride operator (lets only "humans" onto the coaster). Each has a routine the pranks play with.
- **Pranks.** Five hand-made pranks plus the finale. House rule to fix v1's repetition: each prank needs a different combination of verbs, has a locked thing you can see from the start, and ends in a human reaction. No filler tasks (no "dig 10 bins").
- **Online sync.** Host-authoritative: one phone runs the simulation and the other sends inputs and receives state, through the tiny relay from the adding-multiplayer skill.

## The pranks as built (2026-12-14, steps 3 to 5)
| Prank | Locked thing you can see | Verbs | Human reaction | Leaves behind |
|---|---|---|---|---|
| Snag a snack | Corn dog in a guest's hand outside the yard | chitter, catch or grab | Guest jumps, points "RACCOON!" | snack_coins |
| Make a wish | Coins glinting in the fountain's top basin, out of jump reach | stack, walk as a stack, top grabs | Barb's "?" if she sees two raccoons in a tower | wish_coins |
| Hat trick | Mr. Pembrook's top hat; he strolls round the carousel | chitter to lure him (he marches to the noise and glares), climb lamp to carousel roof, drop onto him to snatch the hat, drop it on the turning platform | Pembrook gasps, yells for Barb, then chases his hat round the carousel for owner_hat_chase_time | hat_coins |
| Lost property | A trench coat on a hook by the ticket booth's back door, which faces the plaza on Barb's beat | sneak or distract Barb, grab | none (quiet theft) | the coat |
| A ticket, please | The TICKETS window on the booth's south side | stack while holding the coat, walk to the window, top grabs to buy (needs ticket_price coins) | Clerk: "One adult, sir?"; an undisguised raccoon at the window gets "RACCOON!" and Barb hears it | a ticket |
| Finale | The ride operator at the coaster entrance: "Humans only" | walk the disguised stack with the ticket up to her | She waves them on; the stack rides the front car for finale_ride_time while Barb stares; results card | best time |

**What stolen things are for (2026-12-14, Jonah asked):**
- Corn dog: bait. Dropped where Barb can see it (corndog_lure_range, clear line), she goes and eats it for barb_snack_time, seeing nothing else.
- Ice cream: a slip trap. Whoever steps on it is down for slip_time. Barb lets go of a raccoon she's carrying; Pembrook's hat flies off; guests drop their food.
- Popcorn: crowd bait. Guests within popcorn_lure_radius wander over and crowd round for popcorn_gather_time.
- Selling: in the coat, the top raccoon sells a snack to a guest with empty hands for sell_coins (not misbehaving, like buying).
- Mr. Pembrook's hat worn with the coat makes a "gentleman": the ticket costs ticket_price_gentleman, and Pembrook does a double-take. Later: the gentleman gets into restricted areas, mistaken for the owner (Jonah, not planned yet).
- Tapping the story line shows the next step, based on what's happening.

Pembrook can be grabbed back from: if the hat ends up on the ground he walks over and puts it back on; if he gets within owner_reach of a raccoon holding it, low enough to reach, he snatches it back.

## Park 2.0 (built 2026-12-14 in four stages; map in docs/park2/, shared as the "Park 2.0 map draft" canvas)
Decided by Jonah (2026-12-14):
- Organic layout, not joined squares: winding paths, natural placement, real terrain. The park rises gently from the front gate toward a tall hill (Raccoon Ridge) in the north, with small ups and downs along the way. The terrain is for character, not gameplay.
- A creek with a footbridge, a bridge over the lake, tunnels (an old public one through the ridge, a staff one), and a sewer linking manholes, including a storm drain in the dumpster alley.
- The dumpster alley (start) is outside the fence. Proper front gate, plus a service gate.
- More height to use: climbable trees, many telephone poles with wires to cross, climbable ivy patches on the fence, plus the existing roofs and lamps. Bushes to hide in.
- Two officers: Barb (west beat) and a partner (Dale, east beat, minds the backlot door).
- Faster catches: the officer bags you on the spot, the animal-control van pulls up at the nearest stop and drops you in the alley (about 5 s). Your partner can free you before the van arrives (chitter or ice cream).
- Rides: Ferris wheel, drop tower and bumper cars, alongside the carousel and coaster. Carnival games spread across all areas: duck pond, ring toss (adds throwing), high striker, whack-a-mole.
- Restricted backlot: the gentleman (coat + Pembrook's hat) is waved through the staff door, or you come up through the sewer. Rooms: security office, ride control, Pembrook's office (cash box), maintenance shed.
- Two-raccoon puzzles: hold the door (button opens a timed gate elsewhere), Ferris wheel brake (stop the wheel with your partner's car at the top), drop tower jackpot (one pulls the lever, one catches what falls), eyes on the cameras (one watches the monitors and switches a camera off), seesaw launch, bucket lift. Solo play: a raccoon left sitting on a button keeps it pressed, and levers stay set for a while, so one player can swap and do both halves.

As built (stages 2 to 4):
- **Climbing:** telephone poles climb all the way up (push into one); the wires between them are tightropes at 4.6 m (the stick picks a wire and keeps you on it). Trees: climb the trunk and sit in the crown at 2.3 m. Officers never look up, so both are safe.
- **Hiding:** standing in a bush hides a raccoon from officers and cameras farther than bush_spot_distance (not with the coat). The fountain's foam does the same. The old tunnel's walls block the view in.
- **Lake and creek:** the lake bridge crosses the lake (fall in and you're put back on the shore, dazed). Small footbridges where paths cross the creek. The old tunnel is a short covered path by the bumper cars (shortened from the map so it doesn't block the coaster operator).
- **Sewer:** Grab at a manhole (when there's nothing else to grab) to go down. Underground, push toward a pipe to scurry to the next manhole (a short pause at each); Grab to climb out. Nobody sees you. The coat won't fit. One manhole comes up inside the backlot.
- **Rides:** Ferris wheel (stand on the deck, a car scoops you up; jump to get out), drop tower (stand on the ring), bumper cars (cars knock you over; coins turn up on the floor). Riding the wheel over the top or the tower down finds pocket change (ride_change_coins, once per ride_change_cooldown each).
- **Games:** duck pond (Grab the golden duck as it floats past), ring toss (take a ring from the peg, Throw: rings aim for the nearest bottle in front, shakier the farther away), high striker (land on the pad at striker_speed: jump off the mallet rack), whack-a-mole (hop on the table, land on mole_hits moles in mole_game_time). Each pays once as a side job, then a coin now and then.
- **Throwing:** a long press on Grab (G on a keyboard) throws what you hold; the button says Throw when you hold a ring. Thrown things fly in an arc (the hat can be thrown onto the carousel).
- **Backlot:** walled (too tall to climb). Ways in: the staff door opens for the gentleman (coat + Pembrook's hat: "Evening, Mr. Pembrook!") and for anyone inside (push bar) or an officer; the sewer; the seesaw. Two security cameras: a raccoon in view (not disguised) radios the nearest officer, however far.
- **The six two-raccoon puzzles** (side jobs, each pays once): hold the door (a raccoon on the yellow button keeps the office cage open; it shuts cage_hold_time after, too soon to run there yourself; the other grabs the cash box; the cage has a latch on the inside only, so nobody stays shut in), Ferris wheel brake (the brake lever in ride control stops the next car at the top; from a stopped top car, grab the balloon purse), drop tower jackpot (the jackpot lever drops the money bag after jackpot_delay; catch it or it bursts and an officer hears), eyes on the cameras (Grab at the security desk switches the cameras off for camera_off_time and shows where both officers are; sneak past one), seesaw launch (one on the end by the wall, the other drops on the far end from the crate at seesaw_stomp_speed; the launch lands you on top of the backlot wall), bucket lift (one in the bucket, the other turns the crank; step onto the tall shelf, grab the coin jar). Levers and the crank stay set for lever_hold_time, so one player can swap and do both halves.
- **Notepad:** gone since 2026-12-25 (see Looking closer).
- Not built: the staff tunnel (the sewer does its job).

## Foundations for Park 3.0 (built 2026-12-15, before any Park 3.0 content)
- **Movers** (src/sim/movers.ts): anything on a fixed track (coaster trains, the parade float, log boats, the animal-control van). A track is a list of points with a deck height, a closed loop or out-and-back, with optional stations where the train waits. Cars are round collision boxes; standing on one carries you (and turns you with it); standing in a car's way shoves you clear, and a car at mover_knock_speed or faster knocks you flying. Powered movers stop when their ride's power box is off. Defined in park-layout.json ("movers"); none in the park yet.
- **The park's schedule** (src/sim/schedule.ts): events at set park hours, each "soon" (warn hours before), "on" (len hours) or "off", all worked out from the sim clock so both phones agree. An event announces itself as it starts; the clock chip shows the next one ("· The parade 12:00 pm"). Defined in park-layout.json ("schedule"); none yet. One game hour is day_length_minutes / 24 real minutes (45 s).
- **Drawing budget:** `npm run perf` measures draw calls at 8 spots and 2 zooms. Fixed props are flattened, the shadow box follows the player, tiny props cast no shadows, and small things deeper in the fog than its far end are skipped (slower phones get thicker fog). Mean 383 draws, worst 633, down from 519 and 754.

## The Night Owl (Park 3.0 slice 1, built 2026-12-15)
- A suspended coaster looping 83 m over the plaza, past the food court (park-layout.json "night_owl"). Three open cars, each with one rider holding a snack, hang from an indigo box-beam rail; the train runs at owl_speed and waits owl_station_time at its station north of the fountain. It has its own power box by the station: switched off, the train stops where it is.
- **The rail is a path in the sky:** its top (7 m up) is a walkway. Six green supports and the station tower can be climbed all the way up (keep pushing into them); from a support, an arm leads onto the rail. Officers never look up, so the rail is out of their sight. Cars pass underneath, so walking the rail is safe; the cars only shove you aside (no knock-down) if you're in their way.
- **Side jobs:** *Drive-by snack* (on the rail, or anywhere within owl_snatch_reach of a passing car, Grab takes the rider's snack; riders buy new ones at the station), *Bombs away* (a snack dropped or thrown from skydrop_height or higher lands on the food-court bins: it feeds the rat chain), *Night Owl joyride* (step into a car from the station platform while the train waits, and stay aboard a whole lap).
- Dropping something while up high now lets it fall from where you are (held out over the edge), instead of placing it on the ground below. Things fall past ride cars.

## Wildside Zoo (Park 3.0 slice 2, built 2026-12-15)
- New land west of the lake and north of the alley (park-layout.json "zoo"); the fence now wraps it, and the old fence line between the lake and the Ferris wheel is gone, so the zoo opens onto the park through an arch by the lake. A loop path takes guests round it.
- **Monkey business:** Chitter in front of the monkey house: the monkeys shriek and pelt the path with monkey_peels banana peels, then rest for monkey_cooldown. Peels are slip traps (officers slip like on ice cream, and Dale still drops his keys) and can be carried and placed.
- **Penguin parade:** penguin feeding at feeding_hour_1 and feeding_hour_2 (on the park clock): a keeper leaves a fish bucket by the pool. Open the pool gate and carry the bucket within penguin_follow_range: the four penguins follow in a line, walking exactly where you walked (they wait below if you climb). Lead them to the fountain. Put the bucket down and they eat for penguin_eat_time, then waddle home along the same trail. Officers within penguin_notice_radius go to shoo them.
- **Caught on purpose:** the vet cart by the entrance has ear tags. Get caught wearing one: animal control takes you to the zoo's service gate and drops you in the quarantine pen inside the keepers' yard (not the alley). The pen latch lifts from inside; the yard gate opens from inside (from outside only with the keeper's keycard, clipped to the vet cart's clipboard; Dale's keys don't fit it).
- **Bear necessities (two raccoons, same moment):** inside the keepers' yard one raccoon holds the bolt lever up; the other lifts the bear gate's latch. Bruno ambles out at bear_speed and follows his nose: food on the ground within bear_smell first (a snack trail), then the food court, where he raids it for bear_raid_time (it closes like the rat panic, and the snack stand is left unattended). Guests within bear_panic_radius flee; both officers chase him the whole time. After bear_free_time he wanders home and the gate is bolted.
- Not built from the ideas: the Ladybug Loop kiddie coaster (coasters not picked yet), monkeys loose in the park, the penguins into the fountain or onto the carousel.

## Festival Green (Park 3.0 slice 3, built 2026-12-15)
- The front of the park moved south: the fence's south side now bulges out to z 42.8 and the front gate sits there, with the street, its telephone poles and wires, the animal-control van's front stop and the alley all extended to match. The old entry plaza and fountain are untouched; the gate path just got longer. New land between: Festival Green (park-layout.json "festival"), with a promenade and two loops.
- **Piñata party (stack):** a star piñata hangs in the party pavilion at 2.3 m, out of reach for one raccoon. The top of a stack whacks it (Grab, label "Whack piñata") pinata_whacks times and it bursts: pinata_coins_scattered loose coins rain down, and guests within pinata_crowd_radius dive in for pinata_crowd_time. A new piñata every day.
- **Dunk Dale (scheduled, noon to 2:30):** at dunk_hour Officer Dale walks to the charity dunk tank (fast, and seeing nothing on the way) and sits on the plank, waving at the crowd: blind. Throw anything at the red target (holding something in front of it, the button says Throw; aim assist within dunk_aim_range) and he goes in: his keyring flies out (a second way to Dale's keys, if he still has them), and he's in the water for dunk_wet_time before climbing back on. At the end he goes back on patrol. A brawl at the food court calls him away, but he goes back to the tank when it's over if his slot isn't. The bear or the lights going out ends his shift for the day.
- **Sticky situation:** crank the cotton-candy cart (needs the park lights on: a reason to put them back on after cutting them). A pink cloud of radius cotton_radius lasts cotton_time; an officer who walks into it is stuck fast for cotton_stick_time (blind, flailing, own lines). Leading one through it is the job.
- **Fireworks:** the fireworks rack goes off at fireworks_hour (9 pm) and every officer stops to stare up for fireworks_time (blind; guests stop too). Or light the fuse yourself at any time (coins), but there's one show's worth of rockets a day: light it early and there's no 9 pm show. The rack reloads each morning.
- Scenery: the stage, the gift shop, the balloon cart, flower beds, bunting, lamps, benches, bushes and three climbable trees on the green; outside, a row of houses with front gardens and picket fences, parked cars (both solid), street lamps, a bus stop, and a WELCOME! sign on the gate. The south boundary moved behind the houses.
- Not built from the ideas: the mascot costume, the weight-guessing booth, the parade float barn, and the cake becoming takeable after the piñata.

## The crowd and moods (built 2026-12-15 to 2026-12-18)
- **The crowd:** each day brings that day's planner guests (Sunday first; the day turns at 6 am). Far from both raccoons a guest walks its routine on the path network at guest_walk_speed (worked out from the clock on each phone, never sent between phones). Within crowd_wake_radius of a raccoon it becomes a full guest (startles, drops food, points, chases popcorn) and goes back to its routine once both raccoons are crowd_sleep_margin further away. Guests come and go by the front gate, the zoo gate (west) and the east gate; the side gates are turnstiles raccoons can't use. Up to 16 guests are drawn as full models (busy ones first, then the nearest); the rest are batched.
- **Power:** the park lights breaker (backlot, top of a stack) runs only the lamps, the cameras, the cotton-candy machine and the popcorn cart; with it off after dark, officers see only guard_dark_sight_range. Each ride (Ferris wheel, drop tower, bumper cars, Night Owl) has its own power box beside it that one raccoon can flip; the Ferris one strands its riders and sends both officers over. The phone wires' zapper has its own junction box on the alley pole (top of a stack). Not yet: locks on the boxes.
- **Keys:** Dale's keys open the manholes and the staff door. The keepers' yard opens with the keeper's keycard, clipped to the vet cart's clipboard (one per round).
- **Moods (first slice):** at mealtimes with no food anywhere (the snack stand's stock crate emptied, SOLD OUT until snack_restock_time, or the food court roped off for rats) the park goes hungry; after hangry_time, angry_share of guests turn angry and a brawl breaks out at the food court. Both officers rush over and see nothing there until it ends (brawl_time); another follows after brawl_gap while the park stays angry. Not yet: the other moods.

## Living park, slice 1: the cleanup crew (approved 2026-12-23; steps 1 to 3 built 2026-12-24: Pat and litter, Mo and ketchup, Gus with the fountain, his toolbox and the ride power boxes; steps 4 to 6 built 2026-12-25: soap and foam, the popcorn cart, Ines and the balloons)
Full design: docs/LIVING-PARK-1.md. Two janitors (Pat, Mo) and two mechanics (Gus, Ines) walk to messes and fix them. Five messes: litter, ketchup, fountain overflow, balloons, popcorn. Decided (Jonah):
- Workers grumble at raccoons. They never catch them and never call an officer.
- Raccoons don't slip or slow down in messes.
- A mess left alone lasts roughly 1.5 to 2.5 minutes, and always clears itself in the end.
- Mechanics switch a ride's power box back on about a minute after it's cut. They leave the park lights and the wire zapper alone.
- Ketchup is the fifth mess. The food fight waits for the moods slice.
- No chaos meter, no overall pressure.

**Built: all six steps.** As built:
- **The bins:** three solid bins in a row west of the stock crate, food pile in front of them (they used to be drawn inside the crate). Mischief with free paws (label "Tip bins"; it was on Grab until 2026-12-26) sends all three over at once. A loose snack or a guest's snack in reach comes first, and with something in your mouth it's still Drop. Not from a stack.
- **Litter:** the crash brings one officer within crash_hear_radius (further than a chitter carries), once. It starts at litter_start_share and spreads until somebody starts on it. Officers wade at wade_speed_share. Tipped bins are litter_rat_food of the rat_food_count snacks. No coins. At mess_max_time it clears itself; then mess_rest_time before the next.
- **Pat:** walks a loop from the entry plaza past the food court and round the west side of the snack stand to the lake path. Sees a mess within crew_notice_radius, or is told after mess_report_time; stares, walks over, sweeps for litter_fix_time while it shrinks, and stands the bins up one by one at the end. Grumbles at raccoons, never catches or reports them, never touches anything of yours. Slips on ice cream and peels, looks up at fireworks, looks round for a chitter, waits at the edge while the food court is roped off.
- **Ketchup:** the condiment table stands off the east end of the snack stand's counter, lower than the counter. A landing at ketchup_stomp_speed or more squirts it: a jump off the counter does, a hop on the table or a step down from the counter doesn't (the game says so). While you're dropping onto it that fast, stomp_drift takes most of your sideways speed, so a stick held down still lands on it; the way the stick points at that moment is where the ketchup goes. If the snack stand is in the way, it goes the nearest open way. The lane is ketchup_length by ketchup_width, and brings one officer in earshot, once.
- **Slipping (any slick mess):** officers and Mr. Pembrook slip, and slick_guest_share of guests, each once per mess. The usual things follow: a bagged raccoon tumbles free, Dale's keys fly, the hat flies, a guest's snack does. After that an officer tiptoes at tiptoe_speed_share. An officer who slips on the way to a brawl still goes on to it. Raccoons, the coat and the crew never slip in it, and no slip calls an officer.
- **Mo:** walks between the north-west of the fountain, the plaza and the lakeside path, pushing a cart. Mops ketchup from the far end back to the table for ketchup_fix_time, with the cart left a few steps off on dry ground, then fetches it. The cart carries a bar of soap (below).
- **Fountain overflow:** the duck pond's six plain ducks can be carried off (Grab: "Pick duck"; the golden one still wins the duck-pond job, also with full paws). At the fountain, "Plug drain" stuffs it in. Water spreads from the rim to overflow_radius over overflow_spread_time and brings one officer in earshot, once. It's a slick mess: everybody who slips does so once, raccoons never. fountain_wash_coins of loose change wash out, once a round. When Gus clears the drain (overflow_fix_time) or the mess times out, the duck goes back to the pond. A duck put down anywhere else goes home after duck_back_time; "Put back" returns one to the pond.
- **Gus:** walks between the bumper cars and the drop tower with a red toolbox. Clears the fountain's drain and switches ride power back on, nearest first. Puts the toolbox down within about 2 m while he works, on ground a raccoon can reach. Never catches or reports anybody.
- **Toolbox:** "Take tools" while it stands there, and the repair stops. He runs after it (toolbox_chase_speed) and takes it back from paws or from the ground, or after toolbox_chase_time pulls out a spare and carries on. Once per repair: after that he keeps it in hand. A story item in reach is always grabbed first. A toolbox left somewhere hopeless is brought back like the coat and keys, and it goes away after toolbox_time.
- **Soap:** every cart in the park has a bar of soap on it. Mo's is the only cart; Pat sweeps with a broom. While the cart stands on its own, within soap_reach, Grab is "Take soap" (free paws, and a story item in reach comes first). Mo complains and does nothing about it. One bar at a time: the cart has a new one once Mo is pushing it again and the old bar is used up, or has lain about for soap_time.
- **Foam:** soap in the overflow, by "Drop soap" while standing in the water, by throwing it in, or by leaving it where the water then reaches. The foam covers the water in foam_rise_time and shrinks and goes with it; it isn't a mess of its own, brings no second officer and pays nothing. A raccoon on the ground in it is hidden exactly as in a bush: from officers and cameras more than bush_spot_distance away, not with the coat, not in a stack. People still slip in the water, once each. On screen the foam dips round a raccoon, so its head and tail show, and the marker over yours turns orange.
- **Foam party (side job, once, foam_job_coins):** be hidden in the foam with an officer on their feet within foam_dare_range, for foam_dare_time. Not while any officer sees you or stands close enough to.
- **Popcorn cart:** stands on the grass between the Midway lane and Dale's beat, 2.9 m or more off every path. Solid; only a jump gets you on top of it. The lid is at its west end ("Hold lid"), the heat dial at the east end ("Heat: MAX"), each within popcorn_cart_reach (the dial a tenth less), from the ground or from on top; not in a stack, and anything loose to pick up comes first. With one raccoon on each for popcorn_hold_time without a break, it blows. Either order works, and a parked raccoon keeps holding when you swap. A raccoon that's holding stays put until the stick has been pushed for popcorn_grip_time, or Grab lets go; being caught or dazed lets go too. The dial needs the park lights on.
- **Popcorn:** the bang brings one officer within crash_hear_radius, once. Half lands at once, the rest over popcorn_spread_time, out to popcorn_radius. Officers wade at wade_speed_share, nobody slips, raccoons aren't slowed. popcorn_portions bags' worth land whole: normal popcorn, so guests who are near come for it. Mo sweeps it (Pat, if Mo's busy) for popcorn_fix_time. It pays nothing; the cart is empty until it's been cleaned up and mess_rest_time has passed.
- **Popcorn avalanche (side job for two, once, popcorn_job_coins):** the first time it blows.
- **Balloons:** the balloon cart on Festival Green holds its whole bunch by one knot, out of reach: the top of a stack undoes it ("Untie"), or a raccoon in mid-jump off the cart's top. They drift to the Night Owl's rail for balloon_drift_time and tangle right by the food-court bins. No officer comes. The train runs on till its middle car is there (within a lap) and stops dead; the riders' snacks land on the bins, where they count towards the rats' pile but never as Bombs away. A raccoon in a car stays in it and can get off or sit it out. When the last balloon's out the train runs on from where it stopped. If its power is cut it stands wherever it is, and comes round to the balloons once it's on again. A new bunch is up after mess_rest_time.
- **Ines:** walks round the south side of the carousel, toolbox in one hand and a long hooked pole in the other. Works on the balloons from the ground for balloon_fix_time. Her toolbox works like Gus's. She stays out of the food court while it's roped off, so rats keep the balloons up.
- **The rat chain:** nothing new, only rules meeting: balloons stop the train, the riders' three snacks are enough for the rats if the sewer's open, the food court is roped off, Pat and Ines wait outside, the litter and the balloons stay, and the till stands unattended.
- **Everyone's busy (side job, once, busy_job_coins):** Pat, Mo, Gus and Ines all with a job in hand at the same moment. On the way to it counts, and so does chasing a toolbox or waiting at the rope. The notepad's hint lists who's busy right now.
- **Ride power boxes:** a mechanic is told ride_box_report_time after a ride's power is cut (standing right there doesn't make it sooner), walks over and switches it on after ride_box_fix_time. A raccoon may switch it on first, and he turns round. If he's busy at the fountain it waits. Not a mess: no alert, no rest time, no time limit. The park lights and the wire zapper are left alone. No job needs a box to stay off (checked job by job, notes.md 2026-12-24).
- **Who does what:** each kind of mess has somebody whose job it is first (bins: Pat; ketchup and popcorn: Mo; fountain: Gus; balloons: Ines). A ride's power box is for whichever free mechanic is nearer. The other one shouts for them, and takes it only if they're busy. One worker a mess.
- **Code:** `src/sim/messes.ts` (a table entry for each kind of mess) and `src/sim/crew.ts` (one for each worker). Only the host runs them.

## Messing about (agreed 2026-12-25; first version built 2026-12-26)
Full design: docs/MESSING-ABOUT.md. Basic chaos before puzzles. Two changing buttons (Grab, and Mischief in Chitter's place), loose things all over that shove, spill and roll, a slot and pockets for what you carry, cards you open by tapping, a scrapbook of finds. The side-job list and the pop-up place hints go; side jobs become finds. Where this section and an older one disagree about hints, the notepad or Chitter, this one wins.

### The Mischief button (built 2026-12-26: `src/sim/mischief.ts`)
 A tap does what it says as the finger lifts; held for mischief_hold_time it's a Chitter anywhere. In this order:
1. **Chitter** (no other word) where only a chitter will do: by an officer with your partner in the sack; within mischief_pembrook_range of Mr. Pembrook while the hat trick isn't done, he has his hat and your paws are empty; in front of the monkey house until its job is done; in any stack; in the sewer or a ride car.
2. **Fart**, once, after eating a snack.
3. What you're holding, if somebody's right in front of you to do it to (Throw, Frisbee, Squirt, Slap, Boo!).
4. **Tip bins**, then the nearest thing to mess with.
5. What you're holding, with nobody in particular in mind (Eat, Wear, Squeak...).
6. A guest: Untie laces, or Pinch hat (a child's from the ground; anybody's from a jump, a bench or a crate).
7. Chitter.

One raccoon can do every one of them. Grab takes, carries, puts down and works fixed things; Mischief messes. "Tip bins" moved from Grab to Mischief. Soap (Take, Drop), the drain, the popcorn cart, the balloon cart's knot and the pinata stay on Grab until the two-raccoon jobs are converted.

**Loose things** (`src/sim/props.ts`): one set of rules, a table of kinds and a list of spots. A thing teeters (prop_wind_time), slides, rolls or falls, bounces off walls, knocks into lighter things, and trips anyone it hits faster than prop_trip_speed. Round and wheeled things go downhill (the hills as drawn; the plazas are level). A running raccoon bowls over signs and cones. Crates and hot-dog carts are solid: climb them, jump off them, ride them while a friend shoves. `weightAt(w, x, z, r, raccoons)` says how much is resting somewhere (raccoon 1, barrel 2.5, crate 3, cart 4), for buttons and levers later. `shove`, `bowl` and `leapClear` don't care who's asking, for the golf cart later. Idle crew stand things up again; otherwise they're put back once nobody's near. Loud ones bring one officer, then none for mischief_hush_time.

### Looking closer (built 2026-12-25; how to add to it: docs/LOOKING.md)
- **Held slot:** above the action buttons, a picture and name of what your raccoon has in its mouth; hidden when that's nothing. Tap it for its card. The arrow over the head is gone (Jonah took it for a picture of the item): a pale ring on the ground marks your raccoon, and the arrow comes back only for a moment after a swap and while you're in a bush or the foam.
- **Pockets:** Dale's keys, the keycard and an ear tag, one of each per raccoon, go in a pocket when picked up, caught in the air, or taken with full paws ("Pocket it"). The staff door opens, the manholes unlock and the keepers' gate opens as you walk up with the right one; for gate_unlock_pause after that Grab doesn't shut the gate again. Getting caught drops them all on the spot (an ear tag stays on, as before). "Put down" on the card sets one down in front, for a partner. They can't be thrown. Anywhere out of reach, they're brought back like the coat. The ticket shows in both raccoons' pockets; as before it belongs to the pair and is never lost or dropped.
- **Cards:** picture, name, a line or two, what Grab does. A card stays until it's tapped, the game goes on, and it keeps to the top of an upright screen. A "?" means one of the tricks this thing has a part in hasn't come off yet.
- **Tap the world:** a finger down and up within 280 ms and 10 px (220 ms and 7 px where the stick lives, which itself starts at 8 px) labels the thing nearest the tap, up to 42 m off. Drags, pinches and long presses don't. The label goes after 5 s.
- **Scrapbook:** what this phone's player has looked at, carried or worked, as pictures, and tricks pulled off with their coins. Kept in the browser between visits. Nothing undiscovered is listed or counted.
- **No instructions:** no place hints, no side-job list or counter, no announcements across the screen. Reactions to what you just did stay. The controls are shown once each by a ghost stick and a glow on the button.
- **Clues:** up to three things near you glint or steam at a time, until their trick is done; about every 14 s at most, somebody near says something useful. Every side job has both. With reduced motion switched on, glints hold still.
- Something sniffing under the drains is only heard by a raccoon within sniff_note_range of the food.

## Surprise and delight
- **The twist:** the oldest joke there is, "two kids in a trench coat", played straight as the core co-op mechanic. One player is the legs and the other is the hands and mouth, and the disguise breaks if you disagree about where to walk.
- Per-session moments: a kid waving at the "weird man", Mr. Pembrook chasing his hat as it rides around on the carousel, the guard doing a double-take when the coat walks past.

## Multiplayer and sharing
Online, host-authoritative. Player 1 taps "Play with a friend" and gets a link and QR code. Player 2 opens it on their phone and drops straight in, with no accounts. Solo works too: one player swaps between both raccoons, and the one you're not controlling stays put (and hides if it's in a bush). The two-player experience is the main design target.

## Tunables
| Name | Value | Unit | What it affects | Goal range (if known) |
|---|---|---|---|---|
| raccoon_walk_speed | 3.0 | m/s | Movement | 2.5 to 3.5 |
| raccoon_sprint_speed | 5.0 | m/s | Escapes | faster than guard_chase_speed |
| stacked_walk_speed | 1.8 | m/s | Trench coat and stack pace | 1.5 to 2.2 |
| jump_height | 1.2 | m | What's reachable without stacking | |
| stack_reach_bonus | 1.0 | m | Extra height when stacked | |
| coyote_time | 0.1 | s | Grace period to jump after walking off a ledge | 0.08 to 0.15 |
| jump_buffer_time | 0.15 | s | A jump pressed just before landing still happens | 0.1 to 0.2 |
| fall_gravity_multiplier | 1.6 | x | Falls faster than it rises, for snappier jumps | 1.3 to 2 |
| edge_pause_time | 0.18 | s | Walking pauses at a drop before going over (running doesn't) | 0.1 to 0.3 |
| climb_hold_time | 0.25 | s | Pushing into a climbable wall this long climbs it | |
| climb_over_time | 0.14 | s | Smooth scoot onto the top after climbing | |
| move_accel_time | 0.07 | s | Time to reach full speed or stop | |
| barb_start_stop | 4 | stop | Which stop on her beat Barb starts a round at: 4 is by the Ferris wheel, about 40 s from the first snack | |
| guard_walk_speed | 1.6 | m/s | Patrol pace | |
| guard_chase_speed | 4.2 | m/s | Chase tension | below sprint speed |
| guard_sight_range | 8 | m | Detection | 6 to 10 |
| guard_dark_sight_range | 3.5 | m | Detection on a dark night (night, park lights breaker off) | 2 to 5 |
| dark_from, dark_until | 20.5, 5.5 | hour | The hours when cutting the park lights makes the park dark | |
| guard_sight_angle | 70 | degrees | Width of the sight cone | |
| notice_fill_time | 1.5 | s | Time for "?" to fill on an undisguised raccoon at mid range (faster up close) | 0.5 to 1.2 |
| disguise_blown_suspicion | 0.75 | 0..1 | Barb's "?" jumps to this when she sees the coat misbehave (replaces disguise_misbehave_fill_time) | |
| chase_give_up_time | 5 | s | Out of sight before the guard quits | 3 to 7 |
| catch_distance | 0.8 | m | Guard grab range | |
| caught_bag_time | 3 | s | In the officer's sack before the animal-control van takes you to the dumpster alley (Park 2.0; was a 12+ s carry to the gate) | 2 to 5 |
| rescue_radius | 2.5 | m | Your partner chitters this close to the officer holding you and she drops the sack | |
| chitter_radius | 7 | m | Who looks | |
| chitter_cooldown | 3 | s | Spam limit | |
| guest_count | 1 | guests | The game's own scripted guests (the corn-dog guest by the gate); everyone else is the crowd | 1 (15 = the old wandering guests, used by tests) |
| crowd_size | 1 | × planner week | How many of the planner's guests come (1 = as planned, ~150-190 in at once on weekend afternoons) | 0 to 3 |
| crowd_wake_radius | 8 | m | A crowd guest this close to a raccoon becomes a full guest (snacks, startles, points, popcorn) | 6 to 12 |
| crowd_sleep_margin | 4 | m | It goes back to its routine once both raccoons are this much further away | 2 to 6 |
| crowd_food_share | 0.3 | share | Woken crowd guests holding a snack | |
| crowd_back_on_route | 1.5 | m | An awake guest this close to its routine spot can go back to sleep | |
| crowd_give_up | 3 | s | An awake guest that can't get back to its route goes back to sleep anyway after this | |
| crowd_min_stay | 4 | s | A guest stays at a stop at least this long when the day has run ahead of them | |
| carry_capacity | 1 | item | Per raccoon | |
| prank_count | 5 | pranks | Plus the finale | |
| net_tick_rate | 20 | Hz | Host state updates | 15 to 30 |
| day_length_minutes | 18 | min | Real minutes for one full day-night cycle | Jonah chose 18 (2026-12-15) |
| start_hour | 7 | h | Park clock when a round starts (early morning) | Open: ask Jonah |
| carousel_spin | 0.35 | rad/s | How fast the merry-go-round turns; raccoons on the platform are carried round | Decided |
| guest_walk_speed | 1.4 | m/s | Guests walk the path network (a brisk walk, still well under raccoon speed) | Jonah chose 1.4 |
| first_guest_wait | 14 | s | The corn-dog guest waits outside the dumpster yard at the start | |
| food_eat_time | 40 | s | How long a guest's food lasts | |
| startle_time / startle_cooldown | 0.8 / 4 | s | A chittered-at guest freezes, then can't be startled again for a while | |
| point_time | 2.5 | s | A startled guest points and shouts "RACCOON!" (Barb hears it) | |
| fling_speed / fling_up | 3.5 / 5.5 | m/s | Startled food flies toward the noise and up, so it can be caught | |
| catch_reach / grab_reach | 0.85 / 0.9 | m | Catching flying food; grabbing food or snatching it from a hand | |
| ground_food_time | 45 | s | Dropped food disappears after this | |
| snack_coins | 5 | coins | Reward for Snag a snack | |
| guard_hear_radius | 13 | m | Barb comes to look at a chitter or a pointing guest | |
| guard_look_up_height | 1.6 | m | Barb never looks up: raccoons above this are invisible to her | |
| guard_reach_height | 1.0 | m | Barb can't grab raccoons standing higher than this | |
| suspicion_fade_time | 3 | s | A full "?" fades over this once you're out of sight | |
| guard_pause_time / guard_search_time | 2.2 / 3 | s | Barb's look-around stops on her beat, and after investigating | |
| guard_ignore_time | 12 | s | After giving up on a raccoon she can't reach, she ignores it this long (unless it comes down) | |
| release_stun_time | 1 | s | Dazed after being put out at the front gate | |
| guard_stare_time | 4 | s | She glares at a raccoon she can't reach ("?" stops short of "!"), then ignores it for guard_ignore_time | |
| guard_release_grace | 6 | s | After being put out at the gate, Barb won't notice that raccoon this long (she heads to the far end of her beat) | 4 to 8 |
| stack_range | 1.3 | m | How close the raccoons must be to stack | |
| stack_height | 0.5 | m | How far above the bottom raccoon's feet the top one sits | |
| stack_wobble_time | 1.2 | s | Opposite sticks this long topple the stack | 0.8 to 2 |
| wish_coins | 10 | coins | Reward for Make a wish | |
| hat_coins | 5 | coins | Reward for Hat trick | |
| ticket_price | 15 | coins | Snack + wish pay for it; the hat is spare change | |
| owner_walk_speed | 1.0 | m/s | Mr. Pembrook's stroll | |
| owner_lure_time | 6 | s | He glares at the spot a chitter came from this long | 4 to 8 |
| owner_hat_chase_time | 20 | s | He chases his hat round the carousel this long, then trudges off bareheaded | |
| owner_reach | 0.7 | m | He snatches his hat back from a raccoon this close | |
| owner_shock_time | 2 | s | He stands aghast after losing his hat: your head start | |
| owner_follow_time | 25 | s | He gives up looking for his hat (say, it's on a roof) and sulks | |
| hat_snatch_reach | 0.8 | m | A raccoon dropping past his head (from 1.85 m or higher: a lamp or a roof, not a jump off a bench) this close takes the hat | |
| window_reach / operator_reach | 1.5 / 1.8 | m | How close the stack must be to buy a ticket / to board | |
| finale_ride_time | 14 | s | The coaster ride before the results card | |
| ticket_price_gentleman | 10 | coins | Coat + Pembrook's hat | |
| corndog_lure_range | 7 | m | Barb smells a dropped corn dog | |
| barb_snack_time | 10 | s | Barb eating it, oblivious | |
| slip_time | 2.5 | s | Down after stepping in ice cream | |
| popcorn_lure_radius / popcorn_gather_time | 6 / 8 | m / s | Guests crowd round dropped popcorn | |
| mischief_reach / mischief_guest_reach | 1.15 / 1.2 | m | From a thing's edge; from a guest | |
| mischief_gap / mischief_hold_time | 0.3 / 0.35 | s | Between goes; held this long it's a Chitter | |
| mischief_pembrook_range | 5 | m | Near him the button stays Chitter until the hat trick is done | |
| mischief_hush_time | 12 | s | After a racket brings an officer, no other does | about 1 catch in 8 min of messing about |
| mischief_aim_range / frisbee_speed | 5 / 8 | m / m/s | Somebody this close in front gets it; how fast a hat flies | |
| prop_wind_time / prop_speed_max / prop_trip_speed / prop_bowl_speed | 0.13 / 6 / 1.1 / 4 | s / m/s | Teetering; as fast as anything goes; faster trips people; a raccoon this fast bowls light things over | |
| prop_slope_pull / prop_roll_time / prop_bounce / prop_hit_keep | 5 / 6 / 0.4 / 0.72 | m/s² / s / share / share | Downhill; before it slows for good; speed kept off a wall, and after a knock | |
| prop_shake_time / pigeon_time / balloon_whizz_time | 1.3 / 9 / 2.8 | s | Shaken things; until the pigeons are back; a balloon letting go | |
| props_moving_max | 10 | things | Moving at once | |
| prop_lie_time / crew_tidy_range / crew_tidy_time | 5 / 9 / 1.4 | s / m / s | Before the crew bother; how far they'll go; to stand it up | |
| prop_back_time / prop_back_max / prop_back_range | 40 / 110 / 9 | s / s / m | Put back with nobody in range; whoever's watching (never a crate or cart with a raccoon about) | |
| spill_time / spill_slips | 16 / 4 | s / people | Gumballs and ketchup splats | |
| squirts / squirt_range / squirt_wipe_time | 3 / 2.8 / 1.4 | / m / s | To a bottle; reach; an officer wiping their face | |
| fart_radius / fart_time | 5 / 3.5 | m / s | Who clears off; for how long (and officers don't notice you) | |
| rustle_range / splash_range / tree_hat_share | 6 / 2.8 / 0.2 | m / m / share | Who comes to look; who gets wet; shaken trees that drop a hat, not an acorn | |
| stuff_back_time / stuff_lie_time | 45 / 60 | s | Bottles come back; hats, acorns and bottles lie about | |
| sell_coins | 3 | coins | Selling a snack in the coat | |
| bush_spot_distance | 2.5 | m | An officer this close sees a raccoon hiding in a bush | |
| sewer_speed / manhole_reach | 6 / 0.9 | m/s / m | Scurrying along the pipes; how close to a manhole Grab goes down | |
| ferris_turn_time | 48 | s | One turn of the Ferris wheel | |
| ride_change_coins / ride_change_cooldown | 2 / 45 | coins / s | Pocket change riding the wheel over the top or the drop tower down | |
| bumper_speed / bumper_coin_time | 2.2 / 12 | m/s / s | Bumper cars; coins turn up on the floor (at most 3) | |
| duck_coins / rings_coins / striker_coins / moles_coins | 4 / 5 / 4 / 5 | coins | First win at each carnival game (later wins: 1 coin) | |
| throw_speed / throw_up | 4.5 / 4.5 | m/s | A throw with no target | |
| toss_wobble | 0.11 | m per m | Ring toss miss distance per metre thrown | |
| striker_speed | 11 | m/s | Landing speed on the pad that rings the bell | |
| mole_game_time / mole_hits / mole_up_time | 15 / 5 / 1.0 | s / moles / s | Whack-a-mole | |
| lever_hold_time | 12 | s | Levers and the crank stay set (lets one player swap and do both halves) | |
| jackpot_delay / jackpot_coins | 3 / 12 | s / coins | Between pulling the lever and the bag dropping; the catch | |
| brake_coins / cash_coins / jar_coins / cameras_coins / seesaw_coins | 10 / 20 / 8 / 3 / 3 | coins | The other two-raccoon puzzles | |
| camera_range / camera_angle / camera_off_time | 8 / 70 / 20 | m / deg / s | Security cameras | |
| cage_hold_time | 1.0 | s | The office cage stays open after the button is let go | |
| office_latch_reach / office_latch_time | 1.3 / 2.5 | m / s | Inside the office, Grab this close to the cage lifts its latch; how long it then stays open | |
| seesaw_stomp_speed / seesaw_launch_speed | 9.5 / 12.8 | m/s | Landing speed on the far end that launches; launch speed | |
| feeding_hour_1 / feeding_hour_2 | 10.5 / 15.5 | park hour | Penguin feedings (1.5 game hours each) | |
| penguin_speed / penguin_follow_range / penguin_eat_time / penguin_notice_radius / penguin_coins | 2.4 / 6 / 6 / 12 / 4 | m/s / m / s / m / coins | Penguin parade | |
| monkey_cooldown / monkey_peels / monkey_coins | 20 / 3 / 2 | s / peels / coins | Monkey business | |
| bear_speed / bear_smell / bear_eat_time / bear_free_time / bear_raid_time / bear_panic_radius / bear_coins | 2.0 / 14 / 3 / 100 / 30 / 8 / 6 | m/s / m / s / s / s / m / coins | Bruno loose | |
| tagged_coins | 3 | coins | Caught on purpose | |
| joyride_share | 0.75 | share of a lap | A Night Owl ride this long counts as the joyride (boarding about 3 s late still counts) | |
| blackout_coins | 3 | coins | First time the park lights go out (Lights out) | |
| stuck_coins | 3 | coins | First time the Ferris wheel's own power is cut (riders stuck) | |
| snack_stock | 6 | snacks | In the snack stand's stock crate; all gone and the stand is SOLD OUT | |
| snack_restock_time | 120 | s | Until a sold-out stand is restocked | |
| lunch_from / lunch_until, dinner_from / dinner_until | 11.5-14, 17.5-19.5 | hour | Mealtimes: guests want food | |
| hangry_time | 12 | s | Mealtime with no food before hungry turns angry | |
| hunger_recover | 3 | × | Hunger fades this many times faster than it builds once there's food or the meal is over | |
| brawl_rush | 1.6 | × walk speed | Officers hurrying to a brawl | |
| brawl_scatter | 4 | m | Guests this close to a brawl startle and drop their snacks | |
| angry_share | 0.5 | share | Guests who turn angry | |
| brawl_time / brawl_gap | 25 / 15 | s | Officers busy at a brawl; breather before the next | |
| hangry_coins | 4 | coins | The first brawl | |
| pinata_whacks / pinata_coins / pinata_coins_scattered / pinata_crowd_radius / pinata_crowd_time | 3 / 4 / 6 / 14 / 9 | whacks / coins / coins / m / s | Piñata party | |
| dunk_hour / dunk_coins / dunk_wet_time / dunk_target_r / dunk_aim_range / dunk_wobble | 12 / 4 / 7 / 0.5 / 7 / 0.04 | park hour / coins / s / m / m / m per m | Dunk Dale (the event lasts 2.5 game hours) | |
| cotton_time / cotton_radius / cotton_stick_time / cotton_coins | 20 / 3.2 / 12 / 3 | s / m / s / coins | Sticky situation | |
| fireworks_hour / fireworks_time / fireworks_coins | 21 / 15 / 5 | park hour / s / coins | Fireworks | |
| owl_speed / owl_station_time / owl_snatch_reach | 6 / 6 / 1.3 | m/s / s / m | Night Owl train speed, wait at its station, how close a car must pass to snatch | |
| snatch_coins / skydrop_coins / joyride_coins / skydrop_height | 3 / 3 / 2 / 3 | coins / m | Night Owl side jobs; how high a drop counts as bombs away | |
| rail_drop_reach | 1.3 | m | How far over the side a raccoon on the Night Owl's rail holds what it drops, so it always falls | |
| clipboard_reach | 0.9 | m | Round the vet cart's clipboard: Grab takes the keycard here, an ear tag elsewhere at the cart | |
| mover_knock_speed / mover_knock_up / mover_knock_stun | 2.5 / 3.5 / 0.8 | m/s / m/s / s | A ride car this fast knocks a raccoon in its way flying, this high, dazed this long | |
| crew_walk_speed / crew_notice_radius / crew_look_time | 1.6 / 10 / 2 | m/s / m / s | The crew's pace; how close they see a mess; how long they look round (a chitter) or stare (a fresh mess) | |
| crew_pause_time / crew_spot_time | 4 / 6 | s | At each stop of the route; in one spot while sweeping | |
| crew_grumble_radius / crew_grumble_gap | 3.5 / 9 | m / s | A raccoon this close gets grumbled at, this often at most | |
| mess_report_time / mess_max_time / mess_rest_time | 20 / 240 / 30 | s | Until the crew is told; until a mess clears itself; before the same kind again | |
| mess_finish_share | 0.85 | share | Of the work that is cleaning; the rest is standing the bins up | |
| crash_hear_radius | 25 | m | An officer this close hears the bins go over | tipping bins as a lure |
| wade_speed_share | 0.6 | × speed | Officers in litter | |
| ketchup_stomp_speed / stomp_drift | 9.5 / 0.35 | m/s / share a tick | Landing this fast squirts it; sideways speed kept while dropping onto it (1: no help) | |
| ketchup_length / ketchup_width / ketchup_fix_time | 6 / 1.2 / 45 | m / m / s | The lane; Mo's work | |
| overflow_rim / overflow_radius / overflow_start_share / overflow_spread_time | 3 / 7 / 0.1 / 10 | m / m / share / s | Water from the fountain's rim out to here; how much at once; until it's all there | |
| overflow_fix_time / fountain_wash_coins | 90 / 4 | s / coins | Gus's work on the drain; loose change washed out, once a round | |
| gate_unlock_pause | 0.75 | s | After the keycard opens the keepers' gate by itself, Grab doesn't shut it again for this long | 0.4 to 1.5 |
| sniff_note_range | 14 | m | How near a pile of food a raccoon has to be to hear the rats | 8 to 25 |
| soap_reach / soap_time | 0.9 / 60 | m / s | To take soap off a parked cart; until a bar left lying is gone | |
| foam_rise_time / foam_dare_range / foam_dare_time / foam_job_coins | 5 / 6 / 1 / 4 | s / m / s / coins | Until the foam covers the water; Foam party: how near an officer, for how long, and what it pays | |
| balloon_reach / balloon_drift_time / balloon_fix_time / balloon_count | 1.3 / 6 / 60 / 14 | m / s / s / balloons | To get at the knot; until they're in the rail; Ines's work; drawn | |
| busy_job_coins | 6 | coins | Everyone's busy | |
| popcorn_hold_time / popcorn_grip_time / popcorn_cart_reach | 4 / 0.6 / 1.15 | s / s / m | Lid and heat together this long; how long the stick must be pushed to let go; from how far you can hold on | |
| popcorn_radius / popcorn_start_share / popcorn_spread_time / popcorn_fix_time | 5 / 0.5 / 8 / 50 | m / share / s / s | How far it goes; how much lands at once; until it's all there; a janitor's work | |
| popcorn_portions / popcorn_max_pieces / popcorn_job_coins | 4 / 30 / 4 | items / pieces / coins | Bags' worth to pick up; clumps drawn; Popcorn avalanche | |
| duck_reach / duck_back_time | 1.0 / 45 | m / s | To pick up a duck; until one left lying goes home | |
| toolbox_reach / toolbox_chase_time / toolbox_chase_speed / toolbox_time | 0.8 / 20 / 2.0 / 45 | m / s / m/s / s | Taking it; how long and how fast he comes after it; until a dropped one is gone | |
| ride_box_report_time / ride_box_fix_time | 45 / 15 | s | Until a mechanic is told of a cut ride; his work at the box | on again in 67 to 85 s if he's free |
| slick_guest_share / tiptoe_speed_share | 0.2 / 0.7 | share / × speed | Guests who slip; officers who already have | |
| bin_tip_reach | 1.0 | m | From a bin, Mischief tips the lot | |
| litter_fix_time / litter_radius / litter_start_share / litter_grow_time | 90 / 2.6 / 0.45 / 45 | s / m / share / s | Pat's work; how far it spreads; how much lands at once; until it's all there | a mess left to Pat lasts 1.5 to 2.5 min |
| litter_max_pieces / litter_rat_food | 24 / 2 | pieces / snacks | Drawn; what tipped bins are worth to the rats | |

## Balance goals
- Time to first prank: under 60 s.
- Full round with two players: median 10 to 15 min. Solo: under 25 min.
- Catches per round: 3 to 8 (tense but not frustrating).
- Each prank solved by at least 70% of playtesters without hints, and never solved by accident in under 10 s.
- No two pranks share the same solution pattern (checked by hand in a prank review table).
- 30 fps or better on Jonah's phone with 15 guests.

## MVP scope
- One compact park block: dumpster yard, snack stand, fountain plaza, carousel, ticket booth and the coaster entrance, with the coaster visible on the skyline from the start.
- Two raccoons with the verbs above, including stacking.
- One guard, about 15 guests, Mr. Pembrook and the ride operator.
- Five pranks and the trench coat finale, roughly:
  1. **Snag a snack:** chitter to startle a guest, catch the flying corn dog (teaches chitter and catching).
  2. **Make a wish:** stack to reach coins in the fountain's top basin while the guard looks away (teaches stacking).
  3. **Hat trick:** one raccoon lures Pembrook under the carousel awning, the other drops from the roof and steals his hat, and the hat ends up riding the carousel (teaches climbing, luring and throwing).
  4. **Lost property:** distract the guard so your partner can slip into the booth's back door and find the trench coat (teaches distraction teamwork).
  5. **A ticket, please:** stacked in the coat, buy a ticket with the fountain coins without the disguise breaking (teaches the disguise).
  6. **Finale:** get past the ride operator and ride the coaster in the front row.
- Online two-phone play via link or QR, plus solo swap mode.
- Touch controls on phone in landscape, keyboard on desktop.
- Every commit deploys to a preview URL that Jonah can open on his phone, with an in-game "send feedback" note button.
- Placeholder low-poly art and simple sound effects (generated in code).

## Later
- More parks or districts, and the open world from v1
- Hunger, food economy, money spending, inventory upgrades
- More guards with memory and personalities, guard routines per day
- Pigeons, possums, other animals
- Buying and running rides, the whole park-ownership arc
- More disguises and costume pieces
- Guards that learn your tricks across rounds
- Replays and shareable clips
- 3 or 4 players
- Daily seeded park variant
- Music beyond simple loops
- Portrait-mode controls

## Risks
1. **3D movement and climbing feel bad with touch controls.** Check: playtest the greybox park on Jonah's phone in week one, before any prank is built. Fallback: auto-climb, generous ledge grabs, a slightly higher camera.
2. **Online sync is flaky on phones (lag, disconnects, physics drift).** Check: get two phones moving in the same park first, before gameplay content. Keep physics simple (kinematic movement, no ragdolls) and let the host decide everything.
3. **Pranks feel samey or confusing again.** Check: run the prank review table (verbs used, the locked thing you can see, the reaction) before building each prank, and get Jonah's "fun or not" verdict on each one from his phone before starting the next.

## Changelog
- 2026-12-26: Built the mischief half of Messing about: the Mischief button and loose things round the gate, the plaza, the fountain, the snack stand and the Midway. Differs from the design: while you're holding something, a thing beside you comes before Eat, Wear and the like (else a snack in your mouth would switch the whole park off); somebody in front of you still comes first. Pigeons were added where the walks cross and nothing can stand. The bench tips whoever's by it, since nobody sits on benches yet. With 5c: crates and carts can be climbed and used as weights, and nothing in it needs a partner.
- 2026-12-25: Decided (Jonah): lean into two players each doing their own thing; few times when raccoons must stack. This reverses the 2026-12-14 decision that two-raccoon teamwork is central. Stacking stays for the trench coat only (ticket and ride); every other job gets a one-raccoon way. Details: docs/MESSING-ABOUT.md 5c. Not built yet, so the older sections still describe the live game.
- 2026-12-25: Driving added to Messing about (Jonah asked for it): the park golf cart, built after the first version of the Mischief button. One raccoon drives it normally; the other can ride along (Decided, Jonah).
- 2026-12-25: Built the looking half of Messing about: held slot, pockets, cards, tap anything, scrapbook, clues in the world; place hints, the side-job list and announcements are out. Differs from the design: the ticket shows as a pocket but can't be dropped (it belongs to the pair); keys and card can't be thrown; manholes and the keepers' gate open without Grab.
- 2026-12-25: Messing about agreed (Decided, Jonah, after playing the living park): a Mischief button that changes with everything, basic chaos all over, a held-item slot with pockets and tappable cards, a scrapbook, and no more side-job list or pop-up hints. Guest moods wait.
- 2026-12-25: Built step 6 of the living park, the last: the balloon cart's knot, the Night Owl stopped by balloons, Ines the second mechanic, and Everyone's busy (29 side jobs). That completes the slice. Differs from the design: "working at once" means a job in hand, walking to it included; the mechanics share the power boxes by who's nearer; the notepad says who's busy.
- 2026-12-25: Built step 5 of the living park: the popcorn cart, the popcorn avalanche and its side job (28 now). The park lights breaker runs the popcorn cart too, as the approved design has it (since 2026-12-18 it ran only the lamps, the cameras and the cotton candy). Differs from the design: the cart stands 5 m east of its place on the map, because Dale's beat, a Night Owl support and the rail overhead were too close to the old one; a raccoon holding the lid or the dial grips it, so a thumb that's slow off the stick doesn't let go.
- 2026-12-25: Built step 4 of the living park: soap on Mo's cart, foam in the fountain's overflow, and the side job Foam party (27 side jobs now). Differs from the design: only Mo's cart has soap, since Pat has no cart, and the hint says so; hiding under an officer's nose has to last a second (foam_dare_time), so that it can't happen by accident as the soap goes in.
- 2026-12-24: Built step 3 of the living park: ducks you can carry, the fountain overflow, Gus the mechanic, his toolbox, and rides switched back on. Differs from the design: with Ines not built Gus does all the mechanics' work alone; the spare toolbox comes out on the spot instead of being fetched; a cut ride is only reported after 45 s even if Gus is standing beside it; ride boxes have no time limit of their own.
- 2026-12-24: The bins' crash carries further (crash_hear_radius 25 m; it was guard_hear_radius, 13 m), so tipping them works as a lure and officers do wade through the litter. Jonah left the choice to Claude.
- 2026-12-24: Built step 2 of the living park: the condiment table, ketchup lanes, slipping once per mess, and Mo with a cart. Differs from the design: ketchup is Mo's job first and the bins Pat's, rather than whoever is nearest (Pat is almost always nearer to both, so Mo would have stood idle); only Mo has a cart; the drop onto the table is helped a little. Barb now walks round the table on her way past the counter, and one bush by the fountain moved 2.5 m north, off the lane.
- 2026-12-24: Built step 1 of the living park (docs/LIVING-PARK-1.md): tipping the food-court bins, litter, and Pat the janitor. Differs from the design in small ways: one tug tips all three bins; Pat notices a mess at once within 10 m, so near the food court the head start is about 6 s, not 10 to 25. Moved to make it work: the bins (out of the stock crate; the food pile is now at -14.9, 12.3, radius 2.0 instead of 1.8), the roped-off circle (1 m west, so the bins are in it), one tree and one bush (west, out of the camera's way).
- 2026-12-24: Decided (Jonah): a fast finish stays possible. Someone who knows the park can snatch 15 coins, the coat and the ticket and be on the coaster in little over a minute (the lab's speedrunner: 73 s when this was decided, 65 s since Barb starts farther away and no longer catches it); no minimum time, no extra gate. The side jobs are there for those who stay.
- 2026-12-24: Decided (Jonah): the first snack should usually come off. Barb starts the round at the fourth stop on her beat, by the Ferris wheel, instead of right beside the first guest, and reaches the plaza about 40 s in (new tunable barb_start_stop). Her beat, speed, sight and catching are unchanged.
- 2026-12-24: Decided (Jonah): a raccoon shut in Mr. Pembrook's office can let itself out: the cage has a latch on the inside ("Lift latch"), no partner or item needed. Getting in still takes a partner on the button. New tunables office_latch_reach, office_latch_time.
- 2026-12-24: Decided (Jonah): a brawl only interrupts Officer Dale's dunk-tank shift. When it's over he goes back, as often as it takes, until 2:30. (Before, the first brawl ended it for the day.) The hint now says noon to 2:30.
- 2026-12-24: Bug fixes from the robot playtest lab (no change to the design). With free paws, a story item in reach (coat, hat, keys, keycard, fish bucket) comes before anything fixed that Grab could work; in the coat, buying the ticket still comes first. Raccoons can't leave the park and its streets. Tall walls stop thrown things. Raccoons slide along slanted walls that can't be climbed. New tunables: rail_drop_reach (a drop from the Night Owl's rail always clears it), clipboard_reach (more room for the keycard at the vet cart).
- 2026-12-23: Living park, slice 1 approved (Jonah took the recommended option on all five decisions; see the section above and docs/LIVING-PARK-1.md). Its numbers join the tunables table as each step is built.
- 2026-12-18: Guest moods, first slice (from the planner): hungry and angry. At mealtimes, with no food to be had (the snack stand SOLD OUT, or the food court roped off for rats), the park goes hungry; after hangry_time a share of guests turn angry (fists up, "GRRR!"), and angry guests brawl at the food court: both officers rush over (it ends Dale's dunk shift early) and, in the thick of it, see nothing until it's over (brawl_time), then the next one after brawl_gap. New: the snack stand's stock crate (round its west side): Grab takes a snack, the last one makes it SOLD OUT until the delivery (snack_restock_time). New side job "Hangry park" (the planner's puzzle, built). A guest's mood isn't stored: it follows from the park's state and the guest's id. Not yet: the other moods (delighted, excited, sad, tired, scared beyond startles, grossed out) and their behaviours.
- 2026-12-18: The zoo yard has its own key: the keeper's keycard, on the vet cart's clipboard (one per round). Dale's keys now open only the sewer and the staff door.
- 2026-12-18: Power split (Jonah approved). Power is now three separate things: (1) the **park lights breaker** (backlot east wall, top of a stack) only runs the lamps, the cameras and the cotton-candy machine; off, the officers go to check it, and from dark_from to dark_until the park is dark: officers only see guard_dark_sight_range; (2) **each ride has its own power box** beside it (Ferris wheel, drop tower, bumper cars, Night Owl), one raccoon can flip it; cutting the Ferris wheel strands its riders and sends both officers there (new side job "Stuck at the top", stuck_coins); the backlot's Ferris brake and drop lever need that ride's power; (3) the **phone wires' zapper** has its own junction box high on the alley pole (top of a stack): off, the wires are safe and nothing else changes. Not yet: locks on the boxes (the planner's motor house and its ways in).
- 2026-12-15: Jonah's calls after trying the crowd: a park day lasts 18 real minutes (was 12); guests walk at 1.4 m/s (was 1.1); two more guest gates, a zoo gate (west) and an east gate, turnstiles in the fence that raccoons can't use; more early visitors (joggers, dog walkers, early families) from opening; each visit is a short plan (2 to 4 favourite things, different each day, plus a meal if they're in at mealtime) with real walking time, so guests now reach about 95% of their plans.
- 2026-12-15: The crowd. The planner's guests (about 1,300 named people over the week, each group with a routine) replace the 15 wandering guests. Far from both raccoons a guest follows its routine along the park's paths (worked out from the clock on each phone, never sent); within 8 m of a raccoon it wakes as a full guest (startles, points, eats, chases popcorn) and goes back to its routine once the raccoons leave. Each day brings that day's guests (Sunday first). Drawing: up to 16 full guest models (busy ones first, then the nearest; fewer on slower phones), everyone else batched in ~40 draws. Two-player: the host sends awake guests as compact arrays. Because a park day is 12 real minutes, guests walk at walking pace and reach about a third of their planned stops. Open for Jonah: the park is nearly empty for the first minutes (7-8:30 am).
- 2026-12-15: Planner: every guest is a named person with a personality and a routine that varies a little each day (not 18 regulars in an anonymous crowd). For the game this means many simulated guests; near-player guests can be fully simulated and distant ones cheaply.
- 2026-12-15: More of Jonah's direction, in the planner only: guests with moods (RCT-style) that drive their behaviour; guests filtering in and out by hour and day, named regulars with personalities; park hours 6 am to about 1:30 am; security that grows with incidents (two officers at first); chaos aimed at everyone, not only officers.
- 2026-12-15: Jonah's direction for the next big phase, captured in the planner (planning/plan.json), not built yet: (1) more restricted areas, each with its own ways in and its own controls, no master key; the sewer and the telephone wires are networks that open other areas once you're in; (2) split the blackout: the backlot breaker becomes park lights only, each ride has its own power (e.g. the Ferris motor house), and the telephone wires are booby-trapped with their own junction box, so disarming the wires turns nothing else off; (3) Dale's keys open only the sewer, the zoo yard gets its own keycard (the ear-tag pen route stays); (4) disguises and hats that unlock things (dress; police, mechanic's, janitor's, chef's, captain's caps; Pembrook's hat; propeller beanie) plus many new items (scuba gear, bolt cutters, grease, soap, bees, radio, honey...); (5) water rides (log flume with pump house, swan boats, submarine voyage, splash pad); (6) park staff on the Roller Coaster Tycoon model: mechanics fix broken rides, janitors clean messes, entertainers keep guests happy and are prank targets, Animal Control drives caught raccoons out and rounds up loose animals. Chaos is not a meter: each piece of chaos is a state that opens new things while it lasts and ends when the right staff member puts it right (or it wears off). Items 2 and 3 change how the built game works and need Jonah's go-ahead before building (approved and built 2026-12-18).
- 2026-12-15: Jonah: a planning system for puzzles without building them, with a weekly schedule ("Game always starts on Sunday"; toggles free but warn when impossible). New planning/ folder: plan.json (places, weekly events, world states, puzzle chains) and the puzzle planner artifact built from it (planning/README.md). The week itself (weekday events like Tuesday's school trip and Thursday's delivery) is design-only so far: the game still has one repeating day.
- 2026-12-15: Performance pass (Jonah). Daytime frames draw straight to the screen (no offscreen copy), shadows are redrawn every other frame with a 1536 map, small things drop out with distance by size, the ground's paths are merged, and sharp-screen phones start at 1.5x resolution and step up to 2x if they stay at 55+ fps. About a quarter faster at the same resolution in software-rendering tests, close to half on phones that stay at 1.5x.
- 2026-12-15: Jonah: more realistic bushes and trees, and two raccoons that look more different. Trees and bushes are now lumpy leaf clusters in three greens (shaded below, sunlit on top) on tapering trunks with root flares and limbs, in three kinds (broadleaf, pine, birch); climbable trees keep their sitting crook at 2.2 m with the crown above it. Raccoon 1 (orange scarf) is the classic grey, bigger and broader; raccoon 2 (teal scarf) is smaller, rounder and warm brown with a teal bobble hat and lighter tail rings.
- 2026-12-15: Jonah: play with the phone upright, not only sideways. Removed the "turn your phone sideways" block (and the pause that went with it); portrait layout and touch zones as in Controls. Also a polish pass: natural flower beds (Jonah found the first ones "bleh"), a pennant valance on the party tent, a bucket of softballs by the dunk tank (refilled by the attendant), and guests stop to watch the stage, the dunk tank and the party.
- 2026-12-15: Jonah: polish pass, then "work on the expanded front of the park" and "add some more scenery". Moved the front gate and street south and built Festival Green (Park 3.0 slice 3) with four jobs (Piñata party, Dunk Dale, Sticky situation, Fireworks), two new officer states (staring at fireworks; on dunk-tank duty) and scenery inside and across the street. The dunk tank and the fireworks are on the park clock; the piñata, the rockets and Dale's duty reset each day. Fence pieces that run along an ivy patch are now clipped where the ivy takes over (the ivy patch on the old south fence went with it; a new one sits on the alley fence).
- 2026-12-15: Built Wildside Zoo (Jonah: "work on the Woodside zoo next"), Park 3.0 slice 2, where the expanded map put it (northwest), without waiting for the open map questions. Four new jobs: Monkey business, Penguin parade (first use of the park clock: feeding times), Caught on purpose (ear tag, quarantine pen, keepers' yard), Bear necessities (two-raccoon lever and latch). The walk grid now covers x -62..68, z -42..46 and builds by marking cells round each obstacle.
- 2026-12-15: Jonah: the main breaker belongs in the staff area, not the alley. Moved it from the alley's telephone pole to the inside of the backlot's east wall (still too high for one raccoon: the top of a stack pulls it). Blackouts now need a way into the backlot first.
- 2026-12-15: Built the Night Owl (Jonah: "let's do the night owl coaster"), the first Park 3.0 slice: suspended coaster over the plaza, a walkable rail reached by climbable supports and the station tower, three side jobs (Drive-by snack, Bombs away, Night Owl joyride). The rail's cars only shove, never knock you down (the knock-down stays available for faster rides). Not built from the card: crossing between trains with the power on, and dropping a corn dog from a car (any drop from high up onto the bins counts).
- 2026-12-15: Jonah approved the Park 3.0 direction as a first draft (expanded map and coaster ideas on the puzzle-map whiteboard, pages 3 and 4; not fully reviewed) and asked to start on the foundations. Built: movers (moving platforms on tracks), the park's daily schedule of events, and a draw-call diet with a perf audit. No new content yet; the slice order is the Night Owl coaster, then the zoo, Spooky Hollow and Festival Green.
- 2026-12-14: Built three lanes of the puzzle map (Jonah approved power, keys and the rat chain). **Power:** the main breaker sits high on the alley's telephone pole (moved into the backlot on 2026-12-15, see above); only the top of a stack reaches it. It's a switch (Jonah's balance): power on, the rides and cameras run and the wires are live (walking a wire zaps you off, the pole caps are safe); power off, the wires are safe but the Ferris wheel, drop tower and bumper cars stop, the cameras and monitors go dark, and the first blackout sends both officers to the stuck Ferris wheel. **Keys:** the manholes start locked; Officer Dale's keyring flies off when he slips (ice cream's second use); using it on any manhole opens the whole sewer, and it also opens the staff door. **Rats:** rat_food_count snacks by the food-court bins, with the sewer open, bring rats up the nearest manhole; nearby guests panic and drop their food (which brings more rats), the food court is roped off for closed_time (longer while there's food), the snack stand is left unattended (raid the till once, then help yourself to snacks), then the rats go home. New side jobs: Blackout, Dale's keys, Rat panic. Jonah then asked to pause building and go back to design: the next step is a more ambitious puzzle design document with illustrations.
- 2026-12-14: Design direction (Jonah): items have an obvious use and a less obvious "aha" use, both rewarded; chaos should build on chaos (e.g. piled food draws rats, guests flee, part of the park closes); the wires and the sewer are unlocked over time (live wires until the power is cut, locked manholes until you find a key); and the puzzles live in a puzzle map kept outside the game: the "Roller Coaster Raccoon puzzle map" whiteboard (https://claude.ai/artifact/XMSjXkYh4aP4bVZaVwCqSK). Draft only, awaiting Jonah's edits.
- 2026-12-14: Decided (Jonah): the two-raccoon teamwork is central. Stacked, the bottom raccoon is the legs (moves) and the top is the hands (grab, throw, chitter, hop off), and solo players must swap between them (before, solo drove both halves at once). Puzzles should lean on this.
- 2026-12-14: Jonah, playing: wants zoom and finds the notepad too big. Decided (Jonah, from a brainstorm): a 🔍 zoom-preset button, a wider pinch range (3 to 30 m) and a smart camera (pulls back when high up, closes in in tight spots); the notepad folds into a small pill with the current goal (tap to open, folds itself after 9 s). Also: the raccoon now visibly walks: its walk cycle had never switched on (speed passed in metres per tick), and the gait is now stronger (trot when walking, bounding gallop when running, paws lift, waddle, nod) and follows the distance covered.
- 2026-12-14: Park 2.0 stages 2 to 4 built (Jonah: "let's begin work on steps 3-5", confirmed as stages 2, 3 and 4). See "As built" under Park 2.0: climbing poles, wires and trees, bushes, the sewer, the lake bridge and creek footbridges, the old tunnel, the Ferris wheel, drop tower and bumper cars with pocket change, four carnival games and throwing, the walled backlot with cameras and three ways in, and the six two-raccoon puzzles as side jobs on a second notepad page. Layout nudges from the draft map: Ferris wheel 1 m east and bumper cars 1.5 m south-east (a wire and the tunnel ran through them), the tunnel shortened, games moved off paths, backlot corner pulled in off the midway path. The staff tunnel was dropped.
- 2026-12-14: Park 2.0 stage 1 built. The park is now the approved map's layout: curving fence with a front gate, the dumpster alley and street outside (you start in the alley), winding paths, the lake (water you can't enter), Raccoon Ridge and gentle hills (drawn only: the rules measure height from the ground under each thing), the creek, ivy wall patches you can climb over the fence. Two officers: Barb (west beat) and Dale (east beat). A catch puts you in the officer's sack for caught_bag_time (3 s), then the animal-control van takes you to the alley; your partner can chitter at the officer (rescue_radius) or trip her with ice cream to free you. Officers ignore raccoons outside the fence. Not yet: bridges, tunnels, sewer, poles/wires, climbable trees, hiding in bushes (stage 2), the new rides and games (stage 3), the backlot (stage 4).
- 2026-12-14: Park 2.0 design decisions (see the Park 2.0 section): natural terrain with Raccoon Ridge, bridges, tunnels, sewer, more wires, two officers, animal-control van for quick catches, restricted backlot planned now, and six two-raccoon puzzles Jonah picked.
- 2026-12-14: Jonah's feedback after playing steps 3-5 and a brainstorm. Decided (Jonah): coat gets a proper shape, a shuffling walk, and Pembrook's hat completes it (gentleman's discount; restricted areas later). More money: pocket change from rides, carnival games, selling things back. More rides: Ferris wheel, drop tower, bumper cars, in a second area that isn't a square block: the park should feel organic (curving paths, some terrain/hills, natural placement), with games spread across all areas, not all in the new one. The dumpster alley moves outside the park with a proper front gate, and Barb puts you out through it. More climbing: trees, telephone poles with wires, climbable wall patches. Bushes to hide in. Hat trick needs better in-game hints (he had trouble). Built now (step A): coat look, hat on the coat, uses for stolen things, step-by-step notepad hints, round fountain collision (it was a square: thin air at the corners). Next (step B, Park 2.0): a layout map for Jonah's approval first, then the rebuild.
- 2026-12-14: Steps 3 to 5 (Jonah asked for stacking + Make a wish, Hat trick and the trench-coat finale after playtesting steps 1-2: "everything works well"). Built as in "The pranks as built": stacking (presser climbs on top; legs and hands split; opposite sticks topple it), Mr. Pembrook and his hat, the coat on the booth's back door, ticket window, ride operator, a coaster ride and a results card with best time. disguise_misbehave_fill_time replaced by disguise_blown_suspicion (misbehaving in view blows the disguise at once: clearer than a second meter). Throwing (hold B) is still not built: the hat goes onto the carousel by dropping it there.
- 2026-12-14: Barb balance from bot playtests. notice_fill_time 1.0 → 1.5 (SPEC and code were out of sync at 0.8/1.0). New guard_release_grace (6 s): after the gate she won't notice that raccoon, and walks back to the far end of her beat (bots were re-caught a median 5 s after release, 90% of all catches). Raccoons she can't reach get a hard stare ("?" stops at 80%) for guard_stare_time, then she ignores them; no more chase-and-give-up loops. Being blocked mid-chase now counts toward chase_give_up_time instead of an instant give-up. Bot catches per 10 min: careless walker 38.7 → 9.6, path-fleeing bot 6.0 (19/20 runs in 3–8), climber 5.8.
- 2026-12-14: Milestone "guests + Officer Barb" (Jonah asked for MVP pranks 1 and the guard together, plus a feedback button). 15 guests on a path network; chitter startles them, food flies and can be caught or grabbed; Snag a snack pays 5 coins; Officer Barb patrols, sees with a cone that walls block, never looks up, fills a "?", chases, carries you to the front gate (you drop your food), and gives up on raccoons she can't reach. Grab moved to F on keyboards (E turns the camera). In-game 📝 playtest notes post a prefilled GitHub issue or share. Adaptive quality steps for slow phones.
- 2026-12-14: Cel shading is the only look in the game UI (look button and title Look menu removed; other looks stay reachable by `?style=` for comparison). Jonah: controls feel pretty good, so risk 1 (touch movement and climbing) is largely retired pending friends' playtests.
- 2026-12-14: Classic cel shading is now the default look (Decided by Jonah); invite links carry the host's look so a friend joins in the same style. The merry-go-round now turns in the sim (carousel_spin) and carries raccoons standing on it.
- 2026-12-14: Classic cel shading added to the game as a playable look (`?style=cel`), ported from the samples: bright saturated palette, three-band toon shading, hard shadows, constant-width ink outlines, a stepped painted sky with clouds that follows the time of day, and a round-headed raccoon with drawn faces and squash-and-stretch acting driven by the sim state. The original look stays the default; a 🎨 button swaps looks in solo play. Choice still Open pending Jonah's playtest.
- 2026-12-14: Added realism research (8 styles) and three realism clips (cinematic, CCTV footage, miniature diorama): 18 samples, 28 catalog styles. Choice still Open.
- 2026-12-13: Built clips for all strong-fit and phone-cheap catalog styles (cel, anime on twos, paper cutouts, squishy physics, rubber hose, thick-line, low-res pixels, voxel): 15 samples total. Choice still Open.
- 2026-12-13: Jonah asked for a much wider set (about 20) after comparing Gemini's list. Research agents produced a 20-style catalog with reference games, pros, cons, build effort and phone cost (docs/style-research/). Added a Toy park (Sneaky Sasquatch-like) clip. Choice still Open: Jonah picks four to six for clips next.
- 2026-12-13: Jonah clarified he means animation style (shapes, proportions, motion), not palettes. Built samples of Pixar-style 3D, stop-motion, anime/Ghibli, flat graphic and hand-drawn sketchy at samples.html. Choice still Open.
- 2026-12-13: Pocket Retro rejected (Jonah). Added Attraction Poster, Claymation and Funny Pages after sub-agent research, for six looks to choose from: Toon, Diorama, Paper, Poster, Clay, Comic. Choice still Open.
- 2026-12-13: Graphics exploration. Jonah asked for 4 to 5 distinct looks; built Toon, Toy Diorama, Night Carnival, Paper Craft and Pocket Retro on new render-only park models. Then Decided (Jonah): every look gets night, early morning, daytime, afternoon and early evening versions, and the time of day cycles during the game. Night Carnival is now the night phase of every look rather than a look of its own. The clock comes from the sim tick so both phones agree. Which look to build on is still Open.
- 2026-12-13: Jonah's first phone playtest: joystick mostly natural, climbing a bit awkward ("sliding on things"), wants to control the camera, jumping needs more work. Decided (Jonah): player-controlled camera (turn, zoom, reset). Stack moved from Q to R since Q/E now turn the camera. Added movement-feel tunables.
- 2026-12-13: First draft, a fresh restart of the v1 Godot project. Changes from v1: phone-first web build, online two-player from day one, scope cut from an open world to one park block, pranks redesigned so each one is different.
