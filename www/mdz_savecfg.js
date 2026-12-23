// ==== MDZDebug: the game's debug switch - 20 taps on the main menu's version text (round 78 G4) =====================================
// Round 79 (12-22): + window.MDZFiles (the second block below): the chooser filter, an inflate fallback and the iOS save folder.
// The user (12-19, round 78 G4): "Quicksave / autosave / backup use .zip only; .json only in game debug (tap the version 20+ times)".
//   - Saves > Import file takes a .zip only (MDZSaves; a bare world .json is refused with "only .zip saves can be imported") until debug
//     is on. Export / Back up all write .zip files only (they did since rounds 48 / 55).
//   - Debug: 20 taps on the version text in the main menu's top left ("MDZ+ v3.0.0"), each within 3 s of the one before. A toast counts
//     the last 5 taps down; the 20th turns it on (kept in localStorage "mdz_debug" = "1"); 20 more turn it off again.
//   - window.MDZDebug.on() -> true / false (MDZSaves asks it on every import).
// The version text is found by its words (a menu text whose text starts with "MDZ+ v"), so moving it in the layout needs no change here.
// Installed by tools/round78/build-r78saves.cjs (copies this file into the www, its script tag after mdz_menu_extras.js).
(function () {
    "use strict";
    if (window.MDZDebug) return;
    var KEY = "mdz_debug", NEED = 20, GAP = 3000;
    var taps = 0, last = 0, verObj = null, toastEl = null, toastT = 0;
    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    var RT = null;
    function rt() { if (RT) return RT; try { var f = window.cr_getC2Runtime; RT = f ? f() || null : null; } catch (e) { RT = null; } return RT; }
    function glob(r, name) { var v = (r && r.tD || []).find(function (q) { return q && q.name === name; }); return v ? v.data : undefined; }
    function tr(en) { var r = rt(); try { return typeof mdzTr === "function" ? mdzTr(glob(r, "Language"), en) : en; } catch (e) { return en; } }
    function textOf(o) { for (var k in o) { var v = o[k]; if (typeof v === "string" && /^MDZ\+ v\d/.test(v)) return v; } return null; }
    // the version text instance on the running layout (searched once per layout)
    var verLayout = null;
    function findVer(r) {
        if (verObj && verLayout === r.wa && verObj.C) return verObj;
        verObj = null; verLayout = r.wa; var S = r.S || [];
        for (var i = 0; i < S.length && !verObj; i++) { var q = S[i] && S[i].q || []; if (q.length > 40) continue; for (var j = 0; j < q.length; j++) if (q[j] && q[j].C && textOf(q[j])) { verObj = q[j]; break; } }
        return verObj;
    }
    function boxOf(q) {
        var cv = document.getElementById("c2canvas"); if (!cv || !q || !q.C) return null; if (q.la) q.la();
        var L = q.C, z = L.Lc(), k = q.ka, rc = cv.getBoundingClientRect();
        var X = function (v) { return rc.left + ((v - (L.Ca + L.Ha) / 2) * z + cv.width / 2) * rc.width / cv.width; };
        var Y = function (v) { return rc.top + ((v - (L.Da + L.Ga) / 2) * z + cv.height / 2) * rc.height / cv.height; };
        return { l: X(k.left), t: Y(k.top), r: X(k.right), b: Y(k.bottom) };
    }
    function toast(s) {
        if (!toastEl) { toastEl = document.createElement("div"); toastEl.id = "mdz_debug_toast";
            toastEl.style.cssText = "position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:2147483000;background:rgba(20,22,18,0.88);color:#e8e4d4;border:1px solid #6f7a5f;border-radius:6px;padding:6px 14px;font:15px Arial,Helvetica,sans-serif;pointer-events:none;white-space:nowrap";
            document.body.appendChild(toastEl); }
        toastEl.textContent = s; toastEl.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.style.display = "none"; }, 1800);
    }
    var api = window.MDZDebug = {
        on: function () { return lsGet(KEY) === "1"; },
        set: function (v) { lsSet(KEY, v ? "1" : "0"); },
        taps: function () { return taps; },
        // (tests) the version text's box on the page
        box: function () { var r = rt(); if (!r || !r.wa || r.wa.name !== "Menu") return null; var o = findVer(r); return o ? boxOf(o) : null; }
    };
    function onTap(x, y) {
        var r = rt(); if (!r || !r.wa || r.wa.name !== "Menu") return; var o = findVer(r), b = o && boxOf(o); if (!b) return;
        var pad = 10; if (x < b.l - pad || x > b.r + pad || y < b.t - pad || y > b.b + pad) return;
        var now = Date.now(); taps = now - last > GAP ? 1 : taps + 1; last = now;
        var left = NEED - taps;
        if (left <= 0) { taps = 0; var v = !api.on(); api.set(v); toast(v ? tr("Debug on: world .json files can be imported") : tr("Debug off")); return; }
        if (left <= 5) toast(tr("Debug: {0} more taps").replace("{0}", left));
    }
    // a pointer press anywhere on the page: only the version text's box counts (the game's own canvas taps go on as before)
    document.addEventListener("pointerdown", function (e) { try { onTap(e.clientX, e.clientY); } catch (x) { } }, true);
})();

