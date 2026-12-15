// Draws the movers (src/sim/movers.ts): a stand-in car per car and, if asked, the track. A ride
// with its own look replaces these (look.model) when it is built. Reads state, never writes it.
import * as THREE from "three";
import type { GameState } from "../sim/state";
import { TRACKS, carPlace } from "../sim/movers";
import type { Style } from "./styles";
import { groundAt } from "./terrain";

export function createMoversView(scene: THREE.Scene, style: Style, outline: (o: THREE.Object3D) => void) {
  const views = TRACKS.map((tr) => {
    const look = tr.def.look ?? {};
    if (look.model) return { cars: [] as THREE.Group[] }; // drawn by its own view (e.g. the Night Owl in park2-view)
    if (look.track) {
      const pts = tr.def.pts.map(([x, y, z]) => new THREE.Vector3(x, y + groundAt(x, z) - tr.def.carH - 0.05, z));
      const curve = new THREE.CatmullRomCurve3(pts, tr.def.closed, "catmullrom", 0.1);
      const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 12, 0.08, 6, tr.def.closed), style.material("metal"));
      rail.castShadow = style.shadows; rail.userData.noOutline = true; scene.add(rail);
    }
    const cars = tr.cars.map(() => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(tr.def.carR * 1.3, tr.def.carH, tr.def.carR * 1.9), style.material(look.color ?? 0xd9534f));
      body.position.y = -tr.def.carH / 2; body.castShadow = style.shadows; g.add(body);
      outline(g); scene.add(g); return g;
    });
    return { cars };
  });
  function update(s: GameState) {
    TRACKS.forEach((_tr, i) => {
      const st = s.w.movers?.[i];
      if (!st) return;
      views[i].cars.forEach((g, k) => { const p = carPlace(i, st, k); g.position.set(p.x, p.y + groundAt(p.x, p.z), p.z); g.rotation.y = p.heading; });
    });
  }
  return { update };
}
