# Draws docs/park2/map.svg from docs/park2/layout.json (run from the repo root: python3 scripts/park2_map.py).
import json, math
L = json.load(open('docs/park2/layout.json'))
S = 10; X0, Z0 = -42, -44; W, H = 840, 780
P = lambda x, z: ((x - X0) * S, (z - Z0) * S)
def cr(pts, closed=False):
    pts = [P(*p) for p in pts]; n = len(pts)
    if n < 2: return ""
    d = f"M{pts[0][0]:.1f},{pts[0][1]:.1f}"
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
        p1, p2 = pts[i], pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if (closed or i + 2 < n) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f" C{c1[0]:.1f},{c1[1]:.1f} {c2[0]:.1f},{c2[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}"
    return d + (" Z" if closed else "")
o = []
add = o.append
def label(x, z, t0, size=13, color="#2b2d33", weight=700, anchor="middle", dy=0):
    t = t0.replace("&", "&amp;")
    px, pz = P(x, z)
    halo = "#2b2d33" if color == "#ffffff" else "#ffffff"
    for st in (f'stroke="{halo}" stroke-width="4" stroke-linejoin="round"', ''):
        add(f'<text x="{px:.0f}" y="{pz + dy:.0f}" font-size="{size}" font-weight="{weight}" fill="{halo if st else color}" text-anchor="{anchor}" {st} font-family="system-ui,sans-serif">{t}</text>')
add(f'<rect width="{W}" height="{H}" fill="#b9b4a8"/>')
# street + alley
add(f'<rect x="0" y="{P(0,27)[1]:.0f}" width="{W}" height="{(H - P(0,27)[1]):.0f}" fill="#8d8f96"/>')
add(f'<path d="M{P(-42,27)[0]},{P(0,27.6)[1]} H{W}" stroke="#fff" stroke-width="2" stroke-dasharray="14 12"/>')
al = L['outside']['alley']['poly']
add(f'<path d="{cr(al, True)}" fill="#a79f8f"/>')
# park grass
add(f'<path d="{cr(L["fence"], True)}" fill="#86c85c"/>')
# hills
for h in L['hills']:
    for k in range(3):
        f = 1 - k * 0.3
        px, pz = P(*h['at'])
        add(f'<ellipse cx="{px}" cy="{pz}" rx="{h["rx"]*S*f:.0f}" ry="{h["rz"]*S*f:.0f}" fill="{"#78bb50" if k==0 else "none"}" stroke="#5e9c3c" stroke-width="1.5" stroke-dasharray="5 4" opacity=".9"/>')
# lake
add(f'<path d="{cr(L["lake"], True)}" fill="#5bb4e8" stroke="#3b8fc4" stroke-width="3"/>')
# coaster track (outside north fence)
tr = []
for i in range(40):
    a = i / 40 * 2 * math.pi
    tr.append((math.cos(a) * 24 + math.sin(a * 2) * 3, -33 + math.sin(a) * 6 + math.sin(a * 3) * 2.2))
add(f'<path d="{cr(tr, True)}" fill="none" stroke="#e5303a" stroke-width="5"/>')
add(f'<path d="{cr([(-2,-25),(0,-27),(2,-25)])}" fill="none" stroke="#e5303a" stroke-width="5"/>')
# paths
for p in L['paths']:
    add(f'<path d="{cr(p["pts"])}" fill="none" stroke="#e9d391" stroke-width="{3.2*S:.0f}" stroke-linecap="round" stroke-linejoin="round"/>')
for p in L['paths']:
    add(f'<path d="{cr(p["pts"])}" fill="none" stroke="#f6e6b2" stroke-width="{2.6*S:.0f}" stroke-linecap="round" stroke-linejoin="round"/>')
# plazas
for c, r in [((0, 17), 6), ((0, 5), 7.5)]:
    px, pz = P(*c); add(f'<circle cx="{px}" cy="{pz}" r="{r*S}" fill="#f6e6b2" stroke="#e9d391" stroke-width="4"/>')
