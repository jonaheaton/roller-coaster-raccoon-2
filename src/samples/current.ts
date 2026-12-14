// CURRENT GAME STYLE (the baseline): the low-poly toy models the game uses today,
// built from the same factories (models.ts, park.ts, people.ts) in the original
// flat-shaded look, moving the way they do in the game now: a body bob and tail wag,
// no leg cycle, no squash and stretch, no facial acting.
import * as THREE from "three";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, markText } from "./kit";
import { createStyle } from "../render/styles";
import { makeRaccoon } from "../assets/models";
import { makeGuard } from "../assets/people";
import { dressBox, makeTreeStyled } from "../assets/park";
import { lightAt } from "../render/timeofday";
import type { Box } from "../sim/level";

const style = createStyle("greybox");
const acting: Acting = { squash: 0, overlap: 0.2, bounce: 0.05, crouch: 0.5, lean: 0.12, waddle: 0, take: 0.3, blink: false };

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const model = makeRaccoon(0, style);
  model.scale.setScalar(1.35); // the game's raccoon is small; match the other samples' size
  body.add(model);
  const head = model.userData.head as THREE.Group;
  const tail = model.userData.tail as THREE.Object3D;
  tail.userData.restX = -0.9;
  const mouth = pivot(head, 0, -0.05, 0.32);
  const parts: RaccoonParts = { root, body, torso: model, head, legs: [], tail: [tail], mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const person = makeGuard(style);
  person.group.scale.setScalar(1.15);
  body.add(person.group);
  const parts: GuardParts = { root, body, head: person.parts.head, legs: person.parts.legs, arms: person.parts.arms };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  const box = (id: string, kind: Box["kind"], x: number, z: number, w: number, d: number, y1: number, y0 = 0): Box => ({ id, kind, x, z, w, d, y0, y1, climbable: true });
  for (const bx of [box("s", "stand", 0, -0.3, 3.1, 1.3, 2.3), box("c", "counter", 0, 0.65, 3.2, 0.9, 1.08), box("a", "awning", 0, 0.75, 3.5, 1.4, 2.2, 2.0)]) {
    const d = dressBox(bx, style);
    d.group.position.set(bx.x, bx.y0, bx.z);
    g.add(d.group);
  }
  const dog = new THREE.Group();
  mk(dog, new THREE.CapsuleGeometry(0.06, 0.2, 4, 8), style.material("yellow"), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5), style.material("wood"), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.14, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

export const current: SampleStyle = {
  id: "current", name: "Current game style", fov: 30,
  setup(scene) {
    const L = lightAt(12.5);
    scene.background = new THREE.Color(L.sky);
    scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemiI));
    const sun = new THREE.DirectionalLight(L.sun, L.sunI);
    sun.position.set(-6, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);
    const ground = mk(scene, new THREE.CircleGeometry(30, 48), style.material("grass"), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CircleGeometry(5.5, 40), style.material("path"), 0, 0.01, 0.6);
    path.rotation.x = -Math.PI / 2;
    for (const [x, z, k] of [[-5.5, -3.5, 1], [5, -4, 2], [6.3, 1.4, 3]]) {
      const tr = makeTreeStyled(style, k);
      tr.position.set(x, 0, z);
      scene.add(tr);
    }
  },
  raccoon, guard, stand,
  mark: (g, ch) => markText(g, ch, { font: "900 96px system-ui, sans-serif", fill: "#ffffff", stroke: "#2b2d33", strokeW: 12 }),
};
