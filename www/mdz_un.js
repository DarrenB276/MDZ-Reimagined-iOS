// mdz_un.js - the UN squad (round 73, 3.0.0 mp28b_oilrig, 2026-12-16).
//   The user: "a new roaming grouped mercenary called UN npc bots using m4a1 with acog, they spawn in 3, and 1 is using m4a1 with 100rd mag and
//   holographic sight and foregrip as their leader wearing a blue beret"; "these offer 1-2x MRE, and Cigarettes, aswell as ammo, each acceptance
//   of offering from them gives +10 karma ... they automatically attack the player upon encounter"; "the bots roam around roads moving each
//   location. they can be clashed with npc survivor shooter, npc survivor melee, and bandits. and has its own icon, a star similar to NPC camp
//   except its blue. they throw smoke bombs towards hostile enemies or player, and throws grenades on zombies"
// Docs: docs/native-mp/UN-SQUAD.md. The type, clothes, burst, marker, map star: tools/patch/97zzz-un.cjs. Words: tools/un/build-un.cjs.
//   A BOT     t2075 (twin of the camp's t556): v4 / v36 life, v9 rounds, v22 who hit it (-1 nobody, 0 this machine's survivor, else the uid of a
//             remote survivor's shadow t1466), v23 0 leader 1 / 2 soldiers, v24 its squad's number, v28 shooting, v29 hostile to the survivor
//             here, v30 / v31 where it shoots, v37 shown on the map, v40 the star over it
//   MISSION   (the user, 2026-12-16: "maybe add some quest? where the player can take part with them until the mission is complete. for example. extracting a
//             missing UN soldier in a location. they need your help to clear out the area and they will reward you loot such as food, water, medical
//             supplies bundles, ammo") after the supplies the leader asks for help; the missing soldier = a fourth bot, v23 3 (v9 0 nobody came yet,
//             1 the infected are there, 2 freed), taken up again after a load by that. Stages: go, clear, free, out, then the bundle
//   GUNS      (round 74) un_dress [uid, rank, gun]: 1 M4A1, 2 AKM, 3 QBZ-95, 4 QBZ-191, 5 M16A2, 6 FAMAS; the leader 7 M4A1 100, 8 SCAR-H, 9 AUG, 10 FAL; v14 = its burst (MAGS: rounds)
//   JOBS      (round 74, the user: "add additional missions ... can be stacked missions") up to three at once beside the rescue: clear, bandits, supply, hold, bell. U.jobs; listed in the
//             map book's tab Missions (97zzz-r74ui), kept with the save in $un_state. The plate top left: « folds it to a button that opens that tab
//   KINDS     (12-23 Q51) MK / U.kinds: 29 UN kinds (u: 1) and 25 survivor camp kinds (c: 1) on seven rules - clear, bandits, supply, hold, bell, hunt
//             (kill anywhere), give (lay items at a drop point). (Q50) a camp's mission rewards the camp's goods and says "The survivors will remember this"
//   ANGER     (round 74) shot at / a bad name: every squad hostile until 3 bandits are killed or the karma went up 120 since ($un_state, per survivor on the host)
//   WHO THINKS single player / the host. The clients show the copies, talk and offers come as messages (tag "un")
//   SAVING    the bots are the game's instances: a loaded squad is taken up again by v24 / v23
(function () {
    "use strict";
    var TYPE = "t2075", ICONS = { mre: ["images/gui_slot-sheet1.png", 129, 65], cig: ["images/gui_slot-sheet1.png", 225, 193], ammo: ["images/gui_slot-sheet0.png", 65, 33], quest: ["images/un_star-sheet0.png", -1, -1], camp: ["images/minimap_hint-sheet0.png", 1, 15, 64, 64] };   // (camp: the NPC camp's yellow map star, t797 frame 4 - x, y in the sheet, the sheet's size)
    var U = window.MDZUN = { version: 1, err: null, squads: {}, log: [], made: 0, said: 0, offers: 0, smokes: 0, nades: 0, kills: 0, offer: null, peerK: {}, peerB: {}, peerBob: {}, peerZ: {}, unK: {}, jobs: [], anger: {}, pardon: {}, view: null, marks: {} };
    var CFG = U.cfg = {
        minLevel: 1,                 // the first island has none ($CurrentLevel 0)
        first: [180, 420], again: [1100, 1900], maxSquads: 1, spawnChance: 0.6,   // seconds until the first / the next squad; (12-23 Q49, the user: "lessen the chance of UN Troops and UN convoy spawning") was 70-200 / 600-1100 s and every timer: now ~1 squad in 40 min, not 14
        spawnMin: 1300, spawnMax: 4200,                          // how far from every survivor
        walk: 72, run: 105, sight: 430, soldier: 340, leader: 390, // px, px/s
        hate: -10,                   // shown karma at or under this: they shoot on sight (the game's own bots: under 0)
        talk: 170, offerR: 125, offerGap: 9, offerMax: 3, offerRest: 900, karma: 10, hitKarma: -20,
        stray: 5, smokeGap: 26, nadeGap: 13, fragGap: 17, reload: 2600, forget: 9000, halt: [9, 20], mapStar: true,
        convoy: { chance: 0.2, lab: 0.5, gap: 230, speed: 125, range: 470, own: 320, burst: 6, rest: 1500, lane: 46 },   // (round 78 F3) the convoy: one timer squad in three, its researcher's chance, the Humvee's place behind the leader (px of the trail), px/s, the turret's reach / its own sight, rounds a burst, ms between bursts, px a friend keeps it from firing
        lab: { chance: 0.25, flame: 150, pistol: 300, cool: 6500, minLevel: 1 },   // (round 78 F4) the armed lab researcher: one squad in four, its reach with the flamethrower / the Glock, the Glock's time
        quest: { wait: 8, rest: 1500, time: 1500, steps: 4, infected: 18, wave: 9, more: 8, near: 560, karma: 30, hp: 420, walk: 92 }   // wait / rest / time in s
        , job: { max: 3, gap: 18, min: 1100, maxD: 5600, clear: 24, bandits: 4, supply: 16, hold: 110, holdR: 430, wave: 7, karma: 25 }, trust: { bandits: 3, karma: 120 }
    };
    var MAGS = { 49: 24, 50: 17, 6: 30, 40: 30, 41: 25, 42: 30, 43: 30, 44: 20, 45: 30, 46: 20 }, GUNS = [1, 2, 3, 4, 5, 6], LEADS = [7, 8, 9, 10];
    function mag(b, lead) { var m = Number(b.cc[14]); return m === 6 && lead ? 99 : MAGS[m] || 30; }
    // the fifteen lines (texts: tools/un/build-un.cjs)
    var LINES = U.lines = ["UN patrol. Stay calm, we are not here to fight you.", "Good to see a living face. Keep your weapon down and we will get along.", "The roads are not safe. Travel by daylight if you can.",
        "Radio is dead again. We keep moving.", "Check the next town, then back on the road.", "You look hungry. Take these rations.", "Smoke? It helps the nerves.", "We can spare some rounds. Make them count.",
        "Good. Stay alive out there.", "Suit yourself. The offer was honest.", "We know what you have done. Open fire!", "Contact! We are under attack!", "Infected ahead! Grenade out!", "Smoke out! Move, move!", "Man down! Man down!",
        // the mission
        "One of our soldiers is missing. Will you help us bring them back?", "Stay with us. We know where to look.", "This is the place. Clear the area!", "Area clear. Get to our soldier.",
        "I thought nobody would come. Thank you.", "Now out of here. Follow the smoke.", "You brought our soldier home. Take these supplies.", "We lost our soldier. The mission is over.",
        // (round 74) the other missions, the grenade at men, the helicopter, the trust
        "A place near here is overrun. Can you clear it?", "A bandit group is camped near here. Can you deal with them?", "We lost a supply crate out there. Find it and it is yours.", "We need someone to hold a position. Are you in?", "A bandit helicopter hunts on these roads. Bring it down.",
        "Good. We marked it in your map book.", "Frag out! Heads down!", "Helicopter! Shoot it down!", "You made it right. We trust you again."];
    // (12-23 Q51) the new mission kinds' asks: kept apart (tools/un/build-un.cjs counts U.lines: 32), said as lines 100+ (lineOf); words: tools/round79/words-r79m.cjs
    var LINES2 = U.jobLines = ["The infected are everywhere. Thin them out for us.", "Bandits keep hitting our patrols. Hunt some down.", "We are short on supplies. Can you drop some off?", "We need eyes on a town ahead. Can you scout it?"];
    function lineOf(i) { return i >= 100 ? LINES2[i - 100] : LINES[i]; }
    var L_GREET = [0, 1, 2], L_IDLE = [3, 4, 2], L_OFFER = { mre: 5, cig: 6, ammo: 7 }, L_OK = 8, L_NO = 9, L_HATE = 10, L_HIT = 11, L_NADE = 12, L_SMOKE = 13, L_DOWN = 14, L_Q = { ask: 15, go: 16, area: 17, clear: 18, free: 19, out: 20, done: 21, fail: 22 }, L_JOB = { clear: 23, bandits: 24, supply: 25, hold: 26, bell: 27 }, L_TOOK = 28, L_FRAG = 29, L_AIR = 30, L_TRUST = 31;
    var ZED = [256, 279, 400, 715, 719, 720, 850, 935], WOLF = [475], MEN = [829, 252, 547], SOLID_FAR = 1500;
    var ROAD = { 12: "EW", 13: "NS", 14: "NESW", 30: "EW", 50: "EW", 31: "NS", 51: "NS", 109: "NS" }, WILD = { 1: 1, 2: 1, 8: 1, 10: 1, 52: 1 }, STEP = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, OPP = { N: "S", S: "N", E: "W", W: "E" };

    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }   // (round 77) kept: the anti-cheat's guard getters cost a stack each call
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    function gvar(r, n) { return r.tD ? r.tD.find(function (q) { return q && q.name === n; }) : null; }
    var GC = { r: null, n: 0, m: {} };
    function gv(r, n) { if (GC.r !== r || GC.n !== r.tD.length) { GC.r = r; GC.n = r.tD.length; GC.m = {}; } var v = GC.m[n]; if (!v) { v = gvar(r, n); if (v) GC.m[n] = v; } return v; }
    function num(r, n) { var v = gv(r, n); return v ? Number(v.data) || 0 : 0; }
    function call(n, a) { try { return window.c2_callFunction(n, a || []); } catch (e) { U.err = n + ": " + e; } }
    function tr(s) { var r = rt(), g = r && gv(r, "Language"); return typeof mdzTr === "function" ? mdzTr(String(g && g.data || "EN").toUpperCase(), s) : s; }
    function plug() { return window.MDZNet && window.MDZNet.inst || null; }
    function net() { var n = plug(); return n && n.connected ? n : null; }
    function role() { var n = net(); return n ? (n.role === "host" ? "host" : "client") : "off"; }
    function send(s, to) { try { net().sendMsg(to || "host", "un", s); } catch (e) { U.err = "send: " + e; } }
    function local(o) { return o && !o.__mdzRemoteVisual && !o.__mdzHurtbox; }
    function me(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (local(q[i])) return q[i]; return null; }
    function type(r) { if (U.T && U.Tr === r) return U.T; U.Tr = r; U.T = r.S.find(function (t) { return t && t.name === TYPE; }) || null; return U.T; }
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    function span(a) { return (a[0] + Math.random() * (a[1] - a[0])) * 1000; }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    function note(s) { U.log.push(s); if (U.log.length > 80) U.log.shift(); }
    U.shown = function () { var r = rt(); return r ? num(r, "karma_points") + 11 : 0; };   // (the game keeps karma 11 lower than it shows it)
    // (12-23 r79ykun, the user: "UN troops dont even treat Yellow king character as bandit, while Bob the bandit gets shot by the UN troops ... make sure
    // yellow king character is also treated by UN troops as bandit just like Bob") the karma the UN judge a survivor by (badName / the anger's trust count;
    // the clients tell it in "k|"). The two bandit characters differ in one value only: on Normal ($diff_yh 0) Bob's start rule (Start events 839894172115078,
    // MP host world 1607024071340916) gives Karma -100, the King's copy (4198795231977783 / its MP twin) Karma +100 - and net/mdz_yk.js never lets his karma
    // fall. So where the UN turn on Bob for his name (his $player_bandit 0: Nightmare, or an MP rejoin - the survivor record carries karma_points and
    // Player_skin_type but not player_bandit) they never turned on the King. The King (Player_skin_type 22) is read from Bob's start: his karma - 200
    // (YK_REP) on Normal; on Nightmare neither start rule runs. Everybody else: the shown karma as before
    var YK_REP = -200;
    function repute(r) { var k = U.shown(); return num(r, "Player_skin_type") === 22 && num(r, "diff_yh") === 0 ? Math.max(-100, k + YK_REP) : k; }   /* (12-23 b) the game's karma floor (-100 shown), where Bob sits */
    U.repute = function () { var r = rt(); return r ? repute(r) : 0; };

    // ---- the survivors: this machine's ("me") and, on the host, the others (their place; their karma as they told it)
    function people(r) {
        var out = [], p = me(r), n = net(); if (p && num(r, "mp_dead") !== 1) out.push({ id: "me", x: p.x, y: p.y, k: repute(r), b: num(r, BK), o: p, bob: num(r, "player_bandit") === 1, kb: num(r, BK), kz: num(r, ZK) });
        // (12-23 Q51) kb / kz: the bandits / infected this survivor killed (a hunt mission's count; undefined = not told yet)
        if (n && n.role === "host") for (var id in n.peerPos || {}) { var q = n.peerPos[id]; if (q && isFinite(q.x) && !q.dead && !q.h) out.push({ id: id, x: q.x, y: q.y, k: U.peerK[id] === undefined ? 0 : U.peerK[id], b: U.peerB[id] || 0, bob: !!(U.peerBob && U.peerBob[id]), kb: U.peerB[id], kz: U.peerZ[id] }); }
        return out;
    }
    // ---- the map's cells (markers t514: v0 its kind, v1 column, v2 row; 1020 px): roads 12 - 14, places with a road through them
    function cells(r) {
        var q = r.S[514] ? r.S[514].q : []; if (U.cellN === q.length && U.cellR === r && U.cellK === num(r, "CurrentLevel")) return U.cell;
        var m = {}; q.forEach(function (o) { m[o.cc[1] + "," + o.cc[2]] = { c: Number(o.cc[1]), r: Number(o.cc[2]), k: Number(o.cc[0]), x: o.x + 30, y: o.y + 30, o: o }; }); U.cell = m; U.cellN = q.length; U.cellR = r; U.cellK = num(r, "CurrentLevel"); return m;
    }
    function ways(C, c) {   // the neighbours a patrol walks to: along the road; a road's end is the place it leads to; out of a place by any road
        var out = [], arms = ROAD[c.k]; Object.keys(STEP).forEach(function (d) {
            var n = C[(c.c + STEP[d][0]) + "," + (c.r + STEP[d][1])]; if (!n) return; var a = ROAD[n.k];
            if (arms) { if (arms.indexOf(d) < 0 || WILD[n.k]) return; if (a && a.indexOf(OPP[d]) < 0) return; out.push([d, n]); }
            else if (a && a.indexOf(OPP[d]) >= 0) out.push([d, n]); });
        return out;
    }
    function cellAt(C, x, y) { var b = null, bd = 1e9; for (var k in C) { var d = Math.hypot(C[k].x - x, C[k].y - y); if (d < bd) { bd = d; b = C[k]; } } return b; }

    // ---- a squad
    function bots(r) { var T = type(r); return T ? T.q.filter(function (b) { return !b.__mdzPuppet && b.cc[4] !== undefined && !(Number(b.cc[23]) >= 10); }) : []; }   // (round 76) the Oil Rig mercenaries (v23 10 - 13, net/mdz_merc.js) share the type
    function squadOf(id) { return U.squads[id] || (U.squads[id] = { id: id, m: {}, state: "walk", cell: null, from: "", leg: null, haltAt: 0, hate: {}, met: {}, smokeAt: 0, nadeAt: 0, sayAt: 0, calm: 0, seen: {}, since: Date.now() }); }
    function recOf(S, b) { return S.m[b.uid] || (S.m[b.uid] = { uid: b.uid, role: Number(b.cc[23]) || 0, reload: 0, tgt: null, seenAt: 0, lx: b.x, ly: b.y, lookAt: 0, nextLook: 0 }); }
    function eyes(b) { if (b.__unEyes === undefined) { b.__unEyes = null; (b.da || []).forEach(function (d) { if (d && d.type && d.type.name === "Eyes" && typeof d.lw === "function") b.__unEyes = d; }); } var e = b.__unEyes; if (e) { e.Vn = 2 * Math.PI; e.gc = CFG.sight + 30; } return e; }
    function sees(b, x, y) { var e = eyes(b); if (!e) return true; try { return !!e.lw(x, y); } catch (q) { return false; } }
    U.call = function (x, y, opt) {   // three of them at a place (the toolkit, the timer)
        var r = rt(); if (!inMap(r) || !type(r) || role() === "client") return null; var id = Math.floor(Date.now() / 100) % 10000000, n = 0, G = GUNS.slice().sort(function () { return Math.random() - 0.5; }), CV = !!(opt && opt.convoy), N = CV ? 6 : 3;
        // (round 78 F3, the user: "UN convoy ... a moving humvee with white camo color. and does shoot when theres hostile or player aggroes the UN troops. same routine as they roam around the road") six of them in two files
        for (var i = 0; i < N; i++) { var ro = i ? 1 + (i + 1) % 2 : 0, u = Number(call("un_spawn", [Math.round(x + (i ? (i % 2 ? -34 : 34) : 0)), Math.round(y + Math.ceil(i / 2) * 30)])), b = u ? r.tj(u) : null; if (!b) { U.err = "un_spawn " + u; continue; }
            b.cc[24] = id; b.cc[22] = -1; call("un_dress", [u, ro, i ? G[i % G.length] : pick(LEADS)]); b.cc[23] = ro; b.cc[40] = 1; b.cc[37] = i === 0 && CFG.mapStar ? 1 : 0; n++; }
        // (round 78 F4, the user: "a UN Armed Lab researcher, wearing a M heavy cbrn suit ... uses a flamethrower, doesnt sprays player or enemies or zombies fully, it cooldowns and pulls out a glock 17 with pistol suppressor")
        // merc_dress kind 8 (patch 97zzz-r78f4): role 4, the flamethrower first (rec.arm 1); fight() swaps it for the Glock (un_arm) when the fuel is out
        if (n && (opt && opt.lab || !(opt && opt.lab === false) && num(r, "CurrentLevel") >= CFG.lab.minLevel && Math.random() < (CV ? CFG.convoy.lab : CFG.lab.chance))) { var lu = Number(call("un_spawn", [Math.round(x), Math.round(y + (CV ? 118 : 58))])), lb = lu ? r.tj(lu) : null;
            if (lb) { lb.cc[24] = id; lb.cc[22] = -1; call("merc_dress", [lu, 8, 0]); lb.cc[23] = 4; lb.cc[40] = 1; lb.cc[37] = 0; n++; U.labs = (U.labs || 0) + 1; } }
        U.made++; note("squad " + id + " (" + n + ") at " + Math.round(x) + "," + Math.round(y)); if (!n) return null; var S = squadOf(id);
        if (CV) { var cu = Number(call("Car_spawn_at", [3, Math.round(x), Math.round(y + 200), 270])); if (cu && r.tj(cu)) { S.convoy = 1; S.car = cu; call("un_car_paint", [cu]); S.trail = [[x, y + 200], [x, y]]; U.convoys = (U.convoys || 0) + 1; note("convoy " + id + ": Humvee " + cu); } else U.err = "convoy car " + cu; }
        return S;
    };
    // near = beside the survivor (the toolkit), else somewhere on a road far from everybody
    U.spawn = function (near, x, y) {
        var r = rt(); if (!inMap(r)) return null; if (x !== undefined) return U.call(x, y); var P = people(r), C = cells(r), L = []; if (!P.length) return null;
        for (var k in C) { var c = C[k]; if (!ROAD[c.k]) continue; var d = Math.min.apply(null, P.map(function (p) { return dist(p, c); })); if (near || d >= CFG.spawnMin && d <= CFG.spawnMax) L.push([d, c]); }
        if (near) { var p = P[0], a = Math.random() * 6.283, I = plug(), bx = p.x + 260, by = p.y; for (var i = 0; i < 12; i++) { var tx = p.x + Math.cos(a + i * 0.52) * 270, ty = p.y + Math.sin(a + i * 0.52) * 220, w = null; try { w = I && I.navPath(p.x, p.y, tx, ty, 0, 120); } catch (e) { } if (w && w.length && Math.hypot(w[w.length - 1].x - tx, w[w.length - 1].y - ty) < 30) { bx = tx; by = ty; break; } } return U.call(bx, by); }
        if (!L.length) return null; var q = pick(L)[1]; return U.call(q.x, q.y, Math.random() < CFG.convoy.chance ? { convoy: 1 } : null);
    };
    function say(S, b, line, force) {
        var t = Date.now(); if (!b || !force && t - S.sayAt < 5500) return; S.sayAt = t; U.said++; speak(b, line, S); if (role() === "host") send("s|" + b.uid + "|" + line, "all");
    }
    // one text at a time per squad; a long line in two
    function speak(b, line, S) {
        var r = rt(), T = r.S[1598], old = S.word && r.tj(S.word), was = {}, s = tr(lineOf(line) || ""), k; if (old && old.type === T) { try { r.$e(old); } catch (e) { } } S.word = 0; (T && T.q || []).forEach(function (o) { was[o.uid] = 1; });
        if (s.length > 34 && s.indexOf(" ") > 0) { k = s.indexOf(" ", Math.floor(s.length / 2) - 3); if (k > 0) s = s.slice(0, k) + "\n" + s.slice(k + 1); } else if (s.length > 16 && s.indexOf(" ") < 0) { k = s.indexOf("。"); if (k > 0 && k < s.length - 2) s = s.slice(0, k + 1) + "\n" + s.slice(k + 1); }
        call("un_say", [b.uid, s]); var w = Number(r.am) - 1, o2 = T ? (T.q.concat(r.Ce || [])).filter(function (o) { return o && o.type === T && !was[o.uid]; }).pop() : null; if (o2 && s.indexOf("\n") > 0) { try { o2.height = 46; o2.y -= 9; o2.kn = true; o2.P(); } catch (e) { } } S.word = o2 ? o2.uid : w;
    }
    function goTo(b) { return function (x, y, sp) { call("un_go", [b.uid, Math.round(x), Math.round(y), sp]); }; }
    function stop(b) { call("un_go", [b.uid, Math.round(b.x), Math.round(b.y), 0]); }
    function walk(rec, b, x, y, sp, t, far) {
        var d = Math.hypot(x - b.x, y - b.y); if (d < 14) { stop(b); return d; }
        var I = plug(); if (far || !I || !I.navWalk || d > 900) { rec.path = null; goTo(b)(x, y, sp); return d; }
        try { return I.navWalk(rec, b, x, y, sp, t, goTo(b)); } catch (e) { U.err = "walk: " + e; goTo(b)(x, y, sp); return d; }
    }

    // ---- enemies
    function foes(r, S, P, cx, cy) {
        var out = [], R = CFG.sight + 260; function add(list, kind) { list.forEach(function (i) { var T = r.S[i]; (T && T.q || []).forEach(function (o) { if (Math.abs(o.x - cx) < R && Math.abs(o.y - cy) < R) out.push({ x: o.x, y: o.y, kind: kind, o: o, id: o.uid }); }); }); }
        add(ZED, "zed"); add(WOLF, "zed"); add(MEN, "man"); P.forEach(function (p) { if (S.hate[p.id] && Math.abs(p.x - cx) < R && Math.abs(p.y - cy) < R) out.push({ x: p.x, y: p.y, kind: "you", id: p.id, p: p }); });
        // (round 74: "they also should shoot bell bandit helis when you are nearby them and the heli is nearby")
        var H = window.MDZBell, by = P.some(function (p) { return !S.hate[p.id] && Math.hypot(p.x - cx, p.y - cy) < 750; }); if (H && H.foes && by) H.foes.forEach(function (b) { if (b.dead || Math.hypot(b.x - cx, b.y - cy) > 620) return; out.push({ x: b.x, y: H.bodyY ? H.bodyY(b) : b.y, kind: "bell", id: "b" + b.uid, o: b.c }); }); return out;
    }
    function hate(r, S, id, why) {
        if (S.hate[id]) return; S.hate[id] = Date.now(); angry(r, id, why); note("squad " + S.id + " hostile to " + id + " (" + why + ")"); closeOffer(S, id);
        if (id === "me") eachBot(r, S, function (b, q) { if (q.role !== 3) call("un_mark", [b.uid, 1]); }); else send("h|" + Object.keys(S.m).join(",") + "|1", id);
    }
    // (round 74, the user: "when UN is angered and has become hostile to player even with negative or positive karma. to bring their trust back and make you friendly again.
    // kill 3 bandits or earn atleast 120 karma") one count per survivor, for every squad; a new hit starts it anew
    // (round 79 B7, the user: "I was playing Bob and killed three UN soldiers then they trusted me") the game counts every human bot killed as a
    // bandit ($Stats_Bandits_killed) - the UN's own dead too, so killing them won their trust back. U.unK[id]: the UN soldiers each survivor killed
    // (saved for this one); the anger keeps the count it started at (u) and only bandits that are not UN count towards the 3
    // (round 79, the user: "killing UN troops or the UN Armed Scientist/Researcher does not count as bandits to gain their trust back. make sure only
    // bandits/ghillie bandits/hazmat bandit are the only npc's allowed") that subtraction missed the UN dead the brain did not see die, and the game's
    // count takes the team bots, veteran enemies and Oil Rig mercenaries too: the trust counts $mp_bandit_kills now (patch 97zzz-r79t: raised only
    // where a bandit t829 dies - pistol / rifle / boss / hazmat "fushe" / ghillie men). An anger saved before it (no v) starts from today's count
    var BK = "mp_bandit_kills", ZK = "Stats_Zeds_killed";   // (ZK, 12-23 Q51: the game's own count of the infected this survivor killed - a hunt mission's)
    function unK(id) { return U.unK[id] || 0; }
    function angry(r, id, why) { var p = people(r).find(function (q) { return q.id === id; }); if (!p) return; if (!U.anger[id] || why === "shot at") { U.anger[id] = { b: p.b, k: p.k, u: unK(id), v: 2 }; save(r); } delete U.pardon[id]; }
    // (round 79 B7: "UN and other neutrals should be trusting the character Bob as bob is a bandit role") Bob's low reputation is his role, not a
    // bad name: the squads do not turn on him for it - shooting at them still does (U.anger)
    // (12-23 r79ykun) p.bob is $player_bandit for Bob and the King alike; p.k is repute(): the King judged by Bob's karma (YK_REP), so the two get one treatment
    function badName(p) { return !p.bob && p.k <= CFG.hate && !(U.pardon[p.id] !== undefined && p.k > U.pardon[p.id] - 40); }
    function trustTick(r, P, t) {
        P.forEach(function (p) { var A = U.anger[p.id]; if (!A) return; if (A.v !== 2) { A.b = p.b; A.u = 0; A.v = 2; save(r); } if (p.b < A.b) { delete U.anger[p.id]; save(r); return; }   // (a new survivor: nobody knows this one)
            if (p.k < A.k - 60) { A.k = p.k; save(r); } if (p.b - A.b < CFG.trust.bandits && p.k - A.k < CFG.trust.karma) return;
            delete U.anger[p.id]; U.pardon[p.id] = p.k; save(r); U.trusted = (U.trusted || 0) + 1; note("trust: " + p.id); var said = false;
            for (var k in U.squads) { var S = U.squads[k]; delete S.hate[p.id]; if (S.stray) delete S.stray[p.id]; S.threwAt = 0; eachBot(r, S, function (b, q) { if (q.tgt && q.tgt.id === p.id) q.tgt = null; if (p.id === "me") call("un_mark", [b.uid, 0]); if (!said && S.near < 900) { said = true; say(S, b, L_TRUST, true); } }); if (p.id !== "me") send("h|" + Object.keys(S.m).join(",") + "|0", p.id); }
            if (p.id === "me") trustNote(); else send("t|1", p.id); });
    }
    function trustNote() { call("client_log", [tr("The UN trusts you again"), 13495296]); }
    // kept with the save: $un_state
    var lastState = null;
    function save(r) { var v = gv(r, "un_state"); if (!v || role() === "client") return; lastState = JSON.stringify({ k: U.key, a: U.anger.me || null, p: U.pardon.me, u: unK("me"), j: U.jobs.map(function (q) { var o = {}; ["id", "kind", "x", "y", "stage", "kills", "need", "foes", "placed", "who", "left", "bell", "g", "camp", "cx", "cy", "h0", "got", "bz"].forEach(function (n) { if (q[n] !== undefined) o[n] = q[n]; }); return o; }) }); v.data = lastState; }
    function restore(r, fresh) { var v = gv(r, "un_state"), s = v ? String(v.data || "") : ""; if (!fresh && s === lastState) return; lastState = s; var o = null; try { o = s ? JSON.parse(s) : null; } catch (e) { } U.anger = {}; U.pardon = {}; U.jobs = []; U.unK = {}; if (!o) return; if (o.u > 0) U.unK.me = o.u; if (o.a) U.anger.me = o.a; if (o.p !== undefined && o.p !== null) U.pardon.me = o.p; if (o.k === U.key) U.jobs = (o.j || []).filter(function (q) { return q && isFinite(q.x); }).map(function (q) { q.since = Date.now(); q.who = q.who || { me: 1 }; q.foes = q.foes || []; return q; }); }
    function eachBot(r, S, f) { for (var u in S.m) { var b = r.tj(Number(u)); if (b && b.type === U.T) f(b, S.m[u]); } }
    function fight(r, S, B, P, t) {
        var lead = B[0].b, F = foes(r, S, P, lead.x, lead.y), any = null, friends = P.filter(function (p) { return !S.hate[p.id]; });
        B.forEach(function (q) {
            var b = q.b, rec = q.r, best = null, bd = 1e9; F.forEach(function (f) { var d = dist(b, f) * (f.kind === "zed" ? 1 : 0.85) * (rec.tgt && rec.tgt.id === f.id ? 0.75 : 1); if (d < bd && dist(b, f) <= (f.kind === "bell" ? 620 : CFG.sight) && (f.kind === "bell" || sees(b, f.x, f.y))) { bd = d; best = f; } });
            if (best && best.kind === "bell") { U.air = t; if (t - (S.airAt || 0) > 20000) { S.airAt = t; say(S, b, L_AIR, true); } }
            if (best) { rec.tgt = best; rec.seenAt = t; rec.lx = best.x; rec.ly = best.y; any = any || best; } else if (rec.tgt && t - rec.seenAt > CFG.forget) rec.tgt = null; });
        if (any) S.calm = t;
        B.forEach(function (q, i) {
            var b = q.b, rec = q.r, f = rec.tgt, now = f && rec.seenAt === t, reach = rec.role === 0 ? CFG.leader : CFG.soldier;
            if (rec.role === 4) { rec.arm = rec.arm || 1; reach = rec.arm === 1 ? CFG.lab.flame : CFG.lab.pistol;   // (round 78 F4) the researcher: bursts of fire, then the Glock while it cools down
                if (rec.arm === 1 && b.cc[9] <= 0) { call("un_arm", [b.uid, 2]); rec.arm = 2; rec.coolAt = t + CFG.lab.cool; rec.reload = 0; U.labSwaps = (U.labSwaps || 0) + 1; }
                else if (rec.arm === 2 && t >= (rec.coolAt || 0) && !rec.reload) { call("un_arm", [b.uid, 1]); rec.arm = 1; U.labSwaps = (U.labSwaps || 0) + 1; } }
            if (b.cc[9] <= 0 && !rec.reload) { rec.reload = t + CFG.reload; if (window.MDZPlaySound && P.some(function (p) { return dist(p, b) < 700; })) window.MDZPlaySound("Reload_rifle", -4, b.x, b.y); }
            if (rec.reload && t >= rec.reload) { rec.reload = 0; b.cc[9] = mag(b, rec.role === 0); }
            var can = now && !rec.reload && dist(b, f) <= (f.kind === "bell" ? 560 : reach); b.cc[28] = can ? 1 : 0; if (can && rec.role === 4 && rec.arm === 1) S.labFireAt = t;
            if (f) { b.cc[30] = rec.lx; b.cc[31] = rec.ly; }
            if (can) { rec.path = null; return; }
            if (!f && any) { f = any; rec.lx = any.x; rec.ly = any.y; }         // the others fight: to them
            if (!f) return;
            if (rec.reload && now) { var ax = b.x - f.x, ay = b.y - f.y, al = Math.hypot(ax, ay) || 1; if (al < 150) walk(rec, b, b.x + ax / al * 90, b.y + ay / al * 90, CFG.run, t); else stop(b); return; }
            // not seen now: round the side of where it was
            var dx = rec.lx - b.x, dy = rec.ly - b.y, dl = Math.hypot(dx, dy) || 1, side = (i % 2 ? 1 : -1) * Math.min(150, dl * 0.5); walk(rec, b, rec.lx - dy / dl * side, rec.ly + dx / dl * side, CFG.run, t);
        });
        if (!any) return false;
        // a grenade at the infected, smoke at men who shoot back (never next to a friend)
        var th = B.slice().sort(function () { return Math.random() - 0.5; }).find(function (q) { return q.r.tgt && q.r.tgt.kind !== "bell" && q.r.seenAt === t && dist(q.b, q.r.tgt) > 125 && dist(q.b, q.r.tgt) < 340; });
        if (th) { var g = th.r.tgt, zed = g.kind === "zed", safe = !friends.some(function (p) { return dist(p, g) < 120; }) && !B.some(function (q) { return dist(q.b, g) < 105; });
            if (zed && safe && t > S.nadeAt && (F.filter(function (f) { return f.kind === "zed" && dist(f, g) < 110; }).length > 1 || !S.nadeAt || Math.random() < 0.12)) { S.nadeAt = t + CFG.nadeGap * 1000; S.threwAt = t; U.nades++; call("un_throw", [th.b.uid, 2, Math.round(g.x), Math.round(g.y)]); say(S, th.b, L_NADE); }
            else if (!zed && g.kind !== "bell" && safe && t > (S.fragAt || 0) && dist(th.b, g) > 140 && Math.random() < 0.5) { S.fragAt = t + CFG.fragGap * 1000; S.threwAt = t; U.frags = (U.frags || 0) + 1; call("un_throw", [th.b.uid, 2, Math.round(g.x), Math.round(g.y)]); say(S, th.b, L_FRAG, true); }   // (round 74: "also throw in grenades when they attack other hostile enemies or player")
            else if (!zed && g.kind !== "bell" && t > S.smokeAt) { S.smokeAt = t + CFG.smokeGap * 1000; U.smokes++; call("un_throw", [th.b.uid, 1, Math.round(g.x + (Math.random() - 0.5) * 40), Math.round(g.y + (Math.random() - 0.5) * 40)]); say(S, th.b, L_SMOKE, true); } }
        return true;
    }

    // ---- roaming: road cell to road cell, the soldiers behind the leader; a halt in each place
    function roam(r, S, B, P, t, far) {
        var C = cells(r), L = B[0].b, rec = B[0].r; if (!C) return;
        if (!S.cell) { var c0 = cellAt(C, L.x, L.y); if (!c0) return; S.cell = c0; S.from = ""; S.leg = [c0.x, c0.y]; }
        if (t < S.haltAt) { B.forEach(function (q) { if (!far && t > q.r.nextLook) { q.r.nextLook = t + 2200 + Math.random() * 3800; var a = Math.random() * 6.283; stop(q.b); call("un_face", [q.b.uid, Math.round(q.b.x + Math.cos(a) * 50), Math.round(q.b.y + Math.sin(a) * 50)]); } }); return; }
        var d = walk(rec, L, S.leg[0], S.leg[1], CFG.walk, t, far), stuck = rec.noPath && rec.still > 4000 || rec.still > 9000;
        if (d < 34 || d < 90 && rec.still > 1200 || stuck) {
            rec.still = 0; rec.nst = null;
            if (S.gate) { S.gate = null; S.leg = [S.cell.x, S.cell.y]; }        // over the border: to the middle of the new cell
            else {
                var place = !ROAD[S.cell.k], W = ways(C, S.cell), on = W.filter(function (w) { return w[0] !== S.from; }), nx = (on.length ? pick(on) : W[0]);
                if (place && S.rested !== S.cell.c + "," + S.cell.r) { S.rested = S.cell.c + "," + S.cell.r; S.haltAt = t + span(CFG.halt); if (!far) say(S, pick(B).b, pick(L_IDLE)); return; }
                if (nx) { S.gate = true; S.from = OPP[nx[0]]; S.leg = [(S.cell.x + nx[1].x) / 2, (S.cell.y + nx[1].y) / 2]; S.cell = nx[1]; S.rested = ""; }
                else { var b = null, bd = 1e9; for (var k in C) if (ROAD[C[k].k] && C[k] !== S.cell) { var q = dist(C[k], L); if (q < bd) { bd = q; b = C[k]; } } if (b) { S.cell = b; S.from = ""; S.leg = [b.x, b.y]; } else S.haltAt = t + 20000; }
            }
        }
        var hx = S.leg[0] - L.x, hy = S.leg[1] - L.y, hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl;
        follow(B, L, hx, hy, t, far);
    }

    // ---- meeting a survivor: the greeting, up to three offers (rations, cigarettes, rounds)
    var KIND = ["mre", "cig", "ammo"], nextOffer = 1;
    function meet(r, S, B, P, t) {
        var L = B[0].b, near = null, nd = 1e9; P.forEach(function (p) { if (S.hate[p.id]) return; var d = dist(p, L); if (d < nd) { nd = d; near = p; } }); if (!near || nd > CFG.talk * 1.5) { if (S.talking) { closeOffer(S, S.talking); S.talking = null; } return false; }
        if (nd < CFG.sight && (U.anger[near.id] || badName(near))) return false;
        var M = S.met[near.id] || (S.met[near.id] = { n: 0, at: 0, hi: 0 }); if (nd > CFG.talk) return !!S.talking; if (M.n >= CFG.offerMax && askHelp(r, S, B, near, nd, t, M)) return true; if (M.n >= CFG.offerMax && t - M.at < CFG.offerRest * 1000) { if (S.talking && t - M.at > 5000) S.talking = null; return !!S.talking; } if (M.n >= CFG.offerMax) M.n = 0;
        if (!sees(L, near.x, near.y)) return !!S.talking;
        S.talking = near.id; B.forEach(function (q, i) { if (i === 0 || dist(q.b, L) < 80) stop(q.b); else walk(q.r, q.b, L.x + (i === 1 ? -36 : 36), L.y + 26, CFG.walk, t); }); if (t > B[0].r.nextLook) { B[0].r.nextLook = t + 700; B.forEach(function (q) { call("un_face", [q.b.uid, Math.round(near.x), Math.round(near.y)]); }); }
        if (!M.hi) { M.hi = t; M.at = t - CFG.offerGap * 1000 + 5500; say(S, L, pick(L_GREET), true); return true; }
        if (!S.off && nd <= CFG.offerR && t - M.at > CFG.offerGap * 1000) {
            var kind = KIND[M.n % 3], qty = kind === "mre" ? 1 + Math.floor(Math.random() * 2) : kind === "ammo" ? 30 + Math.floor(Math.random() * 4) * 10 : 1; S.off = { id: nextOffer++, to: near.id, kind: kind, qty: qty, at: t }; U.offers++; say(S, L, L_OFFER[kind], true);
            if (near.id === "me") showOffer(S.off.id, kind, qty); else send("o|" + S.off.id + "|" + kind + "|" + qty, near.id); M.at = t; }
        if (S.off && S.off.kind !== "quest" && t - S.off.at > 30000) { closeOffer(S, S.off.to); M.n++; M.at = t; }
        return true;
    }
    function closeOffer(S, id) { if (!S.off || S.off.to !== id) return; if (id === "me") hideOffer(); else send("c|" + S.off.id, id); S.off = null; }
    function answer(id, from, yes) {    // the one who thinks: an offer taken / declined
        var r = rt(); for (var k in U.squads) { var S = U.squads[k]; if (!S.off || S.off.id !== id || S.off.to !== from) continue; var o = S.off, t = Date.now(), M = S.met[from] || { n: 0 }, lead = null; S.off = null; if (o.kind !== "quest") M.n++; M.at = t; eachBot(r, S, function (b, rec) { if (!lead || rec.role === 0) lead = b; }); if (!lead) return;
            if (o.kind === "quest") { S.questAt = t + CFG.quest.rest * 1000; if (o.job) { if (yes && S.site) { startJob(r, o.job, S.site, from, lead); S.questAt = t + CFG.job.gap * 1000; M.at = t - CFG.quest.wait * 1000 + 6000; say(S, lead, L_TOOK, true); } else { S.questAt = t + 420000; say(S, lead, L_NO, true); } U.last = { kind: o.kind, job: o.job, yes: yes, from: from }; return; } if (yes) { S.didRescue = 1; U.rescueG = lookOf(lead); } if (yes && startQuest(r, S, from, t)) say(S, lead, L_Q.go, true); else say(S, lead, L_NO, true); U.last = { kind: o.kind, yes: yes, from: from }; return; }
            if (yes) { var p = people(r).find(function (q) { return q.id === from; }) || lead, x = Math.round(p.x + (lead.x - p.x) * 0.25), y = Math.round(p.y + 10 + (lead.y - p.y) * 0.25);
                if (o.kind === "mre") for (var i = 0; i < o.qty; i++) call("Spawn_drop", [85, x + i * 6, y]); else if (o.kind === "cig") call("Spawn_drop", [120, x, y]); else rounds(r, x, y, o.qty);
                if (from === "me") gain(CFG.karma); else send("k|" + CFG.karma, from); say(S, lead, L_OK, true); } else say(S, lead, L_NO, true);
            U.last = { kind: o.kind, yes: yes, from: from }; return; }
    }
    function rounds(r, x, y, n) { var T = r.S[30], was = {}; (T && T.q || []).forEach(function (o) { was[o.uid] = 1; }); call("Spawn_drop", [11, x, y]); (T && T.q || []).forEach(function (o) { if (!was[o.uid]) o.cc[3] = n; }); }
    // (12-23 Q50, the user: "taking a mission from survivor npc campers treats the mission as UN ... after finishing a mission from them they will say
    // 'UN will remember this +10 etc.' despite they are not UN") camp = a survivor camp's mission: its own line, in the camp star's gold (client_log BGR)
    function gain(n, camp) { call("Karma", [n]); call("client_log", [tr(camp ? "The survivors will remember this" : "The UN will remember this") + "  +" + n + " " + tr("Karma"), camp ? 55295 : 13495296]); }

    // ---- the mission: a missing soldier (S.quest; the soldier is S's bot with v23 3)
    function victim(r, S) { var v = null; eachBot(r, S, function (b, rec) { if (rec.role === 3) v = { b: b, r: rec }; }); return v; }
    function routeTo(C, from, ok, max) {    // cell to cell along the roads, the nearest that passes ok(cell, steps)
        var q = [[from]], seen = {}, out = []; seen[from.c + "," + from.r] = 1; while (q.length) { var p = q.shift(), c = p[p.length - 1]; if (p.length > 1 && ok(c, p.length - 1)) out.push(p); if (p.length > max) continue;
            ways(C, c).forEach(function (w) { var k = w[1].c + "," + w[1].r; if (seen[k]) return; seen[k] = 1; q.push(p.concat([w[1]])); }); } return out;
    }
    function roadNear(C, p) { var b = null, bd = 1e9; for (var k in C) if (ROAD[C[k].k]) { var d = dist(C[k], p); if (d < bd) { bd = d; b = C[k]; } } return b; }
    function questSite(r, S, L) { var C = cells(r), c = C && cellAt(C, L.x, L.y); if (!c) return null; var isP = function (n) { return !ROAD[n.k] && !WILD[n.k]; }, W = routeTo(C, c, isP, CFG.quest.steps), k, b;
        if (!W.length && (b = roadNear(C, L))) W = routeTo(C, b, isP, CFG.quest.steps);
        if (!W.length) { W = []; for (k in C) if (isP(C[k]) && C[k] !== c && dist(C[k], L) < 3200 && Object.keys(STEP).some(function (d) { var n = C[(C[k].c + STEP[d][0]) + "," + (C[k].r + STEP[d][1])]; return n && ROAD[n.k]; })) W.push([c, C[k]]); W.sort(function (a, z) { return dist(a[1], L) - dist(z[1], L); }); }
        if (!W.length) return null; var two = W.filter(function (p) { return p.length > 2; }); return pick((two.length ? two : W).slice(0, 4)); }
    function askHelp(r, S, B, near, nd, t, M) {
        if (S.quest || U.anger[near.id] || badName(near)) return false; if (S.off && S.off.kind === "quest") { if (t - S.off.at > 40000) { closeOffer(S, S.off.to); S.questAt = t + 600000; } return true; }
        if (S.off || t < (S.questAt || 0) || nd > CFG.offerR) return false; if (t - M.at < CFG.quest.wait * 1000) return !!S.talking;
        // (12-23 Q51) the UN's kinds (MK u: 1) this survivor may get: kindOk (its island, the Bell, Bob never gets the bandit ones) and not one already taken
        var mine = U.jobs.filter(function (q) { return q.who[near.id]; }), J = UN_KINDS.filter(function (k) { return kindOk(r, k, near.bob || near.id === "me" && num(r, "player_bandit") === 1) && !mine.some(function (q) { return q.kind === k; }); }), job = U.nextJob || (mine.length < CFG.job.max && J.length && (Math.random() < 0.6 || S.didRescue) ? pick(J) : ""), W = null;
        U.nextJob = ""; if (job === "rescue" || job && !MK[job]) job = ""; if (job) { S.site = siteFor(r, job, B[0].b, near); if (!S.site) job = ""; } if (!job) { W = questSite(r, S, B[0].b); if (!W) { S.questAt = t + 120000; return false; } S.site = W[W.length - 1]; }
        S.off = { id: nextOffer++, to: near.id, kind: "quest", job: job, qty: 1, at: t }; U.offers++; say(S, B[0].b, job ? jobLine(job) : L_Q.ask, true); if (near.id === "me") showOffer(S.off.id, "quest", 1, job); else send("o|" + S.off.id + "|quest|1|" + job, near.id); return true;
    }
    // ---- (round 74) the jobs: missions of the survivor's own, up to three beside the rescue; the squad goes on with its road
    var JOBS = ["clear", "bandits", "supply", "hold", "bell"], nextJobId = 1;
    // (round 79 B21, the user: "the UN mission 'clear the area' points at a lake - only towns / cities") the site is a village / town / city cell
    // only: generate_array_tomap gives cell code 9 the kinds 9 / 4 / 16 / 17, code 6 the kinds 6 / 21 / 191-193 (CN towns), code 5 the city 22
    // (5 = the other city layout), 107 = the mall; the wilderness code 0 gives 1 / 2 / 8 / 10 / 52 AND 3 = the lake, which was let through
    var TOWN = { 4: 1, 5: 1, 6: 1, 9: 1, 16: 1, 17: 1, 21: 1, 22: 1, 107: 1, 191: 1, 192: 1, 193: 1 };
    function jobSite(r, L, lo, hi) { var C = cells(r), camp = r.S[556] ? r.S[556].q : [], out = []; lo = lo || CFG.job.min; hi = hi || CFG.job.maxD; for (var k in C) { var c = C[k], d = dist(c, L); if (!TOWN[c.k] || d < lo || d > hi) continue; if (!Object.keys(STEP).some(function (q) { var n = C[(c.c + STEP[q][0]) + "," + (c.r + STEP[q][1])]; return n && ROAD[n.k]; })) continue;
            if (U.jobs.some(function (q) { return baseOf(q.kind) !== "hunt" && dist(q, c) < 700; }) || camp.some(function (b) { return dist(b, c) < 900; }) || window.MDZSwim && MDZSwim.waterPt && MDZSwim.waterPt(c.x, c.y)) continue; out.push([d, c]); }
        out.sort(function (a, b) { return a[0] - b[0]; }); return out.length ? pick(out.slice(0, 6))[1] : null; }
    // (round 78 A10, the user: "add the NPC's portrait who gave you the mission in both the UI, and in the minimap missions tab") who gave it: its type and the
    // animation it faces the camera with (its own look: dress, gun), drawn as a portrait on the plate / the book's page (portrait)
    function downOf(o) { var A = {}; (o.type.qd || []).forEach(function (a) { if (a && a.name) A[a.name] = 1; }); var cur = o.ab && o.ab.name || "", m = /^(.*)_(down|left|right|up)$/.exec(cur), p = m ? m[1] : "", c = [p + "_down", p.replace(/run|walk/, "idle") + "_down", "idle_down"];
        for (var i = 0; i < c.length; i++) if (A[c[i]]) return c[i]; return null; }
    function lookOf(o) { if (!o || !o.type) return null; var r = rt(), P = []; if (r) r.wa.ua.forEach(function (L) { if (!/^(Survivors|S_|s_)/.test(L.name || "") || /weapon|backpack/i.test(L.name)) return; L.q.forEach(function (i) { if (P.length >= 8 || i === o || i.visible === false || Math.abs(i.x - o.x) > 3 || Math.abs(i.y - o.y) > 3) return; var a = downOf(i); if (a) P.push([i.type.name, a, i.__dye || 0]); }); });
        if (P.length) return { t: o.type.name, a: "", p: P }; return lookOne(o); }
    function lookOne(o) { var A = {}; (o.type.qd || []).forEach(function (a) { if (a && a.name) A[a.name] = 1; }); var cur = o.ab && o.ab.name || "", m = /^(.*)_(down|left|right|up)$/.exec(cur), p = m ? m[1] : "", c = [p.replace(/run|walk/, "idle") + "_down", p + "_down", "idle_down"];
        for (var i = 0; i < c.length; i++) if (A[c[i]]) return { t: o.type.name, a: c[i] }; var d = Object.keys(A).filter(function (k) { return /_down$/.test(k); })[0]; return { t: o.type.name, a: d || cur }; }
    function giverNear(r, x, y) { var T = U.T || type(r), best = null, bd = 900; (T && T.q || []).forEach(function (b) { var d = Math.hypot(b.x - x, b.y - y); if (d < bd && !b.__mdzPuppet) { bd = d; best = b; } }); return best; }
    function startJob(r, kind, c, from, giver) { var B = baseOf(kind), q = { id: Date.now() % 1000000 + nextJobId++, kind: kind, x: Math.round(c.x), y: Math.round(c.y), stage: "go", kills: 0, need: B === "hold" ? 0 : B === "bell" ? 1 : needOf(kind), foes: [], placed: false, who: {}, since: Date.now() }; q.who[from] = 1; q.g = lookOf(giver) || undefined;
        // (12-23 Q51) a hunt counts from the giver's kills now (h0: each one's count at the start); a delivery waits at its drop point at once
        if (B === "hunt") { q.stage = "hunt"; q.placed = true; q.h0 = {}; var hp = people(r).find(function (o) { return o.id === from; }), hc = hp && huntCount(hp, kind); if (hc !== undefined) q.h0[from] = hc; }
        if (B === "give") { q.stage = "give"; q.placed = true; q.got = 0; }
        U.jobs.push(q); save(r); note("job " + kind + " at " + q.x + "," + q.y); U.tracked = U.hiddenPlate ? U.tracked : null; return q; }
    // (tests) a mission of a kind for the survivor here: near = beside them (260 px east), camp = as a survivor camp's
    U.startJob = function (kind, near, camp) { var r = rt(), p = me(r); if (!p || role() === "client" || !MK[kind]) return null; var c = near && baseOf(kind) !== "hunt" ? { x: p.x + 260, y: p.y } : siteFor(r, kind, p, { id: "me" }); if (!c) return null;
        var q = startJob(r, kind, c, "me", camp ? campNear(r, p.x, p.y) || giverNear(r, p.x, p.y) : giverNear(r, p.x, p.y)); if (q && camp) { q.camp = 1; save(r); } return q; };
    function pack(r, q, kind, n, x, y) {   // n infected / bandits at a place, theirs to count
        var I = plug(), lo = r.am || 0, K = MK[q.kind] || {}, zk = baseOf(q.kind) === "hold" ? K.wz : K.z, ids = kind === "band" ? [829] : (zk && (zk.indexOf(13) >= 0 || zk.indexOf(26) >= 0)) ? ZED.concat(WOLF) : ZED; if (!I || !I.spawnNpc) return; q.called = Date.now();
        // (12-23 Q51) a kind's own infected (Spawn_NPC kinds, MK z / a hold's waves wz): its big one first (bz, once: q.bz), then the rest by turns
        if (kind !== "band" && (zk || K.bz && !q.bz)) { if (K.bz && !q.bz && baseOf(q.kind) !== "hold") { q.bz = 1; I.spawnNpc(K.bz, 1, Math.round(x), Math.round(y)); n--; }
            var per = {}, Z = zk || [1]; for (var zi = 0; zi < n; zi++) per[Z[zi % Z.length]] = (per[Z[zi % Z.length]] || 0) + 1; Object.keys(per).forEach(function (zn, j) { I.spawnNpc(Number(zn), per[zn], Math.round(x + (j % 2 ? 40 : -40) * Math.min(1, j)), Math.round(y + (j > 1 ? -30 : 0))); });
            var hz = r.am || 0; setTimeout(function () { ids.forEach(function (i) { (r.S[i] && r.S[i].q || []).forEach(function (o) { if (o.uid >= lo && o.uid < hz && q.foes.indexOf(o.uid) < 0) q.foes.push(o.uid); }); }); }, 400); return; }
        if (kind === "band") for (var i = 0; i < n; i++) { var l2 = r.am || 0; I.spawnNpc(29, 1, Math.round(x + (i % 2 ? 46 : -46)), Math.round(y + (i > 1 ? 40 : -20))); var g = !i && q.boss ? [8, "boss", 30, 250] : pick([[6, "rifle", 30], [8, "rifle", 30], [9, "rifle", 30], [5, "rifle", 10], [21, "rifle", 30], [11, "rifle", 6], [4, "rifle", 5]]).concat([110]); (r.Ce || []).concat(r.S[829].q).forEach(function (o) { if (o && o.type === r.S[829] && o.uid >= l2 && o.uid < (r.am || 0)) { o.cc[11] = g[0]; o.cc[30] = g[1]; o.cc[8] = g[2]; o.cc[3] = o.cc[29] = g[3]; } }); }
        else { var lv = num(r, "CurrentLevel"), hard = lv > 2 ? Math.floor(n / 4) : lv > 0 ? Math.floor(n / 6) : 0; I.spawnNpc(1, n - hard, Math.round(x), Math.round(y)); if (hard) I.spawnNpc(pick([3, 9, 17, 19]), hard, Math.round(x + 40), Math.round(y - 30)); }
        var hi = r.am || 0, get = function () { ids.forEach(function (i) { (r.S[i] && r.S[i].q || []).forEach(function (o) { if (o.uid >= lo && o.uid < hi && q.foes.indexOf(o.uid) < 0) q.foes.push(o.uid); }); }); }; setTimeout(get, 400); }
    function ring(r, q, R) { var I = plug(), a = Math.random() * 6.283; for (var i = 0; i < 10; i++, a += 0.63) { var x = q.x + Math.cos(a) * R, y = q.y + Math.sin(a) * R, w = null; try { w = I.navPath(q.x, q.y, x, y, 0, 120); } catch (e) { } if (w && w.length && Math.hypot(w[w.length - 1].x - x, w[w.length - 1].y - y) < 40) return [x, y]; } return [q.x + Math.cos(a) * R, q.y + Math.sin(a) * R]; }
    function jobTick(r, P, t) {
        if (t - (U.jobAt || 0) < 500) return; var dt = Math.min(2000, t - (U.jobAt || t)); U.jobAt = t; var J = CFG.job, dirty = false;
        U.jobs.slice().forEach(function (q) {
            var K = MK[q.kind] || {}, B = baseOf(q.kind), team = P.filter(function (p) { return q.who[p.id]; }), near = P.reduce(function (m, p) { return Math.min(m, dist(p, q)); }, 1e9); if (B !== "hunt") P.forEach(function (p) { if (dist(p, q) < 420 && !U.anger[p.id]) q.who[p.id] = 1; }); if (!team.length) return; q.near = near; var old = q.stage + q.kills, more = 1 + 0.35 * (team.length - 1);
            // (12-23 Q51) a hunt: anywhere - the kills each one of the team made since it began (their own game's count: kb bandits / kz infected), never fewer than before
            if (B === "hunt") { var H = q.h0 || (q.h0 = {}), got = 0; team.forEach(function (p) { var c = huntCount(p, q.kind); if (c === undefined) return; if (H[p.id] === undefined || c < H[p.id]) { H[p.id] = c; dirty = true; } got += c - H[p.id]; });
                if (got > q.kills) q.kills = Math.min(q.need, got); if (q.kills >= q.need) return endJob(r, q, true, P); if (old !== q.stage + q.kills || dirty) save(r); return; }
            if (near > 1300) { if (q.placed && t - (q.awayAt || (q.awayAt = t)) > 20000) { q.foes = []; q.awayT = 1; if (B === "hold" && q.stage === "hold") return endJob(r, q, false, P); } return; } q.awayAt = 0;
            // (12-23 Q51) a delivery: the items of its ids lying at the drop point (GIVE_R px; the ground items t1033 v3 = 0) - all there: taken (destroyed) and done
            if (B === "give") { if (near < GIVE_R + 160 && t - (q.lookAt || 0) > 900) { q.lookAt = t; var G = groundItems(r, q.x, q.y, GIVE_R, K.ids || []), gn = Math.min(G.length, q.need); if (gn !== q.got) { q.got = gn; dirty = true; }
                    if (G.length >= q.need) { G.slice(0, q.need).forEach(function (o) { try { r.$e(o); } catch (e) { } }); return endJob(r, q, true, P); } } if (dirty) save(r); return; }
            var live = q.foes.filter(function (u) { return !!r.tj(u); }); if (t - (q.called || 0) > 1200) { var gone = q.foes.length - live.length; if (gone > 0 && near < 1000) q.kills += gone; q.foes = live; }
            if (B === "bell") { if (!q.placed && near < 900) { var b = MDZBell.callFoe(1300); if (b) { q.placed = true; q.bell = b.uid; q.stage = "fight"; dirty = true; } return; } if (q.placed) { var f = MDZBell.foes.find(function (o) { return o.uid === q.bell; }); if (f) { q.fx = f.x; q.fy = f.y; if (f.dead) q.downed = 1; } else if (q.downed || MDZBell.lastDown && MDZBell.lastDown.uid === q.bell) return endJob(r, q, true, P); else { q.placed = false; q.stage = "go"; } } return; }
            if (B === "hold") {   // (12-23 Q51: a kind's own time t, waves w - 0 none: a scouting walk - radius R, wave infected wz)
                var hw = K.w === undefined ? J.wave : K.w, hR = K.R || J.holdR;
                if (q.stage === "go") { if (near < 150) { q.stage = "hold"; q.left = (K.t || J.hold) * 1000; q.waveAt = t + 4000; dirty = true; } }
                else { if (t > (q.noiseAt || 0) && q.foes.length) { q.noiseAt = t + 2600; call("noice", [q.x, q.y, 560, 0]); }   // (the wave stood where it was made, 430 px off: they hear the place)
                    if (near < hR) { q.left -= dt; q.out = 0; } else { q.out = (q.out || 0) + dt; if (q.out > 25000) return endJob(r, q, false, P); } if (hw > 0 && t > q.waveAt && q.left > 6000) { q.waveAt = t + 17000; var h = ring(r, q, 380); pack(r, q, "zed", Math.round(hw * more), h[0], h[1]); } if (q.left <= 0) return endJob(r, q, true, P); }
                if (old !== q.stage + q.kills || dirty) save(r); return; }
            var band = guardOf(q.kind) === "band";
            if (!q.placed && near < 780) { q.placed = true; q.need = Math.round(needOf(q.kind) * more); q.stage = "clear"; dirty = true; }
            if (q.placed && q.stage === "clear") { var left = q.need - q.kills - q.foes.length; if (t - (q.called || 0) > 2500 && left > 0 && (q.foes.length < (band ? 1 : 4))) { if (band) { q.boss = !q.kills && !K.nb; pack(r, q, "band", Math.min(4, left), q.x, q.y); } else { var m = q.kills || q.foes.length ? 1 : 3, part = Math.min(left, q.kills ? 8 : 12); for (var i = 0; i < m; i++) { var h2 = ring(r, q, q.kills ? 330 : 120 + i * 40); pack(r, q, "zed", Math.max(1, Math.round(part / m)), h2[0], h2[1]); } } }
                if (q.kills >= q.need) { if (B === "supply") { q.stage = "take"; var L2 = []; if (q.camp) stash(r, q, K, L2); else crate({ x: q.x, y: q.y }, L2); q.cx = L2[0][0]; q.cy = L2[0][1]; } else return endJob(r, q, true, P); } }
            if (q.stage === "take") { var tx = q.cx === undefined ? q.x : q.cx, ty = q.cy === undefined ? q.y : q.cy; if (P.some(function (p) { return Math.hypot(p.x - tx, p.y - ty) < 46; })) return endJob(r, q, true, P); }
            if (old !== q.stage + q.kills || dirty) save(r); });
    }
    // the end: everybody's note; the reward for each one who took part (near the place - a hunt has none): a UN mission - the blue-striped crate (crate) and
    // "The UN will remember this"; (12-23 Q50) a camp's - the camp's own goods at their feet (campGift; its stash lay at the place already) and
    // "The survivors will remember this". Clients: "e|kind|won|camp", "k|karma|c"
    function endJob(r, q, won, P) { var i = U.jobs.indexOf(q); if (i < 0) return; U.jobs.splice(i, 1); save(r); U.jobsDone = (U.jobsDone || 0) + (won ? 1 : 0); note("job " + q.kind + (won ? " done" : " failed")); var L = [], K = MK[q.kind] || {}, B = baseOf(q.kind), camp = !!q.camp, kk = K.k || CFG.job.karma, far = B === "hunt" ? 1e9 : 2400;
        P.forEach(function (p) { if (!q.who[p.id]) return; if (p.id === "me") ended(q.kind, won, camp); else send("e|" + q.kind + "|" + (won ? 1 : 0) + "|" + (camp ? 1 : 0), p.id); if (!won || dist(p, q) > far) return;
            if (camp) { if (B !== "supply") campGift(r, p, K.r || CAMP_GIFT, L); } else if (B !== "supply") crate(p, L);
            if (p.id === "me") gain(kk, camp); else send("k|" + kk + (camp ? "|c" : ""), p.id); }); U.lastEnd = { kind: q.kind, won: won, camp: camp, karma: kk }; }
    function ended(kind, won, camp) { U.endNote = { kind: kind, stage: won ? "done" : "fail", at: Date.now(), c: camp ? 1 : 0 }; call("client_log", [tr(won ? "Mission complete" : "Mission failed") + ": " + tr(JOBNAME[kind] || (camp ? "Camp mission" : "UN mission")), won ? 8575860 : 5592575]); if (window.MDZPlaySound && won) { var p = me(rt()); if (p) window.MDZPlaySound("pad_open", 0, p.x, p.y); } }
    function dropJob(r, id, from) { var q = U.jobs.find(function (o) { return o.id === id; }); if (!q) return; delete q.who[from]; if (!Object.keys(q.who).length) U.jobs.splice(U.jobs.indexOf(q), 1); save(r); note("job left " + id); }
    function startQuest(r, S, from, t) {
        var c = S.site; if (!c || S.quest) return false; var u = Number(call("un_spawn", [Math.round(c.x), Math.round(c.y)])), b = u ? r.tj(u) : null; if (!b) return false;
        b.cc[24] = S.id; b.cc[22] = -1; call("un_dress", [u, 3, pick(GUNS)]); b.cc[23] = 3; b.cc[40] = 1; b.cc[37] = 1; b.cc[9] = 0; b.cc[4] = b.cc[36] = CFG.quest.hp; recOf(S, b).role = 3; S.quest = quest(c, "go", t); S.quest.who[from] = 1; S.talking = null; S.haltAt = 0; note("mission " + S.id + " at " + c.c + "," + c.r); return true;
    }
    function quest(c, stage, t) { return { site: c, stage: stage, at: t, since: t, who: {}, foes: [], placed: false, free: 0, told: 0 }; }
    function stage(Q, s, t) { Q.stage = s; Q.since = t; Q.told = 0; Q.route = null; note("mission: " + s); }
    function infected(r, Q, x, y, n, t) { n = Math.round(n * (1 + 0.35 * Math.max(0, Object.keys(Q.who).length - 1)));
        var I = plug(), lo = r.am || 0; if (!I || !I.spawnNpc) return; I.spawnNpc(1, n, Math.round(x), Math.round(y)); var hi = r.am || 0;
        setTimeout(function () { ZED.forEach(function (i) { (r.S[i] && r.S[i].q || []).forEach(function (o) { if (o.uid >= lo && o.uid < hi) Q.foes.push(o.uid); }); }); }, 500); Q.called = t;
    }
    // every pass of the squad's clock, fights too; false = the mission is over
    function questWatch(r, S, B, P, t) {
        var V = victim(r, S), Q = S.quest, N = CFG.quest, L = B[0].b;
        if (!Q) { if (!V) return false; var C = cells(r), c = C && cellAt(C, V.b.x, V.b.y); if (!c) return false; Q = S.quest = quest(c, V.b.cc[9] === 2 ? "out" : "go", t); Q.placed = V.b.cc[9] > 0; Q.who.me = 1; ZED.forEach(function (i) { (r.S[i] && r.S[i].q || []).forEach(function (o) { if (dist(o, V.b) < 420) Q.foes.push(o.uid); }); }); Q.called = t; note("mission taken up: " + Q.stage); }   // (after a load)
        if (!V) { endQuest(r, S, null, P, false, t); return false; }
        var v = V.b, F = P.filter(function (p) { return !S.hate[p.id]; }); F.forEach(function (p) { if (Math.min(dist(p, L), dist(p, v)) < 600) Q.who[p.id] = 1; }); var team = F.filter(function (p) { return Q.who[p.id]; });
        if (!team.length && t - Q.since > 60000 || t - Q.at > N.time * 1000) { endQuest(r, S, V, P, false, t); return false; }
        v.cc[28] = 0; if (Q.stage !== "out") { v.cc[4] = N.hp; if (t > V.r.nextLook) { V.r.nextLook = t + 1600 + Math.random() * 2500; stop(v); var a = Math.random() * 6.283; call("un_face", [v.uid, Math.round(v.x + Math.cos(a) * 50), Math.round(v.y + Math.sin(a) * 50)]); } }
        var nd = 1e9, np = null; team.concat(Q.stage === "go" ? [{ x: L.x, y: L.y, id: "" }] : []).forEach(function (p) { var d = dist(p, v); if (d < nd) { nd = d; np = p; } });
        if (!Q.placed && nd < 1300 && (nd < 800 || Q.site.o && Number(Q.site.o.cc[3]) === 1)) {    // the place is there now: the soldier somewhere in it, the infected round them
            Q.placed = true; v.cc[9] = 1; var I = plug(), sx = Q.site.x, sy = Q.site.y, best = null; for (var i = 0; i < 18 && I && I.navPath; i++) { var an = Math.random() * 6.283, rr = 130 + Math.random() * 190, x = sx + Math.cos(an) * rr, y = sy + Math.sin(an) * rr, w = null; try { w = I.navPath(sx, sy, x, y, 0, 120); } catch (e) { } if (w && w.length && Math.hypot(w[w.length - 1].x - x, w[w.length - 1].y - y) < 24) { best = [x, y]; break; } }
            if (best) { v.x = Math.round(best[0]); v.y = Math.round(best[1]); v.P(); } var g = Math.random() * 6.283; for (var k = 0; k < 3; k++) { var ga = g + k * 2.094, gr = 120 + Math.random() * 50; infected(r, Q, v.x + Math.cos(ga) * gr, v.y + Math.sin(ga) * gr, Math.ceil(N.infected / 3), t); } }
        Q.foes = Q.foes.filter(function (u) { var o = r.tj(u); return o && ZED.indexOf(o.type.index) >= 0 && dist(o, v) < 700; }); var here = t - (Q.called || 0) > 1500;
        if (Q.stage === "go" && Q.placed && here && nd < 480) { stage(Q, "clear", t); say(S, L, L_Q.area, true); }
        else if (Q.stage === "clear" && here && !Q.more && Q.foes.length <= 4) { Q.more = true; var ma = Math.random() * 6.283; infected(r, Q, v.x + Math.cos(ma) * 340, v.y + Math.sin(ma) * 340, N.more, t); }   // (round 74: "add more zombies as it is very easy to finish")
        else if (Q.stage === "clear" && here && (!Q.foes.length || t - Q.since > 150000 && !Q.foes.some(function (u) { var o = r.tj(u); return o && dist(o, v) < 260; }))) { stage(Q, "free", t); say(S, L, L_Q.clear, true); }
        else if (Q.stage === "free") { Q.free = nd < 80 ? Q.free + (t - (Q.last || t)) : 0; if (Q.free > 1500) {
            var C2 = cells(r), W = C2 ? routeTo(C2, Q.site, function (n) { return !!ROAD[n.k]; }, 2) : []; var ex = W.length ? W[W.length - 1] : null; Q.exit = ex ? ex[ex.length - 1] : { x: Q.site.x, y: Q.site.y }; v.cc[9] = 2; stage(Q, "out", t); say(S, v, L_Q.free, true); setTimeout(function () { if (S.quest === Q) say(S, L, L_Q.out, true); }, 4200); } }
        else if (Q.stage === "out") {
            if (!Q.exit) { var C3 = cells(r), W3 = C3 ? routeTo(C3, Q.site, function (n) { return !!ROAD[n.k]; }, 2) : []; Q.exit = W3.length ? W3[W3.length - 1].slice(-1)[0] : Q.site; }
            var lead = np && nd < 620 ? np : L, dd = dist(lead, v), dx = dist(v, Q.exit); if (dd > 62) walk(V.r, v, lead.x + (v.x - lead.x) / dd * 40, lead.y + (v.y - lead.y) / dd * 40, dd > 150 ? 125 : CFG.run, t); else stop(v);
            if (!Q.wave && dist(v, Q.site) > 430 && dx > 300) { Q.wave = true; var bx = v.x - Q.exit.x, by = v.y - Q.exit.y, bl = Math.hypot(bx, by) || 1; infected(r, Q, v.x + bx / bl * 360, v.y + by / bl * 360, N.wave, t); }
            if (t > (Q.smokeAt || 0)) { var th = B.map(function (q) { return q.b; }).concat([v]).filter(function (b) { return dist(b, Q.exit) < 430; })[0]; if (th) { Q.smokeAt = t + 24000; call("un_throw", [th.uid, 1, Math.round(Q.exit.x), Math.round(Q.exit.y)]); } }
            if (dx < 150 && nd < 420) { endQuest(r, S, V, P, true, t); return false; } }
        Q.last = t; if (t - Q.told > 900) { Q.told = t; var to = Q.stage === "out" ? Q.exit : Q.stage === "clear" && nearFoe(r, Q, np || v) || v, msg = { stage: Q.stage, n: Q.foes.length, x: Math.round(to.x), y: Math.round(to.y) }; for (var id in Q.who) { if (id === "me") track(msg); else send("q|" + [msg.stage, msg.n, msg.x, msg.y].join("|"), id); } }
        return true;
    }
    function nearFoe(r, Q, p) { var b = null, bd = 1e9; Q.foes.forEach(function (u) { var o = r.tj(u), d = o ? dist(o, p) : 1e9; if (d < bd) { bd = d; b = o; } }); return b; }
    function endQuest(r, S, V, P, won, t) {
        var Q = S.quest, L = null; S.quest = null; S.questAt = t + CFG.quest.rest * 1000; S.homeAt = t + 120000; S.calm = t; eachBot(r, S, function (b, rec) { if (rec.role !== 3 && (!L || rec.role === 0)) L = b; }); note("mission " + (won ? "done" : "failed")); U.missions = (U.missions || 0) + (won ? 1 : 0);
        for (var id in Q.who) { if (id === "me") track({ stage: won ? "done" : "fail", n: 0, x: 0, y: 0 }); else send("q|" + (won ? "done" : "fail") + "|0|0|0", id); }
        if (V) { if (won) { V.b.cc[23] = V.r.role = 2; V.b.cc[9] = mag(V.b); V.b.cc[4] = V.b.cc[36] = 260; V.b.cc[37] = 0; V.r.path = null; } else { call("un_gone", [V.b.uid]); delete S.m[V.b.uid]; } }
        var sp = L || V && V.b; if (sp) say(S, sp, won ? L_Q.done : L_Q.fail, true); if (!won) return;
        var L2 = []; P.filter(function (p) { return Q.who[p.id] && !S.hate[p.id] && dist(p, V.b) < 900; }).forEach(function (p) { crate(p, L2); if (p.id === "me") gain(CFG.quest.karma); else send("k|" + CFG.quest.karma, p.id); });
    }
    // the reward: a crate for each who helped (un_crate: the airdrop's box with blue stripes; food, water, medical supplies, rounds), on every machine - the first to touch it opens it
    function crate(p, L) { var a = 1.2, x, y, i; for (i = 0; i < 8; i++, a += 0.785) { x = Math.round(p.x + Math.cos(a) * 62); y = Math.round(p.y + Math.sin(a) * 56); if (L.every(function (q) { return Math.hypot(q[0] - x, q[1] - y) > 60; })) break; } L.push([x, y]); call("un_crate", [x, y]); if (role() === "host") send("b|" + x + "|" + y, "all"); U.crates = (U.crates || []).concat([[x, y]]); }
    function questMove(r, S, B, P, t, far) {
        var Q = S.quest, L = B[0].b, rec = B[0].r, V = victim(r, S), C = cells(r); if (!V || !C) return; var v = V.b, foe = Q.stage === "clear" ? nearFoe(r, Q, L) : null, goal = foe || (Q.stage === "out" ? Q.exit : v), d = dist(L, goal), team = P.filter(function (p) { return Q.who[p.id]; }), back = 1e9;
        team.forEach(function (p) { back = Math.min(back, dist(p, goal) < d ? 0 : dist(p, L)); });
        if (!far && back > CFG.quest.near || Q.stage !== "go" && d < (Q.stage === "out" ? 60 : foe ? 40 : 95)) { B.forEach(function (q, i) { if (i === 0 || dist(q.b, L) < 90) stop(q.b); else walk(q.r, q.b, L.x + (i % 2 ? -38 : 38), L.y + 26, CFG.run, t); }); return; }    // (waits for the survivor)
        if (!Q.route) { var a = cellAt(C, L.x, L.y), z = cellAt(C, goal.x, goal.y), to1 = function (n) { return n === z; }, W = a === z ? [] : routeTo(C, a, to1, 7), b = null, R = []; if (a !== z && !W.length && (b = roadNear(C, L)) && b !== z) W = routeTo(C, b, to1, 7); if (W.length) W[0].forEach(function (c, i, l) { if (i) R.push({ x: (l[i - 1].x + c.x) / 2, y: (l[i - 1].y + c.y) / 2 }); R.push({ x: c.x, y: c.y }); });
            while (R.length > 1 && dist(L, R[1]) <= dist(R[0], R[1])) R.shift(); Q.route = R; }
        while (Q.route.length && (dist(L, Q.route[0]) < 60 || rec.still > 7000 || dist(L, goal) < 330)) { Q.route.shift(); rec.still = 0; rec.nst = null; } var to = Q.route[0] || goal, dd = walk(rec, L, to.x, to.y, Q.stage === "out" && dist(L, v) > 240 ? 135 : CFG.quest.walk, t, far), hx = to.x - L.x, hy = to.y - L.y, hl = Math.hypot(hx, hy) || 1;
        if (!Q.route.length && rec.still > 9000) { Q.route = null; rec.still = 0; } follow(B, L, hx / hl, hy / hl, t, far); return dd;
    }
    function follow(B, L, hx, hy, t, far) { B.slice(1).forEach(function (q, i) { var s = i % 2 ? 1 : -1, b = 44 + Math.floor(i / 2) * 34, x = L.x - hx * b - hy * 30 * s, y = L.y - hy * b + hx * 30 * s, dd = Math.hypot(x - q.b.x, y - q.b.y); if (dd > 20) walk(q.r, q.b, x, y, dd > 110 ? 125 : CFG.run, t, far); else stop(q.b); }); }

    // ---- the missions on the screen: the plate top left (one of them, « folds it away), the book's tab Missions (all of them)
    var TR = null, OBJ = { go: "Reach the missing soldier", clear: "Clear the area", free: "Get to the soldier", out: "Bring the soldier to the extraction point", done: "Mission complete", fail: "Mission failed" };
    var JOBNAME = { rescue: "Find the missing soldier", clear: "Clear an overrun place", bandits: "Take out a bandit camp", supply: "Recover the lost supply crate", hold: "Hold a position", bell: "Shoot down a bandit helicopter", anger: "Win back the UN's trust" };
    var JOBOBJ = { "bandits.clear": "Take out the bandits", "supply.take": "Open the supply crate", "hold.hold": "Hold the position", "bell.fight": "Shoot down the helicopter", "give.give": "Drop the items at the marker" };
    // ---- (12-23 Q51, the user: "add more several missions 20+ atleast, for UN troops and same with npc survivors") THE MISSION KINDS. Each runs on one of
    // the jobs' rules (b) - the five of round 74 (clear: kill what comes at a town; bandits: the same with bandits; supply: those, then take what lies there;
    // hold: stay at a place for a time; bell: down a bandits' Bell) and two new ones: hunt (kill anywhere - the survivor's own game's count) and give (lay
    // items of given ids at a drop point). u: the UN squads offer it, c: the survivor camps (t556; their own rewards - Q50). Its numbers:
    //   n   kills / items needed (clear, bandits, supply grow 35 % for each more survivor on it; hunt / give do not)     z   its infected (Spawn_NPC kinds:
    //   1 / 17 / 19 common, 3 runner, 5 riot, 6 screamer, 8 red hazmat, 9 army, 12 tank, 13 wolf, 16 jumper, 25 spitter), by turns; bz: one big one first
    //   g   "band": the guards of a supply are bandits     nb   no bandit boss     t / w / R / wz   hold: seconds, a wave's size (0 none), the radius, the
    //   waves' infected     d   [min, max] px from the giver to the town it picks (else CFG.job.min / maxD; a camp's: CAMP_D)     at   "camp": at the camp
    //   m   hunt: "zed" infected / "band" bandits     ids   give: the item ids that count (ground items t1033 v2)     k   karma (else CFG.job.karma)
    //   r   a camp's reward [[item id, count], ...] (Spawn_drop: at each one's feet; a camp's supply - its stash at the place)     lv   from this island
    //   ($CurrentLevel) on     o   the plate's objective by stage
    var SEARCH = { hold: "Search the area" }, HUNT_Z = { hunt: "Kill infected anywhere" }, HUNT_B = { hunt: "Kill bandits anywhere" }, CAMP_D = [700, 3400], GIVE_R = 120, CAMP_GIFT = [[1, 1], [54, 1], [18, 1]];
    var MK = U.kinds = {
        // the UN's - round 74's five
        clear: { b: "clear", u: 1 }, bandits: { b: "bandits", u: 1 }, supply: { b: "supply", u: 1 }, hold: { b: "hold", u: 1 }, bell: { b: "bell", u: 1, n: 1 },
        // the UN's - 12-23
        u_runners: { b: "clear", u: 1, n: 18, z: [3], k: 25, name: "Clear out the runners" },
        u_soldiers: { b: "clear", u: 1, n: 16, z: [9], k: 25, name: "Purge infected soldiers" },
        u_riot: { b: "clear", u: 1, n: 14, z: [5, 1], k: 25, name: "Clear the riot infected" },
        u_hazmat: { b: "clear", u: 1, n: 10, z: [8], lv: 2, k: 30, name: "Clear the hazmat infected" },
        u_screamers: { b: "clear", u: 1, n: 12, z: [6, 1, 1], k: 25, name: "Silence the screamers" },
        u_tank: { b: "clear", u: 1, n: 10, bz: 12, z: [1, 17], lv: 2, k: 40, name: "Kill the tank" },
        u_jumpers: { b: "clear", u: 1, n: 8, z: [16, 1], lv: 2, k: 30, name: "Hunt the jumpers" },
        u_spitters: { b: "clear", u: 1, n: 8, z: [25, 1], lv: 3, k: 30, name: "Kill the spitters" },
        u_horde: { b: "clear", u: 1, n: 40, z: [1, 17, 19, 3], k: 40, name: "Stop the horde" },
        u_patrol: { b: "bandits", u: 1, n: 3, nb: 1, k: 20, name: "Ambush a bandit patrol" },
        u_stronghold: { b: "bandits", u: 1, n: 8, k: 40, name: "Raid a bandit stronghold" },
        u_leader: { b: "bandits", u: 1, n: 3, k: 30, name: "Eliminate a bandit leader" },
        u_medcrate: { b: "supply", u: 1, n: 10, z: [1, 17], k: 25, name: "Recover lost medical supplies" },
        u_ammo: { b: "supply", u: 1, n: 4, g: "band", k: 30, name: "Seize a bandit ammo cache" },
        u_checkpoint: { b: "hold", u: 1, t: 150, w: 8, k: 35, name: "Defend a checkpoint" },
        u_mast: { b: "hold", u: 1, t: 120, w: 6, wz: [3], k: 30, name: "Guard the radio mast" },
        u_lz: { b: "hold", u: 1, t: 90, w: 8, wz: [9], k: 30, name: "Secure a landing zone" },
        u_scout: { b: "hold", u: 1, t: 15, w: 0, R: 320, k: 15, o: SEARCH, name: "Scout a town" },
        u_recon: { b: "hold", u: 1, t: 20, w: 0, R: 320, d: [2600, 7000], k: 20, o: SEARCH, name: "Recon a distant town" },
        u_cull: { b: "hunt", u: 1, n: 25, m: "zed", k: 25, o: HUNT_Z, name: "Kill 25 infected" },
        u_bounty: { b: "hunt", u: 1, n: 5, m: "band", k: 30, o: HUNT_B, name: "Kill 5 bandits" },
        u_bandages: { b: "give", u: 1, n: 3, ids: [18], k: 20, name: "Drop off 3 bandages" },
        u_food: { b: "give", u: 1, n: 3, ids: [1, 2, 3], k: 20, name: "Drop off 3 canned foods" },
        u_batteries: { b: "give", u: 1, n: 2, ids: [22], k: 20, name: "Drop off 2 batteries" },
        // the survivor camps' (12-23): their own goods as the reward
        c_clear: { b: "clear", c: 1, n: 14, z: [1, 17, 19], k: 15, r: [[1, 1], [54, 1], [18, 1]], name: "Clear the infected near camp" },
        c_runners: { b: "clear", c: 1, n: 12, z: [3], k: 15, r: [[2, 1], [29, 1]], name: "Kill the runners stalking us" },
        c_screamers: { b: "clear", c: 1, n: 10, z: [6, 1], k: 20, r: [[46, 1], [18, 2]], name: "Silence a screamer nest" },
        c_wolves: { b: "clear", c: 1, n: 5, z: [13], k: 15, r: [[61, 2], [35, 1]], name: "Cull the wolf pack" },
        c_tank: { b: "clear", c: 1, n: 8, bz: 12, z: [1], lv: 2, k: 30, r: [[45, 1], [19, 1], [14, 1]], name: "Kill the tank near our camp" },
        c_toxic: { b: "clear", c: 1, n: 8, z: [8], lv: 2, k: 20, r: [[143, 1], [46, 1]], name: "Clear the toxic infected" },
        c_jumpers: { b: "clear", c: 1, n: 6, z: [16], lv: 2, k: 20, r: [[69, 1], [18, 1]], name: "Stop the jumpers" },
        c_raiders: { b: "bandits", c: 1, n: 4, nb: 1, k: 20, r: [[14, 1], [1, 1]], name: "Drive off the raiders" },
        c_avenge: { b: "bandits", c: 1, n: 6, k: 30, r: [[14, 2], [45, 1], [25, 1]], name: "Avenge our dead" },
        c_stolen: { b: "supply", c: 1, n: 3, g: "band", k: 20, r: [[1, 2], [2, 1], [54, 1]], name: "Take back our stolen food" },
        c_meds: { b: "supply", c: 1, n: 8, z: [1, 17], k: 20, r: [[18, 2], [46, 1], [29, 1]], name: "Find medicine in town" },
        c_tools: { b: "supply", c: 1, n: 8, z: [1, 19], k: 20, r: [[39, 1], [35, 1], [24, 1], [122, 1]], name: "Scavenge tools for us" },
        c_defend: { b: "hold", c: 1, at: "camp", t: 120, w: 7, k: 30, r: [[1, 2], [54, 1], [18, 2]], name: "Defend the camp" },
        c_watch: { b: "hold", c: 1, at: "camp", t: 90, w: 4, wz: [3], k: 20, r: [[121, 1], [120, 1], [1, 1]], name: "Stand watch at the camp" },
        c_route: { b: "hold", c: 1, t: 12, w: 0, R: 320, k: 10, o: SEARCH, r: [[6, 2], [54, 1]], name: "Scout a safe route" },
        c_friend: { b: "hold", c: 1, t: 15, w: 0, R: 320, d: [2400, 6000], k: 15, o: SEARCH, r: [[34, 1], [24, 1], [2, 1]], name: "Look for our missing friend" },
        c_thin: { b: "hunt", c: 1, n: 20, m: "zed", k: 15, o: HUNT_Z, r: [[17, 1], [18, 1]], name: "Kill 20 infected" },
        c_hunt: { b: "hunt", c: 1, n: 3, m: "band", k: 20, o: HUNT_B, r: [[14, 1], [69, 1]], name: "Kill 3 bandits" },
        c_food: { b: "give", c: 1, at: "camp", n: 3, ids: [1, 2, 3, 85], k: 15, r: [[29, 1], [18, 2]], name: "Bring us 3 canned foods" },
        c_water: { b: "give", c: 1, at: "camp", n: 2, ids: [54, 55], k: 15, r: [[1, 2]], name: "Bring us 2 water bottles" },
        c_bandages: { b: "give", c: 1, at: "camp", n: 3, ids: [18], k: 15, r: [[46, 1], [29, 1]], name: "Bring us 3 bandages" },
        c_pills: { b: "give", c: 1, at: "camp", n: 1, ids: [46], k: 15, r: [[14, 1], [1, 1]], name: "Bring us antibiotics" },
        c_wood: { b: "give", c: 1, at: "camp", n: 3, ids: [50], k: 10, r: [[24, 1], [34, 1], [2, 1]], name: "Bring us 3 woodpiles" },
        c_meat: { b: "give", c: 1, at: "camp", n: 3, ids: [60], k: 10, r: [[54, 1], [3, 1]], name: "Bring us 3 raw meat" },
        c_smokes: { b: "give", c: 1, at: "camp", n: 1, ids: [120], k: 10, r: [[25, 1], [6, 1]], name: "Bring us cigarettes" }
    };
    var UN_KINDS = Object.keys(MK).filter(function (k) { return MK[k].u; }), CAMP_KINDS = Object.keys(MK).filter(function (k) { return MK[k].c; }), KARMAS = {};
    Object.keys(MK).forEach(function (k) { if (MK[k].name) JOBNAME[k] = MK[k].name; KARMAS[MK[k].k || CFG.job.karma] = 1; }); [CFG.karma, CFG.quest.karma, CFG.job.karma].forEach(function (k) { KARMAS[k] = 1; });
    function baseOf(k) { return (MK[k] && MK[k].b) || k; }
    function needOf(k) { var K = MK[k] || {}; return K.n || CFG.job[baseOf(k)] || 1; }
    function guardOf(k) { var K = MK[k] || {}; return baseOf(k) === "bandits" || K.g === "band" ? "band" : "zed"; }
    function bandish(k) { var K = MK[k] || {}; return guardOf(k) === "band" || K.m === "band"; }
    function noPlace(q) { return q.kind === "anger" || baseOf(q.kind) === "hunt"; }
    function huntCount(p, k) { var c = (MK[k] || {}).m === "band" ? p.kb : p.kz; return c === undefined || c === null || !isFinite(c) ? undefined : Number(c); }
    // may this survivor get it here: its island, the Bell flying, a bandit (Bob) never gets the bandit kinds
    function kindOk(r, k, bob) { var K = MK[k]; if (!K) return false; if (K.lv && num(r, "CurrentLevel") < K.lv) return false; if (K.b === "bell" && !(num(r, "CurrentLevel") >= 4 && window.MDZBell && MDZBell.callFoe)) return false; return !(bob && (K.b === "bell" || bandish(k))); }
    // where: a hunt where the survivor is (it has no place); "at the camp" the camp survivor nearest; else a town at its distance (jobSite)
    function siteFor(r, k, p, who) { var K = MK[k] || {}, B = baseOf(k), d = K.d || (K.c ? CAMP_D : null); if (!p) return null; if (B === "hunt") return { x: p.x, y: p.y };
        if (K.at === "camp") { var cb = campNear(r, p.x, p.y); return cb ? { x: cb.x, y: cb.y } : null; } return jobSite(r, p, d && d[0], d && d[1]); }
    // what the UN leader says asking it: round 74's own line by the rule; the new rules' (LINES2): a hunt, a delivery, a scouting walk
    function jobLine(k) { var K = MK[k] || {}, B = baseOf(k); if (L_JOB[k] !== undefined) return L_JOB[k]; if (B === "hunt") return K.m === "band" ? 101 : 100; if (B === "give") return 102; if (B === "hold" && K.w === 0) return 103; return L_JOB[B] !== undefined ? L_JOB[B] : L_Q.ask; }
    // the ground items of those ids within R px (family t1033 "simple ground items": v2 = the item id, v3 = its container, 0 on the ground) - only while
    // somebody stands at a drop point, once a second
    function famV(t, fam, vi) { return t.ro && fam.Vf >= 0 && t.ro[fam.Vf] !== undefined ? t.ro[fam.Vf] + vi : -1; }
    function groundItems(r, x, y, R, ids) { var F = r.S[1033], out = [], want = {}; if (!F || !F.fg || !ids.length) return out; ids.forEach(function (i) { want[i] = 1; });
        F.fg.forEach(function (tp) { var q = tp && tp.q; if (!q || !q.length) return; var k2 = famV(tp, F, 2), k3 = famV(tp, F, 3); if (k2 < 0) return;
            for (var i = 0; i < q.length; i++) { var o = q[i]; if (Math.abs(o.x - x) > R || Math.abs(o.y - y) > R || Math.hypot(o.x - x, o.y - y) > R) continue; if (!want[Number(o.cc[k2])] || k3 >= 0 && Number(o.cc[k3]) !== 0 || o.__mdzRemoteVisual || o.visible === false) continue; out.push(o); } });
        return out; }
    // (12-23 Q50) a camp's reward: its goods (Spawn_drop, the host's ground items - every machine sees them) beside the survivor; a camp's supply: at the place
    function campGift(r, p, list, L) { var a = 1.2, x = Math.round(p.x + 40), y = Math.round(p.y), i; for (i = 0; i < 8; i++, a += 0.785) { x = Math.round(p.x + Math.cos(a) * 50); y = Math.round(p.y + Math.sin(a) * 44); if (L.every(function (q) { return Math.hypot(q[0] - x, q[1] - y) > 50; })) break; } L.push([x, y]);
        var j = 0; (list || []).forEach(function (it) { for (var n = 0; n < Math.min(4, it[1] || 1); n++, j++) call("Spawn_drop", [it[0], x + (j % 3) * 9 - 9, y + Math.floor(j / 3) * 8]); }); U.gifts = (U.gifts || 0) + 1; }
    function stash(r, q, K, L) { campGift(r, { x: q.x, y: q.y }, K.r || CAMP_GIFT, L); }

    function track(m) { if (!m || !OBJ[m.stage]) { TR = null; return; } m.at = Date.now(); TR = m; U.track = m; }
    function objective(q) { if (q.kind === "rescue") return tr(OBJ[q.stage] || ""); if (q.kind === "anger") return tr("Kill 3 bandits or earn 120 karma"); var K = MK[q.kind] || {}, B = baseOf(q.kind);
        if (B === "supply" && q.stage === "take" && (q.c || q.camp)) return tr("Pick up the stash");   // (12-23 Q50: a camp's stash is their goods, not a UN crate)
        return tr(K.o && K.o[q.stage] || JOBOBJ[B + "." + q.stage] || (q.stage === "go" ? "Go to the marked place" : "Clear the area")); }
    function jobView(q) { var v = { id: q.id, kind: q.kind, stage: q.stage, x: Math.round(q.fx || q.cx || q.x), y: Math.round(q.fy || q.cy || q.y), g: q.g }; if (q.camp) v.c = 1; if (q.stage === "clear" || q.stage === "hunt") { v.n = Math.max(0, q.need - q.kills); v.of = q.need; } if (q.stage === "give") { v.n = Math.max(0, q.need - (q.got || 0)); v.of = q.need; } if (q.stage === "hold") v.s = Math.max(0, Math.round(q.left / 1000)); return v; }
    function angerView(id, b, k) { var A = U.anger[id]; return A ? { id: -1, kind: "anger", stage: "on", b: Math.max(0, Math.min(CFG.trust.bandits, b - A.b)), k: Math.max(0, Math.min(CFG.trust.karma, k - A.k)) } : null; }
    // what this survivor has to do now (the clients': what the host told)
    function missions(r) {
        var L = []; if (TR && TR.stage !== "done" && TR.stage !== "fail") L.push({ id: 0, kind: "rescue", stage: TR.stage, n: TR.stage === "clear" ? TR.n : undefined, x: TR.x, y: TR.y, g: U.rescueG });
        if (role() === "client") return L.concat((U.remote || []).filter(function (q) { return q && JOBNAME[q.kind]; })); U.jobs.forEach(function (q) { if (q.who.me) L.push(jobView(q)); }); var A = angerView("me", num(r, BK), repute(r)); if (A) L.push(A); return L;
    }
    U.list = function () { var r = rt(); return inMap(r) ? missions(r) : []; };
    function detail(q, p) {
        if (q.kind === "anger") return tr("Bandits") + ": " + q.b + "/" + CFG.trust.bandits + "   " + tr("Karma") + ": +" + q.k + "/" + CFG.trust.karma;
        var t = q.stage === "hold" ? tr("Time left") + ": " + Math.floor(q.s / 60) + ":" + ("0" + q.s % 60).slice(-2) + "   " : q.n !== undefined ? tr(q.stage === "give" ? "Items left" : bandish(q.kind) ? "Bandits left" : "Infected left") + ": " + q.n + "   " : ""; return noPlace(q) ? t.trim() : t + Math.max(1, Math.round(Math.hypot(q.x - p.x, q.y - p.y) / 16)) + " m"; }
    // ---- (12-23 Q30, the user: "the UI for UN missions is also not native and not layered in HUD") the plate, its folded button, the offer / camp
    // cards and the notebook's Missions page are the game's own objects now (they were HTML over the game): on the HUD layers - GUI_controls (the
    // plate, the button: under the game's menus, dialogs, inventory and death screen), GUI_overs (the cards), GUI_elements (the page, over the
    // notebook's paper t610) - in the layer's units, so they scale with the HUD (the GUI Scale, the screen) as the portrait and the bars do.
    // Pieces: the Options window frame (t1613, nine pieces of UI_Window_lable_bg - patch 97za), the UI kit's text t1464 (Times New Roman) and
    // UNHUD (patch 97zzz-r79u N: images/mdz_r79/un_hud.png - stars, item icons, boxes, the wood button's caps, 16 way arrows, a dashed line).
    // The giver's portrait: its own doll pieces (their types, animation, dye: MDZDye draws an instance's __dye). Taps: a button's box takes the
    // touch / click before the game sees it (window, capture); a card / the page takes every touch on it.
    var HF = { STAR: 0, CAMP: 1, MRE: 2, CIG: 3, AMMO: 4, PBOX: 5, IBOX: 6, WOOD: 7, WOOD_DN: 10, ARROW: 13, DASH: 29 }, OFFER_ICON = { mre: HF.MRE, cig: HF.CIG, ammo: HF.AMMO };
    var INK = { title: "rgb(29,79,128)", bad: "rgb(138,31,20)", text: "rgb(34,28,22)", dim: "rgb(60,50,39)", done: "rgb(44,90,28)", wood: "rgb(241,234,217)", woodBad: "rgb(255,179,160)" };
    var NK = { r: null, ty: null, sets: {}, btns: [], press: null, ctx: null, doll: {}, wrap: {} };
    function nkTypes(r) { if (NK.r === r && NK.ty) return NK.ty; var ty = { txt: r.S[1464] || null, hud: null, win: null };
        r.S.forEach(function (T) { var a = T && T.qd && T.qd[0], f = a && a.frames && a.frames[0], src = f && f.N && String(f.N.src || ""); if (!src) return;
            if (!ty.hud && /mdz_r79\/un_hud\.png/.test(src)) ty.hud = T; else if (!ty.win && /UI_Window_lable_bg\.png/.test(src) && a.frames.length === 9) ty.win = T; });
        NK.r = r; NK.ty = ty.hud && ty.win && ty.txt ? ty : null; return NK.ty; }
    function nkLayer(r, nm) { var L = null; (r.wa.ua || []).forEach(function (l) { if (l.name === nm) L = l; }); return L; }
    function nkSA() { return typeof MDZ_SPRITE_ACTS === "function" ? MDZ_SPRITE_ACTS() : null; }
    function nkAlive(r, it) { return it && it.o && it.o.uid === it.uid && r.tj(it.uid) === it.o; }
    // a set: its pieces by key, made in the order asked (a change of its shape - sig - makes them again, in order: the window under the text)
    function nkBegin(r, name, sig) { var S = NK.sets[name] || (NK.sets[name] = { items: {}, sig: null, used: {} });
        var dead = false; for (var k in S.items) if (!nkAlive(r, S.items[k])) { dead = true; break; }
        if (dead || S.sig !== sig) nkClear(r, name); S.sig = sig; S.used = {}; S.r = r; return S; }
    function nkEnd(r, name) { var S = NK.sets[name]; if (!S) return; for (var k in S.items) if (!S.used[k]) { var it = S.items[k]; if (nkAlive(r, it)) try { r.$e(it.o); } catch (e) { } delete S.items[k]; } }
    function nkClear(r, name) { var S = NK.sets[name]; if (!S) return; for (var k in S.items) { var it = S.items[k]; if (r && nkAlive(r, it)) try { r.$e(it.o); } catch (e) { } } S.items = {}; S.sig = null;
        NK.btns = NK.btns.filter(function (b) { return b.set !== name; }); }
    function nkClearAll(r) { for (var n in NK.sets) nkClear(r, n); NK.btns = []; }
    function nkGet(r, S, key, T, L) { var it = S.items[key]; S.used[key] = 1; if (nkAlive(r, it) && it.o.C === L) return it.o; if (it && nkAlive(r, it)) try { r.$e(it.o); } catch (e) { }
        var o = null; try { o = r.Yn(T, L, -5000, -5000); } catch (e) { U.err = "nk: " + e; } if (!o) return null; if (o.cc && o.cc.length) o.cc[0] = 1; o.__unHud = 1; S.items[key] = { o: o, uid: o.uid }; return o; }
    function nkPut(o, x, y, w, h) { var ch = false; if (Math.abs(o.x - x) > 0.01 || Math.abs(o.y - y) > 0.01) { o.x = x; o.y = y; ch = true; } if (w !== undefined && (Math.abs(o.width - w) > 0.01 || Math.abs(o.height - h) > 0.01)) { o.width = w; o.height = h; ch = true; }
        if (o.visible === false) { o.visible = true; ch = true; } if (ch) o.P && o.P(); }
    function nkFrame(o, f) { var k = o.uid + ":" + f; if (o.__unF === k) return; o.__unF = k; var SA = nkSA(); try { if (SA && SA.QB) SA.QB.call(o, f); } catch (e) { } }
    function nkSpr(r, S, key, L, f, x, y, w, h) { var o = nkGet(r, S, key, NK.ty.hud, L); if (!o) return null; nkFrame(o, f); nkPut(o, x, y, w, h); return o; }
    // the window: the frame's nine pieces (corners c x c)
    function nkWin(r, S, key, L, x, y, w, h, c) { var xs = [x, x + c, x + w - c], ws = [c, w - 2 * c, c], ys = [y, y + c, y + h - c], hs = [c, h - 2 * c, c];
        for (var i = 0; i < 9; i++) { var o = nkGet(r, S, key + i, NK.ty.win, L); if (!o) return; nkFrame(o, i); nkPut(o, xs[i % 3], ys[Math.floor(i / 3)], ws[i % 3], hs[Math.floor(i / 3)]); } }
    // a text (t1464: its origin top left): px = the font's size in the layer's units; align 0 left / 1 centre; valign 0 top / 1 middle
    function nkTxt(r, S, key, L, text, x, y, w, h, px, ink, bold, align, valign) { var o = nkGet(r, S, key, NK.ty.txt, L); if (!o) return null; var pt = Math.max(4, Math.round(px * 0.75 * 10) / 10), st = bold ? "bold" : "", ch = false;
        if (o.text !== text) { o.text = text; ch = true; } if (o.ng !== pt || o.pj !== st || o.Wg !== "Times New Roman") { o.ng = pt; o.pj = st; o.Wg = "Times New Roman"; o.font = (st ? st + " " : "") + pt + "pt Times New Roman"; ch = true; }
        if (o.color !== ink) { o.color = ink; ch = true; } if (o.Wf !== (align || 0)) { o.Wf = align || 0; ch = true; } if (o.Bg !== (valign || 0)) { o.Bg = valign || 0; ch = true; } if (ch) { o.Xc = true; r.X = true; }
        var wk = text + "|" + Math.round(w) + "|" + pt + "|" + st; if (!ch && !o.Xc && o.qc && o.qc.length && Math.abs(o.width - w) < 0.5) NK.wrap[wk] = o.qc.length;   // (the lines the Text drew: .qc)
        nkPut(o, x, y, w, h); return o; }
    // the lines a text takes at a width (the Text's own word wrap; its line = the font's px + 4)
    function nkLines(text, w, px, bold) { var known = NK.wrap[text + "|" + Math.round(w) + "|" + Math.max(4, Math.round(px * 0.75 * 10) / 10) + "|" + (bold ? "bold" : "")]; if (known) return known; var c = NK.ctx || (NK.ctx = document.createElement("canvas").getContext("2d")), pt = Math.max(4, Math.round(px * 0.75 * 10) / 10); c.font = (bold ? "bold " : "") + pt + "pt Times New Roman";
        var n = 0, ww = w * 0.92; String(text).split("\n").forEach(function (para) { var line = "", words = para.split(" "); n++; words.forEach(function (wd) { var t = line ? line + " " + wd : wd; if (line && c.measureText(t).width > ww) { n++; line = wd; } else line = t; }); }); return n; }
    // (the Text's line: its font's px + 4 - in device pixels: in the layer's units (zoom z) ceil(px * z) / z + 4 / z; one unit spare)
    function nkLH(px) { var z = NK.z > 0 ? NK.z : 1; return (Math.ceil(Math.max(4, Math.round(px * 0.75 * 10) / 10) / 72 * 96 * z) + 4) / z + 1; }
    // a wood button (left cap, middle, right cap; pressed while held) with its caption, and its box for the taps
    function nkWood(r, S, key, L, label, x, y, w, h, px, fn, bad, lit) { var dn = lit || NK.press && NK.press.set === S.name && NK.press.key === key, f0 = dn ? HF.WOOD_DN : HF.WOOD, cap = Math.max(3, Math.round(6 * h / 29));
        nkSpr(r, S, key + "l", L, f0, x, y, cap, h); nkSpr(r, S, key + "m", L, f0 + 1, x + cap, y, w - 2 * cap, h); nkSpr(r, S, key + "r", L, f0 + 2, x + w - cap, y, cap, h);
        nkTxt(r, S, key + "t", L, label, x + 2, y + (dn ? 1 : 0), w - 4, h - 2, px, bad ? INK.woodBad : INK.wood, true, 1, 1);
        NK.btns.push({ set: S.name, key: key, L: L, x: x, y: y, w: w, h: h, fn: fn, label: label, px: px }); }
    function nkAbsorb(S, L, x, y, w, h) { NK.btns.push({ set: S.name, key: "", L: L, x: x, y: y, w: w, h: h, fn: null }); }
    // the giver's look: its doll pieces, whole, centred in the box (b = the box's side)
    function nkDoll(r, S, key, L, g, cx, cy, b) { var parts = (g && g.p) || (g && g.t ? [[g.t, g.a, 0]] : []), SA = nkSA(), n = 0;
        parts.forEach(function (p, i) { var T = NK.doll[p[0]] || (NK.doll[p[0]] = r.S.find(function (t) { return t && t.name === p[0]; })), a = T && (T.qd || []).find(function (q) { return q && q.name === p[1]; }), fr = a && a.frames && a.frames[0]; if (!fr || !fr.width) return;
            var o = nkGet(r, S, key + i, T, L); if (!o) return; var k2 = o.uid + ":" + p[1]; if (o.__unA !== k2) { o.__unA = k2; try { if (SA && SA.PB) SA.PB.call(o, p[1], 0); if (SA && SA.QB) SA.QB.call(o, 0); } catch (e) { } }
            if (o.da) o.da.forEach(function (d) { if (d && "Gb" in d) d.Gb = null; }); o.__dye = p[2] || 0; o.__mdzPuppet = 0; var k = b * 1.15 / Math.max(fr.width, fr.height), w = fr.width * k, h = fr.height * k;
            nkPut(o, cx - w / 2 + fr.Mc * w, cy - h / 2 + fr.Nc * h + b * 0.12, w, h); n++; }); return n; }
    function lookFor(g) { if (g && g.p) return g; var b = U.T && U.T.q && U.T.q.find(function (o) { return o.x > 0; }); var l = b && lookOf(b); return l && l.p ? l : g; }
    function nkArrow(a) { var k = ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16; return HF.ARROW + k; }
    // taps: the window sees them first (capture); one on a button / card / the page never reaches the game
    function nkHit(e) { var c = document.getElementById("c2canvas") || document.querySelector("canvas"), k = c && c.getBoundingClientRect(); if (!k || !NK.btns.length) return null;
        var t = e.changedTouches && e.changedTouches[0] || e, px = t.clientX, py = t.clientY; if (!isFinite(px)) return null; var hit = null;
        NK.btns.forEach(function (b) { var L = b.L; if (!L || !(L.Ha > L.Ca)) return; var x = L.Ca + (px - k.left) / k.width * (L.Ha - L.Ca), y = L.Da + (py - k.top) / k.height * (L.Ga - L.Da); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && (!hit || b.fn && !hit.fn)) hit = b; }); return hit; }
    function nkOn(e) { var b = nkHit(e), down = /down|start/.test(e.type); if (b || NK.press) { var tl = U.taps || (U.taps = []); tl.push(e.type + ":" + (b ? b.set + "." + b.key : "-")); if (tl.length > 12) tl.shift(); } if (!b && !(NK.press && !down)) return; e.stopPropagation(); e.stopImmediatePropagation && e.stopImmediatePropagation(); if (e.cancelable && e.type !== "pointerdown") e.preventDefault();
        if (down) { if (b && b.fn) NK.press = { set: b.set, key: b.key, at: Date.now() }; return; }
        if (/up|end/.test(e.type)) { var p = NK.press; NK.press = null; if (p && b && b.fn && b.set === p.set && b.key === p.key && Date.now() - (NK.firedAt || 0) > 250) { NK.firedAt = Date.now(); try { b.fn(); } catch (er) { U.err = "nk tap: " + er; } } } }
    ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"].forEach(function (n) { window.addEventListener(n, nkOn, { capture: true, passive: false }); });
    U.hud = function () { var out = {}; for (var n in NK.sets) { var S = NK.sets[n], c = 0; for (var k in S.items) if (S.items[k].o && S.items[k].o.uid === S.items[k].uid) c++; if (c) out[n] = c; } return { sets: out, buttons: NK.btns.filter(function (b) { return b.fn; }).map(function (b) { return { set: b.set, key: b.key, layer: b.L.name, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }; }) }; };
    // a button's middle on the screen (for tests: clicked with the real mouse / touch)
    U.hudButton = function (set, key) { var b = NK.btns.filter(function (q) { return q.set === set && q.key === key && q.fn; })[0], c = document.getElementById("c2canvas"), k = c && c.getBoundingClientRect(); if (!b || !k) return null; var L = b.L;
        return { x: k.left + (b.x + b.w / 2 - L.Ca) / (L.Ha - L.Ca) * k.width, y: k.top + (b.y + b.h / 2 - L.Da) / (L.Ga - L.Da) * k.height }; };
    // (tests) a set on the screen: the box of its pieces (screen px), the UNHUD frames and the texts by key, its buttons (do their words fit)
    U.hudInfo = function (name) { var S = NK.sets[name], c = document.getElementById("c2canvas"), k = c && c.getBoundingClientRect(), r = rt(); if (!S || !k || !r) return null; var box = null, fr = {}, tx = {}, dn = 0;
        for (var key in S.items) { var it = S.items[key], o = it.o; if (!nkAlive(r, it) || !o.C) continue; var L = o.C, X = function (v) { return k.left + (v - L.Ca) / (L.Ha - L.Ca) * k.width; }, Y = function (v) { return k.top + (v - L.Da) / (L.Ga - L.Da) * k.height; };
            var b = [X(o.x - o.width * (o.Mc || 0)), Y(o.y - o.height * (o.Nc || 0))]; b.push(b[0] + o.width / (L.Ha - L.Ca) * k.width, b[1] + o.height / (L.Ga - L.Da) * k.height);
            if (/^(m\d+_)?d\d+$/.test(key) && o.visible !== false) dn++;   // (the giver's portrait: its doll pieces d0, d1 ... - a page row's m0_d0 ...)
            if (/^w\d$/.test(key)) box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b; if (o.type === NK.ty.hud) fr[key] = o.Y; if (typeof o.text === "string") { tx[key] = o.text; (U.textDbg || (U.textDbg = {}))[name + "." + key] = { h: Math.round(o.height), w: Math.round(o.width), pt: o.ng, lines: o.qc ? o.qc.length : null, lh: o.qc && o.qc[0] ? Object.keys(o.qc[0]).map(function (q) { return q + "=" + (typeof o.qc[0][q] === "number" ? Math.round(o.qc[0][q]) : typeof o.qc[0][q]); }).join(" ") : null }; } }
        return { box: box && box.map(Math.round), doll: dn, frames: fr, texts: tx, buttons: NK.btns.filter(function (q) { return q.set === name && q.fn; }).map(function (q) { return { key: q.key, label: q.label, fit: nkW(q.label, q.px) <= q.w - 4 }; }) }; };
    function clearUi() { var r = rt(); nkClear(r, "plate"); nkClear(r, "fold"); nkClear(r, "page"); }
    try { U.folded = localStorage.getItem("mdz_un_fold") === "1"; } catch (e) { }
    function fold(v) { U.folded = !!v; try { localStorage.setItem("mdz_un_fold", v ? "1" : "0"); } catch (e) { } }
    U.fold = fold; U.openBook = function () { call("mp_key_missions", []); };
    // the plate: under the portrait / the car bars (round 78 A10), on the left edge
    function plateTop(r, L) { var y = L.Da + 124, b = barsBottomL(r, L); return b ? Math.max(y, b + 8) : y; }
    function drawTrack(r, t) {
        if (TR && (t - TR.at > (TR.stage === "done" || TR.stage === "fail" ? 7000 : 9000))) { TR = null; U.track = null; } if (U.endNote && t - U.endNote.at > 7000) U.endNote = null;
        var L = missions(r), p = me(r), open = bookPage(r), busy = open || num(r, "Pad_on") === 1 || num(r, "Inventory_opened") === 1 || num(r, "helpmenu_on") === 1, end = TR && (TR.stage === "done" || TR.stage === "fail") ? { kind: "rescue", stage: TR.stage } : U.endNote;
        var ty = nkTypes(r), Lc = ty && nkLayer(r, "GUI_controls"); if (Lc) NK.z = Lc.Lc() || 1; NK.btns = NK.btns.filter(function (b) { return b.set !== "plate" && b.set !== "fold" && b.set !== "page"; });
        if (!ty || !Lc) { U.hudErr = "no native types (patch 97zzz-r79u N)"; return; }
        drawPage(r, L, p, open);
        if (!L.length && !end || busy || !p) { nkClear(r, "plate"); nkClear(r, "fold"); return; }
        var x0 = Lc.Ca + 8, y0 = plateTop(r, Lc);
        if (U.folded && !end) {   // the small button: how many there are; opens the book
            nkClear(r, "plate"); var cs = L.every(function (o) { return o.c; }), F = nkBegin(r, "fold", "f"); F.name = "fold";
            nkWin(r, F, "w", Lc, Lc.Ca - 4, y0, 72, 54, 14); nkSpr(r, F, "s", Lc, cs ? HF.CAMP : HF.STAR, Lc.Ca + 10, y0 + 16, 20, 18); nkTxt(r, F, "n", Lc, String(L.length), Lc.Ca + 32, y0 + 8, 30, 38, 22, INK.title, true, 1, 1);
            NK.btns.push({ set: "fold", key: "open", L: Lc, x: Lc.Ca - 4, y: y0, w: 72, h: 54, fn: U.openBook }); nkEnd(r, "fold"); return; }
        nkClear(r, "fold");
        var q = end || L.filter(function (o) { return o.id === U.tracked; })[0] || L[0], bad = q.kind === "anger", W = 330, IN = 16, PB = 60, tx = x0 + IN + PB + 8, tw = x0 + W - IN - tx;
        var title = tr(end ? (end.c ? "Camp mission" : "UN mission") : L.length > 1 ? "Missions" : q.c ? "Camp mission" : "UN mission") + (L.length > 1 && !end ? " (" + L.length + ")" : "");
        var obj = end ? tr(OBJ[end.stage]) : bad ? tr(JOBNAME.anger) : objective(q), det = end ? "" : detail(q, p), OPX = 18, TPX = 25, lo = nkLines(obj, tw, OPX, true), ld = end ? 0 : nkLines(det, tw - 22, OPX, true);
        var hTitle = 30, hObj = lo * nkLH(OPX), hDet = ld * nkLH(OPX), H = Math.max(IN + PB + IN, IN + hTitle + hObj + (ld ? hDet + 4 : 0) + IN);
        var P = nkBegin(r, "plate", [end ? 1 : 0, bad ? 1 : 0, lo, ld, q.c ? 1 : 0].join(",")); P.name = "plate";
        nkWin(r, P, "w", Lc, x0, y0, W, H, 20);
        nkSpr(r, P, "pb", Lc, HF.PBOX, x0 + IN - 2, y0 + IN - 2, PB, PB); nkDoll(r, P, "d", Lc, lookFor(q.g), x0 + IN - 2 + PB / 2, y0 + IN - 2 + PB / 2, PB - 8);
        nkSpr(r, P, "st", Lc, q.c ? HF.CAMP : HF.STAR, tx, y0 + IN + 3, 20, 18);   // (q = the end note when it ended: its c, 12-23 Q50)
        nkTxt(r, P, "ti", Lc, title, tx + 25, y0 + IN - 4, tw - 25 - 44, hTitle, TPX, bad ? INK.bad : INK.title, false, 0, 1);
        nkWood(r, P, "hide", Lc, "\u00AB", x0 + W - IN - 38, y0 + IN - 6, 40, 30, 22, function () { fold(true); });
        nkTxt(r, P, "o", Lc, obj, tx, y0 + IN + hTitle, tw, hObj, OPX, end ? (end.stage === "done" ? INK.done : INK.bad) : INK.text, true, 0, 0);
        if (ld) { var np = noPlace(q); nkSpr(r, P, "ar", Lc, np ? (q.c ? HF.CAMP : HF.STAR) : nkArrow(Math.atan2(q.y - p.y, q.x - p.x)), tx, y0 + IN + hTitle + hObj + 4 + (nkLH(OPX) - 16) / 2, 16, np ? 15 : 16); nkTxt(r, P, "dt", Lc, det, tx + 22, y0 + IN + hTitle + hObj + 4, tw - 22, hDet, OPX, INK.dim, true, 0, 0); }
        nkEnd(r, "plate");
    }
    // the book's paper (t610, the GUI layer; the page is the tab's when $pad_page_now is 5): the writing area in the layer's units
    function bookPage(r) { var q = r.S[610] && r.S[610].q[0]; if (!q || num(r, "pad_page_now") !== 5 || q.visible === false || !q.C) return null;
        var w = q.width, h = q.height, x0 = q.x - 0.4234 * w, y0 = q.y - 0.5081 * h; return { x: x0 + 0.1 * w, y: y0 + 0.225 * h, w: 0.7 * w, h: 0.67 * h, C: q.C }; }
    function drawPage(r, L, p, box) {
        var Le = nkLayer(r, "GUI_elements"); if (!box || !p || !Le) { nkClear(r, "page"); return; } NK.z = Le.Lc() || 1;
        var EM = box.w / 17, PX = EM, BH = Math.max(26, EM * 2.1), PBX = Math.round(EM * 3.2), lh = nkLH(PX), gap = EM * 0.6;
        var rows = L.map(function (q, i) { var tw = box.w - PBX - EM * 0.6, name = tr(JOBNAME[q.kind]), ob = objective(q), dt = detail(q, p), ln = nkLines(name, tw - 18, PX, true), lo = nkLines(ob, box.w, PX, true), ld = nkLines(dt, box.w - 18, PX, true);
            var hh = Math.max(PBX, ln * lh), h = hh + (lo + ld) * lh + BH + gap * 2; return { q: q, i: i, name: name, ob: ob, dt: dt, ln: ln, lo: lo, ld: ld, hh: hh, h: h }; });
        // the pages of the list (what fits the paper; the last line: the page's buttons)
        var pages = [[]], used = 0, room = box.h - BH - gap; rows.forEach(function (w) { if (used + w.h > room && pages[pages.length - 1].length) { pages.push([]); used = 0; } pages[pages.length - 1].push(w); used += w.h; });
        var pn = Math.max(0, Math.min(pages.length - 1, U.pageN || 0)); U.pageN = pn; var show = pages[pn];
        var key = L.map(function (q) { return q.id + q.kind; }).join(",") + "|" + U.tracked + "|" + U.folded + "|" + pn + "|" + show.map(function (w) { return w.ln + "." + w.lo + "." + w.ld; }).join(",") + "|" + Math.round(box.x) + "," + Math.round(box.y);
        var S = nkBegin(r, "page", key); S.name = "page"; nkAbsorb(S, Le, box.x, box.y, box.w, box.h);
        if (!L.length) nkTxt(r, S, "none", Le, tr("No active missions. UN patrols and survivor camps offer them."), box.x, box.y + gap, box.w, box.h * 0.5, PX, INK.text, true, 0, 0);
        var y = box.y;
        show.forEach(function (w, j) { var q = w.q, k = "m" + w.i + "_", on = !U.folded && (U.tracked === q.id || (U.tracked === undefined || U.tracked === null || !L.some(function (o) { return o.id === U.tracked; })) && !w.i), x = box.x;
            if (j) nkSpr(r, S, k + "sep", Le, HF.DASH, x, y, box.w, 2); y += gap;
            nkSpr(r, S, k + "pb", Le, HF.PBOX, x, y, PBX, PBX); nkDoll(r, S, k + "d", Le, lookFor(q.g), x + PBX / 2, y + PBX / 2, PBX - 6);
            var nx = x + PBX + EM * 0.6; nkSpr(r, S, k + "st", Le, q.c ? HF.CAMP : HF.STAR, nx, y + (lh - 12) / 2, 13, 12);
            nkTxt(r, S, k + "n", Le, w.name, nx + 18, y, box.x + box.w - nx - 18, w.ln * lh, PX, q.kind === "anger" ? INK.bad : INK.title, true, 0, 0); y += w.hh;
            nkTxt(r, S, k + "o", Le, w.ob, x, y, box.w, w.lo * lh, PX, INK.text, true, 0, 0); y += w.lo * lh;
            if (!noPlace(q)) nkSpr(r, S, k + "ar", Le, nkArrow(Math.atan2(q.y - p.y, q.x - p.x)), x, y + (lh - 11) / 2, 11, 11);
            nkTxt(r, S, k + "dt", Le, w.dt, x + (noPlace(q) ? 0 : 16), y, box.w - 16, w.ld * lh, PX, INK.dim, true, 0, 0); y += w.ld * lh + gap * 0.5;
            var b1 = tr(on ? "On screen" : "Show on screen"), bw1 = Math.min(box.w * 0.55, nkW(b1, PX) + EM * 2); nkWood(r, S, k + "show", Le, b1, x, y, bw1, BH, PX, function () { if (on) fold(true); else { U.tracked = q.id; fold(false); } }, false, on);
            if (q.id > 0) { var b2 = tr("Give up"), bw2 = Math.min(box.w * 0.4, nkW(b2, PX) + EM * 2); nkWood(r, S, k + "x", Le, b2, x + bw1 + EM * 0.5, y, bw2, BH, PX, function () { if (role() === "client") send("x|" + q.id); else dropJob(rt(), q.id, "me"); U.remote = (U.remote || []).filter(function (o) { return o.id !== q.id; }); }, true); }
            y += BH + gap * 0.5; });
        if (pages.length > 1) { var by = box.y + box.h - BH, bw = Math.max(BH * 1.4, EM * 3); nkWood(r, S, "prev", Le, "\u25C0", box.x, by, bw, BH, PX, function () { U.pageN = Math.max(0, pn - 1); }, false, pn === 0);
            nkTxt(r, S, "pg", Le, (pn + 1) + " / " + pages.length, box.x + bw, by, box.w - 2 * bw, BH, PX, INK.dim, true, 1, 1); nkWood(r, S, "next", Le, "\u25B6", box.x + box.w - bw, by, bw, BH, PX, function () { U.pageN = Math.min(pages.length - 1, pn + 1); }, false, pn === pages.length - 1); }
        nkEnd(r, "page");
    }
    function nkW(text, px) { var c = NK.ctx || (NK.ctx = document.createElement("canvas").getContext("2d")); c.font = "bold " + Math.max(4, Math.round(px * 0.75 * 10) / 10) + "pt Times New Roman"; return c.measureText(text).width; }
    // (round 78 A10, the user: "place it under the vehicle stats. as its blocking the vehicle stats such as gas and vehicle durability") the lowest
    // edge of the game's car bars / their icons (t469-471, t25, t26) while they show, in layer L's units: the plate (and its button) go below it
    var barsAt = 0, barsY = 0, barsL = null;
    function barsBottomL(r, L) { var t = Date.now(); if (t - barsAt < 250 && barsL === L) return barsY; barsAt = t; barsL = L; barsY = 0;
        [471, 469, 470, 25, 26].forEach(function (n) { (r.S[n] && r.S[n].q || []).forEach(function (o) { var C = o.C; if (o.visible === false || !C || !(C.Ga > C.Da) || !(o.opacity > 0.05)) return; o.la && o.la(); if (!o.ka) return;
            var f = (o.ka.bottom - C.Da) / (C.Ga - C.Da); if (f > 0 && f < 0.7) { var b = L.Da + f * (L.Ga - L.Da); if (b > barsY) barsY = b; } }); }); return barsY; }
    U.barsBottom = function () { var r = rt(), c = document.getElementById("c2canvas"), k = c && c.getBoundingClientRect(), L = r && nkLayer(r, "GUI_controls"); barsAt = 0; if (!L || !k) return 0; var b = barsBottomL(r, L); return b ? k.top + (b - L.Da) / (L.Ga - L.Da) * k.height : 0; };

    // ---- the offer's card: the game's window frame at the bottom, the game goes on behind it (the user, 2026-12-16: "use UI_Window_lable_bg for the
    // dialog offering"); its icon in the box, the words, Accept / No thanks (wood). The camp's choice (round 78 F6) the same card - on a short
    // screen a low strip under the game's dialog (its reward line and Ok stay in sight)
    var NAME = { mre: "MRE", cig: "Soviet Cigarettes", ammo: "5.56x45 Ammo" };
    function cardDraw(r, name, d) { NK.btns = NK.btns.filter(function (q) { return q.set !== name; }); var ty = nkTypes(r); if (!ty) return;
        // the camp's card belongs to the game's dialog (t848 on GUI_elements, its board t660): on that layer, made after it - over its edge
        var L = nkLayer(r, d.dialog ? "GUI_elements" : "GUI_overs"); if (!L) return; NK.z = L.Lc() || 1; var vw = L.Ha - L.Ca, k = document.getElementById("c2canvas"), cssH = k ? k.getBoundingClientRect().height : 600;
        var dlgB = 0, okB = 0, below = function (o) { if (o.visible === false || !o.C || !(o.C.Ga > o.C.Da)) return 0; o.la && o.la(); return o.ka ? L.Da + (o.ka.bottom - o.C.Da) / (o.C.Ga - o.C.Da) * (L.Ga - L.Da) : 0; };
        if (d.dialog) { (r.S[660] && r.S[660].q || []).forEach(function (o) { if (o.C && o.C.name === "GUI_elements") dlgB = Math.max(dlgB, below(o)); }); (r.S[630] && r.S[630].q || []).forEach(function (o) { if (Number(o.cc[0]) === 160) okB = Math.max(okB, below(o)); }); }
        var strip = !!d.strip && cssH <= 430, M = null;
        var lay = function (strip, fit) { var m = { strip: strip, fit: fit }; m.W = Math.min(strip ? 760 : 620, vw * 0.94); m.IB = (strip ? 36 : 70) * fit; m.BW = strip ? 0 : 172 * Math.max(fit, 0.8); m.TPX = (strip ? 17 : 26) * fit; m.BPX = (strip ? 15 : 18) * fit; m.BH = (strip ? 30 : 44) * fit; m.BF = (strip ? 16 : 21) * fit; m.PAD = (strip ? 10 : 34) * fit;
            m.body = strip && d.bodyShort ? d.bodyShort : d.body; m.tw = m.W - 36 - m.IB - 14 - (strip ? 0 : m.BW + 10); m.bws = strip ? d.btns.map(function (b) { return nkW(tr(b[0]), m.BF) + 26 * fit; }) : null;
            if (strip) m.tw -= m.bws.reduce(function (a, b) { return a + b + 6; }, 0); m.lb = nkLines(m.body, m.tw, m.BPX, true);
            m.H = strip ? Math.max(m.IB, nkLH(m.TPX) + m.lb * nkLH(m.BPX)) + m.PAD : Math.max(m.IB + 8, 2 * m.BH + 8, nkLH(m.TPX) + m.lb * nkLH(m.BPX)) + m.PAD; return m; };
        // where: the card 140 units over the bottom, below the dialog's board when there is one; no room there - the strip, down to the Ok
        M = lay(strip, 1); var y0 = strip ? L.Ga - M.H - 2 : L.Ga - 140 - M.H;
        if (!strip && dlgB) { y0 = Math.max(y0, dlgB + 6); if (y0 + M.H > L.Ga - 4) { strip = true; M = lay(true, 1); } }
        if (strip) { var top = okB ? okB + 3 : -1e9; for (var pass = 0; pass < 3; pass++) { if (L.Ga - M.H - 2 >= top) break; M = lay(true, Math.max(0.55, M.fit * (L.Ga - 2 - top) / M.H)); } y0 = Math.max(L.Ga - M.H - 2, dlgB && dlgB + 4 <= L.Ga - M.H - 2 ? dlgB + 4 : -1e9); }
        var W = M.W, H = M.H, IB = M.IB, x0 = L.Ca + (vw - W) / 2, S = nkBegin(r, name, [M.lb, strip ? 1 : 0, d.icon, Math.round(W), Math.round(M.fit * 20), L.name].join(",")); S.name = name;
        nkAbsorb(S, L, x0, y0, W, H); nkWin(r, S, "w", L, x0, y0, W, H, strip ? Math.round(12 * Math.max(M.fit, 0.75)) : 20); var ix = x0 + 18, iy = y0 + (H - IB) / 2;
        nkSpr(r, S, "ib", L, HF.IBOX, ix, iy, IB, IB); var big = d.icon === HF.STAR || d.icon === HF.CAMP, iw = big ? IB * 0.55 : IB * 0.72, ih = big ? iw * 12 / 13 : iw; nkSpr(r, S, "ic", L, d.icon, ix + (IB - iw) / 2, iy + (IB - ih) / 2, iw, ih);
        var tx = ix + IB + 14, ty0 = y0 + (H - nkLH(M.TPX) - M.lb * nkLH(M.BPX)) / 2; nkTxt(r, S, "ti", L, d.title, tx, ty0, M.tw, nkLH(M.TPX), M.TPX, INK.title, false, 0, 0); nkTxt(r, S, "b", L, M.body, tx, ty0 + nkLH(M.TPX), M.tw, M.lb * nkLH(M.BPX), M.BPX, INK.text, true, 0, 0);
        if (strip) { var bx = x0 + W - 18; for (var i = d.btns.length - 1; i >= 0; i--) { bx -= M.bws[i]; nkWood(r, S, "b" + i, L, tr(d.btns[i][0]), bx, y0 + (H - M.BH) / 2, M.bws[i], M.BH, M.BF, d.btns[i][1], !!i); bx -= 6; } }
        else d.btns.forEach(function (b, i) { nkWood(r, S, "b" + i, L, tr(b[0]), x0 + W - 18 - M.BW, y0 + H / 2 - M.BH - 3 + i * (M.BH + 6), M.BW, M.BH, M.BF, b[1], i === 1); });
        nkEnd(r, name); }
    function showOffer(id, kind, qty, job) { hideOffer(); if (!ICONS[kind]) return; U.offer = { id: id, kind: kind, job: job || "", qty: qty, at: Date.now() }; }
    function offerTick(r) { if (U.cardTest) cardDraw(r, "test", { icon: HF.STAR, title: "Test", body: String(U.cardTest), btns: [["Accept", function () { U.cardTest = null; nkClear(rt(), "test"); }], ["No thanks", function () { U.cardTest = null; nkClear(rt(), "test"); }]] });   // (tests: U.cardTest = a body)
        var o = U.offer; if (!o) { nkClear(r, "offer"); return; } var busy = num(r, "Inventory_opened") === 1 || num(r, "helpmenu_on") === 1 || num(r, "Pad_on") === 1; if (busy) { nkClear(r, "offer"); return; }
        cardDraw(r, "offer", { icon: o.kind === "quest" ? HF.STAR : OFFER_ICON[o.kind], title: tr(o.kind === "quest" ? "UN mission" : "UN supplies"), body: o.kind === "quest" ? tr(JOBNAME[o.job] || JOBNAME.rescue) : o.qty + " x " + tr(NAME[o.kind]),
            btns: [["Accept", function () { reply(o.id, true); }], ["No thanks", function () { reply(o.id, false); }]] }); }
    function hideOffer() { U.offer = null; var r = rt(); if (r) nkClear(r, "offer"); }
    U.showOffer = function (kind, qty, job) { showOffer(-7, kind, qty || 1, job || ""); };   // (tests: a card as an offer shows it - its answer goes nowhere)
    // ---- (round 78 F6, the user: "NPC camp offers missions as well as tasks; the player picks which") the camp's dialog gives its task at once
    // ($Q_status 0 -> 1 with the dialog t848 open, Game_events > GUI > Quests): a plate beside it offers a mission of the camp's instead. "Take the
    // mission": the dialog closed (clear_pause_menu), the task put back for later (C2 "mp_q_hold", patch 97zzz-r78f6: $Q_status 0, its Task timer
    // parked; the camp offers the same task next time) and a job made with the camp's survivor as the giver (q.camp: "Camp mission" on the plate).
    // "Keep the task" / the dialog closed: the task stays. A client asks the host ("q|kind"), the host makes it near them.
    var CAMP = { was: -1, on: false, at: 0, n: 0 };
    // (12-23 Q50 / Q51) a camp offers the camps' own kinds (MK c: 1 - never the UN's: their rewards are the camp's goods, their lines the survivors'), by
    // the same rules (kindOk: the island; Bob - whose own flag, the host's or the client's as it told - never gets the bandit ones), not one already taken
    function campJobs(r, id) { var mine = id === "me" && role() === "client" ? (U.remote || []) : U.jobs.filter(function (q) { return q.who[id]; }); if (mine.length >= CFG.job.max) return [];
        var bob = id === "me" ? num(r, "player_bandit") === 1 : !!(U.peerBob && U.peerBob[id]); return CAMP_KINDS.filter(function (k) { return kindOk(r, k, bob) && !mine.some(function (q) { return q.kind === k; }); }); }
    function campNear(r, x, y) { var T = r.S[556], best = null, bd = 600; (T && T.q || []).forEach(function (b) { var d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }); return best; }
    function campHide() { CAMP.on = false; var r = rt(); if (r) nkClear(r, "camp"); }
    function campStart(r, kind, from, p) { if (CAMP_KINDS.indexOf(kind) < 0 || campJobs(r, from).indexOf(kind) < 0 || !p) return null; var c = siteFor(r, kind, p, { id: from }); if (!c) return null; var q = startJob(r, kind, c, from, campNear(r, p.x, p.y)); if (q) { q.camp = 1; save(r); } return q; }
    function campShow(r) {
        var p = me(r), J = p ? campJobs(r, "me") : []; if (role() !== "client") { var memo = {}; J = J.filter(function (k) { var K = MK[k], key = baseOf(k) === "hunt" ? "h" : K.at || String(K.d || CAMP_D); if (!(key in memo)) memo[key] = !!siteFor(r, k, p, { id: "me" }); return memo[key]; }); }   /* (one look per kind of place: the map's cells once or twice, not for each kind) */ if (!J.length) return; var job = U.nextCamp && J.indexOf(U.nextCamp) >= 0 ? U.nextCamp : pick(J); U.nextCamp = ""; campHide(); CAMP.n++; CAMP.on = true; U.campOffer = { job: job, at: Date.now() };
    }
    // (Q30) the camp's card, native (cardDraw): on a short screen the low strip, one line - the dialog's reward line and Ok stay in sight
    function campDraw(r) { var o = U.campOffer; if (!CAMP.on || !o) { nkClear(r, "camp"); return; }
        cardDraw(r, "camp", { strip: true, dialog: true, icon: HF.CAMP, title: tr("Camp mission"), body: tr(JOBNAME[o.job]) + " - " + tr("or keep their task for later"), bodyShort: tr(JOBNAME[o.job]),
            btns: [["Take the mission", function () { campPick(o.job, true); }], ["Keep the task", function () { campPick(o.job, false); }]] }); }
    function campPick(job, yes) { var r = rt(); campHide(); U.campOffer = null; U.campLast = { job: job, yes: yes }; if (!yes || !r) return; var p = me(r);
        call("clear_pause_menu"); call("mp_q_hold"); if (role() === "client") { send("q|" + job); return; } if (!campStart(r, job, "me", p)) call("client_log", [tr("No mission right now"), 16777215]); }
    U.campPick = function (yes) { if (U.campOffer) campPick(U.campOffer.job, !!yes); };
    function campTick(r, t) { var qs = num(r, "Q_status"), dlg = !!(r.S[848] && r.S[848].q.length); if (CAMP.on && !dlg) { campHide(); U.campOffer = null; }
        if (CAMP.was === 0 && qs === 1 && dlg && !CAMP.on && t - CAMP.at > 1500) { CAMP.at = t; try { campShow(r); } catch (e) { U.err = "camp: " + e; } } CAMP.was = qs; try { campDraw(r); } catch (e) { U.err = "camp card: " + e; } }
    function reply(id, yes) { if (!U.offer || U.offer.id !== id) return; hideOffer(); if (role() === "client") send("a|" + id + "|" + (yes ? 1 : 0)); else answer(id, "me", yes); }
    U.reply = function (yes) { if (U.offer) reply(U.offer.id, !!yes); };

    // ---- the session: tag "un" (window.MDZNet.onUn)
    //   host -> all  s|uid|line (one of them says)    host -> one  h|uid,uid|1 hostile to you    o|id|kind|count an offer    c|id it is gone    k|karma
    //                  t|1 the UN trusts you again    e|job|1 / 0|1 camp a mission over    m|[...] your missions (a line of JSON, when it changed)    k|karma|c a camp's
    //   client -> host  k|shown karma|bandits killed|Bob|infected killed (every 4 s)    a|id|1 / 0 the answer    x|id a mission given up
    function onUn(data, from, ro) {
        var r = rt(), a = String(data).split("|"); if (!inMap(r)) return; U.msgs = (U.msgs || 0) + 1;
        if (ro === "host") { if (a[0] === "k") { U.peerK[String(from)] = Math.max(-200, Math.min(400, Number(a[1]) || 0)); U.peerB[String(from)] = Math.max(0, Math.min(9999, Number(a[2]) || 0)); (U.peerBob || (U.peerBob = {}))[String(from)] = a[3] === "1"; if (a[4] !== undefined && a[4] !== "") U.peerZ[String(from)] = Math.max(0, Math.min(1e7, Number(a[4]) || 0)); } else if (a[0] === "x") dropJob(r, Number(a[1]), String(from)); else if (a[0] === "a") answer(Number(a[1]), String(from), a[2] === "1"); else if (a[0] === "q") { var cp = people(r).find(function (q) { return q.id === String(from); }); if (!campStart(r, String(a[1]), String(from), cp)) send("n|1", String(from)); } return; }
        if (String(from) !== "h") return;
        if (a[0] === "s") { var b = copyOf(r, a[1]), i = Number(a[2]); if (b && lineOf(i)) { U.said++; speak(b, i, U.talk || (U.talk = {})); } }
        else if (a[0] === "h") { var on = a[2] !== "0"; a[1].split(",").forEach(function (u) { if (on) U.marks[u] = 1; else { delete U.marks[u]; var bb = copyOf(r, u); if (bb) bb.cc[29] = 0; } }); }
        else if (a[0] === "t") trustNote(); else if (a[0] === "n") call("client_log", [tr("No mission right now"), 16777215]); else if (a[0] === "e") { if (JOBNAME[a[1]]) ended(a[1], a[2] === "1", a[3] === "1"); else U.carsEng = a[1] ? a[1].split(",") : []; }
        else if (a[0] === "m") { try { var ml = JSON.parse(a.slice(1).join("|")); U.remote = Array.isArray(ml) ? ml.slice(0, 8).filter(function (q) { return q && JOBNAME[q.kind]; }).map(function (q) { return { id: Number(q.id) || 0, c: q.c ? 1 : 0, kind: String(q.kind), stage: String(q.stage), x: Number(q.x) || 0, y: Number(q.y) || 0, n: q.n === undefined ? undefined : Number(q.n) || 0, s: Number(q.s) || 0, b: Number(q.b) || 0, k: Number(q.k) || 0, g: q.g && /^t\d{1,5}$/.test(q.g.t) && typeof q.g.a === "string" && q.g.a.length < 48 ? { t: q.g.t, a: q.g.a, p: Array.isArray(q.g.p) ? q.g.p.slice(0, 8).filter(function (z) { return Array.isArray(z) && /^t\d{1,5}$/.test(z[0]) && typeof z[1] === "string" && z[1].length < 48; }).map(function (z) { return [z[0], z[1], Number(z[2]) || 0]; }) : undefined } : undefined }; }) : []; } catch (e) { U.remote = []; } }
        else if (a[0] === "o") { if (ICONS[a[2]]) showOffer(Number(a[1]), a[2], Math.max(1, Math.min(200, Number(a[3]) || 1)), JOBNAME[a[4]] ? a[4] : ""); }
        else if (a[0] === "c") { if (U.offer && U.offer.id === Number(a[1])) hideOffer(); }
        else if (a[0] === "k") { var kn = Number(a[1]); if (KARMAS[kn]) gain(kn, a[2] === "c"); }   // (12-23 Q50: "|c" = a camp's)
        else if (a[0] === "b") { var bx = Number(a[1]), by = Number(a[2]); if (isFinite(bx) && isFinite(by)) call("un_crate", [bx, by]); }
        else if (a[0] === "l") U.stars = a[1].split(",");
        else if (a[0] === "v") U.carsLocked = a[1] ? a[1].split(",") : [];
        else if (a[0] === "e") U.carsEng = a[1] ? a[1].split(",") : [];   // (Q11: the Humvees whose engine runs)
        else if (a[0] === "q") track(a[1] ? { stage: a[1], n: Number(a[2]) || 0, x: Number(a[3]) || 0, y: Number(a[4]) || 0 } : null);
    }
    function copyOf(r, u) { var T = type(r), q = T ? T.q : []; for (var i = 0; i < q.length; i++) if (Number(q[i].__mdzPuppet) === Number(u)) return q[i]; return null; }
    var toldAt = 0;
    function clientTick(r, t) {
        try { engineTick(r, U.carsEng || [], t); } catch (e) { U.err = "engine: " + e; }
        var T = type(r); if (!T) return; if (t - toldAt > 4000) { toldAt = t; send("k|" + repute(r) + "|" + num(r, BK) + "|" + (num(r, "player_bandit") === 1 ? 1 : 0) + "|" + num(r, ZK)); }
        var RG = (window.MDZOilRig && MDZOilRig.rigs || []).map(function (g) { return g.box; }).filter(Boolean);   // (round 76) the Oil Rig mercenaries (net/mdz_merc.js) share the type and never leave their rig: no UN marker on them
        T.q.forEach(function (b) { var h = Number(b.__mdzPuppet); if (!h) return; if (RG.some(function (B) { return b.x > B[0] - 200 && b.x < B[2] + 200 && b.y > B[1] - 200 && b.y < B[3] + 200; })) { b.cc[40] = 2; b.cc[37] = 0; return; }   /* (round 79: the mercs' own marker) */ b.cc[40] = 1; b.cc[37] = (U.stars || []).indexOf(String(h)) >= 0 ? 1 : 0; if (U.marks[h] && !b.cc[29]) b.cc[29] = 1; });
        if (U.offer && t - U.offer.at > 32000) hideOffer(); drawTrack(r, t); offerTick(r);
        var CT = r.S[920]; (CT && CT.q || []).forEach(function (c) { var h = String(c.__mdzPuppet || ""); if (!h || (U.carsLocked || []).indexOf(h) < 0) return; if (!c.__unPaint) { c.__unPaint = 1; call("un_car_paint", [c.uid]); } lockOut(r, c); });
    }

    // ---- (round 78 F3) THE CONVOY: its white Humvee (Car_spawn_at 3, painted by patch 97zzz-r78f3 un_car_paint) drives the leader's trail, CFG.convoy.gap px
    // behind him; it holds while the squad fights and its turret (un_car_fire: the game's Humvee round t923, v1 -10 - never a UN bot) fires bursts at what the
    // squad fights - the infected, bandits, a survivor they are hostile to - never across a friend. Nobody drives it while one of them lives
    function lockOut(r, c) { var q = r.S[181] && r.S[181].q || [], me1 = null; for (var i = 0; i < q.length; i++) if (local(q[i])) { me1 = q[i]; break; } if (!me1 || Number(me1.cc[46]) !== c.uid) return; call("mp_key_vehicle"); call("client_log", [tr("The UN convoy's Humvee is not yours"), 255]); U.carLocked = (U.carLocked || 0) + 1; }
    function segD(p, a, b) { var vx = b.x - a.x, vy = b.y - a.y, l = vx * vx + vy * vy || 1, k = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l)); return Math.hypot(a.x + vx * k - p.x, a.y + vy * k - p.y); }
    function where(f) { var o = f.o || f.p; return o ? { x: o.x, y: o.y } : { x: f.x, y: f.y }; }
    function convoyTick(r, S, P, t) {
        var c = r.tj(S.car); if (!c || c.type !== r.S[920]) { S.car = 0; S.lock = false; S.mv = null; return; } var B = [], K = CFG.convoy; eachBot(r, S, function (b, rec) { if (b.cc[4] > 0) B.push({ b: b, r: rec }); }); S.lock = B.length > 0;
        if (!B.length) { S.mv = null; if (!S.dism && S.diedAt && t - S.diedAt < 20000 && P.some(function (p) { return dist(p, c) < 1500; })) dismount(r, S, c, t); return; }
        if (S.dism) { S.mv = null; return; }   // (Q17: the crew is out - the Humvee stands, nobody at the wheel or the turret)
        B.sort(function (a, b) { return a.r.role - b.r.role; }); var L = B[0].b, tr0 = S.trail || (S.trail = [[c.x, c.y]]), last = tr0[tr0.length - 1];
        if (Math.hypot(L.x - last[0], L.y - last[1]) > 24) { tr0.push([L.x, L.y]); if (tr0.length > 80) tr0.shift(); }
        lockOut(r, c); var dt = Math.min(0.6, (t - (S.carAt || t)) / 1000); S.carAt = t;
        // where on the trail: K.gap px back from the leader
        var want = null, left = K.gap, px = L.x, py = L.y; for (var i = tr0.length - 1; i >= 0 && !want; i--) { var d = Math.hypot(tr0[i][0] - px, tr0[i][1] - py); if (d >= left) { var k = left / d; want = [px + (tr0[i][0] - px) * k, py + (tr0[i][1] - py) * k]; } else { left -= d; px = tr0[i][0]; py = tr0[i][1]; } }
        var fighting = S.state === "fight" || S.state === "search", far = S.near > 2600;
        if (want && (!fighting || dist(c, L) > 320)) {   // (in a fight it holds and shoots - unless they ran on)
            var dx = want[0] - c.x, dy = want[1] - c.y, dd = Math.hypot(dx, dy);
            if (far && dd > 300) { c.x = want[0]; c.y = want[1]; S.mv = null; c.P && c.P(); r.X = true; }
            else if (dd > 12) { var sp = K.speed * (dd > 160 ? 1.4 : 1), m0 = S.mv; S.mv = { x: want[0], y: want[1], sp: sp, aw: Math.atan2(dy, dx), until: t + 450 }; if (!m0) S.mv.last = t; else S.mv.last = m0.last; carLoop(); }
            else S.mv = null; }
        else S.mv = null;
        // the turret
        if (far || t < (S.cbAt || 0)) return; var g = null, gd = K.range; B.forEach(function (q) { var f = q.r.tgt; if (!f || f.kind === "bell" || t - q.r.seenAt > 450) return; var w = where(f), d = dist(c, w); if (d < gd) { gd = d; g = w; } });
        if (!g) foes(r, S, P, c.x, c.y).forEach(function (f) { var d = dist(c, f); if (f.kind !== "bell" && d < Math.min(gd, K.own)) { gd = d; g = where(f); } });   // (the gunner's own eyes: what comes at the Humvee)
        if (!g) { S.cb = 0; return; } if (P.some(function (p) { if (S.hate[p.id]) return false; var d = dist(p, c), sd = segD(p, c, g); if (d >= gd + 30) return false; if (d < 36) return (p.x - c.x) * (g.x - c.x) + (p.y - c.y) * (g.y - c.y) > 0 && sd < 20; return sd < K.lane; })) return;   // (never across a friend; one standing at the Humvee only when in the line of fire)
        var deg = Math.atan2(g.y - c.y, g.x - c.x) * 180 / Math.PI, fr = Math.round((deg % 360 + 360) % 360 / 30) % 12; call("un_car_fire", [c.uid, Math.round(g.x), Math.round(g.y), fr]); U.carShots = (U.carShots || 0) + 1;
        S.cb = (S.cb || 0) + 1; if (S.cb >= K.burst) { S.cb = 0; S.cbAt = t + K.rest; } else S.cbAt = t + 150;
    }
    // (Q18, the user: "make the humvee move smoothly as i noticed it moves jittery") the clock (every 200 ms) only picks the point on the trail; every
    // frame moves the Humvee toward it at its speed and turns it (2.6 rad/s) - before, it jumped once per clock tick (5 steps a second)
    var carRun = false;
    function carFrame() {
        var r = rt(), now = Date.now(), any = false; if (!r || !inMap(r)) { carRun = false; return; }
        for (var k in U.squads) { var S = U.squads[k], m = S.mv; if (!S.car || !m) continue; if (now > m.until) { S.mv = null; continue; } any = true;
            var c = r.tj(S.car), dt = Math.min(0.05, Math.max(0, (now - (m.last || now)) / 1000)); m.last = now; if (!c || num(r, "helpmenu_on") === 1 || !dt) continue;
            var dx = m.x - c.x, dy = m.y - c.y, dd = Math.hypot(dx, dy); if (dd < 2) continue; var v = Math.min(dd, m.sp * dt); c.x += dx / dd * v; c.y += dy / dd * v; S.carMoved = (S.carMoved || 0) + v;
            var da = Math.atan2(Math.sin(m.aw - c.u), Math.cos(m.aw - c.u)); c.u = ((c.u + Math.max(-2.6 * dt, Math.min(2.6 * dt, da))) % 6.2832 + 6.2832) % 6.2832; c.P && c.P(); r.X = true; }
        if (any) requestAnimationFrame(carFrame); else carRun = false;
    }
    // (Q11, the user: "make the UN Humvee have driving sounds like an actual person is driving it") the engine runs while a crew is aboard (the convoy's
    // squad alive, nobody climbed out): un_car_engine (patch 97zzz-r79u H) plays the game's own Humvee start, then its idle loop at the Humvee (positional),
    // and the stop when they climb out / the convoy is gone. Host: its squads; clients: the host's "e|" list. The pause menu stops it, the game resumed starts it
    var ENG = {};
    function engineTick(r, uids, t) {
        var seen = {}, hold = num(r, "helpmenu_on") === 1;
        uids.forEach(function (u) { u = Number(u); var c = u ? r.tj(u) : null; if (!c || c.type !== r.S[920]) return; seen[u] = 1; var e = ENG[u] || (ENG[u] = { on: 0, at: 0 });
            if (!e.on && !hold) { e.on = 1; e.at = t; call("un_car_engine", [u, 1]); U.engineOn = (U.engineOn || 0) + 1; }
            else if (e.on && hold && t - e.at > 900) { e.on = 0; call("un_car_engine", [u, 0]); } });
        for (var k in ENG) if (!seen[k]) { if (ENG[k].on) { call("un_car_engine", [Number(k), 0]); U.engineOff = (U.engineOff || 0) + 1; } delete ENG[k]; }
        U.engines = Object.keys(ENG).filter(function (k) { return ENG[k].on; }).length;
    }
    function engineCars() { return Object.keys(U.squads).filter(function (k) { var S = U.squads[k]; return S.car && S.lock && !S.dism; }).map(function (k) { return U.squads[k].car; }); }
    function carLoop() { if (!carRun) { carRun = true; requestAnimationFrame(carFrame); } }
    // (Q17, the user: "when all the UN 6+ humvee, when all troops are dead, the humvee stops. in this case 2x armed troops and 1x armed scientist/researcher goes
    // out to kill you. rather than the humvee stopping") the walking squad down (a kill in the last 20 s, somebody near): the crew climbs out beside the Humvee -
    // two troops with rifles (roles 1, 2) and the Armed Lab researcher (merc_dress 8, role 4: flamethrower, then the Glock) - the same squad, so the same
    // grudges (S.hate) and the fight rules; the Humvee stands (no driver, no gunner) and is free once they are down too
    function dismount(r, S, c, t) {
        S.dism = t; var G = GUNS.slice().sort(function () { return Math.random() - 0.5; }), n = 0, side = [[-46, 30], [46, 30], [0, 62]];
        for (var i = 0; i < 3; i++) { var u = Number(call("un_spawn", [Math.round(c.x + side[i][0]), Math.round(c.y + side[i][1])])), b = u ? r.tj(u) : null; if (!b) { U.err = "dismount un_spawn " + u; continue; }
            b.cc[24] = S.id; b.cc[22] = -1; b.cc[40] = 1; b.cc[37] = 0;
            if (i < 2) { call("un_dress", [u, 1 + i, G[i % G.length]]); b.cc[23] = 1 + i; } else { call("merc_dress", [u, 8, 0]); b.cc[23] = 4; U.labs = (U.labs || 0) + 1; }
            recOf(S, b); n++; }
        if (n) { if (Object.keys(S.hate).length) S.state = "fight"; var L = null; eachBot(r, S, function (o, q) { if (o.cc[4] > 0 && (!L || q.role < L.q.role)) L = { o: o, q: q }; }); if (L) { if (CFG.mapStar) L.o.cc[37] = 1; say(S, L.o, L_HATE, true); } }
        U.dismounts = (U.dismounts || 0) + 1; note("convoy " + S.id + ": " + n + " out of the Humvee");
    }
    function convoyGone(r, S, P, t) {
        var c = r.tj(S.car); if (!c) return; if (t - (S.diedAt || 0) < 4000) { note("convoy " + S.id + " beaten: its Humvee is free"); U.carsFree = (U.carsFree || 0) + 1; return; }
        if (P.some(function (p) { return dist(p, c) < 1500; })) return; try { r.$e(c); } catch (e) { } note("convoy " + S.id + " gone with its Humvee");
    }
    U.convoy = function (near) { var r = rt(), p = r && me(r); if (!p) return null; if (near) { var C = cells(r), b = C && roadNear(C, p); return b ? U.call(b.x, b.y, { convoy: 1 }) : U.call(p.x + 300, p.y, { convoy: 1 }); } return U.call(p.x + 300, p.y, { convoy: 1 }); };
    // ---- the clock: who is there, who died, what each squad does
    var lastKey = null, nextAt = 0, farAt = 0;
    function die(r, S, b, rec, P, t) {
        S.diedAt = t;
        var mine = !!b.cc[38] || S.mineAt && t - S.mineAt < 6000; U.kills++; if (b.__unBy && t - (b.__unByAt || 0) < 15000) { U.unK[b.__unBy] = unK(b.__unBy) + 1; save(r); }   /* (round 79 B7) */ b.cc[28] = 0; call("un_die", [b.uid, mine ? 1 : 0]); if (rec && rec.role === 4) call("Spawn_drop", [1400, Math.round(b.x) + 16, Math.round(b.y) + 4]); if (window.MDZVault && typeof MDZVault.npcDeath === "function") try { MDZVault.npcDeath("un", Number(rec && rec.role) || 0, 0, b.x, b.y); } catch (e) { } /* (round 78 C: an Orange key / the leader's Green card) */ delete S.m[b.uid]; if (mine) call("Karma", [CFG.hitKarma]);   /* (round 79: no "A.b++" - the trust counts $mp_bandit_kills, which a UN death leaves alone) */ note("down " + b.uid + (mine ? " (by the survivor here)" : ""));
        eachBot(r, S, function (o) { if (S.down !== t) { S.down = t; say(S, o, L_DOWN, true); } });
        // the next in line leads
        var lead = null; eachBot(r, S, function (o, q) { if (!lead || q.role < lead.q.role) lead = { o: o, q: q }; }); if (lead && CFG.mapStar) lead.o.cc[37] = 1;
    }
    function tick() {
        var r = rt(), t = Date.now(); if (!inMap(r) || !type(r)) { if (!inMap(r)) { U.squads = {}; lastKey = null; U.key = ""; U.jobs = []; U.remote = []; hideOffer(); clearUi(); TR = null; } return; }
        if (window.MDZNet && window.MDZNet.onUn !== onUn) window.MDZNet.onUn = onUn; try { campTick(r, t); } catch (e) { U.err = "camp: " + e; } if (num(r, "helpmenu_on") === 1 && role() === "off") { clearUi(); nkClear(r, "offer"); return; } if (role() === "client") { clientTick(r, t); return; }
        var key = num(r, "CurrentLevel") + "|" + num(r, "SEED_RUN"); if (key !== lastKey) { lastKey = U.key = key; restore(r, true); U.tracked = null; U.squads = {}; U.cellN = -1; nextAt = t + span(CFG.first); hideOffer(); TR = null; }
        var P = people(r), all = bots(r), seen = {}; all.forEach(function (b) { var id = Number(b.cc[24]) || 0; if (!id) { call("un_gone", [b.uid]); return; }   // (the layout's own sample)
            var S = squadOf(id); seen[id] = 1; recOf(S, b); });
        for (var id in U.squads) { var S = U.squads[id]; if (!seen[id]) { var cv = S.car && !S.dism && S.diedAt && t - S.diedAt < 20000 ? r.tj(S.car) : null;
                if (cv && cv.type === r.S[920] && P.some(function (p) { return dist(p, cv) < 1500; })) { S.mv = null; dismount(r, S, cv, t); continue; }   // (Q17: the bodies went at once - the crew still climbs out)
                if (S.off) closeOffer(S, S.off.to); if (S.car) convoyGone(r, S, P, t); delete U.squads[id]; note("squad " + id + " gone"); nextAt = Math.max(nextAt, t + span(CFG.again)); continue; }
            try { squad(r, S, P, t); if (S.car) convoyTick(r, S, P, t); } catch (e) { U.err = String(e && e.stack || e); } }
        try { engineTick(r, engineCars(), t); } catch (e) { U.err = "engine: " + e; } restore(r); trustTick(r, P, t); try { jobTick(r, P, t); } catch (e) { U.err = String(e && e.stack || e); } if (role() === "host") P.forEach(function (p) { if (p.id === "me") return; var l = U.jobs.filter(function (q) { return q.who[p.id]; }).map(jobView), A = angerView(p.id, p.b, p.k); if (A) l.push(A); var w = JSON.stringify(l), T2 = U.toldM || (U.toldM = {}), o = T2[p.id]; if (o && (o[0] === w || t - o[1] < 900) || !o && !l.length) return; T2[p.id] = [w, t]; send("m|" + w, p.id); });
        drawTrack(r, t); offerTick(r); if (role() === "host" && t - toldAt > 3000) { toldAt = t; send("l|" + all.filter(function (b) { return b.cc[37]; }).map(function (b) { return b.uid; }).join(","), "all"); send("v|" + Object.keys(U.squads).filter(function (k) { return U.squads[k].car && U.squads[k].lock; }).map(function (k) { return U.squads[k].car; }).join(","), "all"); send("e|" + engineCars().join(","), "all"); }
        if (!U.off && t > nextAt && Object.keys(U.squads).length < CFG.maxSquads) { nextAt = t + span(CFG.again); if (num(r, "CurrentLevel") >= CFG.minLevel && !num(r, "Final_Day") && P.length && Math.random() < CFG.spawnChance) U.spawn(false); }
    }
    function squad(r, S, P, t) {
        var B = [], who = []; eachBot(r, S, function (b, rec) { if (b.cc[4] <= 0) { who.push([b, rec]); return; } if (rec.role !== 3) B.push({ b: b, r: rec }); });
        eachBot(r, S, function (b) {        // hit by a survivor (the bullets', blades', cars' rules: un_agro)
            // (round 76) un_agro marks every bot of the type (the Oil Rig mercenaries share it): only one that lost life was hit
            var hp = Number(b.cc[4]), was = b.__unHp === undefined ? hp + 1 : b.__unHp; b.__unHp = hp;
            var v = Number(b.cc[22]); if (v < 0) return; b.cc[22] = -1; if (hp >= was) return; var id = "me"; if (v > 0) { var o = r.tj(v); id = o && o.cc ? String(o.cc[0]) : ""; } if (!id) return; b.__unBy = id; b.__unByAt = t;   /* (round 79 B7: the last survivor to hurt it) */
            // fires and blasts count as the survivor's in the game's rules: not those of their own grenades; and while they fight (or on the mission) a stray round is forgiven
            // (round 78 F4) the researcher's fire spreads through the burning infected to its own squad (the game's fire rule calls un_agro, and the next life lost - a bite - counts
            // as the survivor's): forgiven while burning (v35) or for 8 s after the squad's researcher used its flamethrower
            if (!S.hate[id] && (t - (S.labFireAt || 0) < 8000 || b.cc[35] && Object.keys(S.m).some(function (u) { return S.m[u].role === 4 && r.tj(Number(u)); }))) return;
            if (!S.hate[id]) { if (t - (S.threwAt || 0) < 7000) return; if (S.quest || t - S.calm < 4000) { var H = S.stray || (S.stray = {}), h = H[id]; if (!h || t - h[0] > 12000) h = H[id] = [t, 0]; if (++h[1] < CFG.stray) return; } }
            U.lastBlame = { uid: b.uid, role: Number(b.cc[23]), burning: !!b.cc[35], lab: t - (S.labFireAt || 0), hp: hp, was: was, id: id, calm: t - S.calm, at: t };   // (what a squad held against whom, last: the toolkit / probes)
            if (id === "me") S.mineAt = t;
            if (!S.hate[id]) { if (id === "me") call("Karma", [CFG.hitKarma]); hate(r, S, id, "shot at"); say(S, b, L_HIT, true); } else S.hate[id] = t; });
        who.forEach(function (w) { die(r, S, w[0], w[1], P, t); }); B = B.filter(function (q) { return S.m[q.b.uid]; }); if (!B.length) { if (S.quest) endQuest(r, S, victim(r, S), P, false, t); return; } B.sort(function (a, b) { return a.r.role - b.r.role; });
        for (var u in S.m) if (!r.tj(Number(u))) delete S.m[u];
        var L = B[0].b, nd = 1e9; P.forEach(function (p) { nd = Math.min(nd, dist(p, L)); }); S.near = nd; var far = nd > SOLID_FAR; var NL = B.filter(function (q) { return q.r.role !== 4; }); if (far && NL.length > (S.convoy ? 6 : 3) && !S.quest && t > (S.homeAt || 0)) { var xq = NL[NL.length - 1]; B.splice(B.indexOf(xq), 1); var xb = xq.b; delete S.m[xb.uid]; call("un_gone", [xb.uid]); }   // (the rescued one goes home out of sight)
         if (far && t - (S.slow || 0) < 600) return; S.slow = t;
        if (!far) P.forEach(function (p) { if (!S.hate[p.id] && (U.anger[p.id] || badName(p)) && B.some(function (q) { return dist(q.b, p) < CFG.sight && sees(q.b, p.x, p.y); })) { hate(r, S, p.id, "karma " + p.k); say(S, L, L_HATE, true); } });
        var on = questWatch(r, S, B, P, t); if (!on && t < (S.questAt || 0) - CFG.quest.rest * 1000 + 6000 && S.calm === t) return;
        if (!far && fight(r, S, B, P, t)) { S.state = "fight"; S.talking = null; if (S.off) closeOffer(S, S.off.to); return; }
        B.forEach(function (q) { q.b.cc[28] = 0; }); if (!far && !on && B.some(function (q) { return q.r.tgt; })) { S.state = "search"; return; }
        if (on) { S.state = "mission"; questMove(r, S, B, P, t, far); return; }
        if (!far && t - S.calm > 2500 && meet(r, S, B, P, t)) { S.state = "talk"; return; }
        S.state = t < S.haltAt ? "halt" : far ? "far" : "walk"; roam(r, S, B, P, t, far);
    }
    setInterval(function () { try { tick(); } catch (e) { U.err = String(e && e.stack || e); } }, 200);
    // the toolkit: a squad beside the survivor that asks for help at once
    U.foeList = function () { var r = rt(), o = []; for (var k in U.squads) { var Q = U.squads[k].quest; if (Q) Q.foes.forEach(function (u) { var b = r.tj(u); if (b) o.push([b.type.name, Math.round(b.x), Math.round(b.y), b.visible, b.opacity, b.cc.slice(0, 5)]); }); } return o; };
    U.mission = function () { var S = null; for (var k in U.squads) if (!U.squads[k].quest && U.squads[k].near < 900) S = U.squads[k]; S = S || U.spawn(true); if (!S) return null; S.questAt = 0; S.met.me = { n: CFG.offerMax, at: Date.now() - CFG.quest.wait * 1000 + 2500, hi: 1 }; return S; };
    U.tick = tick; U.cells = cells; U.ways = ways; U.hostile = function (id) { var r = rt(); for (var k in U.squads) hate(r, U.squads[k], id || "me", "test"); };
    U.report = function () { var r = rt(); return Object.keys(U.squads).map(function (k) { var S = U.squads[k], o = []; eachBot(r, S, function (b, q) { o.push([b.uid, q.role, Math.round(b.x), Math.round(b.y), Math.round(b.cc[4]), b.cc[9], b.cc[28], q.tgt ? q.tgt.kind : ""]); }); return { id: S.id, state: S.state, near: Math.round(S.near), hate: Object.keys(S.hate), bots: o, cell: S.cell && [S.cell.c, S.cell.r, S.cell.k], off: S.off, quest: S.quest && { stage: S.quest.stage, left: S.quest.foes.length, site: [S.quest.site.x, S.quest.site.y, S.quest.site.k], exit: S.quest.exit && [S.quest.exit.x, S.quest.exit.y], who: Object.keys(S.quest.who), route: S.quest.route && S.quest.route.length } }; }); };
})();
