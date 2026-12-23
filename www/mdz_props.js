// ==== MDZProps: street lamps, traffic lights and road signs by the roads (round 79 b, 2026-12-22) ==================================================
// The user (12-22): "some street signs, place them in a appropriate locations upon generation of world" / "street traffic lights for
// intersections" / "lamp for both horizontal and vertical roads" (their pictures: tools/round79/props/make-r79props.py).
//   WHERE   the road cells of the location grid (t514 v0 kind: 12 west-east, 13 north-south, 14 crossroads), when the cell is built (v3) -
//           its arms read off the cell's ground tilemap (layer bg, 60 px tiles, tile 15 = asphalt): a road's asphalt = tile columns /
//           rows 8-9 (cell middle - 20 .. + 100), the kerbs columns / rows 7 and 10; the poles stand on the verge past the kerbs (KW .. LS).
//             * a junction (3-4 arms): a traffic light on each corner between two arms (south-west = the L-arm over the south arm, north-east
//               its mirror over the north arm, north-west / south-east the plain poles); a T's flat side one plain pole facing the stem
//             * a straight road (2 opposite arms): street lamps on the west / north kerb (most cells; always next to a town), and on the
//               driver's right-hand side before the next cell: a stop sign before a crossroads (14), children / pedestrian crossing before a
//               town (MDZNet's TPL_TOWN kinds); else now and then a no-stopping sign on the east / south kerb
//           every machine draws the same (a stream seeded from the level, the cell and its neighbours' kinds: nothing sent in MP).
//           A prop is left out where its foot is on / by river water (MDZRiver.at), or on a car, wall or collider already there.
//   WHAT    t439 (pillar: the game's own roadside pole type - NoSave, layer Buildings, family t1051 whose Big_Obstacles_transparenting moves
//           it in front of / behind the player by its foot) frames 14-22 from patch 97zzz-r79b, found by the picture's name; a t348
//           block (frame 26: solid, invisible, as the castle walls in mdz_yk.js) at each foot; a lamp's two heads light the ground at night
//           (t663 = the light tower's cone, the game's light family t1050: zombies see a lit player, as by the crossroads' tower).
//           Made when the cell is built, taken away when it is unbuilt (the location loader only removes what its own t508 rows made).
//           (r79deck) A prop whose picture would lie over a river bridge's deck is moved out past the deck's side (or left out): deckClear.
//           MDZRiver leaves every piece made here to MDZProps (MDZProps.owns).
// Tests: MDZProps.stats / .cells / .owns / .rebuild(); probes tools/test/round79-probes/r79props.cjs, r79bridgefade.cjs.
(function () {
    "use strict";
    if (window.MDZProps) return;
    var T_POLE = 439, T_BLOCK = 348, T_GLOW = 663, T_CELL = 514, ASPH = 15, BLOCK_FRAME = 26, ROADS = { 12: 1, 13: 1, 14: 1 };
    var TOWN = { 4: 1, 6: 1, 9: 1, 11: 1, 15: 1, 16: 1, 17: 1, 21: 1, 103: 1, 105: 1, 191: 1, 192: 1, 193: 1 };   // (191-193: round 79's CN towns)
    // the pictures (patch 97zzz-r79b, hot spot = the pole's foot) and each foot's block width
    var ART = { stop: "r79_sign_stop", children: "r79_sign_children", crossing: "r79_sign_crossing", nostop: "r79_sign_nostop",
        ta: "r79_tlight_a", tb: "r79_tlight_b", arm: "r79_tlight_arm", armm: "r79_tlight_arm_m", lamp: "r79_lamp" };
    var FOOT = { stop: 5, children: 5, crossing: 5, nostop: 5, ta: 8, tb: 8, arm: 8, armm: 8, lamp: 9 };
    // where the poles stand, from the cell's middle: (12-22, the user: "its a little close to the road, add a little gap") lamps and signs on the
    // verge 15 px past the kerb (the kerb tiles = - 80 .. - 20 and + 100 .. + 160), traffic lights 5 px past it (the L-arm still over the road)
    var KW = -95, KE = 175, KN = -95, KS = 175, LW = -85, LE = 165, LN = -85, LS = 165;
    var CFG = { tick: 700, lampOdds: 0.7, noStopOdds: 0.22, glowScale: 1.5, glowOp: 0.85, heads: [[-28.5, -102], [28.5, -102]], maxLights: 4,
        /*r79deck*/ deckGap: 3, litKeep: 0.64 };
    var P = window.MDZProps = { CFG: CFG, cells: {}, frames: null, stats: { made: 0, gone: 0, skipped: 0, cells: 0, glow: 0, deckMoved: 0, deckSkip: 0, deckRedo: 0, litSwaps: 0 }, err: null, own: {} };
    // (r79deck) every piece made here by its UID (pole, foot block, lamp glows): MDZProps.owns(o) - net/mdz_river.js leaves them to MDZProps. By UID, not by
    // the __mdzProp flag alone: the runtime recycles a destroyed instance's object (a game pole made from it later would still carry the flag)
    P.owns = function (o) { return !!(o && P.own[o.uid] === o); };
    function own(o) { if (o) P.own[o.uid] = o; }
    var RT = null;
    function rt() { if (RT) return RT; try { var f = window.cr_getC2Runtime; RT = f ? f() || null : null; } catch (e) { RT = null; } return RT; }
    function gl(r, n) { var a = r.tD || []; for (var i = 0; i < a.length; i++) if (a[i] && a[i].name === n) return a[i].data; return undefined; }
    function layer(r, name) { var L = r.wa && r.wa.ua || []; for (var i = 0; i < L.length; i++) if (L[i] && L[i].name === name) return L[i]; return null; }
    function hash(s) { var h = 2166136261 >>> 0; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
    function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function acts() { return typeof window.MDZ_SPRITE_ACTS === "function" ? window.MDZ_SPRITE_ACTS() : null; }
    function alive(r, h) { return !!(h && h.o && r.tj(h.uid) === h.o); }

    // ---- the frames, by picture name (from any t439's animation) ----
    function frames(r, o) {
        if (P.frames) return P.frames; var fr = o && o.ab && o.ab.frames; if (!fr) return null; var out = {}, n = 0;
        for (var k in ART) for (var i = 0; i < fr.length; i++) { var im = String(fr[i] && fr[i].Ni || ""); if (im.indexOf(ART[k] + ".png") >= 0) { out[k] = i; n++; break; } }
        if (n !== Object.keys(ART).length) { P.err = "frames: found " + n + " of " + Object.keys(ART).length; return null; }
        // (r79deck) each picture's size and hot spot (the pole's foot): its box before it is made (deckClear)
        var fb = {}; for (var k2 in out) { var f = fr[out[k2]]; if (f && f.width > 0 && f.height > 0) fb[k2] = { w: f.width, h: f.height, hx: isFinite(f.Mc) ? f.Mc : 0.5, hy: isFinite(f.Nc) ? f.Nc : 1 }; }
        P.fbox = fb;
        return (P.frames = out);
    }
    // ---- (r79deck) off the river bridges' decks ----
    // The user (12-23): "the road side light poles still flickers here when im near the bridge". A road cell with a river bridge (net/mdz_river.js lays
    // the deck art t977 over the road: 225 x 802 / 802 x 210, longer and wider than the asphalt) put its lamps on the verge 15 px past the kerb - the
    // lamp's 80 px picture reached 27 px over the deck. MDZRiver's clean took every tree / bush / pole over a deck off the Buildings_bg layer - this
    // pole too - and this tick found the cell short of a pole and laid the whole cell again: a remove / re-add loop, the lamps and their light on
    // and off every 0.7-1.4 s. Now the river leaves MDZProps' pieces alone (MDZProps.owns) and they are kept off the decks here: a prop whose picture
    // would overlap a deck's box is moved out past the deck's side, across the road (a north-south deck: west / east; a west-east one: north /
    // south) CFG.deckGap px clear of it; still on a deck after that one move - left out. When the decks change (a river built after the cell's props:
    // MDZRiver.deckKey), a built cell is looked at again once: a piece now on a deck or in the river -> the cell laid again on the next tick.
    var DEF_BOX = { lamp: [80, 112], stop: [21, 76], nostop: [21, 76], children: [18, 72], crossing: [18, 72], ta: [10, 107], tb: [10, 96], arm: [152, 149], armm: [152, 149] };   // (the art's sizes; the arms twice as wide: their foot is at one end)
    function boxOf(kind, x, y) { var f = P.fbox && P.fbox[kind], d = DEF_BOX[kind] || [40, 100], w = f ? f.w : d[0], h = f ? f.h : d[1], hx = f ? f.hx : 0.5, hy = f ? f.hy : 1;
        return [x - w * hx, y - h * hy, x + w * (1 - hx), y + h * (1 - hy)]; }
    function deckBoxes() { try { return window.MDZRiver && typeof MDZRiver.deckBoxes === "function" ? MDZRiver.deckBoxes() : []; } catch (e) { return []; } }
    function deckKey() { try { return window.MDZRiver && typeof MDZRiver.deckKey === "function" ? MDZRiver.deckKey() : ""; } catch (e) { return ""; } }
    function deckHit(b, D) { for (var i = 0; i < D.length; i++) { var d = D[i]; if (Math.min(b[2], d[2]) - Math.max(b[0], d[0]) > 0 && Math.min(b[3], d[3]) - Math.max(b[1], d[1]) > 0) return d; } return null; }
    // the place for a prop: as planned, moved off a deck, or null (left out)
    function deckClear(kind, x, y, D) {
        if (!D.length) return [x, y]; var b = boxOf(kind, x, y), d = deckHit(b, D); if (!d) return [x, y];
        var gap = CFG.deckGap, nx = x, ny = y;
        if (d[3] - d[1] > d[2] - d[0]) { if (x < (d[0] + d[2]) / 2) nx = x - (b[2] - d[0]) - gap; else nx = x + (d[2] - b[0]) + gap; }   // a north-south deck: along x
        else { if (y < (d[1] + d[3]) / 2) ny = y - (b[3] - d[1]) - gap; else ny = y + (d[3] - b[1]) + gap; }                          // a west-east deck: along y
        if (deckHit(boxOf(kind, nx, ny), D)) { P.stats.deckSkip++; return null; }
        P.stats.deckMoved++; return [Math.round(nx), Math.round(ny)];
    }
    function onDeckNow(h, D) { var o = h && h.o; return !!(o && D.length && deckHit(boxOf(h.k, o.x, o.y), D)); }
    // ---- the cell's arms off its ground tilemap ----
    function groundOf(r, cx, cy) {
        var L = layer(r, "bg"); if (!L) return null; var best = null;
        for (var ti = 0; ti < r.S.length && !best; ti++) { var t = r.S[ti]; if (!t || !t.q || !t.q.length) continue; var o0 = t.q[0]; if (!o0 || typeof o0.Co !== "function") continue;
            for (var i = 0; i < t.q.length; i++) { var m = t.q[i]; if (!m || m.C !== L || !(m.jc >= 59 && m.jc <= 61) || Math.abs(m.x - (cx - 500)) > 3 || Math.abs(m.y - (cy - 500)) > 3) continue;
                try { if (m.Co(8, 8) === ASPH || m.Co(9, 9) === ASPH) { best = m; break; } } catch (e) { } } }
        return best;
    }
    function armsOf(m) { var a = function (x1, y1, x2, y2) { try { return m.Co(x1, y1) === ASPH || m.Co(x2, y2) === ASPH; } catch (e) { return false; } };
        return { N: a(8, 0, 9, 0), S: a(8, 16, 9, 16), W: a(0, 8, 0, 9), E: a(16, 8, 16, 9) }; }
    // ---- what stands in a cell ----
    function planCell(r, e, G, arms) {
        var rand = rng(hash((gl(r, "CurrentLevel") || 0) + "|" + e.c + "," + e.w + "|" + e.k + "|" + [G(e.c, e.w - 1), G(e.c, e.w + 1), G(e.c - 1, e.w), G(e.c + 1, e.w)].join(",")));
        var out = [], put = function (k, dx, dy) { out.push([k, e.x + dx, e.y + dy]); };
        var n = (arms.N ? 1 : 0) + (arms.S ? 1 : 0) + (arms.W ? 1 : 0) + (arms.E ? 1 : 0);
        if (n >= 3) {
            if (arms.N && arms.W) put("ta", LW, LN); if (arms.N && arms.E) put("armm", LE, LN); if (arms.S && arms.W) put("arm", LW, LS); if (arms.S && arms.E) put("tb", LE, LS);
            if (n === 3) { if (!arms.W) put("ta", LW, 40); else if (!arms.E) put("tb", LE, 40); else if (!arms.N) put("ta", 40, LN); else put("tb", 40, LS); }
            return out;
        }
        var ns = arms.N && arms.S && !arms.W && !arms.E, ew = arms.W && arms.E && !arms.N && !arms.S; if (!ns && !ew) return out;
        var town = function (k) { return !!TOWN[k]; }, signs = 0;
        var ends = ns ? [["N", G(e.c, e.w - 1)], ["S", G(e.c, e.w + 1)]] : [["W", G(e.c - 1, e.w)], ["E", G(e.c + 1, e.w)]];
        if (ends.some(function (x) { return town(x[1]); }) || rand() < CFG.lampOdds) { if (ns) { put("lamp", KW, -300); put("lamp", KW, 220); } else { put("lamp", -300, KN); put("lamp", 220, KN); } }
        ends.forEach(function (x) { var d = x[0], k = x[1], what = k === 14 ? "stop" : town(k) ? (rand() < 0.5 ? "children" : "crossing") : null; if (!what) return; signs++;
            if (d === "S") put(what, KW, 420); else if (d === "N") put(what, KE, -420); else if (d === "E") put(what, 420, KS); else put(what, -420, KN); });
        if (!signs && rand() < CFG.noStopOdds) { if (ns) put("nostop", KE, -100); else put("nostop", -100, KS); }
        return out;
    }
    // something already standing at a foot (a car, a wall / collider block, a building's wall)
    var BUSY = [345, 348, 1041, 1048];
    function busy(r, x, y) {
        for (var b = 0; b < BUSY.length; b++) { var t = r.S[BUSY[b]]; if (!t || !t.q) continue;
            for (var i = 0; i < t.q.length; i++) { var o = t.q[i]; if (!o || o.__mdzProp || Math.abs(o.x - x) > 400 || Math.abs(o.y - y) > 400) continue; try { o.la(); } catch (e) { } var k = o.ka;
                if (k && x > k.left - 8 && x < k.right + 8 && y > k.top - 6 && y < k.bottom + 6) return true; } }
        return false;
    }
    function wet(x, y) { try { return !!(window.MDZRiver && MDZRiver.at && MDZRiver.at(x, y)); } catch (e) { return false; } }
    // ---- make / take away ----
    function makeOne(r, kind, x, y) {
        var T = r.S[T_POLE], Lb = layer(r, "Buildings_bg") || layer(r, "Buildings"); if (!T || !Lb) return null;
        var o; try { o = r.Yn(T, Lb, x, y); } catch (e) { P.err = "pole: " + e; return null; } if (!o) return null;
        var F = frames(r, o); if (!F) { try { r.$e(o); } catch (e) { } return null; }
        var SA = acts(); try { SA.QB.call(o, F[kind]); } catch (e) { }
        var fr = o.mc, im = fr && fr.N; if (fr && fr.width) { o.width = fr.width; o.height = fr.height; } else if (im && im.width) { o.width = im.width; o.height = im.height; }
        o.x = x; o.y = y; o.u = 0; o.__mdzProp = 1; if (o.P) o.P(); own(o);   /*r79deck*/
        var h = { k: kind, o: o, uid: o.uid, kids: [] };
        // the foot's block (solid, invisible)
        var BT = r.S[T_BLOCK], Lz = layer(r, "zed_resp"), w = FOOT[kind] || 6;
        if (BT && Lz) { var b = null; try { b = r.Yn(BT, Lz, x, y); } catch (e) { } if (b) { try { SA.QB.call(b, BLOCK_FRAME); } catch (e) { }
            b.width = w; b.height = 6; var bf = b.mc, hx = bf && isFinite(bf.Mc) ? bf.Mc : 0, hy = bf && isFinite(bf.Nc) ? bf.Nc : 0;
            b.x = x - w / 2 + w * hx; b.y = y - 4 + 6 * hy; b.visible = false; b.__mdzProp = 1; if (b.cc) b.cc[0] = 0; if (b.P) b.P(); own(b); h.kids.push({ o: b, uid: b.uid }); } }
        // a lamp's light at night
        var GT = r.S[T_GLOW], Ln = layer(r, "night");
        if (kind === "lamp" && GT && Ln) CFG.heads.forEach(function (hd, i) { var g = null; try { g = r.Yn(GT, Ln, x + hd[0], y + hd[1]); } catch (e) { } if (!g) return;
            try { SA.QB.call(g, 0); } catch (e) { } var gf = g.mc; if (gf && gf.width) { g.width = gf.width * CFG.glowScale; g.height = gf.height * CFG.glowScale; } else { g.width *= CFG.glowScale; g.height *= CFG.glowScale; }
            if (i === 0 && g.width > 0) g.width = -g.width;   // the west head's cone leans west
            g.opacity = CFG.glowOp;   // (round 79 Q27 "the lights on these road light poles are very small") the template's 0.5 left a faint, narrow pool: 1.5x the light tower's cone at 0.85
            g.x = x + hd[0]; g.y = y + hd[1]; if (g.cc) g.cc[0] = o.uid; g.__mdzProp = 1; if (g.P) g.P(); own(g); h.kids.push({ o: g, uid: g.uid }); P.stats.glow++; });
        P.stats.made++; return h;
    }
    // (round 79 Q27) the lamps light the night through mdz_lighting.js (its gatherLights hook, as the oil rigs' floodlights): a warm "lamp"
    // light (r 200) under each pole's heads - the night layer's cone t663 alone only greys the darkness, the light also lifts the out-of-sight dark
    // (12-23, the players: "fps drops during night near street lights") at most CFG.maxLights lamps, the nearest the view's middle: a road
    // has a pair every 520 px and each lamp light took one of mdz_lighting's 8 / 12 light slots, its light shadows and its puddle reflection;
    // a pole whose object C2 recycled (destroyed by the game, uid changed) is no lamp any more. P.stats.lit = how many this frame
    P.lightsIn = function (vl, vt, w, hh) { var out = [], cx = vl + w / 2, cy = vt + hh / 2; for (var key in P.cells) { var C = P.cells[key]; if (!C || !C.list) continue;
        for (var i = 0; i < C.list.length; i++) { var h = C.list[i], o = h && h.o; if (!o || h.k !== "lamp" || o.uid !== h.uid) continue; var x = o.x, y = o.y - 20;
            if (x < vl - 260 || x > vl + w + 260 || y < vt - 260 || y > vt + hh + 260) continue; out.push({ x: x, y: y, kind: "lamp", a: 1, d: (x - cx) * (x - cx) + (y - cy) * (y - cy), u: o.uid }); } }
        // (r79deck) the lamps lit last time keep their slot unless another is clearly nearer (0.8 x the distance): at the CFG.maxLights edge two lamps
        // about as near as each other (a road's pairs) took the last slot in turn as the view's middle moved by a pixel - one light on, the other off
        if (out.length > CFG.maxLights) { out.forEach(function (L) { if (LIT[L.u]) L.d *= CFG.litKeep; }); out.sort(function (a, b) { return a.d - b.d; }); out.length = CFG.maxLights; }
        var nl = {}, ch = out.length !== LITN; out.forEach(function (L) { nl[L.u] = 1; if (!LIT[L.u]) ch = true; }); if (ch) P.stats.litSwaps++; LIT = nl; LITN = out.length;
        P.stats.lit = out.length; return out; };
    var LIT = {}, LITN = 0;
    function dropCell(r, key) { var C = P.cells[key]; if (!C) return; C.list.forEach(function (h) { [h].concat(h.kids).forEach(function (q) { if (q && P.own[q.uid] === q.o) delete P.own[q.uid]; if (alive(r, q)) { q.o.__mdzProp = 0; try { r.$e(q.o); } catch (e) { } } }); P.stats.gone++; }); delete P.cells[key]; }   // (r79deck: P.own, the flag off)
    function dropAll(r) { Object.keys(P.cells).forEach(function (k) { if (r) dropCell(r, k); }); P.cells = {}; P.seen = {}; P.own = {}; }
    // ---- the tick ----
    var lastT = 0, mapKey = "";
    function tick() {
        var r = rt(); if (!r || !r.wa) return;
        if (r.wa.name !== "Map") { if (Object.keys(P.cells).length) { P.cells = {}; P.own = {}; } mapKey = ""; return; }
        /*r79gate*/ var now = Date.now(); if (now - lastT < (gateHold() ? 250 : CFG.tick)) return; lastT = now; P.tickAt = now; var pend = 0, me = viewPt(r);
        var CT = r.S[T_CELL]; if (!CT || !CT.q || CT.q.length < 9) { P.pendingNear = 0; return; }
        var lvl = String(gl(r, "CurrentLevel")), m = {}, list = [];
        for (var i = 0; i < CT.q.length; i++) { var q = CT.q[i], v = q && q.cc; if (!v) continue; var e = { k: Number(v[0]), c: Number(v[1]), w: Number(v[2]), x: q.x, y: q.y, built: !!v[3] }; m[e.c + "," + e.w] = e.k; if (ROADS[e.k]) list.push(e); }
        var mk = lvl + "|" + CT.q.length; if (mk !== mapKey) { dropAll(r); mapKey = mk; }
        var G = function (c, w) { var k = m[c + "," + w]; return k === undefined ? -1 : k; };
        var want = {}, D = deckBoxes(), dk = deckKey();   /*r79deck*/
        list.forEach(function (e) {
            var key = lvl + "|" + e.c + "," + e.w + "|" + e.k; if (!e.built) return; want[key] = 1;
            var C = P.cells[key];
            if (C && C.list.every(function (h) { return alive(r, h); })) {
                // (r79deck) the decks changed since this cell was laid: a piece now on a deck or in the river -> laid again on the NEXT tick (not in the same
                // go as the destroy: the runtime gives a destroyed object to the next one made and drops it at its tick's end - see mdz_river.js tick)
                if (C.dk === dk) return; if (!C.list.some(function (h) { return onDeckNow(h, D) || wet(h.o.x, h.o.y); })) { C.dk = dk; return; }
                dropCell(r, key); P.stats.deckRedo++; return; }
            if (C) dropCell(r, key);
            var gm = groundOf(r, e.x, e.y); if (!gm) { if (!P.seen[key]) P.seen[key] = now; if (me && Math.abs(e.x - me[0]) < CFG.readyR && Math.abs(e.y - me[1]) < CFG.readyR && now - P.seen[key] < 4000) pend++; return; }   // not drawn yet: next tick
            var plan = planCell(r, e, G, armsOf(gm)), made = [];
            plan.forEach(function (p) { var at = deckClear(p[0], p[1], p[2], D); if (!at) return;   /*r79deck*/
                if (wet(at[0], at[1]) || busy(r, at[0], at[1])) { P.stats.skipped++; return; } var h = makeOne(r, p[0], at[0], at[1]); if (h) made.push(h); });
            P.cells[key] = { list: made, kind: e.k, plan: plan.length, dk: dk };
        });
        P.pendingNear = pend;
        Object.keys(P.cells).forEach(function (k) { if (!want[k]) dropCell(r, k); });
        P.stats.cells = Object.keys(P.cells).length;
    }
    P.rebuild = function () { var r = rt(); if (r) dropAll(r); lastT = 0; tick(); };
    P.tick = tick;
    // (round 79 12-23, the user: "... traffic signs and road signs and road light poles should spawn during map generation/map loading. not after") the load gate
    // (net/mdz_stream.js MDZStream.gate) keeps the game's loading cover up until P.ready(): every road cell the game has built within CFG.readyR px of the survivor
    // has its poles (a built cell whose ground is not drawn yet counts for 4 s at most); while it holds the tick looks every 250 ms instead of CFG.tick
    P.seen = {}; P.pendingNear = 0; CFG.readyR = CFG.readyR || 1700;
    function gateHold() { var G = window.MDZStream && window.MDZStream.gate; return !!(G && G.hold); }
    function viewPt(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) { var o = q[i]; if (o && !o.__mdzRemoteVisual && !o.__mdzHurtbox && isFinite(o.x)) return [o.x, o.y]; }
        var c = r.S[225] && r.S[225].q && r.S[225].q[0]; return c ? [c.x, c.y] : null; }
    P.ready = function () { var r = rt(); if (!r || !r.wa || r.wa.name !== "Map") return true; var ok = !!P.tickAt && Date.now() - P.tickAt < 2000 && !P.pendingNear;
        P.readyWhy = ok ? "" : "props: " + (P.pendingNear || 0) + " road cells near"; return ok; };
    setInterval(function () { try { tick(); } catch (e) { P.err = String(e && e.stack || e).slice(0, 300); } }, 250);
})();
