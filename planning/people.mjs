// Everyone who visits the park in the planner's week: every guest has a name, an age, a personality,
// a few things about them, and a routine (when they usually come and go, what they like to do).
// Each day the routine wobbles a little (seeded, so the same week every time).
// Shared by scripts/build-planner.ts (checks and stats) and planning/page.html (inlined; `export` stripped).

export const ACTS = {
  thrill: { label: "thrill rides", secs: 0.35, at: ["coaster", "drop_tower", "scrambler", "bumper"] },
  gentle: { label: "gentle rides", secs: 0.35, at: ["carousel", "ferris"] },
  water: { label: "water rides", secs: 0.4, at: ["flume_station", "splash_pad", "boathouse", "sub_ride"] },
  games: { label: "midway games", secs: 0.25, at: ["ring_toss", "striker", "moles", "duck_pond"] },
  food: { label: "snacks", secs: 0.3, at: ["snack_stand", "popcorn_cart", "cotton_cart", "food_court"] },
  animals: { label: "the zoo", secs: 0.55, at: ["zoo", "penguin_pool", "monkey_house", "bear_pit"] },
  shows: { label: "shows", secs: 0.5, at: ["stage", "juggler", "dunk_tank", "pinata"] },
  shop: { label: "shopping", secs: 0.25, at: ["gift_shop", "balloon_cart"] },
  rest: { label: "sitting about", secs: 0.4, at: ["benches_plaza", "bench_lake", "picnic_green", "fountain", "lake_bridge"] },
};
const MEALS = ["food_court", "snack_stand", "picnic_green", "food_court"];
export const GATES = ["gate", "gate_zoo", "gate_east"]; // the front gate, the zoo gate (west), the east gate
const GATE_PREF = { family: [6, 2, 2], grand: [5, 3, 2], teens: [4, 2, 4], couple: [5, 2, 3], early: [3, 4, 3], solo: [4, 3, 3], friends: [5, 1, 4], owls: [5, 1, 4], band: [7, 1, 2], school: [1, 0, 0], regular: [6, 2, 2] };

// ---------- seeded randomness ----------
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const range = (r, a, b) => a + (b - a) * r();
function weighted(r, obj) { const e = Object.entries(obj); let s = 0; for (const [, w] of e) s += w; let x = r() * s; for (const [k, w] of e) { if ((x -= w) <= 0) return k } return e[e.length - 1][0] }