// ==== MDZFiles: what the save files need on every device (round 79, 12-22) ==========================================================
// The user (12-22): "there are some issues on the save/load/export now with the .zip system. it seems players cant load in a
// profile/world". In a browser the whole trip works (probe r79saves 18/18); on phones three things stopped it:
//   - accept(json): the file chooser's filter. Android's WebView hands the picker only the FIRST entry of the accept list as a MIME
//     type (".zip" is none), so DocumentsUI greyed every file out. On Android: no filter (the game checks the file itself - "that
//     file is not a .zip"); elsewhere the MIME type first.
//   - inflate(u8): a deflated .zip entry unpacked without DecompressionStream "deflate-raw" (older Android WebViews, iOS before
//     16.4: "this device cannot open that .zip"). Plain RFC 1951 (stored / fixed / dynamic blocks).
//   - dirs(): where Export / Back up all write in the apps: on iOS the app's Documents folder (seen in the Files app: On My iPhone >
//     the game, with UIFileSharingEnabled in ios/config.xml) - it was the hidden Library folder ("app storage") before.
// Used by MDZSaves (c2runtime.js) and MDZBackup (mdz_backup.js); installed with this file (tools/round79/build-r79saves.cjs).
(function () {
    "use strict";
    if (window.MDZFiles) return;
    var ua = String(navigator.userAgent || "");
    function android() { return /Android/i.test(ua); }
    function ios() { try { if (window.cordova && window.cordova.platformId === "ios") return true; } catch (e) { } return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1); }
    function accept(json) {
        if (android()) return "";
        return json ? "application/zip,application/json,.zip,.json" : "application/zip,.zip";
    }
    // ---- inflate (raw deflate -> bytes) ----
    var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    function table(lens, n) {
        var count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n), i;
        for (i = 0; i < n; i++) count[lens[i]]++;
        count[0] = 0;
        for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
        for (i = 0; i < n; i++) if (lens[i]) sym[offs[lens[i]]++] = i;
        return { count: count, sym: sym };
    }
    var FIXED = null;
    function fixed() {
        if (FIXED) return FIXED;
        var l = new Uint8Array(288), d = new Uint8Array(30), i;
        for (i = 0; i < 144; i++) l[i] = 8; for (; i < 256; i++) l[i] = 9; for (; i < 280; i++) l[i] = 7; for (; i < 288; i++) l[i] = 8;
        for (i = 0; i < 30; i++) d[i] = 5;
        return (FIXED = { lit: table(l, 288), dist: table(d, 30) });
    }
    function inflate(src) {
        src = src instanceof Uint8Array ? src : new Uint8Array(src);
        var out = new Uint8Array(Math.max(65536, src.length * 6)), op = 0, ip = 0, buf = 0, cnt = 0;
        var bad = function () { return new Error("that .zip is damaged"); };
        var bits = function (n) {
            while (cnt < n) { if (ip >= src.length) throw bad(); buf |= src[ip++] << cnt; cnt += 8; }
            var v = buf & ((1 << n) - 1); buf >>>= n; cnt -= n; return v;
        };
        var room = function (n) {
            if (op + n <= out.length) return;
            var nl = out.length * 2; while (nl < op + n) nl *= 2;
            var o = new Uint8Array(nl); o.set(out.subarray(0, op)); out = o;
        };
        var decode = function (h) {
            var code = 0, first = 0, index = 0, len, c;
            for (len = 1; len < 16; len++) {
                code |= bits(1); c = h.count[len];
                if (code - c < first) return h.sym[index + (code - first)];
                index += c; first += c; first <<= 1; code <<= 1;
            }
            throw bad();
        };
        var last = 0;
        while (!last) {
            last = bits(1);
            var type = bits(2);
            if (type === 0) {
                buf = 0; cnt = 0;
                if (ip + 4 > src.length) throw bad();
                var len = src[ip] | (src[ip + 1] << 8); ip += 4;
                if (ip + len > src.length) throw bad();
                room(len); out.set(src.subarray(ip, ip + len), op); op += len; ip += len;
                continue;
            }
            var lit, dist;
            if (type === 1) { lit = fixed().lit; dist = fixed().dist; }
            else if (type === 2) {
                var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, cl = new Uint8Array(19), i;
                for (i = 0; i < hclen; i++) cl[ORDER[i]] = bits(3);
                var clt = table(cl, 19), lens = new Uint8Array(hlit + hdist);
                for (i = 0; i < hlit + hdist;) {
                    var s = decode(clt), rep = 0, val = 0;
                    if (s < 16) { lens[i++] = s; continue; }
                    if (s === 16) { if (!i) throw bad(); val = lens[i - 1]; rep = 3 + bits(2); }
                    else if (s === 17) rep = 3 + bits(3);
                    else rep = 11 + bits(7);
                    if (i + rep > hlit + hdist) throw bad();
                    while (rep--) lens[i++] = val;
                }
                lit = table(lens.subarray(0, hlit), hlit); dist = table(lens.subarray(hlit), hdist);
            } else throw bad();
            for (;;) {
                var sym = decode(lit);
                if (sym < 256) { room(1); out[op++] = sym; continue; }
                if (sym === 256) break;
                sym -= 257; if (sym >= 29) throw bad();
                var n = LBASE[sym] + bits(LEXT[sym]), ds = decode(dist);
                if (ds >= 30) throw bad();
                var back = DBASE[ds] + bits(DEXT[ds]);
                if (back > op) throw bad();
                room(n);
                for (var k = 0; k < n; k++) { out[op] = out[op - back]; op++; }
            }
        }
        return out.slice(0, op);
    }
    // ---- where the apps write a save file: [{ url, label }] (null: the caller's own list) ----
    function dirs() {
        try {
            var f = window.cordova && window.cordova.file; if (!f || !ios()) return null;
            var out = [];
            if (f.documentsDirectory) out.push({ url: f.documentsDirectory, label: "Files app (On My iPhone)" });
            if (f.dataDirectory) out.push({ url: f.dataDirectory, label: "app storage" });
            return out.length ? out : null;
        } catch (e) { return null; }
    }
    window.MDZFiles = { accept: accept, inflate: inflate, dirs: dirs, android: android, ios: ios };
})();
