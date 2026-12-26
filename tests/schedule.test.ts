// The park clock and its scheduled events (src/sim/schedule.ts). Test-only events are registered
// before any world is made. Run: npx tsx tests/schedule.test.ts
import { registerEvent, isOn, nextEvent, phaseOf, EVENTS, skipTo, startedNow } from "../src/sim/schedule";
import { createState, step, hashState, hourOf, type GameState } from "../src/sim/state";
import { CLASSIC } from "./classic";

registerEvent({ id: "parade", name: "The parade", at: 18, len: 1 }); // (the zoo's feedings, the dunk tank and the fireworks are on the schedule too)
registerEvent({ id: "late-show", name: "Late show", at: 21, len: 0.5, warn: 1 });
registerEvent({ id: "midnight", name: "The midnight snack", at: 23.5, len: 1 }); // runs over midnight

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
const t = fresh().t, tps = t.ticksPerSecond, ticksPerHour = (t.day_length_minutes * 60 * tps) / 24;

check("a round starts at the start hour", Math.abs(hourOf(fresh()) - t.start_hour) < 0.01, `${hourOf(fresh()).toFixed(3)}`);
{
  const byId = (id: string) => EVENTS.find((e) => e.id === id)!;
  const e = byId("parade");
  check("before an event: off", phaseOf(e, 17, t) === "off");
  check("half an hour before: soon", phaseOf(e, 17.6, t) === "soon");
  check("while it runs: on", phaseOf(e, 18.5, t) === "on");
  check("after it: off", phaseOf(e, 19.2, t) === "off");
  const m = byId("midnight");
  check("an event can run over midnight", phaseOf(m, 23.8, t) === "on" && phaseOf(m, 0.3, t) === "on" && phaseOf(m, 0.6, t) === "off");
  check("a longer warning", phaseOf(byId("late-show"), 20.1, t) === "soon" && phaseOf(byId("late-show"), 19.9, t) === "off");
}
{
  const s = fresh();
  skipTo(s, 17.75);
  check("skipping the sim clock ahead", Math.abs(hourOf(s) - 17.75) < 0.001, `${hourOf(s).toFixed(3)}`);
  const n = nextEvent(s)!;
  check("the next event is the parade, soon", n.e.id === "parade" && n.phase === "soon" && n.at === 18);
  let started = -1;
  for (let i = 0; i < ticksPerHour; i++) { step(s); if (startedNow(s).some((e) => e.id === "parade")) started = s.tick; }
  check("the parade starts exactly once, at one", started > 0 && Math.abs(hourOf({ ...s, tick: started } as GameState) - 18) < 0.001, `tick ${started}`);
  check("...and is counted, with no message across the screen (the clock says so)", s.w.ev.events === 1 && s.w.note.text === "", `events=${s.w.ev.events} note="${s.w.note.text}"`);
  check("isOn while it runs", isOn(s, "parade") && !isOn(s, "late-show"));
  check("the clock chip would say it's on now", nextEvent(s)!.phase === "on" && nextEvent(s)!.e.id === "parade");
}
{
  const a = fresh(3), b = fresh(3);
  skipTo(a, 17.9); skipTo(b, 17.9);
  for (let i = 0; i < 900; i++) { step(a); step(b); }
  check("deterministic through an event", hashState(a) === hashState(b) && a.w.ev.events === 1, `${hashState(a)} ${hashState(b)}`);
}

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("ALL PASSED");
