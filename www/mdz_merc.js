// mdz_merc.js - the Oil Rig Mercenaries and their boss Killa (round 76, 3.0.0-mp28b2, 2026-12-18).
//   The user: "guarded by bandits. namely a new type of bandits. similarly to the npc camp bots ... with AKM (unique with full attachments when the bot is
//   killed, attachments should be random), and a sniper variant with sv98 (only 1 should spawn a sniper variant) ... a boss called Killa ... uses a PKM ...
//   (only 1 should also spawn), this boss ex military bandit moves slow. and is accompanied with 2-4 guards ... for west coast oil rig. its the same but
//   fewer ... they have routines, patrolling each parts of oil rig. and for the boss, he walks around with 2-4 guards at all times and moves out or alerts
//   and shoots once they detected a player. when they are killed they should spawn a few medical items, food. but their gear should be either ruined or 5% left"
// Docs: docs/native-mp/ROUND76.md, docs/mod-features/npcs/OILRIG-MERCENARIES.md. The game's side: tools/patch/97zzz-merc.cjs (merc_dress, merc_die, merc_go,
// the SV-98 / PKM bursts, $merc_state).
//   A BOT     the UN squad's type t2075 (its rules: bullets, hits, cars, fire, the burst on its Timer, sessions). v4 / v36 life, v9 rounds, v14 the burst,
//             v22 who hit it (-1 nobody, 0 this machine's survivor, else a remote survivor's shadow t1466), v23 the role (10 patrol, 11 sniper, 12 Killa,
//             13 Killa's guard; mdz_un.js leaves v23 >= 10 alone), v24 the rig (1 west, 2 east), v28 shooting, v30 / v31 where it shoots
//   MOVING    the rigs' decks lie over the sea's Solid tilemap: the bot's own Run behaviour stops there. The brain walks them itself (a grid of the rig's
//             walk areas, 12 px, paths on it); merc_go gives the picture (Run's angle and speed with Run off)
//   WHO THINKS single player / the host; the clients see the game's copies (ReplicateTypeAs) and their hits reach the host (kind 8, un_agro)
//   SAVING    the bots are the game's instances (taken up again by v23 / v24); $merc_state = the rigs cleared on this island
(function () {
    "use strict";
    var TYPE = "t2075", ZED = [256, 279, 400, 715, 719, 720, 850, 935], COMP = [529, 1548, 1554, 1560, 1566], WHICH = { 1: "west", 2: "east" }, CODE = { west: 1, east: 2 };
    var M = window.MDZMerc = { version: 1, err: null, log: [], rigs: {}, made: 0, kills: 0, cleared: 0, off: false, test: {}, wave: null, waves: 0 };
    var CFG = M.cfg = {
        near: 2300, keep: 3200,                                          // a rig is manned while a survivor is this close to it; they act while one is within keep
        sight: 430, sniperSight: 660, reach: 340, killaReach: 380, sniperReach: 620,
        // (round 79, the user: "when we are in the ocean swimming under the oil rig. we should have less chance or visibility from the mercenaries as
        // we are under them") a survivor in the water inside the rig's footprint: seen at underSee x the sight (deck guards), never from a roof /
        // raised floor (the deck is between them)
        underSee: 0.35,
        walk: 50, run: 96, killaWalk: 30, killaRun: 54, rest: [2.5, 6.5], forget: 14000, alarm: 1100, reload: { 42: 2600, 47: 3200, 48: 5200 },
        crew: { east: { patrol: 6, escort: [3, 4], roof: { quarters_roof: 2, drill: 2 } }, west: { patrol: 3, escort: [2, 3], roof: { quarters_roof: 1, drill: 1 } } },   // (round 78 A11: more, some on the roofs)
        roofSight: 520, roofReach: 420,
        mags: { 42: 30, 47: 10, 48: 100 }, cell: 12,
        // (round 78 C8) the West rig: two snipers; now and then a survivor (neutral: fights back when hurt) and a pair of bandits
        snipers: { east: 1, west: 2 }, strayP: 0.3, banditP: 0.25,
        // (round 78 C10) the Black / Green dropbox's waves: a heli lands a squad (its pilot gets out and fights: the heli is left behind),
        // 20 s after the last of a wave is down a heli ropes the next one down, until the dropbox opens
        wave: { ferry: [3, 4], rope: 4, pause: 20000, ropeGap: 1100, slide: 900, near: 2600, spread: 1100, apart: 380 },   // (Q6: spread / apart - dropSpot)
        toss: { gap: [16, 28], min: 125, max: 340, poxP: 0.15 }   // (round 78 F5) smoke mostly, P-OX 15 %; seconds between two throws on a rig
    };
    var ROLE = { patrol: 10, sniper: 11, killa: 12, escort: 13, stray: 14, bandit: 15, wave: 16 }, KIND = { east: { guard: 1, sniper: 2, killa: 3, swat: 1 }, west: { guard: 4, sniper: 5, killa: 3, swat: 1 }, stray: 6, bandit: 7 };
    function ours(ro) { return ro >= 10 && ro <= 16; }   // (v23 10 - 16: this file's bots; mdz_un.js leaves every v23 >= 10 alone)
    var WORDS = M.words = ["Oil rig cleared", "Killa is down", "Mercenaries inbound!", "Mercenaries roping down!"];

    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }   // (round 77) kept: the anti-cheat's guard getters cost a stack each call
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    var GC = { r: null, n: 0, m: {} };
    function gv(r, n) { if (GC.r !== r || GC.n !== r.tD.length) { GC.r = r; GC.n = r.tD.length; GC.m = {}; } var v = GC.m[n]; if (!v) { v = r.tD.find(function (q) { return q && q.name === n; }); if (v) GC.m[n] = v; } return v; }
    function num(r, n) { var v = gv(r, n); return v ? Number(v.data) || 0 : 0; }
    function call(n, a) { try { return window.c2_callFunction(n, a || []); } catch (e) { M.err = n + ": " + e; } }
    function tr(s) { var r = rt(), g = r && gv(r, "Language"); return typeof mdzTr === "function" ? mdzTr(String(g && g.data || "EN").toUpperCase(), s) : s; }
    function plug() { return window.MDZNet && window.MDZNet.inst || null; }
    function role() { var n = plug(); return n && n.connected ? (n.role === "host" ? "host" : "client") : "off"; }
    function local(o) { return o && !o.__mdzRemoteVisual && !o.__mdzHurtbox; }
    function me(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (local(q[i])) return q[i]; return null; }
    function type(r) { if (M.T && M.Tr === r) return M.T; M.Tr = r; M.T = r.S.find(function (t) { return t && t.name === TYPE; }) || null; return M.T; }
    // (its own random: the game's Math.random can be a seeded stream for a while after a world is built)
    function rnd() { try { var u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 4294967296; } catch (e) { return Math.random(); } }
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }
    function span(a) { return (a[0] + rnd() * (a[1] - a[0])) * 1000; }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    function note(s) { M.log.push(s); if (M.log.length > 80) M.log.shift(); }
    function people(r) {
        var out = [], p = me(r), n = plug(); if (p && num(r, "mp_dead") !== 1) out.push({ id: "me", x: p.x, y: p.y });
        if (n && n.connected && n.role === "host") for (var id in n.peerPos || {}) { var q = n.peerPos[id]; if (q && isFinite(q.x) && !q.dead && !q.h) out.push({ id: id, x: q.x, y: q.y }); }
        return out;
    }

    // ---- the rig's walk grid: cells of the walk areas (not the sea's landings, the stairs, the ladders, the blocks); a plane per raised area
    function inPoly(P, x, y) { var c = false; for (var i = 0, j = P.length - 1; i < P.length; j = i++) { var a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    function areaAt(g, x, y) {
        for (var i = 0; i < g.stairs.length; i++) if (inPoly(g.stairs[i].poly, x, y)) return null;
        for (i = 0; i < g.ladders.length; i++) { var l = g.ladders[i].lane; if (x >= l[0] - 4 && x <= l[2] + 4 && y >= l[1] - 4 && y <= l[3] + 4) return null; }
        var best = null; for (var k in g.areas) { var a = g.areas[k]; if (a.sea) continue; var on = false; for (i = 0; i < a.polys.length && !on; i++) on = inPoly(a.polys[i], x, y); if (!on) continue;
            for (i = 0; i < a.blocks.length; i++) { var bk = a.blocks[i]; if (bk.seal && !(window.MDZOilRig && MDZOilRig.sealed && MDZOilRig.sealed(bk.which, bk.seal))) continue; if (inPoly(bk, x, y)) { on = false; break; } } if (on && (!best || a.raised && !best.raised)) best = a; }
        return best;
    }
    // (12-21 P5: "they phase through the buildings aswell") the game buildings standing on a rig (barracks, officers, control room, tents, hesco,
    // sandbags, the doorway plugs) are Solid only to the game: the deck grid knew the rig's own blocks alone. The Solid instances in the rig's box
    // (r.Ft = the Solid behaviour, r.Ft.Us its object types; o.Z.solidEnabled = the instance is solid now - the runtime's testOverlapSolid r.Dd(inst) reads the same;
    // o.la() + o.Ab(x, y) = the game's point-in-collision test) shut the cells they cover. Not r.Tt(type): that is the "no save" behaviour test
    function solidsOf(g) { var r = rt(), b = g.box, out = [], U = r && r.Ft && r.Ft.Us; if (!U || !U.length) return out;
        for (var t = 0; t < U.length; t++) { var T = U[t]; if (!T || !T.q || !T.q.length || T.R || /^t(193|2075|1067)$/.test(T.name)) continue;
            for (var i = 0; i < T.q.length; i++) { var o = T.q[i], ln = o.C && o.C.name || ""; if (!o.Z || !o.Z.solidEnabled || /^Survivors|^s_|^S_/.test(ln) || o.__vault) continue;
                if (o.x < b[0] - 200 || o.x > b[2] + 200 || o.y < b[1] - 200 || o.y > b[3] + 200 || typeof o.Ab !== "function") continue; try { o.la(); } catch (e) { } out.push(o); } }
        return out; }
    function inSolid(S, x, y) { for (var i = 0; i < S.length; i++) { var o = S[i], k = o.ka; if (k && (x < k.left || x > k.right || y < k.top || y > k.bottom)) continue; try { if (o.Ab(x, y)) return true; } catch (e) { } } return false; }
    function sealKey(g) { var O = window.MDZOilRig, k = ""; for (var id in g.areas) (g.areas[id].blocks || []).forEach(function (b) { if (b.seal) k += b.seal + (O && O.sealed && O.sealed(b.which, b.seal) ? 1 : 0); }); return k; }
    function gridOf(g) {
        // built again once when the buildings came after the grid (they are made with the rig's region)
        // (12-21 Q3) a sealed doorway (the East quarters until the Red card) opened: the grid again - the mercs may walk in
        var sk = sealKey(g); if (g.__merc && g.__merc.seal !== sk) g.__merc = null;
        if (g.__merc && (g.__merc.sol || Date.now() - g.__merc.t < 3000)) return g.__merc; var S0 = solidsOf(g); if (g.__merc) { g.__merc.t = Date.now(); if (!S0.length) return g.__merc; }
        var C = CFG.cell, b = g.box, W = Math.ceil((b[2] - b[0]) / C), H = Math.ceil((b[3] - b[1]) / C), cell = new Array(W * H), cnt = {}, shut = 0;
        for (var j = 0; j < H; j++) for (var i = 0; i < W; i++) { var x = b[0] + i * C + C / 2, y = b[1] + j * C + C / 2, a = areaAt(g, x, y);
            // a cell counts when its corners are on the same plane too (no feet over the edge)
            // (12-21 P5: "they phase through the buildings" - an 8 px wall slipped between the corner samples) 3 x 3 samples, 4 px apart (a 20 px doorway keeps a cell)
            if (a) { var h = C / 2 - 2, ok = [[-h, -h], [0, -h], [h, -h], [-h, 0], [h, 0], [-h, h], [0, h], [h, h]].every(function (d) { var q = areaAt(g, x + d[0], y + d[1]); return q && plane(q) === plane(a); }); if (!ok) a = null; }
            // the game buildings stand on the main deck only (the raised roofs are this rig's own)
            if (a && !a.raised && S0.length && [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h], [0, -h], [0, h], [-h, 0], [h, 0]].some(function (d) { return inSolid(S0, x + d[0], y + d[1]); })) { a = null; shut++; }
            cell[j * W + i] = a ? plane(a) : null; if (a) cnt[a.id] = (cnt[a.id] || 0) + 1; }
        var G = g.__merc = { x0: b[0], y0: b[1], W: W, H: H, C: C, cell: cell, count: cnt, sol: S0.length, shut: shut, t: Date.now(), seal: sealKey(g) };
        // the largest connected part of the deck plane (bits cut off by props are left out)
        var seen = new Uint8Array(W * H), best = null; for (var s = 0; s < cell.length; s++) { if (cell[s] !== "deck" || seen[s]) continue; var part = [s]; seen[s] = 1; for (var q = 0; q < part.length; q++) nb(G, part[q]).forEach(function (t) { if (!seen[t] && cell[t] === "deck") { seen[t] = 1; part.push(t); } }); if (!best || part.length > best.length) best = part; }
        G.main = {}; (best || []).forEach(function (s) { G.main[s] = 1; }); return G;
    }
    function plane(a) { return a.raised ? "up:" + a.id : "deck"; }
    function nb(G, s) { var i = s % G.W, j = (s - i) / G.W, o = []; for (var dj = -1; dj <= 1; dj++) for (var di = -1; di <= 1; di++) { if (!di && !dj) continue; var a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= G.W || b >= G.H) continue; var t = b * G.W + a; if (G.cell[t] === null) continue;
            if (di && dj && (G.cell[j * G.W + a] === null || G.cell[b * G.W + i] === null)) continue; o.push(t); } return o; }
    function cellOf(G, x, y) { var i = Math.floor((x - G.x0) / G.C), j = Math.floor((y - G.y0) / G.C); return i < 0 || j < 0 || i >= G.W || j >= G.H ? -1 : j * G.W + i; }
    function mid(G, s) { var i = s % G.W, j = (s - i) / G.W; return { x: G.x0 + i * G.C + G.C / 2, y: G.y0 + j * G.C + G.C / 2 }; }
    function near(G, x, y, pl) { var s = cellOf(G, x, y); if (s >= 0 && G.cell[s] === pl && (pl !== "deck" || G.main[s])) return s; var b = -1, bd = 1e9;
        for (var k = 0; k < G.cell.length; k++) { if (G.cell[k] !== pl || pl === "deck" && !G.main[k]) continue; var m = mid(G, k), d = Math.abs(m.x - x) + Math.abs(m.y - y); if (d < bd) { bd = d; b = k; } } return b; }
    // A* on the grid (8 ways): the cells' middles, the start left out
    function path(G, a, b) {
        if (a < 0 || b < 0 || G.cell[a] !== G.cell[b]) return null; if (a === b) return [];
        var open = [a], gs = {}, came = {}, fs = {}, done = {}, h = function (s) { var p = mid(G, s), q = mid(G, b); return Math.hypot(p.x - q.x, p.y - q.y); }; gs[a] = 0; fs[a] = h(a); var n = 0;
        while (open.length && n++ < 9000) { var bi = 0; for (var i = 1; i < open.length; i++) if (fs[open[i]] < fs[open[bi]]) bi = i; var c = open.splice(bi, 1)[0]; if (c === b) break; done[c] = 1;
            nb(G, c).forEach(function (t) { if (done[t]) return; var p = mid(G, c), q = mid(G, t), g2 = gs[c] + Math.hypot(p.x - q.x, p.y - q.y); if (gs[t] === undefined || g2 < gs[t]) { if (gs[t] === undefined) open.push(t); gs[t] = g2; fs[t] = g2 + h(t); came[t] = c; } }); }
        if (came[b] === undefined) return null; var out = [], s = b; while (s !== a) { out.push(mid(G, s)); s = came[s]; } out.reverse();
        // straight runs: only the turns kept
        var o2 = []; for (i = 0; i < out.length; i++) { var pr = i ? out[i - 1] : mid(G, a), nx = out[i + 1]; if (!nx || Math.sign(out[i].x - pr.x) !== Math.sign(nx.x - out[i].x) || Math.sign(out[i].y - pr.y) !== Math.sign(nx.y - out[i].y)) o2.push(out[i]); } return o2;
    }
    function spots(g, G, pl, n) { var L = []; for (var k = 0; k < G.cell.length; k++) if (G.cell[k] === pl && (pl !== "deck" || G.main[k])) L.push(k); var out = []; for (var i = 0; i < n && L.length; i++) out.push(mid(G, L[Math.floor(rnd() * L.length)])); return out; }
    // a deck area's points (for the patrols' rounds: each walks its own part of the rig)
    function insidePts(g, G) { if (G.inside) return G.inside; var out = [], S = solidsOf(g).map(function (o) { var k = o.ka; return k ? [k.left + 8, k.top + 8, k.right - 8, k.bottom - 8] : null; }).filter(Boolean);
        for (var k = 0; k < G.cell.length; k++) { if (G.cell[k] !== "deck" || !G.main[k]) continue; var m = mid(G, k);
            if ((g.roofs || []).some(function (b) { return b.heat && m.x > b.heat[0] + 6 && m.x < b.heat[2] - 6 && m.y > b.heat[1] + 6 && m.y < b.heat[3] - 6; }) || S.some(function (b) { return m.x > b[0] && m.x < b[2] && m.y > b[1] && m.y < b[3]; })) out.push(m); }
        return (G.inside = out); }
    // (a test hook: is x, y in one of the rig's rooms - the same test as insidePts, without the deck-cell part)
    M.isIn = function (which, x, y) { var O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); if (!g) return false;
        return (g.roofs || []).some(function (b) { return b.heat && x > b.heat[0] && x < b.heat[2] && y > b.heat[1] && y < b.heat[3]; }) || solidsOf(g).some(function (o) { var k = o.ka; return k && x > k.left + 8 && x < k.right - 8 && y > k.top + 8 && y < k.bottom - 8; }); };
    M.inside = function (which) { var O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); return g ? insidePts(g, gridOf(g)).length : 0; };
    function areaSpots(g, G) { var by = {}; for (var k = 0; k < G.cell.length; k++) { if (G.cell[k] !== "deck" || !G.main[k]) continue; var m = mid(G, k), a = areaAt(g, m.x, m.y); if (!a) continue; (by[a.id] || (by[a.id] = [])).push(m); }
        return Object.keys(by).filter(function (id) { return by[id].length > 30; }).map(function (id) { var L = by[id], cx = 0, cy = 0; L.forEach(function (p) { cx += p.x; cy += p.y; }); return { id: id, n: L.length, x: cx / L.length, y: cy / L.length, pts: L }; }).sort(function (p, q) { return p.x - q.x || p.y - q.y; }); }

    // ---- the state with the save: the rigs cleared on this island
    function load(r) { var v = gv(r, "merc_state"), s = v ? String(v.data || "") : "", o = null; try { o = s ? JSON.parse(s) : null; } catch (e) { } return o && o.k === M.key ? o : { k: M.key, c: {} }; }
    function save(r, o) { var v = gv(r, "merc_state"); if (v && role() !== "client") v.data = JSON.stringify(o); }

    // ---- the crew of a rig
    function rigOf(which) { return M.rigs[which] || (M.rigs[which] = { which: which, m: {}, alarm: null, made: false }); }
    function recOf(R, b) { return R.m[b.uid] || (R.m[b.uid] = { uid: b.uid, role: Number(b.cc[23]), route: [], at: 0, wait: 0, tgt: null, seenAt: 0, lx: b.x, ly: b.y, path: null, goal: null, reload: 0, ang: null, sp: -1, lookAt: 0 }); }
    function spawn(r, g, R) {
        var G = gridOf(g), C = CFG.crew[g.which], K = KIND[g.which], A = areaSpots(g, G), made = []; if (!A.length) { M.err = "no deck on " + g.which; return 0; }
        function one(role, kind, x, y) { var rec = mk(r, g, R, role, kind, x, y); if (rec) made.push(rec.uid); return rec; }
        // Killa and his guards on the biggest deck, the patrols one to each part, the sniper on the helideck (else a deck's far side)
        var big = A.slice().sort(function (p, q) { return q.n - p.n; })[0], k0 = pick(big.pts), k = one(ROLE.killa, K.killa, k0.x, k0.y), ne = C.escort[0] + Math.floor(rnd() * (C.escort[1] - C.escort[0] + 1));
        for (var i = 0; i < ne; i++) { var a = (i / ne) * 6.283, s = near(G, k0.x + Math.cos(a) * 40, k0.y + Math.sin(a) * 30, "deck"), p = mid(G, s); one(ROLE.escort, K.guard, p.x, p.y); }
        for (i = 0; i < C.patrol; i++) { var ar = A[(i * 2 + 1) % A.length], q = pick(ar.pts), rec = one(ROLE.patrol, K.guard, q.x, q.y); if (rec) rec.home = i; }
        // (the sniper on the helideck: a raised roof hides a bot under the rig's pictures - only the local survivor is sorted by height)
        var hp = A.find(function (q) { return /^heli/.test(q.id) && q.n > 60; }), sp = hp ? pick(hp.pts) : null; if (!sp) { var far = A.slice().sort(function (p, q) { return Math.hypot(q.x - k0.x, q.y - k0.y) - Math.hypot(p.x - k0.x, p.y - k0.y); })[0]; sp = pick(far.pts); }
        one(ROLE.sniper, K.sniper, sp.x, sp.y);
        // (round 78 C8, the user: "West rig: 2 Sniper ex-mili merc guards") a second sniper: on the deck part farthest from the first
        for (var ns = 1; ns < (CFG.snipers[g.which] || 1); ns++) { var f2 = A.slice().sort(function (p, q) { return Math.hypot(q.x - sp.x, q.y - sp.y) - Math.hypot(p.x - sp.x, p.y - sp.y); })[0], s2 = pick(f2.pts); one(ROLE.sniper, K.sniper, s2.x, s2.y); }
        // (round 78 A11, the user: "add some in the roof aswell in the other parts of oil rig") guards on the raised floors: the sniper's ways
        // (a few steps on its own floor, turned to an alarm) with a guard's gun; a floor's largest connected part (a stair's top left out)
        var nr = 0; for (var id in C.roof || {}) { var Lr = bigPart(G, "up:" + id); for (i = 0; i < C.roof[id] && Lr.length; i++) { var c = Lr[Math.floor((i + 0.5) / C.roof[id] * Lr.length * 0.999)], pr = mid(G, c), rr = one(ROLE.sniper, K.guard, pr.x, pr.y); if (rr) { rr.roof = 1; nr++; } } }
        // (round 78 C8, "rare survivor and bandit NPCs") the West rig: a survivor now and then (neutral), sometimes two bandits
        var xs = []; if (g.which === "west") { if (rnd() < (M.test.stray !== undefined ? M.test.stray : CFG.strayP)) { var a0 = pick(A), p0 = pick(a0.pts); if (one(ROLE.stray, KIND.stray, p0.x, p0.y)) xs.push("a survivor"); }
            if (rnd() < (M.test.bandit !== undefined ? M.test.bandit : CFG.banditP)) { var a1 = pick(A), nb2 = 0; for (i = 0; i < 2; i++) { var p1 = pick(a1.pts); if (one(ROLE.bandit, KIND.bandit, p1.x, p1.y)) nb2++; } if (nb2) xs.push(nb2 + " bandits"); } }
        M.made++; note(g.which + " rig manned: Killa + " + ne + " guards, " + C.patrol + " patrols, " + (CFG.snipers[g.which] || 1) + " sniper(s), " + nr + " on the roofs" + (xs.length ? ", " + xs.join(", ") : "") + " (" + made.length + ")"); return made.length;
    }
    // one bot of this file: the UN squad's body (un_spawn), dressed by merc_dress (kinds 1 - 7), v24 = its rig, v23 = its role
    function mk(r, g, R, role, kind, x, y) { var u = Number(call("un_spawn", [Math.round(x), Math.round(y)])), b = u ? r.tj(u) : null; if (!b) { M.err = "un_spawn " + u; return null; }
        b.cc[24] = CODE[g.which]; b.cc[22] = -1; b.cc[23] = role; call("merc_dress", [u, kind, rnd() < 0.5 ? 1 : 0]); b.cc[23] = role; b.cc[40] = 2; /* (round 79: their own marker disc - patch 97zzz-r79 frame 4) */ b.cc[37] = 0; b.cc[28] = 0; return recOf(R, b); }
    function bigPart(G, pl) { var seen = {}, best = []; for (var s = 0; s < G.cell.length; s++) { if (G.cell[s] !== pl || seen[s]) continue; var part = [s]; seen[s] = 1; for (var q = 0; q < part.length; q++) nb(G, part[q]).forEach(function (t) { if (!seen[t] && G.cell[t] === pl) { seen[t] = 1; part.push(t); } }); if (part.length > best.length) best = part; }
        return best.sort(function (a, b) { return a - b; }); }
    function bots(r) { var T = type(r); return T ? T.q.filter(function (b) { return !b.__mdzPuppet && ours(Number(b.cc[23])); }) : []; }

    // ---- walking: the brain moves them (40 ms), merc_go the picture
    var MOVE = {};
    var REQUAD = {};   // (round 78 A2) uid -> until (ms): gear of the fallen, box refreshed each tick
    // (round 78 A2) every machine, every NPC kind (clients never run die(); UN troops, bandits): every 0.5 s the ground items within 640 px
    // of the survivor here whose drawn quad (Wb) is not their size get their box refreshed. P() (set_bbox_changed) alone is not enough: the flag
    // (hc) is already set and the layer draws from the stale quad, so la() (update_bbox) is called too
    var sweepAt = 0, GL = null; M.requads = 0;
    function sweep(r, t) { if (t < sweepAt) return; sweepAt = t + 500; var me = r.S[193] && r.S[193].q[0]; if (!me) return; var L = GL && GL.name === "items_on_ground" && r.wa && r.wa.ua.indexOf(GL) >= 0 ? GL : null;
        if (!L) { (r.wa && r.wa.ua || []).forEach(function (l) { if (l.name === "items_on_ground") L = l; }); GL = L; } if (!L) return; var I = L.q || L.instances || [];
        for (var i = 0; i < I.length; i++) { var o = I[i], q = o.Wb; if (!q || Math.abs(o.x - me.x) > 640 || Math.abs(o.y - me.y) > 640) continue; var qw = Math.max(q.eb, q.Kb, q.yb, q.wb) - Math.min(q.eb, q.Kb, q.yb, q.wb);
            if (qw > 0 && Math.abs(qw - Math.abs(o.width)) > 2) { try { o.P(); o.la && o.la(); M.requads++; } catch (e) { } } } }
    function requad(r, t) { for (var u in REQUAD) { if (t > REQUAD[u]) { delete REQUAD[u]; continue; } var o = r.tj(Number(u)); if (!o) { delete REQUAD[u]; continue; } try { o.P && o.P(); o.la && o.la(); } catch (e) { } } }
    function face(b, rec, ang, sp) { var a = Math.round(ang), s = Math.round(sp); if (rec.ang === a && rec.sp === s) return; rec.ang = a; rec.sp = s; call("merc_go", [b.uid, a, s]); }
    function stop(b, rec) { MOVE[b.uid] = null; rec.path = null; rec.goal = null; face(b, rec, rec.ang === null ? 90 : rec.ang, 0); }
    function goTo(r, g, b, rec, x, y, sp) {
        var G = gridOf(g), pl = planeOf(g, G, b); if (!pl) return false; var gs = near(G, x, y, pl);
        if (rec.goal !== gs || !rec.path) { var p = path(G, near(G, b.x, b.y, pl), gs); if (!p) return false; rec.path = pull(G, pl, b.x, b.y, p); rec.goal = gs; }
        if (!rec.path.length) { stop(b, rec); return true; } MOVE[b.uid] = { b: b, rec: rec, sp: sp }; return false;
    }
    // (round 78 A11) a line on the walk grid: every 3 px in a cell of the plane (the deck: its main part)
    function clear(G, pl, x0, y0, x1, y1) { var l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l / 3)); for (var i = 1; i < n; i++) { var s = cellOf(G, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); if (s < 0 || G.cell[s] !== pl || pl === "deck" && !G.main[s]) return false; } return true; }
    function pull(G, pl, x, y, P) { var out = [], i = 0; while (i < P.length) { var j = P.length - 1; while (j > i && !clear(G, pl, x, y, P[j].x, P[j].y)) j--; out.push(P[j]); x = P[j].x; y = P[j].y; i = j + 1; } M.pulled = (M.pulled || 0) + P.length - out.length; return out; }
    function planeOf(g, G, b) { var s = cellOf(G, b.x, b.y); if (s >= 0 && G.cell[s]) return G.cell[s]; var a = areaAt(g, b.x, b.y); return a ? plane(a) : "deck"; }
    // (round 78 A11, the user: "fix their movement when walking around the place") the steps were taken on a 40 ms timer of their own (a step
    // on every second or third drawn frame, longer ones when the timer was late: the stutter) from cell middle to cell middle (a zigzag),
    // their pictures standing still (merc_go turns them with Run off: Run's own walk picture never plays). Now: a step on every drawn frame
    // (MDZOilRig.frameHooks: the start of a frame's draw, after the tick), the time measured, the rest of a step carried past a path's
    // corner; the path pulled straight (the farthest corner seen along the grid); the pieces pinned to a walking merc moved with it (Pin2
    // follows only on the next tick) and shown in their run picture by the ground walked (mercPose). The 40 ms timer stays for a frame-less
    // machine (a dedicated server / a hidden tab)
    var lastMove = 0, hookAt = 0, STRIDE = 6.5, PCS = {}; M.steps = 0; M.posed = 0;
    function pieces(r, b, t) { var c = PCS[b.uid]; if (c && c.b === b && t - c.t < 1000) return c.L; var L = [];
        r.wa.ua.forEach(function (Ly) { if (!/^(Survivors|S_|s_)/.test(Ly.name || "")) return; var I = Ly.q || []; for (var i = 0; i < I.length; i++) { var o = I[i]; if (!o || Math.abs(o.x - b.x) > 40 || Math.abs(o.y - b.y) > 40) continue;
            var d = o.da || []; for (var k = 0; k < d.length; k++) if (d[k] && d[k].Gb === b) { L.push(o); break; } } });
        PCS[b.uid] = { b: b, t: t, L: L }; return L; }
    // (round 79 third batch B24 / B13, the user: "My bullets are flying everywhere but ... never landing a single hit ... i shoot the merc and killa
    // in a bridge in east oil rig") the game's rounds hurt a bot by "t1031 On collision with t2075", and the engine finds the bot through the
    // collision cells its bounding box was last put in - redone by la() (update_bbox), which a drawn object gets every frame. The bots are never
    // drawn (visible false: the dolls are) and on the decks / bridges this brain walks them, not their Run behaviour: P() alone left them in the
    // cells of where the Run behaviour last put them - rounds flew through a merc walked onto a bridge. la() after every step, as for the pieces
    function shift(r, b, dx, dy, t) { b.x += dx; b.y += dy; try { b.P(); b.la && b.la(); } catch (e) { } pieces(r, b, t).forEach(function (o) { o.x += dx; o.y += dy; try { o.P(); o.la && o.la(); } catch (e) { } }); }
    function moveTick(r) {
        var t = Date.now(), dt = Math.min(0.1, (t - (lastMove || t)) / 1000); lastMove = t; if (!dt) return; r = r || rt(); if (!r) return;
        for (var u in MOVE) { var m = MOVE[u]; if (!m) continue; var b = m.b, rec = m.rec, P = rec.path; if (!P || !P.length || !b.cc || b.cc[4] <= 0) { MOVE[u] = null; continue; }
            var st = m.sp * dt, x0 = b.x, y0 = b.y, x = x0, y = y0, ang = null;
            while (st > 0 && P.length) { var q = P[0], dx = q.x - x, dy = q.y - y, l = Math.hypot(dx, dy); if (l > 0.01) ang = Math.atan2(dy, dx) * 180 / Math.PI;
                if (l <= st) { x = q.x; y = q.y; st -= l; P.shift(); } else { x += dx / l * st; y += dy / l * st; st = 0; } }
            shift(r, b, x - x0, y - y0, t); M.steps++;
            if (!P.length) { MOVE[u] = null; face(b, rec, rec.ang === null ? 90 : rec.ang, 0); } else if (ang !== null) face(b, rec, ang, m.sp); }
    }
    // the walk picture: a merc (here or a host's, seen moving) - its pieces' idle_<dir> shown as run_<dir> (the bot pieces' walk: 4 frames),
    // the frame by the ground walked, the way by the step (a turn only past 50 degrees off the shown way: no flicker on a slant)
    var DIRS = { right: 0, down: 90, left: 180, up: -90 }, AM = typeof WeakMap === "function" ? new WeakMap() : null;
    function anims(T) { var m = AM && AM.get(T); if (m) return m; m = {}; ((T && (T.qd || T.ja && T.ja.qd)) || []).forEach(function (a) { if (a && a.name) m[a.name] = a; }); if (AM) AM.set(T, m); return m; }
    function wayOf(b, dx, dy) { var a = Math.atan2(dy, dx) * 180 / Math.PI, w = b.__mW; if (w) { var d = Math.abs(((a - DIRS[w]) % 360 + 540) % 360 - 180); if (d < 50) return w; }
        return b.__mW = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : (dy >= 0 ? "down" : "up"); }
    function mercPose(r, t) { var T = type(r); if (!T) return; var n = 0;
        T.q.forEach(function (b) { var ro = Number(b.cc && b.cc[23]); if (!ours(ro) || b.cc[4] <= 0) return;
            var dx = b.x - (b.__mX === undefined ? b.x : b.__mX), dy = b.y - (b.__mY === undefined ? b.y : b.__mY), d = Math.hypot(dx, dy); b.__mX = b.x; b.__mY = b.y;
            if (d > 0.05 && d < 30) { b.__mT = t; b.__mD = (b.__mD || 0) + d; b.__mDx = dx; b.__mDy = dy; } if (!b.__mT || t - b.__mT > 140) return;
            var w = wayOf(b, b.__mDx, b.__mDy), k0 = Math.floor(b.__mD / STRIDE);
            pieces(r, b, t).forEach(function (o) { if (!o.ab || o.visible === false) return; var mm = /^(idle|run)_(down|left|right|up)$/.exec(o.ab.name || ""); if (!mm) return;   // (a gun up / an axe swung: left as it is)
                var a = anims(o.type)["run_" + w]; if (!a || !a.frames || !a.frames.length) return; var k = k0 % a.frames.length; o.ab = a; o.Y = k; o.mc = a.frames[k]; n++; }); });
        M.posed = n; }
    function frameHook(r, t) { hookAt = t; if (!inMap(r)) return; if (role() !== "client") { moveTick(r); slideTick(r, t); } mercPose(r, t); }
    // (round 78 C10) a roped-down merc: made on the deck, drawn from up the rope down to it (its y lifted, then let down over CFG.wave.slide ms)
    var SLIDE = {};
    function slideTick(r, t) { for (var u in SLIDE) { var S = SLIDE[u], b = r.tj(Number(u)); if (!b || !b.cc || b.cc[4] <= 0) { delete SLIDE[u]; continue; }
        var k = Math.max(0, 1 - (t - S.t0) / CFG.wave.slide), off = -S.h * k * k; if (off !== S.off) { shift(r, b, 0, off - S.off, t); S.off = off; } if (!k) { delete SLIDE[u]; if (S.rec) S.rec.slide = 0; } } }
    function hookIn() { var O = window.MDZOilRig; if (!O || !O.frameHooks) return; if (O.frameHooks.indexOf(frameHook) < 0) O.frameHooks.push(frameHook); }
    setInterval(function () { try { hookIn(); if (Date.now() - hookAt > 250 && role() !== "client") moveTick(); } catch (e) { M.err = "move: " + (e && e.stack || e); } }, 40);

    // ---- the eyes: the game's own (Eyes: range, cone, the walls)
    function eyes(b, range) { if (b.__mEyes === undefined) { b.__mEyes = null; (b.da || []).forEach(function (d) { if (d && d.type && d.type.name === "Eyes" && typeof d.lw === "function") b.__mEyes = d; }); } var e = b.__mEyes; if (e) { e.Vn = 2 * Math.PI; e.gc = range + 30; } return e; }
    function sees(b, x, y, range) { var O = window.MDZOilRig; if (O && typeof O.wallBetween === "function" && O.wallBetween(b.x, b.y, x, y)) return false;   // (12-21 P5: not through the rig's walls)
        var e = eyes(b, range); if (!e) return true; try { return !!e.lw(x, y); } catch (q) { return false; } }
    function foes(r, P, g) { var out = [], bx = g.box, R = 700, OR = window.MDZOilRig; P.forEach(function (p) { out.push({ x: p.x, y: p.y, id: p.id, kind: "you", under: underRig(OR, g, p) }); });
        ZED.forEach(function (i) { var T = r.S[i]; (T && T.q || []).forEach(function (o) { if (o.x > bx[0] - R && o.x < bx[2] + R && o.y > bx[1] - R && o.y < bx[3] + R) out.push({ x: o.x, y: o.y, id: o.uid, kind: "zed" }); }); });
        // (round 79 B3, a player report "unkillable team mate: i died at oilrig and after i go back my team mate killed all bandits") the
        // companions fight the mercenaries (round 78 R2) but were never fought back: only the survivors and the zombies were foes. Now a living
        // companion (t529 / its slot clones, health v4) near the rig is one too - the mercs' own rounds hurt it as the camp bandits' do
        COMP.forEach(function (i) { var T = r.S[i]; (T && T.q || []).forEach(function (o) { if (!local(o) || !(Number(o.cc[4]) > 0)) return;   /* (t529 is an invisible controller: never ask visible) */
            if (o.x > bx[0] - R && o.x < bx[2] + R && o.y > bx[1] - R && o.y < bx[3] + R) out.push({ x: o.x, y: o.y, id: o.uid, kind: "comp", under: underRig(OR, g, { id: o.uid, x: o.x, y: o.y }) }); }); });
        return out; }
    // (round 78 F5, the user: "mercenaries throws smoke and pox. but on a rare chance. mainly they throw smoke grenades") one throw per rig every
    // CFG.toss.gap: a merc on the deck (not a sniper, not on a roof) that sees a survivor 125 - 340 px off throws the 97zzz-un "un_throw" kind 1
    // (M18 smoke, t1023) or now and then kind 3 (P-OX, t1442; patch 97zzz-r78f) - never where a merc stands, P-OX never within 170 px of one
    function throwAt(r, R, B, t) { var C = CFG.toss; if (t < (R.tossAt || 0)) return;
        var th = B.filter(function (q) { var f = q.r.tgt; return f && f.kind === "you" && q.r.seenAt === t && !q.r.up && !q.r.roof && !q.r.reload && q.r.role !== ROLE.sniper && q.r.role !== ROLE.stray && dist(q.b, f) > C.min && dist(q.b, f) < C.max; })[0];
        if (!th) return; var f = th.r.tgt, pox = rnd() < C.poxP && !B.some(function (q) { return dist(q.b, f) < 170; });
        if (!pox && B.some(function (q) { return dist(q.b, f) < 90; })) return;
        var x = Math.round(f.x + (rnd() - 0.5) * 40), y = Math.round(f.y + (rnd() - 0.5) * 40); R.tossAt = t + span(C.gap); call("un_throw", [th.b.uid, pox ? 3 : 1, x, y]);
        if (pox) M.pox = (M.pox || 0) + 1; else M.smokes = (M.smokes || 0) + 1; note(R.which + ": " + (pox ? "P-OX" : "smoke") + " at " + x + "," + y); }
    function reachOf(rec) { return rec.roof ? CFG.roofReach : rec.role === ROLE.sniper ? CFG.sniperReach : rec.role === ROLE.killa ? CFG.killaReach : CFG.reach; }
    // (round 79) in the water under / between the rig's decks: the local survivor by the rig's own level ("sea" at this rig), a session's other
    // players (positions only) when not on any deck there
    function underRig(OR, g, p) { var B = g.box; if (!OR || !B || p.x < B[0] || p.x > B[2] || p.y < B[1] || p.y > B[3]) return 0;
        if (p.id === "me") return OR.level === "sea" && OR.rig === g.which ? 1 : 0;
        try { return OR.dry(p.x, p.y, false) ? 0 : 1; } catch (e) { return 0; } }
    function sightOf(rec) { return rec.roof ? CFG.roofSight : rec.role === ROLE.sniper ? CFG.sniperSight : CFG.sight; }

    // ---- the gear of the fallen: ruined (0 %) or 5 % - their family's v6 (the game's Bot_drop rolls 0 - 100)
    function famVar(r, o, k) { var F = r.S[1030], ro = o && o.type && o.type.ro, b = ro && F ? ro[F.Vf] : undefined; return typeof b === "number" ? b + k : -1; }
    function gear(r, b) { var L = [], seen = {}; [11, 19, 17, 16, 13, 12].forEach(function (k) { var u = Number(b.cc[k]), o = u > 0 ? r.tj(u) : null, i = famVar(r, o, 5); if (o && i >= 0 && Number(o.cc[i]) === b.uid && !seen[o.uid]) { seen[o.uid] = 1; L.push(o); } });
        [1088, 74].forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (o) { var i = famVar(r, o, 5); if (i >= 0 && Number(o.cc[i]) === b.uid && !seen[o.uid]) { seen[o.uid] = 1; L.push(o); } }); }); return L; }
    // (12-20) a body dying on a raised floor: its drops lie up there (mdz_oilrig.js O.markUp: drawn over that floor, not under it)
    function upDrop(b, top) { var O = window.MDZOilRig; if (top && O && typeof O.markUp === "function") try { O.markUp(b.x, b.y, top, Number(b.cc[24]) === 1 ? "west" : "east"); } catch (e) { } }
    // (round 79 B3, a player report "their loot is all the same") the crew wears one uniform and carries one rifle by design (rounds 76 / 78);
    // beside that each fallen merc now has its own pocket: one random thing (70 %; Killa two) - rounds for their AKMs, medicine, food, a rare
    // grenade. Weighted ids (the game's l_eng_items): 14 7.62x39, 18 Bandage, 85 MRE, 2 Canned Tuna, 120 Soviet Cigarettes, 28 IV Saline,
    // 21 F1 Grenade, 119 M18 Smoke. Spawn_drop with the game's own rolls (-1) for condition / amount
    var POCKET = [14, 14, 14, 18, 18, 85, 85, 2, 120, 28, 21, 119];
    function pocket(b, rec) { var n = rec.role === ROLE.killa ? 2 : rnd() < 0.7 ? 1 : 0; for (var i = 0; i < n; i++) { call("Spawn_drop", [pick(POCKET), Math.round(b.x + (rnd() - 0.5) * 24), Math.round(b.y + 6 + rnd() * 10), -1, -1, -1]); M.pockets = (M.pockets || 0) + 1; } }
    function die(r, R, b, rec, t) {
        var mine = !!b.cc[38] || rec.mineAt && t - rec.mineAt < 6000, G = gear(r, b), gun = Number(b.cc[13]); b.cc[28] = 0; MOVE[b.uid] = null; try { pocket(b, rec); } catch (e) { } upDrop(b, rec.up); call("merc_die", [b.uid, mine ? 1 : 0]); delete R.m[b.uid]; M.kills++;
        // (round 78 C) the oil-rig keys: Killa a Red key, a sniper an Orange key (+ the West's a Green card) - mdz_vault.js npcDeath
        if (window.MDZVault && typeof MDZVault.npcDeath === "function") try { MDZVault.npcDeath("merc", rec.roof ? ROLE.patrol : Number(b.cc[23]), Number(b.cc[24]), b.x, b.y); } catch (e) { }   // (a roof guard has the sniper's role, not its keys)
        // (round 78 B10, the user: "the low durability should be random not in a fixed number") worn gear 0-15 %, the gun 3-15 % (was 0 / 5 and 5).
        // (merc_die's own drops 1399 / 1400 are perk wearables: no durability)
        G.forEach(function (o) { var i = famVar(r, o, 6); if (i >= 0 && o.cc) o.cc[i] = o.uid === gun ? 3 + Math.floor(rnd() * 13) : Math.floor(rnd() * 16); });
        // (round 78 A2) the fallen's gear is drawn with the quad it had worn (30 x 30) until something marks its box changed: the small
        // white-outlined ground picture stretched to doll size ("a big sprite like the Ops-Core"). Box refreshed for 3 s (the drop sets on_ground later).
        G.forEach(function (o) { REQUAD[o.uid] = t + 3000; }); M.lastGear = G.map(function (o) { var i = famVar(r, o, 6); return [o.type.name, i >= 0 ? o.cc[i] : null]; });
        note(WHICH[b.cc[24]] + ": down " + b.uid + " role " + rec.role + (mine ? " (by the survivor here)" : ""));
        if (rec.role === ROLE.killa) { M.killa = (M.killa || 0) + 1; if (mine) call("client_log", [tr("Killa is down"), 8575860]); }
        // the escort goes on patrolling
        if (rec.role === ROLE.killa) for (var u in R.m) if (R.m[u].role === ROLE.escort) { R.m[u].role = ROLE.patrol; var o = r.tj(Number(u)); if (o) o.cc[23] = ROLE.patrol; }
    }

    // ---- the clock
    var lastKey = null;
    function tick() {
        var r = rt(), t = Date.now(); if (!inMap(r) || !type(r)) { if (!inMap(r)) { M.rigs = {}; lastKey = null; MOVE = {}; M.wave = null; } return; }
        requad(r, t); try { sweep(r, t); } catch (e) { }
        if (role() === "client") return; var key = num(r, "CurrentLevel") + "|" + num(r, "SEED_RUN"); if (key !== lastKey) { lastKey = M.key = key; M.rigs = {}; MOVE = {}; M.wave = null; }
        var O = window.MDZOilRig, P = people(r); if (!O || !O.rigs) return; var all = bots(r), seen = {};
        all.forEach(function (b) { var w = WHICH[b.cc[24]]; if (!w) return; var R = rigOf(w); if (Number(b.cc[23]) !== ROLE.wave) R.made = true; seen[w] = 1; var rc = recOf(R, b);
            // (round 79 last list 12-23) a wave merc taken up from a save has no rec.wave: it belongs to the wave of its rig's counting box (MDZVault.waveOn)
            if (Number(b.cc[23]) === ROLE.wave && !rc.wave) { var VW = window.MDZVault && window.MDZVault.waveOn; if (VW && String(VW).split(":")[0] === w) rc.wave = VW; } });
        try { waveTick(r, t, P); } catch (e) { M.err = "wave: " + (e && e.stack || e); }
        O.rigs.forEach(function (g) {
            if (g.bare || !g.areas || !CFG.crew[g.which]) return; var R = rigOf(g.which), d = 1e9; P.forEach(function (p) { d = Math.min(d, Math.max(g.box[0] - p.x, p.x - g.box[2], 0) + Math.max(g.box[1] - p.y, p.y - g.box[3], 0)); });
            // (round 79 B3) a living companion left at the rig (its survivor dead / gone) keeps the crew awake - they stood still and were shot down one by
            // one. New crews still come for survivors only (dk: kept awake, d: spawning)
            var dk = d; COMP.forEach(function (i) { var T = r.S[i]; (T && T.q || []).forEach(function (o) { if (!local(o) || !(Number(o.cc[4]) > 0)) return; dk = Math.min(dk, Math.max(g.box[0] - o.x, o.x - g.box[2], 0) + Math.max(g.box[1] - o.y, o.y - g.box[3], 0)); }); });
            if (!seen[g.which]) { R.m = {}; if (R.made) { R.made = false; var S = load(r); if (!S.c[g.which]) { S.c[g.which] = 1; save(r, S); M.cleared++; note(g.which + " rig cleared"); if (d < 1500 && P.some(function (p) { return p.id === "me"; })) call("client_log", [tr("Oil rig cleared"), 8575860]); } return; }
                if (M.off || d > CFG.near || num(r, "Final_Day") || load(r).c[g.which]) return; if (spawn(r, g, R)) R.made = true; return; }
            R.why = !seen[g.which] ? "none" : dk > CFG.keep ? "far " + Math.round(dk) : "crew"; R.at = t;
            if (dk > CFG.keep) { for (var u in R.m) { var o = r.tj(Number(u)); if (o) { o.cc[28] = 0; MOVE[u] = null; } } return; }
            try { crew(r, g, R, P, t); } catch (e) { M.err = String(e && e.stack || e); }
        });
    }
    var UP_MS = 500;
    function crew(r, g, R, P, t) {
        var B = []; for (var u in R.m) { var b = r.tj(Number(u)); if (!b || b.type !== M.T) { delete R.m[u]; MOVE[u] = null; continue; } if (b.cc[4] <= 0) { die(r, R, b, R.m[u], t); continue; } B.push({ b: b, r: R.m[u] }); }
        if (!B.length) return; var F = foes(r, P, g), G = gridOf(g);
        // (round 78 R2, the user: "my companion doesnt shoot at oil rig mercenaries") the companions (t529 / t1548 / t1554 / t1560 / t1566) fight the family t1058
        // they see (Eyes_frien); a t2075 belongs to it only through its pinned t738 target, which the UN squad's un_mark [uid, 1] makes (v29 = hostile too:
        // the spotter's red mark, no sleeping near it, melee, the Yamato combo). Every merc gets it (a stray survivor once it is angry); merc_die's
        // t738 rule takes it away with the body
        var T7 = r.S[738]; if (T7 && t - (R.markAt || 0) > 1000) { R.markAt = t; B.forEach(function (q) { if (q.r.role === ROLE.stray && !q.r.angry) return; var u = q.b.uid;
            if (q.b.cc[29] && T7.q.some(function (m) { return Number(m.cc[0]) === u; })) return; call("un_mark", [u, 1]); M.marks = (M.marks || 0) + 1; }); }
        // (12-20, the user: "some mercenaries invisible in the oilrig tower platform it seems they are inside under") the plane a bot stands on is looked
        // at again every UP_MS (it was taken once: a bot that climbed / roped onto a raised floor later stayed "deck" and was drawn under that floor)
        B.forEach(function (q) { if (q.r.up === undefined || t - (q.r.upAt || 0) > UP_MS) { q.r.upAt = t; var pl = planeOf(g, G, q.b), was = q.r.up; q.r.up = /^up:/.test(pl) ? pl.slice(3) : ""; if (was === undefined && q.r.roof === undefined) q.r.roof = q.r.role === ROLE.sniper && !!q.r.up && Number(q.b.cc[14]) !== 47 ? 1 : 0; } });
        R.up = B.filter(function (q) { return q.r.up; }).map(function (q) { return { b: q.b, top: q.r.up, rig: g.which }; });
        // hit by a survivor: the whole rig knows where it came from
        B.forEach(function (q) { var hp = Number(q.b.cc[4]), was = q.r.hp === undefined ? hp + 1 : q.r.hp; q.r.hp = hp; var v = Number(q.b.cc[22]); if (v < 0) return; q.b.cc[22] = -1; if (hp >= was) return; q.r.angry = 1; var p = null; if (v === 0) { p = P.find(function (x) { return x.id === "me"; }); q.r.mineAt = t; } else { var o = r.tj(v); p = o ? { x: o.x, y: o.y } : null; } if (p && Math.max(g.box[0] - p.x, p.x - g.box[2], g.box[1] - p.y, p.y - g.box[3]) < 900) alarm(R, p.x, p.y, t, "hit"); });
        // who sees whom
        B.forEach(function (q) { var b = q.b, rec = q.r, best = null, bd = 1e9, sight = sightOf(rec); F.forEach(function (f) { if (rec.role === ROLE.stray && !rec.angry && f.kind !== "zed") return; var d = dist(b, f) * (f.kind === "zed" ? 1.2 : 1), see = f.under ? (rec.up || rec.roof ? 0 : sight * CFG.underSee) : sight; if (d < bd && dist(b, f) <= see && sees(b, f.x, f.y, see)) { bd = d; best = f; } });
            if (best) { rec.tgt = best; rec.seenAt = t; rec.lx = best.x; rec.ly = best.y; if (best.kind === "you") alarm(R, best.x, best.y, t, "seen"); } else if (rec.tgt && t - rec.seenAt > CFG.forget) rec.tgt = null; });
        throwAt(r, R, B, t);
        if (R.alarm && t - R.alarm.t > CFG.forget * 1.6) { R.alarm = null; B.forEach(function (q) { q.r.tgt = null; q.r.path = null; q.r.goal = null; }); note(g.which + ": calm again"); }
        var killa = B.find(function (q) { return q.r.role === ROLE.killa; });
        B.forEach(function (q, i) {
            var b = q.b, rec = q.r, f = rec.tgt, now = f && rec.seenAt === t, kr = rec.role === ROLE.killa || rec.role === ROLE.escort && killa;
            // rounds: a reload when the magazine is empty
            if (b.cc[9] <= 0 && !rec.reload) { rec.reload = t + (CFG.reload[b.cc[14]] || 2600); if (window.MDZPlaySound && P.some(function (p) { return dist(p, b) < 700; })) window.MDZPlaySound("Reload_rifle", -4, b.x, b.y); }
            if (rec.reload && t >= rec.reload) { rec.reload = 0; b.cc[9] = CFG.mags[b.cc[14]] || 30; }
            var can = now && !rec.reload && dist(b, f) <= reachOf(rec); b.cc[28] = can ? 1 : 0; if (f) { b.cc[30] = rec.lx; b.cc[31] = rec.ly; }
            if (can) { stop(b, rec); return; }
            if (rec.slide) { b.cc[28] = 0; return; }
            if (rec.role === ROLE.stray && !rec.angry) { patrol(r, g, G, b, rec, t, CFG.walk * 0.8); return; }   // (round 78 C8: a survivor minds its own business)
            var A = R.alarm, sp = kr ? (A ? CFG.killaRun : CFG.killaWalk) : (A ? CFG.run : CFG.walk);
            if (rec.role === ROLE.wave) { sp = CFG.run; if (!A && M.wave) A = M.wave; }   // (round 78 C10: a wave runs for the dropbox)
            if (rec.role === ROLE.sniper) { sniper(r, g, G, b, rec, t, A); return; }
            if (rec.role === ROLE.escort && killa) { escort(r, g, G, b, rec, killa, i, sp, t); return; }
            if (A && (dist(b, A) < CFG.alarm || rec.role === ROLE.killa || rec.role === ROLE.wave)) {   // to where the survivor was: round its side
                var tx = f ? rec.lx : A.x, ty = f ? rec.ly : A.y, dx = tx - b.x, dy = ty - b.y, dl = Math.hypot(dx, dy) || 1, side = (i % 2 ? 1 : -1) * Math.min(120, dl * 0.4), gx = tx - dy / dl * side, gy = ty + dx / dl * side;
                if (dl < 60) { stop(b, rec); return; } if (Math.abs(gx - (rec.ax || 0)) + Math.abs(gy - (rec.ay || 0)) > 50) { rec.ax = gx; rec.ay = gy; rec.goal = null; } goTo(r, g, b, rec, rec.ax, rec.ay, sp); return; }
            patrol(r, g, G, b, rec, t, sp);
        });
    }
    // ---- (round 78 C10) the dropbox waves: MDZVault.waveOn = "east:black" / "west:green" while that box counts --------------------------------
    //   call: a UH-1Y (MDZVenom.transport "land"; round 78 E4 - a UH-1Y source: left on the helipad) brings a squad to the rig's helipad -> it lands, the squad and its pilot get out (the heli stays,
    //   anyone can take it) -> fight -> all down: pause (20 s) -> a heli ("rope") hovers by the dropbox and ropes a SWAT team down -> fight -> pause ...
    //   until the box opens. Nobody within CFG.wave.near of the box: the next wave waits.
    function padOf(g) { var O = window.MDZOilRig, L = O && O.heliPads ? O.heliPads() : []; return L.filter(function (p) { return p.rig === g.which; })[0] || null; }
    function inRoom(g, x, y) { return (g.roofs || []).some(function (q) { var h = q.heat; return h && x >= h[0] - 8 && x <= h[2] + 8 && y >= h[1] - 8 && y <= h[3] + 8; }); }
    // (12-21 P12, the user: "Make sure the heli drops them on a open area") a spot whose cells round it (OPEN_R cells each way) are all open main deck,
    // none in a room: no wall, prop block, stairs or edge under the hovering heli and its rope
    var OPEN_R = 3;
    function roomy(g, G, k, R) { var i0 = k % G.W, j0 = (k - i0) / G.W; for (var j = j0 - R; j <= j0 + R; j++) for (var i = i0 - R; i <= i0 + R; i++) { if (i < 0 || j < 0 || i >= G.W || j >= G.H) return false; var c = j * G.W + i; if (G.cell[c] !== "deck" || !G.main[c]) return false; var m = mid(G, c); if (inRoom(g, m.x, m.y)) return false; } return true; }
    function openSpot(g, x, y, min) { var G = gridOf(g), best = null, bd = 1e9;
        for (var R = OPEN_R; R >= 1 && !best; R--) for (var k = 0; k < G.cell.length; k++) { if (G.cell[k] !== "deck" || !G.main[k]) continue; var m = mid(G, k), d = Math.hypot(m.x - x, m.y - y); if (d < (min || 0) || d >= bd || !roomy(g, G, k, R)) continue; bd = d; best = m; }
        return best; }
    // (fourth batch Q6, the user: "when the oil rig crates are activated, the dropping merc by rope from the heli should not only be in 1 place, it should
    // be also in some parts of the oil rig") each rope team goes to an open spot picked at random on the rig's main deck within CFG.wave.spread of
    // the dropbox, away (CFG.wave.apart) from the last three drops; none such: the nearest open spot as before
    function dropSpot(g, W) { var G = gridOf(g), C = CFG.wave, used = W.used || (W.used = []), list = [];
        for (var R = OPEN_R; R >= 1 && !list.length; R--) for (var k = 0; k < G.cell.length; k += 2) { if (G.cell[k] !== "deck" || !G.main[k]) continue; var m = mid(G, k), d = Math.hypot(m.x - W.x, m.y - W.y);
            if (d < 50 || d > C.spread) continue; if (used.some(function (u) { return Math.hypot(u.x - m.x, u.y - m.y) < C.apart; })) continue; if (!roomy(g, G, k, R)) continue; list.push(m); }
        var sp = list.length ? list[Math.floor(rnd() * list.length)] : openSpot(g, W.x, W.y, 50); if (sp) { used.push(sp); if (used.length > 3) used.shift(); W.spots = (W.spots || 0) + 1; } return sp; }
    M.dropSpot = function (which) { var O = window.MDZOilRig, g = O && O.rigs && O.rigs.find(function (q) { return q.which === which && !q.bare && q.areas; }), W = M.wave; return g && W ? dropSpot(g, W) : null; };
    function onDeck(g, x, y) { var G = gridOf(g), s = near(G, x, y, "deck"); return s >= 0 ? mid(G, s) : null; }
    function seaward(g, x, y) { return { x: x + (g.which === "west" ? -1900 : 1900), y: y - 450 }; }
    function waveTick(r, t, P) {
        // (12-22c, E4) the UH-1Y brings them (the Bell if no Venom in this build)
        var V = window.MDZVault, H = window.MDZVenom && typeof window.MDZVenom.transport === "function" ? window.MDZVenom : window.MDZBell, on = V && V.waveOn, W = M.wave; if (!on || !V.st || !V.st.box) { if (W) { note("waves over (" + W.n + ")"); M.wave = null; } return; }
        var p = String(on).split(":"), which = p[0], id = p[1], bx = V.st.box[id], o = V.objs && V.objs[on]; if (!bx || bx.s !== 1) { M.wave = null; return; }
        var O = window.MDZOilRig, g = O && O.rigs && O.rigs.find(function (q) { return q.which === which && !q.bare && q.areas; }); if (!g || !o || !H || typeof H.transport !== "function") return;
        // (round 79 last list 12-23, the user: "upon exiting and resume the game, the the mercs and crate timers somewhat does not resume properly and it triggers
        // the merc heli to come after i trigger the black crate again") the waves lived only in memory (M.wave): after a Continue / a reload / a rejoin a
        // counting box started over with "call" - one more heli to the helipad - while the wave mercs of the save stood there uncounted (no rec.wave), and
        // the heli that was flying in at the save came back as the game's body with no job: a bandit Bell (foe, no job = foeFly attacks the survivor).
        // Now the progress is kept in the box's state (box.wv, saved in $vault_state with the timer, sent to clients with it): the waves so far, the phase,
        // the heli on its way (uid + where it was), its job (land / rope, the spot, the ropes done). A wave taken up again ("resume") gives that heli its
        // job back, counts the wave mercs of the save (tick: rec.wave) and goes on from the phase it was in - no second landing heli for the same countdown
        if (!W || W.key !== on) { W = M.wave = { key: on, which: which, x: o.x, y: o.y, phase: "call", t: t, n: 0 };
            var sv = bx.wv; if (sv && sv.key === on && sv.n > 0) { W.n = sv.n; W.phase = "resume"; W.sv = sv; M.resumed = (M.resumed || 0) + 1; note(which + ": waves taken up again (" + sv.n + ", " + sv.ph + ")"); } }
        try { waveStep(r, t, P, H, on, which, g, W); } finally { keepWave(bx, W); }
    }
    function keepWave(bx, W) { if (!bx || !W || W.phase === "resume") return; var hb = W.heli && !W.heli.dead ? W.heli : null;
        bx.wv = { key: W.key, n: W.n, ph: W.phase, hu: hb ? hb.uid : 0, hx: hb ? Math.round(hb.x) : 0, hy: hb ? Math.round(hb.y) : 0, k: W.kind || "", sx: Math.round(W.sx || 0), sy: Math.round(W.sy || 0), ri: W.ri || 0 }; }
    // a rope team's options (H.transport "rope" and a job given back after a load): each rope a SWAT merc of this wave
    function ropeOpt(r, g, R, W, on, sp, n) { var C = CFG.wave, fr = seaward(g, sp.x, sp.y);
        return { from: [fr.x, fr.y], n: n, gap: C.ropeGap, cb: function (b, i, x, y, top) { W.ri = (W.ri || 0) + 1; var q = onDeck(g, x, y) || sp, rec = mk(r, g, R, ROLE.wave, KIND[g.which].swat, q.x, q.y); if (rec) { rec.wave = on; rec.slide = 1; SLIDE[rec.uid] = { t0: Date.now(), h: Math.max(24, q.y - top), off: 0, rec: rec }; } },
            done: function () { if (W.phase === "rope") { W.phase = "fight"; W.heli = null; } } }; }
    // (12-23) a wave of a save: the heli that was on its way (found by its uid, else a jobless foe heli within 500 px of where it was - the Bells take the
    // save's bodies up on their own tick: up to 6 s) gets its job again; none (or none was flying): fight while wave mercs live, else the pause
    function resumeWave(r, t, H, g, R, W, alive) { var sv = W.sv || {}, air = sv.ph === "ferry" || sv.ph === "rope", hb = null;
        if (air) { hb = sv.hu && H.by ? H.by[sv.hu] : null; if (hb && (hb.dead || hb.job || !hb.foe)) hb = null;
            if (!hb) (H.list || []).forEach(function (b) { if (!hb && b.foe && !b.dead && !b.job && Math.hypot(b.x - sv.hx, b.y - sv.hy) < 500) hb = b; });
            if (!hb && t - W.t < 6000) return; }
        if (hb && sv.sx) { var C = CFG.wave, now = Date.now(), sp = { x: sv.sx, y: sv.sy }, fr = seaward(g, sp.x, sp.y), job;
            if (sv.ph === "ferry") job = { kind: "land", x: sp.x, y: sp.y, st: "in", t: now, n: 0, i: 0, gap: 1100, cb: function (b) { land(r, g, R, W, b); }, ox: fr.x, oy: fr.y };
            else { W.ri = sv.ri || 0; var ro = ropeOpt(r, g, R, W, W.key, sp, Math.max(0, C.rope - W.ri)); job = { kind: "rope", x: sp.x, y: sp.y, st: ro.n > 0 ? "in" : "out", t: now, n: ro.n, i: 0, gap: ro.gap, cb: ro.cb, done: ro.done, ox: fr.x, oy: fr.y }; }
            hb.job = job; hb.engine = true; hb.rotor = 1; W.kind = job.kind; W.sx = sp.x; W.sy = sp.y;
            if (job.st === "out") { W.phase = alive ? "fight" : "pause"; W.t = t; W.heli = null; } else { W.phase = sv.ph; W.heli = hb; }
            note(g.which + ": wave " + W.n + " heli " + hb.uid + " given its " + job.kind + " job back"); M.rejobs = (M.rejobs || 0) + 1; return; }
        if (hb) { hb.job = { kind: "rope", x: hb.x, y: hb.y, st: "out", t: Date.now(), n: 0, i: 0, gap: 1100, ox: seaward(g, hb.x, hb.y).x, oy: seaward(g, hb.x, hb.y).y }; }
        W.phase = alive ? "fight" : "pause"; W.t = t; W.heli = null; note(g.which + ": wave " + W.n + " goes on (" + W.phase + ", " + alive + " wave mercs)"); }
    function waveStep(r, t, P, H, on, which, g, W) {
        var R = rigOf(which), C = CFG.wave, alive = 0; for (var u in R.m) if (R.m[u].wave === on) { var b = r.tj(Number(u)); if (b && b.cc[4] > 0) alive++; } W.alive = alive;
        if (W.phase === "resume") { resumeWave(r, t, H, g, R, W, alive); return; }
        var hb = W.heli; if (hb && (hb.dead || H.list.indexOf(hb) < 0)) { W.heli = hb = null; if (W.phase === "ferry" || W.phase === "rope") { W.phase = "pause"; W.t = t; note("wave heli lost"); } }
        if (W.phase === "fight" && !alive) { W.phase = "pause"; W.t = t; note("wave " + W.n + " down"); }
        var d = 1e9; P.forEach(function (q) { d = Math.min(d, dist(q, W)); }); if (d > C.near || hb) return;
        if (W.phase === "call") { var pad = padOf(g); if (!pad) { W.phase = "pause"; W.t = t; return; } var fr = seaward(g, pad.x, pad.y);
            hb = H.transport("land", pad.x, pad.y, { from: [fr.x, fr.y], cb: function (b) { land(r, g, R, W, b); } }); if (!hb) { W.t = t; W.phase = "pause"; return; }
            W.heli = hb; W.kind = "land"; W.sx = pad.x; W.sy = pad.y; W.phase = "ferry"; W.n++; M.waves++; note(which + ": wave " + W.n + " - a heli to the helipad"); say("Mercenaries inbound!"); return; }
        if (W.phase === "pause" && t - W.t > (M.test.pause || C.pause)) { var sp = dropSpot(g, W); if (!sp) { W.t = t; return; }
            W.ri = 0; hb = H.transport("rope", sp.x, sp.y, ropeOpt(r, g, R, W, on, sp, C.rope));
            if (!hb) { W.t = t; return; } W.heli = hb; W.kind = "rope"; W.sx = sp.x; W.sy = sp.y; W.phase = "rope"; W.n++; M.waves++; note(which + ": wave " + W.n + " - a rope team"); say("Mercenaries roping down!"); }
    }
    function land(r, g, R, W, b) { var n = CFG.wave.ferry[0] + Math.floor(rnd() * (CFG.wave.ferry[1] - CFG.wave.ferry[0] + 1)), k = 0;
        for (var i = 0; i <= n; i++) { var a = (i / (n + 1)) * 6.283, q = openSpot(g, b.x + Math.cos(a) * 34, b.y + 26 + Math.sin(a) * 20, 0) || onDeck(g, b.x + Math.cos(a) * 34, b.y + 26 + Math.sin(a) * 20); if (!q) continue; var rec = mk(r, g, R, ROLE.wave, i === n ? KIND[g.which].guard : KIND[g.which].swat, q.x, q.y); if (rec) { rec.wave = W.key; k++; } }
        W.phase = "fight"; W.heli = null; note(g.which + ": landed " + k + " (the pilot too)"); }
    function say(s) { var r = rt(), me0 = r && me(r); if (!me0 || !M.wave || dist(me0, M.wave) > CFG.wave.near) return; call("client_log", [tr(s), 16742263]); }
    function alarm(R, x, y, t, why) { if (!R.alarm) note(R.which + ": alarm (" + why + ")"); R.alarm = { x: x, y: y, t: t }; }
    // a patrol's round: points in its own part of the rig and the next one, a rest at each (looking round)
    function patrol(r, g, G, b, rec, t, sp) {
        if (t < rec.wait) { if (t > rec.lookAt) { rec.lookAt = t + 1800 + rnd() * 2600; face(b, rec, rnd() * 360, 0); } return; }
        if (!rec.route.length) { var A = areaSpots(g, G); if (!A.length) return; var h = rec.home === undefined ? Math.floor(rnd() * A.length) : rec.home, L = [];
            if (rec.role === ROLE.killa) A.forEach(function (a) { L.push(pick(a.pts)); }); else { var a1 = A[(h * 2 + 1) % A.length], a2 = A[(h * 2 + 2) % A.length], a3 = A[(h * 2) % A.length]; L = [pick(a1.pts), pick(a2.pts), pick(a1.pts), pick(a3.pts)]; }
            // (12-21 Q3, the user: "let the mercenaries go inside buildings") half the rounds hold a point inside a room (the rig's walk-in rooms, the
            // game's buildings on the deck: main-deck cells under a roof's heat rect / inside a game solid's box) - reached by the grid's doorways
            var IN = insidePts(g, G); if (IN.length && rnd() < 0.5) L.splice(1 + Math.floor(rnd() * L.length), 0, pick(IN));
            rec.route = L; rec.at = 0; }
        var p = rec.route[rec.at % rec.route.length]; if (goTo(r, g, b, rec, p.x, p.y, sp) || dist(b, p) < 10) { rec.at++; rec.wait = t + span(CFG.rest) * (rec.role === ROLE.killa ? 1.5 : 1); rec.goal = null; if (rec.at % rec.route.length === 0) rec.route = []; }
        else if (!MOVE[b.uid] && !rec.path) { rec.at++; rec.goal = null; }   // (no way there: the next point)
    }
    function escort(r, g, G, b, rec, K, i, sp, t) {   // round Killa: behind him and to his sides (his heading)
        var k = K.b, ang = (K.r.ang === null || K.r.ang === undefined ? 90 : K.r.ang) * Math.PI / 180;
        var slot = [[-38, -30], [-38, 30], [-70, 0], [30, 40]][i % 4], x = k.x + Math.cos(ang) * slot[0] - Math.sin(ang) * slot[1], y = k.y + Math.sin(ang) * slot[0] + Math.cos(ang) * slot[1], d = Math.hypot(x - b.x, y - b.y);
        if (d < 16) { if (rec.sp) stop(b, rec); else if (t > rec.lookAt) { rec.lookAt = t + 2400 + rnd() * 2400; face(b, rec, ang * 180 / Math.PI + (rnd() - 0.5) * 160, 0); } return; }
        if (Math.abs(x - (rec.ex || 0)) + Math.abs(y - (rec.ey || 0)) > 24) { rec.ex = x; rec.ey = y; rec.goal = null; } goTo(r, g, b, rec, rec.ex, rec.ey, d > 90 ? CFG.run : Math.max(sp, CFG.killaWalk + 6));
    }
    function sniper(r, g, G, b, rec, t, A) {   // a few steps on its roof / its corner; turned where the alarm came from
        if (A) { if (t > rec.lookAt) { rec.lookAt = t + 1500; face(b, rec, Math.atan2(A.y - b.y, A.x - b.x) * 180 / Math.PI, 0); } return; }
        if (t < rec.wait) { if (t > rec.lookAt) { rec.lookAt = t + 2600 + rnd() * 3000; face(b, rec, rnd() * 360, 0); } return; }
        var pl = planeOf(g, G, b); if (!rec.route.length) { rec.route = spots(g, G, pl, 3).filter(function (p) { return dist(p, b) < 220; }); if (!rec.route.length) { rec.wait = t + 8000; return; } rec.at = 0; }
        var p = rec.route[rec.at % rec.route.length]; if (goTo(r, g, b, rec, p.x, p.y, CFG.walk * 0.8) || dist(b, p) < 10) { rec.at++; rec.wait = t + span([5, 11]); rec.goal = null; }
        else if (!MOVE[b.uid] && !rec.path) { rec.at++; }
    }
    setInterval(function () { try { tick(); } catch (e) { M.err = String(e && e.stack || e); } }, 200);

    // ---- tests / the toolkit
    (function upIn() { var O = window.MDZOilRig; if (!O) return setTimeout(upIn, 500); O.upBodies = function () { var L = [];
        // (a client runs no crew: the mercs seen - the host's - on a raised plane of the walk grid; they never leave their plane)
        if (role() === "client") { var r = rt(), T = r && type(r), t = Date.now(); if (!T) return L; if (M.upC && t - M.upC.t < 300) return M.upC.L;
            T.q.forEach(function (b) { var ro = Number(b.cc && b.cc[23]); if (!ours(ro) || b.cc[4] <= 0) return; var g = O.rigs.find(function (q) { return !q.bare && q.areas && q.box && b.x > q.box[0] && b.x < q.box[2] && b.y > q.box[1] && b.y < q.box[3]; }); if (!g) return;
                var pl = planeOf(g, gridOf(g), b); if (/^up:/.test(pl)) L.push({ b: b, top: pl.slice(3), rig: g.which }); });
            // (a client: an up-there body gone / down since the last look -> its drops are up there too)
            var was = M.upSeen || {}, now2 = {}; L.forEach(function (e) { now2[e.b.uid] = { x: e.b.x, y: e.b.y, top: e.top, rig: e.rig, b: e.b }; });
            for (var u in was) if (!now2[u]) { var w = was[u]; if (!w.b.C || !(w.b.cc[4] > 0)) try { O.markUp(w.x, w.y, w.top, w.rig); } catch (e) { } }
            M.upSeen = now2; M.upC = { t: t, L: L }; return L; }
        for (var w in M.rigs) { var R = M.rigs[w]; (R.up || []).forEach(function (e) { if (e.b && e.b.cc && e.b.cc[4] > 0 && R.m[e.b.uid]) L.push(e); }); } return L; }; })();
    M.tick = tick; M.test.shift = function (b, dx, dy) { var r = rt(); if (r && b) shift(r, b, dx, dy, Date.now()); }; M.grid = function (which) { var O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); return g ? gridOf(g) : null; };
    M.areas = function (which) { var O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); if (!g) return null; var G = gridOf(g); return { count: G.count, main: Object.keys(G.main).length, spots: areaSpots(g, G).map(function (a) { return [a.id, a.n, Math.round(a.x), Math.round(a.y)]; }), raised: Object.keys(g.areas).filter(function (k) { return g.areas[k].raised; }) }; };
    M.man = function (which) { var r = rt(), O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); if (!r || !g) return 0; var S = load(r); delete S.c[which]; save(r, S); var R = rigOf(which); R.m = {}; return spawn(r, g, R) ? (R.made = true, Object.keys(R.m).length) : 0; };
    M.report = function () { var r = rt(), o = {}; for (var w in M.rigs) { var R = M.rigs[w]; o[w] = { why: R.why, at: R.at ? Date.now() - R.at : null, alarm: R.alarm && [Math.round(R.alarm.x), Math.round(R.alarm.y)], bots: Object.keys(R.m).map(function (u) { var b = r.tj(Number(u)), q = R.m[u]; return b ? [b.uid, q.role, Math.round(b.x), Math.round(b.y), Math.round(b.cc[4]), b.cc[9], b.cc[28], b.cc[14], q.tgt ? q.tgt.kind : "", MOVE[u] ? 1 : 0] : null; }) }; } return o; };
    // (round 78 A8, the user: "all entities specially npc companion, cant move in the west and east oceans on oil rig") MDZNet's nav grid has no
    // decks (the rig stands on the sea strip), so companions / followers found no way there. A path on this deck grid when both ends lie on the
    // same rig: undefined = not on a rig (the caller uses its own), null = no way on the deck, else [{x, y, door}]
    M.rigPath = function (x0, y0, x1, y1) { var O = window.MDZOilRig; if (!O || !O.rigs) return undefined; var inB = function (b, x, y) { return x > b[0] - 40 && x < b[2] + 40 && y > b[1] - 40 && y < b[3] + 40; };
        var g = O.rigs.find(function (q) { return !q.bare && q.areas && q.box && inB(q.box, x0, y0) && inB(q.box, x1, y1); }); if (!g) return undefined;
        var G = gridOf(g), s0 = cellOf(G, x0, y0), pl = s0 >= 0 && G.cell[s0] ? G.cell[s0] : "deck", a = near(G, x0, y0, pl), b = near(G, x1, y1, pl); if (a < 0 || b < 0) return null;
        var p = path(G, a, b); if (!p) return null; M.rigPaths = (M.rigPaths || 0) + 1; var out = p.map(function (q) { return { x: q.x, y: q.y, door: 0 }; }); var e = cellOf(G, x1, y1);
        if (e >= 0 && G.cell[e] === pl) out.push({ x: x1, y: y1, door: 0 }); else if (!out.length) { var m = mid(G, b); out.push({ x: m.x, y: m.y, door: 0 }); } return out; };
    M.deck = function (which, x, y) { var O = window.MDZOilRig, g = O && O.rigs.find(function (q) { return q.which === which; }); if (!g) return null; var G = gridOf(g), k = near(G, x, y, "deck"); return k < 0 ? null : mid(G, k); };
    M.calm = function () { for (var w in M.rigs) { var R = M.rigs[w]; R.alarm = null; for (var u in R.m) { R.m[u].tgt = null; R.m[u].path = null; R.m[u].goal = null; } } };
    // (12-23 /*r79rearm*/, the user: "respawn rig garrisons them back after the crates reset back again, or the raid would be easy") a cleared rig
    // ($merc_state c[which] = 1) stays empty for this island; MDZVault.resetTick calls this when one of that rig's dropboxes resets (east: Black / Medic
    // box, the East chain; west: the Green box): the mark is taken off and the full garrison (patrols, sniper, Killa + guards on the east) is made
    // again by tick() once a survivor comes within CFG.near. A crew still partly alive is left as it is (no top-up)
    M.rearmed = 0; M.rearm = function (which) { var r = rt(); if (!r || role() === "client" || !CODE[which]) return 0; var S = load(r); if (!S.c[which]) return 0;
        delete S.c[which]; save(r, S); var R = M.rigs[which]; if (R) { R.made = false; R.m = {}; } M.rearmed++; note(which + " rig garrison back (its crates reset)"); return 1; };
    M.clearState = function () { var r = rt(); if (r) save(r, { k: M.key, c: {} }); };
})();
