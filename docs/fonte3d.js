/* FONTE 3D : le corps lumineux (muscles colorés selon la progression) et les haltères en fonte.
   Dépend de three.js (r149, build UMD). Aucune ressource externe : tout est généré. */
(function () {
  "use strict";
  var T = window.THREE;
  var STATUS = { up: "#34B27B", flat: "#E2A23B", low: "#DE4B4B" };
  var THEMES = {
    fonderie: { forge: true, glassCore: "#2A1406", rim: "#FF8A3A", rim2: "#FFB347", halo: "#FF6A10", haloAmt: 1.05, shadow: "rgba(0,0,0,.65)", text: "#EDE6DC", mute: "#9C9186", line: "rgba(237,230,220,.28)", font: "Big Shoulders Display", numW: 800, numSize: 22,
      statusCols: { up: "#FFB347", flat: "#E0702A", low: "#9FB0BF" } },
    atelier: { core: "#0E0E10", skinPart: "#1C1C20", muscle: "#2E2F35", rim: "#9DB4C8", rim2: "#C9D6E2", halo: "#9DB4C8", haloAmt: 1, key: 1.7, rimI: 2.6, amb: 0.12, shadow: "rgba(0,0,0,.6)", text: "#ECE9E4", mute: "#8A857E", line: "rgba(236,233,228,.35)", font: "Archivo" },
    craie: { core: "#B9B3A9", skinPart: "#CFCAC1", muscle: "#A9A39A", rim: "#FFFFFF", rim2: "#FFFFFF", halo: "#FFFFFF", haloAmt: 0.6, key: 1.4, rimI: 1.2, amb: 0.35, exposure: 1.0, shadow: "rgba(40,36,30,.28)", text: "#111111", mute: "#6B6862", line: "rgba(17,17,17,.35)", font: "Schibsted Grotesk" },
    neon: { glass: true, muscle3d: "#5E6178", glassCore: "#55658A", glassMuscle: "#8C86A6", rim: "#B4C9E6", rim2: "#9C8CD8", halo: "#6E62C8", haloAmt: 1.1, key: 1.5, rimI: 2.6, amb: 0.22, shadow: "rgba(139,92,246,.4)", text: "#F2F3F7", mute: "#8C90A8", line: "rgba(242,243,247,.3)", font: "Unbounded" }
  };
  var reduce = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; };

  /* Matériau maison : ombrage doux + liseré lumineux (fresnel) + pulsation pour les muscles. */
  function rimMat(base, rim, opts) {
    opts = opts || {};
    return new T.ShaderMaterial({
      uniforms: {
        uBase: { value: new T.Color(base) }, uRim: { value: new T.Color(rim) },
        uGlow: { value: opts.glow || 0 }, uTime: { value: 0 }, uRimPow: { value: opts.rimPow || 2.2 },
        uRimAmt: { value: opts.rimAmt == null ? 1.0 : opts.rimAmt }, uAlpha: { value: opts.alpha == null ? 1 : opts.alpha }
      },
      transparent: opts.alpha != null && opts.alpha < 1,
      vertexShader: "varying vec3 vN; varying vec3 vV; varying vec3 vW;" +
        "void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*mv; }",
      fragmentShader: "uniform vec3 uBase; uniform vec3 uRim; uniform float uGlow; uniform float uTime; uniform float uRimPow; uniform float uRimAmt; uniform float uAlpha;" +
        "varying vec3 vN; varying vec3 vV; varying vec3 vW;" +
        "void main(){ vec3 n = normalize(vN); vec3 L = normalize(vec3(0.35,0.8,0.6)); float d = max(dot(n,L),0.0);" +
        "float f = pow(1.0 - max(dot(n, vV),0.0), uRimPow);" +
        "float pulse = 0.75 + 0.25*sin(uTime*2.2 + vW.y*6.0);" +
        "vec3 c = uBase*(0.38 + 0.62*d) + uRim*f*uRimAmt + uBase*uGlow*pulse;" +
        "gl_FragColor = vec4(c, uAlpha); }"
    });
  }

  function ellip(mat, sx, sy, sz) { var m = new T.Mesh(new T.SphereGeometry(1, 40, 28), mat); m.scale.set(sx, sy, sz); return m; }
  function capsule(mat, r, len) { return new T.Mesh(new T.CapsuleGeometry(r, len, 10, 24), mat); }
  /* Membre : un tronc de cône arrondi (plus naturel qu'une capsule). */
  function limb(mat, r1, r2, len) {
    var i, N = 18, prof = [];
    for (i = 0; i <= 8; i++) { var c = -Math.PI / 2 + Math.PI / 2 * i / 8; prof.push(new T.Vector2(Math.max(0.0001, Math.cos(c) * r2), -len + Math.sin(c) * r2 + r2)); }
    for (i = 1; i < N; i++) { var u = i / N; prof.push(new T.Vector2(r2 + (r1 - r2) * u + Math.sin(u * Math.PI) * r1 * 0.12, -len + r2 + (len - r2 - r1) * u)); }
    for (i = 0; i <= 8; i++) { var e = Math.PI / 2 * i / 8; prof.push(new T.Vector2(Math.max(0.0001, Math.cos(e) * r1), -r1 + Math.sin(e) * r1)); }
    return new T.Mesh(new T.LatheGeometry(prof, 36), mat);
  }

  /* ───────────── Le corps ─────────────
     Les vraies planches anatomiques (react-native-body-highlighter, MIT) montées en relief :
     chaque muscle est un volume biseauté, posé sur une silhouette épaisse, la face devant, le dos derrière.
     Le muscle travaillé prend sa couleur en entier (vert : progresse, orange : stagne, rouge : à travailler). */
  var PART_GROUP = { chest: "pecs", delt: "epaules", lats: "dos", traps: "dos", teres: "dos", lowerback: "dos", abs: "abdos", obliques: "abdos",
    biceps: "biceps", triceps: "triceps", quads: "quadri", hams: "ischios", calves: "mollets", glutes: "glutes", forearm: "avbras", adductors: "adducteurs", tibialis: "tibias" };
  var SKIN_PARTS = { head: 1, neck: 1, base: 1 };

  function body(canvas, overlay, opts) {
    opts = opts || {};
    var th = THEMES[opts.theme] || THEMES.atelier, A = window.ANATOMY, status = opts.status || {};
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = canvas.clientWidth || 360, H = canvas.clientHeight || 460;
    var r = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    r.setPixelRatio(dpr); r.setSize(W, H, false); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.NoToneMapping;
    var scene = new T.Scene();
    var cam = new T.PerspectiveCamera(24, W / H, 0.1, 40); cam.position.set(0, 0.95, 4.35); cam.lookAt(0, 0.92, 0);
    // lumière : une principale, deux contre-jours de la couleur du thème (le liseré lumineux), une douce
    var key = new T.DirectionalLight(0xffffff, th.key || 2.2); key.position.set(-1.5, 2.6, 2.4); scene.add(key);
    var fill = new T.DirectionalLight(0xffffff, 0.5); fill.position.set(2, 0.5, 2); scene.add(fill);
    var rimL = new T.DirectionalLight(th.rim, th.rimI || 3.2); rimL.position.set(-2.5, 1.5, -2.2); scene.add(rimL);
    var rimR = new T.DirectionalLight(th.rim2 || th.rim, th.rimI || 3.2); rimR.position.set(2.5, 1.2, -2.2); scene.add(rimR);
    scene.add(new T.AmbientLight(0xffffff, th.amb || 0.25));
    scene.environment = envFor(r, opts.theme === "craie");

    var S = 1.78 / 1448, D = 64, loader = new T.SVGLoader();
    var shapesOf = function (d) { var out = []; loader.parse('<svg xmlns="http://www.w3.org/2000/svg"><path d="' + d + '"/></svg>').paths.forEach(function (p) { out = out.concat(T.SVGLoader.createShapes(p)); }); return out; };
    var glass = !!th.glass;
    var mk = function (o) {
      o = Object.assign({}, o); ["color", "emissive"].forEach(function (k) { if (o[k] != null) o[k] = new T.Color(o[k]).convertSRGBToLinear(); });
      var m = new T.MeshPhysicalMaterial(Object.assign({ roughness: 0.5, metalness: 0.05, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.35 }, o));
      if (glass) { m.transparent = true; m.depthWrite = o.depthWrite != null ? o.depthWrite : true; }
      return m;
    };
    var mats = {
      core: mk(glass ? { color: th.glassCore, opacity: 0.28, roughness: 0.15, iridescence: 1, iridescenceIOR: 1.4, emissive: th.glassCore, emissiveIntensity: 0.25 } : { color: th.core, roughness: 0.7 }),
      skin: mk(glass ? { color: th.glassCore, opacity: 0.4, roughness: 0.15, iridescence: 1, emissive: th.glassCore, emissiveIntensity: 0.2 } : { color: th.skinPart }),
      muscle: mk(glass ? { color: th.glassMuscle, opacity: 0.5, roughness: 0.18, iridescence: 1, iridescenceIOR: 1.6, emissive: th.glassMuscle, emissiveIntensity: 0.18 } : { color: th.muscle }),
      st: {}
    };
    ["up", "flat", "low"].forEach(function (k) { var c = STATUS[k]; mats.st[k] = mk({ color: c, emissive: c, emissiveIntensity: glass ? 0.22 : 0.12, roughness: 0.5, clearcoat: 0.45, opacity: 1 }); mats.st[k].transparent = false; });

    var fig = new T.Group(), spinner = new T.Group(); spinner.add(fig); scene.add(spinner);
    var anchors = [], glowMats = [];
    function side(name, cx, back) {
      var g = new T.Group(); g.position.z = back ? -D / 2 * S : D / 2 * S; if (back) g.rotation.y = Math.PI; fig.add(g);
      var P = A[name].parts;
      Object.keys(P).forEach(function (k) {
        var isSkin = SKIN_PARTS[k], grp = isSkin ? null : k, st = grp && status[k];
        var shapes = shapesOf(P[k]);
        var geo = new T.ExtrudeGeometry(shapes, { depth: isSkin ? 6 : 10, bevelEnabled: true, bevelThickness: isSkin ? 3 : 6, bevelSize: isSkin ? 2 : 3.2, bevelSegments: 3, curveSegments: 7 });
        geo.translate(-cx, 0, 0); geo.scale(S, -S, S); geo.computeVertexNormals();
        var m = new T.Mesh(geo, isSkin ? mats.skin : st ? mats.st[st] : mats.muscle); g.add(m);
        if (st) glowMats.push(m.material);
        if (grp) shapes.forEach(function (sh) { var pts = sh.getPoints(6), x = 0, y = 0; pts.forEach(function (p) { x += p.x; y += p.y; }); x /= pts.length; y /= pts.length;
          anchors.push({ grp: grp, local: new T.Vector3((x - cx) * S, -y * S, 20 * S), obj: g, back: !!back }); });
      });
      return g;
    }
    // silhouette épaisse (face), puis muscles devant et derrière
    var outline = shapesOf(A.front.outline);
    var cg = new T.ExtrudeGeometry(outline, { depth: D, bevelEnabled: true, bevelThickness: 14, bevelSize: 10, bevelSegments: 4, curveSegments: 8 });
    cg.translate(-362, 0, -D / 2); cg.scale(S, -S, S); cg.computeVertexNormals();
    fig.add(new T.Mesh(cg, mats.core));
    var gF = side("front", 362, false), gB = side("back", 1086, true);
    fig.position.y = 1.78; // pieds au sol (le dessin va de 0 à 1448 vers le bas)

    // halo derrière la silhouette
    var hc = document.createElement("canvas"); hc.width = hc.height = 256; var hg = hc.getContext("2d");
    var grd = hg.createRadialGradient(128, 128, 0, 128, 128, 128); grd.addColorStop(0, th.halo); grd.addColorStop(0.4, th.halo + "55"); grd.addColorStop(1, th.halo + "00");
    hg.fillStyle = grd; hg.fillRect(0, 0, 256, 256);
    var halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(hc), transparent: true, opacity: 0, depthWrite: false }));
    halo.scale.set(2.6, 3.2, 1); halo.position.set(0, 0.95, -1.2); scene.add(halo);

    var POSES = { air: { ry: 0.28, y: 0.08, bob: 1 }, face: { ry: 0.22, y: 0, bob: 0 }, dos: { ry: Math.PI + 0.22, y: 0, bob: 0 } };
    var tgt = Object.assign({}, POSES[opts.pose] || POSES.air), cur = { ry: tgt.ry - 1.2, y: tgt.y, bob: tgt.bob };
    var spin = 0, drag = null, t0 = performance.now(), revealAt = opts.delay == null ? 0.2 : opts.delay, reveal = 0;
    var ctx = overlay ? overlay.getContext("2d") : null;
    if (overlay) { overlay.width = W * dpr; overlay.height = H * dpr; ctx.scale(dpr, dpr); }
    var labels = opts.labels || [], shown = {}, v = new T.Vector3(), n = new T.Vector3();
    function proj(p) { var q = p.clone().project(cam); return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H }; }
    function drawOverlay(alpha, lift) {
      if (!ctx) return; ctx.clearRect(0, 0, W, H);
      var f = proj(new T.Vector3(0, 0, 0)), rad = 110 - lift * 260;
      var gs = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad); gs.addColorStop(0, th.shadow || "rgba(0,0,0,.5)"); gs.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save(); ctx.globalAlpha = Math.min(1, reveal * 1.5); ctx.translate(f.x, f.y); ctx.scale(1, 0.2); ctx.translate(-f.x, -f.y); ctx.fillStyle = gs; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, 7); ctx.fill(); ctx.restore();
      if (alpha <= 0.01) return;
      var camDir = new T.Vector3(), items = [];
      labels.forEach(function (lb) {
        var best = null, bd = -2;
        anchors.forEach(function (a) { if (a.grp !== lb.id) return; a.obj.localToWorld(v.copy(a.local)); n.set(0, 0, 1).applyQuaternion(a.obj.getWorldQuaternion(new T.Quaternion()));
          camDir.copy(cam.position).sub(v).normalize(); var d = n.dot(camDir), pr = proj(v);
          if (d > bd + 0.02 || (Math.abs(d - bd) <= 0.02 && best && Math.abs(pr.x - W / 2) > Math.abs(best.x - W / 2))) { bd = d; best = pr; } });
        var target = best && bd > 0.25 ? 1 : 0; shown[lb.id] = (shown[lb.id] || 0) + (target - (shown[lb.id] || 0)) * 0.14;
        var a = alpha * shown[lb.id]; if (!best || a < 0.02) return;
        items.push({ lb: lb, p: best, a: a, side: best.x > W / 2 ? 1 : -1, ty: best.y });
      });
      [1, -1].forEach(function (sd) {
        var L = items.filter(function (it) { return it.side === sd; }).sort(function (x, y) { return x.ty - y.ty; });
        for (var i = 1; i < L.length; i++) if (L[i].ty - L[i - 1].ty < 46) L[i].ty = L[i - 1].ty + 46;
        var over = L.length ? L[L.length - 1].ty - (H - 30) : 0; if (over > 0) L.forEach(function (it) { it.ty -= over; });
      });
      items.forEach(function (it) {
        var lb = it.lb, best = it.p, a = it.a, sd = it.side, tx = sd > 0 ? W - 6 : 6, ty = it.ty;
        var col = STATUS[status[lb.id] || "flat"];
        ctx.globalAlpha = a; ctx.strokeStyle = th.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(best.x, best.y); ctx.lineTo(best.x + sd * 14 * a, ty); ctx.lineTo(tx - sd * (1 - a) * 30, ty); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(best.x, best.y, 2.6, 0, 7); ctx.fill();
        ctx.textAlign = sd > 0 ? "right" : "left"; ctx.textBaseline = "alphabetic";
        ctx.fillStyle = th.text; ctx.font = (th.numW || 700) + " 18px '" + th.font + "', sans-serif"; ctx.fillText(lb.v, tx, ty - 5);
        if (lb.d) { var w1 = ctx.measureText(lb.v).width; ctx.fillStyle = col; ctx.font = "600 11px Inter, sans-serif"; ctx.fillText(lb.d, sd > 0 ? tx - w1 - 6 : tx + w1 + 6, ty - 6); }
        ctx.textBaseline = "top"; ctx.fillStyle = th.mute; ctx.font = "500 11px Inter, sans-serif"; ctx.fillText(lb.n, tx, ty + 4);
        ctx.globalAlpha = 1;
      });
    }
    var raf = 0, alive = true;
    function ease(x) { return 1 - Math.pow(1 - x, 3); }
    function frame(now) {
      if (!alive) return; raf = requestAnimationFrame(frame);
      var t = (now - t0) / 1000, rm = reduce(), k = rm ? 1 : 0.06;
      cur.y += (tgt.y - cur.y) * k; cur.bob += (tgt.bob - cur.bob) * k; cur.ry += (tgt.ry - cur.ry) * (rm ? 1 : 0.055);
      if (!drag) spin *= 0.9; // revient face à toi quand on lâche
      reveal = rm ? 1 : Math.max(0, Math.min(1, (t - revealAt) / 1.6));
      var e = ease(reveal), bob = rm ? 0 : Math.sin(t * 1.15) * 0.03 * cur.bob;
      spinner.rotation.y = cur.ry + spin + (rm ? 0 : Math.sin(t * 0.5) * 0.06 * (0.4 + cur.bob));
      spinner.position.y = cur.y + bob - (1 - e) * 0.25; spinner.rotation.z = rm ? 0 : Math.sin(t * 0.8) * 0.012 * cur.bob;
      fig.scale.setScalar(0.94 + 0.06 * e);
      if (glass) { var cy = Math.cos(spinner.rotation.y); gF.visible = cy > -0.15; gB.visible = cy < 0.15; }
      glowMats.forEach(function (m, i) { m.emissiveIntensity = (glass ? 0.2 : 0.1) + (rm ? 0 : 0.07 * Math.sin(t * 2.2 + i)); });
      halo.material.opacity = e * (0.22 + 0.06 * Math.sin(t * 1.3)) * (th.haloAmt || 1);
      canvas.style.opacity = String(Math.min(1, reveal * 2.5));
      r.render(scene, cam);
      drawOverlay(Math.max(0, (reveal - 0.6) / 0.4), Math.max(0, cur.y + bob));
    }
    raf = requestAnimationFrame(frame);
    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", function (e) { drag = { lx: e.clientX }; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} });
    canvas.addEventListener("pointermove", function (e) { if (!drag) return; spin = Math.max(-0.9, Math.min(0.9, spin + (e.clientX - drag.lx) / 120)); drag.lx = e.clientX; });
    var stop = function () { if (drag && Math.abs(spin) > 0.75) { tgt = Object.assign({}, tgt, { ry: tgt.ry + Math.PI * Math.sign(spin) }); spin = 0; } drag = null; };
    canvas.addEventListener("pointerup", stop); canvas.addEventListener("pointercancel", stop);
    return {
      pause: function () { cancelAnimationFrame(raf); raf = 0; },
      resume: function () { if (!raf && alive) raf = requestAnimationFrame(frame); },
      setPose: function (p) { var P = POSES[p] || POSES.air, base = Math.round((cur.ry - P.ry) / (2 * Math.PI)) * 2 * Math.PI; tgt = Object.assign({}, P, { ry: P.ry + base }); spin = 0; },
      replay: function (d) { revealAt = (performance.now() - t0) / 1000 + (d || 0); },
      dispose: function () { alive = false; cancelAnimationFrame(raf); r.dispose(); }
    };
  }

  /* ───────────── Le corps en vraie 3D (V9.1) ─────────────
     Modèle Z-Anatomy (CC BY-SA 4.0, BodyParts3D © DBCLS), adapté par Svitylo 3D Anatomy Atlas, réduit pour FONTE :
     une peau en verre et les muscles superficiels, regroupés par zone et par côté (nœuds « chest_l », « quads_r »…).
     Le muscle travaillé prend sa couleur en entier ; on le fait tourner à 360° au doigt. */
  var GLB_CACHE = {};
  function loadGLB(url) {
    if (typeof url !== "string") return new Promise(function (ok, ko) { var L = new T.GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(window.MeshoptDecoder); L.parse(url, "", ok, ko); });
    if (!GLB_CACHE[url]) GLB_CACHE[url] = new Promise(function (ok, ko) {
      var L = new T.GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(window.MeshoptDecoder);
      if (typeof url !== "string") L.parse(url, "", function (g) { ok(g); }, function (e) { ko(e); });
      else L.load(url, function (g) { ok(g); }, undefined, function (e) { delete GLB_CACHE[url]; ko(e); });
    });
    return GLB_CACHE[url];
  }
  function glassMat(th) {
    return new T.ShaderMaterial({
      uniforms: { uTint: { value: new T.Color(th.glassCore).convertSRGBToLinear() }, uRim: { value: new T.Color(th.rim).convertSRGBToLinear() }, uRim2: { value: new T.Color(th.rim2 || th.rim).convertSRGBToLinear() }, uA: { value: 0 } },
      vertexShader: "varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vY=position.y; gl_Position=projectionMatrix*mv; }",
      fragmentShader: "uniform vec3 uTint; uniform vec3 uRim; uniform vec3 uRim2; uniform float uA; varying vec3 vN; varying vec3 vV; varying float vY;" +
        "void main(){ float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.2); vec3 rim=mix(uRim2,uRim,smoothstep(0.2,1.6,vY));" +
        " vec3 c=uTint*0.35+rim*f*1.25; float a=(0.06+0.62*f)*uA; gl_FragColor=vec4(c*a,a); }",
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide
    });
  }
  function body3d(canvas, overlay, opts) {
    opts = opts || {};
    var th = THEMES[opts.theme] || THEMES.neon, status = opts.status || {};
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = canvas.clientWidth || 360, H = canvas.clientHeight || 460;
    var r = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, premultipliedAlpha: true });
    r.setPixelRatio(dpr); r.setSize(W, H, false); r.outputEncoding = T.sRGBEncoding;
    var scene = new T.Scene();
    var cam = new T.PerspectiveCamera(23, W / H, 0.1, 40); cam.position.set(0, 0.93, 4.55); cam.lookAt(0, 0.9, 0);
    var key = new T.DirectionalLight(0xffffff, 1.5); key.position.set(-1.4, 2.6, 2.6); scene.add(key);
    var fill = new T.DirectionalLight(0xffffff, 0.45); fill.position.set(2, 0.6, 2.2); scene.add(fill);
    var rimL = new T.DirectionalLight(th.rim, 1.6); rimL.position.set(-2.5, 1.5, -2.2); scene.add(rimL);
    var rimR = new T.DirectionalLight(th.rim2 || th.rim, 1.6); rimR.position.set(2.5, 1.2, -2.2); scene.add(rimR);
    scene.add(new T.HemisphereLight(0xC8D2E8, 0x1a1a24, 0.55));
    var lin = function (c) { return new T.Color(c).convertSRGBToLinear(); };
    var neutral, stMat = {}, forge = !!th.forge;
    if (forge) {
      // Fonderie : statue de fonte ; un muscle qui progresse rougeoie comme du métal en fusion, un muscle délaissé reste de l'acier froid
      scene.environment = envFor(r, false);
      key.color.set(0xffe2c4); rimL.color.set(0xff9a50); rimR.color.set(0xff7a2a); rimR.intensity = 2.2; fill.intensity = 0.3;
      neutral = new T.MeshStandardMaterial({ color: lin("#3a3633"), metalness: 0.85, roughness: 0.42, envMapIntensity: 0.6 });
      stMat.up = new T.MeshStandardMaterial({ color: lin("#ff9a3c"), emissive: lin("#ff6a00"), emissiveIntensity: 1.5, metalness: 0.3, roughness: 0.5 });
      stMat.flat = new T.MeshStandardMaterial({ color: lin("#4a2414"), emissive: lin("#9a330c"), emissiveIntensity: 0.35, metalness: 0.7, roughness: 0.42, envMapIntensity: 0.6 });
      stMat.low = new T.MeshStandardMaterial({ color: lin("#4a5560"), metalness: 0.9, roughness: 0.35, envMapIntensity: 0.9 });
    } else {
      neutral = new T.MeshStandardMaterial({ color: lin(th.muscle3d || "#5E6178"), roughness: 0.55, metalness: 0.02 });
      ["up", "flat", "low"].forEach(function (k) { stMat[k] = new T.MeshStandardMaterial({ color: lin(STATUS[k]), emissive: lin(STATUS[k]), emissiveIntensity: 0.12, roughness: 0.5, metalness: 0.02 }); });
    }
    var glass = glassMat(th);
    var spinner = new T.Group(); scene.add(spinner);
    var fig = new T.Group(); spinner.add(fig);
    var anchors = [], ready = false, failed = null;
    // halo derrière le corps
    var hc = document.createElement("canvas"); hc.width = hc.height = 256; var hg = hc.getContext("2d");
    var grd = hg.createRadialGradient(128, 128, 0, 128, 128, 128); grd.addColorStop(0, th.halo); grd.addColorStop(0.4, th.halo + "55"); grd.addColorStop(1, th.halo + "00");
    hg.fillStyle = grd; hg.fillRect(0, 0, 256, 256);
    var halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(hc), transparent: true, opacity: 0, depthWrite: false }));
    halo.scale.set(2.4, 3.1, 1); halo.position.set(0, 0.95, -1.2); scene.add(halo);
    loadGLB(opts.url).then(function (g) {
      var root = g.scene.clone(true); fig.add(root); root.updateMatrixWorld(true);
      var c = new T.Vector3(), box = new T.Box3();
      root.traverse(function (o) {
        if (!o.isMesh) return; var nm = o.name || (o.parent && o.parent.name) || "", k = nm.replace(/_[lrc]$/, "");
        if (k === "skin") { o.material = glass; o.renderOrder = 10; return; }
        o.material = status[k] ? stMat[status[k]] : neutral;
        if (k !== "other") {
          box.setFromObject(o); box.getCenter(c); var loc = root.worldToLocal(c.clone());
          // direction vers l'extérieur : normale moyenne du muscle (sert à savoir s'il est tourné vers toi)
          var na = o.geometry.attributes.normal, avg = new T.Vector3(), tmp = new T.Vector3(), step = Math.max(1, Math.floor(na.count / 400));
          for (var i = 0; i < na.count; i += step) avg.add(tmp.fromBufferAttribute(na, i));
          avg.transformDirection(o.matrixWorld); if (avg.lengthSq() < 1e-6) avg.set(loc.x, 0, loc.z - 0.05);
          anchors.push({ grp: k, local: loc, out: avg.normalize() });
        }
      });
      // pour une zone formée de plusieurs morceaux éloignés (ex. trapèzes), on garde le centre de chaque côté
      ready = true;
    }).catch(function (e) { failed = e; if (opts.onError) opts.onError(e); });

    var POSES = { air: { ry: 0.32, y: 0.07, bob: 1 }, face: { ry: 0.18, y: 0, bob: 0 }, profil: { ry: Math.PI / 2 - 0.15, y: 0, bob: 0 }, dos: { ry: Math.PI + 0.18, y: 0, bob: 0 } };
    var tgt = Object.assign({}, POSES[opts.pose] || POSES.air), cur = { ry: tgt.ry - 1.4, y: tgt.y, bob: tgt.bob };
    var spin = 0, vel = 0, drag = null, t0 = performance.now(), revealAt = opts.delay == null ? 0.2 : opts.delay, reveal = 0, readyAt = null;
    var ctx = overlay ? overlay.getContext("2d") : null;
    if (overlay) { overlay.width = W * dpr; overlay.height = H * dpr; ctx.scale(dpr, dpr); }
    var labels = opts.labels || [], shown = {}, v = new T.Vector3(), q = new T.Quaternion();
    function proj(p) { var a = p.clone().project(cam); return { x: (a.x + 1) / 2 * W, y: (1 - a.y) / 2 * H }; }
    function drawOverlay(alpha, lift) {
      if (!ctx) return; ctx.clearRect(0, 0, W, H);
      var f = proj(new T.Vector3(0, 0, 0)), rad = Math.max(40, 110 - lift * 300);
      var gs = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad); gs.addColorStop(0, th.shadow || "rgba(0,0,0,.5)"); gs.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save(); ctx.globalAlpha = Math.min(1, reveal * 1.5); ctx.translate(f.x, f.y); ctx.scale(1, 0.2); ctx.translate(-f.x, -f.y); ctx.fillStyle = gs; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, 7); ctx.fill(); ctx.restore();
      if (alpha <= 0.01 || !ready) return;
      var camDir = new T.Vector3(), items = [], wq = fig.getWorldQuaternion(q);
      labels.forEach(function (lb) {
        var best = null, bd = -2;
        anchors.forEach(function (a) { if (a.grp !== lb.id) return; fig.localToWorld(v.copy(a.local)); var o = a.out.clone().applyQuaternion(wq);
          camDir.copy(cam.position).sub(v).normalize(); var d = o.dot(camDir), pr = proj(v);
          if (d > bd + 0.02 || (Math.abs(d - bd) <= 0.02 && best && Math.abs(pr.x - W / 2) > Math.abs(best.x - W / 2))) { bd = d; best = pr; } });
        var target = best && bd > 0.42 ? 1 : 0; shown[lb.id] = (shown[lb.id] || 0) + (target - (shown[lb.id] || 0)) * 0.14;
        var a = alpha * shown[lb.id]; if (!best || a < 0.02) return;
        items.push({ lb: lb, p: best, a: a, side: best.x > W / 2 ? 1 : -1, ty: best.y });
      });
      [1, -1].forEach(function (sd) {
        var L = items.filter(function (it) { return it.side === sd; }).sort(function (x, y) { return x.ty - y.ty; });
        for (var i = 1; i < L.length; i++) if (L[i].ty - L[i - 1].ty < 46) L[i].ty = L[i - 1].ty + 46;
        var over = L.length ? L[L.length - 1].ty - (H - 30) : 0; if (over > 0) L.forEach(function (it) { it.ty -= over; });
      });
      items.forEach(function (it) {
        var lb = it.lb, best = it.p, a = it.a, sd = it.side, tx = sd > 0 ? W - 6 : 6, ty = it.ty, col = (th.statusCols || STATUS)[status[lb.id] || "flat"];
        ctx.globalAlpha = a; ctx.strokeStyle = th.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(best.x, best.y); ctx.lineTo(best.x + sd * 14 * a, ty); ctx.lineTo(tx - sd * (1 - a) * 30, ty); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(best.x, best.y, 2.6, 0, 7); ctx.fill();
        ctx.textAlign = sd > 0 ? "right" : "left"; ctx.textBaseline = "alphabetic";
        ctx.fillStyle = th.text; ctx.font = (th.numW || 600) + " " + (th.numSize || 17) + "px '" + th.font + "', sans-serif"; ctx.fillText(lb.v, tx, ty - 5);
        if (lb.d) { var w1 = ctx.measureText(lb.v).width; ctx.fillStyle = col; ctx.font = "600 11px Inter, sans-serif"; ctx.fillText(lb.d, sd > 0 ? tx - w1 - 6 : tx + w1 + 6, ty - 6); }
        ctx.textBaseline = "top"; ctx.fillStyle = th.mute; ctx.font = "500 11px Inter, sans-serif"; ctx.fillText(lb.n, tx, ty + 4);
        ctx.globalAlpha = 1;
      });
    }
    var raf = 0, alive = true;
    function ease(x) { return 1 - Math.pow(1 - x, 3); }
    function frame(now) {
      if (!alive) return; raf = requestAnimationFrame(frame);
      var t = (now - t0) / 1000, rm = reduce(), k = rm ? 1 : 0.06;
      if (ready && readyAt == null) readyAt = t;
      cur.y += (tgt.y - cur.y) * k; cur.bob += (tgt.bob - cur.bob) * k; cur.ry += (tgt.ry - cur.ry) * (rm ? 1 : 0.05);
      if (!drag) { spin += vel; vel *= 0.93; }
      reveal = !ready ? 0 : rm ? 1 : Math.max(0, Math.min(1, (t - Math.max(revealAt, readyAt)) / 1.6));
      var e = ease(reveal), bob = rm ? 0 : Math.sin(t * 1.15) * 0.028 * cur.bob;
      spinner.rotation.y = cur.ry + spin + (rm || drag ? 0 : Math.sin(t * 0.45) * 0.05 * (0.4 + cur.bob));
      spinner.position.y = cur.y + bob - (1 - e) * 0.2; spinner.rotation.z = rm ? 0 : Math.sin(t * 0.8) * 0.01 * cur.bob;
      fig.scale.setScalar(0.95 + 0.05 * e);
      glass.uniforms.uA.value = e;
      neutral.opacity = 1; [neutral, stMat.up, stMat.flat, stMat.low].forEach(function (m) { m.transparent = e < 1; m.opacity = Math.min(1, e * 1.4); });
      if (forge) { stMat.up.emissiveIntensity = 1.45 + (rm ? 0 : 0.25 * Math.sin(t * 1.9)); stMat.flat.emissiveIntensity = 0.33 + (rm ? 0 : 0.08 * Math.sin(t * 1.4 + 1)); }
      else ["up", "flat", "low"].forEach(function (s, i) { stMat[s].emissiveIntensity = 0.1 + (rm ? 0 : 0.06 * Math.sin(t * 2.2 + i)); });
      halo.material.opacity = e * (0.2 + 0.05 * Math.sin(t * 1.3)) * (th.haloAmt || 1);
      r.render(scene, cam);
      drawOverlay(Math.max(0, (reveal - 0.6) / 0.4), Math.max(0, cur.y + bob));
    }
    raf = requestAnimationFrame(frame);
    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", function (e) { drag = { lx: e.clientX }; vel = 0; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} });
    canvas.addEventListener("pointermove", function (e) { if (!drag) return; var d = (e.clientX - drag.lx) / 85; spin += d; vel = d; drag.lx = e.clientX; });
    var stop = function () { drag = null; }; canvas.addEventListener("pointerup", stop); canvas.addEventListener("pointercancel", stop);
    return {
      pause: function () { cancelAnimationFrame(raf); raf = 0; },
      resume: function () { if (!raf && alive) raf = requestAnimationFrame(frame); },
      setPose: function (p) { var P = POSES[p] || POSES.air, now = cur.ry + spin, base = Math.round((now - P.ry) / (2 * Math.PI)) * 2 * Math.PI; cur.ry = now; spin = 0; vel = 0; tgt = Object.assign({}, P, { ry: P.ry + base }); },
      replay: function (d) { revealAt = (performance.now() - t0) / 1000 + (d || 0); readyAt = null; },
      dispose: function () { alive = false; cancelAnimationFrame(raf); r.dispose(); }
    };
  }

  /* ───────────── Les haltères ───────────── */
  function envFor(r, light) {
    var pm = new T.PMREMGenerator(r), s = new T.Scene();
    s.background = new T.Color(light ? 0x9a9690 : 0x151515);
    var g = new T.BoxGeometry(1, 1, 1);
    [[0, 6, 0, 8, 0.2, 8, 3.2], [-5, 2, 2, 0.2, 4, 6, 1.6], [5, 1, -2, 0.2, 3, 5, 0.8], [0, 2, -6, 8, 3, 0.2, 0.6]].forEach(function (b) {
      var m = new T.Mesh(g, new T.MeshBasicMaterial({ color: new T.Color(1, 1, 1).multiplyScalar(b[6]) })); m.position.set(b[0], b[1], b[2]); m.scale.set(b[3], b[4], b[5]); s.add(m); });
    var t = pm.fromScene(s, 0.04).texture; pm.dispose(); return t;
  }
  function noiseTex(c1, c2, rust) {
    var c = document.createElement("canvas"); c.width = c.height = 256; var g = c.getContext("2d");
    g.fillStyle = c1; g.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? c2 : "rgba(0,0,0,.25)"; g.globalAlpha = Math.random() * 0.35; var s = Math.random() * 3 + 0.5; g.fillRect(Math.random() * 256, Math.random() * 256, s, s); }
    if (rust) for (var j = 0; j < 90; j++) { g.fillStyle = "#6b3b22"; g.globalAlpha = Math.random() * 0.35; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 9 + 2, 0, 7); g.fill(); }
    g.globalAlpha = 1; var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  }
  function knurl() {
    var c = document.createElement("canvas"); c.width = 64; c.height = 64; var g = c.getContext("2d");
    g.fillStyle = "#c9ccce"; g.fillRect(0, 0, 64, 64); g.strokeStyle = "#7d8285"; g.lineWidth = 1.4;
    for (var i = -64; i < 128; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 6); return t;
  }
  function dumbbell(mats) {
    var g = new T.Group();
    var handle = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 0.34, 32), mats.chrome); handle.rotation.z = Math.PI / 2; g.add(handle);
    var grip = new T.Mesh(new T.CylinderGeometry(0.034, 0.034, 0.2, 32), mats.knurl); grip.rotation.z = Math.PI / 2; g.add(grip);
    [1, -1].forEach(function (s) {
      var x = 0.13; var radii = [0.145, 0.14, 0.13, 0.115];
      radii.forEach(function (rr, i) {
        var p = new T.Mesh(new T.CylinderGeometry(rr, rr, 0.034, 64, 1, false), mats.iron); p.rotation.z = Math.PI / 2; p.position.x = s * (x + i * 0.037); g.add(p);
        var lip = new T.Mesh(new T.TorusGeometry(rr - 0.004, 0.006, 10, 64), mats.iron); lip.rotation.y = Math.PI / 2; lip.position.x = s * (x + i * 0.037 + 0.017); g.add(lip);
      });
      var cap = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.03, 32), mats.chrome); cap.rotation.z = Math.PI / 2; cap.position.x = s * (x + 4 * 0.037 - 0.005); g.add(cap);
    });
    return g;
  }
  function bells(canvas, opts) {
    opts = opts || {};
    var th = THEMES[opts.theme] || THEMES.atelier, light = opts.theme === "craie";
    var dpr = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth || 360, H = canvas.clientHeight || 170;
    var r = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); r.setPixelRatio(dpr); r.setSize(W, H, false);
    r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = light ? 1.0 : 1.15;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    var scene = new T.Scene(); scene.environment = envFor(r, light);
    var cam = new T.PerspectiveCamera(30, W / H, 0.1, 30); cam.position.set(0, 1.25, 1.75); cam.lookAt(0, 0.04, 0);
    var key = new T.DirectionalLight(0xffffff, light ? 1.4 : 2.2); key.position.set(-1.2, 2.4, 1.2); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -1.5; key.shadow.camera.right = 1.5; key.shadow.camera.top = 1; key.shadow.camera.bottom = -1; key.shadow.radius = 6; scene.add(key);
    scene.add(new T.AmbientLight(0xffffff, light ? 0.5 : 0.15));
    var mats = {
      iron: new T.MeshStandardMaterial({ color: light ? 0x2b2b2b : 0x1d1d1d, metalness: 0.75, roughness: 0.62, map: noiseTex("#3a3836", "#8a7d70", true) }),
      chrome: new T.MeshStandardMaterial({ color: 0xd9dcdf, metalness: 1, roughness: 0.18 }),
      knurl: new T.MeshStandardMaterial({ color: 0xc0c4c7, metalness: 1, roughness: 0.42, map: knurl() })
    };
    var floor = new T.Mesh(new T.PlaneGeometry(8, 4), new T.ShadowMaterial({ opacity: light ? 0.22 : 0.55 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    var n = opts.count || 3, done = opts.done || 0, items = [];
    for (var i = 0; i < n; i++) {
      var x = (i - (n - 1) / 2) * 0.72;
      if (i < done) {
        var d = dumbbell(mats); d.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        d.position.set(x, 1.4, 0); d.rotation.set(0, (i % 2 ? -0.35 : 0.3), 0); scene.add(d);
        items.push({ g: d, x: x, y: 1.4, vy: 0, delay: 0.25 + i * 0.22, rest: 0.145, landed: false, spin: (Math.random() - 0.5) * 0.6 });
      } else {
        // emplacement vide : l'empreinte au sol
        var ghost = new T.Mesh(new T.RingGeometry(0.13, 0.136, 64), new T.MeshBasicMaterial({ color: th.mute, transparent: true, opacity: 0.6 }));
        ghost.rotation.x = -Math.PI / 2; ghost.scale.set(2.3, 0.9, 1); ghost.material.opacity = 0.35; ghost.position.set(x, 0.002, 0); scene.add(ghost);
      }
    }
    var t0 = performance.now(), alive = true, raf = 0;
    function frame(now) {
      if (!alive) return; raf = requestAnimationFrame(frame);
      var t = (now - t0) / 1000;
      items.forEach(function (it) {
        if (reduce()) { it.g.position.y = it.rest; it.g.rotation.x = 0; return; }
        if (t < it.delay) return;
        if (!it.landed) { it.vy -= 0.012; it.y += it.vy; it.g.rotation.x += it.spin * 0.04;
          if (it.y <= it.rest) { it.y = it.rest; it.vy = -it.vy * 0.32; it.spin *= 0.4; if (Math.abs(it.vy) < 0.006) { it.landed = true; it.vy = 0; } } }
        it.g.rotation.x *= 0.9; it.g.position.y = it.y;
      });
      scene.rotation.y = reduce() ? 0 : Math.sin(t * 0.3) * 0.05;
      r.render(scene, cam);
    }
    raf = requestAnimationFrame(frame);
    return { pause: function () { cancelAnimationFrame(raf); raf = 0; }, resume: function () { if (!raf && alive) raf = requestAnimationFrame(frame); }, dispose: function () { alive = false; cancelAnimationFrame(raf); r.dispose(); } };
  }

  window.Fonte3D = { body: body, body3d: body3d, bells: bells, STATUS: STATUS };
})();
