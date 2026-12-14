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
  notice_fill_time: 0.8,
  disguise_misbehave_fill_time: 1.5,
  chase_give_up_time: 5,
  catch_distance: 0.8,
  caught_penalty_time: 12,
  chitter_radius: 7,
  chitter_cooldown: 3,
  guest_count: 15,
  carry_capacity: 1,
  prank_count: 5,
  net_tick_rate: 20,
  day_length_minutes: 12, // one full day-night cycle, in real minutes
  start_hour: 7, // the clock when a round starts (24 h)
  carousel_spin: 0.35, // radians per second; anything standing on the platform rides along
};
export type Tunables = typeof defaultTunables;

export function withOverrides(overrides: Partial<Record<keyof Tunables, number>> = {}): Tunables {
  return { ...defaultTunables, ...overrides };
}
