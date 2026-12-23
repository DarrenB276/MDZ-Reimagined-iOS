// mdz_yk.js - round 78 F9 (2026-12-21): the Yellow King (character 22, patch 97zzz-r78yk) - his unlock and his quirks.
//   The user: "How to unlock: unlock every character / find the yellow king helmet / kill 50 survivors in one run / finish the game on nightmare
//   ... Special Quirk: reputation +100, start with 3 rebel buddies (2 VSS and 1 SVD), can befriend bandits, rebels and survivor buddies,
//   reputation never goes down unless you trade with survivors but can be increased again."
//   UNLOCK  $char_unlock_22 = 1 once all four are met (kept on this device: localStorage "mdz_yk_r78" {helmet, kills50, nightmare}):
//     helmet     the Yellow King Helmet worn once (helmet number 63 on t181 v7)
//     kills50    50 people killed in one run ($Stats_Bandits_killed: the game counts every human bot a survivor kills there)
//     nightmare  the game has no ending: 30 days survived ($Day_survived) on Nightmare ($diff_yh = 1, the 2.4.x hardest rules)
//     + every other character unlocked ($char_unlock_4 .. 21, the game's own; 21 = Bob is "unlock all")
//   OR the main menu logo's unlock-all (tapped 5 times: $perk_jiesuo = 5) - st.logo, kept
//   QUIRKS while $Player_skin_type = 22 on the map:
//     reputation  $karma_points never falls, except while a trade is open ($lite_shop: the survivors' shop) - it can rise as always
//     buddies     once a run ($yk_buddies, saved with the run): three rebel companions at his side - net/mdznet / data.js "Spawn_NPC"
//                 kind 2001 (the next free companion slot), recruited at once, then each handed a gun the "Give weapon" way
//                 (comp_give / friend_give: 2 VSS, 1 SVD) - see YK.buddies()
//     bandits     $player_bandit = 1 (patch: set at his start, as Bob's) - bandits and rebels leave him be
//                 (12-23, patch 97zzz-r79ykb) and, as Bob's body, his body t2112 is no bandit target (out of the family t1040): bandits no longer
//                 aim harmless rounds at him; on Nightmare ($player_bandit 0) Bob's invisible t1408 marker makes him a target again
//   Toolkit / tests: MDZYK.state(), MDZYK.unlock(true) (all four met), MDZYK.reset()
(function () {
    "use strict";
    if (window.MDZYK) return;
    var KEY = "mdz_yk_r78", CH = 22, HELM = 63;
    var Y = window.MDZYK = { version: 1, err: null, st: null, lastK: null, kept: 0, buddiesMade: 0, log: [] };
    function rt() { try { return typeof cr_getC2Runtime === "function" ? cr_getC2Runtime() : null; } catch (e) { return null; } }
    var GC = { r: null, n: 0, m: {} };
    function gv(r, n) { if (GC.r !== r || GC.n !== r.tD.length) { GC.r = r; GC.n = r.tD.length; GC.m = {}; } var v = GC.m[n]; if (!v) { v = r.tD.find(function (q) { return q && q.name === n; }); if (v) GC.m[n] = v; } return v || null; }
    function num(r, n) { var v = gv(r, n); return v ? Number(v.data) || 0 : 0; }
    function set(r, n, x) { var v = gv(r, n); if (v) v.data = x; }
    function load() { if (Y.st) return Y.st; var o = null; try { o = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { } Y.st = o && typeof o === "object" ? o : { helmet: 0, kills50: 0, nightmare: 0 }; return Y.st; }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(Y.st)); } catch (e) { } }
    function note(s) { Y.log.push(s); if (Y.log.length > 40) Y.log.shift(); }
    function client() { var n = window.MDZNet && window.MDZNet.inst; return !!(n && n.connected && n.role !== "host"); }
    Y.state = function () { var r = rt(), st = load(), others = 0; if (r) for (var k = 4; k <= 21; k++) if (num(r, "char_unlock_" + k) === 1) others++; return { helmet: st.helmet, kills50: st.kills50, nightmare: st.nightmare, logo: st.logo || 0, others: others, unlocked: r ? num(r, "char_unlock_" + CH) : -1 }; };
    Y.unlock = function (on) { var st = load(); st.helmet = st.kills50 = st.nightmare = on ? 1 : 0; save(); tick(true); return Y.state(); };
    Y.reset = function () { Y.st = { helmet: 0, kills50: 0, nightmare: 0, logo: 0 }; save(); tick(true); return Y.state(); };
    function unlockTick(r) {
        var st = load(), all = true; for (var k = 4; k <= 21; k++) if (num(r, "char_unlock_" + k) !== 1) { all = false; break; }
        // (the "unlock all" rule of the game makes 21 itself from 4..20 - a device that has all of 4..20 has 21 too)
        // (12-22, the user: "Yellow King unlockable by the main menu logo tap unlock all") the logo's secret: the game counts the taps in $perk_jiesuo
        // and unlocks everything at 5 (sid 6419662253885998, Menu_Events) - seen once, kept on this device (st.logo) like the game keeps its own unlocks
        if (!st.logo && num(r, "perk_jiesuo") >= 5) { st.logo = 1; save(); note("the logo's unlock-all"); }
        set(r, "char_unlock_" + CH, st.logo || (all && st.helmet && st.kills50 && st.nightmare) ? 1 : 0);
    }
    function mapTick(r) {
        var st = load(), p = r.S[181] && r.S[181].q[0], ch = false;
        if (!p) return;
        if (!st.helmet && Number(p.cc[7]) === HELM) { st.helmet = 1; ch = true; note("the helmet worn"); }
        if (!st.kills50 && num(r, "Stats_Bandits_killed") >= 50) { st.kills50 = 1; ch = true; note("50 killed"); }
        if (!st.nightmare && num(r, "diff_yh") === 1 && num(r, "Day_survived") >= 30) { st.nightmare = 1; ch = true; note("30 days on Nightmare"); }
        if (ch) save();
        if (num(r, "Player_skin_type") !== CH) { Y.lastK = null; return; }
        // reputation: never down (the shop open: trades may take it down)
        var k = num(r, "karma_points"); if (Y.lastK !== null && k < Y.lastK && !num(r, "lite_shop")) { set(r, "karma_points", Y.lastK); Y.kept++; k = Y.lastK; } Y.lastK = k;
        if (!client() && !num(r, "yk_buddies") && Y.buddies) { var made = Y.buddies(r, p); if (made) { set(r, "yk_buddies", 1); set(r, "comp_auto_join", 0); } }   /* (12-23 r79bobbuddy: the auto-join flag off once his buddies are done) */
    }
    // ---- the 3 rebel buddies: the game's own companion slots (patch 97d), one after another (the game makes one wild veteran
    //      at a time): Spawn_friend_bot[_c<k>] at a bot point, what it made moved beside the King, recruited the game's way
    //      (within 200 px, his +100 karma), then given its gun: Spawn_drop of the item at his feet -> comp_give(slot, uid, mode,
    //      magazine, range) - the "Give weapon" path, so the gun is kept per slot and made again on the next island
    //      (VSS 185 = fire mode 23, 20 rounds; SVD 168 = 4, 10; ranges 320 - WEAPONS in tools/patch/97d-companions.cjs)
    var FNS = ["Spawn_friend_bot", "Spawn_friend_bot_c2", "Spawn_friend_bot_c3", "Spawn_friend_bot_c4", "Spawn_friend_bot_c5"],
        CTRL = [529, 1548, 1554, 1560, 1566], GUNS = [[185, 23, 20], [185, 23, 20], [168, 4, 10]];
    var B = Y.bud = { step: 0, slot: 0, ctrl: null, t: 0, tries: 0, given: [] };
    function insts(r, t) { var T = r.S[t]; return T ? T.q.filter(function (i) { return i && !i.__mdzRemoteVisual; }) : []; }
    function gvSet(r, n, x) { var v = gv(r, n); if (v) v.data = x; }
    function moveMade(r, made, ctrl, x, y) { var dx = x - ctrl.x, dy = y - ctrl.y; made.forEach(function (i) { i.x += dx; i.y += dy; if (i.P) i.P(); }); }
    Y.buddies = function (r, p) {
        var now = Date.now();
        // (round 79 last list 12-23, the user: "yellow king doesnt have the 3 companions upon starting the game") the map's first seconds still hold the
        // last run's $Day_survived (the new run's start rules reset it after the King's start set $yk_buddies 0): read as "a run under way", no buddy
        // was made and $yk_buddies went 1 - so the day is only read once the map has run 6 s (probe tools/test/round78-probes/r78yk.cjs)
        if (B.step === 0 && now - (Y.mapAt || 0) < 6000) return false;
        if (num(r, "Day_survived") > 1 && B.step === 0) { Y.budWhy = "day " + num(r, "Day_survived"); return true; }   // a run already under way: no buddies now
        if (now - B.t < 800) return false; B.t = now;
        if (B.given.length >= 3 || B.tries > 40) { Y.buddiesMade = B.given.length; return true; }
        if (B.step === 0) {                                                          // the next free slot gets a veteran beside him
            // (round 79 last list 12-23) a slot is taken only by a companion in the map (recruited, or a visible wild one): every slot's type also keeps a
            // hidden, never recruited controller parked above the map (y < 0: x 4000+ drifting, with t1036 / t1318 pieces on it) - read as "taken", all 5
            // slots looked full and the King got no buddy (probe tools/test/round79-probes/r79wildvet.cjs / r79compslots.cjs)
            var inUse = function (n) { return insts(r, CTRL[n]).some(function (i) { return i.x > 0 && i.y > 0 && (Number(i.cc[18]) || i.visible); }); };
            var recruited = function (n) { return insts(r, CTRL[n]).some(function (i) { return i.x > 0 && i.y > 0 && Number(i.cc[18]); }); };
            var k = -1; for (var n = 0; n < 5; n++) { if (!recruited(n)) { k = n; break; } }
            if (k < 0) { Y.buddiesMade = B.given.length; Y.budWhy = "no free slot (" + B.given.length + " given)"; return true; }
            for (var j = 0; j < k; j++) if (!recruited(j)) { B.tries++; return false; }
            // a real wild veteran of that slot roaming the map (visible, not recruited - the game's own, its parts follow it by the game's events): set down
            // beside the King and recruited the game's way below, instead of a second one made in the same slot
            var wild = inUse(k) && insts(r, CTRL[k]).filter(function (i) { return i.x > 0 && i.y > 0 && i.visible && !Number(i.cc[18]); })[0];
            // (12-23, patch 97zzz-r79bobbuddy) $comp_auto_join 1: the slot's own join rule (within 200 px) takes the veteran at once - no "Can I come
            // with you?" ask flashing up while this code recruits it (the parked template that hid that rule is gone now: the rule works again)
            set(r, "comp_auto_join", 1);
            if (wild) { var a0 = B.given.length * 2.1 + 0.6; moveMade(r, [wild], wild, p.x + Math.cos(a0) * 70, p.y + Math.sin(a0) * 70); B.tries++; B.slot = k; B.ctrl = wild; B.step = 1; note("buddy slot " + (k + 1) + ": its wild veteran called over"); return false; }
            var before = new Set(); r.S.forEach(function (t) { (t && t.q || []).forEach(function (i) { if (i) before.add(i); }); });
            var keep = ["mp_bot_remote", "mp_bot_x", "mp_bot_y"].map(function (nm) { var v = gv(r, nm); return v ? [v, v.data] : null; }).filter(Boolean);
            try { gvSet(r, "mp_bot_remote", 1); gvSet(r, "mp_bot_x", p.x + 3000); gvSet(r, "mp_bot_y", p.y); c2_callFunction(FNS[k], []); }
            catch (e) { Y.err = "spawn: " + e; } finally { keep.forEach(function (q) { q[0].data = q[1]; }); }
            var made = []; r.S.forEach(function (t) { (t && t.q || []).forEach(function (i) { if (i && !before.has(i) && !i.__mdzRemoteVisual && made.indexOf(i) < 0) made.push(i); }); });
            var ctrl = insts(r, CTRL[k]).filter(function (i) { return !before.has(i); })[0];
            B.tries++;
            if (!ctrl) return false;
            var a = B.given.length * 2.1 + 0.6; moveMade(r, made, ctrl, p.x + Math.cos(a) * 70, p.y + Math.sin(a) * 70);
            B.slot = k; B.ctrl = ctrl; B.step = 1; note("buddy slot " + (k + 1) + " made"); return false;
        }
        if (B.step === 1) {                                                          // recruited? then his gun at the King's feet
            // (round 79 last list 12-23) the game sets a new veteran down at its own bot point a moment after the spawn (probe r78yk: 2485 px away, never
            // recruited): until it is recruited it is called back beside him each step - the recruit rule (Bot_Behavior3) wants it within 200 px
            if (B.ctrl && !Number(B.ctrl.cc[18]) && Math.hypot(B.ctrl.x - p.x, B.ctrl.y - p.y) > 150) { var a1 = B.given.length * 2.1 + 0.6; B.ctrl.x = p.x + Math.cos(a1) * 70; B.ctrl.y = p.y + Math.sin(a1) * 70; if (B.ctrl.P) B.ctrl.P(); Y.calledBack = (Y.calledBack || 0) + 1; }   /* called back beside him */
            // ... and recruited by the companion system's own join (patch 97d MDZ_round34 comp_join(slot, uid): what its menu's Recruit does) - the old
            // proximity rule (Bot_Behavior3) only takes a veteran while $friend_yes = 1, which this build sets only once somebody is recruited
            if (B.ctrl && !Number(B.ctrl.cc[18]) && Math.hypot(B.ctrl.x - p.x, B.ctrl.y - p.y) < 200 && now - (B.joinAt || 0) > 1600) { B.joinAt = now; try { c2_callFunction("comp_join", [B.slot + 1, B.ctrl.uid]); } catch (e) { Y.err = "join: " + e; } Y.joins = (Y.joins || 0) + 1; }
            if (!B.ctrl || !Number(B.ctrl.cc[18])) { if (++B.tries > 40) return true; return false; }
            var gun = GUNS[B.given.length], bf = new Set(insts(r, 1030));
            try { c2_callFunction("Spawn_drop", [gun[0], p.x, p.y + 12, 100, gun[2]]); } catch (e) { Y.err = "gun: " + e; }
            var it = insts(r, 1030).filter(function (i) { return !bf.has(i) && Number(i.cc[16]) === gun[0]; })[0];
            if (!it) { B.tries++; return false; }
            var old = Number(B.ctrl.cc[13]);
            try { c2_callFunction("comp_give", [B.slot + 1, it.uid, gun[1], gun[2], 320]); } catch (e) { Y.err = "give: " + e; }
            // the veteran's own gun, dropped by the swap: taken away (else three free AK-74s lie at his feet) - r.$e = DestroyInstance (2.3.3)
            var oi = old > 0 && old !== it.uid && r.tj(old), F30 = r.S[1030];
            // (12-22) only an equipment item (family t1030) - a uid read back may name anything (an inventory slot card)
            if (oi && !(F30 && F30.fg && F30.fg.indexOf(oi.type) >= 0)) oi = null;
            if (oi && Number(oi.cc[5]) !== B.ctrl.uid) { try { r.$e(oi); } catch (e) { } }
            B.given.push([B.slot + 1, gun[0]]); B.step = 0; B.ctrl = null; note("buddy " + (B.slot + 1) + " took " + gun[0]); return false;
        }
        return false;
    };
    // ---- (12-22) the castle's curtain wall (patch 97zzz-r78castle: t892 frames from castle_wall-sheet0.png, the hot spot = the footprint's centre):
    //      the game's ruins have no collision - each wall piece gets the game's building block t348 (frame 26: solid all over, invisible, v0 = 0:
    //      every machine's own, as the oil rig's walls) over its footprint (west-east pieces 130 x 26, north-south 26 x 150), and each corner tower
    //      t791 near them its base (60 x 30); a block found where one belongs (a loaded save) is taken over; a piece gone (unloaded) takes its block
    var CW = Y.wall = { made: 0, adopted: 0, gone: 0, n: 0, last: 0, B: {} }, CW_FRAME = 26;
    function cwLayer(r) { var L = null; (r.wa.ua || []).forEach(function (l) { if (l.name === "zed_resp") L = l; }); return L; }
    function cwOurs(o) { var fr = o && o.mc, im = fr && fr.N; return !!(im && String(im.src || "").indexOf("castle_wall") >= 0); }
    // (round 79) the user's castle parts (patch 97zzz-r78castle: t892 frames r79_castle*.png, the hot spot 13 px above the art's foot): a block
    // along the foot of the art - its drawn width less 4 px a side, 26 px deep (the grave's brown cross r79_grave_cross has none)
    function cwPart(o) { var fr = o && o.mc, im = fr && fr.N; return !!(im && /r79_castle/.test(String(im.src || ""))); }
    function cwBlock(r, key, R) { var T = r.S[348], L = cwLayer(r), w = R[2] - R[0], h = R[3] - R[1], b = CW.B[key];
        if (b && b.o && r.tj(b.uid) === b.o) return b; b = null;
        for (var i = 0; i < T.q.length && !b; i++) { var c = T.q[i]; if (c.__ykWall || Math.abs(c.width - w) > 0.5 || Math.abs(c.height - h) > 0.5) continue; try { c.la(); } catch (e) { } var k = c.ka; if (k && Math.abs(k.left - R[0]) < 0.6 && Math.abs(k.top - R[1]) < 0.6) { b = { o: c, uid: c.uid }; CW.adopted++; } }
        if (!b) { if (!L) return null; var o; try { o = r.Yn(T, L, R[0], R[1]); } catch (e) { Y.err = "wall block: " + e; return null; } if (!o) return null;
            try { MDZ_SPRITE_ACTS().QB.call(o, CW_FRAME); } catch (e) { } o.width = w; o.height = h; var fr = o.mc, hx = fr && isFinite(fr.Mc) ? fr.Mc : 0, hy = fr && isFinite(fr.Nc) ? fr.Nc : 0; o.x = R[0] + w * hx; o.y = R[1] + h * hy; CW.made++; b = { o: o, uid: o.uid }; }
        b.o.visible = false; b.o.__ykWall = 1; b.o.P && b.o.P(); CW.B[key] = b; return b; }
    function castleWalls(r) { var now = Date.now(); if (now - CW.last < 400) return; CW.last = now; var T = r.S[892], TT = r.S[791]; if (!T || !r.S[348]) return;
        var want = {}, walls = [];
        T.q.forEach(function (o) { if (cwPart(o)) { try { o.la(); } catch (e) { } var kb = o.ka; if (kb && isFinite(kb.left)) { walls.push(o); want["p" + o.uid] = [kb.left + 4, o.y - 13, kb.right - 4, o.y + 13]; } return; }
            if (!cwOurs(o)) return; var h = o.width > o.height, fw = h ? 130 : 26, fh = h ? 26 : 150; walls.push(o); want["w" + o.uid] = [o.x - fw / 2, o.y - fh / 2, o.x + fw / 2, o.y + fh / 2]; });
        if (walls.length) ((TT && TT.q) || []).forEach(function (t) { for (var i = 0; i < walls.length; i++) if (Math.abs(walls[i].x - t.x) < 760 && Math.abs(walls[i].y - t.y) < 760) { want["t" + t.uid] = [t.x - 30, t.y - 11, t.x + 30, t.y + 19]; return; } });
        for (var k in want) cwBlock(r, k, want[k]);
        for (var k2 in CW.B) if (!want[k2]) { var b = CW.B[k2]; if (b.o && r.tj(b.uid) === b.o) { try { r.$e(b.o); } catch (e) { } CW.gone++; } delete CW.B[k2]; }
        CW.n = Object.keys(CW.B).length; if (walls.length) castleTrees(r, T, TT, now); }
    // (round 79, the user: "the castle ruins somewhat is layered under the trees. also make sure no coupled trees gets in the castle compound/buildings")
    // the map's own trees (the forest cells': coupled trees tree_block, pines, leafy trees) grow where the castle stands; the walls / ruins are drawn
    // on Buildings_base, the trees on Trees above them. Every tree whose picture touches the compound (the curtain wall's pieces, the towers and the
    // castle - one box round them) or one of the user's ruin pieces (its own box) goes; the layout's own trees stand outside, clear of both
    var CT = Y.trees = { gone: 0, last: 0, box: null };
    function castleTrees(r, T, TT, now) { if (now - CT.last < 1200) return; CT.last = now; var L = null; (r.wa.ua || []).forEach(function (l) { if (l.name === "Trees") L = l; }); if (!L || !L.q) return;
        var bx = null, add = function (k) { if (!k || !isFinite(k.left)) return; if (!bx) bx = [k.left, k.top, k.right, k.bottom]; else { bx[0] = Math.min(bx[0], k.left); bx[1] = Math.min(bx[1], k.top); bx[2] = Math.max(bx[2], k.right); bx[3] = Math.max(bx[3], k.bottom); } };
        var parts = [], ours = []; T.q.forEach(function (o) { var p = cwPart(o); if (!p && !cwOurs(o)) return; try { o.la(); } catch (e) { } if (!o.ka) return; if (p) parts.push([o.ka.left - 6, o.ka.top - 6, o.ka.right + 6, o.ka.bottom + 6]); else { ours.push(o); add(o.ka); } });
        if (!bx) return; var near = function (t) { return ours.some(function (w) { return Math.abs(w.x - t.x) < 760 && Math.abs(w.y - t.y) < 760; }); };
        ((TT && TT.q) || []).concat((r.S[788] && r.S[788].q) || [], (r.S[789] && r.S[789].q) || []).forEach(function (t) { if (!near(t)) return; try { t.la(); } catch (e) { } add(t.ka); });
        var R = [[bx[0] - 8, bx[1] - 8, bx[2] + 8, bx[3] + 8]].concat(parts); CT.box = R[0].map(Math.round);
        L.q.slice().forEach(function (o) { var im = o && o.mc && o.mc.N; if (!im || !/tree/.test(String(im.src || ""))) return; try { o.la(); } catch (e) { } var k = o.ka; if (!k) return;
            for (var i = 0; i < R.length; i++) { var q = R[i]; if (k.right > q[0] && k.left < q[2] && k.bottom > q[1] && k.top < q[3]) { treeGo(r, o); return; } } }); }
    // its trunk's block goes with it (the game's: t184 v1 / t210 v1 -> t345 / t348, t576 / t577 v2 -> t345)
    function treeGo(r, o) { [1, 2].forEach(function (i) { var u = Number(o.cc && o.cc[i]), c = u > 0 ? r.tj(u) : null; if (c && (c.type === r.S[345] || c.type === r.S[348]) && Math.abs(c.x - o.x) < 160 && Math.abs(c.y - o.y) < 160) { try { r.$e(c); CT.blocks = (CT.blocks || 0) + 1; } catch (e) { } } });
        try { r.$e(o); CT.gone++; } catch (e) { } }
    // (12-23, the user on a probe picture of the King's buddies: "weird, some of them arent wearing anything at all") the game's fitting functions
    // friend_kz / friend_yf / friend_bb / friend_bx / friend_tk (and _c2.._c5) run after a Wait with nothing picked: "t529" there is the type's FIRST
    // instance - the slot's hidden controller parked above the map (patch 97d) - so the piece is pinned to (Pin2.Pin(t529)) and owned by (t1030.v5 =
    // t529.UID) that parked one, 4000-16000 px away, while v16 / v17 / v11 / v12 / v26 of the new companion name it (probe r79ykgear: pants t83 /
    // coat t77 pinned to uid 259 at 4761 px). Only the bare base body walked with him. Every second, for every recruited companion slot (an old
    // save's too): each worn piece it names that is not pinned on it is given to it - v5 = its uid, set on it, Pin2 re-pinned with no offset
    // (Pin: .Gb pinned-to (a setter in this runtime), .vp its uid, .mg distance, .pm angle, .Vj / .cq start angles - the 2.3.3 addendum).
    var DRESS = [16, 17, 11, 12, 26];
    function dressFix(r) { var n = 0, F30 = r.S[1030], seen = {}; if (!F30 || !F30.fg) return 0;
        CTRL.forEach(function (t) { insts(r, t).forEach(function (c) { if (!Number(c.cc[18]) || !(c.x > 0 && c.y > 0)) return;
            DRESS.forEach(function (k) { var u = Number(c.cc[k]), o = u > 0 ? r.tj(u) : null; if (!o || o === c || seen[o.uid] || F30.fg.indexOf(o.type) < 0) return; seen[o.uid] = 1;
                if (!(o.C && /^s_/i.test(o.C.name || ""))) return; var v5 = o.type.ro && o.type.ro[F30.Vf] !== undefined ? o.type.ro[F30.Vf] + 5 : 5;   /* (12-23 r79dress b) the family var t1030.v5, not cc[5] */
                var pins = (o.da || []).filter(function (b) { return b && /^Pin/.test(String(b.type && b.type.name || "")); }); if (!pins.length) return;
                var on = pins.some(function (b) { return b.Gb === c; }) && Number(o.cc[v5]) === c.uid && Math.abs(o.x - c.x) < 24 && Math.abs(o.y - c.y) < 24; if (on) return;
                o.cc[v5] = c.uid; o.x = c.x; o.y = c.y; if (o.P) o.P();
                pins.forEach(function (b) { b.Gb = c; b.vp = c.uid; b.mg = 0; b.pm = 0; b.Vj = 0; b.cq = 0; b.xd = 0; }); n++; }); }); });
        if (n) { Y.dressed = (Y.dressed || 0) + n; note("companion clothes put back on: " + n); } return n; }
    function tick(force) { var r = rt(); if (!r || !r.wa) return; try { unlockTick(r); if (r.wa.name === "Map") { if (!Y.inMap) { Y.inMap = true; Y.mapAt = Date.now(); } mapTick(r); castleWalls(r); try { dressFix(r); } catch (e) { Y.dressErr = String(e).slice(0, 200); } } else Y.inMap = false; } catch (e) { Y.err = String(e && e.stack || e).slice(0, 300); } }
    setInterval(tick, 1000);
})();
