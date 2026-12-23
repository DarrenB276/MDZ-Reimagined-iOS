// mdz_dye.js - colours and camouflage for the Ops-Core FAST MT helmet (its SHELL only) and the M Heavy Armor Vest, with the Dye Bucket.
//   The user (12-14): "add the ability to color the Ops-core helmet(only the shell) such as Green, White, Brown, Tan. and other military
//   colors and camo ... same with M heavy. using dye bucket using HSL. high quality ... does not resets its color. just like backpack colors".
// How it works:
//   * THE COLOUR is one number in the item's own variable v25 (inst.cc[25], the place the game keeps a dyed backpack's hue; patch 97zzz-dye
//     gives the 9 types that variable so it is saved): 0 = as found, 1..12 solid colours, 21..28 camouflages, 1000000 + H * 10000 + S * 100 + L
//     = an own colour (H 0-359, S 0-99, L 0-99).
//   * THE PICTURE: no new art. The game's dye turns the hue of the whole picture: it cannot make a black shell tan or white, nor leave the
//     straps, lamp and night vision alone. Here each sheet is painted again once per colour from a mask (tools/dye/make-dye-masks.py ->
//     images/mdz_dye/*.mask.png: the dyeable pixels, their brightness within the part, their place in it): hue and saturation of the colour,
//     its lightness by the pixel's own shading; a camouflage picks one of its colours per pixel by its place on the helmet / vest.
//   * DRAWING: while a dyed instance is drawn (Sprite.nb), the renderer's bind (glw.wc) gets the painted sheet instead of the game's. Worn,
//     on the ground, swimming (mdz_swim.js asks ctx()), slot icon, portrait, the item list.
//   * KEPT: saves (v25 is an instance variable); $dye_helm / $dye_vest (saved globals) mirror the worn ones: the game makes the worn items
//     again from its list on an island change / a rejoin, and a lamp / night vision put on or off is another item - the new one gets it.
//   * SESSION: an item on the ground carries its variables; a worn one's colour goes with the look message (carry()); each machine paints. The
//     two globals are the player's own there (MDZNet PROGRESS_NAMES: kept on the host with the survivor).
//   * THE PANEL (Dye Bucket dragged onto the slot -> "Dye" -> open()): swatches, hue / saturation / lightness, a live picture.
//   * (v2, 12-15) THE CLOTHING: hunter jacket / pants, Gorka jacket / pants, shirt, T-shirt - the same colours in their v25 (+ CLOTH_OFF: the
//     game's own hue lives there too), their hue effect off while dyed (world, slot icon, list card, portrait); $dye_outer / $dye_pants.
//     THE BALACLAVA: styles (eye slit, 3 holes, skull print: pictures of their own), the knitted patterns of the user's picture (candy stripes,
//     navy knit, light grey) and every colour; helmet slot -> its v25 + $dye_bala, inner layer -> $dye_inner. Patch 97zzz-dye2.
//   * (v4, round 73, patch 97zzz-dye4) the Assault Vest, High Capacity Vest, Kevlar Vest, the Beret and the three CBRN suits. The two suits with a
//     vest (M Kevlar 410 / M Heavy 411) have TWO colours: one number, suit * DUO + vest (the vest's mask <sheet>.mask.png, the suit's <sheet>.m2.png);
//     the panel has a "Vest" / "Suit" switch. Vest + suit put together or taken apart: the colours follow the pieces (compose()).
//     These types have no effect slot: other players get the colours with the "gb" message (glove|boot|helmet|vest).
(function () {
    "use strict";
    var D = window.MDZDye = { version: 4, err: null, painted: 0, swaps: 0, open: null, log: [] };
    var HELM = { 2050: 1, 2051: 1, 2052: 1, 2053: 1, 2054: 1, 2055: 1, 2056: 1, 2057: 1 }, VEST = 1069, VAR = 25, DIR = "images/mdz_dye/";
    // (v4) the vest slot: [name, slot icon frame t12, portrait frame t626, what: 1 a vest, 2 the suit alone, 3 suit + vest, the panel's picture]
    var VESTS = { 1069: ["M Heavy Armor Vest", 9, 8, 1, "gui_item_vest-sheet2.png", 0, 0, 32, 32], 79: ["Assault Vest", 2, 3, 1, "gui_item_vest-sheet0.png", 33, 1, 30, 30], 88: ["High Capacity Vest", 4, 1, 1, "gui_item_vest-sheet0.png", 33, 33, 30, 30],
        119: ["Kevlar Vest", 5, 5, 1, "gui_item_vest-sheet1.png", 1, 1, 30, 30], 1153: ["M Kevlar CBRN Suit", 11, 10, 3, "gui_item_vest-sheet2.png", 0, 32, 32, 32], 1154: ["M Heavy CBRN Suit", 12, 11, 3, "gui_item_vest-sheet2.png", 32, 32, 32, 32],
        1115: ["CBRN Suit", 16, 9, 2, "gui_item_vest-sheet3.png", 32, 32, 32, 32],
        // (round 78 F8, the user: "add the ability to dye ghillie suits too, with appropriate camos aswell") only the burlap / leaves (masks:
        // tools/round78/ghillie/make-ghillie-masks.py); the panel shows earth colours and the field camouflages, the ghillie blends 36 - 40 only here
        1114: ["Ghillie Suit", 8, 7, 1, "gui_item_vest-sheet1.png", 33, 33, 30, 30], 1182: ["M Ghillie CBRN Suit", 13, 12, 1, "gui_item_vest-sheet3.png", 0, 0, 32, 32] },
        BERET = 75, DUO = 100000000, NEWT = [79, 88, 119, 1153, 1154, 1115, 75, 1114, 1182], GHILLIE = { 1114: 1, 1182: 1 },
        GH_OK = [1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22, 23, 24, 25, 34, 35, 36, 37, 38, 39, 40];
    function duo(v, s) { return (Number(s) || 0) * DUO + (Number(v) || 0); }
    function vestPart(c) { return (Number(c) || 0) % DUO; }
    function suitPart(c) { return Math.floor((Number(c) || 0) / DUO); }
    // (12-15) the clothing dye - the user: "upgrade the dye color system of hunting/gorka/shirt colors similar to what we did in the m heavy and
    // ops-core". [name, slot icon frame (t9 / t13), portrait frame (t625)] - the frames the game's own Pick_player_item events give them.
    //   A garment's v25 is the GAME's hue (a random one at spawn, the game's Dye Bucket rows): a dye code there is kept apart from it by
    //   CLOTH_OFF (a solid colour / camouflage k -> 5000000 + k; an own colour is 1000000+ anyway) - every value under 1000000 is the game's.
    var OUTER = { 461: ["Hunter Jacket", 17, 3], 78: ["Gorka Jacket", 10, 4], 48: ["Shirt", 2, 9], 84: ["T-Shirt", 11, 11] }, PANTS = { 453: ["Hunter Pants", 7], 90: ["Gorka Pants", 4] };
    // (round 76) only painted, never dyed by a player: the Oil Rig mercenaries' black worker pants and Killa's black ALICE (patch 97zzz-merc, v25 = 5000000 + k)
    var WORLD = { 87: "Worker Pants", 1833: "ALICE Backpack" };
    // the balaclava (t74): worn in the helmet slot (item 257, t181 v8) or as the inner layer (item 134: $perk_neiceng1, its picture made again
    // from the global - its pattern is the global $dye_inner). Its code = style * STYLE + colour: style 0 eye slit, 1 three holes, 2 skull print
    var BALA = 74, CLOTH_OFF = 5000000, STYLE = 10000000;
    var KIND = { helm: { slot: 8, glob: "dye_helm" }, vest: { slot: 12, glob: "dye_vest" }, outer: { slot: 18, glob: "dye_outer", cloth: 1 }, pants: { slot: 20, glob: "dye_pants", cloth: 1 },
        bala: { slot: 8, glob: "dye_bala" }, inner: { glob: "dye_inner" } };
    // the panel's picture: [sheet, x, y, w, h] of the slot icon (balaclava: its portrait, the face the user's picture shows)
    var PIC = { 461: ["gui_item_outerwear-sheet1.png", 1, 1, 30, 30], 78: ["gui_item_outerwear-sheet0.png", 33, 65, 30, 30], 48: ["gui_item_outerwear-sheet0.png", 33, 1, 30, 30],
        84: ["gui_item_outerwear-sheet0.png", 65, 65, 30, 30], 453: ["gui_item_pants-sheet1.png", 1, 33, 30, 30], 90: ["gui_item_pants-sheet0.png", 33, 33, 30, 30], 74: ["gui_portrait_helmet-sheet0.png", 36, 71, 33, 33] };
    var SOLID = { 1: ["Olive Drab", "#5c6038"], 2: ["Ranger Green", "#545c4c"], 3: ["Forest Green", "#2f4c33"], 4: ["Tan", "#a98e66"], 5: ["Coyote Brown", "#7d6345"], 6: ["Desert Sand", "#c8b38a"],
        7: ["Brown", "#553d2a"], 8: ["White", "#dddcd4"], 9: ["Wolf Grey", "#82878b"], 10: ["Navy Blue", "#2b3c58"], 11: ["UN Blue", "#4d8ac4"], 12: ["Black", "#1d1d1f"] };
    // [name, the colours bottom to top, the share each of the upper ones covers, blotch size (parts of the piece's width), square blocks]
    var CAMO = { 21: ["Woodland", ["#6b6a45", "#3c5234", "#5a412c", "#1f211d"], [0.48, 0.30, 0.17], 0.24], 22: ["Multi-Terrain", ["#a3906a", "#76774f", "#5f6d4b", "#6a5037", "#d0c29d"], [0.45, 0.28, 0.16, 0.08], 0.20],
        23: ["Desert", ["#cbb58b", "#a98257", "#8a6a48"], [0.40, 0.16], 0.30], 24: ["Winter", ["#e3e4e0", "#a9b0b2", "#6b7478"], [0.34, 0.12], 0.26],
        25: ["Flecktarn", ["#66704a", "#39482f", "#6f4a33", "#8d9365", "#1e211c"], [0.42, 0.26, 0.20, 0.12], 0.11], 26: ["Digital Green", ["#7b8360", "#4b5f40", "#2a3527", "#a39b79"], [0.44, 0.22, 0.10], 0.17, 1],
        27: ["Urban", ["#8d9296", "#5b6166", "#2d3033", "#c4c8ca"], [0.42, 0.20, 0.10], 0.20, 1], 28: ["Black Camo", ["#35373a", "#1c1d1f", "#50535a", "#2a2723"], [0.46, 0.16, 0.12], 0.22],
        29: ["UN Blue Camo", ["#4d7fae", "#2c5580", "#86abc9", "#1f3a58"], [0.44, 0.24, 0.12], 0.20],   // (29: the UN squad's vest, tools/patch/97zzz-un.cjs)
        // (round 75 b, the user 12-18: "add a darker dessert camo, tan camo" / "generate the dark desert and another variant of tan camo but a little dark")
        34: ["Dark Desert", ["#9d8660", "#765a3b", "#584330", "#b39d76"], [0.40, 0.18, 0.08], 0.28], 35: ["Dark Tan Camo", ["#8b7352", "#a28763", "#6b5639", "#4f4130"], [0.38, 0.24, 0.12], 0.22],
        // (round 78 F8) the ghillie blends: small flecks of dried grass / leaves (GH_OK: offered only for the ghillie suits)
        36: ["Woodland Ghillie", ["#55603a", "#3b4a2c", "#6e6a42", "#4a3b28", "#28301f"], [0.36, 0.26, 0.16, 0.10], 0.07], 37: ["Arid Ghillie", ["#b49f72", "#8f7a50", "#c9b98e", "#6d5c3c"], [0.36, 0.24, 0.12], 0.07],
        38: ["Snow Ghillie", ["#e2e3dd", "#b9bdb8", "#f2f2ee", "#8b918d"], [0.34, 0.22, 0.10], 0.07], 39: ["Autumn Ghillie", ["#7a5a32", "#9b6f37", "#5c4a2c", "#6b6a3b"], [0.36, 0.24, 0.14], 0.07],
        40: ["Swamp Ghillie", ["#3e4a2f", "#2a3322", "#5a5236", "#4a5a3a"], [0.38, 0.24, 0.14], 0.07] };
    // (12-15, the user's balaclava picture) knitted patterns: [name, colours, how]
    var PAT = { 31: ["Candy Stripes", ["#d6479b", "#eeeaec", "#94c9e0", "#eeeaec"], "stripes"], 32: ["Navy Knit", ["#1f2a5c", "#e4e2dc"], "knit"], 33: ["Light Grey", ["#c3c3be"], "solid"] };
    var STYLES = ["Eye slit", "3 holes", "Ghost"];   // (12-16: style 2 "Skull print" -> "Ghost", the user's ghost jaw)
    // ---- (v3, 12-16) GLOVES & BOOTS on the survivor. The user: "NBC boots and gloves are like similar to the hazmat suit where on its
    //   animation sheet it shows a blue part on the hands and feet. maybe crop that and just change color whatever the player gloves and boots
    //   is used" + colour / patterns. The hazmat's blue hands / feet are masks of the HANDS layer's sheets (tools/gloves/make-gb-masks.py ->
    //   images/mdz_dye/<hands sheet>.gb.png; the hands layer is drawn over the pants, under the jacket). Worn: $perk_shoutao = glove kind 1-7,
    //   $perk_xie = boot kind 1-9 (the game's "Using inventory items" rows). The hands piece carries GB_OFF + glove * 100 + boot (its __dye).
    //   [name, colour, accent, cuff / collar, pattern]; NBC = the hazmat's own blue
    var GB_OFF = 9000000, GBT = { 85: 1, 681: 1, 682: 1, 1263: 1 }, GB_OUT = [21, 17, 14];
    var GLOVE = { 1: ["Surgical Gloves", "#9fcfdb", null, "#c4e4ea"], 2: ["Service Gloves", "#6d4831", null, "#4b3021"], 3: ["Padded Gloves", "#51453c", "#6b625a", "#3a302a", "knuckle"],
        4: ["Wool Gloves", "#8c8a5f", null, "#6e6c48", "knit"], 5: ["Combat Gloves", "#56633d", "#71756f", "#3f4a2c", "knuckle"], 6: ["NBC Gloves", "nbc"], 7: ["Work Gloves", "#4c3729", "#b57631", "#3a2a1f", "speck"] };
    var BOOT = { 1: ["Sneakers", "#7c8087", "#e3e3dc", "#d3d3cc"], 2: ["Hiking Boots", "#6f4b2f", "#2a2320", "#8b6b45"], 3: ["Work Boots", "#505740", "#26241f", "#6c6b4d"],
        4: ["Winter Boots", "#3b3b3e", "#1c1c1e", "#a69f93"], 5: ["Combat Boots", "#2c2c2f", "#151517", "#3b3b3f"], 6: ["Rain Boots", "#4e5b49", "#262a24", "#a3392b"],
        7: ["Woodland Boots", "#4b4b33", "#1d1d17", "#5a5a3e"], 8: ["Assault Boots", "#2c2c2f", "#151517", "#3b3b3f"], 9: ["NBC Boots", "nbc"] };
    var NBC = [[28, 47, 74], [40, 51, 75], [65, 87, 123], [74, 88, 121], [87, 104, 132], [92, 103, 130]], SHADE = [0.52, 0.66, 0.8, 0.92, 1.05, 1.17];
    function gbCode(g, b) { g = Number(g) || 0; b = Number(b) || 0; return GLOVE[g] || BOOT[b] ? GB_OFF + (GLOVE[g] ? g : 0) * 100 + (BOOT[b] ? b : 0) : 0; }
    function isGb(code) { return code > GB_OFF && code < GB_OFF + 1000; }
    function mul(c, m) { return [Math.min(255, Math.round(c[0] * m)), Math.min(255, Math.round(c[1] * m)), Math.min(255, Math.round(c[2] * m))]; }
    // one hands sheet painted: mask R = the hazmat's shade 0..5 (x 51), G = the part (1 glove, 2 boot, 11 / 12 their outline, 21 sole, 22 collar,
    // 31 glove cuff); the pixel's place gives the knit rows / the specks
    function gbPaint(px, mk, code, W) {
        var g = GLOVE[Math.floor((code - GB_OFF) / 100)], b = BOOT[(code - GB_OFF) % 100];
        for (var i = 0; i < px.length; i += 4) { if (mk[i + 3] < 128) continue; var part = mk[i + 1], sh = Math.max(0, Math.min(5, Math.round(mk[i] / 51))), glove = part === 1 || part === 11 || part === 31, S = glove ? g : b;
            if (!S) continue;   // (gloves without boots: the feet stay the game's)
            var c, x = (i >> 2) % W, y = Math.floor((i >> 2) / W);
            if (part === 11 || part === 12) c = S[1] === "nbc" ? [6, 33, 60] : GB_OUT;
            else if (S[1] === "nbc") c = NBC[part === 21 ? 0 : sh];
            else if (part === 21) c = mul(hex(S[2]), 0.9 + sh * 0.04);
            else if (part === 22 || part === 31) c = mul(hex(S[3] || S[1]), SHADE[sh]);
            else { var base = hex(S[1]);
                if (S[4] === "knuckle" && sh >= 4) base = hex(S[2]);
                else if (S[4] === "speck" && hash(x, y, 5) > 0.8) base = hex(S[2]);
                c = mul(base, SHADE[sh] * (S[4] === "knit" ? (y % 2 ? 0.9 : 1.07) : 1)); }
            px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; }
    }
    D.GLOVE = GLOVE; D.BOOT = BOOT; D.gbCode = gbCode; D.peerGB = {};
    D.SOLID = SOLID; D.CAMO = CAMO; D.PAT = PAT; D.paint = function (a, b, c, d, e) { paint(a, b, c, d, e); };   // (tests / previews)
    var RT_ = null; function rt() { if (RT_) return RT_; try { RT_ = typeof cr_getC2Runtime === "function" && cr_getC2Runtime() || null; } catch (e) { RT_ = null; } return RT_; }   // (round 77) kept: the anti-cheat's guard getters cost a stack each call
    function inMap(r) { return !!(r && r.wa && r.wa.name === "Map"); }
    var gc = { rt: null, m: {} };
    function gv(r, n) { if (gc.rt !== r) gc = { rt: r, m: {} }; return gc.m[n] || (gc.m[n] = (r.tD || []).find(function (v) { return v && v.name === n; })); }
    function tr(s) { var r = rt(), g = r && gv(r, "Language"); return typeof mdzTr === "function" ? mdzTr(String(g && g.data || "EN").toUpperCase(), s) : s; }

    // ---- colour -------------------------------------------------------------------------------------------------------------------------
    function hex(h) { var n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
    function toHsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m, h = 0, s = 0;
        if (d) { s = l > 0.5 ? d / (2 - M - m) : d / (M + m); h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
    function toRgb(h, s, l) { h = ((h % 360) + 360) % 360 / 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l)); var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        return [h + 1 / 3, h, h - 1 / 3].map(function (t) { t = (t + 1) % 1; return Math.round(255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p)); }); }
    function custom(h, s, l) { return 1000000 + Math.round(h) % 360 * 10000 + Math.min(99, Math.round(s)) * 100 + Math.min(99, Math.round(l)); }
    // a code's parts: the style (balaclava), the colour without the garment offset
    function styleOf(code) { code = Number(code) || 0; return code >= STYLE ? Math.floor(code / STYLE) : 0; }
    function baseOf(code) { code = Number(code) || 0; if (code >= STYLE) code = code % STYLE; if (code > CLOTH_OFF && code < CLOTH_OFF + 100) code -= CLOTH_OFF; return code; }
    function norm(code) { if (Number(code) >= DUO) return duo(norm(vestPart(code)), norm(suitPart(code))); return styleOf(code) * STYLE + baseOf(code); }
    function store(code) { var b = baseOf(code); return b > 0 && b < 1000000 ? CLOTH_OFF + b : b; }   // (a garment's v25)
    function parts(code) { code = baseOf(code); if (code >= 1000000) { var n = code - 1000000; return [Math.floor(n / 10000), Math.floor(n / 100) % 100, n % 100]; }
        var h = SOLID[code] ? toHsl(hex(SOLID[code][1])) : CAMO[code] ? toHsl(hex(CAMO[code][1][0])) : PAT[code] ? toHsl(hex(PAT[code][1][0])) : [0, 0, 0.2]; return [Math.round(h[0]), Math.round(h[1] * 99), Math.round(h[2] * 99)]; }
    function vbase(b) { return b >= 1000000 && b < 4600000 || !!SOLID[b] || !!CAMO[b] || !!PAT[b]; }
    function valid(code) { code = Number(code); if (!(code > 0) || code !== Math.floor(code)) return false; if (code >= DUO) return (vestPart(code) === 0 || valid(vestPart(code))) && suitPart(code) < STYLE && valid(suitPart(code)); var s = styleOf(code), b = code % STYLE; if (s > 2) return false;
        if (b > CLOTH_OFF && b < CLOTH_OFF + 100) b -= CLOTH_OFF; return s ? b === 0 || vbase(b) : vbase(b); }
    D.custom = custom; D.parts = parts; D.valid = valid; D.norm = norm; D.store = store; D.STYLE = STYLE;
    function hash(x, y, k) { var n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y, k) { var xi = Math.floor(x), yi = Math.floor(y), f = x - xi, g = y - yi; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (hash(xi, yi, k) * (1 - f) + hash(xi + 1, yi, k) * f) * (1 - g) + (hash(xi, yi + 1, k) * (1 - f) + hash(xi + 1, yi + 1, k) * f) * g; }
    // the shares above are of the noise's own spread (its values crowd around the middle): the cut for a share
    function cut(share) { return 0.5 + (0.5 - share) * 0.72; }
    function hslOf(code, u, v, size) {
        if (code < 0) return toHsl(hex(CAMO[-code][1][0]));
        code = baseOf(code);
        if (code >= 1000000) { var p = parts(code); return [p[0], p[1] / 99, p[2] / 99]; }
        if (code === 0) return [0, 0, 0.16];
        if (SOLID[code]) return SOLID[code].hsl || (SOLID[code].hsl = toHsl(hex(SOLID[code][1])));
        if (PAT[code]) { var P = PAT[code], z = Math.max(1, Math.round(size / 15)); P.hsl = P.hsl || P[1].map(function (h) { return toHsl(hex(h)); });
            if (P[2] === "stripes") return P.hsl[Math.floor(v / z) % P.hsl.length];
            if (P[2] === "knit") { var row = Math.floor(v / z) % 4, col = Math.floor(u / z); return P.hsl[(row === 1 && col % 2 === 0) || (row === 2 && col % 2 === 1) ? 1 : 0]; }
            return P.hsl[0]; }
        var C = CAMO[code], k = 0, s = Math.max(C[4] ? 1.6 : 1.3, C[3] * size), U = u, W = v; if (C[4]) { var q = size > 20 ? 2 : 1; U = Math.floor(u / q) * q; W = Math.floor(v / q) * q; }
        for (var i = 0; i < C[2].length; i++) { var n = noise(U / s + i * 17.3, W / (s * (C[4] ? 0.8 : 0.72)) + i * 9.1, i + code); if (n > cut(C[2][i])) k = i + 1; }
        C.hsl = C.hsl || C[1].map(function (h) { return toHsl(hex(h)); }); return C.hsl[k]; }
    // one sheet painted: the mask's red = the pixel's shading 0..1 in the part, green / blue / 4 = its place in the piece
    function paint(px, mk, code, size, lift) { var lo = lift ? 0.56 : 0.34;   // (lift: the 11 px helmet in the world - its vents are a third of its side view, the colour drowned in them)
        for (var i = 0; i < px.length; i += 4) { if (mk[i + 3] < 128) continue; var t = mk[i] / 255; if (mk[i + 2] === 255) { var R = hslOf(CAMO[baseOf(code)] ? -baseOf(code) : code), rl = R[2] * (0.2 + 0.46 * t) + 0.015 + 0.05 * t, rq = toRgb(R[0], R[1] * 0.85, rl); px[i] = rq[0]; px[i + 1] = rq[1]; px[i + 2] = rq[2]; continue; }   // (the side rail: the same colour, darker; a camouflage's ground colour)
            var c = hslOf(code, mk[i + 1] / 4, mk[i + 2] / 4, size);
            // shading: the middle of the part's range is the colour itself; shadows deeper, a little richer and cooler, lights brighter
            var f = t < 0.5 ? lo + (1 - lo) * Math.pow(t * 2, 0.8) : 1 + (t - 0.5) * (c[2] > 0.6 ? 0.28 : 0.62), l = Math.min(0.95, c[2] * f + (t > 0.5 ? (t - 0.5) * 0.05 : 0)), s = c[1] * (t < 0.5 ? (c[2] > 0.5 ? 0.62 + t * 0.76 : 1.12 - t * 0.24) : 1 - (t - 0.5) * 0.16);
            var q = toRgb(c[0] + (t < 0.35 ? (c[0] > 60 && c[0] < 240 ? 5 : -5) * (0.35 - t) * 2 : 0), s, l); px[i] = q[0]; px[i + 1] = q[1]; px[i + 2] = q[2]; }
    }
    // ---- sheets: the game's picture + its mask -> a canvas / a texture per colour --------------------------------------------------------
    var SHEET = {}, NAMES = /(ops_core_fast_mt(_lamp|_nvg|_p45|_gpnvg18)?-sheet[01]|gui_r70_icons-sheet0|gui_r70_portraits-sheet0|m_vest-sheet[012]|gui_item_vest-sheet[0123]|gui_portrait_vest-sheet[01]|razgruz(_big)?-sheet[012]|jilifu-sheet[012]|ji_fanghuafu-sheet[012]|molle_vest-sheet0|beret_red-sheet[01]|(a|m|ra)_fanghuafu-sheet[012]|fanghuacailiao-sheet1|(hunter_jacket|hunter_pants|gorka_jacket|gorka_pants|shirt_green|tshirt|workpants|alice_backpack)-sheet[012]|gui_item_outerwear-sheet[01]|gui_item_pants-sheet[01]|gui_portrait_outerwear-sheet[01]|balaklava-sheet[01]|gui_item_helmet-sheet0|gui_portrait_helmet-sheet0|gui_slot-sheet2|player_hands_(white|black|asian|bandit)-sheet[012]|gui_item_backpack-sheet0)\.png$/;
    var GBN = /^(player_hands_(white|black|asian|bandit)-sheet[012]|gui_item_backpack-sheet0)\.png$/;   // (v3: the gloves & boots masks, .gb.png)
    var SIZE = { "gui_r70_icons-sheet0": 34, "gui_r70_portraits-sheet0": 24, "gui_item_vest-sheet2": 28, "gui_portrait_vest-sheet1": 28, "gui_item_vest-sheet0": 28, "gui_item_vest-sheet1": 28, "gui_item_vest-sheet3": 28, "gui_portrait_vest-sheet0": 28, "gui_item_outerwear-sheet0": 28, "gui_item_outerwear-sheet1": 28,
        "gui_item_pants-sheet0": 28, "gui_item_pants-sheet1": 28, "gui_portrait_outerwear-sheet0": 30, "gui_portrait_outerwear-sheet1": 30, "gui_item_helmet-sheet0": 28, "gui_portrait_helmet-sheet0": 28, "gui_slot-sheet2": 28 };
    // the balaclava's styles are pictures of their own (tools/dye/make-dye2-masks.py): <sheet>.s1.png 3 holes, .s2.png the ghost (12-16: the user's
    // own art on the icon / backpack card / portrait; gui_slot-sheet2 = the backpack card t6 frame 134, only its balaclava cell has a mask)
    var STYLED = /^(balaklava-sheet[01]|gui_item_helmet-sheet0|gui_portrait_helmet-sheet0|gui_slot-sheet2)\.png$/;
    var TWO = /^((m|ra)_fanghuafu-sheet[012]|gui_item_vest-sheet2)\.png$/;   // (v4: the sheets with a suit under the vest)
    function sheet(file) { var n = file.split("/").pop(), s = SHEET[n]; if (s) return s; s = SHEET[n] = { n: n, im: new Image(), mk: new Image(), cv: {}, tex: {}, st: {}, size: SIZE[n.replace(".png", "")] || 12 };
        s.gb = GBN.test(n); s.im.src = "images/" + n; s.mk.src = DIR + n.replace(".png", s.gb ? ".gb.png" : ".mask.png"); if (TWO.test(n)) { s.m2 = new Image(); s.m2.src = DIR + n.replace(".png", ".m2.png"); } return s; }
    function look(s, st) { if (!st || !STYLED.test(s.n)) return s; var v = s.st[st]; if (v) return v; v = s.st[st] = { im: new Image(), mk: new Image() };
        v.im.src = DIR + s.n.replace(".png", ".s" + st + ".png"); v.mk.src = DIR + s.n.replace(".png", ".s" + st + ".mask.png"); return v; }
    function ready(s) { return s.im.complete && s.im.naturalWidth && s.mk.complete && s.mk.naturalWidth; }
    function canvasOf(s, code) { if (s.cv[code]) return s.cv[code];
        if (s.gb || isGb(code)) { if (!s.gb || !isGb(code) || !ready(s)) return null;   // (v3) gloves & boots: only on the hands sheets, only their codes
            var gw = s.im.naturalWidth, gh = s.im.naturalHeight, gc = document.createElement("canvas"), gm = document.createElement("canvas"); gc.width = gm.width = gw; gc.height = gm.height = gh;
            var gg = gc.getContext("2d"), gk = gm.getContext("2d"); gk.drawImage(s.mk, 0, 0); var gd = gg.getImageData(0, 0, gw, gh);   // (only the gloves / boots: an overlay)
            gbPaint(gd.data, gk.getImageData(0, 0, gw, gh).data, code, gw); gg.putImageData(gd, 0, 0); D.painted++; var gks = Object.keys(s.cv); if (gks.length > 24) delete s.cv[gks[0]]; return (s.cv[code] = gc); }
        var suit = suitPart(code), key = code; code = vestPart(code); if (suit && (!s.m2 || !s.m2.complete || !s.m2.naturalWidth)) return null;
        var L = look(s, styleOf(code)); if (!ready(s) || !ready(L)) return null;
        var w = s.im.naturalWidth, h = s.im.naturalHeight, c = document.createElement("canvas"), m = document.createElement("canvas"); c.width = m.width = w; c.height = m.height = h;
        var g = c.getContext("2d"), k = m.getContext("2d"); g.drawImage(L.im, 0, 0); k.drawImage(L.mk, 0, 0); var d = g.getImageData(0, 0, w, h);
        if (baseOf(code)) { paint(d.data, k.getImageData(0, 0, w, h).data, code, s.size, /^ops_core/.test(s.n)); g.putImageData(d, 0, 0); }   // (a style in the balaclava's own black: its picture as drawn)
        if (suit) { k.clearRect(0, 0, w, h); k.drawImage(s.m2, 0, 0); if (!baseOf(code)) d = g.getImageData(0, 0, w, h); paint(d.data, k.getImageData(0, 0, w, h).data, suit, s.size); g.putImageData(d, 0, 0); }   // (v4: the CBRN suit under the vest)
        D.painted++; var ks = Object.keys(s.cv); if (ks.length > 24) { delete s.cv[ks[0]]; } return (s.cv[key] = c); }
    D.canvas = function (file, code) { return canvasOf(sheet(file), code); };   // (tests / previews)
    D.textures = function () { var o = []; Object.keys(SHEET).forEach(function (n) { var T = SHEET[n].tex; Object.keys(T).forEach(function (k) { o.push(T[k]); }); }); return o; };   // (tests: the dyed textures in use)
    var texFile = null, texGlw = null, texGen = 0;   // the game's textures -> their sheets
    function mapTextures(r) { if (typeof WebGLTexture === "undefined") return; texFile = texFile || new Map();
        Object.keys(HELM).concat(Object.keys(OUTER), Object.keys(PANTS), Object.keys(WORLD)).map(Number).concat(NEWT, [VEST, 5, 623, 12, 626, BALA, GBALA, 9, 13, 625, 1165, 6], Object.keys(GBT).map(Number)).forEach(function (t) { var T = r.S[t]; ((T && (T.qd || T.ja && T.ja.qd)) || []).forEach(function (a) { (a.frames || []).forEach(function (f) { var n = String(f.Ni || ""); if (!NAMES.test(n)) return;
            if (f.__dyK === undefined || !(f[f.__dyK] instanceof WebGLTexture)) { f.__dyK = undefined; for (var k in f) if (f[k] instanceof WebGLTexture) { f.__dyK = k; break; } }
            var x = f.__dyK !== undefined && f[f.__dyK]; if (x && !texFile.has(x)) texFile.set(x, sheet(n)); }); }); }); }
    var cur = 0;
    function swap(glw, t) { var s = texFile && texFile.get(t); if (!s) return t; var x = s.tex[cur]; if (x) { D.swaps++; return x; } var c = canvasOf(s, cur); if (!c) return t;
        try { x = s.tex[cur] = glw.fd(c, false, !!(rt() || {}).Sa); } catch (e) { D.err = "tex: " + e; return t; }
        var ks = Object.keys(s.tex); if (ks.length > 24) { for (var i = 0; i < ks.length; i++) if (String(cur) !== ks[i]) { try { glw.deleteTexture(s.tex[ks[i]]); } catch (e) { } delete s.tex[ks[i]]; break; } } return x; }
    function hook(r) {
        var glw = r.H; if (!glw || typeof glw.wc !== "function") return false;
        // (round 79 Q36, the user: "the mercs, UN sometimes dont show what their wearing ... naked") after a lost WebGL context (a phone leaving
        // the app) the renderer is the same object but every dyed texture is dead: a new window.MDZGLGen (mdz_lighting.js) drops them too
        var gen = window.MDZGLGen || 0;
        if (texGlw !== glw || texGen !== gen) { texGlw = glw; texGen = gen; texFile = null; Object.keys(SHEET).forEach(function (n) { SHEET[n].tex = {}; }); }
        if (!glw.__dye) { var wc = glw.wc; glw.wc = function (t) { return wc.call(this, cur && t ? swap(this, t) : t); }; glw.__dye = 1; }
        var P = D.proto; if (!P) { var T = r.S[VEST], i = null; for (var k = 0; k < r.S.length && !i; k++) { var q = r.S[k] && !r.S[k].R && r.S[k].ja === T.ja && r.S[k].q; if (q && q.length) i = q[0]; } if (!i) return false; P = Object.getPrototypeOf(i); if (typeof P.nb !== "function") return false;
            var nb = P.nb; P.nb = function (g) { var d = this.__dye, ret; if (!d) ret = nb.apply(this, arguments); else { var was = cur; cur = d; try { ret = nb.apply(this, arguments); } finally { cur = was; } }
                if (this.__gb && this.__gbUid === this.uid) { try { gbDraw(this, g); } catch (e) { D.err = "gb: " + e; } } return ret; }; D.proto = P; D.nbW = P.nb; }
        return true;
    }
    // (v3) the gloves / boots overlay of one doll: the hands type's (t85) frame of the anchor's animation and frame, its painted sheet (only the
    // masked pixels), on the anchor's own quad (the same 30 x 30 box and hotspot). An animation the hands have not (sneaking, swimming): none
    D.gbDrawn = 0; D.gbTexture = function (g, t, code) { return gbTex(g, t, code); };   // (net/mdz_bell.js: the seated survivor)
    function gbTex(g, t, code) { var s = texFile && texFile.get(t); if (!s || !s.gb) return null; var x = s.tex[code]; if (x) return x; var c = canvasOf(s, code); if (!c) return null;
        try { x = s.tex[code] = g.fd(c, false, !!(rt() || {}).Sa); } catch (e) { D.err = "gb tex: " + e; return null; } return x; }
    function gbDraw(inst, g) {
        var r = RT || rt(), T = r && r.S[85], a = inst.ab, q = inst.Wb; if (!T || !a || !q) return;
        var A = T.__gbA || (T.__gbA = {}), an = A[a.name]; if (an === undefined) { an = null; (T.qd || []).forEach(function (x) { if (x && x.name === a.name) an = x; }); A[a.name] = an; }
        var f = an && an.frames && an.frames[inst.Y]; if (!f || !f.jk || !f.Ct) return;
        var tx = gbTex(g, f.O, inst.__gb); if (!tx) return;
        // (round 79 Q7, the user: "gloves and boots arent hidden by the line of sight shader") the overlay is drawn after the doll's own draw: where
        // net/mdz_lighting.js's draw hook is not around this one (the hooks' order differs) the doll's opacity is back to its own here - the overlay
        // takes the line of sight's alpha (out of sight: not drawn); inside the lighting's draw visOf answers 1 (inst.opacity is already scaled)
        var op = inst.opacity, LG = window.MDZLighting; if (LG && LG.visOf) { var va = LG.visOf(inst); if (va < 0.01) { D.gbHid = (D.gbHid || 0) + 1; return; } op *= va; }
        g.wc(tx); g.Oe(op); g.Cd(q.eb, q.fb, q.Kb, q.Lb, q.yb, q.zb, q.wb, q.xb, f.Ct); D.gbDrawn++;
    }
    // mdz_swim.js draws a dyed piece itself: its textures under that piece's colour
    D.ctx = function (inst, fn) { var d = inst && inst.__dye; if (!d) return fn(); var was = cur; cur = d; try { return fn(); } finally { cur = was; } };

    // ---- which instances are dyed -------------------------------------------------------------------------------------------------------
    var RT = null;
    function tix(i) { var T = i.type; if (T.__dyIdx === undefined || T.__dyRt !== RT) { T.__dyIdx = RT ? RT.S.indexOf(T) : -1; T.__dyRt = RT; } return T.__dyIdx; }
    function isCloth(t) { return !!(OUTER[t] || PANTS[t] || WORLD[t]); }
    function remote(i) { return !!(i && i.C && /^s_/i.test(i.C.name || "")); }
    // (a garment: only its values from 1000000 up are dye codes - under that, the game's own hue)
    function codeOf(i) { if (!i || !i.type) return 0; var cl = isCloth(tix(i)), c = i.cc ? Number(i.cc[VAR]) : 0; if (valid(c) && (!cl || c >= 1000000)) return norm(c);
        if (remote(i) && i.__dyNet) return norm(i.__dyNet);   // (v4: another player's, from their message)
        var o = remote(i) && i.ob && i.ob[0] && i.Gg && i.Gg[0] === false ? Number(i.ob[0][0]) : 0; return valid(o) && (!cl || o >= 1000000) ? norm(o) : 0; }
    // a session: the pieces of another player's doll are made by their machine's look message - type, place and the EFFECT values of each worn
    // item (how a dyed shirt shows). The colour goes the same way: in the item's hue value, with the effect itself switched off
    function online() { var n = window.MDZNet; return !!(n && n.inst && n.inst.connected); }
    function joining() { var n = window.MDZNet, i = n && n.inst; return !!(i && i.connected && (i.worldLoading || i.joinStage)); }
    // a garment: ALWAYS (the game puts v25 in the effect's hue: a dye code there would tint the painted picture) - the stored value, effect off;
    // undyed again: the effect back on with the game's hue
    function carry(i, c, cloth) { var o = i && i.ob && i.ob[0]; if (!o || !i.Gg) return;
        if (c && (cloth || online())) { var v = cloth ? Number(i.cc[VAR]) : c; if (o[0] !== v || i.Gg[0] !== false) { o[0] = v; i.Gg[0] = false; i.__dyOff = 1; if (i.We) i.We(); } }
        else if (cloth) { if (i.__dyOff) { i.__dyOff = 0; var h = Number(i.cc[VAR]) || 0; o[0] = h < 1000000 ? h / 100 : 0; i.Gg[0] = true; if (i.We) i.We(); } }
        else if (valid(o[0]) && o[0] > 0 && i.Gg[0] === false) { o[0] = 0; i.Gg[0] = true; if (i.We) i.We(); } }
    function mark(i, c) { if ((i.__dye || 0) !== c) { i.__dye = c; return 1; } return 0; }
    // a slot icon / list card / portrait of a garment: its hue effect off while it shows a dyed one (the game set it from v25)
    function uiMark(i, c, src) { var n = mark(i, c), o = i.ob && i.ob[0]; if (!o || !i.Gg) return n;
        if (c) { if (i.Gg[0] !== false) { i.Gg[0] = false; i.__dyOff = 1; if (i.We) i.We(); n = 1; } }
        else if (i.__dyOff) { i.__dyOff = 0; var h = src && src.cc ? Number(src.cc[VAR]) || 0 : 0; o[0] = h < 1000000 ? h / 100 : 0; i.Gg[0] = true; if (i.We) i.We(); n = 1; }
        return n; }
    function worn(r, what) { if (what === "inner") return inner(r); var p = r.S[181] && r.S[181].q[0], K = KIND[what]; if (!p || !p.cc || !K) return null; var u = Number(p.cc[K.slot]), i = u > 0 ? r.tj(u) : null; if (!i || !i.type) return null;
        var t = tix(i); return (what === "helm" ? HELM[t] || t === BERET : what === "vest" ? VESTS[t] : what === "outer" ? OUTER[t] : what === "pants" ? PANTS[t] : t === BALA) ? i : null; }
    // the inner-layer balaclava: the game's t74 made from $perk_neiceng1 = 134 (v0 1, v3 1), not the one in the helmet slot
    function inner(r) { var G = gv(r, "perk_neiceng1"), p = r.S[181] && r.S[181].q[0]; if (!G || Number(G.data) !== 134 || !p || !r.S[BALA]) return null; var hu = Number(p.cc[8]), q = r.S[BALA].q;
        for (var k = 0; k < q.length; k++) { var i = q[k]; if (i.uid !== hu && i.cc && Number(i.cc[0]) === 1 && Number(i.cc[3]) === 1 && !remote(i)) return i; } return null; }
    D.worn = function (what) { var r = rt(); RT = r; return r ? worn(r, what) : null; };
    var mem = { helm: {}, vest: {}, outer: {}, pants: {}, bala: {} };
    // the worn item and its saved mirror: the same item -> the mirror follows it; another one in its place, the old one gone from the world (an
    // island change, a load, a lamp / night vision put on or off) and not dyed itself -> it takes the mirror's colour
    //   (a garment has no other states: only "made again" - one swapped for another in the backpack is gone from the world too, and the new one
    //   must not take the old one's colour)
    function keep(r, what, now) {
        var K = KIND[what], G = gv(r, K.glob), m = mem[what], i = worn(r, what); if (!G) return;
        if (!i) { if (m.uid && !m.off) m.off = now; if (m.off && now - m.off > 2500 && m.uid) { mem[what] = { none: 1 }; G.data = 0; } return; }
        if (m.uid === i.uid) { m.off = 0; var c = codeOf(i); if (Number(G.data) !== c) G.data = c; return; }
        var old = m.uid ? r.tj(m.uid) : null, first = !m.uid && !m.none, t = tix(i), gone = m.uid && !old && (what === "helm" && t !== BERET && m.t !== BERET || what === "vest" && t === m.t);
        if ((first || gone) && !codeOf(i) && valid(G.data)) { i.cc[VAR] = K.cloth ? store(G.data) : Number(G.data); D.log.push("kept " + what + " " + G.data + (first ? " (made again)" : " (another state)")); r.X = true; }
        mem[what] = { uid: i.uid, t: t }; G.data = codeOf(i);
    }
    // (v4) the vest slot's pieces: a suit put over a vest is a new item (both old ones gone), taken apart = two new ones. The new ones take the
    // colours of the pieces that went within the last 1.5 s beside them
    var known = {}, goneV = [];
    function compose(r, now) {
        var seen = {}; goneV = goneV.filter(function (g) { return now - g.at < 1500; });
        var all = []; Object.keys(VESTS).forEach(function (t) { (r.S[t] ? r.S[t].q : []).forEach(function (i) { if (!remote(i) && i.cc) { all.push([i, Number(t)]); seen[i.uid] = 1; } }); });
        Object.keys(known).forEach(function (u) { if (!seen[u]) { var g = known[u]; delete known[u]; if (g.c) { g.at = now; goneV.push(g); } } });
        all.forEach(function (p) { var i = p[0], t = p[1], k = known[i.uid], c = codeOf(i);
            if (!k && !c && goneV.length) { var v = 0, s = 0, kind = VESTS[t][3], near = goneV.filter(function (g) { return Math.abs(g.x - i.x) < 80 && Math.abs(g.y - i.y) < 80; });
                near.forEach(function (g) { var gk = VESTS[g.t][3]; if (gk === 3) { v = v || vestPart(g.c); s = s || suitPart(g.c); } else if (gk === 2) s = s || g.c; else v = v || g.c; });
                var swapped = near.some(function (g) { return VESTS[g.t][3] === 3; }), want = kind === 3 && !swapped ? duo(v, s) : kind === 2 && swapped ? s : kind === 1 && swapped ? v : 0;
                if (want && valid(want)) { i.cc[VAR] = want; c = want; D.log.push("compose t" + t + " " + want); r.X = true; } }
            if (!k) k = known[i.uid] = { t: t }; k.c = c; k.x = i.x; k.y = i.y; });
    }
    // (round 76) THE BACKPACK: its cells keep only an id and a condition (arrays t198 / t234). The user: "a dyed item stored inside a backpack loses
    // its colour - finish it". Helmets, vests and clothes never go into a backpack (Pick_player_item: a second one is SWAPPED with the worn one;
    // a worn card dropped on a cell only crafts), so the case is the BALACLAVA (item 134, an inventory item): every one in the backpack showed
    // and came out with the one global $dye_inner. Now each backpack cell with a balaclava keeps its own code. Each 100 ms the worn bag's ids
    // array is compared with the last look:
    //   a cell got 134  - a ground balaclava t1082 beside the survivor went (picked up): its v4; or the inner one was taken off ($perk_neiceng1
    //                     134 -> 0): $dye_inner
    //   a cell lost 134 - the inner one put on (0 -> 134): $dye_inner = the cell's code; or a t1082 made beside the survivor (dropped): its v4
    // The backpack card (t6 frame 134, v6 = cell + 1) shows its cell's code; the Dye Bucket on it colours that cell (the sub-menu row t292 v1 =
    // the card). Kept in the saved string $dye_bp (patch 97zzz-r76 G; MDZNet PROGRESS_NAMES): "arrayUid:cell:134:1082:code;..." An island
    // change makes the bag again (new arrays, the same cells): entries of an array that is gone move to the worn bag's where the cell holds 134.
    // A dropped bag keeps its entries under its own array. A cell without an entry (older saves) behaves as before: $dye_inner.
    var BP = { cells: null, gb: null, pend: [], shadow: null, raw: null, nei: null, card: 0, cardAt: 0 }, BID = 134; D.bp = BP;
    function bpLoad(r) { var G = gv(r, "dye_bp"), s = G ? String(G.data || "") : ""; if (BP.shadow && BP.raw === s) return BP.shadow; BP.raw = s; BP.shadow = {};
        s.split(";").forEach(function (e) { var p = e.split(":").map(Number); if (p.length === 5 && p.every(isFinite) && p[2] === BID) (BP.shadow[p[0]] = BP.shadow[p[0]] || {})[p[1]] = [p[2], p[3], p[4]]; }); return BP.shadow; }
    function bpSave(r) { var G = gv(r, "dye_bp"), out = []; Object.keys(BP.shadow).forEach(function (a) { var m = BP.shadow[a]; Object.keys(m).forEach(function (k) { out.push([a, k].concat(m[k]).join(":")); }); });
        while (out.length > 80) out.shift(); BP.raw = out.join(";"); if (G) G.data = BP.raw; }
    function arrOf(r, it, T) { if (!it || !it.cc || !T) return null; for (var k = 0; k < it.cc.length; k++) { var u = Number(it.cc[k]); if (u > 0) { var a = r.tj(u); if (a && a.type === T && a.rd) return a; } } return null; }
    function bpArray(r) { var p = r.S[181] && r.S[181].q[0]; if (!p || !p.cc || !(Number(p.cc[9]) > 0)) return null; return arrOf(r, r.tj(Number(p.cc[10])), r.S[198]); }
    // every place a balaclava can lie: the worn bag's cells (t198) and the pockets (t194) of the worn jacket / pants / vest (t181 v18 / v20 / v12)
    function invArrays(r) { var p = r.S[181] && r.S[181].q[0], out = [], b = bpArray(r); if (b) out.push(b); if (!p || !p.cc) return out;
        [18, 20, 12].forEach(function (s) { var u = Number(p.cc[s]); if (u > 0) { var a = arrOf(r, r.tj(u), r.S[194]); if (a && out.indexOf(a) < 0) out.push(a); } }); return out; }
    function cellsOf(a) { var out = []; for (var k = 0; k < a.rd.length; k++) { var c = a.rd[k]; out.push(c && c[0] ? Number(c[0][0]) || 0 : 0); } return out; }
    // a card t6 of the inventory -> [array, cell]: v11 = a backpack cell (1-based); else a pocket (v12 / v13 / v14 ...): the worn pocket array that
    // holds a balaclava at that place (two pockets with one at the same place: the first)
    function cardCell(r, i) { if (!i || !i.cc) return null; var b = Number(i.cc[11]); if (b > 0) { var ba = bpArray(r); return ba ? [ba, b - 1] : null; }
        var L = invArrays(r).filter(function (a) { return a.type === r.S[194]; }); for (var v = 12; v <= 16; v++) { var k = Number(i.cc[v]); if (k > 0) for (var j = 0; j < L.length; j++) { var c = cellsOf(L[j]); if (c[k - 1] === BID) return [L[j], k - 1]; } } return null; }
    D.bpCode = function (a, k) { var r = rt(), m = r && bpLoad(r)[a]; return m && m[k] ? m[k][2] : null; };   // (a cell's balaclava code; null = no entry)
    function bpSet(r, a, k, code) { var sh = bpLoad(r); (sh[a] = sh[a] || {})[k] = [BID, GBALA, Number(code) || 0]; bpSave(r); return true; }
    // (round 79 B8, the user: "The dye for the mask I chosen the ghost. Clicked done and it put it on. It immediately returns to normal mask")
    // the "dye_i" row keeps the DRAGGED card in v1 (the Dye Bucket) and the card it was dropped on in v2 (the balaclava): v1 was read, so the
    // panel never found the balaclava's cell - Ghost went to $dye_inner, and putting the card on then loaded its cell's old code. The
    // balaclava's card is the one of the two with frame 134.
    function rowCard(r, i) { for (var k = 2; k >= 1; k--) { var u = Number(i.cc[k]), o = u > 0 ? r.tj(u) : null; if (o && o.Y === BID) return u; } return Number(i.cc[1]) || 0; }
    function bpTick(r, now) {
        var sh = bpLoad(r), AR = invArrays(r), me = r.S[181] && r.S[181].q[0], GI = gv(r, "dye_inner"), nei = Number((gv(r, "perk_neiceng1") || {}).data) === BID, dirty = false, gb = {}, cells = {};
        (r.S[GBALA] ? r.S[GBALA].q : []).forEach(function (i) { if (i.cc) gb[i.uid] = { c: gcode(i), x: i.x, y: i.y, i: i }; });
        (r.S[292] ? r.S[292].q : []).forEach(function (i) { if (i.cc && i.cc[0] === "dye_i") { BP.card = rowCard(r, i); BP.cardAt = now; } });
        AR.forEach(function (a) { cells[a.uid] = cellsOf(a); });
        var prev = BP.cells, prevG = BP.gb, near = function (o) { return me && Math.hypot(o.x - me.x, o.y - me.y) < 60; };
        // the bag / pockets made again (an island change / a load): entries under an array that is gone go to a worn one of the same size where the cell holds 134
        Object.keys(sh).forEach(function (au) { if (cells[au] || r.tj(Number(au))) return; var m = sh[au], moved = 0;
            Object.keys(m).forEach(function (k) { for (var j = 0; j < AR.length; j++) { var a = AR[j], c = cells[a.uid]; if (c[k] === m[k][0] && !(prev && prev[a.uid]) && !(sh[a.uid] && sh[a.uid][k])) { (sh[a.uid] = sh[a.uid] || {})[k] = m[k]; delete m[k]; moved++; break; } } });
            if (moved) { dirty = true; D.log.push("bp moved " + moved); } if (!Object.keys(m).length) { delete sh[au]; dirty = true; } });
        BP.pend = BP.pend.filter(function (q) { return now - q.at < 1500; });
        if (prev && prevG && BP.nei !== null) {
            var gone = Object.keys(prevG).filter(function (u) { return !gb[u] && near(prevG[u]); }).map(function (u) { return prevG[u]; }), worn = nei && !BP.nei, off = !nei && BP.nei;
            AR.forEach(function (a) { var pc = prev[a.uid], c = cells[a.uid]; if (!pc) return; var m = sh[a.uid] || (sh[a.uid] = {});
                for (var k = 0; k < Math.max(c.length, pc.length); k++) { var was = pc[k] || 0, is = c[k] || 0; if (was === is) continue;
                    if (was === BID) { var e = m[k]; delete m[k]; if (e) dirty = true;
                        if (worn) { if (e && GI) { GI.data = e[2]; D.log.push("bp worn " + e[2]); } worn = false; } else if (e) BP.pend.push({ c: e[2], at: now }); }
                    if (is === BID) { var code = null; if (gone.length) code = gone.shift().c; else if (off && GI) { code = valid(GI.data) ? norm(GI.data) : 0; off = false; }
                        if (code !== null) { m[k] = [BID, GBALA, code]; dirty = true; D.log.push("bp " + a.uid + ":" + k + " = " + code); } } }
                if (!Object.keys(m).length) delete sh[a.uid]; }); }
        if (prevG && BP.pend.length) Object.keys(gb).forEach(function (u) { if (prevG[u] || !near(gb[u]) || !BP.pend.length) return; var q = BP.pend.shift(); gb[u].i.cc[4] = q.c; gb[u].c = q.c; r.X = true; D.log.push("bp dropped " + q.c); });
        BP.gb = gb; BP.cells = cells; BP.nei = nei; if (dirty) bpSave(r);
    }
    var VFR = {}; Object.keys(VESTS).forEach(function (t) { VFR[VESTS[t][1]] = 1; });
    var lastWa = null, lastMap = 0, clsAt = 0;
    function tick() {
        var r = rt(), now = Date.now(); if (!r || !r.S || !r.S[VEST]) return; RT = r; if (!inMap(r) || joining()) { lastWa = null; return; }
        var ld = gv(r, "level_loading"), ch = gv(r, "levelchanging");
        if (r.wa !== lastWa || (ld && Number(ld.data)) || (ch && Number(ch.data))) { lastWa = r.wa; known = {}; goneV = []; BP.gb = null; BP.cells = null; BP.pend = []; BP.nei = null; mem = { helm: {}, vest: {}, outer: {}, pants: {}, bala: {} }; clsAt = now; }
        if (!hook(r)) return; if (now - lastMap > 1000) { lastMap = now; mapTextures(r); }
        if (!(ld && Number(ld.data)) && !(ch && Number(ch.data)) && now - clsAt > 300) { try { bpTick(r, now); } catch (e) { D.err = "bp: " + (e && e.stack || e); } compose(r, now); } if (!(ld && Number(ld.data)) && !(ch && Number(ch.data)) && now - clsAt > 300) ["helm", "vest", "outer", "pants", "bala"].forEach(function (w) { keep(r, w, now); });
        // the inner balaclava: made again from the global each time - its pattern too
        var GI = gv(r, "dye_inner"), ii = inner(r); if (ii && GI) { var gi = valid(GI.data) ? Number(GI.data) : 0; if (Number(ii.cc[VAR]) !== gi) ii.cc[VAR] = gi; }
        var hw = worn(r, "helm"), hb = !!hw && tix(hw) === BERET, n = 0, h = codeOf(hw), v = codeOf(worn(r, "vest")), wo = worn(r, "outer"), wp = worn(r, "pants"), wb = worn(r, "bala"), oc = codeOf(wo), pc = codeOf(wp), bc = codeOf(wb), ic = codeOf(ii);
        carry(worn(r, "helm"), h); carry(worn(r, "vest"), v); carry(wb, bc); carry(ii, ic);
        Object.keys(HELM).concat([VEST], NEWT).forEach(function (t) { r.S[t].q.forEach(function (i) { n += mark(i, codeOf(i)); }); });
        Object.keys(OUTER).concat(Object.keys(PANTS)).forEach(function (t) { (r.S[t] ? r.S[t].q : []).forEach(function (i) { var c = codeOf(i); n += mark(i, c); if (!remote(i)) carry(i, c, true); }); });
        Object.keys(WORLD).forEach(function (t) { (r.S[t] ? r.S[t].q : []).forEach(function (i) { n += mark(i, codeOf(i)); }); });
        (r.S[BALA] ? r.S[BALA].q : []).forEach(function (i) { n += mark(i, codeOf(i)); });
        n += groundBala(r, now, GI);
        (r.S[623].q || []).forEach(function (i) { n += mark(i, i.Y >= 40 && i.Y <= 46 && i.Y !== 44 && i.Y !== 45 ? h : i.Y === 7 ? bc : i.Y === 8 && hb ? h : 0); });
        var vt = worn(r, "vest"); vt = vt ? tix(vt) : 0; (r.S[626].q || []).forEach(function (i) { n += mark(i, vt && VESTS[vt][2] === i.Y ? (VESTS[vt][3] === 2 ? 0 : vestPart(v)) : 0); });
        (r.S[5].q || []).forEach(function (i) { n += mark(i, i.Y >= 40 && i.Y <= 47 ? cardCode(r, i, "Helmet", h, function (t) { return HELM[t]; }) : i.Y === 11 ? cardCode(r, i, "Helmet", bc, function (t) { return t === BALA; }) : i.Y === 10 ? cardCode(r, i, "Helmet", hb ? h : 0, function (t) { return t === BERET; }) : 0); });
        (r.S[12].q || []).forEach(function (i) { n += mark(i, VFR[i.Y] ? cardCode(r, i, "Vest", vt && VESTS[vt][1] === i.Y ? v : 0, function (t) { return VESTS[t] && VESTS[t][1] === i.Y; }) : 0); });
        (r.S[1165] ? r.S[1165].q : []).forEach(function (i) { n += mark(i, i.Y === 7 ? ic : 0); });
        // the inner balaclava's card (t6 frame 134, 12-16): its pattern is the player's ($dye_inner) - in the backpack and the equipment popup
        var gc6 = GI && valid(GI.data) ? norm(GI.data) : 0, bsh = bpLoad(r); (r.S[6] ? r.S[6].q : []).forEach(function (i) { if (i.Y === 134 || i.__dye) { var cc = i.Y === 134 && innerCard(i) ? cardCell(r, i) : null, e = cc && bsh[cc[0].uid] ? bsh[cc[0].uid][cc[1]] : null; n += mark(i, i.Y === 134 && innerCard(i) ? (e ? norm(e[2]) : gc6) : 0); } });   // (round 76: a cell's own code)
        // the garments' slot icons, list cards and portrait: a card shows the garment whose icon frame it has
        var ot = wo ? tix(wo) : 0, pt = wp ? tix(wp) : 0;
        (r.S[9] ? r.S[9].q : []).forEach(function (i) { var src = null, c = 0; if (i.cc && i.cc[0] === "Outerwear") { src = wo; c = ot && OUTER[ot][1] === i.Y ? oc : 0; } else { src = cardItem(r, i, function (t) { return OUTER[t] && OUTER[t][1] === i.Y; }); c = src ? codeOf(src) : 0; } n += uiMark(i, c, src); });
        (r.S[13] ? r.S[13].q : []).forEach(function (i) { var src = null, c = 0; if (i.cc && i.cc[0] === "Pants") { src = wp; c = pt && PANTS[pt][1] === i.Y ? pc : 0; } else { src = cardItem(r, i, function (t) { return PANTS[t] && PANTS[t][1] === i.Y; }); c = src ? codeOf(src) : 0; } n += uiMark(i, c, src); });
        (r.S[625] ? r.S[625].q : []).forEach(function (i) { n += uiMark(i, ot && OUTER[ot][2] === i.Y ? oc : 0, wo); });
        n += gbTick(r, now);
        if (n) r.X = true; D.helm = h; D.vest = v; D.outer = oc; D.pants = pc; D.bala = bc; D.inner = ic;
    }
    // (v3, patch 97zzz-dye3) the balaclava on the ground (t1082, item 134): its code in ITS v4 (rolled with the loot, carried from the t74 it
    // is made from, a dropped one's from $dye_inner). Picked up by this survivor (gone while overlapping it, no level change; 1.5 s window: a
    // heavy frame delays this 100 ms tick) -> $dye_inner,
    // unless a balaclava is worn already ($perk_neiceng1 = 134: the worn one keeps its pattern; every balaclava shares that one global)
    var GBALA = 1082, gbNear = {}, gbWa = null;
    function gcode(i) { var c = i && i.cc ? Number(i.cc[4]) : 0; return valid(c) ? norm(c) : 0; }
    function groundBala(r, now, GI) {
        var n = 0, T = r.S[GBALA], q = T ? T.q : [], me = r.S[181] && r.S[181].q[0], seen = {}, worn = Number((gv(r, "perk_neiceng1") || {}).data) === 134;
        if (gbWa !== r.wa) { gbWa = r.wa; gbNear = {}; } D.gbNear = gbNear;
        q.forEach(function (i) { var c = gcode(i); n += mark(i, c); seen[i.uid] = 1; if (me && Math.abs(i.x - me.x) < 26 && Math.abs(i.y - me.y) < 26) gbNear[i.uid] = [c, now]; });
        Object.keys(gbNear).forEach(function (u) { var w = gbNear[u]; if (seen[u]) { if (now - w[1] > 1500) delete gbNear[u]; return; } delete gbNear[u];
            if (now - w[1] < 1500 && GI && !worn) { GI.data = w[0]; D.log.push("picked balaclava " + w[0]); } });
        return n;
    }
    // (v3) gloves & boots. Not every doll HAS a hands piece (a T-shirt body draws its own arms and fists), so the gloves / boots are an
    // OVERLAY: the hands sheet's frame of the same animation and frame index, only the masked pixels, drawn right after the doll's top lower
    // piece - its hands piece if it has one, else its pants, else its body (all their frames are the same 30 x 30 boxes): over the trousers,
    // under the jacket's sleeves. This survivor's from $perk_shoutao / $perk_xie; another player's (its controller t1466: v0 the peer, v10 the
    // skin, v11 the hands piece) from that player's "gb" message (glove|boot, to everyone on a change and every 4 s). Bots / companions: none.
    var gbSent = { s: "", t: 0 }, gbMarked = [], layerKey = null, MERC_GB = gbCode(5, 5);
    function layerInsts(L) {   // a layer's instance list (its obfuscated array: the one holding instances on that layer)
        if (layerKey && Array.isArray(L[layerKey])) return L[layerKey];
        for (var k in L) { var a = L[k]; if (Array.isArray(a) && a.length && a[0] && a[0].C === L && a[0].type) { layerKey = k; return a; } } return []; }
    function layerNamed(r, n) { var u = r.wa && r.wa.ua || []; for (var i = 0; i < u.length; i++) if (u[i].name === n) return u[i]; return null; }
    function pieceAt(r, ln, x, y, ok) { var L = layerNamed(r, ln); if (!L) return null; var a = layerInsts(L); for (var i = 0; i < a.length; i++) { var o = a[i]; if (o && Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3 && (!ok || ok(o))) return o; } return null; }
    function isBody(r, o) { var f = r.S[1064]; return !!(f && f.fg && f.fg.indexOf(o.type) >= 0); }
    function anchor(r, x, y, own) { return own ? (pieceAt(r, "player_hands", x, y) || pieceAt(r, "player_pants", x, y) || pieceAt(r, "player", x, y, function (o) { return isBody(r, o); }))
        : (pieceAt(r, "S_pants", x, y) || pieceAt(r, "Survivors", x, y, function (o) { return isBody(r, o); })); }
    function gbTick(r, now) {
        var n = 0, mine = gbCode((gv(r, "perk_shoutao") || {}).data, (gv(r, "perk_xie") || {}).data), want = [];
        var me = r.S[193] && r.S[193].q.find(function (q) { return !q.__mdzRemoteVisual && !q.__mdzHurtbox; });
        if (me && mine) { var a = anchor(r, me.x, me.y, true); if (a) want.push([a, mine]); }
        var R = r.S[1466]; if (R && R.name === "t1466") R.q.forEach(function (c) { var pg = D.peerGB[String(c.cc[0])], code = pg ? gbCode(pg[0], pg[1]) : 0, sk = r.tj(Number(c.cc[10])); if (pg && sk) NEWT.forEach(function (t) { (r.S[t] ? r.S[t].q : []).forEach(function (i) { if (remote(i) && Math.abs(i.x - sk.x) < 4 && Math.abs(i.y - sk.y) < 4) i.__dyNet = t === BERET ? pg[2] : pg[3]; }); }); if (!code || !sk) return;
            var hp = r.tj(Number(c.cc[11])), a = hp && hp.visible !== false ? hp : anchor(r, sk.x, sk.y, false); if (a) want.push([a, code]); });
        // (MDZDye.mercGB = false: off - the probes' before / after)
        // (12-21, the user: "the oil rig mercenaries dont have bodies, gloves and boots are invisible on them") the mercs (MDZMerc bots t2075,
        // v23 roles 10-16, alive) wear combat gloves and combat boots: the same overlay on their pants / body piece, within view of the survivor
        var MB = D.mercGB !== false && r.S[2075]; if (MB && MB.name === "t2075") MB.q.forEach(function (b) { var role = Number(b.cc[23]); if (!(role >= 10 && role <= 16) || !(Number(b.cc[4]) > 0)) return;
            if (me && (Math.abs(b.x - me.x) > 1000 || Math.abs(b.y - me.y) > 700)) return; var a = null; try { a = r.tj(Number(b.cc[19])); } catch (e) { } if (!a || a.visible === false) a = anchor(r, b.x, b.y, false); if (a) want.push([a, MERC_GB]); });   // (merc_dress: v19 = its pants piece)
        gbMarked.forEach(function (i) { if (!want.some(function (w) { return w[0] === i; })) { if (i.__gb) n++; i.__gb = 0; } });
        want.forEach(function (w) { if (w[0].__gb !== w[1] || w[0].__gbUid !== w[0].uid) { w[0].__gb = w[1]; w[0].__gbUid = w[0].uid; n++; } });
        gbMarked = want.map(function (w) { return w[0]; });
        D.gb = mine; D.gbAnchors = want.map(function (w) { return [w[0].type.name, w[0].C && w[0].C.name, w[1]]; });
        if (online()) { var hi = worn(r, "helm"), vi = worn(r, "vest"), s = (Number((gv(r, "perk_shoutao") || {}).data) || 0) + "|" + (Number((gv(r, "perk_xie") || {}).data) || 0) + "|" + (hi && tix(hi) === BERET ? codeOf(hi) : 0) + "|" + (vi && tix(vi) !== VEST ? codeOf(vi) : 0);
            if (s !== gbSent.s || now - gbSent.t > 4000) { gbSent.s = s; gbSent.t = now; try { window.MDZNet.send("gb", s, "all"); } catch (e) { } } }
        return n;
    }
    // MDZNet "gb" (tools/gloves/net-gb-hook.cjs): glove|boot of the player who sent it
    function onGb(data, from) { var a = String(data).split("|"); D.peerGB[String(from)] = [Number(a[0]) || 0, Number(a[1]) || 0, valid(a[2]) ? Number(a[2]) : 0, valid(a[3]) ? Number(a[3]) : 0]; }
    setInterval(function () { try { if (window.MDZNet && window.MDZNet.onGb !== onGb) window.MDZNet.onGb = onGb; } catch (e) { } }, 1000);
    // a slot's icon = the worn one; a card of the list = its own item (its UID in the card's variables)
    function cardItem(r, i, ok) { if (!i.cc || (i.C && i.C.name === "achieves")) return null;
        for (var k = 1; k < i.cc.length; k++) { var u = Number(i.cc[k]); if (u > 100) { var o = r.tj(u); if (o && o.type && ok(tix(o))) return o; } } return null; }
    function innerCard(i) { return !!(i.cc && !(i.C && i.C.name === "achieves") && !remote(i)); }
    function cardCode(r, i, slot, w, ok) { if (!i.cc || (i.C && i.C.name === "achieves")) return 0; if (i.cc[0] === slot) return w; var o = cardItem(r, i, ok); return o ? codeOf(o) : 0; }
    setInterval(function () { try { tick(); } catch (e) { D.err = String(e && e.stack || e); } }, 100);
    D.set = function (what, code) { var r = rt(), K = KIND[what]; if (!r || !K || !(code === 0 || valid(code))) return false; RT = r; code = Number(code); var G = gv(r, K.glob);
        if (what === "inner") { if (UI && UI.what === "inner" && UI.cell) { bpSet(r, UI.cell[0], UI.cell[1], code); tick(); r.X = true; return true; }   // (round 76: the Dye Bucket on a backpack card colours that cell)
            if (G) G.data = code; var ii = inner(r); if (ii) ii.cc[VAR] = code; tick(); r.X = true; return true; }
        var i = worn(r, what); if (!i) return false; i.cc[VAR] = K.cloth ? store(code) : code; if (G) G.data = code; mem[what] = { uid: i.uid, t: tix(i) }; tick(); r.X = true; return true; };

    // ---- the panel ----------------------------------------------------------------------------------------------------------------------
    var UI = null;
    // (the user: "make it fit as the game's UI panels, buttons") the inventory's metal frame, its pinned paper, the menu's wooden planks and lettering
    var U = DIR, CSS = ["#mdzDye{position:fixed;inset:0;z-index:9400;display:flex;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none;background:rgba(0,0,0,.38);color:#cfc5b1;font-family:'Open Sans',Arial,sans-serif}",
        "#mdzDye *{box-sizing:border-box}#mdzDye .p{position:relative;width:min(600px,97vw);max-height:97vh;border:22px solid transparent;border-image:url(" + U + "ui_panel.png) 22 fill / 22px / 0 stretch;image-rendering:pixelated;display:flex;flex-direction:column;gap:8px;filter:drop-shadow(0 8px 14px rgba(0,0,0,.6))}",
        "#mdzDye .h{display:flex;align-items:center;gap:8px;margin:-6px 0 0;padding-bottom:5px;border-bottom:1px solid #54402f;box-shadow:0 1px 0 #14100d;font:20px 'Times New Roman',Georgia,serif;color:#d9cfba;text-shadow:1px 1px 0 #000,0 0 3px #000}#mdzDye .h span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
        "#mdzDye .x{flex:0 0 auto;width:30px;height:30px;margin:-2px -2px -2px 0;border:0;cursor:pointer;background:url(" + U + "ui_paper.png) 0 0/100% 100%;image-rendering:pixelated;position:relative}#mdzDye .x:before,#mdzDye .x:after{content:'';position:absolute;left:7px;right:7px;top:14px;height:3px;background:#1a1613;transform:rotate(45deg)}#mdzDye .x:after{transform:rotate(-45deg)}#mdzDye .x:active{filter:brightness(.75)}",
        "#mdzDye .b{display:flex;gap:12px;min-height:0}#mdzDye .v{flex:0 0 138px;align-self:stretch;min-height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;background:url(" + U + "ui_paper.png) 0 0/100% 100%;image-rendering:pixelated;padding:8px 8px 10px;color:#221c16}",
        "#mdzDye .v canvas{image-rendering:pixelated;width:117px;height:117px}#mdzDye .n{width:100%;font-size:12px;line-height:14px;font-weight:bold;text-align:center;overflow-wrap:anywhere}",
        "#mdzDye .r{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}#mdzDye .c{font-size:11px;line-height:13px;font-weight:bold;color:#a59a86;text-shadow:1px 1px 0 #000}#mdzDye .g{display:grid;grid-template-columns:repeat(12,1fr);gap:4px}#mdzDye .g.k{grid-template-columns:repeat(9,1fr)}",
        "#mdzDye .s{height:28px;min-width:0;padding:0;cursor:pointer;border:2px solid #0c0a09;border-radius:0;background-size:100% 100%;image-rendering:pixelated;box-shadow:0 0 0 1px #5b4a3a,inset 1px 1px 0 rgba(255,255,255,.22),inset -1px -1px 0 rgba(0,0,0,.35)}#mdzDye .s.on{box-shadow:0 0 0 2px #62d61c,inset 1px 1px 0 rgba(255,255,255,.22)}#mdzDye .s:active{filter:brightness(.8)}",
        "#mdzDye .l{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:bold;color:#cfc5b1;text-shadow:1px 1px 0 #000}#mdzDye .l span{flex:0 0 74px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#mdzDye .t{position:relative;flex:1;height:26px;cursor:pointer}",
        "#mdzDye .t u{position:absolute;left:0;right:0;top:8px;height:10px;border:2px solid #0c0a09;box-shadow:0 0 0 1px #5b4a3a;background:var(--k)}#mdzDye .t i{position:absolute;top:1px;width:13px;height:24px;margin-left:-6px;background:url(" + U + "ui_knob.png) 0 0/100% 100%;image-rendering:pixelated;pointer-events:none}",
        "#mdzDye .tb{display:flex;gap:8px}#mdzDye .tk{flex:1;min-width:0;height:28px;border:0;cursor:pointer;font:16px 'Times New Roman',Georgia,serif;color:#b9ae98;text-shadow:1px 1px 0 #000,0 0 3px #000;background:url(" + U + "ui_wood.png) 0 0/100% 100%;image-rendering:pixelated;filter:brightness(.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#mdzDye .tk.on{filter:none;color:#f1ead9}",
        "#mdzDye .f{display:flex;gap:10px;justify-content:flex-end;margin-top:auto}#mdzDye button.k{font:17px 'Times New Roman',Georgia,serif;color:#f1ead9;text-shadow:1px 1px 0 #000,0 0 3px #000;background:url(" + U + "ui_wood.png) 0 0/100% 100%;image-rendering:pixelated;border:0;padding:3px 22px 5px;min-width:112px;height:34px;cursor:pointer;white-space:nowrap}#mdzDye button.k:active{background-image:url(" + U + "ui_wood_down.png)}",
        "@media(max-height:400px){#mdzDye .p{border-width:15px;border-image-width:15px;gap:4px;width:min(620px,98vw)}#mdzDye .h{font-size:16px;padding-bottom:2px;margin-top:-4px}#mdzDye .x{width:24px;height:24px}#mdzDye .x:before,#mdzDye .x:after{left:5px;right:5px;top:11px}#mdzDye .v{flex-basis:116px;min-height:120px;padding:5px}#mdzDye .v canvas{width:94px;height:94px}#mdzDye .r{gap:2px}#mdzDye .s{height:24px}#mdzDye .t{height:22px}#mdzDye .t u{top:6px}#mdzDye .t i{top:0;height:22px}#mdzDye button.k{height:29px;font-size:15px}}"].join("");
    function el(t, c, p) { var e = document.createElement(t); if (c) e.className = c; if (p) p.appendChild(e); return e; }
    function swatch(code, n, m) { var c = document.createElement("canvas"); c.width = n; c.height = m; var g = c.getContext("2d"), d = g.createImageData(n, m); for (var y = 0; y < m; y++) for (var x = 0; x < n; x++) { var h = hslOf(code, x, y, 18), q = toRgb(h[0], h[1], h[2]), i = (y * n + x) * 4; d.data[i] = q[0]; d.data[i + 1] = q[1]; d.data[i + 2] = q[2]; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c.toDataURL(); }
    function nameOf(code) { var b = baseOf(code), s = styleOf(code), n = b === 0 ? tr(s ? "Black" : "As found") : SOLID[b] ? tr(SOLID[b][0]) : CAMO[b] ? tr(CAMO[b][0]) : PAT[b] ? tr(PAT[b][0]) : tr("Own colour");
        return s ? n + " · " + tr(STYLES[s]) : n; }
    function picture() { if (!UI) return; var s = sheet(UI.file), b = UI.box, all = UI.two ? duo(UI.parts[0], UI.parts[1]) : UI.code, c = all ? canvasOf(s, all) : ready(s) ? s.im : null; if (!c) { setTimeout(picture, 120); return; }
        var g = UI.cv.getContext("2d"); g.clearRect(0, 0, UI.cv.width, UI.cv.height); g.drawImage(c, b[0], b[1], b[2], b[3], Math.round((UI.cv.width - b[2]) / 2), Math.round((UI.cv.height - b[3]) / 2), b[2], b[3]); }
    // a style button: the balaclava's portrait in that style (its own black)
    function stylePic(btn, st) { var s = sheet(PIC[BALA][0]), c = canvasOf(s, st * STYLE), b = PIC[BALA]; if (!c) { setTimeout(function () { stylePic(btn, st); }, 150); return; }
        var k = document.createElement("canvas"); k.width = 26; k.height = 22; var g = k.getContext("2d"); g.fillStyle = "#8b7d66"; g.fillRect(0, 0, 26, 22); g.imageSmoothingEnabled = false; g.drawImage(c, b[1] + 6, b[2] + 4, 26, 22, 0, 0, 26, 22); btn.style.backgroundImage = "url(" + k.toDataURL() + ")"; }
    function refresh() { UI.name.textContent = nameOf(UI.code); (UI.tabs || []).forEach(function (q, k) { q.classList.toggle("on", k === UI.part); }); var bc = baseOf(UI.code), sc = styleOf(UI.code); UI.sw.forEach(function (b) { b.classList.toggle("on", b.__st !== undefined ? b.__st === sc : b.__c === bc && (bc !== 0 || !sc)); }); var p = UI.hsl;
        UI.tr[0].style.cssText = "--k:" + "linear-gradient(90deg,#c33,#cc3,#3c3,#3cc,#33c,#c3c,#c33)"; UI.tr[1].style.cssText = "--k:" + "linear-gradient(90deg,hsl(" + p[0] + ",0%," + p[2] + "%),hsl(" + p[0] + ",100%," + p[2] + "%))"; UI.tr[2].style.cssText = "--k:" + "linear-gradient(90deg,#000,hsl(" + p[0] + "," + p[1] + "%,50%),#fff)";
        UI.tr.forEach(function (t, k) { t.lastChild.style.left = p[k] / (k ? 99 : 359) * 100 + "%"; }); picture(); }
    // (the balaclava: a colour keeps the style chosen, a style keeps the colour)
    function choose(code) { if (UI.two) { UI.parts[UI.part] = code; UI.code = code; if (code) UI.hsl = parts(code); D.set(UI.what, duo(UI.parts[0], UI.parts[1])); refresh(); return; } if (code && UI.styled) code = styleOf(UI.code) * STYLE + baseOf(code); UI.code = code; if (code) UI.hsl = parts(code); D.set(UI.what, code); refresh(); }
    function chooseStyle(st) { var c = st * STYLE + baseOf(UI.code); UI.code = c; D.set(UI.what, c); refresh(); }
    D.close = function () { if (UI) { UI.root.remove(); UI = null; D.open = null; window.removeEventListener("keydown", key, true); } };
    function key(e) { if (e.keyCode === 27 || e.keyCode === 13) D.close(); e.stopImmediatePropagation(); if (e.keyCode !== 122) e.preventDefault(); }
    D.show = function (what) {
        var r = rt(); if (!r || !KIND[what]) return false; RT = r; var i = worn(r, what); if (!i && what !== "inner") return false; D.close();
        if (!document.getElementById("mdzDyeCss")) { var st = el("style", null, document.head); st.id = "mdzDyeCss"; st.textContent = CSS; }
        var wt = i ? tix(i) : BALA, styled = what === "bala" || what === "inner", two = what === "vest" && VESTS[wt][3] === 3, title = what === "helm" ? (wt === BERET ? tr("Beret") : "Ops-Core FAST MT") : what === "vest" ? tr(VESTS[wt][0]) : styled ? tr("Balaclava") : tr((OUTER[wt] || PANTS[wt])[0]);
        var root = el("div"); root.id = "mdzDye"; var p = el("div", "p", root), h = el("div", "h", p); el("span", null, h).textContent = title; var xb = el("button", "x", h); xb.title = tr("Done"); xb.addEventListener("click", function () { D.close(); });
        root.addEventListener("click", function (e) { if (e.target === root) D.close(); });
        var b = el("div", "b", p), v = el("div", "v", b), cv = el("canvas", null, v); cv.width = cv.height = 42; var nm = el("div", "n", v), R = el("div", "r", b), sw = [];
        // (the balaclava) its three styles and the knitted patterns of the user's picture, one row
        if (styled) { el("div", "c", R).textContent = tr("Style"); var g0 = el("div", "g k", R);
            [0, 1, 2].forEach(function (k) { var s = el("button", "s", g0); s.__st = k; s.title = tr(STYLES[k]); stylePic(s, k); s.addEventListener("click", function () { chooseStyle(k); }); sw.push(s); }); el("i", null, g0).style.cssText = "display:block";
            Object.keys(PAT).map(Number).forEach(function (c) { var s = el("button", "s", g0); s.__c = c; s.title = tr(PAT[c][0]); s.style.backgroundImage = "url(" + swatch(c, 24, 14) + ")"; s.addEventListener("click", function () { choose(c); }); sw.push(s); }); }
        // (v4) the suits with a vest: which of the two is being coloured
        var tabs = []; if (two) { var tb = el("div", "tb", R); ["Vest", "Suit"].forEach(function (n, k) { var q = el("button", "tk", tb); q.textContent = tr(n); q.addEventListener("click", function () { UI.part = k; UI.code = UI.parts[k]; UI.hsl = parts(UI.code); refresh(); }); tabs.push(q); }); }
        el("div", "c", R).textContent = tr("Colours"); var g1 = el("div", "g", R); el("div", "c", R).textContent = tr("Camouflage"); var g2 = el("div", "g k", R);
        Object.keys(SOLID).concat(Object.keys(CAMO)).map(Number).filter(function (c) { return GHILLIE[wt] ? GH_OK.indexOf(c) >= 0 : c < 36 || c > 40; }).forEach(function (c) { var s = el("button", "s", CAMO[c] ? g2 : g1); s.__c = c; s.title = nameOf(c); s.style.backgroundImage = "url(" + (CAMO[c] ? swatch(c, 24, 14) : swatch(c, 14, 14)) + ")"; s.addEventListener("click", function () { choose(c); }); sw.push(s); });
        var T = ["Hue", "Saturation", "Lightness"].map(function (n, k) { var l = el("div", "l", R); el("span", null, l).textContent = tr(n); var t = el("div", "t", l); el("u", null, t); el("i", null, t);
            var go = function (e) { var q = t.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - q.left) / q.width)); UI.hsl[k] = Math.round(f * (k ? 99 : 359)); if (!UI.code && k !== 1 && UI.hsl[1] < 5) UI.hsl[1] = 35; UI.code = custom(UI.hsl[0], UI.hsl[1], UI.hsl[2]); if (UI.two) UI.parts[UI.part] = UI.code; UI.code += (UI.styled ? styleOf(UI.code) * STYLE : 0); refresh(); clearTimeout(UI.late); UI.late = setTimeout(function () { if (UI) D.set(UI.what, UI.two ? duo(UI.parts[0], UI.parts[1]) : UI.code); }, 60); };
            t.addEventListener("pointerdown", function (e) { t.setPointerCapture(e.pointerId); t.__d = 1; go(e); }); t.addEventListener("pointermove", function (e) { if (t.__d) go(e); }); ["pointerup", "pointercancel"].forEach(function (n) { t.addEventListener(n, function () { t.__d = 0; }); }); return t; });
        var f = el("div", "f", p), rs = el("button", "k", f), dn = el("button", "k", f); rs.textContent = tr("Remove dye"); dn.textContent = tr("Done"); rs.className = dn.className = "k"; rs.addEventListener("click", function () { choose(0); }); dn.addEventListener("click", function () { D.close(); });
        ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "touchstart", "touchend", "touchmove", "wheel", "contextmenu"].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true }); });
        var F = what === "helm" ? Math.max(40, Math.min(47, Number((r.S[181].q[0].cc || [])[7]) || 40)) - 40 : 0, HB = [[126, 0], [0, 42], [42, 42], [84, 42], [126, 42], [0, 84], [42, 84], [84, 84]][F];
        var GI = gv(r, "dye_inner"), vp = what === "vest" ? VESTS[wt] : null, c0 = what === "inner" ? (GI && valid(GI.data) ? Number(GI.data) : 0) : codeOf(i), pk = PIC[wt];
        // (round 76) the Dye Bucket dropped on a balaclava's BACKPACK card (the sub-menu row t292 v1 = that card, seen by bpTick): that cell
        var cell = null; if (what === "inner" && BP.card && Date.now() - BP.cardAt < 8000) { var cd = r.tj(BP.card), cw = cd && cd.Y === BID ? cardCell(r, cd) : null; if (cw) { cell = [cw[0].uid, cw[1]]; var ce = D.bpCode(cell[0], cell[1]); if (ce !== null) c0 = ce; } } BP.card = 0;
        if (wt === BERET) pk = ["gui_item_helmet-sheet0.png", 33, 97, 30, 30]; else if (what === "helm") pk = ["gui_r70_icons-sheet0.png", HB[0], HB[1], 42, 42]; else if (vp) pk = vp.slice(4);
        var file = pk[0], box = pk.slice(1), pt = two ? [vestPart(c0), suitPart(c0)] : null; if (two) c0 = pt[0];
        UI = { root: root, what: what, cv: cv, name: nm, sw: sw, tr: T, code: c0, hsl: parts(c0), file: file, box: box, styled: styled, two: two, part: 0, parts: pt, tabs: tabs, cell: cell }; document.body.appendChild(root); D.open = what;
        window.addEventListener("keydown", key, true); refresh(); return true; };
    D.ui = function () { return UI; };
})();
