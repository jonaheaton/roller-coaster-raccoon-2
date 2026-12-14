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
  guest_count: 15,
  carry_capacity: 1,
  prank_count: 5,
  net_tick_rate: 20,
  day_length_minutes: 12, // one full day-night cycle, in real minutes
  start_hour: 7, // the clock when a round starts (24 h)
  carousel_spin: 0.35, // radians per second; anything standing on the platform rides along
  // Guests and food
  guest_walk_speed: 1.1,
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
  popcorn_gather_time: 8, // seconds they crowd round it before it's gone
  sell_coins: 3, // the man in the coat sells a snack to a guest
};
export type Tunables = typeof defaultTunables;

export function withOverrides(overrides: Partial<Record<keyof Tunables, number>> = {}): Tunables {
  return { ...defaultTunables, ...overrides };
}
