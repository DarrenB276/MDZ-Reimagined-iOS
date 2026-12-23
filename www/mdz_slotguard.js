// MDZ+ round 78 (12-22, the user: "a most critical bug where the slots in player's disappear in a random moment during gameplay ... it removes
// the slots in player's shirt, pants, vest, backpacks container along with its item inside forever"; also ROUND27 #12 "random slots vanish").
// The container slots are the 21 inventory cards t6 (v0 "Slot", layer Rust_layer): instances placed in the Map layout, never created at run time
// (the panels' own t6 cards, v0 "pickpile" / "trade", are made and destroyed at run time: not guarded).
// The game destroys them only (a) in "Dead_screen" (death / the happy end: t1032.Destroy, a family holding t6) and (b) "Tutorial_script_final";
// a layout change (.os = isEndingLayout) and a save load (.ql = isLoadingState: cards missing from the save) destroy them too. Once one is gone,
// the next save keeps it gone - "forever". Anything else destroying a t6 (a stale uid read back with r.tj() and destroyed without a type check,
// a container sibling, a script) is refused here and its call stack kept:
//   window.MDZSlotGuard = { refused, allowed, log: [{ t, uid, v6, frame, layout, stack }] } - the last 12 also in localStorage "mdz_slotguard_log"
// The survivor dead (t181 v15 HP <= 0) or no survivor = the death screen / the end: allowed.
(function () {
    "use strict";
    var G = window.MDZSlotGuard = { version: 1, refused: 0, allowed: 0, log: [], installed: false, off: false };
    function rt() { try { return typeof cr_getC2Runtime === "function" ? cr_getC2Runtime() : null; } catch (e) { return null; } }
    function deadOrGone(r) { var P = r.S[181], p = P && P.q && P.q[0]; if (!p) return true; var hp = Number(p.cc && p.cc[15]); return !(hp > 0); }
    function keep(e) { try { var L = JSON.parse(localStorage.getItem("mdz_slotguard_log") || "[]"); L.push(e); while (L.length > 12) L.shift(); localStorage.setItem("mdz_slotguard_log", JSON.stringify(L)); } catch (x) { } }
    function install(r) {
        if (G.installed || !r || typeof r.$e !== "function" || !r.S || !r.S[6]) return false;
        var T6 = r.S[6]; if (T6.name !== "t6") return false;
        var orig = r.$e;
        r.$e = function (b) {
            // (12-22, probe r78stashui) only the survivor's own cards, v0 "Slot" (21 of them, placed in the Map layout): the loot / container panels
            // (tk_open2, the dropboxes, trunks) make t6 cards of their own at run time, v0 "pickpile" (a trade "trade"), and destroy them when shut -
            // refusing those left the Biohazard crate's loot cards on screen after the panel closed (probe r78ship 8b)
            if (!G.off && b && b.type === T6 && !this.os && !this.ql && String(b.cc && b.cc[0]) === "Slot") {
                var ln = this.wa && this.wa.name;
                if (ln === "Map" && !deadOrGone(this)) {
                    G.refused++; var e = { t: Date.now(), uid: b.uid, v6: b.cc && b.cc[6], item: null, layout: ln, stack: String(new Error().stack || "").split("\n").slice(2, 9).join(" | ").slice(0, 900) };
                    try { e.item = b.mc && b.mc.N ? String(b.mc.N.src || "").split("/").pop() : null; } catch (x) { }
                    G.log.push(e); if (G.log.length > 30) G.log.shift(); keep(e);
                    try { console.warn("[MDZSlotGuard] refused destroying an inventory slot card t6 uid " + b.uid, e.stack); } catch (x) { }
                    return;
                }
                G.allowed++;
            }
            return orig.apply(this, arguments);
        };
        G.installed = true; G.orig = orig; return true;
    }
    G.install = function () { return install(rt()); };
    // the runtime exists before the first tick; retried until it does (the Menu layout already has it)
    var tries = 0, iv = setInterval(function () { tries++; if (install(rt()) || tries > 600) clearInterval(iv); }, 100);

    // ---- (12-22 S9, the user: "the XP number is gone") the HUD's XP number (t550, placed on Map, under the portrait). The gun panel (g1b) hides
    // it while open ($g1b_lvl_hid 1) and only its own close shows it again; a save / a load / a world arriving while the panel is open keeps
    // the number hidden with nothing left to show it. Once a second: the panel shut ($g1b_open 0) and that flag still up -> shown, flag down
    function gv(r, n) { var t = r.tD || []; for (var i = 0; i < t.length; i++) if (t[i] && t[i].name === n) return t[i]; return null; }
    G.xpFixed = 0;
    setInterval(function () { try { var r = rt(); if (!r || !r.wa || r.wa.name !== "Map") return; var op = gv(r, "g1b_open"), hid = gv(r, "g1b_lvl_hid"); if (!op || !hid) return;
        if (Number(op.data) !== 0 || Number(hid.data) !== 1) return; var T = r.S.find(function (t) { return t && t.name === "t550"; }); if (!T) return;
        T.q.forEach(function (o) { if (o.visible === false) { o.visible = true; r.X = true; G.xpFixed++; } }); hid.data = 0; } catch (e) { } }, 1000);   // (as the panel's own close, sid 5370375083855781: every t550)
})();
