// ============================================================
// MDZ LIGHTING v3.1 - time-of-day colour grade, directional shadows, light
// shafts, drifting fog, vignette and grain for MiniDayZ+ 2.3.3 (Construct 2,
// obfuscated runtime).
//
// How it hooks in: the layout draws its layers in order into one render
// target, and this wraps the layer draw to add passes in between:
//   wet      after ground_enviroment in rain: soaked ground and puddles.
//   water    after the Water layer: the water tilemap's tiles as a mask,
//            the frame rippled there with sun/moon glints, and kept blue
//            under the warm grades.
//   shadows  before the first layer above Buildings_base_top (ground, items
//            and building floors are down; people, zombies, trees are not).
//            Every caster's silhouette is drawn into its own texture, leaning
//            away from the sun, then laid over the ground once - so shadows
//            that overlap do not get darker. Rocks, stumps and bushes painted
//            into the ground tilemap cast them too.
//   grade    before the first layer above the game's own lighting layers
//            (night / Color_effect / Sunset_Dawn): the frame so far, native
//            night darkness included, is copied and drawn back through the
//            grade shader. Everything above that (the HUD) lands on top
//            untouched.
// Our shaders live in the game's own program list, so they go through the
// engine's batcher like any built-in effect.
//
// Everything is local rendering: nothing is sent over the network, and each
// player's copy reads its own in-game clock.
//
// API: window.MDZLighting.set({...}) / .get() / .enable(bool)
//      .previewHour(h | null) / .reset() / .status()
// ============================================================
(function () {
    'use strict';
    if (window.MDZLighting) return;
    // A hidden dedicated server simulates the world; it has no player's image to render - nothing else of this file runs there.
    // (round 50, a server owner: "a single CPU core is running at full load ... abnormal tick rate") only a frame limit: with the
    // drawing off the world ticked as fast as the page's frames come (60 a second), all of it game logic on the one JavaScript thread.
    // Held to the server's tick rate (&fps=, server.json "tickRate", 10-60, 30 by default). A frame that comes too soon is passed on
    // to the next; every callback of an allowed frame runs in it. (Round 50's first try put this below, after this return: it never ran.)
    if (/[?&]dedicated=1(?:&|$)/.test(location.search) && /[?&]render=0(?:&|$)/.test(location.search)) {
        const m = /[?&]fps=(\d+)/.exec(location.search), cap = Math.max(10, Math.min(60, m ? Number(m[1]) : 30));
        window.MDZ_DED_TICKS = cap;
        if (cap < 60 && typeof window.requestAnimationFrame === 'function') {
            const raw = window.requestAnimationFrame.bind(window), rawCancel = (window.cancelAnimationFrame || function () {}).bind(window);
            // (on a fixed grid of 1000/cap ms: a frame a little early still counts - jitter would otherwise skip one more, 30 -> ~20)
            const ids = new Map(), step = 1000 / cap; let next = 1, due = -1e9, allowed = -1;
            window.requestAnimationFrame = function (cb) {
                const id = next++;
                const run = t => {
                    if (t !== allowed) { if (t < due - 3) { ids.set(id, raw(run)); return; } due = t - due > step ? t + step : due + step; allowed = t; }
                    ids.delete(id); cb(t);
                };
                ids.set(id, raw(run)); return id;
            };
            window.cancelAnimationFrame = function (id) { if (ids.has(id)) { rawCancel(ids.get(id)); ids.delete(id); } else rawCancel(id); };
        }
        return;
    }
    // index.html?nomods=1 is the stock game for the test harness.
    // (window.MDZ_LIGHTING_FORCE lets a test load it into such a page anyway)
    try { if (/[?&]nomods=1(&|$)/.test(location.search) && !window.MDZ_LIGHTING_FORCE) return; } catch (e) {}

    const VERSION = '3.3';
    const CFG_KEY = 'mdz_lighting_cfg';
    const isMobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent || '');
    const DEFAULTS = {
        enabled: false,
        strength: 1.0,   // 0..1, how much of the grade is mixed in
        shadows: 1.0,    // multipliers on the time-of-day values (0 = off)
        fog: 1.0,
        rays: 1.0,
        raysMode: 'objects', // 'objects': shafts blocked by trees and buildings, through the gaps; 'static': the original bands
        showFps: false,  // frames per second in the top right corner
        grain: 1.0,
        vignette: 1.0,
        light: 1.0,      // pool of light around the player at night
        wind: 1.0,       // plants swaying (0 = still)
        lamps: 1.0,      // fires, flares and muzzle flashes lighting the night
        puddles: 1.0,    // wet ground and puddles in rain
        water: 1.0,      // ripples and glints on the water (0 = the game's own)
        fireflies: 1.0,  // fireflies at dusk and night by trees, bushes and water
        flySize: 0.7,    // firefly size
        glow: 1.0,       // glow on lit-up things: bunker lights, hazmat visors, radioactive goo
        snowfall: 1.0,   // falling snow and blizzard streaks on the snow island
        footprints: true, // tracks in the snow
        frost: 1.0,      // breath and frost at the screen edges when the body is cold
        snowCover: true, // snow lying on top of trees, cars and roofs on the snow island
        leaves: 1.0,     // leaves now and then falling from the trees
        flyPixel: true,  // fireflies drawn as pixel art on the game's pixel grid
        cleanShadows: true, // dynamic shadows replace the ones painted into the sprites (and the game's drawn building shadows)
        fogMode: 'both', // 'both' (under objects + over them), 'ground' (object-aware only), 'top' (classic, over everything)
        shine: 1.0,      // sheen and glints on cars and roofs
        ao: 1.0,         // contact shadows: a soft dark rim where cars, walls and buildings meet the ground
        aberration: 1.0, // colour split on a hit and at low blood
        nvg: 1.0,        // night-vision look while wearing NVG: green phosphor, scanlines, tube edge (0 = the game's own)
        menuSaver: true, // 30 fps while a menu covers the game (pause, inventory, perks, map)
        lightning: true, // flashes in heavy rain
        vision: 0,       // line of sight: walls and shut doors block the view; how dark the ground is where you can't see (0 = off)
        visionRange: 1.0, // how far you see (x 380 world px)
        visionHide: true, // zombies, animals, people and loot out of sight are hidden
        aimScript: false, // (round 33) the PC aim drawn by this file (round 32's look) instead of the game's own sprites
        visionBushes: false, // (round 28) line of sight hides the bushes / tall grass too (off: they are always drawn)
        quality: isMobile ? 1 : 2, // 0 low, 1 medium, 2 high (fog detail, soft shadows)
        autoQuality: true, // step the quality down while the game runs slow
        tileShadows: true, // rocks, stumps and bushes painted in the ground tilemap cast shadows too
        fpsCap: isMobile ? 60 : 0, // frame limit (0 = none); phones with 90/120 Hz screens otherwise draw everything twice as often
        weather: true,   // rain thickens fog, kills the sun shafts, softens shadows
        // (round 56, the user: "do your top 5, gore on by default") effects - every one local to this screen:
        ripples: 1.0,    // rain rings in the puddles (needs Puddles above 0)
        impacts: 1.0,    // bullet impacts: dust, chips and sparks where rounds hit walls and obstacles
        gore: 1.0,       // blood spray on hits, headshot bursts, heads bursting on a headshot kill, blood pools (0 = off)
        blasts: 1.0,     // explosions: the shock ring bending the picture, debris, smoke, the flash
        flashShadows: true, // the flashlight throws shadows (zombies, people, trees, objects in its beam) at night
        // (round 57, the user: "do all of them") more effects - local to this screen as well:
        reflections: 1.0, // fires, lamps, headlights and muzzle flashes mirrored in the puddles at night
        drips: 1.0,      // drops falling from roof edges in the rain and a while after it
        wakes: 1.0,      // rings in the water behind people, infected and boats moving through it
        lightningShadows: true, // a lightning flash throws everything's shadow for a moment
        heat: 1.0,       // heat haze over fires, burning cars and hot gun barrels
        smoke: 1.0,      // muzzle smoke, smoke rising from fires, plumes from burning cars
        sky: 1.0,        // the Blood Moon's red light, northern lights on the snow island, cloud shadows drifting by day
        trample: 1.0,    // grass and bushes pushed aside by whoever walks through, trees shaking near explosions
        birds: 1.0,      // crows taking off from the trees at gunfire and explosions
        screenFx: 1.0,   // blood on the screen edge a hit came from, radiation shimmer and static
        menuBlur: true,  // the game blurred behind the pause menu, inventory and the like
        // (round 58) trees and bushes - with the lighting look on or off:
        treeFade: true,  // a tree hiding your survivor turns see-through (still a little visible)
        bushFade: false, // the bush / tall grass you stand in turns see-through (off: it covers you)
        grass: 0,        // (round 60) procedural grass on open ground: 0 off, 1 low, 2 medium, 3 lush (shader on or off) - (round 61e) OFF by default: beta / experimental
        hour: null       // preview: a fixed hour instead of the game clock
    };
    // Round 6: the player's requested custom Performance defaults. Saved custom settings are preserved.
    Object.assign(DEFAULTS, {"strength":1,"shadows":0.8,"fog":0.6,"rays":0.6,"grain":0,"vignette":0.8,"light":1,"wind":0,"lamps":1,"puddles":0,"water":0.6,"fireflies":0.5,"glow":0.6,"snowfall":0.5,"snowCover":false,"leaves":0.4,"shine":0,"ao":0,"quality":0,"vision":0.2,"visionRange":1.5});
    // A page can change the defaults before this loads (the Shader Graphics
    // menu starts with the whole thing switched off):
    //   window.MDZ_LIGHTING_DEFAULTS = { enabled: false }
    try {
        const o = window.MDZ_LIGHTING_DEFAULTS;
        if (o && typeof o === 'object') for (const k of Object.keys(DEFAULTS)) if (Object.prototype.hasOwnProperty.call(o, k) && k !== 'hour') DEFAULTS[k] = o[k];
    } catch (e) {}
    const cfg = Object.assign({}, DEFAULTS);
    try { Object.assign(cfg, JSON.parse(localStorage.getItem(CFG_KEY)) || {}); } catch (e) {}
    // (round 61e) grass off once for settings saved while it was on by default (beta / experimental now: the player turns it on)
    try { if (!localStorage.getItem(CFG_KEY + '.grass61e')) { cfg.grass = 0; localStorage.setItem(CFG_KEY + '.grass61e', '1'); try { const o = JSON.parse(localStorage.getItem(CFG_KEY)); if (o && typeof o === 'object') { o.grass = 0; localStorage.setItem(CFG_KEY, JSON.stringify(o)); } } catch (e) {} } } catch (e) {}
    // (a preview hour is never saved: next session follows the game clock again)
    // Server visibility never overwrites the player's offline preferences.
    const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(Object.assign({}, cfg, MPV.personal || {}, { hour: null }))); } catch (e) {} };
    cfg.hour = null;
    const MPV = { policy: null, personal: null, stamp: '' };
    const VIS_LOCK_KEYS = ['vision','visionRange','visionHide'];
    function syncMultiplayerVision() {
        let p=null;try { const n=lightNet();p=n&&typeof n.visibilityPolicy==='function'?n.visibilityPolicy():null; }catch(e){}
        if(p&&p.locked){
            if(!MPV.personal){MPV.personal={};for(const k of VIS_LOCK_KEYS)MPV.personal[k]=cfg[k];}
            const stamp=p.darkness+'|'+p.range;
            MPV.policy=p;cfg.vision=p.darkness;cfg.visionRange=p.range;cfg.visionHide=true;
            if(MPV.stamp!==stamp){MPV.stamp=stamp;V.at=0;V.error='';}
        }else if(MPV.personal){Object.assign(cfg,MPV.personal);MPV.personal=null;MPV.policy=null;MPV.stamp='';V.at=0;}
    }
    // firefly size default went 1.5 -> 0.7: move a saved old default once
    if (!cfg.flySizeV2) { if (cfg.flySize === 1.5) cfg.flySize = 0.7; cfg.flySizeV2 = true; }
    // Frame limit. Wraps requestAnimationFrame: a frame that comes too soon
    // after the last one that ran is passed on to the next. Every callback of
    // an allowed frame runs in that frame, so other scripts' loops stay in step.
    // The frame limit right now: the chosen one, or 30 while a menu covers
    // the game (battery saver). MENU is kept up to date by the layout hook.
    const MENU = { open: false, at: 0 };
    const frameCap = () => {
        const c = +cfg.fpsCap || 0;
        return cfg.menuSaver !== false && MENU.open && (!c || c > 30) ? 30 : c;
    };
    // round 15 (anti-cheat): MDZNet's plugin, fetched once it exists
    let NET_ = null;
    function lightNet() { if (!NET_ && typeof window.MDZNet === 'object' && window.MDZNet && window.MDZNet.inst) NET_ = window.MDZNet; return NET_ ? NET_.inst : null; }
    const FPS = { raw: null, lastRan: -1e9, frameAllowed: -1, ids: new Map(), next: 1, early: typeof window.cr_getC2Runtime !== 'function' };
    if (typeof window.requestAnimationFrame === 'function') {
        FPS.raw = window.requestAnimationFrame.bind(window);
        const rawCancel = (window.cancelAnimationFrame || function () {}).bind(window);
        window.requestAnimationFrame = function (cb) {
            const id = FPS.next++;
            const run = t => {
                const cap = frameCap();
                if (cap > 0 && t !== FPS.frameAllowed) {
                    if (t - FPS.lastRan < 1000 / cap - 2) { FPS.ids.set(id, FPS.raw(run)); return; }
                    FPS.lastRan = t; FPS.frameAllowed = t;
                }
                FPS.ids.delete(id);
                cb(t);
            };
            FPS.ids.set(id, FPS.raw(run));
            return id;
        };
        window.cancelAnimationFrame = function (id) {
            if (FPS.ids.has(id)) { rawCancel(FPS.ids.get(id)); FPS.ids.delete(id); } else rawCancel(id);
        };
    }
    // One-tap looks. Anything not named keeps its value.
    const PRESETS = {
        extreme: { leaves: 1.5, snowfall: 1.5, frost: 1.2, glow: 1.5, strength: 1, shadows: 1.4, fog: 1.3, rays: 1.5, grain: 1, vignette: 1.2, light: 1.2, wind: 1.6, lamps: 1.3, puddles: 1.3, water: 1.5, fireflies: 1.6, shine: 1.6, ao: 1.3, quality: 2 },
        cinematic: { strength: 1, shadows: 1.2, fog: 1.2, rays: 1.3, grain: 1, vignette: 1.1, light: 1, wind: 1.2, lamps: 1.1, puddles: 1, water: 1.2, fireflies: 1.2, shine: 1.2, ao: 1.15, quality: 2 },
        balanced: { strength: 1, shadows: 1, fog: 1, rays: 1, grain: 1, vignette: 1, light: 1, wind: 1, lamps: 1, puddles: 1, water: 1, fireflies: 1, shine: 1, ao: 1, quality: isMobile ? 1 : 2 },
        subtle: { strength: 0.6, shadows: 0.7, fog: 0.5, rays: 0.5, grain: 0.4, vignette: 0.6, light: 0.8, wind: 0.7, lamps: 0.8, puddles: 0.7, water: 0.7, fireflies: 0.6, shine: 0.6, ao: 0.7 },
        performance: { leaves: 0.4, snowfall: 0.5, snowCover: false, glow: 0.6, strength: 1, shadows: 0.8, fog: 0.6, rays: 0.6, grain: 0, vignette: 0.8, light: 1, wind: 0, lamps: 1, puddles: 0, water: 0.6, fireflies: 0, shine: 0, ao: 0, quality: 0 }
    };

    PRESETS.performanceCustom=Object.assign({},PRESETS.performance,{"strength":1,"shadows":0.8,"fog":0.6,"rays":0.6,"grain":0,"vignette":0.8,"light":1,"wind":0,"lamps":1,"puddles":0,"water":0.6,"fireflies":0.5,"glow":0.6,"snowfall":0.5,"snowCover":false,"leaves":0.4,"shine":0,"ao":0,"quality":0,"vision":0.2,"visionRange":1.5});
    // ---------------------------------------------------------------
    // Time-of-day look. Each key is an hour; values blend between keys.
    //   tint     colour multiplied into the image
    //   lift     colour added into the dark parts (negative darkens them)
    //   exp/sat/con  exposure, saturation, contrast
    //   rays / rayCol   light shaft strength and colour
    //   fog / fogCol    fog density and colour
    //   vig / grain     vignette and film grain
    //   pool     light around the player (the game's own night stays as is)
    //   shLen    shadow length, in heights of the object casting it
    //   shAlpha / shCol  shadow strength and colour
    // ---------------------------------------------------------------
    const K = (h, o) => Object.assign({ h }, o);
    const NIGHT = { tint: [0.72, 0.88, 1.30], lift: [0.015, 0.04, 0.09], exp: 1.08, sat: 0.55, con: 1.12, rays: 0.22, rayCol: [0.55, 0.70, 1.00], fog: 0.22, fogCol: [0.16, 0.22, 0.34], vig: 0.55, grain: 0.05, pool: 0.35, shLen: 0.9, shAlpha: 0.30, shCol: [0.02, 0.03, 0.07] };
    const KEYS = [
        K(0, NIGHT),
        K(4, NIGHT),
        K(5.5, { tint: [0.96, 0.86, 0.95], lift: [0.03, 0.03, 0.06], exp: 1.05, sat: 0.80, con: 1.05, rays: 0.20, rayCol: [1.00, 0.78, 0.70], fog: 0.55, fogCol: [0.66, 0.68, 0.78], vig: 0.45, grain: 0.035, pool: 0.15, shLen: 1.9, shAlpha: 0.22, shCol: [0.07, 0.05, 0.10] }),
        K(7.5, { tint: [1.08, 1.00, 0.90], lift: [0.02, 0.015, 0.0], exp: 1.02, sat: 0.98, con: 1.06, rays: 0.38, rayCol: [1.00, 0.90, 0.70], fog: 0.30, fogCol: [0.86, 0.85, 0.80], vig: 0.35, grain: 0.025, pool: 0, shLen: 1.25, shAlpha: 0.40, shCol: [0.10, 0.07, 0.05] }),
        K(11, { tint: [1.04, 1.02, 0.96], lift: [0, 0, 0], exp: 1.0, sat: 1.08, con: 1.06, rays: 0.16, rayCol: [1.00, 0.96, 0.84], fog: 0.0, fogCol: [0.90, 0.90, 0.88], vig: 0.28, grain: 0.018, pool: 0, shLen: 0.45, shAlpha: 0.36, shCol: [0.06, 0.06, 0.07] }),
        K(15.5, { tint: [1.06, 1.01, 0.92], lift: [0.01, 0.005, 0], exp: 1.0, sat: 1.08, con: 1.08, rays: 0.22, rayCol: [1.00, 0.92, 0.75], fog: 0.0, fogCol: [0.90, 0.86, 0.80], vig: 0.30, grain: 0.02, pool: 0, shLen: 0.75, shAlpha: 0.40, shCol: [0.08, 0.06, 0.05] }),
        K(17.5, { tint: [1.12, 0.99, 0.82], lift: [0.01, -0.005, -0.02], exp: 1.0, sat: 1.06, con: 1.12, rays: 0.50, rayCol: [1.00, 0.80, 0.50], fog: 0.08, fogCol: [0.96, 0.84, 0.66], vig: 0.36, grain: 0.025, pool: 0, shLen: 1.35, shAlpha: 0.45, shCol: [0.12, 0.06, 0.02] }),
        K(19.3, { tint: [1.18, 0.96, 0.74], lift: [0.0, -0.02, -0.045], exp: 1.0, sat: 1.0, con: 1.2, rays: 0.75, rayCol: [1.00, 0.74, 0.40], fog: 0.12, fogCol: [0.95, 0.78, 0.56], vig: 0.42, grain: 0.03, pool: 0.05, shLen: 2.1, shAlpha: 0.50, shCol: [0.13, 0.06, 0.02] }),
        K(20.7, { tint: [0.86, 0.80, 1.05], lift: [0.03, 0.03, 0.08], exp: 1.06, sat: 0.80, con: 1.08, rays: 0.16, rayCol: [0.62, 0.70, 1.00], fog: 0.20, fogCol: [0.34, 0.38, 0.54], vig: 0.48, grain: 0.04, pool: 0.25, shLen: 1.1, shAlpha: 0.28, shCol: [0.03, 0.03, 0.08] }),
        K(22, NIGHT)
    ];
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
    const mixKey = (a, b, t) => {
        const o = {};
        for (const k in a) if (k !== 'h') o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t);
        return o;
    };
    function lookAt(hour) {
        hour = ((hour % 24) + 24) % 24;
        for (let i = 0; i < KEYS.length; i++) {
            const a = KEYS[i], b = KEYS[(i + 1) % KEYS.length];
            const bh = b.h <= a.h ? b.h + 24 : b.h;
            let h = hour; if (h < a.h) h += 24;
            if (h >= a.h && h <= bh) return mixKey(a, b, smooth((h - a.h) / (bh - a.h)));
        }
        return mixKey(KEYS[0], KEYS[0], 0);
    }
    // Direction the light travels, in world/screen axes (y down) - shadows
    // fall the same way. Morning sun from the upper right, noon from above,
    // evening from the upper left; the moon from the upper left. Sun and moon
    // blend across dawn and dusk so shadows swing instead of snapping.
    const MOON = [0.8, 1.0];
    function lightDir(hour) {
        hour = ((hour % 24) + 24) % 24;
        const t = clamp01((hour - 5.5) / 14);
        const sun = [-Math.cos(t * Math.PI), 0.55 + 0.45 * Math.sin(t * Math.PI)];
        const w = hour < 12 ? smooth((hour - 4.5) / 1.5) : 1 - smooth((hour - 20) / 1.5);
        const x = lerp(MOON[0], sun[0], w), y = lerp(MOON[1], sun[1], w);
        const n = Math.hypot(x, y) || 1;
        return [x / n, y / n];
    }

    // ---------------------------------------------------------------
    // Shaders. vTex is the copied frame; suv is the screen position with the
    // origin at the top left. Noise is periodic every 64 lattice cells so the
    // world offsets can be wrapped on the JS side without seams, which keeps
    // the numbers small enough for mediump phones.
    // ---------------------------------------------------------------
    const GRADE_FRAG = (quality) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define OCTAVES ${quality >= 2 ? 4 : quality === 1 ? 3 : 2}
#define WARP ${quality >= 2 ? 1 : 0}
#define MAX_LIGHTS ${quality >= 1 ? 12 : 8}
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uGradeA;  // tint rgb, exposure
uniform vec4 uGradeB;  // lift rgb, saturation
uniform vec4 uGradeC;  // contrast, vignette, grain, time (wrapped)
uniform vec4 uRayA;    // across origin, along origin, dir x, dir y
uniform vec4 uRayB;    // strength, span px x, span px y, band width px
uniform vec3 uRayCol;
uniform vec4 uLight;   // centre (suv), radius, strength
uniform vec4 uScreen;  // aspect, flipY, mix, unused
uniform vec4 uLights[MAX_LIGHTS];   // centre (suv), radius (screen heights), intensity
uniform vec3 uLightCol[MAX_LIGHTS];
uniform float uLightCount;
uniform lowp sampler2D samplerBack;  // light mask: the game's own light sprites, tinted
uniform vec4 uMask;    // strength, glow, lightning flash, unused
uniform lowp sampler2D samplerShade;  // shadows thrown by the lights (alpha)
uniform vec4 uShade;   // on, texel x, texel y, unused
uniform lowp sampler2D samplerSun;   // sun-shadow silhouettes (alpha)
uniform vec4 uRayO;    // on, step towards the light x, y (uv), 1/strength
uniform vec4 uCA;      // colour split: strength (uv), unused x3
uniform vec4 uNvg;     // night vision: amount, time (wrapped), P45 (blue) 0..1, native lens (round 70: 1 NVG/P45, 2 GPNVG-18, 3 visor)
uniform vec4 uSkyA;    // (round 57) northern lights amount, cloud shadow amount, time (s, wrapped), unused
uniform vec4 uSkyO;    // (round 57) the view's origin in sky cells (x, y), its span in cells (x, y)
uniform vec4 uHurt;    // (round 57) a hit: from (screen dir x, y), amount, seed
uniform vec4 uRad;     // (round 57) radiation: amount, time, unused x2
uniform vec2 uArt;     // (round 57) the view in art pixels (2 world px each)

float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash1(float p) { p = mod(p, 64.0); p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash2(vec2 p) { p = mod(p, 64.0); vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise1(float p) { p = mod(p, 64.0); float i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
float vnoise2(vec2 p) {
    p = mod(p, 64.0);
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = hash2(i), b = hash2(i + vec2(1.0, 0.0)), c = hash2(i + vec2(0.0, 1.0)), d = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < OCTAVES; i++) { v += a * vnoise2(p); p = p * 2.0 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main(void) {
    // (round 57) radiation: the air wavers towards the screen edges (whole art pixels)
    vec2 tex0 = vTex;
    if (uRad.x > 0.001) {
        vec2 pq = floor(vTex * uArt) / uArt;
        vec2 rb0 = abs(vTex - 0.5) * 2.0;
        float re = smoothstep(0.55, 0.95, max(rb0.x, rb0.y));   // (round 57c: from the edge)
        tex0 += floor(vec2(sin(pq.y * 70.0 + uRad.y * 5.0), cos(pq.x * 55.0 + uRad.y * 4.0)) * 1.6 * uRad.x * re + 0.5) / uArt;
    }
    vec4 src = texture2D(samplerFront, tex0);
    // colour split (hit, low blood): red and blue pulled apart, more at the edges
    if (uCA.x > 0.00001) {
        vec2 dc = vTex - 0.5;
        vec2 o = dc * uCA.x * (0.5 + 2.0 * dot(dc, dc));
        src.r = texture2D(samplerFront, vTex + o).r;
        src.b = texture2D(samplerFront, vTex - o).b;
    }
    vec2 suv = vec2(vTex.x, mix(vTex.y, 1.0 - vTex.y, uScreen.y));
    vec3 c = src.rgb;

    // colour grade
    float l0 = luma(c);
    // Snow (and shadowed snow): bright-to-mid pixels with next to no colour.
    // A warm tint multiplied into them turns a snowfield into desert sand, so
    // they keep only a hint of it; a cool (night) tint still applies in full.
    float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float snow = smoothstep(0.35, 0.65, l0) * (1.0 - smoothstep(0.05, 0.14, chroma));
    float warm = clamp((uGradeA.r - uGradeA.b) / 0.3, 0.0, 1.0);
    vec3 tintN = vec3(dot(uGradeA.rgb, vec3(0.3333)));
    c *= mix(uGradeA.rgb, mix(tintN, uGradeA.rgb, 0.3), snow * warm) * uGradeA.w;
    c += uGradeB.rgb * (1.0 - smoothstep(0.0, 0.6, l0));
    c = mix(vec3(luma(c)), c, uGradeB.w);
    c = (c - 0.5) * uGradeC.x + 0.5;

    // (round 57) cloud shadows drifting over the ground by day: world-anchored, in whole art pixels, three steps
    float cloud = 0.0;
    if (uSkyA.y > 0.001) {
        vec2 sq = (floor(suv * uArt) + 0.5) / uArt;
        vec2 cp = uSkyO.xy + sq * uSkyO.zw + vec2(uSkyA.z * 0.010, uSkyA.z * 0.004);
        cloud = smoothstep(0.52, 0.66, fbm(cp));
        cloud = floor(cloud * 3.0 + 0.5) / 3.0;
        c *= 1.0 - cloud * uSkyA.y;
    }

    // light shafts: bands across the light direction, broken up along it
    if (uRayB.x > 0.001) {
        vec2 dir = uRayA.zw, perp = vec2(-dir.y, dir.x);
        vec2 lp = (suv - 0.5) * uRayB.yz;
        float across = uRayA.x + dot(lp, perp) / uRayB.w;
        float along = uRayA.y + dot(lp, dir) / (uRayB.w * 4.0);
        float band = smoothstep(0.52, 1.0, vnoise1(across)) + 0.6 * smoothstep(0.62, 1.0, vnoise1(across * 2.0 + 17.0));
        float broken = 0.45 + 0.55 * vnoise1(along + 31.0);
        // brighter on the side the light comes from
        float side = clamp(0.85 - dot(suv - 0.5, dir) * 1.1, 0.0, 1.0);
        float r = band * broken * side * uRayB.x * (1.0 - cloud);   // (round 57: no shafts under a cloud)
        // object-aware: a shaft reaching this spot is cut where something
        // stands between it and the light - they come through the gaps
        if (uRayO.x > 0.5) {
            float occ = texture2D(samplerSun, vTex).a * 2.0;
            for (int k = 1; k <= 6; k++) occ += texture2D(samplerSun, vTex + uRayO.yz * float(k)).a;
            r *= 1.0 - clamp(occ / 8.0 * uRayO.w, 0.0, 1.0);
        }
        vec3 rc = mix(uRayCol, vec3(luma(uRayCol)), snow * warm * 0.6);
        c = 1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - rc * r);
    }

    // pool of light around the player
    if (uLight.w > 0.001) {
        vec2 d = (suv - uLight.xy) * vec2(uScreen.x, 1.0);
        float pool = 1.0 - smoothstep(0.0, uLight.z, length(d));
        c += c * pool * uLight.w;
    }

    // point lights (fires, flares, muzzle flashes): warm the lit ground and
    // add a soft glow; the game's own night darkness is already in c
    vec3 lit = vec3(0.0);
    for (int i = 0; i < MAX_LIGHTS; i++) {
        if (float(i) >= uLightCount) break;
        vec4 L = uLights[i];
        float fall = 1.0 - smoothstep(0.0, L.z, length((suv - L.xy) * vec2(uScreen.x, 1.0)));
        lit += uLightCol[i] * (fall * fall * L.w);
    }
    // several lights on one spot level off instead of adding up to white
    lit = lit / (1.0 + max(lit - 0.8, 0.0));
    // What stands between a light and the ground keeps its light off it: the
    // shadow a fire or lamp throws. Darkens in proportion to how lit the spot
    // is (our light + the game's own glow there), so it shows next to a fire
    // and not out in the dark.
    vec3 mRaw = uMask.x > 0.001 ? min(texture2D(samplerBack, vTex).rgb, vec3(1.5)) * uMask.x : vec3(0.0);
    mRaw = mRaw / (1.0 + max(mRaw - 0.5, 0.0));
    float occ = 0.0;
    if (uShade.x > 0.5) {
        vec2 o = uShade.yz * 1.6;   // soft edges: five taps
        occ = texture2D(samplerShade, vTex).a * 0.4 + 0.15 * (texture2D(samplerShade, vTex + vec2(o.x, 0.0)).a + texture2D(samplerShade, vTex - vec2(o.x, 0.0)).a
            + texture2D(samplerShade, vTex + vec2(0.0, o.y)).a + texture2D(samplerShade, vTex - vec2(0.0, o.y)).a);
    }
    float here = clamp(max(lit.r, max(lit.g, lit.b)) * 1.4 + max(mRaw.r, max(mRaw.g, mRaw.b)) * 1.8 + uMask.z * 1.2, 0.0, 1.0);   // (round 57: a lightning flash lights everything - its shadows show)
    vec3 shade = vec3(1.0) - occ * here * 0.55 * vec3(1.0, 0.94, 0.82);   // as strong as a sun shadow, a little cool
    vec3 base = src.rgb * shade;
    c *= shade;
    lit *= 1.0 - occ * 0.92;
    c = c + c * lit * 1.8 + lit * 0.10;
    float lw = max(lit.r, max(lit.g, lit.b));
    if (uMask.x > 0.001) {
        vec3 m = mRaw * (1.0 - occ * 0.92);
        lw += max(m.r, max(m.g, m.b));
        // lamplight wins over the moonlight grade: fall back towards the
        // ungraded surface, then light it in the lamp's colour
        c = mix(c, base, clamp(max(m.r, max(m.g, m.b)), 0.0, 1.0) * 0.6);
        c = c + base * m * (2.4 + 1.6 * uShade.w) + m * uMask.y;
        // rain and fog catch the light: the beam shows in the air too
        if (uMask.w > 0.001) c += mRaw * uMask.w * 0.9;
    }
    // stacked lights on bright ground (snow, concrete) roll off softly
    // instead of burning to flat white - only where something is lit
    if (lw > 0.001) {
        vec3 over = max(c - 0.72, 0.0);
        vec3 soft = min(c, vec3(0.72)) + 0.28 * (vec3(1.0) - exp(-over / 0.28));
        c = mix(c, soft, clamp(lw * 2.0, 0.0, 1.0));
    }

    // (round 57) northern lights: slow green / violet curtains over the snow island's night, brightest on the snow
    if (uSkyA.x > 0.001) {
        vec2 sq = (floor(suv * uArt) + 0.5) / uArt;
        vec2 ap = uSkyO.xy * 3.0 + sq * uSkyO.zw * 3.0;
        float tt = uSkyA.z;
        float curtain = sin(ap.x * 1.7 + vnoise2(ap * 0.6 + vec2(tt * 0.05, 0.0)) * 5.0 + tt * 0.25);
        float aband = smoothstep(0.55, 1.0, curtain) * (0.4 + 0.6 * vnoise2(vec2(ap.x * 0.8, ap.y * 0.3 + tt * 0.08)));
        aband = floor(aband * 4.0 + 0.5) / 4.0;
        vec3 ac = mix(vec3(0.15, 1.0, 0.55), vec3(0.55, 0.3, 1.0), vnoise2(ap * 0.25 + 7.0));
        c += ac * aband * uSkyA.x * (0.2 + 0.4 * snow);   // (round 57c: brighter)
    }

    // lightning
    if (uMask.z > 0.001) c = c + (c * 1.1 + vec3(0.06, 0.07, 0.10)) * uMask.z;

    // vignette
    vec2 v = (suv - 0.5) * vec2(uScreen.x * 0.75, 1.0);
    c *= 1.0 - uGradeC.y * smoothstep(0.35, 0.95, length(v));

    // grain
    c += (hashG(floor(suv * vec2(900.0 * uScreen.x, 900.0)) + uGradeC.w) - 0.5) * uGradeC.z;

    // (round 57) a hit: pixel blood blots on the screen edge it came from, fading
    if (uHurt.z > 0.001) {
        // (round 57c) from the edge: box distance 0 (middle) .. 1 (the screen's edge); the side it came from
        vec2 dv = (suv - 0.5) * vec2(uScreen.x, 1.0);
        vec2 bx = abs(suv - 0.5) * 2.0;
        float box = max(bx.x, bx.y);
        float side = smoothstep(0.15, 0.8, dot(dv / max(length(dv), 0.0001), uHurt.xy));
        vec2 bq = floor(suv * vec2(64.0 * uScreen.x, 64.0));
        float blot = vnoise2(bq * 0.35 + uHurt.w) * 0.7 + hashG(bq + uHurt.w) * 0.3;
        float edge = smoothstep(0.78, 0.97, box + (blot - 0.5) * 0.16);
        float m = step(0.45, edge * side * (0.7 + 0.5 * blot));
        c = mix(c, vec3(0.32, 0.0, 0.02) + c * 0.15, m * min(1.0, uHurt.z) * 0.8);
    }
    // (round 57) radiation: green static towards the edges
    if (uRad.x > 0.001) {
        vec2 rb = abs(suv - 0.5) * 2.0;
        float redge = smoothstep(0.6, 0.98, max(rb.x, rb.y));   // (round 57c: from the edge)
        vec2 rq = floor(suv * vec2(160.0 * uScreen.x, 160.0));
        float st = hashG(rq + floor(uRad.y * 12.0) * 1.7);
        c += vec3(0.12, 0.45, 0.16) * step(0.86, st) * redge * min(1.0, uRad.x) * 0.6;
        c = mix(c, c * vec3(0.85, 1.05, 0.85), redge * min(1.0, uRad.x) * 0.5);
    }

    c = mix(src.rgb, clamp(c, 0.0, 1.0), uScreen.z);

    // night vision: an image intensifier - brightness only, lifted hard in the
    // dark, painted in phosphor green; lights bloom towards white; grain,
    // fine scanlines and the round edge of the tube
    if (uNvg.x > 0.001) {
        float L = luma(c);
        // lifted, then an S-curve so bright ground (snow) keeps its detail
        float g = 1.0 - exp(-L * mix(2.4, 4.2, step(1.5, uNvg.w) * step(uNvg.w, 2.5)));   // (round 70) the GPNVG-18 brighter
        g = mix(g, g * g * (3.0 - 2.0 * g), 0.6);
        // P45 (the blue NVG): white-blue phosphor instead of green
        vec3 phDark = mix(vec3(0.01, 0.045, 0.02), vec3(0.015, 0.025, 0.05), uNvg.z);
        vec3 phMid = mix(vec3(0.28, 0.72, 0.26), vec3(0.5, 0.64, 0.8), uNvg.z);
        vec3 phHigh = mix(vec3(0.82, 1.0, 0.78), vec3(0.9, 0.95, 1.0), uNvg.z);
        vec3 ph = mix(phDark, phMid, smoothstep(0.0, 0.7, g));
        ph = mix(ph, phHigh, smoothstep(0.72, 1.0, g) * 0.7);
        ph += (hashG(floor(suv * vec2(420.0 * uScreen.x, 420.0)) + uNvg.y) - 0.5) * 0.11;
        ph *= 0.9 + 0.1 * step(0.5, fract(gl_FragCoord.y * 0.5));
        float tube = length((suv - 0.5) * vec2(uScreen.x, 1.0));
        ph *= 1.0 - 0.8 * smoothstep(0.55, 0.9, tube) * (1.0 - step(0.5, uNvg.w));   // (round 70) no tube edge under a native lens
        c = mix(c, clamp(ph, 0.0, 1.0), uNvg.x);
    }
    gl_FragColor = vec4(c * src.a, src.a);
}`;
    // A caster's silhouette: only its alpha counts.
    const SIL_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
void main(void) {
    lowp float a = texture2D(samplerFront, vTex).a * opacity;
    gl_FragColor = vec4(a, a, a, a);
}`;
    // Wet ground: the ground layers darkened and deepened by rain, with
    // world-anchored puddles reflecting the sky, a bright rim, and raindrops
    // sparkling on them. Drawn before people, trees and roofs.
    const WET_FRAG = (quality) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define OCTAVES ${quality >= 1 ? 3 : 2}
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uWet;     // wetness, sparkle time, flipY, rain now
uniform vec4 uPud;     // puddle origin (lattice), span (lattice)
uniform vec3 uSky;     // what the puddles reflect
uniform vec4 uRip;     // (round 56) rain rings: strength, time (s), how many cells drop, -
uniform vec4 uRef[6];  // (round 57) lights mirrored in the puddles: x, y (screen 0..1, top down), streak width (screen heights), strength
uniform vec3 uRefCol[6];
uniform vec4 uRefS;    // (round 57) how many, the view in art pixels (x, y), aspect
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash2(vec2 p) { p = mod(p, 64.0); return hashG(p); }
float vnoise2(vec2 p) {
    p = mod(p, 64.0);
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < OCTAVES; i++) { v += a * vnoise2(p); p = p * 2.0 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
}
void main(void) {
    vec4 src = texture2D(samplerFront, vTex);
    vec2 suv = vec2(vTex.x, mix(vTex.y, 1.0 - vTex.y, uWet.z));
    float w = uWet.x;
    vec3 c = src.rgb;
    // soaked: darker, a little richer
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.0 + 0.25 * w) * (1.0 - 0.18 * w);
    // puddles grow as the ground soaks
    vec2 p = uPud.xy + suv * uPud.zw;
    float n = fbm(p);
    float th = 0.74 - 0.08 * w;
    float pud = smoothstep(th, th + 0.05, n) * w;
    c = mix(c, c * 0.42 + uSky * 0.16, pud * 0.9);
    float rim = (smoothstep(th - 0.03, th, n) - smoothstep(th, th + 0.03, n)) * w;
    c += uSky * rim * 0.10;
    // raindrops hitting the puddles
    vec2 q = p * 24.0;
    float sp = step(0.993, hashG(floor(q) + floor(uWet.y * 11.0) * 7.31)) * pud * uWet.w;   // drops only while it rains
    c += uSky * sp * 0.35;
    // (round 56) rain rings: a lattice of cells (about 18 world px), each one a drop now and then at its own spot - its ring grows
    // and fades; a bright crest catching the sky and a dark trough inside it. Only in the puddles, only while it rains
    if (uRip.x > 0.0 && pud > 0.02) {
        vec2 rp = (floor(p * 40.0) + 0.5) / 40.0 * 4.5;   // (pixel art: worked out per art pixel = 2 world px; 80 = PUD_CELL)
        vec2 ci = floor(rp), cf = fract(rp);
        float ph = uRip.y * (0.8 + 0.5 * hashG(ci + 41.9)) + hashG(ci) * 8.0;
        float cyc = floor(ph), t = fract(ph);
        float on = step(hashG(ci + cyc * 3.17 + 5.3), uRip.z);
        vec2 ctr = 0.28 + 0.44 * vec2(hashG(ci + cyc * 1.31), hashG(ci + cyc * 2.77 + 9.1));
        float d = length(cf - ctr), r = 0.04 + t * 0.4, fade = (1.0 - t) * (1.0 - t) * on * pud * uRip.x;
        float px = 4.5 / 40.0;   // one art pixel (2 world px) in cell units
        float crest = step(abs(d - r), px * 0.55), trough = step(abs(d - (r - px)), px * 0.55) * (1.0 - crest);
        fade = floor(fade * 3.0 + 0.5) / 3.0;
        c += uSky * crest * fade * 0.6;
        c *= 1.0 - trough * fade * 0.22;
    }
    // (round 57) the lights mirrored in the puddles: a wobbling streak below each, in whole art pixels and four steps
    if (uRefS.x > 0.5 && pud > 0.02) {
        vec2 sq = (floor(suv * uRefS.yz) + 0.5) / uRefS.yz;
        vec3 add = vec3(0.0);
        for (int i = 0; i < 6; i++) {
            if (float(i) >= uRefS.x) break;
            vec4 R = uRef[i];
            float dy = sq.y - R.y;
            if (dy < -0.004) continue;
            float wob = sin(sq.y * 380.0 + uWet.y * 5.0 + R.x * 40.0) * R.z * 0.35;
            float dx = (sq.x - R.x) * uRefS.w + wob;
            float v = exp(-(dx * dx) / (R.z * R.z)) * (1.0 - smoothstep(0.0, R.z * 9.0, dy));
            add += uRefCol[i] * v * R.w;
        }
        add = floor(add * 4.0 + 0.5) / 4.0;
        c += add * pud * 0.8;
    }
    gl_FragColor = vec4(clamp(c, 0.0, 1.0) * src.a, src.a);
}`;
    // (round 56) explosions: up to four shock rings - the frame so far pushed outwards across each ring's front, with a faint bright
    // edge. Centres in texture units (y flipped as the frame copy is), radius in texture-height units, strength 0..1
    const SHOCK_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uW0;
uniform vec4 uW1;
uniform vec4 uW2;
uniform vec4 uW3;
uniform float uAsp;
uniform vec2 uPx;      // one world px in texture units (the art pixel)
vec2 bend(vec4 w, vec2 uv, inout float edge) {
    if (w.w <= 0.0) return vec2(0.0);
    vec2 d = uv - w.xy; d.x *= uAsp;
    float l = length(d);
    if (l < 0.0001) return vec2(0.0);
    float k = 1.0 - smoothstep(0.0, 0.03 + w.z * 0.12, abs(l - w.z));
    edge += k * w.w;
    vec2 o = d / l * k * w.w * 0.016;
    o.x /= uAsp;
    return o;
}
void main(void) {
    float edge = 0.0;
    vec2 q = (floor(vTex / uPx) + 0.5) * uPx;   // (pixel art: one push per art pixel, by whole pixels)
    vec2 o = bend(uW0, q, edge) + bend(uW1, q, edge) + bend(uW2, q, edge) + bend(uW3, q, edge);
    o = floor(o / uPx + 0.5) * uPx;
    vec4 c = texture2D(samplerFront, vTex - o);
    c.rgb += vec3(1.0, 0.88, 0.7) * floor(min(edge, 1.0) * 3.0 + 0.5) / 3.0 * 0.08 * c.a;
    gl_FragColor = c;
}`;
    // (round 56) the effects' pixels: the picture sampled at the centre of each art pixel of the quad (uSteps: its size in world px -
    // one world px is one art pixel of the game), the alpha in four steps (as the pixel fireflies blink), tinted. A dot quad: uSteps 0
    const PIX_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform mediump vec3 uTint;
uniform mediump vec2 uSteps;
void main(void) {
    mediump vec2 uv = uSteps.x > 0.5 ? (floor(vTex * uSteps) + 0.5) / uSteps : vTex;
    lowp vec4 t = texture2D(samplerFront, uv);
    mediump float a = floor(t.a * opacity * 4.0 + 0.5) / 4.0;
    gl_FragColor = vec4(uTint * a, a);
}`;
    // (round 56) a body without its head: the sprite's frame drawn as the game draws it, the pixels within the head's circle (in the
    // frame's own art pixels: uRect = the frame's place in its texture, uSize its size, uCut = the head x, y, radius) left out, the
    // ones just around it (the neck) blood
    const CUT_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform mediump vec4 uRect;
uniform mediump vec2 uSize;
uniform mediump vec3 uCut;
uniform mediump vec2 uBody;   // the body's middle in frame px (the neck faces it)
uniform mediump vec2 uChar;   // (round 57) charred by an explosion: amount, embers (fading)
void main(void) {
    lowp vec4 c = texture2D(samplerFront, vTex);
    mediump vec2 p = floor((vTex - uRect.xy) / (uRect.zw - uRect.xy) * uSize) + 0.5;
    mediump float d = length(p - uCut.xy);
    mediump vec2 tb = uBody - uCut.xy;
    mediump float side = dot(p - uCut.xy, tb) / max(0.001, d * length(tb));
    if (d < uCut.z) c = vec4(0.0);
    else if (side > 0.25) { if (d < uCut.z + 1.5 && c.a > 0.5) c = vec4(vec3(0.42, 0.02, 0.02) * c.a, c.a); }
    else if (d < uCut.z + 3.0) c = vec4(0.0);
    if (uChar.x > 0.0 && c.a > 0.0) {
        c.rgb = mix(c.rgb, c.rgb * 0.16 + vec3(0.025, 0.02, 0.018) * c.a, uChar.x);
        mediump float e = step(0.9, fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453));
        c.rgb += vec3(1.0, 0.42, 0.08) * e * uChar.y * c.a;
    }
    gl_FragColor = c * opacity;
}`;
    // (round 57) heat haze: the frame so far wavering in up to 8 spots (fires, burning cars, hot barrels: a plume rising; radiation
    // zones: round, a green hint), worked out per art pixel and pushed by whole pixels. Centres in texture units (y flipped as the frame
    // copy is), radius in texture heights
    const HAZE_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uH[8];
uniform vec4 uHp[8];   // stretch up, lift (radii), green tint, unused
uniform vec4 uHT;      // count, time, aspect, unused
uniform vec2 uPx;      // one art pixel in texture units
void main(void) {
    vec2 q = (floor(vTex / uPx) + 0.5) * uPx;
    vec2 o = vec2(0.0);
    float tint = 0.0;
    for (int i = 0; i < 8; i++) {
        if (float(i) >= uHT.x) break;
        vec4 h = uH[i];
        vec4 hp = uHp[i];
        vec2 d = q - h.xy;
        d.x *= uHT.z;
        d.y -= h.z * hp.y;
        d.y /= max(1.0, hp.x);
        float w = 1.0 - smoothstep(0.0, h.z, length(d));
        if (w <= 0.0) continue;
        o += vec2(sin(q.y * 260.0 + uHT.y * 7.0 + float(i)), cos(q.x * 190.0 + uHT.y * 5.0)) * w * h.w;
        tint += w * hp.z;
    }
    o = floor(o * vec2(1.6, 0.8) + 0.5) * uPx;
    vec4 c = texture2D(samplerFront, vTex + o);
    c.rgb += vec3(0.05, 0.25, 0.08) * min(tint, 1.0) * c.a;
    gl_FragColor = c;
}`;
    // (round 57) the game behind a menu: a soft blur, a little darker
    const BLUR_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uBlur;    // step x, y (texture units), darken, unused
void main(void) {
    vec2 st = uBlur.xy;
    vec4 c = texture2D(samplerFront, vTex) * 0.2;
    c += (texture2D(samplerFront, vTex + vec2(st.x, 0.0)) + texture2D(samplerFront, vTex - vec2(st.x, 0.0)) + texture2D(samplerFront, vTex + vec2(0.0, st.y)) + texture2D(samplerFront, vTex - vec2(0.0, st.y))) * 0.12;
    c += (texture2D(samplerFront, vTex + st * 2.0) + texture2D(samplerFront, vTex - st * 2.0) + texture2D(samplerFront, vTex + vec2(st.x, -st.y) * 2.0) + texture2D(samplerFront, vTex + vec2(-st.x, st.y) * 2.0)) * 0.08;
    gl_FragColor = vec4(c.rgb * (1.0 - uBlur.z), c.a);
}`;
    // One of the game's light sprites, tinted: its own colour and shape, added up.
    const MASK_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform mediump vec3 uTint;
uniform lowp float uAsAlpha;   // 1: the image is a black cone (headlights, flashlight) - its alpha is the light
void main(void) {
    lowp vec4 t = texture2D(samplerFront, vTex);
    gl_FragColor = vec4(mix(t.rgb, vec3(t.a), uAsAlpha) * uTint * opacity, t.a * opacity);
}`;
    // Water: the frame so far, rippled where the water mask is, with glints
    // of sun or moon on the crests. World-anchored noise, periodic every 64
    // cells like the fog (all multipliers are whole numbers so the wrap on
    // the JS side has no seam).
    const WATER_FRAG = (quality) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define GLINT_DETAIL ${quality >= 2 ? 1 : 0}
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp sampler2D samplerBack;  // water mask
uniform vec4 uWatA;    // world origin (lattice, wrapped), span (lattice)
uniform vec4 uWatB;    // swell offsets: a.xy, b.xy (lattice, wrapped)
uniform vec4 uWatC;    // glint offsets: a.xy, b.xy (lattice, wrapped)
uniform vec4 uWatD;    // ripple size in texture units x, y; flipY; glint threshold
uniform vec4 uGlint;   // glint colour rgb, crest sheen
uniform vec3 uComp;    // per-channel colour compensation
uniform vec4 uIce;     // amount, floe drift x, y, unused
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash2(vec2 p) { p = mod(p, 64.0); return hashG(p); }
float vnoise2(vec2 p) {
    p = mod(p, 64.0);
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main(void) {
    vec4 src = texture2D(samplerFront, vTex);
    float m = texture2D(samplerBack, vTex).a;
    if (m < 0.004) { gl_FragColor = src; return; }
    vec2 suv = vec2(vTex.x, mix(vTex.y, 1.0 - vTex.y, uWatD.z));
    vec2 p = uWatA.xy + suv * uWatA.zw;
    // two swells crossing: a small shift of what is under the water
    float n1 = vnoise2(p + uWatB.xy);
    float n2 = vnoise2(p * 2.0 + uWatB.zw + 17.0);
    vec2 tuv = vTex + (vec2(n1, n2) - 0.5) * 2.0 * uWatD.xy;
    float m2 = texture2D(samplerBack, tuv).a;
    vec3 c = mix(src.rgb, texture2D(samplerFront, tuv).rgb, m2);
    // the water keeps its own colour under warm light
    c *= uComp;
    // sheen on the crests, glints where two fine wave sets peak together
    float crest = max(n1 + n2 - 1.05, 0.0);
    float g = vnoise2(p * 9.0 + uWatC.xy);
#if GLINT_DETAIL
    g *= vnoise2(p * 13.0 + uWatC.zw + 23.0);
    float th = uWatD.w;
#else
    float th = uWatD.w * 1.45;
#endif
    float sp = smoothstep(th, th + 0.05, g);
    c += uGlint.rgb * (sp + crest * uGlint.w);
    // cold water on the snow island: steel blue, with floes of ice drifting on it
    if (uIce.x > 0.01) {
        c = mix(c, c * vec3(0.78, 0.9, 1.0) * 0.92, uIce.x * 0.7);
        float fl = vnoise2(p * 2.0 + uIce.yz) * 0.6 + vnoise2(p * 4.0 + uIce.yz * 2.0 + 41.0) * 0.4;
        float floe = smoothstep(0.72, 0.745, fl) * uIce.x;
        float rim = (smoothstep(0.69, 0.72, fl) - smoothstep(0.72, 0.745, fl)) * uIce.x;
        c = mix(c, vec3(0.80, 0.86, 0.9) + (vnoise2(p * 5.0) - 0.5) * 0.08, floe * 0.9);
        c = mix(c, c * 0.72, rim * 0.6);
    }
    gl_FragColor = vec4(mix(src.rgb, clamp(c, 0.0, 1.0), m), src.a);
}`;
    // Fog density, drawn into a small texture (fog is soft - a quarter of the
    // screen resolution looks the same and costs a sixteenth). World-anchored
    // fbm drifting with the wind, thicker towards the screen edges, parted
    // around the player and other characters walking through it.
    const FOGGEN_FRAG = (quality) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define OCTAVES ${quality >= 2 ? 4 : quality === 1 ? 3 : 2}
#define WARP ${quality >= 2 ? 1 : 0}
#define MAX_CLEAR 8
varying mediump vec2 vTex;
uniform vec4 uFogA;    // fog origin (lattice), span (lattice)
uniform vec4 uFogB;    // density, edge bias, warp time, flipY
uniform vec4 uFogS;    // aspect, clear count, unused, unused
uniform vec4 uClear[MAX_CLEAR]; // centre (suv), radius (screen heights), strength
float hash2(vec2 p) { p = mod(p, 64.0); vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise2(vec2 p) {
    p = mod(p, 64.0);
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < OCTAVES; i++) { v += a * vnoise2(p); p = p * 2.0 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
}
void main(void) {
    vec2 suv = vec2(vTex.x, mix(vTex.y, 1.0 - vTex.y, uFogB.w));
    vec2 p = uFogA.xy + suv * uFogA.zw;
#if WARP
    p += 0.9 * vec2(vnoise2(p + vec2(uFogB.z, 0.0)), vnoise2(p + vec2(5.2, uFogB.z)));
#endif
    float n = fbm(p);
    vec2 e = (suv - 0.5) * vec2(uFogS.x, 1.0);
    float edge = uFogB.y * clamp(length(e) * 1.2, 0.0, 1.0);
    float f = uFogB.x * smoothstep(0.30, 0.80, n + edge - 0.15);
    for (int i = 0; i < MAX_CLEAR; i++) {
        if (float(i) >= uFogS.y) break;
        vec4 C = uClear[i];
        float d = length((suv - C.xy) * vec2(uFogS.x, 1.0));
        f *= mix(1.0, smoothstep(C.z * 0.35, C.z, d), C.w);
    }
    gl_FragColor = vec4(f, f, f, 1.0);
}`;
    // The fog texture laid over the frame in its colour (premultiplied).
    const FOGCOMP_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform mediump vec4 uFogC;   // colour rgb, share
void main(void) {
    mediump float f = clamp(texture2D(samplerFront, vTex).r * uFogC.a, 0.0, 0.92);
    gl_FragColor = vec4(uFogC.rgb * f, f);
}`;
    // Line of sight: what a wall hides, drawn solid into the vision texture.
    const VISGEN_FRAG = () => `
varying mediump vec2 vTex;
void main(void) {
    gl_FragColor = vec4(1.0);
}`;
    // The vision texture (softened) plus the edge of the range, laid over the
    // ground as a dark tint (premultiplied).
    const VISCOMP_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform mediump vec4 uVisA;   // strength, texel u, texel v, -
uniform mediump vec4 uVisB;   // eye u, v; 1 / range in u, v
uniform mediump vec4 uVisC;   // colour rgb, where the range edge starts to darken (0..1)
uniform mediump vec4 uVisD;   // aim direction x/y, cone half-angle cosine, focus enabled
uniform mediump vec4 uVisL0, uVisL1, uVisL2, uVisL3;   // (round 79 Q27) lit pools: centre u, v; range / radius; strength
void main(void) {
    mediump vec2 px = uVisA.yz;
    mediump float m = texture2D(samplerFront, vTex).r;
    m=max(m,texture2D(samplerFront,vTex+vec2(px.x,0.0)).r);
    m=max(m,texture2D(samplerFront,vTex-vec2(px.x,0.0)).r);
    m=max(m,texture2D(samplerFront,vTex+vec2(0.0,px.y)).r);
    m=max(m,texture2D(samplerFront,vTex-vec2(0.0,px.y)).r);
    // GLWrap.Yv samples an FBO with v=0 at the bottom. World y grows down.
    // Leave shadow texture sampling in FBO coordinates, and convert only geometry.
    mediump vec2 worldUV=vec2(vTex.x,1.0-vTex.y);
    mediump vec2 delta=(worldUV-uVisB.xy)*uVisB.zw;
    mediump float r = smoothstep(uVisC.a, 1.0, length(delta));
    mediump float angle=dot(normalize(delta+vec2(0.000001)),uVisD.xy);
    mediump float cone=(1.0-smoothstep(uVisD.z-0.06,uVisD.z,angle))*uVisD.w;
    mediump float lit = 0.0;
    lit = max(lit, uVisL0.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL0.xy) * uVisB.zw) * uVisL0.z)));
    lit = max(lit, uVisL1.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL1.xy) * uVisB.zw) * uVisL1.z)));
    lit = max(lit, uVisL2.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL2.xy) * uVisB.zw) * uVisL2.z)));
    lit = max(lit, uVisL3.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL3.xy) * uVisB.zw) * uVisL3.z)));
    r *= 1.0 - lit; cone *= 1.0 - lit;
    mediump float a = max(max(clamp(m, 0.0, 1.0), r),cone) * uVisA.x;
    gl_FragColor = vec4(uVisC.rgb * a, a);
}`;
    // (round 58c) a bush / tree in the line of sight's darkness: the ground's own darkening (VISCOMP_FRAG's maths) at this pixel's
    // screen spot, read from the 'vis' texture on unit 4, times the sprite's alpha - drawn over the sprite with the normal blend
    const VISOBJ_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp sampler2D samplerVis;
uniform lowp float opacity;
uniform mediump vec4 uVisA;   // strength, texel u, texel v, -
uniform mediump vec4 uVisB;   // eye u, v; 1 / range in u, v
uniform mediump vec4 uVisC;   // colour rgb, where the range edge starts to darken (0..1)
uniform mediump vec4 uVisD;   // aim direction x/y, cone half-angle cosine, focus enabled
uniform mediump vec4 uVisL0, uVisL1, uVisL2, uVisL3;   // (round 79 Q27) lit pools: centre u, v; range / radius; strength
uniform mediump vec2 uScr;    // 1 / the render target's size
void main(void) {
    lowp float ca = texture2D(samplerFront, vTex).a * opacity;
    mediump vec2 sv = gl_FragCoord.xy * uScr;
    mediump vec2 px = uVisA.yz;
    mediump float m = texture2D(samplerVis, sv).r;
    m = max(m, texture2D(samplerVis, sv + vec2(px.x, 0.0)).r);
    m = max(m, texture2D(samplerVis, sv - vec2(px.x, 0.0)).r);
    m = max(m, texture2D(samplerVis, sv + vec2(0.0, px.y)).r);
    m = max(m, texture2D(samplerVis, sv - vec2(0.0, px.y)).r);
    mediump vec2 worldUV = vec2(sv.x, 1.0 - sv.y);
    mediump vec2 delta = (worldUV - uVisB.xy) * uVisB.zw;
    mediump float r = smoothstep(uVisC.a, 1.0, length(delta));
    mediump float angle = dot(normalize(delta + vec2(0.000001)), uVisD.xy);
    mediump float cone = (1.0 - smoothstep(uVisD.z - 0.06, uVisD.z, angle)) * uVisD.w;
    mediump float lit = 0.0;
    lit = max(lit, uVisL0.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL0.xy) * uVisB.zw) * uVisL0.z)));
    lit = max(lit, uVisL1.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL1.xy) * uVisB.zw) * uVisL1.z)));
    lit = max(lit, uVisL2.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL2.xy) * uVisB.zw) * uVisL2.z)));
    lit = max(lit, uVisL3.w * (1.0 - smoothstep(0.45, 1.0, length((worldUV - uVisL3.xy) * uVisB.zw) * uVisL3.z)));
    r *= 1.0 - lit; cone *= 1.0 - lit;
    mediump float a = max(max(clamp(m, 0.0, 1.0), r), cone) * uVisA.x * ca;
    gl_FragColor = vec4(uVisC.rgb * a, a);
}`;
    // A firefly: a bright core and a soft halo, added on (blend ONE, ONE).
    const FLY_FRAG = () => `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform mediump vec3 uTint;
uniform mediump float uPix;   // 1: a 5x5 pixel-art firefly (bright centre, dimmer cross, faint corners)
void main(void) {
    mediump float a;
    if (uPix > 0.5) {
        mediump vec2 g = abs(floor(vTex * 5.0) - 2.0);
        mediump float s = g.x + g.y;
        a = s < 0.5 ? 1.3 : s < 1.5 ? 0.6 : (s < 2.5 && max(g.x, g.y) < 1.5) ? 0.26 : s < 2.5 ? 0.12 : 0.0;
    } else {
        mediump float r = length(vTex - 0.5) * 2.0;
        mediump float core = 1.0 - smoothstep(0.0, 0.3, r);
        mediump float halo = 1.0 - smoothstep(0.0, 1.0, r);
        a = core * 1.3 + halo * halo * 0.6;
    }
    gl_FragColor = vec4(uTint * a * opacity, 0.0);
}`;
    // Shine on a car or a roof, added on: a soft sheen on the side facing the
    // light, and hard glints on bright, colourless pixels (glass, chrome,
    // metal edges). Wet surfaces shine more.
    const SHINE_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
// per-sprite values come as the engine's own batched effect parameters
// (no flush per sprite): p0, p1, ...
uniform float p0, p1, p2, p3, p4, p5, p6, p7, p8, p9, p10;
#define uRect vec4(p0, p1, p2, p3)   // this frame's UV rect on its sheet: left, top, width, height
#define uSun vec4(p4, p5, p6, p7)    // light direction x, y (screen), soft, hard
#define uCol vec3(p8, p9, p10)
void main(void) {
    vec4 t = texture2D(samplerFront, vTex);
    if (t.a < 0.02) { gl_FragColor = vec4(0.0); return; }
    vec2 l = (vTex - uRect.xy) / uRect.zw;
    vec3 c = t.rgb / max(t.a, 0.001);
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    float sat = mx > 0.001 ? (mx - mn) / mx : 0.0;
    float facing = clamp(0.55 - dot(l - 0.5, uSun.xy) * 1.3, 0.0, 1.0);
    float soft = facing * facing * uSun.z * (0.35 + 0.65 * lum);
    float metal = smoothstep(0.45, 0.85, lum) * (1.0 - smoothstep(0.12, 0.45, sat));
    float hard = metal * metal * smoothstep(0.3, 0.85, facing + 0.2) * uSun.w;
    gl_FragColor = vec4(uCol * (soft + hard) * t.a * opacity, 0.0);
}`;
    // Glow: a colour-keyed bloom. Samples a disc around each pixel of the
    // sprite, keeps only the keyed colour (red lights, a visor, radioactive
    // green), and adds it on as a soft halo plus a brighter core.
    const GLOW_FRAG = (quality) => `
precision mediump float;
#define TAPS ${quality >= 1 ? 16 : 8}
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform vec4 uRect;    // the frame's own UV rect: left, top, right, bottom
uniform vec4 uGlowA;   // radius x, radius y (uv), strength, core
uniform vec4 uKey;     // mode (0 red, 1 green, 2 cyan, 3 yellow), min brightness, min purity, unused
uniform vec3 uGlowCol;
float keyOf(vec2 uv) {
    if (uv.x < uRect.x || uv.y < uRect.y || uv.x > uRect.z || uv.y > uRect.w) return 0.0;
    vec4 t = texture2D(samplerFront, uv);
    if (t.a < 0.2) return 0.0;
    vec3 c = t.rgb / t.a;
    // how pure the key colour is (lamps, faces, goo ~0.5-1; rust, dirt and
    // the suits ~0.1-0.4) and how bright: dull art never glows
    float v, pur;
    if (uKey.x < 0.5) { v = c.r; pur = (c.r - max(c.g, c.b)) / max(c.r, 0.01); }
    else if (uKey.x < 1.5) { v = c.g; pur = (c.g - max(c.r, c.b)) / max(c.g, 0.01); }
    else if (uKey.x < 2.5) { v = min(c.g, c.b); pur = (v - c.r) / max(v, 0.01); }
    else { v = min(c.r, c.g); pur = (v - c.b) / max(v, 0.01); }   // yellow
    return smoothstep(uKey.z, uKey.z + 0.15, pur) * smoothstep(uKey.y, uKey.y + 0.15, v) * t.a;
}
void main(void) {
    float core = keyOf(vTex);
    float halo = 0.0;
    for (int i = 0; i < TAPS; i++) {
        float a = float(i) * 2.39996;              // golden angle
        float r = sqrt((float(i) + 0.5) / float(TAPS));
        halo += keyOf(vTex + vec2(cos(a), sin(a)) * r * uGlowA.xy) * (1.0 - r * 0.7);
    }
    halo /= float(TAPS) * 0.6;
    float g = (halo * uGlowA.z + core * uGlowA.w) * opacity;
    gl_FragColor = vec4(uGlowCol * g, 0.0);
}`;
    // Snow sparkle: glints on the snow (the frame so far holds only the ground)
    // where a pixel is bright and colourless. World-anchored 2 px cells twinkle.
    const SPARKLE_FRAG = () => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uSpA;    // world origin (cells, wrapped), span (cells)
uniform vec4 uSpB;    // colour rgb, time
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(void) {
    vec3 c = texture2D(samplerFront, vTex).rgb;
    vec2 suv = vec2(vTex.x, 1.0 - vTex.y);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float snow = smoothstep(0.55, 0.72, l) * (1.0 - smoothstep(0.06, 0.14, chroma));
    vec2 cell = floor(mod(uSpA.xy + suv * uSpA.zw, 4096.0));
    float h = hashG(cell);
    float tw = sin(uSpB.w * (1.5 + h * 3.0) + h * 40.0);
    float g = step(0.982, h) * pow(max(tw, 0.0), 6.0);
    gl_FragColor = vec4(uSpB.rgb * g * snow, 0.0);
}`;
    // Frost creeping in from the screen edges: a frosted haze made of pixel
    // grains (so it matches the pixel art), with an irregular inner edge.
    const FROST_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform vec4 uFrost;   // amount, aspect, light, unused
uniform vec2 uRes;     // screen size in pixels
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashG(i), hashG(i + vec2(1.0, 0.0)), f.x), mix(hashG(i + vec2(0.0, 1.0)), hashG(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(void) {
    vec2 q = (vTex - 0.5) * vec2(uFrost.y, 1.0);
    float e = length(q) / length(vec2(uFrost.y, 1.0) * 0.5);            // 0 centre, 1 corners
    vec2 cell = floor(vTex * uRes / 3.0);                                // 3 px grains
    float g = hashG(cell);
    float blot = vn(cell * 0.08) * 0.65 + vn(cell * 0.21 + 9.0) * 0.35;  // irregular edge
    float reach = 1.0 - uFrost.x * 0.4;
    float fr = smoothstep(reach, reach + 0.3, e + (blot - 0.5) * 0.3);
    float grain = step(0.45, g) * 0.6 + step(0.9, g) * 0.4;             // mottled, a few bright crystals
    float a = fr * (0.22 + 0.4 * grain) * min(1.0, uFrost.x * 1.3);
    vec3 col = mix(vec3(0.80, 0.88, 1.0), vec3(1.0), grain) * uFrost.z;
    gl_FragColor = vec4(col * a, a);
}`;
    // Snow lying on a sprite: on its top edges (transparent above) and on the
    // lit tops of leaf clumps (brighter than the pixel above).
    const SNOWCAP_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
// per-sprite values come as the engine's own batched effect parameters
// (no flush per sprite): p0, p1, ...
uniform float p0, p1, p2, p3, p4, p5, p6, p7, p8, p9;
#define uRect vec4(p0, p1, p2, p3)   // the frame's UV rect: left, top, right, bottom
#define uCap vec4(p4, p5, p6, p7)    // amount, texel y (up, signed), light, mode (0 tree, 1 seen from above)
#define uTexel vec2(p8, p9)          // texel size
float alphaAt(vec2 uv) {
    if (uv.y < uRect.y || uv.y > uRect.w) return 0.0;
    return texture2D(samplerFront, uv).a;
}
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(void) {
    vec4 t = texture2D(samplerFront, vTex);
    if (t.a < 0.5) { gl_FragColor = vec4(0.0); return; }
    vec2 up = vec2(0.0, uCap.y);
    float a1 = alphaAt(vTex - up), a2 = alphaAt(vTex - up * 2.0);
    float edge = (1.0 - step(0.5, a1)) + (1.0 - step(0.5, a2)) * step(0.5, hashG(floor(vTex / abs(uCap.y) * vec2(1.0, 1.0))));
    vec3 c = t.rgb / t.a;
    vec4 ab = texture2D(samplerFront, vTex - up);
    float l = dot(c, vec3(0.299, 0.587, 0.114)), la = ab.a > 0.5 ? dot(ab.rgb / ab.a, vec3(0.299, 0.587, 0.114)) : 0.0;
    float clump = smoothstep(0.06, 0.14, l - la) * step(0.5, ab.a) * step(0.25, l);
    float cap = clamp(edge, 0.0, 1.0) * 0.95 + clump * 0.55;
    // cars, roofs, tents, barricades are seen from above: snow lies all over
    // them in pixel specks, thicker on the lighter (upward) surfaces
    if (uCap.w > 0.5) {
        float g = hashG(floor(vTex / uTexel));
        cap = max(cap * 0.8, (step(0.55, g) * 0.75 + step(0.88, g) * 0.25) * smoothstep(0.1, 0.4, l));
    }
    float a = cap * uCap.x * opacity;
    gl_FragColor = vec4(vec3(0.94, 0.97, 1.0) * uCap.z * a, a);
}`;
    // Water inside a sprite (the fountain): its dark teal water pixels are
    // redrawn rippling, with twinkling glints.
    const SWATER_FRAG = () => `
precision mediump float;
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
// per-sprite values come as the engine's own batched effect parameters
// (no flush per sprite): p0, p1, ...
uniform float p0, p1, p2, p3, p4, p5, p6, p7, p8, p9, p10;
#define uRect vec4(p0, p1, p2, p3)   // frame rect: left, top, right, bottom
#define uWat vec4(p4, p5, p6, p7)    // time, texel x, texel y, amount
#define uGl vec3(p8, p9, p10)        // glint colour
float hashG(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wk(vec4 t) {
    if (t.a < 0.5) return 0.0;
    vec3 c = t.rgb / t.a;
    return step(0.045, c.g - c.r) * step(0.03, c.b - c.r) * step(c.g, 0.5);
}
void main(void) {
    vec4 t = texture2D(samplerFront, vTex);
    if (wk(t) < 0.5) { gl_FragColor = vec4(0.0); return; }
    vec2 px = floor(vTex / uWat.yz);
    vec2 off = vec2(sin(px.y * 0.55 + uWat.x * 2.1), cos(px.x * 0.45 + uWat.x * 1.7)) * uWat.yz;
    vec2 uv2 = clamp(vTex + off, uRect.xy, uRect.zw);
    vec4 t2 = texture2D(samplerFront, uv2);
    vec3 c = wk(t2) > 0.5 ? t2.rgb / t2.a : t.rgb / t.a;
    float rip = smoothstep(1.3, 1.9, sin(px.x * 0.4 + uWat.x * 1.9) + sin(px.y * 0.6 - uWat.x * 1.4));
    float h = hashG(px);
    float glint = step(0.965, h) * pow(max(sin(uWat.x * (2.0 + h * 3.0) + h * 30.0), 0.0), 5.0);
    c += uGl * (rip * 0.18 + glint * 0.9);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0) * t.a * uWat.w;
}`;
    // All silhouettes laid over the ground once, softened on medium/high.
    const COMP_FRAG = (quality) => `
precision mediump float;
#define BLUR ${quality >= 2 ? 1 : 0}
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform vec4 uShadow;  // shade rgb (what a full shadow multiplies the ground by), strength
uniform vec2 uPx;      // blur step in texture units
void main(void) {
    float a = texture2D(samplerFront, vTex).a;
#if BLUR
    a = a * 0.36 + 0.16 * (texture2D(samplerFront, vTex + vec2(uPx.x, 0.0)).a + texture2D(samplerFront, vTex - vec2(uPx.x, 0.0)).a
                         + texture2D(samplerFront, vTex + vec2(0.0, uPx.y)).a + texture2D(samplerFront, vTex - vec2(0.0, uPx.y)).a);
#endif
    a *= uShadow.a;
    // multiplied into the ground (blend ZERO, SRC_COLOR): each surface keeps
    // its own colour, only darker and a little cooler - snow gets grey-blue
    // shadows instead of brown ones
    gl_FragColor = vec4(mix(vec3(1.0), uShadow.rgb, a), 1.0);
}`;
    // The engine's own vertex shaders (GLWrap init): 2D, or 3D in front-to-back mode.
    const VERT2 = 'attribute highp vec2 aPos;\nattribute mediump vec2 aTex;\nvarying mediump vec2 vTex;\nuniform highp mat4 matP;\nuniform highp mat4 matMV;\nvoid main(void) {\n\tgl_Position = matP * matMV * vec4(aPos.x, aPos.y, 0.0, 1.0);\n\tvTex = aTex;\n}';
    const VERT3 = 'attribute highp vec3 aPos;\nattribute mediump vec2 aTex;\nvarying mediump vec2 vTex;\nuniform highp mat4 matP;\nuniform highp mat4 matMV;\nvoid main(void) {\n\tgl_Position = matP * matMV * vec4(aPos.x, aPos.y, aPos.z, 1.0);\n\tvTex = aTex;\n}';
    const GRADE_UNIFORMS = ['uGradeA', 'uGradeB', 'uGradeC', 'uRayA', 'uRayB', 'uRayCol', 'uLight', 'uScreen'];
    const PROGRAMS = {
        grade: { name: 'mdz_lighting', frag: GRADE_FRAG, uniforms: GRADE_UNIFORMS.concat(['uLights', 'uLightCol', 'uLightCount', 'uMask', 'samplerShade', 'uShade', 'samplerSun', 'uRayO', 'uCA', 'uNvg', 'uSkyA', 'uSkyO', 'uHurt', 'uRad', 'uArt']) },
        sil: { name: 'mdz_shadow_sil', frag: SIL_FRAG, uniforms: [] },
        comp: { name: 'mdz_shadow_comp', frag: COMP_FRAG, uniforms: ['uShadow', 'uPx'] },
        mask: { name: 'mdz_light_mask', frag: MASK_FRAG, uniforms: ['uTint', 'uAsAlpha'] },
        wet: { name: 'mdz_wet_ground', frag: WET_FRAG, uniforms: ['uWet', 'uPud', 'uSky', 'uRip', 'uRef', 'uRefCol', 'uRefS'] },
        shock: { name: 'mdz_shock', frag: SHOCK_FRAG, uniforms: ['uW0', 'uW1', 'uW2', 'uW3', 'uAsp', 'uPx'] },   // (round 56) explosions' shock rings
        pix: { name: 'mdz_fx_pixel', frag: PIX_FRAG, uniforms: ['uTint', 'uSteps'] },   // (round 56) the effects' pixel art
        cut: { name: 'mdz_fx_cut', frag: CUT_FRAG, uniforms: ['uRect', 'uSize', 'uCut', 'uBody', 'uChar'] },   // (round 56) headshot kills: bodies without heads (57: charred)
        haze: { name: 'mdz_fx_haze', frag: HAZE_FRAG, uniforms: ['uH', 'uHp', 'uHT', 'uPx'] },   // (round 57) heat haze, radiation shimmer
        blur: { name: 'mdz_fx_blur', frag: BLUR_FRAG, uniforms: ['uBlur'] },                     // (round 57) behind menus
        foggen: { name: 'mdz_fog_gen', frag: FOGGEN_FRAG, uniforms: ['uFogA', 'uFogB', 'uFogS', 'uClear'] },
        fogcomp: { name: 'mdz_fog_comp', frag: FOGCOMP_FRAG, uniforms: ['uFogC'] },
        sparkle: { name: 'mdz_snow_sparkle', frag: SPARKLE_FRAG, uniforms: ['uSpA', 'uSpB'] },
        frost: { name: 'mdz_frost', frag: FROST_FRAG, uniforms: ['uFrost', 'uRes'] },
        snowcap: { name: 'mdz_snowcap', frag: SNOWCAP_FRAG, uniforms: [], params: 10 },
        spritewater: { name: 'mdz_sprite_water', frag: SWATER_FRAG, uniforms: [], params: 11 },
        glow: { name: 'mdz_glow', frag: GLOW_FRAG, uniforms: ['uRect', 'uGlowA', 'uKey', 'uGlowCol'] },
        fly: { name: 'mdz_firefly', frag: FLY_FRAG, uniforms: ['uTint', 'uPix'] },
        shine: { name: 'mdz_shine', frag: SHINE_FRAG, uniforms: [], params: 11 },
        water: { name: 'mdz_water', frag: WATER_FRAG, uniforms: ['uWatA', 'uWatB', 'uWatC', 'uWatD', 'uGlint', 'uComp', 'uIce'] },
        visgen: { name: 'mdz_vision_gen', frag: VISGEN_FRAG, uniforms: [] },
        viscomp: { name: 'mdz_vision_comp', frag: VISCOMP_FRAG, uniforms: ['uVisA', 'uVisB', 'uVisC', 'uVisD', 'uVisL0', 'uVisL1', 'uVisL2', 'uVisL3'] },
        visobj: { name: 'mdz_vision_obj', frag: VISOBJ_FRAG, uniforms: ['uVisA', 'uVisB', 'uVisC', 'uVisD', 'uScr', 'samplerVis', 'uVisL0', 'uVisL1', 'uVisL2', 'uVisL3'] },   // (round 58c) bushes / trees in the dark
        aimcone: { name: 'mdz_aim_cone', frag: () => AIM_FRAG, uniforms: ['uAim', 'uAimB'] }
    };

    // Layers whose sprites cast shadows: things standing up in the world.
    // (Buildings keep the game's own drawn shadows; Survivors2 holds bodies
    // lying down; items and ground decals are flat.)
    const CASTERS = ['Trees', 'Forests', 'vehicles', 'Zeds', 'Obstacle_enviroment', 'Buildings_bg', 'Buildings',
        'player', 'player_pants', 'player_hands', 'player_clothing', 'player_vests', 'player_helmets', 'player_backpacks', 'player_weapons',
        'Survivors', 'S_pants', 'S_clothing', 's_vests', 's_helmets', 's_backpack', 's_weapons'];
    // A character is several sprites stacked in one box (body, pants, hands,
    // clothing...): they all take the lowest foot found at that spot.
    const PART_LAYERS = { player: 1, player_pants: 1, player_hands: 1, player_clothing: 1, player_vests: 1, player_helmets: 1, player_backpacks: 1, player_weapons: 1,
        Survivors: 1, S_pants: 1, S_clothing: 1, s_vests: 1, s_helmets: 1, s_backpack: 1, s_weapons: 1 };
    // the tap-to-move walk marker; doors (part of a building's wall), bridge
    // pieces (flat), quest icons, crash/city markers
    const NO_SHADOW_TYPES = { t506: 1, t349: 1, t977: 1, t828: 1, t404: 1, t344: 1, t434: 1, t974: 1 };
    // The game has no depth sorting: it moves scenery between Buildings_bg
    // (under the player) and Buildings (over the player) by where the LOCAL
    // player stands. So whether something casts can't follow its layer, or
    // shadows pop on and off as you walk round a car. A building's roof sits
    // exactly on its floor piece in Buildings_base, and that floor carries the
    // game's own drawn shadow (Buildings_shadows): those never cast ours.
    const FLIP_LAYERS = { Buildings: 1, Buildings_bg: 1 };
    // frames that are not a solid object: the generator's range ring, the
    // player's breath in the cold (it also changes every frame)
    // Glows are light, not objects: bot/companion lights, item light, tower
    // beam, car headlights (light_b- is a street lamp and stays)
    const NO_SHADOW_IMG = /^fadianji-sheet2|^player_breathe|^light_(?!b-)|^car_light/;
    // the blue night-vision tile of the NVG P45 item (added to the APK build's data.js)
    const NVG_P45_TILE = 't1433';
    const WALL_H = 50;      // height given to long top-down strips (walls, fences)
    const CAR_H = 22, BIG_VEHICLE_H = 30;   // cars are drawn from above: their shadow is their outline swept this high
    const BUILDING_H = 44;  // and so are building roofs
    // bullets, pellets, arrows, shells, the flare rocket: never a shadow
    const PROJECTILE_RE = /bullet|pellet|test_shell|arrow_bullet|flare_gun_rocket/;
    const CAR_RE = /^car_|^car\d_x|^kacar/;
    // round 10: lying flat - boats (the island travel boat t621 "b_exit": wooden / rubber / motor boat, its bridge; the arrival
    // boat) - a thin shadow under them instead of a standing one
    const FLAT_RE = /boat|^b_exit/, FLAT_H = 3;
    // (round 50, the user: "fix the tower shadow, it seems the tower is doubled") the radio tower is two sprites: its mast
    // (ee_radiotower_part2) and a ground plate (ee_radiotower: concrete, the mast's feet and its painted shadow). The plate stood up as a
    // caster threw a second lattice shadow beside the mast's: 'ground' = no shadow of its own (its painted one still cleared)
    const GROUND_RE = /^ee_radiotower-sheet/;
    // (round 50: "fix/update the shadows to adapt on ... the crashed drone") wrecks lying on the ground - the crashed helicopter, the
    // crashed Humvee - were 'stand' (a tall projected silhouette): they cast as cars (their outline swept low)
    // (round 52, the user: "the shadow on this ee_bpla-sheet0 which is floating") the crashed drone (ee_bpla) too: it stood as a tall
    // caster and its shadow fell far off its body - a wreck flat on its wings, lower than the helicopter (DRONE_H)
    // (round 61b) + the 3/4-view vehicle props that were stood up like trees (Typhoon, KV-2, cars of the easter-egg places)
    const WRECK_RE = /^heli_crash|^hammer_crash|^ee_bpla-sheet|^ee_(typhoon|kv2|bi_car|car_destroyed|chigur_car_\d|fallcar)-sheet/, WRECK_H = 26, DRONE_RE = /^ee_bpla-sheet/, DRONE_H = 20;
    // light-source shadows: people, zombies and animals only
    const ENTITY_CAST = Object.assign({ Zeds: 1, Survivors2: 1 }, PART_LAYERS);
    // casters that move by themselves: drawn every frame over the cached rest
    const DYN_LAYERS = Object.assign({ Zeds: 1, Survivors2: 1, vehicles: 1 }, PART_LAYERS);
    const imageName = inst => ((inst.mc && inst.mc.N && inst.mc.N.src) || '').split('/').pop();
    // (round 61) a build's own image rules (window.MDZ_CASTS, see tools/round61/patch-shader-casts.cjs) - checked first
    const CASTS = (typeof window !== 'undefined' && window.MDZ_CASTS) || null;
    const CAST_RE = [], CAST_BOX = [];
    if (CASTS) {
        for (const k of ['none', 'ground', 'flat', 'car', 'stand']) if (CASTS[k]) try { CAST_RE.push([k, new RegExp(CASTS[k])]); } catch (e) { }
        for (const [re, h] of Object.entries(CASTS.box || {})) try { CAST_BOX.push([new RegExp(re), +h]); } catch (e) { }
    }
    function casterKind(inst) {
        const t = inst.type;
        if (t.__mdzCast !== undefined) return t.__mdzCast;
        const n = imageName(inst);
        if (!n) return 'stand';   // not known yet: ask again next frame
        if (CAST_RE.length) for (const [k, re] of CAST_RE) if (re.test(n)) {
            const bx = CAST_BOX.find(e => e[0].test(n));
            t.__mdzBox = bx ? bx[1] : CAR_H;
            return (t.__mdzCast = k);
        }
        t.__mdzBox = DRONE_RE.test(n) ? DRONE_H : /^ee_(typhoon|kv2)-/.test(n) ? BIG_VEHICLE_H : WRECK_RE.test(n) ? WRECK_H : /btr|truck|hammer/.test(n) ? BIG_VEHICLE_H : CAR_H;
        // (round 10: "the shadow of the boat is detached from its object" - a boat lies flat on the water: stood up like a tree its
        // shadow slid off sideways at a low sun; 'flat' casts a thin shadow under it)
        return (t.__mdzCast = PROJECTILE_RE.test(n) ? 'none' : GROUND_RE.test(n) ? 'ground' : (CAR_RE.test(n) || WRECK_RE.test(n)) ? 'car' : FLAT_RE.test(n) ? 'flat' : 'stand');
    }
    const replacePainted = () => cfg.cleanShadows !== false;
    // (round 50) patch 97zw: {shells: {roof type: 1} of the airfield's / library buildings (their roof is not on the floor piece's point),
    // shadows: [type] their painted ground shadows (hidden with the game's own t347 while dynamic shadows replace painted ones)}
    const R50 = (typeof window !== 'undefined' && window.MDZ_R50) || {}, R50SH = R50.shells || null, R50SHADOWS = R50.shadows || [];

    // ---------------------------------------------------------------
    // Runtime access (2.3.3 obfuscated names, verified against c2runtime.js)
    //   runtime.H glwrap, .wa running layout, .X redraw flag
    //   layout.ua layers, layout.el() its render target
    //   layer.Ca/Da/Ha/Ga view left/top/right/bottom, .Lc() scale, .ib() angle
    //   glwrap: .T gl, .tb programs, .gj current program, .gp matP,
    //   .Vk create program, .hf flush batch, .ld switch program,
    //   .le set render target, .clear, .wc set texture, .wh set blend,
    //   .ay default blend, .Oe opacity, .Yv fullscreen quad, .dk quad,
    //   .Cd quad with a UV rect, .ke/.scale/.Kp/.translate/.Wd modelview,
    //   .td create empty texture, .deleteTexture
    //   layout.nb / layer.nb draw, layer.mq viewport update for a skipped layer
    //   sprite: .$n texture, .mc frame (.jk on a sheet, .Ct its UV rect),
    //   .Wb quad (eb,fb tl  Kb,Lb tr  yb,zb br  wb,xb bl), .la() refresh it
    // ---------------------------------------------------------------
    // round 15 (anti-cheat): the runtime fetched once (cr_getC2Runtime is guarded by mdzac.js: each read looks at who reads)
    let RT_ = null;
    const runtime = () => RT_ || (RT_ = (typeof window.cr_getC2Runtime === 'function' ? window.cr_getC2Runtime() : null));
    const glwOf = rt => rt && (rt.H || rt.glwrap) || null;
    const layoutOf = rt => rt && (rt.wa || rt.running_layout) || null;
    const layersOf = L => L && (L.ua || L.layers) || [];
    const instancesOf = t => t && (t.instances || t.q) || [];
    const typesOf = rt => rt && (rt.S || rt.types_by_index) || [];

    // (round 62) the railway bridge's types by their picture (tielu_qiao): 2.4.1 t1489, the Reimagined merge t1941 (Reimagined's own t1489
    // is a UI inset) - looked for every 2 s until found (it exists from island 5 on)
    function railBridgeTypes(rt) {
        const now = Date.now();
        if (S.rbRt !== rt || (!S.rbFound && now - (S.rbAt || 0) > 2000)) {
            S.rbRt = rt; S.rbAt = now;
            S.rbTypes = typesOf(rt).filter(t => t && t.q && t.q.length && /^tielu_qiao-/.test(imageName(t.q[0])));
            S.rbFound = S.rbTypes.length > 0;
        }
        return S.rbTypes || [];
    }
    const GLW_NEEDS = ['Vk', 'hf', 'ld', 'le', 'clear', 'wc', 'wh', 'ay', 'Oe', 'Yv', 'dk', 'Cd', 'ke', 'scale', 'Kp', 'translate', 'Wd', 'td', 'deleteTexture', 'OG'];

    const S = {
        installed: false, error: '', shadowError: '', frames: 0, shadowFrames: 0, shadowCount: 0,
        gradeDone: false, shadowDone: false, fs: null,
        progs: {}, texs: {},
        layoutRef: null, boundary: null, shadowBoundary: null, casters: [], playerLayer: null, nvgLayer: null,
        globals: null, globalsAt: 0, player: null, playerAt: 0,
        rain: 0, hour: 12, lastT: 0, t0: performance.now(),
        camX: null, camY: null, rayAcross: 0, rayAlong: 0,
        debug: false, debugDrawn: null, lastDrawn: [],
        wet: 0, snow: 0, snowing: false, winter: 0, cold: 0, flash: 0, strikeAt: 0, nextStrike: 0, wetError: '', waterError: '', waterTypes: null, waterDrawn: 0,
        qCap: 2, paceT: 0, paceSlow: 0, fpsAvg: 0,
        windT: 0, windNow: 0, windOff: false, windError: '', windTypesMarked: false, spriteHooked: false, tilemapHooked: false
    };

    function globalsList(rt) {
        if (!rt) return [];
        if (Array.isArray(rt.all_global_vars)) return rt.all_global_vars;
        for (const key of Object.keys(rt)) {
            const a = rt[key];
            if (Array.isArray(a) && a.length > 20 && a.every(v => v && typeof v.name === 'string' && Object.prototype.hasOwnProperty.call(v, 'data'))) return a;
        }
        return [];
    }
    function readGlobals(rt, now) {
        // Saves replace the records, so look them up again every couple of seconds.
        if (!S.globals || now - S.globalsAt > 2000) {
            const want = { Timer_ALL: 1, Timer_Hours: 1, Timer_Minutes: 1, Rain: 1, Player_temperature: 1, helpmenu_on: 1, Inventory_opened: 1, perkmenu_on: 1, menu_achieves_open: 1, perk_xieyue: 1, Current_zoom_lvl: 1, r70_lens: 1, inBunker: 1 };   // (round 73: + inBunker)   // (round 57e: + the zoom)   // (round 57b: + the Blood Moon)
            S.globals = {};
            for (const g of globalsList(rt)) if (want[g.name]) S.globals[g.name] = g;
            S.globalsAt = now;
        }
        return S.globals;
    }
    function bunkerNow(rt, now) { const g = readGlobals(rt, now); return !!(g.inBunker && +g.inBunker.data === 1); }   // (round 73)
    // (round 73) the rooms: the hour's brightness, none of its colour, no shafts, no fog, faint short contact shadows
    function bunkerLook(k) { const av = (k.tint[0] + k.tint[1] + k.tint[2]) / 3, lf = (k.lift[0] + k.lift[1] + k.lift[2]) / 3;
        return Object.assign({}, k, { tint: [av * 0.99, av, av * 1.02], lift: [lf, lf, lf], sat: Math.max(0.8, Math.min(1, k.sat)), rays: 0, fog: 0, shAlpha: Math.min(0.12, k.shAlpha), shLen: 0.2 }); }
    function gameHour(rt, now) {
        const g = readGlobals(rt, now);
        if (g.Timer_ALL && isFinite(+g.Timer_ALL.data)) return (((+g.Timer_ALL.data) % 1440) + 1440) % 1440 / 60;
        if (g.Timer_Hours) return (+g.Timer_Hours.data || 0) + (+(g.Timer_Minutes && g.Timer_Minutes.data) || 0) / 60;
        return 12;
    }
    // The local player (t193 moves; remote-player dolls are marked by the MP mod).
    function localPlayer(rt, now) {
        if (S.player && now - S.playerAt < 1000 && !S.player.dead) return S.player;
        S.playerAt = now; S.player = null;
        const t = typesOf(rt).find(x => x && x.name === 't193');
        for (const i of instancesOf(t)) if (i && !i.__mdzRemoteVisual && !i.__mdzHurtbox) { S.player = i; break; }
        return S.player;
    }
    function resolveLayers(L) {
        if (S.layoutRef === L) return;
        S.layoutRef = L; S.boundary = null; S.shadowBoundary = null; S.casters = []; S.playerLayer = null; S.nvgLayer = null;
        if (!L || L.name !== 'Map') return;
        const layers = layersOf(L), byName = n => layers.find(l => l.name === n) || null;
        // the grade runs right after the game's own lighting layers
        S.boundary = byName('Sunset_Dawn') || byName('Color_effect') || byName('night');
        // shadows go over the ground, items and building floors
        S.shadowBoundary = byName('Buildings_base_top') || byName('items_on_ground');
        // puddles go on the terrain only
        // the last ground layer before the ground details (grass, rocks, stumps
        // in ground_enviroment) - those, water, floors and items cover the wet
        {
            const ge = byName('ground_enviroment');
            S.wetBoundary = (ge && layers.filter(l => l.index < ge.index).pop()) || byName('asphalt');
        }
        // ripples and glints on what the Water layer drew
        S.waterBoundary = byName('Water');
        S.casters = CASTERS.map(byName).filter(Boolean);
        S.baseLayer = byName('Buildings_base');
        S.playerLayer = byName('player') || byName('Trees');
        S.entLayers = ENTITY_LAYERS.map(byName).filter(Boolean);
        S.groundLayer = byName('bg');
        S.printLayer = byName('sand') || S.groundLayer;
        S.treesLayer = byName('Trees');
        S.flySpots = null;
        S.nvgLayer = byName('nvg');
    }

    // ---------------------------------------------------------------
    // GL programs + textures
    // ---------------------------------------------------------------
    function buildProgram(glw, key) {
        const gl = glw.T, def = PROGRAMS[key], old = S.progs[key], q = Q();
        glw.hf(); // run everything queued against the current program first
        // (params: float uniforms p0.. the engine sets inside its draw batch)
        const ea = def.params ? Array.from({ length: def.params }, (_, i) => ['p' + i]) : [];
        const prog = glw.Vk({ src: def.frag(q), ea }, glw.Ya ? VERT3 : VERT2, def.name);
        // Vk leaves the new program bound; matP is otherwise only sent on resize.
        if (prog.Sw) gl.uniformMatrix4fv(prog.Sw, false, glw.gp);
        const loc = {};
        for (const u of def.uniforms) loc[u] = gl.getUniformLocation(prog.Gm, u);
        // put the engine's program back so its cached state is true again
        const cur = glw.gj || glw.tb[glw.Al] || glw.tb[0];
        if (cur) gl.useProgram(cur.Gm);
        let idx;
        if (old && glw.tb[old.idx] === old.prog) {
            idx = old.idx;
            if (glw.Al === idx) { glw.ld(0); glw.hf(); }
            glw.tb[idx] = prog;
            try { gl.deleteProgram(old.prog.Gm); } catch (e) {}
        } else {
            glw.tb.push(prog);
            idx = glw.tb.length - 1;
        }
        return (S.progs[key] = { prog, idx, loc, quality: q });
    }
    // quality in use: the chosen one, or lower while the game runs slow
    const Q = () => Math.max(0, Math.min(cfg.quality, S.qCap));
    // ---------------------------------------------------------------
    // Device tier from the GPU name. 0 Low, 1 Medium, 2 High.
    //   Adreno: 8xx, 720+ (SD 8 Gen 1+), 640+ (SD 855+) High; 620-630, 710, 618/619,
    //           530/540 Medium; older (610/612/613/616, 505-512, 3xx/4xx) Low
    //   Mali: Immortalis, G1-Ultra/Premium, G710+, G78 High; G610/G615, G68, G76/G77,
    //         G1-Pro Medium; G57, G52, G51, G31, G71/G72, T-series, 4xx Low
    //   Xclipse (Exynos), Maleoon (Kirin), Apple High; PowerVR BXM Medium, GE/GM Low
    //   desktop GPUs High (old Intel HD Medium); software rendering Low
    // then capped by memory (<= 2 GB Low, <= 3 GB Medium) and cores (phones with <= 4: Medium).
    // ---------------------------------------------------------------
    function gpuName(gl) {
        try {
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
        } catch (e) { return ''; }
    }
    function gpuTier(name) {
        const n = String(name || ''), N = n.toLowerCase();
        let m;
        if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render/.test(N)) return { tier: 0, family: 'software' };
        if ((m = N.match(/adreno[^0-9]*(\d{3})/))) {
            const v = +m[1];
            const t = v >= 800 ? 2 : v >= 720 ? 2 : v >= 700 ? (v >= 710 ? 1 : 0) : v >= 640 ? 2 : v >= 620 ? 1 : v >= 618 ? 1 : v >= 600 ? 0 : v >= 530 ? 1 : 0;
            return { tier: t, family: 'Adreno ' + v };
        }
        if (/immortalis/.test(N)) return { tier: 2, family: 'Immortalis' };
        if ((m = N.match(/mali-g1[- ]?(ultra|premium|pro)?/)) && !/mali-g1\d/.test(N)) return { tier: m[1] === 'pro' ? 1 : 2, family: 'Mali-G1' + (m[1] ? ' ' + m[1] : '') };
        if ((m = N.match(/mali-g(\d+)/))) {
            const v = +m[1];
            const t = v >= 710 ? 2 : v >= 610 ? 1 : v === 78 ? 2 : (v === 76 || v === 77 || v === 68) ? 1 : 0;
            return { tier: t, family: 'Mali-G' + v };
        }
        if (/mali/.test(N)) return { tier: 0, family: 'Mali (old)' };
        if (/xclipse/.test(N)) return { tier: 2, family: 'Xclipse' };
        if (/maleoon/.test(N)) return { tier: 2, family: 'Maleoon' };
        if (/powervr|img /.test(N)) return { tier: /bxm|dxt|cxt/.test(N) ? 1 : 0, family: 'PowerVR' };
        if (/apple/.test(N)) return { tier: 2, family: 'Apple' };
        if (/intel/.test(N)) return { tier: /hd graphics(?! 6)/.test(N) && !/uhd|iris|arc/.test(N) ? 1 : 2, family: 'Intel' };
        if (/nvidia|geforce|quadro|rtx|gtx|radeon|amd/.test(N)) return { tier: 2, family: /nvidia|geforce|rtx|gtx|quadro/.test(N) ? 'NVIDIA' : 'AMD' };
        return { tier: isMobile ? 1 : 2, family: 'unknown' };
    }
    function detectTier(gl) {
        const name = gpuName(gl), g = gpuTier(name);
        let tier = g.tier, why = g.family;
        const mem = +navigator.deviceMemory || 0, cores = +navigator.hardwareConcurrency || 0;
        if (mem && mem <= 2 && tier > 0) { tier = 0; why += ', ' + mem + ' GB'; }
        else if (mem && mem <= 3 && tier > 1) { tier = 1; why += ', ' + mem + ' GB'; }
        if (isMobile && cores && cores <= 4 && tier > 1) { tier = 1; why += ', ' + cores + ' cores'; }
        return { tier, gpu: name, family: g.family, why, mem, cores };
    }
    // Apply on first launch - and once for a saved setup that never changed
    // its quality or frame limit from the old defaults.
    function applyTier(info, force) {
        const untouched = cfg.quality === (isMobile ? 1 : 2) && cfg.fpsCap === (isMobile ? 60 : 0);
        if (!force && (cfg.tierDetected || !untouched)) { cfg.tierDetected = true; return false; }
        cfg.quality = info.tier;
        if (isMobile) cfg.fpsCap = [30, 45, 60][info.tier];
        cfg.tierDetected = true;
        S.qCap = 2; S.paceSlow = 0; S.fpsAvg = 0;
        saveCfg();
        console.log('[MDZ Lighting] device: ' + (info.gpu || '?') + ' -> ' + ['Low', 'Medium', 'High'][info.tier] + ' (' + info.why + ')');
        return true;
    }
    // Frame pacing on the Map: below ~40 fps for 6 s steps the quality down
    // one level (runtime only - the saved choice is untouched and a new
    // choice starts over). Frames after a pause or a hidden tab don't count.
    function paceQuality(now) {
        const dt = now - (S.paceT || now); S.paceT = now;
        if (!cfg.autoQuality || !(dt > 0) || dt > 250 || Q() <= 0) { if (dt > 250) S.paceSlow = 0; return; }
        S.fpsAvg = S.fpsAvg ? S.fpsAvg * 0.95 + (1000 / dt) * 0.05 : 1000 / dt;
        if (S.fpsAvg < 40) S.paceSlow += dt; else S.paceSlow = Math.max(0, S.paceSlow - dt);
        if (S.paceSlow > 6000) {
            S.qCap = Q() - 1; S.paceSlow = 0; S.fpsAvg = 0;
            console.log('[MDZ Lighting] running slow: quality ' + S.qCap);
        }
    }
    function program(glw, key) {
        const p = S.progs[key];
        if (!p || glw.tb[p.idx] !== p.prog || p.quality !== Q()) return buildProgram(glw, key);
        return p;
    }
    function texture(glw, key, w, h, linear) {
        const t = S.texs[key];
        if (t && t.w === w && t.h === h) return t.tex;
        if (t) { try { glw.deleteTexture(t.tex); } catch (e) {} }
        const tex = glw.td(w, h, !!linear, false, false);
        S.texs[key] = { tex, w, h };
        return tex;
    }

    // ---------------------------------------------------------------
    // Per-frame state, worked out once when the layout starts drawing
    // ---------------------------------------------------------------
    const wrap = (v, p) => ((v % p) + p) % p;
    const FOG_CELL = 360;   // world px per fog noise cell
    const RAY_BAND = 110;   // world px per shaft band
    function frameState(rt, now) {
        const dt = Math.min(0.1, Math.max(0, (now - (S.lastT || now)) / 1000)); S.lastT = now;
        const hour = cfg.hour !== null && cfg.hour !== undefined && isFinite(cfg.hour) ? +cfg.hour : gameHour(rt, now);
        S.hour = hour;
        const g = readGlobals(rt, now);
        // (round 73) inside a bunker ($inBunker): no sky, weather, sun or snow
        const inB = bunkerNow(rt, now);
        if (inB && !S.inB) { S.rain = 0; S.winter = 0; S.strikeAt = 0; S.flakes = []; S.flies = []; }
        S.inB = inB;
        const rainNow = !inB && cfg.weather && g.Rain && +g.Rain.data > 0 ? 1 : 0;
        S.rain += (rainNow - S.rain) * Math.min(1, dt * 0.5); // ease over a couple of seconds
        // Snow: on the winter island the game's Rain drops snow_ground (t489)
        // where it elsewhere drops rain_ground (t375). Looked up twice a second;
        // the last answer holds while nothing is falling.
        if (rainNow && now - (S.snowAt || 0) > 500) {
            S.snowAt = now;
            if (!S.fallTypes || S.fallTypesRt !== rt) {
                S.fallTypesRt = rt;
                const ts = typesOf(rt);
                S.fallTypes = { snow: ts.find(x => x && x.name === 't489') || null, rain: ts.find(x => x && x.name === 't375') || null };
            }
            const sn = instancesOf(S.fallTypes.snow).length, rn = instancesOf(S.fallTypes.rain).length;
            if (sn || rn) S.snowing = sn > rn;
        }
        S.snow += ((S.snowing ? 1 : 0) - S.snow) * Math.min(1, dt * 0.5);
        S.fall = S.snow * Math.min(1, S.rain * 1.3);   // (round 73) how hard it snows NOW (S.snow keeps the last kind of weather after it stops)
        // the ground soaks over ~20 s of rain and dries over ~60 s (snow makes no puddles)
        S.wet = clamp01(S.wet + (rainNow && !S.snowing ? dt / 20 : -dt / (S.snowing ? 15 : 60)));
        // lightning in heavy rain: a double flicker every 8-30 s
        const t = (now - S.t0) / 1000;
        let flash = 0;
        if (cfg.weather && cfg.lightning && S.rain > 0.6 && !S.snowing) {
            if (!S.nextStrike || S.nextStrike < t - 60) S.nextStrike = t + 6 + Math.random() * 18;
            if (t >= S.nextStrike) { S.strikeAt = t; S.nextStrike = t + 8 + Math.random() * 22; }
        }
        if (S.strikeAt) {
            const d = t - S.strikeAt;
            flash = d < 0 ? 0 : d < 0.07 ? 1 : d < 0.14 ? 0.25 : d < 0.22 ? 0.75 : 0.75 * Math.exp(-(d - 0.22) * 6);
            if (flash < 0.005) flash = 0;
        }
        S.flash = flash * (0.55 + 0.45 * lampAmount(hour));
        // the snow island (its ground is ground_lvl5_tilemap): winter eases in and out
        const pl = localPlayer(rt, now);
        S.winter += ((pl && !inB && inWinterRegion(rt, pl.x, pl.y) ? 1 : 0) - S.winter) * Math.min(1, dt * 0.6);
        if (S.winter < 0.002) S.winter = 0;
        // body temperature: the HUD's number, below 0 is cold ("I'm very cold" about -9)
        const temp = g.Player_temperature ? +g.Player_temperature.data : 0;
        S.temp = isFinite(temp) ? temp : 0;
        S.cold += (clamp01((-S.temp - 2) / 13) - S.cold) * Math.min(1, dt * 0.4);
        // (round 57) the Blood Moon ($perk_xieyue 1: the game's red night) and radiation (in a zone t1113, or the game's overlay t866)
        S.bloodMoon = (S.bloodMoon || 0) + (((!inB && g.perk_xieyue && +g.perk_xieyue.data === 1) ? 1 : 0) - (S.bloodMoon || 0)) * Math.min(1, dt * 0.5);
        try { S.radNow = (S.radNow || 0) + (radiationAt(rt, pl) - (S.radNow || 0)) * Math.min(1, dt * 1.5); } catch (e) { S.radNow = 0; }
        // (round 57e) the zoom ($Current_zoom_lvl): the screen's own effects follow it
        // (round 57f) its real range: 1 = the normal view and the nearest (the game's start value, the + button stops there),
        // 0.55 = the furthest out (the - button steps 0.05 while it is >= 0.6) - 57e took 0.6 as normal, so nothing faded
        { const zl = g.Current_zoom_lvl ? +g.Current_zoom_lvl.data : 1; S.zoomLvl = zl > 0.05 && isFinite(zl) ? zl : 1; }
        S.zoomK = Math.max(0.5, Math.min(2.2, 1 / S.zoomLvl));   // (1 at normal, 1.82 at the furthest out: the northern lights stronger)
        S.zoomFx = Math.max(0, Math.min(1, (S.zoomLvl - 0.65) / 0.3));   // (frost, radiation, hit blood, colour split: full at 0.95 - 1, half at 0.8, gone at 0.65 and below)
        try { updateHurt(rt, now, dt); } catch (e) { S.caAmt = 0; }
        return { now, dt, t: (now - S.t0) / 1000, hour, k: inB ? bunkerLook(lookAt(hour)) : lookAt(hour), dir: lightDir(hour), rain: S.rain };
    }
    // Colour split on a hit and at low blood. The player's blood is t181's
    // instance variable 15 (0-100: the game greys the screen by 50 - blood
    // below 50); a hit is the game's Hit_effect layout effect flashing on, or
    // the blood dropping.
    function updateHurt(rt, now, dt) {
        if (!(cfg.aberration > 0) && !(+cfg.screenFx > 0) && !(+cfg.gore > 0)) { S.caAmt = 0; return; }   // (round 57: hits also drive the screen blood and the trails)
        const me = localPlayer(rt, now);
        if (!S.body || now - S.bodyAt > 2000 || !S.body.cc) {
            S.bodyAt = now; S.body = null;
            let best = 1e9;
            for (const i of instancesOf(typesOf(rt).find(x => x && x.name === 't181'))) {
                if (!i || !i.cc || i.__mdzRemoteVisual) continue;
                const d = me ? Math.hypot(i.x - me.x, i.y - me.y) : 0;
                if (d < best) { best = d; S.body = i; }
            }
        }
        const b = S.body ? +S.body.cc[15] : NaN, blood = isFinite(b) ? b : null;
        const L = layoutOf(rt);
        let hitFx = 0;
        if (L && Array.isArray(L.Qa) && Array.isArray(L.ob)) {
            if (S.hitFxLayout !== L) { S.hitFxLayout = L; S.hitFxIdx = L.Qa.findIndex(e => e && e.name === 'Hit_effect'); }
            const pr = S.hitFxIdx >= 0 ? L.ob[S.hitFxIdx] : null;
            hitFx = pr ? +pr[0] || 0 : 0;
        }
        // (a drop of 3+ at once: slow drains - bleeding, cold, hunger - are not hits)
        const hit = (hitFx > 0.01 && !(S.hitFxLast > 0.01)) || (blood !== null && S.bloodLast !== null && S.bloodLast !== undefined && blood < S.bloodLast - 3);
        S.hitFxLast = hitFx; S.bloodLast = blood;
        if (hit) S.hitPulse = 1;
        S.hurtAmt = Math.max(0, (S.hurtAmt || 0) - dt / 1.6);
        if (hit) { try { hurtFrom(rt, me); } catch (e) {} }   // (round 57) blood on the side it came from, a trail
        S.hitPulse = Math.max(0, (S.hitPulse || 0) - dt / 0.7);   // lingers past the game's own grey hit flash (0.2 s)
        // low blood: from 45 down, full at 10; nothing once dead
        const low = blood !== null && blood > 0 ? clamp01((45 - blood) / 35) : 0;
        const t = (now - S.t0) / 1000;
        const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * (1.1 + 0.9 * low))), 6);   // a heartbeat, faster as it gets worse
        const amt = Math.min(2, cfg.aberration) * (0.011 * smooth(S.hitPulse) + 0.0065 * low * (0.45 + 0.55 * beat));
        S.caAmt = amt > 0.00002 ? amt : 0;
        S.blood = blood;
    }
    // Light sources: kind -> colour, radius (world px), flicker
    const LIGHT_KIND = {
        fire: { col: [1.0, 0.55, 0.18], r: 230, i: 1.0, flick: 0.22 },
        small: { col: [1.0, 0.62, 0.25], r: 150, i: 0.85, flick: 0.25 },
        flare: { col: [1.0, 0.22, 0.12], r: 330, i: 1.2, flick: 0.12 },
        flash: { col: [1.0, 0.78, 0.28], r: 95, i: 0.6, flick: 0.0, fade: true },
        headlight: { col: [1.0, 0.93, 0.78], r: 170, i: 0.95, flick: 0.0 },          // round 9: a car's headlights
        lamp: { col: [1.0, 0.78, 0.45], r: 200, i: 0.8, flick: 0.03 },
        beacon: { col: [1.0, 0.16, 0.10], r: 70, i: 0.9, flick: 0.0 },   // (oilrig-lights) a rig's red obstruction light
        blast: { col: [1.0, 0.70, 0.34], r: 340, i: 1.6, flick: 0.06, fade: true }        // (round 56) an explosion's flash
    };
    const LIGHT_TYPES = {
        t900: 'fire', t901: 'small', t262: 'fire', t284: 'fire', t902: 'fire', t904: 'fire', // flames, fireplaces, molotov
        // (round 28, the user: "campfires that are unlit shows a glow despite not even burning") t864 is the camps' cold fireplace with
        // its pot (ee_stalker_fireplace: never burns - a camp's fire is the flames t900 / t901 beside it) and t1018 the lighter
        // lying on the ground (an item): neither gives light any more
        t265: 'flare', t924: 'flare',       // flares
        t263: 'flash',                      // muzzle flash
        t1239: 'lamp'                       // built lamp (t1237 is the lamp lying as an item - never lit)
    };
    // Sources that exist unlit: only a lit one gives light.
    //  campfire kit t262: plays "on" either way; var0 = 1 once lit with matches
    //  lamp t1239: dianli() gives frame 1 (and spawns its t1240 glow) only
    //  while it stands on a generator whose var5 = 888 (running)
    const LIGHT_ON = {
        t262: i => Number((i.cc || i.instance_vars || [])[0]) === 1,
        t1239: i => Number(i.Y !== undefined ? i.Y : i.cur_frame) === 1
    };
    // how much the lights show: full at night, fading through dusk and dawn
    function lampAmount(h) {
        h = ((h % 24) + 24) % 24;
        if (h >= 21.5 || h < 4.5) return 1;
        if (h < 7.5) return 1 - smooth((h - 4.5) / 3);
        if (h >= 17.5) return smooth((h - 17.5) / 4);
        return 0;
    }
    const lightBuf = { pos: new Float32Array(48), col: new Float32Array(36), n: 0 };
    S.lightWorld = [];   // { x, y, r, s } of the lights in use this frame
    function gatherLights(rt, fs, vl, vt, spanX, spanY) {
        lightBuf.n = 0;
        S.lightWorld = [];
        S.lightsFrame = S.frameNo;
        // (round 57) lightning: a far light for the flash's moment - everything in view throws a long sharp shadow away from the strike
        if (cfg.lightningShadows !== false && (S.flash || 0) > 0.08 && cfg.shadows > 0 && spanX && spanY) {
            if (!S.boltDir || S.boltAt !== S.strikeAt) { S.boltAt = S.strikeAt; const a = Math.random() * 6.283; S.boltDir = [Math.cos(a), Math.sin(a)]; }
            S.lightWorld.push({ x: vl + spanX / 2 - S.boltDir[0] * 1400, y: vt + spanY / 2 - S.boltDir[1] * 1400, r: 6000, s: Math.min(1, S.flash * 1.3), bolt: true });
            S.bolts = (S.bolts || 0) + 1;
        }
        const amt = lampAmount(fs.hour) * cfg.lamps;
        if (amt < 0.01 || !spanX || !spanY) return;
        if (!S.lightTypes || S.lightTypesRt !== rt) {
            S.lightTypesRt = rt;
            S.lightTypes = typesOf(rt).filter(t => t && LIGHT_TYPES[t.name]).map(t => ({ t, kind: LIGHT_KIND[LIGHT_TYPES[t.name]], on: LIGHT_ON[t.name] }));
        }
        const cx = vl + spanX / 2, cy = vt + spanY / 2, found = [];
        for (const { t, kind, on } of S.lightTypes) for (const i of instancesOf(t)) {
            if (!i || !i.visible || !(i.opacity > 0.05)) continue;
            if (on && !on(i)) continue;
            const r = kind.r;
            if (i.x < vl - r || i.x > vl + spanX + r || i.y < vt - r || i.y > vt + spanY + r) continue;
            found.push({ i, kind, d: Math.hypot(i.x - cx, i.y - cy) });
        }
        // round 9 ("update the shaders to have effects on vehicles"): headlights - a pool 95 px ahead of a car that moved in the
        // last 3 s, in the way it went (the car sprites do not turn: their direction is their movement)
        if (cfg.carLights !== false) {
            const now = fs.t * 1000, ct = S.carTrack || (S.carTrack = new Map()), live = new Set();
            // (the vehicle family t1067: a parked car may sit on another layer than "vehicles")
            if (!S.carFam || S.carFamRt !== rt) { S.carFamRt = rt; const fam = typesOf(rt).find(t => t && t.name === 't1067'); S.carFam = fam && fam.fg ? fam.fg : []; }
            for (const T of S.carFam) for (const c of instancesOf(T)) {
                if (!c || window.MDZBell && MDZBell.noPush && MDZBell.noPush(c)) continue;   // (the body is often invisible: the car is drawn by its parts; a Bell has its own light)
                live.add(c.uid);
                let tr = ct.get(c.uid); if (!tr) { ct.set(c.uid, { x: c.x, y: c.y, dx: 1, dy: 0, t: -1e9 }); continue; }
                const mx = c.x - tr.x, my = c.y - tr.y, md = Math.hypot(mx, my);
                if (md > 1.5 && md < 200) { tr.dx = mx / md; tr.dy = my / md; tr.t = now; }
                tr.x = c.x; tr.y = c.y;
                if (now - tr.t > 3000) continue;
                const hx = c.x + tr.dx * 95, hy = c.y + tr.dy * 95, r = LIGHT_KIND.headlight.r;
                if (hx < vl - r || hx > vl + spanX + r || hy < vt - r || hy > vt + spanY + r) continue;
                found.push({ i: { x: hx, y: hy, opacity: 1 }, kind: LIGHT_KIND.headlight, d: Math.hypot(hx - cx, hy - cy) });
            }
            for (const k of ct.keys()) if (!live.has(k)) ct.delete(k);
        }
        // (round 56) explosions' flash: first in line (d = 0) while it lasts
        if (+cfg.blasts > 0) for (const f of S.fxFlash || []) if (!f.small) found.push({ i: { x: f.x, y: f.y, opacity: Math.max(0, 1 - f.age / f.life) }, kind: LIGHT_KIND.blast, d: 0 });
        // (oilrig-lights) the OilRig sites' floodlights, flare and beacons (mdz_oilrig.js MDZOilRig.lightsIn)
        if (window.MDZBell && typeof MDZBell.lightsIn === 'function') try { for (const L of MDZBell.lightsIn(vl, vt, spanX, spanY)) found.push({ i: { x: L.x, y: L.y, opacity: L.a }, kind: LIGHT_KIND[L.kind] || LIGHT_KIND.lamp, d: Math.hypot(L.x - cx, L.y - cy) }); } catch (e) { }   // (bell) the Bell 47G's beacon and ground light
        // (round 79 Q27) the road lamps (mdz_props.js MDZProps.lightsIn)
        if (window.MDZProps && typeof MDZProps.lightsIn === 'function') try { for (const L of MDZProps.lightsIn(vl, vt, spanX, spanY)) found.push({ i: { x: L.x, y: L.y, opacity: L.a }, kind: LIGHT_KIND[L.kind] || LIGHT_KIND.lamp, d: Math.hypot(L.x - cx, L.y - cy) }); } catch (e) { }
        if (window.MDZOilRig && typeof MDZOilRig.lightsIn === 'function') try { for (const L of MDZOilRig.lightsIn(vl, vt, spanX, spanY)) found.push({ i: { x: L.x, y: L.y, opacity: L.a }, kind: LIGHT_KIND[L.kind] || LIGHT_KIND.lamp, d: Math.hypot(L.x - cx, L.y - cy) }); } catch (e) { }
        found.sort((a, b) => a.d - b.d);
        const max = Q() >= 1 ? 12 : 8;
        for (const f of found.slice(0, max)) {
            const k = f.kind, j = lightBuf.n;
            // flicker: two quick waves, phase from the position so fires differ
            const ph = f.i.x * 0.37 + f.i.y * 0.11;
            const fl = 1 - k.flick * (0.5 + 0.5 * Math.sin(fs.t * 9.1 + ph)) * (0.6 + 0.4 * Math.sin(fs.t * 23.7 + ph * 1.7));
            lightBuf.pos[j * 4] = (f.i.x - vl) / spanX;
            lightBuf.pos[j * 4 + 1] = (f.i.y - vt) / spanY;
            lightBuf.pos[j * 4 + 2] = k.r * (0.94 + 0.06 * fl) / spanY;
            lightBuf.pos[j * 4 + 3] = k.i * amt * fl * (k.fade ? Math.min(1, f.i.opacity) : 1);
            lightBuf.col[j * 3] = k.col[0]; lightBuf.col[j * 3 + 1] = k.col[1]; lightBuf.col[j * 3 + 2] = k.col[2];
            lightBuf.n++;
            // (12-23, the players: "fps drops during night near street lights") sk: the strength the dynamic shadow cache hashes - a steady
            // light (lamps flicker 3 %, headlights, beacons) without its flicker, so a still scene under a road lamp is drawn once, not every
            // frame; fires, flares and fading flashes keep their live value (their flickering shadows move)
            const steady = k.flick < 0.1 && !k.fade;
            S.lightWorld.push({ x: f.i.x, y: f.i.y, r: k.r, s: lightBuf.pos[j * 4 + 3], sk: steady ? Math.round(k.i * amt * 20) / 20 : lightBuf.pos[j * 4 + 3] });
        }
        // (round 56) the flashlight (t1122: the beam's picture, pinned to its holder and turned with them - inst.u its angle, its
        // origin at the holder): a light for the SHADOWS only, a cone along the beam (the light mask draws the beam itself)
        if (cfg.flashShadows !== false) {
            if (!S.torchType || S.torchTypeRt !== rt) { S.torchTypeRt = rt; S.torchType = typesOf(rt).find(t => t && t.name === 't1122') || null; }
            S.torches = 0;
            const seenT = new Set();   // (beams on top of each other are one light: the game's spawn rule can leave copies)
            for (const i of instancesOf(S.torchType)) {
                if (!i || !i.visible || !(i.opacity > 0.05)) continue;
                const len = Math.abs(i.width || 0), wid = Math.abs(i.height || 0);
                if (len < 20 || i.x < vl - len || i.x > vl + spanX + len || i.y < vt - len || i.y > vt + spanY + len) continue;
                const key = Math.round(i.x / 4) + ',' + Math.round(i.y / 4) + ',' + Math.round((i.u || 0) * 20);
                if (seenT.has(key) || S.torches >= 4) continue;
                seenT.add(key);
                const a = i.u || 0, half = Math.min(1.1, Math.atan2(wid / 2, len) * 1.2);
                S.lightWorld.push({ x: i.x, y: i.y, r: len * 1.05, s: Math.min(1, amt * 1.1), cone: { ux: Math.cos(a), uy: Math.sin(a), cos: Math.cos(half) } });
                S.torches++;
            }
        }
    }
    function gradeValues(rt, glw, fs) {
        const { k, t, dt, dir, rain: r, now } = fs;
        const pl = S.playerLayer;
        const vl = pl ? pl.Ca : 0, vt = pl ? pl.Da : 0;
        const spanX = pl ? (pl.Ha - pl.Ca) : glw.width, spanY = pl ? (pl.Ga - pl.Da) : glw.height;

        // colour
        // overcast: rain greys, snow whitens
        const sw = S.snow || 0;
        const tint = k.tint.map((v, i) => lerp(v, lerp([0.90, 0.95, 1.0][i], [0.97, 1.0, 1.05][i], sw), r * 0.5));
        const sat = k.sat * (1 - 0.35 * r);
        // (round 57) the Blood Moon: the night's moonlight turns red (the game's own red overlay is on top of it)
        const bm = (S.bloodMoon || 0) * lampAmount(fs.hour) * Math.min(1, +cfg.sky || 0);
        if (bm > 0.001) { const av = (tint[0] + tint[1] + tint[2]) / 3; for (let j = 0; j < 3; j++) tint[j] = lerp(tint[j], [1.35, 0.6, 0.55][j] * av, bm * 0.8); }
        // shafts: the camera's movement is added up along the band axes (not
        // its absolute position - that would make the bands race sideways as
        // the sun angle turns through the day), wrapped every 64 bands
        const perp = [-dir[1], dir[0]];
        const cx = vl + spanX / 2, cy = vt + spanY / 2;
        if (S.camX !== null) {
            const dx = cx - S.camX, dy = cy - S.camY;
            if (Math.abs(dx) + Math.abs(dy) < 3000) { // not a teleport
                S.rayAcross = wrap(S.rayAcross + (dx * perp[0] + dy * perp[1]) / RAY_BAND, 64);
                S.rayAlong = wrap(S.rayAlong + (dx * dir[0] + dy * dir[1]) / (RAY_BAND * 4), 64);
            }
        }
        S.camX = cx; S.camY = cy;
        S.rayAlong = wrap(S.rayAlong + dt * 0.04, 64);
        const across = wrap(S.rayAcross + Math.sin(t * 0.07) * 0.35, 64), along = S.rayAlong;
        const rays = k.rays * cfg.rays * (1 - r);
        // player light
        let lx = 0.5, ly = 0.5;
        const p = localPlayer(rt, now);
        if (p && pl && spanX && spanY) { lx = (p.x - vl) / spanX; ly = (p.y - vt) / spanY; }
        // night vision paints its own green: keep only a hint of the grade
        if (S.lightsFrame !== S.frameNo) gatherLights(rt, fs, vl, vt, spanX, spanY);
        let mixAmt = clamp01(cfg.strength);
        // the game's NVG tile is t707; the P45 item (APK build) adds a blue tile t1433
        let nvgOn = false, p45On = false;
        if (S.nvgLayer) for (const i of instancesOf(S.nvgLayer)) {
            if (!i || !i.visible || !i.type) continue;
            if (i.type.name === 't707') nvgOn = true;
            else if (i.type.name === NVG_P45_TILE) { nvgOn = true; p45On = true; }
        }
        S.nvgNow = (S.nvgNow || 0) + ((nvgOn ? 1 : 0) - (S.nvgNow || 0)) * Math.min(1, (fs.dt || 0.016) * 6);
        if (nvgOn) S.nvgP45 = p45On ? 1 : 0;   // the tint follows the goggles last seen on
        if (S.nvgNow < 0.002) S.nvgNow = 0;
        // (round 70) native lens: data.js $r70_lens (1 NVG / P45, 2 GPNVG-18, 3 Maska visor) - the game's own mask draws the tubes
        { const g70 = readGlobals(rt, now); S.lens70 = g70.r70_lens ? (+g70.r70_lens.data || 0) : 0; }
        // our own look replaces the game's green; with it off, the game's shows
        // through a lighter grade as before
        if (nvgOn && !(cfg.nvg > 0)) mixAmt *= 0.25;

        return {
            uGradeA: [tint[0], tint[1], tint[2], k.exp],
            uGradeB: [k.lift[0], k.lift[1], k.lift[2], sat],
            uGradeC: [k.con, k.vig * cfg.vignette, k.grain * cfg.grain, wrap(Math.floor(t * 24) * 7.13, 64)],
            uRayA: [across, along, dir[0], dir[1]],
            uRayB: [rays * (window.MDZBell && MDZBell.rayMul >= 0 ? MDZBell.rayMul : 1), spanX, spanY, RAY_BAND],
            uRayCol: bm > 0.001 ? k.rayCol.map((v, j) => lerp(v, [1, 0.25, 0.2][j], bm)) : k.rayCol,
            uLight: [lx, ly, 0.30, k.pool * cfg.light],
            uScreen: [glw.width / Math.max(1, glw.height), 1, mixAmt, 0]
        };
    }

    // ---------------------------------------------------------------
    // Where a sprite really touches the ground: most images have a few empty
    // rows under the foot (10 px under the common tree), and the shadow has to
    // start at the foot, not at the bottom of the image. Measured once per
    // animation frame from the frame's own image (frame.N, sheet offset
    // Wj/Xj) and kept on the frame; only a few new frames per draw so a busy
    // scene never hitches. Until measured (or if the image cannot be read)
    // the bottom of the image is used.
    // ---------------------------------------------------------------
    const FOOT_SCANS_PER_FRAME = 12;
    let footBudget = 0, footCanvas = null, footCtx = null;
    function footGap(frame) {
        const known = frame.__mdzFoot;
        if (known !== undefined) return known;
        if (footBudget <= 0) return 0;
        footBudget--;
        let gap = 0;
        try {
            const img = frame.N, w = frame.width | 0, h = frame.height | 0;
            if (img && w > 0 && h > 0 && w * h <= 1 << 20) {
                if (!footCanvas) { footCanvas = document.createElement('canvas'); footCtx = footCanvas.getContext('2d', { willReadFrequently: true }); }
                footCanvas.width = w; footCanvas.height = h;
                footCtx.clearRect(0, 0, w, h);
                footCtx.drawImage(img, frame.jk ? frame.Wj : 0, frame.jk ? frame.Xj : 0, w, h, 0, 0, w, h);
                const d = footCtx.getImageData(0, 0, w, h).data;
                let y = h - 1;
                // the solid art: a painted shadow (alpha 89-115) is not the foot
                search: for (; y >= 0; y--) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 140) break search;
                gap = y < 0 ? 0 : (h - 1 - y) / h;
            }
        } catch (e) { gap = 0; } // unreadable image: keep the image bottom
        frame.__mdzFoot = gap;
        return gap;
    }
    // Where a sprite's bulk starts above its foot (the crown of a tree, the
    // platform of a tower), as a fraction of the frame height; 0 for things
    // that are solid down to the ground (people, rocks, bushes).
    function crownGap(frame) {
        const known = frame.__mdzCrown;
        if (known !== undefined) return known;
        if (footBudget <= 0) return 0;
        footBudget--;
        let crown = 0;
        try {
            const img = frame.N, w = frame.width | 0, h = frame.height | 0;
            if (img && w > 0 && h > 0 && w * h <= 1 << 20) {
                if (!footCanvas) { footCanvas = document.createElement('canvas'); footCtx = footCanvas.getContext('2d', { willReadFrequently: true }); }
                footCanvas.width = w; footCanvas.height = h;
                footCtx.clearRect(0, 0, w, h);
                footCtx.drawImage(img, frame.jk ? frame.Wj : 0, frame.jk ? frame.Xj : 0, w, h, 0, 0, w, h);
                const d = footCtx.getImageData(0, 0, w, h).data;
                // Where the mass is: the crown bottom is the row above which 85% of
                // the solid pixels lie. Works for a lone tree (thin trunk) and for
                // a cluster (tree_block: trunks spread across the width, pines'
                // lower branches, grass tufts at the foot) alike.
                const cnt = new Array(h).fill(0);
                let tot = 0, footRow = -1;
                for (let y = 0; y < h; y++) {
                    let n = 0;
                    for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 140) n++;
                    cnt[y] = n; tot += n;
                    if (n) footRow = y;
                }
                if (footRow > 0 && tot > 40) {
                    let acc = 0, y = 0;
                    for (; y < h; y++) { acc += cnt[y]; if (acc >= tot * 0.85) break; }
                    const c = (footRow - y) / h;
                    crown = c > 0.1 ? c : 0;
                }
            }
        } catch (e) { crown = 0; }
        frame.__mdzCrown = crown;
        return crown;
    }

    // ---------------------------------------------------------------
    // Wind. Chosen plants - sprites by type, and tiles of the ground
    // tilemap by tile id - are drawn as a stack of thin strips instead of one
    // quad. Each strip slides sideways by a weight that is 0 at the foot and
    // grows towards the top (a height "weight paint", weight = h^pow), so
    // trunks stay put while crowns and grass tips bend. Neighbours share one
    // travelling wave with slow gusts, stronger in rain. A swaying sprite's
    // shadow bends the same way.
    // ---------------------------------------------------------------
    const SWAY_SPRITES = {
        // tree_leaves, tree_leaves_2, tree_leaves_new2, tree_leaves_new3, tree_block,
        // ee_predator_tree, ee_strange_tree / tree_pine, tree_pine2 / berry_bush
        t207: 'tree', t209: 'tree', t577: 'tree', t581: 'tree', t210: 'tree', t972: 'tree', t699: 'tree',
        t184: 'pine', t576: 'pine',
        t296: 'berry',
        t559: 'crop', t560: 'crop', t561: 'crop'   // garden: pepper, squash, tomato
    };
    // ground_enviroment_tilemap.png (30 px tiles, 5 per row): grass tufts,
    // tall grass and reeds, red flowers, green bushes, snowy bushes
    const SWAY_TILEMAP = 't230';
    const SWAY_TILES = { 22: 'grass', 46: 'grass', 50: 'grass', 60: 'grass', 61: 'grass', 62: 'grass', 25: 'reed', 36: 'reed', 32: 'flower',
        26: 'bush', 27: 'bush', 28: 'bush', 29: 'bush', 75: 'snowbush', 76: 'snowbush', 77: 'snowbush', 78: 'snowbush' };
    //   per100 px of sway at the top per 100 px of height (sprites), px (tiles),
    //   strips, pow (how much the top bends over the bottom), speed
    const SWAY_KIND = {
        tree: { per100: 2.6, strips: 6, pow: 2.0, speed: 0.8 },
        pine: { per100: 2.0, strips: 6, pow: 2.2, speed: 0.75 },
        berry: { per100: 5.0, strips: 3, pow: 1.4, speed: 1.1 },
        crop: { per100: 6.0, strips: 3, pow: 1.4, speed: 1.25 },
        grass: { px: 1.8, strips: 3, pow: 1.3, speed: 1.4 },
        reed: { px: 2.4, strips: 4, pow: 1.5, speed: 1.2 },
        flower: { px: 1.6, strips: 3, pow: 1.3, speed: 1.3 },
        bush: { px: 1.3, strips: 3, pow: 1.4, speed: 1.0 },
        snowbush: { px: 0.6, strips: 3, pow: 1.4, speed: 0.9 }
    };
    function windWave(x, y, speed) {
        const s = S.windT * speed;
        const wave = Math.sin(s * 1.9 + x * 0.013 + y * 0.005) * 0.55 + Math.sin(s * 3.3 + x * 0.029 - y * 0.011) * 0.2;
        const gust = 0.5 + 0.5 * Math.sin(s * 0.37 + x * 0.0019 - y * 0.0011);
        return (0.3 + wave) * (0.45 + 0.55 * gust); // leans downwind, wobbles, gusts roll across
    }
    // (a tile kind - px - on a sprite: the foliage cover sprites, round 25, sway as their tiles did)
    const swaySprite = (inst, kind, hh) => (kind.per100 ? Math.max(1, kind.per100 * hh / 100) : kind.px) * S.windNow * windWave(inst.x, inst.y, kind.speed) + bendExtra(inst.x, inst.y, kind, hh);   // (round 57: + pushed / shaken)
    // round 25 (Native MP patch 97g): the bushes, tall grass and reeds are cover sprites now (one type, MDZNet marks it
    // __mdzFolSway; its frame = the tile: 0 tall grass 25, 1-4 bushes 26-29, 5 cattails 36, 6-9 snowy bushes 75-78)
    const FOL_SWAY = ['reed', 'bush', 'bush', 'bush', 'bush', 'reed', 'snowbush', 'snowbush', 'snowbush', 'snowbush'];
    const swayOf = inst => inst && inst.type && (inst.type.__mdzSway || (inst.type.__mdzFolSway && SWAY_KIND[FOL_SWAY[inst.__mdzFolFrame | 0]])) || null;
    // Draws quad P (tl, tr, br, bl as x,y) textured by UV (same order) as n
    // strips from top to bottom; map(x, y, h) puts each strip corner, h being
    // its height up the image (0 at the bottom edge, 1 at the top edge).
    const PT = [0, 0];
    function drawStrips(glw, P, UV, n, flipped, map) {
        let pLx = 0, pLy = 0, pRx = 0, pRy = 0, pLu = 0, pLv = 0, pRu = 0, pRv = 0;
        for (let i = 0; i <= n; i++) {
            const a = i / n, h = flipped ? a : 1 - a;
            const lu = UV[0] + (UV[6] - UV[0]) * a, lv = UV[1] + (UV[7] - UV[1]) * a;
            const ru = UV[2] + (UV[4] - UV[2]) * a, rv = UV[3] + (UV[5] - UV[3]) * a;
            map(P[0] + (P[6] - P[0]) * a, P[1] + (P[7] - P[1]) * a, h); const Lx = PT[0], Ly = PT[1];
            map(P[2] + (P[4] - P[2]) * a, P[3] + (P[5] - P[3]) * a, h); const Rx = PT[0], Ry = PT[1];
            if (i) glw.OG(pLx, pLy, pRx, pRy, Rx, Ry, Lx, Ly, pLu, pLv, pRu, pRv, ru, rv, lu, lv);
            pLx = Lx; pLy = Ly; pRx = Rx; pRy = Ry; pLu = lu; pLv = lv; pRu = ru; pRv = rv;
        }
    }
    const FULL_UV = [0, 0, 1, 0, 1, 1, 0, 1];
    function uvOf(frame) {
        const r = frame.jk && frame.Ct;
        return r ? [r.left, r.top, r.right, r.top, r.right, r.bottom, r.left, r.bottom] : FULL_UV;
    }
    function quadOf(inst, ox, oy) {
        const q = inst.Wb;
        return [q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy];
    }
    // Sprite.nb, bent: same texture, opacity and pixel snapping as the engine's.
    function drawSwaySprite(inst, glw, kind) {
        glw.wc(inst.$n);
        glw.Oe(inst.opacity);
        const rt = runtime(), snap = rt && rt.vc;
        const off = swaySprite(inst, kind, Math.abs(inst.height)), pw = kind.pow;
        drawStrips(glw, quadOf(inst, snap ? Math.round(inst.x) - inst.x : 0, snap ? Math.round(inst.y) - inst.y : 0), uvOf(inst.mc), kind.strips, inst.height < 0,
            (x, y, h) => { PT[0] = x + off * Math.pow(h, pw); PT[1] = y; });
    }
    // Tilemap.nb (c2runtime, tilemap instance) redone with swaying tiles: same
    // chunk walk, culling, per-tile textures (type.Ph) and flip handling; a
    // run of identical tiles is split so each tile bends on its own.
    const TILE_ID = 0x1FFFFFFF;
    const TILE_RECT = { left: 0, top: 0, right: 1, bottom: 1 };
    function drawSwayTilemap(tm, glw) {
        if (tm.jc <= 0 || tm.ic <= 0) return;
        tm.type.Ps(tm.jc, tm.ic, tm.Kt, tm.Mt, tm.Lt, tm.Nt, tm.Ne);
        if (tm.width !== tm.eg || tm.height !== tm.dg) { tm.om = true; tm.Pp(); tm.Os(); tm.eg = tm.width; tm.dg = tm.height; }
        glw.Oe(tm.opacity);
        const tex = tm.type.Ph, layer = tm.C, vl = layer.Ca, vt = layer.Da, vr = layer.Ha, vb = layer.Ga;
        const rt = runtime();
        let gx = tm.x, gy = tm.y;
        if (rt && rt.vc) { gx = Math.round(gx); gy = Math.round(gy); }
        const cw = tm.Xb * tm.jc, chh = tm.lc * tm.ic;
        const c1 = Math.floor((vr - gx) / cw), r0 = Math.floor((vt - gy) / chh), r1 = Math.floor((vb - gy) / chh);
        for (let cx = Math.floor((vl - gx) / cw); cx <= c1; ++cx) for (let cy = r0; cy <= r1; ++cy) {
            const chunk = tm.kr(cx, cy);
            if (!chunk) continue;
            chunk.Xl();
            for (const r of chunk.Ec) {
                if (r.id === -1) continue;
                const k = r.Ta, x0 = k.left + gx, y0 = k.top + gy, x1 = k.right + gx, y1 = k.bottom + gy;
                if (x0 > vr || x1 < vl || y0 > vb || y1 < vt) continue;
                glw.wc(tex[r.gq]);
                let fr = (x1 - x0) / tm.jc, fb = (y1 - y0) / tm.ic;
                const kind = SWAY_KIND[SWAY_TILES[r.id & TILE_ID]];
                if (!kind && !r.uv) { TILE_RECT.right = fr; TILE_RECT.bottom = fb; glw.Cd(x0, y0, x1, y0, x1, y1, x0, y1, TILE_RECT); continue; }
                // corner UVs exactly as the engine works them out for flipped tiles
                if (r.uv && r.jj) { const z = fr; fr = fb; fb = z; }
                let A = 0, J = 0, G = fr, V = 0, R = fr, O = fb, X = 0, Hh = fb, z;
                if (r.uv) {
                    if (r.jj) { z = X; X = G; G = z; z = Hh; Hh = V; V = z; }
                    if (r.il) { z = A; A = G; G = z; z = J; J = V; V = z; z = X; X = R; R = z; z = Hh; Hh = O; O = z; }
                    if (r.$m) { z = A; A = X; X = z; z = J; J = Hh; Hh = z; z = G; G = R; R = z; z = V; V = O; O = z; }
                }
                if (!kind) { glw.OG(x0, y0, x1, y0, x1, y1, x0, y1, A, J, G, V, R, O, X, Hh); continue; }
                // split the run into single tiles, each bending from its own foot
                const nx = Math.max(1, Math.round((x1 - x0) / tm.jc)), ny = Math.max(1, Math.round((y1 - y0) / tm.ic));
                const bl = (c0, c1_, c2, c3, u, v) => (c0 * (1 - u) + c1_ * u) * (1 - v) + (c3 * (1 - u) + c2 * u) * v;
                for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
                    const u0 = tx / nx, u1 = (tx + 1) / nx, v0 = ty / ny, v1 = (ty + 1) / ny;
                    const P = [x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v0,
                               x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1, x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v1];
                    const UV = [bl(A, G, R, X, u0, v0), bl(J, V, O, Hh, u0, v0), bl(A, G, R, X, u1, v0), bl(J, V, O, Hh, u1, v0),
                                bl(A, G, R, X, u1, v1), bl(J, V, O, Hh, u1, v1), bl(A, G, R, X, u0, v1), bl(J, V, O, Hh, u0, v1)];
                    const off = kind.px * S.windNow * windWave(P[0], P[1], kind.speed) + bendExtra(P[0] + 15, P[1] + 24, kind, 30), pw = kind.pow;   // (round 57: + pushed / shaken)
                    if (off === 0) { glw.OG(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], UV[0], UV[1], UV[2], UV[3], UV[4], UV[5], UV[6], UV[7]); continue; }
                    drawStrips(glw, P, UV, kind.strips, false, (x, y, h) => { PT[0] = x + off * Math.pow(h, pw); PT[1] = y; });
                }
            }
        }
    }
    // Corner UVs of a tilemap run exactly as the engine works them out for
    // flipped tiles: [tl u,v, tr u,v, br u,v, bl u,v].
    function runUV(r, fr, fb) {
        if (r.uv && r.jj) { const z = fr; fr = fb; fb = z; }
        let A = 0, J = 0, G = fr, V = 0, Rr = fr, O = fb, X = 0, Hh = fb, z;
        if (r.uv) {
            if (r.jj) { z = X; X = G; G = z; z = Hh; Hh = V; V = z; }
            if (r.il) { z = A; A = G; G = z; z = J; J = V; V = z; z = X; X = Rr; Rr = z; z = Hh; Hh = O; O = z; }
            if (r.$m) { z = A; A = X; X = z; z = J; J = Hh; Hh = z; z = G; G = Rr; Rr = z; z = V; V = O; O = z; }
        }
        return [A, J, G, V, Rr, O, X, Hh];
    }
    // Hooked lazily: the Sprite and Tilemap classes are only reachable
    // through an instance, and the plants only exist on the Map.
    function hookWind(rt) {
        const types = typesOf(rt);
        if (!S.windTypesMarked) {
            let marked = 0;
            for (const t of types) if (t && SWAY_SPRITES[t.name]) { t.__mdzSway = SWAY_KIND[SWAY_SPRITES[t.name]]; marked++; }
            if (marked) S.windTypesMarked = true;
        }
        if (!S.spriteHooked) {
            // any sprite gives the Sprite class (all sprites share one prototype)
            let inst = null;
            for (const name of Object.keys(SWAY_SPRITES)) { const i = instancesOf(types.find(x => x && x.name === name))[0]; if (i && i.Wb && i.mc) { inst = i; break; } }
            if (!inst) for (const t of types) { const i = instancesOf(t)[0]; if (i && i.Wb && i.mc && typeof i.nb === 'function') { inst = i; break; } }
            if (inst) {
                const proto = Object.getPrototypeOf(inst), orig = proto.nb;
                if (typeof orig === 'function') {
                    const drawSprite = function (glw) {
                        const kind = (S.windNow > 0 || S.bendOn) && swayOf(this);
                        let bent = false;
                        if (kind && this.Wb && this.mc && this.$n) {
                            try { drawSwaySprite(this, glw, kind); bent = true; }
                            catch (e) { S.windError = String(e && e.message || e); S.windOff = true; }
                        }
                        if (!bent) orig.apply(this, arguments);
                        if (S.extras && S.inMapDraw && this.mc && this.$n && this.Wb && this.C && EXTRA_LAYERS[this.C.name] && !S.extrasError &&
                            !(this.type.qa && this.type.qa.length)) {
                            const x = extrasOf(this.mc);
                            if (x) {
                                try { drawExtras(this, glw, x, bent ? kind : null); }
                                catch (e) {
                                    S.extrasError = String(e && e.message || e);
                                    try { glw.hf(); glw.ld(0); glw.ay(); glw.wc(this.$n); } catch (_) {}
                                    console.warn('[MDZ Lighting] snow cover / shine off:', S.extrasError);
                                }
                            }
                        }
                    };
                    proto.nb = function (glw) {
                        // (round 58) trees over the survivor see-through; the bush it stands in solid (unless bushFade)
                        // (round 58b: bushes out of sight drawn normally, as the trees - the user: "dont make it dark")
                        const ty = this.type;
                        // (round 58c) bushes on the Zeds layer and trees: in the line of sight's darkness as the ground is
                        const dark = V.on && !V.error && V.oFrame === S.frameNo && ty && ((ty.__mdzFolSway && !cfg.visionBushes && this.C && this.C.name === 'Zeds') || ty.__mdzTree);
                        let o0 = this.opacity, changed = false;
                        if (ty && ty.__mdzTree && TF.fade.size) {
                            const v = TF.fade.get(this.uid);
                            if (v > 0.001) { this.opacity = o0 * (1 - (1 - TREE_MIN) * v); changed = true; }
                        } else if (ty && ty.__mdzFolSway && cfg.bushFade !== true && this.C && this.C.name === 'Buildings' && Math.abs(o0 - FOL_SEE_OPACITY) < 0.011) {
                            this.opacity = 1; changed = true; S.bushSolid = (S.bushSolid || 0) + 1;
                        }
                        if (dark || changed) {
                            try { drawSprite.call(this, glw); if (dark) visDarkOver(this, glw); return; }
                            finally { if (changed) this.opacity = o0; }
                        }
                        // line of sight: out of view, faded or not drawn at all
                        if (V.on && this.C && VIS_HIDE_LAYERS[this.C.name] && cfg.visionHide !== false && !V.error) {
                            const a = visAlpha(this);
                            if (a < 0.01) return;
                            // (round 79 Q7) VIS_IN: this sprite's draw has the line of sight in it (MDZLighting.visOf answers 1 for it meanwhile)
                            const was = VIS_IN; VIS_IN = this;
                            try {
                                if (a < 0.995) {
                                    const o = this.opacity;
                                    this.opacity = o * a;
                                    try { return drawSprite.call(this, glw); } finally { this.opacity = o; }
                                }
                                return drawSprite.call(this, glw);
                            } finally { VIS_IN = was; }
                        }
                        return drawSprite.call(this, glw);
                    };
                    S.spriteHooked = true;
                }
            }
        }
        if (!S.tilemapHooked) {
            const t = types.find(x => x && x.name === SWAY_TILEMAP), inst = instancesOf(t)[0];
            if (inst && typeof inst.kr === 'function' && Array.isArray(inst.Yc) && inst.type && inst.type.Ph && typeof inst.type.Ps === 'function') {
                const proto = Object.getPrototypeOf(inst), orig = proto.nb;
                if (typeof orig === 'function') {
                    proto.nb = function (glw) {
                        // (Low: the grass tufts hold still - splitting the tile runs costs a slow phone's CPU; trees still sway)
                        if (!(S.windNow > 0 || S.bendOn) || Q() < 1 || !this.type || this.type.name !== SWAY_TILEMAP) return orig.apply(this, arguments);
                        try { drawSwayTilemap(this, glw); }
                        catch (e) { S.windError = String(e && e.message || e); S.windOff = true; return orig.apply(this, arguments); }
                    };
                    S.tilemapHooked = true;
                }
            }
        }
    }

    // ---------------------------------------------------------------
    // (round 58) Trees see-through while they hide the survivor, as the buildings' outsides do when it goes in - but a tree stays a
    // little visible (TREE_MIN). Works with the lighting look on or off (this runs from the layout hook, the fade in the sprite
    // hook). Only this machine's survivor (t181, not a remote doll); a tree counts when it is drawn over the survivor (a higher
    // layer, or the same layer and further down) and its solid pixels cover the body: 9 points of the body's box tested against a
    // 4 px cell alpha mask of the tree's frame (read once per frame image, a few per frame of the game).
    // ---------------------------------------------------------------
    const TREE_MIN = 0.38, TREE_CELL = 4, TREE_HITS = 2, FOL_SEE_OPACITY = 0.55;   // (FOL_SEE_OPACITY: MDZNet folTick's FOL_SEE 55)
    const TF = { fade: new Map(), types: null, rt: null, body: null, last: 0, hookAt: 0, budget: 0, covered: 0 };
    function treeMask(frame) {
        const known = frame.__mdzTreeMask;
        if (known !== undefined) return known;
        if (TF.budget <= 0) return null;
        TF.budget--;
        let m = false;
        try {
            const img = frame.N, w = frame.width | 0, h = frame.height | 0;
            if (img && w > 0 && h > 0 && w * h <= 1 << 21) {
                if (!footCanvas) { footCanvas = document.createElement('canvas'); footCtx = footCanvas.getContext('2d', { willReadFrequently: true }); }
                footCanvas.width = w; footCanvas.height = h;
                footCtx.clearRect(0, 0, w, h);
                footCtx.drawImage(img, frame.jk ? frame.Wj : 0, frame.jk ? frame.Xj : 0, w, h, 0, 0, w, h);
                const d = footCtx.getImageData(0, 0, w, h).data, cols = Math.ceil(w / TREE_CELL), rows = Math.ceil(h / TREE_CELL);
                const cnt = new Uint16Array(cols * rows);
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 140) cnt[((y / TREE_CELL) | 0) * cols + ((x / TREE_CELL) | 0)]++;
                const bits = new Uint8Array(cols * rows), need = Math.max(1, (TREE_CELL * TREE_CELL) >> 2);
                for (let k = 0; k < bits.length; k++) bits[k] = cnt[k] >= need ? 1 : 0;
                m = { cols, rows, w, h, bits };
            }
        } catch (e) { m = false; }   // (unreadable: never see-through)
        frame.__mdzTreeMask = m;
        return m;
    }
    function treeCovers(t, m, px, py) {
        const b = t.ka; if (!b) return false;
        const bw = b.right - b.left, bh = b.bottom - b.top;
        if (!(bw > 0 && bh > 0) || px < b.left || px >= b.right || py < b.top || py >= b.bottom) return false;
        let u = (px - b.left) / bw, v = (py - b.top) / bh;
        if (t.width < 0) u = 1 - u;
        if (t.height < 0) v = 1 - v;
        const cx = Math.min(m.cols - 1, (u * m.w / TREE_CELL) | 0), cy = Math.min(m.rows - 1, (v * m.h / TREE_CELL) | 0);
        return m.bits[cy * m.cols + cx] === 1;
    }
    // (round 58c) the sprite drawn once more with 'visobj': the ground's darkness where it is out of sight (blend normal)
    function visDarkOver(inst, glw) {
        if (S.visDarkError || !inst.$n || !inst.mc || !inst.Wb) return;
        try {
            const p = program(glw, 'visobj'), gl = glw.T, u = V.ou;
            if (!p || !p.loc.samplerVis || !u) return;
            glw.ld(p.idx);
            if (V.oSet !== S.frameNo || p !== V.oProg) {   // the frame's values, once (the program current after the flush)
                glw.hf();
                gl.uniform4f(p.loc.uVisA, u[0], u[1], u[2], 0);
                gl.uniform4f(p.loc.uVisB, u[3], u[4], u[5], u[6]);
                gl.uniform4f(p.loc.uVisC, 0.02, 0.025, 0.035, 0.8);
                gl.uniform4f(p.loc.uVisD, u[7], u[8], u[9], u[10]); visLightUniforms(gl, p.loc);
                gl.uniform2f(p.loc.uScr, 1 / Math.max(1, glw.width | 0), 1 / Math.max(1, glw.height | 0));
                gl.uniform1i(p.loc.samplerVis, 4);
                V.oSet = S.frameNo; V.oProg = p;
            }
            const kind = (S.windNow > 0 || S.bendOn) && !S.windOff ? swayOf(inst) : null;
            glw.ay(); glw.wc(inst.$n); glw.Oe(inst.opacity);
            drawGeom(inst, glw, kind);
            glw.ld(0);
            S.visDarkDrawn = (S.visDarkDrawn || 0) + 1;
        } catch (e) { S.visDarkError = String(e && e.message || e); try { glw.ld(0); glw.ay(); } catch (_) {} }
    }
    function foliageFrame(rt, layout, now) {
        const dt = Math.min(0.1, Math.max(0, (now - (TF.last || now)) / 1000)); TF.last = now;
        S.bushSolid = 0; S.visDarkDrawn = 0;
        if (!rt || !layout || layout.name !== 'Map') { TF.fade.clear(); return; }
        // the sprite hook (the same one the wind and the line of sight use) - needed with everything else off too
        if (!S.spriteHooked && now >= TF.hookAt) { TF.hookAt = now + 1000; hookWind(rt); }
        if (TF.rt !== rt || !TF.types) {
            TF.rt = rt; TF.body = null;
            TF.types = typesOf(rt).filter(t => t && (SWAY_SPRITES[t.name] === 'tree' || SWAY_SPRITES[t.name] === 'pine'));
            for (const t of TF.types) t.__mdzTree = true;
        }
        const covered = new Set();
        if (cfg.treeFade !== false) {
            if (!TF.body) TF.body = typesOf(rt).find(x => x && x.name === 't181') || null;
            let body = null;
            for (const i of instancesOf(TF.body)) if (i && !i.__mdzRemoteVisual && !i.__mdzHurtbox) { body = i; break; }
            if (body && body.C) {   // (t181 itself is never drawn: its box is the survivor, the clothes / body layers draw it)
                if (typeof body.la === 'function') body.la();
                const bb = body.ka, li = body.C.index;
                const L = bb ? bb.left : body.x - 10, R = bb ? bb.right : body.x + 10, T = bb ? bb.top : body.y - 30, B = bb ? bb.bottom : body.y;
                const w = R - L, h = B - T, pts = [];
                for (const fy of [0.3, 0.55, 0.8]) for (const fx of [0.3, 0.5, 0.7]) pts.push(L + w * fx, T + h * fy);
                TF.budget = 3;
                for (const ty of TF.types) for (const t of instancesOf(ty)) {
                    if (!t || t.visible === false || !t.C || !t.mc) continue;
                    // a cheap distance check first (the biggest tree clusters are a few hundred px)
                    if (Math.abs(t.x - body.x) > 700 || Math.abs(t.y - body.y) > 700) continue;
                    if (typeof t.la === 'function') t.la();
                    const tb = t.ka; if (!tb || tb.right < L || tb.left > R || tb.bottom < T || tb.top > B) continue;
                    const over = t.C.index > li || (t.C === body.C && t.y > body.y);
                    if (!over) continue;
                    const m = treeMask(t.mc); if (!m) continue;
                    let hits = 0;
                    for (let k = 0; k < pts.length && hits < TREE_HITS; k += 2) if (treeCovers(t, m, pts[k], pts[k + 1])) hits++;
                    if (hits >= TREE_HITS) covered.add(t.uid);
                }
            }
        } else TF.fade.clear();   // (the setting off: solid at once)
        for (const uid of covered) if (!TF.fade.has(uid)) TF.fade.set(uid, 0);
        for (const [uid, v0] of TF.fade) {
            const target = covered.has(uid) ? 1 : 0;
            let v = v0 + (target - v0) * Math.min(1, dt * (target > v0 ? 7 : 5));
            if (Math.abs(v - target) < 0.02) v = target;
            if (v <= 0 && !target) TF.fade.delete(uid); else TF.fade.set(uid, v);
        }
        TF.covered = covered.size;
    }

    // ---------------------------------------------------------------
    // Shadow pass
    // ---------------------------------------------------------------
    function drawShadows(rt, glw, view) {
        const fs = S.fs, k = fs.k;
        const alpha = k.shAlpha * cfg.shadows * (1 - 0.65 * fs.rain);
        // the fires, lamps and flares in view (needed here for their shadows)
        gatherLights(rt, fs, view.Ca, view.Da, view.Ha - view.Ca, view.Ga - view.Da);
        const lit = cfg.shadows > 0 && Q() >= 1 && S.lightWorld.some(L => L.s > 0.05);   // light-source shadows: Medium+
        S.lightShadowUsed = 0;
        if ((alpha < 0.01 && !lit) || !S.casters.length) return;
        const ga = Math.min(0.9, alpha);   // strength is baked into each silhouette now
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const sil = program(glw, 'sil'), comp = program(glw, 'comp');
        const tex = texture(glw, 'shadow', w, h, true);
        const len = k.shLen, dx = fs.dir[0] * len, dy = fs.dir[1] * len;
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        const aoOn = cfg.ao > 0 && Q() >= 1;   // contact shadows: Medium+
        footBudget = FOOT_SCANS_PER_FRAME;
        // The layers hold everything loaded around the player, most of it far
        // off screen: those are skipped first, before any other work. The
        // margin leaves room for the longest shadow (a sprite's size plus its
        // height times the shadow length).
        const cxv = (vl + vr) / 2, cyv = (vt + vb) / 2, hwv = (vr - vl) / 2 + 64, hhv = (vb - vt) / 2 + 64, reach = 1.2 + Math.max(len, 1.5);
        const far = i => { const w = Math.abs(i.width || 0), h = Math.abs(i.height || 0), e = w + h * reach; return Math.abs(i.x - cxv) > hwv + e || Math.abs(i.y - cyv) > hhv + e; };
        // floors of the buildings that have the game's own shadow
        const shells = new Set(), shellFloor = new Map();   // (round 61b) the floor piece of each shell, cut out of its shadow too
        if (S.baseLayer) for (const b of instancesOf(S.baseLayer)) if (b && !far(b)) { const key = Math.round(b.x / 2) + ',' + Math.round(b.y / 2); shells.add(key); if (b.visible && b.$n && b.mc && b.Wb) shellFloor.set(key, b); }
        // gather first: characters need the lowest foot of all their parts
        const list = [], partFoot = new Map();
        for (const layer of S.casters) {
            if (!layer.visible) continue;
            const isPart = !!PART_LAYERS[layer.name], flip = !!FLIP_LAYERS[layer.name];
            for (const inst of instancesOf(layer)) {
                // sprites only, not faded out, big enough to stand up (skips thin
                // bars and particles). A tree the game makes see-through while
                // you stand behind it still casts its shadow.
                if (!inst || !inst.visible || !inst.$n || !inst.mc || !inst.Wb || inst.__mdzHurtbox || far(inst)) continue;
                if (inst.type && NO_SHADOW_TYPES[inst.type.name]) continue;
                if (window.MDZSwim && MDZSwim.isDeep && MDZSwim.isDeep(inst)) continue;   // (round 71: a swimmer lies in the water - mdz_swim.js draws its shadow)
                // out of the player's sight: no shadow either (last frame's answer)
                if (visOn() && VIS_HIDE_LAYERS[layer.name] && inst.__mdzVa !== undefined && inst.__mdzVa < 0.5 && inst.__mdzVf >= V.frame - 1) continue;
                const kind = casterKind(inst);
                if (kind === 'none' || kind === 'ground') continue;
                if (inst.mc.__mdzNoSh === undefined) { const nm = imageName(inst); if (nm) inst.mc.__mdzNoSh = NO_SHADOW_IMG.test(nm); }
                if (inst.mc.__mdzNoSh) continue;
                // a building's roof: its floor carries the game's drawn shadow. With
                // painted shadows replaced, the roof casts ours instead (also while
                // it is faded out because you are inside)
                const shell = flip && (shells.has(Math.round(inst.x / 2) + ',' + Math.round(inst.y / 2)) || !!(R50SH && inst.type && R50SH[inst.type.name]));
                if (shell && !replacePainted()) continue;
                if (!shell && !(inst.opacity > 0.05)) continue;
                if (typeof inst.la === 'function') inst.la();
                const q = inst.Wb;
                const top = Math.min(q.fb, q.Lb, q.zb, q.xb), bottom = Math.max(q.fb, q.Lb, q.zb, q.xb);
                const left = Math.min(q.eb, q.Kb, q.yb, q.wb), right = Math.max(q.eb, q.Kb, q.yb, q.wb);
                const hh = bottom - top, ww = right - left;
                if (hh < 8 || ww < 6) continue;
                // a mirrored-upside-down image has its padding at the top: leave it
                const foot = inst.height > 0 ? footGap(inst.mc) * hh : 0;
                const it = { inst, q, top, bottom, left, right, hh, ww, base: kind === 'flat' ? top + FLAT_H : bottom - foot, key: null,
                    crown: (!isPart && inst.height > 0 && kind !== 'car' && !shell) ? crownGap(inst.mc) * hh * 0.92 : 0,
                    box: shell ? BUILDING_H : kind === 'car' ? (inst.type.__mdzBox || CAR_H) : 0, ent: !!ENTITY_CAST[layer.name], dyn: !!DYN_LAYERS[layer.name], shell };
                // only body-sized pieces share the foot: a big overlay at the same
                // spot (a companion's 150 px light) pulled the whole shadow away
                if (isPart && hh <= 64 && ww <= 64) {
                    it.key = Math.round(inst.x) + ',' + Math.round(inst.y);
                    const b = partFoot.get(it.key);
                    if (b === undefined || it.base > b) partFoot.set(it.key, it.base);
                }
                list.push(it);
            }
        }
        const round = !!rt.vc; // the engine snaps sprites to whole pixels: match it
        const lightJobs = [];   // casters near a fire/lamp: their light shadows go in their own texture
        const aoJobs = [];      // cars, walls, buildings: contact shadows
        let dbg = null;         // (tests) uids drawn
        // the silhouettes of items, leaning away from the sun (sil program,
        // world transform and max blending set by the caller)
        const drawCasters = items => {
            let n = 0;
            for (const it of items) {
                const { inst, q, top, left, right, hh, ww } = it;
                const base = it.key ? partFoot.get(it.key) : it.base;
                // Long top-down strips (walls, fences) and very tall images are not
                // standing objects: they get a copy shifted along the light by a
                // wall's height instead of being stood up and stretched.
                const strip = hh > 320 || (hh > 150 && hh / ww > 3.2);
                const up = strip ? WALL_H : it.box ? it.box : Math.max(0, base - top - (it.crown || 0));
                let sx = dx * up, sy = dy * up;
                // (round 61) vehicles: from offset 0, at most 1.6 x their box (3/4-view art: a long sweep floated under them)
                const vehicle = !!it.box && !strip && !it.shell;
                if (vehicle) { const L = Math.hypot(sx, sy), cap = it.box * 1.6; if (L > cap) { sx *= cap / L; sy *= cap / L; } }
                // cull the object together with its shadow
                if (Math.max(right, right + sx) < vl || Math.min(left, left + sx) > vr || Math.max(it.bottom, base + sy) < vt || Math.min(top, top + sy) > vb) continue;
                const ox = round ? Math.round(inst.x) - inst.x : 0, oy = round ? Math.round(inst.y) - inst.y : 0;
                const sheet = inst.mc.jk && inst.mc.Ct ? inst.mc.Ct : null;
                const quad = c => sheet
                    ? glw.Cd(c[0] + ox, c[1] + oy, c[2] + ox, c[3] + oy, c[4] + ox, c[5] + oy, c[6] + ox, c[7] + oy, sheet)
                    : glw.dk(c[0] + ox, c[1] + oy, c[2] + ox, c[3] + oy, c[4] + ox, c[5] + oy, c[6] + ox, c[7] + oy);
                if (aoOn && (strip || it.box)) aoJobs.push({ inst, q, ox, oy, sheet });
                glw.wc(inst.$n);
                if (strip || it.box) {
                    // swept from the wall (car, building) out to its height along the
                    // light, so the shadow stays joined to its edges instead of
                    // floating beside it or being stood up and stretched
                    const steps = Math.max(1, Math.min(20, Math.ceil(Math.hypot(sx, sy) / 5)));
                    for (let k = vehicle ? 0 : 1; k <= steps; k++) {
                        const fx = sx * k / steps, fy = sy * k / steps;
                        quad([q.eb + fx, q.fb + fy, q.Kb + fx, q.Lb + fy, q.yb + fx, q.zb + fy, q.wb + fx, q.xb + fy]);
                    }
                } else {
                    const sway = S.windNow > 0 && swayOf(inst);
                    const hc = it.crown;
                    const along = (ddx, ddy) => {
                        // The shadow starts a little behind the foot, under the art:
                        // roots and grass tufts drawn below a trunk (and the trees at
                        // the back of a cluster) otherwise leave a sunlit band between
                        // the object and its shadow. Shadows always point down the
                        // screen, so "behind" is always under the sprite.
                        // a cluster of trees (wide, full of trunks and branches) hides more
                        const cluster = hc > 0 && ww > 110;
                        const dl = Math.hypot(ddx, ddy) || 1, back = cluster ? Math.min(30, hh * 0.18) : hc > 0 ? Math.min(16, 4 + hh * 0.08) : 2.5;
                        const bx = -ddx / dl * back, by = -ddy / dl * back;
                        if (sway || hc > 0) {
                            // Warped to its origin: what is below the crown (the trunk)
                            // lies on the foot and the crown's shadow starts there,
                            // instead of one tree-height away. A swaying plant's shadow
                            // also bends with it.
                            const off = sway ? swaySprite(inst, sway, Math.abs(inst.height)) : 0, pw = sway ? sway.pow : 1;
                            drawStrips(glw, quadOf(inst, ox, oy), uvOf(inst.mc), Math.max(sway ? sway.strips : 0, hc > 0 ? 10 : 0), inst.height < 0, (x, y, h) => {
                                const up = Math.max(0, base + oy - y - hc);
                                PT[0] = x + off * Math.pow(h, pw) + ddx * up + bx; PT[1] = base + oy + ddy * up + by;
                            });
                        } else {
                            // each corner moves along the light by its height above the foot:
                            // the foot stays put, the top lands len heights away
                            const s0 = base - q.fb, s1 = base - q.Lb, s2 = base - q.zb, s3 = base - q.xb;
                            quad([q.eb + ddx * s0 + bx, base + ddy * s0 + by, q.Kb + ddx * s1 + bx, base + ddy * s1 + by, q.yb + ddx * s2 + bx, base + ddy * s2 + by, q.wb + ddx * s3 + bx, base + ddy * s3 + by]);
                        }
                    };
                    const near = lit && it.ent ? lightShadows(inst.x, base) : NO_LIGHTS;
                    // a strong light close by drowns the sun's (or moon's) shadow
                    const own = ga * (1 - 0.8 * (near.length ? near[0].infl : 0));
                    if (own > 0.01) {
                        glw.Oe(own);
                        along(dx, dy);
                        if (own !== ga) glw.Oe(ga);
                    }
                    if (near.length && it.ent) lightJobs.push({ inst, q, base, ox, oy, sheet, near });
                }
                n++;
                if (dbg) dbg.push(inst.uid);
            }
            return n;
        };
        const setWorld = () => { glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd(); };
        // A building's own footprint stays out of its shadow: the roof hides it
        // anyway, and inside (roof faded out) the floor must not be darkened
        const cutShells = shells => {
            glw.hf();
            glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
            glw.Oe(1);
            for (const it of shells) {
                const inst = it.inst, q = it.q;
                const ox = round ? Math.round(inst.x) - inst.x : 0, oy = round ? Math.round(inst.y) - inst.y : 0;
                const sheet = inst.mc.jk && inst.mc.Ct ? inst.mc.Ct : null;
                glw.wc(inst.$n);
                if (sheet) glw.Cd(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy, sheet);
                else glw.dk(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy);
                // (round 61b) an open roof (the hangar's arch) does not cover the whole floor: the floor piece is cut out as well
                const fl = shellFloor.get(Math.round(inst.x / 2) + ',' + Math.round(inst.y / 2));
                if (fl && fl !== inst) {
                    if (typeof fl.la === 'function') fl.la();
                    const fq = fl.Wb, fs2 = fl.mc.jk && fl.mc.Ct ? fl.mc.Ct : null, fox = round ? Math.round(fl.x) - fl.x : 0, foy = round ? Math.round(fl.y) - fl.y : 0;
                    glw.wc(fl.$n);
                    if (fs2) glw.Cd(fq.eb + fox, fq.fb + foy, fq.Kb + fox, fq.Lb + foy, fq.yb + fox, fq.zb + foy, fq.wb + fox, fq.xb + foy, fs2);
                    else glw.dk(fq.eb + fox, fq.fb + foy, fq.Kb + fox, fq.Lb + foy, fq.yb + fox, fq.zb + foy, fq.wb + fox, fq.xb + foy);
                }
            }
            glw.hf();
            glw.ay();
            glw.Oe(ga);
        };
        const stat = [], dyn = [];
        for (const it of list) (it.dyn ? dyn : stat).push(it);
        const shellItems = stat.filter(it => it.shell);
        const nearView = it => !(it.right < vl - 400 || it.left > vr + 400 || it.bottom < vt - 400 || it.top > vb + 400);
        const mixView = () => {
            sigMix(w); sigMix(h); sigMix(vl); sigMix(vt); sigMix(vr); sigMix(vb); sigMix(sc * 1000); sigMix(ang * 1000);
            sigMix(dx * 1000); sigMix(dy * 1000); sigMix(ga * 1000); sigMix(Q()); sigMix(rt.vc ? 1 : 0);
        };
        const mixItem = it => {
            const q = it.q, inst = it.inst;
            sigMix(q.eb); sigMix(q.fb); sigMix(q.Kb); sigMix(q.Lb); sigMix(q.yb); sigMix(q.zb);
            sigMix(inst.opacity * 100); sigMix(objId(inst.mc)); sigMix(objId(inst.$n)); sigMix(it.base);
        };
        const now = fs.now;

        // 1a. The still casters - trees, buildings, walls, rocks, parked cars -
        // into their own texture, redrawn only when something in it changes
        // (the view, the sun, a caster's corners, frame, texture, opacity or
        // foot): at most once a second when nothing does, 20-30 times a second
        // while plants sway.
        let live = false;
        sigReset(); mixView();
        sigMix(cfg.tileShadows === false ? 0 : 1); sigMix(aoOn ? cfg.ao * 100 : -1); sigMix(GR.built + GR.level * 7919 + GR.freed * 31);   // (round 60b: + the grass) sigMix(replacePainted() ? 1 : 0); sigMix(shells.size);
        for (const it of stat) {
            if (!nearView(it)) continue;
            mixItem(it);
            if (S.windNow > 0 && swayOf(it.inst)) live = true;
        }
        const ssig = SIG.h, stex = texture(glw, 'shstatic', w, h, true), SC = S.shStatic;
        const keep = live ? (Q() < 1 ? 100 : S.windNow > 2 || Q() >= 2 ? 33 : 50) : 1000;   // Low: 10 a second
        const staticOk = !S.noReuse && !!SC && SC.sig === ssig && SC.tex === stex && SC.glw === glw && now >= SC.at && now - SC.at < keep;
        if (!staticOk) {
            dbg = S.debug ? [] : null;
            glw.hf();
            glw.le(stex);
            glw.clear(0, 0, 0, 0);
            setWorld();
            glw.ld(sil.idx);
            glw.ay();
            glw.Oe(ga);
            let n = 0;
            // Ground tiles (rocks, stumps, bushes) first: each one's own shape is
            // cut out of its shadow, and a car or tree shadow drawn after that
            // still falls over the bush
            if (cfg.tileShadows !== false && alpha >= 0.01 && Q() >= 1) {   // rocks/bushes: Medium+
                glw.Oe(ga);
                try { n += drawTileShadows(rt, glw, dx, dy, vl, vt, vr, vb); }
                catch (e) { cfg.tileShadows = false; console.warn('[MDZ Lighting] tile shadows off:', e && e.message || e); }
                glw.ld(sil.idx);
                glw.Oe(ga);
            }
            glw.hf();
            blendMax(gl, true);
            if (cfg.tileShadows !== false && Q() >= 1) n += grassShadows(glw, dx, dy, ga);   // (round 60b) the grass's own sun shadow, like the bushes'
            n += drawCasters(stat);
            // contact shadows, under the same max blending as the silhouettes
            if (aoJobs.length) {
                const day = 1 - lampAmount(fs.hour);
                drawAO(glw, aoJobs, Math.min(0.85, 0.4 * cfg.ao * (0.55 + 0.45 * day) * (1 - 0.25 * fs.rain)));
                glw.Oe(ga);
            }
            S.aoCount = aoJobs.length;
            glw.hf();
            blendMax(gl, false);
            if (shellItems.length) cutShells(shellItems);
            S.shStatic = { sig: ssig, tex: stex, glw, at: now, n, drawn: dbg || [] };
            S.staticRedraws = (S.staticRedraws || 0) + 1;
        } else S.shadowReused = (S.shadowReused || 0) + 1;

        // 1b. The moving casters - people, zombies, vehicles - over a copy of
        // the still ones. Nothing moved and no fire flickering: last frame's
        // result stands as it is.
        sigReset(); mixView(); sigMix(S.shStatic.at % 1e6);
        for (const it of dyn) if (nearView(it)) mixItem(it);
        // (12-23, the players: "fps drops during night near street lights") a light in view used to force this pass (and the light
        // shadows, and the cut of every caster in view) EVERY frame at night - round 79's road lamps put a light on screen along every
        // road. Now the lights are in the hash instead (place, reach, steady strength sk, a flashlight's way): nothing moving under a
        // lamp, last frame's result stands; a fire's flicker or anyone moving still redraws it
        if (lit) {
            sigMix(4093);
            for (const L of S.lightWorld) { sigMix(L.x); sigMix(L.y); sigMix(L.r); sigMix(L.sk !== undefined ? L.sk : L.s); if (L.cone) { sigMix(L.cone.ux * 64); sigMix(L.cone.uy * 64); } }
            sigMix(S.torches || 0);
        }
        const dsig = SIG.h, DC = S.shDyn;
        const dynOk = !S.noReuse && staticOk && !!DC && DC.sig === dsig && DC.tex === tex && DC.glw === glw && DC.lit === lit;
        if (lit) { if (dynOk) S.litReused = (S.litReused || 0) + 1; else S.litRedraws = (S.litRedraws || 0) + 1; }
        if (!dynOk) {
            dbg = S.debug ? [] : null;
            glw.hf();
            glw.le(tex);
            glw.ld(0);
            glw.wh(gl.ONE, gl.ZERO);
            glw.wc(stex);
            glw.Oe(1);
            glw.Yv();
            glw.hf();
            setWorld();
            glw.ld(sil.idx);
            glw.ay();
            glw.Oe(ga);
            glw.hf();
            blendMax(gl, true);
            const dn = drawCasters(dyn);
            glw.hf();
            blendMax(gl, false);
            // (round 56) the flashlight's shadows of still things in its beam (trees, bushes, objects, parked cars): their sun shadows
            // are cached, so their light jobs are found here, every frame - for the flashlight (a cone light) only
            if (lit && S.torches) {
                let tj = 0;
                for (const it of stat) {
                    if (it.shell || it.ent || it.hh > 320 || (it.hh > 150 && it.hh / it.ww > 3.2)) continue;   // (not buildings / walls)
                    const inst = it.inst, base = it.key ? partFoot.get(it.key) : it.base;
                    if (inst.x < vl - 60 || inst.x > vr + 60 || base < vt - 60 || base > vb + 200) continue;
                    const near = lightShadows(inst.x, base).filter(L => L.cone);
                    if (!near.length) continue;
                    const ox = round ? Math.round(inst.x) - inst.x : 0, oy = round ? Math.round(inst.y) - inst.y : 0;
                    lightJobs.push({ inst, q: it.q, base, ox, oy, sheet: inst.mc.jk && inst.mc.Ct ? inst.mc.Ct : null, near });
                    tj++;
                }
                S.torchJobs = tj;
            }
            if (dn && shellItems.length) cutShells(shellItems);
            // shadows the lights throw: where the grade holds that light back
            if (lightJobs.length) {
                const lsTex = texture(glw, 'lshadow', w, h, true);
                glw.hf();
                glw.le(lsTex);
                glw.clear(0, 0, 0, 0);
                for (const j of lightJobs) {
                    glw.wc(j.inst.$n);
                    for (const L of j.near) { glw.Oe(L.op); throwFrom(glw, j, L.dx, L.dy); }
                }
                // every object's own shape out again: the light shadow falls on
                // the ground around things, never over the things themselves
                glw.hf();
                glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
                glw.Oe(1);
                // (12-23) only what stands where a light shadow can fall: the box of every job grown by its longest throw (3.2 x its
                // height, its width across) - not every caster in view (a whole town each frame at night by a road lamp)
                let jx0 = Infinity, jy0 = Infinity, jx1 = -Infinity, jy1 = -Infinity;
                for (const j of lightJobs) {
                    const q = j.q, l = Math.min(q.eb, q.Kb, q.yb, q.wb), r = Math.max(q.eb, q.Kb, q.yb, q.wb), t = Math.min(q.fb, q.Lb, q.zb, q.xb), b = Math.max(q.fb, q.Lb, q.zb, q.xb, j.base);
                    const e = (b - t) * 3.3 + (r - l) + 12;
                    if (l - e < jx0) jx0 = l - e; if (r + e > jx1) jx1 = r + e; if (t - e < jy0) jy0 = t - e; if (b + e > jy1) jy1 = b + e;
                }
                let cut = 0;
                for (const it of list) {
                    const inst = it.inst, q = it.q;
                    if (inst.x < vl - 200 || inst.x > vr + 200 || inst.y < vt - 200 || inst.y > vb + 300) continue;
                    if (it.right < jx0 || it.left > jx1 || it.bottom < jy0 || it.top > jy1) continue;
                    cut++;
                    const ox = round ? Math.round(inst.x) - inst.x : 0, oy = round ? Math.round(inst.y) - inst.y : 0;
                    const sheet = inst.mc.jk && inst.mc.Ct ? inst.mc.Ct : null;
                    glw.wc(inst.$n);
                    if (sheet) glw.Cd(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy, sheet);
                    else glw.dk(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy);
                }
                glw.hf();
                glw.ay();
                S.lsFrame = S.frameNo;
                S.lightCutCount = cut;
            }
            S.lightShadowCount = lightJobs.length;
            glw.le(target);
            S.shDyn = { sig: dsig, tex, glw, lit, n: dn, ls: lightJobs.length > 0, lsTex: lightJobs.length && S.texs.lshadow ? S.texs.lshadow.tex : null };
            if (S.debug) S.lastDrawn = (S.shStatic.drawn || []).concat(dbg || []);
        } else {
            if (DC.ls && S.texs.lshadow && DC.lsTex === S.texs.lshadow.tex) S.lsFrame = S.frameNo;
            S.dynReused = (S.dynReused || 0) + 1;
        }
        const n = S.shStatic.n + (S.shDyn ? S.shDyn.n : 0);
        S.aoCount = aoJobs.length || S.aoCount || 0;

        // 2. lay them over the ground once
        glw.wc(tex);
        glw.ld(comp.idx);
        glw.hf();
        // shade: lit by the sky, so cooler than the sun; bluer at night, flat in rain
        const nt = lampAmount(fs.hour);
        const col = [0, 1, 2].map(i => lerp(lerp(lerp([0.15, 0.17, 0.25][i], [0.20, 0.24, 0.40][i], nt), [0.22, 0.23, 0.26][i], fs.rain), [0.36, 0.44, 0.64][i], 0.55 * (S.winter || 0)));
        if (comp.loc.uShadow) gl.uniform4f(comp.loc.uShadow, col[0], col[1], col[2], 1);
        const blur = Q() >= 2 ? 2.0 : 1.3;
        if (comp.loc.uPx) gl.uniform2f(comp.loc.uPx, blur / w, blur / h);
        glw.Oe(1);
        glw.wh(gl.ZERO, gl.SRC_COLOR);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.hf();
        glw.ld(0);
        glw.wc(null);
        S.shadowCount = n;
        S.sunTexFrame = S.frameNo; S.sunTexGa = ga;
        S.shadowFrames++;
    }

    // Hash of what a cached pass depends on (FNV-1a over values in 1/16 steps)
    const SIG = { h: 0 };
    const sigReset = () => { SIG.h = 0x811c9dc5 | 0; if (SIG.dbg) SIG.dbg = []; };
    const sigMix = v => { SIG.h = Math.imul(SIG.h ^ (Math.round(v * 16) | 0), 16777619); if (SIG.dbg) SIG.dbg.push(Math.round(v * 16) | 0); };
    let objSeq = 0;
    const objId = o => (o ? (o.__mdzSid || (o.__mdzSid = ++objSeq)) : 0);
    // Contact shadows (2D ambient occlusion): a soft dark rim where cars, walls
    // and buildings meet the ground - their own outline grown a few pixels
    // along its edges, in fading steps. The object covers its own footprint.
    const AO_RINGS = [[2, 1.0], [4.5, 0.6], [7.5, 0.28]];
    function drawAO(glw, jobs, strength) {
        for (const [e, fade] of AO_RINGS) {
            glw.Oe(strength * fade);
            for (const j of jobs) {
                const q = j.q, ox = j.ox, oy = j.oy;
                let ux = q.Kb - q.eb, uy = q.Lb - q.fb; const ul = Math.hypot(ux, uy) || 1; ux = ux / ul * e; uy = uy / ul * e;
                let wx = q.wb - q.eb, wy = q.xb - q.fb; const wl = Math.hypot(wx, wy) || 1; wx = wx / wl * e; wy = wy / wl * e;
                const x0 = q.eb - ux - wx + ox, y0 = q.fb - uy - wy + oy, x1 = q.Kb + ux - wx + ox, y1 = q.Lb + uy - wy + oy;
                const x2 = q.yb + ux + wx + ox, y2 = q.zb + uy + wy + oy, x3 = q.wb - ux + wx + ox, y3 = q.xb - uy + wy + oy;
                glw.wc(j.inst.$n);
                if (j.sheet) glw.Cd(x0, y0, x1, y1, x2, y2, x3, y3, j.sheet);
                else glw.dk(x0, y0, x1, y1, x2, y2, x3, y3);
            }
        }
    }
    // The soft band under a standing object: a radial gradient stretched from
    // the foot (fx, fy) along the light (ddx, ddy) over L, W wide.
    function contactTex(glw) {
        if (S.contact && S.contact.glw === glw) return S.contact.tex;
        const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const g = cv.getContext('2d'), grd = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
        grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.5, 'rgba(0,0,0,0.9)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.fillRect(0, 0, N, N);
        const tex = glw.td(N, N, true, false, false);
        glw.Zy(cv, tex, false);
        S.contact = { glw, tex };
        return tex;
    }
    function drawContact(glw, fx, fy, ddx, ddy, L, W) {
        const d = Math.hypot(ddx, ddy) || 1, ux = ddx / d, uy = ddy / d, px = -uy, py = ux;
        const a = Math.max(W * 0.35, L / 2 + W * 0.2), b = W / 2;           // half length, half width
        const cx = fx + ux * (L / 2 - W * 0.1), cy = fy + uy * (L / 2 - W * 0.1) * 0.9;
        glw.wc(contactTex(glw));
        glw.dk(cx - ux * a - px * b, cy - uy * a - py * b, cx - ux * a + px * b, cy - uy * a + py * b,
               cx + ux * a + px * b, cy + uy * a + py * b, cx + ux * a - px * b, cy + uy * a - py * b);
    }
    // A sprite's shadow from a point light: height above the foot runs away
    // from the light (len per unit of height), the sprite's width lies across
    // that direction.
    function throwFrom(glw, j, ddx, ddy) {
        const q = j.q, len = Math.hypot(ddx, ddy) || 1, ax = ddx / len, ay = ddy / len;
        // across-direction chosen so the image's left stays left (a light south
        // of the player otherwise mirrored the shadow)
        let px = ay, py = -ax;
        if (px < -1e-3 || (Math.abs(px) <= 1e-3 && py > 0)) { px = -px; py = -py; }
        const fx = j.inst.x + j.ox, fy = j.base + j.oy;
        const P = (cx, cy) => { const u = cx - j.inst.x, v = j.base - cy; return [fx + px * u + ax * len * v, fy + py * u + ay * len * v]; };
        const a = P(q.eb, q.fb), b = P(q.Kb, q.Lb), c = P(q.yb, q.zb), d = P(q.wb, q.xb);
        if (j.sheet) glw.Cd(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], j.sheet);
        else glw.dk(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]);
    }
    // Max blending for the silhouettes: a shadow is as dark as the darkest
    // silhouette over a spot, never darker for being drawn twice (the swept
    // car/building shadows are up to 20 copies)
    function blendMax(gl, on) {
        let e = gl.FUNC_ADD;
        if (on) {
            if (gl.MAX) e = gl.MAX;
            else { if (S.minmax === undefined || S.minmaxGl !== gl) { S.minmaxGl = gl; S.minmax = gl.getExtension('EXT_blend_minmax'); } e = S.minmax ? S.minmax.MAX_EXT : gl.FUNC_ADD; }
        }
        gl.blendEquation(e);
    }
    // Shadows thrown by the lights near a foot point (x, y): away from each
    // light, longer the further from it, stronger the closer. Up to two.
    const NO_LIGHTS = [];
    const LIGHT_SHADOW_BUDGET = 60;   // light-shadow silhouettes per frame at most
    function lightShadows(x, y) {
        let out = null;
        for (const L of S.lightWorld) {
            const ddx = x - L.x, ddy = y - L.y, d = Math.hypot(ddx, ddy), R = L.r * 0.85;
            if (d < 5 || d > R) continue;
            // (round 56) a flashlight: only what is in its beam
            if (L.cone && (ddx * L.cone.ux + ddy * L.cone.uy) / d < L.cone.cos) continue;
            const fall = 1 - d / R;
            const op = Math.min(0.7, L.s * fall * 1.3 * Math.min(1.5, cfg.shadows));
            if (op < 0.03) continue;
            const len = Math.min(3.2, 0.7 + d / 45);   // longer than the body, so a shadow thrown north still shows past the head
            (out || (out = [])).push({ dx: ddx / d * len, dy: ddy / d * len, op, infl: Math.min(1, fall * L.s * 1.5), cone: !!L.cone });
        }
        if (!out) return NO_LIGHTS;
        out.sort((a, b) => b.op - a.op);
        // several lights, several shadows - within a budget, for phones
        const per = Q() >= 2 ? 4 : 2;
        if (out.length > per) out.length = per;
        const left = LIGHT_SHADOW_BUDGET - S.lightShadowUsed;
        if (left <= 0) return out.slice(0, 1);
        if (out.length > left) out.length = Math.max(1, left);
        S.lightShadowUsed += out.length;
        return out;
    }
    // Standing things painted into the ground tilemap (ground_enviroment_tilemap,
    // 30 px tiles): rocks, stumps, bushes. id -> foot gap in px (empty rows
    // under the object). Flat things (branches, grass, blood, bodies) cast none.
    const SHADOW_TILES = {
        0: 2, 1: 3, 5: 3, 6: 3, 10: 2, 7: 3,           // rocks, dark rock
        12: 3, 13: 3, 14: 3,                           // stumps
        56: 3, 57: 3, 67: 2, 68: 3, 69: 3, 72: 3,      // snowy rocks and stump
        26: 3, 27: 3, 28: 3, 29: 2, 75: 3, 76: 3, 77: 3, 78: 3 // bushes
    };
    // a tile's foot (empty px under its solid art), read from the tile image;
    // the table's guess until the image is read
    function tileFoot(id) {
        if (!S.tileFeet && !S.tileFeetLoading) {
            S.tileFeetLoading = true;
            const img = new Image();
            img.onload = () => {
                try {
                    const T = 30, cols = Math.floor(img.width / T), rows = Math.floor(img.height / T);
                    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
                    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
                    const feet = {};
                    for (let t = 0; t < cols * rows; t++) {
                        const d = cx.getImageData((t % cols) * T, Math.floor(t / cols) * T, T, T).data;
                        let y = T - 1;
                        search: for (; y >= 0; y--) for (let x = 0; x < T; x++) if (d[(y * T + x) * 4 + 3] > 140) break search;
                        feet[t] = y < 0 ? 0 : T - 1 - y;
                    }
                    S.tileFeet = feet;
                } catch (e) { S.tileFeet = {}; }
            };
            img.onerror = () => { S.tileFeet = {}; };
            img.src = 'images/ground_enviroment_tilemap.png';
        }
        const m = S.tileFeet && S.tileFeet[id];
        return m !== undefined ? m : SHADOW_TILES[id];
    }
    function drawTileShadows(rt, glw, dx, dy, vl, vt, vr, vb) {
        const tdl = Math.hypot(dx, dy) || 1, tbx = -dx / tdl * 2.5, tby = -dy / tdl * 2.5;
        glw.hf();
        blendMax(glw.T, true);
        if (!S.tileMaps || S.tileMapsRt !== rt) {
            S.tileMapsRt = rt;
            S.tileMaps = typesOf(rt).find(x => x && x.name === SWAY_TILEMAP) || null;
        }
        let n = 0;
        const round = !!rt.vc, drawn = [];
        for (const tm of instancesOf(S.tileMaps)) {
            if (!tm || !tm.visible || !(tm.opacity > 0.05) || !tm.C || !tm.C.visible || typeof tm.kr !== 'function' || !tm.type || !tm.type.Ph) continue;
            if (tm.jc <= 0 || tm.ic <= 0) continue;
            const tex = tm.type.Ph;
            let gx = tm.x, gy = tm.y;
            if (round) { gx = Math.round(gx); gy = Math.round(gy); }
            const cw = tm.Xb * tm.jc, chh = tm.lc * tm.ic;
            // shadows reach up to ~2 tile heights beyond the view
            const pad = tm.ic * 2.5;
            const c0 = Math.floor((vl - pad - gx) / cw), c1 = Math.floor((vr + pad - gx) / cw);
            const r0 = Math.floor((vt - pad - gy) / chh), r1 = Math.floor((vb + pad - gy) / chh);
            for (let cx = c0; cx <= c1; ++cx) for (let cy = r0; cy <= r1; ++cy) {
                const chunk = tm.kr(cx, cy);
                if (!chunk) continue;
                chunk.Xl();
                for (const r of chunk.Ec) {
                    if (r.id === -1) continue;
                    if (SHADOW_TILES[r.id & TILE_ID] === undefined) continue;
                    const foot = tileFoot(r.id & TILE_ID);
                    const k = r.Ta, x0 = k.left + gx, y0 = k.top + gy, x1 = k.right + gx, y1 = k.bottom + gy;
                    if (x1 < vl - pad || x0 > vr + pad || y1 < vt - pad || y0 > vb + pad) continue;
                    glw.wc(tex[r.gq]);
                    const nx = Math.max(1, Math.round((x1 - x0) / tm.jc)), ny = Math.max(1, Math.round((y1 - y0) / tm.ic));
                    const UVr = runUV(r, (x1 - x0) / tm.jc, (y1 - y0) / tm.ic);
                    const bl = (c0_, c1_, c2, c3, u, v) => (c0_ * (1 - u) + c1_ * u) * (1 - v) + (c3 * (1 - u) + c2 * u) * v;
                    const sway = SWAY_KIND[SWAY_TILES[r.id & TILE_ID]];
                    // one tile at a time: each stands on its own foot
                    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
                        const u0 = tx / nx, u1 = (tx + 1) / nx, v0 = ty / ny, v1 = (ty + 1) / ny;
                        const P = [x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v0,
                                   x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1, x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v1];
                        const UV = [bl(UVr[0], UVr[2], UVr[4], UVr[6], u0, v0), bl(UVr[1], UVr[3], UVr[5], UVr[7], u0, v0),
                                    bl(UVr[0], UVr[2], UVr[4], UVr[6], u1, v0), bl(UVr[1], UVr[3], UVr[5], UVr[7], u1, v0),
                                    bl(UVr[0], UVr[2], UVr[4], UVr[6], u1, v1), bl(UVr[1], UVr[3], UVr[5], UVr[7], u1, v1),
                                    bl(UVr[0], UVr[2], UVr[4], UVr[6], u0, v1), bl(UVr[1], UVr[3], UVr[5], UVr[7], u0, v1)];
                        const base = P[5] - foot;
                        const off = sway && S.windNow > 0 ? sway.px * S.windNow * windWave(P[0], P[1], sway.speed) : 0, pw = sway ? sway.pow : 1;
                        drawStrips(glw, P, UV, off ? sway.strips : 1, false, (x, y, h) => {
                            const up = base - y; PT[0] = x + off * Math.pow(h, pw) + dx * up + tbx; PT[1] = base + dy * up + tby;
                        });
                        drawn.push({ t: tex[r.gq], P, UV, off, pw, strips: off ? sway.strips : 1 });
                        n++;
                    }
                }
            }
        }
        // The tiles lie under the shadow layer (trees stand over it): cut each
        // one's own shape out again so a rock is not darkened by its own shadow.
        glw.hf();
        blendMax(glw.T, false);
        if (drawn.length) {
            const gl = glw.T;
            glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
            glw.Oe(1);
            for (const d of drawn) {
                glw.wc(d.t);
                drawStrips(glw, d.P, d.UV, d.strips, false, (x, y, h) => { PT[0] = x + d.off * Math.pow(h, d.pw); PT[1] = y; });
            }
            glw.hf();
            glw.ay();
        }
        return n;
    }

    // ---------------------------------------------------------------
    // Grade pass
    // ---------------------------------------------------------------
    // The game's own light sprites (lamp glows, bot camp lights, the light
    // tower, car headlights): drawn again, tinted, into a mask the grade uses
    // to warm and glow exactly where the game lights the dark - cones stay
    // cones. kind -> tint
    const MASK_KIND = { glow: [1.0, 0.72, 0.42], warm: [1.0, 0.58, 0.28], cool: [0.75, 0.88, 1.0], car: [1.0, 0.86, 0.6] };
    const MASK_TYPES = { t261: 'glow', t1144: 'glow', t1240: 'glow', t1412: 'glow', t670: 'glow', t408: 'warm', t548: 'warm', t663: 'cool', t824: 'car', t1122: 'car' };
    function drawLightMask(rt, glw, w, h) {
        const amt = lampAmount(S.fs.hour) * cfg.lamps;
        S.maskCount = 0;
        if (amt < 0.01) return 0;
        if (!S.maskTypes || S.maskTypesRt !== rt) {
            S.maskTypesRt = rt;
            S.maskTypes = typesOf(rt).filter(t => t && MASK_TYPES[t.name]).map(t => ({ t, kind: MASK_TYPES[t.name] }));
        }
        const view = S.playerLayer;
        if (!view) return 0;
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const groups = {};
        for (const { t, kind } of S.maskTypes) for (const i of instancesOf(t)) {
            if (!i || !i.visible || !(i.opacity > 0.02) || !i.$n || !i.Wb || (i.C && !i.C.visible)) continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka;
            if (b && (b.right < vl || b.left > vr || b.bottom < vt || b.top > vb)) continue;
            (groups[kind] || (groups[kind] = [])).push(i);
        }
        const kinds = Object.keys(groups);
        if (!kinds.length) return 0;
        const gl = glw.T, mp = program(glw, 'mask'), tex = texture(glw, 'mask', w, h, true);
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;
        glw.hf();
        glw.le(tex);
        glw.clear(0, 0, 0, 0);
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(mp.idx);
        glw.wh(gl.ONE, gl.ONE);          // lights add up
        glw.hf();                        // the mask program is current: tints can be set directly
        for (const kind of kinds) {
            const c = MASK_KIND[kind];
            if (mp.loc.uTint) gl.uniform3f(mp.loc.uTint, c[0], c[1], c[2]);
            if (mp.loc.uAsAlpha) gl.uniform1f(mp.loc.uAsAlpha, kind === 'car' ? 1 : 0);
            for (const i of groups[kind]) {
                const q = i.Wb;
                glw.wc(i.$n);
                glw.Oe(i.opacity);
                if (i.mc && i.mc.jk && i.mc.Ct) glw.Cd(q.eb, q.fb, q.Kb, q.Lb, q.yb, q.zb, q.wb, q.xb, i.mc.Ct);
                else glw.dk(q.eb, q.fb, q.Kb, q.Lb, q.yb, q.zb, q.wb, q.xb);
                S.maskCount++;
            }
            glw.hf();                    // draw this colour before the tint changes
        }
        if (mp.loc.uAsAlpha) gl.uniform1f(mp.loc.uAsAlpha, 0);
        glw.le(target);
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        return amt;
    }
    function drawGrade(rt, glw) {
        const gl = glw.T;
        const w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const p = program(glw, 'grade');
        const tex = texture(glw, 'frame', w, h, false);
        const u = gradeValues(rt, glw, S.fs);
        const maskAmt = drawLightMask(rt, glw, w, h);
        const maskTex = S.texs.mask ? S.texs.mask.tex : tex;

        glw.hf();                       // everything drawn so far reaches the target
        glw.wc(tex); glw.ld(p.idx);
        glw.gk(maskTex, 1 / w, 1 / h, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, []); // mask on the second texture unit
        glw.hf();                       // our texture and program are now bound
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        if (p.loc.uLightCount) gl.uniform1f(p.loc.uLightCount, lightBuf.n);
        // the light shadows on texture unit 2 (the engine uses 0 and 1)
        const ls = S.lsFrame === S.frameNo && S.texs.lshadow;
        // object-aware shafts read the sun-shadow texture on unit 3
        const sun = cfg.raysMode !== 'static' && S.sunTexFrame === S.frameNo && S.texs.shadow && S.sunTexGa > 0.01 ? S.texs.shadow : null;
        if (p.loc.uRayO) {
            const d = (S.fs && S.fs.dir) || [0, 1], stepPx = 9;
            gl.uniform4f(p.loc.uRayO, sun ? 1 : 0, -d[0] * stepPx / w, d[1] * stepPx / h, sun ? 1 / S.sunTexGa : 0);
        }
        if (sun && p.loc.samplerSun) {
            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, sun.tex);
            gl.uniform1i(p.loc.samplerSun, 3);
            gl.activeTexture(gl.TEXTURE0);
        }
        if (p.loc.uShade) gl.uniform4f(p.loc.uShade, ls ? 1 : 0, 1 / w, 1 / h, cfg.weather && cfg.puddles > 0 ? clamp01(S.wet || 0) * Math.min(1.5, cfg.puddles) : 0);
        if (ls && p.loc.samplerShade) {
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, S.texs.lshadow.tex);
            gl.uniform1i(p.loc.samplerShade, 2);
            gl.activeTexture(gl.TEXTURE0);
        }
        const hazeFog = cfg.fog > 0 && S.playerLayer ? fogValues(S.fs, S.playerLayer).fog : 0;
        const haze = maskAmt ? Math.min(1.2, 1.1 * (S.rain || 0) * (1 - 0.45 * (S.snow || 0)) + 0.8 * hazeFog) : 0;
        if (p.loc.uMask) gl.uniform4f(p.loc.uMask, maskAmt ? 0.55 * maskAmt : 0, 0.08, S.flash || 0, haze);
        if (p.loc.uCA) gl.uniform4f(p.loc.uCA, (S.caAmt || 0) * (S.zoomFx !== undefined ? S.zoomFx : 1), 0, 0, 0);   // (round 57e: gone zoomed out)
        if (p.loc.uNvg) gl.uniform4f(p.loc.uNvg, (S.nvgNow || 0) * Math.min(1, cfg.nvg || 0), wrap(Math.floor(S.fs.t * 24) * 3.71, 64), S.nvgP45 || 0, S.lens70 || 0);
        // (round 57) sky (northern lights, cloud shadows), a hit's blood, radiation
        {
            const pl = S.playerLayer, vl = pl ? pl.Ca : 0, vt = pl ? pl.Da : 0, sx = pl ? pl.Ha - pl.Ca : w, sy = pl ? pl.Ga - pl.Da : h;
            const night = lampAmount(S.hour), sky = Math.min(2, +cfg.sky || 0), tt = S.fs.t;
            const aur = sky * (S.winter || 0) * night * (1 - 0.8 * (S.fall || 0)) * (1 - 0.7 * (S.rain || 0)) * (1 - (S.bloodMoon || 0)) * Math.min(2.2, Math.pow(S.zoomK || 1, 1.3));   // (round 57e: zoomed out, more of the sky)
            const cloudy = clamp01(0.5 + 0.6 * Math.sin(tt / 230 + 1.3)) * (1 - (S.rain || 0)), cld = S.inB ? 0 : sky * cloudy * (1 - night) * 0.3;
            S.auroraNow = aur; S.cloudNow = cld;
            if (p.loc.uSkyA) gl.uniform4f(p.loc.uSkyA, aur, cld, tt % 6400, 0);
            if (p.loc.uSkyO) gl.uniform4f(p.loc.uSkyO, wrap(vl / 600, 64), wrap(vt / 600, 64), sx / 600, sy / 600);
            if (p.loc.uArt) gl.uniform2f(p.loc.uArt, sx / ART, sy / ART);
            const hd = S.hurtDir || [0, 1];
            if (p.loc.uHurt) gl.uniform4f(p.loc.uHurt, hd[0], hd[1], (S.hurtAmt || 0) * Math.min(2, +cfg.screenFx || 0) * (S.zoomFx !== undefined ? S.zoomFx : 1), S.hurtSeed || 0);   // (round 57e: gone zoomed out)
            if (p.loc.uRad) gl.uniform4f(p.loc.uRad, (S.radNow || 0) * Math.min(2, +cfg.screenFx || 0) * (S.zoomFx !== undefined ? S.zoomFx : 1), tt % 600, 0, 0);   // (round 57e: gone zoomed out)
        }
        if (lightBuf.n && p.loc.uLights) gl.uniform4fv(p.loc.uLights, lightBuf.pos.subarray(0, (Q() >= 1 ? 12 : 8) * 4));
        if (lightBuf.n && p.loc.uLightCol) gl.uniform3fv(p.loc.uLightCol, lightBuf.col.subarray(0, (Q() >= 1 ? 12 : 8) * 3));
        for (const name of GRADE_UNIFORMS) {
            const v = u[name], at = p.loc[name];
            if (!at) continue;
            if (v.length === 4) gl.uniform4f(at, v[0], v[1], v[2], v[3]);
            else gl.uniform3f(at, v[0], v[1], v[2]);
        }
        glw.wh(gl.ONE, gl.ZERO);        // replace, not blend
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        if (ls) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
        if (sun) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
        glw.ay();
        glw.ld(0);
        rt.X = true;                    // grain and fog move: keep redrawing
        S.frames++;
    }

    // Wet ground pass (before the shadows, so they fall on the wet ground).
    const PUD_CELL = 80;    // world px per puddle noise cell
    function drawWet(rt, glw, view) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const p = program(glw, 'wet'), tex = texture(glw, 'frame', w, h, false);
        const vl = view.Ca, vt = view.Da, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da;
        const night = lampAmount(S.hour);
        const sky = [lerp(0.55, 0.12, night), lerp(0.60, 0.15, night), lerp(0.68, 0.26, night)];
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        if (p.loc.uWet) gl.uniform4f(p.loc.uWet, S.wet * cfg.puddles, ((performance.now() - S.t0) / 1000) % 64, 1, S.rain || 0);
        if (p.loc.uPud) gl.uniform4f(p.loc.uPud, ((vl / PUD_CELL) % 64 + 64) % 64, ((vt / PUD_CELL) % 64 + 64) % 64, spanX / PUD_CELL, spanY / PUD_CELL);
        if (p.loc.uSky) gl.uniform3f(p.loc.uSky, sky[0], sky[1], sky[2]);
        // (round 56) rain rings: more cells drop the harder it rains
        // (round 57) the nearest lights (fires, lamps, headlights, muzzle flashes - the lit night only) mirrored in the puddles
        if (p.loc.uRefS) {
            if (S.lightsFrame !== S.frameNo && S.fs) gatherLights(rt, S.fs, vl, vt, spanX, spanY);
            // (12-23) the two arrays kept (were made new every frame of rain: garbage for the collector on phones)
            const n = +cfg.reflections > 0 ? Math.min(6, lightBuf.n) : 0, pos = S.refPos || (S.refPos = new Float32Array(24)), col = S.refCol || (S.refCol = new Float32Array(18)), k = Math.min(2, +cfg.reflections || 0);
            pos.fill(0); col.fill(0);
            for (let j = 0; j < n; j++) {
                pos[j * 4] = lightBuf.pos[j * 4]; pos[j * 4 + 1] = lightBuf.pos[j * 4 + 1]; pos[j * 4 + 2] = 9 / spanY; pos[j * 4 + 3] = lightBuf.pos[j * 4 + 3] * k * 0.8;
                col[j * 3] = lightBuf.col[j * 3]; col[j * 3 + 1] = lightBuf.col[j * 3 + 1]; col[j * 3 + 2] = lightBuf.col[j * 3 + 2];
            }
            if (p.loc.uRef) gl.uniform4fv(p.loc.uRef, pos);
            if (p.loc.uRefCol) gl.uniform3fv(p.loc.uRefCol, col);
            gl.uniform4f(p.loc.uRefS, n, spanX / ART, spanY / ART, spanX / spanY);
            S.reflectN = n;
        }
        if (p.loc.uRip) gl.uniform4f(p.loc.uRip, Math.min(2, +cfg.ripples || 0), ((performance.now() - S.t0) / 1000) % 4096, Math.min(0.85, 0.15 + 0.7 * (S.rain || 0)) * ((S.rain || 0) > 0.02 ? 1 : 0), 0);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
    }

    // Water pass: right after the Water layer, before the shadows and roofs.
    const WAT_CELL = 44;    // world px per swell noise cell
    const WATER_TYPES = { t208: 1 }; // tilemap_water: sea, lakes, rivers
    function drawWater(rt, glw, layer) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        S.waterDrawn = 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        if (!S.waterTypes || S.waterTypesRt !== rt) {
            S.waterTypesRt = rt;
            S.waterTypes = typesOf(rt).filter(t => t && WATER_TYPES[t.name]);
        }
        const vl = layer.Ca, vt = layer.Da, vr = layer.Ha, vb = layer.Ga;
        const maps = [];
        for (const t of S.waterTypes) for (const i of instancesOf(t)) {
            if (!i || !i.visible || !(i.opacity > 0.02) || i.C !== layer || typeof i.nb !== 'function') continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka;
            if (b && (b.right < vl || b.left > vr || b.bottom < vt || b.top > vb)) continue;
            maps.push(i);
        }
        if (!maps.length) return;
        const fs = S.fs, k = fs.k, night = lampAmount(fs.hour);
        const mp = program(glw, 'sil'), p = program(glw, 'water'); // sil: alpha-only coverage
        const mask = texture(glw, 'water', w, h, false), tex = texture(glw, 'frame', w, h, false);
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;

        // 1. where the water is: the tilemaps drawn again, alpha only
        glw.hf();
        glw.le(mask);
        glw.clear(0, 0, 0, 0);
        const sc = typeof layer.Lc === 'function' ? layer.Lc() : 1, ang = typeof layer.ib === 'function' ? layer.ib() : 0;
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(mp.idx);
        glw.ay();
        for (const tm of maps) tm.nb(glw);
        // (round 61e) the bridge is not water: every visible railway bridge (t1489, on this same Water layer) erased from the
        // mask with its own alpha - no waves / glints on the deck and railings (user: "remove the wave/shine effect of the water
        // on the bridge")
        S.wBridgeTypes = railBridgeTypes(rt);
        const cuts = [];
        for (const T of S.wBridgeTypes) for (const i of instancesOf(T)) {
            if (!i || !i.visible || i.C !== layer || typeof i.nb !== 'function') continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka; if (b && !(b.right < vl || b.left > vr || b.bottom < vt || b.top > vb)) cuts.push(i);
        }
        if (cuts.length) { glw.hf(); glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); for (const i of cuts) i.nb(glw); glw.hf(); glw.ay(); S.waterBridgeCuts = cuts.length; } else S.waterBridgeCuts = 0;
        // (oilrig-water) an OilRig is not water: its deck / legs / floors drawn so far erased from the mask (mdz_oilrig.js MDZOilRig.maskCut)
        if (window.MDZOilRig && typeof MDZOilRig.maskCut === 'function') try { glw.hf(); glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); S.waterRigCuts = MDZOilRig.maskCut(glw); glw.hf(); glw.ay(); glw.ld(mp.idx); } catch (e) { S.waterRigCuts = -1; }
        glw.hf();
        glw.le(target);

        // 2. the frame so far through the water shader
        const spanX = vr - vl, spanY = vb - vt, t = fs.t, r = fs.rain;
        const amp = (1.2 + 1.3 * r) * cfg.water * (1 - 0.6 * (S.winter || 0));   // world px the bottom shifts by (cold water: calmer)
        // glints: warm sun by day (strongest low in the sky), faint cool moon at night
        const day = 1 - night, sunLow = 1 - Math.abs(fs.dir[1]);
        const gs = cfg.water * (1 - 0.8 * r) * (day * (0.30 + 0.45 * sunLow) + night * 0.16);
        const gc = [lerp(0.70, k.rayCol[0], day), lerp(0.80, k.rayCol[1], day), lerp(1.00, k.rayCol[2], day)];
        // warm grades would turn the blue-green water olive: lean it back
        const tn = k.tint, lum = (tn[0] + tn[1] + tn[2]) / 3;
        const warm = clamp01((tn[0] - tn[2]) / 0.35) * 0.65 * Math.min(1, cfg.water);
        const comp = tn.map(v => lerp(1, lum / Math.max(0.2, v), warm));
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.gk(mask, 1 / w, 1 / h, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, []); // mask on the second texture unit
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        const L = p.loc;
        if (L.uWatA) gl.uniform4f(L.uWatA, wrap(vl / WAT_CELL, 64), wrap(vt / WAT_CELL, 64), spanX / WAT_CELL, spanY / WAT_CELL);
        if (L.uWatB) gl.uniform4f(L.uWatB, wrap(t * 0.21, 64), wrap(t * 0.13, 64), wrap(-t * 0.17, 64), wrap(t * 0.24, 64));
        if (L.uWatC) gl.uniform4f(L.uWatC, wrap(t * 0.55, 64), wrap(-t * 0.40, 64), wrap(-t * 0.47, 64), wrap(t * 0.52, 64));
        if (L.uWatD) gl.uniform4f(L.uWatD, amp / spanX, amp / spanY, 1, 0.56 + 0.12 * r);
        if (L.uGlint) gl.uniform4f(L.uGlint, gc[0] * gs, gc[1] * gs, gc[2] * gs, 0.35);
        if (L.uComp) gl.uniform3f(L.uComp, comp[0], comp[1], comp[2]);
        if (L.uIce) gl.uniform4f(L.uIce, (S.winter || 0) * Math.min(1, cfg.water), wrap(t * 0.012, 64), wrap(t * 0.004, 64), 0);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.waterDrawn = maps.length;
        rt.X = true;
    }

    // Characters and vehicles near the view: the player, zombies, survivors,
    // animals, cars. Looked up at most every 100 ms.
    const ENTITY_LAYERS = ['player', 'Zeds', 'Survivors', 'Survivors2', 'vehicles'];
    function gatherEntities(rt, view) {
        const now = performance.now();
        if (S.entsAt && now - S.entsAt < 100 && S.entsView === view) return S.ents;
        S.entsAt = now; S.entsView = view;
        const out = [], vl = view.Ca - 150, vt = view.Da - 150, vr = view.Ha + 150, vb = view.Ga + 150;
        const me = localPlayer(rt, now);
        if (me) out.push({ x: me.x, y: me.y, r: 70, me: true, i: me });
        for (const L of S.entLayers || []) {
            if (!L.visible) continue;
            for (const i of instancesOf(L)) {
                if (!i || !i.visible || !(i.opacity > 0.3) || i === me) continue;
                // (round 26) round 25's bush / grass cover sprites live on the Zeds layer: scenery, not characters
                if (i.type && (i.type.__mdzFolSway || i.type.__mdzSway)) continue;
                const w = Math.abs(i.width || 0), h = Math.abs(i.height || 0);
                if (w < 12 || h < 12 || w > 260 || h > 260) continue;   // bodies and cars, not bars or markers
                if (i.x < vl || i.x > vr || i.y < vt || i.y > vb) continue;
                // a character is several sprites stacked on one spot: keep one - the most body-like (round 26, the user:
                // "NPC companion ... have their footsteps not attached to their feets": a companion's light t548, 150x150 on
                // its spot, came first and the prints went to the light's bottom edge, ~60 px below the feet)
                const veh = L.name === 'vehicles', bodyish = veh ? 0 : Math.abs(w - 30) + Math.abs(h - 30);
                const o = out.find(o => !o.me && Math.abs(o.x - i.x) < 6 && Math.abs(o.y - i.y) < 6);
                if (o) { if (!o.veh && !veh && bodyish < o.bodyish) { o.i = i; o.x = i.x; o.y = i.y; o.bodyish = bodyish; } continue; }
                if (out.some(o => o.me && Math.abs(o.x - i.x) < 6 && Math.abs(o.y - i.y) < 6)) continue;
                out.push({ x: i.x, y: i.y, r: veh ? 90 : 55, i, veh, bodyish });
                if (out.length >= 40) break;
            }
        }
        // (round 61c) amphibious vehicles: the BRDM-2's body (t1365, an invisible box on Buildings) - wakes / spray in water
        if (!S.amphTypes || S.amphRt !== rt) { S.amphRt = rt; S.amphTypes = ['t1365'].map(n => typesOf(rt).find(t => t && t.name === n)).filter(Boolean); }
        for (const T of S.amphTypes) for (const i of instancesOf(T)) {
            if (!i || i.x < vl || i.x > vr || i.y < vt || i.y > vb || out.some(o => o.i === i)) continue;
            out.push({ x: i.x, y: i.y, r: 100, i, veh: true, amph: true, bodyish: 0 });
        }
        S.ents = out;
        return out;
    }
    function fogValues(fs, view) {
        const k = fs.k, r = fs.rain, t = fs.t, sw = S.snow || 0;
        const fog = Math.min(1, (k.fog + 0.35 * r + 0.3 * (S.fall || 0) * (S.winter || 0) * Math.min(1.5, cfg.snowfall)) * cfg.fog);
        // rain/snow haze is grey by day but dark at night (it glowed, and the
        // clearing around the player looked like a dark hole)
        const lit = 0.28 + 0.72 * (1 - lampAmount(fs.hour));
        const col = k.fogCol.map((v, i) => lerp(v, lerp([0.55, 0.58, 0.62][i], [0.84, 0.87, 0.92][i], sw) * lit, r * (0.6 + 0.25 * sw)));
        const vl = view.Ca, vt = view.Da, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da;
        return { fog, col, vl, vt, spanX, spanY, fx: wrap(vl / FOG_CELL + t * 0.030, 64), fy: wrap(vt / FOG_CELL + t * 0.009, 64), edge: 0.35 + 0.25 * r, warp: wrap(t * 0.05, 64) };
    }
    const clearBuf = new Float32Array(32);
    function drawFogField(rt, glw, view) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return false;
        const v = fogValues(S.fs, view);
        if (v.fog < 0.005) return false;
        const div = Q() >= 2 ? 4 : 6, fw = Math.max(32, Math.ceil(w / div)), fh = Math.max(20, Math.ceil(h / div));
        const p = program(glw, 'foggen'), tex = texture(glw, 'fog', fw, fh, true);
        // the nearest characters part the fog
        const ents = gatherEntities(rt, view).slice().sort((a, b) =>
            Math.hypot(a.x - (v.vl + v.spanX / 2), a.y - (v.vt + v.spanY / 2)) - Math.hypot(b.x - (v.vl + v.spanX / 2), b.y - (v.vt + v.spanY / 2)));
        let n = 0;
        for (const e of ents) {
            if (n >= 8) break;
            clearBuf[n * 4] = (e.x - v.vl) / v.spanX; clearBuf[n * 4 + 1] = (e.y - v.vt) / v.spanY;
            clearBuf[n * 4 + 2] = e.r / v.spanY; clearBuf[n * 4 + 3] = e.me ? 0.85 : 0.6;
            n++;
        }
        // Same view, same people in it: the fog only drifts, so the field is
        // redrawn 20 times a second instead of every frame
        sigReset(); sigMix(fw); sigMix(fh); sigMix(v.vl); sigMix(v.vt); sigMix(v.spanX); sigMix(v.spanY); sigMix(v.fog * 1000); sigMix(v.edge * 1000); sigMix(n);
        for (let i = 0; i < n * 4; i++) sigMix(clearBuf[i] * 4096);
        const fsig = SIG.h, fnow = S.fs.now, FC = S.fogCache;
        if (FC && FC.sig === fsig && FC.tex === tex && fnow >= FC.at && fnow - FC.at < 50) {
            S.fogCol = v.col; S.fogFrame = S.frameNo; S.fogReused = (S.fogReused || 0) + 1;
            return true;
        }
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;
        glw.hf();
        glw.le(tex);
        gl.viewport(0, 0, fw, fh);
        glw.ld(p.idx);
        glw.hf();
        const L = p.loc;
        if (L.uFogA) gl.uniform4f(L.uFogA, v.fx, v.fy, v.spanX / FOG_CELL, v.spanY / FOG_CELL);
        if (L.uFogB) gl.uniform4f(L.uFogB, v.fog, v.edge, v.warp, 1);
        if (L.uFogS) gl.uniform4f(L.uFogS, w / Math.max(1, h), n, 0, 0);
        if (L.uClear) gl.uniform4fv(L.uClear, clearBuf);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.le(target);
        gl.viewport(0, 0, w, h);
        glw.ay();
        glw.ld(0);
        S.fogCol = v.col;
        S.fogFrame = S.frameNo;
        S.fogCache = { sig: fsig, tex, at: fnow };
        return true;
    }
    function drawFogComposite(glw, share) {
        const t = S.texs.fog;
        if (!t || S.fogFrame !== S.frameNo || !(share > 0)) return;
        const gl = glw.T, p = program(glw, 'fogcomp'), c = S.fogCol || [0.8, 0.8, 0.8];
        glw.hf();
        glw.wc(t.tex); glw.ld(p.idx);
        glw.hf();
        if (p.loc.uFogC) gl.uniform4f(p.loc.uFogC, c[0], c[1], c[2], share);
        glw.ay();
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ld(0);
        glw.wc(null);
    }
    // Ground fog lies under trees, roofs and people (they stand in it); a
    // thinner haze over everything keeps the distance soft.
    // share of the fog under the objects / over everything, per fog style
    const fogShares = () => cfg.fogMode === 'top' ? [0, 1] : cfg.fogMode === 'ground' ? [0.85, 0] : [0.72, 0.5];

    // ---------------------------------------------------------------
    // Line of sight (MiniDayZ 2 style): the player sees in a circle around
    // them, and building walls and shut doors block the view.
    //   walls   every enterable building's interior sprite (b_*_int) is a
    //           Solid whose collision polygon traces its walls as a thin loop,
    //           open where the doors are; a shut door is a small thin t348
    //           plug in that gap (opening the door destroys it). Other t348
    //           (tree bases, fences, furniture) do not block the view.
    //   ground  where a wall hides it, or past the range, the ground, floors
    //           and loot are drawn darker (under people, trees, roofs, cars)
    //   hidden  zombies, animals, people, other players (and their names)
    //           and loot out of sight fade out
    // Local rendering only: each player's copy works out its own view.
    // ---------------------------------------------------------------
    const VIS_BASE_R = 380;               // world px seen at visionRange 1
    const VIS_WALL_RE = /_int-sheet/;
    const VIS_PLUG = 't348';
    const VIS_HIDE_LAYERS = { Zeds: 1, Survivors: 1, S_pants: 1, S_clothing: 1, s_vests: 1, s_helmets: 1, s_backpack: 1, s_weapons: 1,
        Survivors2: 1, s_pants2: 1, s_clothing2: 1, s_vests2: 1, s_helmets2: 1, s_backpack2: 1, s_weapons2: 1,
        player: 1, player_pants: 1, player_hands: 1, player_clothing: 1, player_vests: 1, player_helmets: 1, player_backpacks: 1, player_weapons: 1,
        items_on_ground: 1, Rain: 1 };
    // on items_on_ground, but scenery: (round 55, the user: "make the fence visible, its being hidden by the line of sight") the map's
    // obstacles and props (create_map_location spawns them on items_on_ground: fences, sandbags, blocks, stones, benches, haystacks,
    // field plots, eggs, wrecks, HESCO), plants and player barrels; only loot and such fade out of sight
    const VIS_KEEP_IMG = /^berry_bush|^car_save|waypoint|^obst_|^pad\d*_obst_|^fence_|^hesco|^ee_|^b_|^shidui|^3g_egg|^ws_egg|^xlzx|^pillar|^lighthouse|^waterpump|^plant_|^barrel_base|^spawn_loot/;    const VIS_RAIN_IMG = /^npc_hp_bar|^zed_.*shadow/;          // the Rain layer: only zombie health bars and shadows
    const VIS_NEAR2 = 2 * 2;                                // the player's own sprites: always seen
    const VIS_PUSH = 0;                                      // the ground's dark starts this far behind a wall line
    const V = { on: false, frame: 0, ex: 0, ey: 0, gx: 1e9, gy: 1e9, R: 0, R2: 0, segs: [], n: 0, at: 0, last: 0, dt: 0, done: false,
        focus:false,fx:1,fy:0,fcos:0,solid: null, solidRt: null, plug: null, error: '', drawn: 0, hid: 0, labels: 0 };
    const visOn = () => V.on && cfg.visionHide !== false;
    // the walls and shut doors around (ex, ey), as segments x1,y1,x2,y2
    function visGather(rt, ex, ey, reach) {
        if (!V.solid || V.solidRt !== rt) {
            V.solidRt = rt;
            V.solid = typesOf(rt).filter(t => t && (t.qb || []).some(b => b && /^Solid/.test(b.name)));
            V.plug = typesOf(rt).find(t => t && t.name === VIS_PLUG) || null;
        }
        const out = [];
        for (const t of V.solid) {
            if (t.__mdzVisWall === false) continue;
            for (const i of instancesOf(t)) {
                if (!i || !i.mc || !i.C) continue;
                if (t.__mdzVisWall === undefined) {
                    const src = i.mc.N && i.mc.N.src;
                    if (!src) continue;
                    t.__mdzVisWall = VIS_WALL_RE.test(src);
                    if (!t.__mdzVisWall) break;
                }
                const w = i.width, h = i.height, ext = Math.abs(w) + Math.abs(h);
                if (Math.abs(i.x - ex) > reach + ext || Math.abs(i.y - ey) > reach + ext) continue;
                if (i.Z && i.Z.solidEnabled === false) continue;
                if (typeof i.la === 'function') i.la();
                // Use the engine's collision polygon, including its origin and rotation.
                // An empty custom polygon means the normal rectangular collider, not no wall.
                const poly = i.Ia;
                if (poly && typeof poly.li === 'function' && !poly.li()) {
                    poly.Ng(w, h, i.u || 0);
                    const points = poly.Xa, n = poly.hd;
                    for (let k = 0; k < n; k++) {
                        const j = (k + 1) % n;
                        out.push(i.x + points[k * 2], i.y + points[k * 2 + 1],
                            i.x + points[j * 2], i.y + points[j * 2 + 1]);
                    }
                } else {
                    const b = i.ka;
                    if (b) out.push(b.left, b.top, b.right, b.top, b.right, b.top, b.right, b.bottom,
                        b.right, b.bottom, b.left, b.bottom, b.left, b.bottom, b.left, b.top);
                }
            }
        }
        // shut doors: small thin plugs (the others are tree bases, fences, furniture)
        for (const i of instancesOf(V.plug)) {
            if (!i || !i.C || i.x < 0 || i.y < 0) continue;
            // (round 79 last list 12-23, the user: "the road light poles are flickering, like they arent part of the game") the road props' foot blocks
            // (net/mdz_props.js: a 5-9 x 6 t348 under each lamp / sign / traffic light) are no shut door: as a plug each threw a long dark wedge that swung with every step
            if (i.__mdzProp) continue;
            const w = Math.abs(i.width), h = Math.abs(i.height);
            if (Math.min(w, h) > 10 || Math.max(w, h) > 32) continue;
            if (Math.abs(i.x - ex) > reach || Math.abs(i.y - ey) > reach) continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka;
            if (!b) continue;
            out.push(b.left, b.top, b.right, b.top, b.right, b.top, b.right, b.bottom,
                b.right, b.bottom, b.left, b.bottom, b.left, b.bottom, b.left, b.top);
        }
        return out;
    }
    // Once per frame: where the player's eyes are and the walls around them
    // (walls looked up again every 120 ms, or after a step of 60 px).
    function visionFrame(rt, layout, now) {
        V.on = false; V.done = false;
        if (!(cfg.vision > 0) || !layout || layout.name !== 'Map') return;
        const me = localPlayer(rt, now);
        if (!me) return;
        V.dt = Math.min(0.1, Math.max(0, (now - (V.last || now)) / 1000)); V.last = now;
        V.frame++;
        // the eyes: the drawn body (t181; its clothes sit exactly on it), else the mover
        if (!V.bodyType || V.bodyRt !== rt) { V.bodyRt = rt; V.bodyType = typesOf(rt).find(x => x && x.name === 't181') || null; }
        let body = null;
        for (const i of instancesOf(V.bodyType)) if (i && !i.__mdzRemoteVisual && !i.__mdzHurtbox) { body = i; break; }
        const eye = body || me;
        V.ex = eye.x; V.ey = eye.y;
        V.R = VIS_BASE_R * Math.max(0.3, Math.min(3, +cfg.visionRange || 1)) * (S.lens70 === 3 ? 0.9 : 1);   // (round 70) the Maska visor: 10% shorter
        V.R2 = V.R * V.R * 0.9;
        // Focus is a visual cone only. Native weapon/target/bullet distances are unchanged.
        V.focus=false;V.fx=1;V.fy=0;V.fcos=0;
        const globals=globalsList(rt),read=name=>{const q=globals.find(v=>v.name===name);return q?q.data:0;};
        // (round 37, the user: "wheres the focus line of sight cone where in the auto aim, it shows it. but it doesnt show in manual aim")
        // the focus also while a manual aim is steady - the PC's right button, the touch aim stick or a swipe ($pc_steady / $aim_steady):
        // toward the aim marker t507 (where the manual aim puts it), the weapon's range
        const manualAim=Number(read('pc_steady'))===1||Number(read('aim_steady'))===1;
        if(body&&body.cc&&Number(body.cc[3])>0&&((Number(read('isAim'))===1&&Number(read('mp_auto_aim'))===1)||manualAim)){
            const targetType=typesOf(rt).find(t=>t&&t.name==='t507'),marker=instancesOf(targetType)[0];
            {const hasTarget=marker&&marker.visible&&marker.cc&&Number(marker.cc[0])>=0&&typeof rt.tj==='function'&&rt.tj(Number(marker.cc[0]));
                const toMarker=hasTarget||(manualAim&&marker&&Math.hypot(marker.x-eye.x,marker.y-eye.y)>4);
                const dx=toMarker?marker.x-eye.x:Math.cos(Number(me.u)||0),dy=toMarker?marker.y-eye.y:Math.sin(Number(me.u)||0),d=Math.hypot(dx,dy);
                if(d>0.0001){let half=Number(body.cc[3])===2?45:35;
                    const weapon=typeof rt.tj==='function'?rt.tj(Number(body.cc[Number(body.cc[3])===2?43:2])):null;
                    if(weapon&&weapon.cc&&Number(weapon.cc[Number(body.cc[3])===2?18:17])>0)half=Number(body.cc[3])===2?38:25;
                    V.focus=true;V.fx=dx/d;V.fy=dy/d;V.fcos=Math.cos(half*Math.PI/180);
                    // Aimed firearms use their actual native acquisition range, including supported scopes.
                    // The host multiplier scales every player's baseline and aimed range equally.
                    const weaponR=Math.max(1,(Number(read("weapon_r"))||400)*Math.max(.3,Math.min(3,+cfg.visionRange||1.5))/1.5)*(S.lens70===3?.9:1);   // (round 70) the Maska visor
                    // round 9 ("the aim cone range adapts when aiming at a target") / round 10 ("aiming cones are too short ... the
                    // entity is far out in the edge of the cone to the point it's hidden"): never shorter than the weapon's range,
                    // and always 160 px past a locked target (a scoped shot beyond the weapon's range included); it grows at once
                    // and shrinks eased, so the target never drops out of it
                    if(hasTarget){const want=Math.max(weaponR,d+160);V.Rf=!V.Rf||want>V.Rf?want:V.Rf+(want-V.Rf)*0.2;V.R=V.Rf;}else{V.Rf=0;V.R=weaponR;}
                    V.R2=V.R*V.R*.9;
                }
            }
        }
        if (now - V.at > 50 || now < V.at || Math.abs(me.x - V.gx) > 16 || Math.abs(me.y - V.gy) > 16) {
            V.segs = visGather(rt, me.x, me.y, V.R + 140);
            V.n = V.segs.length; V.at = now; V.gx = me.x; V.gy = me.y;
        }
        V.on = true;
    }
    // Can the player see the point (x, y)? (in range, and no wall in between)
    function visClear(x, y) {
        const ex = V.ex, ey = V.ey, dx = x - ex, dy = y - ey;
        if (dx * dx + dy * dy > V.R2) return 0;
        if(V.focus&&(dx*V.fx+dy*V.fy)/Math.max(0.0001,Math.hypot(dx,dy))<V.fcos)return 0;
        const s = V.segs, n = V.n;
        const minx = Math.min(ex, x), maxx = Math.max(ex, x), miny = Math.min(ey, y), maxy = Math.max(ey, y);
        for (let k = 0; k < n; k += 4) {
            const ax = s[k], ay = s[k + 1], bx = s[k + 2], by = s[k + 3];
            if ((ax < minx && bx < minx) || (ax > maxx && bx > maxx) || (ay < miny && by < miny) || (ay > maxy && by > maxy)) continue;
            const rx = bx - ax, ry = by - ay, den = dx * ry - dy * rx;
            if (Math.abs(den)<0.000001) {
                // Looking along a wall must not reveal its far corner through a collinear gap.
                if(Math.abs((ax-ex)*dy-(ay-ey)*dx)<0.0001){const len2=dx*dx+dy*dy,t1=((ax-ex)*dx+(ay-ey)*dy)/len2,t2=((bx-ex)*dx+(by-ey)*dy)/len2;if(Math.max(t1,t2)>0.0001&&Math.min(t1,t2)<0.9999)return 0;}
                continue;
            }
            const qx = ax - ex, qy = ay - ey;
            const t = (qx * ry - qy * rx) / den, u = (qx * dy - qy * dx) / den;
            if (t > 0 && t < 1 && u >= 0 && u <= 1) return 0;
        }
        return 1;
    }
    // How much of a sprite on a hidden-when-unseen layer shows (0..1), eased
    // so things fade in as they come into view and out as they leave it.
    let VIS_IN = null;   // (round 79 Q7) the sprite whose draw the line of sight is in (proto.nb)
    function visAlpha(i) {
        if (i.__mdzVf === V.frame) return i.__mdzVa;
        // (round 28, the user: "i want the bushes to render always, the line of sight somewhat hides it") the bush / grass covers
        // (MDZNet folTick's sprites, on the Zeds layer - their type marked __mdzFolSway) are scenery: drawn out of sight too,
        // unless the panel's "Line of sight hides bushes" is on
        if (!cfg.visionBushes && i.type && i.type.__mdzFolSway) { i.__mdzVa = 1; i.__mdzVf = V.frame; return 1; }
        const L = i.C.name;
        let target = 1;
        if (L === 'items_on_ground' || L === 'Rain') {
            const fr = i.mc;
            let keep = fr ? fr.__mdzVisKeep : true;
            if (fr && keep === undefined) {
                const n = imageName(i);
                keep = n ? (L === 'Rain' ? !VIS_RAIN_IMG.test(n) : VIS_KEEP_IMG.test(n)) : true;
                if (n) fr.__mdzVisKeep = keep;
            }
            if (keep) { i.__mdzVf = V.frame; i.__mdzVa = 1; return 1; }
        }
        const dx = i.x - V.ex, dy = i.y - V.ey;
        // the player's own body and clothes (exactly on the eyes): always, no fade
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) { i.__mdzVa = 1; i.__mdzVf = V.frame; return 1; }
        if (dx * dx + dy * dy > VIS_NEAR2) target = visClear(i.x, i.y);
        let a = (i.__mdzVa === undefined || i.__mdzVf < V.frame - 30) ? target : i.__mdzVa;
        a += (target - a) * Math.min(1, V.dt * (target > a ? 9 : 5));
        if (Math.abs(a - target) < 0.02) a = target;
        i.__mdzVa = a; i.__mdzVf = V.frame;
        if (a < 0.01) V.hid++;
        return a;
    }
    // Right after the shadows (over the ground, floors and loot, under people,
    // trees, roofs and cars): what the walls hide, and past the range, darker.
    function visionPass(layer, glw) {
        if (V.done || !V.on || !S.shadowBoundary || layer.index <= S.shadowBoundary.index) return;
        V.done = true;
        if (V.error) return;
        const rt = runtime(); glw = glw || glwOf(rt);
        if (!rt || !glw) return;
        try { drawVision(glw, S.shadowBoundary); }
        catch (e) {
            V.error = String(e && e.message || e);
            try { glw.le(S.layoutRef.el()); glw.T.viewport(0, 0, glw.width | 0, glw.height | 0); glw.ay(); glw.ld(0); glw.wc(null); } catch (x) {}
            console.warn('[MDZ Lighting] line of sight disabled:', V.error);
        }
    }
    // (round 79 Q27, the user: "the lights on these road light poles are very small") the game's light cones t663 on a lit night layer (the road
    // lamps of mdz_props.js, the floodlight towers t439) lift the line of sight's range darkness inside their pool - a lamp is seen from afar;
    // the walls still hide it. The 4 nearest the view: V.ol = [u, v, range / radius, strength] x 4 (strength 0 = none)
    const VIS_LIT = { rt: null, T: null, night: null };
    function visLights(rt, vl, vt, spanX, spanY) {
        const o = V.ol || (V.ol = new Float32Array(16)); o.fill(0); V.olN = 0;
        try {
            if (VIS_LIT.rt !== rt) { VIS_LIT.rt = rt; VIS_LIT.T = typesOf(rt).find(t => t && t.name === 't663') || null; VIS_LIT.night = null; }
            if (!VIS_LIT.night || VIS_LIT.night.name !== 'night') { const ls = rt && rt.wa && rt.wa.ua; VIS_LIT.night = ls ? ls.find(l => l && l.name === 'night') || null : null; }
            const L = VIS_LIT.night, T = VIS_LIT.T; S.nightGlows = T ? instancesOf(T).length : 0;   // (12-23 status: every light cone t663 there is - must stay flat while you stand still)
            if (!L || !T || !L.visible || !(L.opacity > 0.05) || !(V.R > 0)) return;
            const cx0 = vl + spanX / 2, cy0 = vt + spanY / 2, got = [];
            for (const i of instancesOf(T)) {
                if (!i || i.C !== L || !i.visible || !(i.opacity > 0.05)) continue;
                const fr = i.mc, hx = fr && isFinite(fr.Mc) ? fr.Mc : 0.5, hy = fr && isFinite(fr.Nc) ? fr.Nc : 0;
                const cx = i.x + (0.5 - hx) * i.width, cy = i.y + (0.5 - hy) * i.height, rad = 0.45 * Math.max(Math.abs(i.width), Math.abs(i.height));
                if (!(rad > 10) || cx < vl - rad || cx > vl + spanX + rad || cy < vt - rad || cy > vt + spanY + rad) continue;
                got.push([Math.hypot(cx - cx0, cy - cy0), cx, cy, rad, Math.min(0.92, i.opacity * 1.3 * Math.min(1, L.opacity / 0.9))]);
            }
            got.sort((a, b) => a[0] - b[0]);
            for (let k = 0; k < Math.min(4, got.length); k++) { const g = got[k]; o[k * 4] = (g[1] - vl) / spanX; o[k * 4 + 1] = (g[2] - vt) / spanY; o[k * 4 + 2] = V.R / g[3]; o[k * 4 + 3] = g[4]; V.olN++; }
        } catch (e) { o.fill(0); V.olN = 0; }
    }
    function visLightUniforms(gl, loc) { const o = V.ol; for (let k = 0; k < 4; k++) { const u = loc['uVisL' + k]; if (u) gl.uniform4f(u, o ? o[k * 4] : 0, o ? o[k * 4 + 1] : 0, o ? o[k * 4 + 2] : 1, o ? o[k * 4 + 3] : 0); } }
    function drawVision(glw, view) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga, spanX = vr - vl, spanY = vb - vt;
        if (!(spanX > 0) || !(spanY > 0)) return;
        const fw = Math.max(16, Math.ceil(w / 2)), fh = Math.max(16, Math.ceil(h / 2));
        const gp = program(glw, 'visgen'), cp = program(glw, 'viscomp'), tex = texture(glw, 'vis', fw, fh, true);
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;
        glw.hf();
        glw.le(tex);
        gl.viewport(0, 0, fw, fh);
        glw.clear(0, 0, 0, 0);
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(gp.idx);
        glw.wh(gl.ONE, gl.ONE);
        glw.Oe(1);
        // each wall edge darkens everything behind it, out past the view
        // (an edge outside the view hides nothing inside it: the view is convex).
        // The dark starts VIS_PUSH px behind the wall line, so the wall's own
        // painted face (drawn just past its collision line) stays lit.
        const s = V.segs, n = V.n, ex = V.ex, ey = V.ey, FAR = (spanX + spanY) * 2;
        let drawn = 0;
        for (let k = 0; k < n; k += 4) {
            const ax = s[k], ay = s[k + 1], bx = s[k + 2], by = s[k + 3];
            if ((ax < vl && bx < vl) || (ax > vr && bx > vr) || (ay < vt && by < vt) || (ay > vb && by > vb)) continue;
            const d1x = ax - ex, d1y = ay - ey, d2x = bx - ex, d2y = by - ey;
            const m1 = Math.hypot(d1x, d1y) || 1, m2 = Math.hypot(d2x, d2y) || 1;
            const p1 = VIS_PUSH / m1, p2 = VIS_PUSH / m2, l1 = FAR / m1, l2 = FAR / m2;
            glw.dk(ax + d1x * p1, ay + d1y * p1, bx + d2x * p2, by + d2y * p2, bx + d2x * l2, by + d2y * l2, ax + d1x * l1, ay + d1y * l1);
            drawn++;
        }
        glw.hf();
        glw.le(target);
        gl.viewport(0, 0, w, h);
        V.drawn = drawn;
        // laid over the frame: the texture softened, and the edge of the range
        glw.wc(tex); glw.ld(cp.idx);
        glw.hf();
        const L = cp.loc, str = Math.min(0.95, Math.max(0, +cfg.vision || 0));
        if (L.uVisA) gl.uniform4f(L.uVisA, str, 1.5 / fw, 1.5 / fh, 0);
        if (L.uVisB) gl.uniform4f(L.uVisB, (ex - vl) / spanX, (ey - vt) / spanY, spanX / V.R, spanY / V.R);
        if (L.uVisC) gl.uniform4f(L.uVisC, 0.02, 0.025, 0.035, 0.8);
        if (L.uVisD) gl.uniform4f(L.uVisD,V.fx,V.fy,V.fcos,V.focus?1:0);
        visLights(runtime(), vl, vt, spanX, spanY); visLightUniforms(gl, L);
        // (round 58c) the same values and the texture for the bushes / trees drawn above (visobj), for the rest of this frame
        V.ou = [str, 1.5 / fw, 1.5 / fh, (ex - vl) / spanX, (ey - vt) / spanY, spanX / V.R, spanY / V.R, V.fx, V.fy, V.fcos, V.focus ? 1 : 0];
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE0);
        V.oFrame = S.frameNo; V.oBound = true; V.oSet = -1;
        glw.ay();
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ld(0);
        glw.wc(null);
    }
    // Other players' names (the MP mod's DOM labels, class mdzNick, placed
    // 30 px above the body): hidden with the body. Only 'visibility' is used,
    // which the MP mod never sets, so nothing of its own is overwritten.
    let visNickEls = null;
    function visionLabels(rt) {
        if (!visNickEls) { if (typeof document.getElementsByClassName !== 'function') return; visNickEls = document.getElementsByClassName('mdzNick'); }
        if (!visNickEls.length) return;
        const on = visOn(), view = S.playerLayer, cv = on && ((rt && rt.canvas) || document.getElementById('c2canvas'));
        const rc = cv ? cv.getBoundingClientRect() : null;
        V.labels = 0;
        for (let k = 0; k < visNickEls.length; k++) {
            const el = visNickEls[k];
            if (!on || !view || !rc || !(rc.width > 0)) { if (el.style.visibility) el.style.visibility = ''; continue; }
            if (el.style.display === 'none') continue;
            const sx = parseFloat(el.style.left), sy = parseFloat(el.style.top);
            if (!isFinite(sx) || !isFinite(sy)) continue;
            const wx = view.Ca + (sx - rc.left - window.scrollX) / rc.width * (view.Ha - view.Ca);
            const wy = view.Da + (sy - rc.top - window.scrollY) / rc.height * (view.Ga - view.Da) + 30;
            const dx = wx - V.ex, dy = wy - V.ey;
            const seen = dx * dx + dy * dy <= VIS_NEAR2 || visClear(wx, wy);
            const want = seen ? '' : 'hidden';
            if (el.style.visibility !== want) el.style.visibility = want;
            if (!seen) V.labels++;
        }
    }

    // ---------------------------------------------------------------
    // (round 32) The PC aim, MDZ2X's way. The user: "i dont like the current manual aim and shoot for PC / please make it
    // similar and beautifully like this mdz2x, you can change the line of sight and camera etc." MDZ2X 0.1.49 (MDZ2.Runtime.dll,
    // read from its IL):
    //   GameCursor   the system cursor hidden in the game; a crosshair at the pointer; while aiming a gun a dot and a ring as
    //                wide as the spread at that distance (2 x tan(spread) x distance, eased by 1 - e^(-22 dt), 10 - 400 px);
    //                on an auto-aim target the cursor sits on the target
    //   AimCone      while aiming: a wedge from the feet, half-angle max(0.5, spread), as long as the weapon's range and
    //                stopped by what is in the way (RangeAlong), warm (1, 0.95, 0.65), alpha 0.16 at the feet to 0.04 at the end,
    //                under the characters
    //   CameraRig    aiming: _aimK to 1 (an auto-aim lock 0.7) at 10 / s; the view 1 / lerp(1, 0.85, smoothstep(k)) nearer;
    //                the camera eased toward the aim (patch 97u: 18 % of the cursor's offset)
    // Here (PC controls, in the world - the game's $pc_on, patch 97t): the spread is the game's own cone ($dispersion_angle:
    // a shot leaves at the aim's angle +- it), the range its bullet's ($weapon_r - 40), the walls the line of sight's
    // (building walls, shut doors, the walls' plugs) and the wooden walls' blocks (t345, round 31: they stop bullets).
    // The game's own aim marker t507 and spread lines t758 / t759 are hidden on PC (97u), this draws in their place.
    // ---------------------------------------------------------------
    const AIM_FRAG = `
varying mediump vec2 vTex;
uniform lowp sampler2D samplerFront;
uniform lowp float opacity;
uniform mediump vec4 uAim;    // colour, alpha at the feet
uniform mediump vec4 uAimB;   // alpha at the full range, soft side edges (of the width), soft start (of the range)
void main(void) {
    mediump float a = mix(uAim.a, uAimB.x, clamp(vTex.y, 0.0, 1.0));
    a *= smoothstep(0.0, uAimB.y, vTex.x) * smoothstep(1.0, 1.0 - uAimB.y, vTex.x) * smoothstep(0.0, uAimB.z, vTex.y);
    a *= opacity;
    gl_FragColor = vec4(uAim.rgb * a, a);
}`;
    const AIM_RAYS = 28, AIM_COL = [1, 0.9, 0.55], AIM_A0 = 0.22, AIM_A1 = 0.07, AIM_ZOOM = 0.85, AIM_K_SPEED = 10;
    // the edges (MDZ2X has none - its wedge is lost on snow): [colour, alpha at the feet, at the end, width in world px]
    const AIM_EDGES = [[[0, 0, 0], 0.3, 0.06, 3.2], [[1, 0.97, 0.86], 0.75, 0.14, 1.4]];
    const AIM = { on: false, aiming: false, locked: false, gun: false, k: 0, ring: 0, mx: -1, my: -1, last: 0, zoomSet: false,
        ex: 0, ey: 0, ax: 0, ay: 0, half: 0, R: 0, rays: [], segs: [], segAt: 0, segX: 1e9, segY: 1e9, done: false, drawn: 0, error: '', cv: null, cx: null, hidCursor: false };
    try {
        window.addEventListener('mousemove', e => { AIM.mx = e.clientX; AIM.my = e.clientY; }, { passive: true });
        window.addEventListener('mousedown', e => { AIM.mx = e.clientX; AIM.my = e.clientY; }, { passive: true });
    } catch (e) {}
    const aimGlobal = (rt, name) => { const q = globalsList(rt).find(v => v.name === name); return q ? q.data : 0; };
    // world -> page position of a point on a layer
    function aimToPage(L, x, y, c, rc) {
        const z = L.Lc();
        return [rc.left + ((x - (L.Ca + L.Ha) / 2) * z + c.width / 2) * rc.width / c.width, rc.top + ((y - (L.Da + L.Ga) / 2) * z + c.height / 2) * rc.height / c.height, z * rc.width / c.width];
    }
    // the walls a shot stops at, around (x, y): the line of sight's walls and the wooden walls' blocks
    function aimWalls(rt, x, y, reach) {
        const out = visGather(rt, x, y, reach);
        if (!AIM.blockType || AIM.blockRt !== rt) { AIM.blockRt = rt; const ts = typesOf(rt); AIM.blockType = ts.find(t => t && t.name === 't345') || null; AIM.plugType = ts.find(t => t && t.name === 't348') || null; }
        for (const i of instancesOf(AIM.blockType).concat(instancesOf(AIM.plugType))) {
            if (!i || !i.C || i.x < 0 || Math.abs(i.x - x) > reach || Math.abs(i.y - y) > reach) continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka; if (!b) continue;
            out.push(b.left, b.top, b.right, b.top, b.right, b.top, b.right, b.bottom, b.right, b.bottom, b.left, b.bottom, b.left, b.bottom, b.left, b.top);
        }
        return out;
    }
    // how far a ray from (ex, ey) along (dx, dy) goes before a wall (at most R)
    function aimRay(ex, ey, dx, dy, R) {
        const s = AIM.segs; let best = R;
        for (let k = 0; k < s.length; k += 4) {
            const ax = s[k], ay = s[k + 1], rx = s[k + 2] - ax, ry = s[k + 3] - ay, den = dx * ry - dy * rx;
            if (Math.abs(den) < 1e-6) continue;
            const qx = ax - ex, qy = ay - ey, t = (qx * ry - qy * rx) / den, u = (qx * dy - qy * dx) / den;
            if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
        }
        return best;
    }
    // Once a frame: the state, the zoom, the cursor
    function aimFrame(rt, layout, now) {
        const dt = Math.min(0.1, Math.max(0, (now - (AIM.last || now)) / 1000)); AIM.last = now;
        AIM.done = false; AIM.on = false; AIM.aiming = false; AIM.locked = false; AIM.gun = false;
        // (round 33) only with Video Settings "Script aim visuals (old)": the game's own sprites draw the aim now (MDZNet aimTick),
        // and MDZNet does the zoom
        if (cfg.aimScript !== true) { if (AIM.hidCursor || (AIM.cv && AIM.cv.style.display !== 'none')) aimCursor(rt, null, null, dt); return; }
        const inWorld = layout && (layout.name === 'Map' || layout.name === 'TD' || layout.name === 'Tutorial');
        let body = null, marker = null;
        if (inWorld && Number(aimGlobal(rt, 'pc_on')) === 1 && Number(aimGlobal(rt, 'GUI_control_type')) === 2) {
            if (!AIM.bodyType || AIM.bodyRt !== rt) { AIM.bodyRt = rt; const ts = typesOf(rt); AIM.bodyType = ts.find(x => x && x.name === 't181') || null; AIM.markType = ts.find(x => x && x.name === 't507') || null; }
            for (const i of instancesOf(AIM.bodyType)) if (i && !i.__mdzRemoteVisual && !i.__mdzHurtbox) { body = i; break; }
            marker = instancesOf(AIM.markType)[0] || null;
            if (body && body.C) {
                AIM.on = true;
                AIM.gun = Number(body.cc[3]) > 0;
                AIM.locked = AIM.gun && Number(aimGlobal(rt, 'pc_free')) === 0 && Number(aimGlobal(rt, 'manual_target_on')) === 0 && !!marker && Number(marker.cc[0]) >= 0;
                AIM.aiming = AIM.gun && (Number(aimGlobal(rt, 'pc_steady')) === 1 || AIM.locked);
            }
        }
        // (the view's zoom while aiming: MDZNet aimTick, round 33)
        // the cone's numbers
        if (AIM.on && AIM.aiming) {
            AIM.ex = body.x; AIM.ey = body.y;
            let tx = marker ? marker.x : body.x + 1, ty = marker ? marker.y : body.y;
            if (!AIM.locked && AIM.mx >= 0) { const c = rt.canvas || document.getElementById('c2canvas'), rc = c && c.getBoundingClientRect(), L = body.C;
                if (rc && rc.width > 0) { const z = L.Lc(); tx = (L.Ca + L.Ha) / 2 + ((AIM.mx - rc.left) * c.width / rc.width - c.width / 2) / z; ty = (L.Da + L.Ga) / 2 + ((AIM.my - rc.top) * c.height / rc.height - c.height / 2) / z; } }
            AIM.ax = tx; AIM.ay = ty;
            AIM.half = Math.max(0.5, Math.abs(Number(aimGlobal(rt, 'dispersion_angle')) || 0)) * Math.PI / 180;
            AIM.R = Math.max(60, (Number(aimGlobal(rt, 'weapon_r')) || 400) - 40);
            if (now - AIM.segAt > 120 || Math.abs(body.x - AIM.segX) > 24 || Math.abs(body.y - AIM.segY) > 24) { AIM.segs = aimWalls(rt, body.x, body.y, AIM.R + 40); AIM.segAt = now; AIM.segX = body.x; AIM.segY = body.y; }
        }
        aimCursor(rt, body, marker, dt);
    }
    // the cursor: drawn on a page canvas over the game (the system one hidden while this shows)
    function aimCursor(rt, body, marker, dt) {
        const c = rt && (rt.canvas || document.getElementById('c2canvas'));
        const show = AIM.on && cfg.aimCursor !== false && !!c;
        if (c && show !== AIM.hidCursor) { c.style.cursor = show ? 'none' : ''; AIM.hidCursor = show; }
        if (!show) { if (AIM.cv && AIM.cv.style.display !== 'none') AIM.cv.style.display = 'none'; return; }
        if (!AIM.cv) {
            const cv = document.createElement('canvas'); cv.id = 'mdzAimCursor';
            cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483000;';
            document.body.appendChild(cv); AIM.cv = cv; AIM.cx = cv.getContext('2d');
        }
        const cv = AIM.cv, x = AIM.cx, dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1)), W = window.innerWidth, H = window.innerHeight;
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
        cv.style.display = '';
        x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
        if (AIM.mx < 0) return;
        const rc = c.getBoundingClientRect(), u = Math.max(0.75, Math.min(2.2, rc.height / 600));   // (sizes for a 600 px tall game)
        let px = AIM.mx, py = AIM.my;
        if (AIM.locked && marker && marker.C) { const p = aimToPage(marker.C, marker.x, marker.y, c, rc); px = p[0]; py = p[1]; }
        const line = (x0, y0, x1, y1) => { x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
        x.lineCap = 'round';
        if (AIM.aiming && body && body.C) {
            // the dot and the spread ring (its radius: the spread at the cursor's distance, on the page)
            const p = aimToPage(body.C, body.x, body.y, c, rc), d = Math.hypot(px - p[0], py - p[1]);
            let r = d * Math.tan(AIM.half);
            r = Math.max(5 * u, Math.min(200 * u, r));
            AIM.ring = AIM.ring > 0 ? AIM.ring + (r - AIM.ring) * (1 - Math.exp(-22 * dt)) : r;
            x.strokeStyle = 'rgba(0,0,0,0.7)'; x.lineWidth = 3.4 * u; x.beginPath(); x.arc(px, py, AIM.ring, 0, Math.PI * 2); x.stroke();
            x.strokeStyle = AIM.locked ? 'rgba(255,214,140,0.95)' : 'rgba(255,255,255,0.92)'; x.lineWidth = 1.4 * u; x.beginPath(); x.arc(px, py, AIM.ring, 0, Math.PI * 2); x.stroke();
            x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.arc(px + 0.6 * u, py + 0.6 * u, 2.6 * u, 0, Math.PI * 2); x.fill();
            x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, 2 * u, 0, Math.PI * 2); x.fill();
            return;
        }
        AIM.ring = 0;
        if (AIM.gun) {
            // the crosshair: four ticks round a gap and a centre dot
            const g = 4 * u, l = 7 * u;
            for (const [w, col] of [[3.8 * u, 'rgba(0,0,0,0.72)'], [1.7 * u, AIM.locked ? 'rgba(255,214,140,0.98)' : 'rgba(255,255,255,0.98)']]) {
                x.strokeStyle = col; x.lineWidth = w;
                line(px - g - l, py, px - g, py); line(px + g, py, px + g + l, py); line(px, py - g - l, px, py - g); line(px, py + g, px, py + g + l);
            }
            x.fillStyle = 'rgba(0,0,0,0.55)'; x.beginPath(); x.arc(px, py, 1.9 * u, 0, Math.PI * 2); x.fill();
            x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, 1.1 * u, 0, Math.PI * 2); x.fill();
        } else {
            // no gun: a small ring (the melee swing goes this way)
            x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 3 * u; x.beginPath(); x.arc(px, py, 5 * u, 0, Math.PI * 2); x.stroke();
            x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1.3 * u; x.beginPath(); x.arc(px, py, 5 * u, 0, Math.PI * 2); x.stroke();
            x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, 1.2 * u, 0, Math.PI * 2); x.fill();
        }
    }
    // the wedge: over the ground, the floors and the loot, under the characters (with the line of sight's pass)
    function aimPass(layer, glw) {
        if (AIM.done || !AIM.on || !AIM.aiming || !S.shadowBoundary || layer.index <= S.shadowBoundary.index || cfg.aimCone === false) return;
        AIM.done = true;
        if (AIM.error) return;
        const rt = runtime(); glw = glw || glwOf(rt);
        if (!rt || !glw) return;
        try { drawAimCone(glw, S.shadowBoundary); }
        catch (e) {
            AIM.error = String(e && e.message || e);
            try { glw.hf(); glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); } catch (x) {}
            console.warn('[MDZ Lighting] aim cone off:', AIM.error);
        }
    }
    function drawAimCone(glw, view) {
        const gl = glw.T, ex = AIM.ex, ey = AIM.ey, R = AIM.R, half = AIM.half;
        const base = Math.atan2(AIM.ay - ey, AIM.ax - ex);
        if (!isFinite(base)) return;
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        const pts = AIM.rays; pts.length = 0;
        for (let i = 0; i <= AIM_RAYS; i++) {
            const a = base - half + (2 * half) * i / AIM_RAYS, dx = Math.cos(a), dy = Math.sin(a), len = aimRay(ex, ey, dx, dy, R);
            pts.push(ex + dx * len, ey + dy * len, len / R);
        }
        const p = program(glw, 'aimcone');
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(p.idx);
        glw.hf();
        if (p.loc.uAim) gl.uniform4f(p.loc.uAim, AIM_COL[0], AIM_COL[1], AIM_COL[2], AIM_A0);
        if (p.loc.uAimB) gl.uniform4f(p.loc.uAimB, AIM_A1, 0.07, Math.min(0.2, 14 / R), 0);
        glw.wh(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (S.texs.frame) glw.wc(S.texs.frame.tex);
        glw.Oe(1);
        for (let i = 0; i < AIM_RAYS; i++) {
            const j = i * 3, k = j + 3, u0 = i / AIM_RAYS, u1 = (i + 1) / AIM_RAYS;
            glw.OG(ex, ey, ex, ey, pts[k], pts[k + 1], pts[j], pts[j + 1], u0, 0, u1, 0, u1, pts[k + 2], u0, pts[j + 2]);
        }
        glw.hf();
        // the edges: a strip along each side ray (soft across: the shader's side softness at a half)
        for (const [col, a0, a1, w] of AIM_EDGES) {
            if (p.loc.uAim) gl.uniform4f(p.loc.uAim, col[0], col[1], col[2], a0);
            if (p.loc.uAimB) gl.uniform4f(p.loc.uAimB, a1, 0.5, Math.min(0.2, 14 / R), 0);
            for (const j of [0, AIM_RAYS * 3]) {
                const x1 = pts[j], y1 = pts[j + 1], dx = x1 - ex, dy = y1 - ey, d = Math.hypot(dx, dy) || 1, nx = -dy / d * w / 2, ny = dx / d * w / 2, v = pts[j + 2];
                glw.OG(ex + nx, ey + ny, ex - nx, ey - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny, 0, 0, 1, 0, 1, v, 0, v);
            }
            glw.hf();
        }
        glw.Oe(1);
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        AIM.drawn++;
    }

    // ---------------------------------------------------------------
    // Fireflies: at dusk and night, now and then a few of them come out
    // around trees standing together, groups of bushes and water's edge.
    // They drift and blink, and scatter and fade when anyone comes close.
    // ---------------------------------------------------------------
    const TREE_TYPES = ['t207', 't209', 't577', 't581', 't210', 't972', 't699', 't184', 't576'];
    const BUSH_TILES = { 26: 1, 27: 1, 28: 1, 29: 1, 75: 1, 76: 1, 77: 1, 78: 1 };
    // Which water tiles are the shore (partly see-through in tilemap_water.png).
    // Read once from the image; if it can't be read, no fireflies by water.
    function waterEdges() {
        if (S.waterEdgeState) return S.waterEdgeIds;
        S.waterEdgeState = 'loading';
        const img = new Image();
        img.onload = () => {
            try {
                const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
                const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
                const T = 30, cols = Math.floor(img.width / T), rows = Math.floor(img.height / T), ids = {};
                for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                    const d = cx.getImageData(c * T, r * T, T, T).data;
                    let lo = 0, hi = 0;
                    for (let i = 3; i < d.length; i += 4) { if (d[i] < 200) lo++; if (d[i] > 60) hi++; }
                    if (lo > 20 && hi > 20) ids[r * cols + c] = 1;
                }
                S.waterEdgeIds = ids; S.waterEdgeState = 'ok';
            } catch (e) { S.waterEdgeState = 'failed'; }
        };
        img.onerror = () => { S.waterEdgeState = 'failed'; };
        img.src = 'images/tilemap_water.png';
        return null;
    }
    function tilesIn(typeName, test, vl, vt, vr, vb, out, max) {
        const t = typesOf(runtime()).find(x => x && x.name === typeName);
        for (const tm of instancesOf(t)) {
            if (!tm || !tm.visible || typeof tm.kr !== 'function' || !(tm.jc > 0)) continue;
            const cw = tm.Xb * tm.jc, chh = tm.lc * tm.ic;
            for (let cx = Math.floor((vl - tm.x) / cw); cx <= Math.floor((vr - tm.x) / cw); cx++)
                for (let cy = Math.floor((vt - tm.y) / chh); cy <= Math.floor((vb - tm.y) / chh); cy++) {
                    const ch = tm.kr(cx, cy);
                    if (!ch) continue;
                    ch.Xl();
                    for (const r of ch.Ec) {
                        if (r.id === -1 || !test(r.id & TILE_ID)) continue;
                        const k = r.Ta, x0 = k.left + tm.x, y0 = k.top + tm.y;
                        const nx = Math.max(1, Math.round((k.right - k.left) / tm.jc));
                        for (let i = 0; i < nx; i++) {
                            const x = x0 + (i + 0.5) * tm.jc, y = y0 + tm.ic * 0.5;
                            if (x < vl || x > vr || y < vt || y > vb) continue;
                            out.push({ x, y });
                            if (out.length >= max) return;
                        }
                    }
                }
        }
    }
    // pairs closer than d: the midpoint of each (at most max)
    function clusters(pts, d, max) {
        const out = [];
        for (let i = 0; i < pts.length && out.length < max; i++)
            for (let j = i + 1; j < pts.length; j++) {
                const a = pts[i], b = pts[j];
                if (Math.abs(a.x - b.x) < d && Math.abs(a.y - b.y) < d && Math.hypot(a.x - b.x, a.y - b.y) < d) { out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); break; }
            }
        return out;
    }
    // (round 50, the user: "not distributed properly, it should be spawning around group of bushes and forest and nearby lakes") the
    // spots were the first 30 close pairs of the first 160 trees of a fixed type list (the forests' own trees, t578, were not on it) and
    // 25 of the first 400 shore tiles - in the order things were made, so they bunched in one part of the view. Now: every tree on the
    // Trees / Forests layers, berry bushes and the bush tiles, the shore tiles - counted in 180 px squares over the view; a square with a
    // group (3+ trees, 3+ bushes, or 4+ of both) or 2+ shore tiles is a spot at its group's middle, each spot as likely as the next
    const FLY_CELL = 180;
    function flySpots(rt, view) {
        const now = performance.now();
        if (S.flySpots && now - S.flySpotsAt < 2500) return S.flySpots;
        S.flySpotsAt = now;
        const m = 220, vl = view.Ca - m, vt = view.Da - m, vr = view.Ha + m, vb = view.Ga + m;
        const cells = new Map(), add = (x, y, kind) => { const k = Math.floor(x / FLY_CELL) + ',' + Math.floor(y / FLY_CELL); let c = cells.get(k); if (!c) cells.set(k, c = { t: 0, b: 0, g: 0, w: 0, m: 0, l: 0, r: 0, x: 0, y: 0, n: 0 }); c[kind]++; c.x += x; c.y += y; c.n++; };
        const inView = i => i && i.visible && i.x > vl && i.x < vr && i.y > vt && i.y < vb;
        const L = layoutOf(rt), treeLayers = layersOf(L).filter(l => l && (l.name === 'Trees' || l.name === 'Forests'));
        // (round 62, the user 12-08: "the fireflies are not properly distributed ... they should be distributed around group of
        // bushes/grass or a coupled forest or a wet land or lake" - r62flyspots: in a forest 0 spots, only water / swamp spots anywhere)
        //   - a forest is mostly tree CLUMPS (t210, ~150 x 170: one sprite = a group of trees) on Trees - counted as 1 tree, a clump never
        //     made a group: a big tree sprite (>= 120 x 120) now counts as a group by itself (3)
        //   - single trees (t207 / t577 / t581 / t184 ...) mostly sit on Buildings_bg / Buildings (the depth sort moves them): only the
        //     Trees / Forests layers were read - every tree type of SWAY_SPRITES now, on any layer
        //   - bushes, tall grass and reeds are cover SPRITES since round 25 (one type MDZNet marks __mdzFolSway, its frame = the old tile:
        //     0 tall grass, 1-4 bushes, 5 cattails, 6-9 snowy bushes) - the t230 tiles counted here were gone: those sprites now (reeds /
        //     cattails = wet land, as the swamp markers)
        let nT = 0; const seen = new Set();
        const tree = i => { if (seen.has(i) || nT > 2500) return; seen.add(i); nT++; add(i.x, i.y, 't'); if (i.width >= 120 && i.height >= 120) { add(i.x, i.y, 't'); add(i.x, i.y, 't'); } };
        for (const ly of treeLayers) for (const i of instancesOf(ly)) if (inView(i) && i.width > 20 && i.height > 20) tree(i);
        for (const name of Object.keys(SWAY_SPRITES)) { const k = SWAY_SPRITES[name]; if (k !== 'tree' && k !== 'pine') continue; const t = typesOf(rt).find(x => x && x.name === name); for (const i of instancesOf(t)) if (inView(i)) tree(i); }
        const berry = typesOf(rt).find(x => x && x.name === 't296');
        for (const i of instancesOf(berry)) if (inView(i)) add(i.x, i.y, 'b');
        for (const t of (S.folTypes = S.folTypes && S.folTypes.length ? S.folTypes : typesOf(rt).filter(x => x && x.__mdzFolSway))) for (const i of instancesOf(t)) {
            if (!inView(i)) continue; const f = (i.__mdzFolFrame !== undefined ? i.__mdzFolFrame : i.Y) | 0; add(i.x, i.y, f === 5 ? 'r' : f === 0 ? 'g' : 'b'); }   // (tall grass 'g': a patch needs 6+)
        const bushT = []; tilesIn('t230', id => BUSH_TILES[id], vl, vt, vr, vb, bushT, 1500); bushT.forEach(p => add(p.x, p.y, 'b'));
        const edges = waterEdges();
        if (edges) { const w = []; tilesIn('t208', id => edges[id], vl, vt, vr, vb, w, 2500); w.forEach(p => add(p.x, p.y, 'w')); }
        // (round 52, the user: "the fireflies are not properly distributed on the bush groups, coupled forest, marsh/wet land swamp thingy,
        // nearby lakes") a swamp (location marker t514 v0 52) has no bush objects to count, and a lake (v0 3) only its water's edge tiles:
        // from the map's own location markers (each the middle of its 1020 px place) - a swamp: 9 spots over it, a lake: 8 round its shore
        const mk = typesOf(rt).find(x => x && x.name === 't514');
        for (const i of instancesOf(mk)) { const v = i.cc ? Number(i.cc[0]) : -1; if (v !== 52 && v !== 3) continue;
            if (i.x < vl - 520 || i.x > vr + 520 || i.y < vt - 520 || i.y > vb + 520) continue;
            if (v === 52) { for (const dx of [-340, 0, 340]) for (const dy of [-340, 0, 340]) { const x = i.x + dx, y = i.y + dy; if (x > vl && x < vr && y > vt && y < vb) add(x, y, 'm'); } }
            else for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, x = i.x + Math.cos(a) * 360, y = i.y + Math.sin(a) * 360; if (x > vl && x < vr && y > vt && y < vb) add(x, y, 'l'); } }
        const spots = [];
        // (round 62) a spot's weight = how big its group is (a dense wood or a reed bed more often than three trees); stepFireflies picks by it
        for (const c of cells.values()) if (c.t >= 3 || c.b >= 4 || c.g >= 6 || c.t + c.b >= 5 || c.b + c.g >= 7 || c.w >= 2 || c.m || c.l || c.r >= 2)
            spots.push({ x: c.x / c.n, y: c.y / c.n, kind: (c.m || c.r >= 2) ? 'marsh' : (c.w >= 2 || c.l) ? 'water' : c.t >= c.b ? 'trees' : 'bushes', wt: Math.min(8, 1 + c.t * 0.5 + c.b * 0.6 + c.g * 0.15 + c.w * 0.4 + c.r + (c.m || c.l ? 3 : 0)) });
        S.flySpots = spots; S.flySpotsKinds = spots.reduce((o, p) => { o[p.kind] = (o[p.kind] || 0) + 1; return o; }, {});
        return spots;
    }
    S.flies = [];
    function stepFireflies(rt, view, fs) {
        const dt = Math.min(0.1, fs.dt || 0.016), night = lampAmount(fs.hour);
        const want = cfg.fireflies > 0 && night > 0.25 && fs.rain < 0.3 && !(S.fall > 0.3) && !(S.winter > 0.5) && !S.inB;
        const max = Math.round((Q() >= 2 ? 28 : Q() === 1 ? 18 : 10) * Math.min(1.6, cfg.fireflies));
        const ents = gatherEntities(rt, view);
        // now and then a few come out
        if (want && S.flies.length < max && fs.t > (S.flyNext || 0)) {
            S.flyNext = fs.t + 0.6;
            if (Math.random() < 0.35 * Math.min(1.6, cfg.fireflies) * night) {
                const spots = flySpots(rt, view);
                // (round 62) by the spots' weights (the size of their groups)
                let sp = null; if (spots.length) { let sum = 0; for (const p of spots) sum += p.wt || 1; let r = Math.random() * sum; for (const p of spots) { r -= p.wt || 1; if (r <= 0) { sp = p; break; } } sp = sp || spots[spots.length - 1]; }
                if (sp && !ents.some(e => Math.hypot(e.x - sp.x, e.y - sp.y) < 120)) {
                    const n = 3 + ((Math.random() * 4) | 0);
                    for (let i = 0; i < n && S.flies.length < max; i++) {
                        const a = Math.random() * Math.PI * 2, r = Math.random() * 35;
                        S.flies.push({ x: sp.x + Math.cos(a) * r, y: sp.y + Math.sin(a) * r - 10, hx: sp.x, hy: sp.y - 10, vx: 0, vy: 0,
                            dir: Math.random() * Math.PI * 2, ph: Math.random() * 6.28, per: 1.4 + Math.random() * 2.2,
                            age: 0, life: 20 + Math.random() * 30, fade: 0, flee: false, size: 7 + Math.random() * 3.5 });
                    }
                }
            }
        }
        for (let i = S.flies.length - 1; i >= 0; i--) {
            const f = S.flies[i];
            f.age += dt;
            if (!f.flee) {
                // anyone close: off they go
                for (const e of ents) {
                    const dx = f.x - e.x, dy = f.y - e.y, d = Math.hypot(dx, dy);
                    if (d < (e.me ? 85 : 70)) { f.flee = true; const s = 90 + Math.random() * 60; f.vx = dx / (d || 1) * s + (Math.random() - 0.5) * 40; f.vy = dy / (d || 1) * s - 20; break; }
                }
            }
            if (f.flee) {
                f.fade -= dt / 1.1;
                f.vy -= 25 * dt;
            } else {
                // wander about home, fading in, and out again at the end of the night or of its life
                f.dir += (Math.random() - 0.5) * 3.0 * dt;
                const sp = 16;
                f.vx += (Math.cos(f.dir) * sp - f.vx) * 1.2 * dt + (f.hx - f.x) * 0.3 * dt;
                f.vy += (Math.sin(f.dir) * sp * 0.7 - f.vy) * 1.2 * dt + (f.hy - f.y) * 0.3 * dt;
                const out = !want || f.age > f.life;
                f.fade = Math.max(0, Math.min(1, f.fade + (out ? -dt / 2 : dt / 1.5)));
                if (out && f.fade <= 0) { S.flies.splice(i, 1); continue; }
            }
            f.x += f.vx * dt; f.y += f.vy * dt;
            if (f.flee && f.fade <= 0) S.flies.splice(i, 1);
        }
    }
    function drawFireflies(rt, glw, view, fs) {
        stepFireflies(rt, view, fs);
        if (!S.flies.length) return;
        const gl = glw.T, p = program(glw, 'fly'), night = lampAmount(fs.hour);
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(p.idx);
        glw.hf();
        const pix = cfg.flyPixel !== false, size = Math.max(0.3, Math.min(3, +cfg.flySize || 1));
        if (p.loc.uTint) gl.uniform3f(p.loc.uTint, pix ? 0.95 : 0.85, 1.0, pix ? 0.35 : 0.42);
        if (p.loc.uPix) gl.uniform1f(p.loc.uPix, pix ? 1 : 0);
        const cell = Math.max(1, Math.round(size * 1.2));   // art pixels per firefly pixel
        glw.wh(gl.ONE, gl.ONE);
        if (S.texs.frame) glw.wc(S.texs.frame.tex);
        let n = 0;
        for (const f of S.flies) {
            if (f.x < vl - 20 || f.x > vr + 20 || f.y < vt - 20 || f.y > vb + 20) continue;
            const b = Math.pow(Math.max(0, Math.sin(f.ph + f.age * 6.2832 / f.per)), 3);
            let a = (0.12 + 0.88 * b) * Math.max(0, f.fade) * Math.min(1, night * 1.3) * Math.min(1.2, 0.5 + 0.5 * cfg.fireflies);
            if (a < 0.01) continue;
            const y = f.y + Math.sin(f.age * 1.7 + f.ph) * 2;
            if (pix) {
                // stepped blink, snapped to the art-pixel grid
                a = Math.ceil(a * 4) / 4;
                const x0 = (Math.round(f.x / cell) - 2) * cell, y0 = (Math.round(y / cell) - 2) * cell, e = 5 * cell;
                glw.Oe(a);
                glw.dk(x0, y0, x0 + e, y0, x0 + e, y0 + e, x0, y0 + e);
            } else {
                const r = f.size * (0.5 + 0.5 * size) * (0.85 + 0.3 * b);
                glw.Oe(a);
                glw.dk(f.x - r, y - r, f.x + r, y - r, f.x + r, y + r, f.x - r, y + r);
            }
            n++;
        }
        glw.hf();
        glw.Oe(1);
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.flyDrawn = n;
    }

    // ---------------------------------------------------------------
    // Winter. The snow island's ground is one tilemap type
    // (ground_lvl5_tilemap, 60 px tiles, 5 per row); its snow tiles are told
    // from its asphalt and grass by their colour in the image.
    // ---------------------------------------------------------------
    // (round 73) snow grounds: the 2.4.1 merge renumbered them (snow is t1138 / ground_lvl6 now, t980 a brown ground) - so every
    // candidate's own picture says whether it is snow (8 or more snowy tiles) and which tiles are
    const SNOW_GROUNDS = { t1138: 'images/ground_lvl6_tilemap.png', t980: 'images/ground_lvl5_tilemap.png' };
    S.snowIds = {};   // type name -> { tile id: 1 } | null (read: not a snow ground); missing = not read yet
    function winterGrounds(rt) {
        if (!S.snowGroundTypes || S.snowGroundRt !== rt) { S.snowGroundRt = rt; S.snowGroundTypes = typesOf(rt).filter(x => x && SNOW_GROUNDS[x.name]); for (const t of S.snowGroundTypes) snowTileIds(t.name); }
        return S.snowGroundTypes.filter(t => S.snowIds[t.name]);
    }
    function inWinterRegion(rt, x, y) {
        for (const t of winterGrounds(rt)) for (const m of instancesOf(t)) if (m && x >= m.x && y >= m.y && x < m.x + m.width && y < m.y + m.height) return true;
        return false;
    }
    function snowTileIds(name) {
        const L = S.snowIdsLoading || (S.snowIdsLoading = {}); if (L[name]) return; L[name] = 1;
        const img = new Image();
        img.onload = () => {
            try {
                const T = 60, cols = Math.floor(img.width / T), rows = Math.floor(img.height / T), ids = {}; let k = 0;
                const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
                const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
                for (let t = 0; t < cols * rows; t++) {
                    const d = cx.getImageData((t % cols) * T, Math.floor(t / cols) * T, T, T).data;
                    let n = 0, snow = 0;
                    for (let i = 0; i < d.length; i += 4) {
                        if (d[i + 3] < 128) continue; n++;
                        const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114, ch = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
                        if (l > 150 && ch < 40) snow++;
                    }
                    if (n > T * T * 0.5 && snow > n * 0.6) { ids[t] = 1; k++; }
                }
                S.snowIds[name] = k >= 8 ? ids : null;
            } catch (e) { S.snowIds[name] = name === 't1138' ? 'any' : null; }
            S.snowCache = null;
        };
        img.onerror = () => { S.snowIds[name] = name === 't1138' ? 'any' : null; };
        img.src = SNOW_GROUNDS[name];
    }
    // is the ground at (x, y) snow? cached per 20 px cell for a few seconds
    function snowAt(rt, x, y) {
        const now = performance.now();
        if (!S.snowCache || now - S.snowCacheAt > 4000 || S.snowCache.size > 6000) { S.snowCache = new Map(); S.snowCacheAt = now; }
        const key = Math.floor(x / 20) + ',' + Math.floor(y / 20);
        let v = S.snowCache.get(key);
        if (v !== undefined) return v;
        v = false;
        // the ground is several overlapping tilemaps: the first real tile at the point decides
        search: for (const gt of winterGrounds(rt)) { const ids = S.snowIds[gt.name]; for (const m of instancesOf(gt)) {
            if (!m || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== 'function') continue;
            const ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic)));
            if (!ch) continue;
            ch.Xl();
            for (const r of ch.Ec) {
                const k = r.Ta;
                if (r.id === -1 || x < k.left + m.x || x >= k.right + m.x || y < k.top + m.y || y >= k.bottom + m.y) continue;
                v = ids === 'any' || !!ids[r.id & TILE_ID];
                break search;
            }
        } }
        if (Object.keys(S.snowIds).length) S.snowCache.set(key, v);   // not before a tile image is read
        return v;
    }
    // a dot texture (4x4 white) for prints and flakes
    function dotTex(glw) {
        if (S.dot && S.dot.glw === glw) return S.dot.tex;
        const cv = document.createElement('canvas'); cv.width = cv.height = 4;
        const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4);
        const tex = glw.td(4, 4, false, false, false);
        glw.Zy(cv, tex, false);
        S.dot = { glw, tex };
        return tex;
    }
    // a soft round puff (radial gradient) for breath
    function puffTex(glw) {
        if (S.puff && S.puff.glw === glw) return S.puff.tex;
        const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const g = cv.getContext('2d'), grd = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
        grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(0, 0, N, N);
        const tex = glw.td(N, N, true, false, false);
        glw.Zy(cv, tex, false);
        S.puff = { glw, tex };
        return tex;
    }
    // a rotated rectangle around (cx, cy): length along (ux, uy), width across
    function orientedQuad(glw, cx, cy, ux, uy, len, wid) {
        const hx = ux * len / 2, hy = uy * len / 2, px = -uy * wid / 2, py = ux * wid / 2;
        glw.dk(cx - hx - px, cy - hy - py, cx + hx - px, cy + hy - py, cx + hx + px, cy + hy + py, cx - hx + px, cy - hy + py);
    }
    // the bottom middle of a sprite (where its feet or wheels are)
    function footOf(i) {
        if (typeof i.la === 'function') i.la();
        const b = i.ka;
        // the player's anchor (t193) is a 2x2 point at the body's centre; the
        // body (30x30) stands with its feet ~12 px lower
        if (!b || b.bottom - b.top < 8) return [i.x, i.y + 12];
        return [(b.left + b.right) / 2, b.bottom - 2];
    }
    function headOf(i) {
        if (typeof i.la === 'function') i.la();
        const b = i.ka;
        if (!b || b.bottom - b.top < 8) return [i.x, i.y - 9];
        return [(b.left + b.right) / 2, b.top + (b.bottom - b.top) * 0.2];
    }

    // sand: the sand tilemap (tilemap_sand, layer "sand") has a tile there
    const SAND_LIFE = 60, MUD_LIFE = 90;
    function sandAt(rt, x, y) {
        if (!S.sandType || S.sandTypeRt !== rt) { S.sandTypeRt = rt; S.sandType = typesOf(rt).find(t => t && t.name === 't418') || null; }
        const now = performance.now();
        if (!S.sandCache || now - S.sandCacheAt > 4000 || S.sandCache.size > 6000) { S.sandCache = new Map(); S.sandCacheAt = now; }
        const key = Math.floor(x / 20) + ',' + Math.floor(y / 20);
        let v = S.sandCache.get(key);
        if (v !== undefined) return v;
        v = false;
        search: for (const m of instancesOf(S.sandType)) {
            if (!m || !m.visible || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== 'function') continue;
            const ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic)));
            if (!ch) continue;
            ch.Xl();
            for (const r of ch.Ec) {
                const k = r.Ta;
                if (r.id !== -1 && x >= k.left + m.x && x < k.right + m.x && y >= k.top + m.y && y < k.bottom + m.y) { v = true; break search; }
            }
        }
        S.sandCache.set(key, v);
        return v;
    }
    // ---- footprints and tyre tracks
    S.prints = []; S.tracks = new Map();
    function stepPrints(rt, view, fs) {
        const now = fs.t, snowing = (S.snow || 0) > 0.3;
        // they fill in: a couple of minutes, much faster while it snows
        const life = snowing ? 45 : 150;
        for (let k = S.prints.length - 1; k >= 0; k--) { const q = S.prints[k]; if (now - q.t > (q.s === 2 ? SAND_LIFE : q.s === 3 ? MUD_LIFE : life)) S.prints.splice(k, 1); }
        if (!cfg.footprints) return;
        const ents = gatherEntities(rt, view);
        const seen = new Set();
        // round 9 ("footsteps show inside a vehicle"): no footprints from the survivor while it is in a car (t181 v45), nor
        // from anyone standing on a car (passengers, a bot in a car); the car leaves its tyre tracks
        const cars = ents.filter(e => e.veh && e.i);
        const body = typesOf(rt).find(t => t && t.name === 't181'), meIn = body && instancesOf(body).some(b => b && !b.__mdzRemoteVisual && b.cc && Number(b.cc[45]) === 1);
        for (const e of ents) {
            const i = e.i;
            if (!i || (!i.visible && !e.me)) continue;   // the player's anchor (t193) is invisible
            if (!e.veh && ((e.me && meIn) || cars.some(c => Math.abs(c.i.x - i.x) < Math.abs(c.i.width || 0) * 0.5 && Math.abs(c.i.y - i.y) < Math.abs(c.i.height || 0) * 0.5))) { S.tracks.delete(i.uid); continue; }
            const [x, y] = footOf(i);
            if (window.MDZSwim && MDZSwim.isWet && MDZSwim.isWet(i)) { S.tracks.delete(i.uid); continue; }   // (swim test)
            const key = i.uid;
            seen.add(key);
            let tr = S.tracks.get(key);
            if (!tr) { S.tracks.set(key, { x, y, d: 0, side: 1 }); continue; }
            const dx = x - tr.x, dy = y - tr.y, d = Math.hypot(dx, dy);
            if (d > 60) { tr.x = x; tr.y = y; tr.d = 0; continue; }   // a teleport, not a step
            if (d < 0.5) continue;
            tr.d += d; tr.x = x; tr.y = y;
            const ux = dx / d, uy = dy / d;
            const stride = e.veh ? 5 : 9;
            if (tr.d < stride) continue;
            tr.d = 0;
            // the sand layer lies over the ground; after rain the open ground is
            // mud (roads, floors and water are drawn over the prints anyway)
            const surf = sandAt(rt, x, y) ? 2 : snowAt(rt, x, y) ? 1 : cfg.weather && (S.wet || 0) > 0.25 && !S.snowing ? 3 : 0;
            if (!surf) continue;
            if (e.veh) {
                const half = Math.min(Math.abs(i.width), Math.abs(i.height)) * 0.33;
                for (const sd of [-1, 1]) S.prints.push({ x: x - uy * half * sd, y: y - 6 + ux * half * sd, ux, uy, len: 7, wid: 3.6, t: now, a: 0.65, s: surf });
                if (surf === 1 || surf === 2) fxKick(x, y, ux, uy, surf, true);   // (round 57)
            } else {
                tr.side = -tr.side;
                S.prints.push({ x: x - uy * 3 * tr.side, y: y + ux * 3 * tr.side, ux, uy, len: 4.5, wid: 3, t: now, a: 0.8, s: surf });
                if ((surf === 1 || surf === 2) && Math.random() < 0.45) fxKick(x, y, ux, uy, surf, false);   // (round 57)
            }
        }
        for (const k of S.tracks.keys()) if (!seen.has(k)) S.tracks.delete(k);
        if (S.prints.length > 900) S.prints.splice(0, S.prints.length - 900);
    }
    function drawPrints(rt, glw, view, fs) {
        stepPrints(rt, view, fs);
        if (!S.prints.length) return;
        const gl = glw.T, p = program(glw, 'mask'), now = fs.t, life = (S.snow || 0) > 0.3 ? 45 : 150;
        const vl = view.Ca - 10, vt = view.Da - 10, vr = view.Ha + 10, vb = view.Ga + 10;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((view.Ca + view.Ha) / -2, (view.Da + view.Ga) / -2); glw.Wd();
        glw.ld(p.idx);
        glw.hf();
        glw.ay();
        glw.wc(dotTex(glw));
        let n = 0;
        // a blue-grey dent in the snow, a darker hollow in the sand (drawn
        // before the grade: lit like the ground)
        // mud: dark wet prints, fading as the ground dries
        const mud = 0.8 * clamp01(((S.wet || 0) - 0.05) * 1.6);
        for (const surf of [1, 2, 3]) {
            glw.hf();
            if (p.loc.uTint) { if (surf === 1) gl.uniform3f(p.loc.uTint, 0.48, 0.54, 0.66); else if (surf === 2) gl.uniform3f(p.loc.uTint, 0.3, 0.23, 0.14); else gl.uniform3f(p.loc.uTint, 0.07, 0.05, 0.03); }
            const lf = surf === 2 ? SAND_LIFE : surf === 3 ? MUD_LIFE : life, k = surf === 2 ? 0.42 : surf === 3 ? mud : 1;
            if (k < 0.01) continue;
            for (const q of S.prints) {
                if ((q.s || 1) !== surf || q.x < vl || q.x > vr || q.y < vt || q.y > vb) continue;
                const age = (now - q.t) / lf;
                glw.Oe(q.a * k * (1 - age * age));
                orientedQuad(glw, Math.round(q.x), Math.round(q.y), q.ux, q.uy, q.len, q.wid);
                n++;
            }
        }
        glw.hf();
        glw.Oe(1);
        glw.ld(0);
        glw.wc(null);
        S.printsDrawn = n;
    }

    // ---- snow sparkle (on the ground only: drawn right after it)
    function drawSparkle(rt, glw, view, fs) {
        const day = 1 - lampAmount(fs.hour), sunLow = 1 - Math.abs(fs.dir[1]);
        const amt = S.winter * cfg.shine * (1 - 0.7 * (S.fall || 0)) * (day * (0.55 + 0.6 * sunLow) + (1 - day) * 0.25);
        S.sparkleAmt = amt;
        if (amt < 0.02) return;
        S.sparkleFrames = (S.sparkleFrames || 0) + 1;
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        const p = program(glw, 'sparkle'), tex = texture(glw, 'frame', w, h, false);
        const vl = view.Ca, vt = view.Da, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da, CELL = 2;
        const col = [0, 1, 2].map(i => lerp([0.6, 0.72, 1.0][i], [1.0, 0.97, 0.9][i], day));
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        if (p.loc.uSpA) gl.uniform4f(p.loc.uSpA, wrap(Math.floor(vl / CELL), 4096), wrap(Math.floor(vt / CELL), 4096), spanX / CELL, spanY / CELL);
        if (p.loc.uSpB) gl.uniform4f(p.loc.uSpB, col[0] * amt, col[1] * amt, col[2] * amt, fs.t % 1000);
        glw.wh(gl.ONE, gl.ONE);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
    }

    // ---- falling snow and blizzard streaks (over everything, after the grade)
    S.flakes = [];
    function drawSnowfall(rt, glw, view, fs) {
        const dt = Math.min(0.1, fs.dt || 0.016);
        const heavy = S.fall || 0, blizzard = heavy * S.winter;
        const amt = S.winter * (0.1 + 0.9 * heavy) * cfg.snowfall;
        const maxN = Math.round((Q() >= 2 ? 220 : Q() === 1 ? 140 : 70) * Math.min(1.6, amt));
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga, W = vr - vl, H = vb - vt;
        const wind = (S.windNow || 0.5) * 9 + 4;
        // top up
        let spawn = Math.min(12, maxN - S.flakes.length);
        while (spawn-- > 0) {
            const streak = blizzard > 0.4 && Math.random() < 0.18 * blizzard;
            S.flakes.push({
                x: vl - 40 + Math.random() * (W + 80), y: vt - 60 + Math.random() * (H + 80),
                z: streak ? 3 + Math.random() * 10 : 25 + Math.random() * 110, vz: -(10 + Math.random() * 14) * (1 + blizzard),
                vx: wind * (0.7 + Math.random() * 0.6) * (streak ? 6 : 1 + blizzard * 2), vy: (Math.random() - 0.3) * 6,
                ph: Math.random() * 6.28, size: 1.6 + Math.random() * 1.6, streak, land: 0, age: 0
            });
        }
        for (let k = S.flakes.length - 1; k >= 0; k--) {
            const f = S.flakes[k];
            f.age += dt;
            if (f.z > 0) { f.z += f.vz * dt; f.x += (f.vx + Math.sin(f.age * 2.1 + f.ph) * 5) * dt; f.y += f.vy * dt; }
            else { f.land += dt; if (f.streak) f.x += f.vx * dt * 0.4; }
            if (f.land > 0.6 || f.x > vr + 60 || f.x < vl - 80 || f.y > vb + 80 || f.y < vt - 120 || S.flakes.length > maxN + 20) S.flakes.splice(k, 1);
        }
        if (!S.flakes.length) return;
        const gl = glw.T, p = program(glw, 'mask'), night = lampAmount(fs.hour);
        const light = 0.45 + 0.55 * (1 - night);
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(p.idx);
        glw.wc(dotTex(glw));
        // 1. their shadows on the ground (a hint of height)
        glw.hf();
        if (p.loc.uTint) gl.uniform3f(p.loc.uTint, 0, 0, 0);
        glw.ay();
        for (const f of S.flakes) {
            if (f.streak || f.z <= 0) continue;
            glw.Oe(0.16 * Math.max(0, 1 - f.z / 150));
            const s2 = f.size * 0.8;
            glw.dk(f.x - s2 / 2, f.y - s2 / 2, f.x + s2 / 2, f.y - s2 / 2, f.x + s2 / 2, f.y + s2 / 2, f.x - s2 / 2, f.y + s2 / 2);
        }
        // 2. the flakes, lifted by their height
        glw.hf();
        if (p.loc.uTint) gl.uniform3f(p.loc.uTint, 0.95 * light, 0.97 * light, 1.0 * light);
        let n = 0;
        for (const f of S.flakes) {
            const fade = Math.min(1, f.age * 2) * (f.z > 0 ? 1 : 1 - f.land / 0.6);
            if (fade <= 0) continue;
            const y = f.y - Math.max(0, f.z) * 0.7;
            if (f.streak) {
                const len = 10 + f.size * 4, d = Math.hypot(f.vx, f.vy) || 1;
                glw.Oe(0.32 * fade);
                orientedQuad(glw, f.x, y, f.vx / d, f.vy / d, len, 1.2);
            } else {
                const sz = f.size, x0 = Math.round(f.x - sz / 2), y0 = Math.round(y - sz / 2);
                glw.Oe(0.9 * fade);
                glw.dk(x0, y0, x0 + sz, y0, x0 + sz, y0 + sz, x0, y0 + sz);
            }
            n++;
        }
        glw.hf();
        glw.Oe(1);
        glw.ld(0);
        glw.wc(null);
        S.flakesDrawn = n;
    }

    // ---- breath (player's, when cold) and frost at the screen edges
    S.breath = [];
    function drawBreathFrost(rt, glw, view, fs) {
        const dt = Math.min(0.1, fs.dt || 0.016);
        const me = localPlayer(rt, fs.now);
        const chilly = cfg.frost > 0 && (S.temp <= 0 || S.winter > 0.5);
        if (chilly && me && fs.t > (S.breathNext || 0)) {
            S.breathNext = fs.t + 2.2 + Math.random() * 1.2;
            const [hx, hy] = headOf(me);
            S.breath.push({ x: hx + 3, y: hy, age: 0, life: 1.3, vx: (S.windNow || 0.5) * 4 + 3, vy: -5 });
        }
        for (let k = S.breath.length - 1; k >= 0; k--) { const q = S.breath[k]; q.age += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.age > q.life) S.breath.splice(k, 1); }
        const gl = glw.T, night = lampAmount(fs.hour), light = 0.5 + 0.5 * (1 - night);
        if (S.breath.length) {
            const p = program(glw, 'mask');
            const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
            const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
            glw.hf();
            glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
            glw.ld(p.idx);
            glw.hf();
            if (p.loc.uTint) gl.uniform3f(p.loc.uTint, 0.92 * light, 0.95 * light, light);
            glw.ay();
            glw.wc(puffTex(glw));
            for (const q of S.breath) {
                const k = q.age / q.life, r = 3 + k * 8;
                glw.Oe(0.75 * Math.min(1, cfg.frost) * (1 - k) * Math.min(1, q.age * 6));
                glw.dk(q.x - r, q.y - r, q.x + r, q.y - r, q.x + r, q.y + r, q.x - r, q.y + r);
            }
            glw.hf();
            glw.Oe(1);
            glw.ld(0);
            glw.wc(null);
        }
        const amt = S.cold * cfg.frost * (S.zoomFx !== undefined ? S.zoomFx : 1);   // (round 57e: gone zoomed out)
        S.frostNow = amt;
        if (amt < 0.02) return;
        const w = glw.width | 0, h = glw.height | 0;
        const fp = program(glw, 'frost');
        glw.hf();
        if (S.texs.frame) glw.wc(S.texs.frame.tex);
        glw.ld(fp.idx);
        glw.hf();
        if (fp.loc.uFrost) gl.uniform4f(fp.loc.uFrost, Math.min(1.3, amt), w / Math.max(1, h), light, 0);
        if (fp.loc.uRes) gl.uniform2f(fp.loc.uRes, w, h);
        glw.ay();
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ld(0);
        glw.wc(null);
    }

    // ---- snow on top of objects (prototype): right after each of their layers
    // ---- per-sprite extras: drawn right after the sprite itself, inside the
    // game's own drawing (so they sway with it, keep its place among its
    // neighbours, and whatever stands in front hides them)
    const EXTRA_LAYERS = { Buildings_bg: 1, Buildings: 1, vehicles: 1, Trees: 1, Forests: 1, static_cars: 1, Obstacle_enviroment: 1, items_on_ground: 1 };
    const CAP_TREE_RE = /^tree_|^ee_predator_tree|^ee_strange_tree|^berry_bush/;
    const CAP_FLAT_RE = /^car_|^car\d_x|^kacar|^b_(?!.*_int)|tent|barricade|^obst_|^fence_|^hesco|^lighthouse|^heli_crash|^pillar|^light_b-|^shidui|^tiepi|^bed-|^stash-|^fadianji-sheet0|^car_save/;
    const SHINE_METAL_RE = /^obst_fence/, SHINE_CAR_RE = /^car_|^car\d_x|^kacar/, SHINE_ROOF_RE = /^b_(?!.*_int)|^lighthouse|^heli_crash/;
    const RECT_FULL = { left: 0, top: 0, right: 1, bottom: 1 };
    function extrasOf(fr) {
        let x = fr.__mdzX;
        if (x !== undefined) return x;
        const src = fr.N && fr.N.src;
        if (!src) return 0;
        const n = src.split('/').pop();
        x = { cap: CAP_TREE_RE.test(n) ? 1 : CAP_FLAT_RE.test(n) ? 2 : 0,
              shine: SHINE_METAL_RE.test(n) ? 'metal' : SHINE_CAR_RE.test(n) ? 'car' : SHINE_ROOF_RE.test(n) ? 'roof' : null,
              water: /^b_shuichi-/.test(n) };
        if (!x.cap && !x.shine && !x.water) x = 0;
        return (fr.__mdzX = x);
    }
    // this frame's values, worked out once per frame
    function extrasFrame(fs) {
        if (Q() < 1) return null;   // snow cover, shine, fountain water: Medium+
        const E = { cap: 0, shine: null, water: 0, t: fs.t };
        if (cfg.snowCover && S.winter > 0.01) E.cap = S.winter * (0.55 + 0.45 * (S.snow || 0));
        if (cfg.shine > 0) {
            const k = fs.k, dir = fs.dir, day = 1 - lampAmount(fs.hour), r = fs.rain;
            const sunLow = 1 - Math.abs(dir[1]), sun = day * (1 - 0.6 * r);
            const soft = cfg.shine * (sun * (0.22 + 0.25 * sunLow) + (1 - day) * 0.06 + 0.3 * (S.wet || 0));
            const hard = cfg.shine * (sun * (0.45 + 0.45 * sunLow) + (1 - day) * 0.12 + 0.25 * (S.wet || 0));
            if (soft + hard >= 0.01) E.shine = { soft, hard, dir, col: [0, 1, 2].map(i => lerp(lerp(1, k.rayCol[i], 0.6), [0.62, 0.72, 1.0][i], 1 - day)) };
        }
        if (cfg.water > 0) {
            const day = 1 - lampAmount(fs.hour);
            E.water = Math.min(1, cfg.water);
            E.waterGl = [0, 1, 2].map(i => lerp([0.45, 0.55, 0.75][i], [1.0, 0.95, 0.85][i], day));
        }
        E.light = 0.6 + 0.4 * (1 - lampAmount(fs.hour));
        return (E.cap || E.shine || E.water) ? E : null;
    }
    // the sprite's own shape again (bent like its swaying self)
    function drawGeom(inst, glw, sway) {
        const rt = runtime(), snap = rt && rt.vc;
        const ox = snap ? Math.round(inst.x) - inst.x : 0, oy = snap ? Math.round(inst.y) - inst.y : 0;
        if (sway) {
            const off = swaySprite(inst, sway, Math.abs(inst.height)), pw = sway.pow;
            drawStrips(glw, quadOf(inst, ox, oy), uvOf(inst.mc), sway.strips, inst.height < 0, (x, y, h) => { PT[0] = x + off * Math.pow(h, pw); PT[1] = y; });
            return;
        }
        const q = inst.Wb, sh = inst.mc.jk && inst.mc.Ct ? inst.mc.Ct : null;
        if (sh) glw.Cd(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy, sh);
        else glw.dk(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy);
    }
    // Each effect is queued into the engine's own batch: program, parameters
    // (glw.gk: batched, set only when they change), texture, quad. Nothing is
    // flushed per sprite, so a forest of snowy trees costs a few flushes
    // instead of three per tree.
    const XP = { snowcap: new Array(10).fill(0), spritewater: new Array(11).fill(0), shine: new Array(11).fill(0) };
    const xparams = (glw, a) => glw.gk(null, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, a);
    function drawExtras(inst, glw, x, sway) {
        const E = S.extras, gl = glw.T, fr = inst.mc, rc = fr.jk && fr.Ct ? fr.Ct : RECT_FULL;
        const texW = (fr.N && fr.N.width) || Math.abs(inst.width) || 64, texH = (fr.N && fr.N.height) || Math.abs(inst.height) || 64;
        let did = false;
        if (x.water && E.water) {
            const p = program(glw, 'spritewater'), a = XP.spritewater;
            a[0] = rc.left; a[1] = rc.top; a[2] = rc.right; a[3] = rc.bottom;
            a[4] = E.t % 1000; a[5] = 1 / texW; a[6] = 1 / texH; a[7] = E.water;
            a[8] = E.waterGl[0]; a[9] = E.waterGl[1]; a[10] = E.waterGl[2];
            glw.ld(p.idx); xparams(glw, a);
            glw.ay(); glw.wc(inst.$n); glw.Oe(inst.opacity);
            drawGeom(inst, glw, sway); did = true;
        }
        if (x.shine && E.shine) {
            const p = program(glw, 'shine'), sh = E.shine, big = x.shine !== 'roof', m = x.shine === 'metal' ? 2.2 : 1, a = XP.shine;   // thin wire mesh: stronger glints
            a[0] = rc.left; a[1] = rc.top; a[2] = rc.right - rc.left; a[3] = rc.bottom - rc.top;
            a[4] = sh.dir[0]; a[5] = sh.dir[1]; a[6] = sh.soft * (big ? 1 : 0.7); a[7] = sh.hard * (big ? m : 0.35);
            a[8] = sh.col[0]; a[9] = sh.col[1]; a[10] = sh.col[2];
            glw.ld(p.idx); xparams(glw, a);
            glw.wh(gl.ONE, gl.ONE); glw.wc(inst.$n); glw.Oe(inst.opacity);
            drawGeom(inst, glw, sway); did = true;
            S.shineDrawn = (S.shineDrawn || 0) + 1;
        }
        if (x.cap && E.cap) {
            const p = program(glw, 'snowcap'), a = XP.snowcap;
            a[0] = rc.left; a[1] = rc.top; a[2] = rc.right; a[3] = rc.bottom;
            a[4] = E.cap; a[5] = (inst.height < 0 ? -1 : 1) / texH; a[6] = E.light; a[7] = x.cap === 2 ? 1 : 0;
            a[8] = 1 / texW; a[9] = 1 / texH;
            glw.ld(p.idx); xparams(glw, a);
            glw.ay(); glw.wc(inst.$n); glw.Oe(inst.opacity);
            drawGeom(inst, glw, sway); did = true;
            S.capDrawn = (S.capDrawn || 0) + 1;
        }
        if (did) { glw.ld(0); glw.ay(); glw.wc(inst.$n); glw.Oe(inst.opacity); }
    }
    // ---- falling leaves: now and then one lets go of a tree, drifts down with
    // the wind, lies on the ground a while and fades. Its colour is taken from
    // the tree's own crown.
    const LEAF_TREES = ['t207', 't209', 't577', 't581', 't210', 't972', 't699', 't184', 't576'];
    S.leaves = [];
    function leafAtlas(glw) {
        if (S.leafAtlas && S.leafAtlas.glw === glw) return S.leafAtlas;
        const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64;
        S.leafAtlas = { glw, cv, cx: cv.getContext('2d', { willReadFrequently: true }), tex: glw.td(8, 64, false, false, false), rows: new Map(), next: 0, dirty: true };
        return S.leafAtlas;
    }
    // the colours of a tree frame's crown -> a row of the atlas
    function leafRow(glw, fr) {
        const A = leafAtlas(glw);
        let row = A.rows.get(fr);
        if (row !== undefined) return row;
        if (A.next >= 64) return 0;
        const img = fr.N, w = fr.width | 0, h = fr.height | 0;
        if (!img || !w || !h) return -1;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, fr.jk ? fr.Wj : 0, fr.jk ? fr.Xj : 0, w, h, 0, 0, w, h);
        const d = cx.getImageData(0, 0, w, Math.max(1, Math.floor(h * 0.55))).data, cols = [];
        for (let i = 0; i < d.length && cols.length < 200; i += 4 * 7) {
            if (d[i + 3] < 220) continue;
            const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
            if (l > 45) cols.push([d[i], d[i + 1], d[i + 2]]);
        }
        if (!cols.length) return -1;
        row = A.next++;
        for (let k = 0; k < 8; k++) { const c = cols[(Math.random() * cols.length) | 0]; A.cx.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; A.cx.fillRect(k, row, 1, 1); }
        A.rows.set(fr, row); A.dirty = true;
        return row;
    }
    function stepLeaves(rt, glw, view, fs) {
        const dt = Math.min(0.1, fs.dt || 0.016);
        const max = Math.round((Q() >= 2 ? 60 : Q() === 1 ? 40 : 20) * Math.min(1.6, cfg.leaves));
        if (cfg.leaves > 0 && Q() >= 1 && fs.t > (S.leafNext || 0) && S.leaves.length < max) {
            S.leafNext = fs.t + 0.25;
            if (!S.leafTypes || S.leafTypesRt !== rt) { S.leafTypesRt = rt; S.leafTypes = typesOf(rt).filter(t => t && LEAF_TREES.indexOf(t.name) !== -1); }
            const chance = 0.03 * Math.min(1.6, cfg.leaves) * (1 + 1.5 * Math.min(2, S.windNow || 0) / 2) * (1 - 0.6 * (S.winter || 0));
            const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
            for (const t of S.leafTypes) for (const i of instancesOf(t)) {
                if (!i || !i.visible || !i.mc || i.x < vl - 60 || i.x > vr + 60 || i.y < vt - 60 || i.y > vb + 160) continue;
                if (Math.random() > chance || S.leaves.length >= max) continue;
                if (typeof i.la === 'function') i.la();
                const b = i.ka;
                if (!b) continue;
                const row = leafRow(glw, i.mc);
                if (row < 0) continue;
                const w = b.right - b.left, h = b.bottom - b.top;
                S.leaves.push({ x: b.left + w * (0.2 + Math.random() * 0.6), y: b.top + h * (0.08 + Math.random() * 0.4), gy: b.bottom - 6 + Math.random() * 22,
                    vy: 9 + Math.random() * 7, ph: Math.random() * 6.28, row, col: (Math.random() * 8) | 0, age: 0, rest: -1 });
            }
        }
        const drift = (S.windNow || 0.4) * 7;
        for (let k = S.leaves.length - 1; k >= 0; k--) {
            const L = S.leaves[k];
            L.age += dt;
            if (L.rest < 0) {
                L.y += L.vy * dt;
                L.x += (drift + Math.sin(L.age * 2.6 + L.ph) * 12) * dt;
                if (L.y >= L.gy) L.rest = 0;
            } else {
                L.rest += dt;
                if (L.rest > 12) S.leaves.splice(k, 1);
            }
        }
    }
    // resting: on the ground pass; falling: over the trees
    function drawLeaves(rt, glw, view, fs, falling) {
        if (falling) stepLeaves(rt, glw, view, fs);
        if (!S.leaves.length) return;
        const A = leafAtlas(glw);
        if (A.dirty) { glw.Zy(A.cv, A.tex, false); A.dirty = false; }
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        glw.ld(0);
        glw.ay();
        glw.wc(A.tex);
        let n = 0;
        for (const L of S.leaves) {
            if ((L.rest < 0) !== falling || L.x < vl - 4 || L.x > vr + 4 || L.y < vt - 4 || L.y > vb + 4) continue;
            const flip = falling ? Math.sin(L.age * 7 + L.ph) : 1;
            // 3x2 art pixels; turning in the air it shows edge-on (1 wide) now and then
            const w = Math.abs(flip) < 0.35 ? 1 : 3, h = 2;
            const x0 = Math.round(L.x), y0 = Math.round(L.y);
            glw.Oe(L.rest > 10 ? Math.max(0, (12 - L.rest) / 2) : 1);
            glw.Cd(x0, y0, x0 + w, y0, x0 + w, y0 + h, x0, y0 + h,
                { left: (L.col + 0.25) / 8, top: (L.row + 0.25) / 64, right: (L.col + 0.75) / 8, bottom: (L.row + 0.75) / 64 });
            n++;
        }
        glw.hf();
        glw.Oe(1);
        glw.wc(null);
        if (falling) S.leavesDrawn = n;
    }
    const winterFail = (what, e, glw) => {
        S.winterError = what + ': ' + String(e && e.message || e);
        try { glw.hf(); glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); } catch (x) {}
        console.warn('[MDZ Lighting] winter ' + S.winterError);
    };

    // ---------------------------------------------------------------
    // Glow on chosen sprites, found by their image. key: which colour lights
    // up; col: the glow colour; r: halo radius (world px); s: strength.
    // ---------------------------------------------------------------
    // key: [mode (0 red, 1 green, 2 cyan), min brightness, min purity]
    const GLOW_RED = { key: [0, 0.3, 0.55], col: [1.0, 0.22, 0.14], r: 13, s: 1.9, core: 0.9 };        // bunker lamps
    const GLOW_TOXIC = { key: [1, 0.3, 0.35], col: [0.55, 1.0, 0.25], r: 10, s: 0.9, core: 0.35 };     // green goo
    const GLOW_PUFF = { key: [1, 0.3, 0.35], col: [0.55, 1.0, 0.3], r: 7, s: 0.45, core: 0.2 };
    const GLOW_BLOOD_PINK = { key: [0, 0.3, 0.45], col: [1.0, 0.28, 0.45], r: 10, s: 0.9, core: 0.35 };
    const GLOW_BLOOD_CYAN = { key: [2, 0.3, 0.5], col: [0.3, 1.0, 0.95], r: 10, s: 0.9, core: 0.35 };
    const GLOW_VISOR_CYAN = { key: [2, 0.3, 0.55], col: [0.3, 1.0, 0.95], r: 6, s: 0.7, core: 0.5 };
    const GLOW_FACE_RED = { key: [0, 0.4, 0.45], col: [1.0, 0.3, 0.4], r: 6, s: 0.7, core: 0.5 };      // live: bright pink face, not the maroon hands
    const GLOW_FACE_RED_DEAD = { key: [0, 0.18, 0.45], col: [1.0, 0.3, 0.4], r: 5, s: 0.6, core: 0.45 }; // the dead face is darker
    const GLOW_PUMPKIN = { key: [3, 0.55, 0.55], col: [1.0, 0.6, 0.16], r: 9, s: 1.5, core: 0.7 };      // jack-o'-lantern face
    const GLOW_SPIT_RED = { key: [0, 0.4, 0.45], col: [1.0, 0.3, 0.35], r: 7, s: 0.8, core: 0.4 };
    // (round 52, the user: "add the glow effect on these sd_tent-sheet0 this is christmas lights for the tent") its lit frame: red bulbs
    // (255,136,136) and green (168,255,147) on darker squares - a rule may hold several colours (the sprite drawn once per colour);
    // the unlit frame (a grey wire) keys nothing
    const GLOW_XMAS = [{ key: [0, 0.6, 0.3], col: [1.0, 0.32, 0.3], r: 7, s: 1.3, core: 0.75 }, { key: [1, 0.6, 0.25], col: [0.45, 1.0, 0.4], r: 7, s: 1.3, core: 0.75 }];
    // Matched against the image of the frame being shown: one object type
    // holds several looks (the goo: green, pink "sw", cyan "qs"; corpses:
    // green body / white suit)
    const GLOW_RULES = [
        [/^bunker_entrance-/, GLOW_RED],                                  // the red lights (only the red frame keys)
        [/^fushe_buff-/, GLOW_PUFF],                                      // radiation puffs
        [/^zed_qs(_dead)?-|^zed_shiti-sheet3/, GLOW_VISOR_CYAN],          // hazmat, cyan visor (live, dead)
        [/^zed_sw-/, GLOW_FACE_RED],                                      // hazmat, red face
        [/^zed_sw_dead-|^zed_shiti-sheet2/, GLOW_FACE_RED_DEAD],
        [/^zed_bio_sw-|^zed_boom_sw-/, GLOW_BLOOD_PINK],                  // its blood
        [/^zed_bio_qs-|^zed_boom_qs-/, GLOW_BLOOD_CYAN],
        [/^zed_bio_|^zed_boom_/, GLOW_TOXIC],                             // green goo and splats
        [/^zed_bullet_sw-/, GLOW_SPIT_RED],                               // spit (the yellow streak does not key)
        [/^zed_bullet-/, GLOW_TOXIC],
        [/^ws_helmet/, GLOW_PUMPKIN],
        [/^sd_tent-/, GLOW_XMAS]                                          // the tent's Christmas lights (red + green)
    ];
    function ruleForImage(n) { for (const [re, r] of GLOW_RULES) if (re.test(n)) return r; return null; }
    function frameRule(fr) {
        if (fr.__mdzGlow !== undefined) return fr.__mdzGlow;
        const src = fr.N && fr.N.src;
        if (!src) return null;
        return (fr.__mdzGlow = ruleForImage(src.split('/').pop()));
    }
    // does any frame of this type glow? (null: images not known yet)
    function glowRuleOf(t) {
        if (t.__mdzGlow !== undefined) return t.__mdzGlow;
        let any = false, seen = false;
        for (const a of t.qd || t.animations || []) for (const fr of a.frames || []) {
            const src = fr && fr.N && fr.N.src;
            if (!src) continue;
            seen = true;
            if (ruleForImage(src.split('/').pop())) any = true;
        }
        if (!seen) return null;
        return (t.__mdzGlow = any);
    }
    // layers whose sprites can stand in front of a glow (the lighting and
    // weather overlays and projectiles do not hide anything)
    const GLOW_NO_OCCLUDE = { night: 1, nvg: 1, Color_effect: 1, Sunset_Dawn: 1, Rain: 1, rain_drops: 1, Bullets: 1, Buildings_shadows: 1 };
    function drawGlow(rt, glw, view, fs) {
        if (!S.glowTypes || S.glowTypesRt !== rt || (S.glowTypesAt && performance.now() - S.glowTypesAt > 5000 && S.glowUnknown)) {
            S.glowTypesRt = rt; S.glowTypesAt = performance.now(); S.glowUnknown = false;
            S.glowTypes = [];
            for (const t of typesOf(rt)) {
                if (!t || !t.qd) continue;
                const r = glowRuleOf(t);
                if (r === null && t.__mdzGlow === undefined) S.glowUnknown = true;
                if (r) S.glowTypes.push({ t });
            }
        }
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const list = [];
        let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
        for (const { t } of S.glowTypes) for (const i of instancesOf(t)) {
            if (!i || !i.visible || !(i.opacity > 0.05) || !i.$n || !i.mc || !i.Wb || !i.C || !i.C.visible) continue;
            const rule = frameRule(i.mc);
            if (!rule) continue;
            if (typeof i.la === 'function') i.la();
            const b = i.ka;
            if (b && (b.right < vl - 20 || b.left > vr + 20 || b.bottom < vt - 20 || b.top > vb + 20)) continue;
            list.push({ i, rule, L: i.C.index });
            const rr = Array.isArray(rule) ? Math.max.apply(null, rule.map(z => z.r)) : rule.r;
            if (b) { ux0 = Math.min(ux0, b.left - rr); uy0 = Math.min(uy0, b.top - rr); ux1 = Math.max(ux1, b.right + rr); uy1 = Math.max(uy1, b.bottom + rr); }
        }
        S.glowDrawn = list.length;
        if (!list.length) return;
        list.sort((a, b) => a.L - b.L);
        const gl = glw.T, p = program(glw, 'glow'), sil = program(glw, 'sil'), night = lampAmount(fs.hour);
        const amt = Math.min(2, cfg.glow) * (0.65 + 0.55 * night);
        const w = glw.width | 0, h = glw.height | 0;
        const buf = texture(glw, 'glowbuf', w, h, false);
        const target = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null;
        const layers = S.layoutRef ? layersOf(S.layoutRef) : [];
        const top = S.boundary ? S.boundary.index : 1e9;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.le(buf);
        glw.clear(0, 0, 0, 0);
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
        const snap = !!rt.vc;
        // the sprites standing in front: layers above lo up to hi, over the glowing area only
        let occ = 0;
        const cutOccluders = (lo, hi) => {
            glw.hf();
            glw.ld(sil.idx);
            glw.wh(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
            for (const L of layers) {
                if (!L || L.index <= lo || L.index > hi || L.index >= top || !L.visible || GLOW_NO_OCCLUDE[L.name]) continue;
                for (const o of instancesOf(L)) {
                    if (!o || !o.visible || !(o.opacity > 0.05) || !o.$n || !o.mc || !o.Wb) continue;
                    if (typeof o.la === 'function') o.la();
                    const b = o.ka;
                    if (!b || b.right < ux0 || b.left > ux1 || b.bottom < uy0 || b.top > uy1) continue;
                    const q = o.Wb, sh = o.mc.jk && o.mc.Ct ? o.mc.Ct : null;
                    const ox = snap ? Math.round(o.x) - o.x : 0, oy = snap ? Math.round(o.y) - o.y : 0;
                    glw.wc(o.$n);
                    glw.Oe(o.opacity);
                    if (sh) glw.Cd(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy, sh);
                    else glw.dk(q.eb + ox, q.fb + oy, q.Kb + ox, q.Lb + oy, q.yb + ox, q.zb + oy, q.wb + ox, q.xb + oy);
                    occ++;
                }
            }
            glw.hf();
            glw.Oe(1);
        };
        for (let k = 0; k < list.length; k++) {
            const { i } = list[k];
            if (k === 0 || list[k - 1].L !== list[k].L) { glw.hf(); glw.ld(p.idx); glw.wh(gl.ONE, gl.ONE); }
            for (const rule of (Array.isArray(list[k].rule) ? list[k].rule : [list[k].rule])) {   // (several colours: one pass each)
            const fr = i.mc, q = i.Wb;
            const rc = fr.jk && fr.Ct ? fr.Ct : { left: 0, top: 0, right: 1, bottom: 1 };
            // the quad grown by the halo radius along its own edges (rotated sprites too)
            const ex = q.Kb - q.eb, ey = q.Lb - q.fb, fx = q.wb - q.eb, fy = q.xb - q.fb;
            const W = Math.hypot(ex, ey) || 1, Hh = Math.hypot(fx, fy) || 1, R = rule.r;
            const ux = ex / W * R, uy = ey / W * R, vx = fx / Hh * R, vy = fy / Hh * R;
            const du = (rc.right - rc.left) * R / W, dv = (rc.bottom - rc.top) * R / Hh;
            const ox = snap ? Math.round(i.x) - i.x : 0, oy = snap ? Math.round(i.y) - i.y : 0;
            glw.hf();   // per-sprite uniforms
            if (p.loc.uRect) gl.uniform4f(p.loc.uRect, rc.left, rc.top, rc.right, rc.bottom);
            if (p.loc.uGlowA) gl.uniform4f(p.loc.uGlowA, du * 0.9, dv * 0.9, rule.s * amt, rule.core * amt);
            if (p.loc.uKey) gl.uniform4f(p.loc.uKey, rule.key[0], rule.key[1], rule.key[2], 0);
            if (p.loc.uGlowCol) gl.uniform3f(p.loc.uGlowCol, rule.col[0], rule.col[1], rule.col[2]);
            glw.wc(i.$n);
            glw.Oe(i.opacity);
            glw.Cd(q.eb - ux - vx + ox, q.fb - uy - vy + oy, q.Kb + ux - vx + ox, q.Lb + uy - vy + oy,
                   q.yb + ux + vx + ox, q.zb + uy + vy + oy, q.wb - ux + vx + ox, q.xb - uy + vy + oy,
                   { left: rc.left - du, top: rc.top - dv, right: rc.right + du, bottom: rc.bottom + dv });
            }
            // this layer's glows are down: cut out what stands in front of them
            // (up to the next glowing layer; the rest is cut later, from all)
            const next = k + 1 < list.length ? list[k + 1].L : top;
            if (next !== list[k].L) cutOccluders(list[k].L, next);
        }
        glw.hf();
        glw.le(target);
        // added onto the frame
        glw.wc(buf);
        glw.ld(0);
        glw.wh(gl.ONE, gl.ONE);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.glowOccluders = occ;
    }

    // ---------------------------------------------------------------
    // Painted shadows. Most sprites carry a shadow painted into their image:
    // flat dark pixels at one alpha (trees 115, cars 94, zombies and many
    // others 89). With dynamic shadows those pixels are cleared from the
    // loaded textures (and put back when the shadows are switched off), the
    // ground tilemap's rocks and bushes included, and the game's separately
    // drawn building shadows (b_shadows, t347) are hidden.
    // ---------------------------------------------------------------
    const PAINTED = { recs: new Map(), queued: new Set(), queue: [], scanAt: 0, failed: '', tiles: false, tileImg: null };
    function clearPaintedPixels(d) {
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
            const a = d[i + 3];
            if (a < 50 || a > 140) continue;
            const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            if (mx < 80 && mx - mn < 40) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; n++; }
        }
        return n;
    }
    // a copy of (part of) an image, painted shadow removed; sized to the texture
    function paintedCopy(img, sx, sy, sw, sh, tw, th, clean) {
        const cv = document.createElement('canvas'); cv.width = tw; cv.height = th;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.imageSmoothingEnabled = false;
        cx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
        if (!clean) return cv;
        const id = cx.getImageData(0, 0, tw, th);
        if (!clearPaintedPixels(id.data)) return null;
        cx.putImageData(id, 0, 0);
        return cv;
    }
    function managePainted(rt, glw, layout) {
        const want = cfg.enabled && cfg.shadows > 0 && replacePainted() && layout && layout.name === 'Map' && !PAINTED.failed;
        // the game's drawn building shadows
        if (!S.nativeShadowType || S.nativeShadowRt !== rt) { S.nativeShadowRt = rt; S.nativeShadowType = typesOf(rt).find(x => x && x.name === 't347') || null; S.hiddenNative = new Set();
            S.r50Shadows = R50SHADOWS.map(n => typesOf(rt).find(x => x && x.name === n)).filter(Boolean); }
        if (want) {
            for (const i of instancesOf(S.nativeShadowType)) if (i && i.visible) { i.visible = false; S.hiddenNative.add(i); }
            for (const T of S.r50Shadows || []) for (const i of instancesOf(T)) if (i && i.visible) { i.visible = false; S.hiddenNative.add(i); }   // (round 50)
        } else if (S.hiddenNative && S.hiddenNative.size) {
            for (const i of S.hiddenNative) if (i && instancesOf(i.type).indexOf(i) !== -1) i.visible = true;
            S.hiddenNative.clear();
        }
        if (!want) {
            // put every cleaned texture back as it was
            if (PAINTED.recs.size) {
                for (const [tex, r] of PAINTED.recs) {
                    if (!r.cleaned) continue;
                    try { glw.Zy(r.tile ? paintedCopy(r.img, r.sx, r.sy, r.sw, r.sh, r.tw, r.th, false) : r.img, tex, false); } catch (e) {}
                }
                PAINTED.recs.clear(); PAINTED.queued.clear(); PAINTED.queue = []; PAINTED.tiles = false;
            }
            return;
        }
        const now = performance.now();
        // look for new sprite sheets on the casting layers twice a second
        if (now - PAINTED.scanAt > 500) {
            PAINTED.scanAt = now;
            for (const L of S.casters || []) for (const i of instancesOf(L)) {
                const tex = i && i.$n, img = i && i.mc && i.mc.N;
                if (!tex || !img || PAINTED.recs.has(tex) || PAINTED.queued.has(tex)) continue;
                if (casterKind(i) === 'none' || !(img.width > 0)) continue;
                PAINTED.queued.add(tex); PAINTED.queue.push({ tex, img });
            }
        }
        try {
            // a couple of sheets per frame, so nothing hitches
            for (let k = 0; k < 2 && PAINTED.queue.length; k++) {
                const { tex, img } = PAINTED.queue.shift();
                PAINTED.queued.delete(tex);
                const tw = tex.Be || img.width, th = tex.Ae || img.height;
                const cv = paintedCopy(img, 0, 0, img.width, img.height, tw, th, true);
                PAINTED.recs.set(tex, { img, cleaned: !!cv });
                if (cv) glw.Zy(cv, tex, false);
            }
            // the ground tilemap: rocks, stumps and bushes have their shadow painted in
            if (!PAINTED.tiles) {
                const t = typesOf(rt).find(x => x && x.name === 't230');
                if (t && t.Ph && t.Ph.length) {
                    if (!PAINTED.tileImg) { const im = new Image(); im.src = 'images/ground_enviroment_tilemap.png'; PAINTED.tileImg = im; }
                    const img = PAINTED.tileImg;
                    if (img.complete && img.width > 0) {
                        PAINTED.tiles = true;
                        const T = 30, cols = Math.floor(img.width / T);
                        t.Ph.forEach((tex, id) => {
                            if (!tex) return;
                            const sx = (id % cols) * T, sy = Math.floor(id / cols) * T, tw = tex.Be || T, th = tex.Ae || T;
                            const cv = paintedCopy(img, sx, sy, T, T, tw, th, true);
                            PAINTED.recs.set(tex, { img, tile: true, sx, sy, sw: T, sh: T, tw, th, cleaned: !!cv });
                            if (cv) glw.Zy(cv, tex, false);
                        });
                    }
                }
            }
        } catch (e) {
            // most likely an image the page may not read (file:// on some phones): leave the paint
            PAINTED.failed = String(e && e.message || e);
            console.warn('[MDZ Lighting] painted shadows kept:', PAINTED.failed);
        }
    }

    // Called before every layer draws (or is skipped) while the Map is drawn.
    // ---------------------------------------------------------------
    // (round 56) EFFECTS - particles with a little physics (gore, bullet impacts, explosions), blood pools, shock rings, the
    // flashlight's shadows (in gatherLights / drawShadows). The user: "do your top 5, gore on by default". Driven by what the
    // game itself makes; no game code changed, nothing sent (each screen draws its own):
    //   t317  a round hitting a wall or obstacle (the game's impact puff)     -> dust, chips, sparks back towards the shooter
    //   t528  a round hitting a body (its blood splat)                        -> a blood spray along the shot, drops landing as splats
    //   t510  the headshot icon (the 12 headshot rules of Bullets_dmg_deal)   -> a bigger spray and mist; if its target (the aim
    //         target t1057 under it) is gone within 0.8 s - the headshot killed - the head bursts: gibs, drops, red mist, a pool
    //   t268 / t269 / t869 explosions, t278 in water, t772 acid, t1864 a blood burst -> a shock ring, debris, sparks, smoke, a flash
    // A particle lives in world px: a ground point (x, y) and a height z above it (drawn at y - z); gravity pulls z down, it
    // bounces and settles; a landed blood drop becomes a splat on the ground. Caps follow the quality (phones fewer).
    // ---------------------------------------------------------------
    const FX_WATCH = { t317: 'impact', t528: 'blood', t510: 'head', t268: 'blast', t269: 'blast', t869: 'blast', t278: 'splash', t772: 'acid', t1864: 'burst', t263: 'muzzle' };   // (round 57: t263 the muzzle flash - smoke, barrel heat, crows)
    // colour buckets (one tint change each)
    const FX_COL = [
        [0.40, 0.02, 0.02],  // 0 blood, dark
        [0.60, 0.05, 0.04],  // 1 blood
        [0.74, 0.20, 0.17],  // 2 flesh, light
        [0.32, 0.04, 0.04],  // 3 flesh, dark
        [0.56, 0.51, 0.43],  // 4 dust, light
        [0.36, 0.32, 0.27],  // 5 dust / chips, dark
        [0.24, 0.23, 0.22],  // 6 smoke
        [1.00, 0.78, 0.38],  // 7 sparks, flash (added)
        [0.45, 0.82, 0.25],  // 8 acid
        [0.78, 0.86, 0.96],  // 9 water spray
        [0.30, 0.22, 0.15],  // 10 dirt
        [0.62, 0.62, 0.60],  // 11 (round 57) light smoke
        [0.93, 0.95, 1.00],  // 12 snow kicked up
        [0.74, 0.64, 0.47],  // 13 sand / sawdust
        [0.05, 0.05, 0.06],  // 14 crows
        [0.52, 0.36, 0.19],  // 15 wood splinters
        [0.05, 0.045, 0.04], // 16 scorch
        [1.00, 0.97, 0.85],  // 17 metal sparks, the ping
        [0.62, 0.72, 0.85],  // 18 water drops
        [0.82, 0.90, 0.98],  // 19 foam (wakes)
        [0.10, 0.18, 0.05],  // 20 acid scorch
        [0.40, 0.82, 1.00],  // 21 (round 65) Yamato cyan
        [0.86, 0.96, 1.00],  // 22 (round 65) white-blue core
        [0.16, 0.38, 1.00]   // 23 (round 65) deep blue embers
    ];
    S.fx = []; S.fxDecals = []; S.fxWaves = []; S.fxFlash = []; S.fxSeen = new Map(); S.fxIcons = [];
    const FX_G = 420;   // gravity on the height (world px / s²)
    const fxCap = () => (Q() >= 2 ? 520 : Q() === 1 ? 320 : 160);
    const rnd = (a, b) => a + Math.random() * (b - a);
    function fxPart(kind, x, y, z, vx, vy, vz, col, size, life) {
        if (S.fx.length >= fxCap()) S.fx.shift();
        const o = { kind, x, y, z, vx, vy, vz, col, size, life, age: 0, rest: -1 };
        S.fx.push(o);
        return o;
    }
    function fxDecal(x, y, size, col, grow, life) {
        if (S.fxDecals.length >= (Q() >= 1 ? 160 : 80)) S.fxDecals.shift();
        S.fxDecals.push({ x, y, size, col, grow, life, age: 0, rot: Math.random() * 6.283, sq: rnd(0.55, 0.85) });
    }
    // a round on a wall: (ux, uy) the shot's way - the bits fly back towards the shooter. (round 57) by what it hit: metal (cars,
    // barrels, gates, sheets) sparks bright and pings, wood throws splinters and sawdust, the rest dust, chips and a few sparks
    function fxImpact(x, y, ux, uy) {
        const k = Math.min(2, +cfg.impacts || 0); if (k <= 0) return;
        const bx = -ux, by = -uy;
        let m = 'stone'; try { m = fxMaterial(x, y); } catch (e) {}
        if (m === 'metal') {
            for (let i = 0; i < Math.round(9 * k); i++) fxPart('spark', x, y, rnd(5, 14), bx * rnd(80, 220) + rnd(-90, 90), by * rnd(80, 220) + rnd(-90, 90), rnd(30, 110), i % 3 === 0 ? 17 : 7, 1, rnd(0.15, 0.4));
            for (let i = 0; i < Math.round(2 * k); i++) fxPart('chip', x, y, rnd(4, 10), bx * rnd(30, 80) + rnd(-30, 30), by * rnd(30, 80) + rnd(-30, 30), rnd(40, 100), 5, 2, rnd(2, 4));
            S.fxFlash.push({ x, y, age: 0, life: 0.1, r: 18, col: 17, small: true });
            S.fxImpactMetal = (S.fxImpactMetal || 0) + 1;
        } else if (m === 'wood') {
            for (let i = 0; i < Math.round(6 * k); i++) fxPart('chip', x, y, rnd(4, 12), bx * rnd(40, 120) + rnd(-40, 40), by * rnd(40, 120) + rnd(-40, 40), rnd(50, 130), 15, rnd(2, 4.5), rnd(5, 9));
            for (let i = 0; i < Math.round(2 * k); i++) fxPart('puff', x, y, rnd(4, 10), bx * rnd(8, 20) + rnd(-6, 6), by * rnd(8, 20) + rnd(-6, 6), rnd(6, 14), 13, rnd(4, 7), rnd(0.4, 0.7));
            S.fxImpactWood = (S.fxImpactWood || 0) + 1;
        } else {
            for (let i = 0; i < Math.round(3 * k); i++) fxPart('puff', x, y, rnd(4, 10), bx * rnd(8, 24) + rnd(-8, 8), by * rnd(8, 24) + rnd(-8, 8), rnd(6, 16), 4 + (i & 1), rnd(5, 9), rnd(0.5, 0.9));
            for (let i = 0; i < Math.round(4 * k); i++) fxPart('chip', x, y, rnd(4, 12), bx * rnd(30, 90) + rnd(-30, 30), by * rnd(30, 90) + rnd(-30, 30), rnd(40, 110), 5, rnd(2, 3.5), rnd(3, 6));
            for (let i = 0; i < Math.round(3 * k); i++) fxPart('spark', x, y, rnd(5, 12), bx * rnd(60, 170) + rnd(-60, 60), by * rnd(60, 170) + rnd(-60, 60), rnd(20, 80), 7, 1, rnd(0.12, 0.28));
        }
        S.fxImpacts = (S.fxImpacts || 0) + 1;
    }
    // a round in a body: drops along the shot (landing as splats) and a little red mist
    // (round 57e) p: the round's power 0..1 (fxShotPower) - a .22 a few drops, an anti-materiel round the full spray
    function fxBlood(x, y, ux, uy, n, mist, p) {
        const k = Math.min(2, +cfg.gore || 0); if (k <= 0) return;
        p = p === undefined ? 1 : p; const sp = 0.55 + 0.45 * p;
        const walls = fxWallsNear(x, y, 150);   // (round 57) drops flying into a wall stick to it
        for (let i = 0; i < Math.max(2, Math.round(n * k * p)); i++) { const s = rnd(30, 120) * sp; const o = fxPart('drop', x, y, rnd(8, 16), ux * s + rnd(-28, 28), uy * s + rnd(-28, 28), rnd(10, 80), i % 3 === 0 ? 0 : 1, rnd(2, 3.5), 3); if (walls) o.walls = walls; }
        for (let i = 0; i < Math.max(1, Math.round(mist * 2 * k * p)); i++) fxPart('puff', x + rnd(-5, 5), y + rnd(-5, 5), rnd(8, 16), ux * rnd(10, 40) * sp + rnd(-10, 10), uy * rnd(10, 40) * sp + rnd(-10, 10), rnd(-2, 4), 1, rnd(4, 7) * sp, rnd(0.3, 0.6));
        S.fxBloods = (S.fxBloods || 0) + 1;
    }
    // a head bursting (a headshot that kills): gibs and drops thrown out along the shot, a cloud of red mist, a pool spreading
    function fxHeadBurst(x, y, ux, uy, hz, p) {
        const k = Math.min(2, +cfg.gore || 0); if (k <= 0) return;
        p = p === undefined ? 1 : p; const sp = 0.55 + 0.45 * p;   // (round 57e) the round's power
        hz = hz === undefined ? 18 : hz;   // (the head's height over (x, y); about head height on the game's sprites)
        for (let i = 0; i < Math.max(3, Math.round(14 * k * p)); i++) { const a = Math.random() * 6.283, s = rnd(40, 150) * sp; fxPart('gib', x, y, hz, Math.cos(a) * s * 0.6 + ux * s * 0.7, Math.sin(a) * s * 0.6 + uy * s * 0.7, rnd(60, 170), i % 3 === 0 ? 2 : 3, rnd(3, 5), rnd(10, 16)); }
        const walls = fxWallsNear(x, y, 170);   // (round 57)
        for (let i = 0; i < Math.max(4, Math.round(26 * k * p)); i++) { const a = Math.random() * 6.283, s = rnd(30, 140) * sp; const o = fxPart('drop', x, y, hz, Math.cos(a) * s * 0.5 + ux * s, Math.sin(a) * s * 0.5 + uy * s, rnd(30, 140), i & 1, rnd(2, 3.5), 3); if (walls) o.walls = walls; }
        for (let i = 0; i < Math.max(3, Math.round(14 * k * p)); i++) fxPart('puff', x + rnd(-6, 6), y + rnd(-6, 6), hz + rnd(-4, 4), ux * rnd(10, 45) + rnd(-18, 18), uy * rnd(10, 45) + rnd(-18, 18), rnd(0, 12), i % 2, rnd(5, 9), rnd(0.5, 0.9));
        fxDecal(x + ux * 8, y + uy * 8, rnd(20, 28) * (0.55 + 0.45 * p), 0, 1.6, 70);
        S.fxBursts = (S.fxBursts || 0) + 1;
        S.fxLastBurstP = p;
    }
    // an explosion: one per blast (the game makes several pieces at once) - a shock ring, debris and sparks, smoke (spray in water)
    function fxBlast(x, y, kind) {
        const k = Math.min(2, +cfg.blasts || 0); if (k <= 0) return;
        if (kind === 'acid') return fxAcidPuff(x, y, k);   // (round 59) a hazmat's burst: small, no shock ring
        if (S.fxWaves.some(w => w.age < 0.3 && Math.hypot(w.x - x, w.y - y) < 70)) return;
        if (S.fxWaves.length >= 4) S.fxWaves.shift();
        const acid = kind === 'acid', wet = kind === 'splash';
        S.fxWaves.push({ x, y, age: 0, life: 0.5, R: 200, s: 0.45 });   // (round 59: was R 330, bend 1, 0.7 s - too much)
        S.fxFlash.push({ x, y, age: 0, life: 0.35, r: wet ? 80 : 120, col: wet ? 9 : 7 });
        const col = wet ? 9 : acid ? 8 : 10;
        for (let i = 0; i < Math.round(14 * k); i++) { const a = Math.random() * 6.283, s = rnd(60, 220); fxPart('chip', x, y, rnd(2, 8), Math.cos(a) * s, Math.sin(a) * s * 0.75, rnd(90, 260), i % 4 === 0 ? 5 : col, rnd(2.5, 5), rnd(6, 10)); }
        for (let i = 0; i < Math.round(10 * k); i++) { const a = Math.random() * 6.283, s = rnd(80, 260); fxPart('spark', x, y, rnd(4, 14), Math.cos(a) * s, Math.sin(a) * s * 0.75, rnd(40, 160), acid ? 8 : wet ? 9 : 7, 1, rnd(0.2, 0.5)); }
        if (!wet) for (let i = 0; i < Math.round(7 * k); i++) { const a = Math.random() * 6.283, s = rnd(10, 45); fxPart('puff', x + Math.cos(a) * 10, y + Math.sin(a) * 8, rnd(4, 14), Math.cos(a) * s, Math.sin(a) * s * 0.7, rnd(6, 16), acid ? 8 : 6, rnd(20, 36), rnd(2.5, 4.5)); }
        else for (let i = 0; i < Math.round(16 * k); i++) { const a = Math.random() * 6.283, s = rnd(20, 90); fxPart('drop', x, y, 4, Math.cos(a) * s, Math.sin(a) * s, rnd(80, 200), 9, rnd(2, 3.5), 2); }
        S.fxBlasts = (S.fxBlasts || 0) + 1;
        // (round 57) a scorch mark; the trees around shake; bodies laid down here now are charred; the crows take off
        if (!wet) fxScorch(x, y, acid);
        if (S.fxShakes.length >= 6) S.fxShakes.shift();
        S.fxShakes.push({ x, y, age: 0, R: 260, amp: 0.8 });   // (round 59: R 360 -> 260)
        S.fxBlastAt.push({ x, y, t: S.fs ? S.fs.t : 0 }); if (S.fxBlastAt.length > 8) S.fxBlastAt.shift();
        if (+cfg.birds > 0) fxCrows(x, y, S.fs ? S.fs.t : 0);
    }
    // (round 59) a hazmat zombie's burst (t772): the game's sprite is the explosion - here only a hint: a small green flash, a few green
    // puffs and drops; one per 1.5 s within 120 px
    function fxAcidPuff(x, y, k) {
        const t = S.fs ? S.fs.t : 0;
        S.fxAcidAt = (S.fxAcidAt || []).filter(a => t - a.t < 1.5);
        if (S.fxAcidAt.some(a => Math.hypot(a.x - x, a.y - y) < 120)) return;
        S.fxAcidAt.push({ x, y, t });
        S.fxFlash.push({ x, y, age: 0, life: 0.25, r: 40, col: 8 });
        for (let i = 0; i < Math.round(4 * k); i++) { const a = Math.random() * 6.283, sp = rnd(8, 26); fxPart('puff', x + Math.cos(a) * 6, y + Math.sin(a) * 5, rnd(4, 10), Math.cos(a) * sp, Math.sin(a) * sp * 0.7, rnd(6, 12), 8, rnd(8, 14), rnd(0.9, 1.5)); }
        for (let i = 0; i < Math.round(5 * k); i++) { const a = Math.random() * 6.283, sp = rnd(30, 90); fxPart('drop', x, y, rnd(3, 8), Math.cos(a) * sp, Math.sin(a) * sp * 0.75, rnd(60, 140), 8, rnd(1.5, 2.5), 1.5); }
        S.fxAcidPuffs = (S.fxAcidPuffs || 0) + 1;
    }
    function fxTypes(rt) {
        if (S.fxTypesRt === rt && S.fxTypes) return S.fxTypes;
        S.fxTypesRt = rt;
        S.fxTypes = typesOf(rt).filter(t => t && FX_WATCH[t.name]).map(t => ({ t, kind: FX_WATCH[t.name] }));
        // the bodies a kill lays down: the people's t813 (players, bandits, companions - its animation is the skin) and every sprite
        // with die animations (the infected's death sprites, t598 ...) - not the animals'
        S.fxBodies = typesOf(rt).filter(t => t && t.qd && !FX_ANIMAL_BODIES.has(t.name) && (t.name === 't813' || t.qd.some(a => a && /^die/i.test(a.name || ''))));
        return S.fxTypes;
    }
    // (round 56) a headshot kill cuts the head off the body. The animals' death sprites (wolf, deer x2, rabbit, dog, bear, chicken /
    // pig) never are
    const FX_ANIMAL_BODIES = new Set(['t477', 't480', 't617', 't728', 't894', 't1000', 't1223']);
    const FULL_RECT = { left: 0, top: 0, right: 1, bottom: 1 };
    let fxPixCv = null;
    function fxFramePixels(f) {   // one animation frame's RGBA (its own art pixels)
        const w = f.width | 0, h = f.height | 0, img = f.N; if (!img || w <= 0 || h <= 0) return null;
        if (!fxPixCv) fxPixCv = document.createElement('canvas');
        fxPixCv.width = w; fxPixCv.height = h;
        const g = fxPixCv.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, w, h);
        if (f.jk) g.drawImage(img, f.Wj || 0, f.Xj || 0, w, h, 0, 0, w, h); else g.drawImage(img, 0, 0, w, h);
        return g.getImageData(0, 0, w, h).data;
    }
    // where the head is on each frame of a death animation (frame px, cached on the animation): frame 0 stands - its head is the top
    // 30% of the figure; those colours (hair, skin, hat, hood) against the rest of the body are looked for on the later frames, the
    // best (2r+1)-px window near the last frame's head, the head the centre of its head colours. null: not a figure (or unreadable)
    function fxHeadsOf(anim) {
        if (anim.__mdzHeads !== undefined) return anim.__mdzHeads;
        let out = null;
        try {
            const fr = anim.frames, px = fr.map(fxFramePixels), f0 = fr[0], d0 = px[0];
            const key = (d, i) => ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
            const mid = (d, w, h) => {   // [middle x, middle y, long axis x, y]
                let x0 = 0, y0 = 0, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= 200) { x0 += x + 0.5; y0 += y + 0.5; n++; }
                if (!n) return [w / 2, h / 2, 0, 1, -1, 1];
                x0 /= n; y0 /= n; let a = 0, b = 0, c = 0;
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= 200) { const dx = x + 0.5 - x0, dy = y + 0.5 - y0; a += dx * dx; b += dx * dy; c += dy * dy; }
                const th = 0.5 * Math.atan2(2 * b, a - c), vx = Math.cos(th), vy = Math.sin(th); let p0 = 0, p1 = 0;
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= 200) { const t = (x + 0.5 - x0) * vx + (y + 0.5 - y0) * vy; if (t < p0) p0 = t; if (t > p1) p1 = t; }
                return [x0, y0, vx, vy, p0, p1];   // (p0 / p1: the figure's two ends along it)
            };
            if (d0) {
                const w0 = f0.width | 0, h0 = f0.height | 0;
                let top = h0, bot = -1;
                for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) if (d0[(y * w0 + x) * 4 + 3] >= 200) { if (y < top) top = y; if (y > bot) bot = y; }
                if (bot - top >= 8) {
                    const hh = Math.max(5, Math.round((bot - top + 1) * 0.3)), Hc = new Map(), Bc = new Map();
                    let sx = 0, sy = 0, sn = 0;
                    for (let y = top; y <= bot; y++) for (let x = 0; x < w0; x++) {
                        const i = (y * w0 + x) * 4; if (d0[i + 3] < 200) continue; const k = key(d0, i);
                        if (y < top + hh) { Hc.set(k, (Hc.get(k) || 0) + 1); sx += x; sy += y; sn++; } else Bc.set(k, (Bc.get(k) || 0) + 1);
                    }
                    const wt = k => { const a = Hc.get(k) || 0; return a ? a / (a + 1.5 * (Bc.get(k) || 0)) : 0; };
                    const r = Math.max(3, hh * 0.55), R = Math.round(r), m0 = mid(d0, w0, h0);
                    out = [{ x: sx / sn + 0.5, y: sy / sn + 0.5, r, bx: m0[0], by: m0[1] }];
                    for (let k = 1; k < fr.length; k++) {
                        const d = px[k], fk = fr[k], w = fk.width | 0, h = fk.height | 0, last = out[k - 1];
                        if (!d || w <= 2 * R || h <= 2 * R) { out.push(last); continue; }
                        const mk = mid(d, w, h);
                        const W = new Float32Array(w * h), O = new Uint8Array(w * h);
                        for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 200) { O[i] = 1; W[i] = wt(key(d, i * 4)); }
                        let best = -1e9, bx = R, by = R;
                        for (let cy = R; cy < h - R; cy++) for (let cx = R; cx < w - R; cx++) {
                            let sc = 0, op = 0; for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) { sc += W[y * w + x]; op += O[y * w + x]; }
                            // (a head moves a few px a frame, and is at an end of the figure: long dark hair also matches dark trousers)
                            const ax = (cx + 0.5 - mk[0]) * mk[2] + (cy + 0.5 - mk[1]) * mk[3];   // (along the long axis: the head is at one end)
                            // (a turned head has few of frame 0's colours: the geometry decides then - at an end, inside the figure)
                            const L = ax >= 0 ? mk[5] : -mk[4], end = Math.max(0, Math.min(1, Math.abs(ax) / Math.max(1, L - 0.8 * R)));
                            sc += 12 * end - 4 * (1 - op / ((2 * R + 1) * (2 * R + 1))) - 0.2 * Math.hypot(cx + 0.5 - last.x, cy + 0.5 - last.y);
                            if (sc > best) { best = sc; bx = cx; by = cy; }
                        }
                        let mx = 0, my = 0, m = 0;
                        for (let y = by - R; y <= by + R; y++) for (let x = bx - R; x <= bx + R; x++) { const v = W[y * w + x] + 0.35 * O[y * w + x]; mx += v * (x + 0.5); my += v * (y + 0.5); m += v; }   // (its colours, and the figure: a turned head)
                        out.push(m > 0.5 ? { x: mx / m, y: my / m, r, bx: mk[0], by: mk[1] } : Object.assign({}, last, { bx: mk[0], by: mk[1] }));
                    }
                }
            }
        } catch (e) { out = null; S.fxCutError = String(e && e.message || e); }
        anim.__mdzHeads = out;
        return out;
    }
    // a cut body's own draw (the Sprite's drawGL, nb): the cut program round the game's own draw of it. A recycled instance (the
    // game reuses destroyed objects) is not the cut body - its own draw back
    function fxCutDraw(inst, glw) {
        const proto = Object.getPrototypeOf(inst).nb;
        const cut = inst.__mdzCut === inst.uid, burnt = inst.__mdzChar === inst.uid;
        if (!cut && !burnt) { delete inst.nb; return proto.call(inst, glw); }
        const f = inst.mc, an = inst.ab, on = cfg.enabled && f;
        const heads = cut && an && on && Math.min(2, +cfg.gore || 0) > 0 ? fxHeadsOf(an) : null;
        const hd = heads && heads[Math.min(heads.length - 1, Math.max(0, inst.Y | 0))];
        const ch = burnt && on && +cfg.blasts > 0 ? 1 : 0;   // (round 57) charred by an explosion
        if (!hd && !ch) return proto.call(inst, glw);
        let p = null; try { p = program(glw, 'cut'); } catch (e) { S.fxCutError = String(e && e.message || e); }
        if (!p || !p.loc.uCut) return proto.call(inst, glw);
        const gl = glw.T, R = f.jk && f.Ct ? f.Ct : FULL_RECT;
        glw.ld(p.idx); glw.hf();
        gl.uniform4f(p.loc.uRect, R.left, R.top, R.right, R.bottom); gl.uniform2f(p.loc.uSize, f.width, f.height);
        if (hd) { gl.uniform3f(p.loc.uCut, hd.x, hd.y, hd.r); if (p.loc.uBody) gl.uniform2f(p.loc.uBody, hd.bx, hd.by); }
        else { gl.uniform3f(p.loc.uCut, -1000, -1000, 0); if (p.loc.uBody) gl.uniform2f(p.loc.uBody, 0, 0); }
        if (p.loc.uChar) gl.uniform2f(p.loc.uChar, ch, ch ? Math.max(0, 1 - ((S.fs ? S.fs.t : 0) - (inst.__mdzCharT || 0)) / 8) : 0);
        proto.call(inst, glw);
        glw.hf(); glw.ld(0);
        S.fxCutDrawn = (S.fxCutDrawn || 0) + 1;
    }
    // cut a body's head off: its draw swapped, the head bursting where it is on the body's frame now (the frame's corner quad Wb)
    function fxDecap(inst, ic, noBurst) {
        if (inst.__mdzCut === inst.uid || FX_ANIMAL_BODIES.has(inst.type && inst.type.name)) return false;   // (never an animal)
        const an = inst.ab, heads = an ? fxHeadsOf(an) : null, f = inst.mc; if (!heads || !f) return false;
        inst.__mdzCut = inst.uid;
        inst.nb = function (glw) { fxCutDraw(this, glw); };
        const hd = heads[Math.min(heads.length - 1, Math.max(0, inst.Y | 0))];
        let wx = inst.x, wy = inst.y;
        try { if (inst.la) inst.la(); const q = inst.Wb, u = hd.x / f.width, v = hd.y / f.height; wx = q.eb + (q.Kb - q.eb) * u + (q.wb - q.eb) * v; wy = q.fb + (q.Lb - q.fb) * u + (q.xb - q.fb) * v; } catch (e) { }
        const hz = Math.max(0, Math.min(30, inst.y - wy));   // (the head's height over the body's spot: a standing first frame)
        if (!noBurst) fxHeadBurst(wx, wy + hz, ic.ux, ic.uy, hz, ic.p === undefined ? 1 : ic.p);   // (round 57e: as hard as the round)
        S.fxCuts = (S.fxCuts || 0) + 1;
        return true;
    }
    // the shot's way at (x, y): from this player (a hit far from them - another shooter's: any way)
    function fxShotDir(rt, x, y) {
        const T = typesOf(rt)[193], me = T && instancesOf(T)[0];
        if (me) { const dx = x - me.x, dy = y - me.y, d = Math.hypot(dx, dy); if (d > 4 && d < 900) return [dx / d, dy / d]; }
        const a = Math.random() * 6.283; return [Math.cos(a), Math.sin(a)];
    }
    // new instances of the watched types this frame -> effects. The first frame of a layout (and a pause) only learns what is there
    // (round 57e) the rounds in flight (family t1031: v0 = damage) this frame and the last: the one by a blood splat is the one that hit
    function fxTrackShots(rt, view) {
        if (!S.bulletFam || S.bulletFamRt !== rt) { S.bulletFamRt = rt; S.bulletFam = typesOf(rt).find(t => t && t.name === 't1031') || null; }
        const F = S.bulletFam; S.shotPrev = S.shotNow || []; S.shotNow = [];
        if (!F || !(F.Vf >= 0)) return;
        const vl = view.Ca - 200, vt = view.Da - 200, vr = view.Ha + 200, vb = view.Ga + 200;
        for (const T of F.fg || []) {
            const off = T.ro ? T.ro[F.Vf] : -1; if (!(off >= 0)) continue;
            for (const b of instancesOf(T)) { if (b && b.x > vl && b.x < vr && b.y > vt && b.y < vb && b.cc) S.shotNow.push({ x: b.x, y: b.y, d: +b.cc[off] || 0 }); }
        }
    }
    function fxShotPower(x, y) {
        let best = null, bd = 90;
        for (const L of [S.shotNow || [], S.shotPrev || []]) for (const b of L) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
        const p = best && best.d > 0 ? Math.max(0.15, Math.min(1, Math.pow(best.d / 340, 0.6))) : 0.3;
        S.fxLastPower = +p.toFixed(2);
        return p;
    }
    function fxWatch(rt, fs, view) {
        try { fxTrackShots(rt, view); } catch (e) { S.shotNow = []; }
        const seen = S.fxSeen, frame = S.frameNo, quiet = S.fxLayout !== S.layoutRef || frame - (S.fxLastFrame || 0) > 30;
        S.fxLayout = S.layoutRef; S.fxLastFrame = frame;
        const vl = view.Ca - 120, vt = view.Da - 120, vr = view.Ha + 120, vb = view.Ga + 120;
        for (const { t, kind } of fxTypes(rt)) for (const i of instancesOf(t)) {
            if (!i) continue;
            const was = seen.get(i.uid); seen.set(i.uid, frame);
            if (was !== undefined || quiet) continue;
            if (i.x < vl || i.x > vr || i.y < vt || i.y > vb) continue;   // (off the screen, or a template parked off the map)
            const L = i.C; if (L && /^GUI|^Gui/.test(L.name || '')) continue;
            const [ux, uy] = fxShotDir(rt, i.x, i.y);
            if (kind === 'impact') fxImpact(i.x, i.y, ux, uy);
            else if (kind === 'blood') { fxBlood(i.x, i.y, ux, uy, 7, 2, fxShotPower(i.x, i.y)); try { fx2Wound(rt, i.x, i.y); } catch (e) {} }   // (round 57: the one hit bleeds a trail)
            else if (kind === 'muzzle') fxMuzzle(i);   // (round 57)
            else if (kind === 'head') {
                const hp = fxShotPower(i.x, i.y);   // (round 57e) the round's power: this spray, and the head burst if it kills
                fxBlood(i.x, i.y, ux, uy, 12, 4, hp);
                // remembered a second: a kill lays its body down in the same tick (an infected) or a moment after (a person's t813) -
                // the icon is made where the round hit, measured up to 83 px from the body
                S.fxIcons.push({ x: i.x, y: i.y, ux, uy, t: fs.t, p: hp });
                S.fxHeadshots = (S.fxHeadshots || 0) + 1;
            }
            else if (kind === 'burst') { fxBlood(i.x, i.y, ux, uy, 6, 2, fxShotPower(i.x, i.y)); S.fxFangerHits = (S.fxFangerHits || 0) + 1; }   // (round 59) the Blood Fanger's hit: blood only (was an acid blast - the green smoke)
            else fxBlast(i.x, i.y, kind);
        }
        // the bodies laid down: one new near a headshot icon of the last second (a person's: anim id_N, an infected's: a die anim -
        // never a live one walking in) is a headshot kill - its head off. Not the animals' (FX_ANIMAL_BODIES)
        if (S.fxIcons.length) S.fxIcons = S.fxIcons.filter(c => fs.t - c.t < 1.0);
        // (round 57) every body laid down: a blood pool spreading under it (never the animals' - not in fxBodies), charred if an
        // explosion just went off by it; near a headshot icon: the head off
        for (const t of S.fxBodies || []) for (const i of instancesOf(t)) {
            if (!i) continue;
            const was = seen.get(i.uid); seen.set(i.uid, frame);
            if (was !== undefined || quiet) continue;
            const an = i.ab && i.ab.name || '';
            if (!(t.name === 't813' ? /^id_/.test(an) : /^die/i.test(an))) continue;
            if (i.x < vl - 300 || i.x > vr + 300 || i.y < vt - 300 || i.y > vb + 300) continue;
            try { fxBodyLaid(i, fs); } catch (e) { S.fx2Error = 'body: ' + String(e && e.message || e); }
            if (!S.fxIcons.length) continue;
            let bi = -1, bd = 120;
            S.fxIcons.forEach((c, k) => { const d = Math.hypot(c.x - i.x, c.y - i.y); if (d < bd) { bd = d; bi = k; } });
            if (bi < 0 || Math.min(2, +cfg.gore || 0) <= 0) continue;
            if (fxDecap(i, S.fxIcons[bi])) S.fxIcons.splice(bi, 1);
        }
        // forget what is gone (now and then)
        if (frame % 120 === 0) for (const [u, f] of seen) if (frame - f > 2) seen.delete(u);
    }
    // ---------------------------------------------------------------
    // (round 57, 57b fixes) MORE EFFECTS - the user: "do all of them" (the list after round 56). Still driven by what the game shows; local to
    // this screen, nothing sent. Pixel art as the rest (ART-px squares, blocky discs):
    //   material impacts (fxMaterial: the smallest box hit - vehicles / metal images spark, wood splinters), blood drops sticking to
    //   walls (t345 / t348 boxes), trails from the wounded (a t528 hit marks the one hit; the player's hits and low blood), a pool
    //   under every body laid down (fxBodies: never animals), charred bodies + scorch marks (a body laid within 1.5 s / 190 px of an
    //   explosion), muzzle smoke + barrel heat (t263), smoke from fires (t900 / t901 ...) and burning cars (t819 smoking), heat haze
    //   (drawHaze), drips from roof edges (b_* buildings) in and after rain, wakes in water (t208 tiles), snow / sand kicked up (the
    //   footprints), grass pushed aside / trees shaking (bendExtra in the wind sway), crows off the trees (SWAY tree / pine) at gunfire
    //   and blasts ((round 57d) no lit windows: no electricity left), hits shown on the screen edge they came from
    //   (hurtFrom), radiation (radiationAt: in a t1113 zone or the game's overlay t866)
    // ---------------------------------------------------------------
    S.fxPools = []; S.fxScorch = []; S.fxWall = []; S.fxRings = []; S.fxCrows = []; S.fxShakes = []; S.fxHeat = []; S.haze = [];
    S.fxBlastAt = []; S.fxWounds = new Map(); S.wakeTrack = new Map(); S.pushers = []; S.testSmokes = [];
    const FX2_TREES = new Set(Object.keys(SWAY_SPRITES).filter(n => SWAY_SPRITES[n] === 'tree' || SWAY_SPRITES[n] === 'pine'));
    const FX2_HIT_LAYERS = { vehicles: 1, Buildings: 1, Buildings_bg: 1, Obstacle_enviroment: 1, Trees: 1, Forests: 1, static_cars: 1 };
    // (round 57b) matched against the picture's name without its '-sheetN.png'
    const MAT_METAL = /car|truck|bus|tank|uaz|humvee|hummer|barrel|gate|metal|container|garage|hangar|plate|iron|steel|tractor|boat|heli|plane|kiosk|fridge|locker|safe|pipe|tower|antenna|generator|hammer|osv|btr|bmp/i;
    const MAT_WOOD = /wood|plank|log|tree|stump|fence|crate|box|cabin|shack|barn|tent|deer_stand|pallet|table|chair|bench|shelf|cupboard|wardrobe|door|branch|bush/i;
    const fx2Fail = (what, e, glw) => {
        S.fx2Error = what + ': ' + String(e && e.message || e);
        try { glw.hf(); glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); const t = S.layoutRef && typeof S.layoutRef.el === 'function' ? S.layoutRef.el() : null; glw.le(t); } catch (x) {}
        console.warn('[MDZ Lighting] effect off:', S.fx2Error);
    };
    function imgOf(i) { const s = i && i.mc && i.mc.N && i.mc.N.src; return s ? s.split('/').pop().replace(/-sheet\d+\.png$|\.png$/i, '') : ''; }
    // what a round hit at (x, y): the smallest box there on the standing layers
    function fxMaterial(x, y) {
        if (!S.layoutRef) return 'stone';
        let best = null, bd = 1e12;
        for (const L of layersOf(S.layoutRef)) {
            if (!L || !L.visible || !FX2_HIT_LAYERS[L.name]) continue;
            for (const i of instancesOf(L)) {
                if (!i || (!i.visible && L.name !== 'vehicles') || Math.abs(i.x - x) > 300 || Math.abs(i.y - y) > 300) continue;   // (57b: a car's body is invisible)
                if (typeof i.la === 'function') i.la();
                const b = i.ka; if (!b || x < b.left - 4 || x > b.right + 4 || y < b.top - 4 || y > b.bottom + 4) continue;
                const a = Math.abs((b.right - b.left) * (b.bottom - b.top));
                if (a < bd) { bd = a; best = i; }
            }
        }
        if (!best) return 'stone';
        if (best.C && best.C.name === 'vehicles') return 'metal';
        const n = imgOf(best);
        return MAT_METAL.test(n) ? 'metal' : MAT_WOOD.test(n) ? 'wood' : 'stone';
    }
    // the walls around (x, y): the line of sight's / bullets' blocks t345 and the walls and doorway plugs t348 (their boxes)
    function fxWallsNear(x, y, R) {
        const rt = runtime(); if (!rt) return null;
        if (!S.wallTypes || S.wallTypesRt !== rt) { S.wallTypesRt = rt; const ts = typesOf(rt); S.wallTypes = ['t345', 't348'].map(n => ts.find(t => t && t.name === n)).filter(Boolean); }
        const out = [];
        for (const T of S.wallTypes) for (const i of instancesOf(T)) {
            if (!i || i.x < 0 || Math.abs(i.x - x) > R || Math.abs(i.y - y) > R) continue;
            if (typeof i.la === 'function') i.la(); const b = i.ka; if (!b) continue;
            out.push([b.left, b.top, b.right, b.bottom]);
            if (out.length > 24) break;
        }
        return out.length ? out : null;
    }
    function fxInWall(p) { for (const w of p.walls) if (p.x >= w[0] && p.x <= w[2] && p.y >= w[1] && p.y <= w[3]) return true; return false; }
    function fxWallSplat(p) {
        if (S.fxWall.length >= 60) S.fxWall.shift();
        S.fxWall.push({ x: p.x, y: p.y - Math.max(4, p.z), size: p.size * rnd(1.4, 2.4), col: p.col, age: 0, life: 90, run: rnd(2, 7) });
        S.fxWallSplats = (S.fxWallSplats || 0) + 1;
    }
    function fxScorch(x, y, acid) {
        if (S.fxScorch.length >= 12) S.fxScorch.shift();
        S.fxScorch.push({ x, y, size: rnd(56, 76) * (acid ? 0.7 : 1), sq: rnd(0.6, 0.8), col: acid ? 20 : 16, age: 0, life: 240 });
    }
    function fxRing(x, y, R, life) {
        if (S.fxRings.length >= 60) S.fxRings.shift();
        S.fxRings.push({ x, y, r: R, life, age: 0, col: 19 });
    }
    // a body laid down: a pool spreading under it; charred if an explosion just went off by it
    function fxBodyLaid(i, fs) {
        if (typeof i.la === 'function') i.la();
        const b = i.ka, cx = b ? (b.left + b.right) / 2 : i.x, cy = b ? (b.top + b.bottom) / 2 + (b.bottom - b.top) * 0.15 : i.y;
        if (Math.min(2, +cfg.gore || 0) > 0) {
            if (S.fxPools.length >= 50) S.fxPools.shift();
            S.fxPools.push({ x: cx + rnd(-3, 3), y: cy, size: rnd(18, 26), col: 0, grow: rnd(7, 10), life: 180, age: -0.4, sq: rnd(0.5, 0.7) });
            S.fxPoolsMade = (S.fxPoolsMade || 0) + 1;
        }
        if (+cfg.blasts > 0 && S.fxBlastAt.some(q => fs.t - q.t < 1.5 && Math.hypot(q.x - cx, q.y - cy) < 190)) {
            i.__mdzChar = i.uid; i.__mdzCharT = fs.t; i.nb = function (glw) { fxCutDraw(this, glw); };
            S.fxChars = (S.fxChars || 0) + 1;
        }
    }
    // the one a round hit (the nearest person / infected to its blood splat) bleeds a trail for a while
    function fx2Wound(rt, x, y, me) {
        if (!(+cfg.gore > 0)) return;
        const until = (S.fs ? S.fs.t : 0) + 30;
        if (me) { S.fxWounds.set('me', { until, d: 0, x: null, y: null, drip: 0 }); return; }
        if (!S.playerLayer) return;
        let best = null, bd = 40;
        for (const e of gatherEntities(rt, S.playerLayer)) { if (e.veh || !e.i) continue; const d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = e; } }
        if (best) S.fxWounds.set(best.me ? 'me' : best.i.uid, { until, d: 0, x: null, y: null, drip: 0 });
    }
    // a hit on the player: from the nearest one around (else anywhere) - the screen's blood edge, and a trail
    function hurtFrom(rt, me) {
        let best = null, bd = 520;
        if (me && S.playerLayer) for (const e of gatherEntities(rt, S.playerLayer)) { if (e.me || e.veh || !e.i) continue; const d = Math.hypot(e.x - me.x, e.y - me.y); if (d > 6 && d < bd) { bd = d; best = e; } }
        if (best) S.hurtDir = [(best.x - me.x) / bd, (best.y - me.y) / bd];
        else { const a = Math.random() * 6.283; S.hurtDir = [Math.cos(a), Math.sin(a)]; }
        S.hurtAmt = 1; S.hurtSeed = Math.random() * 40; S.hurtHits = (S.hurtHits || 0) + 1;
        if (me) fx2Wound(rt, me.x, me.y, true);
    }
    // radiation where the player stands: 1 in a zone (t1113) or with the game's overlay (t866) up, fading out 120 px from a zone
    function radiationAt(rt, p) {
        if (!p || !(+cfg.screenFx > 0)) return 0;
        if (!S.radType || S.radTypeRt !== rt) { S.radTypeRt = rt; const ts = typesOf(rt); S.radType = ts.find(T => T && T.name === 't1113') || null; S.radOverlay = ts.find(T => T && T.name === 't866') || null; }
        for (const o of instancesOf(S.radOverlay)) if (o && o.visible && o.opacity > 0.05) return 1;
        let best = 0;
        for (const z of instancesOf(S.radType)) {
            if (!z || !z.visible) continue;
            if (typeof z.la === 'function') z.la(); const b = z.ka; if (!b) continue;
            const dx = Math.max(b.left - p.x, 0, p.x - b.right), dy = Math.max(b.top - p.y, 0, p.y - b.bottom), d = Math.hypot(dx, dy);
            best = Math.max(best, d === 0 ? 1 : clamp01(1 - d / 120) * 0.6);
        }
        return best;
    }
    // a shot (the game's muzzle flash t263, turned the way it fires): smoke, the barrel heating up, the crows
    function fxMuzzle(i) {
        const a = i.u || 0, cx = Math.cos(a), cy = Math.sin(a), x = i.x, y = i.y, t = S.fs ? S.fs.t : 0;
        if (+cfg.smoke > 0) { const k = Math.min(2, +cfg.smoke); for (let j = 0; j < Math.round(2 * k); j++) fxPart('puff', x + cx * rnd(2, 8), y + cy * rnd(2, 8), rnd(6, 12), cx * rnd(6, 20) + rnd(-5, 5), cy * rnd(6, 20) + rnd(-5, 5), rnd(5, 12), 11, rnd(2.5, 4.5), rnd(0.7, 1.3)); }
        if (+cfg.heat > 0) {
            let h = S.fxHeat.find(q => Math.hypot(q.x - x, q.y - y) < 50);
            if (!h) { if (S.fxHeat.length >= 8) S.fxHeat.shift(); S.fxHeat.push(h = { x, y, h: 0, t }); }
            h.x = x; h.y = y; h.t = t; h.h = Math.min(2, h.h + 0.2);
        }
        if (+cfg.birds > 0) fxCrows(x, y, t);
        S.fxMuzzles = (S.fxMuzzles || 0) + 1;
    }
    // crows off the trees within 300 px of a shot or blast (each tree once a minute, about half of them have any)
    function fxCrows(x, y, t) {
        const rt = runtime(); if (!rt || S.fxCrows.length > 24) return;
        if (!S.crowTypes || S.crowTypesRt !== rt) { S.crowTypesRt = rt; S.crowTypes = typesOf(rt).filter(T => T && FX2_TREES.has(T.name)); }
        let n = 0;
        for (const T of S.crowTypes) for (const tr of instancesOf(T)) {
            if (!tr || !tr.visible || n >= 2 || Math.abs(tr.x - x) > 300 || Math.abs(tr.y - y) > 300) continue;
            const d = Math.hypot(tr.x - x, tr.y - y); if (d > 300 || d < 20) continue;
            if (tr.__mdzCrowAt && t - tr.__mdzCrowAt < 60) continue;
            tr.__mdzCrowAt = t;
            if (Math.random() > (S.crowsAlways ? 2 : 0.55)) continue;
            n++;
            if (typeof tr.la === 'function') tr.la();
            const b = tr.ka, top = b ? b.top + (b.bottom - b.top) * 0.3 : tr.y - 40;
            const away = Math.atan2(top - y, tr.x - x);
            for (let c = 0, m = 2 + (Math.random() * 3 | 0); c < m; c++) {
                const sp = rnd(70, 120), ang = away + rnd(-0.7, 0.7);
                S.fxCrows.push({ x: tr.x + rnd(-12, 12), y: top + rnd(-8, 8), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - rnd(10, 30), age: -rnd(0, 0.4), life: rnd(5, 8), ph: Math.random() * 6, col: 14 });
            }
            S.fxCrowFlocks = (S.fxCrowFlocks || 0) + 1;
        }
    }
    // snow / sand kicked up by a step (or a wheel)
    function fxKick(x, y, ux, uy, surf, veh) {
        const col = surf === 1 ? 12 : 13;
        for (let j = 0; j < (veh ? 2 : 1); j++) fxPart('puff', x + rnd(-2, 2), y, rnd(1, 3), -ux * rnd(5, 14) + rnd(-6, 6), -uy * rnd(5, 14) + rnd(-4, 4), rnd(4, 10), col, veh ? rnd(4, 7) : rnd(2.5, 4), rnd(0.4, 0.8));
        S.fxKicks = (S.fxKicks || 0) + 1;
    }
    // plants: pushed aside by whoever stands in them (not trees), shaken by an explosion near (trees most) - world px, sideways
    function bendExtra(x, y, kind, hh) {
        const k = Math.min(2, +cfg.trample || 0); if (k <= 0) return 0;
        const tree = kind === SWAY_KIND.tree || kind === SWAY_KIND.pine;
        let o = 0;
        if (!tree) for (const p of S.pushers) {
            const dx = x - p.x, dy = y - p.y;
            if (dx > p.r || dx < -p.r || dy > p.r || dy < -p.r) continue;
            const d = Math.hypot(dx, dy * 1.4); if (d >= p.r) continue;
            o += (dx >= 0 ? 1 : -1) * (1 - d / p.r) * 5 * k;
        }
        for (const s of S.fxShakes) {
            const d = Math.hypot(x - s.x, y - s.y); if (d >= s.R) continue;
            o += Math.sin(s.age * 24 + x * 0.07) * (1 - d / s.R) * Math.exp(-s.age * 2.2) * s.amp * k * (tree ? Math.max(3, hh * 0.06) : 3);
        }
        return o > 9 ? 9 : o < -9 ? -9 : o;
    }
    // is (x, y) water? (the water tilemap t208 has a tile there; cached per 20 px cell)
    function waterAt(rt, x, y) {
        if (!S.waterTilesType || S.waterTilesRt !== rt) { S.waterTilesRt = rt; S.waterTilesType = typesOf(rt).find(t => t && t.name === 't208') || null; }
        const now = performance.now();
        if (!S.waterCache || now - S.waterCacheAt > 4000 || S.waterCache.size > 6000) { S.waterCache = new Map(); S.waterCacheAt = now; }
        const key = Math.floor(x / 20) + ',' + Math.floor(y / 20);
        let v = S.waterCache.get(key);
        if (v !== undefined) return v;
        v = false;
        search: for (const m of instancesOf(S.waterTilesType)) {
            if (!m || !m.visible || x < m.x || y < m.y || x >= m.x + m.width || y >= m.y + m.height || typeof m.kr !== 'function') continue;
            const ch = m.kr(Math.floor((x - m.x) / (m.Xb * m.jc)), Math.floor((y - m.y) / (m.lc * m.ic)));
            if (!ch) continue;
            ch.Xl();
            for (const r of ch.Ec) { const k = r.Ta; if (r.id !== -1 && x >= k.left + m.x && x < k.right + m.x && y >= k.top + m.y && y < k.bottom + m.y) { v = true; break search; } }
        }
        // (oilrig-water) an OilRig's deck, landings, stairs and legs are not water (mdz_oilrig.js MDZOilRig.notWater)
        if (v && window.MDZOilRig && typeof MDZOilRig.notWater === 'function') try { if (MDZOilRig.notWater(x, y)) v = false; } catch (e) { }
        // (round 61d) a bridge over the water is not water: the railway bridge (t1489, 2.4.x) and the river bridge pieces (t977)
        if (v) {
            { if (!S.bridgeT977 || S.bridgeRt !== rt) { S.bridgeRt = rt; S.bridgeT977 = typesOf(rt).filter(t => t && t.name === 't977'); } S.bridgeTypes = railBridgeTypes(rt).concat(S.bridgeT977); }
            bridge: for (const T of S.bridgeTypes) for (const b of instancesOf(T)) {
                if (!b) continue;   // (visible or not: the game's own test, IsOverlapping, ignores visibility too)
                if (typeof b.la === 'function') b.la();
                const k = b.ka, MX = 32, MY = 120; if (k && x >= k.left - MX && x <= k.right + MX && y >= k.top - MY && y <= k.bottom + MY) { v = false; break bridge; }   // MX: a walker stays on the bridge while its collision overlaps it (its feet below that); MY: a railing shoves a survivor up to ~110 px out beside the deck
            }
        }
        S.waterCache.set(key, v);
        return v;
    }
    // the buildings' types: a picture b_<name>-sheetN (not the _int insides)
    function bldTypes(rt) {
        if (S.bldTypes && S.bldTypesRt === rt) return S.bldTypes;
        S.bldTypesRt = rt;
        S.bldTypes = typesOf(rt).filter(T => T && T.qd && T.qd.some(a => a && a.frames.some(f => f && f.N && /\/b_[a-z0-9_]+-sheet\d+\.png$/i.test(f.N.src || '') && !/_int-sheet/i.test(f.N.src || ''))));
        return S.bldTypes;
    }
    // once a frame (from the effects' step): trails, plumes, heat, drips, wakes, crows, the pushers, the haze spots
    function fx2Frame(rt, fs, view, dt) {
        const t = fs.t, cxv = (view.Ca + view.Ha) / 2, cyv = (view.Da + view.Ga) / 2, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da;
        const inReach = (x, y, m) => Math.abs(x - cxv) < spanX / 2 + m && Math.abs(y - cyv) < spanY / 2 + m;
        const ents = gatherEntities(rt, S.playerLayer || view);
        // ages
        for (const L of [S.fxPools, S.fxScorch, S.fxWall, S.fxRings]) for (let k = L.length - 1; k >= 0; k--) { const q = L[k]; q.age += dt; if (q.age > q.life) L.splice(k, 1); }
        for (let k = S.fxShakes.length - 1; k >= 0; k--) { const q = S.fxShakes[k]; q.age += dt; if (q.age > 2.2) S.fxShakes.splice(k, 1); }
        for (let k = S.fxCrows.length - 1; k >= 0; k--) {
            const c = S.fxCrows[k]; c.age += dt; if (c.age < 0) continue;
            c.x += c.vx * dt; c.y += c.vy * dt + Math.sin(c.age * 3 + c.ph) * 6 * dt;
            if (c.age > c.life) S.fxCrows.splice(k, 1);
        }
        // the plants' pushers: everyone's feet in view
        S.pushers = +cfg.trample > 0 ? ents.filter(e => e.i && !(window.MDZBell && MDZBell.noPush && MDZBell.noPush(e.i))).map(e => { const f = footOf(e.i); return { x: f[0], y: f[1], r: e.veh ? 34 : 18 }; }) : [];
        // trails: the wounded drip as they go (and now and then standing); the player at low blood too
        if (+cfg.gore > 0) {
            if (S.blood !== null && S.blood !== undefined && S.blood > 0 && S.blood < 35) { const w = S.fxWounds.get('me'); if (w) w.until = t + 5; else S.fxWounds.set('me', { until: t + 5, d: 0, x: null, y: null, drip: 0 }); }
            for (const [key, w] of S.fxWounds) {
                if (t > w.until) { S.fxWounds.delete(key); continue; }
                const e = ents.find(z => key === 'me' ? z.me : z.i && z.i.uid === key);
                if (!e || !e.i) continue;
                const [fx, fy] = footOf(e.i);
                if (w.x === null) { w.x = fx; w.y = fy; continue; }
                const d = Math.hypot(fx - w.x, fy - w.y); w.x = fx; w.y = fy;
                if (d > 40) continue;
                w.d += d; w.drip += dt;
                if (w.d > rnd(10, 18) || w.drip > 1.6) { w.d = 0; w.drip = 0; fxDecal(fx + rnd(-3, 3), fy - rnd(0, 4), rnd(2.5, 4.5), Math.random() < 0.4 ? 0 : 1, 0.1, 75); S.fxTrailDrops = (S.fxTrailDrops || 0) + 1; }
            }
        } else S.fxWounds.clear();
        // fires and burning cars: smoke rising (a plume drifts with the wind), heat haze; hot barrels; radiation zones
        if (!S.fireTypes || S.fireTypesRt !== rt) {
            S.fireTypesRt = rt;
            S.fireTypes = typesOf(rt).filter(T => T && (LIGHT_TYPES[T.name] === 'fire' || LIGHT_TYPES[T.name] === 'small')).map(T => ({ T, on: LIGHT_ON[T.name] }));
            S.carSmokeType = typesOf(rt).find(T => T && T.name === 't819') || null;
        }
        const haze = [], smoke = Math.min(2, +cfg.smoke || 0), heat = Math.min(2, +cfg.heat || 0), drift = 5 + 12 * (S.rain || 0);
        let plumeN = 0; for (const q of S.fx) if (q.plume) { plumeN++; q.x += drift * dt * Math.min(1, q.z / 60); }
        for (const { T, on } of S.fireTypes) for (const i of instancesOf(T)) {
            if (!i || !i.visible || (on && !on(i)) || !inReach(i.x, i.y, 500)) continue;
            if (heat > 0 && inReach(i.x, i.y, 40)) haze.push({ x: i.x, y: i.y - 4, r: 16, s: 0.9 * heat, up: 1.2, st: 2.4, g: 0 });
            if (smoke > 0 && plumeN < 90 && Math.random() < dt * 4 * smoke) { const o = fxPart('puff', i.x + rnd(-3, 3), i.y - 4, rnd(10, 16), rnd(-2, 2), rnd(-2, 2), rnd(16, 26), 11, rnd(3, 5), rnd(2.2, 3.4)); o.plume = 1; plumeN++; }
        }
        S.testSmokes = S.testSmokes.filter(q => q.until > t);
        const cars = [];
        for (const i of instancesOf(S.carSmokeType)) { const live = Array.isArray(i.Tb) ? i.Tb.length : 0; if (i && live > 0) cars.push({ x: i.x, y: i.y, heavy: Math.min(1, live / 25) }); }
        for (const q of S.testSmokes) cars.push({ x: q.x, y: q.y, heavy: 1 });
        for (const c of cars) {
            if (!inReach(c.x, c.y, 700)) continue;
            if (heat > 0 && inReach(c.x, c.y, 60)) haze.push({ x: c.x, y: c.y - 8, r: 26, s: (0.7 + 0.5 * c.heavy) * heat, up: 1.4, st: 2.6, g: 0 });
            if (smoke > 0 && plumeN < 110 && Math.random() < dt * (5 + 8 * c.heavy) * smoke) { const o = fxPart('puff', c.x + rnd(-6, 6), c.y - 8, rnd(14, 24), rnd(-3, 3), rnd(-3, 3), rnd(26, 40), 6, rnd(7, 11), rnd(4, 6.5)); o.plume = 1; plumeN++; }
        }
        for (let k = S.fxHeat.length - 1; k >= 0; k--) {
            const h = S.fxHeat[k]; h.h -= dt * 0.45;
            if (h.h <= 0) { S.fxHeat.splice(k, 1); continue; }
            if (heat > 0 && h.h > 0.55 && inReach(h.x, h.y, 30)) haze.push({ x: h.x, y: h.y, r: 10, s: Math.min(1, (h.h - 0.55) * 1.5) * heat, up: 1.0, st: 2.0, g: 0 });
        }
        if (+cfg.screenFx > 0) {
            if (!S.radType || S.radTypeRt !== rt) radiationAt(rt, { x: 0, y: 0 });
            for (const z of instancesOf(S.radType)) {
                if (!z || !z.visible) continue;
                if (typeof z.la === 'function') z.la(); const b = z.ka; if (!b) continue;
                const zx = (b.left + b.right) / 2, zy = (b.top + b.bottom) / 2, R = Math.max(40, Math.min(b.right - b.left, b.bottom - b.top) * 0.5);
                if (inReach(zx, zy, R)) haze.push({ x: zx, y: zy, r: R, s: 0.35 * Math.min(2, +cfg.screenFx), up: 0, st: 1, g: 0.12 });
            }
        }
        haze.sort((a, b) => Math.hypot(a.x - cxv, a.y - cyv) - Math.hypot(b.x - cxv, b.y - cyv));
        S.haze = haze.slice(0, 8);
        // drips from the roof edges (the buildings' bottom edge: their front wall), in the rain and a while after it
        if (+cfg.drips > 0 && cfg.weather && !S.snowing) {
            const rain = S.rain || 0, wet = S.wet || 0, rate = rain > 0.2 ? rain : wet > 0.25 ? (wet - 0.25) * 0.8 : 0;
            if (rate > 0.01) for (const T of bldTypes(rt)) for (const i of instancesOf(T)) {
                if (!i || !i.visible || !(i.opacity > 0.5) || !inReach(i.x, i.y, 400)) continue;
                if (typeof i.la === 'function') i.la(); const b = i.ka; if (!b) continue;
                if (b.right < view.Ca || b.left > view.Ha || b.bottom < view.Da || b.top > view.Ga + 40) continue;
                const w = b.right - b.left; if (w < 20 || Math.random() > rate * dt * w / 30 * Math.min(2, +cfg.drips)) continue;
                const o = fxPart('drop', b.left + 6 + Math.random() * (w - 12), b.bottom - 1, BUILDING_H * rnd(0.55, 0.75), 0, 0, rnd(-10, 0), 18, 2, 3);
                o.drip = 1; S.fxDripsMade = (S.fxDripsMade || 0) + 1;
            }
        }
        // wakes: rings behind whoever moves through water (boats two more, to the sides)
        if (+cfg.wakes > 0) {
            for (const e of ents) {
                if (!e.i) continue;
                if (window.MDZSwim && MDZSwim.isWet && MDZSwim.isWet(e.i)) continue;   // (swim test)
                const key = e.me ? 'me' : e.i.uid, ft = e.veh ? [e.i.x, e.i.y] : footOf(e.i), fx = ft[0], fy = ft[1];
                let tr = S.wakeTrack.get(key);
                if (!tr) { S.wakeTrack.set(key, { x: fx, y: fy, d: 0, t }); continue; }
                const d = Math.hypot(fx - tr.x, fy - tr.y), ux = d > 0 ? (fx - tr.x) / d : 0, uy = d > 0 ? (fy - tr.y) / d : 0;
                tr.x = fx; tr.y = fy; tr.t = t;
                if (d > 60) { tr.d = 0; continue; }
                // (round 61c) the BRDM-2 idling in water: a slow ring now and then (it bobs)
                if (e.amph && d < 1) { if (t - (tr.idle || 0) > 1.2 && waterAt(rt, fx, fy)) { tr.idle = t; fxRing(fx, fy, 46, 2.6); } continue; }
                tr.d += d; if (tr.d < (e.veh ? 10 : 9)) continue; tr.d = 0;
                if (!waterAt(rt, fx, fy - (e.veh ? 0 : 4))) continue;
                if (e.amph) {
                    // (round 61c) its wake: a big ring, a V of side rings, spray off the bow
                    fxRing(fx, fy, 52, 2.8); fxRing(fx - uy * 24, fy + ux * 24, 32, 2.2); fxRing(fx + uy * 24, fy - ux * 24, 32, 2.2);
                    const bx = fx + ux * 32, by = fy + uy * 32, hd = Math.atan2(uy, ux);
                    for (let k = 0; k < 6; k++) { const a = hd + (k % 2 ? 1 : -1) * rnd(0.5, 1.4), sp = rnd(35, 95); fxPart('drop', bx, by, 3, Math.cos(a) * sp, Math.sin(a) * sp * 0.8, rnd(60, 150), 9, rnd(2, 3.4), 1.6); }
                    continue;
                }
                fxRing(fx, fy - (e.veh ? 0 : 3), e.veh ? 34 : 14, e.veh ? 2.2 : 1.4);
                if (e.veh) { fxRing(fx - uy * 14, fy + ux * 14, 22, 1.6); fxRing(fx + uy * 14, fy - ux * 14, 22, 1.6); }
            }
            for (const [k, tr] of S.wakeTrack) if (t - tr.t > 2) S.wakeTrack.delete(k);
        }
    }
    function fxStep(dt) {
        for (let k = S.fx.length - 1; k >= 0; k--) {
            const p = S.fx[k]; p.age += dt;
            if (p.kind === 'puff') {
                const drag = Math.max(0, 1 - 1.8 * dt);
                p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= drag; p.vy *= drag;
                if (p.age >= p.life) S.fx.splice(k, 1);
                continue;
            }
            if (p.kind === 'spark') {
                p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= FX_G * 0.5 * dt;
                if (p.age >= p.life || p.z < 0) S.fx.splice(k, 1);
                continue;
            }
            if (p.rest >= 0) { p.rest += dt; if (p.rest > p.life) S.fx.splice(k, 1); continue; }
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= FX_G * dt;
            if (p.walls && p.kind === 'drop' && fxInWall(p)) { fxWallSplat(p); S.fx.splice(k, 1); continue; }   // (round 57) on a wall
            if (p.z <= 0) {
                p.z = 0;
                if (p.kind === 'drop') { if (p.col <= 1) fxDecal(p.x, p.y, p.size * rnd(1.6, 2.6), p.col, 0.15, 45); else if (p.col === 18) fxPart('puff', p.x, p.y, 1, rnd(-8, 8), rnd(-4, 4), 2, 18, 2.5, 0.3); S.fx.splice(k, 1); continue; }   // (round 57: a water drop splashes)
                if (p.vz < -45) { p.vz = -p.vz * 0.32; p.vx *= 0.55; p.vy *= 0.55; }   // a bounce
                else { p.vz = 0; p.vx = 0; p.vy = 0; p.rest = 0; }                   // settled
            }
        }
        for (let k = S.fxDecals.length - 1; k >= 0; k--) { const d = S.fxDecals[k]; d.age += dt; if (d.age > d.life) S.fxDecals.splice(k, 1); }
        for (let k = S.fxWaves.length - 1; k >= 0; k--) { const w = S.fxWaves[k]; w.age += dt; if (w.age > w.life) S.fxWaves.splice(k, 1); }
        for (let k = S.fxFlash.length - 1; k >= 0; k--) { const f = S.fxFlash[k]; f.age += dt; if (f.age > f.life) S.fxFlash.splice(k, 1); }
    }
    const fxOn = () => (+cfg.impacts > 0 || +cfg.gore > 0 || +cfg.blasts > 0 || +cfg.smoke > 0 || +cfg.heat > 0 || +cfg.birds > 0);   // (round 57: + muzzle smoke / heat / crows)
    // the frame's step (from the ground pass: every frame of the Map while the look is on)
    function fxFrame(rt, fs, view) {
        if (S.fxFrameNo === S.frameNo) return;
        S.fxFrameNo = S.frameNo;
        const dt = Math.min(0.1, Math.max(0, fs.t - (S.fxT || fs.t))); S.fxT = fs.t;
        if (fxOn()) fxWatch(rt, fs, view);
        fxStep(dt);
        try { fx2Frame(rt, fs, view, dt); } catch (e) { S.fx2Error = String(e && e.message || e); }   // (round 57)
    }
    // the world transform of a view (as the leaves have it)
    function fxWorld(glw, view) {
        const vl = view.Ca, vt = view.Da, vr = view.Ha, vb = view.Ga;
        const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
        glw.hf();
        glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((vl + vr) / -2, (vt + vb) / -2); glw.Wd();
    }
    // draw a set (pick) of particles / decals, bucket by bucket: f(item) draws one
    function fxDraw(glw, p, items, f) {
        const gl = glw.T, byCol = new Map();
        for (const it of items) { let a = byCol.get(it.col); if (!a) byCol.set(it.col, a = []); a.push(it); }
        let n = 0;
        for (const [col, a] of byCol) {
            const c = FX_COL[col] || FX_COL[0];
            glw.hf();
            if (p.loc.uTint) gl.uniform3f(p.loc.uTint, c[0], c[1], c[2]);
            for (const it of a) { f(it); n++; }
        }
        glw.hf();
        return n;
    }
    // (round 56) pixel art, as the pixel fireflies: every effect drawn in whole art pixels on the game's grid (one world px each) -
    // squares for drops / gibs / chips / sparks, blocky discs (the pix program samples a soft disc per art pixel, alpha in 4 steps)
    // for mist, dust, smoke, pools and the flash
    const ART = 2;   // one art pixel in world px (the game's sprites are drawn at half size)
    const PX = v => Math.max(1, Math.round(v / ART)) * ART, SNAP = v => Math.round(v / ART) * ART;
    function pxSquare(glw, x, y, n) { n = PX(n); const x0 = SNAP(x - n / 2), y0 = SNAP(y - n / 2); glw.dk(x0, y0, x0 + n, y0, x0 + n, y0 + n, x0, y0 + n); }
    function pxDisc(glw, gl, p, x, y, w, h) {   // a w x h art-pixel disc around (x, y)
        w = Math.max(2 * ART, PX(w)); h = Math.max(2 * ART, PX(h));
        const x0 = SNAP(x - w / 2), y0 = SNAP(y - h / 2);
        glw.hf(); if (p.loc.uSteps) gl.uniform2f(p.loc.uSteps, w / ART, h / ART);
        glw.dk(x0, y0, x0 + w, y0, x0 + w, y0 + h, x0, y0 + h);
    }
    const pxDots = (glw, gl, p) => { glw.hf(); if (p.loc.uSteps) gl.uniform2f(p.loc.uSteps, 0, 0); };
    // ground: scorch marks, pools under bodies, blood splats and trails, settled gibs and chips (under everything standing on the ground)
    function drawFxGround(rt, glw, view, fs) {
        fxFrame(rt, fs, view);
        const settled = S.fx.filter(q => q.rest >= 0);
        if (!S.fxDecals.length && !settled.length && !S.fxPools.length && !S.fxScorch.length) return;
        const gl = glw.T, p = program(glw, 'pix');
        const vl = view.Ca - 40, vt = view.Da - 40, vr = view.Ha + 40, vb = view.Ga + 40, inV = q => q.x > vl && q.x < vr && q.y > vt && q.y < vb;
        const fadeOf = d => d.age > d.life * 0.75 ? 1 - (d.age - d.life * 0.75) / (d.life * 0.25) : 1;
        fxWorld(glw, view);
        glw.ld(p.idx); glw.hf(); glw.ay();
        glw.wc(puffTex(glw));
        // (round 57) scorch marks, then the pools spreading under the bodies (over the scorch, under the splats)
        let n = fxDraw(glw, p, S.fxScorch.filter(inV), d => {
            glw.Oe(Math.min(1, 1.3 * fadeOf(d)) * 0.9);
            pxDisc(glw, gl, p, d.x, d.y, d.size, d.size * d.sq);
        });
        n += fxDraw(glw, p, S.fxPools.filter(q => q.age > 0 && inV(q)), d => {
            const s = d.size * Math.min(1, 0.2 + 0.8 * d.age / d.grow);
            glw.Oe(Math.min(1, 1.6 * fadeOf(d)));
            pxDisc(glw, gl, p, d.x, d.y, s, s * d.sq);
        });
        n += fxDraw(glw, p, S.fxDecals.filter(inV), d => {
            const s = d.size * Math.min(1, 0.35 + d.age / Math.max(0.01, d.grow));
            glw.Oe(Math.min(1, 1.6 * fadeOf(d)));   // (the disc's soft edge, stepped: a solid pixel blob with a ragged rim)
            pxDisc(glw, gl, p, d.x, d.y, s, s * d.sq);
        });
        glw.wc(dotTex(glw)); pxDots(glw, gl, p);
        n += fxDraw(glw, p, settled.filter(inV), q => {
            glw.Oe(q.rest > q.life - 1.5 ? Math.max(0, (q.life - q.rest) / 1.5) : 1);
            pxSquare(glw, q.x, q.y, Math.max(1, PX(q.size)));
        });
        glw.hf(); glw.Oe(1); glw.ay(); glw.ld(0); glw.wc(null);
        S.fxGroundDrawn = n;
    }
    // in the air: flying drops, gibs and chips, mist / dust / smoke (over the trees, under the night and the grade); (round 57) blood
    // on the walls, the crows
    function drawFxAir(rt, glw, view, fs) {
        fxFrame(rt, fs, view);
        const air = S.fx.filter(q => q.rest < 0 && q.kind !== 'spark');
        if (!air.length && !S.fxWall.length && !S.fxCrows.length) return;
        const gl = glw.T, p = program(glw, 'pix');
        const vl = view.Ca - 40, vt = view.Da - 60, vr = view.Ha + 40, vb = view.Ga + 40, inV = q => q.x > vl && q.x < vr && q.y - (q.z || 0) > vt && q.y - (q.z || 0) < vb;
        fxWorld(glw, view);
        glw.ld(p.idx); glw.hf(); glw.ay();
        glw.wc(puffTex(glw));
        const SPREAD = { 6: 1.4, 8: 1.4, 11: 1.4 }, ALPHA = { 6: 0.75, 11: 0.55, 12: 0.8, 13: 0.7 };
        let n = fxDraw(glw, p, air.filter(q => q.kind === 'puff' && inV(q)), q => {
            const t = q.age / q.life, r = q.size * (1 + (SPREAD[q.col] || 0.5) * t);   // (smoke spreads; blood mist only a little)
            glw.Oe(Math.pow(1 - t, 1.3) * (ALPHA[q.col] || 0.9));
            pxDisc(glw, gl, p, q.x, q.y - q.z, r * 2, r * 2);
        });
        // blood on the walls: a splat where the drop hit, running down a little
        n += fxDraw(glw, p, S.fxWall.filter(inV), d => {
            glw.Oe(Math.min(1, 1.5 * (d.age > d.life * 0.75 ? 1 - (d.age - d.life * 0.75) / (d.life * 0.25) : 1)));
            pxDisc(glw, gl, p, d.x, d.y, d.size, d.size * 0.9);
        });
        glw.wc(dotTex(glw)); pxDots(glw, gl, p);
        n += fxDraw(glw, p, air.filter(q => q.kind !== 'puff' && inV(q)), q => {
            glw.Oe(1);
            pxSquare(glw, q.x, q.y - q.z, Math.max(1, PX(q.size)));
        });
        n += fxDraw(glw, p, S.fxWall.filter(inV), d => {
            const run = Math.min(d.run, d.age * 3);
            glw.Oe(0.9);
            for (let j = 1; j <= run; j++) pxSquare(glw, d.x, d.y + j * ART, ART);
        });
        // crows: a body and two wings flapping (2 frames)
        n += fxDraw(glw, p, S.fxCrows.filter(c => c.age >= 0 && inV(c)), c => {
            const up = Math.floor((c.age + c.ph) * 9) % 2 ? -1 : 1, a = c.age > c.life - 1 ? Math.max(0, c.life - c.age) : 1;
            glw.Oe(a);
            pxSquare(glw, c.x, c.y, ART); pxSquare(glw, c.x - ART, c.y, ART); pxSquare(glw, c.x + ART, c.y, ART);
            pxSquare(glw, c.x - 2 * ART, c.y + up * ART, ART); pxSquare(glw, c.x + 2 * ART, c.y + up * ART, ART);
        });
        glw.hf(); glw.Oe(1); glw.ay(); glw.ld(0); glw.wc(null);
        S.fxAirDrawn = n;
    }
    // (round 57) a ring (32 px, 3 px line) for the wakes
    function ringTex(glw) {
        if (S.ring && S.ring.glw === glw) return S.ring.tex;
        const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const g = cv.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(N / 2, N / 2, N / 2 - 2.5, 0, 6.283); g.stroke();
        const tex = glw.td(N, N, true, false, false);
        glw.Zy(cv, tex, false);
        S.ring = { glw, tex };
        return tex;
    }
    // (round 57) the wakes: pixel rings growing and fading on the water (right after the water layer)
    function drawWakes(rt, glw, view, fs) {
        const vl = view.Ca - 40, vt = view.Da - 40, vr = view.Ha + 40, vb = view.Ga + 40;
        const list = S.fxRings.filter(q => q.x > vl && q.x < vr && q.y > vt && q.y < vb);
        if (!list.length) return;
        const gl = glw.T, p = program(glw, 'pix');
        fxWorld(glw, view);
        glw.ld(p.idx); glw.hf(); glw.ay();
        glw.wc(ringTex(glw));
        S.wakesDrawn = fxDraw(glw, p, list, q => {
            const t = q.age / q.life, r = q.r * (0.25 + 0.75 * Math.sqrt(t));
            glw.Oe(0.75 * Math.pow(1 - t, 1.4) * Math.min(1, +cfg.wakes || 0));
            pxDisc(glw, gl, p, q.x, q.y, r * 2, r * 1.3);
        });
        glw.hf(); glw.Oe(1); glw.ay(); glw.ld(0); glw.wc(null);
    }
    // (round 57) heat haze / radiation shimmer: the frame so far wavering in the spots of the frame (S.haze)
    function drawHaze(rt, glw, view) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const vl = view.Ca, vt = view.Da, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da;
        if (!(spanX > 0 && spanY > 0)) return;
        const p = program(glw, 'haze'), tex = texture(glw, 'frame', w, h, false);
        const H = new Float32Array(32), Hp = new Float32Array(32), n = Math.min(8, S.haze.length);
        for (let j = 0; j < n; j++) {
            const q = S.haze[j];
            H[j * 4] = (q.x - vl) / spanX; H[j * 4 + 1] = 1 - (q.y - vt) / spanY; H[j * 4 + 2] = q.r / spanY; H[j * 4 + 3] = q.s;
            Hp[j * 4] = q.st; Hp[j * 4 + 1] = q.up; Hp[j * 4 + 2] = q.g;
        }
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        if (p.loc.uH) gl.uniform4fv(p.loc.uH, H);
        if (p.loc.uHp) gl.uniform4fv(p.loc.uHp, Hp);
        if (p.loc.uHT) gl.uniform4f(p.loc.uHT, n, (S.fs ? S.fs.t : 0) % 600, spanX / spanY, 0);
        if (p.loc.uPx) gl.uniform2f(p.loc.uPx, ART / spanX, ART / spanY);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.hazeDrawn = (S.hazeDrawn || 0) + 1;
    }
    // (round 57) the game behind a menu: blurred, a little darker
    function drawBlur(rt, glw) {
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const p = program(glw, 'blur'), tex = texture(glw, 'frame', w, h, false);
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        if (p.loc.uBlur) gl.uniform4f(p.loc.uBlur, 2.5 / w, 2.5 / h, 0.12, 0);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.blurDrawn = (S.blurDrawn || 0) + 1;
    }
    // over the grade (they glow at night too): sparks as pixel trails, explosions' flash as a blocky glow, added on
    function drawFxTop(rt, glw, view) {
        const sparks = S.fx.filter(q => q.kind === 'spark');
        if (!sparks.length && !S.fxFlash.length) return;
        const gl = glw.T, p = program(glw, 'pix');
        fxWorld(glw, view);
        glw.ld(p.idx); glw.hf();
        glw.wh(gl.ONE, gl.ONE);
        glw.wc(puffTex(glw));
        let n = fxDraw(glw, p, S.fxFlash, f => {
            const t = f.age / f.life, r = f.r * (0.6 + 0.6 * t);
            glw.Oe(Math.pow(1 - t, 2) * 0.9);
            pxDisc(glw, gl, p, f.x, f.y, r * 2, r * 1.6);
        });
        glw.wc(dotTex(glw)); pxDots(glw, gl, p);
        n += fxDraw(glw, p, sparks, q => {
            // the head and two pixels behind it along the way it flies (a pixel streak)
            const a = Math.max(0, 1 - q.age / q.life), vx = q.vx, vy = q.vy - q.vz, v = Math.hypot(vx, vy) || 1, step = Math.min(3, 1 + v * 0.008);
            for (let k = 0; k < 3; k++) { glw.Oe(a * (1 - k * 0.35)); pxSquare(glw, q.x - vx / v * step * ART * k, q.y - q.z - vy / v * step * ART * k, ART); }
        });
        glw.hf(); glw.Oe(1); glw.ay(); glw.ld(0); glw.wc(null);
        S.fxTopDrawn = n;
    }
    // the shock rings: the frame so far (graded) pushed outwards across each ring's front
    function drawShock(rt, glw, view) {
        if (!S.fxWaves.length) return;
        const gl = glw.T, w = glw.width | 0, h = glw.height | 0;
        if (w < 2 || h < 2 || gl.isContextLost()) return;
        const p = program(glw, 'shock'), tex = texture(glw, 'frame', w, h, false);
        const vl = view.Ca, vt = view.Da, spanX = view.Ha - view.Ca, spanY = view.Ga - view.Da;
        if (!(spanX > 0 && spanY > 0)) return;
        glw.hf();
        glw.wc(tex); glw.ld(p.idx);
        glw.hf();
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
        const names = ['uW0', 'uW1', 'uW2', 'uW3'], k = Math.min(2, +cfg.blasts || 0);
        for (let j = 0; j < 4; j++) {
            const loc = p.loc[names[j]], W = S.fxWaves[j]; if (!loc) continue;
            if (!W) { gl.uniform4f(loc, 0, 0, 0, 0); continue; }
            const t = W.age / W.life, r = W.R * (0.12 + 0.88 * Math.sqrt(t));
            gl.uniform4f(loc, (W.x - vl) / spanX, 1 - (W.y - vt) / spanY, r / spanY, W.s * (1 - t) * k);
        }
        if (p.loc.uAsp) gl.uniform1f(p.loc.uAsp, spanX / spanY);
        if (p.loc.uPx) gl.uniform2f(p.loc.uPx, ART / spanX, ART / spanY);
        glw.wh(gl.ONE, gl.ZERO);
        glw.Oe(1);
        glw.Yv();
        glw.hf();
        glw.ay();
        glw.ld(0);
        glw.wc(null);
        S.fxWavesDrawn = (S.fxWavesDrawn || 0) + 1;
    }
    const fxFail = (what, e, glw) => {
        S.fxError = what + ': ' + String(e && e.message || e); S.fx = []; S.fxDecals = []; S.fxWaves = []; S.fxFlash = []; S.fxIcons = [];
        S.fxPools = []; S.fxScorch = []; S.fxWall = []; S.fxRings = []; S.fxCrows = []; S.fxShakes = []; S.fxHeat = []; S.haze = [];   // (round 57)
        try { glw.hf(); glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); } catch (x) {}
        console.warn('[MDZ Lighting] effects off:', S.fxError);
    };

    // ---------------------------------------------------------------
    // (round 60) Procedural grass. The user: "lets do the procedural foliage ... add alot of variants of foliage, make it lushy
    // and dense and optimized/culling ... make sure it fits the game style".
    //   - the art: pixel tufts painted here, in each ground's own colours (the mean of the ground tileset's open-ground tile 6,
    //     pushed a little toward green / straw): short tufts, carpets, clover, flowers, medium and tall grass, very tall grass,
    //     ferns, dry weeds; frosted straw on snow; 72 variants per ground, mirrored at random. One texel = one world px,
    //     like the ground tiles and the game's own tufts (ground_enviroment)
    //   - where: on open ground only - each spot reads the ground tile's own pixel there and grows only where it looks like that
    //     ground's open ground (not on the cobble / rock / dirt tiles, nor under sand, asphalt, water or floor tilemaps); meadows,
    //     bare patches, tall-grass and flower patches from smooth noise
    //   - the same for everyone: everything comes from the world position and the ground tiles (a multiplayer world's ground is
    //     the host's), nothing is sent
    //   - cheap: built once per 480 px chunk into a GPU buffer (a few per frame, nearest first), only the chunks in view drawn
    //     (one draw call each), the wind sway and the push-down by whoever walks through on the GPU; chunks re-checked against
    //     the ground now and then (rebuilt when it changed), the least recently used freed past a cap
    //   - drawn right under the ground details (rocks, logs, stumps, the game's tufts): floors, water, items, bodies, cars and
    //     everyone standing are drawn over it; the night, the line of sight's darkness and the shader's grade darken it like the
    //     ground. With the shader on or off (setting 'grass': 0 off, 1 low, 2 medium, 3 lush)
    // ---------------------------------------------------------------
    const GRASS_CHUNK = 480, GRASS_CELL = 60, GRASS_SLOT = 32, GRASS_ATLAS = 1024, GRASS_PROF_MAX = 8, GRASS_MAX_QUADS = 12000;
    const GRASS_LEVEL = [0, 0.35, 0.65, 1];
    const GRASS_DETAIL = 't230';   // ground_enviroment: drawn over the grass, never in the way of it
    const GR = { chunks: new Map(), prof: new Map(), profList: [], masks: new Map(), queue: [], drawn: 0, quads: 0, built: 0, buildMs: 0, rebuilt: 0,
        freed: 0, trail: [], trailAt: null, error: '', glErr: '', checkI: 0, level: -1, atlasDirty: false, atlasVer: 0, lastFrame: -1 };
    const gsmooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    function grassHash(x, y, s) {
        let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    }
    function grassNoise(x, y, s) {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
        const a = grassHash(xi, yi, s), b = grassHash(xi + 1, yi, s), c = grassHash(xi, yi + 1, s), d = grassHash(xi + 1, yi + 1, s);
        return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }
    function grassRng(seed) {
        let a = (seed * 4294967296) >>> 0 || 1;
        return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    // ---- colours
    function rgbHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        if (mx === mn) return [0, 0, l];
        const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h * 60, s, l];
    }
    function hslRgb(h, s, l) {
        h = ((h % 360) + 360) % 360 / 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
        if (s === 0) return [l * 255, l * 255, l * 255].map(Math.round);
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        const f = t => { t = t < 0 ? t + 1 : t > 1 ? t - 1 : t; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
        return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => Math.round(v * 255));
    }
    const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    // a ground's grass: 'lush' (green), 'dry' (khaki, straw, autumn orange) or 'snow' (frosted straw); a 6-step ramp, dark to tip
    function grassPalette(mean) {
        const [h, s, l] = rgbHsl(mean[0], mean[1], mean[2]);
        let kind = l > 0.6 && s < 0.2 ? 'snow' : h >= 52 && h <= 160 && s > 0.1 ? 'lush' : 'dry';
        let ramp;
        if (kind === 'snow') ramp = ['#3f3d2a', '#5b5839', '#77714b', '#948b5f', '#b0a679', '#cbc39b'].map(hexRgb);
        else if (kind === 'dry') {
            // dry ground (khaki, straw, autumn red-brown): golden ochre grass, lighter than the ground so it reads on it
            const gh = h + (42 - h) * 0.65, gs = Math.min(0.6, s * 1.1 + 0.12), gl = Math.max(0.3, Math.min(0.55, l * 1.15));
            ramp = [[gh + 6, gs, gl * 0.45], [gh + 4, gs, gl * 0.62], [gh + 2, gs * 0.98, gl * 0.82], [gh, gs * 0.95, gl],
                [gh - 3, gs * 0.88, gl * 1.2], [gh - 6, gs * 0.75, Math.min(0.78, gl * 1.42)]].map(c => hslRgb(c[0], c[1], c[2]));
        }
        else {   // (round 60b) the game's tuft colours: darker, yellower olive (was brighter lime)
            const gh = h + (60 - h) * 0.5;
            const gs = Math.min(0.6, s * 1.3 + 0.16), gl = Math.max(0.2, Math.min(0.55, l));
            ramp = [[gh - 18, gs * 0.7, gl * 0.36], [gh - 10, gs * 0.85, gl * 0.5], [gh - 4, gs, gl * 0.66], [gh, gs, gl * 0.82],
                [gh - 2, gs * 1.05, gl * 1.0], [gh - 6, gs * 1.0, Math.min(0.7, gl * 1.2)]].map(c => hslRgb(c[0], c[1], c[2]));
        }
        const flowers = kind === 'lush' ? ['#ebe7d8', '#e6c63e', '#a487cf', '#cf5f48', '#86a9dc', '#ee9fb6', '#f2ecc2'] : ['#e5cd6c', '#ebe7d8', '#c99b47', '#d9b45a'];
        return { kind, ramp, flowers: flowers.map(hexRgb), white: [238, 241, 244], snowShade: [196, 205, 214], dryRamp: ['#5a4a2e', '#7a6440', '#9a8255', '#b8a06c', '#cdb784', '#ddcb9c'].map(hexRgb) };
    }
    // ---- the painter: straight-alpha RGBA into the atlas pixels, clipped to the slot
    function gput(P, x, y, c, a) {
        x |= 0; y |= 0;
        if (x < P.x0 || x >= P.x1 || y < P.y0 || y >= P.y1) return;
        const A = GR.pix, i = (y * GRASS_ATLAS + x) * 4, sa = a === undefined ? 1 : a, da = A[i + 3] / 255, oa = sa + da * (1 - sa);
        if (oa <= 0) return;
        A[i] = (c[0] * sa + A[i] * da * (1 - sa)) / oa; A[i + 1] = (c[1] * sa + A[i + 1] * da * (1 - sa)) / oa; A[i + 2] = (c[2] * sa + A[i + 2] * da * (1 - sa)) / oa;
        A[i + 3] = oa * 255;
    }
    function gellipse(P, cx, cy, rx, ry, c, a) {
        for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
            const d = (x * x) / (rx * rx + 0.01) + (y * y) / (ry * ry + 0.01); if (d > 1) continue;
            gput(P, cx + x, cy + y, c, a * (1 - d * 0.6));
        }
    }
    // one blade from its foot up: dark at the foot, lighter to the tip; joined when it leans more than a pixel a row
    function gblade(P, R, bx, by, h, lean, curve, ramp, shift, tip) {
        let px = bx;
        for (let i = 0; i < h; i++) {
            const t = h > 1 ? i / (h - 1) : 1, x = bx + Math.round(lean * Math.pow(t, curve)), y = by - i;
            const k = Math.max(0, Math.min(5, Math.floor(t * 3.6) + 1 + shift));
            if (i > 0 && Math.abs(x - px) > 1) gput(P, (x + px) >> 1, y, ramp[k]);
            gput(P, x, y, ramp[i === 0 ? Math.max(0, k - 1) : k]);
            px = x;
        }
        if (tip) gput(P, px, by - h, ramp[5]);
        return px;
    }
    const gpick = (R, arr) => arr[Math.floor(R() * arr.length) % arr.length];
    const gint = (R, a, b) => a + Math.floor(R() * (b - a + 1));
    function gtuft(P, R, pal, cx, by, n, spread, hMin, hMax, leanMax, curve, o) {
        o = o || {};
        const ramp = o.ramp || pal.ramp;
        for (let k = 0; k < n; k++) {
            const off = Math.round((R() + R() - 1) * spread), h = gint(R, hMin, hMax);
            const lean = (R() * 2 - 1) * leanMax + off * 0.35, shift = R() < 0.25 ? -1 : R() < 0.15 ? 1 : 0;
            const tx = gblade(P, R, cx + off, by - (R() < 0.3 ? 1 : 0), h, lean, curve, ramp, shift, o.tips && R() < o.tips);
            if (o.seeds && h > hMin + 2 && R() < o.seeds) {   // a seed head: a few pixels around the tip
                for (let s = 0; s < 4; s++) gput(P, tx + (s % 2 ? 1 : -1) * (R() < 0.6 ? 1 : 0), by - h + 1 + s, ramp[5 - (s > 1 ? 1 : 0)]);
            }
            if (o.snow && R() < o.snow) { gput(P, tx, by - h, pal.white); if (R() < 0.5) gput(P, tx, by - h + 1, pal.snowShade); }
        }
    }
    function gfrond(P, R, pal, bx, by, len, ang, bend, ramp) {
        let x = bx, y = by, a = ang;
        for (let i = 0; i < len; i++) {
            const t = i / len;
            x += Math.sin(a); y -= Math.cos(a); a += bend / len;
            gput(P, Math.round(x), Math.round(y), ramp[t < 0.3 ? 1 : 2]);
            if (i % 2 === 1 && t > 0.12) {   // leaflets, both sides, shorter to the tip
                const L = Math.max(1, Math.round((1 - t) * 4.5));
                for (const side of [-1, 1]) for (let j = 1; j <= L; j++) {
                    const lx = x + Math.cos(a) * side * j, ly = y + Math.sin(a) * side * j - j * 0.35;
                    gput(P, Math.round(lx), Math.round(ly), ramp[j === L ? 4 : 3]);
                }
            }
        }
    }
    // the variants: [name, count, slot rows (1 = 32 px, 2 = 64 px), painter(P, R, pal, cx, by)]
    const GRASS_KINDS = [
        ['short', 10, 1, (P, R, pal, cx, by) => { gellipse(P, cx, by + 1, 4, 1, [0, 0, 0], 0.16); gtuft(P, R, pal, cx, by, gint(R, 6, 10), 4, 4, 9, 2.5, 1.6, { tips: 0.2, snow: pal.kind === 'snow' ? 0.3 : 0 }); }],
        ['medium', 10, 1, (P, R, pal, cx, by) => { gellipse(P, cx, by + 1, 6, 1, [0, 0, 0], 0.2); gtuft(P, R, pal, cx, by, gint(R, 9, 14), 6, 7, 15, 3, 1.7, { tips: 0.3, snow: pal.kind === 'snow' ? 0.35 : 0 }); }],
        ['carpet', 8, 1, (P, R, pal, cx, by) => {
            for (let k = 0; k < 10; k++) gput(P, cx + gint(R, -12, 12), by + gint(R, -1, 1), pal.ramp[gint(R, 0, 1)], 0.6);
            gtuft(P, R, pal, cx, by, gint(R, 18, 26), 11, 2, 5, 1.5, 1.4, { tips: 0.15 });
            gtuft(P, R, pal, cx + gint(R, -6, 6), by - 2, gint(R, 6, 10), 8, 2, 4, 1.5, 1.4, {});
        }],
        ['tall', 8, 1, (P, R, pal, cx, by) => {
            gellipse(P, cx, by + 1, 7, 2, [0, 0, 0], 0.24);
            gtuft(P, R, pal, cx, by, gint(R, 10, 16), 6, 13, 27, 6, 2.0, { tips: 0.25, seeds: pal.kind === 'lush' ? 0.25 : 0.45, snow: pal.kind === 'snow' ? 0.45 : 0 });
            gtuft(P, R, pal, cx, by, gint(R, 4, 7), 4, 5, 9, 2, 1.6, {});
        }],
        ['clover', 6, 1, (P, R, pal, cx, by) => {
            const n = gint(R, 3, 6);
            for (let k = 0; k < n; k++) {
                const x = cx + gint(R, -8, 8), y = by - gint(R, 0, 4), c1 = pal.ramp[gint(R, 2, 3)], c2 = pal.ramp[3];
                gput(P, x, y + 1, pal.ramp[1]); gput(P, x - 1, y, c1); gput(P, x + 1, y, c1); gput(P, x, y - 1, c2); gput(P, x - 1, y - 1, c1, 0.7); gput(P, x + 1, y - 1, c1, 0.7);
                if (R() < 0.18) { gput(P, x, y - 2, pal.flowers[0]); gput(P, x, y - 3, pal.flowers[0]); }
            }
        }],
        ['flower', 8, 1, (P, R, pal, cx, by) => {
            gtuft(P, R, pal, cx, by, gint(R, 4, 7), 4, 3, 7, 2, 1.6, {});
            const n = gint(R, 1, 3), col = gpick(R, pal.flowers);
            for (let k = 0; k < n; k++) {
                const h = gint(R, 6, 12), tx = gblade(P, R, cx + gint(R, -5, 5), by, h, (R() * 2 - 1) * 2, 1.5, pal.ramp, 0, false), ty = by - h;
                const c = R() < 0.75 ? col : gpick(R, pal.flowers), mid = c === pal.flowers[1] ? [150, 95, 40] : [236, 200, 70];
                if (R() < 0.6) { gput(P, tx - 1, ty, c); gput(P, tx + 1, ty, c); gput(P, tx, ty - 1, c); gput(P, tx, ty + 1, c); gput(P, tx, ty, mid); }
                else { gput(P, tx, ty, c); gput(P, tx + 1, ty, c); gput(P, tx, ty - 1, c); gput(P, tx + 1, ty - 1, c); }
            }
        }],
        ['fern', 6, 1, (P, R, pal, cx, by) => {
            gellipse(P, cx, by + 1, 6, 2, [0, 0, 0], 0.22);
            const ramp = pal.kind === 'lush' ? pal.ramp : pal.dryRamp, n = gint(R, 3, 5);
            for (let k = 0; k < n; k++) gfrond(P, R, pal, cx + gint(R, -2, 2), by, gint(R, 10, 17), (k / (n - 1 || 1) - 0.5) * 2.2 + (R() - 0.5) * 0.4, (R() - 0.5) * 1.2, ramp);
        }],
        ['weed', 8, 1, (P, R, pal, cx, by) => {
            const ramp = pal.kind === 'lush' ? pal.ramp : pal.dryRamp;
            gtuft(P, R, pal, cx, by, gint(R, 3, 5), 4, 3, 6, 2, 1.5, { ramp });
            const n = gint(R, 2, 4);
            for (let k = 0; k < n; k++) {
                const h = gint(R, 11, 24), tx = gblade(P, R, cx + gint(R, -4, 4), by, h, (R() * 2 - 1) * 3, 1.4, ramp, 1, false), ty = by - h;
                if (R() < 0.5) { for (let s = 0; s < 5; s++) gput(P, tx + gint(R, -2, 2), ty + gint(R, -1, 2), ramp[gint(R, 3, 5)]); }
                else { gput(P, tx - 1, ty - 1, ramp[4]); gput(P, tx + 1, ty - 1, ramp[4]); gput(P, tx - 2, ty - 2, ramp[5]); gput(P, tx + 2, ty - 2, ramp[5]); }
                if (pal.kind === 'snow' && R() < 0.6) gput(P, tx, ty - 1, pal.white);
            }
        }],
        ['vtall', 6, 2, (P, R, pal, cx, by) => {
            gellipse(P, cx, by + 1, 9, 2, [0, 0, 0], 0.28);
            gtuft(P, R, pal, cx, by, gint(R, 6, 10), 6, 8, 16, 3, 1.7, {});
            gtuft(P, R, pal, cx, by, gint(R, 12, 18), 7, 28, 54, 8, 2.2, { tips: 0.3, seeds: pal.kind === 'lush' ? 0.35 : 0.5, snow: pal.kind === 'snow' ? 0.5 : 0 });
        }],
        ['bigfern', 2, 2, (P, R, pal, cx, by) => {
            gellipse(P, cx, by + 1, 9, 2, [0, 0, 0], 0.26);
            const ramp = pal.kind === 'lush' ? pal.ramp : pal.dryRamp, n = gint(R, 5, 7);
            for (let k = 0; k < n; k++) gfrond(P, R, pal, cx + gint(R, -2, 2), by, gint(R, 18, 28), (k / (n - 1) - 0.5) * 2.6 + (R() - 0.5) * 0.3, (R() - 0.5) * 1.4, ramp);
        }],
        ['tflower', 2, 2, (P, R, pal, cx, by) => {
            gtuft(P, R, pal, cx, by, gint(R, 6, 9), 5, 6, 14, 3, 1.7, {});
            const col = gpick(R, pal.flowers), n = gint(R, 2, 4);
            for (let k = 0; k < n; k++) {
                const h = gint(R, 20, 40), tx = gblade(P, R, cx + gint(R, -5, 5), by, h, (R() * 2 - 1) * 4, 1.6, pal.ramp, 0, false);
                for (let s = 0; s < 6; s++) gput(P, tx + (s % 2 ? 1 : -1), by - h + s, s < 2 ? col : (s % 2 ? col : pal.ramp[3]));
            }
        }]
    ];
    const GRASS_OUTLINE = { short: 0.15, medium: 0.15, carpet: 0, tall: 0.15, clover: 0.5, flower: 0.2, fern: 0.5, weed: 0.15, vtall: 0.12, bigfern: 0.5, tflower: 0.15 };   // (round 60b: blades faint, like the game's tufts)
    function goutline(P, col, a) {
        if (!(a > 0)) return;
        const A = GR.pix, w = P.x1 - P.x0, h = P.y1 - P.y0, al = new Uint8Array(w * h), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : al[y * w + x];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) al[y * w + x] = A[((P.y0 + y) * GRASS_ATLAS + P.x0 + x) * 4 + 3];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (al[y * w + x] > 20) continue;
            if (at(x - 1, y) > 140 || at(x + 1, y) > 140 || at(x, y - 1) > 140 || at(x, y + 1) > 140) gput(P, P.x0 + x, P.y0 + y, col, a);
        }
    }
    // the atlas: per ground (profile) a 1024 x 128 band - rows 0-1 the 32 px variants, rows 2-3 the 64 px ones
    function grassAtlasPaint(pi) {
        const p = GR.profList[pi], bandY = pi * 128, R = grassRng(grassHash(pi + 1, 7, 99));
        let s1 = 0, s2 = 0;
        p.slots = {};
        for (let y = bandY; y < bandY + 128; y++) GR.pix.fill(0, (y * GRASS_ATLAS) * 4, (y * GRASS_ATLAS + GRASS_ATLAS) * 4);
        for (const [name, count, rows, paint] of GRASS_KINDS) {
            const list = p.slots[name] = [];
            for (let v = 0; v < count; v++) {
                let sx, sy;
                if (rows === 1) { sx = (s1 % 32) * GRASS_SLOT; sy = bandY + Math.floor(s1 / 32) * GRASS_SLOT; s1++; }
                else { sx = s2 * GRASS_SLOT; sy = bandY + 64; s2++; }
                const sh = rows * GRASS_SLOT, P = { x0: sx + 1, y0: sy + 1, x1: sx + GRASS_SLOT - 1, y1: sy + sh - 1 };
                paint(P, R, p.pal, sx + 16, sy + sh - 4);
                goutline(P, p.pal.ramp[0].map(v => Math.round(v * 0.55)), GRASS_OUTLINE[name]);
                list.push({ sx, sy, sh });
            }
        }
        GR.atlasDirty = true;
    }
    // ---- the ground: which tileset, the tile under a point, its pixel
    function grassImageOf(t) {
        if (t && t.N && t.N.naturalWidth > 0) return t.N;
        return null;
    }
    // per tileset image: alpha and how much each pixel looks like the open ground (tile 6), from a 5 x 5 average; told apart by
    // colour more than by brightness (khaki grass and grey cobble are about as bright: their tint is what differs)
    function grassMask(img, ground) {
        const key = img.src + (ground ? '|ground' : '|cover');
        let m = GR.masks.get(key);
        if (m) return m;
        const w = img.naturalWidth, h = img.naturalHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
        const d = cx.getImageData(0, 0, w, h).data;
        m = { w, h, alpha: new Uint8Array(w * h), grass: null, prof: -1 };
        for (let i = 0; i < w * h; i++) m.alpha[i] = d[i * 4 + 3];
        if (ground) {
            // the open ground: tile 6 (row 1, column 1 of the 60 px tiles) - its middle 40 x 40
            const T = 60, x0 = T + 10, y0 = T + 10, avg = (x, y) => {
                let r = 0, g = 0, b = 0, n = 0;
                for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) {
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const i = (yy * w + xx) * 4; if (d[i + 3] < 128) continue;
                    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
                }
                return n ? [r / n, g / n, b / n] : null;
            };
            let mr = 0, mg = 0, mb = 0, mn = 0;
            for (let y = y0; y < y0 + 40; y++) for (let x = x0; x < x0 + 40; x++) { const i = (y * w + x) * 4; mr += d[i]; mg += d[i + 1]; mb += d[i + 2]; mn++; }
            const mean = [mr / mn, mg / mn, mb / mn];
            const feat = c => [(c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * 0.6, (c[0] - c[2]) * 1.6, (c[1] - c[2]) * 1.6, (c[0] - c[1]) * 1.2], fm = feat(mean);
            const dist = c => { const v = feat(c); return Math.hypot(v[0] - fm[0], v[1] - fm[1], v[2] - fm[2], v[3] - fm[3]); };
            const ds = [];
            for (let y = y0; y < y0 + 40; y += 2) for (let x = x0; x < x0 + 40; x += 2) ds.push(dist(avg(x, y)));
            ds.sort((a, b) => a - b);
            const t0 = Math.max(6, ds[Math.floor(ds.length * 0.9)]), t1 = t0 * 2.1 + 6;
            m.grass = new Uint8Array(w * h);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                const c = avg(x, y); if (!c) continue;
                const v = (t1 - dist(c)) / (t1 - t0);
                m.grass[y * w + x] = Math.round(255 * Math.max(0, Math.min(1, v)));
            }
            m.mean = mean.map(Math.round);
            // its grass profile (one per ground look; at most GRASS_PROF_MAX)
            const pal = grassPalette(mean);
            const sig = pal.kind + ':' + m.mean.join(',');
            let pi = GR.profList.findIndex(p => p.sig === sig);
            if (pi < 0 && GR.profList.length < GRASS_PROF_MAX) { pi = GR.profList.length; GR.profList.push({ sig, pal, img: img.src.split('/').pop(), mean: m.mean }); grassAtlasPaint(pi); }
            m.prof = pi < 0 ? GR.profList.length - 1 : pi;
        }
        GR.masks.set(key, m);
        return m;
    }
    // the run of tilemap tm under (x, y) and the pixel of its tile image there: [run, px, py] or null
    function grassTileAt(tm, x, y, out) {
        if (x < tm.x || y < tm.y || x >= tm.x + tm.width || y >= tm.y + tm.height || !(tm.jc > 0)) return false;
        const ch = tm.kr(Math.floor((x - tm.x) / (tm.Xb * tm.jc)), Math.floor((y - tm.y) / (tm.lc * tm.ic)));
        if (!ch) return false;
        ch.Xl();
        for (const r of ch.Ec) {
            const k = r.Ta;
            if (r.id === -1 || x < k.left + tm.x || x >= k.right + tm.x || y < k.top + tm.y || y >= k.bottom + tm.y) continue;
            const id = r.id & TILE_ID, x0 = k.left + tm.x, y0 = k.top + tm.y, fr = (k.right - k.left) / tm.jc, fb = (k.bottom - k.top) / tm.ic;
            const uv = runUV(r, fr, fb), a = (x - x0) / (k.right - k.left), b = (y - y0) / (k.bottom - k.top);
            const U = (uv[0] * (1 - a) + uv[2] * a) * (1 - b) + (uv[6] * (1 - a) + uv[4] * a) * b;
            const Vv = (uv[1] * (1 - a) + uv[3] * a) * (1 - b) + (uv[7] * (1 - a) + uv[5] * a) * b;
            const fu = U - Math.floor(U), fv = Vv - Math.floor(Vv);
            out.id = id; out.u = fu; out.v = fv; out.tm = tm;
            return true;
        }
        return false;
    }
    const GT = { id: 0, u: 0, v: 0, tm: null };
    function grassMaskPixel(m, tm, id) {
        const cols = Math.max(1, Math.floor(m.w / tm.jc)), tx = (id % cols) * tm.jc, ty = Math.floor(id / cols) * tm.ic;
        const px = Math.min(m.w - 1, tx + Math.floor(GT.u * tm.jc)), py = Math.min(m.h - 1, ty + Math.floor(GT.v * tm.ic));
        return py * m.w + px;
    }
    // the ground at (x, y): { prof, w } (w 0..1: how much it looks like open ground) or null (no grass here)
    const GA = { prof: 0, w: 0 };
    function grassGroundAt(ctx, x, y) {
        for (const tm of ctx.occ) {
            if (!grassTileAt(tm, x, y, GT)) continue;
            const m = grassMask(tm.__mdzGrassImg, false);
            if (m.alpha[grassMaskPixel(m, tm, GT.id)] > 110) return null;   // sand, asphalt, water, a floor
        }
        for (const tm of ctx.ground) {
            if (!grassTileAt(tm, x, y, GT)) continue;
            const m = grassMask(tm.__mdzGrassImg, true), i = grassMaskPixel(m, tm, GT.id);
            if (m.alpha[i] < 128) continue;   // a see-through edge: the ground under it decides
            if (m.prof < 0) return null;
            GA.prof = m.prof; GA.w = m.grass[i] / 255;
            return GA;
        }
        return null;
    }
    // the tilemaps that matter around a chunk: the ground (the 'bg' layer, the top one first) and what covers it under the
    // grass's draw (sand, swamp, asphalt) or over it at floor level (water, floors) - not the ground details
    function grassContext(rt, x0, y0, x1, y1) {
        const ground = [], occ = [];
        const L = S.groundLayer, top = S.shadowBoundary;
        if (!L || !S.layoutRef) return null;
        for (const l of layersOf(S.layoutRef)) {
            if (l.index < L.index || (top && l.index > top.index)) continue;
            const q = instancesOf(l);
            for (let j = q.length - 1; j >= 0; j--) {
                const tm = q[j];
                if (!tm || typeof tm.kr !== 'function' || !tm.visible || !(tm.jc > 0) || !tm.type || tm.type.name === GRASS_DETAIL) continue;
                if (tm.x > x1 || tm.y > y1 || tm.x + tm.width < x0 || tm.y + tm.height < y0) continue;
                const img = grassImageOf(tm.type); if (!img) continue;
                tm.__mdzGrassImg = img;
                (l === L ? ground : occ).push(tm);
            }
        }
        return { ground, occ, block: grassBlocks(x0, y0, x1, y1) };   // (round 60c: + the buildings' boxes)
    }
    // (round 60c) floors, roofs and placed structures over the ground: no grass inside their boxes (sprites; tilemap floors are
    // handled by their pixels). Not the trees, plants and bush covers that visit the Buildings layer, not invisible zones
    const GRASS_BLOCK_LAYERS = { Buildings_base: 1, Buildings_base_top: 1, Buildings: 1, Buildings_bg: 1 };
    function grassBlocks(x0, y0, x1, y1) {
        const out = [];
        if (!S.layoutRef) return out;
        for (const l of layersOf(S.layoutRef)) {
            if (!GRASS_BLOCK_LAYERS[l.name]) continue;
            for (const i of instancesOf(l)) {
                if (!i || !i.type || typeof i.kr === 'function') continue;
                const t = i.type;
                if (t.__mdzTree || t.__mdzSway || t.__mdzFolSway || SWAY_SPRITES[t.name]) continue;
                if (l.name === 'Buildings_bg' && !i.visible) continue;
                if (typeof i.la === 'function') i.la();
                const b = i.ka; if (!b) continue;
                const w = b.right - b.left, h = b.bottom - b.top;
                if (!(w >= 14 && h >= 14 && w <= 2400 && h <= 2400)) continue;
                if (b.right < x0 || b.left > x1 || b.bottom < y0 || b.top > y1) continue;
                out.push([b.left + 2, b.top + 2, b.right - 2, b.bottom - 2, i.uid | 0]);
            }
        }
        return out;
    }
    const grassBlocked = (block, x, y) => { for (const b of block) if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return true; return false; };
    // a signature of the ground under a chunk (to see it changed): the tilemaps and a tile id per cell
    function grassSig(ctx, cx, cy) {
        if (!ctx) return 0;
        let h = ctx.ground.length * 31 + ctx.occ.length * 7;
        // (round 60c) the buildings too. (12-23, "grass flickers ... specially on mobile") in any ORDER: the game moves every big obstacle
        // (family t1051 - the round 79 road lamps / signs / traffic lights, pillars) between Buildings_bg and Buildings as the survivor
        // walks past it (Big_Obstacles_transparenting), which reordered this list - the hash changed, the chunk was thrown away, left
        // out a frame and faded back in from nothing: the grass blinked by every pole. Each box is hashed alone and the hashes added
        let bs = 0;
        for (const b of ctx.block || []) { let k = Math.imul((b[4] | 0) ^ 0x2545F491, 0x9E3779B1) ^ Math.imul(Math.round(b[0]) | 0, 0x85EBCA77) ^ Math.imul(Math.round(b[1]) | 0, 0xC2B2AE3D) ^ Math.imul(Math.round(b[2] - b[0]) | 0, 0x27D4EB2F);
            k ^= k >>> 15; k = Math.imul(k, 0x2C1B3C6D); k ^= k >>> 12; bs = (bs + k) | 0; }
        h = (h * 31 + bs + (ctx.block || []).length) | 0;
        for (const tm of ctx.ground.concat(ctx.occ)) h = (h * 33 + (tm.uid | 0)) | 0;
        for (let iy = 0; iy < 8; iy++) for (let ix = 0; ix < 8; ix++) {
            const x = cx * GRASS_CHUNK + ix * GRASS_CELL + 30, y = cy * GRASS_CHUNK + iy * GRASS_CELL + 30;
            let v = 0;
            for (const tm of ctx.ground.concat(ctx.occ)) if (grassTileAt(tm, x, y, GT)) { v = (v * 131 + GT.id + 1) | 0; }
            h = (h * 31 + v) | 0;
        }
        return h;
    }
    // per cell, how many of each kind (before the ground's own say per spot): meadows, bare patches, tall-grass and flower patches
    function grassCounts(kind, cx, cy, D) {
        const m = 0.25 + 0.75 * gsmooth(0.25, 0.75, grassNoise(cx / 5.3, cy / 5.3, 11));
        const tp = gsmooth(0.5, 0.8, grassNoise(cx / 3.7, cy / 3.7, 23)), fl = gsmooth(0.45, 0.85, grassNoise(cx / 3.1, cy / 3.1, 37));
        const fe = gsmooth(0.55, 0.85, grassNoise(cx / 4.3, cy / 4.3, 41)), cl = gsmooth(0.4, 0.8, grassNoise(cx / 2.7, cy / 2.7, 53));
        let c;
        if (kind === 'lush') c = { carpet: 1 + 3 * m, short: 3 + 8 * m, medium: 0.8 + 4 * m, clover: 1.6 * cl * (1.2 - m) + 0.2, flower: 2.6 * m * fl * fl + 0.1,
            tall: (0.2 + 4.5 * tp) * m, vtall: 2.2 * tp * tp * m, fern: 1.8 * fe, bigfern: 0.45 * fe * fe, weed: 0.35, tflower: 0.35 * m * fl };
        else if (kind === 'dry') c = { carpet: 1 + 2.5 * m, short: 3 + 8 * m, medium: 1 + 4 * m, clover: 0, flower: 0.7 * m * fl, tall: (0.3 + 4.2 * tp) * m,
            vtall: 2 * tp * tp * m, fern: 0.2 * fe, bigfern: 0, weed: 1.4, tflower: 0.15 * fl };
        else c = { carpet: 0.4 + 1.2 * m, short: 2 + 3.5 * m, medium: 1 + 2.2 * m, clover: 0, flower: 0, tall: (0.3 + 2.2 * tp) * m, vtall: 0.9 * tp * tp * m, fern: 0, bigfern: 0,
            weed: 1.5, tflower: 0 };
        for (const k in c) c[k] *= D;
        return c;
    }
    const GRASS_ORDER = ['carpet', 'clover', 'short', 'flower', 'medium', 'weed', 'fern', 'tall', 'tflower', 'bigfern', 'vtall'];
    const GRASS_DETAIL_KINDS = { carpet: 1, clover: 1, short: 1 };   // tiny: drawn only at the nearer zooms
    const GRASS_MINW = { carpet: 0.35, clover: 0.4, short: 0.3, flower: 0.5, medium: 0.4, weed: 0.3, fern: 0.55, tall: 0.55, tflower: 0.6, bigfern: 0.65, vtall: 0.65 };
    // a chunk's quads: Int16 x 8 per vertex (corner x, y and foot x, y from the chunk's corner; u, v in atlas texels; height
    // above the foot; a phase), 4 vertices a quad, tall ones in 2 - 3 stacked quads so they bend
    function grassBuild(rt, cx, cy, D) {
        const x0 = cx * GRASS_CHUNK, y0 = cy * GRASS_CHUNK;
        const ctx = grassContext(rt, x0 - 2, y0 - 2, x0 + GRASS_CHUNK + 2, y0 + GRASS_CHUNK + 2);
        const items = [];
        if (ctx && ctx.ground.length && D > 0) {
            for (let iy = 0; iy < 8; iy++) for (let ix = 0; ix < 8; ix++) {
                const gx = x0 + ix * GRASS_CELL, gy = y0 + iy * GRASS_CELL, ccx = Math.floor(gx / GRASS_CELL), ccy = Math.floor(gy / GRASS_CELL);
                const R = grassRng(grassHash(ccx, ccy, 1009));
                // the cell's ground look: from a few spots
                let prof = -1;
                for (const [ax, ay] of [[30, 30], [10, 10], [50, 50], [10, 50], [50, 10]]) { const g = grassGroundAt(ctx, gx + ax, gy + ay); if (g) { prof = g.prof; break; } }
                if (prof < 0) continue;
                const p = GR.profList[prof], cnt = grassCounts(p.pal.kind, ccx, ccy, D);
                // a few clump centres per cell: most things grow around them
                const cents = [[gx + R() * 60, gy + R() * 60], [gx + R() * 60, gy + R() * 60], [gx + R() * 60, gy + R() * 60]];
                for (const name of GRASS_ORDER) {
                    const e = cnt[name] || 0; if (e <= 0) continue;
                    const n = Math.floor(e) + (R() < e - Math.floor(e) ? 1 : 0), slots = p.slots[name];
                    for (let k = 0; k < n; k++) {
                        let x, y;
                        if (R() < 0.6) { const c = cents[Math.floor(R() * 3)]; x = c[0] + (R() + R() - 1) * 16; y = c[1] + (R() + R() - 1) * 12; }
                        else { x = gx + R() * 60; y = gy + R() * 60; }
                        x = Math.round(x); y = Math.round(y);
                        const vi = Math.floor(R() * slots.length), flip = R() < 0.5, ph = Math.floor(R() * 255), roll = R();
                        if (ctx.block.length && grassBlocked(ctx.block, x, y)) continue;   // (round 60c) not inside a building / structure
                        const g = grassGroundAt(ctx, x, y);
                        if (!g || g.w < GRASS_MINW[name] || roll > g.w) continue;
                        const sl = (GR.profList[g.prof].slots[name] || slots)[vi];
                        items.push(x, y, sl.sx, sl.sy, sl.sh, flip ? 1 : 0, ph, GRASS_DETAIL_KINDS[name] ? 0 : 1);
                    }
                }
            }
        }
        // back to front (the foot's y)
        // the tiny kinds first (their own range), then the rest - each back to front
        const n = items.length / 8, order = new Array(n);
        for (let i = 0; i < n; i++) order[i] = i;
        order.sort((a, b) => items[a * 8 + 7] - items[b * 8 + 7] || items[a * 8 + 1] - items[b * 8 + 1] || items[a * 8] - items[b * 8]);
        const V = [];
        let quads = 0, detail = 0;
        for (const i of order) {
            if (quads >= GRASS_MAX_QUADS - 3) break;
            if (!items[i * 8 + 7]) detail = quads + (items[i * 8 + 4] > 40 ? 3 : items[i * 8 + 4] > 24 ? 2 : 1);
            const o = i * 8, bx = items[o] - x0, by = items[o + 1] - y0, sx = items[o + 2], sy = items[o + 3], sh = items[o + 4], fl = items[o + 5], ph = items[o + 6];
            const H = sh - 4, segs = sh > 40 ? 3 : sh > 24 ? 2 : 1;   // the foot is 4 texels above the slot's bottom
            const uL = fl ? sx + GRASS_SLOT : sx, uR = fl ? sx : sx + GRASS_SLOT;
            for (let s = 0; s < segs; s++) {
                const vt = sy + Math.round(sh * s / segs), vb = sy + Math.round(sh * (s + 1) / segs), pw = Math.min(63, H) * 64 + (ph & 63);   // (round 60b) the height for the front pass
                const yt = by - (sy + sh - 4 - vt), yb = by - (sy + sh - 4 - vb), ht = Math.max(0, by - yt), hb = Math.max(0, by - yb);
                V.push(bx - 16, yt, bx, by, uL, vt, ht, pw,  bx + 16, yt, bx, by, uR, vt, ht, pw,  bx + 16, yb, bx, by, uR, vb, hb, pw,  bx - 16, yb, bx, by, uL, vb, hb, pw);
                quads++;
            }
        }
        return { data: new Int16Array(V), quads, detail, sig: grassSig(ctx, cx, cy), things: n, block: ctx ? ctx.block : [] };
    }
    // ---- GL (raw WebGL next to the engine's renderer: its program, buffers and texture unit 0 are put back after)
    const GRASS_VS = [
        'attribute vec4 aPos;', 'attribute vec4 aTex;',
        'uniform mat4 uP;', 'uniform mat4 uMV;', 'uniform vec2 uOrigin;', 'uniform vec4 uWind;', 'uniform vec4 uPush[16];', 'uniform float uPushN;',
        'uniform vec4 uMode;', 'uniform vec4 uEnt[12];', 'uniform float uEntN;', 'uniform vec2 uCam;', 'varying vec2 vW;',   // (round 60c) vW: from the view's centre   // (round 60b) mode, shadow dx dy; the people for the front pass
        'varying vec2 vUV;',
        'void main() {',
        '  vec2 foot = uOrigin + aPos.zw; vec2 p = uOrigin + aPos.xy; float h = aTex.z;',
        '  float qh = floor(aTex.w / 64.0), ph = aTex.w - qh * 64.0;',
        '  vUV = aTex.xy / ' + GRASS_ATLAS.toFixed(1) + ';',
        '  vW = p - uCam;',
        '  if (uMode.x > 0.5 && uMode.x < 1.5) {',   // a shadow: each corner along the light by its height above the foot
        '    float up = foot.y - p.y;',
        '    gl_Position = uP * uMV * vec4(p.x + uMode.y * up, foot.y + uMode.z * up, 0.0, 1.0);',
        '    return;',
        '  }',
        '  if (uMode.x > 1.5) {',   // the front pass: only what stands just in front of someone and reaches above their feet
        '    bool keep = false;',
        '    for (int i = 0; i < 12; i++) {',
        '      if (float(i) >= uEntN) break;',
        '      vec4 e = uEnt[i]; float dy = foot.y - e.y;',
        '      if (dy > 0.0 && dy < qh - 1.0 && abs(foot.x - e.x) < e.z) keep = true;',
        '    }',
        '    if (!keep) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
        '  }',
        '  if (h > 0.5) {',
        // (12-23, "grass flickers ... specially on mobile") the wind's phases come wrapped to 0..2 pi (uWind x / z / w, worked out on the
        // CPU) and the place's phase is wrapped here: the clock only grows, and phone GPUs' sin() of a large argument jumps - the blades
        // jittered more the longer the game ran (the same waves as before, sin being periodic)
        '    float wave = sin(uWind.x + mod(foot.x * 0.013 + foot.y * 0.005, 6.2831853)) * 0.55 + sin(uWind.z + mod(foot.x * 0.029 - foot.y * 0.011, 6.2831853) + ph * 0.16) * 0.2;',
        '    float gust = 0.5 + 0.5 * sin(uWind.w + mod(foot.x * 0.0019 - foot.y * 0.0011, 6.2831853));',
        '    float off = (0.3 + wave) * (0.45 + 0.55 * gust) * uWind.y * pow(min(h / 24.0, 1.8), 1.3);',
        '    float press = 0.0;',
        '    for (int i = 0; i < 16; i++) {',
        '      if (float(i) >= uPushN) break;',
        '      vec4 q = uPush[i];',
        '      if (q.z > 0.0) {',
        '        vec2 d = foot - q.xy; d.y *= 1.5;',
        '        float f = clamp(1.0 - length(d) / q.z, 0.0, 1.0) * q.w;',
        '        off += (d.x >= 0.0 ? 1.0 : -1.0) * f * min(h, 16.0) * 0.5;',
        '        press = max(press, f);',
        '      }',
        '    }',
        '    p.x += off;',
        '    p.y += (foot.y - p.y) * press * 0.55;',
        '    vW = p - uCam;',
        '  }',
        '  gl_Position = uP * uMV * vec4(p, 0.0, 1.0);',
        '}'].join('\n');
    // (12-23, the players: "grass flickers in the shader mod, specially on mobile device") vUV in highp where the phone has it: at mediump
    // (fp16 on phones - desktops ignore it) a texel coordinate of the 1024 atlas past 512 only resolves to half a texel, and with the
    // point sampling the blades flickered between neighbouring texels / slots as the camera or the breeze moved them
    const GRASS_FS = ['precision mediump float;', 'uniform sampler2D uTex;', 'uniform float uAlpha;',
        // (round 60c) the front pass only inside the people's body boxes (from the view's centre, so mediump is near enough)
        '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'varying highp vec2 vW; varying highp vec2 vUV; uniform highp vec4 uRect[6];', '#else', 'varying vec2 vW; varying vec2 vUV; uniform vec4 uRect[6];', '#endif', 'uniform float uRectN;',
        // (round 60b) uFMode: x 0 the grass, 1 a shadow silhouette (alpha x y, as the 'sil' program writes it), 2 the front pass with
        // the line of sight's darkness (z = 1 when it is on this frame; the same maths as the 'visobj' program, round 58c)
        'uniform vec4 uFMode;', 'uniform sampler2D samplerVis;', 'uniform vec4 uVisA;', 'uniform vec4 uVisB;', 'uniform vec4 uVisC;', 'uniform vec4 uVisD;', 'uniform vec2 uScr;', 'uniform vec4 uVisL0, uVisL1, uVisL2, uVisL3;',
        'void main() {',
        '  vec4 c = texture2D(uTex, vUV);',
        '  if (uFMode.x > 0.5 && uFMode.x < 1.5) { float a = c.a * uFMode.y; gl_FragColor = vec4(a, a, a, a); return; }',
        '  if (uFMode.x > 1.5) {',
        '    bool inb = false;',
        '    for (int i = 0; i < 6; i++) { if (float(i) >= uRectN) break; vec4 r = uRect[i]; if (vW.x >= r.x && vW.x <= r.z && vW.y >= r.y && vW.y <= r.w) inb = true; }',
        '    if (!inb) discard;',
        '  }',
        '  c *= uAlpha;',
        '  if (uFMode.x > 1.5 && uFMode.z > 0.5) {',
        '    vec2 sv = gl_FragCoord.xy * uScr; vec2 px = uVisA.yz;',
        '    float m = texture2D(samplerVis, sv).r;',
        '    m = max(m, texture2D(samplerVis, sv + vec2(px.x, 0.0)).r); m = max(m, texture2D(samplerVis, sv - vec2(px.x, 0.0)).r);',
        '    m = max(m, texture2D(samplerVis, sv + vec2(0.0, px.y)).r); m = max(m, texture2D(samplerVis, sv - vec2(0.0, px.y)).r);',
        '    vec2 delta = (vec2(sv.x, 1.0 - sv.y) - uVisB.xy) * uVisB.zw;',
        '    float r = smoothstep(uVisC.a, 1.0, length(delta));',
        '    float ang = dot(normalize(delta + vec2(0.000001)), uVisD.xy);',
        '    float cone = (1.0 - smoothstep(uVisD.z - 0.06, uVisD.z, ang)) * uVisD.w;',
        '    vec2 wuv = vec2(sv.x, 1.0 - sv.y); float lit = 0.0;',
        '    lit = max(lit, uVisL0.w * (1.0 - smoothstep(0.45, 1.0, length((wuv - uVisL0.xy) * uVisB.zw) * uVisL0.z)));',
        '    lit = max(lit, uVisL1.w * (1.0 - smoothstep(0.45, 1.0, length((wuv - uVisL1.xy) * uVisB.zw) * uVisL1.z)));',
        '    lit = max(lit, uVisL2.w * (1.0 - smoothstep(0.45, 1.0, length((wuv - uVisL2.xy) * uVisB.zw) * uVisL2.z)));',
        '    lit = max(lit, uVisL3.w * (1.0 - smoothstep(0.45, 1.0, length((wuv - uVisL3.xy) * uVisB.zw) * uVisL3.z)));',
        '    r *= 1.0 - lit; cone *= 1.0 - lit;',
        '    float a = max(max(clamp(m, 0.0, 1.0), r), cone) * uVisA.x;',
        '    c.rgb = c.rgb * (1.0 - a) + uVisC.rgb * a * c.a;',
        '  }',
        '  gl_FragColor = c;',
        '}'].join('\n');
    function grassGL(gl) {
        if (GR.gl && GR.gl.ctx === gl && !gl.isContextLost()) return GR.gl;
        const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('grass shader: ' + gl.getShaderInfoLog(o)); return o; };
        const prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, GRASS_VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, GRASS_FS));
        gl.bindAttribLocation(prog, 0, 'aPos'); gl.bindAttribLocation(prog, 1, 'aTex');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('grass program: ' + gl.getProgramInfoLog(prog));
        const loc = {};
        for (const n of ['uP', 'uMV', 'uOrigin', 'uWind', 'uPush', 'uPushN', 'uTex', 'uAlpha', 'uMode', 'uEnt', 'uEntN', 'uFMode', 'samplerVis', 'uVisA', 'uVisB', 'uVisC', 'uVisD', 'uScr', 'uCam', 'uRect', 'uRectN', 'uVisL0', 'uVisL1', 'uVisL2', 'uVisL3']) loc[n] = gl.getUniformLocation(prog, n);
        // one index buffer for every chunk: quads of 4 vertices
        const idx = new Uint16Array(GRASS_MAX_QUADS * 6);
        for (let q = 0, v = 0; q < GRASS_MAX_QUADS; q++, v += 4) idx.set([v, v + 1, v + 2, v, v + 2, v + 3], q * 6);
        const prevE = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
        const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, prevE);
        GR.chunks.clear(); GR.atlasDirty = true;
        GR.gl = { ctx: gl, prog, loc, ibo, tex: null, push: new Float32Array(64), ent: new Float32Array(48), rect: new Float32Array(24) };
        return GR.gl;
    }
    function grassUploadAtlas(gl, G) {
        if (!G.tex) G.tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, G.tex);
        const pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRASS_ATLAS, GRASS_ATLAS, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(GR.pix.buffer));
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);   // (round 60b) point-sampled, no mipmaps: crisp pixels like the game's sprites
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.activeTexture(gl.TEXTURE0);
        GR.atlasDirty = false; GR.atlasVer++;
    }
    function grassFreeChunk(gl, ch) { if (ch && ch.vbo) { try { gl.deleteBuffer(ch.vbo); } catch (e) {} ch.vbo = null; } }
    function grassReset(gl) {
        for (const ch of GR.chunks.values()) grassFreeChunk(gl, ch);
        GR.chunks.clear();
    }
    // who presses the grass down: everyone standing in view (their feet) and the trail behind the survivor and cars
    function grassPushers(rt, view, now) {
        const P = GR.gl.push; P.fill(0);
        const cxv = (view.Ca + view.Ha) / 2, cyv = (view.Da + view.Ga) / 2;
        let ents = [];
        try { ents = gatherEntities(rt, view); } catch (e) {}
        const live = [];
        for (const e of ents) { if (!e.i) continue; const f = footOf(e.i); live.push([f[0], f[1] - 2, e.veh ? 30 : 13, 1, Math.hypot(f[0] - cxv, f[1] - cyv), e.me, e.veh, e.i]); }
        live.sort((a, b) => a[4] - b[4]);
        // (round 60b) the people standing in view: the front pass draws the grass just below their feet again, over them
        const E = GR.gl.ent; E.fill(0); let ne = 0;
        // (round 60c) at most 6, nobody indoors; each with the box of its body (the pass is clipped to it)
        const Rr = GR.gl.rect; Rr.fill(0);
        for (const l of live) {
            if (l[6] || ne >= 6) continue;
            const fx = l[0], fy = l[1] + 2, ch = GR.chunks.get(Math.floor(fx / GRASS_CHUNK) + ',' + Math.floor(fy / GRASS_CHUNK));
            if (ch && ch.block && ch.block.length && grassBlocked(ch.block, fx, fy)) continue;
            let r = [fx - 11, fy - 34, fx + 11, fy + 3];
            const i = l[7]; if (i && typeof i.la === 'function') { i.la(); const b = i.ka; if (b && b.bottom - b.top >= 8 && b.right - b.left >= 8) r = [b.left - 1, b.top - 1, b.right + 1, fy + 3]; }
            E.set([fx, fy, 22, 0], ne * 4);
            Rr.set([r[0] - cxv, r[1] - cyv, r[2] - cxv, r[3] - cyv], ne * 4);
            ne++;
        }
        GR.entN = ne;
        // the trail: a spot every 10 px behind the survivor (and cars in view), the grass standing up again over 3 s
        for (const l of live.slice(0, 6)) {
            if (!l[5] && !l[6]) continue;
            const key = l[5] ? 'me' : 'car', last = GR.trailAt && GR.trailAt[key];
            if (!last || Math.hypot(l[0] - last[0], l[1] - last[1]) > 10) { (GR.trailAt = GR.trailAt || {})[key] = [l[0], l[1]]; GR.trail.push([l[0], l[1], l[2] * 0.85, now]); }
        }
        GR.trail = GR.trail.filter(t => now - t[3] < 3000).slice(-24);
        let n = 0;
        for (const l of live) { if (n >= 9) break; P.set([l[0], l[1], l[2], l[3]], n * 4); n++; }
        for (let i = GR.trail.length - 1; i >= 0 && n < 16; i--) {
            const t = GR.trail[i], k = 1 - (now - t[3]) / 3000;
            if (live.some(l => Math.hypot(l[0] - t[0], l[1] - t[1]) < 6)) continue;
            P.set([t[0], t[1], t[2], 0.85 * k * k], n * 4); n++;
        }
        return n;
    }
    function grassPass(layer, glw) {
        if (S.grassDone || !S.wetBoundary || !S.groundLayer || layer.index <= S.wetBoundary.index) return;
        S.grassDone = true;
        const lvl = Math.max(0, Math.min(3, Math.round(+cfg.grass || 0)));
        const rt = runtime(); glw = glw || glwOf(rt);
        if (!rt || !glw || !S.inMapDraw) return;
        if (GR.error || bunkerNow(rt, performance.now())) return;   // (round 73) no grass over a bunker's rooms
        const gl = glw.T, tp0 = performance.now();
        try {
            if (!lvl) { if (GR.level > 0 && GR.gl) grassReset(gl); GR.level = 0; GR.drawn = GR.quads = 0; return; }
            const G = grassGL(gl);
            if (lvl !== GR.level) { grassReset(gl); GR.level = lvl; }
            const view = S.groundLayer, now = performance.now();
            if (!(view.Ha > view.Ca)) return;
            if (!GR.pix) GR.pix = new Uint8ClampedArray(GRASS_ATLAS * GRASS_ATLAS * 4);
            // the chunks in view (and one around it, built ahead)
            const pad = 70, c0 = Math.floor((view.Ca - pad) / GRASS_CHUNK), c1 = Math.floor((view.Ha + pad) / GRASS_CHUNK);
            const r0 = Math.floor((view.Da - pad) / GRASS_CHUNK), r1 = Math.floor((view.Ga + pad) / GRASS_CHUNK);
            const vcx = (view.Ca + view.Ha) / 2, vcy = (view.Da + view.Ga) / 2, want = [];
            for (let cy = r0 - 1; cy <= r1 + 1; cy++) for (let cx = c0 - 1; cx <= c1 + 1; cx++) {
                const key = cx + ',' + cy, ch = GR.chunks.get(key), inView = cx >= c0 && cx <= c1 && cy >= r0 && cy <= r1;
                if (ch) { ch.used = now; continue; }
                want.push([cx, cy, Math.hypot((cx + 0.5) * GRASS_CHUNK - vcx, (cy + 0.5) * GRASS_CHUNK - vcy) - (inView ? 1e5 : 0)]);
            }
            want.sort((a, b) => a[2] - b[2]);
            // build: nearest first, about 4 ms a frame (at least one)
            const tb = performance.now(), D = GRASS_LEVEL[lvl];
            for (const [cx, cy] of want) {
                if (performance.now() - tb > 4 && GR.builtThisFrame) break;
                const t0 = performance.now(), b = grassBuild(rt, cx, cy, D);
                GR.chunkMs = GR.chunkMs ? GR.chunkMs * 0.8 + (performance.now() - t0) * 0.2 : performance.now() - t0;
                const ch = { cx, cy, n: b.quads, nd: b.detail, block: b.block, sig: b.sig, vbo: null, used: now, born: now, checked: now, things: b.things };
                if (b.quads) { ch.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo); gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STATIC_DRAW); }
                GR.chunks.set(cx + ',' + cy, ch); GR.built++; GR.builtThisFrame = true;
            }
            GR.builtThisFrame = false;
            // the ground changed under a chunk (a region built, a garden dug): rebuilt - two chunks checked a frame
            const vis = [];
            for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) { const ch = GR.chunks.get(cx + ',' + cy); if (ch) vis.push(ch); }
            // (12-23, "grass flickers ... specially on mobile") a changed chunk is built again IN PLACE, at once, its old quads drawn up to
            // that moment: it used to be thrown away - missing for a frame, then faded in from nothing over 0.3 s (a blink). One a frame
            let redone = false;
            for (let k = 0; k < 2 && vis.length; k++) {
                const ch = vis[(GR.checkI++) % vis.length];
                if (now - ch.checked < 1500) continue;
                ch.checked = now;
                const x0 = ch.cx * GRASS_CHUNK, y0 = ch.cy * GRASS_CHUNK;
                if (grassSig(grassContext(rt, x0 - 2, y0 - 2, x0 + GRASS_CHUNK + 2, y0 + GRASS_CHUNK + 2), ch.cx, ch.cy) !== ch.sig) {
                    if (redone) { ch.checked = 0; continue; }   // (the next frame)
                    redone = true;
                    const b = grassBuild(rt, ch.cx, ch.cy, D);
                    grassFreeChunk(gl, ch);
                    ch.n = b.quads; ch.nd = b.detail; ch.block = b.block; ch.sig = b.sig; ch.things = b.things;
                    if (b.quads) { ch.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo); gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STATIC_DRAW); }
                    GR.rebuilt++; GR.built++;   // (GR.built: the still shadows redraw with the new grass)
                }
            }
            // the least recently used past the cap freed
            const cap = Math.max(60, (c1 - c0 + 3) * (r1 - r0 + 3) + 24);
            if (GR.chunks.size > cap) {
                const old = [...GR.chunks.values()].sort((a, b) => a.used - b.used);
                for (let i = 0; i < GR.chunks.size - cap && i < old.length; i++) { if (old[i].used === now) break; grassFreeChunk(gl, old[i]); GR.chunks.delete(old[i].cx + ',' + old[i].cy); GR.freed++; }
            }
            if (GR.atlasDirty && GR.profList.length) grassUploadAtlas(gl, G);
            if (!G.tex || !vis.some(c => c.n)) { GR.drawn = 0; GR.quads = 0; return; }
            // draw: the engine's batch flushed, its view transform worked out, then our program
            glw.hf(); glw.ay(); glw.hf();
            const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
            glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((view.Ca + view.Ha) / -2, (view.Da + view.Ga) / -2);
            const prevA = gl.getParameter(gl.ARRAY_BUFFER_BINDING), prevE = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
            gl.useProgram(G.prog);
            gl.uniformMatrix4fv(G.loc.uP, false, glw.gp); gl.uniformMatrix4fv(G.loc.uMV, false, glw.Rd);
            // the wind: the shader's own (with it on); a light breeze otherwise (unless the wind is set to 0)
            const breeze = +cfg.wind > 0 ? 0.6 : 0, wind = Math.max(S.windNow || 0, breeze) * 1.8;
            const ws = (S.windT || now / 1000) * 1.4, TAU = 6.283185307179586, wp = [(ws * 1.9) % TAU, wind, (ws * 3.3) % TAU, (ws * 0.37) % TAU];   // (12-23) the phases wrapped (see GRASS_VS)
            gl.uniform4f(G.loc.uWind, wp[0], wp[1], wp[2], wp[3]);
            if (+cfg.trample === 0) G.push.fill(0);
            GR.entN = 0;
            const np = +cfg.trample === 0 ? (grassPushers(rt, view, now), 0) : grassPushers(rt, view, now);   // (round 60b: the people for the front pass either way)
            gl.uniform4fv(G.loc.uPush, G.push); gl.uniform1f(G.loc.uPushN, np); GR.pushN = np;
            gl.uniform4f(G.loc.uMode, 0, 0, 0, 0); gl.uniform4f(G.loc.uFMode, 0, 0, 0, 0); gl.uniform1f(G.loc.uEntN, 0);
            GR.windU = wp; GR.np = np; GR.vis = vis; GR.view = view;   // (round 60b) for the front pass and the shadows
            gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, G.tex); gl.uniform1i(G.loc.uTex, 5); gl.activeTexture(gl.TEXTURE0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ibo);
            gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
            let drawn = 0, quads = 0;
            const nearZoom = sc > 0.36;
            vis.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
            for (const ch of vis) {
                if (!ch.n || !ch.vbo) continue;
                gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
                gl.vertexAttribPointer(0, 4, gl.SHORT, false, 16, 0);
                gl.vertexAttribPointer(1, 4, gl.SHORT, false, 16, 8);
                gl.uniform2f(G.loc.uOrigin, ch.cx * GRASS_CHUNK, ch.cy * GRASS_CHUNK);
                gl.uniform1f(G.loc.uAlpha, Math.min(1, (now - ch.born) / 300));
                const first = nearZoom ? 0 : (ch.nd || 0);
                if (ch.n > first) gl.drawElements(gl.TRIANGLES, (ch.n - first) * 6, gl.UNSIGNED_SHORT, first * 12);
                drawn++; quads += ch.n - first;
            }
            // the engine's state back
            gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
            gl.bindBuffer(gl.ARRAY_BUFFER, prevA); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, prevE);
            gl.useProgram(glw.gj && glw.gj.Gm ? glw.gj.Gm : null);
            GR.drawn = drawn; GR.quads = quads; GR.lastFrame = S.frameNo; GR.nearZoom = nearZoom;
            GR.passMs = (GR.passMs || 0) * 0.9 + (performance.now() - tp0) * 0.1;
            if (drawn && rt) rt.X = true;   // the breeze moves it: keep drawing
        } catch (e) {
            GR.error = String(e && e.message || e);
            try { gl.useProgram(glw.gj && glw.gj.Gm ? glw.gj.Gm : null); gl.activeTexture(gl.TEXTURE0); } catch (x) {}
            console.warn('[MDZ Lighting] grass off:', GR.error);
        }
    }
    // (round 60b) the chunks drawn with our program: the engine's batch flushed, its state put back after
    function grassDraw(glw, G, view, mode, set, near) {
        const gl = glw.T;
        glw.hf();
        const prevA = gl.getParameter(gl.ARRAY_BUFFER_BINDING), prevE = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
        gl.useProgram(G.prog);
        gl.uniformMatrix4fv(G.loc.uP, false, glw.gp); gl.uniformMatrix4fv(G.loc.uMV, false, glw.Rd);
        set(gl);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, G.tex); gl.uniform1i(G.loc.uTex, 5); gl.activeTexture(gl.TEXTURE0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ibo);
        gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
        let quads = 0;
        const now = performance.now();
        for (const ch of GR.vis || []) {
            if (!ch.n || !ch.vbo || (near && !near(ch))) continue;
            const first = mode === 1 ? (ch.nd || 0) : 0;   // shadows: not the tiny kinds
            if (ch.n <= first) continue;
            gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
            gl.vertexAttribPointer(0, 4, gl.SHORT, false, 16, 0);
            gl.vertexAttribPointer(1, 4, gl.SHORT, false, 16, 8);
            gl.uniform2f(G.loc.uOrigin, ch.cx * GRASS_CHUNK, ch.cy * GRASS_CHUNK);
            gl.uniform1f(G.loc.uAlpha, Math.min(1, (now - ch.born) / 300));
            gl.drawElements(gl.TRIANGLES, (ch.n - first) * 6, gl.UNSIGNED_SHORT, first * 12);
            quads += ch.n - first;
        }
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
        gl.bindBuffer(gl.ARRAY_BUFFER, prevA); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, prevE);
        gl.useProgram(glw.gj && glw.gj.Gm ? glw.gj.Gm : null);
        return quads;
    }
    // (round 60b) the grass's sun shadow: called by drawShadows into its still-casters texture (world transform, max blending set)
    function grassShadows(glw, ddx, ddy, ga) {
        if (GR.error || !GR.gl || !GR.gl.tex || GR.lastFrame !== S.frameNo || !(GR.vis && GR.vis.length) || !(ga > 0.01)) return 0;
        try {
            const G = GR.gl;
            const n = grassDraw(glw, G, GR.view, 1, gl => {
                gl.uniform4f(G.loc.uMode, 1, ddx, ddy, 0); gl.uniform4f(G.loc.uFMode, 1, ga, 0, 0);
                gl.uniform4f(G.loc.uWind, 0, 0, 0, 0); gl.uniform1f(G.loc.uPushN, 0); gl.uniform1f(G.loc.uEntN, 0);
            });
            GR.shadowQuads = n;
            return n ? 1 : 0;
        } catch (e) { GR.shadowError = String(e && e.message || e); try { glw.T.useProgram(glw.gj && glw.gj.Gm ? glw.gj.Gm : null); } catch (x) {} return 0; }
    }
    // (round 60b) the front pass: before the first layer over the characters (static_cars, else Buildings)
    function grassFront(layer, glw) {
        if (S.grassFrontDone || !S.layoutRef || !S.inMapDraw) return;
        if (GR.frontRef !== S.layoutRef) { GR.frontRef = S.layoutRef; const ls = layersOf(S.layoutRef); GR.frontLayer = ls.find(l => l.name === 'static_cars') || ls.find(l => l.name === 'Buildings') || null; }
        if (!GR.frontLayer || layer.index < GR.frontLayer.index) return;
        S.grassFrontDone = true;
        GR.frontQuads = 0;
        if (GR.error || !GR.gl || !GR.gl.tex || GR.lastFrame !== S.frameNo || !GR.entN || !GR.vis) return;
        const rt = runtime(); glw = glw || glwOf(rt);
        if (!glw) return;
        try {
            const G = GR.gl, view = GR.view, E = G.ent, ne = GR.entN;
            glw.hf(); glw.ay(); glw.hf();
            const sc = typeof view.Lc === 'function' ? view.Lc() : 1, ang = typeof view.ib === 'function' ? view.ib() : 0;
            glw.ke(); glw.scale(sc, sc); glw.Kp(-ang); glw.translate((view.Ca + view.Ha) / -2, (view.Da + view.Ga) / -2);
            const visOk = V.on && V.oFrame === S.frameNo && V.ou && V.oBound;
            const near = ch => { const x0 = ch.cx * GRASS_CHUNK - 40, y0 = ch.cy * GRASS_CHUNK - 10, x1 = x0 + GRASS_CHUNK + 80, y1 = y0 + GRASS_CHUNK + 80;
                for (let i = 0; i < ne; i++) { const x = E[i * 4], y = E[i * 4 + 1]; if (x > x0 && x < x1 && y > y0 - 70 && y < y1) return true; } return false; };
            GR.frontQuads = grassDraw(glw, G, view, 2, gl => {
                gl.uniform4f(G.loc.uMode, 2, 0, 0, 0); gl.uniform4fv(G.loc.uEnt, E); gl.uniform1f(G.loc.uEntN, ne);
                gl.uniform2f(G.loc.uCam, (view.Ca + view.Ha) / 2, (view.Da + view.Ga) / 2); gl.uniform4fv(G.loc.uRect, G.rect); gl.uniform1f(G.loc.uRectN, ne);   // (round 60c)
                gl.uniform4f(G.loc.uWind, GR.windU[0], GR.windU[1], GR.windU[2] || 0, GR.windU[3] || 0); gl.uniform4fv(G.loc.uPush, G.push); gl.uniform1f(G.loc.uPushN, GR.np || 0);
                gl.uniform4f(G.loc.uFMode, 2, 0, visOk ? 1 : 0, 0);
                if (visOk) {
                    const u = V.ou;
                    gl.uniform4f(G.loc.uVisA, u[0], u[1], u[2], 0); gl.uniform4f(G.loc.uVisB, u[3], u[4], u[5], u[6]);
                    gl.uniform4f(G.loc.uVisC, 0.02, 0.025, 0.035, 0.8); gl.uniform4f(G.loc.uVisD, u[7], u[8], u[9], u[10]); visLightUniforms(gl, G.loc);
                    gl.uniform2f(G.loc.uScr, 1 / Math.max(1, glw.width | 0), 1 / Math.max(1, glw.height | 0)); gl.uniform1i(G.loc.samplerVis, 4);
                }
            }, near);
        } catch (e) {
            GR.frontError = String(e && e.message || e);
            try { glw.T.useProgram(glw.gj && glw.gj.Gm ? glw.gj.Gm : null); glw.T.activeTexture(glw.T.TEXTURE0); } catch (x) {}
        }
    }
    function grassStatus() {
        let built = 0, quads = 0;
        for (const ch of GR.chunks.values()) { if (ch.vbo) built++; quads += ch.n; }
        return { level: +cfg.grass || 0, chunks: GR.chunks.size, withGrass: built, quadsHeld: quads, drawnChunks: GR.drawn, drawnQuads: GR.quads, builtTotal: GR.built,
            rebuilt: GR.rebuilt, freed: GR.freed, chunkMs: +(GR.chunkMs || 0).toFixed(2), passMs: +(GR.passMs || 0).toFixed(3), nearZoom: !!GR.nearZoom, pushers: GR.pushN || 0,
            glError: GR.gl && GR.gl.ctx ? GR.gl.ctx.getError() : -1, profiles: GR.profList.map(p => ({ img: p.img, kind: p.pal.kind, mean: p.mean })),
            lastFrame: GR.lastFrame, error: GR.error,
            front: GR.frontQuads || 0, people: GR.entN || 0, shadowQuads: GR.shadowQuads || 0, frontError: GR.frontError || '', shadowError: GR.shadowError || '' };   // (round 60b)
    }
    // (test / preview) the atlas as an image
    function grassAtlasURL() {
        if (!GR.pix) return '';
        const cv = document.createElement('canvas'); cv.width = GRASS_ATLAS; cv.height = Math.max(128, GR.profList.length * 128);
        const cx = cv.getContext('2d'), img = cx.createImageData(GRASS_ATLAS, cv.height);
        img.data.set(GR.pix.subarray(0, GRASS_ATLAS * cv.height * 4)); cx.putImageData(img, 0, 0);
        return cv.toDataURL('image/png');
    }

    function beforeLayer(layer, glw) {
        grassFront(layer, glw);   // (round 60b) the grass in front of the characters, over them
        if (!cfg.enabled || !S.fs) { grassPass(layer, glw); visionPass(layer, glw); aimPass(layer, glw); return; }   // (round 60: + the grass)
        // (round 56) effects on the ground: blood splats, pools, settled gibs - right after the ground layers
        if (!S.fxGroundDone && S.printLayer && layer.index > S.printLayer.index) {
            S.fxGroundDone = true;
            if (!S.fxError) { const rt0 = runtime(), g0 = glw || glwOf(rt0); try { drawFxGround(rt0, g0, S.printLayer, S.fs); } catch (e) { fxFail('ground', e, g0); } }
        }
        // (round 56) effects in the air: over the trees
        if (!S.fxAirDone && S.treesLayer && layer.index > S.treesLayer.index) {
            S.fxAirDone = true;
            if (!S.fxError) { const rt0 = runtime(), g0 = glw || glwOf(rt0); try { drawFxAir(rt0, g0, S.treesLayer, S.fs); } catch (e) { fxFail('air', e, g0); } }
        }
        // ground: prints (snow and sand), snow sparkle, fallen leaves - right
        // after the ground layers, under everything standing on them
        if (!S.groundDone && S.printLayer && layer.index > S.printLayer.index) {
            S.groundDone = true;
            const rt0 = runtime(), g0 = glw || glwOf(rt0);
            if (!S.winterError && (cfg.footprints || S.prints.length)) { try { drawPrints(rt0, g0, S.printLayer, S.fs); } catch (e) { winterFail('prints', e, g0); } }
            if (S.winter > 0.01 && Q() >= 1 && !S.winterError) { try { drawSparkle(rt0, g0, S.printLayer, S.fs); } catch (e) { winterFail('sparkle', e, g0); } }
            if (!S.leafError && S.leaves.length) { try { drawLeaves(rt0, g0, S.printLayer, S.fs, false); } catch (e) { S.leafError = String(e && e.message || e); S.leaves = []; try { g0.hf(); g0.ay(); g0.ld(0); g0.wc(null); g0.Oe(1); } catch (x) {} } }
        }
        // falling leaves: over the trees
        if (!S.leafAirDone && S.treesLayer && layer.index > S.treesLayer.index) {
            S.leafAirDone = true;
            if (!S.leafError && (cfg.leaves > 0 || S.leaves.length)) {
                const rt0 = runtime(), g0 = glw || glwOf(rt0);
                try { drawLeaves(rt0, g0, S.treesLayer, S.fs, true); }
                catch (e) { S.leafError = String(e && e.message || e); S.leaves = []; try { g0.hf(); g0.ay(); g0.ld(0); g0.wc(null); g0.Oe(1); } catch (x) {} console.warn('[MDZ Lighting] leaves off:', S.leafError); }
            }
        }
        // wet ground: right above the terrain, so water, building floors and
        // items are drawn over it and puddles only land on open ground
        if (!S.wetDone && S.wetBoundary && layer.index > S.wetBoundary.index) {
            S.wetDone = true;
            if (cfg.weather && cfg.puddles > 0 && S.wet > 0.01 && !S.inB && !S.wetError && Q() >= 1) {
                const rt0 = runtime(), g0 = glw || glwOf(rt0);
                try { drawWet(rt0, g0, S.wetBoundary); }
                catch (e) {
                    S.wetError = String(e && e.message || e);
                    try { g0.ay(); g0.ld(0); g0.wc(null); } catch (x) {}
                    console.warn('[MDZ Lighting] wet ground disabled:', S.wetError);
                }
            }
        }
        grassPass(layer, glw);   // (round 60) the grass: over the wet ground, under the ground details
        if (!S.waterDone && S.waterBoundary && layer.index > S.waterBoundary.index) {
            S.waterDone = true;
            if (cfg.water > 0 && !S.waterError && Q() >= 1) {
                const rt0 = runtime(), g0 = glw || glwOf(rt0);
                try { drawWater(rt0, g0, S.waterBoundary); }
                catch (e) {
                    S.waterError = String(e && e.message || e);
                    try { g0.le(S.layoutRef.el()); g0.ay(); g0.ld(0); g0.wc(null); } catch (x) {}
                    console.warn('[MDZ Lighting] water disabled:', S.waterError);
                }
            }
        }
        // (round 57) rings in the water: right over it
        if (!S.wakesDone && S.waterBoundary && layer.index > S.waterBoundary.index) {
            S.wakesDone = true;
            if (+cfg.wakes > 0 && !S.fxError && S.fxRings.length) { const rt0 = runtime(), g0 = glw || glwOf(rt0); try { drawWakes(rt0, g0, S.waterBoundary, S.fs); } catch (e) { fx2Fail('wakes', e, g0); } }
        }
        if (!S.shadowDone && S.shadowBoundary && layer.index > S.shadowBoundary.index) {
            S.shadowDone = true;
            if (cfg.shadows > 0 && !S.shadowError) {
                const rt = runtime(); glw = glw || glwOf(rt);
                // the boundary layer is already placed for this frame: use its view
                try { drawShadows(rt, glw, S.shadowBoundary); }
                catch (e) {
                    S.shadowError = String(e && e.message || e); // shadows off, the rest carries on
                    try { blendMax(glw.T, false); } catch (x) {}
                    try { glw.le(S.layoutRef.el()); glw.ay(); glw.ld(0); glw.wc(null); } catch (x) {}
                    console.warn('[MDZ Lighting] shadows disabled:', S.shadowError);
                }
            }
            if (cfg.fog > 0 && !S.fogError) {
                const rt = runtime(); glw = glw || glwOf(rt);
                try { if (fogShares()[0] > 0 && drawFogField(rt, glw, S.shadowBoundary)) drawFogComposite(glw, fogShares()[0]); }
                catch (e) {
                    S.fogError = String(e && e.message || e);
                    try { glw.le(S.layoutRef.el()); glw.T.viewport(0, 0, glw.width | 0, glw.height | 0); glw.ay(); glw.ld(0); glw.wc(null); } catch (x) {}
                    console.warn('[MDZ Lighting] fog disabled:', S.fogError);
                }
            }
        }
        // line of sight: over the shadows and the ground fog just drawn; (round 32) the PC aim's wedge over it
        visionPass(layer, glw);
        aimPass(layer, glw);
        if (!S.gradeDone && S.boundary && layer.index > S.boundary.index) {
            S.gradeDone = true;
            const rt = runtime(); glw = glw || glwOf(rt);
            if (!rt || !glw) return;
            try {
                drawGrade(rt, glw);
                if (cfg.fog > 0 && !S.fogError && fogShares()[1] > 0) {
                    if (S.fogFrame !== S.frameNo && S.playerLayer) drawFogField(rt, glw, S.playerLayer);
                    drawFogComposite(glw, fogShares()[1]);
                }
                // (round 56) explosions' shock rings bend the graded picture
                if (!S.fxError && S.playerLayer && S.fxWaves.length && +cfg.blasts > 0) { try { drawShock(rt, glw, S.playerLayer); } catch (e) { fxFail('shock', e, glw); } }
                // (round 57) heat haze and radiation shimmer
                if (!S.hazeError && S.playerLayer && S.haze.length && Q() >= 1) { try { drawHaze(rt, glw, S.playerLayer); } catch (e) { S.hazeError = String(e && e.message || e); fx2Fail('haze', e, glw); } }
                if (!S.winterError && S.playerLayer && (S.winter > 0.01 || S.flakes.length) && (cfg.snowfall > 0 || S.flakes.length)) {
                    try { drawSnowfall(rt, glw, S.playerLayer, S.fs); } catch (e) { winterFail('snowfall', e, glw); }
                }
                if (!S.winterError && S.playerLayer && cfg.frost > 0) {
                    try { drawBreathFrost(rt, glw, S.playerLayer, S.fs); } catch (e) { winterFail('frost', e, glw); }
                }
                if (cfg.glow > 0 && !S.glowError && S.playerLayer && Q() >= 1) {
                    try { drawGlow(rt, glw, S.playerLayer, S.fs); }
                    catch (e) {
                        S.glowError = String(e && e.message || e);
                        try { glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); } catch (x) {}
                        console.warn('[MDZ Lighting] glow disabled:', S.glowError);
                    }
                }
                // (round 62, the user 12-08: "the shader ... doesnt show any fireflies anymore") round 57's menu-blur line had REPLACED
                // this call (the fireflies were stepped / drawn nowhere since mp27c4_test) - back, before the blur
                if (!S.flyError && S.playerLayer && (cfg.fireflies > 0 || S.flies.length)) {
                    try { drawFireflies(rt, glw, S.playerLayer, S.fs); }
                    catch (e) {
                        S.flyError = String(e && e.message || e); S.flies = [];
                        try { glw.ay(); glw.ld(0); glw.wc(null); glw.Oe(1); } catch (x) {}
                        console.warn('[MDZ Lighting] fireflies disabled:', S.flyError);
                    }
                }
                // (round 57) behind a menu: the game blurred (last, under the menu's own layers)
                if (MENU.open && cfg.menuBlur !== false && !S.blurError) { try { drawBlur(rt, glw); } catch (e) { S.blurError = String(e && e.message || e); fx2Fail('blur', e, glw); } }
            }
            catch (e) {
                S.error = String(e && e.message || e);
                cfg.enabled = false; // one failure turns it off rather than every frame
                try { glw.ay(); glw.ld(0); } catch (x) {}
                console.warn('[MDZ Lighting] disabled:', S.error);
            }
        }
    }

    // Frames per second in the top right corner, left of the game's clock.
    function updateFps() {
        const now = performance.now();
        S.fpsFrames = (S.fpsFrames || 0) + 1;
        if (!S.fpsAt) S.fpsAt = now;
        if (now - S.fpsAt < 500) return;
        S.fpsShown = Math.round(S.fpsFrames * 1000 / (now - S.fpsAt));
        S.fpsFrames = 0; S.fpsAt = now;
        let el = document.getElementById('mdz-fps');
        if (!cfg.showFps) { if (el) el.style.display = 'none'; return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'mdz-fps';
            el.style.cssText = 'position:fixed;z-index:100030;pointer-events:none;font:bold 12px/1 monospace;padding:3px 6px;border-radius:3px;background:rgba(0,0,0,0.55);color:#9f9;text-shadow:0 1px 0 #000;white-space:nowrap;';
            document.body.appendChild(el);
        }
        const fps = S.fpsShown;
        el.style.color = fps >= 50 ? '#9f9' : fps >= 30 ? '#fd6' : '#f77';
        el.textContent = 'FPS ' + fps + (cfg.enabled ? ' \u00b7 ' + ['LOW', 'MED', 'HIGH'][Q()] : '');
        const cv = document.getElementById('c2canvas'), rc = cv ? cv.getBoundingClientRect() : { right: innerWidth, top: 0, width: innerWidth, height: innerHeight };
        el.style.display = 'block';
        el.style.top = Math.round(rc.top + rc.height * 0.012) + 'px';
        el.style.left = Math.round(rc.right - rc.width * 0.14 - el.offsetWidth) + 'px';
    }
    // Is a menu covering the game? The pause menu, the inventory, the perk
    // and achievement screens set flags; the perks/stats window, the map and
    // the like are found as a big window on the GUI layers. Checked 4x a second.
    const MENU_FLAGS = ['helpmenu_on', 'Inventory_opened', 'perkmenu_on', 'menu_achieves_open'];
    function watchMenus(rt, layout, now) {
        if (!layout || layout.name !== 'Map') { MENU.open = false; return; }
        if (now - MENU.at < 250 && now >= MENU.at) return;
        MENU.at = now;
        const g = readGlobals(rt, now);
        let open = MENU_FLAGS.some(n => g[n] && +g[n].data > 0);
        if (!open) for (const L of layersOf(layout)) {
            if (!L.visible || (L.name !== 'GUI_elements' && L.name !== 'GUI')) continue;
            const vw = L.Ha - L.Ca, vh = L.Ga - L.Da;
            for (const i of instancesOf(L)) {
                if (!i || !i.visible || !(i.opacity > 0.5)) continue;
                if (typeof i.text === 'string') continue;   // (round 79 B5) a text box is not a menu: the MP chat overlay t1474 / t1475 (up to 800 x the view's height) blurred every session
                if (Math.abs(i.width || 0) < vw * 0.4 || Math.abs(i.height || 0) < vh * 0.35) continue;
                if (i.x < L.Ca || i.x > L.Ha || i.y < L.Da || i.y > L.Ga) continue;
                open = true; break;
            }
            if (open) break;
        }
        MENU.open = open;
    }
    // Switched off: after a few seconds the full-screen buffers (about 8 MB
    // each at 1080p) are given back; they are made again when needed.
    function freeWhenOff(glw, now) {
        if (!S.offSince) { S.offSince = now; return; }
        if (now - S.offSince < 3000) return;
        // (line of sight has its own switch: its texture stays while it is on)
        const keep = cfg.vision > 0 ? 'vis' : '';
        const keys = Object.keys(S.texs).filter(k => k !== keep);
        if (!keys.length || !glw) return;
        glw.hf();
        for (const k of keys) { try { glw.deleteTexture(S.texs[k].tex); } catch (e) {} }
        S.texs = keep && S.texs[keep] ? { [keep]: S.texs[keep] } : {};
        S.shStatic = null; S.shDyn = null; S.fogCache = null; S.sunTexFrame = -1; S.lsFrame = -1; S.fogFrame = -1;
        S.texFreed = (S.texFreed || 0) + keys.length;
    }
    function install() {
        const rt = runtime(), glw = glwOf(rt), L = layoutOf(rt);
        if (!rt || !glw || !L || !layersOf(L).length) return false;
        const miss = GLW_NEEDS.filter(n => typeof glw[n] !== 'function');
        if (miss.length || !Array.isArray(glw.tb) || !glw.T) { S.error = 'unsupported runtime (glwrap: ' + miss.join(',') + ')'; return true; }
        const layoutProto = Object.getPrototypeOf(L), layerProto = Object.getPrototypeOf(layersOf(L)[0]);
        if (typeof layoutProto.nb !== 'function' || typeof layerProto.nb !== 'function' || typeof layerProto.mq !== 'function') {
            S.error = 'unsupported runtime (layer draw not found)'; return true;
        }
        const layoutDraw = layoutProto.nb, layerDraw = layerProto.nb, layerSkip = layerProto.mq;
        layoutProto.nb = function (glw) {
            try { updateFps(); } catch (e) {}
            S.gradeDone = S.shadowDone = S.wetDone = S.waterDone = false;
            S.frameNo = (S.frameNo || 0) + 1;
            S.waterDrawn = 0; S.glowDrawn = 0;
            S.groundDone = S.leafAirDone = false; S.capDrawn = 0;
            S.fxGroundDone = S.fxAirDone = false;   // (round 56) effects
            S.grassDone = false; S.grassFrontDone = false;   // (round 60, 60b)
            S.wakesDone = false;                    // (round 57)
            S.shineDrawn = 0;
            resolveLayers(this);
            const now = performance.now(), rt = runtime();
            syncMultiplayerVision();
            try { watchMenus(rt, this, now); } catch (e) { MENU.open = false; }
            if (!cfg.enabled) { try { freeWhenOff(glw, now); } catch (e) {} } else S.offSince = 0;
            S.fs = cfg.enabled && S.boundary ? frameState(rt, now) : null;
            if (S.fs) paceQuality(now); else S.paceT = 0;
            try { managePainted(rt, glw, this); } catch (e) { PAINTED.failed = String(e && e.message || e); }
            // wind runs on its own clock; switched off with everything else
            // the wind's clock runs faster as it blows harder (a storm whips, a
            // breeze sways); its strength tops out at storm level
            const wdt = Math.min(0.1, Math.max(0, (now - (S.windLast || now)) / 1000)); S.windLast = now;
            S.windT = (S.windT || 0) + wdt * (0.75 + 0.3 * Math.min(5, S.windNow || 0));
            S.windNow = cfg.enabled && !S.windOff && cfg.wind > 0 && this.name === 'Map' ? Math.min(5.5, cfg.wind * (1 + 1.3 * S.rain)) : 0;
            if (S.windNow > 0) { if (!S.spriteHooked || !S.tilemapHooked || !S.windTypesMarked) hookWind(rt); rt.X = true; }
            // (round 57) plants pushed aside / shaken bend with the wind off too
            S.bendOn = !!(cfg.enabled && this.name === 'Map' && +cfg.trample > 0 && Q() >= 1 && ((S.pushers && S.pushers.length) || (S.fxShakes && S.fxShakes.length)));
            if (S.bendOn && (!S.spriteHooked || !S.tilemapHooked || !S.windTypesMarked)) hookWind(rt);
            S.extras = S.fs && this.name === 'Map' ? extrasFrame(S.fs) : null;
            if (S.extras && !S.spriteHooked) hookWind(rt);
            // line of sight works whether or not the rest of the look is on
            try { visionFrame(rt, this, now); } catch (e) { V.on = false; V.error = String(e && e.message || e); }
            // (round 32) the PC aim: its state, the view's zoom, the cursor
            try { aimFrame(rt, this, now); } catch (e) { AIM.on = false; AIM.error = String(e && e.message || e); }
            if (V.on && !S.spriteHooked) hookWind(rt);
            // (round 58) trees see-through over the survivor; the sprite hook also serves the bushes (lighting look on or off)
            try { foliageFrame(rt, this, now); } catch (e) { S.treeError = String(e && e.message || e); TF.fade.clear(); }
            S.inMapDraw = this.name === 'Map';
            try { return layoutDraw.apply(this, arguments); }
            finally {
                S.inMapDraw = false; try { visionLabels(rt); } catch (e) {}
                // (round 58c) the 'vis' texture off unit 4 (it is drawn into again next frame)
                if (V.oBound) { V.oBound = false; try { const gl = glw.T; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); } catch (e) {} }
            }
        };
        layerProto.nb = function (glw) { beforeLayer(this, glw); return layerDraw.apply(this, arguments); };
        layerProto.mq = function () { beforeLayer(this, null); return layerSkip.apply(this, arguments); };
        const canvas = rt.canvas || document.getElementById('c2canvas');
        // (round 79 Q34 / Q36, the user: "i exit the game and came back and unpaused the area is white"; "the mercs, UN sometimes dont show what
        // their wearing ... naked") a phone that leaves the app loses the WebGL context. C2 restores it with the SAME renderer (glw) and reloads
        // its own textures, but every texture a mod script made with glw.fd (the rig / ship / bunker art, dyed garments, helicopters, the RV,
        // swimming rings) is dead, and their caches are keyed by glw - nothing was ever made again (the rig drew garbage, garments nothing).
        // Now glw.fd remembers what each texture was made from; after a loss the bind (glw.wc) of a dead one makes it again from the same
        // image / canvas, once (REVIVE.map). window.MDZGLGen counts losses (mdz_dye.js / mdz_bell.js drop their caches on a new one). The bind
        // wrapper exists only after the first loss: no cost before. The generation moves on "lost": C2's own handler for "restored" runs first
        // and its new textures must already count as the new generation
        if (!glw.__mdzRevive) {
            const REVIVE = S.revive = { gen: 0, lost: false, info: new WeakMap(), map: new Map(), n: 0, on: false };
            const fd0 = glw.fd; glw.__mdzRevive = 1; window.MDZGLGen = 0;
            glw.fd = function () { const t = fd0.apply(this, arguments); try { if (t && typeof t === 'object') REVIVE.info.set(t, { gen: REVIVE.gen, a: Array.prototype.slice.call(arguments) }); } catch (e) {} return t; };
            const reviveOn = () => { if (REVIVE.on) return; REVIVE.on = true; const wc0 = glw.wc;
                glw.wc = function (t) {
                    if (t && !REVIVE.lost) { const i = REVIVE.info.get(t); if (i && i.gen !== REVIVE.gen) { let n = REVIVE.map.get(t);
                        if (!n) { try { n = fd0.apply(this, i.a); REVIVE.info.set(n, { gen: REVIVE.gen, a: i.a }); REVIVE.map.set(t, n); REVIVE.n++; } catch (e) { n = null; } }
                        if (n) t = n; } }
                    return wc0.call(this, t); }; };
            if (canvas) { canvas.addEventListener('webglcontextlost', () => { REVIVE.lost = true; REVIVE.gen++; REVIVE.map.clear(); window.MDZGLGen = REVIVE.gen; reviveOn(); }, false);
                canvas.addEventListener('webglcontextrestored', () => { REVIVE.lost = false; }, false); }
        }
        if (canvas) canvas.addEventListener('webglcontextlost', () => { S.progs = {}; S.texs = {}; S.contact = null; S.dot = null; S.puff = null; S.ring = null; S.leafAtlas = null; GR.gl = null; GR.chunks.clear(); PAINTED.recs.clear(); PAINTED.queued.clear(); PAINTED.queue = []; PAINTED.tiles = false; }, false);
        S.installed = true;
        try { S.tierInfo = detectTier(glw.T); applyTier(S.tierInfo, false); } catch (e) {}
        console.log('[MDZ Lighting] v' + VERSION + ' installed');
        return true;
    }
    (function wait() { if (!install()) setTimeout(wait, 250); })();

    // Settings as a short code to share. Look settings only (quality, frame
    // limit and the like stay per device); only what differs from the
    // defaults goes in, and what a code leaves out is the default.
    // SHARE_KEYS only ever grows at the end, so old codes keep working.
    const SHARE_KEYS = ['strength', 'shadows', 'fog', 'rays', 'raysMode', 'grain', 'vignette', 'light', 'wind', 'lamps', 'puddles', 'lightning',
        'water', 'fireflies', 'flySize', 'flyPixel', 'glow', 'snowfall', 'footprints', 'frost', 'snowCover', 'leaves', 'cleanShadows', 'fogMode',
        'shine', 'weather', 'tileShadows', 'ao', 'aberration', 'nvg', 'vision', 'visionRange', 'visionHide',
        'ripples', 'impacts', 'gore', 'blasts', 'flashShadows', 'reflections', 'drips', 'wakes', 'lightningShadows', 'heat', 'smoke', 'sky', 'trample', 'birds', 'screenFx', 'menuBlur', 'treeFade', 'bushFade', 'grass'];   // (round 56, 57, 58, 60: at the end)
    const CHOICES = { raysMode: ['objects', 'static'], fogMode: ['both', 'ground', 'top'] };
    function exportCode() {
        const o = {};
        SHARE_KEYS.forEach((k, i) => {
            const v = cfg[k], d = DEFAULTS[k], id = i.toString(36);
            if (v === undefined || v === d) return;
            if (typeof d === 'number') { if (isFinite(+v) && Math.round(+v * 100) !== Math.round(d * 100)) o[id] = Math.round(+v * 100) / 100; }
            else if (typeof d === 'boolean') o[id] = v ? 1 : 0;
            else if (CHOICES[k]) { const j = CHOICES[k].indexOf(v); if (j >= 0) o[id] = 's' + j; }
        });
        return 'MDZ1-' + btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function parseCode(str) {
        const m = /MDZ1-([A-Za-z0-9_-]+)/.exec(String(str || ''));
        if (!m) return null;
        let o;
        try { let b = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; o = JSON.parse(atob(b)); } catch (e) { return null; }
        if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
        const set = {};
        for (const k of SHARE_KEYS) set[k] = DEFAULTS[k];
        for (const id of Object.keys(o)) {
            const k = SHARE_KEYS[parseInt(id, 36)], v = o[id];
            if (!k) continue;   // from a newer version: skipped
            const d = DEFAULTS[k];
            if (typeof d === 'number') { const n = +v; if (isFinite(n)) set[k] = Math.max(0, Math.min(5, n)); }
            else if (typeof d === 'boolean') set[k] = !!v;
            else if (CHOICES[k] && typeof v === 'string' && v[0] === 's' && CHOICES[k][+v.slice(1)]) set[k] = CHOICES[k][+v.slice(1)];
        }
        return set;
    }
    // Panel sections, each with its own Reset
    const SECTIONS = {
        light: ['strength', 'shadows', 'cleanShadows', 'ao', 'lamps', 'glow', 'shine', 'rays', 'raysMode', 'light', 'vignette', 'grain', 'aberration', 'nvg'],
        nature: ['wind', 'water', 'fireflies', 'flySize', 'flyPixel', 'leaves', 'fog', 'fogMode', 'puddles', 'weather', 'lightning'],
        snow: ['snowfall', 'frost', 'footprints', 'snowCover'],
        effects: ['ripples', 'impacts', 'gore', 'blasts', 'flashShadows', 'reflections', 'drips', 'wakes', 'lightningShadows', 'heat', 'smoke', 'sky', 'trample', 'birds', 'screenFx', 'menuBlur']   // (round 56, 57)
    };
    // Test hooks only for the test tools (window.MDZ_LIGHTING_TESTS, or a
    // page forced on with MDZ_LIGHTING_FORCE)
    const TESTS = !!(window.MDZ_LIGHTING_TESTS || window.MDZ_LIGHTING_FORCE);
    // (round 65) MDZNet's Yamato "Judgement" (ymTick) asks for these; world px, the look's own clock
    const YM = {
        on: () => !!(cfg.enabled && S.fs && !S.fxError),
        wave(x, y, R, life, s) { if (!(+cfg.blasts > 0)) return 0; if (S.fxWaves.length >= 4) S.fxWaves.shift(); S.fxWaves.push({ x, y, age: 0, life: life || 0.5, R: R || 200, s: s === undefined ? 0.6 : s }); S.ymWaves = (S.ymWaves || 0) + 1; return 1; },
        flash(x, y, r, life, col) { S.fxFlash.push({ x, y, age: 0, life: life || 0.25, r: r || 60, col: col === undefined ? 21 : col, small: true }); S.ymFlashes = (S.ymFlashes || 0) + 1; },
        sparks(x, y, n, speed, col) { const sp = speed || 200; for (let i = 0; i < (n || 12); i++) { const a = Math.random() * 6.283, v = rnd(0.35, 1) * sp; fxPart('spark', x, y, rnd(4, 16), Math.cos(a) * v, Math.sin(a) * v * 0.75, rnd(30, 140), col === undefined ? (i % 3 === 0 ? 22 : 21) : col, 1, rnd(0.2, 0.55)); } S.ymSparks = (S.ymSparks || 0) + (n || 12); },
        mist(x, y, n) { for (let i = 0; i < (n || 6); i++) { const a = Math.random() * 6.283, v = rnd(10, 40); fxPart('puff', x + Math.cos(a) * 6, y + Math.sin(a) * 5, rnd(6, 16), Math.cos(a) * v, Math.sin(a) * v * 0.7, rnd(4, 14), 23, rnd(5, 9), rnd(0.5, 0.9)); } },
        stats: () => ({ waves: S.ymWaves || 0, flashes: S.ymFlashes || 0, sparks: S.ymSparks || 0 })
    };
    window.MDZLighting = {
        yamato: YM,   // (round 65)
        lightsNow: () => (S.lightWorld || []).map(L => ({ x: Math.round(L.x), y: Math.round(L.y), r: L.r, s: +(+L.s).toFixed(3) })),   // (round 79 last list, tests) the point lights in use this frame
        // (round 79 Q7, the user: "gloves and boots arent hidden by the line of sight shader") net/mdz_dye.js draws the gloves / boots overlay after
        // the doll's own draw: how much of a sprite the line of sight shows (0..1) - 1 where it hides nothing (its layer, the panel, off) or where this
        // sprite's own draw already took it (the dye's hook inside the lighting's: VIS_IN) - so the hooks' order does not matter
        visOf(i) { try { if (!(i && V.on && i.C && VIS_HIDE_LAYERS[i.C.name] && cfg.visionHide !== false && !V.error) || VIS_IN === i) return 1; return visAlpha(i); } catch (e) { return 1; } },
        // (round 71) mdz_swim.js: the pixel rings of a wake / a splash off a swim stroke, only while this look is on
        swim: {
            ring(x, y, r, life) { if (!(cfg.enabled && S.fs && !S.fxError) || !(+cfg.wakes > 0)) return 0; fxRing(x, y, r, life); return 1; },
            splash(x, y, ux, uy, n) { if (!(cfg.enabled && S.fs && !S.fxError) || !(+cfg.wakes > 0)) return 0; const hd = Math.atan2(uy || 0, ux || 0);
                for (let k = 0; k < (n || 3); k++) { const a = hd + (k % 2 ? 1 : -1) * rnd(0.5, 1.4), sp = rnd(25, 70); fxPart('drop', x, y, 2, Math.cos(a) * sp, Math.sin(a) * sp * 0.8, rnd(40, 110), 9, rnd(1.6, 2.6), 1.2); }
                return 1; }
        },
        // (round 33) is the PC aim drawn by this file (Video Settings "Script aim visuals (old)")? MDZNet hides the game's own then
        aimScript: () => cfg.aimScript === true,
        version: VERSION,
        get: () => { syncMultiplayerVision();return Object.assign({}, cfg); },
        multiplayerPolicy: () => {syncMultiplayerVision();return MPV.policy?Object.assign({},MPV.policy):{locked:false};},
        defaults: () => Object.assign({}, DEFAULTS),
        set(o) {
            if (!o) return this.get();
            syncMultiplayerVision();
            for (const k of Object.keys(DEFAULTS)) if (Object.prototype.hasOwnProperty.call(o, k) && !(MPV.policy&&VIS_LOCK_KEYS.includes(k))) cfg[k] = o[k];
            cfg.quality = Math.max(0, Math.min(2, parseInt(cfg.quality, 10) || 0));
            if (Object.prototype.hasOwnProperty.call(o, 'quality') || Object.prototype.hasOwnProperty.call(o, 'autoQuality')) { S.qCap = 2; S.paceSlow = 0; S.fpsAvg = 0; }
            if (Object.prototype.hasOwnProperty.call(o, 'enabled') && o.enabled) S.error = '';
            if (Object.prototype.hasOwnProperty.call(o, 'shadows')) S.shadowError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'wind')) { S.windError = ''; S.windOff = false; }
            if (Object.prototype.hasOwnProperty.call(o, 'puddles')) S.wetError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'water')) S.waterError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'fog')) S.fogError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'shine')) S.shineError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'glow')) S.glowError = '';
            if (['snowfall', 'footprints', 'frost', 'shine'].some(k => Object.prototype.hasOwnProperty.call(o, k))) S.winterError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'snowCover') || Object.prototype.hasOwnProperty.call(o, 'shine') || Object.prototype.hasOwnProperty.call(o, 'water')) { S.capError = ''; S.extrasError = ''; }
            if (Object.prototype.hasOwnProperty.call(o, 'leaves')) S.leafError = '';
            if (Object.prototype.hasOwnProperty.call(o, 'fireflies')) S.flyError = '';
            if (['impacts', 'gore', 'blasts'].some(k => Object.prototype.hasOwnProperty.call(o, k))) S.fxError = '';   // (round 56)
            if (Object.prototype.hasOwnProperty.call(o, 'grass')) GR.error = '';   // (round 60)
            if (['vision', 'visionRange', 'visionHide'].some(k => Object.prototype.hasOwnProperty.call(o, k))) { V.error = ''; V.at = 0; }
            saveCfg();
            const rt = runtime(); if (rt) rt.X = true;
            return this.get();
        },
        enable(on) { return this.set({ enabled: !!on }); },
        // the device tier: what was detected, and applying it again
        device: () => Object.assign({ tierName: S.tierInfo ? ['Low', 'Medium', 'High'][S.tierInfo.tier] : '' }, S.tierInfo || {}),
        redetect() { const gl = glwOf(runtime()); if (!gl) return null; S.tierInfo = detectTier(gl.T); applyTier(S.tierInfo, true); const rt = runtime(); if (rt) rt.X = true; return this.device(); },
        // one-tap looks: cinematic, balanced, subtle, performance
        presets: () => Object.keys(PRESETS),
        presetName: () => Object.keys(PRESETS).reverse().find(n => Object.keys(PRESETS[n]).every(k => cfg[k] === PRESETS[n][k])) || "",
        preset(name) { const p = PRESETS[name]; return p ? this.set(p) : null; },
        // a fixed hour for trying out the look; null goes back to the game clock
        previewHour(h) { cfg.hour = h === null || h === undefined || h === '' ? null : +h; const rt = runtime(); if (rt) rt.X = true; return cfg.hour; },
        // strike lightning now (preview); normally it only comes with heavy rain
        strike() { S.strikeAt = (performance.now() - S.t0) / 1000; const rt = runtime(); if (rt) rt.X = true; },
        // settings as a short code to share, and back
        exportCode,
        importCode(str) { const o = parseCode(str); if (!o) return false; this.set(o); return true; },
        sections: () => JSON.parse(JSON.stringify(SECTIONS)),
        resetSection(name) { const keys = SECTIONS[name]; if (!keys) return null; const o = {}; for (const k of keys) o[k] = DEFAULTS[k]; return this.set(o); },
        reset() { Object.assign(cfg, DEFAULTS);syncMultiplayerVision(); S.error = S.shadowError = S.wetError = S.waterError = ''; S.qCap = 2; saveCfg(); return this.get(); },
        status: () => ({ tier: S.tierInfo ? S.tierInfo.tier : null, gpu: S.tierInfo ? S.tierInfo.gpu : '', version: VERSION, installed: S.installed, active: !!(cfg.enabled && S.boundary), error: S.error, shadowError: S.shadowError,
            frames: S.frames, shadowFrames: S.shadowFrames, shadowCasters: S.shadowCount, hour: +S.hour.toFixed(2), rain: +S.rain.toFixed(2), quality: Q(), qualitySet: cfg.quality, fps: Math.round(S.fpsAvg || 0), wind: +S.windNow.toFixed(2), windHooks: [S.spriteHooked, S.tilemapHooked], windError: S.windError, lights: lightBuf.n, maskLights: S.maskCount || 0, wet: +S.wet.toFixed(2), snowing: !!S.snowing, flash: +(S.flash || 0).toFixed(2), wetError: S.wetError, water: S.waterDrawn, waterError: S.waterError, fogError: S.fogError || '', fogFrame: S.fogFrame === S.frameNo, lightShadows: S.lightShadowCount || 0, lightCut: S.lightCutCount || 0, litRedraws: S.litRedraws || 0, litReused: S.litReused || 0, lightWorld: (S.lightWorld || []).length, nightGlows: S.nightGlows || 0, visLit: V.olN || 0, visError: V.error || "", revive: S.revive ? { gen: S.revive.gen, made: S.revive.n, on: S.revive.on } : null, painted: [...PAINTED.recs.values()].filter(r => r.cleaned).length, paintedFailed: PAINTED.failed, nativeHidden: S.hiddenNative ? S.hiddenNative.size : 0, sparkleFrames: S.sparkleFrames || 0, sparkleAmt: +(S.sparkleAmt || 0).toFixed(2), winter: +(S.winter || 0).toFixed(2), temp: S.temp, cold: +(S.cold || 0).toFixed(2), flakes: S.flakesDrawn || 0, prints: S.prints.length, printsDrawn: S.printsDrawn || 0, frost: +(S.frostNow || 0).toFixed(2), breath: S.breath.length, snowCaps: S.capDrawn || 0, leaves: S.leaves.length, leavesDrawn: S.leavesDrawn || 0, leafError: S.leafError || '', extrasError: S.extrasError || '', winterError: S.winterError || '', capError: S.capError || '', glow: S.glowDrawn || 0, glowOccluders: S.glowOccluders || 0, glowError: S.glowError || '', fpsShown: S.fpsShown || 0, raysMode: cfg.raysMode, shadowReused: S.shadowReused || 0, staticRedraws: S.staticRedraws || 0, dynReused: S.dynReused || 0, fogReused: S.fogReused || 0, ao: S.aoCount || 0, ca: +(S.caAmt || 0).toFixed(5), nvg: +(S.nvgNow || 0).toFixed(2), mudPrints: S.prints.filter(q => q.s === 3).length, blood: S.blood, menuOpen: MENU.open, frameCap: frameCap(), textures: Object.keys(S.texs).length, texFreed: S.texFreed || 0, fireflies: S.flies.length, firefliesDrawn: S.flyDrawn || 0, flySpots: (S.flySpots || []).length, waterEdges: S.waterEdgeState || '', shine: S.shineDrawn || 0, shineError: S.shineError || '', flyError: S.flyError || '', ents: (S.ents || []).length, fpsCap: +cfg.fpsCap || 0, fpsCapLoadedEarly: FPS.early,
            fx: { live: S.fx.length, decals: S.fxDecals.length, waves: S.fxWaves.length, acidPuffs: S.fxAcidPuffs || 0, fangerHits: S.fxFangerHits || 0, impacts: S.fxImpacts || 0, bloods: S.fxBloods || 0, headshots: S.fxHeadshots || 0, bursts: S.fxBursts || 0, cuts: S.fxCuts || 0, cutDrawn: S.fxCutDrawn || 0, cutError: S.fxCutError || '', blasts: S.fxBlasts || 0, ground: S.fxGroundDrawn || 0, air: S.fxAirDrawn || 0, top: S.fxTopDrawn || 0, shocks: S.fxWavesDrawn || 0, torches: S.torches || 0, torchJobs: S.torchJobs || 0, error: S.fxError || "" },   // (round 56)
            foliage: { treeFade: cfg.treeFade !== false, bushFade: cfg.bushFade === true, covered: TF.covered, fading: TF.fade.size, fades: [...TF.fade.values()].map(v => +v.toFixed(2)), bushSolid: S.bushSolid || 0, visDark: S.visDarkDrawn || 0, visDarkError: S.visDarkError || '', hooked: !!S.spriteHooked, error: S.treeError || '', bushError: S.bushError || '' },   // (round 58)
            grass: grassStatus(),   // (round 60)
            fx2: { pools: S.fxPools.length, scorch: S.fxScorch.length, wall: S.fxWall.length, wallSplats: S.fxWallSplats || 0, trails: S.fxTrailDrops || 0, wounds: S.fxWounds.size, metal: S.fxImpactMetal || 0, wood: S.fxImpactWood || 0, muzzles: S.fxMuzzles || 0, heatSpots: S.fxHeat.length, haze: S.haze.length, hazeDrawn: S.hazeDrawn || 0, plumes: S.fx.filter(q => q.plume).length, rings: S.fxRings.length, wakesDrawn: S.wakesDrawn || 0, crows: S.fxCrows.length, flocks: S.fxCrowFlocks || 0, kicks: S.fxKicks || 0, drips: S.fx.filter(q => q.drip).length, dripsMade: S.fxDripsMade || 0, chars: S.fxChars || 0, shakes: S.fxShakes.length, pushers: (S.pushers || []).length, bendOn: !!S.bendOn, reflect: S.reflectN || 0, bolts: S.bolts || 0, bloodMoon: +(S.bloodMoon || 0).toFixed(2), aurora: +(S.auroraNow || 0).toFixed(2), clouds: +(S.cloudNow || 0).toFixed(2), hurt: +(S.hurtAmt || 0).toFixed(2), hurtHits: S.hurtHits || 0, zoomK: +(S.zoomK || 1).toFixed(2), zoomFx: +(S.zoomFx !== undefined ? S.zoomFx : 1).toFixed(2), power: S.fxLastPower || 0, burstPower: S.fxLastBurstP || 0, rad: +(S.radNow || 0).toFixed(2), blur: S.blurDrawn || 0, error: S.fx2Error || '', hazeError: S.hazeError || '', blurError: S.blurError || '' },   // (round 57)
            vision: V.on, visionError: V.error, visionWalls: V.n >> 2, visionDrawn: V.drawn, visionHidden: V.hid, visionLabelsHidden: V.labels })
    };
    if (TESTS) Object.assign(window.MDZLighting, {
        // (round 56) fire one effect at a world point: 'impact' | 'blood' | 'burst' (a head bursting) | 'blast' | 'acid' | 'splash'
        _fx(kind, x, y, ux, uy) { const a = Math.random() * 6.283; ux = ux === undefined ? Math.cos(a) : ux; uy = uy === undefined ? Math.sin(a) : uy;
            if (kind === 'impact') fxImpact(x, y, ux, uy); else if (kind === 'blood') fxBlood(x, y, ux, uy, 7, 2); else if (kind === 'burst') fxHeadBurst(x, y, ux, uy); else fxBlast(x, y, kind);
            const rt = runtime(); if (rt) rt.X = true; },
        // (round 56) the bodies a headshot kill cuts, and the heads found on a type's animations ({ anim: [{x, y, r} per frame] })
        _bodies() { const rt = runtime(); if (!rt) return []; fxTypes(rt); return (S.fxBodies || []).map(t => t.name); },
        _heads(name) { const rt = runtime(), t = rt && typesOf(rt).find(y => y && y.name === name), o = {}; if (t && t.qd) t.qd.forEach(a => { if (a) o[a.name] = fxHeadsOf(a); }); return o; },
        // (round 57) fire one of the new effects: 'muzzle' (x, y, angle), 'crows', 'ring', 'wound', 'hurt', 'plume' (a burning car's
        // smoke source for 6 s), 'material' (what a round at x, y would hit)
        _fx2(kind, x, y, a) { const rt = runtime(), t = S.fs ? S.fs.t : 0;
            if (kind === 'muzzle') fxMuzzle({ x, y, u: a || 0 }); else if (kind === 'crows') { S.crowsAlways = true; try { fxCrows(x, y, t); } finally { S.crowsAlways = false; } } else if (kind === 'ring') fxRing(x, y, 14, 1.4);
            else if (kind === 'wound') fx2Wound(rt, x, y); else if (kind === 'hurt') hurtFrom(rt, localPlayer(rt, performance.now()));
            else if (kind === 'plume') S.testSmokes.push({ x, y, until: t + 6 }); else if (kind === 'material') return fxMaterial(x, y);
            if (rt) rt.X = true; return true; },
        _s(k, v) { if (v !== undefined) S[k] = v; return S[k]; },
        grassAtlas() { return grassAtlasURL(); },   // (round 60) the grass art as a PNG data URL (preview / tests)   // (round 57) a state value read / set (e.g. winter for the northern lights)
        _cut(uid, noBurst) { const rt = runtime(), i = rt && rt.tj(uid); if (!i) return false; const ok = fxDecap(i, { ux: 0, uy: -1 }, !!noBurst); rt.X = true; return ok; },
        // collect the uids that got a shadow in the last frame
        _debug(on) { S.debug = !!on; S.lastDrawn = []; },
        _drawn: () => (S.lastDrawn || []).slice(),
        // force the ground wetness 0..1
        _setWet(v) { S.wet = clamp01(+v || 0); },
        // is the ground at (x, y) snow?
        _snowAt: (x, y) => snowAt(runtime(), x, y),
        _leaves: () => S.leaves.map(L => [Math.round(L.x), Math.round(L.y), L.rest < 0 ? 'fall' : 'rest', L.row, L.col]),
        _prints: () => S.prints.map(q => [Math.round(q.x), Math.round(q.y), +q.ux.toFixed(2), +q.uy.toFixed(2)]),
        _clearPrints() { S.prints = []; },
        _addPrint(x, y, ux, uy) { S.prints.push({ x, y, ux, uy, len: 6, wid: 4, t: (performance.now() - S.t0) / 1000, a: 0.9 }); },
        // the fireflies and where they could come out
        _flies: () => ({ flies: S.flies.map(f => ({ x: Math.round(f.x), y: Math.round(f.y), flee: f.flee, fade: +f.fade.toFixed(2) })), spots: (S.flySpots || []).length, kinds: S.flySpotsKinds || {}, at: (S.flySpots || []).map(p => [Math.round(p.x), Math.round(p.y), p.kind]) }),   // (round 50: kinds, places)
        _spawnFlies(x, y, n) { for (let i = 0; i < (n || 5); i++) S.flies.push({ x: x + (Math.random() - 0.5) * 50, y: y + (Math.random() - 0.5) * 50, hx: x, hy: y, vx: 0, vy: 0, dir: Math.random() * 6.28, ph: Math.random() * 6.28, per: 1.5 + Math.random() * 2, age: 0, life: 60, fade: 1, flee: false, size: 6 }); return S.flies.length; },
        // the tier a GPU name would get
        _gpuTier: n => gpuTier(n),
        // switch the still-frame reuse off (for A/B checks)
        _reuse(on) { S.noReuse = !on; },
        // (debug) what went into the last hash
        _sig(on) { SIG.dbg = on ? [] : null; return on ? null : undefined; },
        _sigVals: () => (SIG.dbg || []).slice(),
        // line of sight: the eye, range, walls, and can (x, y) be seen
        _aim: () => ({ on: AIM.on, aiming: AIM.aiming, locked: AIM.locked, gun: AIM.gun, k: AIM.k, ring: AIM.ring, half: AIM.half, R: AIM.R, eye: [AIM.ex, AIM.ey], at: [AIM.ax, AIM.ay], rays: AIM.rays.slice(), segs: AIM.segs.length, drawn: AIM.drawn, error: AIM.error, cursor: !!AIM.hidCursor, zoom: (runtime() && runtime().wa && runtime().wa.scale) || 1 }),
        _vision: () => ({ on: V.on, eye: [Math.round(V.ex), Math.round(V.ey)], R: V.R, segs: Array.from(V.segs).map(v => Math.round(v)), error: V.error, focus: V.focus, direction:[V.fx,V.fy], cone:V.fcos }),
        _visClear: (x, y) => visClear(x, y),
        _visLights: () => ({ n: V.olN || 0, v: V.ol ? Array.from(V.ol).map(x => +x.toFixed(3)) : null }),
        // (round 9) the lights of the last frame: {x, y, r, s} (lamps, fires, headlights)
        _lights: () => (S.lightWorld || []).slice(),
        _cars: () => ({ fam: (S.carFam || []).length, tracked: S.carTrack ? Array.from(S.carTrack.entries()).slice(0, 5) : null, frame: S.lightsFrame })
    });
})();
