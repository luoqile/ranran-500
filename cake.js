/* ==========================================================
   500 天庆祝舞台 · 粒子版 v2（暖色小熊虫风）
   流程：粒子汇聚成 3 层蛋糕（拍立得小照片浮在两侧）
        → 按住/点/麦克风吹气 → 蜡烛错峰熄灭、冒烟
        → 【烟花过场】蛋糕粒子向上炸成 6 团烟花、旁边的小照片像烟花一样向上飞散
        → 快速闪光过场（金白闪光 + 镜头轻推）
        → 烟花粒子旋转汇聚成金色粒子字「500 / 天快乐」
        → 12 张照片绕成环形画廊
   手势：蛋糕态 单指拖拽旋转 / 双指捏合缩放（桌面滚轮缩放）；按住不动 0.2s 开始吹气，轻点=吹一口；
         文字与画廊态 单指拖拽转动画廊 / 双指捏合放大画廊，捏到足够大 -> 进入手指附近那张照片（点照片也可）
   ========================================================== */
(function () {
  "use strict";
  var stage = null, canvas = null, renderer = null, scene = null, camera = null;
  var root3 = null, cakeGeo = null, cakeMat = null, cakePts = null;
  var flames = [], flameOut = [0, 0, 0, 0, 0];
  var dustPts = null, ringPts = null;
  var glOk = false, glTried = false;
  var raf = 0, lastT = 0, timeT = 0, openT = 0, orbitT = 0;
  var phase = "idle";                    // ignite | ready | out | fire | morph | final
  var blown = false, pressing = false, pressTimer = 0;
  var uMorph = 0, uFire = 0, uShift = 0, blowLerp = 0, blowTarget = 0;
  var camZ = 6.4, camZoom = 1, dragYaw = 0;
  var galleryZoom = 1, orbitOffset = 0;
  // 文字放大（手势缩放对象是「500 / 天快乐」粒子字，而不是照片）
  var textZoom = 1, textZoomT = 1, textFade = 1, textFadeT = 1, ringZoom = 1, ringZoomT = 1, textYaw = 0, zooming = false;
  var timers = [];
  var closeTimer = 0, closing = false, lastAgainAt = 0;
  var plushApi = null, plushPtrActive = false, lastPlushTouchAt = 0;
  var isMobile = window.innerWidth < 520;
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  var elSub, elBug, elBubble, elTip, elFinal, elPhotos, elSmoke, elMic, elLightbox, elLightboxImg, elLightboxCap, elClose, elAgain, elDone, elFallback, elFlash;
  var photoEls = [], photoPos = [], photos = [], photoMode = "off", lightboxOn = false, lightboxIdx = -1;
  var floatT0 = 0, orbitShown = false;

  var PAL = {
    cream: [1.0, 0.93, 0.76], paper: [1.0, 0.99, 0.95], butter: [1.0, 0.79, 0.22],
    butterHi: [1.0, 0.87, 0.45], peach: [1.0, 0.7, 0.42], blush: [1.0, 0.56, 0.46],
    crown: [0.95, 0.38, 0.28], leaf: [0.42, 0.78, 0.46], cocoa: [0.29, 0.18, 0.106]
  };
  var FIRE_COLORS = [PAL.paper, PAL.butter, PAL.butterHi, PAL.blush, PAL.peach, PAL.crown, PAL.leaf, PAL.paper, PAL.butter];

  var PET_LINES = [
    "呜哇——是我呀！你们俩一起养的小熊虫，今天也吃得饱饱的～",
    "爸爸刚才又偷偷看妈妈了，被我抓到了！",
    "我可是你们共同养的小宠物，要天天摸摸我才行！",
    "蛋糕是爸爸订的，夸奖都归妈妈，嘿嘿～",
    "摸摸头可以，摸肚子要加一条小鱼干！",
    "500 天啦！蜡烛我数过了，五根，一根都不许少吹！",
    "谁先吃第一口呀？我建议你们俩一起～",
    "哼，今天我可不躺平了，我要负责端蛋糕！",
    "这些粒子可都是奶油味的，不许偷吃哦～",
    "我到底是熊还是虫呀？不管啦，反正你们俩都爱我～"
  ];
  var lines = [], lineIdx = -1, bubbleTimer = 0;

  function $(s) { return stage ? stage.querySelector(s) : null; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInOutCubic(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ---------------- DOM ---------------- */
  function build() {
    stage = document.createElement("div");
    stage.className = "px-stage";
    stage.id = "cakeStage";
    stage.hidden = true;
    stage.setAttribute("role", "dialog");
    stage.setAttribute("aria-modal", "true");
    stage.setAttribute("aria-label", "500 天粒子蛋糕");
    stage.innerHTML =
      '<canvas class="px-canvas" id="pxCanvas" tabindex="0" role="img" aria-label="粒子蛋糕：拖动旋转、双指缩放、按住或点击吹蜡烛"></canvas>' +
      '<div class="px-vignette" aria-hidden="true"></div>' +
      '<div class="px-flash" id="pxFlash" aria-hidden="true"></div>' +
      '<div class="px-head">' +
        '<p class="px-kicker">信收好了 · 给你们的 500 天</p>' +
        '<p class="px-sub" id="pxSub">小熊虫把蛋糕端来啦</p>' +
      '</div>' +
      '<button class="px-close" id="pxClose" type="button" aria-label="收起蛋糕画面">×</button>' +
      '<div class="px-smoke" id="pxSmoke" aria-hidden="true"></div>' +
      '<div class="px-text-fallback" id="pxFallback" aria-hidden="true"><b>500</b><span>天快乐</span></div>' +
      '<div class="px-photos" id="pxPhotos" aria-hidden="true"></div>' +
      '<div class="px-bug" id="pxBug" role="button" tabindex="0" aria-label="摸摸小熊虫，它会说话">' +
        '<div class="px-bug-inner"><img src="mascot/bug-wave.webp" alt="小熊虫" width="600" height="614"></div>' +
        '<div class="px-bubble" id="pxBubble" aria-live="polite"></div>' +
      '</div>' +
      '<div class="px-plush-ui" id="pxPlushUI" hidden>' +
        '<div class="px-plush-bubble" id="pxPlushBubble" aria-live="polite"></div>' +
        '<div class="px-plush-charge" id="pxPlushCharge" hidden><i></i></div>' +
      '</div>' +
      '<button class="px-mic" id="pxMic" type="button" hidden>用麦克风吹气</button>' +
      '<div class="px-tip" id="pxTip">按住蛋糕吹气 · 也可以直接点一下 · 拖动旋转 / 双指缩放</div>' +
      '<div class="px-final" id="pxFinal">' +
        '<p class="px-final-t">呼——蜡烛吹灭啦 · <b>500 天快乐</b></p>' +
        '<div class="px-final-actions">' +
          '<button class="btn small" id="pxAgain" type="button">再吹一次</button>' +
          '<button class="btn ghost small" id="pxDone" type="button">收下蛋糕</button>' +
        '</div>' +
        '<p class="px-gallery-tip">拖动旋转文字 · 双指把「500 天快乐」放大，就会自动进入照片（点照片也可以）</p>' +
      '</div>' +
      '<div class="px-lightbox" id="pxLightbox" hidden>' +
        '<div class="px-lightbox-box">' +
          '<img id="pxLightboxImg" alt="">' +
          '<p class="px-lightbox-cap" id="pxLightboxCap"></p>' +
          '<button class="btn small" id="pxLightboxClose" type="button">收起来</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(stage);

    canvas = $("#pxCanvas");
    elSub = $("#pxSub"); elBug = $("#pxBug"); elBubble = $("#pxBubble"); elTip = $("#pxTip"); elFinal = $("#pxFinal");
    elPhotos = $("#pxPhotos"); elSmoke = $("#pxSmoke"); elMic = $("#pxMic"); elFlash = $("#pxFlash");
    elLightbox = $("#pxLightbox"); elLightboxImg = $("#pxLightboxImg"); elLightboxCap = $("#pxLightboxCap");
    elClose = $("#pxClose"); elAgain = $("#pxAgain"); elDone = $("#pxDone"); elFallback = $("#pxFallback");

    var D = window.DATA || {};
    (D.stations || []).forEach(function (st) {
      (st.photos || []).forEach(function (src) {
        photos.push({ src: src, name: st.name + (st.sub ? " · " + st.sub : ""), caption: st.caption || "", date: st.date || "" });
      });
    });
    if (!photos.length) photos.push({ src: "mascot/bug-wave.webp", name: "我们", caption: "", date: "" });
    elPhotos.innerHTML = photos.map(function (p, i) {
      return '<button class="px-photo" type="button" data-i="' + i + '" tabindex="-1" aria-label="看照片：' + p.name + '">' +
        '<img src="' + p.src + '" alt="" decoding="async"></button>';
    }).join("");

    elBug.addEventListener("click", poke);
    elBug.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); poke(); } });
    elClose.addEventListener("click", close);
    elAgain.addEventListener("click", function () { var n = Date.now(); if (n - lastAgainAt < 900) return; lastAgainAt = n; open(true); });
    elDone.addEventListener("click", close);
    elMic.addEventListener("click", toggleMic);
    $("#pxLightboxClose").addEventListener("click", closeLightbox);
    elLightbox.addEventListener("click", function (e) { if (e.target === elLightbox) closeLightbox(); });
    elPhotos.addEventListener("click", function (e) {
      var b = e.target.closest(".px-photo");
      if (!b) return;
      if (dragMoved > 8) { dragMoved = 0; return; }   // 刚拖过画廊，不算点照片
      openLightbox(parseInt(b.getAttribute("data-i"), 10));
    });

    // 手势（指针）事件
    stage.addEventListener("pointerdown", onStagePlushCapture, true);
    stage.addEventListener("click", onStagePlushCapture, true);
    stage.addEventListener("pointermove", onStagePlushMoveUp, true);
    stage.addEventListener("pointerup", onStagePlushMoveUp, true);
    stage.addEventListener("pointercancel", onStagePlushMoveUp, true);
    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    stage.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && phase === "ready" && !blown) { e.preventDefault(); quickBlow(); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !stage || stage.hidden) return;
      if (lightboxOn) closeLightbox();
      else if (!stage.classList.contains("px-leaving")) close();
    });
    window.addEventListener("resize", function () { if (glOk) resize(); });
  }

  function setSub(t) { if (elSub) elSub.textContent = t; }
  function say(text, hold) {
    if (!elBubble) return;
    elBubble.textContent = text;
    elBubble.classList.add("show");
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { elBubble.classList.remove("show"); bubbleTimer = 0; }, hold || 2800);
  }
  function hideBubble() { if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } if (elBubble) elBubble.classList.remove("show"); }
  function poke() {
    if (!lines.length) lines = shuffle(PET_LINES.slice());
    lineIdx = (lineIdx + 1) % lines.length;
    elBug.classList.remove("is-poked"); void elBug.offsetWidth; elBug.classList.add("is-poked");
    setTimeout(function () { if (elBug) elBug.classList.remove("is-poked"); }, 480);
    say(lines[lineIdx]);
    vibrate(12);
  }

  /* ---------------- Three.js ---------------- */
  function initGL() {
    if (glTried) return glOk;
    glTried = true;
    if (!window.THREE || !canvas) return false;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" }); }
    catch (e) { return false; }
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);
    camera.position.set(0, 0.55, camZ);
    camera.lookAt(0, 0.22, 0);
    root3 = new THREE.Group();
    scene.add(root3);
    buildNebula(); buildDust(); buildCake(); buildFlames();
    glOk = true;
      canvas.addEventListener('webglcontextlost', onContextLost, false);
    resize();
    return true;
  }

  function radialTexture(stops) {
    var c = document.createElement("canvas"); c.width = c.height = 128;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function buildNebula() {
    var sprites = [
      { c: "rgba(255,210,74,", x: -2.2, y: 0.6, z: -4.5, s: 10, o: 0.20 },
      { c: "rgba(255,159,138,", x: 2.3, y: -0.3, z: -5, s: 11, o: 0.18 },
      { c: "rgba(123,196,127,", x: 0.4, y: 1.7, z: -5.5, s: 9, o: 0.10 },
      { c: "rgba(255,244,214,", x: 0, y: 0.2, z: -3.2, s: 7, o: 0.12 }
    ];
    sprites.forEach(function (d) {
      var tex = radialTexture([[0, d.c + "0.9)"], [0.4, d.c + "0.35)"], [1, d.c + "0)"]]);
      var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: d.o, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
      var sp = new THREE.Sprite(mat);
      sp.position.set(d.x, d.y, d.z); sp.scale.set(d.s, d.s, 1);
      scene.add(sp);
    });
  }

  function buildDust() {
    var N = isMobile ? 380 : 620;
    var pos = new Float32Array(N * 3), seed = new Float32Array(N), col = new Float32Array(N * 3);
    var palette = [PAL.cream, PAL.butter, PAL.blush, PAL.paper, PAL.butterHi];
    for (var i = 0; i < N; i++) {
      var r = 5 + Math.random() * 10, th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1);
      var x = Math.sin(ph) * Math.cos(th) * r, y = Math.cos(ph) * r * 0.7 + 0.3, z = Math.sin(ph) * Math.sin(th) * r - 4;
      if (z > 0.5) z = -Math.abs(z) - 1;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      seed[i] = Math.random();
      var c = palette[Math.floor(Math.random() * palette.length)];
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        "uniform float uTime, uPR; attribute float aSeed; attribute vec3 aColor; varying vec3 vC; varying float vA;",
        "void main(){",
        "  vec3 p = position;",
        "  p.x += sin(uTime*0.12 + aSeed*30.0) * 0.25; p.y += sin(uTime*0.16 + aSeed*18.0) * 0.22;",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  gl_PointSize = (1.4 + aSeed*2.6) * (9.0 / max(2.0, -mv.z)) * uPR;",
        "  vC = aColor; vA = 0.35 + 0.65 * abs(sin(uTime * (0.6 + aSeed * 1.6) + aSeed * 30.0));",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vC; varying float vA;",
        "void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;",
        "  float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vC, a * vA * 0.85); }"
      ].join("\n")
    });
    dustPts = new THREE.Points(geo, mat);
    dustPts.frustumCulled = false;
    scene.add(dustPts);

    var R = isMobile ? 520 : 820;
    var rpos = new Float32Array(R * 3), rseed = new Float32Array(R), rcol = new Float32Array(R * 3);
    for (i = 0; i < R; i++) {
      var ring = i % 3, rad = [1.72, 2.05, 2.42][ring], ang = Math.random() * Math.PI * 2;
      var jit = (Math.random() - 0.5) * 0.09;
      rpos[i * 3] = Math.cos(ang) * (rad + jit);
      rpos[i * 3 + 1] = -1.16 - ring * 0.012 + (Math.random() - 0.5) * 0.02;
      rpos[i * 3 + 2] = Math.sin(ang) * (rad + jit);
      rseed[i] = Math.random();
      var cc = ring === 2 ? PAL.blush : (ring === 1 ? PAL.butterHi : PAL.butter);
      rcol[i * 3] = cc[0]; rcol[i * 3 + 1] = cc[1]; rcol[i * 3 + 2] = cc[2];
    }
    var rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute("position", new THREE.BufferAttribute(rpos, 3));
    rgeo.setAttribute("aSeed", new THREE.BufferAttribute(rseed, 1));
    rgeo.setAttribute("aColor", new THREE.BufferAttribute(rcol, 3));
    var rmat = mat.clone();
    rmat.uniforms = { uTime: { value: 0 }, uPR: { value: 1 } };
    ringPts = new THREE.Points(rgeo, rmat);
    ringPts.frustumCulled = false;
    scene.add(ringPts);
  }

  /* ---------------- 粒子蛋糕 + 烟花 + 文字目标 ---------------- */
  function buildCake() {
    var N = isMobile ? 7600 : 22000;
    var pos = new Float32Array(N * 3), from = new Float32Array(N * 3), to = new Float32Array(N * 3);
    var fire = new Float32Array(N * 3), delay = new Float32Array(N);
    var col = new Float32Array(N * 3), colTo = new Float32Array(N * 3), colFire = new Float32Array(N * 3), seed = new Float32Array(N);

    var tiers = [
      { r: 1.5, y0: -1.1, y1: -0.44, cA: PAL.butter, cB: PAL.butterHi },
      { r: 1.06, y0: -0.44, y1: 0.22, cA: PAL.peach, cB: PAL.cream },
      { r: 0.7, y0: 0.22, y1: 0.84, cA: PAL.cream, cB: PAL.paper }
    ];
    var beadsCols = [PAL.crown, PAL.blush, PAL.leaf, PAL.paper, PAL.butterHi, PAL.peach];
    var i = 0;
    function put(x, y, z, c) {
      if (i >= N) return;
      from[i * 3] = x; from[i * 3 + 1] = y; from[i * 3 + 2] = z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      i++;
    }
    var k;
    // 侧面
    var sideCount = Math.floor(N * 0.30);
    for (k = 0; k < sideCount; k++) {
      var t = tiers[k % 3];
      var th = Math.random() * Math.PI * 2, y = t.y0 + Math.random() * (t.y1 - t.y0);
      var rr = t.r * (0.97 + Math.sin((y - t.y0) * 3.2) * 0.025) + (Math.random() - 0.5) * 0.035;
      var c = lerp3(t.cA, t.cB, (y - t.y0) / (t.y1 - t.y0) * 0.85 + Math.random() * 0.15);
      if (Math.random() < 0.1) c = lerp3(c, PAL.paper, 0.7);
      put(Math.cos(th) * rr, y, Math.sin(th) * rr, c);
    }
    // 顶面
    var topCount = Math.floor(N * 0.12);
    for (k = 0; k < topCount; k++) {
      var tt = tiers[k % 3];
      var ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * tt.r * 0.95;
      put(Math.cos(ang) * rad, tt.y1 + 0.005 + Math.random() * 0.01, Math.sin(ang) * rad, lerp3(tt.cB, PAL.paper, 0.35 + Math.random() * 0.55));
    }
    // 糖霜滴边
    var dripCount = Math.floor(N * 0.18);
    for (k = 0; k < dripCount; k++) {
      var dt = tiers[k % 3], th2 = Math.random() * Math.PI * 2;
      var lobes = 9 + (k % 3) * 2;
      var drip = 0.09 + 0.12 * Math.abs(Math.sin(th2 * lobes + k * 0.37));
      put(Math.cos(th2) * (dt.r + 0.045 + (Math.random() - 0.5) * 0.03), dt.y1 - Math.random() * drip, Math.sin(th2) * (dt.r + 0.045), lerp3(PAL.paper, PAL.cream, Math.random() * 0.6));
    }
    // 彩糖珠
    var beadCount = Math.floor(N * 0.20);
    for (k = 0; k < beadCount; k++) {
      var bt = tiers[k % 3], nBeads = [26, 20, 14][k % 3];
      var bi = Math.floor(Math.random() * nBeads), ba = (bi / nBeads) * Math.PI * 2 + (Math.random() - 0.5) * 0.09;
      var br = bt.r + 0.1, bc = beadsCols[(bi + k) % beadsCols.length];
      var sp = 0.085;
      put(Math.cos(ba) * br + (Math.random() - 0.5) * sp, bt.y0 + 0.02 + (Math.random() - 0.5) * sp, Math.sin(ba) * br + (Math.random() - 0.5) * sp, bc);
    }
    // 5 根蜡烛
    var candleXs = [-0.46, -0.23, 0, 0.23, 0.46];
    var candCount = Math.floor(N * 0.08);
    for (k = 0; k < candCount; k++) {
      var ci = k % 5, cx = candleXs[ci];
      var cy = 0.86 + Math.random() * 0.32, cr = 0.05, ca = Math.random() * Math.PI * 2;
      var cc2 = ((Math.floor((cy - 0.86) / 0.07) + ci) % 2 === 0) ? PAL.butter : PAL.paper;
      if (Math.random() < 0.18) cc2 = PAL.crown;
      put(cx + Math.cos(ca) * cr, cy, Math.sin(ca) * cr, cc2);
    }
    // 底托
    var baseCount = Math.floor(N * 0.05);
    for (k = 0; k < baseCount; k++) {
      var ea = Math.random() * Math.PI * 2, er = 1.56 + Math.random() * 0.34;
      put(Math.cos(ea) * er, -1.11 + (Math.random() - 0.5) * 0.02, Math.sin(ea) * er, Math.random() < 0.5 ? PAL.paper : PAL.butterHi);
    }
    var dustEnd = Math.min(N, i + Math.floor(N * 0.07));
    while (i < dustEnd) {
      var da = Math.random() * Math.PI * 2, dr = 1.75 + Math.random() * 1.3, dh = (Math.random() - 0.5) * 2.6;
      put(Math.cos(da) * dr, dh * 0.55 + 0.15, Math.sin(da) * dr, lerp3(PAL.butterHi, PAL.blush, Math.random() * 0.6));
    }
    while (i < N) {   // 剩余用侧面补满
      var ft = tiers[i % 3], fth = Math.random() * Math.PI * 2, fy = ft.y0 + Math.random() * (ft.y1 - ft.y0);
      var fr = ft.r * (0.97 + Math.sin((fy - ft.y0) * 3.2) * 0.025) + (Math.random() - 0.5) * 0.035;
      put(Math.cos(fth) * fr, fy, Math.sin(fth) * fr, lerp3(ft.cA, ft.cB, (fy - ft.y0) / (ft.y1 - ft.y0)));
    }

    // 初始散点云
    for (k = 0; k < N; k++) {
      var a = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), rr2 = 2.2 + Math.random() * 2.8;
      pos[k * 3] = Math.sin(ph) * Math.cos(a) * rr2;
      pos[k * 3 + 1] = Math.cos(ph) * rr2 * 0.8 + 0.3;
      pos[k * 3 + 2] = Math.sin(ph) * Math.sin(a) * rr2 * 0.6;
      seed[k] = Math.random();
    }

    // 烟花目标：竖屏 4 团 / 横屏 6 团，每团一个主色系，按 aDelay 错峰绽放
    var aspect = (stage && stage.clientWidth && stage.clientHeight) ? stage.clientWidth / stage.clientHeight : (window.innerWidth / window.innerHeight);
    var hw = 2.33 * aspect;                         // 文字视角下可见半宽（相机 z=6.4）
    var portraitF = aspect < 0.85;
    var shellCount = portraitF ? 4 : 6;
    var shells = [], shellCols = [];
    var pals = [
      [PAL.butter, PAL.butterHi, PAL.paper],
      [PAL.blush, PAL.peach, PAL.paper],
      [PAL.paper, PAL.butterHi, PAL.cream],
      [PAL.crown, PAL.blush, PAL.butterHi],
      [PAL.leaf, PAL.butterHi, PAL.paper],
      [PAL.butter, PAL.peach, PAL.paper]
    ];
    var halfSpan = Math.min(hw * 0.62, 2.0);
    for (var s = 0; s < shellCount; s++) {
      var tx = (-halfSpan + (s / (shellCount - 1)) * halfSpan * 2) * (s % 2 ? 1 : 0.88);
      var ty = 1.2 + ((s * 41) % 10) / 10 * 0.78 + (s % 2 ? 0.3 : 0);
      shells.push([tx, ty, ((s % 3) - 1) * 0.3]);
      shellCols.push(pals[s % pals.length]);
    }
    for (k = 0; k < N; k++) {
      var si = k % shellCount, sh = shells[si];
      var u1 = Math.random() * 2 - 1, u2 = Math.random() * Math.PI * 2, u3 = Math.sqrt(Math.max(0, 1 - u1 * u1));
      var rad2 = (portraitF ? 0.2 : 0.28) + Math.pow(Math.random(), 0.7) * (portraitF ? 0.4 : 0.56);
      var fx = sh[0] + u3 * Math.cos(u2) * rad2;
      var fy = sh[1] + u1 * rad2 * 0.9;
      var fz = sh[2] + u3 * Math.sin(u2) * rad2 * 0.6;
      fire[k * 3] = clamp(fx, -hw * 0.96, hw * 0.96);
      fire[k * 3 + 1] = clamp(fy, -1.7, 2.45);
      fire[k * 3 + 2] = fz;
      delay[k] = si / shellCount + Math.random() * 0.08;
      var pal = shellCols[si];
      var fc = pal[Math.floor(Math.random() * pal.length)];
      colFire[k * 3] = fc[0]; colFire[k * 3 + 1] = fc[1]; colFire[k * 3 + 2] = fc[2];
    }

    // 文字目标
    var tPts = sampleText();
    var TW = tPts.w, TH = tPts.h;
    for (k = 0; k < N; k++) {
      var p = tPts.pts[k % tPts.pts.length];
      var jx = (k >= tPts.pts.length) ? (Math.random() - 0.5) * 0.035 : 0;
      var jy = (k >= tPts.pts.length) ? (Math.random() - 0.5) * 0.035 : 0;
      to[k * 3] = (p[0] - 0.5) * TW + jx;
      to[k * 3 + 1] = (0.5 - p[1]) * TH + jy + tPts.yOff;
      to[k * 3 + 2] = (Math.random() - 0.5) * 0.18;
      var tyn = clamp((p[1] - 0.12) / 0.76, 0, 1);
      var tc2 = lerp3(PAL.paper, PAL.butter, clamp(tyn * 1.25, 0, 1));
      if (p[1] > 0.62) tc2 = lerp3(PAL.butter, PAL.blush, (p[1] - 0.62) / 0.38);
      if (Math.random() < 0.06) tc2 = PAL.paper;
      colTo[k * 3] = tc2[0]; colTo[k * 3 + 1] = tc2[1]; colTo[k * 3 + 2] = tc2[2];
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aFrom", new THREE.BufferAttribute(from, 3));
    geo.setAttribute("aTo", new THREE.BufferAttribute(to, 3));
    geo.setAttribute("aFire", new THREE.BufferAttribute(fire, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aColorTo", new THREE.BufferAttribute(colTo, 3));
    geo.setAttribute("aColorFire", new THREE.BufferAttribute(colFire, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMorph: { value: 0 }, uFire: { value: 0 }, uShift: { value: 0 }, uSize: { value: isMobile ? 3.05 : 3.6 }, uPR: { value: 1 }, uFade: { value: 1 } },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        "uniform float uTime, uMorph, uFire, uShift, uSize, uPR, uFade;",
        "attribute vec3 aFrom, aTo, aFire, aColor, aColorTo, aColorFire; attribute float aSeed, aDelay;",
        "varying vec3 vC; varying float vA;",
        "void main(){",
        "  float m1 = smoothstep(0.0, 1.0, uMorph);",
        "  float m2 = smoothstep(0.0, 1.0, uShift);",
        "  vec3 swirl = vec3(sin(aSeed*31.0 + m1*6.0), cos(aSeed*23.0 + m1*5.0), sin(aSeed*17.0 + m1*4.0)) * 0.9 * sin(m1*3.14159);",
        "  vec3 p = mix(position, aFrom, m1) + swirl;",
        "  float fp = clamp((uFire - aDelay * 0.55) / 0.45, 0.0, 1.0);",
        "  float fe = 1.0 - pow(1.0 - fp, 3.0);",
        "  vec3 droop = vec3(0.0, -0.26 * (0.4 + aSeed), 0.0);",
        "  vec3 pf = mix(aFrom, aFire, fe) + droop * fp * fp;",
        "  pf.x += sin(fp * 3.14159) * sin(aSeed * 37.0) * 0.08;",
        "  float fMix = smoothstep(0.0, 0.02, uFire);",
        "  p = mix(p, pf, fMix);",
        "  vec3 swirl2 = vec3(sin(aSeed*37.0 + m2*7.0), cos(aSeed*29.0 + m2*6.0), sin(aSeed*19.0 + m2*5.0)) * 0.85 * sin(m2*3.14159);",
        "  vec3 pt = mix(aFire + droop, aTo, m2) + swirl2;",
        "  pt.y += sin(uTime*1.3 + aTo.x*4.0 + aSeed*8.0) * 0.022 * m2;",
        "  float sMix = smoothstep(0.0, 0.015, uShift);",
        "  p = mix(p, pt, sMix);",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float inFire = fMix * (1.0 - m2);",
        "  float tw = mix(0.74, 0.82, inFire) + 0.26 * sin(uTime * (1.6 + aSeed * 2.6) * (1.0 + inFire * 1.8) + aSeed * 50.0);",
        "  float burst = fp * (1.0 - fp) * 1.25 * inFire;",
        "  gl_PointSize = uSize * (0.55 + aSeed * 0.95) * (5.2 / max(1.0, -mv.z)) * uPR * (1.0 + m2 * 0.35) * (1.0 + burst);",
        "  vC = aColor;",
        "  vC = mix(vC, aColorFire, inFire);",
        "  vC = mix(vC, aColorTo, m2);",
        "  vA = smoothstep(0.0, 0.22, m1) * tw * (1.0 + inFire * 0.28) * uFade;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vC; varying float vA;",
        "void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;",
        "  float a = smoothstep(0.5, 0.05, d); a = pow(a, 1.5);",
        "  gl_FragColor = vec4(vC * (0.95 + a * 0.5), a * vA); }"
      ].join("\n")
    });
    cakeGeo = geo; cakeMat = mat;
    cakePts = new THREE.Points(geo, mat);
    cakePts.frustumCulled = false;
    root3.add(cakePts);
  }

  function sampleText() {
    var portrait = isMobile && window.innerHeight > window.innerWidth;
    var W, H, c = document.createElement("canvas"), x;
    if (portrait) {
      W = 480; H = 560; c.width = W; c.height = H; x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = '900 178px "Arial Black","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
      x.fillText("500", W / 2, 178);
      x.fillText("天快乐", W / 2, 408);
    } else {
      W = 1000; H = 260; c.width = W; c.height = H; x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = '900 168px "Arial Black","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
      x.fillText("500天快乐", W / 2, H / 2 + 6);
    }
    var d = x.getImageData(0, 0, W, H).data, pts = [], step = portrait ? 5 : 4;
    for (var yy = 0; yy < H; yy += step) for (var xx = 0; xx < W; xx += step) {
      if (d[(yy * W + xx) * 4 + 3] > 120) pts.push([xx, yy]);
    }
    var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    pts.forEach(function (p) { if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0]; if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1]; });
    var bw = Math.max(1, maxx - minx), bh = Math.max(1, maxy - miny);
    var norm = pts.map(function (p) { return [(p[0] - minx) / bw, (p[1] - miny) / bh]; });
    shuffle(norm);
    return { pts: norm, w: portrait ? 1.62 : 4.35, h: portrait ? 1.89 : 1.02, yOff: portrait ? 0.64 : 0.46 };
  }

  function buildFlames() {
    var candleXs = [-0.46, -0.23, 0, 0.23, 0.46];
    var N = isMobile ? 46 : 68;
    for (var ci = 0; ci < 5; ci++) {
      var pos = new Float32Array(N * 3), seed = new Float32Array(N);
      for (var i = 0; i < N; i++) {
        var a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 0.055;
        pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = Math.pow(Math.random(), 0.8); pos[i * 3 + 2] = Math.sin(a) * rr;
        seed[i] = Math.random();
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
      var mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uBlow: { value: 0 }, uOut: { value: 0 }, uSize: { value: isMobile ? 4.2 : 4.9 }, uPR: { value: 1 } },
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        vertexShader: [
          "uniform float uTime, uBlow, uOut, uSize, uPR; attribute float aSeed; varying float vA; varying float vT;",
          "void main(){",
          "  float t = position.y;",
          "  float wob = sin(uTime * (8.0 + aSeed * 5.0) + aSeed * 60.0);",
          "  float flick = 0.82 + 0.18 * sin(uTime * 12.0 + aSeed * 31.0);",
          "  float h = 0.42 * (0.8 + aSeed * 0.35) * flick * (1.0 - uOut * 0.92) * (1.0 - uBlow * 0.42);",
          "  float lean = wob * 0.05 * t * (1.0 + uBlow * 4.6) - uBlow * 0.26 * t * t;",
          "  vec3 p = vec3(position.x * (1.0 - t * 0.88) + lean, t * h, position.z * (1.0 - t * 0.88) - uBlow * 0.05 * t);",
          "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = uSize * (0.55 + aSeed * 0.75) * (1.5 - t * 0.7) * (4.4 / max(1.0, -mv.z)) * uPR;",
          "  vT = t; vA = (1.0 - smoothstep(0.72, 1.0, t)) * (1.0 - uOut) * (0.72 + 0.28 * flick);",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying float vA; varying float vT;",
          "void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;",
          "  float a = smoothstep(0.5, 0.08, d);",
          "  vec3 hot = vec3(1.0, 0.97, 0.82); vec3 mid = vec3(1.0, 0.82, 0.29); vec3 tip = vec3(0.95, 0.42, 0.31);",
          "  vec3 col = mix(hot, mid, smoothstep(0.0, 0.5, vT)); col = mix(col, tip, smoothstep(0.5, 1.0, vT));",
          "  gl_FragColor = vec4(col, a * vA); }"
        ].join("\n")
      });
      var pts = new THREE.Points(geo, mat);
      pts.position.set(candleXs[ci], 1.19, 0);
      pts.frustumCulled = false; pts.visible = false;
      root3.add(pts);
      var gt = radialTexture([[0, "rgba(255,225,150,0.95)"], [0.35, "rgba(255,180,90,0.5)"], [1, "rgba(255,140,60,0)"]]);
      var gm = new THREE.SpriteMaterial({ map: gt, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
      var glow = new THREE.Sprite(gm);
      glow.position.set(candleXs[ci], 1.39, 0); glow.scale.set(0.6, 0.82, 1); glow.visible = false;
      root3.add(glow);
      flames.push({ pts: pts, mat: mat, glow: glow, x: candleXs[ci] });
    }
  }

  /* ---------------- 尺寸：竖屏时把蛋糕整体拉远（文字阶段回到 6.4），保证完整入镜 ---------------- */
  function cakeViewZ() {
    var w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    var aspect = w / Math.max(1, h);
    var halfW = 2.33 * aspect;                      // z=6.4 时的可见半宽
    var fit = clamp(halfW * 0.84 / 1.72, 0.5, 1);  // 蛋糕最大半径约 1.72
    return 6.4 / fit;
  }
  function onContextLost(e) {
    e.preventDefault();
    /* 手机显存吃紧触发上下文丢失时：安全切到 DOM 文字模式，绝不闪退白屏 */
    glOk = false; stopLoop();
    if (plushApi) { try { plushApi.setActive(false); } catch (err) {} }
    stage.classList.remove('plush-on');
    stage.classList.add('is-fallback', 'is-final');
    document.body.classList.remove('ck-lock');
    setSub('手机显存有点满，已切到省电展示 · 可直接收下蛋糕');
  }
  function resize() {
    if (!glOk) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    var dpr = isMobile ? Math.min(1.35, window.devicePixelRatio || 1) : Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    cakeMat.uniforms.uPR.value = dpr;
    flames.forEach(function (f) { f.mat.uniforms.uPR.value = dpr; });
    dustPts.material.uniforms.uPR.value = dpr;
    ringPts.material.uniforms.uPR.value = dpr;
  }

  /* ---------------- 吹蜡烛 ---------------- */
  function beginBlow() {
    if (blown || phase !== "ready") return;
    pressing = true;
    stage.classList.remove("is-ready");
    stage.classList.add("is-blowing");
    blowTarget = 1;
    hideBubble();
    if (elMic) elMic.hidden = true;
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(function () { pressing = false; extinguish(); }, 1100);
  }
  function quickBlow() {
    if (blown || phase !== "ready") return;
    pressing = true; stage.classList.remove("is-ready"); stage.classList.add("is-blowing"); blowTarget = 1; hideBubble();
    if (elMic) elMic.hidden = true;
    setTimeout(function () { pressing = false; extinguish(); }, 170);
  }
  function cancelBlow() {
    if (!pressing || blown) return;
    pressing = false; blowTarget = 0;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    stage.classList.remove("is-blowing");
    if (phase === "ready") stage.classList.add("is-ready");
  }
  function blowUp() {
    if (!pressing || blown) return;
    pressing = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    extinguish();
  }

  function spawnSmoke(ci) {
    if (!elSmoke) return;
    var H = stage.clientHeight, W = stage.clientWidth;
    var unit = 0.2146 * H;
    var cx = W / 2 + flames[ci].x * unit * (6.4 / camZ);
    var cy = H / 2 - (1.24 - 0.2) * unit * (6.4 / camZ);
    for (var k = 0; k < 5; k++) {
      var w = document.createElement("i");
      w.className = "ck-puff" + (k >= 3 ? " big" : "");
      w.style.position = "absolute";
      w.style.left = (cx + (Math.random() * 8 - 4)) + "px";
      w.style.top = (cy + (Math.random() * 6 - 3)) + "px";
      var drift = (Math.random() * 46 - 23) + (k % 2 ? 8 : -8);
      w.style.setProperty("--dx", drift.toFixed(0) + "px");
      w.style.setProperty("--s", (0.55 + Math.random() * 0.55).toFixed(2));
      w.style.setProperty("--rot", (Math.random() * 50 - 25).toFixed(0) + "deg");
      w.style.setProperty("--d", (k * 130 + Math.random() * 90).toFixed(0) + "ms");
      w.style.setProperty("--dur", (1750 + Math.random() * 800).toFixed(0) + "ms");
      elSmoke.appendChild(w);
    }
    var big = document.createElement("i");
    big.className = "ck-puff plume";
    big.style.position = "absolute"; big.style.left = cx + "px"; big.style.top = (cy - 4) + "px";
    big.style.setProperty("--dx", (Math.random() * 34 - 17).toFixed(0) + "px");
    big.style.setProperty("--s", "1.5"); big.style.setProperty("--d", "120ms"); big.style.setProperty("--dur", "2500ms"); big.style.setProperty("--rot", "26deg");
    elSmoke.appendChild(big);
  }

  function extinguish() {
    if (blown) return;
    blown = true; pressing = false; phase = "out";
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    stopMic();
    stage.classList.remove("is-blowing", "is-ready");
    stage.classList.add("candles-out");
    if (elMic) elMic.hidden = true;
    hideBubble();
    vibrate([12, 36, 18]);
    say("呼——吹灭啦！");
    var order = shuffle([0, 1, 2, 3, 4]);
    order.forEach(function (ci, k) {
      timers.push(setTimeout(function () { flameOut[ci] = 1; spawnSmoke(ci); }, 60 + k * 86));
    });
    var doneAt = 60 + 4 * 86 + 220;
    timers.push(setTimeout(startFireworks, doneAt + 380));
  }

  /* ---------------- 烟花过场 → 快速闪光 → 粒子字 ---------------- */
  var fireT0 = 0;
  function startFireworks() {
    phase = "fire";
    setSub("绽放吧 —— 500 天");
    stage.classList.add("is-fire");
    fireT0 = performance.now();
    launchPhotoBurst();
    (function step() {
      if (phase !== "fire") return;
      var p = clamp((performance.now() - fireT0) / 1750, 0, 1);
      uFire = p;
      if (p < 1) timers.push(setTimeout(step, 30));
      else { timers.push(setTimeout(flashAndMorph, 180)); }
    })();
  }

  function flashAndMorph() {
    if (phase !== "fire") return;
    phase = "morph";
    stage.classList.remove("is-fire");
    stage.classList.add("is-flash");
    setSub("500 天快乐");
    vibrate([15, 40, 30]);
    timers.push(setTimeout(function () {
      photoMode = "off";
      stage.classList.remove("show-float", "show-burst");
      Array.prototype.forEach.call(elPhotos.children, function (el) { el.style.opacity = "0"; });
    }, 190));
    timers.push(setTimeout(function () { stage.classList.remove("is-flash"); }, 560));
    // 粒子字：烟花余烬旋转汇聚成字
    var t0 = performance.now();
    var dur = 2050;
    (function step() {
      if (phase !== "morph" && phase !== "final") return;
      var p = clamp((performance.now() - t0) / dur, 0, 1);
      uShift = easeInOutCubic(p);
      if (p < 1) timers.push(setTimeout(step, 30));
      else enterFinal();
    })();
    timers.push(setTimeout(showGallery, 980));
  }

  function showGallery() {
    orbitShown = true; orbitT = Date.now(); photoMode = "orbit"; ringZoom = 1; ringZoomT = 1;
    stage.classList.add("show-gallery");
  }
  /* 软体 3D 小熊虫：与蛋糕粒子共用同一个 WebGL 场景与上下文（杜绝双上下文显存闪退） */
  function syncPlush() {
    if (!stage) return;
    var wantPlush = (phase === "final" && !zooming && !lightboxOn && glOk);
    if (wantPlush && !plushApi && window.BugPlush && scene && camera) {
      try {
        plushApi = window.BugPlush.create({
          scene: scene, camera: camera, stage: stage, uiRoot: $("#pxPlushUI"),
          bubble: $("#pxPlushBubble"), charge: $("#pxPlushCharge"), galleryTip: $(".px-gallery-tip"),
          getCamDist: function () { return camera.position.z; }
        });
      } catch (e) { plushApi = null; }
    }
    if (plushApi) {
      plushApi.setActive(wantPlush);
      stage.classList.toggle("plush-on", wantPlush);
      if (!wantPlush) plushPtrActive = false;
    }
  }

  function enterFinal() {
    phase = "final";
    stage.classList.add("is-final");
    syncPlush();
    uShift = 1;
    say("500 天快乐！这些照片，都是我们走过的路～", 3800);
    vibrate([15, 40, 25]);
  }

  /* ---------------- 照片：浮在旁边 / 烟花式飞散 / 环形画廊 ---------------- */
  function photoFloatBase(i, W, H) {
    var side = (i % 2 === 0) ? -1 : 1;
    var k = Math.floor(i / 2);
    return {
      x: W * 0.5 + side * (W * 0.305 + (k % 2) * W * 0.085),
      y: H * (0.30 + k * 0.072),
      side: side, k: k
    };
  }
  function showFloatPhotos() {
    photoMode = "float"; floatT0 = timeT;
    stage.classList.add("show-float");
  }
  var burstParams = [];
  function launchPhotoBurst() {
    if (!photoEls.length) return;
    var W = stage.clientWidth, H = stage.clientHeight, now = performance.now();
    burstParams = photoEls.map(function (el, i) {
      var b = photoFloatBase(i, W, H);
      return {
        x0: b.x, y0: b.y, side: b.side,
        vx: b.side * (30 + Math.random() * 90) + (b.x - W * 0.5) * 0.28,
        vy: -(330 + Math.random() * 240),
        spin: b.side * (120 + Math.random() * 220),
        rot0: b.side * 6,
        start: now + i * 48
      };
    });
    photoMode = "burst";
    stage.classList.remove("show-float");
    stage.classList.add("show-burst");
  }

  function layoutPhotos(t) {
    if (photoMode === "off" || !photoEls.length) return;
    var W = stage.clientWidth, H = stage.clientHeight;
    var n = photoEls.length, i, el, tr, op, z;
    if (photoMode === "float") {
      for (i = 0; i < n; i++) {
        el = photoEls[i];
        var b = photoFloatBase(i, W, H);
        var age = t - floatT0 - i * 0.055;
        op = clamp(age / 0.5, 0, 1);
        var by = b.y + Math.sin(t * 0.9 + i * 1.3) * 8;
        var sc = 0.74 + 0.06 * Math.sin(t * 1.1 + i * 0.9);
        var rot = b.side * (5 + Math.sin(t * 0.8 + i) * 4);
        el.style.transform = "translate(-50%,-50%) translate(" + b.x.toFixed(1) + "px," + by.toFixed(1) + "px) rotate(" + rot.toFixed(1) + "deg) scale(" + sc.toFixed(3) + ")";
        el.style.opacity = op.toFixed(2);
        el.style.zIndex = "12";
      }
      return;
    }
    if (photoMode === "burst") {
      var now = performance.now();
      for (i = 0; i < n; i++) {
        el = photoEls[i];
        var p = burstParams[i]; if (!p) continue;
        var ag = (now - p.start) / 1000;
        if (ag < 0) {
          el.style.transform = "translate(-50%,-50%) translate(" + p.x0.toFixed(1) + "px," + p.y0.toFixed(1) + "px) scale(.78)";
          el.style.opacity = "1";
        } else {
          var x = p.x0 + p.vx * ag;
          var y = p.y0 + p.vy * ag + 0.5 * 560 * ag * ag;
          var rot2 = p.rot0 + p.spin * ag;
          var sc2 = 0.78 + 0.28 * Math.min(1, ag * 2.5) - 0.25 * Math.min(1, ag);
          op = clamp(1 - (ag - 0.55) / 0.6, 0, 1);
          el.style.transform = "translate(-50%,-50%) translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) rotate(" + rot2.toFixed(1) + "deg) scale(" + sc2.toFixed(3) + ")";
          el.style.opacity = op.toFixed(2);
        }
        el.style.zIndex = "14";
      }
      return;
    }
    // orbit：文字放大时照片环轻轻退后变淡；转场进入照片时再被「推近」放大
    var cx = W * 0.5, cy = H * (isMobile ? 0.69 : 0.68), rx = W * (isMobile ? 0.43 : 0.42), ry = (isMobile ? Math.min(H * 0.088, 74) : Math.min(H * 0.1, 90));
    var G = ringZoom;
    var ringOp = clamp(1.3 - (textZoom - 1) * 0.75 + (1 - textFade) * 0.9, 0.18, 1);
    for (i = 0; i < n; i++) {
      el = photoEls[i];
      var ageO = (Date.now() - orbitT) / 1000 - i * 0.05;
      var eop = clamp(ageO / 0.55, 0, 1);
      var eScale = 0.35 + 0.65 * easeOutCubic(eop);
      var ang = (i / n) * Math.PI * 2 + t * 0.13 + orbitOffset;
      var depth = (Math.sin(ang) + 1) / 2;
      var px = cx + Math.cos(ang) * rx * G;
      var py = cy + Math.sin(ang) * ry * G * 1.15 + Math.sin(t * 1.2 + i) * 4 - (G - 1) * H * 0.08;
      var sc3 = (0.74 + depth * 0.42) * (0.78 + 0.26 * G) * eScale;
      photoPos[i] = { x: px, y: py };
      el.style.transform = "translate(-50%,-50%) translate(" + px.toFixed(1) + "px," + py.toFixed(1) + "px) scale(" + sc3.toFixed(3) + ")";
      el.style.opacity = (eop * (0.58 + depth * 0.42) * ringOp).toFixed(2);
      el.style.zIndex = String(10 + Math.round(depth * 60));
    }
  }

  /* 文字被放大到阈值 → 自动转场进入照片：文字继续放大并淡出，照片环顺势推近，再弹出离画面中心最近的那张 */
  function enterPhotos() {
    if (phase !== "final" || zooming || lightboxOn) return;
    zooming = true; phase = "zooming";
    syncPlush();
    vibrate(20);
    var W = stage.clientWidth, H = stage.clientHeight, best = 0, bd = 1e9;
    for (var i = 0; i < photoPos.length; i++) {
      var pp = photoPos[i]; if (!pp) continue;
      var dd = Math.hypot(pp.x - W * 0.5, pp.y - H * 0.70);
      if (dd < bd) { bd = dd; best = i; }
    }
    stage.classList.add("is-zooming");
    textZoomT = 2.95; textFadeT = 0; ringZoomT = 2.1; textYaw = 0;
    timers.push(setTimeout(function () {
      openLightbox(best);
      phase = "final"; zooming = false;
      stage.classList.remove("is-zooming");
    }, 700));
  }

  function openLightbox(i) {
    var p = photos[i]; if (!p) return;
    lightboxOn = true;
    syncPlush(); lightboxIdx = i;
    elLightboxImg.src = p.src;
    elLightboxCap.innerHTML = "<b>" + p.name + "</b><span>" + (p.date ? p.date.replace(/-/g, ".") + " · " : "") + (p.caption || "") + "</span>";
    elLightbox.hidden = false;
  }
  function closeLightbox() {
    lightboxOn = false;
    syncPlush(); lightboxIdx = -1; elLightbox.hidden = true;
    // 从照片退回：文字重新淡入、回到原大小，照片环复位（都是缓动，不硬切）
    textZoomT = 1; textFadeT = 1; ringZoomT = 1; textYaw = 0;
  }

  /* ---------------- 麦克风吹气 ---------------- */
  var micStream = null, micCtx = null, micOn = false, micTimer = 0, micHit = 0;
  function stopMic() {
    micOn = false;
    if (micTimer) { clearInterval(micTimer); micTimer = 0; }
    if (micStream) { try { micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} micStream = null; }
    if (micCtx) { try { micCtx.close(); } catch (e) {} micCtx = null; }
    if (elMic) { elMic.classList.remove("is-on"); elMic.textContent = "用麦克风吹气"; }
  }
  function toggleMic() {
    if (micOn) { stopMic(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) {
      elMic.textContent = "麦克风不可用，按住蛋糕吹吧"; elMic.disabled = true; return;
    }
    elMic.textContent = "正在打开麦克风…";
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (s) {
      if (phase !== "ready" || blown) { try { s.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} return; }
      micStream = s;
      var AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC();
      var src = micCtx.createMediaStreamSource(s);
      var an = micCtx.createAnalyser(); an.fftSize = 1024;
      src.connect(an);
      var buf = new Uint8Array(an.fftSize);
      micOn = true; micHit = 0;
      elMic.classList.add("is-on"); elMic.textContent = "正在听…对着麦克风吹！";
      micTimer = setInterval(function () {
        if (!micOn || phase !== "ready" || blown) return;
        an.getByteTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
        var rms = Math.sqrt(sum / buf.length);
        if (rms > 0.13) {
          micHit++;
          if (micHit >= 2) {
            micHit = 0; pressing = true; stage.classList.remove("is-ready"); stage.classList.add("is-blowing"); blowTarget = 1; hideBubble();
            setTimeout(function () { pressing = false; extinguish(); }, 380);
          }
        } else if (rms < 0.06) { micHit = 0; }
      }, 55);
    }).catch(function () { elMic.textContent = "麦克风没开成，按住蛋糕吹吧"; elMic.disabled = true; });
  }

  /* ---------------- 手势：旋转 / 捏合缩放 / 按住吹气 / 双指放大进入照片 ---------------- */
  var pointers = {};
  var pointerCount = 0;
  var single = null;          // {id, x, y, t, moved}
  var pinch = null;           // {d0, zoom0, g0, midX, midY}
  var dragMoved = 0;
  var wheelLock = 0;

  function pDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function pMid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function cakePhase() { return phase === "ignite" || phase === "ready" || phase === "out"; }

  function cancelSingle() {
    if (single && single.timer) { clearTimeout(single.timer); single.timer = 0; }
  }
  function onDown(e) {
    if (!stage || stage.hidden || lightboxOn) return;
    if (e.target && e.target.closest && e.target.closest("button")) return;
    if (plushPtrActive) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    pointerCount = Object.keys(pointers).length;
    if (pointerCount === 1) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      single = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, t: Date.now(), moved: false, timer: 0 };
      dragMoved = 0;
      if (phase === "ready" && !blown) {
        single.timer = setTimeout(function () {
          if (single && !single.moved && pointerCount === 1 && phase === "ready" && !blown) beginBlow();
        }, 200);
      }
    } else if (pointerCount === 2) {
      cancelSingle();
      if (pressing) cancelBlow();
      var ids = Object.keys(pointers), a = pointers[ids[0]], b = pointers[ids[1]];
      var mid = pMid(a, b);
      pinch = { d0: Math.max(20, pDist(a, b)), zoom0: camZoom, z0: textZoomT, midX: mid.x, midY: mid.y };
    }
    try { canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    if (plushPtrActive || (plushApi && plushApi.owns(e.pointerId))) return;
    if (lightboxOn || !pointers[e.pointerId]) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    pointerCount = Object.keys(pointers).length;
    if (pointerCount >= 2 && pinch) {
      e.preventDefault && e.preventDefault();
      var ids = Object.keys(pointers), a = pointers[ids[0]], b = pointers[ids[1]];
      var d = Math.max(20, pDist(a, b));
      var ratio = d / pinch.d0;
      var mid = pMid(a, b);
      pinch.midX = mid.x; pinch.midY = mid.y;
      if (cakePhase()) {
        camZoom = clamp(pinch.zoom0 / ratio, 0.55, 1.7);
      } else if (phase === "final" && !zooming && !lightboxOn) {
        // 放大的对象是「500 / 天快乐」这行粒子字：捏合改变 textZoomT，实际缩放由 tick 里缓动跟上
        textZoomT = clamp(pinch.z0 * ratio, 1, 2.4);
        if (textZoomT >= 1.85) enterPhotos();
      }
      return;
    }
    if (single && single.id === e.pointerId) {
      var dx = e.clientX - single.lastX; single.lastX = e.clientX;
      dragMoved += Math.abs(dx);
      if (!single.moved && Math.hypot(e.clientX - single.x, e.clientY - single.y) > 8) {
        single.moved = true; cancelSingle();
        if (pressing) cancelBlow();
      }
      if (single.moved) {
        if (cakePhase()) dragYaw = clamp(dragYaw + dx * 0.006, -1.3, 1.3);
        else if (phase === "final" && !zooming && !lightboxOn) textYaw = clamp(textYaw + dx * 0.0045, -0.62, 0.62);
      }
    }
  }
  function onUp(e) {
    if (plushPtrActive) { if (!plushApi || plushApi.activePointerCount() === 0) plushPtrActive = false; else return; }
    if (!pointers[e.pointerId]) return;
    delete pointers[e.pointerId];
    pointerCount = Object.keys(pointers).length;
    try { canvas.releasePointerCapture && canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    if (pointerCount < 2) {
      if (pinch) {
        pinch = null;
        // 松手时还没到阈值：文字平滑缩回原大小
        if (phase === "final" && !zooming && !lightboxOn && textZoomT < 1.85) textZoomT = 1;
      }
    }
    if (single && single.id === e.pointerId) {
      cancelSingle();
      var quick = (Date.now() - single.t) < 200 && !single.moved;
      var wasSingle = single; single = null;
      if (pressing) { blowUp(); return; }
      if (quick && phase === "ready" && !blown) quickBlow();
    }
    if (pointerCount === 0) { single = null; pinch = null; }
  }
  /* 舞台捕获阶段优先分发玩偶触摸：避免轨道照片 DOM 按钮压在玩偶上抢走点击 */
  function onStagePlushCapture(e) {
    if (!plushApi || phase !== "final" || zooming || lightboxOn) return;
    if (e.type === "click") {
      if (performance.now() - lastPlushTouchAt < 420 && e.target && e.target.closest && e.target.closest(".px-photo")) {
        e.stopPropagation(); e.preventDefault();
      }
      return;
    }
    if (e.target && e.target.closest && e.target.closest(".px-close, .px-final-actions button, #pxLightbox, .px-mic")) return;
    var onPlush = plushApi.hitTest(e.clientX, e.clientY);
    if (onPlush || plushPtrActive || plushApi.owns(e.pointerId)) {
      lastPlushTouchAt = performance.now();
      if (onPlush || plushApi.owns(e.pointerId)) {
        plushApi.pointerDown(e.clientX, e.clientY, e.pointerId);
        plushPtrActive = plushApi.activePointerCount() > 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
    }
  }

  function onStagePlushMoveUp(e) {
    if (!plushApi) return;
    if (e.type === "pointermove" && plushApi.owns(e.pointerId)) {
      lastPlushTouchAt = performance.now();
      plushApi.pointerMove(e.clientX, e.clientY, e.pointerId);
      e.stopPropagation();
    } else if (e.type === "pointermove" && plushPtrActive) {
      e.stopPropagation();
    } else if (e.type !== "pointermove" && plushApi.owns(e.pointerId)) {
      lastPlushTouchAt = performance.now();
      plushApi.pointerUp(e.clientX, e.clientY, e.pointerId);
      plushPtrActive = plushApi.activePointerCount() > 0;
      e.stopPropagation();
    }
  }

  function onWheel(e) {
    if (!stage || stage.hidden || lightboxOn) return;
    var dy = e.deltaY || 0;
    if (cakePhase()) {
      e.preventDefault();
      camZoom = clamp(camZoom * (1 + dy * 0.0012), 0.55, 1.7);
    } else if (phase === "final" && !zooming && !lightboxOn) {
      e.preventDefault();
      textZoomT = clamp(textZoomT * (1 - dy * 0.0012), 1, 2.4);
      if (textZoomT >= 1.85) enterPhotos();
    }
  }

  /* ---------------- 主循环 ---------------- */
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts; timeT += dt;

    blowLerp += (blowTarget - blowLerp) * 0.14;
    // 文字缩放 / 淡入淡出 / 照片环缩放 都用阻尼跟随，天然丝滑
    textZoom += (textZoomT - textZoom) * 0.085;
    textFade += (textFadeT - textFade) * 0.085;
    ringZoom += (ringZoomT - ringZoom) * 0.075;
    if (glOk) {
      // 相机远近：蛋糕态拉远以完整入镜；烟花/文字态回到 6.4；camZoom 为手势缩放
      var targetZ = (cakePhase() || phase === "fire") ? cakeViewZ() : 6.4;
      if (phase === "out" || phase === "fire") targetZ = 6.4;   // 吹灭后镜头缓缓推近到文字构图
      camZ += (targetZ - camZ) * 0.055;
      camera.position.z = camZ * camZoom;
      camera.lookAt(0, 0.22, 0);

      cakeMat.uniforms.uTime.value = timeT;
      cakeMat.uniforms.uMorph.value = uMorph;
      cakeMat.uniforms.uFire.value = uFire;
      cakeMat.uniforms.uShift.value = uShift;
      dustPts.material.uniforms.uTime.value = timeT;
      ringPts.material.uniforms.uTime.value = timeT;
      ringPts.rotation.y = timeT * 0.12;
      var showFlames = phase !== "idle" && uFire <= 0;
      for (var i = 0; i < flames.length; i++) {
        var f = flames[i];
        f.pts.visible = showFlames && uMorph > 0.4;
        f.mat.uniforms.uTime.value = timeT;
        f.mat.uniforms.uBlow.value = blowLerp;
        f.mat.uniforms.uOut.value += (flameOut[i] - f.mat.uniforms.uOut.value) * 0.22;
        if (f.glow) {
          var alive = 1 - f.mat.uniforms.uOut.value;
          f.glow.visible = showFlames && uMorph > 0.4 && alive > 0.02;
          var gflick = 0.86 + 0.14 * Math.sin(timeT * 11.5 + i * 1.7);
          f.glow.scale.set(0.6 * (0.92 + 0.12 * gflick) * (1 - blowLerp * 0.25), 0.82 * gflick * (1 - blowLerp * 0.35) * (0.4 + 0.6 * alive), 1);
          f.glow.material.opacity = 0.55 * alive * gflick * (1 - blowLerp * 0.25) * smooth01(uMorph);
        }
      }
      var inText = (phase === "final" || phase === "zooming" || phase === "morph");
      cakeMat.uniforms.uFade.value = textFade;
      if (phase === "final" || phase === "zooming") {
        // 以文字中心 (0, 0.64) 为轴放大，文字放大时照片环在背后自然退让
        var textS = textZoom * (isMobile ? 0.76 : 1);
        root3.scale.setScalar(textS);
        root3.position.y = 0.64 * (1 - textS);
      } else {
        root3.scale.setScalar(1);
        root3.position.y = 0;
      }
      var yawTarget = (phase === "ignite" || phase === "ready" || phase === "out") ? Math.sin(timeT * 0.32) * 0.28 + dragYaw
        : (phase === "final" ? textYaw : 0);
      root3.rotation.y += (yawTarget - root3.rotation.y) * 0.06;
      syncPlush();
      if (plushApi) { try { plushApi.update(dt); } catch (e) {} }
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    }
    layoutPhotos(timeT);
  }
  function startLoop() { if (raf) cancelAnimationFrame(raf); lastT = 0; raf = requestAnimationFrame(tick); }
  function stopLoop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  /* ---------------- 打开 / 重置 / 关闭 ---------------- */
  function clearT() { timers.forEach(clearTimeout); timers = []; clearTimeout(closeTimer); closeTimer = 0; if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; } }

  function resetAll() {
    closing = false;
    clearT(); stopMic(); closeLightbox();
    blown = false; pressing = false; pointers = {}; pointerCount = 0; single = null; pinch = null; dragMoved = 0;
    uMorph = 0; uFire = 0; uShift = 0; blowLerp = 0; blowTarget = 0; dragYaw = 0; timeT = 0; camZoom = 1; ringZoom = 1; ringZoomT = 1; orbitOffset = 0; camZ = 6.4;
    textZoom = 1; textZoomT = 1; textFade = 1; textFadeT = 1; textYaw = 0; zooming = false;
    for (var i = 0; i < 5; i++) flameOut[i] = 0;
    photoMode = "off"; orbitShown = false; burstParams = []; photoPos = [];
    stage.classList.remove("is-ready", "is-blowing", "candles-out", "is-final", "show-gallery", "show-float", "show-burst", "is-fire", "is-flash", "is-zooming", "px-leaving", "is-fallback", "plush-on");
    plushPtrActive = false;
    if (plushApi) { try { plushApi.setActive(false); if (plushApi.resetToy) plushApi.resetToy(); } catch (e) {} }
    stage.hidden = true;
    if (elSmoke) elSmoke.innerHTML = "";
    if (elPhotos) Array.prototype.forEach.call(elPhotos.children, function (el) { el.style.opacity = "0"; });
    if (elMic) { elMic.hidden = true; elMic.disabled = false; elMic.classList.remove("is-on"); elMic.textContent = "用麦克风吹气"; }
    elBug.classList.remove("is-in", "is-poked");
    hideBubble();
    if (glOk) {
      cakeMat.uniforms.uMorph.value = 0; cakeMat.uniforms.uFire.value = 0; cakeMat.uniforms.uShift.value = 0;
      for (var k = 0; k < flames.length; k++) { flames[k].mat.uniforms.uOut.value = 0; flames[k].mat.uniforms.uBlow.value = 0; if (flames[k].glow) flames[k].glow.visible = false; }
      root3.rotation.y = 0; root3.scale.setScalar(1); root3.position.y = 0;
      cakeMat.uniforms.uFade.value = 1;
    }
  }

  function open(force) {
    if (force !== true && stage && !stage.hidden && !closing) return;   // 外部重复调用忽略；舞台内「再来一次」显式传 true
    if (!stage) build();
    clearTimeout(closeTimer); closeTimer = 0; closing = false;
    photoEls = Array.prototype.slice.call(elPhotos.children);
    resetAll();
    stage.hidden = false;
    document.body.classList.add("ck-lock");
    phase = "ignite";
    setSub("小熊虫把蛋糕端来啦");
    openT = performance.now();

    if (!glOk && !initGL()) {
      stage.classList.add("is-fallback");
      elFallback.hidden = false;
      timers.push(setTimeout(showGallery, 700));
      timers.push(setTimeout(enterFinal, 1400));
      if (!REDUCED) { try { elClose.focus({ preventScroll: true }); } catch (e) {} }
      return;
    }
    elFallback.hidden = true;
    resize();
    camZ = cakeViewZ(); camZoom = 1;

    var dur = REDUCED ? 500 : 2300;
    var t0 = performance.now();
    (function morphStep() {
      if (phase !== "ignite") return;
      var p = clamp((performance.now() - t0) / dur, 0, 1);
      uMorph = easeOutCubic(p);
      if (p < 1) timers.push(setTimeout(morphStep, 40));
    })();
    timers.push(setTimeout(function () { elBug.classList.add("is-in"); }, REDUCED ? 200 : 1150));
    timers.push(setTimeout(function () { if (phase === "ignite") showFloatPhotos(); }, 1050));
    timers.push(setTimeout(function () {
      if (phase !== "ignite") return;
      phase = "ready";
      stage.classList.add("is-ready");
      setSub("凑近一点 · 吹蜡烛吧");
      elMic.hidden = false;
      say("500 天快乐！凑近一点，吹蜡烛吧～", 3200);
    }, REDUCED ? 700 : 2800));

    startLoop();
    if (!REDUCED) { try { elClose.focus({ preventScroll: true }); } catch (e) {} }
  }

  function close() {
    if (!stage || stage.hidden || closing) return;
    closing = true;
    clearT(); stopMic(); stopLoop();
    plushPtrActive = false;
    if (plushApi) { try { plushApi.setActive(false); if (plushApi.resetToy) plushApi.resetToy(); } catch (e) {} }
    stage.classList.remove("plush-on");
    stage.classList.add("px-leaving");
    closeTimer = setTimeout(function () {
      closeTimer = 0; closing = false;
      stage.hidden = true;
      stage.classList.remove("px-leaving");
      document.body.classList.remove("ck-lock");
      phase = "idle";
    }, 420);
  }

  window.BugCake = { open: open, close: close, debugPlush: function () { try { return (plushApi && plushApi.debugState) ? plushApi.debugState() : null; } catch (e) { return null; } } };
})();
