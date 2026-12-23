// MDZ+ round 78 (12-22, the user: "fix the wiki as there are items overlapping and i cant scroll further right on the AX-50, then fix the spaces in
// each categories in the wiki as i saw some are pretty close and some have a wide gap"). The main menu's wiki (wiki_ui) lays its cards out by hand,
// card after card at fixed x's, every round adding cards after a donor: the gaps ran from 2 to 93 px, the newer item cards (t6 786-796, 1408, 1409)
// sat under the zombie cards (t1207, fixed x), and the drag strip t827 (its width a formula; the game clamps t827.X >= viewportright - Width / 2)
// ended before the gun row did (the last 3 guns out of reach).
// Once the wiki is built (a new t827 with the gun cards on layer "achieves"), each row (cards whose centres are within 20 px of each other's y)
// keeps its order and is laid out again: GAP px between cards of a category, CAT px where a category ends (the old layout's gap >= 40 px, or the
// card family changes: melee t19 / t24 -> guns t1, items t6 -> zombies t1207 ...). Every card is pinned to the strip (Pin: pm = the angle, mg = the
// distance from the strip): both set again for the new place. The strip is made wide enough for the longest row (+ MARGIN).
// window.MDZWikiFit = { done, rows, moved, width, last }   (probe tools/test/round78-probes/r78wikisurvey.cjs)
(function () {
    "use strict";
    var W = window.MDZWikiFit = { done: 0, rows: 0, moved: 0, width: 0, last: null, off: false };
    var TY = [1207, 1881, 12, 4, 13, 9, 5, 1, 19, 24, 6], GAP_GUN = 14, GAP = 10, CAT = 40, BREAK = 40, MARGIN = 70;
    var seen = -1, lastN = -1, lastUid = -1, WEAPON = { 1: 1, 19: 1, 24: 1 };
    function rt() { try { return typeof cr_getC2Runtime === "function" ? cr_getC2Runtime() : null; } catch (e) { return null; } }
    function pinOf(o) { var B = o.da || []; for (var i = 0; i < B.length; i++) { var b = B[i]; if (b && b.type && b.type.name === "Pin") return b; } return null; }
    function cards(r) { var out = []; TY.forEach(function (t) { var T = r.S[t]; ((T && T.q) || []).forEach(function (o) { if (!o.C || o.C.name !== "achieves" || o.visible === false) return; o.la && o.la(); var k = o.ka; if (!k || k.right - k.left < 4) return; out.push({ o: o, t: t, l: k.left, r: k.right, cy: (k.top + k.bottom) / 2 }); }); }); return out; }
    function fit(r, d) {
        var C = cards(r), rows = []; C.sort(function (a, b) { return a.cy - b.cy; }).forEach(function (c) { var R = null; for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].cy - c.cy) < 20) { R = rows[i]; break; } if (!R) rows.push(R = { cy: c.cy, c: [] }); R.c.push(c); });
        var maxR = -1e9, moved = 0;
        // (12-22, the user: "the misarrangement of items and entities on a part of the wiki") a row in its types' order - each type where it first
        // stands, then the cards of one type by x: the later item cards (t6 786-796, 1408, 1409) had stood between the zombie cards (t1207); and a
        // weapon row (melee t19, pistols t24, guns t1) breaks only where the type changes - the old gaps of 40+ px inside the rifles were kept as
        // "categories" (uneven gaps along the gun row)
        rows.forEach(function (R) { R.c.sort(function (a, b) { return a.l - b.l; }); var rank = {}; R.c.forEach(function (c) { if (rank[c.t] === undefined) rank[c.t] = Object.keys(rank).length; });
            R.c.sort(function (a, b) { return rank[a.t] - rank[b.t] || a.l - b.l; }); var gun = R.c.some(function (c) { return c.t === 1; }), x = R.c[0].l;
            for (var i = 0; i < R.c.length; i++) { var c = R.c[i];
                if (i) { var p = R.c[i - 1], cat = c.t !== p.t || (!WEAPON[c.t] && c.l - p.r >= BREAK); x += cat ? CAT : (gun ? GAP_GUN : GAP); }
                var dx = x - c.l; if (Math.abs(dx) > 0.5) { c.o.x += dx; c.o.P && c.o.P(); moved++; var pin = pinOf(c.o); if (pin) { var ax = c.o.x - d.x, ay = c.o.y - d.y; pin.pm = Math.atan2(ay, ax) - (d.angle || 0); pin.mg = Math.hypot(ax, ay); } }
                x += c.r - c.l; }
            maxR = Math.max(maxR, x); });
        // the strip: the far right reachable (X >= viewportright - Width / 2): the longest row's end - the strip's x + MARGIN on each half
        var need = 2 * (maxR - d.x + MARGIN); if (need > d.width) { d.width = need; d.P && d.P(); }
        W.done++; W.rows = rows.length; W.moved = moved; W.width = Math.round(d.width); W.last = { cards: C.length, maxR: Math.round(maxR), stripX: Math.round(d.x) };
        r.X = true; }
    function tick() { if (W.off) return; var r = rt(); if (!r || !r.wa || r.wa.name !== "Menu") { seen = -1; return; } var T = r.S[827], d = T && T.q && T.q[0]; if (!d || !d.C || d.C.name !== "achieves") return;
        if (d.uid === seen) return; var g = (r.S[1] && r.S[1].q || []).filter(function (o) { return o.C && o.C.name === "achieves"; }).length; if (g < 20) return;
        // (the wiki's cards are made in one go: wait one look with the same count)
        var n = 0; TY.forEach(function (t) { n += (r.S[t] && r.S[t].q || []).length; }); if (d.uid !== lastUid || n !== lastN) { lastUid = d.uid; lastN = n; return; }
        seen = d.uid; try { fit(r, d); } catch (e) { W.err = String(e); } }
    setInterval(tick, 200);
})();
