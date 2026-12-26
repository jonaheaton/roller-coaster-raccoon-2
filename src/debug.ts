// window.__game: the test and agent hook. See references/debug-api.md.
import { skipTo } from "./sim/schedule";
import type { CameraControl } from "./render/camera-control";
import { type Command, type GameState, hashState, step, type Who } from "./sim/state";

declare global {
  interface Window { __game: Record<string, unknown> & { ready: boolean } }
}

export function installDebug(get: () => GameState, opts: {
  start: () => void; queue: (c: Command) => void; redraw: () => void; getActive: () => Who; swap: () => void; cam: CameraControl; drive: (fn: ((s: GameState) => Command[]) | null) => void; net: () => unknown; setHour: (h: number | null) => void; renderInfo?: () => unknown; where?: (kind: string) => { x: number; y: number } | null; saying?: () => string;
  goals: { list: () => { id: string; label: string; done: boolean }[]; complete: (id: string) => boolean };
}) {
  window.__game = {
    ready: false,
    get seed() { return get().seed; },
    get active() { return opts.getActive(); },
    start: opts.start,
    swap: opts.swap,
    /** Drive the active raccoon from a function called every tick instead of the touch/keyboard input (null hands control back). */
    drive: opts.drive,
    /** Moves the sim's park clock (not just the picture) to this hour: scheduled events follow. */
    skipTo: (hour: number) => { skipTo(get(), hour); opts.redraw(); },
    /** Draw calls and triangles of the last frame (performance audits). */
    renderInfo: () => opts.renderInfo?.(),
    step: (ticks = 1) => { for (let i = 0; i < ticks; i++) step(get()); opts.redraw(); },
    getState: () => JSON.parse(JSON.stringify(get())),
    setState: (partial: Partial<GameState>) => { Object.assign(get(), partial); opts.redraw(); },
    command: (c: Command) => opts.queue(c),
    /** Run commands through the sim right now, then advance N ticks. */
    act: (cmds: Command[], ticks = 1) => { step(get(), cmds); for (let i = 1; i < ticks; i++) step(get(), cmds.filter((c) => c.type === "move")); opts.redraw(); },
    teleport: (x: number, z: number, y = 0, who: Who = opts.getActive()) => {
      const r = get().raccoons[who];
      Object.assign(r, { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, ride: null, sewer: null, launched: false });
      opts.redraw();
    },
    /** Turn the camera (radians) for tests and screenshots. */
    camera: (yaw: number, pitch?: number, dist?: number) => {
      opts.cam.yaw = yaw;
      if (pitch !== undefined) opts.cam.pitch = pitch;
      if (dist !== undefined) opts.cam.dist = dist;
      opts.redraw();
    },
    /** Where the nearest thing of this kind (ui/look.ts) is on the screen, in px, so a test can tap it. */
    where: (kind: string) => opts.where?.(kind) ?? null,
    /** What somebody nearby is saying in passing. */
    saying: () => opts.saying?.() ?? "",
    net: opts.net,
    /** Freeze the time of day at an hour (0 to 24) for screenshots; null follows the clock again. */
    setHour: (h: number | null) => { opts.setHour(h); opts.redraw(); },
    stateHash: () => hashState(get()),
    /** The round's live pranks. completeGoal plays one through the real rules (a reachability check). */
    listGoals: () => opts.goals.list(),
    completeGoal: (id: string) => { const ok = opts.goals.complete(id); opts.redraw(); return ok; },
  };
}
