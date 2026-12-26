// Looking, by hand: taps against drags, the held slot, pockets, cards, labels, the scrapbook, and nothing in the thumbs' way.
export default async ({ page, shot, log, viewport }) => {
  const g = (f, a) => page.evaluate(f, a), must = (n, ok, info = "") => { log(`${ok ? "ok" : "FAIL"} ${n} ${info}`); if (!ok) throw new Error(`${n} ${info}`); };
  const touch = viewport.hasTouch, tap = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)), hidden = (id) => g((i) => { const e = document.getElementById(i); return e.classList.contains("hidden") || getComputedStyle(e).display === "none"; }, id);
  const mid = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }, until = (f, a) => page.waitForFunction(f, a, { timeout: 15000 });
  await g(() => window.__game.start()); await until(() => window.__game.getState().phase === "playing");
  const hold = (o) => g((q) => { const s = window.__game.getState(); Object.assign(s.raccoons[0], q); window.__game.setState({ raccoons: s.raccoons }); }, o);
  await g(() => { const w = window.__game.getState().w; for (const o of w.guards) o.grace = [1e6, 1e6]; window.__game.setState({ w }); window.__game.teleport(-38.9, -9.4, 0, 0); window.__game.teleport(-40.4, -9, 0, 1); });
  await page.waitForTimeout(6000);
  await hold({ holding: "corndog", pockets: ["keycard", "keys"] }); await until(() => document.querySelectorAll(".pocket img[src]").length === 2 && document.querySelector("#slot img")?.src);
  must("the slot names what's in the mouth", (await page.innerText("#slot")).trim() === "Corn dog");
  // Nothing sits on anything else (the raccoon is in the middle of the screen).
  const clash = () => g(() => { const ids = ["slot", "pockets", "btn-jump", "btn-grab", "btn-chitter", "btn-stack", "btn-swap", "notepad", "btn-book", "clock", "coins", "zoom", "feedback-btn", "mute", "card", "book", "look-label"], vis = ids.map((i) => [i, document.getElementById(i)]).filter(([, e]) => e && e.offsetParent !== undefined && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width).map(([i, e]) => [i, e.getBoundingClientRect()]);
    const out = []; const cx = innerWidth / 2, cy = innerHeight / 2; for (const [i, a] of vis) { if (a.left < 0 || a.top < 0 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) out.push(`${i} off the screen`); if (i !== "look-label" && a.left < cx + 20 && a.right > cx - 20 && a.top < cy + 20 && a.bottom > cy - 20) out.push(`${i} over the raccoon`); for (const [j, b] of vis) if (i < j && !["look-label"].includes(i) && !["look-label"].includes(j) && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 && !(["card", "book", "coins"].includes(i) && ["card", "book", "coins"].includes(j))) out.push(`${i} on ${j}`); } return out; });
  must("nothing on the screen covers anything else", (await clash()).length === 0, JSON.stringify(await clash()));
  const small = await g(() => [...document.querySelectorAll("#slot, .pocket, #btn-book, #notepad")].filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map((e) => e.id || e.className)); must("everything to tap is at least 44 px", small.length === 0, small.join());
  await shot("slot-and-pockets");
  // A pocket's card; closing it anywhere; the game goes on meanwhile.
  await tap(...(await mid(".pocket[data-kind=keycard]"))); must("a pocket opens its card", !(await hidden("card")));
  await until(() => document.querySelector("#card h3")?.textContent === "Keycard"); must("...that says where it fits", /keepers' yard gate/.test(await page.innerText("#card-text")));
  must("...in nobody's way", (await clash()).length === 0, JSON.stringify(await clash())); const t0 = await g(() => window.__game.getState().tick); await page.waitForTimeout(1200); must("...with the game going on", (await g(() => window.__game.getState().tick)) > t0); await shot("keycard-card");
  await tap(...(await mid("#card-text"))); must("one tap closes it", await hidden("card"));
  await tap(...(await mid("#slot"))); must("the slot opens the snack's card", /Corn dog/.test(await page.innerText("#card-text").catch(() => "")) || (await until(() => document.querySelector("#card h3")?.textContent === "Corn dog"), true)); await tap(...(await mid("#slot"))); must("...and closes it", await hidden("card"));
  // Put the keys down from their card.
  await tap(...(await mid(".pocket[data-kind=keys]"))); await until(() => !document.getElementById("card-drop").classList.contains("hidden")); await tap(...(await mid("#card-drop")));
  await until(() => window.__game.getState().w.items.some((i) => i.kind === "keys")); must("Put down puts them on the ground", (await g(() => window.__game.getState().raccoons[0].pockets.join())) === "keycard");
  // The world: tap, drag, tap the label.
  const at = await g(() => window.__game.where("vetcart")); must("the vet cart is on the screen", !!at); await tap(at.x, at.y); must("tapping something in the park labels it", !(await hidden("look-label")), await page.innerText("#look-label")); await page.waitForTimeout(400); await shot("label");
  await tap(at.x, at.y); await page.waitForTimeout(200); await tap(...(await mid("#look-label"))); /* (a picture takes seconds here, and a label only stays for five) */ await until(() => !document.getElementById("card").classList.contains("hidden")); must("tapping the label opens its card", await hidden("look-label")); await tap(...(await mid("#card-text")));
  if (touch) {
    const cdp = await page.context().newCDPSession(page), send = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) }), [W, H] = [viewport.width, viewport.height], who = () => g(() => { const r = window.__game.getState().raccoons[0]; return [r.x, r.z]; });
    const p = await g(() => window.__game.where("vetcart"));
    await send("touchStart", [[1, p.x, p.y]]); for (let i = 1; i <= 6; i++) await send("touchMove", [[1, p.x + i * 8, p.y]]); await send("touchEnd", []); must("a drag across the same thing isn't a tap", await hidden("look-label"));
    // The stick, held by one thumb while the other opens a card.
    const a = await who(), sx = W * 0.2, sy = H * 0.8; await send("touchStart", [[1, sx, sy]]); await send("touchMove", [[1, sx, sy - 40]]); await page.waitForTimeout(500); const [px, py] = await mid(".pocket[data-kind=keycard]");
    await send("touchStart", [[1, sx, sy - 40], [2, px, py]]); await send("touchEnd", [[1, sx, sy - 40]]); must("a card opens while walking", !(await hidden("card"))); const b = await who(); await page.waitForTimeout(1500); const c = await who(); must("...without taking the stick", Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) > 0.3, `${a} ${b} ${c}`);
    await send("touchEnd", []); await page.waitForTimeout(300); await tap(...(await mid("#card-text"))); must("...closed again", await hidden("card"));
  } else {
    await page.mouse.move(400, 300); await page.mouse.down(); await page.mouse.move(520, 300, { steps: 6 }); await page.mouse.up(); must("a mouse drag isn't a click on something", await hidden("look-label"));
    await page.keyboard.press("l"); await until(() => !document.getElementById("look-label").classList.contains("hidden")); const one = await page.innerText("#look-label"); await page.keyboard.press("l"); await page.waitForTimeout(300); must("L looks at the nearest thing, then the next", (await page.innerText("#look-label")) !== one, one);
    await page.keyboard.press("i"); must("I opens its card", !(await hidden("card"))); await page.keyboard.press("Escape"); must("Escape closes it", await hidden("card"));
  }
  // Beside something to mess with: the button says so, fits, and does it; tapping the thing says what it is.
  await g(() => { const w = window.__game.getState().w; w.guests = []; for (const o of w.guards) o.grace = [1e6, 1e6]; window.__game.setState({ w, t: { ...window.__game.getState().t, crowd_wake_radius: 0 } }); /* (nobody to throw it at) */ window.__game.teleport(1.5, 26.3, 0, 0); window.__game.teleport(-1.2, 27.6, 0, 1); });
  await hold({ holding: "corndog", pockets: ["keycard", "keys"], facing: Math.PI }); await until(() => document.getElementById("btn-chitter").textContent === "Knock over"); await page.waitForTimeout(6000); /* (the camera catches up) */
  must("with the Mischief button's longest words, still nothing covers anything", (await clash()).length === 0, JSON.stringify(await clash())); const fit = await g(() => { const e = document.getElementById("btn-chitter"), was = e.textContent, bad = ["Untie laces", "Let air out", "Knock over", "Pinch hat", "Shake out"].filter((t) => { e.textContent = t; return e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight; }); e.textContent = was; return bad; }); must("its words fit in it", fit.length === 0, fit.join());
  { const p = await g(() => window.__game.where("sign")); must("the sign is on the screen", !!p); await tap(p.x, p.y); await page.waitForTimeout(400); must("tapping it says so", /^Sign/.test(await page.innerText("#look-label")), await page.innerText("#look-label")); await until(() => /Sign/.test(document.getElementById("look-label").textContent) && !document.getElementById("look-label").classList.contains("hidden")); await tap(...(await mid("#look-label"))); await until(() => /knocks it over/.test(document.getElementById("card-text").textContent)); await until(() => document.querySelector("#card img")?.src); }
  must("a prop's card, the slot, the pockets and the buttons, all in their own places", (await clash()).length === 0, JSON.stringify(await clash())); await shot("prop-card"); await tap(...(await mid("#card-text")));
  await tap(...(await mid("#btn-chitter"))); await until(() => window.__game.getState().w.props.some((p) => p.kind === "sign")); must("a tap on Mischief knocks it over, with a snack still in the mouth", (await g(() => window.__game.getState().raccoons[0].holding)) === "corndog");
  // The scrapbook: what's been found, no list of what hasn't.
  await tap(...(await mid("#btn-book"))); must("the scrapbook opens", !(await hidden("book"))); await until(() => [...document.querySelectorAll("#book img")].every((i) => i.src));
  must("...in nobody's way", (await clash()).length === 0, JSON.stringify(await clash()));
  const names = await page.locator(".photo").allInnerTexts(); must("...with what's been carried and looked at", ["Corn dog", "Keycard", "Dale's keys", "Vet cart"].every((n) => names.some((q) => q.includes(n))), names.join(", ")); must("...and no counting", !/\d+ ?(\/|of) ?\d+/.test(await page.innerText("#book"))); await shot("scrapbook");
  await tap(...(await mid(".photo"))); must("a picture opens its page", (await page.locator(".page").count()) === 1); await tap(...(await mid("#book-close"))); must("closed", await hidden("book"));
  await tap(...(await mid("#notepad"))); await until(() => /chitter\. Do it near a guest/.test(document.getElementById("card-text").textContent)); must("the story line says more when tapped", true); await tap(...(await mid("#card-text")));
  await page.reload(); await page.waitForFunction(() => window.__game?.ready); await g(() => window.__game.start()); await until(() => window.__game.getState().phase === "playing"); await tap(...(await mid("#btn-book"))); must("it's all still there next time", (await page.locator(".photo").count()) >= 4);
  await tap(...(await mid("#book-close")));
};
