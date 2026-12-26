// Every gameplay number lives here, with the same names as SPEC.md's Tunables table.
// Speeds are in metres per second; the sim converts to per-tick internally.
export const defaultTunables = {
  ticksPerSecond: 60,
  raccoon_walk_speed: 3.0,
  raccoon_sprint_speed: 5.0,
  stacked_walk_speed: 1.8,
  jump_height: 1.2,
  gravity: 22,
  climb_reach: 2.4, // tallest ledge (above the raccoon's feet) it can climb onto
  climb_speed: 3.2,
  climb_hold_time: 0.25, // seconds of pushing into a climbable wall before auto-climb
  climb_over_time: 0.14, // seconds to scoot from the ledge onto the top after rising
  climb_over_distance: 0.5,
  coyote_time: 0.1, // can still jump this long after walking off a ledge
  jump_buffer_time: 0.15, // a jump pressed this early before landing still happens
  fall_gravity_multiplier: 1.6, // falls faster than it rises: snappier arcs
  edge_pause_time: 0.18, // walking (not running) pauses this long at a drop before going over
  move_accel_time: 0.07, // seconds to reach full speed or stop
  step_height: 0.3,
  raccoon_radius: 0.35,
  raccoon_height: 0.6,
  stack_reach_bonus: 1.0,
  barb_start_stop: 4, // which stop on her beat Officer Barb starts a round at (4: by the Ferris wheel, about 40 s from the first snack; 0 is right beside it)
  guard_walk_speed: 1.6,
  guard_chase_speed: 4.2,
  guard_sight_range: 8,
  guard_sight_angle: 70,
  notice_fill_time: 1.5, // seconds of being seen (at mid range) before Officer Barb gives chase
  disguise_blown_suspicion: 0.75, // Barb's "?" jumps to this when she sees the coat misbehave
  chase_give_up_time: 5,
  catch_distance: 0.8,
  caught_bag_time: 3, // seconds in the officer's sack before the animal-control van takes you to the alley
  rescue_radius: 2.5, // your partner chitters this close to the officer and she drops the sack
  chitter_radius: 7,
  chitter_cooldown: 3,
  guest_count: 1, // the game's own scripted guests (just the corn-dog guest by the gate); everyone else is the crowd
  crowd_size: 1, // the planner's whole week of guests (1 = as planned, 0 = none, 2 = twice as many)
  crowd_wake_radius: 8, // a crowd guest this close to a raccoon becomes a full guest (snacks, startles, points)
  crowd_sleep_margin: 4, // and goes back to its routine once both raccoons are this much further away
  crowd_food_share: 0.3, // share of woken crowd guests holding a snack
  crowd_back_on_route: 1.5, // m: an awake guest this close to its routine spot can go back to sleep
  crowd_give_up: 3, // s an awake guest that can't get back to its route keeps trying before it goes back to sleep anyway
  crowd_min_stay: 4, // s a guest stays at a stop at least, when the day has run ahead of them
  carry_capacity: 1,
  prank_count: 5,
  net_tick_rate: 20,
  day_length_minutes: 18, // one full day-night cycle, in real minutes
  start_hour: 7, // the clock when a round starts (24 h)
  carousel_spin: 0.35, // radians per second; anything standing on the platform rides along
  // Guests and food
  // Park 2.0 stages 2-4
  bush_spot_distance: 2.5, // an officer this close sees a raccoon hiding in a bush
  sewer_speed: 6, // scurrying along the pipes
  manhole_reach: 0.9,
  ferris_turn_time: 48, // seconds for one turn of the Ferris wheel
  ride_change_coins: 2, // pocket change found riding the Ferris wheel over the top or the drop tower down
  ride_change_cooldown: 45, // seconds before the same raccoon finds more
  bumper_speed: 2.2,
  bumper_coin_time: 12, // seconds between coins turning up on the bumper-car floor (at most 3 lying there)
  duck_coins: 4,
  throw_speed: 4.5, throw_up: 4.5, // a throw without a target
  toss_wobble: 0.11, // ring toss: miss distance per metre thrown (aim assist does the rest)
  rings_coins: 5,
  striker_speed: 11, // landing this fast on the high striker's pad rings the bell (a jump off the mallet rack)
  striker_coins: 4,
  mole_game_time: 15, mole_hits: 5, mole_up_time: 1.0, moles_coins: 5,
  lever_hold_time: 12, // seconds a lever or the crank stays set (so one player can swap and do the other half)
  jackpot_delay: 3, // seconds between pulling the jackpot lever and the bag dropping
  jackpot_coins: 12,
  brake_coins: 10, // the balloon purse at the top of the Ferris wheel
  camera_range: 8, camera_angle: 70, camera_off_time: 20, cameras_coins: 3,
  cage_hold_time: 1.0, // the office cage stays open this long after the button is let go
  office_latch_reach: 1.3, // m from the office cage, on the inside, where Grab lifts its latch
  office_latch_time: 2.5, // seconds the cage then stays open: time to walk out
  cash_coins: 20, jar_coins: 8,
  blackout_coins: 3, sewer_coins: 3, // first time the park lights go out; unlocking the sewer with Dale's keyring
  snack_stock: 6, // snacks in the snack stand's stock crate; take them all and it's SOLD OUT
  snack_restock_time: 120, // s until a sold-out snack stand is restocked
  lunch_from: 11.5, lunch_until: 14, dinner_from: 17.5, dinner_until: 19.5, // mealtimes (game hours): guests want food
  hangry_time: 12, // s of mealtime with no food before hungry turns angry
  hunger_recover: 3, // hunger fades this many times faster than it builds once there's food (or the meal is over)
  brawl_rush: 1.6, // officers hurry to a brawl at this multiple of their walking speed
  brawl_scatter: 4, // m: guests this close to a brawl startle and drop their snacks
  angry_share: 0.5, // share of guests who turn angry
  brawl_time: 25, // s officers spend breaking up a brawl
  brawl_gap: 15, // s before the next brawl, if the park is still angry
  hangry_coins: 4, // the first brawl
  stuck_coins: 3, // first time the Ferris wheel's power is cut with riders aboard
  dark_from: 20.5, dark_until: 5.5, // night hours: with the park lights off, it's dark
  guard_dark_sight_range: 3.5, // how far officers see on a dark night with the park lights off (guard_sight_range otherwise)
  zap_stun: 0.9, // thrown off a live wire
  feeding_hour_1: 10.5, feeding_hour_2: 15.5, // penguin feeding times (park hours); each lasts 1.5 game hours
  penguin_speed: 2.4, // m/s (they speed up to catch the line)
  penguin_follow_range: 6, // how close to the open pool gate the fish bucket must come for them to follow
  penguin_eat_time: 6, // seconds to finish the fish once they're round the bucket
  penguin_notice_radius: 12, // an officer this close to loose penguins goes to shoo them
  penguin_coins: 4,
  monkey_cooldown: 20, monkey_peels: 3, monkey_coins: 2, // chitter at the monkeys: peels, then a rest
  bear_speed: 2.0, // Bruno ambles (m/s): slower than a walking raccoon
  bear_smell: 14, // food on the ground this close draws him off course (m)
  bear_eat_time: 3, // seconds per snack
  bear_free_time: 100, // seconds loose before he wanders home
  bear_raid_time: 30, // seconds he spends raiding the food court (it stays shut a bit longer)
  bear_panic_radius: 8, bear_coins: 6,
  clipboard_reach: 0.9, // m from the vet cart's clipboard (its east end) where Grab takes the keycard rather than an ear tag
  tagged_coins: 3, // caught on purpose with an ear tag
  // Festival Green (Park 3.0, slice 3)
  pinata_whacks: 3, // whacks from the top of a stack before the piñata bursts
  pinata_coins: 4, // for bursting it
  pinata_coins_scattered: 6, // loose coins that rain down (each one is a coin if you run over it)
  pinata_crowd_radius: 14, // guests this close dive in for the candy
  pinata_crowd_time: 9, // seconds they crowd round the pavilion
  dunk_hour: 12, // Officer Dale's charity dunk tank, from noon till half past two
  dunk_coins: 4,
  dunk_wet_time: 7, // seconds he's dripping in the tank before he climbs back on
  dunk_target_r: 0.5, // how close a thrown thing has to pass to the target
  dunk_aim_range: 7, // throws within this range (roughly facing it) aim for the target
  dunk_wobble: 0.04, // how far off an aimed throw lands, per metre of distance
  cotton_time: 20, // seconds the cotton-candy cloud lasts
  cotton_radius: 3.2, // from the middle of the cart
  cotton_stick_time: 12, // seconds an officer is stuck in it
  cotton_coins: 3,
  foam_job_coins: 4,
  popcorn_job_coins: 4,
  busy_job_coins: 6,
  fireworks_hour: 21,
  fireworks_time: 15, // seconds every officer stares up at the show
  fireworks_coins: 5, // for lighting the fuse yourself
  owl_speed: 6, // the Night Owl's cars (m/s)
  owl_station_time: 6, // seconds the train waits at its station
  owl_snatch_reach: 1.3, // how close (sideways) a car must pass to grab its rider's snack
  snatch_coins: 3, skydrop_coins: 3, joyride_coins: 2,
  joyride_share: 0.75, // share of a Night Owl lap that counts as a joyride (boarding ~3 s late still counts)
  skydrop_height: 3, // a snack dropped from this high (m) onto the food-court bins counts as "bombs away"
  rail_drop_reach: 1.3, // how far over the side a raccoon on the Night Owl's rail can hold what it drops (the rail is 0.9 wide)
  mover_knock_speed: 2.5, // a ride car going at least this fast (m/s) knocks a raccoon in its way flying
  mover_knock_up: 3.5, // ...this fast upward (m/s)
  mover_knock_stun: 0.8, // ...dazed this long (s)
  rat_food_count: 3, // snacks piled by the food-court bins that draw the rats (once the sewer is open)
  rat_speed: 3, rat_panic_radius: 10,
  closed_time: 45, // seconds the food court stays roped off (more food for the rats keeps it shut longer)
  till_coins: 10, // the unattended snack stand's till
  seesaw_stomp_speed: 9.5, seesaw_launch_speed: 12.8, seesaw_coins: 3,
  guest_walk_speed: 1.4,
  first_guest_wait: 14, // the corn-dog guest outside the yard waits this long before wandering off
  food_eat_time: 40, // seconds a guest takes to finish their food
  startle_time: 0.8, // seconds a startled guest freezes
  startle_cooldown: 4, // seconds before the same guest can be startled again
  point_time: 2.5, // seconds a startled guest points at the raccoon
  fling_speed: 3.5, // m/s sideways: startled food flies toward the noise...
  fling_up: 5.5, // ...and up
  item_gravity: 16,
  catch_reach: 0.85, // a flying item this close to a raccoon with free paws is caught
  grab_reach: 0.9,
  ground_food_time: 45, // seconds dropped food lies around before it's gone
  snack_coins: 5,
  // Officer Barb
  guard_hear_radius: 13, // she comes to look at a chitter or a pointing guest this close
  guard_look_up_height: 1.6, // she never looks up: raccoons higher than this are invisible to her
  guard_reach_height: 1.0, // and she can't grab raccoons standing higher than this
  suspicion_fade_time: 3, // seconds for a full "?" to fade once you're out of sight
  guard_pause_time: 2.2,
  guard_search_time: 3,
  guard_ignore_time: 12, // after giving up on a raccoon she can't reach, she ignores it this long unless it comes down
  release_stun_time: 1, // seconds dazed after being dropped at the gate
  guard_stare_time: 4, // seconds she glares at a raccoon she can't reach before ignoring it
  guard_release_grace: 6, // seconds after being put out at the gate when Barb won't notice that raccoon
  // Stacking and the trench coat
  stack_range: 1.3,
  stack_height: 0.5, // the top raccoon's feet sit this far above the bottom one's
  stack_wobble_time: 1.2, // opposite sticks this long topple the stack
  // Pranks 2 to 5 and the finale
  wish_coins: 10,
  hat_coins: 5,
  ticket_price: 15,
  owner_walk_speed: 1.0,
  owner_lure_time: 6,
  owner_hat_chase_time: 20,
  owner_reach: 0.7,
  owner_shock_time: 2, // seconds he stands aghast after losing his hat (your head start)
  owner_follow_time: 25, // he gives up looking for his hat after this long and sulks
  hat_snatch_reach: 0.8,
  window_reach: 1.5,
  operator_reach: 1.8,
  finale_ride_time: 14,
  // Things to do with what you steal
  ticket_price_gentleman: 10, // in the coat AND Mr. Pembrook's hat: "for a gentleman such as yourself"
  corndog_lure_range: 7, // Barb smells a corn dog on the ground this close (with a clear line to it)
  barb_snack_time: 10, // seconds she spends eating it, eyes on nothing else
  slip_time: 2.5, // seconds anyone who steps on dropped ice cream is down
  popcorn_lure_radius: 6, // guests this close (with a clear path) wander over to dropped popcorn
  balloon_reach: 1.3, // m from the balloon cart to get at the knot (and high enough: the top of a stack, or a jump off the cart)
  balloon_drift_time: 6, // seconds for the balloons to drift to the Night Owl's rail
  balloon_fix_time: 60, // seconds of a mechanic's work
  balloon_count: 14, // drawn
  popcorn_hold_time: 4, // seconds the lid must be held down with the heat on MAX before the popcorn cart blows
  popcorn_cart_reach: 1.15, // m from the lid (or 0.9 of that from the dial) to hold it; step further away and you've let go
  popcorn_grip_time: 0.6, // seconds of pushing the stick before a raccoon lets go of the lid or the dial
  popcorn_radius: 5, popcorn_start_share: 0.5, popcorn_spread_time: 8, // m the popcorn gets to; how much lands at once, and seconds until it's all there
  popcorn_fix_time: 50, // seconds of a janitor's work
  popcorn_portions: 4, popcorn_max_pieces: 30, // bags' worth good enough to pick up; clumps drawn
  popcorn_gather_time: 8, // seconds they crowd round it before it's gone
  // The cleanup crew and the messes (docs/LIVING-PARK-1.md)
  crew_walk_speed: 1.6,
  crew_notice_radius: 10, // a worker this close to a mess they can fix sees it
  crew_look_time: 2, // seconds they look round for a chitter (or stare at a fresh mess before setting off)
  crew_pause_time: 4, // seconds they potter at each stop of their route
  crew_spot_time: 6, // seconds in one spot before they move on round the mess
  crew_grumble_radius: 3.5, crew_grumble_gap: 9, // a raccoon this close gets grumbled at; seconds before the next grumble
  mess_report_time: 20, // seconds before somebody tells the crew about a mess none of them has seen
  mess_max_time: 240, // seconds a mess can last; then it clears itself
  mess_rest_time: 30, // seconds before the same kind of mess can happen again
  mess_finish_share: 0.85, // share of the work that's the cleaning; the rest is finishing touches (standing the bins up)
  crash_hear_radius: 25, // m: an officer this close hears the bins go over (guard_hear_radius for other noises)
  wade_speed_share: 0.6, // officers wading through litter: share of their usual speed (raccoons are never slowed)
  bin_tip_reach: 1.0, // m from a bin where Grab tips the lot
  ketchup_stomp_speed: 9.5, // m/s: landing this fast on the condiment table squirts it (a jump off the counter does, a hop on the table doesn't)
  stomp_drift: 0.35, // what's left of the sideways speed each tick while dropping onto the bottles (aim assist; 1: none)
  ketchup_length: 6, ketchup_width: 1.2, // m: the lane of ketchup, the way the raccoon was facing
  ketchup_fix_time: 45, // seconds of a janitor's work
  slick_guest_share: 0.2, // share of guests who slip in a slick mess (officers and Mr. Pembrook always do); everyone at most once a mess
  tiptoe_speed_share: 0.7, // an officer who has slipped in it already tiptoes through: share of their usual speed
  overflow_radius: 7, // m from the middle of the fountain that the water spreads to
  overflow_rim: 3, // m: the fountain's own rim, where the water starts
  overflow_start_share: 0.1, overflow_spread_time: 10, // how much is over the rim at once, and seconds until it has spread as far as it goes
  overflow_fix_time: 90, // seconds of Gus's work
  fountain_wash_coins: 4, // coins that wash out over the rim, once a round
  duck_reach: 1.0, // m beyond the fountain's rim (or anywhere in it) that Grab stuffs a duck in the drain
  duck_back_time: 45, // seconds a duck lies about before the pond's attendant takes it home
  toolbox_chase_time: 20, toolbox_chase_speed: 2.0, // a mechanic goes after a stolen toolbox this long (s), this fast (m/s), then gets out a spare
  toolbox_reach: 0.8, // m: this close, the mechanic takes it back
  soap_reach: 0.9, // m from a parked cart to take its soap
  soap_time: 60, // seconds a bar of soap lies about before it's gone (the cart gets a new one)
  foam_rise_time: 5, // seconds for foam to spread as far as the water has
  foam_dare_range: 6, foam_dare_time: 1, // Foam party: hidden in the foam this close to an officer (m), for this long (s)
  toolbox_time: 45, // seconds a stolen toolbox lies about before it's gone
  ride_box_report_time: 45, ride_box_fix_time: 15, // seconds a ride's power is off before a mechanic is told; seconds at the box
  litter_fix_time: 90, // seconds of Pat's work
  litter_radius: 2.6, // m, once it has spread as far as it goes
  litter_start_share: 0.45, litter_grow_time: 45, // how much lands at the crash, and seconds until there's as much as there'll be
  litter_max_pieces: 24, // drawn
  litter_rat_food: 2, // snacks' worth of food the tipped bins are to the rats
  sniff_note_range: 14, // m: a raccoon this close to a pile of food hears something sniffing under the drains
  gate_unlock_pause: 0.75, // seconds after a keycard opens the keepers' gate by itself in which Grab doesn't shut it again
  // Messing about: the Mischief button and the loose things (docs/MESSING-ABOUT.md)
  mischief_reach: 1.15, // m from the edge of a thing to mess with it
  mischief_guest_reach: 1.2, // m from a guest to get at their laces (or a small one's hat)
  mischief_gap: 0.3, // seconds between one bit of mischief and the next
  mischief_hold_time: 0.35, // seconds the button is held for a Chitter, wherever you are
  mischief_pembrook_range: 5, // m: this close to Mr. Pembrook (while his hat's still to be had) the button stays Chitter
  mischief_hush_time: 12, // seconds before another racket brings an officer
  mischief_aim_range: 5, // m: somebody this close in front gets it thrown at them
  prop_wind_time: 0.13, // seconds a thing teeters before it goes
  prop_speed_max: 6, prop_trip_speed: 1.1, // m/s: as fast as anything rolls; faster than this it knocks people down
  prop_bowl_speed: 4, // m/s: a raccoon running this fast bowls over cones, signs and the like
  prop_slope_pull: 5, // m/s per second on a slope of 1 in 1
  prop_roll_time: 6, // seconds before a rolling thing starts to slow for good
  prop_bounce: 0.4, prop_hit_keep: 0.72, // share of its speed kept off a wall; after knocking into something
  prop_shake_time: 1.3, // seconds a shaken thing shakes
  pigeon_time: 9, // seconds before the pigeons are back
  props_moving_max: 10, // things moving at once; past that they just fall over
  prop_lie_time: 5, crew_tidy_range: 9, crew_tidy_time: 1.4, // seconds before the crew bother with it, how far they'll go (m), and seconds to stand it up
  prop_back_time: 40, prop_back_max: 110, prop_back_range: 9, // seconds before a thing is put back with nobody within range (m); and whoever's watching
  spill_time: 16, spill_slips: 4, // a slippery spill lasts this long (s), or this many people
  balloon_whizz_time: 2.8, // seconds a balloon whizzes about
  frisbee_speed: 8,
  squirts: 3, squirt_range: 2.8, squirt_wipe_time: 1.4, // to a bottle; m; seconds an officer wipes their face
  fart_radius: 5, fart_time: 3.5, // m; seconds they keep away (and an officer doesn't notice you)
  rustle_range: 6, splash_range: 2.8, // m
  tree_hat_share: 0.2, // of shaken trees drop a lost hat, not an acorn
  stuff_back_time: 45, stuff_lie_time: 60, // seconds until there's another bottle where one was; seconds hats, acorns and bottles lie about
  sell_coins: 3, // the man in the coat sells a snack to a guest
};
export type Tunables = typeof defaultTunables;

export function withOverrides(overrides: Partial<Record<keyof Tunables, number>> = {}): Tunables {
  return { ...defaultTunables, ...overrides };
}
