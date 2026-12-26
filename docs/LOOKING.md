# Looking closer: how it works, and where everything went

The "looking" half of docs/MESSING-ABOUT.md (sections 2 to 4), built 2026-12-25. Rules and numbers are in SPEC.md; this is the reference for the people who add things.

## Adding something new
- **A card:** a row in `CARDS` in src/ui/cards.ts, keyed by `kind`. A kind with no row still gets a name made from it and a line, never a blank.
- **Something to tap:** things in `w.items` and people are there already. A fixed thing goes in `FIXED` in src/ui/look.ts; anything else through `addLookables((state, me) => spots)`.
- **A loose thing** (a new kind in src/sim/props.ts): it can be tapped by itself; it needs a card under its kind with a `mischief:` line (the crate you can push is `bigcrate`, since `crate` is the ones by the dumpsters).
- **A picture:** things that `makeThing` can build are photographed by themselves; every other kind is photographed where it stands (`pic` on the card says from where).
- **A clue:** a row in `glints` or `SAYINGS` in src/ui/clues.ts.
- tests/look.test.ts fails if anything to look at has no card, or a side job has no clue.

## Pockets: what got easier
| Job or rule | Before | Now |
|---|---|---|
| Dale's keys, manholes (Dale's keys) | keys in the mouth, press Grab at a manhole; nothing else could be carried there | keys in a pocket, unlocks as you step on one; any snack or the coat can come along |
| Staff door with keys (cameras, blackout, door, bucket, brake, jackpot) | the key-carrier got in with nothing else in its mouth | gets in carrying something (a snack, the coat, the hat) |
| Keepers' yard, keycard (Bear necessities) | card in the mouth, press Grab | opens as you walk up; the snack trail for Bruno can come in the same trip |
| Caught on purpose | tag in the mouth, so nothing else carried, and it had to be meant | a tag can sit in a pocket all round, and the next catch, meant or not, goes to the zoo |
| Holding several | one thing per raccoon | keys, card and tag at once |
| Dropping by accident | Grab dropped the keys | only from the card |
| Picking up with full paws | put down what you carry first | "Pocket it" |
| Rat panic | bring the snacks and the keys separately | together |
| Getting caught | everything falls on the spot | the same, but all three can fall at once |
| Throwing keys or the card | possible (over to a partner) | not possible: put down, pick up |

Unchanged: one mouth for snacks, hat, coat, bucket, duck, soap and toolbox; in a stack keys don't open the staff door, so the gentleman still needs the hat; the coat still won't go down a manhole; Dale's keys still don't fit the zoo.

## The side jobs: how somebody who reads nothing runs into them
Everything here also glints (or steams) when you're near, until it has been done.

