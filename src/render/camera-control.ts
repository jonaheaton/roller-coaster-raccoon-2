// Player-controlled orbit camera. Client-side only: never part of the sim.
export type CameraControl = {
  yaw: number; // radians; 0 = camera south of the raccoon looking north
  pitch: number; // radians above the horizon
  dist: number; // metres from the raccoon
  /** Turn a screen-space stick (x right, y down) into a world-space move direction. */
  toWorld(sx: number, sy: number): { dx: number; dz: number };
  rotate(dYaw: number, dPitch: number): void;
  zoom(factor: number): void;
  reset(): void;
};

export const CAMERA_LIMITS = { minPitch: 0.3, maxPitch: 1.3, minDist: 5, maxDist: 18 };

export function createCameraControl(): CameraControl {
  const defaults = () => {
    const portrait = window.innerHeight > window.innerWidth;
    return { yaw: 0, pitch: 0.82, dist: portrait ? 14.5 : 10.3 };
  };
  const cam: CameraControl = {
    ...defaults(),
    toWorld(sx, sy) {
      const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
      return { dx: c * sx + s * sy, dz: -s * sx + c * sy };
    },
    rotate(dYaw, dPitch) {
      cam.yaw += dYaw;
      cam.pitch = Math.min(CAMERA_LIMITS.maxPitch, Math.max(CAMERA_LIMITS.minPitch, cam.pitch + dPitch));
    },
    zoom(f) {
      cam.dist = Math.min(CAMERA_LIMITS.maxDist, Math.max(CAMERA_LIMITS.minDist, cam.dist * f));
    },
    reset() { Object.assign(cam, defaults()); },
  };
  return cam;
}
