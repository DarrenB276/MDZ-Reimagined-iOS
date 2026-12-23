// ==== MDZFirstRun: the first start of the game (round 78 G1; NATIVE since 12-21) =================================================================
// The user (12-19, round 78 G1): "First run: language -> online / privacy agreement -> controls, then the main menu".
// The user (12-21, on the HTML version): "improve the UI for choosing language upon fresh start ... it looks shit, same with the UI in the online play
//   message and controls. use UI_Window_label_bg.png for it ... and make the thing native, all of it for the fresh startup of the game."
// Everything is drawn by the game (C2 objects on the Menu layout), nothing in HTML:
//   window   the label frame images/mdz_r18/UI_Window_lable_bg.png as nine pieces: the native Options' window type (patch 97za, $opt_win_t = t1613,
//            frames 0-8 = corners / edges / middle, origin top-left) on the layer "btns" (under the plates); var0 = -900 - piece, so the Options
//            layout (MDZNet FitOptions: var0 >= 0 only) never moves them
//   words    the game's Text t415 (the menu captions' type: 16pt Times New Roman, origin top-middle, word wrap) on "menu_elements": SetText .Fk,
//            SetFontSize .aC, SetFontColor .ZB (rt.S[415].ja.n - C2RUNTIME_2.3.3_ADDENDUM_ENG.txt)
//   buttons  the game's wooden menu plates t630 (anim "Default", 160x39, origin centre) + a t415 caption; var0 = 99101.. (no game rule knows them,
//            the tap is read here: a press and release inside the plate's box, through the layer's own transform)
//   1. LANGUAGE  the game's own language screen (function menu_draw_language) with a native title window over it: "Choose your language" in every
//                language. A tap on a language (or Back) ends the step.
//   2. ONLINE    what online play shares and with whom, in the chosen language. "I agree" / "Offline only" (kept: localStorage mdz_privacy =
//                "agree" / "offline" + date; nothing else changes - Multiplayer stays one tap away, the window says so).
//   3. CONTROLS  touch: Modern (aim stick + the mod's buttons, $mp_vanilla_ctl 0) or Classic (the original MiniDayZ buttons, 1), saved like the
//                Options row (mdz_prefs_num vanilla_ctl); PC: the main keys (the player's own bindings) in two columns and where to change them.
//   then the main menu (function menu_draw_main). Shown once per device: localStorage mdz_firstrun_r78 = "1". The changelog panel waits for it.
//   Not under test automation (navigator.webdriver) unless the page has ?firstrun=1. Test handle: window.MDZFirstRun {active(), step, done, objs()}.
// Fits 568x320 and up: the window is laid out from the menu layer's visible view every 250 ms (a resize or turn moves it), the body's font from
// the room it has. (The HTML version before: work/r78/mdz_firstrun.html-version.js.)
(function () {
    "use strict";
    if (window.MDZFirstRun) return;
    var KEY = "mdz_firstrun_r78";
    var force = /[?&]firstrun=1/.test(location.search);
    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    var OB = [], PL = [];
    var api = window.MDZFirstRun = { step: 0, done: lsGet(KEY) === "1", active: function () { return !api.done; }, objs: function () { return OB.slice(); }, plates: function () { return PL.map(function (q) { return { id: q.id, uid: q.p.uid, label: q.c && q.c.__frS }; }); } };
    if (api.done && !force) return;
    if (force) api.done = false;   // (?firstrun=1: the probes - shown again even when a run before finished it)
    if (navigator.webdriver && !force) { api.done = true; return; }
    var RT = null;
    function rt() { if (RT) return RT; try { var f = window.cr_getC2Runtime; RT = f ? f() || null : null; } catch (e) { RT = null; } return RT; }
    function gv(r, n) { return (r && r.tD || []).find(function (q) { return q && q.name === n; }); }
    function glob(r, n) { var v = gv(r, n); return v ? v.data : undefined; }
    function tr(en) { var r = rt(); try { return typeof mdzTr === "function" ? mdzTr(glob(r, "Language"), en) : en; } catch (e) { return en; } }
    function call(fn, args) { try { c2_callFunction(fn, args || []); } catch (e) { } }
    // ---- the native pieces ----------------------------------------------------------------------------------------------------------------------
    var EDGE = 14, INK = 43 + 35 * 256 + 24 * 65536, WHITE = 0xffffff, layoutFn = null;   // (a colour = r + g*256 + b*65536: INK rgb(43,35,24))
    function lay(r, n) { return (r.wa && r.wa.ua || []).find(function (l) { return l.name === n; }) || null; }
    function TX(r) { return r.S[415] && r.S[415].ja && r.S[415].ja.n; }
    function make(r, t, ln, x, y) { var T = r.S[t], L = lay(r, ln); if (!T || !L) return null; var o = null; try { o = r.Yn(T, L, x, y); } catch (e) { return null; } if (o) { o.__fr = 1; OB.push(o);
        // (a fresh menu plate / Text starts at opacity 0 - the game fades its own in; the runtime also recycles a destroyed object for a new one: its
        // old caches must go - the FitOptions trap)
        delete o.__frF; delete o.__frS; delete o.__frP; delete o.__frC; delete o.__piece; o.opacity = 1; o.visible = true; } return o; }
    function frameOf(o, f) { var SA = typeof MDZ_SPRITE_ACTS === "function" ? MDZ_SPRITE_ACTS() : null; if (SA && SA.QB && o.__frF !== f) { o.__frF = f; try { SA.QB.call(o, f); } catch (e) { } } }
    function setText(r, o, s, pt, color) { var X = TX(r); if (!X || !o) return; if (o.__frS !== s) { o.__frS = s; try { X.Fk.call(o, s); } catch (e) { } }
        if (pt && o.__frP !== pt) { o.__frP = pt; try { X.aC.call(o, pt); } catch (e) { } } if (color !== undefined && o.__frC !== color) { o.__frC = color; try { X.ZB.call(o, color); } catch (e) { } } }
    function put(o, x, y, w, h) { if (!o) return; var ch = false; if (o.x !== x || o.y !== y) { o.x = x; o.y = y; ch = true; } if (w !== undefined && (o.width !== w || o.height !== h)) { o.width = w; o.height = h; ch = true; } if (ch) try { o.P(); } catch (e) { } }
    function clearAll() { var r = rt(); OB.forEach(function (o) { try { if (r && r.tj(o.uid) === o) r.$e(o); } catch (e) { } }); OB = []; PL = []; layoutFn = null; }
    // a window of nine pieces
    function windowMake(r) { var t = Number(glob(r, "opt_win_t")) || 0, w = []; if (!t || !r.S[t]) return w; for (var k = 0; k < 9; k++) { var o = make(r, t, "btns", 0, 0); if (!o) continue; o.cc[0] = -900 - k; o.__piece = k; frameOf(o, k); w.push(o); } return w; }
    function windowPut(w, x0, y0, W, H) { var xs = [x0, x0 + EDGE, x0 + W - EDGE], ws = [EDGE, W - 2 * EDGE, EDGE], ys = [y0, y0 + EDGE, y0 + H - EDGE], hs = [EDGE, H - 2 * EDGE, EDGE];
        w.forEach(function (o) { var c = o.__piece % 3, q = Math.floor(o.__piece / 3); frameOf(o, o.__piece); put(o, xs[c], ys[q], ws[c], hs[q]); }); }
    // a Text's alignment: Wf horizontal, Bg vertical, 0 / 1 / 2 = left / centre / right, top / centre / bottom (the Text plugin's halign / valign;
    // the menu captions t415 are 1 / 1)
    function align(o, ha, va) { if (o && (o.Wf !== ha || o.Bg !== va)) { o.Wf = ha; o.Bg = va; } return o; }
    function textMake(r, s, pt, color) { var o = make(r, 415, "menu_elements", 0, 0); if (o) setText(r, o, s, pt, color); return o; }
    // a wooden plate + its caption; go() on a tap
    function plateMake(r, id, label, go) { var p = make(r, 630, "menu_elements", 0, 0); if (!p) return null; p.cc[0] = id; var c = textMake(r, label, 16, WHITE); var q = { p: p, c: c, go: go, id: id }; PL.push(q); return q; }
    function platePut(r, q, x, y, w, h, pt) { put(q.p, x, y, w, h); align(q.c, 1, 1); put(q.c, x, y - h / 2, w - 10, h); setText(r, q.c, q.c && q.c.__frS, pt, WHITE); }
    // the room on the screen: the menu layer's view less the red logo header (layers "sky" / "city" draw OVER the menu's) and the black bar at the
    // bottom - both measured from the game's own pieces (their boxes, la() = update the box, ka = the box), kept for 2 s
    var ROOM = { at: 0, v: null };
    function view(r) { var L = lay(r, "menu_elements"); if (!L) return null; var v = { l: L.Ca, r: L.Ha, t: L.Da, b: L.Ga, w: L.Ha - L.Ca, h: L.Ga - L.Da }, now = Date.now();
        if (ROOM.v && now - ROOM.at < 2000 && ROOM.v.l === v.l && ROOM.v.w === v.w && ROOM.v.h === v.h) return ROOM.v;
        // (the skyline t661's box runs far below its pixels: the header = the red sky band (layer "sky") + 10; the bar = the black t668 on "city"; only
        // pieces over the view count - the menu keeps others far off it)
        var top = v.t, bot = v.b; (r.wa.ua || []).forEach(function (ly) { if (ly.name !== "sky" && ly.name !== "city") return; (ly.q || ly.instances || []).forEach(function (i) { if (!i || i.visible === false || i.__fr) return; try { i.la && i.la(); } catch (e) { } var k = i.ka;
            if (!k || !(k.right - k.left > v.w * 0.6) || k.right < v.l + 10 || k.left > v.r - 10) return;
            if (ly.name === "sky" && k.top <= v.t + 6 && k.bottom < v.t + v.h * 0.45) top = Math.max(top, k.bottom + 10); else if (ly.name === "city" && i.type.name === "t668" && k.bottom >= v.b - 6 && k.top > v.t + v.h * 0.6) bot = Math.min(bot, k.top + 4); }); });
        if (top === v.t) top = v.t + v.h * 0.15; if (bot === v.b) bot = v.b - v.h * 0.067;
        v.t = top; v.b = bot; v.h = bot - top; ROOM.v = v; ROOM.at = now; return v; }
    api.room = function () { var r = rt(); return r ? view(r) : null; };
    // the page point -> the layer's point (the inverse of the layer's draw: ((x - centre) * zoom + canvas / 2) * css / canvas)
    function toLayer(r, px, py) { var L = lay(r, "menu_elements"), c = document.getElementById("c2canvas"); if (!L || !c) return null; var rc = c.getBoundingClientRect(), z = L.Lc ? L.Lc() : 1;
        return [((px - rc.left) * c.width / rc.width - c.width / 2) / z + (L.Ca + L.Ha) / 2, ((py - rc.top) * c.height / rc.height - c.height / 2) / z + (L.Da + L.Ga) / 2]; }
    function plateAt(r, px, py) { var p = toLayer(r, px, py); if (!p) return null; for (var k = 0; k < PL.length; k++) { var o = PL[k].p; if (Math.abs(p[0] - o.x) <= o.width / 2 && Math.abs(p[1] - o.y) <= o.height / 2) return PL[k]; } return null; }
    api.toLayer = function (px, py) { var r = rt(); return r ? toLayer(r, px, py) : null; };
    var down = null;
    function xy(e) { var t = e.changedTouches && e.changedTouches[0]; return t ? [t.clientX, t.clientY] : [e.clientX, e.clientY]; }
    function onDown(e) { if (!PL.length) return; var r = rt(), p = xy(e); down = r ? plateAt(r, p[0], p[1]) : null; if (down) down.p.opacity = 0.75; }
    function onUp(e) { if (!down) return; var r = rt(), p = xy(e), q = r ? plateAt(r, p[0], p[1]) : null, d = down; down = null; d.p.opacity = 1; if (q && q === d) setTimeout(function () { d.go(); }, 30); }
    ["pointerdown", "touchstart"].forEach(function (t) { document.addEventListener(t, onDown, { passive: true, capture: true }); });
    ["pointerup", "touchend"].forEach(function (t) { document.addEventListener(t, onUp, { passive: true, capture: true }); });
    // one screen: a window, a title, body text column(s), a row of plates (+ a note under each); laid out from the view (and again each 250 ms)
    function screen(o) {
        var r = rt(); if (!r) return; clearAll();
        var S = { win: windowMake(r), title: o.title ? textMake(r, o.title, 18, INK) : null, body: (o.body || []).map(function (b) { return textMake(r, b, 12, INK); }), notes: [],
            plates: (o.plates || []).map(function (b, k) { return plateMake(r, 99101 + k, b.label, b.go); }) };
        (o.plates || []).forEach(function (b) { S.notes.push(b.note ? textMake(r, b.note, 10, INK) : null); });
        layoutFn = function () {
            var v = view(r); if (!v) return; var small = v.h < 420, W = Math.min(o.width || 640, v.w - 16);
            var tiny = v.h < 260, titlePt = tiny ? 12 : small ? 14 : 18, bodyPt = o.bodyPt ? o.bodyPt(v) : (small ? 11 : 14), plH = S.plates.length ? (tiny ? 28 : small ? 32 : 39) : 0, notePt = small ? 9 : 11;
            var plW = S.plates.length ? Math.min(o.plateW || 170, (W - 40) / S.plates.length - 10) : 0, bodyH = Math.ceil((o.lines || 8) * bodyPt * 1.9);
            var noteH = S.notes.some(Boolean) || o.footer ? Math.ceil(2 * notePt * 1.7) + 4 : 0, padT = tiny ? 6 : small ? 10 : 16, titleH = S.title ? Math.ceil(titlePt * 1.6) + (small ? 2 : 6) : 0;
            var H = Math.min(v.h - 12, padT + titleH + bodyH + (plH ? (tiny ? 6 : 10) + plH : 0) + noteH + padT); bodyH = H - (padT + titleH + (plH ? (tiny ? 6 : 10) + plH : 0) + noteH + padT);
            var x0 = (v.l + v.r) / 2 - W / 2, y0 = (o.top ? v.t + o.top(v, H) : (v.t + v.b) / 2 - H / 2);
            windowPut(S.win, x0, y0, W, H);
            if (S.title) { align(S.title, 1, 0); put(S.title, x0 + W / 2, y0 + padT, W - 2 * EDGE - 8, titleH); setText(r, S.title, S.title.__frS, titlePt, INK); }
            var cols = S.body.length || 1, colW = (W - 2 * EDGE - 16) / cols;
            S.body.forEach(function (b, k) { align(b, o.center ? 1 : 0, o.center ? 1 : 0); put(b, x0 + EDGE + 8 + colW * k + colW / 2, y0 + padT + titleH, colW - 6, Math.max(10, bodyH)); setText(r, b, b.__frS, bodyPt, INK); });
            var n = S.plates.length, gap = 12, rowW = n * plW + (n - 1) * gap, py = y0 + H - padT - noteH - plH / 2;
            S.plates.forEach(function (q, k) { if (!q) return; var px = (v.l + v.r) / 2 - rowW / 2 + plW / 2 + k * (plW + gap); platePut(r, q, px, py, plW, plH, small ? 13 : 16);
                var nt = S.notes[k]; if (nt) { align(nt, 1, 0); put(nt, px, py + plH / 2 + 3, plW + gap - 2, noteH); setText(r, nt, nt.__frS, notePt, INK); } });
            if (o.footer) { if (!S.foot) S.foot = textMake(r, o.footer, notePt, INK); align(S.foot, 1, 0); put(S.foot, (v.l + v.r) / 2, py + plH / 2 + 3, W - 2 * EDGE - 16, noteH); setText(r, S.foot, S.foot.__frS, notePt, INK); }
            r.X = true;
        };
        layoutFn();
    }
    var lay250 = setInterval(function () { if (api.done) { clearInterval(lay250); return; } if (layoutFn) try { layoutFn(); } catch (e) { api.err = String(e); } }, 250);
    // ---- the steps -------------------------------------------------------------------------------------------------------------------------------
    var LANG_LINE = "Choose your language · Выберите язык · Sprache wählen · Elige idioma · Choisissez la langue · Scegli la lingua · Vyberte jazyk · Escolha o idioma · Chọn ngôn ngữ · 选择语言 · Pilih bahasa";
    var waitLang = 0, mainAt = 0, seenLang = false, offLang = 0;
    function stepLanguage() {
        api.step = 1; call("menu_clear"); setTimeout(function () { call("menu_draw_language");
            // the title window over the game's language plates: a strip at the top of the view (two lines when narrow)
            setTimeout(function () { screen({ body: [LANG_LINE], center: true, lines: 2, width: 900, bodyPt: function (v) { return v.h < 420 ? 11 : 13; }, top: function (v, H) { var r = rt(), m = Infinity; (r && r.S[630] && r.S[630].q || []).forEach(function (p) { if (p.visible && !p.__fr && p.opacity > 0.05) m = Math.min(m, p.y - p.height / 2); });
                var room = m - v.t - H - 6; return m === Infinity ? 4 : room >= 0 ? room : -100000; } }); }, 400); }, 150);   // (-100000: off the view - a phone has no room over the plates)
        waitLang = Date.now(); seenLang = false; offLang = 0;
    }
    function stepOnline(page) {
        api.step = 2; api.page = page || 0;
        var P = [tr("When you host or join a server, the server and the players on it see your survivor's name, what your survivor does in the world and your chat messages."),
            "• " + tr("The server keeps your survivor and progress for its world, linked to a random player ID made on this device. There is no account, e-mail or phone number."),
            "• " + tr("The server you connect to sees your IP address, as any website does. Public servers appear in the server list with their name and player count."),
            "• " + tr("The game sends anti-cheat checks to the server you play on. Community servers are run by their owners."),
            "• " + tr("Playing offline sends nothing. You can change your mind at any time: Multiplayer stays in the main menu.")];
        var agree = [{ label: tr("I agree"), go: function () { lsSet("mdz_privacy", "agree|" + new Date().toISOString()); stepControls(); } },
            { label: tr("Offline only"), go: function () { lsSet("mdz_privacy", "offline|" + new Date().toISOString()); stepControls(); } }];
        var r = rt(), v = r && view(r);
        // a phone held sideways (568x320: ~180 px between the header and the bottom bar): two pages of two columns, "Next" then the choice
        if (v && v.h < 260) {
            screen({ title: tr("Online play and privacy") + (page ? " (2/2)" : " (1/2)"), body: page ? [P[2], P[3], P[4]] : [P[0], P[1]], lines: 5, width: 900, bodyPt: function () { return 9; },
                plates: page ? agree : [{ label: tr("Next"), go: function () { stepOnline(1); } }] });
            return;
        }
        screen({ title: tr("Online play and privacy"), body: [P.join("\n")], lines: 13, width: 680, bodyPt: function (v) { return v.h < 420 ? 10 : 14; }, plates: agree });
    }
    function touchDevice() { try { return window.matchMedia && matchMedia("(pointer: coarse)").matches || "ontouchstart" in window && navigator.maxTouchPoints > 0; } catch (e) { return false; } }
    api.touch = null;   // (tests: true / false forces the touch / PC page)
    function setVanilla(v) { try { var p = JSON.parse(localStorage.getItem("mdz_prefs_num") || "{}") || {}; p.vanilla_ctl = v ? 1 : 0; localStorage.setItem("mdz_prefs_num", JSON.stringify(p)); } catch (e) { }
        var g = gv(rt(), "mp_vanilla_ctl"); if (g) g.data = v ? 1 : 0; }
    function keyName(a, d) { try { var n = window.MDZNet; return n && n.keyName ? n.keyName(n.keyCode(a) || d) : String.fromCharCode(d); } catch (e) { return String.fromCharCode(d); } }
    function stepControls() {
        api.step = 3;
        if (api.touch !== null ? api.touch : touchDevice()) {
            screen({ title: tr("Controls"), body: [tr("Choose how the buttons look on your screen. You can change it later: Options > Vanilla controls.")], lines: 3, width: 560,
                plates: [{ label: tr("Modern"), note: tr("aim stick, sprint and the mod's buttons"), go: function () { setVanilla(false); finish(); } },
                    { label: tr("Classic"), note: tr("the original MiniDayZ buttons"), go: function () { setVanilla(true); finish(); } }] });
        } else {
            var K = [["forward", 87, "Move forward"], ["left", 65, "Move left"], ["back", 83, "Move backward"], ["right", 68, "Move right"], ["fire", 32, "Fire weapon"], ["aim", 81, "Aim"],
                ["reload", 82, "Reload / alternate"], ["interact", 69, "Interact"], ["pickup", 70, "Pick up / enter vehicle"], ["inventory", 9, "Inventory"], ["sprint", 16, "Sprint"], ["sneak", 17, "Sneak"],
                ["map", 77, "Minimap"], ["options", 27, "In-game options"]];
            var line = function (k) { return "[" + keyName(k[0], k[1]) + "]  " + tr(k[2]); }, half = Math.ceil(K.length / 2);
            screen({ title: tr("Controls"), body: [tr("The mouse aims; the main keys:") + "\n" + K.slice(0, half).map(line).join("\n"), "\n" + K.slice(half).map(line).join("\n")], lines: 8.5, width: 640,
                bodyPt: function (v) { return v.h < 340 ? 9 : v.h < 420 ? 10 : 13; }, footer: tr("Every key can be changed: Options > PC keybindings (also in the pause menu)."),
                plates: [{ label: tr("Play"), go: finish }] });
        }
    }
    function finish() { api.step = 0; api.done = true; lsSet(KEY, "1"); clearAll(); call("menu_clear"); setTimeout(function () { call("menu_draw_main"); }, 150); }
    // ---- start on the main menu ------------------------------------------------------------------------------------------------------------------
    var tick = setInterval(function () {
        if (api.done) { clearInterval(tick); return; }
        var r = rt(); if (!r || !r.wa || r.wa.name !== "Menu") return; var sec = glob(r, "menu_section");
        if (api.step === 0) { if (sec === "main" && r.S[630] && r.S[630].q && r.S[630].q.length) { mainAt = mainAt || Date.now(); if (Date.now() - mainAt > 1800) stepLanguage(); } return; }
        // (the game's language screen is the one of Options: a language taken goes back to Options, which makes its own window, tabs and rows and lays
        // out every plate and caption on the screen (FitOptions) - so the section moves on first ("firstrun"): the game's rule (patch 97za) takes the
        // Options window down while $menu_section is not "options", then this window is made)
        if (api.step === 1) { if (sec === "language") { seenLang = true; offLang = 0; } else offLang++; }
        // (the game's language screen never came (4 s): go on without it)
        if (api.step === 1 && Date.now() - waitLang > 900 && sec !== "language" && (seenLang && offLang >= 3 || !seenLang && Date.now() - waitLang > 4000)) { api.step = 1.5; clearAll(); var ms = gv(r, "menu_section"); if (ms) ms.data = "firstrun"; call("menu_clear"); setTimeout(stepOnline, 450); }
        watch(r, sec);
    }, 300);
    var bare = 0, redo = 0;
    function platesOnScreen(r) { var v = view(r), n = 0; if (!v) return 1; (r.S[630] && r.S[630].q || []).forEach(function (p) { if (p.visible && p.opacity > 0.05 && p.x > v.l && p.x < v.r && p.y > v.t - 60 && p.y < v.b + 60) n++; }); return n; }
    function watch(r, sec) { if (api.step === 0 || api.step === 1.5) { bare = 0; return; } if (platesOnScreen(r)) { bare = 0; return; } if (!bare) bare = Date.now(); if (Date.now() - bare < 5000) return; bare = 0; redo++; api.redo = redo;
        if (redo >= 2) { finish(); return; } if (api.step === 1) stepLanguage(); else if (api.step === 2) stepOnline(api.page); else stepControls(); }
})();