// ---------- names and details ----------
const FIRST = {
  kid: "Ava Leo Mia Noah Zara Omar Lily Max Ivy Finn Ruby Kai Nora Eli Maya Theo Rosa Sam Luna Jude Ada Felix Iris Milo Hana Arlo Ella Ezra Cleo Otis Nia Hugo Pia Rafi Jade Ben Tess Ravi Juno Gus Lucia Toby Amara Jonah Esme Dev Wren Kofi Sadie Mateo Lola Ike Freya Yusuf Mabel Rio Daisy Remy Anya Ollie Suki Abe Greta Nico Talia Wes Ines Cal Poppy Ty Zuri Rex Fern Jin Opal Sol Beatrix Ari Hattie Ned Saoirse Lev Coco Bodhi Elsie Dax".split(" "),
  teen: "Jayden Priya Marcus Sienna Tariq Chloe Diego Kenji Brooklyn Malik Harper Andre Yasmin Logan Imani Tyler Sofia Mason Aaliyah Ryan Leila Dante Gemma Cole Nadia Xavier Riley Jamal Paige Hunter Ximena Trent Keisha Bryce Mina Austin Talulah Devon Farah Cody Skye Raj Bianca Shane Amira Colton Jess Tomas Willa Dmitri Kenzie Rashad Aubrey Kyle Noor".split(" "),
  adult: "Dana Marcus Grace Victor Helen Rob Lena Andre Sara Tom Nina Paul Mei Carlos Beth Raj Olga Kevin Tanya Luis Fiona Mark Aisha Greg Hannah Pedro Jill Simon Claire Dev Rosa Neil Kim Sean Laura Hiro Erin Matt Sonia Ivan Jen Femi Kate Diego Rachel Arjun Holly Ben Leah Omar Tess Gary Wanda Ray Monica Jamie Bea Kurt Yuki Frank Joy Abdul Lorna Pete Sunita Brad Imelda Stu Anika Dwayne Margo Tobias Ingrid Gil Cass Rahul Nell Hector Bonnie Fritz Esther Tyrone Polly Vik Jo".split(" "),
  senior: "Agnes Walter Doris Herb Edna Mort Mavis Irving Pearl Clarence Hazel Bernard Gladys Norman Ethel Sid Ruth Leon Dolores Arthur Vera Stanley Phyllis Ernie Rosalind Melvin Opal Lloyd Thelma Vernon Bea Horace Imogen Rudy Florence Abe Winifred Ike Maude Gus Ida Cyril Lottie Otto Wilma Fred Nell Ignatius Eunice Saul".split(" "),
};
const LAST = "Abara Ackerley Adler Alvarez Amsel Banerjee Barlow Batista Beaumont Belasco Birch Blom Boateng Bramble Brennan Bui Burkhardt Calloway Carrasco Chandra Chen Cho Clement Cobb Costa Crumb Dabrowski Dalgleish Dasgupta Devereux Diallo Dimitrov Doolittle Dubois Duffy Eklund Elsworth Esposito Farnsworth Fennimore Ferraro Figg Finch Flores Forsythe Fujita Gallagher Garza Gilmore Goldberg Gonzaga Gruber Gupta Haddad Halloran Hargreaves Hatfield Hendrix Herrera Holloway Honeycutt Hsu Ibarra Iqbal Jablonski Jansen Jimenez Joshi Kaminski Kapoor Kavanagh Keane Kim Kowal Krause Kuznetsov Laine Larkspur Lau Lemaire Lindqvist Lopez Lundgren MacAllister Maddox Malloy Marchetti Mbeki McGinty Mendoza Mirza Molina Moreau Mukherjee Murphy Nakamura Navarro Nguyen Nightingale Novak Nwosu Oakley Obi Ochoa OHara Okonkwo Olsen Ortega Osei Pappas Park Pasternak Patel Pemberton Penhaligon Petrov Pham Pickering Pinto Popescu Quayle Quinn Rahman Ramos Rasmussen Reyes Rinaldi Rivera Rosenthal Rossi Ruiz Saito Salazar Sandoval Santos Schmidt Sepulveda Shapiro Sharma Shimizu Sinclair Singh Sokolov Sorensen Stavros Sullivan Suzuki Takahashi Tamura Teague Thornbury Tibbs Torres Tran Trujillo Underhill Valdez Vance Varga Vasquez Venkat Vogel Wainwright Wallace Watanabe Weatherby Whitlock Wilder Winslow Wojcik Xu Yamada Yilmaz Yoon Zamora Zeller Zhang Zielinski".split(" ").map((s) => s === "OHara" ? "O'Hara" : s);
const JOBS = "dentist|bus driver|accountant|nurse|plumber|florist|software tester|primary-school teacher|chef|lawyer|hairdresser|electrician|pharmacist|postal worker|vet|librarian|baker|taxi driver|dental hygienist|firefighter|graphic designer|cashier|wedding photographer|real-estate agent|personal trainer|forklift driver|tax inspector|zookeeper at another zoo|radio DJ|crossing guard|dog groomer|locksmith|museum guide|nail technician|IT support|car salesman|kindergarten aide|sous-chef|insurance clerk|piano tuner|carpenter|pilot|stay-at-home parent|night-shift nurse|beekeeper|security guard at the mall|dental receptionist|pastry chef|roofer|optician|ice-cream van driver|tattoo artist|lifeguard|street sweeper|sign painter|school-bus mechanic".split("|");
const QUIRK = {
  kid: ["won't go on anything without their stuffed giraffe", "asks every staff member if they've seen a raccoon", "counts every duck out loud", "keeps their ticket in their mouth", "wants to be a zookeeper and says so a lot", "collects bottle caps from the bins", "cries if the balloon pops (it always pops)", "is convinced the bear can talk", "has a loose tooth and shows everyone", "runs everywhere, never walks", "always needs the toilet right after the queue", "trades snacks with strangers", "copies whatever the mascot does", "wears a cape all day", "has memorised the coaster height sign and is one inch short", "hides under the picnic tables", "narrates everything like a nature show", "won't eat anything that isn't beige", "carries a jar for 'catching things'", "screams on the carousel just for fun"],
  teen: ["films everything for a channel with nine subscribers", "pretends not to know their family", "dares friends to ride the Scrambler with eyes open", "has spent all their money on the high striker", "is on a first date and very nervous", "eats nothing but cotton candy", "knows every shortcut through the park", "is supposed to be at a cello lesson", "rates every ride out of ten, loudly", "keeps checking the bumper-car scoreboard", "wears headphones all day and hears nothing", "is saving up for a stuffed raccoon at the gift shop", "argues with the ring-toss operator about physics", "does a backflip off every bench", "texts a running commentary to their mum"],
  adult: ["checks the time every five minutes", "takes a photo of every sign", "has opinions about the queue lines", "spends too long at the ring toss trying to win back their money", "keeps the receipts", "brings their own ketchup", "is on a work call half the day", "is secretly scared of the Ferris wheel", "wins at whack-a-mole every time", "tells everyone about their cat", "walks around reading the park map upside down", "hums the carousel song for days", "tips the juggler too much", "asks for the manager more than once", "naps standing up in queues", "overpacks: three umbrellas", "is training for a marathon and stretches on every bench", "feeds the ducks half of every snack", "tries every flavour at the snack stand", "loses their sunglasses on every ride"],
  senior: ["has been coming since the park opened", "remembers when the coaster was 'the Wooden Wonder'", "feeds the pigeons crumbs from a paper bag", "naps on the lakeside bench after lunch", "keeps a notebook of the fireworks each week", "complains the music is too loud", "wins at the ring toss and gives the prize away", "tells the penguins about their grandchildren", "brings a folding chair", "knows Barb's first name and uses it", "walks with a cane they mostly wave about", "wears a hearing aid that whistles near the PA", "tips the janitors", "sits through the band with fingers in their ears"],
};
const CARRY = [
  ["a corn dog", "corndog"], ["an ice cream", "ice_cream"], ["a tub of popcorn", "popcorn"], ["a balloon", "balloons"], ["a pocketful of coins", "coin"], ["a picnic lunchbox", "lunchbox"],
  ["a bag of bread for the ducks", "bread"], ["a phone on a selfie stick"], ["a fold-out park map"], ["a big water bottle"], ["sunscreen"], ["a camera"], ["a sun umbrella"],
  ["a giant plush from the ring toss"], ["a souvenir cup"], ["a backpack full of snacks", "snack"], ["a stack of ride tickets", "ticket"], ["a paperback"], ["a knitting bag"], ["a frisbee"],
];
const KIDCARRY = [["a whoopee cushion", "whoopee"], ["a bag of marbles", "marbles"], ["a water balloon", "water_balloon"], ["a toy raccoon"], ["a juice box"], ["a bubble wand"], ["a sticker book"], ["a pinwheel"]];
const HATS = [["a baseball cap"], ["a floppy sun hat"], ["a bucket hat"], ["a propeller beanie", "propeller_cap"], ["mouse-ear headband"], ["a cowboy hat"], ["a visor"], ["a beret"], ["a fishing hat"], ["a raccoon-tail hat"], ["a straw boater"], ["a knitted bobble hat"]];
const TRAITS_BY_AGE = {
  kid: { superfan: 3, jumpy: 2, nosy: 3, "thrill-seeker": 2, foodie: 2, "weak stomach": 1, "big-hearted": 2, "show-off": 1, tidy: 0.5, sleepy: 0.5, "hot-headed": 0.5, complainer: 0.5 },
  teen: { "show-off": 3, "thrill-seeker": 3, "hot-headed": 2, foodie: 2, nosy: 1, jumpy: 1, "weak stomach": 1, sleepy: 1, superfan: 0.5, complainer: 0.5, "big-hearted": 0.5, tidy: 0.3 },
  adult: { foodie: 2, complainer: 2, tidy: 1.5, "hot-headed": 1.5, sleepy: 1, "weak stomach": 1.2, jumpy: 1, nosy: 1, "big-hearted": 1.2, "show-off": 0.8, "thrill-seeker": 1, superfan: 0.4 },
  senior: { sleepy: 3, complainer: 2.5, tidy: 2, nosy: 2, "big-hearted": 2, foodie: 1.5, "weak stomach": 1, jumpy: 1, "hot-headed": 0.8, superfan: 0.3, "show-off": 0.2, "thrill-seeker": 0.2 },
};
const LIKES_BY_AGE = {
  kid: { gentle: 3, water: 3, animals: 3, games: 2, food: 2, shows: 2, thrill: 1, shop: 1, rest: 0.2 },
  teen: { thrill: 4, games: 3, food: 2, water: 2, shows: 1, shop: 1, gentle: 0.5, animals: 0.5, rest: 0.5 },
  adult: { food: 2, thrill: 1.5, gentle: 1.5, shows: 1.5, rest: 1.5, games: 1, water: 1, animals: 1, shop: 0.7 },
  senior: { rest: 3, animals: 2.5, gentle: 2, food: 2, shows: 2, shop: 1, games: 0.5, water: 0.3, thrill: 0.1 },
};
const ageGroup = (a) => (a < 13 ? "kid" : a < 18 ? "teen" : a < 65 ? "adult" : "senior");

