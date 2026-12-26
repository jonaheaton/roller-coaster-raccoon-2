// What you're carrying, on the screen: a picture and name of the thing in your raccoon's mouth, small pictures of what's in
// its pockets, the card any of them opens when tapped, and the small label over something tapped in the park.
// None of it stops the game, takes the stick or covers the thumbs' corners.
import type { GameState, Who } from "../sim/state";
import { type Pocketed, isPocketed } from "../sim/pockets";
import type { Project, Spot } from "./look";
import { STORY_LINE, TRICKS, cardOf, nextGoal, say, storyMore } from "./cards";
import type { ScrapbookStore } from "./scrapbook-store";

export type Picture = (kind: string, got: (url: string) => void) => void;
const LABEL_FOR = 5000; // ms a label stays if nobody taps it
const $ = (id: string) => document.getElementById(id)!;
export const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** A press on something of ours: at once, and not passed on to the stick or the camera. */
export const press = (el: HTMLElement, f: (e: PointerEvent) => void) => el.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); f(e); });

/** The name of the button that does the mischief, whatever it says at the moment. */
const mischiefName = "Mischief";
/** What a card says, as HTML (without its picture). */
export function cardHtml(kind: string, s: GameState, book: ScrapbookStore): string {
  if (kind.startsWith("story:")) { const id = kind.slice(6) as keyof typeof TRICKS; return `<h3>${esc(STORY_LINE[id] ?? "")}</h3><p>${esc(storyMore(id, s))}</p>`; }
  const c = cardOf(kind), more = say(c.more, s), grab = say(c.grab, s), mis = say(c.mischief, s);
  const done = (c.tricks ?? []).filter((id) => book.pulled(id)), left = (c.tricks ?? []).some((id) => !book.pulled(id));
  return `<h3>${esc(c.name)}</h3><p class="line">${esc(c.line)}</p>${more ? `<p>${esc(more)}</p>` : ""}`
    + (grab ? `<p class="does"><b>Grab</b> ${esc(grab)}</p>` : "") + (mis ? `<p class="does"><b>${mischiefName}</b> ${esc(mis)}</p>` : "")
    + (done.length || left ? `<p class="trick">${done.map((id) => `★ ${esc(TRICKS[id])}`).join(" · ")}${left ? `${done.length ? " · " : ""}<i>?</i>` : ""}</p>` : "");
}

export function createSlot(o: { picture: Picture; project: Project; book: ScrapbookStore; putDown: (k: Pocketed) => void; seen: (kind: string) => void }) {
  const slot = $("slot"), pockets = $("pockets"), card = $("card"), label = $("look-label");
  let shownHeld = "?", shownPockets = "?", open = "", text = "", labelled: Spot | null = null, labelUntil = 0, nextText = 0;
  const img = (kind: string, cls = "") => { const i = document.createElement("img"); i.alt = ""; i.draggable = false; i.className = cls; o.picture(kind, (url) => { i.src = url; }); return i; };

  /** Open the card for this kind (or "story:<goal>"). */
  function openCard(kind: string) {
    if (!kind) return;
    open = kind; text = ""; nextText = 0; label.classList.add("hidden"); labelled = null;
    if (!kind.startsWith("story:")) o.seen(kind);
    const pic = $("card-pic"); pic.replaceChildren(); pic.classList.toggle("hidden", kind.startsWith("story:")); if (!kind.startsWith("story:")) pic.append(img(kind));
    $("card-text").scrollTop = 0; card.classList.remove("hidden");
  }
  function closeCard() { open = ""; card.classList.add("hidden"); }
  // Closing is one tap: anywhere on the card. (Only a longer text that has to scroll waits to see if the finger moves.)
  let downAt: { x: number; y: number } | null = null;
  card.addEventListener("pointerdown", (e) => { e.stopPropagation(); downAt = { x: e.clientX, y: e.clientY }; });
  card.addEventListener("pointerup", (e) => { e.stopPropagation(); if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 12) closeCard(); downAt = null; });
  press($("card-drop"), () => { const k = open; if (isPocketed(k)) o.putDown(k); closeCard(); });
  press(slot, () => { const k = slot.dataset.kind ?? ""; if (open === k) closeCard(); else openCard(k); });
  press(pockets, (e) => { const k = (e.target as HTMLElement).closest<HTMLElement>("[data-kind]")?.dataset.kind; if (k) { if (open === k) closeCard(); else openCard(k); } });
  press(label, () => { if (labelled) openCard(labelled.kind); });

  return {
    openCard, closeCard, get open() { return open; },
    /** A small label over something in the park: its name and one line. Tap it for the card. */
    look(q: Spot | null) {
      labelled = q; label.classList.toggle("hidden", !q); if (!q) return;
      const c = cardOf(q.kind); label.innerHTML = `<b>${esc(c.name)}</b><span>${esc(c.line)}</span>`; label.dataset.kind = q.kind; labelUntil = performance.now() + LABEL_FOR; o.seen(q.kind); place();
    },
    get labelled() { return labelled?.kind ?? ""; },
    update(s: GameState, me: Who, follow: (q: Spot) => Spot) {
      const r = s.raccoons[me], held = r.holding ?? "";
      if (held !== shownHeld) {
        shownHeld = held; slot.classList.toggle("hidden", !held); slot.dataset.kind = held;
        if (held) { const c = cardOf(held); slot.replaceChildren(img(held), Object.assign(document.createElement("span"), { textContent: c.name })); slot.setAttribute("aria-label", `Carrying: ${c.name}`); o.seen(held); slot.classList.remove("pop"); void slot.offsetWidth; slot.classList.add("pop"); }
      }
      const inside = [...r.pockets, ...(s.w.ticket ? ["ticket"] : [])], key = inside.join();
      if (key !== shownPockets) {
        shownPockets = key; pockets.classList.toggle("hidden", !inside.length);
        pockets.replaceChildren(...inside.map((k) => { const b = document.createElement("div"); b.className = "pocket"; b.dataset.kind = k; b.setAttribute("role", "button"); b.setAttribute("aria-label", `In your pocket: ${cardOf(k).name}`); b.append(img(k)); o.seen(k); return b; }));
      }
      const now = performance.now();
      if (labelled) { if (now > labelUntil || r.caught) this.look(null); else { labelled = follow(labelled); place(); } }
      if (open && now > nextText) { // (a card can say how things stand: keep it true)
        nextText = now + 300;
        if (open.startsWith("story:") && open !== `story:${nextGoal(s) ?? ""}`) { const n = nextGoal(s); if (n) openCard(`story:${n}`); else closeCard(); }
        const html = open ? cardHtml(open, s, o.book) : ""; if (html !== text) { $("card-text").innerHTML = html; text = html; }
        const mine = isPocketed(open) && r.pockets.includes(open); $("card-drop").classList.toggle("hidden", !mine); $("card-drop").classList.toggle("dim", !!(r.sewer || r.ride || r.caught));
      }
    },
  };
  /** Keep the label over its thing, and inside the screen. */
  function place() {
    const q = labelled; if (!q) return;
    const p = o.project(q.x, q.y, q.z); if (!p) { label.classList.add("hidden"); labelled = null; return; }
    const w = label.offsetWidth, h = label.offsetHeight, up = Math.min(90, Math.max(22, q.r * p.perM));
    const x = Math.max(8, Math.min(innerWidth - w - 8, p.x - w / 2)), above = p.y - up - h - 6, y = above > 104 || p.y > innerHeight * 0.5 ? Math.max(60, above) : p.y + up;
    label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}