| Side job | What puts you on to it |
|---|---|
| Golden duck | Grab says "Pick duck"; one duck has a crown. Guest: "I nearly had the one with the crown!" |
| Ring toss | "Take ring" at the peg, then the button says Throw, with bottles in front |
| High striker | pad, bell and a climbable rack beside it. Guest: "You'd have to fall on it from up there!" |
| Whack-a-mole | hop on the table and moles come up |
| Ferris wheel brake | purse on balloons at the top; "Brake wheel" on a lever in the backlot, and the wheel stops. Guest: "Somebody's purse is stuck up at the top!" |
| Drop tower jackpot | "Jackpot!" on a lever, then a countdown; a bag hangs from the tower. Missing it shows it bursting |
| Eyes on the cameras | "Cameras off" at the desk, then walking out past one |
| Hold the door | stand on the yellow button and the cage opens in sight of the cash box. Dale mentions both |
| Seesaw launch | a seesaw, a crate to jump off, a wall. Guest: "Last time I got bounced right over that wall!" |
| Bucket lift | "Crank" lifts the bucket, beside a shelf with a glinting jar |
| Lights out | "Lights off" for the top one of two at the breaker; Dale: "Nobody touch the big breaker out back." |
| Hangry park | "Take snack" from the crate until it says SOLD OUT. Guest at mealtimes: "If they run out of corn dogs, I'll SCREAM." The least likely to be stumbled on: it needs the last snack gone at a mealtime |
| Stuck at the top | "Power off" on the box by the wheel |
| Dale's keys | manholes say "Locked", the keyring glints on Dale's belt, he and Barb talk about ice cream and keys |
| Rat panic | a pile by the bins gets "Something under the drains is sniffing", and guests hear squeaking |
| Drive-by snack | "Snatch snack" as a car passes under the rail |
| Bombs away | dropping a snack from the rail over the bins. Guest: "A corn dog fell out of the sky, right on the bins!" |
| Night Owl joyride | climb the station, step in, stay on |
| Monkey business | make a noise at the monkey house. Guest: "Make a noise at them. Go on. They hate it." |
| Penguin parade | bucket by the pool gate at feeding time (the clock says when); pick it up with the gate open and they follow |
| Caught on purpose | "Ear tag" at the vet cart, then being caught, which happens anyway. Guest: "Tagged ones go straight back to the zoo." |
| Bear necessities | "Lift latch" says it's bolted from the yard; "Hold lever" there says the gate's unbolted while you hold on |
| Piñata party | it hangs just out of reach. Child: "I can't REACH it! Lift me up!" |
| Dunk Dale | Dale on a plank shouting "Can't hit me!", balls beside a red target, the button says Throw |
| Sticky situation | "Crank" gives a pink cloud; an officer walks in or is led in |
| Fireworks | "Light fuse" |
| Foam party | "Plug drain" with a duck in the mouth; "Take soap" from the parked cart; guest at the flood: "Just add soap! Ha!" |
| Popcorn avalanche | "Hold lid" and "Heat: MAX" at the two ends, each saying what the other end needs; the cart steams |
| Everyone's busy | four separate messes, all of them worth making; Pat: "If one more thing breaks, that's all four of us." |

## Where the old hints went
The facts below are checked against the cards by tests/look.test.ts.

| Old pop-up or list entry | Now on the card of |
|---|---|
| wish, hat, lost, ticket, ride (first-time nudges) | Fountain; Mr. Pembrook; Trench coat and Ticket window; Ticket window; Ride operator. Also the story line's card |
| bush, tree, pole, wire, zap, junction | Bush, Tree, Telephone pole, Phone wires, Junction box |
| manhole, sewer | Manhole |
| ferris, ride, drop, bumper, ridebox | Ferris wheel, Drop tower, Bumper cars, the four power boxes |
| breaker, stock, bins, condiments | Park lights breaker, Stock crate, Food-court bins, Condiment table |
| keys, keycard, duck, soap, toolbox (held) | the thing's own card, behind the slot or the pocket |
| cart, balloons, owlstuck, popcart, crunch, foam | Mo, Balloon cart, Tangled balloons, Popcorn cart, Popcorn everywhere, Foam |
| zoo, monkeyhouse, poolgate, beargate, yardgate, pen | Wildside Zoo, Monkey house, Penguin pool gate, Bruno's gate, KEEPERS ONLY, Quarantine pen |
| owlsupport, owlrail, owlstation, owlride | Night Owl post, Night Owl station |
| festival, pinata, dunktank, cottoncart, fwrack | Piñata, Dunk tank, Cotton-candy cart, Fireworks (the welcome to Festival Green itself has gone) |
| office, backdoor, the ways into the backlot | Mr. Pembrook's office, STAFF ONLY |
| the 29 side-job hints | the cards of the things each job uses |
| "who's busy right now" | Pat, Mo, Gus and Ines |

**Messages across the screen.** Kept: short reactions to what a raccoon just did. Gone: announcements (an event starting, the delivery, a ride running again, the food court open, Bruno going home, Dale going to and from the dunk tank; the clock says what's on). Trimmed to the reaction, with the instruction on a card: bagged, stacked, got the hat, the coat, a ticket, splash, toolbox, whack-a-mole, the money bag, ducks, keycard, ear tag, the bear's latch, the yard gate, the popcorn cart, the ketchup bottles.