// ---------- kinds of group ----------
// days: how keen this kind of group is on each day; arrive / stay in hours.
const DAYK = (sun, mon, tue, wed, thu, fri, sat) => ({ Sun: sun, Mon: mon, Tue: tue, Wed: wed, Thu: thu, Fri: fri, Sat: sat });
const KINDS = {
  family: { w: 24, label: "family", days: DAYK(1, 0.12, 0.15, 0.3, 0.15, 0.3, 1), arrive: [8.5, 14.5], stay: [4, 8.5], likes: ["gentle", "water", "animals", "food", "games", "shows"] },
  grand: { w: 9, label: "grandparent outing", days: DAYK(0.4, 0.35, 0.3, 0.35, 0.35, 0.3, 0.4), arrive: [9, 13.5], stay: [3.5, 5.5], likes: ["animals", "gentle", "rest", "food", "shows"] },
  teens: { w: 14, label: "teenagers", days: DAYK(0.35, 0.15, 0.15, 0.2, 0.15, 0.55, 0.6), arrive: [13, 17], stay: [3.5, 6], likes: ["thrill", "games", "food", "water"] },
  couple: { w: 12, label: "couple", days: DAYK(0.35, 0.2, 0.2, 0.2, 0.25, 0.45, 0.5), arrive: [10, 20.5], stay: [3, 5.5], likes: ["gentle", "food", "shows", "rest", "games"] },
  early: { w: 10, label: "early birds", days: DAYK(0.45, 0.5, 0.5, 0.5, 0.5, 0.45, 0.45), arrive: [6, 7.75], stay: [0.75, 2], likes: ["rest", "animals", "food", "gentle"] },
  solo: { w: 15, label: "on their own", days: DAYK(0.35, 0.4, 0.35, 0.35, 0.4, 0.3, 0.35), arrive: [6, 10], stay: [1.5, 4.5], likes: ["rest", "animals", "food", "shows"] },
  friends: { w: 16, label: "friends", days: DAYK(0.3, 0.12, 0.15, 0.15, 0.2, 0.55, 0.6), arrive: [16.5, 21], stay: [3.5, 6], likes: ["thrill", "food", "shows", "games", "gentle"] },
  owls: { w: 9, label: "night owls", days: DAYK(0.15, 0.1, 0.1, 0.1, 0.15, 0.55, 0.55), arrive: [20.5, 23], stay: [2, 3.5], likes: ["thrill", "food", "gentle", "rest"] },
  band: { w: 6, label: "here for the band", days: DAYK(0.02, 0.01, 0.01, 0.01, 0.02, 1, 0.05), arrive: [18.8, 20.5], stay: [4.5, 6], likes: ["shows", "food", "thrill"], spot: "stage" },
};
const HABITS = { regular: 0.16, sometimes: 0.64, once: 0.2 };
const EARLY_WHAT = ["a morning jog round the lake path", "walking the dog before work (the dog waits at the gate)", "first coffee at the snack stand", "a season-pass stroll before the crowds", "early zoo visit to see the animals fed"];
const ONCE_WHY = ["tourists, first visit", "a birthday treat", "visiting from out of town", "won free tickets on the radio", "a work outing", "a first visit since they were kids", "an anniversary trip", "a reward for a good school report"];

