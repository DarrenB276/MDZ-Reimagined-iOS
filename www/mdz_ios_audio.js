// mdz_ios_audio.js - sound on Apple devices (round 78, 3.0.0-mp29a, 2026-12-21). Loaded FIRST in index.html (before c2runtime.js).
//   The user: "for github online play and .ipa, we need to create a custom mod for them to be able to let apple devices to accept .ogg files or audio
//   assets being used by the game. as many users report the sound on ios doesnt work at all, and bugs out which leads to no sound gameplays".
// WHY: the game's Audio plugin picks ONE format for every sound: R = !!new Audio().canPlayType('audio/ogg; codecs="vorbis"') -> name + ".ogg", else
//   ".m4a". Safari / WKWebView (iPhone, iPad, the .ipa, the browser build on a Mac) cannot decode Ogg Vorbis everywhere (newer versions may answer
//   "maybe" and then fail in decodeAudioData), and 134 of the game's sounds had no .m4a at all. Our own sounds (MDZPlaySound, swim, Bell, vault)
//   load files by name too. And iOS keeps a WebAudio context suspended until a touch, suspends it again after a call / the app in the background,
//   and mutes WebAudio with the ring / silent switch unless the audio session is "playback".
// WHAT (only on Apple WebKit - every other browser is left alone):
//   1. canPlayType answers "" for Ogg / Vorbis / Opus -> the game uses .m4a (tools/round78/build-iosaudio.cjs made an AAC .m4a for every .ogg);
//   2. nothing else is replaced (the anti-cheat watches XHR / fetch): every sound of ours goes through the game's Audio or asks canPlayType;
//   3. every AudioContext made is remembered and resumed (plus a silent buffer played) on each touch / click / key, on returning to the app and
//      after an interruption; navigator.audioSession.type = "playback" (iOS 16.4+: plays with the silent switch on, like a game should).
// Docs: docs/mod-features/engine-effects/IOS-AUDIO.md. Check: window.MDZIosAudio (on, resumes, contexts); test on any browser with ?iosaudio=1.
(function () {
    "use strict";
    var ua = navigator.userAgent || "", force = /[?&]iosaudio=1/.test(location.search);
    var iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|CriOS\/|FxiOS\/|EdgiOS\/|Edg\/|OPR\//.test(ua);
    var A = window.MDZIosAudio = { on: !!(iOS || safari || force), iOS: iOS, resumes: 0, contexts: [], err: null };
    if (!A.on) return;
    // 1. the format question
    try { var cpt = HTMLMediaElement.prototype.canPlayType;
        HTMLMediaElement.prototype.canPlayType = function (t) { if (/ogg|vorbis|opus/i.test(String(t))) return ""; return cpt.apply(this, arguments); }; } catch (e) { A.err = "cpt: " + e; }
    // 2. (no request rewriting: XMLHttpRequest.open / fetch are on the anti-cheat's list of browser functions (mdz-anticheat.js NATIVE, "d:" =
    //    suspicious for the host) - and nothing needs it: the game's Audio plugin, MDZPlaySound / swim (through it) and the Bell's engine
    //    (mdz_bell.js asks canPlayType) all follow the answer above. canPlayType and the AudioContext constructor are not on that list.)
    // 3. the contexts
    function track(C) { if (!C) return C; var T = function () { var c = new (Function.prototype.bind.apply(C, [null].concat(Array.prototype.slice.call(arguments))))(); A.contexts.push(c);
            try { c.addEventListener && c.addEventListener("statechange", function () { if (c.state !== "running" && c.state !== "closed") setTimeout(wake, 300); }); } catch (e) { } return c; };
        T.prototype = C.prototype; try { Object.setPrototypeOf(T, C); } catch (e) { } return T; }
    try { if (window.AudioContext) window.AudioContext = track(window.AudioContext); if (window.webkitAudioContext) window.webkitAudioContext = track(window.webkitAudioContext); } catch (e) { A.err = "ctx: " + e; }
    function wake() {
        try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch (e) { }
        A.contexts.forEach(function (c) { try { if (c.state === "closed") return;
            if (c.state !== "running" && c.resume) { A.resumes++; c.resume(); }
            var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); (s.start || s.noteOn).call(s, 0); } catch (e) { } }); }
    A.wake = wake;
    ["touchstart", "touchend", "mousedown", "click", "keydown", "pointerdown"].forEach(function (ev) { window.addEventListener(ev, wake, true); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { wake(); setTimeout(wake, 500); } });
    window.addEventListener("pageshow", wake); window.addEventListener("focus", wake);
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { }
})();
