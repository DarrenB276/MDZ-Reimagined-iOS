// ==== MDZRiver: a river across each island (round 79 R1, 2026-12-22) =================================================================
// The user (12-22, round 79): "rivers with bridges, boating, fishing" ("then do rivers").
//   PLAN     the island's location grid (t514: v0 kind, v1 column, v2 row; 1020 px cells): a west -> east path of cells, one cell
//            column at a time, that may step 1-2 rows up / down inside a column. It goes only through open land (kinds 1 2 8 10 52 -
//            fields and woods: no towns, bases, lakes, crash sites) and straight across north-south road cells (kind 13 = a bridge).
//            Cheapest path (fewer bridges, few bends, away from the map's top / bottom rows); ties broken by a random stream seeded
//            from the cells' kinds - every machine (single player, host, MP clients) draws the same river without any message.
//   WATER    the lakes' and coasts' own water: t208 tilemaps (layer Water, 60 px tiles, tile 4 = water, 0-8 / 9 10 12 13 = the banks by
//            the lake rules of Game_events "Location loader" kind 3) in 24 x 24 tile pieces on a 60 px world grid. Solid for cars,
//            zombies and animals like a lake; swimming and the rubber boat work on it as on any t208 water (mdz_swim.js / mdz_boat.js).
//            t208 is NoSave: the river is drawn again on every start of the Map layout (nothing new in the save).
//   MOUTHS   at each end the band runs on to the nearest sea water (up to CFG.sea tiles) so a boat can come in from the coast.
//   BRIDGES  on a road cell the water under the road (X-80 .. X+160, the asphalt of tiles 8-9 and its border) is left out, so cars,
//            zombies and walkers cross on land; a bridge deck (the game's bridge piece t977, layer Buildings_base_top: over the water,
//            under people and cars) covers it. mdz_swim.js counts t977 as a bridge. MDZRiver.boatWet(x, y) tells mdz_boat.js the
//            gap is water, so a boat passes under the deck.
//   FISHING  a fishing spot (t835 "fish_nest", bool v0 = lake fish, as the lakes') on the bank every CFG.fishEvery cells, made once:
//            t835 is saved, so an existing one at the place is kept (no doubles after a load).
//   CLEAN    woods are built later, when their cell streams in (and again after it streamed out): trees / bushes (layers Trees and
//            Buildings_bg) standing in the river are removed, with their collision box t348 / t508 / t1051 at the same place;
//            (round 79 b) the decoration tilemap t230's tiles under the river erased and MDZNet's foliage covers (Zeds layer) in it removed.
//   UNDER    (r79deck) each deck has a twin (the same t977 picture) on layer Buildings, over people, boats and cars: shown only on the screen
//            whose own survivor is under that deck (in a boat or swimming) - it fades to CFG.fadeTo like a house roof, the deck itself hidden.
//            Everyone else under a deck (boats with their riders, swimmers) is not drawn on a screen where that deck is opaque.
// Off on the static premade map ($map_static) and on maps smaller than 9 x 7 cells (the bridge level, special maps).
// Tests: MDZRiver.plan / .stats / .boatWet / .at(x, y) / .rebuild() / .deckState(); probes tools/test/round79-probes/r79river.cjs, r79bridgefade.cjs.
(function () {
    "use strict";
    if (window.MDZRiver) return;
    var CFG = { tile: 60, piece: 24, half: 90, roadL: -80, roadR: 160, deckPad: 6, sea: 30, fishEvery: 5, tick: 1000, cleanTick: 700, wiggle: 40,
        /*r79deck*/ fadeTo: 0.35, fadeMs: 300, fadeReach: 60, ride: [40, 18] };
    var PLAIN = { 1: 1, 2: 1, 8: 1, 10: 1, 52: 1 }, ROAD_NS = 13, ROAD_EW = 12, LAKE = 3;
    // (round 79 Q4, the user: "the river shouldnt go through the following (bunkers, heli wreck, towns/POIs, secret locations ,railways)") the map
    // generator puts these in open-land cells (kinds 1 2 8 10 52) or west-east road cells without changing the cell's kind: a cell with one
    // of them (or its "taken" flag t514.v9 - crash sites, roadside places), or on the railway's row ($tielu), is never the river's.
    // Types: t344 crash site, t785 bunker, t915 secret place, t434 roadside place, t1920 railway track, t1941 railway bridge
    var KEEP_OUT = [344, 785, 915, 434, 1920, 1941], CELL = 1020;
    // (round 79 b; T2 12-22: the user's art as is, no cut, no faded ends) deck art: t977 frames (patch 97zzz-r79b) 1 = a north-south road's
    // deck (225 x 802), 2 = a west-east road's (802 x 210, its deck's middle 89 px from the top: the pillars hang below); hot spot = the middle
    var DECK = { ns: { f: 1, w: 225, h: 802, solid: [-99, 112] }, ew: { f: 2, w: 802, h: 210, solid: [-92, 85] } };
    // (fourth batch Q1, the user: "i dont like this bridge having a gap on the river ... there should be continues water and not cut, also letting
    // players to go under it") the gap's tiles are drawn with t208's twin WITHOUT Solid (patch 97zzz-r79u R; found by its template at x -99017):
    // the river looks unbroken under the deck while cars / zombies / walkers on the deck cross on land; off the deck's planks (solid span
    // above, from the deck's middle) a walker is in the water (MDZRiver.offDeck -> mdz_swim.js swims)
    var VIS_MARK = -99017, VIS_T = -1;
    var RAIL_T = 348, RAIL_FRAME = 26, RAIL_LEN = 40, RAIL_W = 6, RAIL_END = 24;   // (Q19) the decks' rails: mdz_props.js's foot blocks (t348 frame 26)
    var T_WATER = 208, T_CELL = 514, T_DECK = 977, T_FISH = 835, T_ENV = 230, CLEAN_LAYERS = { Trees: 1, Buildings_bg: 1 }, CLEAN_WITH = { 348: 1, 508: 1, 1051: 1 };
    var R = window.MDZRiver = { CFG: CFG, plan: null, key: "", seaTries: 0, mine: {}, dead: {}, fishMade: [], pieces: [], decks: [], tops: [], gaps: [], water: null, stats: { builds: 0, removed: 0, fish: 0, env: 0, covers: 0 }, envIdx: {} };
    var RT = null;
    // ours by UID: the runtime recycles destroyed instance objects (a flag on the object would stay on a lake made from it later)
    function mine(o) { return !!(o && R.mine[o.uid] && R.mine[o.uid] === o); }
    function live(r, o) { try { return mine(o) && !!o.C && r.tj(o.uid) === o; } catch (e) { return false; } }   /*r79deck b*/
    function dead(o) { return !!(o && R.dead[o.uid] === o); }   // destroyed by a rebuild, still listed until the runtime's death row is emptied
    function rt() { if (RT) return RT; try { var f = window.cr_getC2Runtime; RT = f ? f() || null : null; } catch (e) { RT = null; } return RT; }
    function gvar(r, n) { var a = r.tD || []; for (var i = 0; i < a.length; i++) if (a[i] && a[i].name === n) return a[i]; return null; }
    function gl(r, n) { var v = gvar(r, n); return v ? v.data : undefined; }
    function layer(r, name) { var L = r.wa && r.wa.ua || []; for (var i = 0; i < L.length; i++) if (L[i] && L[i].name === name) return L[i]; return null; }
    function hash(s) { var h = 2166136261 >>> 0; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
    function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

    // ---- the grid of cells ----
    function cells(r) {
        var T = r.S[T_CELL]; if (!T || !T.q || T.q.length < 40) return null;
        var m = {}, minC = 1e9, maxC = -1e9, maxR = -1, kinds = [], rail = Number(gl(r, "tielu")); if (!isFinite(rail)) rail = -1;
        for (var i = 0; i < T.q.length; i++) { var q = T.q[i], v = q && q.cc; if (!v) continue;
            var c = Number(v[1]), w = Number(v[2]), k = Number(v[0]); m[c + "," + w] = { k: k, x: q.x, y: q.y, b: (Number(v[9]) || 0) !== 0 || (rail >= 0 && w === rail) };
            if (c < minC) minC = c; if (c > maxC) maxC = c; if (w > maxR) maxR = w; }
        // (round 79 Q4) the game's own places made in open land at the map's generation: a cell holding one is not the river's
        var cl = Object.keys(m); KEEP_OUT.forEach(function (ti) { var KT = r.S[ti]; (KT && KT.q || []).forEach(function (o) { if (!o || o.x < -1000) return;
            for (var n = 0; n < cl.length; n++) { var e = m[cl[n]]; if (o.x >= e.x && o.x < e.x + CELL && o.y >= e.y && o.y < e.y + CELL) { e.b = true; break; } } }); });
        for (var cc = minC; cc <= maxC; cc++) for (var ww = 0; ww <= maxR; ww++) { var e = m[cc + "," + ww]; kinds.push(!e ? "-" : e.b ? "b" : PLAIN[e.k] ? "p" : e.k === ROAD_NS ? "r" : e.k === ROAD_EW ? "e" : e.k === LAKE ? "l" : "x"); }
        // (org: where the grid lies - NOT in sig, which seeds the path: a host on a new island built its river while the markers still lay
        // 480 / 500 px off, then they moved with the same kinds - the river stayed off by that on the host only; org in the build key)
        var o0 = m[minC + ",0"] || m[minC + ",1"] || null;
        return { m: m, minC: minC, maxC: maxC, maxR: maxR, sig: (maxC - minC + 1) + "x" + (maxR + 1) + ":" + kinds.join(""), org: o0 ? Math.round(o0.x) + "," + Math.round(o0.y) : "" };
    }
    // ---- the path: per column a run of rows (enter a, leave b) ----
    function planOf(G, c0, c1, salt) {
        if (!G || c1 - c0 < 8 || G.maxR < 6) return null;
        var rand = rng(hash(G.sig + "|" + salt)), INF = 1e18, best = {}, from = {};
        var cost = function (c, w) { var e = G.m[c + "," + w]; if (!e || e.b) return INF; var edge = (w <= 0 || w >= G.maxR) ? 4 : (w === 1 || w === G.maxR - 1) ? 1.5 : 0;
            if (PLAIN[e.k]) return 1 + edge; if (e.k === LAKE) return 1.6 + edge; if (e.k === ROAD_NS) return 3 + edge; if (e.k === ROAD_EW) return 0.4 + edge; return INF; };
        // (round 79 b) a west-east road (kind 12) is crossed only north-south: a bend's middle row (never its first / last row, where the
        // river runs west-east along the road) - a bridge with the west-east deck; a little cheaper than open land, so some rivers do
        for (var c = c0; c <= c1; c++) { best[c] = []; from[c] = [];
            for (var b = 0; b <= G.maxR; b++) best[c][b] = INF;
            for (var a = 0; a <= G.maxR; a++) {
                var prev = c === c0 ? 0 : best[c - 1][a]; if (prev >= INF) continue;
                for (var d = -2; d <= 2; d++) { var bb = a + d; if (bb < 0 || bb > G.maxR) continue;
                    var sum = 0, ok = true;
                    for (var w = Math.min(a, bb); w <= Math.max(a, bb); w++) { var k = cost(c, w); if (k >= INF || (d !== 0 && G.m[c + "," + w].k === ROAD_NS) || (G.m[c + "," + w].k === ROAD_EW && (d === 0 || w === a || w === bb))) { ok = false; break; } sum += k; }
                    var t = ok ? prev + sum + Math.abs(d) * 0.9 + rand() * 0.7 : INF;
                    if (t < best[c][bb]) { best[c][bb] = t; from[c][bb] = a; } } } }
        var end = -1, bv = INF; for (var e2 = 0; e2 <= G.maxR; e2++) if (best[c1][e2] < bv) { bv = best[c1][e2]; end = e2; }
        if (end < 0) return null;
        var runs = [], cur = end;
        for (var c2 = c1; c2 >= c0; c2--) { var a2 = from[c2][cur]; runs.unshift({ c: c2, a: a2, b: cur }); cur = a2; }
        return { runs: runs, cost: Math.round(bv * 10) / 10, wig: rand() * 6.283 };
    }
    // the island's parts: column ranges between columns with no built-up cell at all (kind 0: the sea gap between islands A and B)
    function parts(G) { var out = [], st = -1;
        for (var c = G.minC; c <= G.maxC + 1; c++) { var empty = c > G.maxC; if (!empty) { empty = true; for (var w = 0; w <= G.maxR; w++) { var e = G.m[c + "," + w]; if (e && e.k !== 0) { empty = false; break; } } }
            if (!empty && st < 0) st = c; if (empty && st >= 0) { out.push([st, c - 1]); st = -1; } }
        return out; }
    function plansOf(G) { var list = []; parts(G).forEach(function (p, n) { var pl = planOf(G, p[0], p[1], n); if (pl) { pl.part = p; list.push(pl); } }); return list; }
    R.planOf = planOf; R.plansOf = plansOf; R.parts = parts;
    // the game's own water (lakes, coasts) at a point - not our river pieces (as mdz_swim.js waterPt)
    function seaPt(r, x, y) { var W = r.S[T_WATER]; if (!W || !W.q) return false;
        for (var i = 0; i < W.q.length; i++) { var m = W.q[i]; if (!m || mine(m) || dead(m) || !m.visible || m.width < 3 || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== "function") continue;
            var ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic))); if (!ch) continue; if (ch.Xl) ch.Xl();
            for (var k = 0; k < (ch.Ec || []).length; k++) { var q = ch.Ec[k], b = q.Ta; if (q.id !== -1 && x >= b.left + m.x && x < b.right + m.x && y >= b.top + m.y && y < b.bottom + m.y) return true; } }
        return false; }
    // (12-22, the user: "the river is not blending in the ocean") the sea's own tile at a point: its id (4 = open water, else a shore piece) or -1
    function seaTile(r, x, y) { var W = r.S[T_WATER]; if (!W || !W.q) return -1;
        for (var i = 0; i < W.q.length; i++) { var m = W.q[i]; if (!m || mine(m) || dead(m) || !m.visible || m.width < 3 || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== "function") continue;
            var ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic))); if (!ch) continue; if (ch.Xl) ch.Xl();
            for (var k = 0; k < (ch.Ec || []).length; k++) { var q = ch.Ec[k], b = q.Ta; if (q.id !== -1 && x >= b.left + m.x && x < b.right + m.x && y >= b.top + m.y && y < b.bottom + m.y) return q.id; } }
        return -1; }
    // a river end with no sea found yet: the coast strips are sized when their regions stream in - looked at again (then drawn again)
    function seaLater(r) { var hit = false; (R.plans || []).forEach(function (P) { if (!P.ends) return;
            if (!P.seaW) for (var s1 = 1; s1 <= CFG.sea && !hit; s1++) if (seaPt(r, P.ends[0][0] - s1 * CFG.tile, P.ends[0][1])) hit = true;
            if (!P.seaE) for (var s2 = 1; s2 <= CFG.sea && !hit; s2++) if (seaPt(r, P.ends[1][0] + s2 * CFG.tile, P.ends[1][1])) hit = true; });
        return hit; }
    // ---- the tiles: water (centre line +- CFG.half), banks, bridge gaps ----
    function key(i, j) { return i + "," + j; }
    function build(r, G, PL) {
        var TS = CFG.tile, W = {}, half = CFG.half, gaps = [], fish = [], mouths = [];
        var stamp = function (x, y) { var i0 = Math.floor((x - half) / TS), i1 = Math.floor((x + half) / TS), j0 = Math.floor((y - half) / TS), j1 = Math.floor((y + half) / TS);
            for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var cx = i * TS + TS / 2, cy = j * TS + TS / 2; if ((cx - x) * (cx - x) + (cy - y) * (cy - y) <= half * half + 400) W[key(i, j)] = 1; } };
        var bridgeX = [];   // [x0, x1] of each bridge gap: no wiggle near them
        PL.forEach(function (P) { P.runs.forEach(function (u) { var e = G.m[u.c + "," + u.a]; if (u.a === u.b && e && e.k === ROAD_NS) bridgeX.push([e.x + CFG.roadL, e.x + CFG.roadR, e.y]); }); });
        var bridgeY = [];   // (round 79 b) [x, y0, y1] of each west-east road a bend crosses north-south
        PL.forEach(function (P) { P.runs.forEach(function (u) { if (u.a === u.b) return; for (var w = Math.min(u.a, u.b) + 1; w < Math.max(u.a, u.b); w++) { var e = G.m[u.c + "," + w]; if (e && e.k === ROAD_EW) bridgeY.push([e.x, e.y + CFG.roadL, e.y + CFG.roadR]); } }); });
        var calm = function (x) { for (var k = 0; k < bridgeX.length; k++) { var g = bridgeX[k], dd = x < g[0] ? g[0] - x : x > g[1] ? x - g[1] : 0; if (dd < 240) return dd / 240; } return 1; };
        var P = null, hline = function (x0, x1, y, taper0, taper1) {   // a west -> east stretch with a gentle wiggle (none at its ends when asked, nor by bridges)
            var len = Math.max(1, x1 - x0);
            for (var x = x0; x <= x1; x += 15) { var f = Math.min(1, (taper0 ? (x - x0) / 300 : 1), (taper1 ? (x1 - x) / 300 : 1)); f = Math.max(0, f) * calm(x);
                stamp(x, y + Math.sin(x / 260 + P.wig) * CFG.wiggle * f); } };
        var pools = [], pool = function (e) { var cx = e.x - 50, cy = e.y - 50, rad = 260; pools.push([Math.round(e.x - 500), Math.round(e.y - 500)]);
            for (var i = Math.floor((cx - rad) / TS); i <= Math.floor((cx + rad) / TS); i++) for (var j = Math.floor((cy - rad) / TS); j <= Math.floor((cy + rad) / TS); j++) { var px = i * TS + TS / 2, py = j * TS + TS / 2; if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= rad * rad) W[key(i, j)] = 1; } };
        var vline = function (x, y0, y1) { var s = y1 >= y0 ? 15 : -15; for (var y = y0; s > 0 ? y <= y1 : y >= y1; y += s) stamp(x, y); };
        // the mouths: on to the sea at both ends (if it is near)
        var seaAt = function (x, y) { return seaPt(r, x, y); }, open = 0;
        PL.forEach(function (PP) { P = PP;
        var first = P.runs[0], last = P.runs[P.runs.length - 1], fe = G.m[first.c + "," + first.a], le = G.m[last.c + "," + last.b];
        var west = fe.x - 510, east = le.x + 510;
        var sw = 0, se = 0;
        for (var s1 = 1; s1 <= CFG.sea; s1++) { if (seaAt(fe.x - 510 - s1 * TS, fe.y)) { west = fe.x - 510 - (s1 + 3) * TS; sw = 1; break; } }
        for (var s2 = 1; s2 <= CFG.sea; s2++) { if (seaAt(le.x + 510 + s2 * TS, le.y)) { east = le.x + 510 + (s2 + 3) * TS; se = 1; break; } }
        P.seaW = sw; P.seaE = se; P.ends = [[fe.x - 510, fe.y], [le.x + 510, le.y]];
        P.runs.forEach(function (u, n) {
            var ea = G.m[u.c + "," + u.a], eb = G.m[u.c + "," + u.b], xl = n === 0 ? west : ea.x - 510, xr = n === P.runs.length - 1 ? east : ea.x + 510;
            if (u.a === u.b) hline(xl, xr, ea.y, false, false);
            else { hline(xl, ea.x, ea.y, false, true); vline(ea.x, ea.y, eb.y); hline(ea.x, xr, eb.y, true, false); }
            for (var lw = Math.min(u.a, u.b); lw <= Math.max(u.a, u.b); lw++) { var le2 = G.m[u.c + "," + lw]; if (le2 && le2.k === LAKE) pool(le2); }
            if (n % CFG.fishEvery === 2 && u.a === u.b && PLAIN[ea.k]) fish.push([ea.x + 140, ea.y - half - 30]);
        });
        mouths.push([Math.round(west), Math.round(east)]); });
        // no one-tile notches: land with water on both opposite sides, or on 3 sides, becomes water
        var isW = function (i, j) { return W[key(i, j)] === 1; };
        for (var pass = 0; pass < 2; pass++) { var add = [];
            Object.keys(W).forEach(function (k) { var p = k.split(","), i = +p[0], j = +p[1];
                for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) { var a = i + di, b = j + dj; if (isW(a, b)) continue;
                    var n4 = (isW(a - 1, b) ? 1 : 0) + (isW(a + 1, b) ? 1 : 0) + (isW(a, b - 1) ? 1 : 0) + (isW(a, b + 1) ? 1 : 0);
                    if (n4 >= 3 || (isW(a - 1, b) && isW(a + 1, b)) || (isW(a, b - 1) && isW(a, b + 1))) add.push(key(a, b)); } });
            if (!add.length) break; add.forEach(function (k) { W[k] = 1; }); }
        // banks (the lake rules)
        var T = {};
        Object.keys(W).forEach(function (k) { T[k] = 4; });
        Object.keys(W).forEach(function (k) { var p = k.split(","), i = +p[0], j = +p[1];
            for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) { var a = i + di, b = j + dj, kk = key(a, b); if (T[kk] !== undefined) continue;
                var ul = isW(a - 1, b - 1), u = isW(a, b - 1), ur = isW(a + 1, b - 1), l = isW(a - 1, b), rr = isW(a + 1, b), dl = isW(a - 1, b + 1), dn = isW(a, b + 1), dr = isW(a + 1, b + 1), id = -1;
                if (dn && !ul && !u && !ur && !rr && !l) id = 1;
                else if (l && !u && !ur && !rr && !dr && !dn) id = 5;
                else if (u && !rr && !dr && !dn && !dl && !l) id = 7;
                else if (rr && !ul && !u && !dn && !dl && !l) id = 3;
                else if (dr && !ul && !u && !ur && !rr && !dn && !dl && !l) id = 0;
                else if (dl && !ul && !u && !ur && !rr && !dr && !dn && !l) id = 2;
                else if (ul && !u && !ur && !rr && !dr && !dn && !dl && !l) id = 8;
                else if (ur && !ul && !u && !rr && !dr && !dn && !dl && !l) id = 6;
                else if (ul && u && l && !rr && !dr && !dn) id = 9;
                else if (u && ur && rr && !dn && !dl && !l) id = 10;
                else if (dn && dl && l && !u && !ur && !rr) id = 12;
                else if (rr && dr && dn && !ul && !u && !l) id = 13;
                T[kk] = id; } });
        // (12-22, the user: "the river is not blending in the ocean") at the mouths the river's band ran on over the sea: its banks drew a light
        // outline in the open water and its water a second layer of it. Where the sea's own tile is open water (4) the river's tile is left out;
        // where it is a piece of the sea's shore, the river's tile is water (the shore opened for the mouth, no bank across it)
        var mouthFix = 0; Object.keys(T).forEach(function (k) { var p = k.split(","), sx = +p[0] * TS + TS / 2, sy = +p[1] * TS + TS / 2, id = seaTile(r, sx, sy); if (id < 0) return;
            if (id === 4) { delete T[k]; mouthFix++; } else if (T[k] !== 4) { T[k] = 4; mouthFix++; } });
        R.stats.mouthFix = mouthFix;
        // bridge gaps: the road's tiles left out of the solid water (after the banks: the water on both sides keeps its look up to the deck) and
        // kept in V - drawn with the see-only twin (Q1)
        var V = {};
        bridgeX.forEach(function (g) { var i0 = Math.floor(g[0] / TS), i1 = Math.ceil(g[1] / TS) - 1, j0 = Math.floor((g[2] - half - 2 * TS) / TS), j1 = Math.floor((g[2] + half + 2 * TS) / TS), any = false;
            for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var kk = key(i, j); if (T[kk] !== undefined) { if (T[kk] === 4) any = true; if (T[kk] >= 0) V[kk] = T[kk]; T[kk] = -2; } }
            if (any) gaps.push({ dir: "ns", x0: i0 * TS, x1: (i1 + 1) * TS, y0: g[2] - half - 2 * TS, y1: g[2] + half + 2 * TS, yc: g[2] }); });
        bridgeY.forEach(function (g) { var j0 = Math.floor(g[1] / TS), j1 = Math.ceil(g[2] / TS) - 1, i0 = Math.floor((g[0] - half - 2 * TS) / TS), i1 = Math.floor((g[0] + half + 2 * TS) / TS), any = false;
            for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var kk = key(i, j); if (T[kk] !== undefined) { if (T[kk] === 4) any = true; if (T[kk] >= 0) V[kk] = T[kk]; T[kk] = -2; } }
            if (any) gaps.push({ dir: "ew", y0: j0 * TS, y1: (j1 + 1) * TS, x0: g[0] - half - 2 * TS, x1: g[0] + half + 2 * TS, xc: g[0] }); });
        return { T: T, V: V, W: W, gaps: gaps, fish: fish, mouths: mouths, pools: pools };
    }
    // ---- into the game: pieces, decks, fishing spots ----
    function clear(r) {
        R.pieces.forEach(function (o) { try { if (mine(o) && o.C) r.$e(o); } catch (e) { } });
        R.pieces = []; R.dead = R.mine; R.mine = {}; R.decks = []; R.tops = []; R.gaps = []; R.water = null; R.rails = []; unmarkAll();
    }
    function make(r, B) {
        var TS = CFG.tile, PS = CFG.piece, Lw = layer(r, "Water"), Ld = layer(r, "Buildings_base_top"), Lf = layer(r, "zed_resp"), WT = r.S[T_WATER];
        if (!Lw || !WT) return false;
        var groups = {};
        Object.keys(B.T).forEach(function (k) { var id = B.T[k]; if (id < 0) return; var p = k.split(","), i = +p[0], j = +p[1], gk = Math.floor(i / PS) + "," + Math.floor(j / PS); (groups[gk] || (groups[gk] = [])).push([i, j, id]); });
        Object.keys(groups).forEach(function (gk) { var p = gk.split(","), gi = +p[0], gj = +p[1];
            var o = r.Yn(WT, Lw, gi * PS * TS, gj * PS * TS); if (!o) return;
            o.x = gi * PS * TS; o.y = gj * PS * TS; o.width = PS * TS; o.height = PS * TS; o.visible = true;
            if (o.Yl) o.Yl();
            for (var y = 0; y < o.Qd; y++) for (var x = 0; x < o.zd; x++) o.hk(x, y, -1);
            groups[gk].forEach(function (t) { o.hk(t[0] - gi * PS, t[1] - gj * PS, t[2]); });
            if (o.P) o.P(); R.mine[o.uid] = o; R.pieces.push(o); });
        // (Q1) the gaps' water, see-only
        var VT = visType(r), vg = {};
        if (VT && B.V) { Object.keys(B.V).forEach(function (k) { var p = k.split(","), i = +p[0], j = +p[1], gk = Math.floor(i / PS) + "," + Math.floor(j / PS); (vg[gk] || (vg[gk] = [])).push([i, j, B.V[k]]); });
            Object.keys(vg).forEach(function (gk) { var p = gk.split(","), gi = +p[0], gj = +p[1], o = r.Yn(VT, Lw, gi * PS * TS, gj * PS * TS); if (!o) return;
                o.x = gi * PS * TS; o.y = gj * PS * TS; o.width = PS * TS; o.height = PS * TS; o.visible = true; if (o.Yl) o.Yl();
                for (var y = 0; y < o.Qd; y++) for (var x = 0; x < o.zd; x++) o.hk(x, y, -1);
                vg[gk].forEach(function (t) { o.hk(t[0] - gi * PS, t[1] - gj * PS, t[2]); }); if (o.P) o.P(); R.mine[o.uid] = o; R.pieces.push(o); R.stats.visPieces = (R.stats.visPieces || 0) + 1; }); }
        // decks
        var DT = r.S[T_DECK];
        // (r79deck b, 12-23) a twin left from an earlier build (its deck gone with the old map, the twin on Buildings kept): destroyed here
        if (DT && DT.q) DT.q.slice().forEach(function (o) { if (o && o.__mdzDeckTop && !mine(o)) { try { r.$e(o); R.stats.orphanTops = (R.stats.orphanTops || 0) + 1; } catch (e) { } } });
        B.gaps.forEach(function (g) {
            // (round 79 b) the user's deck art (its frame, its own size: 1 px = 1 px, as given): centred on the road
            var dk = DECK[g.dir || "ns"], cx = g.dir === "ew" ? g.xc : (g.x0 + g.x1) / 2, cy = g.dir === "ew" ? (g.y0 + g.y1) / 2 : g.yc;
            var o = DT && Ld ? r.Yn(DT, Ld, cx, cy) : null; if (!o) return;
            var SA = typeof window.MDZ_SPRITE_ACTS === "function" ? window.MDZ_SPRITE_ACTS() : null;
            if (SA && SA.QB) { try { SA.QB.call(o, dk.f); } catch (e) { } }
            o.u = 0; o.width = dk.w; o.height = dk.h; o.x = cx; o.y = cy; if (o.P) o.P(); g.deck = g.dir === "ew" ? [cy + dk.solid[0], cy + dk.solid[1]] : [cx + dk.solid[0], cx + dk.solid[1]];
            // (last list 12-23) the deck art's length along the road (its fence runs the whole way): MDZRiver.onPlanks, the rails
            g.span = g.dir === "ew" ? [cx - dk.w / 2, cx + dk.w / 2] : [cy - dk.h / 2, cy + dk.h / 2];
            R.mine[o.uid] = o; R.pieces.push(o); R.decks.push(o); R.gaps.push(g);
            // (r79deck, 12-23, the user: "when i drive through under the bridge using the boat, me and the boat is still visible. also maybe add a fade
            // effect similarly to when a player goes inside a house, but on this one, when player on boat or swimming goes though under the bridge it
            // fades") the deck lies on Buildings_base_top - under every person, boat and car, so one under it was drawn over it. Its twin: the same
            // picture on layer Buildings (over the people, boats, cars - where the game itself lays t977 on its bridge level, and where its house
            // roofs are), hidden; deckFrame shows it (and hides the deck) only on the screen whose own survivor is under this deck, faded
            g.low = o; g.f = 1; g.lu = false; g.on = false; g.top = null;
            var Lt = layer(r, "Buildings"), t2 = null; if (Lt) { try { t2 = r.Yn(DT, Lt, cx, cy); } catch (e) { t2 = null; } }
            if (t2) { if (SA && SA.QB) { try { SA.QB.call(t2, dk.f); } catch (e) { } } t2.u = 0; t2.width = dk.w; t2.height = dk.h; t2.x = cx; t2.y = cy; t2.opacity = 1; t2.visible = false; t2.__mdzDeckTop = 1; if (t2.P) t2.P();
                R.mine[t2.uid] = t2; R.pieces.push(t2); R.tops.push(t2); g.top = t2; } });
        // (fifth list Q19, the user: "in river bridges, make sure the fences have collision so that the player cant go easily on the river when in
        // the bridge, same with npcs/entities/vehicles") the deck's two rails: solid blocks t348 (invisible, layer zed_resp) along its edges where
        // the river lies beyond them - walkers, zombies, animals, NPCs and cars stay on the deck. 40 px pieces (> 32: the line of sight takes
        // no t348 longer than 32 px for a door plug - the river stays in view). A swimmer passes (mdz_swim.js: its solid test leaves the rails
        // out while the mover is in the water - under the deck); a boat's body has no collisions
        R.water = B.W; R.rails = [];
        var RB = r.S[RAIL_T];
        // (last list 12-23, the user: "player can walk through the bridge from outside the fence swimming into the bridge walking ,directlyy like a fence
        // doesnt exist ... same with the horizontal") the rails run the deck art's whole length (its drawn fence), not only where the river lies beyond:
        // from a bank beside the deck one no longer steps up onto it; the deck's two ends stay open (the road)
        if (RB && Lf) B.gaps.forEach(function (g) { if (!g.deck) return; var ew = g.dir === "ew", sp = g.span || (ew ? [g.x0, g.x1] : [g.y0, g.y1]), a0 = sp[0] + RAIL_END, a1 = sp[1] - RAIL_END;
            [[g.deck[0], -1], [g.deck[1], 1]].forEach(function (e) { var line = e[0], out = e[1];
                for (var a = a0; a < a1; a += RAIL_LEN) { var mid = a + RAIL_LEN / 2, wx = ew ? mid : line + out * 24, wy = ew ? line + out * 24 : mid;
                    var b = null; try { b = r.Yn(RB, Lf, 0, 0); } catch (x) { } if (!b) continue;
                    var SA = typeof window.MDZ_SPRITE_ACTS === "function" ? window.MDZ_SPRITE_ACTS() : null; if (SA && SA.QB) { try { SA.QB.call(b, RAIL_FRAME); } catch (x) { } }
                    var w = ew ? RAIL_LEN : RAIL_W, h = ew ? RAIL_W : RAIL_LEN, bf = b.mc, hx = bf && isFinite(bf.Mc) ? bf.Mc : 0, hy = bf && isFinite(bf.Nc) ? bf.Nc : 0;
                    var cx = ew ? mid : line + out * RAIL_W / 2, cy = ew ? line + out * RAIL_W / 2 : mid;
                    b.width = w; b.height = h; b.x = cx - w / 2 + w * hx; b.y = cy - h / 2 + h * hy; b.u = 0; b.visible = false; if (b.cc) b.cc[0] = 0; b.__mdzRail = 1; if (b.P) b.P();
                    R.mine[b.uid] = b; R.pieces.push(b); R.rails.push(b); } }); });
        R.stats.rails = R.rails.length;
        // fishing spots (saved: made once)
        var FT = r.S[T_FISH];
        if (FT && Lf) B.fish.forEach(function (f) {
            var near = (FT.q || []).some(function (q) { return q && Math.abs(q.x - f[0]) < 120 && Math.abs(q.y - f[1]) < 120; }); if (near) return;
            var o = r.Yn(FT, Lf, f[0], f[1]); if (!o) return; if (o.cc) { o.cc[0] = 1; o.cc[2] = 0; } if (o.P) o.P(); R.stats.fish++; R.fishMade.push({ uid: o.uid, o: o }); });
        R.water = B.W; R.envIdx = {}; R.pools = B.pools || []; return true;
    }
    // ---- trees and bushes built in the river ----
    var seen = {}, seenN = 0;
    function wetTile(x, y) { var W = R.water; if (!W) return false; var TS = CFG.tile, i = Math.floor(x / TS), j = Math.floor(y / TS);
        for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) if (W[key(i + di, j + dj)]) return true; return false; }
    // a layer's instance list (the runtime's own array: found once by its members' layer)
    var LKEY = null;
    function layerList(L) {
        if (LKEY && Array.isArray(L[LKEY])) return L[LKEY];
        for (var k in L) { var v = L[k]; if (Array.isArray(v) && v.length && v[0] && v[0].C === L && typeof v[0].uid === "number") { LKEY = k; return v; } }
        return [];
    }
    function foot(o) { if (o.la) o.la(); var k = o.ka; return k && isFinite(k.left) ? [(k.left + k.right) / 2, k.bottom - 12] : [o.x, o.y]; }
    // (round 79 b) the ground's decoration in the river: the location chunks' decoration tilemap t230 (30 px tiles, layer
    // ground_enviroment, under the water) holds tall grass / bushes / cattails that MDZNet's folTick (net/mdznet.plugin.js, round 25)
    // takes off it and stands up as cover sprites on the Zeds layer - drawn OVER the river (dry tufts on the water). Every t230 tile
    // under a river tile is erased (folTick then makes no cover there; a client written the host's tiles is erased again), and a cover
    // already standing in the river (its cell's middle on a river tile) goes. Each chunk's river tiles found once per build (R.envIdx).
    var FOL_T = -1;
    function wetAt(x, y) { var W = R.water; return !!(W && W[key(Math.floor(x / CFG.tile), Math.floor(y / CFG.tile))]); }
    function cleanEnv(r) {
        var W = R.water, E = r.S[T_ENV], TS = CFG.tile; if (!W) return;
        if (E && E.q) E.q.forEach(function (m) {
            if (!m || m.x < -1000 || typeof m.Co !== "function" || typeof m.hk !== "function" || !(m.jc > 0) || !(m.ic > 0)) return;
            var ix = R.envIdx[m.uid];
            if (!ix || ix.o !== m || ix.w !== m.width || ix.h !== m.height) {
                ix = R.envIdx[m.uid] = { o: m, w: m.width, h: m.height, cells: [] };
                var i0 = Math.floor(m.x / TS), i1 = Math.floor((m.x + m.width - 1) / TS), j0 = Math.floor(m.y / TS), j1 = Math.floor((m.y + m.height - 1) / TS);
                for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { if (!W[key(i, j)]) continue;
                    for (var sx = 0; sx < TS; sx += m.jc) for (var sy = 0; sy < TS; sy += m.ic) {
                        var cx = Math.floor((i * TS + sx - m.x) / m.jc), cy = Math.floor((j * TS + sy - m.y) / m.ic);
                        if (cx >= 0 && cy >= 0 && cx < m.zd && cy < m.Qd) ix.cells.push(cx, cy); } }
            }
            for (var k = 0; k < ix.cells.length; k += 2) { var t; try { t = m.Co(ix.cells[k], ix.cells[k + 1]); } catch (e) { return; }
                if (t >= 0) { try { m.hk(ix.cells[k], ix.cells[k + 1], -1); R.stats.env++; } catch (e) { } } }
        });
        if (FOL_T < 0 || !r.S[FOL_T] || !r.S[FOL_T].__mdzFolSway) { FOL_T = -1; for (var ti = 0; ti < r.S.length; ti++) if (r.S[ti] && r.S[ti].__mdzFolSway) { FOL_T = ti; break; } }
        var FT = FOL_T >= 0 ? r.S[FOL_T] : null; if (!FT || !FT.q || !FT.q.length) return;
        FT.q.slice().forEach(function (o) { if (o && wetAt(o.x, o.y - 15)) { try { r.$e(o); R.stats.covers++; } catch (e) { } } });
    }
    function clean(r) {
        if (!R.water) return; var gone = [];
        if (R.pools && R.pools.length) { var WT = r.S[T_WATER]; if (WT && WT.q) WT.q.slice().forEach(function (m) { if (!m || mine(m) || Math.abs(m.width - 1050) > 2) return;
            for (var i = 0; i < R.pools.length; i++) if (Math.abs(m.x - R.pools[i][0]) < 3 && Math.abs(m.y - R.pools[i][1]) < 3) { try { r.$e(m); R.stats.lakes = (R.stats.lakes || 0) + 1; } catch (e) { } return; } }); }
        cleanEnv(r); try { cleanGaps(r); } catch (e) { R.err = "gaps: " + e; } try { deckWrecks(r); } catch (e) { R.err = "deck wrecks: " + e; }
        if (seenN > 60000) { seen = {}; seenN = 0; }
        (r.wa.ua || []).forEach(function (L) { if (!L || !CLEAN_LAYERS[L.name]) return; var list = layerList(L);
            for (var i = 0; i < list.length; i++) { var o = list[i]; if (!o || seen[o.uid] || mine(o)) continue;
                // (r79deck, 12-23, the user: "the road side light poles still flickers here when im near the bridge") MDZProps lays its poles on THIS layer
                // (Buildings_bg): a lamp at a bridge's end reached over the deck, was taken here, MDZProps saw it gone and laid it again on its next
                // tick (a new UID: not in `seen`), taken again... - on, off, on every 0.7-1.4 s (the depth sort moving it to Buildings and back decided
                // which pass caught it). Its pieces are MDZProps' own: it keeps them off the decks and out of the river itself (net/mdz_props.js deckClear)
                if (isProp(o)) { if (!seen["m" + o.uid]) { seen["m" + o.uid] = 1; seenN++; R.stats.propsLeft = (R.stats.propsLeft || 0) + 1; } continue; }
                seen[o.uid] = 1; seenN++;
                var p = foot(o); if (wetTile(p[0], p[1]) || overDeck(o)) { gone.push(o); if (!wetTile(p[0], p[1])) R.stats.deckCover = (R.stats.deckCover || 0) + 1; } } });
        // (Q19) a power pole (t439 frame 0 "pillar", layer Buildings: its 5 px collider t345 and its map element t508 at its foot) whose picture
        // reaches over a deck goes with them
        var PT = r.S[439]; if (PT && PT.q && R.decks.length) PT.q.slice().forEach(function (o) { if (!o || !o.C || o.C.name !== "Buildings" || o.Y !== 0 || mine(o) || seen["p" + o.uid]) return; seen["p" + o.uid] = 1; seenN++;
            if (!overDeck(o)) return; gone.push(o); R.stats.deckPoles = (R.stats.deckPoles || 0) + 1;
            [345, 508].forEach(function (t) { var X = r.S[t]; if (X && X.q) X.q.forEach(function (c) { if (c && !mine(c) && Math.abs(c.x - o.x) < 3 && Math.abs(c.y - o.y) < 3 && Math.abs(c.width) <= 8) gone.push(c); }); }); });
        // (round 79 b) a bus wreck (t574 inside, buildings 31 / 214) standing in the water goes with its roof t575 (its v5), collider t345
        // (v0 = its UID), roof trigger t346 (v3) and shadow t347 (v0) - the road cells keep their buses clear of a crossing; this is the guard
        var BT = r.S[574]; if (BT && BT.q) BT.q.slice().forEach(function (b) { if (!b || !b.cc) return; var lw = b.width > b.height, d = (lw ? b.width : b.height) / 2 - 20;
            if (!wetTile(b.x, b.y) && !wetTile(lw ? b.x - d : b.x, lw ? b.y : b.y - d) && !wetTile(lw ? b.x + d : b.x, lw ? b.y : b.y + d)) return; var u = b.uid;
            [[575, -1], [345, 0], [346, 3], [347, 0]].forEach(function (p) { var t = r.S[p[0]]; if (!t || !t.q) return; t.q.slice().forEach(function (o) { if (o && o.cc && (p[1] < 0 ? o.uid === b.cc[5] : o.cc[p[1]] === u)) { try { r.$e(o); } catch (e) { } } }); });
            try { r.$e(b); R.stats.buses = (R.stats.buses || 0) + 1; } catch (e) { } });
        // (round 79) the small props on the Buildings layer (family t1051: a deer stand ...) whose foot is in the river go too, with their
        // block t348 (the same box) and their map element t508 (v5 = the prop)
        var FP = r.S[1051]; if (FP && FP.q) FP.q.slice().forEach(function (o) { if (!o || !o.C || o.C.name !== "Buildings" || seen["b" + o.uid] || mine(o) || isProp(o)) return;   /*r79deck: MDZProps' poles (family t1051) are its own*/ seen["b" + o.uid] = 1; seenN++;
            var p = foot(o); if (!wetTile(p[0], p[1])) return; var k = o.ka; gone.push(o); R.stats.props = (R.stats.props || 0) + 1;
            var B = r.S[348]; if (B && B.q && k) B.q.forEach(function (c) { if (!c || mine(c)) return; if (c.la) c.la(); var q = c.ka; if (q && Math.abs(q.left - k.left) < 2 && Math.abs(q.top - k.top) < 2 && Math.abs(q.right - k.right) < 2 && Math.abs(q.bottom - k.bottom) < 2) gone.push(c); });
            var E = r.S[508]; if (E && E.q) E.q.forEach(function (e) { if (e && e.cc && Number(e.cc[5]) === o.uid) gone.push(e); }); });
        // (round 79 Q4, the user: "make sure nothing spawns inside the river as i saw a bear spawned in it") the game's spawn points in the
        // water go before anything comes out of them: zombie / NPC / animal points t216 (Spawn_NPC by frame) and a location's zombie spawner
        // t867; a loose ground item (family t1033 on items_on_ground: loot made with the cell) lying in it is put on the nearest bank (the host /
        // single player - the item's place goes to the others as usual)
        SPAWN_PTS.forEach(function (ti) { var t = r.S[ti]; if (t && t.q) t.q.slice().forEach(function (o) { if (o && !seen["s" + o.uid] && riverAt(o.x, o.y)) { seen["s" + o.uid] = 1; gone.push(o); R.stats.spawns = (R.stats.spawns || 0) + 1; } }); });
        // the location loader's ground decoration t693 and a berry bush t296 (items_on_ground) by their foot in the water go too
        GROUND_DECOR.forEach(function (ti) { var t = r.S[ti]; if (t && t.q) t.q.slice().forEach(function (o) { if (!o || !o.C || seen["d" + o.uid] || mine(o)) return; seen["d" + o.uid] = 1; var p = foot(o); if (riverAt(p[0], p[1])) { gone.push(o); R.stats.decor = (R.stats.decor || 0) + 1; } }); });
        if (!client()) { var IT = r.S[1033]; if (IT && IT.q) IT.q.forEach(function (o) { if (!o || !o.C || o.C.name !== "items_on_ground" || o.visible === false || !riverAt(o.x, o.y)) return; var p = bank(o.x, o.y); if (!p) return;
            o.x = p[0]; o.y = p[1]; if (o.P) o.P(); R.stats.items = (R.stats.items || 0) + 1; }); }
        if (!gone.length) return;
        var at = {}; gone.forEach(function (o) { at[Math.round(o.x) + "," + Math.round(o.y)] = 1; });
        Object.keys(CLEAN_WITH).forEach(function (ti) { var t = r.S[+ti]; if (!t || !t.q) return; t.q.forEach(function (o) { if (o && at[Math.round(o.x) + "," + Math.round(o.y)] && !isProp(o)) gone.push(o); }); });   /*r79deck: not a prop's foot block*/
        gone.forEach(function (o) { try { r.$e(o); R.stats.removed++; } catch (e) { } });
    }
    // (round 79, the user: "wheres the river bridge image? ... also if its able to let the player go through under it") the road cell keeps what it
    // lays on its road - a wrecked car (t484 ...: its collider t345 in v0, its light t241 in v1) can stand where the road crosses the river, and a
    // swimmer or a boat under the deck ran into its block. Every solid block t345 in a deck's water band (MDZRiver.boatWet) goes, with the wreck
    // it belongs to (the Buildings / static_cars instance whose v0 is that block) and its light
    var SPAWN_PTS = [216, 867], GROUND_DECOR = [693, 296];
    function client() { try { var n = window.MDZNet, i = n && n.inst; return !!(i && i.connected && i.role !== "host"); } catch (e) { return false; } }
    // the nearest dry place to a point in the river (not the sea either: mdz_swim.js's water): rings of 30 px out to 600
    function bank(x, y) { var S = window.MDZSwim; for (var d = 30; d <= 600; d += 30) for (var k = 0; k < 16; k++) { var a = k * Math.PI / 8, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
            if (!wetTile(px, py) && !(S && S.waterPt && S.waterPt(px, py))) return [Math.round(px), Math.round(py)]; } return null; }
    // the river's water, not a bridge deck's planks over it (the road on a bridge is land: zombies, items, spawn points stay)
    function riverAt(x, y) { if (!wetTile(x, y)) return false; for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i]; if (!g.deck || x < g.x0 || x >= g.x1 || y < g.y0 || y >= g.y1) continue;
            if (g.dir === "ew" ? y >= g.deck[0] && y <= g.deck[1] : x >= g.deck[0] && x <= g.deck[1]) return false; } return true; }
    // (Q19) the deck art (802 px) is longer than the river under it: its ends lie over the banks' land, and a tree / bush (Trees, Buildings_bg)
    // or a power pole there - or one whose tall picture reaches up from just south of it - was drawn through the bridge. Its box over a deck's box
    function overDeck(o) { if (!R.decks.length || !o) return false; try { if (o.la) o.la(); } catch (e) { } var k = o.ka; if (!k || !isFinite(k.left)) return false;
        for (var i = 0; i < R.decks.length; i++) { var d = R.decks[i]; if (!d) continue; try { if (d.la) d.la(); } catch (e) { } var b = d.ka; if (!b || !isFinite(b.left)) continue;
            if (Math.min(k.right, b.right) - Math.max(k.left, b.left) > 8 && Math.min(k.bottom, b.bottom) - Math.max(k.top, b.top) > 8) return true; } return false; }
    // (12-23, the user: "layering issue on the bridge. it sometimes clips the objects/props" - the deck art drawn over the top half of a wrecked car
    // standing on the road at the deck's end) the road cell lays its wrecks (Buildings / static_cars: v0 its block t345, v1 its light t241) where the
    // road meets the bridge; cleanGaps only takes the ones whose block is in the deck's WATER band, the deck art (802 px) is longer than the river.
    // A wreck whose picture overlaps a deck's box (overDeck: > 8 px both ways, as the trees / poles) goes with its block and light. MDZProps' own
    // pieces (__mdzProp) are left to MDZProps (taken away here they would be laid again every 700 ms)
    function deckWrecks(r) { if (!R.decks.length) return; var gone = [];
        (r.wa.ua || []).forEach(function (L) { if (!L || (L.name !== "Buildings" && L.name !== "static_cars")) return; layerList(L).forEach(function (o) {
            if (!o || !o.cc || mine(o) || isProp(o) || seen["w" + o.uid + "|" + R.decks.length]) return; var bu = Number(o.cc[0]), blk = bu > 0 ? r.tj(bu) : null;
            if (!blk || blk.type !== r.S[345]) return; seen["w" + o.uid + "|" + R.decks.length] = 1; seenN++; if (!overDeck(o)) return;
            gone.push(o, blk); var lt = Number(o.cc[1]) > 0 ? r.tj(Number(o.cc[1])) : null; if (lt && lt.type === r.S[241]) gone.push(lt); }); });
        gone.forEach(function (o) { try { r.$e(o); } catch (e) { } }); if (gone.length) R.stats.deckWrecks = (R.stats.deckWrecks || 0) + gone.length; }
    function cleanGaps(r) {
        if (!R.gaps.length) return; var C = r.S[345]; if (!C || !C.q || !C.q.length) return; var hit = [];
        C.q.forEach(function (c) { if (!c || mine(c)) return; if (c.la) c.la(); var k = c.ka; if (!k || !isFinite(k.left)) return;
            for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i], b = g.dir === "ew" ? [g.xc - CFG.half, g.y0, g.xc + CFG.half, g.y1] : [g.x0, g.yc - CFG.half, g.x1, g.yc + CFG.half];
                if (k.right > b[0] && k.left < b[2] && k.bottom > b[1] && k.top < b[3]) { hit.push(c); return; } } });
        if (!hit.length) return; var ids = {}, gone = hit.slice(); hit.forEach(function (c) { ids[c.uid] = 1; });
        (r.wa.ua || []).forEach(function (L) { if (!L || (L.name !== "Buildings" && L.name !== "static_cars")) return; layerList(L).forEach(function (o) { if (o && o.cc && ids[Number(o.cc[0])] && !mine(o)) { gone.push(o); var lt = Number(o.cc[1]) > 0 ? r.tj(Number(o.cc[1])) : null; if (lt && lt.type === r.S[241]) gone.push(lt); } }); });
        gone.forEach(function (o) { try { r.$e(o); } catch (e) { } }); R.stats.gapSolids = (R.stats.gapSolids || 0) + hit.length; R.stats.gapProps = (R.stats.gapProps || 0) + gone.length - hit.length;
    }
    // (last list 12-23, the user: "hidden ambusher kind 2 zombie spawns aswell in bridges/lake path since its a road") Spawn_NPC kind 2 puts a
    // buried ambusher t723 (zed_buried_hidden) on a free spawn point t216 - the ones on a bridge deck stay (the road on a bridge is land: the
    // other zombies keep spawning there), so it rose out of the planks. An ambusher on any bridge deck t977 (ours over the rivers, the game's own
    // over its lakes) goes before it wakes; the host / single player only (its zombies are the others'); every map, with or without a river
    function noAmbush(r) {
        var AM = r.S[723], DK = r.S[T_DECK]; if (!client() && AM && AM.q && AM.q.length && DK && DK.q && DK.q.length) AM.q.slice().forEach(function (z) { if (!z || z.x < 0 && z.y < 0) return;
            for (var i = 0; i < DK.q.length; i++) { var d = DK.q[i]; if (!d || !d.C) continue; try { if (d.la) d.la(); } catch (e) { } var b = d.ka; if (!b || !isFinite(b.left)) continue;
                if (z.x > b.left + 4 && z.x < b.right - 4 && z.y > b.top + 4 && z.y < b.bottom - 4) { try { r.$e(z); } catch (e) { } R.stats.ambushers = (R.stats.ambushers || 0) + 1; return; } } });
    }
    // (r79deck) MDZProps' pieces by its own UID map (a flag left on an object the runtime recycled would not be its); without MDZProps, the flag
    function isProp(o) { var P = window.MDZProps; return !!o && (P && typeof P.owns === "function" ? P.owns(o) : !!o.__mdzProp); }

    // ---- (r79deck) under a bridge deck: the local survivor's fade, the others hidden under it ----
    // The user (12-23): "when i drive through under the bridge using the boat, me and the boat is still visible. also maybe add a fade effect similarly
    // to when a player goes inside a house, but on this one, when player on boat or swimming goes though under the bridge it fades."
    //   LOCAL    the survivor of THIS screen in a boat (MDZBoat.pose: the boat's middle) or in the water (MDZSwim's swimmers / waders "me") within a
    //            deck's gap box (CFG.fadeReach px more across the river: the fade starts as the bow comes in) on the river's water = under it. Then
    //            the deck's twin on layer Buildings is shown at an opacity going down to CFG.fadeTo over CFG.fadeMs (the house roofs' fade) and the
    //            deck itself hidden: the survivor, the boat and the water are seen through it, all drawn under it. Out: back up to 1, then the deck
    //            again. Each screen only for its own survivor (nothing sent: every machine draws its own decks).
    //   OTHERS   on a screen where a deck is opaque (its survivor not under it) the rubber boats whose middle is under it (the river in the gap box,
    //            under the planks g.deck - a boat is always on the water, never on the planks) are not drawn - their hull / tube and their riders (every doll
    //            piece in the boat's seats' ellipse, CFG.ride, never this screen's own survivor); swimmers under a deck: mdz_swim.js leaves them out
    //            (its `under`), unless MDZRiver.seeUnder says this screen's survivor is under the same deck (then drawn under the faded twin).
    //            Walkers and cars on the deck stay on top (they are never "under": not in a boat, not swimming).
    //   HOW      once per drawn frame from the deck layer's own draw (Buildings_base_top, before every body layer); a hidden body's draw (.nb) is
    //            skipped for that frame only (its state - visible, opacity, layer - never touched: the game and MDZNet keep theirs).
    var DF = { n: 0, last: 0, marked: [], dolls: null, dollsOf: null };
    function me193(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (q[i] && !q[i].__mdzRemoteVisual && !q[i].__mdzHurtbox) return q[i]; return null; }
    function inReach(g, x, y, m) { return g.dir === "ew" ? x >= g.x0 && x < g.x1 && y >= g.y0 - m && y < g.y1 + m : x >= g.x0 - m && x < g.x1 + m && y >= g.y0 && y < g.y1; }
    function gapUnder(x, y) { var W = R.water; if (!W || !W[key(Math.floor(x / CFG.tile), Math.floor(y / CFG.tile))]) return null;
        for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i]; if (x >= g.x0 && x < g.x1 && y >= g.y0 && y < g.y1) return g; } return null; }
    // where this screen's survivor is while on the river: the boat's middle when seated in one, else its body while in the water; null on land
    function localBody(r) {
        var B = window.MDZBoat, S = window.MDZSwim, p = null;
        try { p = B && typeof B.pose === "function" ? B.pose() : null; } catch (e) { p = null; }
        if (p && B.by && B.by[p.uid] && B.by[p.uid].c) { var c = B.by[p.uid].c; return { x: c.x, y: c.y, how: "boat" }; }
        var L = S ? (S.swimmers || []).concat(S.waders || []) : []; for (var i = 0; i < L.length; i++) if (L[i] && L[i].key === "me") return { x: L[i].x, y: L[i].y, how: "swim" };
        return null; }
    function dollLayers(r) { if (DF.dollsOf === r.wa && DF.dolls) return DF.dolls; DF.dollsOf = r.wa; DF.dolls = (r.wa.ua || []).filter(function (L) { return L && /^(player|Survivors|s_|S_)/.test(L.name || ""); }); return DF.dolls; }
    // a hidden body's draw: nothing this frame; else its own (another module's own draw first, if it had one)
    function hideNb(glw) { var h = this.__deckHide; if (h && h.uid === this.uid && h.n === DF.n) return;
        var prev = this.__deckPrevNb; return (typeof prev === "function" && prev !== hideNb ? prev : Object.getPrototypeOf(this).nb).call(this, glw); }
    function mark(o) { if (!o) return; if (o.nb !== hideNb) { o.__deckPrevNb = Object.prototype.hasOwnProperty.call(o, "nb") ? o.nb : null; o.nb = hideNb; } o.__deckHide = { uid: o.uid, n: DF.n }; }
    function unmark(o) { if (!o) return; if (o.nb === hideNb) { if (typeof o.__deckPrevNb === "function") o.nb = o.__deckPrevNb; else delete o.nb; } o.__deckPrevNb = null; o.__deckHide = null; }
    function unmarkAll() { DF.marked.forEach(unmark); DF.marked = []; }
    function riders(r, c, out) { var me = me193(r), h = c.u || 0, cs = Math.cos(h), sn = Math.sin(h), A = CFG.ride[0], Q = CFG.ride[1];
        dollLayers(r).forEach(function (L) { var q = L.q || []; for (var i = 0; i < q.length; i++) { var o = q[i]; if (!o || !o.visible) continue; var dx = o.x - c.x, dy = o.y - c.y; if (Math.abs(dx) > A + 4 || Math.abs(dy) > A + 4) continue;
            if (me && Math.abs(o.x - me.x) < 6 && Math.abs(o.y - me.y) < 6) continue;   // this screen's own survivor: never (aboard this boat = the deck is faded)
            var a = dx * cs + dy * sn, b = -dx * sn + dy * cs; if (a * a / (A * A) + b * b / (Q * Q) <= 1) out.push(o); } }); }
    function deckFrame() {
        var r = rt(); if (!r || !r.wa || r.wa.name !== "Map" || !R.gaps.length) { if (DF.marked.length) unmarkAll(); return; }
        DF.n++; var now = Date.now(), dt = DF.last ? Math.max(0, Math.min(100, now - DF.last)) : 16, fading = false; DF.last = now;
        var lb = null; try { lb = localBody(r); } catch (e) { lb = null; }
        for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i], top = g.top, low = g.low; if (!top || !low) continue;
            if (!live(r, low) || !live(r, top)) { R.stats.deckStale = (R.stats.deckStale || 0) + 1; continue; }   // (12-23 b: destroyed, maybe recycled into another t977: hands off; the tick rebuilds)
            var lu = !!(lb && inReach(g, lb.x, lb.y, CFG.fadeReach) && wetAt(lb.x, lb.y));
            if (lu && !g.lu) { R.stats.deckFadeIns = (R.stats.deckFadeIns || 0) + 1; R.lastFade = { gap: i, how: lb.how, at: now }; }
            g.lu = lu; var to = lu ? CFG.fadeTo : 1, f = typeof g.f === "number" ? g.f : 1;
            if (f !== to) { var st = dt / CFG.fadeMs * (1 - CFG.fadeTo); f = f < to ? Math.min(to, f + st) : Math.max(to, f - st); fading = true; }
            g.f = f; g.on = lu || f < 1;
            if (g.on) { if (!top.visible) top.visible = true; if (top.opacity !== f) top.opacity = f; if (low.visible) low.visible = false; }
            else { if (top.visible) top.visible = false; if (top.opacity !== 1) top.opacity = 1; if (!low.visible) low.visible = true; } }
        if (fading) r.X = true;   // (the runtime clears its redraw flag before drawing: asked again while the fade runs)
        var hide = [], BT = window.MDZBoat;
        // (a boat goes from its middle under the deck's planks - g.deck - not the gap box's edge, which lies up to 37 px past the art: half the boat in under it)
        if (BT && BT.list && BT.list.length) BT.list.forEach(function (b) { var c = b && b.c; if (!c) return; var g = gapUnder(c.x, c.y); if (!g || g.on || !g.deck) return;
            var v = g.dir === "ew" ? c.y : c.x; if (v < g.deck[0] || v > g.deck[1]) return;
            if (b.pu) hide.push(b.pu); if (b.po) hide.push(b.po); riders(r, c, hide); R.stats.boatHideFrames = (R.stats.boatHideFrames || 0) + 1; });
        hide.forEach(mark); DF.marked.forEach(function (o) { if (hide.indexOf(o) < 0) unmark(o); }); DF.marked = hide; R.hiddenNow = hide.length;
    }
    // the deck layer's draw runs deckFrame first (both ways the runtime has to pass a layer: drawn, or skipped when it has nothing to draw)
    function hookLayer(r) { var L = layer(r, "Buildings_base_top"); if (!L || L.__r79deck) return; L.__r79deck = true;
        var pn = Object.prototype.hasOwnProperty.call(L, "nb") ? L.nb : null, pm = Object.prototype.hasOwnProperty.call(L, "mq") ? L.mq : null;
        L.nb = function () { try { deckFrame(); } catch (e) { R.err = "deck frame: " + (e && e.message || e); } return (pn || Object.getPrototypeOf(this).nb).apply(this, arguments); };
        L.mq = function () { try { deckFrame(); } catch (e) { R.err = "deck frame: " + (e && e.message || e); } var f = pm || Object.getPrototypeOf(this).mq; return typeof f === "function" ? f.apply(this, arguments) : undefined; };
        R.stats.hooks = (R.stats.hooks || 0) + 1; }
    // mdz_swim.js: a swimmer under a deck is drawn only when this screen's survivor is under that deck too (its twin faded over them)
    R.seeUnder = function (x, y) { for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i]; if (inReach(g, x, y, CFG.fadeReach)) return !!g.on; } return false; };
    // MDZProps (net/mdz_props.js): the decks' boxes [left, top, right, bottom] and a key that changes when the decks do
    R.deckBoxes = function () { var out = []; R.decks.forEach(function (d) { if (!d) return; try { if (d.la) d.la(); } catch (e) { } var b = d.ka; if (b && isFinite(b.left)) out.push([b.left, b.top, b.right, b.bottom]); }); return out; };
    R.deckKey = function () { return R.stats.builds + ":" + R.decks.length + ":" + R.key; };
    // tests (r79bridgefade.cjs)
    R.deckState = function () { return R.gaps.map(function (g, i) { var t = g.top, l = g.low; return { i: i, dir: g.dir, lu: !!g.lu, on: !!g.on, f: Math.round((g.f || 0) * 1000) / 1000,
        topVis: !!(t && t.visible), topOp: t ? Math.round(t.opacity * 1000) / 1000 : null, topLayer: t && t.C ? t.C.name : null, topIdx: t && t.C ? t.C.index : null,
        lowVis: !!(l && l.visible), lowLayer: l && l.C ? l.C.name : null, lowIdx: l && l.C ? l.C.index : null }; }); };
    R.deckFrames = function () { return DF.n; };

    // ---- the tick ----
    var lastT = 0, lastC = 0;
    function tick() {
        var r = rt(); if (!r || !r.wa || r.wa.name !== "Map") { if (R.pieces.length) { R.pieces = []; R.decks = []; R.tops = []; R.gaps = []; R.water = null; R.key = ""; R.mine = {}; unmarkAll(); } return; }
        var now = Date.now(); try { hookLayer(r); } catch (e) { }   /*r79deck*/
        if (now - lastC > CFG.cleanTick) { lastC = now; try { clean(r); } catch (e) { } try { noAmbush(r); } catch (e) { } }
        /*r79gate*/ if (now - lastT < (gateHold() ? 250 : CFG.tick)) return; lastT = now;
        var st = gl(r, "map_static"); if (st && String(st) !== "" && String(st) !== "0") { if (R.pieces.length) clear(r); R.key = "static"; return; }
        try { mmTick(r); } catch (e) { R.mmErr = String(e && e.message || e); }
        // (12-22) a piece the game destroyed (its object recycled: still "ours" by the UID map, still with a layer) is looked up by its UID - the
        // east part of a river was gone while every piece still read as alive (seen on island 1: 5 of 6 pieces east of x 12000 gone, never redrawn)
        var alive = R.pieces.length ? R.pieces.every(function (o) { return mine(o) && o.C && r.tj(o.uid) === o; }) : false; if (R.pieces.length && !alive) R.stats.lost = (R.stats.lost || 0) + 1;
        var G = cells(r); if (!G) return;
        var k = gl(r, "CurrentLevel") + "|" + G.sig + "|" + G.org;
        if (k === R.key && alive && R.seaTries < 40 && (R.plans || []).some(function (P) { return !P.seaW || !P.seaE; })) { R.seaTries++; if (seaLater(r)) { R.stats.seaLater = (R.stats.seaLater || 0) + 1; R.key = ""; k = ""; } }
        if (k && k === R.key && (alive || !R.plan)) return;
        if (!k) k = gl(r, "CurrentLevel") + "|" + G.sig + "|" + G.org; else R.seaTries = 0;
        if (R.key && k && R.key.split("|").slice(0, 2).join("|") === k.split("|").slice(0, 2).join("|") && R.key !== k) {
            R.fishMade.forEach(function (e) { try { var o = r.tj(e.uid); if (o && o === e.o && o.C) r.$e(o); } catch (x) { } }); R.stats.fishMoved = (R.stats.fishMoved || 0) + R.fishMade.length; }
        if (R.key && R.key.split("|")[0] !== String(k).split("|")[0]) R.fishMade = [];
        // (12-22) destroyed now, made again on a later tick: the runtime frees a destroyed instance at the end of its own tick and gives the
        // object to the next one made (its pool). Made in the same go as the destroy, a new piece could be such an object while its death
        // was still to come - at that tick's end the runtime dropped the NEW piece (its UID out of the map, off its layer): after a few
        // rebuilds most of a river was gone (island 1: the east half, 22 of 26 pieces). The build waits for the next turn (300 ms)
        if (R.pieces.length) { clear(r); R.key = ""; lastT = now - CFG.tick + 300; R.stats.waits = (R.stats.waits || 0) + 1; return; }
        R.key = k; R.G = G; R.plans = plansOf(G); R.plan = R.plans[0] || null; seen = {};
        if (!R.plans.length) return;
        var B = build(r, G, R.plans);
        if (make(r, B)) { R.stats.builds++; R.stats.tiles = Object.keys(B.T).length; R.stats.pieces = R.pieces.length - R.decks.length - R.tops.length; R.stats.bridges = R.decks.length; R.stats.mouths = B.mouths; R.stats.rivers = R.plans.length; R.stats.pools = (B.pools || []).length; }
    }
    // ---- (round 79 Q13) the river on the minimap ----
    // The user: "rivers arent marked on the map, you may make one for it, make sure its like a drawn style to fit the minimap style. same with
    // bridges". One more minimap tile t519 over each river cell's tile, frames 67-74 (patch 97zzz-r79u M, images/r79_mm_river.png: the lakes'
    // blue hand-drawn with the roads' ink, bridges in the game's bridge brown), made by the game's function mm_river_add with that tile's
    // place, size, look and reveal state: from then on it is the game's - pinned to the map t520, revealed where the survivor went (v0),
    // clipped to the frame and zoomed by the minimap's own rules. Cell -> tile: generate_minimap makes one t519 per cell t514 in UID order
    // (not the columns $map_skip_col / $map_right_start + 16), so the n-th tile is the n-th cell. Made again when the map is (a new t520)
    // or the river is new. Ours = the only t519 on frames 67+ (MM_F0)
    var MM_F0 = 67, MM_PAIR = { WE: 0, NS: 1, SN: 1, WN: 2, WS: 3, NE: 4, SE: 5 }, MM = { key: "", want: 0, made: 0, waitTill: 0 };
    function mmCells(G) { var out = [];
        (R.plans || []).forEach(function (P) { P.runs.forEach(function (u) { var d = u.b > u.a ? 1 : -1;
            for (var w = u.a; ; w += d) {
                var inn = u.a === u.b ? "W" : w === u.a ? "W" : (d > 0 ? "N" : "S"), out2 = u.a === u.b ? "E" : w === u.b ? "E" : (d > 0 ? "S" : "N");
                var f = MM_PAIR[inn + out2]; if (f === undefined) f = MM_PAIR[out2 + inn]; var e = G.m[u.c + "," + w];
                if (e && f === 0 && e.k === ROAD_NS) f = 6; else if (e && f === 1 && e.k === ROAD_EW) f = 7;
                out.push({ c: u.c, w: w, f: MM_F0 + f }); if (w === u.b) break; } }); });
        return out; }
    function mmOurs(r) { var M = r.S[519]; return M && M.q ? M.q.filter(function (q) { return q && q.C && q.Y >= MM_F0; }) : []; }
    // cell -> tile by place: generate_minimap puts a cell's tile at t520 + 20 x (column, row) and the minimap's zoom moves / sizes the tiles
    // and t520 together (every tile is placed from t520), so (tile - t520) / the tile's width is the cell's column / row at any zoom. (By
    // creation order fails: cells are added after the minimap is made - islands B / C, the rigs' columns.) The frame-49 tiles (80 x 140) skip
    function mmTiles(r) { var M = r.S[519], B = r.S[520], b = B && B.q && B.q[0]; if (!M || !M.q || !b) return null; var m = {}, n = 0, bad = 0;
        M.q.forEach(function (q) { if (!q || !q.C || q.C.name !== "GUI_elements" || q.Y >= MM_F0 || q.Y === 49 || !(q.width > 0)) return;
            var c = (q.x - b.x) / q.width, w = (q.y - b.y) / q.height, ci = Math.round(c), wi = Math.round(w);
            if (Math.abs(c - ci) > 0.05 || Math.abs(w - wi) > 0.05) { bad++; return; } m[ci + "," + wi] = q; n++; });
        R.mmWhy = "tiles " + n + (bad ? ", off the grid " + bad : ""); return n ? m : null; }
    function mmTick(r) {
        var B = r.S[520], base = B && B.q && B.q[0], G = R.G; if (!base || !G || !R.plans || !R.plans.length || typeof window.c2_callFunction !== "function") return;
        var key = base.uid + "|" + R.key, ours = mmOurs(r), now = Date.now();
        if (key === MM.key && ours.length === MM.want) { ours.forEach(function (o) { if (o.__mmF && o.Y !== o.__mmF) { try { o.type.ja.n.QB.call(o, o.__mmF); } catch (e) { } } }); return; }
        if (now < MM.waitTill) return;
        // a river made again on the same map: the old marks go first, the new ones a turn later (the runtime reuses destroyed objects)
        if (ours.length) { ours.forEach(function (o) { try { r.$e(o); } catch (e) { } }); MM.key = ""; MM.waitTill = now + 300; return; }
        var tiles = mmTiles(r); if (!tiles) return;
        var list = mmCells(G), n = 0;
        list.forEach(function (q) { var t = tiles[q.c + "," + q.w]; if (!t) return;
            var look = t.ab && t.ab.name || "Default";
            try { window.c2_callFunction("mm_river_add", [t.x, t.y, t.width, t.height, look, q.f, t.cc && t.cc[0] ? 1 : 0, t.visible ? 1 : 0]); n++; } catch (e) { R.mmErr = String(e); } });
        MM.key = key; MM.want = n; MM.made++; R.mm = { cells: list.length, made: n, builds: MM.made };
        // the frames each mark must keep (set on the next turn: the new instances join t519's list then)
        setTimeout(function () { var o2 = mmOurs(r); o2.forEach(function (o) { o.__mmF = o.Y; }); }, 400);
    }
    R.mmCells = function () { return R.G ? mmCells(R.G) : []; };
    R.mmOurs = function () { var r = rt(); return r ? mmOurs(r).map(function (o) { return { uid: o.uid, x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.width), f: o.Y, vis: o.visible, op: o.opacity, rev: !!(o.cc && o.cc[0]) }; }) : []; };
    R.rebuild = function () { R.key = ""; lastT = 0; tick(); };
    // (round 79 12-23, the user: "... rivers ... should spawn during map generation/map loading. not after") the load gate (net/mdz_stream.js MDZStream.gate)
    // keeps the game's loading cover up until R.ready(): the river of this map's grid built (or none to build); while it holds, the tick looks every 250 ms
    function gateHold() { var G = window.MDZStream && window.MDZStream.gate; return !!(G && G.hold); }
    R.ready = function () { var r = rt(); if (!r || !r.wa || r.wa.name !== "Map") return true; var st = gl(r, "map_static"); if (st && String(st) !== "" && String(st) !== "0") return true;
        var G = cells(r); if (!G) return true; var k = gl(r, "CurrentLevel") + "|" + G.sig + "|" + G.org; if (k !== R.key) { R.readyWhy = "river: building"; return false; }
        if (!R.pieces.length) { R.readyWhy = R.plan ? "river: building" : ""; return !R.plan; }
        var ok = R.pieces.every(function (o) { return mine(o) && o.C && r.tj(o.uid) === o; }); R.readyWhy = ok ? "" : "river: rebuilding"; return ok; };
    // (last list 12-23, the user: "the boat doesnt go under the vertical bridge on rivers") the river's own water tiles inside the gap's box, not a
    // fixed band of +-CFG.half round the middle line: where the river is wider there (a bend, a lake pool by the road) the boat stopped at the deck
    R.boatWet = function (x, y) { var W = R.water; if (!W) return false; for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i];
        if (x >= g.x0 && x < g.x1 && y >= g.y0 && y < g.y1) return !!W[key(Math.floor(x / CFG.tile), Math.floor(y / CFG.tile))]; } return false; };
    // (last list 12-23) on a deck's planks anywhere along its art (not only over the river): one who swam in under it is held there (mdz_swim.js)
    R.onPlanks = function (x, y) { for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i]; if (!g.deck || !g.span) continue;
        if (g.dir === "ew") { if (x >= g.span[0] && x <= g.span[1] && y >= g.deck[0] && y <= g.deck[1]) return true; }
        else if (y >= g.span[0] && y <= g.span[1] && x >= g.deck[0] && x <= g.deck[1]) return true; } return false; };
    R.at = function (x, y) { return wetTile(x, y); };
    // (Q1) t208's see-only twin: the type whose template stands at x -99017 (patch 97zzz-r79u R); -1 on an older data.js (the gap then shows land)
    function visType(r) { if (VIS_T >= 0 && r.S[VIS_T]) return r.S[VIS_T]; if (VIS_T === -2) return null;
        for (var i = 0; i < r.S.length; i++) { var t = r.S[i]; if (!t || i === T_WATER || !t.q) continue; for (var k = 0; k < t.q.length; k++) { var q = t.q[k]; if (q && q.x === VIS_MARK && typeof q.hk === "function") { VIS_T = i; return t; } } }
        VIS_T = -2; return null; }
    R.visType = function () { var r = rt(); return r ? visType(r) : null; };
    // (Q1) in a bridge gap's river water (not the banks) and off the deck's planks: a walker there is in the river (mdz_swim.js swims)
    R.offDeck = function (x, y) { if (!R.water || !R.water[key(Math.floor(x / CFG.tile), Math.floor(y / CFG.tile))]) return false;
        for (var i = 0; i < R.gaps.length; i++) { var g = R.gaps[i]; if (!g.deck) continue;
            if (g.dir === "ew") { if (x >= g.x0 && x < g.x1 && y >= g.y0 && y < g.y1) return y < g.deck[0] || y > g.deck[1]; }
            else if (x >= g.x0 && x < g.x1 && y >= g.y0 && y < g.y1) return x < g.deck[0] || x > g.deck[1]; }
        return false; };
    R.tick = tick;
    setInterval(function () { try { tick(); } catch (e) { R.err = String(e && e.message || e); } }, 250);
})();