function members(r, kind) {
  const ages = [];
  const add = (lo, hi) => ages.push(Math.round(range(r, lo, hi)));
  if (kind === "family") { add(28, 50); if (r() < 0.8) add(28, 50); const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) add(r() < 0.75 ? 3 : 13, r() < 0.75 ? 12 : 16) }
  else if (kind === "grand") { add(64, 82); if (r() < 0.5) add(64, 82); const n = 1 + Math.floor(r() * 2); for (let i = 0; i < n; i++) add(4, 11) }
  else if (kind === "teens") { const n = 2 + Math.floor(r() * 3); for (let i = 0; i < n; i++) add(13, 17) }
  else if (kind === "couple") { const a = range(r, 20, 75); add(a - 2, a + 2); add(a - 4, a + 4) }
  else if (kind === "early") { const n = r() < 0.6 ? 1 : 2; for (let i = 0; i < n; i++) add(r() < 0.5 ? 25 : 55, r() < 0.5 ? 45 : 80) }
  else if (kind === "solo") { add(r() < 0.55 ? 65 : 22, r() < 0.55 ? 86 : 64) }
  else if (kind === "friends" || kind === "band") { const n = 2 + Math.floor(r() * 3); const a = range(r, 18, 45); for (let i = 0; i < n; i++) add(a - 3, a + 3) }
  else if (kind === "owls") { const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) add(18, 30) }
  return ages.map((a) => Math.max(1, a));
}

