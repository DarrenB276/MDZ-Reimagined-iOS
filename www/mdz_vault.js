// mdz_vault.js - the oil-rig key chain (round 78 C, 3.0.0-mp29a, 2026-12-20). Data side: patch 97zzz-r78keys (keys 868-874, the machine / dropbox
// types, $vault_near / $vault_btn / $vault_state, the key button, the key drops of the loot tables and the zombies); texts tools/round78/build-r78keys.cjs.
//   The user: "spawns in East Coast Oil Rig Encrypted Crate ... can only be unlocked with Black Oil Rig Key"; "The new building in East Oil Rig should be
//   now locked shut, not even lockpick can open it, it needs to be powered. by that player must go to the control room aka b_jzxroom1 and activate a
//   power control using a Red Oil Rig Key. but before activating that, the main power should be powered on first (the generator) which is inside the blue
//   storage and maintenance room ... just add a shelf, and few boxes and a hatch going down but only a prop png ... along with a crate. to activate the
//   generator, player must have a Orange Oil Rig Key. then going to the new main building where the encrypted box is located, the door is powered now and to
//   open you will need to have a Red Oil Rig Access Card"; "all types of cargo dropbox locked/and no lock should have timers and beep sounds aswell as a
//   timer text above it when player goes near it. black cargo hightier dropbox is 5 minutes ... Green 2:30"; "the black cargo dropbox encrypted crate alarm
//   can be heard up to the end of east coast"; "for looting the crates, use the same system as extraction mode chest/containers".
// THE CHAIN (East rig): Orange key -> the generator (in the blue storage room: the baked "moduleB" beside the drill, made a walk-in room by
//   mdz_oilrig.js) -> the power control (Red key; in the control room b_jzxroom1, 7:119) -> the quarters' door (deck A, the baked building with the
//   4 loot crates: sealed - MDZOilRig.sealed: its doorway a wall, the door shut; opens with the Red access card once powered) -> inside: the Black
//   dropbox (Black key, 5:00) and the medical dropbox (3:00, no key). West rig: the Green dropbox in the quarters (the "kitchen" building - 12-21 Q4, the user: "the crate in west oil rig suppose to be inside the
//   kitchen big building too"), the corner of its east wall under the kitchen's partition (Green card, 2:30; Buildings_base as the East's boxes:
//   drawn after the room's inside picture). Its older places (the barracks, the annex's container room) are cleared as strays.
// THE DROPBOXES: closed -> counting (beeps; a timer above it within TXT_R; the Black one's siren heard along the coast) -> open: the loot rolled into a
//   hidden stash at it (round 40's Tarkov stash: tk_stash2 + MDZNet.tkCapture - the stash type is replicated) -> a search (the game's cooldown bar,
//   tk_cool) -> the container panel (tk_open2) with a slot-by-slot search mark -> looted. Everything per island ($vault_state: the island, the power,
//   the door, each box's state and its seconds left - kept by the save: leaving and loading never resets a timer).
// BUNKER C (round 78 D1, patch 97zzz-r78bunkerc): the airlock room, 50/50 a Bunker C run ($bk_air; $bk_run counts the runs) - site "bunkerc" at Bunker C's
//   origin (36106, $map_dy + 17464): the Green-card blast door B (the game's own t787, made locked (v1) by the patch: the card's Use unlocks it, the
//   game's bump opens it) and the green dropbox (no key, 2:00, the alarm; while it counts the zombies hear it (the game's noice) and come out of the
//   vents and the bunker's wall spawns). Blue Access Keycard 70 %, else the Officer card 126; and bunker loot. Its state is per run.
// MULTIPLAYER: the host's state. A client asks ("vlt" {op:"use"}); the host answers {op:"ok", take: item} (the client's own key is taken there) or a
//   line; the state goes to everyone ({op:"st"}) on a change and every 3 s; the loot is the host's stash (its copy reaches the client as a replicated item).
(function () {
    "use strict";
    var TY = {"crate":"t2104","mach":"t2105","search":"t2106","timer":"t2107","barBg":"t2108","barFill":"t2109","keys":{"rigkey_black":868,"rigkey_orange":869,"rigkey_red":870,"shipkey_blue":871,"rigcard_red":872,"shipcard_blue":873,"card_green":874}};   // build-r78keys.cjs: {crate, mach, search: type names, keys: {name: id}}
    var V = window.MDZVault = { version: 1, err: null, log: [], st: null, near: -1, objs: {}, made: 0, found: 0, drops: 0, test: {} };
    var KEY = { black: 868, orange: 869, red: 870, shipBlue: 871, cardRed: 872, cardBlue: 873, cardGreen: 874 };
    var REACH = 30, TXT_R = 260, SIREN_R = 9000;
    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }
    function N() { var m = window.MDZNet; return m && m.inst || null; }
    function online() { var n = N(); return !!(n && n.connected); }
    function isClient() { var n = N(); return !!(n && n.connected && n.role === "client"); }
    function isHost() { var n = N(); return !!(n && n.connected && n.role === "host"); }
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    function mine(i) { return i && !i.__mdzRemoteVisual && !i.__mdzHurtbox; }
    function player(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (mine(q[i])) return q[i]; return null; }
    var GV = {};
    function gvar(r, name) { var arr = r && r.tD; if (!arr) return null; if (GV.arr !== arr || GV.len !== arr.length) { GV = { arr: arr, len: arr.length, at: {} }; for (var i = 0; i < arr.length; i++) if (arr[i] && !(arr[i].name in GV.at)) GV.at[arr[i].name] = arr[i]; } return GV.at[name] || null; }
    function getG(r, n) { var g = gvar(r, n); return g ? g.data : 0; }
    function setG(r, n, v) { var g = gvar(r, n); if (g) g.data = v; }
    function logp(s) { V.log.push(s); if (V.log.length > 60) V.log.shift(); }
    function call(fn, args) { try { return window.c2_callFunction(fn, args || []); } catch (e) { V.err = fn + ": " + e; return null; } }
    function tr(s) { try { var n = N(); return n && typeof n.tr === "function" ? n.tr(s) : s; } catch (e) { return s; } }
    // (12-21: the 11 languages - tools/round78/vault-lang.cjs; a message ending in a time ("Unlocking: 2:30") is its prefix translated + the time)
    function trMsg(en) { var m = /^([\s\S]*?)(\d+:\d\d)$/.exec(String(en)); return m ? tr(m[1]) + m[2] : tr(en); }
    function say(en, rgb) { call("client_log", [trMsg(en), rgb || 16777215]); }
    function snd(name, db, x, y) { if (typeof window.MDZPlaySound === "function") try { window.MDZPlaySound(name, db, x, y); } catch (e) { } }
    function rnd() { try { var u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 4294967296; } catch (e) { return Math.random(); } }
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }
    function typeNamed(r, nm) { var c = r.__vaultT || (r.__vaultT = {}); if (!(nm in c)) c[nm] = r.S.filter(function (t) { return t && t.name === nm; })[0] || null; return c[nm]; }
    function layerNamed(r, n) { var L = r.wa.ua; for (var i = 0; i < L.length; i++) if (L[i].name === n) return L[i]; return null; }
    function SA() { return typeof MDZ_SPRITE_ACTS === "function" ? MDZ_SPRITE_ACTS() : null; }
    function famVar(r, o, fam, k) { var F = r.S[fam], ro = o && o.type && o.type.ro, b = ro && F ? ro[F.Vf] : undefined; return typeof b === "number" ? b + k : -1; }

    // ---- the places: rig-local points (the rig's origin = MDZOilRig's g.ox / g.oy) ------------------------------------------------------------------
    // kind: gen / power (machines, t vmach), door (the hut's own t349), crate (t vcrate). anim = the type's animation; w / h = the picture's box
    var SPOTS = {
        east: [
            { id: "gen", kind: "gen", anim: "gen", at: [1478, 175], w: 34, h: 35, layer: "Buildings_base" },
            { id: "power", kind: "power", anim: "power", at: [1285, 1159], w: 34, h: 35, layer: "Buildings_base", front: 1 },   // (12-20 the user's mark: against the back wall under the torn paper, left of the map board; was 1262, 1146. front: used only from the room in front of it)
            { id: "door", kind: "door", baked: "quarters", at: [420, 303], w: 26, h: 12, layer: "Buildings_base" },
            { id: "black", kind: "crate", anim: "black", at: [420, 180], w: 46, h: 44, layer: "Buildings_base", key: KEY.black, secs: 300, siren: 1, waves: 1, name: "Encrypted High-Tier Cargo Dropbox", title: "High-Tier Dropbox" },
            { id: "medic", kind: "crate", anim: "medic", at: [210, 215], w: 46, h: 44, layer: "Buildings_base", key: 0, secs: 180, name: "Medical Cargo Dropbox", title: "Medical Dropbox" } ],
        west: [
            { id: "green", kind: "crate", anim: "green", open: "green_open", at: [751, 117], w: 46, h: 44, layer: "Buildings_base", key: KEY.cardGreen, secs: 150, waves: 1, name: "Encrypted Cargo Dropbox", title: "Green Dropbox" } ],
        // (round 78 D1) the Bunker C airlock: tools/round78/bunker/airlock.json's door B (t787 made at 5864, 1583 - hotspot 1, 9 of 94 x 86) and the green spot
        bunkerc: [
            { id: "bdoor", kind: "bdoor", at: [5864, 1583], w: 94, h: 86 },
            { id: "bgreen", kind: "crate", anim: "green", open: "green_open", at: [5940, 1830], w: 46, h: 44, layer: "items_on_ground", key: 0, secs: 120, bwave: 1, name: "Encrypted Cargo Dropbox", title: "Green Dropbox" } ] };
    var BK_VENTS = [[5775, 1356], [6495, 1356], [5805, 1686]], BK_X = 36106, BK_Y = 17464;
    // (12-22, the user: "the green crate is missing") $map_c is the game's "east of $map_cx" flag - it flips with the survivor's x, also inside the
    // bunker; Bunker_generate (patch 97zzz-r78bunkerc) already sets $bk_air = 0 for every bunker but C, so the airlock is on = in a bunker + $bk_air
    function bunkerOn(r) { return Number(getG(r, "inBunker")) === 1 && Number(getG(r, "bk_air")) === 1; }
    // a site's origin: the rig's (MDZOilRig) or Bunker C's
    // (the blue room's props - the user: "a shelf, and few boxes and a hatch going down but only a prop png" - are frames of the room: mdz_oilrig.js)
    V.SPOTS = SPOTS; V.KEY = KEY;
    // ---- (round 78 D2 / D3) the cargo ship ----------------------------------------------------------------------------------------------------------
    function shipSt() { var st = V.st || (V.st = fresh(island(rt()))); if (!st.ship) st.ship = { t: 0, pow: 0, loot: {}, zt: {} }; return st.ship; }
    function shipMeta(w) { var M = window.MDZ_OILRIG_META; return M && M[w] || null; }
    function shipSpots() { if (SPOTS.shipin) return; var M = shipMeta("shipin"); if (!M || !M.spots) return; var at = function (k) { var p = M.spots.filter(function (q) { return q.kind === k; })[0]; return p ? p.at : null; };
        // (12-22 S7, the user: "it uses the oil rig generator instead of cargo_ship_generator_secured_room-sheet0.png") its own picture: anim "shipgen"
        var g = at("gen"), b = at("biohazard"); if (!g || !b) return;
        SPOTS.shipin = [{ id: "sgen", kind: "sgen", anim: "shipgen", at: [g[0], g[1]], w: 34, h: 35, layer: "Buildings_base" },
            { id: "sbio", kind: "crate", anim: "bio", at: [b[0], b[1]], w: 46, h: 44, layer: "Buildings_base", key: KEY.cardBlue, secs: 90, name: "Biohazard Crate", title: "Biohazard Crate" }]; }
    var SHIP_KINDS = [1, 1, 1, 9, 9, 7, 8, 24, 12, 30, 1, 9], SHIP_ZT = 480000, RADSAFE = [409, 410, 411, 412, 413, 414, 415, 702, 703, 711, 713];
    function peopleAt(r) { var out = [], me = player(r); if (me) out.push([me.x, me.y]); var n = N(), pp = n && n.peerPos; if (pp) for (var k in pp) { var p = pp[k]; if (p && isFinite(p.x)) out.push([p.x, p.y]); } return out; }
    function nearBox(B, P, m) { return P.some(function (p) { return p[0] > B[0] - m && p[0] < B[2] + m && p[1] > B[1] - m && p[1] < B[3] + m; }); }
    var shipLast = 0, gasAt = 0, V_ZP = {}, V_ZQ = [], V_ZQT = 0, V_CR = {}, V_RAD = { dose: 0, at: 0, said: 0, hud: 0 }; V.rad = V_RAD;
    // (round 79 last list 12-23, the user: "also cargo ship zombies still die in lower deck, and engine crate room. and i see flicker of red square. please use a proper zombie spawner just like how its added in bunkers etc.") the zombies below decks (deck 2, the engine room + its secured crate room, the wheelhouse:
    // MDZOilRig's far-out site "shipin") died on their own: the game's Zed_check (every 2 s) sets every body past $map_east + 30000 to life 0, and the site
    // lies past it (x = the layout's width + 9000). Patch 97zzz-r79shipz adds $oil_far_pad to that edge (and to the bots' twin rules); shipFar keeps it
    // = how far the site reaches past the edge, on every machine (0 while there is no ship). The red square: the game's Z_spawners (every second, a
    // point t975 with v0 not 3 / 4 / 9 and v1 unset whose survivor comes within its v2 px - 100 on a new point) plays "Jumpout99" and SHOWS the point
    // (its 18 x 18 red default frame) until hidePts hid it again (150 ms later): our points are made spent (v1 = 1, v2 = 0), as a used bunker vent.
    // The floors had no walls on their outer edges (the survivor is held by the rig's floor polygons; the game's movers are not): shipRing walls each
    // floor with the game's own building blocks t348 (MDZOilRig's native walls, one list) about 15 px outside its edge, so the zombies stay on their floor and
    // cannot see or walk across the void to the next one. A point spawns again (every SHIP_ZT, someone near its floor) only when none of its own zombies is
    // alive (the game's spawner count, as t216.v0); a point already there after a load is taken (not a second one); a zombie made off its floor / in a
    // wall (the native spawn's +-offset) is set on its point. MDZVault.shipZInfo() / V.shipZGone: the probes' view (live zombies per floor, each one gone with
    // its last HP and why it may have gone)
    var V_ZW = {}, V_ZWT = 0, V_ZNEW = [], SHIP_CT = [256, 400, 279, 719, 850, 935]; V.shipZGone = [];
    function zOwn(o, uid, t) { return Number(t === 850 ? o.cc[3] : o.cc[1]) === uid; }
    function zLive(r, uid) { for (var i = 0; i < SHIP_CT.length; i++) { var q = r.S[SHIP_CT[i]] && r.S[SHIP_CT[i]].q; if (!q) continue; for (var j = 0; j < q.length; j++) if (q[j] && q[j].cc && zOwn(q[j], uid, SHIP_CT[i])) return q[j]; } return null; }
    function zPoint(r, T, Ly, x, y) { var taken = {}; for (var k in V_ZP) if (V_ZP[k]) taken[V_ZP[k].uid] = 1;
        for (var i = 0; i < T.q.length; i++) { var p = T.q[i]; if (p && p.C === Ly && !taken[p.uid] && Number(p.cc[0]) === 99 && Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4) { V.shipZAdopted = (V.shipZAdopted || 0) + 1; return p; } }
        try { return r.Yn(T, Ly, x, y); } catch (e) { return null; } }
    function zFix(r, z) { var O = window.MDZOilRig; if (!O || typeof O.dry !== "function") return; for (var i = 0; i < SHIP_CT.length; i++) { var t = SHIP_CT[i], q = r.S[t] && r.S[t].q; if (!q) continue;
            for (var j = 0; j < q.length; j++) { var o = q[j]; if (!o || !o.cc || o.__shipFix === o.uid || !zOwn(o, z.uid, t)) continue; o.__shipFix = o.uid; var w = null; try { w = O.why ? O.why(o.x, o.y) : null; } catch (e) { }
                if (!O.dry(o.x, o.y, true) || (w && w.blocks && w.blocks.length)) { o.x = z.x; o.y = z.y; o.P && o.P(); V.shipZFixed = (V.shipZFixed || 0) + 1; } } } }
    function zWatch(r, now) { for (var n = V_ZNEW.length - 1; n >= 0; n--) { var zn = V_ZNEW[n]; if (now - zn.at > 3000 || r.tj(zn.z.uid) !== zn.z) { V_ZNEW.splice(n, 1); continue; } zFix(r, zn.z); }
        if (now - V_ZWT < 1000) return; V_ZWT = now; var by = {}, P = peopleAt(r), edge = (Number(getG(r, "map_east")) || 0) + 30000 + (V.farPad || 0);
        for (var i = 0; i < SHIP_CT.length; i++) { var t = SHIP_CT[i], q = r.S[t] && r.S[t].q; if (!q) continue; for (var j = 0; j < q.length; j++) { var o = q[j]; if (!o || !o.cc) continue; var pu = Number(t === 850 ? o.cc[3] : o.cc[1]); if (pu) (by[pu] || (by[pu] = [])).push(o); } }
        for (var k in V_ZP) { var z = V_ZP[k]; if (!z) continue; var W = V_ZW[k] || (V_ZW[k] = {}), seen = {};
            (by[z.uid] || []).forEach(function (o) { var b = o.cc[2] ? r.tj(Number(o.cc[2])) : null; W[o.uid] = { hp: b && b.cc ? Number(b.cc[0]) : null, x: Math.round(o.x), y: Math.round(o.y), t: o.type && o.type.name }; seen[o.uid] = 1; });
            for (var u in W) if (!seen[u]) { var w = W[u], far = P.reduce(function (m, p) { return Math.min(m, Math.hypot(p[0] - w.x, p[1] - w.y)); }, 1e9);
                V.shipZGone.push({ at: k, uid: +u, t: w.t, hp: w.hp, x: w.x, y: w.y, far: Math.round(far), pastEdge: w.x > edge, when: now }); if (V.shipZGone.length > 60) V.shipZGone.shift(); delete W[u]; } } }
    function shipFar(r) { var O = window.MDZOilRig, gi = O && O.ship && O.ship.gi, pad = 0;
        if (gi && gi.void && O.rigs && O.rigs.indexOf(gi) >= 0) pad = Math.max(0, Math.ceil(gi.void[2] - (Number(getG(r, "map_east")) || 0) - 30000));
        var G = gvar(r, "oil_far_pad"); if (G && Number(G.data) !== pad) { G.data = pad; logp("$oil_far_pad " + pad); } V.farPad = pad; V.farPadOk = !!G; }
    function ringIn(P, x, y) { var c = false; for (var i = 0, j = P.length - 1; i < P.length; j = i++) { var a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    function shipRing(r) { var O = window.MDZOilRig, gi = O && O.ship && O.ship.gi; if (!gi || !gi.nat || gi.__zring || !O.rigs || O.rigs.indexOf(gi) < 0) return;
        var GAP = 20, TH = 40, ST = 10, polys = [], out = [];
        for (var k in gi.areas) { var a = gi.areas[k]; if (a.sea || a.raised) continue; a.polys.forEach(function (P) { polys.push(P); }); }
        var inAny = function (x, y) { for (var i = 0; i < polys.length; i++) if (ringIn(polys[i], x, y)) return true; return false; };
        var near = function (x, y, d) { return inAny(x, y) || inAny(x - d, y) || inAny(x + d, y) || inAny(x, y - d) || inAny(x, y + d) || inAny(x - d, y - d) || inAny(x + d, y - d) || inAny(x - d, y + d) || inAny(x + d, y + d); };
        polys.forEach(function (P) { var bb = [1e9, 1e9, -1e9, -1e9]; P.forEach(function (p) { bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); });
            var x0 = Math.floor(bb[0] - GAP - TH), x1 = bb[2] + GAP + TH, y0 = Math.floor(bb[1] - GAP - TH), y1 = bb[3] + GAP + TH;
            for (var y = y0; y < y1; y += ST) { var run = null, cy = y + ST / 2; for (var x = x0; x < x1; x += ST) { var cx = x + ST / 2, on = !ringIn(P, cx, cy) && !near(cx, cy, GAP) && near(cx, cy, GAP + TH);
                if (!on) { run = null; continue; } if (run && run[2] === x) run[2] = x + ST; else { run = [x, y, x + ST, y + ST]; out.push(run); } } } });
        var rects = []; out.forEach(function (R) { for (var i = rects.length - 1; i >= 0; i--) { var Q = rects[i]; if (Q[0] === R[0] && Q[2] === R[2] && Q[3] === R[1]) { Q[3] = R[3]; return; } } rects.push(R.slice()); });
        rects.forEach(function (R) { gi.nat.push({ R: R, seal: null, o: null, uid: -1, ring: 1 }); }); gi.__zring = rects.length; V.shipRing = rects.length; logp("ship floors walled: " + rects.length + " blocks"); }
    V.shipZInfo = function () { var r = rt(), O = window.MDZOilRig, S = O && O.ship, gi = S && S.gi, g = S && S.g, out = { pad: V.farPad, padGlobal: V.farPadOk, ring: V.shipRing || 0, made: V.shipZeds || 0, kept: V.shipZKept || 0, adopted: V.shipZAdopted || 0, fixed: V.shipZFixed || 0, queue: V_ZQ.length, floors: {}, gone: V.shipZGone.slice(-20) };
        if (!r || !gi) return out; var bands = O.floorBands ? O.floorBands("shipin") : null; out.bands = bands; out.giBox = gi.box; out.layoutW = r.wa && r.wa.width; out.mapEast = Number(getG(r, "map_east")) || 0;
        for (var i = 0; i < SHIP_CT.length; i++) { var q = r.S[SHIP_CT[i]] && r.S[SHIP_CT[i]].q; if (!q) continue; q.forEach(function (o) { var fl = null;
                if (g && o.x > g.box[0] - 50 && o.x < g.box[2] + 50 && o.y > g.box[1] - 50 && o.y < g.box[3] + 50) fl = "deck";
                else if (o.x > gi.box[0] - 400 && o.x < gi.box[2] + 400 && o.y > gi.box[1] - 400 && o.y < gi.box[3] + 400) { var ly = o.y - gi.oy; fl = ly < 548 ? "d2" : ly < 1140 ? "er" : "br"; if (!O.dry(o.x, o.y, true)) fl += "(off)"; }
                if (fl) out.floors[fl] = (out.floors[fl] || 0) + 1; }); }
        return out; };
    var shipFF = null, V_SNEAR = null;
    // (12-23 Q16) a ship crate's loot kind from its spot and the lane loop: the same on the host and every client
    function shipRoll(key, loop) { var h = 7 + (loop || 0) * 131; for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 1000003; return h % 3; }
    function shipTick(r, me, now) { shipSpots(); var O = window.MDZOilRig, S = O && O.ship; if (!S || !S.g) return; var g = S.g, gi = S.gi, sh = shipSt(), P = peopleAt(r);
        var near = nearBox(g.box, P, O.shipNear || 2600) || (gi && nearBox(gi.box, P, 600));
        var dt = shipLast ? Math.min(2, (now - shipLast) / 1000) : 0; shipLast = now;
        // (12-22) a fast-forward sails it on too (the state's .ff seconds since the last look)
        var ffN = (V.st && Number(V.st.ff)) || 0, dff = shipFF == null ? 0 : Math.max(0, ffN - shipFF); shipFF = ffN; now = vnow(now);
        if (!isClient() && !near && !V.test.shipStill) sh.t = Math.round((sh.t + dt * (V.test.shipFast || 1) + dff) * 10) / 10;
        // (12-23 Q16, r79mpship: B drew the ship 15 px off) a client never sails the ship itself - it takes st.ship.t from the host's state, which went
        // out on events only: the host sends it when the ship stops / sails on (someone near or not) and every 10 s while it sails
        if (isHost()) { var nowR = Date.now(); if (near !== V_SNEAR || (!near && nowR - (V.shipSentAt || 0) > 10000)) { V_SNEAR = near; V.shipSentAt = nowR; V.sendState(); } }
        try { shipGas(r, g, P); } catch (e) { V.err = "ship gas: " + e; }
        var shipCl = isClient();
        var loop = S.lane ? Math.floor(sh.t * 30 / (2 * S.lane.L)) : 0;
        // (12-20 /*r78reset*/) the generator, the secured room and the Biohazard crate again: a new loop of the lane, SHIP_RESET_MIN after the start, nobody aboard
        if (!shipCl && sh.pow && !sh.powAt) { sh.powAt = now; sh.powLoop = loop; }
        if (!shipCl && sh.pow && sh.powAt && (loop > sh.powLoop || V.test.shipReset) && now - sh.powAt >= minutes(SHIP_RESET_MIN) && !near) { sh.pow = 0; sh.powAt = 0; sh.powLoop = 0; if (V.st.box.sbio) { V.st.box.sbio = { s: 0, left: 0 }; }
            if (V.objs["shipin:sbio"]) { var nn = N(), sb2 = nn && nn.tkStash ? nn.tkStash(V.objs["shipin:sbio"]) : null; if (sb2) { delete V.revealed[sb2.uid]; clearStash(r, sb2); } } logp("ship reset (loop " + loop + ")"); save(r); V.sendState(); }
        // crates: the deck's (ship) and each floor's (below decks), made when someone is within 1600 px of the spot
        var T796 = r.S[796], IL = layerNamed(r, "items_on_ground"), crate = function (site, sp, i) { var key = site.which + ":" + i, x = site.ox + sp.at[0], y = site.oy + sp.at[1], o = V_CR[key];
            if (o && (!o.C || r.tj(o.uid) !== o || Number(o.cc[1]))) { sh.loot[key] = loop + 1; V_CR[key] = o = null; }
            if (o || (sh.loot[key] && sh.loot[key] > loop) || !T796 || !IL || !nearBox([x, y, x, y], P, 1600)) return;
            // (12-23, Continue on the ship: 6 crates -> 12) V_CR lives in memory only; a save load (Continue, a quick load, a world from Saves) gives the
            // saved crates back on their spots, so a crate already standing on the spot (within 8 px, any frame) is this spot's crate: kept, never made twice.
            // An opened one (v1) marks the spot looted for this loop, as above
            for (var ci = 0; ci < T796.q.length; ci++) { var c0 = T796.q[ci]; if (c0 && c0.C === IL && Math.abs(c0.x - x) < 8 && Math.abs(c0.y - y) < 8) { if (Number(c0.cc[1])) { sh.loot[key] = loop + 1; return; } V_CR[key] = c0; V.shipAdopted = (V.shipAdopted || 0) + 1; return; } }
            try { o = r.Yn(T796, IL, x, y); } catch (e) { return; } if (!o) return; o.cc[0] = [51, 52, 53][shipRoll(key, loop)]; V_CR[key] = o; V.shipCrates = (V.shipCrates || 0) + 1; };
        [g, gi].forEach(function (site) { if (!site) return; (site.M.spots || []).forEach(function (sp, i) { if (sp.kind === "crate") crate(site, sp, i); }); });
        // (12-23 Q16) the crates above run on a client too (its own copies, as an airdrop's box: MDZNet lootTick shares an opening by the crate's place, a "k" key,
        // and the host's copy then goes -> sh.loot); the generator reset above and the zombies below stay the host's
        if (shipCl) return;
        // zombies: someone onto a floor (the deck; deck 2; the engine room) -> its points, again after SHIP_ZT
        var T975 = r.S[975], LB = layerNamed(r, "Buildings");   // (the game's own z_spawner point, v0 = 99: as Bunker_generate spawns its zombies)
        [[g, "deck"], [gi, "d2"], [gi, "er"], [gi, "br"]].forEach(function (q) { var site = q[0], fl = q[1]; if (!site || !T975 || !LB) return;
            var pts = (site.M.spots || []).filter(function (sp) { return sp.kind === "zed" && (site === g || sp.floor === fl); }); if (!pts.length) return;
            var xs = pts.map(function (sp) { return site.ox + sp.at[0]; }), ys = pts.map(function (sp) { return site.oy + sp.at[1]; });
            var B = [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
            if (!nearBox(B, P, 700) || now - (sh.zt[fl] || 0) < SHIP_ZT) return; sh.zt[fl] = now;
            pts.forEach(function (sp) { var key = site.which + ":" + sp.at.join(","), z = V_ZP[key], x = site.ox + sp.at[0], y = site.oy + sp.at[1]; if (!z || !z.C || r.tj(z.uid) !== z) { z = zPoint(r, T975, LB, x, y); if (!z) return; V_ZP[key] = z; } z.cc[0] = 99; z.cc[1] = 1; z.cc[2] = 0; z.visible = false; z.__shipOff = site === g ? 30 : 16; /* (12-23) a spent point (the game's Z_spawners never shows it); one of its zombies still alive -> no new one */ if (zLive(r, z.uid)) { V.shipZKept = (V.shipZKept || 0) + 1; return; } if (V_ZQ.indexOf(z) < 0) V_ZQ.push(z); });
            if (fl === "er" && (V.test.fanger || ch(0.35))) { var fp = pick(pts); call("fanger_spawn", [site.ox + fp.at[0], site.oy + fp.at[1]]); }
            logp("ship " + fl + ": " + pts.length + " zombies"); });
        if (V_ZQ.length && now - V_ZQT > 300) { V_ZQT = now; var zq = V_ZQ.shift(); if (zq && zq.C !== false && r.tj(zq.uid) === zq) { zq.cc[0] = 99; zq.cc[1] = 1; shipSpawn(r, zq.uid, zq.__shipOff || 30); V_ZNEW.push({ z: zq, at: Date.now() }); V.shipZeds = (V.shipZeds || 0) + 1; } }
        try { zWatch(r, Date.now()); } catch (e) { V.err = "ship zombies: " + e; }
    }
    // (12-22 S6, the user: "zombies on the cargo ship die, and some disappear") the game's Spawn_NPC destroys a new zombie at once when it
    // overlaps a wall, the forest OR THE SEA TILEMAP t208 (an OR block, Game_events "Spawn_NPC" sid 705334329428042) - the top deck sails over the
    // sea, so most of its zombies died the moment they were made (12 made, 7 left in probe r78shipz3). The sea's collisions are off for that one
    // call (C2's overlap test skips an instance with collisions off), on again right after. (The deck's P-OX puffs t1444 of before hurt every NPC
    // within 115 px 4 HP a second - the game's "Pox dmg" - and so killed the rest: replaced by the town gas, S5.)
    function shipSpawn(r, uid, off) { var sea = ((r.S[208] && r.S[208].q) || []).filter(function (o) { return o.Gd !== false; });
        sea.forEach(function (o) { o.Gd = false; }); try { call("Spawn_NPC", [uid, off || 30, pick(SHIP_KINDS), 0]); } finally { sea.forEach(function (o) { o.Gd = true; }); } V.shipSpawnSea = sea.length; }
    // (12-22 S5, the user: "use the duqu-sheet0 (the large Toxic Gas sprite used in a town) instead of the P-OX gas smoke") the top deck's gas: the
    // town's Toxic Gas zone itself (t1126, layer Rain - as Map generation spawns it for a toxic town, kind 70), one over the deck, moved with the
    // ship; made on every machine (local, as the town's: the game's own rule then contaminates whoever stands in it within 800 px of its middle -
    // $perk_wuran, a gas mask / NBC protects) and taken away when nobody is within 3000 px (the P-OX puffs t1444 of before are no more)
    var SHIP_GAS = null;
    function shipGas(r, g, P) { var T = r.S[1126], L = layerNamed(r, "Rain"), B = g.box; if (!T || !L || !B) return;
        var on = nearBox(B, P, 3000), o = SHIP_GAS && SHIP_GAS.C !== false && r.tj(SHIP_GAS.uid) === SHIP_GAS ? SHIP_GAS : null;
        if (!on) { if (o) { try { r.$e(o); } catch (e) { } } SHIP_GAS = null; return; }
        var cx = Math.round((B[0] + B[2]) / 2), cy = Math.round((B[1] + B[3]) / 2), w = Math.round((B[2] - B[0]) * 1.1), h = Math.round((B[3] - B[1]) * 1.1);
        if (!o) { try { o = r.Yn(T, L, cx, cy); } catch (e) { return; } if (!o) return; o.__mdzShipGas = 1; SHIP_GAS = o; V.gas = (V.gas || 0) + 1; }
        if (o.x !== cx || o.y !== cy || o.width !== w || o.height !== h) { o.x = cx; o.y = cy; o.width = w; o.height = h; o.P && o.P(); } }
    V.shipGasObj = function () { return SHIP_GAS; };
    // the deck's radiation (the local survivor only; every client for itself)
    function wornVest(r) { var b = null, q = r.S[181] && r.S[181].q || []; for (var i = 0; i < q.length; i++) if (mine(q[i])) b = q[i]; if (!b) return 0; var u = Number(b.cc[12]); if (!(u > 0)) return 0; var it = r.tj(u); if (!it) return 0; var k = famVar(r, it, 1030, 16); return k >= 0 ? Number(it.cc[k]) : 0; }
    function radTick(r, me, now) { var O = window.MDZOilRig, S = O && O.ship, g = S && S.g, R = V_RAD; if (now - R.at < 1000) return; R.at = now;
        var on = !!(g && O.rig === "ship" && O.level === "deck" && me.x > g.box[0] && me.x < g.box[2] && me.y > g.box[1] && me.y < g.box[3]), src = g && (g.M.spots || []).filter(function (sp) { return sp.kind === "rad"; })[0];
        var stalker = !!(r.S[866] && r.S[866].q && r.S[866].q[0] && r.S[866].q[0].visible && !R.hud);
        if (on && src && RADSAFE.indexOf(wornVest(r)) < 0) { var d = Math.hypot(me.x - g.ox - src.at[0], me.y - g.oy - src.at[1]), add = 0.35 + Math.max(0, 2.6 * (1 - d / 520));
            R.dose = Math.min(100, R.dose + add); snd(add > 2 ? pick(["rad_high_1", "rad_high_2"]) : add > 1 ? pick(["rad_med_1", "rad_med_2"]) : pick(["rad_sml_1", "rad_sml_2", "rad_sml_3"]), -8);
            if (now - R.said > 60000) { R.said = now; say("Radiation! The cargo is contaminated.", 16760576); } }
        else R.dose = Math.max(0, R.dose - 0.4);
        if (R.dose > 0) { var b = null, q = r.S[181] && r.S[181].q || []; for (var i = 0; i < q.length; i++) if (mine(q[i])) b = q[i];
            if (b && (now / 1000 | 0) % 4 === 0 && !V.test.noRadHurt) b.cc[15] = Math.max(1, Number(b.cc[15]) - R.dose / 25); }
        // the stalker HUD's icon + bar (t866 / t27) while dosed, when the stalker seed does not show them already.
        // (round 79, the user: "the white cross (vitality bar) has its fill missing") t27 is ALSO the white cross panel's fill (the game's Update_Stats:
        // width = the survivor's v50 x 0.7): it was hidden (and its width set to the dose, 0) every second while not dosed. Now it is taken only while
        // dosed and handed back once the dose is gone: shown again at v50 x 0.7, as the game draws it
        if (!stalker) { var I = r.S[866] && r.S[866].q && r.S[866].q[0], Bb = r.S[27] && r.S[27].q && r.S[27].q[0], show = R.dose > 0.5;
            if (show) { if (I && !I.visible) { I.visible = true; r.X = true; } if (Bb) { Bb.visible = true; Bb.width = R.dose * 0.7; Bb.P && Bb.P(); } R.hud = 1; }
            else if (R.hud || (Bb && !Bb.visible)) { if (I && R.hud && I.visible) { I.visible = false; r.X = true; }
                if (Bb) { var me2 = null, q2 = r.S[181] && r.S[181].q || []; for (var j = 0; j < q2.length; j++) if (mine(q2[j])) me2 = q2[j];
                    Bb.visible = true; Bb.width = Math.max(0, Math.min(100, Number(me2 && me2.cc[50]) || 0)) * 0.7; Bb.P && Bb.P(); r.X = true; V.vitalBack = (V.vitalBack || 0) + 1; }
                R.hud = 0; } } }

    // ---- the state ($vault_state, JSON; the host's / single player's) ---------------------------------------------------------------------------------
    function fresh(isl) { return { v: 1, isl: isl, gen: 0, pow: 0, door: 0, box: {} }; }
    function island(r) { return Number(getG(r, "CurrentLevel")) || 0; }
    function load(r) { var s = null, raw = String(getG(r, "vault_state") || ""); if (raw) try { s = JSON.parse(raw); } catch (e) { s = null; }
        if (!s || s.v !== 1 || s.isl !== island(r)) s = fresh(island(r)); return s; }
    var savedRaw = "";
    function save(r) { var raw = JSON.stringify(V.st); if (raw !== savedRaw) { savedRaw = raw; setG(r, "vault_state", raw); V.dirty = true; } }
    // (D1) the airlock's state: per Bunker C run ($bk_run) - a new run, a new room
    // (12-22) Bunker C is each player's own (the game builds every bunker run far off the map, for one survivor): its airlock - the door B, the green
    // dropbox, its countdown, waves and loot - is run by the machine of the survivor in it, a multiplayer client too (before: a client asked the host,
    // who was never in that bunker - no dropbox). A client keeps that state in V.bkL (the host's V.st never holds it).
    function bkHold() { return isClient() ? (V.bkL || (V.bkL = { box: {} })) : V.st; }
    function bkState(r) { var H = bkHold(), run = Number(getG(r, "bk_run")) || 0, bk = H.bk; if (!bk || bk.run !== run) { bk = H.bk = { run: run, door: 0 }; delete H.box.bgreen; } return bk; }
    function box(id) { var B = id === "bgreen" ? bkHold().box : V.st.box, b = B[id]; if (!b) b = B[id] = { s: 0, left: 0 }; return b; }
    function local(w) { return !isClient() || w === "bunkerc"; }   // s: 0 shut, 1 counting, 2 open (loot in), 3 looted, 4 counted down - an encrypted box waiting for its key (12-21)

    // ---- the objects: made once at each spot (found again after a load by type + place) --------------------------------------------------------------
    function siteOf(r, w) { if (w === "bunkerc") return bunkerOn(r) ? { ox: BK_X, oy: Number(getG(r, "map_dy")) + BK_Y, natDone: 1, bunker: 1 } : null; return rigOf(w); }
    function rigOf(which) { var O = window.MDZOilRig; return O && O.rigs && O.rigs.filter(function (g) { return g.which === which && !g.bare; })[0] || null; }
    function findAt(r, T, x, y, d) { var q = T && T.q || []; for (var i = 0; i < q.length; i++) if (mine(q[i]) && Math.abs(q[i].x - x) < (d || 3) && Math.abs(q[i].y - y) < (d || 3)) return q[i]; return null; }
    // (12-22) door B unlocked (the Green card, bkState().door): frame 2 is the keycard door and v1 "broken" says it is locked - the game's bump
    // (t181 On collision t787: not v2, not v1, not v0, frame 0 / 1) opens it once it shows frame 0 with v1 off
    function bdoorOpen(r, o) { if (!bkState(r).door || Number(o.cc[0]) || (!Number(o.cc[1]) && o.__bkF === 0)) return; o.cc[1] = 0; o.cc[2] = 0; o.__bkF = 0; try { var A0 = SA(); A0 && A0.QB && A0.QB.call(o, 0); } catch (e) { }
        // "On collision" is a trigger: a survivor already pressed against the door (the card used there) never starts a new one - its collisions
        // off for a moment (Gd = collisionsEnabled: the overlap test fails, the game forgets the contact) and the next push is a fresh bump
        var uid = o.uid; o.Gd = false; setTimeout(function () { if (o.uid === uid) o.Gd = true; }, 200); }
    // (round 79 last list 12-23, the user: "generator orange key and control panel red key and the crates. when i go near they got swapped locations . please fix
    // this is critical") C2 RECYCLES a destroyed instance's JS object for the next instance of its type (new uid, our JS props kept). Leaving the map
    // (menu, Continue, a slot, a rejoin's world) destroys the machines / dropboxes and the load makes them again out of the dead pool (last in, first
    // out): the object V.objs["east:gen"] held became the instance at the power panel's spot (and the Black box's the Medical's) - r.tj(o.uid) === o
    // still held (its NEW uid), so it was kept, and look() drew it with the other spot's animation the moment it changed (lit when the survivor came near).
    // Now each adopted object carries the uid it was adopted with (__vault.uid): a different uid = a recycled object - dropped and found again at its spot
    function ownd(o) { return !!(o && o.__vault && o.__vault.uid === o.uid); }
    function held(r, o) { return !!(o && o.C && o.uid > 0 && ownd(o) && r.tj(o.uid) === o); }
    function purge(r) { for (var k in V.objs) { var o = V.objs[k]; if (held(r, o)) continue; if (o && o.__vault && !ownd(o)) o.__vault = null; delete V.objs[k]; V.lost = (V.lost || 0) + 1; logp("vault " + k + " lost (gone or recycled): found again at its spot"); } }
    V.owns = ownd;
    // (12-23 test hook) every object at its own spot: [key, uid, x, y, spot x, spot y, off px, anim, held]; off > 3 = the swap
    V.where = function () { var r = rt(), out = []; if (!r) return out; for (var k in V.objs) { var o = V.objs[k], v = o && o.__vault, g = v && siteOf(r, v.w), ex = g ? g.ox + v.s.at[0] : NaN, ey = g ? g.oy + v.s.at[1] : NaN;
            out.push([k, o && o.uid, o && Math.round(o.x), o && Math.round(o.y), Math.round(ex), Math.round(ey), o ? Math.round(Math.hypot(o.x - ex, o.y - ey)) : -1, v && v.anim, held(r, o)]); } return out; };
    function place(r) {
        if (!TY) return; var Tc = typeNamed(r, TY.crate), Tm = typeNamed(r, TY.mach); if (!Tc || !Tm) { V.err = "types " + TY.crate + " " + TY.mach; return; }
        purge(r);
        Object.keys(SPOTS).forEach(function (w) { var g = siteOf(r, w); if (!g || !g.natDone) return; var me = player(r); if (!g.bunker && me && !(Math.abs(me.x - g.ox - 900) < 4500 && Math.abs(me.y - g.oy - 700) < 4500) && !isHost()) return;
            SPOTS[w].forEach(function (s) { var key = w + ":" + s.id, o = V.objs[key];
                if (held(r, o)) { if (s.kind === "bdoor") bdoorOpen(r, o); return; }   // (12-22: the door is adopted once - its unlock is looked at every tick)
                // the door: the baked quarters' own (MDZOilRig: sealed / opens by itself once the card opened it) - here an unseen mark at it, for the button
                // (D1) the airlock's door B: the game's own blast door t787 the patch made - adopted, never made here
                if (s.kind === "bdoor") { o = findAt(r, r.S[787], g.ox + s.at[0], g.oy + s.at[1], 8); if (!o) return; bdoorOpen(r, o); o.__vault = { w: w, s: s, anim: "", uid: o.uid }; V.objs[key] = o; return; }
                var T = s.kind === "crate" ? Tc : s.kind === "door" ? typeNamed(r, TY.search) : Tm; if (!T) return; var x = g.ox + s.at[0], y = g.oy + s.at[1]; o = findAt(r, T, x, y);
                if (!o) { if (!local(w)) return; var L = layerNamed(r, s.layer); if (!L) return; try { o = r.Yn(T, L, x, y); } catch (e) { V.err = "make: " + e; return; } if (!o) return; V.made++; }
                else V.found++;
                o.width = s.w; o.height = s.h; o.opacity = 1; if (s.kind === "door") o.visible = false; try { o.P && o.P(); o.la && o.la(); } catch (e) { }   // (opacity 1: an older save's dropbox / machine was made half see-through - patch template field 7)
                o.__vault = { w: w, s: s, anim: "", uid: o.uid }; V.objs[key] = o; });
            // (round 78 C7) a dropbox of an older place (the Green one stood in the barracks before the annex): gone - and a machine of an older place
            // (12-20: the power panel moved)
            if (!isClient() && !g.bunker) (Tc.q || []).concat(Tm.q || []).forEach(function (o) { if (!mine(o) || ownd(o) || !g.box || o.x < g.box[0] || o.x > g.box[2] || o.y < g.box[1] || o.y > g.box[3]) return; try { r.$e(o); V.strays = (V.strays || 0) + 1; } catch (e) { } });
            });
    }

    // ---- the look: animation per state, lit when offered ----------------------------------------------------------------------------------------------
    function look(r, o, now) { var v = o.__vault, s = v.s, A = SA(); if (!A || s.kind === "door" || s.kind === "bdoor") return;
        var lit = V.near === o.uid, a = s.anim, f = 0;
        // (12-22, the user: "the green crate is missing" - the airlock room is near black: the dark green box could not be seen) in the bunker the
        // dropbox keeps its white outline while the survivor is in its room (520 px), not only within reach
        if (!lit && v.w === "bunkerc" && s.kind === "crate") { var pm = player(r); if (pm && Math.abs(pm.x - o.x) < 520 && Math.abs(pm.y - o.y) < 400) lit = true; }
        if (s.kind === "crate") { var b = box(s.id); if ((b.s === 2 || b.s === 3) && s.open) a = s.open; }   // (12-21, the user: "make the crate not pulsing its outline": lit only within reach)
        else { var on = s.kind === "sgen" ? shipSt().pow : s.kind === "gen" ? V.st.gen : V.st.pow; f = on ? 1 + Math.floor(now / 140) % 6 : 0; }
        var want = a + (lit ? "_hl" : "");
        if (v.anim !== want) { v.anim = want; try { A.PB.call(o, want, 0); } catch (e) { } r.X = true; }
        if (s.kind !== "crate" && o.Y !== f) { try { A.QB.call(o, f); } catch (e) { } r.X = true; } }

    // ---- the inventory: the local survivor's cells (MDZNet.invCellsNow: [id, data, array, data array, cell]) ----------------------------------------
    function has(id) { var n = N(); if (!n || typeof n.invCellsNow !== "function") return false; var c = n.invCellsNow(); for (var k in c) if (c[k][0] === id) return true; return false; }
    function take(id) { var n = N(); if (!n) return false; var c = n.invCellsNow(); for (var k in c) { var x = c[k]; if (x[0] !== id) continue; var a = x[2], d = x[3], j = x[4], cnt = Number(x[1]) || 0;
            if (cnt > 1 && d.rd[j]) d.rd[j][0][0] = cnt - 1; else { a.rd[j][0][0] = 0; if (d.rd[j]) d.rd[j][0][0] = 0; } call("Items_update", []); return true; } return false; }
    V.has = has; V.take = take;

    // ---- using a machine / the door / a dropbox -------------------------------------------------------------------------------------------------------
    // the rule (the host's / single player's): returns {ok, take, msg} - take = the key / card used up
    var NAMES = { 868: "the Black Oil Rig Key", 869: "the Orange Oil Rig Key", 870: "the Red Oil Rig Key", 871: "the Blue Cargo Ship Key", 872: "the Red Oil Rig Access Card", 873: "the Blue Access Keycard", 874: "the Green Access Keycard" };
    function rule(r, w, id, hasKey) {
        var st = V.st, s = (SPOTS[w] || []).filter(function (x) { return x.id === id; })[0]; if (!s) return { msg: "" };
        /*r78shipv*/ if (s.kind === "sgen") { var sh = shipSt(); if (sh.pow) return { msg: "The generator is running." }; if (!hasKey(KEY.shipBlue)) return { msg: "Locked. Needs " + NAMES[KEY.shipBlue] + "." };
            sh.pow = 1; return { ok: 1, take: KEY.shipBlue, msg: "The ship's generator is running. The secured room has power.", sound: "car_engine_start_uaz" }; }
        if (s.kind === "gen") { if (st.gen) return { msg: "The generator is running." }; if (!hasKey(KEY.orange)) return { msg: "Locked. Needs " + NAMES[KEY.orange] + "." };
            st.gen = 1; return { ok: 1, take: KEY.orange, msg: "Main generator started.", sound: "car_engine_start_uaz" }; }
        if (s.kind === "power") { if (!st.gen) return { msg: "No power. Start the main generator first." }; if (st.pow) return { msg: "The power is on." };
            if (!hasKey(KEY.red)) return { msg: "Secured. Needs " + NAMES[KEY.red] + "." }; st.pow = 1; return { ok: 1, take: KEY.red, msg: "Power restored. The sealed building's door has power.", sound: "dcl_ok" }; }
        if (s.kind === "door") { if (st.door) return { msg: "" }; if (!st.pow) return { msg: "Locked shut. There is no power." };
            if (!hasKey(KEY.cardRed)) return { msg: "Access denied. Needs " + NAMES[KEY.cardRed] + "." }; st.door = 1; return { ok: 1, take: KEY.cardRed, msg: "Access granted.", sound: "dcl_ok", door: 1 }; }
        if (s.kind === "bdoor") { var bk = bkState(r); if (bk.door) return { msg: "" }; if (!hasKey(KEY.cardGreen)) return { msg: "Access denied. Needs " + NAMES[KEY.cardGreen] + "." };
            bk.door = 1; var od = V.objs[w + ":" + id]; if (od) od.cc[1] = 0; return { ok: 1, take: KEY.cardGreen, msg: "Access granted.", sound: "dcl_ok" }; }
        if (s.kind === "crate") { var b = box(s.id);
            if (b.s === 1) return { msg: "Decrypting... " + mmss(b.left) };
            if (b.s === 3) return { msg: "It's empty." };
            if (b.s === 2) return { ok: 1, open: 1 };
            // (12-21, the user: "make sure the crates opens only if player uses the right key after timer ends. for the unencrypted ones they only need
            // to wait for the time to stop and crate is ready to loot") anyone starts the countdown; an encrypted box then waits (s 4) for its key / card,
            // used up there, and only then rolls its loot; an unencrypted one is ready (s 2) when the countdown ends
            if (b.s === 4) { if (!hasKey(s.key)) return { msg: "Decrypted. Needs " + NAMES[s.key] + " to open." };
                b.s = 2; var ob = V.objs[w + ":" + s.id]; if (ob) roll(r, ob, s.id, function () { save(r); V.sendState(); });
                return { ok: 1, take: s.key, open: 1, msg: "Access granted.", sound: "dcl_ok" }; }
            b.s = 1; b.left = s.secs; delete b.wv; V.waveOn = s.waves ? w + ":" + s.id : V.waveOn; if (s.bwave) V.bkWave = { at: 0, n: 0 }; return { ok: 1, take: 0, msg: (s.key ? "Decryption started: " : "Unlocking: ") + mmss(s.secs), sound: "vault_beep" }; }
        return { msg: "" };
    }
    function mmss(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), q = sec % 60; return m + ":" + (q < 10 ? "0" : "") + q; }
    // the button (patch 97zzz-r78keys D: the chest / key button's tap and the pick-up key)
    V.interact = function () {
        var r = rt(); if (!r || !inMap(r)) return; var o = r.tj(Number(getG(r, "vault_near"))); if (!o || !ownd(o)) return; var v = o.__vault;
        if (V.searching) return;
        if (!local(v.w)) { var n = N(), held = {}; [KEY.black, KEY.orange, KEY.red, KEY.cardRed, KEY.cardGreen].forEach(function (k) { if (has(k)) held[k] = 1; });
            if (v.s.kind === "crate" && box(v.s.id).s === 2) { search(r, o); return; }
            n.sendMsg("host", "vlt", JSON.stringify({ op: "use", w: v.w, id: v.s.id, has: held })); return; }
        var res = rule(r, v.w, v.s.id, has); apply(r, v, res, true); };
    // (12-20, the user: "instead of using a button, remove that as i want players to use the keys from the inventory via call_sub_menu") a key /
    // card's "Use" in its inventory sub menu (patch 97zzz-r78keys D: init_item_activation -> $vault_use_id): the machine / sealed door / dropbox
    // within USE_R that takes this key, with only this key counted
    var USE_R = 60;
    function needs(s) { return s.kind === "sgen" ? KEY.shipBlue : s.kind === "gen" ? KEY.orange : s.kind === "power" ? KEY.red : s.kind === "door" ? KEY.cardRed : s.kind === "bdoor" ? KEY.cardGreen : s.kind === "crate" ? (s.key || -1) : -1; }
    V.useKey = function (id) { var r = rt(); if (!r || !inMap(r)) return; id = Number(id || getG(r, "vault_use_id")); var me = player(r); if (!me || !id) return; V.used = id;
        var best = null, bd = 1e9; for (var k in V.objs) { var o = V.objs[k]; if (!o || !o.C || !ownd(o) || needs(o.__vault.s) !== id) continue; var s = o.__vault.s, d; if (s.kind === "crate" && !onBoxFloor(o.__vault.w)) continue;
            if (s.kind === "door") d = Math.hypot(me.x - o.x, me.y - (o.y + 14)); else if (s.kind === "bdoor") d = Math.hypot(me.x - (o.x + 46), me.y - (o.y + 40)); else { var dx = Math.max(0, Math.abs(me.x - o.x) - (s.w || 30) / 2), dy = Math.max(0, Math.abs(me.y - o.y) - (s.h || 30) / 2); d = Math.hypot(dx, dy); }
            if (d <= USE_R && d < bd) { bd = d; best = o; } }
        if (!best) { say("There is nothing here to use it on.", 13421772); return; }
        var v = best.__vault; if (!local(v.w)) { var held = {}; held[id] = 1; N().sendMsg("host", "vlt", JSON.stringify({ op: "use", w: v.w, id: v.s.id, has: held })); return; }
        apply(r, v, rule(r, v.w, v.s.id, function (k) { return k === id && has(k); }), true); };
    function apply(r, v, res, local) {
        if (res.take && local) take(res.take);
        if (res.msg) say(res.msg, res.ok ? 10092441 : 16760576);
        if (res.sound) { var o = V.objs[v.w + ":" + v.s.id]; if (o) snd(res.sound, -4, o.x, o.y); }
        if (res.door) openDoor(r, v.w);
        if (res.open) { var o2 = V.objs[v.w + ":" + v.s.id]; if (o2) search(r, o2); }
        if (!isClient()) { save(r); V.sendState(); }
    }
    function openDoor(r, w) { }   // (the baked quarters' door opens by itself once MDZOilRig.sealed says no)
    // the host: a client's ask
    window.MDZNet = window.MDZNet || {};
    window.MDZNet.onVault = function (data, from, role) {
        var m = null; try { m = JSON.parse(data); } catch (e) { return; } var r = rt(); if (!r || !m) return;
        if (m.op === "st" && role === "client") { V.st = m.s; V.stAt = Date.now(); savedRaw = ""; return; }
        if (m.op === "res" && role === "client") { var o = V.objs[m.w + ":" + m.id]; apply(r, o ? o.__vault : { w: m.w, s: { id: m.id } }, m.res, true); return; }
        if (m.op === "use" && role === "host") { var n = N(), pp = n.peerPos && n.peerPos[from], o2 = V.objs[m.w + ":" + m.id];
            if (!o2 || !pp || Math.abs(pp.x - o2.x) > 90 || Math.abs(pp.y - o2.y) > 90) return;
            var held = m.has || {}, res = rule(r, m.w, m.id, function (k) { return !!held[k]; });
            if (res.open) res = { ok: 1, open: 1, take: res.take, msg: res.msg, sound: res.sound }; if (res.door) openDoor(r, m.w); save(r); V.sendState();
            n.sendMsg(from, "vlt", JSON.stringify({ op: "res", w: m.w, id: m.id, res: { ok: res.ok, take: res.take, msg: res.msg, sound: res.sound, open: res.open } })); }
    };
    V.sendState = function () { if (!isHost()) return; V.sentAt = Date.now(); try { N().sendMsg("all", "vlt", JSON.stringify({ op: "st", s: V.st })); } catch (e) { } };
    // the sealed building: the East rig's quarters (MDZOilRig: its doorway a wall, its door shut) until the Red access card opened it. (MDZNet.doorSealed:
    // the game's own doors - none sealed since the follow-up moved the sealed building from the officers' hut to the quarters; kept for a later one)
    window.MDZNet.doorSealed = function (x, y) { return false; };
    V.sealed = function (w, id) { if (w === "shipin" && id === "secure") return !(V.st && V.st.ship && V.st.ship.pow); return w === "east" && id === "quarters" && !(V.st && V.st.door); };

    // ---- the loot (the host's / single player's): rolled into a hidden stash at the dropbox -----------------------------------------------------------
    var GUNS = [   // [id, weight, ammo] - the user's rarities: Mythic OSV / M82 / AX-50, Legendary .338s, Epic SCAR / SR-25, Rare Spear / PKM, Uncommon M249 / SV-98, common M70 / SVD
        [242, 2, 758], [856, 1, 104], [857, 1, 104], [858, 4, 855], [859, 4, 855], [860, 4, 855], [247, 8, 138], [249, 8, 138], [248, 12, 138], [246, 12, 13],
        [241, 16, 11], [186, 16, 13], [195, 22, 138], [168, 22, 13]];
    var ATT_COMMON = [77, 111, 112, 124, 146, 809, 811, 820, 89], ATT_RARE = [[79, 10], [98, 8], [818, 6], [819, 6], [816, 6], [1397, 5], [149, 5], [866, 4], [867, 1]];
    var FOOD = [85, 85, 1, 2, 1402, 1403, 1405, 54], MEDS = [18, 18, 45, 19, 28, 708, 1168, 29];
    var VEST_HI = [400, 402, 403, 408, 416], HELM_HI = [269, 277, 282, 286, 290, 291, 293, 295, 273, 278], VEST_ALL = [400, 401, 402, 403, 404, 405, 408, 416], HELM_ALL = [251, 263, 269, 270, 273, 277, 278, 282, 290, 291, 299];
    var CIVIL = [7, 55, 24, 35, 39, 41, 42, 75, 22, 1113, 1240];   // (12-22: banana, canteen, matches, sewing kit, duct tape, rope, hunting knife, radio, 9V battery (not the lighter 125: locked offline, the game drops matches); the fuel parts are Extract Mode's. Was ... 81, 108, 64, 66: a suppressor and a GP-25 are not civilian, 64 / 66 are admin powers)
    var GUN308 = [175, 864, 247, 249];   // (the medical box: "1 random 308 weapons (Assault Rifle Only)")
    function wpick(L) { var s = 0, i; for (i = 0; i < L.length; i++) s += L[i][1]; var x = rnd() * s; for (i = 0; i < L.length; i++) { x -= L[i][1]; if (x <= 0) return L[i]; } return L[L.length - 1]; }
    // the game's own unlocks (Spawn_drop makes nothing for them offline until unlocked): the SV-98 ($sv98_unlock; online / free roam always)
    function locked(id) { var r = rt(); if (!r || id !== 186) return false; return !(Number(getG(r, "mp_online")) === 1 || Number(getG(r, "fr_on")) === 1 || Number(getG(r, "sv98_unlock")) === 1); }
    // (12-20, the user: "for the loot of the crates make it random and not spawn everything i mentioned. only hightiers could spawn alot like it is now
    // but in a chance" + "remove the tarkov items inside, they are not suppose to spawn in normal mode") - every part is a roll; the High-Tier box's
    // full set (as listed) only on a JACKPOT roll (CH.jackpot); the chain's keys stay sure (the medical box's Black Key, the Green box's Blue Ship Key);
    // the Tarkov items (1001-1393: round 40-43's, Extract Mode's) only in Extract Mode ($mdz_extract)
    var CH = { jackpot: 0.18, medJackpot: 0.12 };
    function ch(p) { return rnd() < p; }
    function tarkov(id) { return id >= 1001 && id <= 1393; }
    function extractOn() { var r = rt(); return !!(r && Number(getG(r, "mdz_extract")) === 1); }
    function lootOf(id) {
        var L = [], full = [], low = [], big = false, i;   // full: items whose durability is set to 100; low: worn out (15 - 35)
        if (id === "black") { big = V.test.jackpot !== undefined ? !!V.test.jackpot : ch(CH.jackpot);
            if (big || ch(0.8) || V.test.gun) { var GU = GUNS.filter(function (q) { return !locked(q[0]); }), g = V.test.gun ? GUNS.filter(function (q) { return q[0] === V.test.gun; })[0] || wpick(GU) : wpick(GU), na = big ? 3 : 1 + (ch(0.5) ? 1 : 0); L.push(g[0]); for (i = 0; i < na; i++) L.push(g[2]); }
            for (i = 0; i < 2; i++) if (big || ch(0.4)) L.push(pick(FOOD));
            for (i = 0; i < 2; i++) if (big || ch(0.4)) L.push(pick(ATT_COMMON));
            if (big || ch(0.35)) L.push(wpick(ATT_RARE)[0]); if (big || ch(0.1)) L.push(wpick(ATT_RARE)[0]);
            if (big || ch(0.4)) { var v = pick(VEST_HI); L.push(v); full.push(v); } if (big || ch(0.4)) { var h = pick(HELM_HI); L.push(h); full.push(h); }
            if (big || ch(0.12)) L.push(pick([413, 703])); }
        else if (id === "medic") { big = V.test.jackpot !== undefined ? !!V.test.jackpot : ch(CH.medJackpot);
            var nm = big ? 3 : 1 + Math.floor(rnd() * 3); for (i = 0; i < nm; i++) L.push(pick(MEDS)); if (big || ch(0.5)) L.push(708);
            if (big || ch(0.35)) L.push(pick(VEST_ALL)); if (big || ch(0.35)) L.push(pick(HELM_ALL));
            if (big || ch(0.3)) L.push(303); if (big || ch(0.3)) L.push(355); if (big || ch(0.25)) L.push(pick([134, 257])); if (big || ch(0.1)) L.push(pick([413, 703]));
            if (big || ch(0.3)) { L.push(pick(GUN308), 138); if (big || ch(0.5)) L.push(138); }
            L.push(KEY.black); }
        else if (id === "green") { var n = 1 + (ch(0.25) ? 1 : 0), G2 = [[246, 3, 13], [248, 3, 138], [241, 4, 11], [186, 4, 13], [156, 5, 13], [231, 5, 138]].filter(function (q) { return !locked(q[0]); });
            for (i = 0; i < n; i++) { var x = wpick(G2); L.push(x[0], x[2]); }
            var nm2 = 1 + (ch(0.4) ? 1 : 0); for (i = 0; i < nm2; i++) L.push(pick(MEDS)); if (ch(0.35)) L.push(pick(VEST_ALL)); if (ch(0.35)) L.push(pick(HELM_ALL));
            L.push(KEY.shipBlue); }
        else if (id === "bgreen") {   // (D1) "a high chance of a Blue Keycard around 70/100 chance. if not, it will just spawn usual officer's keycard (Advance Keycard id 126) bunker loot where it contains flamethrower, minigun or pkm, or m249, osv randomly along with civilian items, food, or medical supplies, ammo, vest and helmet"
            var blue = V.test.blue !== undefined ? !!V.test.blue : ch(0.7); L.push(blue ? KEY.cardBlue : 126);
            if (!blue || ch(0.5)) { var bg = wpick([[243, 6, 462], [245, 4, 138], [246, 8, 13], [241, 8, 11], [242, 1, 758]]); L.push(bg[0], bg[2]); if (ch(0.5)) L.push(bg[2]); }
            for (i = 0; i < 2; i++) if (ch(0.5)) L.push(pick(FOOD)); for (i = 0; i < 2; i++) if (ch(0.45)) L.push(pick(MEDS)); if (ch(0.4)) L.push(pick(CIVIL));
            if (ch(0.4)) L.push(pick(VEST_ALL)); if (ch(0.4)) L.push(pick(HELM_ALL)); }
        else if (id === "sbio") {   // (D2) "Biohazard crate (Blue card) gives officer-card loot, attachments, high-tier helmet (Maska / Vulkan + face shield / Altyn), rare low-durability .338, Red card 50/50"
            var og = wpick([[243, 6, 462], [245, 4, 138], [246, 8, 13], [241, 8, 11], [242, 2, 758]]); L.push(og[0], og[2]); if (ch(0.5)) L.push(og[2]);
            L.push(pick(ATT_COMMON)); if (ch(0.6)) L.push(wpick(ATT_RARE)[0]); if (ch(0.3)) L.push(wpick(ATT_RARE)[0]);
            var hh = pick([290, 291, 293, 295, 269]); L.push(hh); full.push(hh);
            if (V.test.r338 !== undefined ? V.test.r338 : ch(0.15)) { var rr = pick([858, 859, 860]); L.push(rr, 855); low.push(rr); }
            if (V.test.red !== undefined ? V.test.red : ch(0.5)) L.push(KEY.cardRed);
            for (i = 0; i < 2; i++) if (ch(0.5)) L.push(pick(MEDS)); if (ch(0.4)) L.push(pick(CIVIL)); if (ch(0.35)) L.push(pick(VEST_HI)); }
        if (!extractOn()) L = L.filter(function (q) { return !tarkov(q); });
        while (L.length < 3) L.push(pick(FOOD.filter(function (q) { return !tarkov(q); })));   // (never a near-empty box)
        return { items: L, full: full, low: low, big: big };
    }
    V.lootOf = lootOf;
    // an item made on the ground the way the admin spawner does (MDZ_ADMIN_ITEMS row [8]: "p" = only a survivor's own drop makes it - the probe
    // r78lootfam: SV-98 186, Hazmat Suit 703, Balaclava 134 came to nothing by Spawn_drop -, a number = Spawn_drop's own id for it, 0 = nothing)
    var HOW = null; function how(id) { if (!HOW) { HOW = {}; var T = typeof MDZ_ADMIN_ITEMS !== "undefined" ? MDZ_ADMIN_ITEMS : null; ((T && T.i) || []).forEach(function (q) { HOW[q[0]] = q[8]; }); } return HOW[id]; }
    // (12-22, r78allloot / r78spawnid) the game's Spawn_drop swaps a locked item for a common one offline: the Keycard 126 is an Army Knife
    // (t392) unless $item_unlock_xxx - Bunker C's green box gives that card as the chain's fallback (no Blue Keycard), so it is made unlocked
    var FORCE = { 126: "item_unlock_xxx" };
    function spawnItem(r, id, x, y) { var s = how(id); if (s === 0) return false;
        if (FORCE[id]) { var fk = FORCE[id], fv = getG(r, fk); setG(r, fk, 1); try { call("Spawn_drop", [id, x, y, -1, -1, -1]); } finally { setG(r, fk, fv); } return true; } if (s === "p") call("Spawn_drop_from_player", [id, x, y, 1]); else call("Spawn_drop", [typeof s === "number" && s > 0 ? s : id, x, y, -1, -1, -1]); return true; }
    V.spawnItem = function (id, x, y) { var r = rt(); return r ? spawnItem(r, id, x, y) : false; };
    function roll(r, o, id, done) {
        var n = N(); if (!n || typeof n.tkCapture !== "function") { V.err = "no MDZNet stash"; return; }
        var sb = n.tkStash ? n.tkStash(o) : null; if (!sb) { call("tk_stash2", [o.x, o.y]); sb = r.tj(Number(getG(r, "tk_last"))); } if (!sb) { V.err = "no stash"; return; }
        var sx = Math.round(o.x), sy = Math.round(o.y > 4000 ? o.y - 3000 : o.y + 3000), before = n.tkItemsAt(sx, sy), lo = lootOf(id);
        lo.items.forEach(function (it) { spawnItem(r, it, sx, sy); });
        setTimeout(function () { var got = n.tkCapture(sb.uid, sx, sy, before), F = r.S[1030];
            // the vest and the helmet whole (the user: "100% durability vest and helmet")
            if ((lo.full.length || (lo.low || []).length) && F && F.fg) F.fg.forEach(function (tp) { (tp.q || []).forEach(function (it) { var k = famVar(r, it, 1030, 0); if (k < 0 || Number(it.cc[k]) !== sb.uid) return; var ki = famVar(r, it, 1030, 16), kd = famVar(r, it, 1030, 6);
                if (ki >= 0 && kd >= 0 && lo.full.indexOf(Number(it.cc[ki])) >= 0) it.cc[kd] = 100; if (ki >= 0 && kd >= 0 && (lo.low || []).indexOf(Number(it.cc[ki])) >= 0) it.cc[kd] = 15 + Math.floor(rnd() * 21); }); });
            logp(id + " loot " + got + " " + JSON.stringify(lo.items)); V.lastLoot = { id: id, n: got, items: lo.items, stash: sb.uid, big: lo.big }; if (done) done(got); }, 180);
    }
    // the search (as the Tarkov containers': the game's cooldown bar), then the panel and the slot-by-slot mark
    // (12-21 P13) a box opened by its key this moment rolls its loot now (roll: the stash filled ~180 ms later; a client: the host's): looked again
    // a few times before it counts as empty (it was marked looted at once)
    function search(r, o, tries) { var n = N(), v = o.__vault; if (!n || V.searching) return; var sb = n.tkStash ? n.tkStash(o) : null;
        var items = sb && typeof n.storeItems === "function" ? n.storeItems(sb).length : 0;
        if (!items && (tries || 0) < 8 && v && box(v.s.id).s === 2) { setTimeout(function () { try { search(r, o, (tries || 0) + 1); } catch (e) { V.err = "search: " + e; } }, 250); return; }
        if (!sb || !items) { if (v && local(v.w)) { box(v.s.id).s = 3; if (!isClient()) { save(r); V.sendState(); } } say("It's empty.", 13421772); return; }
        var ms = V.test.instant ? 150 : 1200 + 300 * items; V.searching = { o: o, sb: sb, t0: Date.now(), ms: ms, n: items }; call("tk_cool", [ms / 1000]); }
    function searchTick(r, me) { var S = V.searching; if (!S) return; if (Math.hypot(me.x - S.o.x, me.y - S.o.y) > 80) { V.searching = null; call("tk_cool", [0]); say("Search interrupted.", 16760576); return; }
        if (Date.now() - S.t0 < S.ms) return; V.searching = null; var n = N(); try { n.tkOpen(S.sb, { name: tr(S.o.__vault.s.title || S.o.__vault.s.name || "Cargo Dropbox") }); } catch (e) { V.err = "open: " + e; }
        if (!V.revealed[S.sb.uid]) V.reveal = { t0: Date.now() + 250, n: S.n, sb: S.sb.uid, hid: {} }; }

    // ---- (round 78 C11) the slot-by-slot search mark --------------------------------------------------------------------------------------------------
    //   The user: "add a circling search animation similar to tarkov or arena breakout, where it doesnt reveal the items and just do this search icon
    //   animation first on each slots" (inspect_chest_sheet0.png = images/vault_inspect-sheet0.png). The open panel's listing (tk_open2: the barrel's
    //   listing for a stash) puts each item's picture on Rust_layer (v0 "pickpile") and its condition label (t1544) on GUI_overs. While the mark
    //   runs: the pictures and labels not reached yet are hidden; the mark circles over the next one; REVEAL_MS each. Done once per dropbox stash.
    var REVEAL_MS = 450, MAG = null; V.revealed = {};
    function magEl() { if (MAG) return MAG; if (!document.body) return null; MAG = document.createElement("img"); MAG.src = "images/vault_inspect-sheet0.png";
        MAG.style.cssText = "position:fixed;left:0;top:0;width:32px;height:32px;image-rendering:pixelated;pointer-events:none;z-index:8999;display:none;"; document.body.appendChild(MAG); return MAG; }
    function magOff() { if (MAG && MAG.style.display !== "none") MAG.style.display = "none"; }
    function canvasRect() { var c = document.getElementById("c2canvas") || document.querySelector("canvas"); return c ? c.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }; }
    function listing(r) { var L = layerNamed(r, "Rust_layer"), out = []; ((L && L.q) || []).forEach(function (o) { if (o && o.cc && o.cc[0] === "pickpile") out.push(o); });
        return out.sort(function (a, b) { return Math.round((a.y - b.y) / 30) || a.x - b.x; }); }
    function labelsOf(r, o) { var L = layerNamed(r, "GUI_overs"), out = []; ((L && L.q) || []).forEach(function (q) { if (q && q.type && q.type.name === "t1544" && Math.abs(q.x - o.x) < 30 && q.y - o.y > 0 && q.y - o.y < 50) out.push(q); }); return out; }
    function vis(S, o, on) { if (!o) return; if (!on) { if (o.visible !== false) { o.visible = false; S.hid[o.uid] = o; try { o.P && o.P(); } catch (e) { } } } else if (S.hid[o.uid]) { o.visible = true; delete S.hid[o.uid]; try { o.P && o.P(); } catch (e) { } } }
    function revealEnd(S, done) { for (var u in S.hid) { var o = S.hid[u]; if (o) { o.visible = true; try { o.P && o.P(); } catch (e) { } } } S.hid = {}; if (done) V.revealed[S.sb] = 1; V.reveal = null; magOff(); }
    function revealTick(r) { var S = V.reveal; if (!S) { magOff(); return; }
        if (!S.raf && typeof requestAnimationFrame === "function") { S.raf = 1; (function loop() { if (V.reveal !== S) return; try { var r2 = rt(); if (r2) revealTick(r2); } catch (e) { } requestAnimationFrame(loop); })(); }   // (smooth: every drawn frame while it runs)
        if (Number(getG(r, "car_box")) !== 2 || Number(getG(r, "store_stash")) !== 1 || Number(getG(r, "store_uid")) !== S.sb) { revealEnd(S, false); return; }   // (closed before the end: searched again next time)
        var now = Date.now(), I = listing(r), per = V.test.instant ? 80 : REVEAL_MS, k = Math.max(0, Math.floor((now - S.t0) / per)); V.revealK = k;
        I.forEach(function (o, i) { var on = i < k; vis(S, o, on); labelsOf(r, o).forEach(function (q) { vis(S, q, on); }); });
        if (k >= I.length) { revealEnd(S, true); return; }
        // (the slot's place on the screen: the layer's own layerToCanvas - 2.3.3's layer.Ra(x, y, getX), CSS px from the canvas' corner; a GUI
        // layer's view rect (Ca / Ha) is not where it is drawn)
        var o = I[k], L = o.C || layerNamed(r, "Rust_layer"), m = magEl(); if (!m || !L || typeof L.Ra !== "function") return; var R = canvasRect(), a = (now - S.t0) / per * Math.PI * 2;
        var cx = L.Ra(o.x, o.y, true), cy = L.Ra(o.x, o.y, false), sx = Math.abs(L.Ra(o.x + 100, o.y, true) - cx) / 100 || 1, rad = 7 * sx, sz = Math.round(46 * sx);
        var x = R.left + cx + Math.cos(a) * rad - sz * 0.42, y = R.top + cy + Math.sin(a) * rad - sz * 0.42;
        m.style.width = m.style.height = sz + "px"; m.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)"; m.style.display = "block"; }

    // ---- (12-20) /*r78reset*/ the resets: raid it again ----------------------------------------------------------------------------------------------
    //   The user: "all these new monuments, crates, keycards, generators, events timers. should reset in an appropriate time so that players can raid
    //   it again if they ever wanted to". Host / single player, every 5 s; the times are kept in V.st (the save), so leaving and coming back counts:
    //   - a dropbox opened (s 2) or found empty (s 3): shut again (s 0: a new countdown, a new roll) RESET_MIN[id] minutes after it opened, once nobody
    //     is within RESET_NEAR px of it; a box with items still in its stash waits twice as long, then (12-22 S4, the user: "the items get stacked.
    //     please clear leftover loot when resetting") its leftovers are destroyed (clearStash) before the new roll
    //   - the East chain (generator, power, the sealed quarters' door): off and shut again CHAIN_MIN minutes after the door opened, once nobody is on
    //     or near the East rig and neither of its boxes is counting / waiting for its key (the keys and the cards are used up again)
    //   - the cargo ship (its generator, the secured room, the Biohazard crate): once the ship has sailed a new loop of its lane and SHIP_RESET_MIN
    //     have passed since the generator was started, with nobody aboard (shipTick); its crates restock every loop, its zombies every SHIP_ZT
    //   - Bunker C's airlock (door B, the Green box): every bunker run (bkState); the castle chest: the game's own respawn (it is a t796 crate)
    var RESET_MIN = { black: 60, medic: 45, green: 45 }, CHAIN_MIN = 60, SHIP_RESET_MIN = 30, RESET_NEAR = 1500, resetAt = 0;
    function minutes(m) { return V.test.resetMs !== undefined ? V.test.resetMs : m * 60000; }
    function stashLeft(r, o) { var n = N(), sb = n && n.tkStash ? n.tkStash(o) : null; return sb && typeof n.storeItems === "function" ? n.storeItems(sb).length : 0; }
    // the stash's items (inventory items t1030 / t1033 whose container var is the stash's uid) destroyed: the host's item snapshot drops them for
    // every client too
    function clearStash(r, sb) { var n = N(), items = sb && n && typeof n.storeItems === "function" ? n.storeItems(sb) : [], k = 0;
        items.forEach(function (it) { try { if (it && !it.__gone) { r.$e(it); k++; } } catch (e) { } }); return k; }
    V.clearStash = function (o) { var r = rt(), n = N(), sb = r && n && n.tkStash ? n.tkStash(o) : null; return sb ? clearStash(r, sb) : -1; };
    function vnow(now) { return now + ((V.st && Number(V.st.ff)) || 0) * 1000; }
    // (12-23 /*r79rearm*/) a rig's crate reset brings its mercenary garrison back (MDZMerc.rearm: the rig's cleared mark off; west / east only)
    function rearm(w) { try { if (window.MDZMerc && MDZMerc.rearm && MDZMerc.rearm(w)) logp(w + " rig: the mercenaries are back"); } catch (e) { } }
    function resetTick(r, now) { now = vnow(now);
        if (isClient() || now - resetAt < (V.test.resetMs !== undefined ? 500 : 5000)) return; resetAt = now; var st = V.st; if (!st || !st.box) return; var P = peopleAt(r), changed = false;
        Object.keys(SPOTS).forEach(function (w) { SPOTS[w].forEach(function (sp) { var mins = RESET_MIN[sp.id]; if (sp.kind !== "crate" || !mins) return; var b = st.box[sp.id]; if (!b || (b.s !== 2 && b.s !== 3)) return;
            if (!b.op) { b.op = now; changed = true; return; } var o = V.objs[w + ":" + sp.id], age = now - b.op;
            if (age < minutes(mins) || (o && nearBox([o.x, o.y, o.x, o.y], P, RESET_NEAR))) return;
            var left = o && b.s === 2 ? stashLeft(r, o) : 0; if (left && age < 2 * minutes(mins)) return;
            if (o) { var n = N(), sb = n && n.tkStash ? n.tkStash(o) : null; if (sb) { delete V.revealed[sb.uid]; var gone = clearStash(r, sb); if (gone) logp(sp.id + " leftovers cleared: " + gone); } }
            b.s = 0; b.left = 0; b.op = 0; delete b.wv; changed = true; logp(sp.id + " reset (" + Math.round(age / 60000) + " min)"); rearm(w); }); });
        if (st.door && !st.doorAt) { st.doorAt = now; changed = true; }
        if (st.door && st.doorAt && now - st.doorAt >= minutes(CHAIN_MIN)) { var E = rigOf("east"), busy = ["black", "medic"].some(function (id) { var b = st.box[id]; return b && (b.s === 1 || b.s === 4); });
            if (!busy && !(E && E.box && nearBox(E.box, P, RESET_NEAR))) { st.gen = 0; st.pow = 0; st.door = 0; st.doorAt = 0; changed = true; logp("east chain reset"); rearm("east"); } }
        if (changed) { save(r); V.sendState(); }
    }
    V.resetTick = function () { var r = rt(); if (r) { resetAt = 0; resetTick(r, Date.now()); } };

    // ---- the clock: counting boxes, beeps, the siren, opening ----------------------------------------------------------------------------------------
    var lastSec = 0, GAME_PACE = 0.633;   // (the game clock's own pace: ~0.63 game minutes a real second - tools/test/round78-probes/r78gameclock.cjs)
    function gameMin(r) { return (Number(getG(r, "Day_survived")) || 0) * 1440 + (Number(getG(r, "Timer_ALL")) || 0); }
    function clock(r, now) {
        var cl = isClient(); if (now - lastSec < 1000) return; var dt = lastSec ? Math.min(5, (now - lastSec) / 1000) : 1; lastSec = now;
        // (12-22, the user: "timer of the crates should be affected by ingame time. i noticed when i fast forward time it does not get affected at all")
        // the countdowns follow the game's clock when it runs faster than its own pace (sleeping, a time skip, a faster day): the game minutes passed
        // ($Day_survived x 1440 + $Timer_ALL) / GAME_PACE = the seconds they stand for; never slower than real time; at most one game day a step;
        // a loaded save starts the count again (tick: V.gm0 = null). The seconds a fast-forward added beyond real time add up in the state ($vault_state
        // .ff, saved): the resets (resetTick, the ship's) count on vnow() = real time + those seconds, so a skip brings them nearer too
        var gm = gameMin(r); if (V.gm0 != null && gm > V.gm0) { var ff = (gm - V.gm0) / GAME_PACE; if (ff > dt * 1.6) { var d0 = dt; dt = Math.min(ff, 1440 / GAME_PACE); V.ffSec = (V.ffSec || 0) + dt; if (!cl && V.st) V.st.ff = Math.round(((Number(V.st.ff) || 0) + dt - d0) * 10) / 10; } } V.gm0 = gm;
        Object.keys(SPOTS).forEach(function (w) { if (cl && w !== "bunkerc") return; SPOTS[w].forEach(function (s) { if (s.kind !== "crate") return; if (w === "bunkerc" && !bunkerOn(r)) return; var b = box(s.id), o = V.objs[w + ":" + s.id]; if (b.s !== 1) return;
            if (s.bwave && o) bkWave(r, o, now);
            b.left = Math.max(0, b.left - dt * (V.test.fast || 1));
            if (b.left <= 0 && o) { if (s.key) b.s = 4; else { b.s = 2; roll(r, o, s.id, function () { save(r); V.sendState(); }); } if (V.waveOn === w + ":" + s.id) V.waveOn = null; logp(s.id + (s.key ? " decrypted" : " open")); } }); });
        if (cl) return; save(r); if (isHost() && now - (V.sentAt || 0) > 3000) V.sendState();
    }
    // (D1) the airlock dropbox counting: the zombies hear it (the game's noice: every controller within 2600 px turns to it) and come out of the room's
    // vents and the bunker's own wall spawns (t975 anim "Wall_spawn") within 2400 px - a new point each (t975 v0 = 99, hidden) and the game's Spawn_NPC;
    // a wave every 25 s while it counts (the first at once), at most BK_MAX zombies a countdown
    var BK_MAX = 30, BK_KINDS = [1, 1, 3, 3, 7, 8, 24, 5, 17];
    function bkWave(r, o, now) { var W = V.bkWave || (V.bkWave = { at: 0, n: 0 }); if (now - (W.noise || 0) > 3000) { W.noise = now; call("noice", [Math.round(o.x), Math.round(o.y), 2600]); }
        if (W.at && now - W.at < 25000) return; W.at = now; if (W.n >= BK_MAX) return; var g = siteOf(r, "bunkerc"); if (!g) return;
        var pts = BK_VENTS.map(function (v) { return [g.ox + v[0], g.oy + v[1]]; }), T975 = r.S[975], L = layerNamed(r, "Buildings");
        ((T975 && T975.q) || []).forEach(function (p) { if (p.ab && p.ab.name === "Wall_spawn" && Math.hypot(p.x - o.x, p.y - o.y) < 2400 && pts.length < 9) pts.push([p.x, p.y]); });
        pts.forEach(function (p) { if (W.n >= BK_MAX || !T975 || !L) return; var q; try { q = r.Yn(T975, L, p[0], p[1]); } catch (e) { return; } if (!q) return; q.cc[0] = 99; q.cc[1] = 1; q.cc[2] = 0; q.visible = false; /* (12-23) spent: the game's Z_spawners never shows it (the red square) */
            call("Spawn_NPC", [q.uid, 40, pick(BK_KINDS), 0]); W.n++; });
        logp("bunker wave " + W.n); }
    // the sounds every machine makes for itself from the state (the beep near a counting box, the Black box's siren along the coast)
    // (R78 N3/N4: the alarms play on the STATE change, so every machine near it hears them - a box going to "counting" plays vault_crate_alarm
    // (every dropbox, the Green one too), the sealed door going open plays vault_door_alarm; the first look at a saved state is silent)
    var beepAt = {}, sirenAt = 0, wasS = {}, wasDoor = null, ALARM_R = 1400, SIREN_GAP = 2070, doorAlarm = null, DOOR_ALARM_MS = 60000, DOOR_ALARM_LEN = 6250;
    V.doorAlarm = function () { return doorAlarm ? { left: doorAlarm.until - Date.now() } : null; };
    function alarmDb(d) { return d < 300 ? -1 : -4 - Math.min(24, (d - 300) / 60); }
    var wasIsl = null;
    function sounds(r, me, now) {
        // (no alarm from a state that only just ARRIVED: a client before its first "st" from the host, or another island's state)
        if ((isClient() && !V.stAt) || V.st.isl !== wasIsl) { wasS = {}; wasDoor = null; wasIsl = isClient() && !V.stAt ? null : V.st.isl; if (isClient() && !V.stAt) return; }
        var door = !!V.st.door; if (wasDoor === false && door) { var dO = null; for (var k in V.objs) { var q = V.objs[k]; if (q && q.__vault && q.__vault.s.kind === "door") dO = q; }
            if (dO) { doorAlarm = { until: now + DOOR_ALARM_MS, at: 0, o: dO }; } } wasDoor = door;
        // (12-21 Q5, the user: "for the red keycard door in the kitchen building in east oil rig, please make sure the alarm goes on and on for 1
        // minute") the alarm (6.3 s) played back to back for DOOR_ALARM_MS, from where the door is; the dropboxes' alarms stay one-shot
        if (doorAlarm && now < doorAlarm.until && now - doorAlarm.at >= DOOR_ALARM_LEN) { doorAlarm.at = now; var dd = Math.hypot(me.x - doorAlarm.o.x, me.y - doorAlarm.o.y); if (dd < ALARM_R * 1.5) snd("vault_door_alarm", alarmDb(dd / 1.5), doorAlarm.o.x, doorAlarm.o.y); }
        if (doorAlarm && now >= doorAlarm.until) doorAlarm = null;
        Object.keys(SPOTS).forEach(function (w) { SPOTS[w].forEach(function (s) { if (s.kind !== "crate") return; if (w === "bunkerc" && !bunkerOn(r)) return; var b = box(s.id), o = V.objs[w + ":" + s.id], was = wasS[s.id]; wasS[s.id] = b.s; if (!o) return;
            var d = Math.hypot(me.x - o.x, me.y - o.y);
            if (was !== undefined && was !== 1 && b.s === 1 && d < ALARM_R) snd("vault_crate_alarm", alarmDb(d), o.x, o.y);
            if (b.s !== 1) return; var gap = b.left <= 10 ? 500 : 1000;
            if (d < 700 && now - (beepAt[s.id] || 0) > gap) { beepAt[s.id] = now; snd("vault_beep", -6 - d / 60, o.x, o.y); }
            if (s.siren && d < SIREN_R && now - sirenAt > SIREN_GAP) { sirenAt = now; var db = d < 400 ? -2 : -8 - Math.min(22, d / 400); snd("vault_siren", db, d < 400 ? o.x : me.x + (o.x - me.x) * 120 / d, d < 400 ? o.y : me.y + (o.y - me.y) * 120 / d); } }); }); }

    // ---- the offer: the nearest machine / dropbox / the sealed door within reach ----------------------------------------------------------------------
    // (round 79, the user: "theres a bug where the white and black dropbox crate can be interacted/activated on the rooftop/2nd floor") a rig's
    // dropbox stands on its deck: used only by a survivor on that rig's deck floor - not from a roof / an upper floor over it (MDZOilRig: a raised
    // area) nor from the sea under the rig
    function onBoxFloor(w) { var O = window.MDZOilRig; if (w !== "east" && w !== "west") return true; if (!O || !O.rigs || !O.rigs.length || typeof O.raisedLevel !== "function") return true;
        if (O.rig !== w || !O.level || O.level === "sea") return false; return !O.raisedLevel(w, O.level); }
    V.onBoxFloor = onBoxFloor;
    function offer(r, me) { var best = -1, bd = 1e9, btn = 0;
        for (var k in V.objs) { var o = V.objs[k]; if (!o || !o.C || !ownd(o)) continue; var s = o.__vault.s, d; if (s.kind === "crate" && !onBoxFloor(o.__vault.w)) continue;
            if (s.kind === "door") { if (V.st.door) continue; d = Math.hypot(me.x - o.x, me.y - (o.y + 14)); if (d > 34) continue; doorNear = true; }
            else if (s.kind === "bdoor") { if (bkState(r).door) continue; d = Math.hypot(me.x - (o.x + 46), me.y - (o.y + 77)); if (d > 50) continue; bdoorNear = true; }
            else { var hw = (s.w || 30) / 2, hh = (s.h || 30) / 2, dx = Math.max(0, Math.abs(me.x - o.x) - hw), dy = Math.max(0, Math.abs(me.y - o.y) - hh); d = Math.hypot(dx, dy); if (d > REACH) continue;
                // (12-20, the user: "it should only be accessible when player is in front of it, not in the back or behind the wall outside") against a
                // wall: only from the floor in front (the feet below its middle, not past its sides)
                if (s.front && (me.y < o.y + 4 || Math.abs(me.x - o.x) > hw + 10)) continue;
                if (s.kind === "crate" && box(s.id).s === 3) continue; }
            if (d < bd) { bd = d; best = o.uid; btn = s.kind === "crate" ? 1 : 0; } }   // (12-20: machines and the door - no button: the key's Use)
        V.near = best; setG(r, "vault_near", best); setG(r, "vault_btn", btn);
        // (12-21 Q2, the user: "when i go near the door of the crate building in east oil rig, a message should show that the door is inactive and needs
        // to get powered to access") once each time one walks up to it (again after 8 s away or 20 s there)
        var t = Date.now(); if (doorNear && (!doorSaid || t - doorSaid > 20000)) { doorSaid = t;
            // (two short lines 2.5 s apart: the over-head text is one line - a long one ran under the phone HUD in Russian, a "\n" is clipped)
            var A = rgbN(255, 196, 60), two = !V.st.gen ? ["The door is inactive.", "No power: start the main generator in the blue maintenance room."] : !V.st.pow ? ["The door is inactive.", "Restore the power at the control room's power panel."] : ["The door is powered.", "Use the Red Oil Rig Access Card."];
            say(two[0], A); setTimeout(function () { say(two[1], A); }, 2500); }   // (amber: the game reads r + g*256 + b*65536)
        if (!doorNear) { if (doorSaid && t - doorLast > 8000) doorSaid = 0; } else doorLast = t; doorNear = false;
        if (bdoorNear && (!bdoorSaid || t - bdoorSaid > 20000)) { bdoorSaid = t; var A2 = rgbN(255, 196, 60); say("Green Keycard Access.", A2); setTimeout(function () { say("Use the Green Access Keycard.", A2); }, 2500); }
        if (!bdoorNear && bdoorSaid && t - bdoorSaid > 8000) bdoorSaid = 0; bdoorNear = false; }
    var bdoorNear = false, bdoorSaid = 0;
    var doorNear = false, doorSaid = 0, doorLast = 0;   // (doorLast: the last moment at the door)

    // ---- the key drops of the NPCs and the bosses (the host's / single player's) ---------------------------------------------------------------------
    var dropLast = null;
    function drop(id, x, y) { call("Spawn_drop", [id, Math.round(x), Math.round(y), -1, -1, -1]); V.drops++; logp("drop " + id); }
    function chance(p) { return rnd() < p * (V.test.dropX || 1); }
    // a zombie's death (patch E, beside round 43's tkKeyDrop): the tank (t849) and the fast boss (t1062 v3 = 21) - a Red key half the time
    V.zedDeath = function (x, y, special) { if (isClient()) return; var r = rt(); if (!r) return; var t = Date.now(); if (dropLast && Math.abs(dropLast.x - x) < 3 && Math.abs(dropLast.y - y) < 3 && t - dropLast.t < 1500) return; dropLast = { x: x, y: y, t: t };
        var boss = false, T849 = r.S[849], F = r.S[1062], i, j;
        if (T849 && (T849.q || []).some(function (o) { return Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3; })) boss = true;
        for (i = 0; !boss && F && F.fg && i < F.fg.length; i++) { var q = F.fg[i].q || [], k = famVar(r, q[0], 1062, 3); if (k < 0) continue; for (j = 0; j < q.length; j++) if (Math.abs(q[j].x - x) < 3 && Math.abs(q[j].y - y) < 3 && Number(q[j].cc[k]) === 21) { boss = true; break; } }
        if (boss && chance(0.5)) drop(KEY.red, x + 10, y + 12); };
    // mdz_merc.js / mdz_un.js deaths: kind "merc" (role 11 sniper, 12 Killa; rig 1 west 2 east) / "un" (role 0 leader)
    V.npcDeath = function (kind, role, rig, x, y) { if (isClient()) return;
        if (kind === "merc") { if (role === 12 && chance(0.5)) drop(KEY.red, x - 12, y + 10); if (role === 11) { if (chance(0.5)) drop(KEY.orange, x + 12, y + 10); if (rig === 1 && chance(0.6)) drop(KEY.cardGreen, x - 12, y + 14); } }
        if (kind === "merc" && role === 15 && chance(0.5)) drop(KEY.orange, x + 12, y + 10);   // (round 78 C8: the rig's bandits - C12's "bandits" Orange key)
        if (kind === "un" && role === 4 && chance(0.5)) drop(KEY.cardBlue, x - 14, y + 16);   // (round 78 F4: the UN Armed Lab Researcher - "a chance to spawn blue keycard")
        if (kind === "un") { if (chance(0.3)) drop(KEY.orange, x + 12, y + 10); if (role === 0 && chance(0.3)) drop(KEY.cardGreen, x - 12, y + 14); }
        if (kind === "bellcrash" && chance(0.25)) drop(KEY.orange, x, y + 16); };

    // ---- the countdown over a counting box: NATIVE (12-20, the user: "make everything native including the timer") - patch 97zzz-r78keys B2's copies of
    // the game's over-head text (client_log's t474, TY.timer: v0 text, v1 colour, v2 = 1 "changed" -> its event sets them) and the wpm_cooldown bar
    // (t938 frame 30x3 / t939 fill 1 px high, TY.barBg / TY.barFill: the fill's width = the part done). Local instances (each machine its own, from the
    // state); made within TXT_R of a counting / open box, gone when away or looted
    var TM = {}, TXT_LAYER = "Sunset_Dawn", BAR_LAYER = "Rain", BAR_W = 28;
    function rgbN(r, g, b) { return r + g * 256 + b * 65536; }
    var COL_RUN = rgbN(255, 255, 255), COL_END = rgbN(255, 90, 74), COL_OPEN = rgbN(120, 255, 120);
    // (round 79 last list 12-23, the user: "upon exiting and resume the game, the the mercs and crate timers somewhat does not resume properly") the timer
    // pieces (vtimer / vbar_bg / vbar_fill: copies without behaviours - no "No save") are SAVED with the world: a Continue brought back the old text frozen
    // at the time of the save beside the live one, and C2's recycled objects let a stale TM entry pass alive() as another box's piece (two boxes driving
    // one text). Each piece now carries the uid it was made with (__vtm) and every piece that is not one of TM's is destroyed (orphansOut)
    function mkLocal(r, tyName, layerName, x, y) { var T = typeNamed(r, tyName), L = layerNamed(r, layerName); if (!T || !L) return null; var o = null; try { o = r.Yn(T, L, x, y); } catch (e) { V.err = "timer: " + e; return null; } if (o) o.__vtm = o.uid; return o; }
    function alive(r, o) { return !!(o && o.C && o.uid > 0 && o.__vtm === o.uid && r.tj(o.uid) === o); }
    function orphansOut(r) { var own = {}, n = 0; for (var k in TM) { var m = TM[k]; [m.t, m.bg, m.fill].forEach(function (x) { if (alive(r, x)) own[x.uid] = 1; }); }
        [TY.timer, TY.barBg, TY.barFill].forEach(function (nm) { var T = nm && typeNamed(r, nm), q = T && T.q || []; for (var i = q.length - 1; i >= 0; i--) { var x = q[i]; if (!x || own[x.uid] || !mine(x)) continue; try { r.$e(x); n++; } catch (e) { } } });
        if (n) { V.orphans = (V.orphans || 0) + n; logp("timer pieces of a save cleared: " + n); } return n; }
    function tmGone(r, k) { var m = TM[k]; if (!m) return; [m.t, m.bg, m.fill].forEach(function (o) { if (alive(r, o)) try { r.$e(o); } catch (e) { } }); delete TM[k]; }
    function timers(r, me) { if (!TY || !TY.timer) return; var seen = {}; if (orphansOut(r)) return;
        for (var k in V.objs) { var o = V.objs[k]; if (!o || !ownd(o) || o.__vault.s.kind !== "crate" || !o.C) continue; var s = o.__vault.s, b = box(s.id);
            if ((b.s !== 1 && b.s !== 2 && b.s !== 4) || !me || Math.hypot(me.x - o.x, me.y - o.y) > TXT_R) continue; seen[k] = 1;
            var m = TM[k], top = Math.round(o.y - o.height / 2);
            if (!m || !alive(r, m.t)) { tmGone(r, k); m = TM[k] = { t: mkLocal(r, TY.timer, TXT_LAYER, o.x, top - 28), bg: mkLocal(r, TY.barBg, BAR_LAYER, o.x, top - 3), fill: mkLocal(r, TY.barFill, BAR_LAYER, o.x, top - 3), s: null, c: -1 };
                if (!m.t) { delete TM[k]; continue; } m.t.width = 90; m.t.height = 16; }
            var txt = b.s === 1 ? mmss(b.left) : b.s === 4 ? tr("LOCKED") : tr("OPEN"), col = b.s === 2 ? COL_OPEN : b.s === 4 || b.left <= 10 ? COL_END : COL_RUN;
            m.t.x = o.x; m.t.y = top - 28; m.t.visible = true; if (m.t.cc && (m.s !== txt || m.c !== col)) { m.s = txt; m.c = col; m.t.cc[0] = txt; m.t.cc[1] = col; m.t.cc[2] = 1; }
            try { m.t.P(); } catch (e) { }
            var done = b.s === 2 || b.s === 4 ? 1 : Math.max(0, Math.min(1, 1 - b.left / (s.secs || 1)));
            // (12-21 Q1, the user: "its fill is not placed inside its bar") the frame t938's picture is drawn 19 px ABOVE its y (its hotspot lies
            // under the bar: measured r78wpm.cjs - the game pins the fill t939 at the frame's image point 1 = x - 14, y - 18): the frame put 15 px
            // under the box's top (the bar drawn at top - 4 .. top - 1), the fill at its image point, as the game's own. Text and bar lifted 16 px:
            // the game's interaction mark (13 px) stands on the box's top when one is near - the bar is drawn at top - 20 .. top - 17, the text over it
            if (m.bg) { m.bg.x = o.x; m.bg.y = top - 1; m.bg.visible = true; try { m.bg.P(); } catch (e) { } }
            // (r78wpm2.cjs, bounding boxes + 3x pixels: the fill's hotspot is its top-left - at y - 18 its top = the frame's top + 1, the middle row, as the game's bar)
            if (m.fill) { m.fill.x = o.x - 14; m.fill.y = top - 1 - 18; m.fill.width = Math.max(0, Math.round(BAR_W * done)); m.fill.height = 1; m.fill.visible = m.fill.width > 0; try { m.fill.P(); } catch (e) { } }
            r.X = true; }
        for (var q in TM) if (!seen[q]) tmGone(r, q); }
    V.timers = TM;

    // ---- the tick ----------------------------------------------------------------------------------------------------------------------------------
    function tick() { var r = rt(); if (!r || !inMap(r)) return; var now = Date.now();
        // (12-22, the user: "some red squares" in the Bunker C airlock) our zombie points (t975 v0 = 99: the airlock, its vents, the ship) are hidden when
        // made, but the game shows a point again once it has spawned from it (its 18 x 18 red "default" frame) - kept hidden every tick
        hidePts(r);
        // (round 79 last list 12-23, the user: "also cargo ship zombies still die in lower deck, and engine crate room. and i see flicker of red square. please use a proper zombie spawner just like how its added in bunkers etc.") the far-out site's edge pad and its floors' walls, on every machine
        try { shipFar(r); shipRing(r); } catch (e) { V.err = "ship far: " + e; }
        // (G3 12-21) a loaded save (Continue / a slot / Restore all) changes $vault_state under us: take the saved timers, never the ones in memory
        try { var gRaw = String(getG(r, "vault_state") || ""); if (!isClient() && (!V.st || V.st.isl !== island(r) || gRaw !== savedRaw)) { V.st = load(r); savedRaw = gRaw; V.gm0 = null; }
            if (!V.st) V.st = fresh(island(r));
            waveSync();
            if (bunkerOn(r)) bkState(r);
            shipSpots(); place(r); var me = player(r); clock(r, now); try { resetTick(r, now); } catch (e) { V.err = "reset: " + (e && e.stack || e); } try { shipTick(r, me, now); if (me) radTick(r, me, now); } catch (e) { V.err = "ship: " + (e && e.stack || e); }
            for (var k in V.objs) { var o = V.objs[k]; if (o && o.C && ownd(o)) look(r, o, now); }
            if (me) { offer(r, me); searchTick(r, me); sounds(r, me, now); } try { timers(r, me); } catch (e) { V.err = "timers: " + (e && e.stack || e); } try { revealTick(r); } catch (e) { V.err = "reveal: " + (e && e.stack || e); }
        } catch (e) { V.err = String(e && e.stack || e); } }
    // (round 79 last list 12-23, the user: "... and it triggers the merc heli to come after i trigger the black crate again") the box whose countdown
    // calls the mercenary waves (MDZMerc waveTick) is read from the saved state each tick: a box with waves that is counting (s 1); the one already
    // named is kept while it still counts. The waves' own progress (how many came, the heli on its way) is MDZMerc's box.wv, saved in $vault_state
    function waveSync() { if (isClient() || !V.st || !V.st.box) return; var B = V.st.box;
        function on(k) { var p = String(k).split(":"), sp = (SPOTS[p[0]] || []).filter(function (x) { return x.id === p[1]; })[0], b = B[p[1]]; return !!(sp && sp.waves && b && b.s === 1); }
        if (V.waveOn && on(V.waveOn)) return; var was = V.waveOn; V.waveOn = null;
        Object.keys(SPOTS).forEach(function (w) { SPOTS[w].forEach(function (s) { if (!V.waveOn && s.waves && on(w + ":" + s.id)) V.waveOn = w + ":" + s.id; }); });
        if (V.waveOn !== was) logp("waves: " + (V.waveOn || "none") + " (from the state)"); }
    function hidePts(r) { var q = r.S[975] && r.S[975].q; if (!q) return; for (var i = 0; i < q.length; i++) { var p = q[i]; if (p && p.visible && Number(p.cc && p.cc[0]) === 99) { p.visible = false; r.X = true; } } }
    setInterval(tick, 150);
    // (MDZOilRig: the sealed quarters ask MDZVault.sealed; the timers are the game's own instances now - no layer hook)
    (function hook() { var O = window.MDZOilRig; if (!O) { setTimeout(hook, 500); return; } O.sealed = V.sealed; })();
    V.info = function () { var r = rt(); return { st: V.st, near: V.near, objs: Object.keys(V.objs).map(function (k) { var o = V.objs[k]; return [k, o && o.uid, o && Math.round(o.x), o && Math.round(o.y), o && o.__vault && o.__vault.anim]; }), made: V.made, found: V.found, drops: V.drops, err: V.err, log: V.log.slice(-10), types: TY }; };
})();
