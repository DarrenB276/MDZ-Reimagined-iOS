/* fr_spawner.js - MiniDayZ+ firing range item spawner (MDZ mod pack, tools/fr_range.py).
 *
 * Opens when the game sets the global fr_spawn = 1 (the range menu's "Spawn items" button) and closes when fr_on is no
 * longer 1. It spawns with the game function fr_spawn_item(id, copies, amount, condition).
 *
 * Built to keep working on later game versions: nothing here uses a runtime property letter or an object type number.
 *  - items: the game's own l_<lang>_items.xml (id + name; the XML's section comments help the categories)
 *  - icons: from data.js, the sprite type with the most frames from a gui_slot sheet (frame N = item N), else the
 *    item's ground sprite (the type Spawn_drop creates for that id)
 *  - categories: BAKED (this build's item table, used only while the English name still matches), then the XML section,
 *    the icon / sprite file names and the item name
 *  - globals: the runtime's list of {name, data} objects, found by its shape
 */
(function () {
  "use strict";
  if (window.__frSpawner) return;
  window.__frSpawner = 1;

  var BAKED = {"1":["Canned Beans","Food & drink"],"2":["Canned Tuna","Food & drink"],"3":["Tactical Bacon","Food & drink"],"4":["Rice","Food & drink"],"5":["Tomato","Food & drink"],"6":["Apple","Food & drink"],"7":["Banana","Food & drink"],"8":["Pipsi","Food & drink"],"9":["Spite","Food & drink"],"10":["Kvas","Food & drink"],"11":["5.56x45 Ammo","Ammo & mags"],"12":[".45 ACP Ammo","Ammo & mags"],"13":["7.62x54R Ammo","Ammo & mags"],"14":["7.62x39 Ammo","Ammo & mags"],"15":["5.45x39 Ammo","Ammo & mags"],"16":[".357 M Ammo","Ammo & mags"],"17":["12 Cal Ammo","Ammo & mags"],"18":["Bandage","Medical"],"19":["IV Blood Bag","Medical"],"20":["Flare","Throwables"],"21":["F1 Grenade","Throwables"],"22":["9V Battery","Tools & misc"],"23":["Campfire Kit","Tools & misc"],"24":["Matches","Tools & misc"],"25":["Whiskey","Tools & misc"],"26":["Rags","Medical"],"27":["Cranberries","Food & drink"],"28":["IV Saline Bag","Medical"],"29":["Vitamins","Medical"],"30":["Nota-Cola","Food & drink"],"31":["Zucchini","Food & drink"],"32":["Bell Pepper","Food & drink"],"33":["Orange","Food & drink"],"34":["Heatpack","Tools & misc"],"35":["Sewing Kit","Tools & misc"],"36":["Gun Cleaning Kit","Tools & misc"],"37":["Ashwood Stick","Tools & misc"],"38":["Wooden Sticks","Tools & misc"],"39":["Duct Tape","Tools & misc"],"40":["Burlap Sack","Tools & misc"],"41":["Rope","Tools & misc"],"42":["Hunting Knife","Tools & misc"],"43":["Army Knife","Tools & misc"],"44":["Butcher Knife","Tools & misc"],"45":["Morphine","Medical"],"46":["Tetracycline","Medical"],"47":["Tomato Seeds Pack","Food & drink"],"48":["Bell Pepper Seeds Pack","Food & drink"],"49":["Newspapers","Tools & misc"],"50":["Woodpiles","Tools & misc"],"51":["Crafted Arrow","Tools & misc"],"52":["Composite Arrow","Tools & misc"],"53":["Gasoline Can","Tools & misc"],"54":["Water Bottle","Food & drink"],"55":["Canteen","Food & drink"],"56":["Landmine","Throwables"],"57":["Bear Trap","Tools & misc"],"58":[".22 LR Ammo","Ammo & mags"],"59":["Car Tool Kit","Tools & misc"],"60":["Raw Meat","Food & drink"],"61":["Roasted Meat","Food & drink"],"62":["Nuka-Cola","Food & drink"],"63":["Energy Drink","Food & drink"],"68":["Zucchini Seeds Pack","Food & drink"],"69":["9x19 P Ammo","Ammo & mags"],"70":["Barbed Wire","Tools & misc"],"71":["Raw Rabbit","Food & drink"],"72":["Roasted Rabbit","Food & drink"],"73":["Cloudberries","Food & drink"],"74":["Bilberries","Food & drink"],"75":["Radio","Tools & misc"],"76":["RDS","Attachments"],"77":["PU Scope","Attachments"],"78":["PSO-1 Scope","Attachments"],"79":["ACOG Scope","Attachments"],"80":["5.45 Suppressor","Attachments"],"81":["5.56 Suppressor","Attachments"],"82":["Hacksaw","Tools & misc"],"83":["Bandolier","Attachments"],"84":["4-dial Codelock","Tools & misc"],"85":["MRE","Food & drink"],"86":["Spinning Fishing Rod","Tools & misc"],"87":["Simple Fishing Rod","Food & drink"],"88":["Protective Case","Tools & misc"],"89":["Magpul","Attachments"],"90":["Choke","Attachments"],"91":["Herring","Food & drink"],"92":["Salmon","Food & drink"],"93":["Ruffe","Food & drink"],"94":["Perch","Food & drink"],"95":["Small Grilled Fillet","Food & drink"],"96":["Large Grilled Fillet","Food & drink"],"97":["Psilocybin\ud83c\udf44","Tools & misc"],"98":["Long Range Scope","Attachments"],"99":["Claymore","Tools & misc"],"100":["9x18 M Ammo","Ammo & mags"],"101":["9x39 Ammo","Ammo & mags"],"102":["Molotov Cocktail","Throwables"],"103":["Flare Gun","Throwables"],"104":["50 BMG Ammo Can","Ammo & mags"],"105":["40mm Grenade Shot","Ammo & mags"],"106":["VOG-25 Grenade Shot","Ammo & mags"],"107":["M203 Grenade Launcher","Attachments"],"108":["GP-25 Grenade Launcher","Attachments"],"109":["IV Kit","Tools & misc"],"110":["Whetstone","Tools & misc"],"111":["AK Grip","Attachments"],"112":["Rail Grip","Attachments"],"113":["Map Notes","Tools & misc"],"114":["Elderberries","Food & drink"],"116":["Scout Handbook","Tools & misc"],"117":["Canvas","Tools & misc"],"118":["Adhesive Plaster","Tools & misc"],"119":["M18 Smoke Grenade","Throwables"],"120":["Soviet Cigarettes","Tools & misc"],"121":["Beer","Tools & misc"],"122":["Epoxy Glue","Tools & misc"],"123":["Fertilizer","Tools & misc"],"124":["Laser Sight","Attachments"],"125":["Lighter","Tools & misc"],"126":["Keycard","Tools & misc"],"127":["Makeshift Suppressor","Attachments"],"128":["AN/PVS-4 Scope","Attachments"],"129":["1PN51 Scope","Attachments"],"130":["C-MAG 5.56 Drum","Tools & misc"],"131":["7.62x39 Drum Mag","Tools & misc"],"137":["Combat Gloves","Tools & misc"],"138":[".308 Win Ammo","Ammo & mags"],"139":["Sneakers","Tools & misc"],"140":["Woodland Boots","Tools & misc"],"141":["Assault Boots","Tools & misc"],"142":["Rifle Sling","Tools & misc"],"143":["Charcoal Tablets","Tools & misc"],"144":["Blowtorch","Tools & misc"],"146":["Underbarrel Flashlight","Attachments"],"149":["7.62 Suppressor","Attachments"],"150":["Digital Codelock","Tools & misc"],"151":["FNX 45","Firearms"],"152":["Colt 1911","Firearms"],"153":["Magnum Revolver","Ammo & mags"],"154":["IZh-43","Firearms"],"155":["Remington 870","Firearms"],"156":["Mosin-Nagant","Firearms"],"157":["SKS","Firearms"],"158":["M4A1","Firearms"],"159":["AKM","Firearms"],"160":["AK-74","Firearms"],"161":["AKs-74u","Firearms"],"162":["L85A2","Firearms"],"163":["Improvised Bow","Firearms"],"164":["Hunting Crossbow","Firearms"],"165":["Amphibia S","Firearms"],"166":["Ruger 10/22 Sporter","Firearms"],"167":["M92 Repeater","Firearms"],"168":["SVD Dragunov","Firearms"],"169":["MP5K","Firearms"],"170":["Glock 17","Firearms"],"171":["Sawn-Off IZh-43","Firearms"],"172":["Mosin Obrez","Firearms"],"173":["UMP-45","Firearms"],"174":["RPK","Firearms"],"175":["FN-FAL","Firearms"],"176":["Engraved Colt","Firearms"],"177":["AUG A1","Firearms"],"178":["Saiga-12K","Firearms"],"179":["MAC-10","Firearms"],"180":["Mare's Leg","Firearms"],"181":["PM","Firearms"],"182":["PB","Firearms"],"183":["PP-19 Bizon","Firearms"],"184":["OTs-14 Groza","Firearms"],"185":["VSS Vintorez","Firearms"],"186":["SV-98","Firearms"],"187":["Madsen","Firearms"],"188":["AN-94","Firearms"],"189":["Desert Eagle","Firearms"],"190":["Silenced Remington","Firearms"],"191":["Colt M16A2","Firearms"],"192":["KRISS Vector","Firearms"],"193":["M4A1","Firearms"],"194":["AKM","Firearms"],"195":["M70 Tundra","Firearms"],"196":["Saiga-12K","Firearms"],"197":["RPK","Firearms"],"198":["M16A2","Firearms"],"199":["AUG A1","Firearms"],"200":["Pipe Wrench","Melee"],"201":["Shovel","Melee"],"202":["Hatchet","Melee"],"203":["Baseball Bat","Melee"],"204":["Fire Axe","Melee"],"205":["Crowbar","Melee"],"206":["Pickaxe","Melee"],"207":["Pitchfork","Melee"],"208":["Sledgehammer","Melee"],"209":["Crusader Sword","Melee"],"210":["Pan","Melee"],"211":["Katana","Melee"],"212":["Barbed Bat","Melee"],"213":["Chainsaw","Melee"],"214":["Generator","Melee"],"215":["Metal Sheet","Melee"],"216":["Torch","Melee"],"217":["Green Barrel","Melee"],"218":["Blue Barrel","Melee"],"230":["Milkor MGL","Firearms"],"231":["Blaze","Firearms"],"232":["FAMAS F1","Firearms"],"233":["Mini-14","Firearms"],"234":["M79","Firearms"],"235":["Obrez Blaze","Firearms"],"236":["Longhorn","Firearms"],"237":["AK-74","Firearms"],"238":["AKs-74u","Firearms"],"239":["Mini-UZI","Firearms"],"240":["AS-VAL","Firearms"],"241":["M249 SAW","Firearms"],"242":["OSV-96","Firearms"],"243":["M-40 Flamethrower","Firearms"],"244":["Romero 77 Hatchet","Firearms"],"245":["M134 Minigun","Firearms"],"246":["PKM","Firearms"],"247":["SCAR-17","Tools & misc"],"248":["SIG MCX Spear","Food & drink"],"249":["KAC SR-25","Tools & misc"],"250":["Gas Mask","Headwear"],"251":["Army Helmet","Headwear"],"252":["Moto Helmet","Headwear"],"253":["Moto Helmet","Headwear"],"254":["Warm Hat","Headwear"],"255":["Beret","Headwear"],"256":["Cap","Headwear"],"257":["Balaclava","Headwear"],"258":["Ushanka","Headwear"],"259":["Hard Hat","Headwear"],"260":["Headlamp","Headwear"],"261":["Cowboy Hat","Headwear"],"262":["Welding Mask","Headwear"],"263":["Gorka Helmet","Headwear"],"264":["Police Hat","Headwear"],"265":["NVG","Headwear"],"266":["Bandana","Headwear"],"267":["Crusader Helm","Headwear"],"268":["Pilot Helmet","Headwear"],"269":["Altyn Helmet","Headwear"],"270":["Rys-T Helmet","Headwear"],"271":["GP-5 Gas Mask","Headwear"],"272":["Clown Mask","Headwear"],"273":["Assault Helmet","Headwear"],"274":["Assault Helmet","Headwear"],"275":["Assault Helmet","Headwear"],"276":["Assault Helmet","Headwear"],"277":["NV Altyn Helmet","Headwear"],"278":["T65 Helmet","Tools & misc"],"300":["Jeans","Clothing"],"301":["Worker Pants","Clothing"],"302":["Tracksuit Pants","Clothing"],"303":["Gorka Pants","Clothing"],"304":["Orel Pants","Clothing"],"305":["Paramedic Pants","Clothing"],"306":["Hunter Pants","Clothing"],"307":["Firefighter Pants","Clothing"],"350":["T-shirt","Clothing"],"352":["Shirt","Clothing"],"353":["Raincoat","Clothing"],"354":["Jacket","Clothing"],"355":["Gorka Jacket","Clothing"],"356":["Hoodie","Clothing"],"357":["Hoodie","Clothing"],"358":["Trench Coat","Clothing"],"359":["Paramedic Jacket","Clothing"],"360":["Orel Jacket","Clothing"],"361":["Tracksuit Jacket","Clothing"],"362":["Dress","Clothing"],"363":["Down Jacket","Clothing"],"364":["Hunter Jacket","Clothing"],"365":["Sweater","Clothing"],"366":["Awesome Hoodie","Clothing"],"367":["Firefighter Jacket","Clothing"],"368":["Crusader Armor","Clothing"],"400":["Ballistic Vest","Vests"],"401":["Press Vest","Vests"],"402":["Assault Vest","Vests"],"403":["High Capacity Vest","Vests"],"404":["Kevlar Vest","Vests"],"405":["Soviet Vest","Vests"],"406":["Apron","Vests"],"407":["Ghillie Suit","Vests"],"408":["M Heavy Armor Vest","Vests"],"409":["Chem Suit","Vests"],"410":["M Kevlar CBRN Suit","Vests"],"411":["M Heavy CBRN Suit","Vests"],"412":["M Ghillie CBRN Suit","Vests"],"413":["Hazmat Suit","Vests"],"414":["NBC Suit","Vests"],"415":["CBRN Suit","Vests"],"450":["Taloon Backpack","Backpacks"],"451":["Hunting Backpack","Backpacks"],"452":["Mountain Backpack","Backpacks"],"453":["School Backpack","Backpacks"],"454":["Improvised Sling Bag","Backpacks"],"455":["Improvised Backpack","Backpacks"],"456":["Civilian Tent","Backpacks"],"457":["Tortilla Backpack","Backpacks"],"458":["Satchel","Backpacks"],"459":["Army Satchel","Backpacks"],"460":["Medical Satchel","Backpacks"],"462":["Fuel Pack","Backpacks"],"463":["ALICE Backpack","Tools & misc"],"700":["NBC Boots","Tools & misc"],"701":["NBC Gloves","Tools & misc"],"702":["Chem Suit","Tools & misc"],"704":["12 Cal Drum Mag","Tools & misc"],"705":["Dye Bucket\ud83c\udfa8","Tools & misc"],"708":["AI-2 Medkit","Tools & misc"],"709":["Dog Kennel","Tools & misc"],"710":["Adrenaline","Tools & misc"],"711":["CBRN Suit","Tools & misc"],"712":["Advanced Map","Tools & misc"],"713":["NBC Suit","Tools & misc"],"715":["C-MAG 5.45 Drum","Tools & misc"],"716":["Spiked Collar","Tools & misc"],"717":["Saddlebag","Tools & misc"],"721":["Mini Sights","Attachments"],"722":["Pistol Suppressor","Attachments"],"723":["Pistol Flashlight","Attachments"],"727":["Searchlight","Tools & misc"],"728":["Earthworm","Tools & misc"],"747":["C-4","Tools & misc"],"752":["Satchel","Tools & misc"],"753":["Army Satchel","Tools & misc"],"754":["Medical Satchel","Tools & misc"],"755":["Weapon Case","Tools & misc"],"756":["Pistol Holster","Tools & misc"],"757":["Work Gloves","Tools & misc"],"758":["12.7x108 Ammo","Ammo & mags"],"759":["Water Filter (Good)","Food & drink"],"761":["Ammo Box","Tools & misc"],"777":["Pear","Tools & misc"],"780":["Raw Wolf Meat","Tools & misc"],"781":["Roasted Wolf Meat","Tools & misc"],"782":["Raw Bear Meat","Tools & misc"],"783":["Roasted Bear Meat","Tools & misc"],"784":["Bear Hide","Tools & misc"],"789":["NVG P45","Headwear"],"791":["Assault Helmet P45","Headwear"],"792":["Assault Helmet P45","Headwear"],"793":["Pox Vial","Tools & misc"],"794":["40mm Pox Grenade","Ammo & mags"],"795":["Lockpick","Tools & misc"],"796":["Flag Pole Kit","Tools & misc"],"797":["Zenit RK-1 Tactical AK Laser Grip","Attachments"],"798":["Zenit RK-1 Tactical Laser Grip","Attachments"],"799":["AFG-2 Angled AK Laser Grip","Attachments"],"800":["AFG-2 Angled Laser Grip","Attachments"],"801":["Hera Arms CQR Gen 1.0 Front AK Laser Grip","Attachments"],"802":["Hera Arms CQR Gen 1.0 Front Laser Grip","Attachments"],"803":["Fortis Shift AK Laser Grip","Attachments"],"804":["Fortis Shift Laser Grip","Attachments"],"805":["Zenit RK-1 Tactical Grip","Attachments"],"806":["AFG-2 Angled Grip","Attachments"],"807":["Hera Arms CQR Gen 1.0 Front Grip","Attachments"],"808":["Fortis Shift Grip","Attachments"],"809":["Holographic Sight","Attachments"],"810":["Trijicon MRO 1x25 RDS 3x Magnifier Sight","Attachments"],"811":["HoloSun AEM Holosight","Attachments"],"812":["Fortis Shift AK Grip","Attachments"],"813":["AFG-2 Angled AK Grip","Attachments"],"814":["Zenit RK-1 Tactical AK Grip","Attachments"],"815":["Hera Arms CQR Gen 1.0 Front AK Grip","Attachments"],"816":["Sig Sauer Spear QD Suppressor","Attachments"],"817":["PMAG D-50","Tools & misc"],"818":["Leupold Mark 5HD Scope (Black)","Attachments"],"819":["Leupold Mark 5HD Scope (Tan)","Attachments"],"820":["Harris Bipod","Tools & misc"],"850":["M14","Firearms"],"1394":["Skorpion vz. 61","Tools & misc"],"1395":["1P21 Scope","Attachments"],"1397":[".308 Suppressor","Attachments"],"1398":["Wool Gloves","Clothing"],"1399":["Combat Gloves","Clothing"],"1400":["Combat Boots","Clothing"],"1401":["Rain Boots","Clothing"],"1402":["Canned Yellow Peaches","Food & drink"],"1403":["Canned Spaghetti","Food & drink"],"1404":["Unknown Can","Food & drink"],"1405":["Canned Crab Meat","Food & drink"],"1406":["6x4 Bayonet","Attachments"],"1407":["M9 Bayonet","Attachments"],"1408":["Captain's Cabin Key","Tools & misc"],"1409":["Advanced Access Card","Tools & misc"],"1410":["Skorpion vz. 61","Firearms"],"1411":["Surgical Gloves","Tools & misc"],"1412":["Hiking Boots","Tools & misc"],"1413":["Work Boots","Tools & misc"],"1414":["Winter Boots","Tools & misc"],"1415":["Service Gloves","Tools & misc"],"1416":["Padded Gloves","Tools & misc"]};
  var CATS = ["Firearms", "Melee", "Ammo & mags", "Attachments", "Throwables", "Medical", "Food & drink", "Headwear",
              "Clothing", "Vests", "Backpacks", "Tools & misc", "Loot", "Keys", "Other"];
  var COLOR = {"Firearms": "#f96", "Melee": "#f88", "Ammo & mags": "#fc6", "Attachments": "#9cf", "Throwables": "#f6a",
               "Medical": "#6e9", "Food & drink": "#cd8", "Headwear": "#6cf", "Clothing": "#8f8", "Vests": "#c8f",
               "Backpacks": "#fa8", "Tools & misc": "#bbb", "Loot": "#db8", "Keys": "#ee6", "Other": "#8bc"};
  var LANG = {EN: "eng", CN: "zh", ZH: "zh", CZ: "cz", DE: "de", ES: "es", FR: "fr", ID: "id", IT: "it", PT: "pt",
              RU: "ru", VI: "vi"};

  // ---------------------------------------------------------------- the game
  var gl = null, glFor = null, byName = {};
  function rt() { try { return window.cr_getC2Runtime ? window.cr_getC2Runtime() : null; } catch (e) { return null; } }
  function g(name) {
    var r = rt();
    if (!r) return null;
    if (glFor !== r) {             // until found (the list fills while the game loads)
      for (var k in r) {
        var a = r[k];
        if (Array.isArray(a) && a.length > 20 && a[0] && typeof a[0].name === "string" && "data" in a[0] &&
            a.some(function (v) { return v.name === "Language"; })) { gl = a; break; }
      }
      if (!gl) return null;
      glFor = r; byName = {};
      for (var i = 0; i < gl.length; i++) byName[gl[i].name] = gl[i];
    }
    return byName[name] || null;
  }
  function val(name) { var v = g(name); return v ? v.data : null; }

  // ---------------------------------------------------------------- items
  var items = null, loading = false;
  // XMLHttpRequest, not fetch: the APK loads the game from file://, where only XHR reads (status 0); one retry
  function fetchText(url, tries) {
    return new Promise(function (ok, fail) {
      var x = new XMLHttpRequest();
      x.open("GET", url, true);
      x.onload = function () {
        if ((x.status === 200 || x.status === 0) && x.responseText) ok(x.responseText);
        else x.onerror();
      };
      x.onerror = function () {
        if ((tries || 0) < 2) setTimeout(function () { fetchText(url, (tries || 0) + 1).then(ok, fail); }, 500);
        else fail(new Error(url + " not readable"));
      };
      x.send();
    });
  }
  function parseXml(txt) {
    var out = {}, sec = "", doc = new DOMParser().parseFromString(txt, "text/xml");
    var root = doc.documentElement;
    for (var n = root ? root.firstChild : null; n; n = n.nextSibling) {
      if (n.nodeType === 8) sec = n.nodeValue.trim();
      else if (n.nodeType === 1 && n.nodeName === "item") {
        var id = n.getElementsByTagName("id")[0], nm = n.getElementsByTagName("name")[0];
        if (!id || !nm) continue;
        var i = parseInt(id.textContent, 10), s = nm.textContent.trim();
        if (!isNaN(i) && i > 0 && s) out[i] = {name: s, sec: sec};
      }
    }
    return out;
  }
  function langFile() {
    var l = String(val("Language") || "EN").toUpperCase();
    return "l_" + (LANG[l] || l.toLowerCase()) + "_items.xml";
  }
  function icons(txt) {
    // {id: {slot: frame, ground: frame}}; a frame is the C2 export's [src, size, x, y, w, h, ...]
    var out = {}, proj;
    try { proj = JSON.parse(txt.replace(/^﻿/, "")).project; } catch (e) { return out; }
    var types = proj[3] || [], best = null;
    types.forEach(function (t) {
      var fr = t && t[7] && t[7][0] && t[7][0][7];
      if (fr && fr.length > (best ? best.length : 0) && fr.some(function (f) { return /gui_slot/.test(f[0]); })) best = fr;
    });
    if (best) {
      var seen = {};
      best.forEach(function (f) { var k = f[0] + "|" + f[2] + "|" + f[3]; seen[k] = (seen[k] || 0) + 1; });
      best.forEach(function (f, i) { if (seen[f[0] + "|" + f[2] + "|" + f[3]] < 10) (out[i] = out[i] || {}).slot = f; });
    }
    // Spawn_drop: "Function parameter 0 = N -> create <type>"
    var fn = null;
    (function walk(evs) {
      (evs || []).forEach(function (e) {
        if (fn || !Array.isArray(e) || e[0] !== 0) return;
        if (e[5].some(function (c) { return JSON.stringify(c[c.length - 1]) === '[[1,[2,"Spawn_drop"]]]'; })) fn = e;
        else walk(e[7]);
      });
    })([].concat.apply([], (proj[6] || []).map(function (s) { return s[1]; })));
    (function scan(evs) {
      (evs || []).forEach(function (c) {
        if (!Array.isArray(c) || c[0] !== 0) return;
        c[5].forEach(function (cc) {
          var p = cc[cc.length - 1];
          if (!Array.isArray(p) || p.length !== 3 || JSON.stringify(p[0]) !== "[0,[0,0]]" || p[2][0] !== 7 || p[2][1][0] !== 0) return;
          var id = p[2][1][1];
          for (var k = 0; k < c[6].length; k++) {
            var a = c[6][k], t = a[5] && a[5][0];
            if (t && t[0] === 4) {
              var f = types[t[1]] && types[t[1]][7] && types[t[1]][7][0] && types[t[1]][7][0][7];
              if (f && f[0] && !(out[id] && out[id].ground)) (out[id] = out[id] || {}).ground = f[0];
              break;
            }
          }
        });
        scan(c[7]);
      });
    })(fn ? fn[7] : []);
    return out;
  }
  function category(id, eng, sec, ic) {
    var b = BAKED[id];
    if (b && b[0] === eng) return b[1];
    var n = eng.toLowerCase(), s = sec.toLowerCase();
    var file = ((ic && ic.slot && ic.slot[0]) || "") + " " + ((ic && ic.ground && ic.ground[0]) || "");
    if (/\bkeys?\b|keycard/.test(n)) return "Keys";
    if (/\bammo\b|\brounds?\b|\bmag\b|magazine|\bdrum\b|\bclip\b|\bshells?\b|\barrows?\b|\bbolts?\b/.test(n) || /slot_ammo|ammo_/.test(file)) return "Ammo & mags";
    if (/scope|sight|suppressor|silencer|muzzle|compensator|flash hider|foregrip|\bgrip\b|laser|bipod|\bstock\b|\brail\b|handguard|optic|reflex|holo/.test(n)) return "Attachments";
    if (/tarkov/.test(s)) return "Loot";
    if (/weapon/.test(s) || /slot_pistol|slot_rifle|_pistol-|_rifle-|_shotgun-|_smg-|_sniper-/.test(file)) return "Firearms";
    if (/me+le/.test(s)) return "Melee";
    if (/headwear/.test(s)) return "Headwear";
    if (/pants|top-?wear/.test(s)) return "Clothing";
    if (/vest/.test(s)) return "Vests";
    if (/backpack/.test(s)) return "Backpacks";
    if (/grenade|flare|landmine|\bmine\b|molotov|smoke|dynamite|\bc4\b|pipe bomb/.test(n)) return "Throwables";
    if (/bandage|blood bag|saline|morphine|vitamin|tetracycline|\bpills?\b|medkit|first aid|splint|antibiotic|painkiller|syringe|epinephrine/.test(n)) return "Medical";
    if (/helmet|\bhat\b|\bcap\b|\bmask\b|beret|balaclava|bandana/.test(n)) return "Headwear";
    if (/backpack/.test(n)) return "Backpacks";
    if (/\bvest\b|plate carrier|chest rig/.test(n)) return "Vests";
    if (/rifle|pistol|shotgun|revolver|\bsmg\b|carbine|launcher/.test(n)) return "Firearms";
    if (/knife|machete|\baxe\b|hatchet|\bbat\b|crowbar|sword|katana|hammer|shovel/.test(n)) return "Melee";
    if (/canned|\bcan\b|soda|water|juice|meat|fish|fruit|bread|rice|beans|chocolate|apple|banana|tomato|orange|\beggs?\b|chicken|steak|pork|soup|stew|shakshuka/.test(n)) return "Food & drink";
    if (/\bsuit\b|jacket|shirt|pants|trousers|boots|gloves/.test(n)) return "Clothing";
    if (/\bnvg\b|headlamp|binocular|torch|flashlight|frying pan|lantern/.test(n)) return "Tools & misc";
    return "Other";
  }
  function load() {
    if (items || loading) return;
    loading = true;
    status("Loading items...");
    var file = langFile(), res = [];
    fetchText("l_eng_items.xml").then(function (t) {                    // one after the other
      res[0] = t;
      return file === "l_eng_items.xml" ? null : fetchText(file).catch(function () { return null; });
    }).then(function (t) {
      res[1] = t;
      return fetchText("data.js").catch(function () { return ""; });
    }).then(function (t) {
      res[2] = t;
      var eng = parseXml(res[0]), loc = res[1] ? parseXml(res[1]) : {}, ic = res[2] ? icons(res[2]) : {};
      items = Object.keys(eng).map(Number).sort(function (a, b) { return a - b; }).map(function (id) {
        var e = eng[id], l = loc[id];
        return {id: id, name: l ? l.name : e.name, eng: e.name, cat: category(id, e.name, e.sec, ic[id]), icon: ic[id] || {}};
      });
      loading = false;
      status(items.length + " items");
      fillCats();
      render();
    }).catch(function (e) { loading = false; status("Could not load the item list: " + e.message); });
  }

  // ---------------------------------------------------------------- the panel
  var el = null, list, catSel, search, fCopies, fAmount, fCond, stat, toast, imgs = {};
  function css() {
    var s = document.createElement("style");
    s.textContent =
      "#frsp{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(760px,94vw);height:min(560px,92vh);" +
      "z-index:100000;display:flex;flex-direction:column;background:rgba(24,22,18,.96);border:2px solid #6b5a3e;" +
      "border-radius:6px;color:#e8dcc0;font:13px/1.3 Arial,sans-serif;box-shadow:0 6px 30px rgba(0,0,0,.7)}" +
      "#frsp *{box-sizing:border-box}#frsp .hd{display:flex;align-items:center;gap:6px;padding:8px;border-bottom:1px solid #4a3f2c}" +
      "#frsp .hd b{flex:1;font-size:15px}#frsp input,#frsp select,#frsp button{background:#2e2a22;color:#e8dcc0;" +
      "border:1px solid #6b5a3e;border-radius:4px;height:30px;padding:0 8px;font:inherit}#frsp button{cursor:pointer}" +
      "#frsp button:hover{background:#4a3f2c}#frsp .bar{display:flex;flex-wrap:wrap;gap:6px;padding:6px 8px;align-items:center}" +
      "#frsp .bar input[type=number]{width:70px}#frsp .bar label{display:flex;gap:4px;align-items:center;color:#b8a882}" +
      "#frsp .ls{flex:1;overflow-y:auto;padding:4px 8px 8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));" +
      "gap:4px;align-content:start}#frsp .it{display:flex;align-items:center;gap:6px;padding:3px 6px;background:#2a261f;" +
      "border:1px solid #3d3527;border-radius:4px;cursor:pointer;min-height:40px}#frsp .it:hover{border-color:#c9a45c;background:#3a3326}" +
      "#frsp .it canvas{flex:0 0 34px;width:34px;height:34px;image-rendering:pixelated}#frsp .nm{flex:1;min-width:0}" +
      "#frsp .nm div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#frsp .nm small{font-size:10px;opacity:.85}" +
      "#frsp .st{padding:4px 8px;font-size:11px;color:#9a8c6c;border-top:1px solid #4a3f2c}" +
      "#frsp .toast{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);background:#3d6b3a;color:#fff;" +
      "padding:5px 12px;border-radius:4px;opacity:0;transition:opacity .2s;pointer-events:none}";
    document.head.appendChild(s);
  }
  function build() {
    css();
    el = document.createElement("div");
    el.id = "frsp";
    el.innerHTML =
      '<div class="hd"><b>Spawn items</b><select class="cat"></select><input class="q" placeholder="Search name or id" ' +
      'style="flex:1;min-width:120px"><button class="x">Close</button></div>' +
      '<div class="bar"><label>Copies <input type="number" class="c" min="1" max="99" value="1"></label>' +
      '<label title="Stack size (ammo, food ...); empty = the game\'s own">Amount <input type="number" class="a" min="1" placeholder="auto"></label>' +
      '<label title="0-100; empty = 100">Condition <input type="number" class="k" min="0" max="100" placeholder="100"></label>' +
      '<span style="flex:1"></span><span style="color:#9a8c6c">Tap an item: it drops at your feet</span></div>' +
      '<div class="ls"></div><div class="st"></div><div class="toast"></div>';
    document.body.appendChild(el);
    list = el.querySelector(".ls"); catSel = el.querySelector(".cat"); search = el.querySelector(".q");
    fCopies = el.querySelector(".c"); fAmount = el.querySelector(".a"); fCond = el.querySelector(".k");
    stat = el.querySelector(".st"); toast = el.querySelector(".toast");
    el.querySelector(".x").onclick = close;
    catSel.onchange = render;
    search.oninput = render;
    list.onclick = function (ev) {
      var it = ev.target.closest(".it");
      if (it) spawn(parseInt(it.getAttribute("data-id"), 10));
    };
    // keys typed here are not the game's (WASD, I, ...)
    ["keydown", "keyup", "keypress"].forEach(function (t) { el.addEventListener(t, function (e) { e.stopPropagation(); }); });
  }
  function status(t) { if (stat) stat.textContent = t; }
  function fillCats() {
    var n = {};
    items.forEach(function (i) { n[i.cat] = (n[i.cat] || 0) + 1; });
    var cur = catSel.value || "all";
    catSel.innerHTML = '<option value="all">All (' + items.length + ")</option>" + CATS.filter(function (c) { return n[c]; })
      .map(function (c) { return '<option value="' + c + '">' + c + " (" + n[c] + ")</option>"; }).join("");
    catSel.value = cur;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function render() {
    if (!items) return;
    var q = search.value.trim().toLowerCase(), c = catSel.value;
    var hit = items.filter(function (i) {
      if (c !== "all" && i.cat !== c) return false;
      return !q || String(i.id) === q || i.name.toLowerCase().indexOf(q) >= 0 || i.eng.toLowerCase().indexOf(q) >= 0;
    });
    list.innerHTML = hit.length ? hit.map(function (i) {
      return '<div class="it" data-id="' + i.id + '"><canvas width="34" height="34"></canvas><div class="nm"><div>' + esc(i.name) +
        '</div><small style="color:' + COLOR[i.cat] + '">' + esc(i.cat) + "</small> <small>#" + i.id + "</small></div></div>";
    }).join("") : '<div style="padding:20px;color:#c66">Nothing found.</div>';
    status(hit.length + " of " + items.length + " items");
    var cv = list.querySelectorAll("canvas");
    hit.forEach(function (i, k) { draw(cv[k], i); });
  }
  function draw(cv, it) {
    var f = it.icon.slot || it.icon.ground, ctx = cv.getContext("2d");
    if (!f) {
      ctx.fillStyle = COLOR[it.cat]; ctx.globalAlpha = 0.35; ctx.fillRect(2, 2, 30, 30); ctx.globalAlpha = 1;
      ctx.fillStyle = "#fff"; ctx.font = "bold 14px Arial"; ctx.textAlign = "center"; ctx.fillText(it.eng.charAt(0), 17, 22);
      return;
    }
    var im = imgs[f[0]];
    if (!im) { im = imgs[f[0]] = new Image(); im.src = f[0]; }
    var go = function () {
      var b = trim(im, f), w = b[2], h = b[3], s = Math.min(32 / w, 32 / h);
      if (s >= 2) s = Math.floor(s);         // whole steps where they fit; long thin guns fill the width
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(im, b[0], b[1], w, h, (34 - w * s) / 2, (34 - h * s) / 2, w * s, h * s);
    };
    if (im.complete && im.naturalWidth) go(); else im.addEventListener("load", go, {once: true});
  }
  // the frame cut to its visible pixels (ground sprites are 30 x 30 with a small gun in the middle): [x, y, w, h]
  var trims = {};
  function trim(im, f) {
    var k = f[0] + "|" + f[2] + "|" + f[3];
    if (trims[k]) return trims[k];
    var b = [f[2], f[3], f[4], f[5]];
    try {
      var c = document.createElement("canvas");
      c.width = f[4]; c.height = f[5];
      var x = c.getContext("2d");
      x.drawImage(im, f[2], f[3], f[4], f[5], 0, 0, f[4], f[5]);
      var d = x.getImageData(0, 0, f[4], f[5]).data, x0 = f[4], y0 = f[5], x1 = -1, y1 = -1;
      for (var j = 0; j < f[5]; j++) for (var i = 0; i < f[4]; i++) {
        if (d[(j * f[4] + i) * 4 + 3] > 8) { x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i); y1 = Math.max(y1, j); }
      }
      if (x1 >= 0) b = [f[2] + x0, f[3] + y0, x1 - x0 + 1, y1 - y0 + 1];
    } catch (e) { /* a tainted canvas (file://): the whole frame */ }
    return (trims[k] = b);
  }
  function num(inp, def, lo, hi) { var v = parseInt(inp.value, 10); return isNaN(v) ? def : Math.max(lo, Math.min(hi, v)); }
  // one call at a time: fr_spawn_item keeps its arguments in globals for 0.1 s, so fast taps are queued 0.2 s apart
  var tt = 0, queue = [], busy = false;
  function next() {
    var a = queue.shift();
    if (!a) { busy = false; return; }
    busy = true;
    try { window.c2_callFunction("fr_spawn_item", a); } catch (e) { status("Spawn failed: " + e.message); }
    setTimeout(next, 200);
  }
  function spawn(id) {
    var it = items.filter(function (i) { return i.id === id; })[0];
    var n = num(fCopies, 1, 1, 99);
    queue.push([id, n, num(fAmount, -1, 1, 9999), num(fCond, -1, 0, 100)]);
    if (!busy) next();
    toast.textContent = "Dropped " + n + " x " + (it ? it.name : "#" + id);
    toast.style.opacity = 1;
    clearTimeout(tt);
    tt = setTimeout(function () { toast.style.opacity = 0; }, 1400);
  }
  function open() {
    if (!el) build();
    el.style.display = "flex";
    load();
    render();
  }
  function close() { if (el) el.style.display = "none"; }

  setInterval(function () {
    var v = g("fr_spawn");
    if (v && v.data === 1) { v.data = 0; open(); }
    if (el && el.style.display !== "none" && val("fr_on") !== 1) close();
  }, 250);
})();
