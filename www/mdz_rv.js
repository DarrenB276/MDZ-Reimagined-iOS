// mdz_rv.js - the drivable RV (camper) with camp mode, v2 (3.0.0 mp28b_proto, 2026-12-13). Test build only (dist/mdz 3.0.0 mp28b_proto).
//   The user (12-12): "make this Rv drivable ... once parked, player can able to use it like a regular building or house and use it as
//   base. the door can be opened and closed similar to the houses in the game. aswell as ability to place storages like barrels and
//   placeable bed ... make sure it works like the cars ingame." Design approved 12-12; v1 built 12-13 (docs/native-mp/RV-PROTO.md).
//   12-13 (v2, the user: "yes, proceed with all of that"): 3 armour stages from the metal sheet (windows, sides, front: less damage each,
//   the plates drawn outside AND inside), 1200 durability, 200 fuel, heavier handling (patch 97zzz-rv R5), a codelock door, a 9-slot
//   trunk that opens from inside, camp facing either way, a burnt wreck, smoke when badly damaged, 11 languages, multiplayer.
//   12-13/14 (v3, round 72 - the user's list before approving): riders not drawn (no feet under the hull), a proper wooden door (house
//   door sounds, the door icon on the interact button - patch 97zzz-rv72 R9, its plug owned here: no invisible wall), the codelock light
//   drawn on the door, one round native button (camp / pack up) instead of the test label + button, a detailed cab (tools/rv/rv.mjs),
//   2 seats in a session (R10) and anyone inside put out when it packs, the furniture used only from inside (R12 + collisions off), the RV
//   found at the 2x4 airfield or the big mall on islands 5+ (once per island, $mdz_rv_lvl - R13; the secret place is not converted).
//   12-14 (round 72 b): the RV is its own vehicle kind (6 - patch 97zzz-rv72b K: Car_spawn_at(6); older RVs, kind 1, are turned), the
//       roof and walls fade while a survivor stands behind a camped RV whose door is in the far wall (the door is seen), the parked
//       block fits the drawn body (rv-near.cjs).
// How it works:
//   * DRIVING = a real game car: a UAZ (kind 1, Car_spawn_at) whose body t809 is 124 px wide (the RV marker). Get in / out, the keys /
//     touch stick, fuel, trunk, engine sound, seats, saves = the game's own car code; where an RV differs, the game's rules ask the
//     body's width (patch 97zzz-rv: no UAZ plates, no UAZ respawn, trunk 9, handling, wiki card, trunk from inside, door not
//     dismantled). The UAZ's pictures (t808, rust t1175) are hidden; the RV's baked frames are drawn instead (12 headings).
//   * STATE in the body's HEIGHT (saved with the game, and replicated in a session - MDZNet sends sizes with one decimal):
//     height = 40 + (camped + 2 x armour stage) / 10  ->  40.0 .. 40.7 (the collision box stays the same; 41 = an old v1 camped RV).
//   * CAMP (button / K, parked, nobody driving): the RV keeps the side it faces - nose west (frame 6, the door in the near, south
//     wall) or nose east (frame 0, the door in the far, north wall) - the body stops colliding and the house parts are made around
//     it: walls t348 (frame 26, invisible boxes, made by EVERY machine from the state - never replicated: v0 = 0) and the door, a GATE
//     t1527 28 px wide (invisible: the art shows it; the host's / single player's - the game's own gate code then opens / shuts it from
//     either side with the interact button, takes the 4-dial / digital codelock, checks codes on the host and saves it). Inside, the
//     interior frame (60 degrees, the game's furniture) replaces the outside. Barrels / the bed go in with the game's building mode.
//     PACK UP (button / K; getting in packs too) carries the floor's pieces and the door hidden at their offsets (mirrored when the
//     next camp faces the other way); the next camp puts them back.
//   * ARMOUR: the metal sheet used at the RV (the game's own rule) sets v7 = 1; this file turns that into the next stage (1 windows,
//     2 sides + windshield, 3 skirts + grille + bull bar) and gives v7 back unless the stage is 3 (v7 = 1: no crash damage, "already
//     armoured"). Damage taken x 1 / 0.85 / 0.72 / 0.6 by stage (bullets on a UAZ-kind car: 25 % -> 15 %): the machine that owns the
//     car's condition gives the rest back each frame.
//   * WRECK: a destroyed RV's t823 (the game's car corpse, it fades by itself) is marked 124 px wide and drawn as the burnt RV; smoke
//     rises from a burning wreck and from an RV under 30 % condition (drawn here, nothing made in the world).
//   * TRUNK from inside: $mdz_rv_trunk = 1 while the survivor stands at the kitchen inside (patch R7 offers the trunk then).
//   * SESSION: the host owns the cars; a client's camp / pack / armour goes to it as MDZNet "rv" ("c|uid", "p|uid", "a|uid":
//     tools/rv/net-rv-hook.cjs -> window.MDZNet.onRv) and comes back to everyone as the body's height.
//   * DRAWING: a Layer.nb wrap draws the frames between layers (hull: before Buildings_bg / Buildings by the feet; interior: just
//     before items_on_ground). spr() sets the default shader + normal blend first (glw.ld(0), glw.ay()) - without them a sprite took the
//     tint of the last Buildings_base floor and drew dark (12-13 fix). Test hook: MDZRV.cutAt = a layer index.
(function () {
    "use strict";
    var META = {"frames":{"hull_2":[0,0,131,140,54,99],"hullOpen_2":[132,0,131,140,54,99],"hull_4":[264,0,136,140,52,99],"hullOpen_4":[401,0,136,140,52,99],"hull_a1_2":[538,0,131,140,54,99],"hullOpen_a1_2":[670,0,131,140,54,99],"hull_a1_4":[802,0,136,140,52,99],"hullOpen_a1_4":[939,0,136,140,52,99],"hull_a2_2":[1076,0,131,140,54,99],"hullOpen_a2_2":[1208,0,131,140,54,99],"hull_a2_4":[1340,0,136,140,52,99],"hullOpen_a2_4":[1477,0,136,140,52,99],"hull_a3_2":[1614,0,132,140,55,99],"hullOpen_a3_2":[1747,0,132,140,55,99],"hull_a3_4":[1880,0,136,140,52,99],"hullOpen_a3_4":[0,141,136,140,52,99],"wreck_2":[137,141,131,140,54,99],"wreck_4":[269,141,136,140,52,99],"hull_8":[406,141,136,138,52,92],"hullOpen_8":[543,141,136,138,52,92],"hull_10":[680,141,131,138,54,92],"hullOpen_10":[812,141,131,138,54,92],"hull_a1_8":[944,141,136,138,52,92],"hullOpen_a1_8":[1081,141,136,138,52,92],"hull_a1_10":[1218,141,131,138,54,92],"hullOpen_a1_10":[1350,141,131,138,54,92],"hull_a2_8":[1482,141,136,138,52,92],"hullOpen_a2_8":[1619,141,136,138,52,92],"hull_a2_10":[1756,141,131,138,54,92],"hullOpen_a2_10":[1888,141,131,138,54,92],"hull_a3_8":[0,282,136,138,52,92],"hullOpen_a3_8":[137,282,136,138,52,92],"hull_a3_10":[274,282,132,138,55,92],"hullOpen_a3_10":[407,282,132,138,55,92],"wreck_8":[540,282,136,138,52,92],"wreck_10":[677,282,131,138,54,92],"hull_3":[809,282,83,136,27,97],"hullOpen_3":[893,282,84,136,27,97],"hull_9":[978,282,84,136,29,90],"hullOpen_9":[1063,282,92,136,37,90],"hull_a1_3":[1156,282,83,136,27,97],"hullOpen_a1_3":[1240,282,84,136,27,97],"hull_a1_9":[1325,282,84,136,29,90],"hullOpen_a1_9":[1410,282,92,136,37,90],"hull_a2_3":[1503,282,83,136,27,97],"hullOpen_a2_3":[1587,282,84,136,27,97],"hull_a2_9":[1672,282,84,136,29,90],"hullOpen_a2_9":[1757,282,92,136,37,90],"hull_a3_3":[1850,282,83,136,27,97],"hullOpen_a3_3":[1934,282,84,136,27,97],"hull_a3_9":[0,421,84,136,29,90],"hullOpen_a3_9":[85,421,92,136,37,90],"wreck_3":[178,421,83,136,27,97],"wreck_9":[262,421,84,136,29,90],"hull_1":[347,421,157,127,69,91],"hullOpen_1":[505,421,157,127,69,91],"hull_5":[663,421,168,127,69,91],"hullOpen_5":[832,421,168,127,69,91],"hull_7":[1001,421,167,127,69,88],"hullOpen_7":[1169,421,167,127,69,88],"hull_11":[1337,421,157,127,69,88],"hullOpen_11":[1495,421,157,127,69,88],"hull_a1_1":[1653,421,157,127,69,91],"hullOpen_a1_1":[1811,421,157,127,69,91],"hull_a1_5":[0,558,168,127,69,91],"hullOpen_a1_5":[169,558,168,127,69,91],"hull_a1_7":[338,558,167,127,69,88],"hullOpen_a1_7":[506,558,167,127,69,88],"hull_a1_11":[674,558,157,127,69,88],"hullOpen_a1_11":[832,558,157,127,69,88],"hull_a2_1":[990,558,157,127,69,91],"hullOpen_a2_1":[1148,558,157,127,69,91],"hull_a2_5":[1306,558,168,127,69,91],"hullOpen_a2_5":[1475,558,168,127,69,91],"hull_a2_7":[1644,558,167,127,69,88],"hullOpen_a2_7":[1812,558,167,127,69,88],"hull_a2_11":[0,686,157,127,69,88],"hullOpen_a2_11":[158,686,157,127,69,88],"hull_a3_1":[316,686,158,127,70,91],"hullOpen_a3_1":[475,686,158,127,70,91],"hull_a3_5":[634,686,168,127,69,91],"hullOpen_a3_5":[803,686,168,127,69,91],"hull_a3_7":[972,686,167,127,69,88],"hullOpen_a3_7":[1140,686,167,127,69,88],"hull_a3_11":[1308,686,158,127,70,88],"hullOpen_a3_11":[1467,686,158,127,70,88],"wreck_1":[1626,686,157,127,69,91],"wreck_5":[1784,686,168,127,69,91],"wreck_7":[0,814,167,127,69,88],"wreck_11":[168,814,157,127,69,88],"hullOpen_6":[326,814,164,104,67,77],"hullOpen_a1_6":[491,814,164,104,67,77],"hullOpen_a2_6":[656,814,164,104,67,77],"hullOpen_a3_6":[821,814,165,104,68,77],"hull_0":[987,814,152,102,68,77],"hullOpen_0":[1140,814,152,102,68,77],"hull_6":[1293,814,164,102,67,77],"hull_a1_0":[1458,814,152,102,68,77],"hullOpen_a1_0":[1611,814,152,102,68,77],"hull_a1_6":[1764,814,164,102,67,77],"hull_a2_0":[0,942,152,102,68,77],"hullOpen_a2_0":[153,942,152,102,68,77],"hull_a2_6":[306,942,164,102,67,77],"hull_a3_0":[471,942,152,102,68,77],"hullOpen_a3_0":[624,942,152,102,68,77],"hull_a3_6":[777,942,165,102,68,77],"wreck_0":[943,942,152,102,68,77],"wreck_6":[1096,942,164,102,67,77],"plain_0":[1261,942,135,90,68,77],"cutOpen_0":[1397,942,142,89,66,55],"cutOpenA_0":[1540,942,142,89,66,55],"cutOpen_6":[1683,942,151,84,67,49],"cutOpenA_6":[1835,942,151,84,67,49],"cut_6":[0,1045,151,83,67,49],"cutA_6":[152,1045,151,83,67,49],"cut_0":[304,1045,142,83,66,49],"cutA_0":[447,1045,142,83,66,49]},"sheet":[2048,1129],"ppm":20,"elev":30,"headings":12,"cutElev":60};
    var V = window.MDZRV = { version: 3, meta: META, list: [], err: null, drawn: 0, frame: 0, near: null, inside: null, log: [], wrecks: 0, puffs: 0 };
    if (!META) { V.err = "no meta"; return; }
    var F = META.frames, img = new Image(), tex = null, texGlw = null, puffTex = null;
    img.src = "images/mdz_rv/rv-sheet.png";
    var rect = { left: 0, top: 0, right: 1, bottom: 1 }, FULL = { left: 0, top: 0, right: 1, bottom: 1 }, SW = META.sheet[0], SH = META.sheet[1], TAU = Math.PI * 2;
    var KIND = 6, BODY_W = 124, BASE_H = 40, GATE_T = 1527, GATE_W = 28, WRECK_T = 823;
    var DMG = [1, 0.85, 0.72, 0.6], MAX_COND = 1200, TANK = 200;
    // ---- geometry (px, relative to the RV body; t193 = the survivor's point, its feet ~12 px lower). WEST = nose west (camp frame 6):
    // the door in the south wall (x -16..12); EAST = nose east (frame 0): the door in the north wall, x -12..16 (the art's door leaf,
    // measured by work/rv/doordiff.py, mirrors the west one about the body: x -> -x, y -> -24 - y); the kitchen stays on the north wall
    var GEO = {
        w: { frame: 6, ang: Math.PI, cut: "_6",
            walls: [[-66, -42, 66, -30], [-66, -30, -16, 18], [12, 6, 66, 18], [58, -30, 66, 6], [-16, -30, 27, -24]],   // north, cab, south-east, rear, kitchen
            floor: [-16, -30, 58, 6], gate: [-2, 13], gap: [-16, 6, 12, 18], trunk: [14, -26, 27, -12], out: [-2, 30] },
        e: { frame: 0, ang: 0, cut: "_0",
            walls: [[-66, -42, -12, -30], [16, -42, 66, 6], [-66, 6, 66, 18], [-66, -30, -58, 6], [-32, -30, -6, -24]],      // north-west, cab, south, rear, kitchen
            floor: [-58, -30, 16, 6], gate: [2, -39], gap: [-12, -42, 16, -30], trunk: [-32, -26, -14, -12], out: [2, -60] }
    };
    // (round 72) the codelock light on the door IN THE ART (the game's LED t1588 is not made for the RV's door - patch 97zzz-rv72 R11):
    // [dx, dy] from the body by the frame drawn (shut door only; the far-wall door of a nose-east RV is not seen from outside)
    function ledSpot(name) { if (/^hull_(a\d_)?6$/.test(name)) return [1, -17]; if (/^cutA?_6$/.test(name)) return [2, 12]; if (/^cutA?_0$/.test(name)) return [6, -33]; return null; }
    var LED_IMG = new Image(); LED_IMG.src = "images/mdz_r30/dcl_led.png";
    var LED_T = 1588, AIR_KINDS = [111, 118], MALL_KIND = 107;
    var PIECES = [951, 1535, 1536, 1239, 1179, 1178, 1545, 1546, 345];   // bed, barrels, lamp, generator (+ its parts), barrel ring / owner name, colliders
    var FADE_X = 105, FADE_Y = [-135, -20], FADE_A = 0.28;   // (round 72 b) where a survivor stands behind a camped RV, and how much of the hull stays
    var CAMP_KEY = 75;                                // K (free in the game's PC keys) - the default: (round 78 G2) the player's binding "rv_camp" (Options > PC keybindings)
    function campKey() { try { var n = window.MDZNet; return n && n.keyCode ? n.keyCode("rv_camp") || CAMP_KEY : CAMP_KEY; } catch (e) { return CAMP_KEY; } }
    function campKeyName() { try { var n = window.MDZNet; return n && n.keyName ? n.keyName(campKey()) : "K"; } catch (e) { return "K"; } }
    var EXIT_FWD = 2;                                 // getting out: beside the door (the RV's left side), just outside its footprint (round 72 b)

    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }   // (round 77) kept: the anti-cheat's guard getters cost a stack each call
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    function mine(i) { return i && !i.__mdzRemoteVisual && !i.__mdzHurtbox; }
    function player(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (mine(q[i])) return q[i]; return null; }
    function body181(r) { var q = r.S[181] && r.S[181].q || []; for (var i = 0; i < q.length; i++) if (mine(q[i])) return q[i]; return null; }
    function layer(r, n) { var L = r.wa.ua; for (var i = 0; i < L.length; i++) if (L[i].name === n) return L[i]; return null; }
    function carFam(r) { if (!V._fam || V._fam.__r !== r) { V._fam = r.S.find(function (t) { return t && t.name === "t1067"; }); if (V._fam) V._fam.__r = r; } return V._fam; }
    function cvar(r, c, i) { var f = carFam(r); return c.cc[(c.type.ro && f ? c.type.ro[f.Vf] : 0) + i]; }
    function setCvar(r, c, i, v) { var f = carFam(r); c.cc[(c.type.ro && f ? c.type.ro[f.Vf] : 0) + i] = v; }
    function setFrame(inst, f) { try { inst.type.ja.n.QB.call(inst, f); } catch (e) { V.err = "frame: " + e; } }
    function setAnim(inst, a) { try { inst.type.ja.n.PB.call(inst, a, 1); } catch (e) { V.err = "anim: " + e; } }
    function mk(r, t, layerName, x, y) { var T = r.S[t], L = layer(r, layerName); if (!T || !L) return null; return r.Yn(T, L, x, y); }
    function kill(r, i) { try { if (i && alive(i)) r.$e(i); } catch (e) { } }
    // (round 79 B6, "a Generator put in the RV trunk can't be taken out") the item family t1030's v0: 0 = on the ground (a placed generator /
    // barrel too), 1 = carried, else the uid of the car / container it is stored in. A trunk's items sit at the car's origin = on the RV's
    // floor, so a stored generator was taken for furniture: hidden when outside, captured by a pack and pulled back to the RV every tick.
    function itemFam(r) { if (!V._ifam || V._ifam.__r !== r) { V._ifam = r.S.find(function (t) { return t && t.name === "t1030"; }); if (V._ifam) V._ifam.__r = r; } return V._ifam; }
    function holder(r, i) { var f = itemFam(r); if (!f || !f.fg || f.fg.indexOf(i.type) < 0 || !i.type.ro) return 0; var b = i.type.ro[f.Vf]; return b === undefined ? 0 : Number(i.cc[b]) || 0; }
    function stored(r, i) { return holder(r, i) !== 0; }
    function unhide(r, rv) { var c = rv.c; PIECES.forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) {
        if (i.visible === false && holder(r, i) === c.uid) { i.visible = true; i.__rvHid = 0; i.__rvGd = 0; i.P && i.P(); } }); }); }
    function alive(i) { return i && i.x === i.x && i.type && i.type.q && i.type.q.indexOf(i) >= 0; }
    function heading(c) { var u = c.u || 0; return ((Math.round(u / (TAU / 12)) % 12) + 12) % 12; }
    function rel(c, p) { return { x: p.x - c.x, y: p.y - c.y }; }
    function inRect(p, R, m) { m = m || 0; return p.x >= R[0] - m && p.x <= R[2] + m && p.y >= R[1] - m && p.y <= R[3] + m; }
    function logp(s) { V.log.push(s); if (V.log.length > 60) V.log.shift(); }
    var GV = {};
    function gvar(r, name) { var arr = r && r.tD; if (!arr) return null; if (GV.arr !== arr || GV.len !== arr.length) { GV = { arr: arr, len: arr.length, at: {} }; for (var i = 0; i < arr.length; i++) if (arr[i] && !(arr[i].name in GV.at)) GV.at[arr[i].name] = arr[i]; } return GV.at[name] || null; }
    function lang(r) { var g = gvar(r, "Language"); return String(g && g.data || "EN").toUpperCase(); }
    function tr(s) { var r = rt(); return typeof mdzTr === "function" ? mdzTr(lang(r), s) : s; }

    // ---- the state in the body's height -------------------------------------------------------------------------------------------
    function stateOf(c) { var k = Math.round((c.height - BASE_H) * 10); if (k === 10) k = 1; if (!(k >= 0 && k <= 7)) k = 0; return { camped: !!(k & 1), stage: k >> 1 }; }
    function setState(c, camped, stage) { c.height = BASE_H + ((camped ? 1 : 0) + 2 * Math.max(0, Math.min(3, stage | 0))) / 10; c.P(); }
    function isRVBody(c) { return c && c.x > 0 && Math.abs(c.width - BODY_W) < 1.5 && c.height > BASE_H - 0.05 && c.height < BASE_H + 1.05; }
    function facing(c) { return Math.cos(c.u || 0) < 0 ? "w" : "e"; }

    // ---- the session (MDZNet): "off" (single player), "host" or "client" -----------------------------------------------------------
    function net() { try { var n = window.MDZNet; return n && n.inst && n.inst.connected ? n.inst : null; } catch (e) { return null; } }
    function role() { var n = net(); return n ? (n.role === "host" ? "host" : "client") : "off"; }
    function hostUid(c) { return c.__mdzPuppet ? Number(c.__mdzPuppet) : c.uid; }
    function send(op, c) { try { window.MDZNet.send("rv", op + "|" + hostUid(c), "host"); logp("ask host " + op + " " + hostUid(c)); } catch (e) { V.err = "send: " + e; } }
    // who keeps the car's condition: single player; the host (unless a client drives it: its "cv" brings the condition); the driving client
    function ownsCond(c) { var ro = role(); if (ro === "off") return true; if (ro === "host") return !(c.__mdzDrivenUntil > Date.now()); return !!c.__mdzOwned; }
    function onRv(data, from, ro) {
        if (ro !== "host") return; var a = String(data).split("|"), op = a[0], uid = Number(a[1]), r = rt(); if (!r) return;
        var rv = null; Object.keys(RVS).forEach(function (u) { if (RVS[u].c.uid === uid) rv = RVS[u]; }); if (!rv) { logp("rv ask for unknown " + uid); return; }
        logp("rv ask " + op + " " + uid + " from " + from);
        if (op === "c") doCamp(r, rv); else if (op === "p") doPack(r, rv); else if (op === "a") armourUp(r, rv, false);
    }
    var hookIv = setInterval(function () { try { if (window.MDZNet && window.MDZNet.onRv !== onRv) window.MDZNet.onRv = onRv; } catch (e) { } }, 1000);

    // ---- the RVs: every t809 with the RV size ----------------------------------------------------------------------------------------
    var RVS = {};   // uid -> { c, uid, camped, stage, face, parts: { walls: [] }, gate, pieces: [{ i, dx, dy, gd }], pface, hide: [], turn, cond }
    var scanAt = 0, gone = [];
    function scan(r) {
        var now = Date.now(); if (now - scanAt < 400) return; scanAt = now;
        var q = r.S[809] && r.S[809].q || [], seen = {};
        for (var i = 0; i < q.length; i++) { var c = q[i]; if (!isRVBody(c)) continue; seen[c.uid] = 1;
            var rv = RVS[c.uid]; if (!rv) { rv = RVS[c.uid] = { c: c, uid: c.uid, camped: false, stage: 0, face: facing(c), parts: null, gate: null, pieces: [], pface: "w", hide: [], fx: [], cond: null }; logp("found RV " + c.uid); adopt(r, rv); }
            rv.c = c; if (cvar(r, c, 0) !== KIND) { setCvar(r, c, 0, KIND); logp("kind " + KIND + " set on RV " + c.uid); } }   // (round 72 b: a saved RV of the first builds was kind 1, a UAZ)
        Object.keys(RVS).forEach(function (u) { if (!seen[u]) { lost(r, RVS[u]); delete RVS[u]; } });
        V.list = Object.keys(RVS).map(function (u) { var v = RVS[u], c = v.c; return { uid: v.uid, x: Math.round(c.x), y: Math.round(c.y), head: heading(c), camped: v.camped, stage: v.stage, face: v.face,
            cond: Math.round(cvar(r, c, 1)), max: cvar(r, c, 2), fuel: Math.round(cvar(r, c, 3)), tank: cvar(r, c, 4), v7: cvar(r, c, 7), pieces: v.pieces.length, gate: v.gate ? v.gate.uid : null, walls: v.parts ? v.parts.walls.length : 0 }; });
        if (role() !== "client") islandSpawn(r);
    }
    // the UAZ's own pictures on the body (visual t808, rust t1175) hidden; its tyre dirt t810 / exhaust t819 hidden while camped
    // (round 79 T5, 12-22, the user: "a floating car1_x-sheet0 under it") the rust t1175 is the game's own (v0 = the body's uid; Drivable vehicles
    // remakes it when it is missing and moves it to t808 every tick): found by position only in the first scans, a later one stayed drawn (probe
    // r79rust: a boat's rust 4500 px off). Hidden by its v0 on every tick
    function hideParts(r, rv) {
        (r.S[1175] && r.S[1175].q || []).forEach(function (o) { if (Number(o.cc[0]) === rv.uid) o.visible = false; }); 
        rv.hide = rv.hide.filter(function (i) { return alive(i) && Math.abs(i.x - rv.c.x) < 3 && Math.abs(i.y - rv.c.y) < 3; });
        if (rv.hide.length < 2) [808, 1175].forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (Math.abs(i.x - rv.c.x) < 3 && Math.abs(i.y - rv.c.y) < 3 && rv.hide.indexOf(i) < 0) rv.hide.push(i); }); });
        rv.hide.forEach(function (i) { i.visible = false; });
        rv.fx = rv.fx.filter(alive);
        [810, 819].forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (Math.abs(i.x - rv.c.x) < 80 && Math.abs(i.y - rv.c.y) < 50 && rv.fx.indexOf(i) < 0) rv.fx.push(i); }); });
        rv.fx.forEach(function (i) { i.visible = !rv.camped; });
    }
    // a narrow gate (the RV's door) near a point
    function gateNear(r, x, y, d) { var q = r.S[GATE_T] && r.S[GATE_T].q || [], best = null, bd = d; for (var i = 0; i < q.length; i++) { var g = q[i]; if (!(Math.abs(g.width) < 40)) continue; var k = Math.hypot(g.x - x, g.y - y); if (k < bd) { bd = k; best = g; } } return best; }
    // after a load / a copy first seen: the state from the height; a camped RV's walls; its door; a packed one's hidden pieces + door
    function adopt(r, rv) {
        var s = stateOf(rv.c); rv.camped = s.camped; rv.stage = s.stage; rv.face = facing(rv.c); rv.pface = rv.face;
        if (Math.abs(rv.c.height - 41) < 0.05) setState(rv.c, true, 0);         // an old v1 camp (height 41)
        if (rv.camped) { rv.c.Gd = false; buildParts(r, rv); }
        else {
            var G = GEO[rv.face], c = rv.c;
            PIECES.forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (i.visible === false && !stored(r, i) && inRect(rel(c, i), G.floor, 4)) rv.pieces.push({ i: i, dx: i.x - c.x, dy: i.y - c.y, gd: true }); }); });
            rv.gate = gateNear(r, c.x, c.y, 70);
        }
        rv.cond = null;
    }
    function spawnRV(r, x, y, ang) {
        var u = c2_callFunction("Car_spawn_at", [KIND, x, y, ang || 0]), c = r.tj(u); if (!c) return null;
        c.width = BODY_W; setCvar(r, c, 0, KIND); setState(c, false, 0);
        setCvar(r, c, 2, MAX_COND); setCvar(r, c, 1, MAX_COND); setCvar(r, c, 4, TANK); setCvar(r, c, 3, TANK); setCvar(r, c, 5, 0);
        scanAt = 0; logp("spawned RV " + u); return c;
    }
    // ---- (round 72) where an RV is found: islands 5+ only ($CurrentLevel >= 4), one per island, at the 2x4 airfield (the car park in
    // front of the terminal: the place-kind 113 cell) or the big mall (place 107, Универмаг: on the lot below its white truck). An island
    // with both: one of them by the island's own markers (so islands differ). $mdz_rv_lvl (patch 97zzz-rv72 R13, kept by saves) = the
    // island whose RV was placed (islandKey: level x 100000 + its cells' fingerprint) - a destroyed / driven-off RV is not made again; a new game (level < 4) clears it. The secret RV place
    // (t2024, kind 77) is no longer turned into a drivable RV (it stays the static camper of the secret choice).
    var SPOT_AIR = [-60, -150, 0], SPOT_MALL = [255, 390, 0];     // [dx, dy, Car_spawn_at angle] from the 113 cell marker / the mall element
    var spawnCk = 0, rvKey = { K: null, t: 0 };
    function airSpot(r) {
        var q = r.S[514] && r.S[514].q || [], cell = null, any = false;
        for (var i = 0; i < q.length; i++) { var k = q[i].cc[0]; if (k >= AIR_KINDS[0] && k <= AIR_KINDS[1]) { any = true; if (k === 113) cell = q[i]; } }
        if (!any || !cell) return undefined;
        if (Number(cell.cc[3]) !== 1) return null;                                                     // not built yet (region streaming)
        var o = V.spotAir || SPOT_AIR; return { x: cell.x + o[0], y: cell.y + o[1], ang: o[2], where: "airfield" };
    }
    function mallSpot(r) {
        var q = r.S[508] && r.S[508].q || [], el = null;
        for (var i = 0; i < q.length; i++) if (q[i].cc[2] === MALL_KIND) { el = q[i]; break; }
        if (!el) return undefined;
        var built = (r.S[1253] && r.S[1253].q || []).some(function (b) { return Math.abs(b.x - el.x) < 4 && Math.abs(b.y - el.y) < 4; });
        if (!built) return null;
        var o = V.spotMall || SPOT_MALL, f = freeSpot(r, el.x + o[0], el.y + o[1]); return { x: f[0], y: f[1], ang: o[2], where: "mall", moved: f[2] };
    }
    // (merge b80) the mall's lot is not the same on every island: a wall block (t348, e.g. a 300 x 300 one) or a parked car can stand
    // on the spot. The nearest clear place around it, sideways first (the lot runs along the row): no wall within the RV's box + a
    // margin, no car within 120 x 56. [x, y, moved] - the spot itself when nothing clear is found within 360 x 160
    function freeSpot(r, x, y) {
        var walls = r.S[348] && r.S[348].q || [], cars = r.S[1067] && r.S[1067].q || [];
        var clear = function (cx, cy) {
            for (var i = 0; i < walls.length; i++) { var w = walls[i]; if (w.__mdzRV) continue;
                if (w.x < cx + 76 && w.x + w.width > cx - 76 && w.y < cy + 32 && w.y + w.height > cy - 32) return false; }
            for (var j = 0; j < cars.length; j++) if (Math.abs(cars[j].x - cx) < 120 && Math.abs(cars[j].y - cy) < 56) return false;
            return true; };
        var tries = [];
        for (var dy = -160; dy <= 160; dy += 40) for (var dx = -360; dx <= 360; dx += 40) tries.push([dx, dy, Math.abs(dx) + Math.abs(dy) * 2]);
        tries.sort(function (a, b) { return a[2] - b[2]; });
        for (var t = 0; t < tries.length; t++) if (clear(x + tries[t][0], y + tries[t][1])) return [x + tries[t][0], y + tries[t][1], tries[t][2] > 0];
        return [x, y, false];
    }
    // the island's identity: $CurrentLevel x 100000 + a fingerprint of its map cells (every t514 marker's kind at its grid cell, order-free)
    // - a re-made island of the same number (the toolkit's travel, a session's ferry) is a new island; a save / load keeps the same one
    // (round 79 last list 12-23, the user: "the new vehicles such as bell 47g and boats ... kept spawning in airfield and the locations multiple times
    // despite the vehicle didnt even explode or lost in the map at all") the island key hashed every t514 cell's KIND, and the game changes kinds
    // during play: create_map_location (Location loader, event 679804363583886) sets a one-time place (kinds 23-29, 40-49, 60-66, 68, 77, 78)
    // to 998 once it is built (the player came near it), and the EXpierence group (event 782113531254895) sets 998 -> 999 when the survivor walks
    // in. Each discovery made a new key = "a new island": a new roll and one more vehicle at the airfield / mall while the first still stood.
    // Now those kinds count as one (998) - islandKey0 is the old formula, kept only to adopt keys saved by older builds
    var ONCE_K = { 23: 1, 24: 1, 25: 1, 26: 1, 27: 1, 28: 1, 29: 1, 40: 1, 41: 1, 42: 1, 43: 1, 44: 1, 45: 1, 46: 1, 47: 1, 48: 1, 49: 1, 60: 1, 61: 1, 62: 1, 63: 1, 64: 1, 65: 1, 66: 1, 68: 1, 77: 1, 78: 1, 998: 1, 999: 1 };
    function kindN(k) { k = Number(k); if (k >= 1000 && k % 1000 === 0) k = k / 1000; return ONCE_K[k] ? 998 : k; }   /* (wuranqu: kind x 1000 for a moment while laying the map) */
    function islandKey(r, L) { var q = r.S[514] && r.S[514].q || [], h = 0; for (var i = 0; i < q.length; i++) { var m = q[i]; h = (h + (kindN(m.cc[0]) + 1) * (((Number(m.cc[1]) * 31 + Number(m.cc[2]) * 17) % 97) + 1)) % 99991; } return L * 100000 + h; }
    function islandKey0(r, L) { var q = r.S[514] && r.S[514].q || [], h = 0; for (var i = 0; i < q.length; i++) { var m = q[i]; h = (h + (Number(m.cc[0]) + 1) * (((Number(m.cc[1]) * 31 + Number(m.cc[2]) * 17) % 97) + 1)) % 99991; } return L * 100000 + h; }
    V.spawnAtPlace = function (which) { var r = rt(); if (!r || role() === "client") return null; var p = which === "mall" ? mallSpot(r) : airSpot(r); if (!p) return p; var c = spawnRV(r, p.x, p.y, p.ang); return c ? c.uid : null; };   // (test hook)
    V.islandKey0 = function () { var r = rt(), lv = r && gvar(r, "CurrentLevel"); return lv ? islandKey0(r, Number(lv.data)) : null; };
    V.islandKey = function () { var r = rt(), lv = r && gvar(r, "CurrentLevel"); return lv ? islandKey(r, Number(lv.data)) : null; };
    function islandSpawn(r) {
        var now = Date.now(); if (now - spawnCk < 2000) return; spawnCk = now;
        var lv = gvar(r, "CurrentLevel"), mark = gvar(r, "mdz_rv_lvl"), ld = gvar(r, "level_loading"), ch = gvar(r, "levelchanging"); if (!lv || !mark) return;
        var L = Number(lv.data);
        if (L < 4) { if (Number(mark.data) !== -1) mark.data = -1; return; }
        if ((ld && Number(ld.data)) || (ch && Number(ch.data)) || !(r.S[514] && r.S[514].q.length)) return;
        var K = islandKey(r, L); if (Number(mark.data) === K) return;
        // (round 79 last list 12-23) a changed key must hold for two looks (2 s); the same island under a new key (an older build's save, a kind change
        // left) while one of its RVs still stands: no second RV
        if (rvKey.K !== K) { rvKey = { K: K, t: now }; return; } if (now - rvKey.t < 1500) return;
        var was = Number(mark.data); if (was === islandKey0(r, L) || (Math.floor(was / 100000) === L && Object.keys(RVS).some(function (u) { return alive(RVS[u].c); }))) { mark.data = K; V.rekeyed = (V.rekeyed || 0) + 1; logp("island " + (L + 1) + ": the same island (key " + was + " -> " + K + "), no new RV"); return; }
        var a = airSpot(r), m = mallSpot(r), spot;
        if (a !== undefined && m !== undefined) {                                  // both on this island: the airfield's 113 marker chooses
            var q = r.S[514].q, seed = 0; for (var i = 0; i < q.length; i++) if (q[i].cc[0] === 113) { seed = Math.round(q[i].x / 1020 + q[i].y / 1020); break; }
            spot = V.spotPick === "air" ? a : V.spotPick === "mall" ? m : (seed % 2) ? a : m;      // (V.spotPick: a test hook)
        } else spot = a !== undefined ? a : m;
        if (spot === null) return;                                                    // the chosen place is not built yet: later
        if (spot === undefined) { mark.data = K; logp("island " + (L + 1) + ": no airfield / mall - no RV"); return; }
        V.spot = spot;
        if (Object.keys(RVS).some(function (u) { return Math.hypot(RVS[u].c.x - spot.x, RVS[u].c.y - spot.y) < 300; })) { mark.data = K; return; }
        var c = spawnRV(r, spot.x, spot.y, spot.ang); if (c) { mark.data = K; logp("island " + (L + 1) + ": RV at the " + spot.where + " " + c.uid); }
    }
    // an RV gone: destroyed (its wreck is marked) or out of the world; its walls go; its hidden pieces are left where they are, shown
    function lost(r, rv) {
        dropParts(r, rv); if (rv.pbox) { kill(r, rv.pbox); rv.pbox = null; }
        rv.pieces.forEach(function (p) { if (alive(p.i)) { p.i.visible = true; p.i.Gd = p.gd; p.i.__rvHid = 0; } });
        if (rv.gate && alive(rv.gate) && role() !== "client") kill(r, rv.gate);
        gone.push({ x: rv.c.x, y: rv.c.y, u: rv.c.u || 0, t: Date.now() }); logp("RV gone " + rv.uid);
    }

    // ---- camp / pack up --------------------------------------------------------------------------------------------------------------
    function driverOf(r, rv) { var b = body181(r); return b && b.cc[46] === rv.uid ? b : null; }
    function buildParts(r, rv) {
        if (rv.parts) return; var c = rv.c, G = GEO[rv.face], P = rv.parts = { walls: [] };
        G.walls.forEach(function (w) { var i = mk(r, 348, "Buildings", c.x + w[0], c.y + w[1]); if (!i) return; setFrame(i, 26); i.width = w[2] - w[0]; i.height = w[3] - w[1]; i.visible = false; i.P(); i.__mdzRV = rv.uid; P.walls.push(i); });
    }
    function dropParts(r, rv) { var P = rv.parts; if (!P) return; rv.parts = null; P.walls.forEach(function (w) { kill(r, w); }); }
    // the door (the host's / single player's): an open gate is moved to the door spot and shut (the game makes its plug)
    function placeGate(r, rv) {
        var c = rv.c, G = GEO[rv.face], x = c.x + G.gate[0], y = c.y + G.gate[1], g = rv.gate && alive(rv.gate) ? rv.gate : gateNear(r, x, y, 30);
        if (!g) { g = mk(r, GATE_T, "Buildings", x, y); if (!g) return; setAnim(g, "wood"); setFrame(g, 1); for (var k = 0; k < g.cc.length; k++) g.cc[k] = 0; g.cc[0] = -1; logp("door made " + g.uid); }
        woodDoor(g);
        g.width = GATE_W; g.x = x; g.y = y; g.visible = false; g.Gd = true; g.P(); g.__mdzRV = rv.uid; rv.gate = g;
        if (g.Y === 1) { try { c2_callFunction("gate_close", [g.uid]); } catch (e) { V.err = "gate_close: " + e; } }
        doorPlug(r, rv);
    }
    // (round 72, the user: "make it a proper door ... i like the old door open and close sound, instead of the metal gate sound") the
    // gate's "wood" animation: gate_open / gate_close play the house door's open_door / close_door (a v2 door made "metal" is changed,
    // its open / shut frame kept)
    function woodDoor(g) { try { if (g && g.ab && g.ab.name !== "wood") { var f = g.Y; setAnim(g, "wood"); setFrame(g, f); g.width = GATE_W; g.P(); } } catch (e) { V.err = "wood: " + e; } }
    // (round 72, "an invisible wall blocking me out after i got inside opening it") the door's plug t348 is OWNED here on every machine:
    // exactly one, filling the wall's door gap (GEO gap) while the door is shut, none while it is open or the RV is packed. The game's
    // gate_close makes its plug at the gate's image points (an RV door is narrower than any gate the points were made for) and a v2
    // door could leave a second one: the game's plug is adopted (moved / sized into the gap), any other is removed, a missing one made.
    function doorPlug(r, rv) {
        var g = rv.gate && alive(rv.gate) ? rv.gate : null, G = GEO[rv.face], c = rv.c, gp = G.gap, shut = !!(g && rv.camped && g.Y === 0);
        var q = (r.S[348] && r.S[348].q || []).slice(), keep = null;
        for (var i = 0; i < q.length; i++) { var p = q[i]; if (p.__mdzRV) continue;
            var ours = p.__rvPlug === rv.uid || (g && Number(p.cc[0]) === g.uid);
            if (!ours && rv.camped && p.width < 80 && p.x >= c.x + gp[0] - 10 && p.x <= c.x + gp[2] + 10 && p.y >= c.y + gp[1] - 14 && p.y <= c.y + gp[3] + 4 && Number(p.cc[0]) > 0 && !alive(r.tj(Number(p.cc[0])))) ours = true;   // a stale plug of a gate long gone
            if (!ours) continue;
            if (shut && !keep) keep = p; else kill(r, p);
        }
        if (shut && !keep) { keep = mk(r, 348, "Buildings", c.x + gp[0], c.y + gp[1]); if (!keep) return; setFrame(keep, 26); keep.cc[0] = g.uid; g.cc[0] = keep.uid; }
        if (keep) { keep.__rvPlug = rv.uid; if (keep.x !== c.x + gp[0] || keep.y !== c.y + gp[1] || keep.width !== gp[2] - gp[0] || keep.height !== gp[3] - gp[1]) {
            keep.x = c.x + gp[0]; keep.y = c.y + gp[1]; keep.width = gp[2] - gp[0]; keep.height = gp[3] - gp[1]; keep.P(); }
            keep.visible = false; keep.Gd = true; }
    }
    // packing: the door opened silently (its plug destroyed) and carried
    function stowGate(r, rv) {
        var g = rv.gate; if (!g || !alive(g)) return;
        if (g.Y === 0) { (r.S[348].q || []).slice().forEach(function (p) { if (p.cc[0] === g.uid) kill(r, p); }); setFrame(g, 1); g.cc[0] = -1; }
        g.Gd = false; g.visible = false;
    }
    function canCamp(r, rv) { return rv && !rv.camped && !driverOf(r, rv) && !rv.turn; }
    function mirrorPieces(rv) {
        if (rv.pface === rv.face) return;
        rv.pieces.forEach(function (p) { p.dx = -p.dx; p.dy = -24 - p.dy; }); rv.pface = rv.face;
    }
    function doCamp(r, rv) {
        if (!canCamp(r, rv)) return false;
        var c = rv.c, face = facing(c), G = GEO[face];
        rv.turn = { from: heading(c), to: G.frame, t: Date.now() };     // the frames step round (drawn), the body turns at once
        rv.face = face; c.u = G.ang; setState(c, true, rv.stage); c.Gd = false; c.P();
        rv.camped = true; buildParts(r, rv);
        mirrorPieces(rv);
        rv.pieces.forEach(function (p) { if (!alive(p.i)) return; p.i.x = c.x + p.dx; p.i.y = c.y + p.dy; p.i.Gd = p.gd; p.i.__rvHid = 1; p.i.P && p.i.P(); });
        rv.pieces = [];
        placeGate(r, rv);
        logp("camp " + rv.uid + " " + face); return true;
    }
    function doPack(r, rv) {
        if (!rv || !rv.camped) return false;
        var c = rv.c, G = GEO[rv.face]; rv.pieces = []; rv.pface = rv.face;
        PIECES.forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (i.__mdzRV || stored(r, i)) return; if (inRect(rel(c, i), G.floor, 2)) rv.pieces.push({ i: i, dx: i.x - c.x, dy: i.y - c.y, gd: i.__rvGd ? true : i.Gd !== false }); }); });
        // the pieces stop colliding BEFORE the body does again (a solid barrel inside the body shoved the RV 24 px)
        rv.pieces.forEach(function (p) { p.i.visible = false; p.i.Gd = false; p.i.__rvHid = 0; p.i.__rvGd = 0; });
        stowGate(r, rv);
        dropParts(r, rv); rv.camped = false; rv.packedAt = Date.now(); setState(c, false, rv.stage); c.Gd = true; c.P();
        logp("pack " + rv.uid + " pieces " + rv.pieces.length); return true;
    }
    // asked by this player: done here (single player / host) or asked of the host (a client: the state comes back as the height)
    function camp(rv) {
        var r = rt(); if (!r || !rv) return false;
        if (role() === "client") { if (!canCamp(r, rv)) return false; send("c", rv.c); toast(tr("Please wait...")); return true; }
        return doCamp(r, rv);
    }
    function pack(rv) {
        var r = rt(); if (!r || !rv || !rv.camped) return false;
        if (role() === "client") { send("p", rv.c); toast(tr("Please wait...")); return true; }
        return doPack(r, rv);
    }
    // the armour: one more stage (the metal sheet was used: v7 = 1 from the game's rule); v7 stays 1 only at stage 3
    function armourUp(r, rv, local) {
        var c = rv.c; if (rv.stage >= 3) { setCvar(r, c, 7, 1); return; }
        rv.stage++; setState(c, rv.camped, rv.stage); setCvar(r, c, 7, rv.stage >= 3 ? 1 : 0);
        if (local) toast(tr("RV armour {0}/3").replace("{0}", rv.stage)); logp("armour " + rv.uid + " -> " + rv.stage);
    }
    V.camp = function (uid) { return camp(RVS[uid] || nearest()); };
    V.pack = function (uid) { return pack(RVS[uid] || nearest()); };
    V.spawnNear = function () { var r = rt(), me = r && player(r); if (!me || role() === "client") return null; var c = spawnRV(r, me.x + 140, me.y - 30, 0); return c && c.uid; };
    V.goTo = function () { var r = rt(), me = r && player(r), v = nearest(); if (!v || !me) return false; var G = GEO[v.face]; me.x = v.c.x + G.out[0]; me.y = v.c.y + G.out[1] + (v.face === "w" ? 20 : -10); me.P(); return true; };
    function nearest() { var r = rt(), me = r && player(r), best = null, bd = 1e9; if (!me) return null;
        Object.keys(RVS).forEach(function (u) { var v = RVS[u], d = Math.hypot(v.c.x - me.x, v.c.y - me.y); if (d < bd) { bd = d; best = v; } }); return best; }

    // ---- every frame -----------------------------------------------------------------------------------------------------------------
    var lastIn = 0, lastLevel = null, levelG = null;
    function tick(r) {
        if (!levelG || levelG.__rt !== r) { levelG = gvar(r, "CurrentLevel") || { data: 0 }; levelG.__rt = r; }
        var lv = levelG.data; if (lastLevel !== null && lv !== lastLevel) { RVS = {}; gone = []; } lastLevel = lv;
        scan(r); wrapDd(r);
        var me = player(r), b = body181(r), inCar = b ? b.cc[46] : 0, ro = role(), trunkG = gvar(r, "mdz_rv_trunk"), atTrunk = 0;
        V.near = null; V.inside = null;
        Object.keys(RVS).forEach(function (u) {
            var rv = RVS[u], c = rv.c, s = stateOf(c);
            hideParts(r, rv);
            // the state as the body carries it (a session: the host's height arrives here)
            if (s.stage !== rv.stage) rv.stage = s.stage;
            if (s.camped !== rv.camped) {
                if (s.camped) { rv.face = facing(c); rv.camped = true; c.Gd = false; buildParts(r, rv); if (!rv.turn) rv.turn = { from: heading(c), to: GEO[rv.face].frame, t: Date.now() }; }
                else { rv.camped = false; rv.packedAt = Date.now(); rv.pface = rv.face; dropParts(r, rv); c.Gd = true; }
            }
            if (rv.camped) { c.Gd = false; if (!rv.parts) buildParts(r, rv); }
            // the survivor caught inside the footprint when the RV camps: put outside the door
            if (rv.camped && me && rv.turn && Date.now() - rv.turn.t < 300) { var pm = rel(c, me); if (inRect(pm, [-70, -46, 70, 22])) {   // (round 72 b: nobody is inside as it camps - also one standing close where the floor opens)
                me.x = c.x + GEO[rv.face].out[0]; me.y = c.y + GEO[rv.face].out[1]; me.P(); } }
            // got in to drive: packs up
            if (inCar === rv.uid && rv.camped) { if (ro === "client") { send("p", c); rv.camped = false; rv.packedAt = Date.now(); setState(c, false, rv.stage); dropParts(r, rv); c.Gd = true; } else doPack(r, rv); }
            // the door: the host's / single player's own; kept invisible (the art shows it), at its spot while camped; carried while packed
            if (ro !== "client") {
                if (rv.camped) { if (!rv.gate || !alive(rv.gate)) { if (!rv.gateWait) rv.gateWait = Date.now(); else if (Date.now() - rv.gateWait > 1500) { rv.gateWait = 0; placeGate(r, rv); } } }
                else if (rv.gate && alive(rv.gate)) { var G0 = GEO[rv.pface] || GEO.w; rv.gate.x = c.x + G0.gate[0]; rv.gate.y = c.y + G0.gate[1]; rv.gate.Gd = false; rv.gate.P(); }
            } else if (!rv.gate || !alive(rv.gate)) rv.gate = rv.camped ? gateNear(r, c.x + GEO[rv.face].gate[0], c.y + GEO[rv.face].gate[1], 12) : gateNear(r, c.x, c.y, 70);
            if (rv.gate && alive(rv.gate)) { rv.gate.visible = false; rv.gate.__mdzRV = rv.uid; woodDoor(rv.gate); }   // (marked on every machine: the lock picker counts it)
            doorPlug(r, rv);
            // (round 72) a codelock LED t1588 left on the RV's door by an older build: removed (the light is drawn on the art)
            if (rv.gate && alive(rv.gate) && r.S[LED_T]) r.S[LED_T].q.slice().forEach(function (l) { if (Number(l.cc[0]) === rv.gate.uid) kill(r, l); });
            // (round 72, the user: "when 2nd player or any player is inside the cabin and a player attempts to drive it, automatically they
            // will get dropped on the ground outside the vehicle") a survivor (not riding) inside a packed RV's body is put outside its door,
            // on every machine for its own survivor (the host packs when someone gets in to drive; the height brings it to the others)
            if (!rv.camped && me && inCar !== rv.uid && Date.now() - (rv.packedAt || 0) < 2500 && !(Date.now() - (V.outAt || 0) < 700)) {
                if (inRect(rel(c, me), GEO[rv.face].floor, 4)) { doorSide(c, me); V.dropped = (V.dropped || 0) + 1; logp("put out of packed RV " + rv.uid); }
            }
            if (rv.camped && me && inCar !== rv.uid) autoDoor(r, rv, me);
            parkBox(r, rv, inCar === rv.uid || !!c.__mdzPuppetDriven || c.__mdzDrivenUntil > Date.now());
            // the pieces ride along: hidden, not colliding (a client's copies too: the host moves them)
            if (ro !== "client") { rv.pieces = rv.pieces.filter(function (p) { return alive(p.i) && !stored(r, p.i); }); unhide(r, rv); } if (ro !== "client") rv.pieces.forEach(function (p) { if (!alive(p.i)) return; p.i.x = c.x + p.dx; p.i.y = c.y + p.dy; p.i.visible = false; p.i.Gd = false; p.i.P && p.i.P(); });
            else if (!rv.camped) { var Gp = GEO[rv.pface] || GEO.w; PIECES.forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (!stored(r, i) && inRect(rel(c, i), Gp.floor, 6)) { i.visible = false; i.Gd = false; } }); }); }
            // the armour: the game's metal sheet rule set v7 (stage < 3: it is given back)
            if (cvar(r, c, 7) === 1 && rv.stage < 3) {
                if (ro === "client" && !c.__mdzOwned) { send("a", c); setCvar(r, c, 7, 0); toast(tr("RV armour {0}/3").replace("{0}", rv.stage + 1)); }
                else armourUp(r, rv, true);
            }
            // the damage: the rest of each loss given back by the stage (where the condition is kept)
            var cond = cvar(r, c, 1);
            if (ownsCond(c)) { if (rv.cond !== null && cond < rv.cond && cond > 0 && rv.stage > 0) { cond += (rv.cond - cond) * (1 - DMG[rv.stage]); setCvar(r, c, 1, cond); } rv.cond = cond; }
            else rv.cond = null;
            if (me && inCar !== rv.uid) {
                var p = rel(c, me), d = Math.hypot(p.x, p.y), G = GEO[rv.face];
                if (rv.camped && inRect(p, G.floor, 1)) { V.inside = rv; if (inRect(p, G.trunk)) atTrunk = 1; }
                if (d < 110 && (!V.near || d < V.near.d)) V.near = { rv: rv, d: d };
            }
            // camped: the floor's pieces shown only from inside (the walls / roof hide them, as a house's roof)
            if (rv.camped) { var ins = V.inside === rv, Gf = GEO[rv.face];
                PIECES.forEach(function (t) { (r.S[t] && r.S[t].q || []).forEach(function (i) { if (i.__mdzRV || stored(r, i)) return; if (inRect(rel(c, i), Gf.floor, 2)) {
                    if (!ins) { if (i.visible !== false) { i.visible = false; i.__rvHid = 1; } if (i.__rvHid && i.Gd !== false) { i.Gd = false; i.__rvGd = 1; } }
                    else if (i.__rvHid) { i.visible = true; i.__rvHid = 0; if (i.__rvGd) { i.Gd = true; i.__rvGd = 0; } } } }); }); }
            // (round 72, "player cannot access the barrels, beds etc. outside the RV cabin") hidden from anyone outside = not used either:
            // the game's barrel / bed / generator rules ask IsVisible (patch 97zzz-rv72 R12) and the overlap rules (lamp, dismantle) find
            // nothing while the pieces' collisions are off (C2's overlap test skips them); both come back when this survivor is inside
        });
        if (me) holdOut(me, inCar);
        if (trunkG) trunkG.data = atTrunk;
        // got out of an RV: outside its door (the game sets the survivor inside the bigger body)
        if (lastIn && lastIn !== inCar && RVS[lastIn] && me) { doorSide(RVS[lastIn].c, me); V.outAt = Date.now(); logp("out of RV " + lastIn); }
        lastIn = inCar || 0;
        wrecks(r);
    }
    // ---- the parked RV is solid for survivors. Round 72: one invisible t348 over a 132 x 60 box turned with the body - it was off centre (42 px
    // on one side, 18 on the other: turned, the far edge came to the door's side - the user: "i cant go near the door when its not parked.
    // ... the collision wall is still far few more inches from the player") and a flat box, where the art is in perspective. Round 72 b: no
    // object - the survivor is held at the RV's real FOOTPRINT: its ground rectangle FOOT (length x
    // width) turned, then foreshortened (y x 0.5, as the art: tools/rv/rv.mjs draws from 30 degrees), under the survivor's FEET (12 px below
    // t193). Step by step, after the runtime's tick (as mdz_swim.js's sea walls: an answer in the solid test r.Dd made the runtime's push-out
    // hop sideways along the RV). The flat car body t809 is taken out of that test for survivors (other movers - zombies, cars - meet it
    // as before). Not while anyone rides it or it moves; a camped RV has its walls.
    var FOOT = { L: 66, W: 25, mL: 5, mW: 6, sq: 0.5, up: 7 };
    function footHit(c, x, y, g) { var a = c.u || 0, sa = Math.sin(a), ca = Math.cos(a), dx = x - c.x, dy = (y + 12 - c.y + FOOT.up * Math.abs(sa)) / FOOT.sq, lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca; g = g || 0;
        return Math.abs(lx) < FOOT.L + FOOT.mL + g && Math.abs(ly) < FOOT.W + FOOT.mW + g; }
    V.footHit = function (c, x, y, g) { return footHit(c, x, y, g); };
    // a place just outside the footprint on the door's side (the RV's left): getting out, put out
    function doorSide(c, o) { var a = c.u || 0, sa = Math.sin(a), ca = Math.cos(a), k = FOOT.W + FOOT.mW + 8; o.x = c.x + ca * EXIT_FWD + sa * k; o.y = c.y - FOOT.up * Math.abs(sa) + (sa * EXIT_FWD - ca * k) * FOOT.sq - 12; o.P(); }
    function parkBox(r, rv, ridden) {
        var c = rv.c, moved = rv.lx !== undefined && (Math.abs(c.x - rv.lx) > 0.3 || Math.abs(c.y - rv.ly) > 0.3 || Math.abs((c.u || 0) - rv.lu) > 0.001);
        rv.lx = c.x; rv.ly = c.y; rv.lu = c.u || 0; if (moved || ridden) rv.stillT = Date.now();
        rv.solid = !rv.camped && !ridden && Date.now() - (rv.stillT || 0) > 250; rv.ridden = !!ridden;
    }
    var held = null;
    function holdOut(me, inCar) {
        var k = Object.keys(RVS), hits = function (x, y) { for (var i = 0; i < k.length; i++) { var v = RVS[k[i]]; if (v.solid && footHit(v.c, x, y, 0)) return v; } return null; };
        if (inCar > 0 || me.Gd === false) { held = null; return; }
        var v = hits(me.x, me.y); if (!v) { held = { x: me.x, y: me.y }; return; }
        var h = held, dx = h ? me.x - h.x : 0, dy = h ? me.y - h.y : 0, d = Math.abs(dx) + Math.abs(dy);
        if (!h || d > 60 || hits(h.x, h.y)) {        // inside already (it stopped on the survivor, a jump): out by the nearest side
            for (var q = 4; q < 120; q += 4) for (var j = 0; j < 16; j++) { var x1 = me.x + Math.cos(j * TAU / 16) * q, y1 = me.y + Math.sin(j * TAU / 16) * q; if (!hits(x1, y1)) { me.x = x1; me.y = y1; me.P(); held = { x: x1, y: y1 }; return; } }
            return; }
        var T = [[h.x, me.y], [me.x, h.y], [h.x + d * 0.7, me.y], [h.x - d * 0.7, me.y], [me.x, h.y + d * 0.7], [me.x, h.y - d * 0.7], [h.x, h.y]];   // along one axis, along a slanted side, or not at all
        if (Math.abs(dx) < 0.01) T[1] = T[6]; if (Math.abs(dy) < 0.01) T[0] = T[6];
        if (Math.abs(dy) < 0.01) T[2] = T[3] = T[6]; if (Math.abs(dx) < 0.01) T[4] = T[5] = T[6];
        for (var t = 0; t < T.length; t++) if (T[t] !== undefined && !(T[t][0] === h.x && T[t][1] === h.y) && !hits(T[t][0], T[t][1])) { me.x = T[t][0]; me.y = T[t][1]; me.P(); held = { x: me.x, y: me.y }; return; }
        me.x = h.x; me.y = h.y; me.P(); V.holds = (V.holds || 0) + 1;
    }
    var ddWrapped = false;
    function wrapDd(r) {
        if (ddWrapped || typeof r.Dd !== "function") return; var orig = r.Dd, S193 = r.S[193];
        r.Dd = function (inst) {
            if (!inst || inst.type !== S193) return orig.apply(this, arguments);
            var off = [], k = Object.keys(RVS), i, v;
            for (i = 0; i < k.length; i++) { v = RVS[k[i]]; if (v.camped || v.ridden) continue; if (v.c.Gd) { v.c.Gd = false; off.push(v.c); } }
            try { return orig.apply(this, arguments); } finally { for (i = 0; i < off.length; i++) off[i].Gd = true; }
        };
        ddWrapped = true;
    }
    // ---- the door as a house door: walking into it (an unlocked, shut door) opens it, it shuts behind once the survivor is away (as the
    // game's Doors_auto). Through the game's own gate_interact ($gate_near = the door): single player / host directly, a client through
    // MDZNet GateAsk. A locked door stays shut (the interact button opens its keypad); shut by hand in the doorway it stays shut there.
    function autoDoor(r, rv, me) {
        var g = rv.gate; if (!g || !alive(g)) return;
        var now = Date.now(), dx = me.x - g.x, dy = me.y - g.y, Z = rv.face === "w" ? [-20, 24] : [-32, 18], inZ = Math.abs(dx) <= 13 && dy >= Z[0] && dy <= Z[1], near = Math.abs(dx) <= 24 && dy >= Z[0] - 8 && dy <= Z[1] + 8;   // (t193 is ~12 px above the feet: outside the north door it stops ~27 px off)
        if (rv.lastY === 1 && g.Y === 0 && inZ && !(rv.doorT > now - 900)) rv.handShut = now;       // shut by hand (not by this): stays shut a moment
        if (!inZ || now - rv.handShut > 1500) rv.handShut = 0;     // (round 72: it never stays an invisible wall - walking into it again opens it)
        rv.lastY = g.Y;
        if (g.Y === 1 && inZ) rv.autoOpen = true;
        if (now < (rv.doorT || 0)) return;
        if (inZ && g.Y === 0 && Number(g.cc[1]) !== 1 && !rv.handShut) { doorAct(g); rv.autoOpen = true; rv.doorT = now + 800; rv.awayT = 0; return; }
        if (g.Y === 1 && rv.autoOpen && !near) { if (!rv.awayT) rv.awayT = now; else if (now - rv.awayT > 900) { doorAct(g); rv.autoOpen = false; rv.doorT = now + 800; rv.awayT = 0; } }
        else rv.awayT = 0;
    }
    function doorAct(g) { var r = rt(), gn = gvar(r, "gate_near"); if (!gn) return; gn.data = g.uid; try { c2_callFunction("gate_interact", []); } catch (e) { V.err = "gate_interact: " + e; } }
    V.autoDoor = true;

    // ---- wrecks: the game's car corpse t823 where an RV was destroyed, marked 124 px wide (saved / replicated) and drawn burnt -----------
    function wrecks(r) {
        var q = r.S[WRECK_T] && r.S[WRECK_T].q || [], now = Date.now();
        gone = gone.filter(function (g) { return now - g.t < 3000; });
        gone.forEach(function (g) { q.forEach(function (w) { if (Math.abs(w.width - BODY_W) > 1.5 && Math.hypot(w.x - g.x, w.y - g.y) < 40) { w.width = BODY_W; w.height = BASE_H; w.u = g.u; w.P(); w.__rvBorn = now; logp("wreck marked " + w.uid); } }); });
        var n = 0; q.forEach(function (w) { if (Math.abs(w.width - BODY_W) < 1.5) { w.visible = false; n++; if (!w.__rvBorn) w.__rvBorn = now - 60000; } }); V.wrecks = n;
    }

    // ---- smoke puffs (drawn only): an RV under 30 % condition, a fresh wreck -----------------------------------------------------------
    var PUFFS = [], puffAt = 0;
    function smoke(r, now) {
        var dt = Math.min(0.1, (now - (smoke.t || now)) / 1000); smoke.t = now;
        PUFFS = PUFFS.filter(function (p) { p.age += dt; p.x += p.vx * dt; p.y -= 14 * dt; return p.age < p.life; });
        if (now - puffAt < 110) return; puffAt = now;
        var src = [];
        Object.keys(RVS).forEach(function (u) { var c = RVS[u].c, mx = cvar(r, c, 2) || MAX_COND, k = cvar(r, c, 1) / mx; if (k < 0.3 && k > 0) { var a = c.u || 0; src.push({ x: c.x + Math.cos(a) * 48, y: c.y + Math.sin(a) * 24 - 30, dark: k < 0.15 ? 1 : 0.6 }); } });
        (r.S[WRECK_T] && r.S[WRECK_T].q || []).forEach(function (w) { if (Math.abs(w.width - BODY_W) < 1.5 && now - (w.__rvBorn || 0) < 90000) src.push({ x: w.x + (Math.random() - 0.5) * 70, y: w.y - 34, dark: 1 }); });
        src.forEach(function (s) { if (PUFFS.length < 60) PUFFS.push({ x: s.x + (Math.random() - 0.5) * 8, y: s.y, vx: (Math.random() - 0.3) * 6, age: 0, life: 2.2 + Math.random(), dark: s.dark, s: 0.6 + Math.random() * 0.3 }); });
        V.puffs = PUFFS.length;
    }
    function puffTexture(glw) {
        if (puffTex && puffTex.__glw === glw) return puffTex;
        var cv = document.createElement("canvas"); cv.width = cv.height = 16; var g = cv.getContext("2d");
        for (var y = 0; y < 16; y++) for (var x = 0; x < 16; x++) { var d = Math.hypot(x - 7.5, y - 7.5) + ((x * 7 + y * 13) % 5) * 0.25; if (d < 7.6) { var v = d < 3.5 ? 92 : d < 5.8 ? 74 : 58; g.fillStyle = "rgba(" + v + "," + v + "," + (v + 2) + "," + (d < 5.8 ? 0.85 : 0.55) + ")"; g.fillRect(x, y, 1, 1); } }
        try { puffTex = glw.fd(cv, false, false); puffTex.__glw = glw; } catch (e) { V.err = "puff tex: " + e; puffTex = null; }
        return puffTex;
    }
    function drawPuffs(glw) {
        if (!PUFFS.length || !puffTexture(glw)) return;
        if (typeof glw.ld === "function") glw.ld(0); if (typeof glw.ay === "function") glw.ay(); glw.wc(puffTex);
        PUFFS.forEach(function (p) { var k = p.age / p.life, sz = Math.round(16 * p.s * (0.7 + k * 1.6)), l = Math.round(p.x - sz / 2), t = Math.round(p.y - sz / 2);
            glw.Oe(Math.max(0, (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85)) * 0.7 * p.dark); glw.Cd(l, t, l + sz, t, l + sz, t + sz, l, t + sz, FULL); });
        glw.Oe(1);
    }

    // ---- drawing (the runtime's own WebGL calls, from a wrap of the Layer draw - as mdz_heli.js) -----------------------------------
    function textures(glw) {
        if (texGlw === glw && tex) return true;
        if (!img.complete || !img.naturalWidth || !glw || typeof glw.fd !== "function") return false;
        try { tex = glw.fd(img, false, false); texGlw = glw; } catch (e) { V.err = String(e); return false; }
        return true;
    }
    var ledTex = null;
    function drawLed(glw, j) {
        if (!ledTex || ledTex.__glw !== glw) { if (!LED_IMG.complete || !LED_IMG.naturalWidth) return; try { ledTex = glw.fd(LED_IMG, false, false); ledTex.__glw = glw; } catch (e) { V.err = "led tex: " + e; return; } }
        var l = Math.round(j.x - 4), t = Math.round(j.y - 4), fw = LED_IMG.naturalWidth || 24;
        rect.left = j.led * 8 / fw; rect.top = 0; rect.right = (j.led * 8 + 8) / fw; rect.bottom = 1;
        if (typeof glw.ld === "function") glw.ld(0); if (typeof glw.ay === "function") glw.ay(); glw.wc(ledTex); glw.Oe(1); glw.Cd(l, t, l + 8, t, l + 8, t + 8, l, t + 8, rect); V.leds = (V.leds || 0) + 1; }
    function spr(glw, name, x, y, alpha) { var f = F[name]; if (!f) return;
        var l = Math.round(x - f[4]), t = Math.round(y - f[5]);
        rect.left = f[0] / SW; rect.top = f[1] / SH; rect.right = (f[0] + f[2]) / SW; rect.bottom = (f[1] + f[3]) / SH;
        if (typeof glw.ld === "function") glw.ld(0); if (typeof glw.ay === "function") glw.ay(); glw.wc(tex); glw.Oe(alpha === undefined ? 1 : alpha); glw.Cd(l, t, l + f[2], t, l + f[2], t + f[3], l, t + f[3], rect); V.drawn++; }
    var LIDX = null, jobs = [], packed = [], hideMe = false;
    // (round 72, "Player body can be seen below the RV") riders are not drawn: the game pins a rider's survivor to the car's middle and
    // the RV's 30-degree art is shorter than a survivor there (the feet showed under the hull). This survivor riding (driver or
    // passenger): its player* layers are skipped (as mdz_heli.js); other players' survivors (Survivors* / S_* / s_*2 layers) standing in
    // a packed RV's middle are hidden for that layer's draw only
    var SURV_RE = /^(survivors|s_)/i;
    function inPacked(i) { for (var k = 0; k < packed.length; k++) { var c = packed[k], a = c.u || 0, fx = i.x - c.x, fy = i.y - c.y, lx = fx * Math.cos(a) + fy * Math.sin(a), ly = -fx * Math.sin(a) + fy * Math.cos(a);
        if (Math.abs(lx) < 30 && Math.abs(ly) < 14) return true; } return false; }
    function li(r, n) { if (!LIDX || LIDX.__l !== r.wa) { LIDX = { __l: r.wa }; (r.wa.ua || []).forEach(function (L) { LIDX[L.name] = L.index; }); } return LIDX[n]; }
    function hullName(open, stage, h) { return (open ? "hullOpen_" : "hull_") + (stage > 0 ? "a" + stage + "_" : "") + h; }
    function plan(r) {
        jobs = []; packed = []; var me = player(r), b = body181(r), inCar = b ? b.cc[46] : 0, feet = me ? me.y + 12 : -1e9, now = Date.now();
        hideMe = !!(inCar && RVS[inCar] && !RVS[inCar].camped);
        var under = li(r, "items_on_ground"), before = li(r, "Buildings_bg"), after = li(r, "Buildings");
        Object.keys(RVS).forEach(function (u) {
            var rv = RVS[u], c = rv.c, h = heading(c), name, at;
            if (rv.turn) { var k = Math.min(1, (now - rv.turn.t) / 700), d = ((rv.turn.to - rv.turn.from + 18) % 12) - 6; h = (rv.turn.from + Math.round(d * k) + 12) % 12; if (k >= 1) rv.turn = null; }
            var open = rv.camped && rv.gate && alive(rv.gate) && rv.gate.Y === 1, cut = GEO[rv.face].cut;
            if (rv.camped && !rv.turn && V.inside === rv) { name = "cut" + (open ? "Open" : "") + (rv.stage > 0 ? "A" : "") + cut; at = typeof V.cutAt === "number" ? V.cutAt : Math.min(under === undefined ? before : under, before) - 0.5; }
            else { name = hullName(open && rv.face === "w", rv.stage, h); if (!F[name]) name = "hull_" + h;
                at = inCar === rv.uid ? after - 0.5 : (feet > c.y + 8 ? before - 0.5 : after - 0.5); }
            // (round 72 b, the user: "add a fade effect when the RV truck is parked and the entrance is up top ... so i can get in with ease and
            // not guess where the door is located") camped with the door in the far (north) wall and this survivor behind the RV: the roof and
            // walls fade, the cabin drawn under them (over him, as the hull) shows the door in its wall
            var hullDraw = name.indexOf("cut") !== 0, dxm = me ? me.x - c.x : 1e9, dym = me ? me.y - c.y : 1e9;
            var behind = rv.camped && !rv.turn && rv.face === "e" && hullDraw && inCar !== rv.uid && Math.abs(dxm) < FADE_X && dym > FADE_Y[0] && dym < FADE_Y[1], dtf = Math.min(0.1, (now - (rv.fadeT || now)) / 1000); rv.fadeT = now;
            rv.fade = Math.max(0, Math.min(1, (rv.fade || 0) + (behind ? dtf : -dtf) / 0.25)); if (!rv.camped) rv.fade = 0; V.fade = rv.fade;
            if (rv.fade > 0 && hullDraw) jobs.push({ at: Math.min(under === undefined ? before : under, before) - 0.5, x: c.x, y: c.y, name: "cut" + (open ? "Open" : "") + (rv.stage > 0 ? "A" : "") + cut });
            jobs.push({ at: at, x: c.x, y: c.y, name: name, alpha: hullDraw && rv.fade > 0 ? 1 - (1 - FADE_A) * rv.fade : undefined });
            // the codelock light (the game's LED rule: a Digital Codelock v3 = 1 fitted v1 >= 1, not broken v4 = 0; v1 = 2 = flat battery: dark)
            var g = rv.gate, ls = ledSpot(name);
            if (ls && rv.camped && g && alive(g) && g.Y === 0 && Number(g.cc[3]) === 1 && Number(g.cc[1]) >= 1 && Number(g.cc[4]) === 0)
                jobs.push({ at: at + 0.001, x: c.x + ls[0], y: c.y + ls[1], led: Number(g.cc[1]) === 2 ? 2 : 0 });
            if (!rv.camped) packed.push(c);
        });
        (r.S[WRECK_T] && r.S[WRECK_T].q || []).forEach(function (w) { if (Math.abs(w.width - BODY_W) < 1.5) jobs.push({ at: feet > w.y + 8 ? before - 0.5 : after - 0.5, x: w.x, y: w.y, name: "wreck_" + heading(w), alpha: w.opacity }); });
        smoke(r, now); jobs.push({ at: after + 0.4, puffs: true });
    }
    function runJobs(glw, upto, incl) { for (var i = 0; i < jobs.length; i++) { var j = jobs[i]; if (!j.done && (incl ? j.at <= upto : j.at < upto)) { j.done = true; try { if (j.puffs) drawPuffs(glw); else if (j.led !== undefined) drawLed(glw, j); else spr(glw, j.name, j.x, j.y, j.alpha); } catch (e) { V.err = String(e && e.stack || e); } } } }
    var lastIdx = 1e9;
    function install() {
        var r = rt(); if (!r || !r.wa || !r.wa.ua || !r.wa.ua.length) return false;
        var LP = Object.getPrototypeOf(r.wa.ua[0]); if (!LP || typeof LP.nb !== "function") return false;
        if (LP.nb.__mdzRV) return true;
        var orig = LP.nb;
        var w = function (glw) {
            var r2 = rt(); if (!inMap(r2)) return orig.apply(this, arguments);
            var idx = this.index;
            if (!(idx > lastIdx)) { V.frame++; V.drawn = 0; try { tick(r2); plan(r2); } catch (e) { V.err = String(e && e.stack || e); } }
            lastIdx = idx;
            if (textures(glw)) runJobs(glw, idx, false);
            var ret, hid = null;
            var mineL = hideMe && /^player/.test(this.name || "");
            if (mineL || (packed.length && SURV_RE.test(this.name || ""))) { var q = this.q || []; for (var k = 0; k < q.length; k++) { var i = q[k]; if (i.visible !== false && (mineL || inPacked(i))) { i.visible = false; (hid = hid || []).push(i); } } }
            try { ret = orig.apply(this, arguments); } finally { if (hid) hid.forEach(function (i) { i.visible = true; }); }
            if (tex) runJobs(glw, idx, true);
            return ret;
        };
        w.__mdzRV = true; if (orig.__mdzHeli) w.__mdzHeli = true; LP.nb = w; V.installed = true; return true;
    }

    // ---- the HUD: the round camp / pack button (DOM, the game's plate art) + toasts on a device-resolution canvas in game pixels -------
    // English in the game's 3x5 pixel font; other languages (and any letter the pixel font lacks) with the browser's font at the same size
    var COL = { cloth: "#a89372", clothL: "#bfab8f", clothS: "#847158", ink: "#000000", btn: "#b7aa94", btnL: "#d2bd9f", btnD: "#837d74", grey: "#6f6557", red: "#ac2828" };
    var GLYPH = { "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001", "5": "111100111001111",
        "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111", A: "010101111101101", B: "110101110101110", C: "011100100100011",
        D: "110101101101110", E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010",
        K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100", Q: "010101101110011",
        R: "110101110101101", S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101101111101", X: "101101010101101",
        Y: "101101010010010", Z: "111001010100111", ".": "000000000000010", "-": "000000111000000", "[": "110100100100110", "]": "011001001001011", " ": "000000000000000",
        "/": "001001010100100", "?": "111001010000010" };
    var HUD = { cv: null, g: null, P: 0, W: 0, Hh: 0, hits: {}, root: null, want: {}, pressed: null, toastS: "", toastT: 0 };
    function toast(s) { HUD.toastS = s; HUD.toastT = Date.now(); }
    function pixelOk(s) { s = String(s).toUpperCase(); for (var i = 0; i < s.length; i++) if (!GLYPH[s[i]]) return false; return true; }
    function textW(s) { if (pixelOk(s)) return String(s).length * 4 - 1; var g = HUD.g; g.font = "bold 6px sans-serif"; return Math.ceil(g.measureText(s).width); }
    function text(s, x, y, col) { var g = HUD.g; g.fillStyle = col;
        if (!pixelOk(s)) { g.font = "bold 6px sans-serif"; g.textBaseline = "top"; g.fillText(s, x, y - 1); return; }
        s = String(s).toUpperCase();
        for (var i = 0; i < s.length; i++) { var gl = GLYPH[s[i]]; for (var p = 0; p < 15; p++) if (gl[p] === "1") g.fillRect(x + i * 4 + (p % 3), y + ((p / 3) | 0), 1, 1); } }
    function textC(s, cx, y, col) { text(s, Math.round(cx - textW(s) / 2), y, col); }
    function box(x, y, w, h, c) { HUD.g.fillStyle = c; HUD.g.fillRect(x, y, w, h); }
    function panel(x, y, w, h) { box(x + 1, y, w - 2, h, COL.ink); box(x, y + 1, w, h - 2, COL.ink); box(x + 1, y + 1, w - 2, h - 2, COL.cloth); box(x + 2, y + 1, w - 4, 1, COL.clothL); box(x + 1, y + h - 2, w - 2, 1, COL.clothS); }
    function button(id, x, y, w, h, label, opts) { opts = opts || {}; var hot = HUD.pressed === id, dis = opts.disabled;
        box(x + 1, y, w - 2, h, COL.ink); box(x, y + 1, w, h - 2, COL.ink); box(x + 1, y + 1, w - 2, h - 2, dis || hot ? COL.btnD : COL.btn);
        if (!hot) { box(x + 2, y + 1, w - 4, 1, COL.btnL); box(x + 1, y + h - 2, w - 2, 1, COL.btnD); }
        textC(label, x + w / 2, y + Math.round((h - 5) / 2) + (hot ? 1 : 0), dis ? COL.grey : COL.ink);
        HUD.want[id] = { x: x, y: y, w: w, h: h, dis: dis }; }
    // (round 75 b: the game's control setting decides - $GUI_control_type 2 = PC keys, Stick / Tap = touch; the device only without the setting)
    function isTouch() { var r = rt(), v = r ? gvar(r, "GUI_control_type") : null; if (v) return Number(v.data) !== 2; return navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches; }
    function heliBusy() { var H = window.MDZHeli; return H && H.boarded; }
    function drawHUD() {
        if (!HUD.cv) return; var r = rt(), show = inMap(r) && !heliBusy();
        HUD.root.style.display = show ? "block" : "none"; if (!show) return;
        var w = window.innerWidth, h = window.innerHeight, P = Math.max(2, Math.round(h / 180)), dpr = window.devicePixelRatio || 1; if (h < 300) P = 2;
        if (P !== HUD.P || w !== HUD.cw || h !== HUD.ch || dpr !== HUD.dpr) { HUD.P = P; HUD.cw = w; HUD.ch = h; HUD.dpr = dpr; HUD.W = Math.ceil(w / P); HUD.Hh = Math.ceil(h / P);
            HUD.cv.width = Math.round(HUD.W * P * dpr); HUD.cv.height = Math.round(HUD.Hh * P * dpr); HUD.cv.style.width = HUD.W * P + "px"; HUD.cv.style.height = HUD.Hh * P + "px";
            HUD.g = HUD.cv.getContext("2d"); }
        var g = HUD.g, W = HUD.W, Hh = HUD.Hh, touch = isTouch(), b = body181(r), inCar = b ? b.cc[46] : 0;
        g.setTransform(P * dpr, 0, 0, P * dpr, 0, 0); g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, Hh); HUD.want = {};
        var n = V.near && V.near.rv;
        roundBtn(r, n && !(inCar > 0) && !n.turn ? n : null, touch);     // (cc[46] is -1 after getting out of any car, 0 before)
        if (Date.now() - HUD.toastT < 2200 && HUD.toastS) { var tw = textW(HUD.toastS) + 12; panel(Math.round(W / 2 - tw / 2), 20, tw, 13); textC(HUD.toastS, W / 2, 24, COL.red); }
        syncHits();
    }
    function syncHits() { var P = HUD.P, want = HUD.want;
        Object.keys(HUD.hits).forEach(function (id) { if (!want[id]) HUD.hits[id].style.display = "none"; });
        Object.keys(want).forEach(function (id) { var bb = want[id], el = HUD.hits[id];
            if (!el) { el = HUD.hits[id] = document.createElement("div"); el.className = "mdzRVHit"; el.dataset.id = id; el.style.cssText = "position:absolute;pointer-events:auto;touch-action:none;"; HUD.root.appendChild(el); hookHit(el); }
            el.style.left = bb.x * P + "px"; el.style.top = bb.y * P + "px"; el.style.width = bb.w * P + "px"; el.style.height = bb.h * P + "px"; el.style.display = "block"; el.__b = bb; }); }
    // (round 72, the user: "remove the test buttons ... add a park button, use any native button style, either the square or the circle")
    // one round button in the game's own plate (images/UI_raid_btn_bg.png) with the RV + an awning (camp) or the RV + a green arrow (pack
    // up): images/mdz_rv/btn_camp.png / btn_pack.png (tools/rv/make-rv-icons.py). It stands ABOVE the game's interact button t512 at
    // (left of it is the game's get-in icon t736 - a tap there must not camp the RV)
    // its size (measured on the page each frame: GUI Scale / fits move it); K on PC, no label. Hidden while nothing to camp / pack.
    var t512L = null, spotT = 0, spotK = null, GUI_LAYERS = /^(GUI_controls|GUI|GUI_elements|Gui_counters)$/;
    // the first free spot (no visible control of the game's GUI layers under it; the get-in icon t736's place left of t512 always kept
    // free): above t512, above-left, two buttons left. Chosen every 0.5 s (the controls move with the fits / GUI Scale).
    function spotFor(r, cv, l0, t0, r0, s) {
        var now = Date.now(), key = [Math.round(l0), Math.round(t0), s, innerWidth, innerHeight].join(",");
        if (spotK && spotK.key === key && now - spotT < 500) return spotK.at;
        spotT = now;
        var rc = cv.getBoundingClientRect(), kx = rc.width / cv.width, ky = rc.height / cv.height, boxes = [[l0 - s * 1.1, t0, l0 - 2, t0 + s]];
        (r.wa.ua || []).forEach(function (L) { if (!GUI_LAYERS.test(L.name || "") || L.visible === false) return; var z = (L.Lc && L.Lc()) || 1;
            (L.q || []).forEach(function (i) { if (i.visible === false || !(i.opacity > 0.05) || i.type === (r.S[512] || {})) return; try { if (i.la) i.la(); } catch (e) { return; } var k = i.ka; if (!k) return;
                var x0 = rc.left + ((k.left - (L.Ca + L.Ha) / 2) * z + cv.width / 2) * kx, x1 = rc.left + ((k.right - (L.Ca + L.Ha) / 2) * z + cv.width / 2) * kx,
                    y0 = rc.top + ((k.top - (L.Da + L.Ga) / 2) * z + cv.height / 2) * ky, y1 = rc.top + ((k.bottom - (L.Da + L.Ga) / 2) * z + cv.height / 2) * ky;
                if (x1 - x0 > innerWidth * 0.3 || y1 - y0 > innerHeight * 0.3 || x1 < 0 || y1 < 0 || x0 > innerWidth || y0 > innerHeight) return; boxes.push([x0, y0, x1, y1]); }); });
        var cands = [[(l0 + r0) / 2 - s / 2, t0 - s * 1.1], [l0 - s * 1.1, t0 - s * 1.1], [l0 - s * 2.25, t0], [l0 - s * 2.25, t0 - s * 1.1]], at = null;
        for (var c = 0; c < cands.length && !at; c++) { var x = Math.round(cands[c][0]), y = Math.round(cands[c][1]);
            if (x < 2 || y < 2 || x + s > innerWidth - 2 || y + s > innerHeight - 2) continue;
            if (!boxes.some(function (b) { return b[0] < x + s - 3 && b[2] > x + 3 && b[1] < y + s - 3 && b[3] > y + 3; })) at = [x, y, c]; }
        if (!at) at = [Math.round(cands[1][0]), Math.round(cands[1][1]), 9];
        spotK = { key: key, at: at }; V.spotWhy = at[2]; return at;
    }
    function roundBtn(r, n, touch) {
        var el = HUD.btn; if (!el) return;
        if (!n) { el.style.display = "none"; return; }
        if (el.__key) { var kn = campKeyName(); if (el.__key.textContent !== kn) el.__key.textContent = kn; }   // (round 78 G2)
        var i = r.S[512] && r.S[512].q && r.S[512].q[0], cv = document.getElementById("c2canvas"), size = 0, left = 0, top = 0;
        if (i && cv) {
            if (!t512L || t512L.q.indexOf(i) < 0) { t512L = null; (r.wa.ua || []).forEach(function (L) { if (!t512L && L.q && L.q.indexOf(i) >= 0) t512L = L; }); }
            if (t512L) { var rc = cv.getBoundingClientRect(), z = (t512L.Lc && t512L.Lc()) || 1, kx = rc.width / cv.width, ky = rc.height / cv.height;
                var px = function (x) { return rc.left + ((x - (t512L.Ca + t512L.Ha) / 2) * z + cv.width / 2) * kx; }, py = function (y) { return rc.top + ((y - (t512L.Da + t512L.Ga) / 2) * z + cv.height / 2) * ky; };
                var l0 = px(i.x - i.width), r0 = px(i.x), t0 = py(i.y - i.height * 0.6), b0 = py(i.y + i.height * 0.4);
                size = Math.round(Math.max(r0 - l0, b0 - t0));
                var pick = spotFor(r, cv, l0, t0, r0, size); left = pick[0]; top = pick[1]; }
        }
        if (!(size > 16) || left < 0 || top < 0 || top + size > window.innerHeight) { size = Math.round(Math.max(44, Math.min(72, window.innerHeight * 0.11))); left = window.innerWidth - size * 1.2; top = Math.round(window.innerHeight * 0.36 - size / 2); }
        left = Math.max(4, Math.min(window.innerWidth - size - 6, left)); top = Math.max(4, top);
        var img = n.camped ? "images/mdz_rv/btn_pack.png" : "images/mdz_rv/btn_camp.png";
        if (el.__img !== img) { el.__img = img; el.style.backgroundImage = "url(" + img + ")"; }
        el.style.display = "block"; el.style.left = left + "px"; el.style.top = top + "px"; el.style.width = size + "px"; el.style.height = size + "px";
        el.style.transform = HUD.pressed === "rvcamp" ? "scale(0.9)" : "";
        if (el.__key) el.__key.style.display = touch ? "none" : "block";
        el.title = n.camped ? tr("Pack up") : tr("Set up camp");
        V.btn = { left: left, top: top, size: size, camped: n.camped, img: img };
    }
    function campToggle() { var n = V.near && V.near.rv; if (!n) return false; var ok = n.camped ? pack(n) : camp(n);
        if (!ok) toast(n.camped ? tr("Cannot pack up now") : tr("Stop the RV first")); return ok; }
    function press(id) { if (id === "rvcamp") campToggle(); }
    function hookHit(el) { var stop = function (e) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
        el.addEventListener("pointerdown", function (e) { stop(e); var bb = el.__b; if (!bb || bb.dis) return; HUD.pressed = el.dataset.id; press(el.dataset.id); });
        var up = function (e) { stop(e); HUD.pressed = null; }; el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
        ["mousedown", "mouseup", "click", "touchstart", "touchend", "touchmove", "contextmenu"].forEach(function (ev) { el.addEventListener(ev, stop, { passive: false }); }); }
    window.addEventListener("keydown", function (e) {
        if (e.keyCode !== campKey() || e.repeat) return; var r = rt(); if (!inMap(r) || !V.near) return;
        var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
        campToggle(); e.stopImmediatePropagation(); e.preventDefault();
    }, true);
    function buildHUD() {
        if (HUD.root || !document.body) return;
        var root = HUD.root = document.createElement("div"); root.id = "mdzRVUI"; root.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:9001;display:none;";
        var cv = HUD.cv = document.createElement("canvas"); cv.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
        root.appendChild(cv); document.body.appendChild(root);
        var b = HUD.btn = document.createElement("div"); b.className = "mdzRVHit"; b.dataset.id = "rvcamp";
        b.style.cssText = "position:absolute;display:none;pointer-events:auto;touch-action:none;background-size:100% 100%;background-repeat:no-repeat;image-rendering:pixelated;cursor:pointer;";
        var k = b.__key = document.createElement("div"); k.textContent = "K";
        k.style.cssText = "position:absolute;right:-2px;bottom:-2px;min-width:12px;height:12px;padding:0 2px;border-radius:3px;background:#2b2520;color:#e8dcc4;font:bold 9px/12px monospace;text-align:center;pointer-events:none;";
        b.appendChild(k); root.appendChild(b); b.__b = { dis: false }; hookHit(b);
        (function loop() { try { drawHUD(); } catch (e) { V.err = String(e && e.stack || e); } requestAnimationFrame(loop); })();
    }
    var iv = setInterval(function () { if (install()) { clearInterval(iv); if (document.body) buildHUD(); else window.addEventListener("load", buildHUD); } }, 500);
    V.rvs = function () { return RVS; }; V.hud = HUD; V.geo = GEO; V.stateOf = stateOf; V.puffList = function () { return PUFFS; };
})();