# fence
add(f'<path d="{cr(L["fence"], True)}" fill="none" stroke="#2b2d33" stroke-width="5"/>')
add(f'<path d="{cr(L["fence"], True)}" fill="none" stroke="#3d7a2a" stroke-width="2" stroke-dasharray="2 6"/>')
gx, gz = P(*L['gate'])
add(f'<rect x="{gx-30}" y="{gz-8}" width="60" height="16" rx="4" fill="#f6e6b2" stroke="#2b2d33" stroke-width="3"/>')
add(f'<path d="M{gx-36},{gz-16} V{gz+8} M{gx+36},{gz-16} V{gz+8}" stroke="#e5303a" stroke-width="8" stroke-linecap="round"/>')
# ivy walls
for iv in L['climb']['ivy_walls']:
    a, b = P(*iv['a']), P(*iv['b'])
    add(f'<path d="M{a[0]},{a[1]} L{b[0]},{b[1]}" stroke="#2f8f2f" stroke-width="12" stroke-linecap="round" stroke-dasharray="4 3"/>')
# bushes
for (x, z) in L['bushes']:
    px, pz = P(x, z)
    add(f'<g fill="#3f9b3a" stroke="#2c6f28" stroke-width="2"><circle cx="{px-6}" cy="{pz}" r="9"/><circle cx="{px+6}" cy="{pz-2}" r="10"/><circle cx="{px}" cy="{pz+5}" r="8"/></g>')
# trees
for (x, z) in L['climb']['trees']:
    px, pz = P(x, z)
    add(f'<circle cx="{px}" cy="{pz}" r="22" fill="#2f7d32" stroke="#1d5420" stroke-width="3" opacity=".95"/><circle cx="{px}" cy="{pz}" r="5" fill="#7a5230"/>')
# wires + poles
for a, b in L['climb']['wires']:
    A, B = P(*a), P(*b)
    add(f'<path d="M{A[0]},{A[1]} L{B[0]},{B[1]}" stroke="#2b2d33" stroke-width="2.5" stroke-dasharray="7 4"/>')
for (x, z) in L['climb']['poles_outside'] + L['climb']['poles_inside']:
    px, pz = P(x, z)
    add(f'<rect x="{px-6}" y="{pz-6}" width="12" height="12" fill="#8a5a2b" stroke="#2b2d33" stroke-width="2"/><path d="M{px-10},{pz} H{px+10}" stroke="#2b2d33" stroke-width="3"/>')
# alley dumpsters
for (x, z) in L['outside']['dumpsters']:
    px, pz = P(x, z)
    add(f'<rect x="{px-16}" y="{pz-9}" width="32" height="18" rx="3" fill="#3f8f5a" stroke="#1d4f2f" stroke-width="3"/>')
# buildings
for b in L['buildings']:
    px, pz = P(*b['at'])
    if 'r' in b:
        add(f'<circle cx="{px}" cy="{pz}" r="{b["r"]*S}" fill="#5bb4e8" stroke="#fff8ec" stroke-width="6"/><circle cx="{px}" cy="{pz}" r="{1.3*S}" fill="#c9c4b8" stroke="#8d8f96" stroke-width="2"/>')
    else:
        add(f'<rect x="{px-b["w"]*S/2}" y="{pz-b["d"]*S/2}" width="{b["w"]*S}" height="{b["d"]*S}" rx="4" fill="#4f7be0" stroke="#2b2d33" stroke-width="3"/>')
# rides
for r in L['rides']:
    px, pz = P(*r['at']); k = r['kind']
    if k == 'carousel':
        add(f'<circle cx="{px}" cy="{pz}" r="{4*S}" fill="#f27fb4" stroke="#2b2d33" stroke-width="3"/><circle cx="{px}" cy="{pz}" r="{1.4*S}" fill="#fff8ec" stroke="#e5303a" stroke-width="4"/>')
    elif k == 'ferris':
        add(f'<circle cx="{px}" cy="{pz}" r="{r["r"]*S}" fill="none" stroke="#2b2d33" stroke-width="5"/>')
        for i in range(10):
            a = i / 10 * 2 * math.pi
            add(f'<path d="M{px},{pz} L{px + math.cos(a)*r["r"]*S:.0f},{pz + math.sin(a)*r["r"]*S:.0f}" stroke="#2b2d33" stroke-width="2"/><circle cx="{px + math.cos(a)*r["r"]*S:.0f}" cy="{pz + math.sin(a)*r["r"]*S:.0f}" r="7" fill="{["#ffc53d","#3ec7c2","#e5303a"][i%3]}" stroke="#2b2d33" stroke-width="2"/>')
    elif k == 'drop':
        add(f'<circle cx="{px}" cy="{pz}" r="26" fill="#ffc53d" stroke="#2b2d33" stroke-width="3"/><rect x="{px-8}" y="{pz-8}" width="16" height="16" fill="#e5303a" stroke="#2b2d33" stroke-width="2"/>')
    elif k == 'bumper':
        add(f'<rect x="{px-r["w"]*S/2}" y="{pz-r["d"]*S/2}" width="{r["w"]*S}" height="{r["d"]*S}" rx="16" fill="#cfd6e6" stroke="#2b2d33" stroke-width="3"/>')
        for i, (dx, dz) in enumerate([(-3,-1.5),(1,1.8),(3,-1),(-1,1)]):
            cx, cz = px + dx*S, pz + dz*S
            add(f'<rect x="{cx-9}" y="{cz-6}" width="18" height="12" rx="5" fill="{["#e5303a","#3ec7c2","#ffc53d","#7fae5a"][i]}" stroke="#2b2d33" stroke-width="2"/>')
    elif k == 'coaster':
        add(f'<rect x="{px-6*S}" y="{pz-1.8*S}" width="{12*S}" height="{3.6*S}" rx="6" fill="#c9c4b8" stroke="#2b2d33" stroke-width="3"/>')
