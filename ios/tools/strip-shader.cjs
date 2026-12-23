// (round 65 b, the user 12-09: "make a 3.0.0 mp28a build that has no mdz_lightning.js, i wanna see the without shaders version ... a
// toolkit version aswell") a www without the shader: mdz_lighting.js and mdz_shader_menu.js removed, their <script> tags (and the comment
// before them) out of index.html, both out of offline.js's fileList. Everything that calls them checks they exist first: data.js's Options
// row "Video Settings" (try { window.MDZShaderMenu && ... }), MDZNet (window.MDZLighting && ...: the Yamato Judgement's overlay draws it
// all), the toolkit's light panel (window.MDZLighting). window.MDZ_CASTS stays (read by nothing then). In place.
//   node strip-shader.cjs <www>
"use strict";
const fs = require("fs"), path = require("path");
const W = path.resolve(process.argv[2] || ""), must = (c, m) => { if (!c) { console.error("strip-shader: " + m); process.exit(1); } };
must(fs.existsSync(path.join(W, "index.html")), "usage: strip-shader.cjs <www>");
let h = fs.readFileSync(path.join(W, "index.html"), "utf8");
const lines = h.split("\n"), keep = lines.filter(l => !/<script src="mdz_(lighting|shader_menu)\.js"><\/script>/.test(l) && !/<!-- Shader Graphics \(Options menu\) \+ MDZ Lighting/.test(l));
must(lines.length - keep.length === 3, "index.html: expected the 2 script tags + their comment, found " + (lines.length - keep.length) + " lines");
h = keep.join("\n"); must(!/mdz_lighting|mdz_shader_menu/.test(h), "index.html still names a shader file");
fs.writeFileSync(path.join(W, "index.html"), h);
const of = path.join(W, "offline.js"), o = JSON.parse(fs.readFileSync(of, "utf8").replace(/^﻿/, ""));
const n0 = o.fileList.length; o.fileList = o.fileList.filter(f => f !== "mdz_lighting.js" && f !== "mdz_shader_menu.js");
must(n0 - o.fileList.length === 2, "offline.js: the 2 shader files not in fileList");
// a different version stamp: a browser that had the shader build cached takes this one fresh (the service worker keys on it)
o.version = String(o.version || "") + "-noshader"; fs.writeFileSync(of, JSON.stringify(o, null, 2));
for (const f of ["mdz_lighting.js", "mdz_shader_menu.js"]) { const p = path.join(W, f); must(fs.existsSync(p), "no " + f); fs.unlinkSync(p); }
console.log("strip-shader: " + W + " - mdz_lighting.js / mdz_shader_menu.js removed (index.html, offline.js)");
