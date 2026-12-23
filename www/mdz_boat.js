// mdz_boat.js - the rubber boat (round 78 E1, 2026-12-22): the game's own vehicle kind 8 (patch tools/patch/97zzz-boat.cjs), its pictures baked by
// tools/boat (zodiac.mjs -> boat-bake.cjs; installed by tools/boat/make-boat.cjs, which fills META / TYPES below).
// The user (round 78 list): "Rubber boat ... 4 seats, park like the RV, stand / fish / shoot at sea, DayZ colours".
//   PICTURES   every kind-8 body (t809; a session's copies too) gets its hull (layer vehicles: under the people) and near tube (static_cars: over
//              their feet) from boat_make; the patch's rule turns them with the body (32 headings); orphans removed
//   WATER      the body's collisions are off (the sea t208 is solid to cars); the machine that drives it holds it on the water: its middle must
//              stay in the water (the bow may touch a beach), never past the map's void; else back to the last good place and stopped (boat_stop)
//   PEOPLE     a survivor aboard stands at their place in it (0 the helmsman at the tiller, 1 the bow, 2 / 3 amidships): the game's own pin to
//              the body, its distance / angle (as the Bell's seats)
//   PARK       nobody at the tiller and still on the water = a deck: dry() says "no water" inside its floor (mdz_swim.js asks), so one stands,
//              walks, fishes and shoots on it; walking off its edge = swimming. Getting out at sea leaves one standing where one was
//   SINK       condition 0: everybody out, it settles and goes under (nothing burns)
//   PLACES     per island ($CurrentLevel | $SEED_RUN, kept in $mdz_boat_key): 1-2 boats on each coast's water by the beach (single player / host);
//              islands 5+ only (round 79 Q25)
(function () {
    "use strict";
    var META = {"headings":32,"spots":[[[-28.4,3.4],[14.4,-1],[-6,-7.8],[-6,5.8]],[[-28.7,-2.2],[14.1,1.8],[-4.6,-8.8],[-7.2,4.5]],[[-27.9,-7.8],[13.3,4.5],[-2.9,-9.6],[-8.1,3]],[[-26.1,-13.1],[12,7],[-1.2,-10],[-8.8,1.3]],[[-23.2,-18],[10.2,9.2],[0.6,-10],[-9.1,-0.4]],[[-19.4,-22.2],[8,11],[2.3,-9.8],[-9,-2.2]],[[-14.9,-25.5],[5.5,12.3],[4,-9.1],[-8.6,-3.9]],[[-9.9,-28],[2.8,13.1],[5.5,-8.2],[-7.8,-5.5]],[[-4.4,-29.4],[0,13.4],[6.8,-7],[-6.8,-7]],[[1.2,-29.7],[-2.8,13.1],[7.8,-5.5],[-5.5,-8.2]],[[6.8,-28.9],[-5.5,12.3],[8.6,-3.9],[-4,-9.1]],[[12.1,-27],[-8,11],[9,-2.2],[-2.3,-9.8]],[[17,-24.2],[-10.2,9.2],[9.1,-0.4],[-0.6,-10]],[[21.2,-20.4],[-12,7],[8.8,1.3],[1.2,-10]],[[24.6,-15.9],[-13.3,4.5],[8.1,3],[2.9,-9.6]],[[27,-10.8],[-14.1,1.8],[7.2,4.5],[4.6,-8.8]],[[28.4,-5.4],[-14.4,-1],[6,5.8],[6,-7.8]],[[28.7,0.2],[-14.1,-3.8],[4.6,6.8],[7.2,-6.5]],[[27.9,5.8],[-13.3,-6.5],[2.9,7.6],[8.1,-5]],[[26.1,11.1],[-12,-9],[1.2,8],[8.8,-3.3]],[[23.2,16],[-10.2,-11.2],[-0.6,8.1],[9.1,-1.6]],[[19.4,20.2],[-8,-13],[-2.3,7.8],[9,0.2]],[[14.9,23.6],[-5.5,-14.3],[-4,7.2],[8.6,2]],[[9.9,26],[-2.8,-15.1],[-5.5,6.2],[7.8,3.6]],[[4.4,27.4],[0,-15.4],[-6.8,5],[6.8,5]],[[-1.2,27.7],[2.8,-15.1],[-7.8,3.6],[5.5,6.2]],[[-6.8,26.9],[5.5,-14.3],[-8.6,2],[4,7.2]],[[-12.1,25.1],[8,-13],[-9,0.2],[2.3,7.8]],[[-17,22.2],[10.2,-11.2],[-9.1,-1.6],[0.6,8.1]],[[-21.2,18.4],[12,-9],[-8.8,-3.3],[-1.2,8]],[[-24.6,13.9],[13.3,-6.5],[-8.1,-5],[-2.9,7.6]],[[-27,8.9],[14.1,-3.8],[-7.2,-6.5],[-4.6,6.8]]]}, TY = {"u":2114,"o":2115};
    var B = window.MDZBoat = { version: 1, err: null, list: [], by: {}, made: 0, backs: 0, sunk: 0, placed: 0, raw: false, log: [], seat: -1 };
    var CFG = B.cfg = { deck: [44, 19], each: [1, 2], coastTries: 40, spot: 52, hold: true };
    if (!META || !TY) { B.err = "no meta"; return; }
    var KIND = 8, NH = META.headings, TAU = Math.PI * 2, SPOTS = META.spots;
    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    function local(o) { return o && !o.__mdzRemoteVisual && !o.__mdzHurtbox; }
    function first(r, t) { var q = r.S[t] && r.S[t].q || []; for (var i = 0; i < q.length; i++) if (local(q[i])) return q[i]; return null; }
    function call(n, a) { try { return window.c2_callFunction(n, a || []); } catch (e) { B.err = n + ": " + e; } }
    function logp(s) { B.log.push(s); if (B.log.length > 60) B.log.shift(); }
    function lay(r, n) { var a = r.wa && r.wa.ua || []; for (var i = 0; i < a.length; i++) if (a[i] && a[i].name === n) return a[i]; return null; }
    function alive(r, o) { try { return !!o && r.tj(o.uid) === o; } catch (e) { return false; } }
    var GC = { r: null, n: 0, m: {} };
    function gvar(r, n) { if (GC.r !== r || GC.n !== r.tD.length) { GC.r = r; GC.n = r.tD.length; GC.m = {}; } var v = GC.m[n]; if (!v && r.tD) { v = r.tD.find(function (q) { return q && q.name === n; }); if (v) GC.m[n] = v; } return v || null; }
    function getG(r, n) { var v = gvar(r, n); return v ? v.data : 0; }
    var FAM = null, FAMr = null;
    function fam(r) { if (FAMr !== r) { FAMr = r; FAM = r.S.find(function (t) { return t && t.name === "t1067"; }); } return FAM; }
    function voff(r, c) { var f = fam(r); return c.type.ro && f ? c.type.ro[f.Vf] || 0 : 0; }
    function cv(r, c, i) { return Number(c.cc[voff(r, c) + i]) || 0; }
    function net() { try { var n = window.MDZNet; return n && n.inst && n.inst.connected ? n.inst : null; } catch (e) { return null; } }
    function role() { var n = net(); return n ? (n.role === "host" ? "host" : "client") : "off"; }
    function hostUid(c) { return c.__mdzPuppet ? Number(c.__mdzPuppet) : c.uid; }
    function pinOf(o) { var a = o && o.da || []; for (var i = 0; i < a.length; i++) if (a[i] && "Gb" in a[i] && "pm" in a[i] && "mg" in a[i]) return a[i]; return null; }
    function heading(c) { var a = ((c.u || 0) % TAU + TAU) % TAU; return Math.round(a / TAU * NH) % NH; }
    // ---- water: the raw test (not a deck of ours), the map's void
    function water(x, y) { var S = window.MDZSwim; if (!S || !S.waterPt) return false; if (window.MDZRiver && MDZRiver.boatWet && MDZRiver.boatWet(x, y)) return true;   // (round 79) under a river bridge (net/mdz_river.js)
        B.raw = true; try { return !!S.waterPt(x, y) && !(S.isVoid && S.isVoid(x, y)); } catch (e) { return false; } finally { B.raw = false; } }
    function afloat(c) { if (!water(c.x, c.y)) return false; var h = c.u || 0, ok = 0; for (var k = -1; k <= 1; k += 2) if (water(c.x - Math.cos(h) * 34 * k, c.y - Math.sin(h) * 34 * k * 0.71)) ok++; return ok >= 1; }   // the middle and the bow or the stern
    // ---- the boats of this map
    function scan(r) {
        var q = r.S[809] && r.S[809].q || [], i;
        for (i = B.list.length - 1; i >= 0; i--) { var b = B.list[i]; if (!alive(r, b.c) || b.c.uid !== b.uid || cv(r, b.c, 0) !== KIND) { kill(r, b); B.list.splice(i, 1); delete B.by[b.uid]; } }
        for (i = 0; i < q.length; i++) { var c = q[i]; if (c && cv(r, c, 0) === KIND && !B.by[c.uid] && !(c.x < 0 && c.y < 0)) { var nb = { uid: c.uid, c: c, col: Math.max(0, Math.min(2, cv(r, c, 9) | 0)), lx: c.x, ly: c.y, lu: c.u || 0, sinkAt: 0 }; B.list.push(nb); B.by[c.uid] = nb; logp("boat " + c.uid); } }
    }
    function pics(r, b) {   // the pictures pinned to this body (made once; after a load the saved ones are taken up)
        if (b.pu && alive(r, b.pu) && b.po && alive(r, b.po)) return;
        var U = r.S[TY.u], O = r.S[TY.o], fu = null, fo = null; (U && U.q || []).forEach(function (o) { if (Number(o.cc[0]) === b.uid) fu = o; }); (O && O.q || []).forEach(function (o) { if (Number(o.cc[0]) === b.uid) fo = o; });
        if (!fu || !fo) { if (fu) r.$e(fu); if (fo) r.$e(fo); call("boat_make", [b.uid, b.col]); (U.q || []).forEach(function (o) { if (Number(o.cc[0]) === b.uid) fu = o; }); (O.q || []).forEach(function (o) { if (Number(o.cc[0]) === b.uid) fo = o; }); B.made++; }
        b.pu = fu; b.po = fo; }
    // the UAZ's own pictures of this body (t808 in its container; rust / dirt / exhaust if any were left) are never shown: the boat is its two pictures
    // (round 79 T5, 12-22, the user: "a floating car1_x-sheet0 under it") the rust t1175 is the game's own (v0 = the body's uid; Drivable vehicles
    // remakes it when it is missing and moves it to t808 every tick): found by position only in the first scans, a later one stayed drawn (probe
    // r79rust: a boat's rust 4500 px off). Hidden by its v0 on every tick
    function hideParts(r, b) { (r.S[1175] && r.S[1175].q || []).forEach(function (o) { if (Number(o.cc[0]) === b.uid) o.visible = false; }); if (b.hid && b.hid.every(function (o) { return alive(r, o) && !o.visible; }) && b.hidN > 3) return; b.hid = []; b.hidN = (b.hidN || 0) + 1;
        [808, 1175, 810, 819].forEach(function (t) { var R = t === 810 || t === 819 ? 56 : 8; (r.S[t] && r.S[t].q || []).forEach(function (o) { if (Math.abs(o.x - b.c.x) < R && Math.abs(o.y - b.c.y) < R) { o.visible = false; b.hid.push(o); } }); }); }
    // C2 sprites rescale by (new frame size / old frame size) on every frame change: begun at the t808 template's size, a boat turned through its
    // 32 headings (each its own size) came out stretched and sheared (probe r78boat, 233 degrees). Each picture at its frame's own size.
    function trueSize(o) { var a = o && o.ab, f = a && a.frames && a.frames[o.Y | 0]; if (!f || !f.width) return; if (o.width !== f.width || o.height !== f.height) { o.width = f.width; o.height = f.height; o.P && o.P(); } }
    function kill(r, b) { [b.pu, b.po].forEach(function (o) { if (o && alive(r, o)) try { r.$e(o); } catch (e) { } }); b.pu = b.po = null; }
    function orphans(r) { [TY.u, TY.o].forEach(function (t) { var T = r.S[t]; (T && T.q || []).slice().forEach(function (o) { if (o.x < -1000 && o.y < -1000) return; if (!B.by[Number(o.cc[0])]) try { r.$e(o); } catch (e) { } }); }); }
    // ---- who is aboard here: the local survivor's car (t181 v45 / v46) and seat
    function mine(r) { var d = first(r, 181); return d && d.cc && d.cc[45] ? Number(d.cc[46]) : -1; }
    function seatOf(b) { var n = net(); if (!n) return 0; return Number(n.myCar) === hostUid(b.c) ? Math.max(0, Math.min(3, Number(n.mySeat) || 0)) : 0; }
    // ---- RIDERS (round 79 Q3, the user: "i tried the boat and it was hideous, please make it look good when player is riding it, also let my companions
    //   ride it aswell. also fix the issue when riding it, the player's gear on the doll gets glitched"). In a car the game shows nobody; in the boat the doll
    //   stood on the game's last frame (the boarding direction), its gear trailing the body on the move, the helmsman inside the outboard motor. Now
    //   the helmsman sits SIT_IN px ahead of the motor; following companions get in as into a car (the game's Bot_friend_getincar - its OnCollision(car)
    //   never fires, the boat's body has no collisions) and take the free seats; they shoot by their orders (mdz_bell.js rideTick), get out with the
    //   survivor (the game's bailout). How they look is the game's own rules (patch 97zzz-r79u B2: facing the bow, the idle pose, every piece on its
    //   body; the others see it by the doll's own animation name)
    var BOAT_EDGE = 80;
    var SIT_IN = 11, MATE_T = [529, 1548, 1554, 1560, 1566], CREW = [];
    function seatSpot(b, seat) { var s = SPOTS[heading(b.c)] && SPOTS[heading(b.c)][seat] || [0, 0], d = Math.hypot(s[0], s[1]); if (seat === 0 && d > SIT_IN + 4) s = [s[0] * (d - SIT_IN) / d, s[1] * (d - SIT_IN) / d]; return s; }
    // the pin's distance / angle: the place of this seat at this heading; the same two numbers in $mdz_seat_d<k> / $mdz_seat_a<k> (degrees): patch 97zzz-r79u
    // B2 puts the rider there in the events already (Pin's own formula), so its pieces' pins do not trail it on the move (k "" = the survivor, 1-5 = a companion slot)
    function setG(r, n, v) { var g = gvar(r, n); if (g && g.data !== v) g.data = v; }
    function pinAt(r, o, b, seat, k) { var p = pinOf(o); if (!p || p.Gb !== b.c) return false; var s = seatSpot(b, seat); p.mg = Math.hypot(s[0], s[1]); p.pm = p.mg ? Math.atan2(s[1], s[0]) - (b.c.u || 0) : 0;
        setG(r, "mdz_seat_d" + k, p.mg); setG(r, "mdz_seat_a" + k, p.pm * 180 / Math.PI); return true; }
    function placeMe(r, b, seat) { var me = first(r, 193); if (me) pinAt(r, me, b, seat, ""); }
    function dirOf(c) { var a = ((c.u || 0) % TAU + TAU) % TAU; return ["right", "down", "left", "up"][Math.round(a / (TAU / 4)) % 4]; }   // (the bow: the picture is top-down)
    function crewTick(r, b, now) {
        var taken = {}, n = net(), L = [], free = []; taken[B.seat] = 1;
        if (n && n.seats) (n.seats[hostUid(b.c)] || []).forEach(function (id, i) { if (id !== undefined && id !== null && id !== "") taken[i] = 1; });
        for (var i = 0; i < 4; i++) if (!taken[i]) free.push(i);
        MATE_T.forEach(function (t, j) { (r.S[t] && r.S[t].q || []).forEach(function (c) { if (!local(c) || c.__mdzPuppet || !(c.cc[4] > 0)) return; var k = j + 1, p = pinOf(c);
            if (c.cc[29]) { if (p && p.Gb === b.c) L.push({ c: c, k: k }); return; }
            // (following and sent to the car by the game - v30 - at its side: in, while a seat is free)
            if (c.cc[30] && !c.cc[31] && L.length < free.length && Math.hypot(c.x - b.c.x, c.y - b.c.y) < 72) { call("Bot_friend_getincar" + (k > 1 ? "_c" + k : "")); p = pinOf(c); if (c.cc[29] && p && p.Gb === b.c) { L.push({ c: c, k: k }); logp("companion " + k + " in " + b.uid); } } }); });
        var out = []; L.forEach(function (m, j) { var seat = free[j]; if (seat === undefined) { call("Bot_friend_bailout" + (m.k > 1 ? "_c" + m.k : "")); return; } pinAt(r, m.c, b, seat, m.k); out.push({ c: m.c, k: m.k, seat: seat }); });
        return out;
    }
    // the survivor seated here (its bow's direction) / the companions aboard (their seats)
    B.pose = function () { var r = rt(); if (!inMap(r)) return null; var my = mine(r), b = my > 0 ? B.by[my] : null; return b && !b.sinkAt ? { dir: dirOf(b.c), seat: B.seat, uid: b.uid } : null; };
    B.crew = function () { return CREW; };

    // ---- the deck of a parked boat (mdz_swim.js: wetHere / waterPt)
    B.dry = function (x, y) { if (B.raw) return false; for (var i = 0; i < B.list.length; i++) { var b = B.list[i]; if (!b.park) continue; var c = b.c, h = c.u || 0, dx = x - c.x, dy = y - c.y,   /* (the boat's picture is top-down: boat-bake.html camera()) */ a = dx * Math.cos(h) + dy * Math.sin(h), q = -dx * Math.sin(h) + dy * Math.cos(h);
        if ((a * a) / (CFG.deck[0] * CFG.deck[0]) + (q * q) / (CFG.deck[1] * CFG.deck[1]) <= 1) return true; } return false; };
    // ---- the clock
    var lastOut = null;
    function tick() {
        var r = rt(); if (!inMap(r)) { B.list = []; B.by = {}; return; } scan(r); var now = Date.now(), my = mine(r), drove = null;
        B.list.forEach(function (b) { var c = b.c; pics(r, b); trueSize(b.pu); trueSize(b.po); hideParts(r, b); c.Gd = false;
            var hp = cv(r, c, 1), aboard = my === c.uid, nobody = !(net() && net().seatOcc && Number(net().seatOcc[hostUid(c)]) > 0) && !aboard && !(role() === "host" && net().seats && (net().seats[c.uid] || []).length);
            if (aboard) { drove = b; placeMe(r, b, B.seat = seatOf(b)); }
            // on the water: the machine that moves it (its helmsman here; nobody's: the host / single player)
            // (12-23 Q16, r79mpboat: driven west from the start it stopped at x -3 - only the layout's bound - its helmsman at x -19, and the other players'
            // games hide a doll at x < 0 as a parked one: the rider vanished for them) the moving machine keeps a boat BOAT_EDGE px inside the world's left / top
            if ((aboard && B.seat === 0 || nobody && role() !== "client") && !b.sinkAt && (c.x < BOAT_EDGE || c.y < BOAT_EDGE)) { c.x = Math.max(BOAT_EDGE, c.x); c.y = Math.max(BOAT_EDGE, c.y); c.P && c.P(); call("boat_stop", [c.uid]); B.edges = (B.edges || 0) + 1; }
            if (CFG.hold && (aboard && B.seat === 0 || nobody && role() !== "client") && !b.sinkAt) {
                if (afloat(c)) { b.lx = c.x; b.ly = c.y; b.lu = c.u || 0; } else if (Math.hypot(c.x - b.lx, c.y - b.ly) < 400) { c.x = b.lx; c.y = b.ly; c.P && c.P(); call("boat_stop", [c.uid]); B.backs++; } }
            b.park = !b.sinkAt && water(c.x, c.y) && !(aboard && B.seat === 0) && nobody;
            // sinking: condition 0
            if (hp <= 0 && !b.sinkAt) { b.sinkAt = now; if (aboard) call("mp_key_vehicle"); logp("sinking " + c.uid); }
            if (b.sinkAt) { var k = Math.min(1, (now - b.sinkAt) / 3000); [b.pu, b.po].forEach(function (o) { if (o) o.opacity = 1 - k; }); if (k >= 1 && role() !== "client") { kill(r, b); try { r.$e(c); } catch (e) { } B.sunk++; } }
        });
        // out of the boat on the water (round 79 Q3): it stops where its riders got out (the game's boat_stop) - not coasting on without them
        if (lastOut && !drove) { var lc = lastOut.c; if (lc && !lastOut.sinkAt && B.by[lc.uid] === lastOut && water(lc.x, lc.y)) call("boat_stop", [lc.uid]); lastOut = null; } if (drove) lastOut = drove;
        CREW = drove && !drove.sinkAt && role() !== "client" ? crewTick(r, drove, now) : []; B.crewN = CREW.length;
        orphans(r); place(r, now); fish(r, my);
    }
    // ---- fishing at sea: the game's rods catch on a fishing spot t835 under the doll t181 (Use_item 86 / 87, rule 605987449333071); the game makes
    // them only along the coast every 20 s (928925726462217, kind v1: sea fish 91 / 92; 315623776197625 clears that kind every 20 s). Standing in a
    // parked boat a spot of that kind is kept under the survivor; taken away when they step out.
    var spot = null;
    function fish(r, my) {
        // (a spot made this tick is in its type's list only from the next one, and one destroyed then may stay: each tick the list is the truth -
        // one kept, any other of ours destroyed; probe r78boat saw two)
        var d = first(r, 181), on = !!(d && my < 0 && B.dry(d.x, d.y)), q = (r.S[835] && r.S[835].q || []).filter(function (o) { return o.__mdzBoatFish; }), now = Date.now();
        var keep = on ? (q[0] || (spot && now - spot.__mdzBoatFish < 1000 ? spot : null)) : null;
        q.forEach(function (o) { if (o !== keep) try { r.$e(o); } catch (e) { } });
        if (!on) { spot = null; return; }
        if (!keep) { var T = r.S[835], L = lay(r, "zed_resp"); if (!T || !L) return; try { keep = r.Yn(T, L, d.x, d.y); } catch (e) { keep = null; } if (!keep) return; keep.cc[1] = 1; keep.__mdzBoatFish = now; B.spots = (B.spots || 0) + 1; }
        spot = keep; if (Math.abs(spot.x - d.x) > 4 || Math.abs(spot.y - d.y) > 4) { spot.x = d.x; spot.y = d.y; spot.P && spot.P(); }
    }
    // ---- where the boats are set out: per island, 1-2 on each coast's water just off a beach
    // (a travel sets $CurrentLevel before the Map layout starts again, which ends every instance: boats set out in between were lost with the old map
    // and the key kept - probe r78boatdbg) only on a settled map: the same key and the same survivor for 5 s
    var placeAt = 0, SET = { key: "", uid: 0, since: 0 };
    function place(r, now) {
        if (role() === "client" || now - placeAt < 1000) return; placeAt = now; var key = getG(r, "CurrentLevel") + "|" + getG(r, "SEED_RUN") + "|w" + Math.round(r.wa.width) + "|" + ((r.S[514] && r.S[514].q || []).length), g = gvar(r, "mdz_boat_key")   /* (round 79 last list 12-23) + the map's size: an island laid again bigger (islands B / C added: 36850 -> 102400 wide, 528 -> 800 cells) ends the boats set out on the first one - they go out again on the finished map */, me = first(r, 193);
        // (Q25, the user: "island 1-4 has a island B but its just vast ocean. please dont add a rubber boat on it, only on island 5+ that contains an
        //  island A,B,C will spawn a rubber boat both in west and east coast oceans") islands 1-4 ($CurrentLevel < 4): none set out
        if (Number(getG(r, "CurrentLevel")) < 4) return;
        // (round 79 last list 12-23, the user: "in 16x16, 32x32 and 64x64 boats from east coast in island 5 and above spawns on land instead of being in water")
        // the boats went out while the island was still being laid: the location grid still growing (islands B / C come after - the east pair set at
        // x 34628 with the last marker later at 51180: open sea then, land after), the swim edge not set yet (the west pair at x 4, in the void) - and the
        // pieces laid after took them away, the key already marked. Now only on a settled map: the swim edge set, the oil rig's seas laid, the grid's size
        // and reach unchanged for 5 s (probe tools/test/round79-probes/r79eastboat.cjs)
        var M = r.S[514] && r.S[514].q || []; if (!M.length || !window.MDZSwim || !(MDZSwim.edge > 0)) return;
        if (window.MDZOilRig && typeof MDZOilRig.placedOk === "function" && !MDZOilRig.placedOk()) return;
        var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; M.forEach(function (m) { x0 = Math.min(x0, m.x); x1 = Math.max(x1, m.x); y0 = Math.min(y0, m.y); y1 = Math.max(y1, m.y); });
        var shape = M.length + "|" + Math.round(x0) + "|" + Math.round(x1) + "|" + Math.round(y0) + "|" + Math.round(y1);
        if (!me || SET.key !== key || SET.uid !== me.uid || SET.n !== shape) { SET.key = key; SET.uid = me ? me.uid : 0; SET.n = shape; SET.since = now; return; } if (now - SET.since < 5000 || !g || String(g.data) === key) return;
        // (round 79 last list 12-23, the user: "the new vehicles such as bell 47g and boats ... kept spawning in airfield and the locations multiple times despite
        // the vehicle didnt even explode or lost") the same island (level | seed) seen at another size - a save from before the size went in the key, or
        // the map's size read differently on a load - while boats of ours still float here: the key only brought up to date, no second set
        var sameIsle = String(g.data).split("|").slice(0, 2).join("|") === key.split("|").slice(0, 2).join("|"); scan(r);
        if (sameIsle && B.list.length) { g.data = key; B.keptSet = (B.keptSet || 0) + 1; logp("same island at another size, " + B.list.length + " boats kept: no second set"); return; }
        var got = 0;
        [-1, 1].forEach(function (side) { var want = CFG.each[0] + Math.floor(Math.random() * (CFG.each[1] - CFG.each[0] + 1)), n = 0;
            for (var t = 0; t < CFG.coastTries && n < want; t++) { var y = y0 + 300 + Math.random() * Math.max(200, y1 - y0 - 600), x = side < 0 ? x0 + 200 : x1 - 200, ok = null;
                for (var k = 0; k < 160 && !ok; k++) { x += side * 24; if (water(x, y) && water(x + side * CFG.spot, y) && water(x + side * 2 * CFG.spot, y) && water(x + side * CFG.spot, y - 34) && water(x + side * CFG.spot, y + 34)) ok = [x + side * CFG.spot, y]; }   // (the whole hull afloat, a boat's length off the beach)
                if (!ok || B.list.some(function (b) { return Math.hypot(b.c.x - ok[0], b.c.y - ok[1]) < 300; })) continue;
                var u = Number(call("Car_spawn_at", [KIND, Math.round(ok[0]), Math.round(ok[1]), side < 0 ? 180 : 0])); if (u) { n++; got++; logp("placed " + u + " at " + Math.round(ok[0]) + "," + Math.round(ok[1])); } } });
        g.data = key; B.placed += got; scan(r);
    }
    B.spawn = function (x, y, ang, col) { var r = rt(); if (!inMap(r)) return null; var u = Number(call("Car_spawn_at", [KIND, Math.round(x), Math.round(y), ang || 0])), c = u ? r.tj(u) : null; if (c && col !== undefined) { c.cc[voff(r, c) + 9] = col; } scan(r); return c ? B.by[c.uid] || null : null; };
    // (the toolkit) on the water nearest the survivor: rings out to 1500 px, the first place where a boat floats
    B.spawnNear = function (col) { var r = rt(), me = r && first(r, 193); if (!me) return null; for (var R = 60; R <= 1500; R += 40) for (var k = 0; k < 24; k++) { var a = k / 24 * TAU, x = me.x + Math.cos(a) * R, y = me.y + Math.sin(a) * R * 0.8;
        if (water(x, y) && water(x + 40, y) && water(x - 40, y) && water(x, y + 24) && water(x, y - 24)) return B.spawn(x, y, Math.round(a * 180 / Math.PI), col); } return null; };
    B.near = function (d) { var r = rt(), me = r && first(r, 193); if (!me) return null; var best = null, bd = d || 1e9; B.list.forEach(function (b) { var q = Math.hypot(b.c.x - me.x, b.c.y - me.y); if (q < bd) { bd = q; best = b; } }); return best; };
    B.water = water; B.tick = tick;
    setInterval(function () { try { tick(); } catch (e) { B.err = String(e && e.stack || e); } }, 100);
})();