# games
for g in L['games']:
    px, pz = P(*g['at'])
    pts = " ".join(f"{px + math.cos(a)*(14 if i%2==0 else 6):.0f},{pz + math.sin(a)*(14 if i%2==0 else 6):.0f}" for i, a in enumerate([-math.pi/2 + k*math.pi/5 for k in range(10)]))
    add(f'<polygon points="{pts}" fill="#ffd84a" stroke="#2b2d33" stroke-width="2.5"/>')
# people
for p in L['people']:
    px, pz = P(*p['at'])
    add(f'<circle cx="{px}" cy="{pz}" r="8" fill="#fff8ec" stroke="#6b3fa0" stroke-width="4"/>')
# labels
label(0, -38, "THE RACCOONATOR (coaster track, outside the fence)", 12, "#b02028")
label(0, -20.2, "Coaster station on Coaster hill", 12)
label(4, -15.6, "operator", 11, "#6b3fa0", 600, "start", 14)
label(15, 0.2, "Carousel", 13, dy=34)
label(15, 11.5, "Carousel rise (gardens)", 11, "#3f6f2a", 600, dy=4)
label(-20, -23.5, "Ferris wheel", 13)
label(-25, -19.5, "Lookout knoll", 11, "#3f6f2a", 600)
label(-18.5, -1, "Lake", 14, "#ffffff", 800)
label(27, -10.5, "Drop tower", 13, dy=0)
label(16, -21.5, "Bumper cars", 13)
label(8, 22.6, "Tickets + Lost & Found", 11)
label(-10, 10.8, "Snack stand", 11)
label(11, -9.5, "Popcorn", 11)
label(0, 1, "Fountain", 11, dy=-2)
label(0, 25, "FRONT GATE", 12, "#b02028", dy=-14)
label(2, 31.5, "Barb puts you out here, on the sidewalk", 12, "#ffffff", 700)
label(-36.5, 22.5, "Dumpster alley", 12, "#2b2d33")
label(-36.5, 24.5, "(you start here)", 11, "#2b2d33", 600)
label(-31, 16, "pole wire into the park", 10, "#2b2d33", 600)
label(-35, 0, "ivy wall", 10, "#1d5420", 600, "end")
label(35.3, 2, "ivy wall", 10, "#1d5420", 600, "start")
label(-24.5, 26.5, "ivy wall", 10, "#1d5420", 600)
for g in L['games']:
    label(g['at'][0], g['at'][1], g['name'], 11, "#8a5a00", 800, dy=26)
label(18, 6.5, "Pembrook strolls here", 10, "#6b3fa0", 600, "start", 14)
label(-3, 10, "Barb's beat: whole park", 10, "#6b3fa0", 600, "end", -12)
# compass + scale
add(f'<g font-family="system-ui" font-size="12" font-weight="700"><text x="{W-30}" y="26" text-anchor="middle">N</text><path d="M{W-30},32 V60 M{W-38},42 L{W-30},32 L{W-22},42" stroke="#2b2d33" stroke-width="3" fill="none"/>')
add(f'<path d="M20,{H-20} H120" stroke="#2b2d33" stroke-width="4"/><text x="70" y="{H-28}" text-anchor="middle">10 m</text></g>')
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">' + "".join(o) + '</svg>'
open('docs/park2/map.svg', 'w').write(svg)
print(len(svg))
