// The scrapbook: everything you've discovered, as pictures, and the tricks you've pulled off. It lists nothing you haven't
// found and counts nothing down. A page has a "?" where there's more to that thing than you've seen so far.
import type { GameState } from "../sim/state";
import type { PrankId } from "../sim/world";
import { cardOf, TRICKS, TRICK_PAGE } from "./cards";
import type { ScrapbookStore } from "./scrapbook-store";
import { type Picture, cardHtml, esc } from "./slot";

const $ = (id: string) => document.getElementById(id)!;

export function createScrapbook(o: { picture: Picture; book: ScrapbookStore; state: () => GameState }) {
  const el = $("book"), pages = $("book-pages"), btn = $("btn-book");
  let tab: "things" | "tricks" = "things", page = "", open = false;
  const pic = (kind: string) => { const i = document.createElement("img"); i.alt = ""; i.draggable = false; o.picture(kind, (url) => { i.src = url; }); return i; };
  function show() {
    el.classList.toggle("hidden", !open); if (!open) return;
    $("book-things").classList.toggle("on", tab === "things" && !page); $("book-tricks").classList.toggle("on", tab === "tricks" && !page);
    pages.replaceChildren(); pages.scrollTop = 0; pages.className = page ? "one" : "many";
    if (page) {
      const trick = page.startsWith("trick:") ? (page.slice(6) as PrankId) : null, box = document.createElement("div"); box.className = "page";
      const text = document.createElement("div");
      if (trick) { const c = o.book.tricks().find(([id]) => id === trick)?.[1] ?? 0; text.innerHTML = `<h3>${esc(TRICKS[trick])}</h3><p>${esc(TRICK_PAGE[trick].line)}</p>${c ? `<p class="does">+${c} coins</p>` : ""}`; }
      else text.innerHTML = cardHtml(page, o.state(), o.book);
      box.append(pic(trick ? TRICK_PAGE[trick].pic : page), text); pages.append(box); return;
    }
    const all: { key: string; pic: string; name: string; more?: boolean }[] = tab === "tricks" ? o.book.tricks().map(([id, c]) => ({ key: `trick:${id}`, pic: TRICK_PAGE[id].pic, name: `${TRICKS[id]}${c ? ` +${c}` : ""}` }))
      : o.book.seen().map((k) => ({ key: k, pic: k, name: cardOf(k).name, more: (cardOf(k).tricks ?? []).some((id) => !o.book.pulled(id)) }));
    if (!all.length) { const p = document.createElement("p"); p.className = "blank"; p.textContent = tab === "tricks" ? "Nothing yet. The day is young." : "Empty, for now."; pages.append(p); }
    for (const q of all.reverse()) { // newest first
      const b = document.createElement("div"); b.className = "photo"; b.dataset.key = q.key; b.setAttribute("role", "button"); b.append(pic(q.pic), Object.assign(document.createElement("span"), { textContent: q.name }));
      if (q.more) b.append(Object.assign(document.createElement("i"), { textContent: "?" })); pages.append(b);
    }
  }
  const toggle = (on = !open) => { open = on; page = ""; btn.classList.remove("new"); show(); };
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  btn.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); toggle(); });
  // (clicks, not presses: the pages scroll under the finger)
  $("book-close").addEventListener("click", () => toggle(false));
  $("book-things").addEventListener("click", () => { tab = "things"; page = ""; show(); });
  $("book-tricks").addEventListener("click", () => { tab = "tricks"; page = ""; show(); });
  pages.addEventListener("click", (e) => { if (page) { page = ""; show(); return; } const k = (e.target as HTMLElement).closest<HTMLElement>(".photo")?.dataset.key; if (k) { page = k; show(); } });
  return { toggle, get open() { return open; }, /** Something new went in. */ added() { btn.classList.remove("new"); void btn.offsetWidth; btn.classList.add("new"); if (open && !page) show(); } };
}
