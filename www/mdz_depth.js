// mdz_depth.js - heights for the aim and the rounds on an OilRig (3.0.0 mp28b_oilrig, 2026-12-16; the user: "rules are good").
//   0 the sea / a landing, 1 a deck or a bridge, 2 a roof or a raised floor (net/mdz_oilrig.js MDZOilRig.trackLevel: the areas of the rig, followed
//   from step to step, so a roof over a deck is not mixed up with the deck). A helicopter is above all of them: net/mdz_bell.js has its own rules.
//   * the floor is cover: two bodies at different heights neither aim at nor hit each other ...
//   * ... unless the one above stands at the edge (within EDGE px of where its floor ends, toward the other): then both can
//   * on a stair / a ladder = exposed to both ends
// Auto-aim: x.AimAllowed (net/mdznet.plugin.js) asks aimOk. Manual aim: the rounds - a body covered from a round's shooter lets it through
// (its collisions off while that round passes). Nothing runs where there is no rig near. Docs: docs/native-mp/BELL47.md.
(function () {
    "use strict";
    var EDGE = 34, D = window.MDZDepth = { version: 1, EDGE: EDGE, asked: 0, denied: 0, passed: 0, err: null };
    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }   // (round 77) kept: the anti-cheat's guard getters cost a stack each call
    function me181(r) { var q = r.S[181] && r.S[181].q; return q && q[0]; }
    function me193(r) { var q = r.S[193] && r.S[193].q || []; for (var i = 0; i < q.length; i++) if (q[i] && !q[i].__mdzRemoteVisual && !q[i].__mdzHurtbox) return q[i]; return null; }
    // where a body stands: { h, edge(dx, dy) } or null (no rig near)
    function at(o) { var O = window.MDZOilRig; if (!O || !O.trackLevel || !O.rigs || !O.rigs.length || !o) return null; return O.trackLevel(o); }
    // (12-20, the user: "me shooting at the mercenaries on top of the building also not hitting them ... make 2nd floor fully working 100%") a mercenary
    // (mdz_merc.js v23 10-16) that shoots - v28 - is out at the floor's edge for EXPOSE_MS: both ways (it shot at you, you can shoot back)
    var EXPOSE_MS = 3500;
    function exposed(o, now) { if (!o || !o.cc) return false; var ro = Number(o.cc[23]); if (!(ro >= 10 && ro <= 16)) return false; if (Number(o.cc[28]) > 0) { o.__expAt = now; return true; } return !!o.__expAt && now - o.__expAt < EXPOSE_MS; }
    D.exposed = exposed;
    // is b hidden from a (by the floor between them)?
    D.covered = function (a, b) {
        if (window.MDZBell && window.MDZBell.boarded) return false;
        var A = at(a), B = at(b); if (!A || !B || A.rig !== B.rig || A.h === B.h || A.conn || B.conn) return false;
        var now = Date.now(); if (exposed(a, now) || exposed(b, now)) return false;
        var up = A.h > B.h ? A : B, dn = up === A ? B : A, dx = dn.x - up.x, dy = dn.y - up.y, l = Math.hypot(dx, dy) || 1;
        return !up.edge(dx / l * EDGE, dy / l * EDGE);
    };
    D.aimOk = function (inst, r) { D.asked++; try { if (inst.__mdzHeli) return true; var m = me193(r || rt()); if (m && D.covered(m, inst)) { D.denied++; return false; } } catch (e) { D.err = String(e); } return true; };
    var FAM = null, FB = null, famR = null, off = [], SHOT = {}, CARRY_PX = 26, CARRY_MAX = 700;
    function tick() {
        var r = rt(), O = window.MDZOilRig; for (var i = 0; i < off.length; i++) { var q = off[i]; if (q[0].uid === q[1]) q[0].Gd = true; } off.length = 0;
        if (!r || !r.S || !O || !O.rigs || !O.rigs.length || !r.wa || r.wa.name !== "Map") return; var p = me193(r), box = me181(r); if (!p || !box || !at(p)) return;
        if (famR !== r) { famR = r; FAM = r.S.find(function (t) { return t && t.name === "t1057"; }); FB = r.S.find(function (t) { return t && t.name === "t1031"; }); } if (!FB || !FB.fg || !FAM || !FAM.fg) return;
        var live = {}, any = false, now = Date.now();
        FB.fg.forEach(function (T) { T.q.forEach(function (b) { any = true; var own = Number(b.cc[1]), s = SHOT[b.uid]; live[b.uid] = 1;
            // who fired it: the survivor, a body with that uid, or the body nearest to where it appeared
            if (!s) { var by = own === box.uid ? p : null; if (!by) { try { by = r.tj(own); } catch (e) { } } if (!by) { var bd = 70; FAM.fg.forEach(function (t) { t.q.forEach(function (o) { var d = Math.hypot(o.x - b.x, o.y - b.y); if (d < bd) { bd = d; by = o; } }); }); } var a = by && at(by); s = SHOT[b.uid] = { by: by, at: a ? { x: a.x, y: a.y, h: a.h, rig: a.rig, conn: a.conn, edge: a.edge } : null }; }
            if (!s.at) return;
            var test = function (o, hit) { if (o === s.by || Math.abs(o.x - b.x) > 110 || Math.abs(o.y - b.y) > 110 || hit.Gd === false) return; var t = at(o); if (!t || t.rig !== s.at.rig || t.h === s.at.h || t.conn || s.at.conn) return; if (exposed(o, now) || exposed(s.by, now)) return; var up = t.h > s.at.h ? t : s.at, dn = up === t ? s.at : t, dx = dn.x - up.x, dy = dn.y - up.y, l = Math.hypot(dx, dy) || 1; if (up.edge(dx / l * EDGE, dy / l * EDGE)) return; hit.Gd = false; off.push([hit, hit.uid]); D.passed++; };
            if (s.by !== p) test(p, box); FAM.fg.forEach(function (t) { t.q.forEach(function (o) { if (!o.__mdzHeli) test(o, o); }); });
            // (12-20) the survivor's round at a body on ANOTHER height that is not covered (at the edge / exposed): the walls of the floor below it (the
            // building under a roof) are under the round's way - it is carried over them once, to CARRY_PX short of that body on its own line (the hit
            // itself stays the game's: its collision with the body, the armour, the damage)
            if (s.by === p && !s.carried) { var ux = Math.cos(b.u), uy = Math.sin(b.u), best = null, bd = 1e9; FAM.fg.forEach(function (t) { t.q.forEach(function (o) { if (o.__mdzHeli || o === p) return;
                    var ox = o.x - b.x, oy = o.y - b.y, along = ox * ux + oy * uy; if (along < CARRY_PX + 4 || along > CARRY_MAX) return; var side = Math.abs(ox * uy - oy * ux); if (side > 12) return;
                    var t2 = at(o); if (!t2 || t2.rig !== s.at.rig || t2.h === s.at.h || t2.conn || s.at.conn || D.covered(p, o)) return; if (along < bd) { bd = along; best = o; } }); });
                if (best) { s.carried = true; var k = bd - CARRY_PX; b.x += ux * k; b.y += uy * k; try { b.P && b.P(); } catch (e) { } D.carried = (D.carried || 0) + 1; } }
        }); });
        if (!any) SHOT = {}; else for (var u in SHOT) if (!live[u]) delete SHOT[u];
    }
    D.tick = tick;
    (function loop() { try { tick(); } catch (e) { D.err = String(e && e.stack || e); } requestAnimationFrame(loop); })();
})();
