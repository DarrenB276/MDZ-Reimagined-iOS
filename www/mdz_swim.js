// ============================================================
// MDZ SWIM (2026-12-12, the user: "i want to add the ability for player to swim ... The motion textures before and after can use
// the original running animation in the game to copy and split limbs, and then apply a layer of water ripples on top ... its like
// walking but the arms and head are just positioned, while the body is rotated"). Merged into the main line in round 70 (b75);
// v7 = round 71 (tools/round71/make-r71-build.cjs).
//
//   * the water is passable for the survivor: the coast / lake water strips t208 are Solid tilemaps; the runtime's testOverlapSolid
//     (rt.Dd(inst), its 8-direction movement and push-out use it) skips a solid whose inst.Z.solidEnabled is false - while the
//     survivor's mover t193 is tested, t208 is switched off; every other mover (cars, zombies, animals) still meets the water.
//   * in the water = the mover overlapping a water strip (rt.zg = testOverlap: the tilemap's tile collision, so the sand of a coast strip
//     does not count) and NOT on the railway bridge (t1941) / a bridge piece (t977) (v7, the user: "when i walk in the bridge the player
//     goes in swim mode").
//   * (v7, the user: "it should only make my player go in swim position when im in the more deeper part, just like how brdm2 does")
//     SWIMMING = deep: the four points S.deepPx around the survivor in the water too (the BRDM-2 floats on its wheel points the same way;
//     out again when fewer than two are). In the shallow band = WADING: the normal walk (slower), splashing steps, rings at the feet.
//   * the swim look, for EVERY doll layer (skin, pants, shirt, vest, pack, helmet...: they all draw on the skin's 30 x 30 canvas):
//     each doll piece standing on a swimmer gets its own draw (inst.nb, see the 2.3.3 addendum A10) that draws pieces of ITS OWN
//     type's run frames, turned (window.MDZ_SWIM_RECIPE = tools/swim/swim-pieces.json). A layer with no run frames (the weapons) is not
//     drawn while swimming. The user's ripple sheet (images/swim_player_underwater_ripples-sheet0.png) over the topmost doll piece.
//   * (v7) under the swimmer: a soft shadow in the water (the user: "as of now it looks like the player is flying"); around it native
//     rings - a wake behind a moving swimmer (and its V), slow rings while floating, small ones at a wader's feet. With the shader on
//     (mdz_lighting.js) also its pixel rings and splashes off the strokes; the shader casts no standing shadow from a swimmer.
//   * (v7, the user: "should have a invisible wall so that the player cant go further") the VOID WALL: someone in the water (or the
//     BRDM-2 in it) cannot move onto a point with no water strip and no ground under it (past the drawn sea: islands 1-4 east, island
//     C's far side...), nor past the map's left / top edge (the camera stops at 0: the swimmer went off screen) - held S.ahead px short
//     of it, in the drawn water; on a coast strip's sand too. Inland nothing is walled (the ground streams in around the camera).
//   * (v7, the user: "when riding a motorcycle the player can go in the ocean ... make the player exit the motorcycle once the
//     motorcycle reached its front on the starting part of the water") a rider meets the water like a car; driving into it = off the
//     Ural (data.js r71_moto_off, patch 97zzy-r71).
//   * (v7, the user: "we could maybe grab our swim sounds there" - DayZ's) strokes, sprint strokes, wading steps, in / out of deep water,
//     out of breath: media/mdz_sw_*.ogg, played through the game's Audio object (MDZNet's window.MDZPlaySound).
//   * remote players (t1466) in the water get the same look from their position (their machine lets them in and walls them).
// window.MDZSwim: state for tests.
// ============================================================
(function () {
    "use strict";
    var R = window.MDZ_SWIM_RECIPE; if (!R) return;
    var S = window.MDZSwim = { on: true, swimmers: [], waders: [], drawn: 0, ripples: 0, layers: [], speed: 0.55, wadeSpeed: 0.85, frameMs: 170, err: null,
        deepPx: 44, edge: 40, wallHits: 0, wallBacks: 0, carBacks: 0, motoOffs: 0, fxDrawn: 0, shadows: 0, sounds: {}, soundOn: true, version: 7 };
    // (the lighting script's footprints / wakes ask: none from someone in the water; no standing shadow from a swimmer)
    function near(list, o) { for (var i = 0; i < list.length; i++) { var w = list[i]; if (Math.abs(w.x - o.x) < 12 && Math.abs(w.y - o.y) < 12) return true; } return false; }
    S.isWet = function (o) { return !!o && (near(S.swimmers, o) || near(S.waders, o)); };
    S.isDeep = function (o) { return !!o && near(S.swimmers, o); };
    var rtOf = function () { return typeof cr_getC2Runtime === "function" ? cr_getC2Runtime() : null; };
    var img = new Image(), ripTex = null; img.src = "images/" + R.rippleSheet;
    // (round 78) character NPC movers: companions t529 / t1548 / t1554 / t1560 / t1566, bandit t829, bots t252 / t547 / t556, UN / mercenaries t2075
    var NPC_T = { 529: 1, 1548: 1, 1554: 1, 1560: 1, 1566: 1, 829: 1, 252: 1, 547: 1, 556: 1, 2075: 1 }, NPC_R = 1000;
    var SKX = 15, SKY = 15, layout = null, base = null, marked = [], track = {}, rect = { left: 0, top: 0, right: 1, bottom: 1 };
    var animCache = typeof WeakMap === "function" ? new WeakMap() : null;
    function anims(type) {
        var m = animCache && animCache.get(type); if (m) return m; m = {};
        (type.qd || []).forEach(function (a) { if (a && a.name) m[a.name] = a; });
        if (animCache) animCache.set(type, m); return m;
    }
    function isDollLayer(L) { return L && typeof L.name === "string" && /^player(_|$)/.test(L.name) && !/weapon/.test(L.name); }
    function isWeaponLayer(L) { return L && typeof L.name === "string" && /^player_weapons/.test(L.name); }
    // ---- globals (rt.tD: the global variables, .name / .data) ----------------------------------------------------------------------------
    var gvc = { rt: null, m: {} };
    function gvar(rt, n) { if (gvc.rt !== rt) { gvc.rt = rt; gvc.m = {}; } var v = gvc.m[n]; if (!v && rt.tD) { v = rt.tD.find(function (x) { return x && x.name === n; }); if (v) gvc.m[n] = v; } return v; }
    function getG(rt, n) { var v = gvar(rt, n); return v ? Number(v.data) || 0 : 0; }
    function setG(rt, n, x) { var v = gvar(rt, n); if (v && v.data !== x) v.data = x; }

    // ---- where the water / the ground / the bridges are -------------------------------------------------------------------------------
    // a strip's tile collision at the mover's place (o.Gd: its collisions forced on for the test)
    function wetHere(rt, o) {
        var W = rt.S[208]; if (!W || !W.q || !o) return false;
        if (window.MDZOilRig && MDZOilRig.dry && MDZOilRig.dry(o.x, o.y, !!(o.type && NPC_T[String(o.type.name).slice(1)]))) return false;
        if (window.MDZBoat && MDZBoat.dry && MDZBoat.dry(o.x, o.y)) return false;   // (round 78 E1) standing on a parked rubber boat (net/mdz_boat.js)   // (OilRig: its decks, landings, stairs and ladders stand over its own sea strip; an NPC on a raised floor too, 12-21)
        var g = o.Gd; o.Gd = true;
        try { for (var i = 0; i < W.q.length; i++) { var w = W.q[i]; if (w.width > 2 && w.height > 2 && rt.zg(o, w)) return true; } } finally { o.Gd = g; }
        return false;
    }
    // on the railway bridge / a bridge piece: inside its box (the railway bridge's collision shape leaves its west end over the water out:
    // walking there still read as swimming)
    function onBridge(rt, o) {
        for (var t = 0; t < BRIDGES.length; t++) { var B = rt.S[BRIDGES[t]]; if (!B || !B.q) continue;
            for (var i = 0; i < B.q.length; i++) { var b = B.q[i]; if (b.x < 0 && b.y < 0) continue; var k = boxOf(b); if (o.x >= k[0] && o.x <= k[2] && o.y >= k[1] && o.y <= k[3]) return true; } }
        return false;
    }
    var BRIDGES = [1941, 977];
    // the mover tried at another place (its place and box put back after)
    function wetAt(rt, o, x, y) { var ox = o.x, oy = o.y; o.x = x; o.y = y; o.P && o.P(); try { return wetHere(rt, o); } finally { o.x = ox; o.y = oy; o.P && o.P(); } }
    // the water strips' boxes (each frame) and the ground's (bg / sand / decoration tilemaps... every 600 ms: the regions stream in)
    var GROUND = /^(bg|sand|snow|swamp|asphalt|ground_enviroment)$/, boxes = { strips: [], ground: [], t: 0, rt: null };
    function boxOf(o) { o.la && o.la(); var k = o.ka; if (k && isFinite(k.left)) return [k.left, k.top, k.right, k.bottom];
        return [Math.min(o.x, o.x + o.width), Math.min(o.y, o.y + o.height), Math.max(o.x, o.x + o.width), Math.max(o.y, o.y + o.height)]; }
    function refreshBoxes(rt, now) {
        var W = rt.S[208], st = [];
        if (W && W.q) for (var i = 0; i < W.q.length; i++) { var w = W.q[i]; if (Math.abs(w.width) > 50 && Math.abs(w.height) > 50) st.push(boxOf(w)); }
        boxes.strips = st;
        if (boxes.rt !== rt || now - boxes.t > 600) {
            boxes.rt = rt; boxes.t = now; var gr = [];
            rt.S.forEach(function (t) { if (!t || !t.q) return; for (var j = 0; j < t.q.length; j++) { var o = t.q[j], L = o.C;
                if (!L || !GROUND.test(L.name || "") || Math.abs(o.width * o.height) < 10000) continue; gr.push(boxOf(o)); } });
            boxes.ground = gr;
        }
    }
    function inBoxes(list, x, y) { for (var i = 0; i < list.length; i++) { var b = list[i]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return true; } return false; }
    function inStrip(x, y) { return inBoxes(boxes.strips, x, y); }
    // (12-15e, the user: "i still cant swim toward further in the west") the map's left / top edge is no wall in an OilRig's own sea
    // (its sea strip lies past x 0: mdz_oilrig.js holds the swimmer at its swim zone's edge) - the swimmer coming from the beach was
    // held 84 px short of x 40
    function oilFree(x, y) { return !!(window.MDZOilRig && typeof MDZOilRig.free === "function" && MDZOilRig.free(x, y)); }
    S.isVoid = function (x, y) { return ((x < S.edge || y < S.edge) && !oilFree(x, y)) || (!inStrip(x, y) && !inBoxes(boxes.ground, x, y)); };
    // the wall, once a frame after the runtime's tick, axis by axis: a step along x (then y) that lands on nothing, or with nothing within
    // `ahead` px further that way, is undone (the sea's last tiles are dry - the swimmer stood up on them at the white edge: now held
    // while still in the drawn water). Along the wall or away from it: free. (round 71 first answered in the solid test - the runtime's
    // push-out then searched sideways for a free spot every tick and slid the swimmer along and through)
    S.ahead = 84;   // (island 1-4 east: wet tiles to ~19288, the drawn water to ~19270, the strip to 19325)
    function voidAhead(x, y, sx, sy, ahead) { if (S.isVoid(x, y)) return true; for (var k = 6; k <= ahead; k += 6) if (S.isVoid(x + sx * k, y + sy * k)) return true; return false; }
    function holdBack(o, fx, fy, ahead) {
        var x = o.x, y = o.y, dx = x - fx, dy = y - fy; if (Math.abs(dx) + Math.abs(dy) < 0.001 || Math.abs(dx) + Math.abs(dy) > 80 || S.isVoid(fx, fy)) return false;
        var nx = x, ny = y;
        if (Math.abs(dx) > 0.001 && voidAhead(x, fy, dx > 0 ? 1 : -1, 0, ahead)) nx = fx;
        if (Math.abs(dy) > 0.001 && voidAhead(nx, y, 0, dy > 0 ? 1 : -1, ahead)) ny = fy;
        if (nx === x && ny === y) return false;
        o.x = nx; o.y = ny; o.P && o.P(); S.wallHits++; return true;
    }
    function wallsOn(rt) { return S.on && rt.wa && rt.wa.name === "Map" && getG(rt, "onBridge") !== 1 && getG(rt, "inBunker") !== 1; }
    // where the walls hold: someone in the water or on a coast strip's sand (inland the ground streams in around the camera - never walled)
    function seaCtx(tr) { return tr.wet || inStrip(tr.x, tr.y); }

    // ---- (round 72 b, the user: "add a collision wall in the submarine area, so that players who swam going to that submarine ... cant phase
    // through it and instead enter inside") the 955 submarine t1907 (250 x 1250, its middle the origin; nose south): its hull as half-widths
    // down its length: the survivor is held at it step by step (as the sea walls above; nothing made in the world, nothing saved). Touching it while
    // swimming raises $mp_sub_touch once (patch 97zzz-rv72b S1: the submarine's own "Enter?" menu); again after swimming 40 px off it
    var HULL = [[40, 3], [60, 8], [100, 24], [150, 37], [200, 48], [300, 60], [400, 71], [480, 76], [1100, 76], [1150, 73], [1200, 54], [1238, 22]];
    function hullAt(sub, x, y, m) { var v = y - (sub.y - 625), i, h; m = m || 0; if (v < HULL[0][0] - m || v > HULL[HULL.length - 1][0] + m) return false;
        v = Math.max(HULL[0][0], Math.min(HULL[HULL.length - 1][0], v));
        for (i = 1; i < HULL.length; i++) if (v <= HULL[i][0]) { h = HULL[i - 1][1] + (HULL[i][1] - HULL[i - 1][1]) * (v - HULL[i - 1][0]) / (HULL[i][0] - HULL[i - 1][0]); return Math.abs(x - sub.x) < h + m; } return false; }
    S.hullAt = hullAt;
    function subHit(rt, x, y, m) { var T = rt.S[1907], q = T && T.q || []; for (var i = 0; i < q.length; i++) { var s = q[i]; if (s.x > 0 && Math.abs(s.height - 1250) < 2 && hullAt(s, x, y, m)) return s; } return null; }
    function subHold(rt, o, fx, fy) { if (!subHit(rt, o.x, o.y, 6)) return; var dx = o.x - fx, dy = o.y - fy, d = Math.abs(dx) + Math.abs(dy), free = function (x, y) { return !subHit(rt, x, y, 6); };
        if (d > 60 || !free(fx, fy)) { for (var q = 4; q < 120; q += 4) for (var j = 0; j < 16; j++) { var x = o.x + Math.cos(j * Math.PI / 8) * q, y = o.y + Math.sin(j * Math.PI / 8) * q; if (free(x, y)) { o.x = x; o.y = y; o.P && o.P(); return; } } return; }
        var T = []; if (Math.abs(dy) > 0.01) T.push([fx, o.y], [fx + d * 0.7, o.y], [fx - d * 0.7, o.y]); if (Math.abs(dx) > 0.01) T.push([o.x, fy], [o.x, fy + d * 0.7], [o.x, fy - d * 0.7]); T.push([fx, fy]);
        for (var i = 0; i < T.length; i++) if (free(T[i][0], T[i][1])) { o.x = T[i][0]; o.y = T[i][1]; o.P && o.P(); S.subHolds = (S.subHolds || 0) + 1; return; } }
    var subOff = true;
    function subTouch(rt, o, deep) { var near = subHit(rt, o.x, o.y, 40); if (!near) { subOff = true; return; }
        if (subOff && deep && subHit(rt, o.x, o.y, 11)) { subOff = false; S.subTouches = (S.subTouches || 0) + 1; setG(rt, "mp_sub_touch", 1); } }

    // (last list 12-23, the user: "the npc companions are in swimming pose despite riding a boat") a character NPC pinned to a rubber boat's body
    // (net/mdz_boat.js seats them with the game's Pin behaviour: its .Gb = the body, a key of MDZBoat.by) is aboard - not in the water
    function aboardBoat(o) { var B = window.MDZBoat; if (!B || !B.by || !o || !o.da) return false; for (var i = 0; i < o.da.length; i++) { var q = o.da[i]; if (q && "Gb" in q && "pm" in q && q.Gb && B.by[q.Gb.uid] && B.by[q.Gb.uid].c === q.Gb) return true; } return false; }
    // ---- setup: the solid test, the doll layers of this layout -----------------------------------------------------------------------
    function setup() {
        var rt = rtOf(); if (!rt || !rt.wa || !rt.S) return;
        if (!rt.__swimDd && typeof rt.Dd === "function") {
            var orig = rt.Dd; rt.__swimDd = orig;
            // (fifth list Q19) a river bridge's rails (net/mdz_river.js MDZRiver.rails) are not in a swimmer's way: under the deck
            var railsOff = function (inst2, fn) { var RL = window.MDZRiver && MDZRiver.rails; if (!RL || !RL.length || !inst2.__swimWet) return fn();
                var offR = []; for (var k = 0; k < RL.length; k++) { var b = RL[k]; if (b && b.Z && b.Z.solidEnabled) { b.Z.solidEnabled = false; offR.push(b); } }
                try { return fn(); } finally { for (var k2 = 0; k2 < offR.length; k2++) offR[k2].Z.solidEnabled = true; } };
            rt.Dd = function (inst) { var self = this; return inst ? railsOff(inst, function () { return swimDd.call(self, inst); }) : swimDd.call(self, inst); };
            var swimDd = function (inst) {
                var W = this.S[208];
                if (!S.on || !inst || !inst.type || !W || !W.q || !W.q.length) return orig.call(this, inst);
                // (round 78 A8/A9, the user: "make the npc bots that are using characters to be able to swim in the water" / "all entities
                // specially npc companion, cant move in the west and east oceans on oil rig") the character NPCs meet the water as the
                // survivor walking does: off for their test (companions, bandits, survivor bots, UN troops / mercenaries)
                if (NPC_T[inst.type.index] && !(inst.x < 0 && inst.y < 0)) { var offN = []; for (var ni = 0; ni < W.q.length; ni++) { var wn = W.q[ni]; if (wn.Z && wn.Z.solidEnabled) { wn.Z.solidEnabled = false; offN.push(wn); } }
                    try { return orig.call(this, inst); } finally { for (var nj = 0; nj < offN.length; nj++) offN[nj].Z.solidEnabled = true; } }
                if (inst.type === this.S[193]) {
                    var r = null;
                    // a rider meets the water as a car does; walking / swimming: the water strips off for the test
                    if (getG(this, "player_moto") === 1) { r = orig.call(this, inst); if (r && r.type === W) S.motoHit = Date.now(); }
                    else {
                        var off = [];
                        for (var i = 0; i < W.q.length; i++) { var w = W.q[i]; if (w.Z && w.Z.solidEnabled) { w.Z.solidEnabled = false; off.push(w); } }
                        try { r = orig.call(this, inst); } finally { for (var j = 0; j < off.length; j++) off[j].Z.solidEnabled = true; }
                    }
                    return r;
                }
                return orig.call(this, inst);
            };
        }
        // the skin's hot spot (the canvas the recipe is in): the default skin t742's first run frame
        var sk = rt.S[742], a = sk && anims(sk)["run_up"], f = a && a.frames && a.frames[0];
        if (f && f.width) { SKX = f.Mc * f.width; SKY = f.Nc * f.height; }
        if (rt.wa === layout && base) return;
        layout = rt.wa; base = null; S.layers = [];
        var seen = [];
        rt.S.forEach(function (t) { if (!t || !t.q) return; t.q.forEach(function (o) { var L = o.C; if (L && seen.indexOf(L) < 0 && /^player/.test(L.name || "")) seen.push(L); }); });
        seen.sort(function (p, q) { return p.index - q.index; });
        S.layers = seen.map(function (L) { return L.name + "#" + L.index; });
        // the frame update runs from the lowest doll layer's draw (it always has the survivor's skin while in game)
        base = seen.filter(isDollLayer)[0] || null;
        // (12-16) the vehicles' rings: drawn as the first layer after Water starts (on the water, under the hulls and everything else)
        var wl = (rt.wa.ua || []).filter(function (L) { return L.name === "Water"; })[0], aL = wl ? rt.wa.ua[wl.index + 1] : null;
        if (aL && !aL.__swimAqua) { var pa = aL.nb; aL.__swimAqua = true; aL.nb = function (glw) { try { drawAqua(glw); } catch (e) { S.err = "aqua draw: " + (e && e.stack || e); } return pa.apply(this, arguments); }; }
        if (base && !base.__swimWrap) {
            var prev = base.nb; base.__swimWrap = true;
            base.nb = function (glw) { try { frame(rtOf(), glw); } catch (e) { S.err = String(e && e.stack || e); } return prev.apply(this, arguments); };
        }
    }
    setInterval(setup, 500);
    // (round 79 third batch B25, the user: "theres a glitch where the railway bridge is submerged, random") the railway bridge t1941 lives in
    // layer Water with the water strips t208 (the game's Spawn layer:"Water"), drawn in creation order: a strip made after it - a lake
    // (Location loader CreateObject t208), a river piece (mdz_river.js), a rig's / the ship lane's sea (mdz_oilrig.js) - drew over it, the
    // people walking on it "in the sea". Once a second: each railway bridge put back just above the highest strip of its layer (the layer's
    // list, z-indices stale from there: L.Em = setZIndicesStaleFrom); nothing else of the layer moves
    function bridgeTop(rt) {
        var BT = rt.S[1941], W = rt.S[208], now = Date.now(); if (!BT || !BT.q || !BT.q.length || !W || now - (S.bridgeAt || 0) < 1000) return; S.bridgeAt = now;
        for (var i = 0; i < BT.q.length; i++) { var b = BT.q[i], L = b && b.C, q = L && L.q; if (!q || b.x < 0 && b.y < 0) continue; var bi = q.indexOf(b), top = -1; if (bi < 0) continue;
            for (var k = q.length - 1; k > bi; k--) if (q[k] && q[k].type === W) { top = k; break; } if (top < 0) continue;
            q.splice(bi, 1); q.splice(top, 0, b); if (typeof L.Em === "function") L.Em(bi); rt.X = true; S.bridgeTops = (S.bridgeTops || 0) + 1; }
    }
    // (round 79, 12-22, the user: "the bridge from island 4 is cutted and since its just a prop and the west coast ocean has been expanded, we now
    // move it further upto the invisible border. but players can go underneath it, swim or by boat") the end of the bridge from the bridge level:
    // the game's Start events lay it on island 4 ($CurrentLevel 4) - t974 (a tiled background, images/bridge_bg.png, no collision) 400 px wide
    // from x 0, layer Buildings. The west sea (round 78) runs on far past x 0 (its strip from about -7920): the bridge stopped in open water.
    // Now it runs on to the sea's west end. Nothing to walk on (no collision; the swim wall is at x 40); the layer Buildings draws over the
    // swimmers and boats, so they pass under it
    function bridgeStub(rt) {
        var B = rt.S[974], W = rt.S[208]; if (!B || !B.q || !B.q.length || !W || !W.q) return;
        // (fifth list Q23, the user: "make sure the island 4 bridge doesnt go through with the oil rig") the west rig (net/mdz_oilrig.js, placed by
        // its own tick - maybe after this) can stand in the bridge's line: the bridge then ends in open water RIG_GAP px east of the rig's box
        // (the rig keeps its place: a saved rig's built things stay where they are). Looked at again while the rigs are placed (b.__stubR)
        var RIG_GAP = 300, O = window.MDZOilRig;
        for (var i = 0; i < B.q.length; i++) { var b = B.q[i]; if (!b || !b.C || b.C.name !== "Buildings" || (b.__stubR === undefined && Math.abs(b.x) > 50)) continue;
            var right = b.__stubR !== undefined ? b.__stubR : b.x + b.width, x0 = b.__stubR !== undefined ? b.__stubX0 : b.x;
            var west = 0; for (var k = 0; k < W.q.length; k++) { var m = W.q[k]; if (m && m.visible && m.width > 3 && m.x < west && m.x + m.width > x0 && m.y <= b.y && m.y + m.height >= b.y + b.height) west = m.x; }
            if (west > -200) continue;
            if (O && O.rigs) for (var g = 0; g < O.rigs.length; g++) { var rg = O.rigs[g], bx = rg && !rg.bare && rg.which === "west" && rg.box; if (!bx || !(bx[2] < 1e8)) continue;
                if (bx[1] < b.y + b.height && bx[3] > b.y && bx[2] + RIG_GAP > west) { west = Math.min(x0, bx[2] + RIG_GAP); S.stubRig = 1; } }
            if (b.__stubR !== undefined && Math.abs(b.x - west) < 1) continue;
            b.__stubR = right; b.__stubX0 = x0; b.x = west; b.width = right - west; if (b.P) b.P(); rt.X = true; S.stubs = (S.stubs || 0) + 1; }
    }
    setInterval(function () { var rt = rtOf(); if (rt && rt.S && rt.wa) { try { bridgeTop(rt); } catch (e) { S.err = "bridgeTop: " + e; } try { bridgeStub(rt); } catch (e) { S.err = "bridgeStub: " + e; } } }, 500);

    // ---- swim speed and stamina: the game's own stamina bar ($spr_stam 0-100, HUD t1590; round 31's sprint) ---------------------------------
    //   swimming -S.drainSwim / s (100 -> 0 in 40 s), the sprint key held (its $spr_want) S.speedSprint and -S.drainSprint / s (land sprint's
    //   12.5), floating still +S.regenFloat / s; at 0 the swimmer is tired: S.speedTired until the bar is back at S.tiredUntil, and the
    //   native sprint lock ($spr_lock, released at 100) is set. $spr_wait held at 0.8 so the native land regen waits.
    S.speedSprint = 0.8; S.speedTired = 0.3; S.drainSwim = 2.5; S.drainSprint = 12.5; S.regenFloat = 5; S.tiredUntil = 25;
    S.tired = false; S.mode = "land"; S.stam = 100; S.lastT = 0;
    // (12-20, the user: "player footsteps can be heard when swimming") the game's footsteps (run_* / concrete_ / forest_ / road_ / sand_ / snow_run_*,
    // swamp_step_*, wood_1-4: PlayAtObjectByName on the survivor t181 / t193) are not played while this survivor is in the water (swim / float /
    // sprint / tired / wade - its own water sounds play) - through MDZNet's Audio wrapper (window.MDZSoundFilter), so they are not sent either
    var STEP_RE = /^(run_\d|concrete_run_|forest_run_|road_run_|sand_run_|snow_run_|swamp_step_|wood_\d)/i, OWN_T = { t181: 1, t193: 1 };
    S.stepsMuted = 0;
    window.MDZSoundFilter = (function (prev) { return function (name, ty) {
        if (S.mode !== "land" && S.mode !== "moto" && STEP_RE.test(name) && (!ty || OWN_T[ty.name])) { S.stepsMuted++; return false; }
        return prev ? prev(name, ty) : true; }; })(window.MDZSoundFilter);
    function stamina(rt, now, moving) {
        var dt = S.lastT ? Math.min(0.1, Math.max(0, (now - S.lastT) / 1000)) : 0; S.lastT = now;
        var st = getG(rt, "spr_stam"), want = getG(rt, "spr_want") === 1, lock = getG(rt, "spr_lock") === 1;
        if (st <= 0) S.tired = true; else if (st >= S.tiredUntil) S.tired = false;
        var sprint = moving && want && !lock && !S.tired && st > 0;
        st += dt * (moving ? -(sprint ? S.drainSprint : S.drainSwim) : S.regenFloat);
        st = Math.max(0, Math.min(100, st));
        if (st <= 0) { S.tired = true; setG(rt, "spr_lock", 1); setG(rt, "spr_toggle", 0); }
        setG(rt, "spr_stam", st); setG(rt, "spr_wait", 0.8); setG(rt, "spr_on", 0);
        S.stam = st; S.mode = S.tired ? "tired" : sprint ? "sprint" : moving ? "swim" : "float";
        return S.tired ? S.speedTired : sprint ? S.speedSprint : S.speed;
    }

    // ---- sounds (DayZ's: media/mdz_sw_*.ogg) ------------------------------------------------------------------------------------------
    // (round 79, 12-22) the user's own sounds (ElevenLabs, tools/round79/make-r79swimsnd.cjs) replace the DayZ ones: 5 sprint, 7 wade, and
    // the out-of-breath sound in a woman's voice (tiredf) for the female survivors (the skins Kate, Aika, Jasmine, the Scientist)
    var SND = { stroke: 6, sprint: 5, wade: 7, enter: 4, tired: 3, tiredf: 3 }, sndLast = {};
    var FEMALE_SKIN = /player_skin_(kate|aika|jasmine|scientist)-/, femT = null, femAt = 0;
    function female() {
        var r = rtOf(); if (!r || !r.S) return false; var now = Date.now();
        if (!femT || now - femAt > 10000) { femAt = now; femT = [];   // the skin types (one per character): found by their sheet, once in a while
            for (var i = 0; i < r.S.length; i++) { var t = r.S[i]; if (!t || !t.q || !t.q.length) continue; var o = t.q[0], a = o && o.ab, f = a && a.frames && a.frames[0];
                if (f && FEMALE_SKIN.test(String(f.Ni || ""))) femT.push(t); } }
        for (var j = 0; j < femT.length; j++) { var q = femT[j].q || []; for (var k = 0; k < q.length; k++) if (q[k] && q[k].C && q[k].C.name === "player") return true; }
        return false;
    }
    function sound(kind, db, x, y) {
        if (!S.soundOn || typeof window.MDZPlaySound !== "function") return;
        if (kind === "tired" && female()) kind = "tiredf";
        var n = "mdz_sw_" + kind + "_" + (1 + Math.floor(Math.random() * SND[kind]));
        if (window.MDZPlaySound(n, db, x, y)) { S.sounds[kind] = (S.sounds[kind] || 0) + 1; S.lastSound = n; }
    }
    function every(kind, ms, now) { if (now - (sndLast[kind] || 0) < ms) return false; sndLast[kind] = now; return true; }

    // ---- the water's look: native rings / shadow (+ the shader's pixel rings and splashes when it is on) ------------------------------------
    var FX = [], tex = { glw: null, ring: null, shadow: null };
    S.fx = FX;
    function shaderOn() { try { var M = window.MDZLighting; return !!(M && M.yamato && M.yamato.on && M.yamato.on()); } catch (e) { return false; } }
    // (12-16, the user: "add native water waves or ripples to the brdm2 and further new aquatic vehicles soon. for now only brdm2") a
    // vehicle on the water: native pixel rings (the swimmers' atlas) from the vehicle's body box, drawn on the water under every hull - at the
    // first layer after Water (aquaLayer), with or without the shader. AQUA: the body types (t1365 = the BRDM-2's invisible body box) ->
    // [half length: the stern / bow ring spots, half width: the bow's two sides] = half the DRAWN hull (the BRDM-2's art ~122 x 38 px; its
    // body box is only 91 x 41: rings put by the box were hidden under the hull). A new boat: one line here.
    var AQUA = { 1365: [60, 20] }, CFX = [], aqua = {};
    S.aqua = { types: AQUA, fx: CFX, made: 0, drawn: 0, wet: 0 };
    // (a ring's own spot on the sand - the stern still ashore, the bow at the bank - is not drawn: only on water tiles)
    function cring(x, y, r0, r1, life, a) { var rt = rtOf(); if (rt && !waterPt(rt, x, y)) return; S.aqua.made++; if (CFX.length > 120) CFX.shift(); CFX.push({ x: x, y: y, r0: r0, r1: r1, life: life, a: a, t: Date.now() }); }
    // a water tile at a point (the strips' own tiles, as mdz_lighting.js waterAt: the box overlap of wetHere is too coarse for a hull - a
    // BRDM-2 parked on the shore read as afloat); not on a rig / a bridge
    function waterPt(rt, x, y) { var W = rt.S[208]; if (!W || !W.q) return false; if (window.MDZOilRig && typeof MDZOilRig.notWater === "function" && MDZOilRig.notWater(x, y)) return false; if (window.MDZBoat && MDZBoat.dry && MDZBoat.dry(x, y)) return false;
        for (var i = 0; i < W.q.length; i++) { var m = W.q[i]; if (!m || !m.visible || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== "function") continue;
            var ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic))); if (!ch) continue; if (ch.Xl) ch.Xl();
            for (var k = 0; k < (ch.Ec || []).length; k++) { var q = ch.Ec[k], b = q.Ta; if (q.id !== -1 && x >= b.left + m.x && x < b.right + m.x && y >= b.top + m.y && y < b.bottom + m.y) return true; } }
        return false; }
    S.waterPt = function (x, y) { var rt = rtOf(); return rt ? waterPt(rt, x, y) : false; };
    function aquaTick(rt, now) {
        var seen = {};
        Object.keys(AQUA).forEach(function (tk) { var T = rt.S[+tk]; if (!T || !T.q) return; var K = AQUA[tk];
            T.q.forEach(function (c) { if (!c || !isFinite(c.x) || (c.x < 0 && c.y < 0)) return; var a = aqua[c.uid]; seen[c.uid] = 1;
                if (!a) { aqua[c.uid] = { x: c.x, y: c.y, d: 0, idle: now, wet: false, ux: 0, uy: 1 }; return; }
                var dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy); a.x = c.x; a.y = c.y; if (d > 60) { a.d = 0; return; }   // (a jump: placed again)
                var wet = waterPt(rt, c.x, c.y) && !onBridge(rt, c);
                if (wet && !a.wet) { cring(c.x, c.y + 4, 30, 44, 1.6, 0.75); cring(c.x - K[0] * 0.9, c.y + 2, 8, 32, 1.3, 0.65); cring(c.x + K[0] * 0.9, c.y + 2, 8, 32, 1.3, 0.65); }   // (into the water: a splash of rings)
                a.wet = wet; if (!wet) return; S.aqua.wet++;
                if (d > 0.3) { a.ux = dx / d; a.uy = dy / d; a.d += d;
                    if (a.d >= 12) { a.d = 0; var ux = a.ux, uy = a.uy, L = K[0], W = K[1];
                        cring(c.x - ux * L * 1.0, c.y - uy * L * 1.0 + 2, 8, 40, 1.6, 0.65);   // the wake behind
                        cring(c.x + ux * L * 0.75 - uy * W * 1.3, c.y + uy * L * 0.75 + ux * W * 1.3 + 2, 4, 22, 0.9, 0.6);   // the bow waves, both sides
                        cring(c.x + ux * L * 0.75 + uy * W * 1.3, c.y + uy * L * 0.75 - ux * W * 1.3 + 2, 4, 22, 0.9, 0.6); }
                    a.idle = now; }
                else if (now - a.idle > 1600) { a.idle = now; cring(c.x, c.y + 3, 36, 44, 2.0, 0.5); cring(c.x - a.ux * K[0] * 0.9, c.y - a.uy * K[0] * 0.9 + 3, 10, 28, 1.8, 0.5); cring(c.x + a.ux * K[0] * 0.9, c.y + a.uy * K[0] * 0.9 + 3, 10, 28, 1.8, 0.5); }   // (afloat, still: it bobs - the water line and both ends)
            }); });
        for (var u in aqua) if (!seen[u]) delete aqua[u];
        for (var f = CFX.length - 1; f >= 0; f--) if (now - CFX[f].t > CFX[f].life * 1000) CFX.splice(f, 1);
    }
    function drawAqua(glw) { if (!CFX.length || !makeTex(glw)) return; if (typeof glw.ld === "function") glw.ld(0); if (typeof glw.ay === "function") glw.ay();
        var now = Date.now(), k = 0; for (var i = 0; i < CFX.length; i++) { var q = CFX[i], u = (now - q.t) / 1000 / q.life; if (u >= 1 || u < 0) continue;
            ringQuad(glw, q.x, q.y, q.r0 + (q.r1 - q.r0) * Math.sqrt(u), q.a * Math.ceil(Math.pow(1 - u, 1.2) * 4) / 4); k++; }
        S.aqua.drawn = k; }
    function ring(x, y, r0, r1, life, a) { S.ringsMade = (S.ringsMade || 0) + 1; if (FX.length > 90) FX.shift(); FX.push({ x: x, y: y, r0: r0, r1: r1, life: life, a: a, t: Date.now() }); }
    function makeTex(glw) {
        if (tex.glw === glw && tex.ring) return true;
        if (!glw || typeof glw.fd !== "function") return false;
        var c = ringAtlas();
        var d = document.createElement("canvas"); d.width = 64; d.height = 32; var h = d.getContext("2d");
        var gr = h.createRadialGradient(32, 16, 2, 32, 16, 30); gr.addColorStop(0, "rgba(2,10,14,1)"); gr.addColorStop(0.5, "rgba(2,10,14,0.7)"); gr.addColorStop(1, "rgba(2,10,14,0)");
        h.setTransform(1, 0, 0, 0.5, 0, 8); h.fillStyle = gr; h.beginPath(); h.arc(32, 16, 30, 0, 6.2832); h.fill();
        try { tex.ring = glw.fd(c, false, false); tex.shadow = glw.fd(d, false, true); tex.glw = glw; } catch (e) { S.err = String(e); return false; }
        return true;
    }
    // (round 72, the user: "make the ripples for the swimming more noticable and pixel fitting the game style") the rings are pixel art:
    // one 1-px ellipse per radius RING_MIN..RING_MAX (rx = r, ry = r * 0.55, the old 2r x 1.1r shape) baked in a row of RING_CW x RING_CH
    // cells, light on the top arc and a darker teal on the bottom one (the water's own shading), a second inner arc under the bigger ones;
    // drawn at 1:1 game pixels on whole-pixel spots (nearest sampling) and about twice as strong as v7's soft rings. The radius steps a
    // pixel at a time as it grows - the game's own pixel animation look.
    // (12-16) up to 44 for the BRDM-2's rings around its hull (43 cells x 92 = 3956 px wide: under a phone GPU's 4096)
    var RING_MIN = 2, RING_MAX = 44, RING_CW = 92, RING_CH = 52;
    function ringAtlas() {
        var n = RING_MAX - RING_MIN + 1, c = document.createElement("canvas"); c.width = RING_CW * n; c.height = RING_CH;
        var g = c.getContext("2d"), im = g.createImageData(c.width, c.height), D = im.data;
        var put = function (x, y, col, a) { if (x < 0 || y < 0 || x >= c.width || y >= c.height) return; var o = (y * c.width + x) * 4; if (D[o + 3] >= a) return; D[o] = col[0]; D[o + 1] = col[1]; D[o + 2] = col[2]; D[o + 3] = a; };
        var TOP = [232, 246, 248], BOT = [150, 196, 204];
        for (var i = 0; i < n; i++) {
            var r = RING_MIN + i, rx = r, ry = Math.max(1, Math.round(r * 0.55)), ox = i * RING_CW + RING_CW / 2, oy = RING_CH / 2;
            var ins = function (x, y, a, b) { var u = (x + 0.5) / a, v = (y + 0.5) / b; return u * u + v * v <= 1; };
            for (var y = -ry - 1; y <= ry; y++) for (var x = -rx - 1; x <= rx; x++) {
                if (!ins(x, y, rx, ry)) continue;
                if (ins(x + 1, y, rx, ry) && ins(x - 1, y, rx, ry) && ins(x, y + 1, rx, ry) && ins(x, y - 1, rx, ry)) continue;
                var top = y < 0; put(ox + x, oy + y, top ? TOP : BOT, top ? 255 : 210);
            }
            if (r >= 9) {   // the inner arc (the bottom 2/3 only, 2 px in): a ring of the water lifting
                var ix = rx - 2, iy = Math.max(1, ry - 2);
                for (var y2 = 0; y2 <= iy; y2++) for (var x2 = -ix - 1; x2 <= ix; x2++) {
                    if (!ins(x2, y2, ix, iy)) continue;
                    if (ins(x2 + 1, y2, ix, iy) && ins(x2 - 1, y2, ix, iy) && ins(x2, y2 + 1, ix, iy)) continue;
                    if (Math.abs(x2) < ix * 0.55) put(ox + x2, oy + y2, BOT, 120);
                }
            }
        }
        g.putImageData(im, 0, 0); return c;
    }
    function ringQuad(glw, x, y, r, a) {
        var i = Math.max(0, Math.min(RING_MAX - RING_MIN, Math.round(r) - RING_MIN)), W = RING_CW * (RING_MAX - RING_MIN + 1);
        rect.left = i * RING_CW / W; rect.right = (i + 1) * RING_CW / W; rect.top = 0; rect.bottom = 1;
        var l = Math.round(x) - RING_CW / 2, t = Math.round(y) - RING_CH / 2;
        glw.wc(tex.ring); glw.Oe(a);
        glw.Cd(l, t, l + RING_CW, t, l + RING_CW, t + RING_CH, l, t + RING_CH, rect);
    }
    function quad(glw, t, x, y, w, h, a) {
        rect.left = 0; rect.top = 0; rect.right = 1; rect.bottom = 1;
        glw.wc(t); glw.Oe(a);
        glw.Cd(x - w / 2, y - h / 2, x + w / 2, y - h / 2, x + w / 2, y + h / 2, x - w / 2, y + h / 2, rect);
    }
    var fxFrame = -1, frameNo = 0;
    function drawWater(glw, s, sc) {
        if (!makeTex(glw)) return;
        // the swimmer's shadow: the body lies in the water - a soft dark patch under it
        // (a wader stands: the game draws no shadow under people - the shader casts theirs)
        if (s.deep) { quad(glw, tex.shadow, s.x + 2 * sc, s.y + 4 * sc, 32 * sc, 16 * sc, 0.6); S.shadows++; }
        if (fxFrame === frameNo) return; fxFrame = frameNo;
        var now = Date.now(), k = 0;
        for (var i = 0; i < FX.length; i++) {
            var q = FX[i], u = (now - q.t) / 1000 / q.life; if (u >= 1 || u < 0) continue;
            var r = q.r0 + (q.r1 - q.r0) * Math.sqrt(u);
            ringQuad(glw, q.x, q.y, r, q.a * Math.ceil(Math.pow(1 - u, 1.2) * 4) / 4); k++;
        }
        S.fxDrawn = k;
    }

    // ---- per frame: who is in the water, deep or not; the walls; the Ural ----------------------------------------------------------------
    function dirOfAnim(o) { var n = o && o.cur_animation && o.cur_animation.name || ""; var m = /_(down|up|left|right)$/.exec(n); return m ? m[1] : null; }
    var cars = {};
    function frame(rt, glw) {
        frameNo++;
        if (!rt || !rt.wa || rt.wa.name !== "Map") return;
        if (!ripTex && img.complete && img.naturalWidth && glw && glw.fd) { try { ripTex = glw.fd(img, false, false); } catch (e) { S.err = String(e); } }
        var now = Date.now(), sw = [];
        refreshBoxes(rt, now);
        for (var f = FX.length - 1; f >= 0; f--) if (now - FX[f].t > FX[f].life * 1000) FX.splice(f, 1);
        var walls = wallsOn(rt), shader = shaderOn(), ML = window.MDZLighting && window.MDZLighting.swim;
        // the BRDM-2 (t1365) in the water: never onto nothing (its own position put back if the solid test let it)
        var CB = rt.S[1365];
        if (CB && CB.q) for (var c = 0; c < CB.q.length; c++) { var car = CB.q[c], ct = cars[car.uid];
            if (ct && ct.sea && walls && holdBack(car, ct.x, ct.y, 54)) S.carBacks++;
            cars[car.uid] = { x: car.x, y: car.y, sea: inStrip(car.x, car.y), t: now }; }
        for (var cu in cars) if (now - cars[cu].t > 3000) delete cars[cu];
        try { aquaTick(rt, now); } catch (e) { S.err = "aqua: " + (e && e.stack || e); }
        var me = null, p = rt.S[181] && rt.S[181].q[0];
        if (S.on) {
            me = rt.S[193] && rt.S[193].q[0];
            // (12-15 OilRig) "not parked off the map" (both < 0, as the ground boxes above) - not x > 0: the west rig's sea lies at x < 0
            if (me && !(me.x < 0 && me.y < 0) && !(window.MDZBell && window.MDZBell.boarded)) sw.push({ key: "me", o: me });   // (aboard the Bell 47G: in the air, no walls, no swimming)
            var RS = rt.S[1466]; if (RS && RS.q) RS.q.forEach(function (o) { if (!(o.x < 0 && o.y < 0)) sw.push({ key: "r" + o.uid, o: o }); });
            // (round 78 A9) the character NPCs near the survivor here (each machine draws its own view)
            if (me) Object.keys(NPC_T).forEach(function (ti) { var T = rt.S[ti]; if (T && T.q) T.q.forEach(function (o) { if (o.x < 0 && o.y < 0 || o.__mdzPuppet || Math.abs(o.x - me.x) > NPC_R || Math.abs(o.y - me.y) > NPC_R) return; if (o.cc && Number(o.cc[4]) <= 0 && ti != 529) return; sw.push({ key: "n" + o.uid, o: o, npc: true }); }); });
        }
        var live = [], wade = [];
        sw.forEach(function (s) {
            var tr = track[s.key] || (track[s.key] = { x: s.o.x, y: s.o.y, k: 0, t: now, dir: "down", wet: false, deep: false, dry: 0, d: 0, idle: 0, step: 0 });
            var o = s.o, isMe = s.key === "me";
            var riding = isMe && getG(rt, "player_moto") === 1, inCar = (isMe && p && Number(p.cc[46]) > 0) || (s.npc && aboardBoat(o));   // (last list 12-23: a companion seated in the rubber boat is not swimming)
            // the void wall, after the fact (a jump the solid test did not see)
            if (isMe && walls && seaCtx(tr) && holdBack(o, tr.x, tr.y, S.ahead)) S.wallBacks++;
            if (isMe && !inCar) subHold(rt, o, tr.x, tr.y);   // (round 72 b: the submarine's hull)
            // (last list 12-23, the user: "player can walk through the bridge from outside the fence swimming into the bridge walking") one who swam in
            // under a river bridge stays under it: a step from under the deck on to its planks out of the river (along the road) is taken back - out only
            // the way into the water (net/mdz_river.js MDZRiver.onPlanks / boatWet)
            if ((isMe || s.npc) && tr.under && !riding && !inCar && window.MDZRiver && MDZRiver.onPlanks && MDZRiver.boatWet && !MDZRiver.boatWet(o.x, o.y) && MDZRiver.onPlanks(o.x, o.y) && !MDZRiver.offDeck(o.x, o.y)) {
                o.x = tr.x; o.y = tr.y; if (o.P) o.P(); S.deckHolds = (S.deckHolds || 0) + 1; }
            var wetNow = !riding && !inCar && wetHere(rt, o) && !onBridge(rt, o);
            // (fourth batch Q1) the river runs on under a road bridge (see-only water, net/mdz_river.js): off the deck's planks in it = in the river
            if (!wetNow && !riding && !inCar && window.MDZRiver && MDZRiver.offDeck && MDZRiver.offDeck(o.x, o.y)) wetNow = true;
            var deepNow = false;
            // (round 79, the user: "wheres the river bridge image? ... also if its able to let the player go through under it") under a river's road
            // bridge (net/mdz_river.js leaves the road's land in the river: walkers and cars cross on the deck, a boat passes under - MDZRiver.boatWet)
            // a swimmer coming down the river stays in the water under the deck, out of sight (the deck is over them); one who walks in from the road
            // walks over it. Out at the bank beyond the deck: on land again. (Q19) From the water (wading too: by the deck the water is shallow
            // to the swim test) - the rails do not stop a swimmer, and one who swam in stays under
            var underNow = false;
            if (!wetNow && !riding && !inCar && (tr.wet || tr.under) && window.MDZRiver && MDZRiver.boatWet && MDZRiver.boatWet(o.x, o.y)) { wetNow = true; underNow = true; }
            if (underNow !== !!tr.under) { tr.under = underNow; if (isMe) S.unders = (S.unders || 0) + (underNow ? 1 : 0); }
            if (wetNow) {
                var D = S.deepPx, n = 0;
                // (a point at the sea's end - nothing within 40 px past it - counts as water: the swimmer held at the wall still swims)
                var dp = function (sx, sy) { var px = o.x + sx * D, py = o.y + sy * D; return wetAt(rt, o, px, py) || S.isVoid(px, py) || S.isVoid(px + sx * 40, py + sy * 40); };
                if (dp(1, 0)) n++; if (dp(-1, 0)) n++; if (dp(0, 1)) n++; if (dp(0, -1)) n++;
                deepNow = underNow || (tr.deep ? n >= 2 : n >= 4);
            }
            if (wetNow) { tr.dry = now; } else if (tr.wet && now - tr.dry < 150) { wetNow = true; deepNow = tr.deep; }
            var wasDeep = tr.deep; tr.wet = wetNow; tr.deep = wetNow && deepNow;
            o.__swimWet = wetNow;   // (Q19) the rails' solid test (rt.Dd above)
            var dx = o.x - tr.x, dy = o.y - tr.y;
            if (isMe) {
                // (v6, the user: "cant shoot, cant sneak, and the swim speed, stamina") $swim_on: tools/swim/swim-patch.cjs refuses firing /
                // throwing / sneak / the native sprint while it is 1 - only while swimming (a wader still fights)
                setG(rt, "swim_on", tr.deep ? 1 : 0);
                if (!inCar) subTouch(rt, o, tr.deep);   // (round 72 b)
                var fct = tr.deep ? stamina(rt, now, Math.abs(dx) + Math.abs(dy) > 0.05) : tr.wet ? S.wadeSpeed : 1;
                if (!tr.deep) { S.mode = tr.wet ? "wade" : riding ? "moto" : "land"; S.lastT = now; }
                // slower in the water (the move since the last frame scaled; a jump - a teleport - left alone)
                if (fct !== 1 && Math.abs(dx) + Math.abs(dy) < 40 && (dx || dy)) { o.x = tr.x + dx * fct; o.y = tr.y + dy * fct; o.P && o.P(); dx *= fct; dy *= fct; }
                // the Ural: into the water -> off it (pushed back onto the last dry place first when it got in)
                if (!riding) tr.rh = null;
                if (riding) {
                    var inW = wetHere(rt, o) && !onBridge(rt, o);
                    // a trail of dry places (the bike's front touches the sea a little before the rider's tile does: the place put back
                    // on is the newest one at least 32 px behind, so a remount there starts clear of the water)
                    if (!inW && now - (S.motoHit || 0) > 250) {
                        var rh = tr.rh || (tr.rh = []), lp = rh[rh.length - 1];
                        if (!lp || Math.abs(lp[0] - o.x) + Math.abs(lp[1] - o.y) > 4) { rh.push([o.x, o.y]); if (rh.length > 30) rh.shift(); }
                        tr.rx = o.x; tr.ry = o.y;
                        for (var ri = rh.length - 1; ri >= 0; ri--) if (Math.abs(rh[ri][0] - o.x) + Math.abs(rh[ri][1] - o.y) >= 32 && Math.abs(rh[ri][0] - o.x) + Math.abs(rh[ri][1] - o.y) < 140) { tr.rx = rh[ri][0]; tr.ry = rh[ri][1]; break; }
                    }
                    if ((inW || now - (S.motoHit || 0) < 250) && now - (S.motoT || 0) > 1000) {
                        // off the bike, the rider and the bike back on the last dry place (a remount there must not throw him off again)
                        var bk = null, bd = 60, BQ = rt.S[1892] && rt.S[1892].q || [];
                        for (var bi = 0; bi < BQ.length; bi++) { var bb = BQ[bi], dd = Math.abs(bb.x - o.x) + Math.abs(bb.y - o.y); if (!bb.__mdzPuppet && dd < bd) { bd = dd; bk = bb; } }
                        S.motoT = now; S.motoOffs++;
                        try { c2_callFunction("r71_moto_off", []); } catch (e) { S.err = String(e); }
                        if (tr.rx !== undefined) { o.x = tr.rx; o.y = tr.ry; o.P && o.P(); if (bk) { bk.x = tr.rx; bk.y = tr.ry; bk.P && bk.P(); } }
                    }
                }
                if (tr.deep !== wasDeep) sound("enter", tr.deep ? -6 : -10, o.x, o.y);
            }
            var moving = Math.abs(dx) + Math.abs(dy) > 0.05, dist = Math.sqrt(dx * dx + dy * dy);
            if (moving) tr.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
            tr.x = o.x; tr.y = o.y;
            // (the user: "it should only animation when player is moving") the stroke advances only while moving; still = held
            if (!moving) tr.t = now; else if (now - tr.t > S.frameMs) { tr.k = (tr.k + 1) % 4; tr.t = now; }
            // the water's answer: rings, the V of a wake, splashes; sounds for our own
            if (tr.wet && dist < 40 && !tr.under) {
                var ux = dist > 0 ? dx / dist : 0, uy = dist > 0 ? dy / dist : 0;
                if (tr.deep) {
                    tr.d += dist;
                    if (moving && tr.d > 20) { tr.d = 0;
                        ring(o.x, o.y + 2, 4, shader ? 20 : 18, shader ? 1.2 : 1.0, shader ? 0.6 : 0.62);
                        ring(o.x - ux * 10 - uy * 7, o.y - uy * 10 + ux * 7, 2, 10, 0.75, 0.45); ring(o.x - ux * 10 + uy * 7, o.y - uy * 10 - ux * 7, 2, 10, 0.75, 0.45);
                        if (shader && ML) { try { ML.ring(o.x - ux * 6, o.y - uy * 6, 26, 1.8); } catch (e) { } } }
                    if (!moving && now - tr.idle > 1500) { tr.idle = now; ring(o.x, o.y + 2, 7, 20, 1.8, 0.5); if (shader && ML) { try { ML.ring(o.x, o.y, 22, 2.4); } catch (e) { } } }
                    if (moving && shader && ML && now - (tr.splash || 0) > 420) { tr.splash = now; try { ML.splash(o.x + ux * 7, o.y + uy * 7, ux, uy, 3); } catch (e) { } }
                    if (isMe && moving) { var m = S.mode; if (every("stroke", m === "sprint" ? 950 : m === "tired" ? 1800 : 1300, now)) sound(m === "sprint" ? "sprint" : "stroke", m === "tired" ? -12 : -8, o.x, o.y); }
                    if (isMe && S.tired && every("tired", 3200, now)) sound("tired", -6, o.x, o.y);
                } else {
                    tr.step += dist;
                    if (moving && tr.step > 16) { tr.step = 0; ring(o.x, o.y + 12, 2, shader ? 11 : 10, 0.65, 0.5); if (shader && ML && Math.random() < 0.4) { try { ML.splash(o.x, o.y + 12, ux, uy, 2); } catch (e) { } } }
                    if (isMe && moving && every("wade", 430, now)) sound("wade", -10, o.x, o.y);
                }
            }
            if (tr.deep) live.push({ key: s.key, x: o.x, y: o.y, dir: tr.dir, k: tr.k, moving: moving, deep: true, under: !!tr.under });
            else if (tr.wet) wade.push({ key: s.key, x: o.x, y: o.y, dir: tr.dir, k: tr.k, moving: moving, deep: false });
        });
        S.swimmers = live; S.waders = wade;
        // the doll pieces on someone in the water: every instance of the doll layers standing on them (all pieces share the body's x / y)
        var next = [];
        if (live.length || wade.length) {
            var Ls = []; rt.S.forEach(function (t) { if (!t || !t.q) return; for (var i = 0; i < t.q.length; i++) { var L = t.q[i].C; if (L && Ls.indexOf(L) < 0 && /^(player|Survivors|s_|S_)/.test(L.name || "")) Ls.push(L); } });   // (round 78: + the NPC doll layers Survivors / s_* / S_*)
            Ls.sort(function (p, q) { return p.index - q.index; });
            live.concat(wade).forEach(function (s) {
                var top = null, group = [];
                Ls.forEach(function (L) {
                    (L.q || []).forEach(function (o) {
                        if (!o.visible || Math.abs(o.x - s.x) > 6 || Math.abs(o.y - s.y) > 6) return;
                        // a wader: only the lowest piece is ours (the water under them first, then its own draw)
                        if (!s.deep && group.length) return;
                        o.__sw = { s: s, uid: o.uid, top: false, lead: false, group: null, hide: s.deep && isWeaponLayer(L) }; o.nb = swimNb; next.push(o);
                        if (!isWeaponLayer(L)) { top = o; group.push(o); }
                    });
                });
                if (top && s.deep) top.__sw.top = true;
                // (the user: "down ... i cant even see my head") the gear layers draw after the skin, so a layer's body-behind piece
                // (the turned back view, "back" in the recipe) would cover the skin's head: the LOWEST doll piece draws every layer's
                // behind pieces first, then each layer draws only its front pieces
                if (group.length) { group[0].__sw.lead = true; group[0].__sw.group = group; }
            });
        }
        marked.forEach(function (o) { if (next.indexOf(o) < 0 && o.nb === swimNb) { delete o.nb; o.__sw = null; } });
        marked = next; S.drawn = 0; S.ripples = 0; S.shadows = 0;
    }

    // ---- the swim draw of one doll piece ------------------------------------------------------------------------------------------------
    function turn(rot, u, v) { return rot === 180 ? [30 - u, 30 - v] : rot === 90 ? [30 - v, u] : rot === -90 ? [v, 30 - u] : [u, v]; }
    // a canvas point of a piece / ripple: the whole 30 x 30 canvas turned (90 = clockwise), moved by shift, mirrored (x -> 30 - x)
    function place(rot, sh, mirror, u, v) { var t = turn(rot, u, v), x = t[0] + sh[0], y = t[1] + sh[1]; return mirror ? [30 - x, y] : [x, y]; }
    function swimNb(glw) {
        var w = this.__sw;
        if (!w || w.uid !== this.uid) { if (this.nb === swimNb) delete this.nb; return Object.getPrototypeOf(this).nb.call(this, glw); }
        var s = w.s, sc = this.mc && this.mc.width ? Math.abs(this.width) / this.mc.width : 1;
        // (round 79) under a river's bridge deck: not seen - (r79deck, 12-23, the user: "... when player on boat or swimming goes though under the bridge it
        // fades") unless this screen's own survivor is under that deck too: net/mdz_river.js then shows the deck's twin over the people, faded like a roof
        if (s.under && !(window.MDZRiver && typeof MDZRiver.seeUnder === "function" && MDZRiver.seeUnder(s.x, s.y))) return;
        if (w.lead) { try { drawWater(glw, s, sc); } catch (e) { S.err = String(e && e.stack || e); } }
        if (!s.deep) return Object.getPrototypeOf(this).nb.call(this, glw);
        if (w.hide) return;
        var pose = R.poses[s.dir] || R.poses.down, k = s.k, self = this;
        if (w.lead && w.group) w.group.forEach(function (g) { if (g.__sw && g.__sw.s === s && g.nb === swimNb) drawPieces(g, pose, k, true, glw); });
        drawPieces(this, pose, k, false, glw);
        var W = function (cx, cy) { return [self.x + (cx - SKX) * sc, self.y + (cy - SKY) * sc]; };
        if (w.top && ripTex && pose.ripple) {
            var rp = pose.ripple, src = rp.src[k], at = rp.at[k], iw = img.naturalWidth, ih = img.naturalHeight;
            // (the user's guide: the sides use the UP ripple turned with the body, flipped for left) its box in the unturned pose, its
            // texture corners tl, tr, br, bl through the same turn / shift / mirror as the body
            rect.left = src[0] / iw; rect.right = src[2] / iw; rect.top = src[1] / ih; rect.bottom = src[3] / ih;
            var rsh = rp.shift ? rp.shift[k] : [0, 0], BW = src[2] - src[0], BH = src[3] - src[1];
            var c = function (u, v) { var t = place(rp.rot || 0, rsh, rp.mirror, at[0] + u, at[1] + v); return W(t[0], t[1]); };
            var q = [c(0, 0), c(BW, 0), c(BW, BH), c(0, BH)];
            glw.wc(ripTex); glw.Oe(this.opacity);
            glw.Cd(q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1], rect);
            S.ripples++;
        }
    }
    // the pieces of one doll instance from its own type's run frames: back = only the recipe's "back" pieces, else only the others
    // (a dyed helmet / vest: its own colour under the pieces - net/mdz_dye.js)
    function drawPieces(self, pose, k, back, glw) { var D = window.MDZDye; if (D && D.ctx && self.__dye) D.ctx(self, function () { drawPieces0(self, pose, k, back, glw); }); else drawPieces0(self, pose, k, back, glw); }
    function drawPieces0(self, pose, k, back, glw) {
        var am = anims(self.type);
        var sc = self.mc && self.mc.width ? Math.abs(self.width) / self.mc.width : 1;
        var W = function (cx, cy) { return [self.x + (cx - SKX) * sc, self.y + (cy - SKY) * sc]; };
        pose.pieces.forEach(function (pc) {
            if (!!pc.back !== back) return;
            var a = am[pc.anim]; if (!a || !a.frames || !a.frames.length) return;
            var f = a.frames[pc.kmap[k] % a.frames.length]; if (!f || !f.O || !f.width) return;
            // (v5: a piece may be a list of rectangles per frame - "rects", the down pose's masks from the user's example, tools/swim/
            //  swim-masks.py: the front torso a hole, only the back view's legs - else one rectangle "src")
            (pc.rects ? pc.rects[k] || [] : [pc.src]).forEach(function (src) { drawRect(self, f, pc, src, k, W, glw); });
        });
    }
    function drawRect(self, f, pc, src, k, W, glw) {
            var ox = f.Mc * f.width - SKX, oy = f.Nc * f.height - SKY;
            var fx0 = Math.max(0, src[0] + ox), fy0 = Math.max(0, src[1] + oy), fx1 = Math.min(f.width, src[2] + ox), fy1 = Math.min(f.height, src[3] + oy);
            if (fx1 <= fx0 || fy1 <= fy0) return;
            var cx0 = fx0 - ox, cy0 = fy0 - oy, cx1 = fx1 - ox, cy1 = fy1 - oy, sh = pc.shift[k] || [0, 0];
            var C = f.Ct, L0 = 0, T0 = 0, R0 = 1, B0 = 1; if (f.jk && C) { L0 = C.left; T0 = C.top; R0 = C.right; B0 = C.bottom; }
            rect.left = L0 + fx0 / f.width * (R0 - L0); rect.right = L0 + fx1 / f.width * (R0 - L0); rect.top = T0 + fy0 / f.height * (B0 - T0); rect.bottom = T0 + fy1 / f.height * (B0 - T0);
            var P = function (u, v) { var t = place(pc.rot, sh, pc.mirror, u, v); return W(t[0], t[1]); };
            var tl = P(cx0, cy0), tr = P(cx1, cy0), br = P(cx1, cy1), bl = P(cx0, cy1);
            glw.wc(f.O); glw.Oe(self.opacity * (pc.alpha || 1));
            glw.Cd(tl[0], tl[1], tr[0], tr[1], br[0], br[1], bl[0], bl[1], rect);
            S.drawn++;
    }
})();
