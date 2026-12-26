// In-game playtest notes. The 📝 button pauses input and opens a small form. The note is
// sent with context the game adds itself (build, where you are, park time, pranks, frame
// rate) so it can be acted on later:
//   Post to GitHub: opens a prefilled issue on the game's repo (needs a GitHub login).
//   Share…: the phone's share sheet (Messages, email), or copy to the clipboard.
// Every note is also kept in localStorage, so nothing is lost if posting fails.
import type { GameState, Who } from "./sim/state";

const REPO = "jonaheaton/roller-coaster-raccoon-2";

type Ctx = {
  state: () => GameState; active: () => Who; role: () => string; room: () => string; build: string; style: string;
  hour: () => number; fps: () => number; drawCalls: () => number; quality: () => number; onOpen: () => void; onClose: () => void;
};

export function setupFeedback(c: Ctx) {
  const $ = (id: string) => document.getElementById(id)!;
  const box = $("feedback"), text = $("fb-text") as HTMLTextAreaElement, status = $("feedback-status");

  function context(): string {
    const s = c.state(), r = s.raccoons[c.active()];
    const h = c.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    return [
      `build: ${c.build}`,
      `mode: ${c.role()}${c.room() ? ` (room ${c.room()})` : ""}, look: ${c.style}`,
      `park time: ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}, round time: ${(s.tick / s.t.ticksPerSecond / 60).toFixed(1)} min`,
      `my raccoon: #${c.active()} at x=${r.x.toFixed(1)} y=${r.y.toFixed(1)} z=${r.z.toFixed(1)}${r.holding ? `, holding ${r.holding}` : ""}${r.pockets.length ? `, in its pockets: ${r.pockets.join(" and ")}` : ""}${r.caught ? ", in an officer's sack" : ""}`,
      ...s.w.guards.map((g, i) => `${["Officer Barb", "Officer Dale"][i]}: ${g.mode} at x=${g.x.toFixed(1)} z=${g.z.toFixed(1)}, suspicion ${g.sus.map((v) => v.toFixed(2)).join("/")}`),
      `pranks done: ${Object.entries(s.w.pranks).filter(([, v]) => v >= 0).map(([k]) => k).join(", ") || "none"}, coins ${s.w.coins}`,
      `performance: ${c.fps().toFixed(0)} fps, ${c.drawCalls()} draw calls, quality step ${c.quality()} (0 = full)`,
      `screen: ${innerWidth}x${innerHeight} @${devicePixelRatio}x, ${navigator.userAgent.replace(/\s+/g, " ").slice(0, 140)}`,
    ].join("\n");
  }
  function note(): { title: string; body: string } | null {
    const t = text.value.trim();
    if (!t) { status.textContent = "Write a note first."; text.focus(); return null; }
    const title = `Playtest: ${t.split("\n")[0].slice(0, 70)}`;
    const body = `${t}\n\n---\n${context()}`;
    try {
      const saved = JSON.parse(localStorage.getItem("playtest-notes") || "[]");
      saved.push({ at: new Date().toISOString(), title, body });
      localStorage.setItem("playtest-notes", JSON.stringify(saved.slice(-50)));
    } catch { /* storage unavailable */ }
    return { title, body };
  }
  function open() {
    box.classList.remove("hidden");
    status.textContent = "";
    c.onOpen();
    if (!matchMedia("(pointer: coarse)").matches) setTimeout(() => text.focus(), 50); // on phones, let them tap the box (no keyboard jumping up over the buttons)
  }
  function close() {
    box.classList.add("hidden");
    text.blur();
    c.onClose();
  }

  $("feedback-btn").addEventListener("click", open);
  $("fb-cancel").addEventListener("click", close);
  $("fb-github").addEventListener("click", () => {
    const n = note();
    if (!n) return;
    const url = `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(n.title)}&body=${encodeURIComponent(n.body)}`;
    window.open(url, "_blank", "noopener");
    status.textContent = "Opened GitHub in a new tab: tap Submit there. Your note is also saved on this phone.";
    text.value = "";
  });
  $("fb-share").addEventListener("click", async () => {
    const n = note();
    if (!n) return;
    const msg = `${n.title}\n\n${n.body}`;
    try {
      if (navigator.share) { await navigator.share({ title: n.title, text: msg }); status.textContent = "Shared. Thanks!"; }
      else { await navigator.clipboard.writeText(msg); status.textContent = "Copied to the clipboard: paste it anywhere."; }
      text.value = "";
    } catch { status.textContent = "Not shared. Your note is still in the box (and saved on this phone)."; }
  });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); }); // tap outside the card to go back (the note stays saved)
  return { open, close, context };
}
