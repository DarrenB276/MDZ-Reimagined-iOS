// mdz_stream.js - big-map work by distance (round 77, 3.0.0-mp28b2, 2026-12-18).
//   The user: "proceed with the big-map streaming plan" (round 75 c4: "very laggy on larger maps. we should optimize it").
// Docs: docs/native-mp/ROUND77.md. The game's side: tools/patch/97zzz-r77.cjs.
//   POINTS  every 250 ms: $strm_x0..5 / $strm_y0..5 = the survivors' spots (this machine's survivor first - its anchor t193, else the camera
//           t225 - then up to five remote survivors, their shadows t1466); unused points far away. $strm_on = 1 while they cover everyone
//           (more than five remote survivors: 0 = the game's car loops run for every car again, as before). The car loops of 97zzz-r77 V
//           read them: only cars within $strm_r px of a point.
//   SLOTS   the runtime calls each behaviour of each instance every tick (patch 97zb's per-type slot lists m.__mdzBS = [tick, tick2, post-tick]).
//           - the zombie spawn points t216 (2,600+ on 64x64) never move and nothing pins them: their DestroyOutsideLayout tick slot and their
//             Pin post-tick slot are left out; each new or moved one gets the game's outside-the-layout check once from here (within 250 ms) -
//             the same answer as the check every tick. A pinned one (never seen) puts the Pin slot back.
//           (the minimap tiles t519 are already skipped while their frame stands still: MDZNet perfTilePins, round 46)
(function () {
    "use strict";
    var S = window.MDZStream = { version: 1, err: null, on: true, pts: [], ticks: 0 };
    var CFG = S.cfg = { every: 250, r: 2600, remote: 5 };
    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }
    function inMap(r) { return r && r.wa && r.wa.name === "Map"; }
    var GC = { r: null, n: 0, m: {} };
    function gv(r, n) { if (GC.r !== r || GC.n !== r.tD.length) { GC.r = r; GC.n = r.tD.length; GC.m = {}; } var v = GC.m[n]; if (!v) { v = r.tD.find(function (q) { return q && q.name === n; }); if (v) GC.m[n] = v; } return v; }
    function setG(r, n, x) { var v = gv(r, n); if (v && v.data !== x) v.data = x; }
    function local(o) { return o && !o.__mdzRemoteVisual && !o.__mdzHurtbox; }
    function inst(r, t) { return r.S[t] && r.S[t].q || []; }
    function tick() {
        var r = rt(); if (!inMap(r) || !gv(r, "strm_on")) return; S.ticks++;
        var P = [], me = null, q = inst(r, 193), i;
        for (i = 0; i < q.length; i++) if (local(q[i])) { me = q[i]; break; }
        if (!me) me = inst(r, 225)[0] || null;
        if (me) P.push([me.x, me.y]);
        var R = inst(r, 1466); for (i = 0; i < R.length; i++) if (R[i] && isFinite(R[i].x) && R[i].x > -1e8) P.push([R[i].x, R[i].y]);
        var on = S.on && P.length > 0 && P.length <= CFG.remote + 1 ? 1 : 0;
        setG(r, "strm_r", CFG.r);
        for (i = 0; i < 6; i++) { setG(r, "strm_x" + i, on && P[i] ? P[i][0] : -1e9); setG(r, "strm_y" + i, on && P[i] ? P[i][1] : -1e9); }
        setG(r, "strm_on", on); S.pts = P;
        try { spawnPoints(r); } catch (e) { S.err = "spawn: " + (e && e.stack || e); }
    }

    // ---- the behaviour slots ----------------------------------------------------------------------------------------------------------
    function slotOf(T, name) { var d = T.q[0], i; if (!d || !d.da) return -1; for (i = 0; i < d.da.length; i++) if (d.da[i] && d.da[i].type && d.da[i].type.name === name) return i; return -1; }
    function slots(T, p) { var c = T.__mdzBS; return c && T.q[0] && T.q[0].da && c[3] === T.q[0].da.length ? c[p] : null; }
    function drop(T, p, k) { var L = slots(T, p), i = L ? L.indexOf(k) : -1; if (i < 0) return false; L.splice(i, 1); return true; }
    function keep(T, p, k) { var L = slots(T, p); if (!L || L.indexOf(k) >= 0) return false; L.push(k); L.sort(function (a, b) { return a - b; }); return true; }
    var SP = S.spawn = { k: -1, off: false, checked: 0, pk: -1, pinOff: false };
    function spawnPoints(r) {
        var T = r.S[216]; if (!T || !T.q || !T.q.length || T.name !== "t216") return; var k = slotOf(T, "DestroyOutsideLayout"); if (k < 0) return;
        if (!SP.off || SP.k !== k) { if (!drop(T, 0, k)) return; SP.off = true; SP.k = k; }
        else if (slots(T, 0) && slots(T, 0).indexOf(k) >= 0) { drop(T, 0, k); }     // (the lists were made again)
        var pk = slotOf(T, "Pin"); if (pk >= 0 && !SP.pinOff && !SP.pinBack && drop(T, 2, pk)) { SP.pinOff = true; SP.pk = pk; } else if (SP.pinOff && slots(T, 2) && slots(T, 2).indexOf(pk) >= 0) drop(T, 2, pk);
        var q = T.q.slice(), i, o, b, pinned = false;
        for (i = 0; i < q.length; i++) { o = q[i]; if (o.__strmU === o.uid && o.__strmX === o.x && o.__strmY === o.y) continue; o.__strmU = o.uid; o.__strmX = o.x; o.__strmY = o.y; b = o.da && o.da[k]; if (b && b.ya) { b.ya(); SP.checked++; } }
        if (SP.pinOff && pk >= 0) { for (i = 0; i < q.length; i++) if (q[i].da && q[i].da[pk] && q[i].da[pk].Gb) { pinned = true; break; } if (pinned) { keep(T, 2, pk); SP.pinOff = false; SP.pinBack = (SP.pinBack || 0) + 1; } }
    }
    setInterval(function () { try { tick(); } catch (e) { S.err = String(e && e.stack || e); } }, CFG.every);
    S.tick = tick;

    // ---- /*r79gate*/ (round 79 12-23) the load gate -----------------------------------------------------------------------------------------
    // The user: "all the oil rig, islands, cargo ship and other places, rivers and traffic signs and road signs and road light poles should spawn during map
    // generation/map loading. not after". Those are laid by scripts (net/mdz_oilrig.js, mdz_river.js, mdz_props.js) once the game's own loading is over
    // ($level_loading 0) - the players saw them come in after the loading screen went. The game's loading cover is its own: the fade sprite t342 (Fade
    // behaviours "fadein" / "fadeout", layer "fade") with the loader's logo t411, sky t665 and city t661 (Bullets) - made by Map generation (a new game, an
    // island travel, a session join: Level_change / RestartLayout) and by Start events > On load complete (Continue, a quick load, a world from Saves). The gate
    // keeps that cover as it is (its behaviours' ticks skipped while it is fully up: no fade, the logo and sky stay) until every placer's ready() says so
    // (MDZOilRig.ready / MDZRiver.ready / MDZProps.ready - a missing one counts as ready), at most G.max ms after the game itself would have lifted it. A sleep /
    // death fade (t342 without a fresh loader logo) is never held. Nothing new is drawn; nothing is sent (each machine its own cover: a host never waits for a
    // client). The placers hurry while it holds (shorter settle / tick). MDZStream.gate: hold, why, last { how, held ms }, holds, timeouts
    var G = S.gate = { on: true, hold: false, uid: 0, cov: null, since: 0, gameAt: 0, done: false, loading: false, why: "", max: 20000, holds: 0, timeouts: 0, released: 0, last: null, logoUid: 0, logoAt: 0, wrapped: 0, checkAt: 0, frameAt: 0 };
    function typeOk(r, t) { var T = r.S[t]; return !!(T && T.name === "t" + t); }
    function firstOn(r, t, lay) { if (!typeOk(r, t)) return null; var q = inst(r, t); for (var i = 0; i < q.length; i++) { var o = q[i]; if (o && o.C && o.C.name === lay) return o; } return null; }
    // a behaviour's tick (.ya) skipped while the gate holds and the cover is fully up; a Fade only once its own object is fully up too (a fade-in runs on)
    function freeze(o) { var da = o && o.da || []; for (var i = 0; i < da.length; i++) { var b = da[i]; if (!b || b.__gateOrig || typeof b.ya !== "function") continue; var nm = String(b.type && b.type.name || "");
            if (/^pin$/i.test(nm)) continue;
            (function (b, fade) { b.__gateOrig = b.ya; b.ya = function () { var c = G.cov; if (G.hold && c && c.uid === G.uid && c.opacity >= 0.98 && (!fade || o.opacity >= 0.98)) return; return b.__gateOrig.apply(this, arguments); }; })(b, /fade/i.test(nm));
            G.wrapped++; } }
    function num(r, n) { var v = gv(r, n); return v ? Number(v.data) || 0 : 0; }
    function notReady() { var L = [["MDZOilRig", "oil"], ["MDZRiver", "river"], ["MDZProps", "props"]];
        for (var i = 0; i < L.length; i++) { var m = window[L[i][0]]; if (!m || typeof m.ready !== "function") continue; var ok = true; try { ok = !!m.ready(); } catch (e) { ok = true; } if (!ok) return m.readyWhy || L[i][1]; }
        return ""; }
    function release(how, now) { G.last = { how: how, held: G.gameAt ? now - G.gameAt : 0, at: now }; G.hold = false; G.done = true; G.released++; }
    function gateTick(r, now) {
        if (!G.on || !inMap(r)) { G.hold = false; G.uid = 0; G.cov = null; return; }
        var cov = firstOn(r, 342, "fade"), logo = firstOn(r, 411, "fade");
        if (logo && logo.uid !== G.logoUid) { G.logoUid = logo.uid; G.logoAt = now; }
        if (!cov) { if (G.hold) release("cover gone", now); G.uid = 0; G.cov = null; return; }
        if (cov.uid !== G.uid) { G.uid = cov.uid; G.cov = cov; G.since = now; G.gameAt = 0; G.done = false; G.loading = false; G.hold = false; G.why = ""; }
        if (G.done) return;
        var ll = num(r, "level_loading"), lc = num(r, "levelchanging"), O = window.MDZOilRig;
        if (ll === 1) G.loading = true;
        if (!G.loading && logo && (Math.abs(G.logoAt - G.since) < 1500 || (O && O.loadedAt && Math.abs(O.loadedAt - G.since) < 1500))) G.loading = true;
        if (!G.loading) { if (now - G.since > 3000) G.done = true; return; }   // (not a loading cover)
        freeze(cov); if (logo) freeze(logo); [665, 661].forEach(function (t) { var a = firstOn(r, t, "fade"); if (a) freeze(a); });
        if (ll === 1 || lc === 1) { if (!G.hold) G.holds++; G.hold = true; G.why = "the game's own loading"; return; }
        if (!G.gameAt) G.gameAt = now;
        if (G.hold && now - G.checkAt < 150) return; G.checkAt = now;
        var why = notReady();
        if (!why) { release("ready", now); return; }
        if (now - G.gameAt > G.max) { G.timeouts++; release("timeout (" + why + ")", now); return; }
        if (!G.hold) G.holds++; G.hold = true; G.why = why;
    }
    G.tick = function () { var r = rt(); if (r) gateTick(r, Date.now()); };
    // each drawn frame (MDZOilRig's draw hook, before the frame's first layer), else every 100 ms (a hidden tab, a dedicated server)
    (function hook() { var O = window.MDZOilRig; if (O && O.frameHooks) { O.frameHooks.push(function (r, t) { G.frameAt = Date.now(); try { gateTick(r, G.frameAt); } catch (e) { G.err = String(e && e.stack || e).slice(0, 300); } }); G.hooked = true; } else if (!G.hookTries || G.hookTries < 40) { G.hookTries = (G.hookTries || 0) + 1; setTimeout(hook, 500); } })();
    setInterval(function () { if (Date.now() - G.frameAt < 300) return; try { var r = rt(); if (r) gateTick(r, Date.now()); } catch (e) { G.err = String(e && e.stack || e).slice(0, 300); } }, 100);
})();