export function makePeople(D) {
  const r = rng(20261215);
  const DAYS = D.week;
  const used = new Set();
  const people = [], parties = [];
  const traitsFor = (age) => { const t = [weighted(r, TRAITS_BY_AGE[ageGroup(age)])]; if (r() < 0.45) { const u = weighted(r, TRAITS_BY_AGE[ageGroup(age)]); if (u !== t[0]) t.push(u) } return t };
  const likeOf = (age) => weighted(r, LIKES_BY_AGE[ageGroup(age)]);
  function person(o) {
    const g = ageGroup(o.age);
    const carries = [];
    if (r() < 0.75) carries.push(pick(r, CARRY)); if (g === "kid" && r() < 0.5) carries.push(pick(r, KIDCARRY)); if (r() < 0.2) { const c = pick(r, CARRY); if (!carries.includes(c)) carries.push(c) }
    const p = {
      id: "p" + people.length, name: o.name, age: o.age, group: g, traits: o.traits ?? traitsFor(o.age),
      job: o.job ?? (g === "adult" ? pick(r, JOBS) : g === "senior" ? "retired " + pick(r, JOBS) : g === "teen" ? `year ${o.age - 4} at school` : o.age < 5 ? "too young for school" : `year ${Math.max(1, o.age - 5)} at school`),
      quirk: o.quirk ?? pick(r, QUIRK[g]), carries: carries.map((c) => c[0]), carryIds: carries.map((c) => c[1] ?? null),
      hat: r() < (g === "senior" ? 0.6 : 0.4) ? pick(r, HATS) : null, loves: o.loves ?? likeOf(o.age), party: o.party, story: o.story ?? null, storyCarries: o.storyCarries ?? null, lead: !!o.lead,
    };
    p.hatItem = p.hat?.[1] ?? null; p.hat = p.hat?.[0] ?? null;
    people.push(p); return p;
  }
  function freshName(age, last) {
    for (let k = 0; k < 50; k++) { const n = `${pick(r, FIRST[ageGroup(age)])} ${last ?? pick(r, LAST)}`; if (!used.has(n)) { used.add(n); return n } }
    const n = `${pick(r, FIRST[ageGroup(age)])} ${pick(r, LAST)}-${pick(r, LAST)}`; used.add(n); return n;
  }
  function favsFrom(likes, spot) {
    const f = [];
    for (const l of likes) for (const at of ACTS[l].at) if (!f.includes(at)) f.push(at);
    for (let i = f.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[f[i], f[j]] = [f[j], f[i]] }
    const out = f.slice(0, 7);
    if (spot) for (let i = 0; i < 3; i++) out.splice(i * 3, 0, spot);
    return out;
  }

  // the storied regulars (plan.json guests), with their groups
  const storied = {};
  for (const g of D.guests ?? []) {
    if (g.joins) continue;
    const pid = "g_" + g.id;
    const specs = g.party ?? [{ name: g.name, age: g.age ?? 40, lead: true }];
    const party = { id: pid, kind: g.class ? "school" : "regular", story: g, label: g.who, days: Object.fromEntries(DAYS.map((d) => [d, g.days.includes(d) ? 1 : 0])), fixed: true, arrive: g.hours[0], leave: g.hours[1], spot: g.spot, members: [], habitText: g.days.length === 7 ? "every day" : g.days.join(", ") };
    for (const s of specs) { used.add(s.name); party.members.push(person({ name: s.name, age: s.age, traits: s.traits ?? g.traits, party: pid, story: s.lead ? g.story : null, storyCarries: s.lead ? g.carries : null, lead: s.lead }).id) }
    for (const j of (D.guests ?? []).filter((x) => x.joins === g.id)) for (const s of j.party ?? [{ name: j.name, age: 10 }]) { used.add(s.name); party.members.push(person({ name: s.name, age: s.age, traits: j.traits, party: pid, story: s.lead ? j.story : null, storyCarries: s.lead ? j.carries : null, lead: s.lead }).id) }
    if (g.class) { const lasts = []; for (let i = 0; i < g.class.kids; i++) party.members.push(person({ name: freshName(10), age: 9 + Math.floor(r() * 2), party: pid }).id); for (let i = 0; i < g.class.helpers; i++) party.members.push(person({ name: freshName(40), age: 32 + Math.floor(r() * 15), party: pid, job: "parent helper" }).id); party.label = g.class.name }
    const leadAge = people.find((p) => p.id === party.members[0]).age;
    party.favs = favsFrom(g.class ? ["animals", "gentle", "games"] : [...new Set([likeOf(leadAge), likeOf(leadAge), likeOf(leadAge)])], g.spot);
    party.meal = g.class ? "picnic" : g.spot === "food_court" || g.spot === "snack_stand" ? g.spot : pick(r, MEALS);
    party.gate = g.class ? 0 : Number(weighted(r, { 0: 6, 1: 2, 2: 2 }));
    parties.push(party); storied[g.id] = party;
  }

  // everyone else
  const N = D.attendance.parties ?? 460;
  for (let i = 0; i < N; i++) {
    const kind = weighted(r, Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.w])));
    const K = KINDS[kind];
    const ages = members(r, kind);
    const shared = kind === "family" || kind === "grand" || (kind === "couple" && r() < 0.6) ? pick(r, LAST) : null;
    const pid = "q" + i;
    const party = { id: pid, kind, label: K.label, members: [], spot: K.spot ?? null };
    for (const a of ages) party.members.push(person({ name: freshName(a, shared), age: a, party: pid }).id);
    // habit: how often they come
    let habit = weighted(r, HABITS); if (kind === "band") habit = "sometimes";
    const days = {};
    if (habit === "regular") { const fav = [weighted(r, K.days)]; if (r() < 0.5) { const b = weighted(r, K.days); if (!fav.includes(b)) fav.push(b) } for (const d of DAYS) days[d] = fav.includes(d) ? 0.9 : 0.03; party.habitText = `most ${fav.map((d) => d + "s").join(" and ")}` }
    else if (habit === "once") { const d1 = weighted(r, K.days); for (const d of DAYS) days[d] = d === d1 ? 1 : 0; party.habitText = `just this ${d1} (${pick(r, ONCE_WHY)})` }
    else { for (const d of DAYS) days[d] = K.days[d]; const best = DAYS.filter((d) => K.days[d] >= 0.5); party.habitText = best.length ? `now and then, mostly ${best.join(" and ")}` : "now and then" }
    party.habit = habit; party.days = days;
    party.arrive = Math.round(range(r, ...K.arrive) * 4) / 4;
    party.stay = range(r, ...K.stay);
    if (kind === "teens" && r() < 0.5) party.weekdayLate = true; // after school on weekdays
    const lead = people.find((p) => p.id === party.members[0]);
    const likes = [...new Set([...K.likes.filter(() => r() < 0.6), ...party.members.map((m) => people.find((p) => p.id === m).loves)])];
    party.favs = favsFrom(likes.length ? likes : K.likes, party.spot);
    party.meal = pick(r, MEALS);
    if (kind === "early") party.habitText += `: ${pick(r, EARLY_WHAT)}`;
    party.gate = Number(weighted(r, Object.fromEntries((GATE_PREF[kind] ?? [6, 2, 2]).map((w, i) => [i, w]))));
    lead.lead = true;
    parties.push(party);
  }

  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const partyOf = Object.fromEntries(parties.map((p) => [p.id, p]));
  const placeAt = (id) => D.places[id]?.at;
  const OPEN = D.attendance.open; // [6, 25.5]
  const band = (a) => (a < 10 ? 0 : a < 16 ? 1 : 2);

  // one group's day: do they come, when, and their stops [place, from, to]
  function dayPlan(party, d, scale = 1) {
    const r2 = rng(hashStr(party.id + ":" + d));
    const dn = DAYS[d];
    let p = party.days[dn] ?? 0;
    if (!party.fixed && party.habit === "sometimes") p = Math.min(1, p * (Array.isArray(scale) ? scale[band(party.arrive)] : scale));
    if (r2() >= p) return null;
    let arrive, leave;
    if (party.fixed) { arrive = party.arrive + Math.round(range(r2, -0.25, 0.25) * 12) / 12; leave = party.leave + Math.round(range(r2, -0.25, 0.25) * 12) / 12 }
    else {
      let a = party.arrive;
      if (party.weekdayLate && !["Sat", "Sun"].includes(dn)) a = Math.max(a, 15.5);
      arrive = a + Math.round(range(r2, -0.6, 0.6) * 12) / 12;
      leave = arrive + party.stay * range(r2, 0.8, 1.2);
    }
    arrive = Math.max(OPEN[0], arrive); leave = Math.min(OPEN[1] - 0.05, leave);
    if (leave - arrive < 0.5) return null;
    // Today's plan: a few of their favourite things (2 to 4, different each day), plus lunch or dinner if they're
    // in at mealtime, with walking time between stops (at walking pace, in the park's squeezed day).
    const at = (id) => placeAt(id) ?? placeAt("gate");
    const mph = (D.guestSpeed ?? 1.4) / (24 / ((D.clock?.dayMinutes ?? 18) * 60)); // metres per park hour
    const walkH = (a, b) => { const p = at(a), q = at(b); return Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) * 1.5 / mph };
    const pool = [...party.favs].filter((x) => x !== party.spot);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r2() * (i + 1));[pool[i], pool[j]] = [pool[j], pool[i]] }
    let wants = party.spot ? [party.spot, pool[0], party.spot].filter(Boolean) : pool.slice(0, 2 + Math.floor(r2() * 3));
    if (r2() < 0.25 && !party.spot) { const act = ACTS[pick(r2, Object.keys(ACTS))]; wants.splice(Math.floor(r2() * wants.length), 0, pick(r2, act.at)) } // spur of the moment
    const span = leave - arrive;
    const meal = (h, place) => { if (arrive < h - 0.3 && leave > h + 0.5) { const k = Math.max(0, Math.min(wants.length, Math.round(((h - arrive) / span) * wants.length))); wants.splice(k, 0, place) } };
    meal(12.5, party.meal); meal(18.5, party.meal === "picnic" ? "food_court" : party.meal);
    const inGate = GATES[party.gate ?? 0];
    const route = () => { let w = 0, prev = inGate; for (const x of wants) { w += walkH(prev, x); prev = x } return w };
    const outGate = (last) => GATES.reduce((best, g) => (walkH(last, g) < walkH(last, best) ? g : best), inGate);
    let walking = route() + walkH(wants[wants.length - 1] ?? inGate, outGate(wants[wants.length - 1] ?? inGate));
    while (wants.length > 1 && span - walking < wants.length * 0.3) { wants.splice(wants.findIndex((x) => x !== party.meal) >= 0 ? wants.length - 1 : 0, 1); walking = route() + walkH(wants[wants.length - 1], outGate(wants[wants.length - 1])) }
    const out = outGate(wants[wants.length - 1] ?? inGate);
    const shares = wants.map((x) => (x === party.spot ? 2 : x === party.meal ? 0.8 : 1) * range(r2, 0.75, 1.25)), total = shares.reduce((a, b) => a + b, 0);
    const stayAll = Math.max(0, span - walking);
    const stops = []; let t = arrive, prev = inGate;
    wants.forEach((x, k) => { t += walkH(prev, x); const len = (stayAll * shares[k]) / total; stops.push([x, Math.round(t * 100) / 100, Math.round((t + len) * 100) / 100]); t += len; prev = x });
    return { party, arrive, leave, stops, inGate, outGate: out };

  }

  // tune "now and then" visits so each day's crowd follows the planned attendance curve
  const target = (d, h) => { const H = D.attendance.hours; let v = 0; for (let i = 0; i < H.length - 1; i++) { const [a, va] = H[i], [b, vb] = H[i + 1]; if (h >= a && h <= b) { v = va + (vb - va) * ((h - a) / (b - a)); break } } return D.attendance.max * v * (D.attendance.days[DAYS[d]] ?? 1) };
  const count = (plans, h) => { let n = 0; for (const x of plans) if (x && h >= x.arrive && h < x.leave) n += x.party.members.length; return n };
  // three arrival bands (morning, day, evening), each tuned against its own stretch of the curve
  const WIN = [[6.5, 11], [11, 17], [17, 25]];
  const scale = D.popScale ?? DAYS.map(() => [1, 1, 1]);
  if (!D.popScale) for (let it = 0; it < 14; it++) for (let d = 0; d < 7; d++) {
    const plans = parties.map((p) => dayPlan(p, d, scale[d]));
    for (let b = 0; b < 3; b++) {
      const hs = []; for (let h = WIN[b][0]; h < WIN[b][1]; h += 0.5) hs.push(h);
      const mine = plans.filter((x) => x && !x.party.fixed && x.party.habit === "sometimes" && band(x.party.arrive) === b);
      const want = hs.reduce((s, h) => s + target(d, h), 0), got = hs.reduce((s, h) => s + count(plans, h), 0), flex = hs.reduce((s, h) => s + count(mine, h), 0);
      if (flex > 0) scale[d][b] = Math.max(0, Math.min(8, scale[d][b] * Math.max(0.05, 1 + (want - got) / flex * 0.7)));
      else if (want > got) scale[d][b] = Math.min(8, scale[d][b] * 1.5);
    }
  }
  const cache = {};
  const plansFor = (d) => (cache[d] ??= parties.map((p) => dayPlan(p, d, scale[d])).filter(Boolean));

  // where someone is at (day, hour): null when they're not in the park
  function whereIs(pid, d, h) {
    let dd = d, hh = h;
    if (h >= 24 + OPEN[0]) { dd = (d + 1) % 7; hh = h - 24 }
    const person = byId[pid]; const x = plansFor(dd).find((q) => q.party.id === person.party);
    if (!x || hh < x.arrive || hh >= x.leave) return null;
    const gIn = placeAt(x.inGate ?? "gate"), gOut = placeAt(x.outGate ?? "gate");
    const i = x.party.members.indexOf(pid), n = x.party.members.length;
    const jit = (s) => { const rr = rng(hashStr(x.party.id + s)); return [rr(), rr()] };
    const spotOf = (st, si) => { const c = placeAt(st[0]); const [a, b] = jit("@" + si); const ang = a * 6.283, rad = 1.2 + b * 2.4, ang2 = (i / Math.max(1, n)) * 6.283; const rr = n > 6 ? 0.5 + (i % 5) * 0.35 : 0.55; return { x: c[0] + Math.cos(ang) * rad + Math.cos(ang2) * rr, y: c[1] + Math.sin(ang) * rad + Math.sin(ang2) * rr } };
    const pts = [{ t0: x.arrive, t1: x.arrive, p: { x: gIn[0] + (i % 3) * 0.4, y: gIn[1] }, at: x.inGate ?? "gate" }];
    x.stops.forEach((s, si) => pts.push({ t0: s[1], t1: s[2], p: spotOf(s, si), at: s[0] }));
    pts.push({ t0: x.leave, t1: x.leave, p: { x: gOut[0] + (i % 3) * 0.4, y: gOut[1] }, at: x.outGate ?? "gate" });
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k];
      if (hh >= a.t0 && hh <= a.t1) return { ...a.p, at: a.at, doing: k === 0 ? "arriving" : "at", plan: x };
      const b = pts[k + 1];
      if (b && hh > a.t1 && hh < b.t0) { const f = (hh - a.t1) / Math.max(0.01, b.t0 - a.t1); return { x: a.p.x + (b.p.x - a.p.x) * f, y: a.p.y + (b.p.y - a.p.y) * f, at: b.at, doing: b.at.startsWith("gate") ? "heading home" : "walking to", plan: x } }
    }
    return null;
  }
  function crowdAt(d, h) { let dd = d, hh = h; if (h >= 24 + OPEN[0]) { dd = (d + 1) % 7; hh = h - 24 } return count(plansFor(dd), hh) }

  return { people, parties, byId, partyOf, plansFor, whereIs, crowdAt, target, scale, storied };
}