// ==== the main menu watchdog (12-22) ====================================================================================================
// The user (12-22): "some devices are stuck in this screen" - the menu's background and logo with no buttons. On the Menu layout with $menu_section
// "main" (or empty / "firstrun" after the first run ended) and no wooden plate t630 visible on the screen for 7 s, the menu is drawn again
// (menu_clear + menu_draw_main), at most twice per visit of the Menu. Check: window.MDZMenuWatch {fixes, last}.
(function () {
    "use strict";
    if (window.MDZMenuWatch) return;
    var W = window.MDZMenuWatch = { fixes: 0, last: null }, bare = 0, tries = 0, seenLayout = null;
    function rt() { try { return window.cr_getC2Runtime ? cr_getC2Runtime() : null; } catch (e) { return null; } }
    setInterval(function () {
        var r = rt(); if (!r || !r.wa) return; var L = r.wa.name; if (L !== seenLayout) { seenLayout = L; tries = 0; bare = 0; } if (L !== "Menu") return;
        if (window.MDZFirstRun && !window.MDZFirstRun.done) { bare = 0; return; }
        var g = (r.tD || []).find(function (q) { return q && q.name === "menu_section"; }), sec = g ? g.data : "";
        if (sec !== "main" && sec !== "" && sec !== "firstrun") { bare = 0; return; }
        var ly = (r.wa.ua || []).find(function (l) { return l.name === "menu_elements"; }); if (!ly) return; var n = 0;
        (r.S[630] && r.S[630].q || []).forEach(function (p) { if (p.visible && p.opacity > 0.05 && p.x > ly.Ca && p.x < ly.Ha && p.y > ly.Da - 60 && p.y < ly.Ga + 60) n++; });
        if (n) { bare = 0; return; } if (!bare) { bare = Date.now(); return; } if (Date.now() - bare < 7000 || tries >= 2) return;
        bare = 0; tries++; W.fixes++; W.last = { at: Date.now(), sec: sec };
        try { g && (g.data = "main"); c2_callFunction("menu_clear", []); setTimeout(function () { try { c2_callFunction("menu_draw_main", []); } catch (e) { } }, 150); } catch (e) { W.err = String(e); }
    }, 1000);
})();
