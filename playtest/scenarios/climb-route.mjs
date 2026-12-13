// Greybox: start, look at the yard, then teleport around the park for screenshots of each landmark.
export default async ({ game, shot, log }) => {
  await game(() => window.__game.start());
  await game(() => window.__game.step(40));
  await shot("start-yard");
  await game(() => window.__game.act([{ type: "chitter", who: 0 }], 10));
  await shot("chitter");
  await game(() => window.__game.teleport(-12, 2.6, 3.15));
  await game(() => window.__game.step(90));
  const s1 = await game(() => window.__game.getState());
  if (s1.raccoons[0].y < 3) throw new Error("fell off the awning");
  await shot("on-awning");
  await game(() => window.__game.teleport(9, -2, 3.2));
  await game(() => window.__game.step(90));
  await shot("carousel-roof");
  await game(() => window.__game.swap());
  await game(() => window.__game.step(120));
  await shot("swapped-to-p2");
  log("climb route screenshots done");
};
