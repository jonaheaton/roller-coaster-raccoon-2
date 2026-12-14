// Greybox: start, look at the dumpster alley, then teleport around the park for screenshots of each landmark.
export default async ({ game, shot, log }) => {
  await game(() => window.__game.start());
  await game(() => window.__game.step(40));
  await shot("start-yard");
  await game(() => window.__game.act([{ type: "chitter", who: 0 }], 10));
  await shot("chitter");
  await game(() => window.__game.teleport(-10, 14.3, 3.15));
  await game(() => window.__game.step(90));
  const s1 = await game(() => window.__game.getState());
  if (s1.raccoons[0].y < 3) throw new Error("fell off the awning");
  await shot("on-awning");
  await game(() => window.__game.camera(Math.PI * 0.75));
  await game(() => window.__game.step(60));
  await shot("on-awning-camera-turned");
  await game(() => window.__game.camera(0, 0.82));
  // Behind the snack stand from the camera's view: the stand should fade, not hide the raccoon.
  await game(() => window.__game.teleport(-10, 10.6, 0));
  await game(() => window.__game.step(90));
  await shot("behind-stand-faded");
  await game(() => window.__game.teleport(13, 4, 3.2));
  await game(() => window.__game.step(90));
  await shot("carousel-roof");
  await game(() => window.__game.swap());
  await game(() => window.__game.step(120));
  await shot("swapped-to-p2");
  log("climb route screenshots done");
};
