import { chromium } from "playwright";
import fs from "node:fs";
const PORT = 4193, OUT = "/tmp/review-ux";
const VPS = [[667,375],[844,390],[932,430],[390,844]];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const rects = async (p) => p.evaluate(() => {
  const ids = ["notepad","clock","coins","toast","btn-chitter","btn-jump","btn-grab","btn-swap","feedback-btn","mute","build","net","hud","controls"];
  const o = {};
  for (const id of ids) { const e = document.getElementById(id); if (!e) continue; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    o[id] = { x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), r:Math.round(r.right), b:Math.round(r.bottom), vis: cs.display!=="none" && cs.visibility!=="hidden", op: cs.opacity, fs: cs.fontSize }; }
  return o; });
for (const [w,h] of VPS) {
  const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:3, isMobile:true, hasTouch:true });
  const p = await ctx.newPage();
  const errs=[]; p.on("pageerror",e=>errs.push(String(e))); p.on("console",m=>{if(m.type()==="error")errs.push(m.text())});
  await p.goto(`http://127.0.0.1:${PORT}/?test&seed=11&time=day`);
  await p.waitForFunction(()=>window.__game&&window.__game.ready,null,{timeout:60000});
  const tag=`${w}x${h}`;
  await p.screenshot({path:`${OUT}/${tag}-title.png`});
  const tr = await p.evaluate(()=>{const e=document.querySelector("#title");return {sh:e.scrollHeight,ch:e.clientHeight}});
  console.log(tag,"title scroll",JSON.stringify(tr));
  await p.tap("#start");
  await p.waitForTimeout(500);
  await p.evaluate(()=>window.__game.step(10));
  await p.screenshot({path:`${OUT}/${tag}-play.png`});
  console.log(tag, JSON.stringify(await rects(p)));
  console.log(tag, "errs", errs.slice(0,3));
  await ctx.close();
}
await b.close();
