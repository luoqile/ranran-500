/* ==========================================================
   500 天庆祝舞台 · 粒子版（参考 zwxll/galaxy-birthday-cake 的思路，按我们的小熊虫风格重做）
   - Three.js（本地 vendor/three.min.js，r149）+ 自定义 ShaderMaterial + 加法混合粒子
   - 暖色奶油夜空：星尘、柔光星云、金色粒子光环
   - 3 层「粒子女神蛋糕」：糖霜滴边、彩糖珠、5 根蜡烛 + 动态火焰粒子
   - 交互：按住/点一下蛋糕吹气（火焰被吹歪→逐根熄灭→余烬+烟团），或用麦克风吹气；
           拖拽旋转蛋糕；摸小熊虫说话（宠物台词）；点照片放大
   - 吹灭后：蛋糕粒子旋转着散开 → 重组成金色粒子字「500天快乐」→ 12 张照片绕成环形画廊
   ========================================================== */
(function () {
  "use strict";
  var stage = null, canvas = null, renderer = null, scene = null, camera = null;
  var root3 = null;                      // 旋转组（蛋糕 / 粒子字）
  var cakeGeo = null, cakeMat = null, cakePts = null, cakeCount = 0;
  var flames = [], flameOut = [0, 0, 0, 0, 0];
  var dustPts = null, ringPts = null, nebulaSprites = [];
  var glOk = false, glTried = false;
  var raf = 0, lastT = 0, timeT = 0, startT = 0;
  var phase = "idle";                    // ignite | ready | out | morph | final
  var blown = false, pressing = false, pressTimer = 0;
  var uMorph = 0, uShift = 0, blowLerp = 0, blowTarget = 0;
  var dragYaw = 0, dragging = false, dragStartX = 0, dragLastX = 0;
  var timers = [];
  var isMobile = window.innerWidth < 520;
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // DOM refs
  var elSub, elBug, elBubble, elTip, elFinal, elPhotos, elSmoke, elWind, elMic, elLightbox, elLightboxImg, elLightboxCap, elClose, elAgain, elDone, elFallback, elCanvasWrap;
  var photoEls = [], photos = [], lightboxOn = false;

  // 调色板（与前面页面一致：奶油 / 小熊黄 / 腮红 / 番茄橙红 / 嫩叶绿 / 可可棕）
  var PAL = {
    cream: [1.0, 0.93, 0.76], paper: [1.0, 0.99, 0.95], butter: [1.0, 0.79, 0.22],
    butterHi: [1.0, 0.87, 0.45], peach: [1.0, 0.7, 0.42], blush: [1.0, 0.56, 0.46],
    crown: [0.95, 0.38, 0.28], leaf: [0.42, 0.78, 0.46], cocoa: [0.29, 0.18, 0.106]
  };

  /* 小熊虫（你们俩一起养的小宠物）台词 */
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

  /* ---------------- 建舞台 DOM ---------------- */
  function build() {
    stage = document.createElement("div");
    stage.className = "px-stage";
    stage.id = "cakeStage";
    stage.hidden = true;
    stage.setAttribute("role", "dialog");
    stage.setAttribute("aria-modal", "true");
    stage.setAttribute("aria-label", "500 天粒子蛋糕");
    stage.innerHTML =
      '<canvas class="px-canvas" id="pxCanvas" tabindex="0" role="img" aria-label="粒子蛋糕，按住或点击来吹蜡烛"></canvas>' +
      '<div class="px-vignette" aria-hidden="true"></div>' +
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
      '<button class="px-mic" id="pxMic" type="button" hidden>用麦克风吹气</button>' +
      '<div class="px-tip" id="pxTip">按住蛋糕吹气 · 也可以直接点一下</div>' +
      '<div class="px-final" id="pxFinal">' +
        '<p class="px-final-t">呼——蜡烛吹灭啦 · <b>500 天快乐</b></p>' +
        '<div class="px-final-actions">' +
          '<button class="btn small" id="pxAgain" type="button">再吹一次</button>' +
          '<button class="btn ghost small" id="pxDone" type="button">收下蛋糕</button>' +
        '</div>' +
        '<p class="px-gallery-tip">点照片，可以放大看那一站</p>' +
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
    elPhotos = $("#pxPhotos"); elSmoke = $("#pxSmoke"); elWind = null; elMic = $("#pxMic");
    elLightbox = $("#pxLightbox"); elLightboxImg = $("#pxLightboxImg"); elLightboxCap = $("#pxLightboxCap");
    elClose = $("#pxClose"); elAgain = $("#pxAgain"); elDone = $("#pxDone"); elFallback = $("#pxFallback");
    elCanvasWrap = canvas;

    // 照片数据 + 环形画廊 DOM
    var D = window.DATA || {};
    (D.stations || []).forEach(function (st) {
      (st.photos || []).forEach(function (src, i) {
        photos.push({ src: src, name: st.name + (st.sub ? " · " + st.sub : ""), caption: st.caption || "", date: st.date || "", idx: i });
      });
    });
    if (!photos.length) photos.push({ src: "mascot/bug-wave.webp", name: "我们", caption: "", date: "" });
    elPhotos.innerHTML = photos.map(function (p, i) {
      return '<button class="px-photo" type="button" data-i="' + i + '" tabindex="-1" aria-label="看照片：' + p.name + '">' +
        '<img src="' + p.src + '" alt="" loading="lazy"></button>';
    }).join("");

    // 事件
    elBug.addEventListener("click", poke);
    elBug.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); poke(); } });
    elClose.addEventListener("click", close);
    elAgain.addEventListener("click", function () { open(); });
    elDone.addEventListener("click", close);
    elMic.addEventListener("click", toggleMic);
    $("#pxLightboxClose").addEventListener("click", closeLightbox);
    elLightbox.addEventListener("click", function (e) { if (e.target === elLightbox) closeLightbox(); });

    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    canvas.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && phase === "ready" && !blown) { e.preventDefault(); quickBlow(); }
    });
    elPhotos.addEventListener("click", function (e) {
      var b = e.target.closest(".px-photo"); if (b) openLightbox(parseInt(b.getAttribute("data-i"), 10));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && stage && !stage.hidden) { if (lightboxOn) closeLightbox(); else if (!stage.classList.contains("px-leaving")) close(); }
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

  /* ---------------- Three.js：初始化 ---------------- */
  function initGL() {
    if (glTried) return glOk;
    glTried = true;
    if (!window.THREE || !canvas) return false;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch (e) { return false; }
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    camera.position.set(0, 0.55, 6.4);
    camera.lookAt(0, 0.22, 0);
    root3 = new THREE.Group();
    scene.add(root3);

    buildNebula();
    buildDust();
    buildCake();
    buildFlames();
    glOk = true;
    resize();
    return true;
  }

  function radialTexture(stops) {
    var c = document.createElement("canvas"); c.width = c.height = 128;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    return tex;
  }

  /* 柔光星云（几团低透明度暖色光斑） */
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
      scene.add(sp); nebulaSprites.push(sp);
    });
  }

  /* 背景星尘 + 金色光环地台 */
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

    // 金色粒子光环地台
    var R = isMobile ? 520 : 820;
    var rpos = new Float32Array(R * 3), rseed = new Float32Array(R), rcol = new Float32Array(R * 3);
    for (i = 0; i < R; i++) {
      var ring = i % 3;                                 // 3 圈
      var rad = [1.72, 2.05, 2.42][ring];
      var ang = Math.random() * Math.PI * 2;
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

  /* ---------------- 粒子蛋糕 ---------------- */
  function buildCake() {
    var N = isMobile ? 11000 : 22000;
    var pos = new Float32Array(N * 3), from = new Float32Array(N * 3), to = new Float32Array(N * 3);
    var col = new Float32Array(N * 3), colTo = new Float32Array(N * 3), seed = new Float32Array(N);

    // 各层蛋糕：底/中/顶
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

    // 侧面
    var sideCount = Math.floor(N * 0.30);
    for (var k = 0; k < sideCount; k++) {
      var t = tiers[k % 3];
      var th = Math.random() * Math.PI * 2, y = t.y0 + Math.random() * (t.y1 - t.y0);
      var rr = t.r * (0.97 + Math.sin((y - t.y0) * 3.2) * 0.025) + (Math.random() - 0.5) * 0.035;
      var mixv = (y - t.y0) / (t.y1 - t.y0);
      var c = lerp3(t.cA, t.cB, mixv * 0.85 + Math.random() * 0.15);
      if (Math.random() < 0.1) c = lerp3(c, PAL.paper, 0.7);
      put(Math.cos(th) * rr, y, Math.sin(th) * rr, c);
    }
    // 顶面
    var topCount = Math.floor(N * 0.12);
    for (k = 0; k < topCount; k++) {
      var tt = tiers[k % 3];
      var ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * tt.r * 0.95;
      var tc = lerp3(tt.cB, PAL.paper, 0.35 + Math.random() * 0.55);
      put(Math.cos(ang) * rad, tt.y1 + 0.005 + Math.random() * 0.01, Math.sin(ang) * rad, tc);
    }
    // 糖霜滴边（每层上沿一圈波浪裙边）
    var dripCount = Math.floor(N * 0.18);
    for (k = 0; k < dripCount; k++) {
      var dt = tiers[k % 3];
      var th2 = Math.random() * Math.PI * 2;
      var lobes = 9 + (k % 3) * 2;
      var drip = 0.09 + 0.12 * Math.abs(Math.sin(th2 * lobes + k * 0.37));
      var yy = dt.y1 - Math.random() * drip;
      var rd = dt.r + 0.045 + (Math.random() - 0.5) * 0.03;
      var dc = lerp3(PAL.paper, PAL.cream, Math.random() * 0.6);
      put(Math.cos(th2) * rd, yy, Math.sin(th2) * rd, dc);
    }
    // 彩糖珠（每层下沿一圈小圆球）
    var beadCount = Math.floor(N * 0.20);
    for (k = 0; k < beadCount; k++) {
      var bt = tiers[k % 3];
      var nBeads = [26, 20, 14][k % 3];
      var bi = Math.floor(Math.random() * nBeads);
      var ba = (bi / nBeads) * Math.PI * 2 + (Math.random() - 0.5) * 0.09;
      var br = bt.r + 0.1;
      var bc = beadsCols[(bi + k) % beadsCols.length];
      var bx = Math.cos(ba) * br, bz = Math.sin(ba) * br, by = bt.y0 + 0.02 + (Math.random() - 0.5) * 0.08;
      var sp = 0.085;
      put(bx + (Math.random() - 0.5) * sp, by + (Math.random() - 0.5) * sp, bz + (Math.random() - 0.5) * sp, bc);
    }
    // 5 根蜡烛（位置与火焰系统一致）
    var candleXs = [-0.46, -0.23, 0, 0.23, 0.46];
    var candCount = Math.floor(N * 0.08);
    for (k = 0; k < candCount; k++) {
      var ci = k % 5, cx = candleXs[ci];
      var cy = 0.86 + Math.random() * 0.32, cr = 0.05;
      var ca = Math.random() * Math.PI * 2;
      var cc2 = ((Math.floor((cy - 0.86) / 0.07) + ci) % 2 === 0) ? PAL.butter : PAL.paper;
      if (Math.random() < 0.18) cc2 = PAL.crown;
      put(cx + Math.cos(ca) * cr, cy, Math.sin(ca) * cr, cc2);
    }
    // 蛋糕底托 / 地面软光
    var baseCount = Math.floor(N * 0.05);
    for (k = 0; k < baseCount; k++) {
      var ea = Math.random() * Math.PI * 2, er = 1.56 + Math.random() * 0.34;
      var ec = Math.random() < 0.5 ? PAL.paper : PAL.butterHi;
      put(Math.cos(ea) * er, -1.11 + (Math.random() - 0.5) * 0.02, Math.sin(ea) * er, ec);
    }
    // 少量围绕蛋糕飘的奶油尘（只占 7%，避免糊满画面）
    var dustEnd = Math.min(N, i + Math.floor(N * 0.07));
    while (i < dustEnd) {
      var da = Math.random() * Math.PI * 2, dr = 1.75 + Math.random() * 1.3, dh = (Math.random() - 0.5) * 2.6;
      var dcol = lerp3(PAL.butterHi, PAL.blush, Math.random() * 0.6);
      put(Math.cos(da) * dr, dh * 0.55 + 0.15, Math.sin(da) * dr, dcol);
    }
    // 仍未填满的，用蛋糕侧面补（保持蛋糕密实）
    while (i < N) {
      var ft = tiers[i % 3];
      var fth = Math.random() * Math.PI * 2, fy = ft.y0 + Math.random() * (ft.y1 - ft.y0);
      var fr = ft.r * (0.97 + Math.sin((fy - ft.y0) * 3.2) * 0.025) + (Math.random() - 0.5) * 0.035;
      var fc = lerp3(ft.cA, ft.cB, (fy - ft.y0) / (ft.y1 - ft.y0));
      put(Math.cos(fth) * fr, fy, Math.sin(fth) * fr, fc);
    }
    // 初始散点云
    for (k = 0; k < N; k++) {
      var a = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), rr2 = 2.2 + Math.random() * 2.8;
      pos[k * 3] = Math.sin(ph) * Math.cos(a) * rr2;
      pos[k * 3 + 1] = Math.cos(ph) * rr2 * 0.8 + 0.3;
      pos[k * 3 + 2] = Math.sin(ph) * Math.sin(a) * rr2 * 0.6;
      seed[k] = Math.random();
    }

    // 粒子字「500 / 天快乐」（两行）目标点
    var tPts = sampleText();
    var TW = tPts.w, TH = tPts.h;
    for (k = 0; k < N; k++) {
      var p = tPts.pts[k % tPts.pts.length];
      var jx = (k >= tPts.pts.length) ? (Math.random() - 0.5) * 0.035 : 0;
      var jy = (k >= tPts.pts.length) ? (Math.random() - 0.5) * 0.035 : 0;
      var tx = (p[0] - 0.5) * TW + jx, ty = (0.5 - p[1]) * TH + jy + tPts.yOff;
      to[k * 3] = tx; to[k * 3 + 1] = ty; to[k * 3 + 2] = (Math.random() - 0.5) * 0.18;
      var tyn = clamp((p[1] - 0.12) / 0.76, 0, 1);        // 0 顶 → 1 底
      var tc2 = lerp3(PAL.paper, PAL.butter, clamp(tyn * 1.25, 0, 1));
      if (p[1] > 0.62) tc2 = lerp3(PAL.butter, PAL.blush, (p[1] - 0.62) / 0.38);
      if (Math.random() < 0.06) tc2 = PAL.paper;
      colTo[k * 3] = tc2[0]; colTo[k * 3 + 1] = tc2[1]; colTo[k * 3 + 2] = tc2[2];
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aFrom", new THREE.BufferAttribute(from, 3));
    geo.setAttribute("aTo", new THREE.BufferAttribute(to, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aColorTo", new THREE.BufferAttribute(colTo, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uMorph: { value: 0 }, uShift: { value: 0 },
        uSize: { value: isMobile ? 3.05 : 3.6 }, uPR: { value: 1 }
      },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        "uniform float uTime, uMorph, uShift, uSize, uPR;",
        "attribute vec3 aFrom, aTo, aColor, aColorTo; attribute float aSeed;",
        "varying vec3 vC; varying float vA;",
        "void main(){",
        "  float m1 = smoothstep(0.0, 1.0, uMorph);",
        "  float m2 = smoothstep(0.0, 1.0, uShift);",
        "  vec3 swirl = vec3(sin(aSeed*31.0 + m1*6.0), cos(aSeed*23.0 + m1*5.0), sin(aSeed*17.0 + m1*4.0)) * 0.9 * sin(m1*3.14159);",
        "  vec3 p = mix(position, aFrom, m1) + swirl;",
        "  vec3 swirl2 = vec3(sin(aSeed*37.0 + m2*7.0), cos(aSeed*29.0 + m2*6.0), sin(aSeed*19.0 + m2*5.0)) * 0.85 * sin(m2*3.14159);",
        "  vec3 pt = mix(aFrom, aTo, m2) + swirl2;",
        "  pt.y += sin(uTime*1.3 + aTo.x*4.0 + aSeed*8.0) * 0.022 * m2;",
        "  pt.x += sin(uTime*0.9 + aSeed*20.0) * 0.014 * m1 * (1.0 - m2);",
        "  p = mix(p, pt, step(0.001, uShift));",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float tw = 0.74 + 0.26 * sin(uTime * (1.6 + aSeed * 2.6) + aSeed * 50.0);",
        "  gl_PointSize = uSize * (0.55 + aSeed * 0.95) * (5.2 / max(1.0, -mv.z)) * uPR * (1.0 + m2 * 0.35);",
        "  vC = mix(aColor, aColorTo, m2);",
        "  vA = smoothstep(0.0, 0.22, m1) * tw;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vC; varying float vA;",
        "void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;",
        "  float a = smoothstep(0.5, 0.05, d); a = pow(a, 1.5);",
        "  gl_FragColor = vec4(vC * (0.95 + a * 0.5), a * vA); }"
      ].join("\n")
    });
    cakeGeo = geo; cakeMat = mat; cakeCount = N;
    cakePts = new THREE.Points(geo, mat);
    cakePts.frustumCulled = false;
    root3.add(cakePts);
  }

  /* 把文字画到 canvas 上再采样成点（返回 0..1 归一化坐标，等比例） */
  function sampleText() {
    var W, H, font, linesTxt = ["500", "天快乐"];
    var c = document.createElement("canvas"), x;
    if (isMobile && window.innerHeight > window.innerWidth) {
      W = 480; H = 560; font = '900 178px "Arial Black","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
      c.width = W; c.height = H; x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = font;
      x.fillText("500", W / 2, 178);
      x.fillText("天快乐", W / 2, 408);
    } else {
      W = 1000; H = 260; font = '900 168px "Arial Black","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
      c.width = W; c.height = H; x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = font;
      x.fillText("500天快乐", W / 2, H / 2 + 6);
    }
    var d = x.getImageData(0, 0, W, H).data, pts = [], step = isMobile && window.innerHeight > window.innerWidth ? 5 : 4;
    for (var yy = 0; yy < H; yy += step) for (var xx = 0; xx < W; xx += step) {
      if (d[(yy * W + xx) * 4 + 3] > 120) pts.push([xx / W, yy / H]);
    }
    // 计算实际墨迹范围，归一化到 0..1
    var minx = 1, maxx = 0, miny = 1, maxy = 0;
    pts.forEach(function (p) { if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0]; if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1]; });
    var bw = Math.max(0.001, maxx - minx), bh = Math.max(0.001, maxy - miny);
    var norm = pts.map(function (p) { return [(p[0] - minx) / bw, (p[1] - miny) / bh]; });
    var portrait = (isMobile && window.innerHeight > window.innerWidth);
    return { pts: norm, w: portrait ? 1.62 : 4.35, h: portrait ? 1.89 : 1.02, yOff: portrait ? 0.64 : 0.46 };
  }

  /* ---------------- 火焰粒子（每根蜡烛一个 Points） ---------------- */
  function buildFlames() {
    var candleXs = [-0.46, -0.23, 0, 0.23, 0.46];
    var N = isMobile ? 46 : 68;
    for (var ci = 0; ci < 5; ci++) {
      var pos = new Float32Array(N * 3), seed = new Float32Array(N);
      for (var i = 0; i < N; i++) {
        var a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 0.055;
        pos[i * 3] = Math.cos(a) * rr;          // 半径偏移
        pos[i * 3 + 1] = Math.pow(Math.random(), 0.8);   // 0 底 .. 1 尖
        pos[i * 3 + 2] = Math.sin(a) * rr;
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
      pts.frustumCulled = false;
      pts.visible = false;
      root3.add(pts);
      // 火苗外圈柔光
      var gt = radialTexture([[0, "rgba(255,225,150,0.95)"], [0.35, "rgba(255,180,90,0.5)"], [1, "rgba(255,140,60,0)"]]);
      var gm = new THREE.SpriteMaterial({ map: gt, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
      var glow = new THREE.Sprite(gm);
      glow.position.set(candleXs[ci], 1.39, 0);
      glow.scale.set(0.6, 0.82, 1);
      glow.visible = false;
      root3.add(glow);
      flames.push({ pts: pts, mat: mat, x: candleXs[ci], glow: glow });
    }
  }

  function resize() {
    if (!glOk) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    var pr = dpr;
    cakeMat.uniforms.uPR.value = pr;
    flames.forEach(function (f) { f.mat.uniforms.uPR.value = pr; });
    dustPts.material.uniforms.uPR.value = pr;
    ringPts.material.uniforms.uPR.value = pr;
  }

  /* ---------------- 吹蜡烛 ---------------- */
  function beginBlow() {
    if (blown || phase !== "ready") return;
    pressing = true;
    stage.classList.remove("is-ready");
    stage.classList.add("is-blowing");
    blowTarget = 1;
    hideBubble();
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(function () { pressing = false; extinguish(); }, 1100);
  }
  function quickBlow() {
    if (blown || phase !== "ready") return;
    pressing = true; stage.classList.remove("is-ready"); stage.classList.add("is-blowing"); blowTarget = 1; hideBubble();
    setTimeout(function () { pressing = false; extinguish(); }, 170);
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
    var cx = W / 2 + flames[ci].x * unit;
    var cy = H / 2 - (1.24 - 0.2) * unit;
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
    big.style.position = "absolute";
    big.style.left = cx + "px"; big.style.top = (cy - 4) + "px";
    big.style.setProperty("--dx", (Math.random() * 34 - 17).toFixed(0) + "px");
    big.style.setProperty("--s", "1.5");
    big.style.setProperty("--d", "120ms");
    big.style.setProperty("--dur", "2500ms");
    big.style.setProperty("--rot", "26deg");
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
      timers.push(setTimeout(function () {
        flameOut[ci] = 1;
        spawnSmoke(ci);
      }, 60 + k * 86));
    });
    var doneAt = 60 + 4 * 86 + 200;
    timers.push(setTimeout(function () { startMorph(); }, doneAt + 520));
  }

  /* 蛋糕 → 粒子字 + 照片画廊 */
  function startMorph() {
    phase = "morph";
    setSub("蜡烛吹灭啦 · 500 天快乐");
    var t0 = performance.now();
    (function step() {
      if (phase !== "morph" && phase !== "final") return;
      var p = clamp((performance.now() - t0) / 1900, 0, 1);
      uShift = easeInOutCubic(p);
      if (p < 1) { timers.push(setTimeout(step, 40)); }
      else { enterFinal(); }
    })();
    timers.push(setTimeout(function () { showGallery(); }, 620));
  }

  function showGallery() {
    stage.classList.add("show-gallery");
    Array.prototype.forEach.call(elPhotos.children, function (el, i) {
      el.style.transitionDelay = (i * 55) + "ms";
    });
  }

  function enterFinal() {
    phase = "final";
    stage.classList.add("is-final");
    uShift = 1;
    say("500 天快乐！这些照片，都是我们走过的路～", 3600);
    vibrate([15, 40, 25]);
  }

  /* ---------------- 照片环形画廊 + 放大 ---------------- */
  function layoutGallery(t) {
    if (!stage || !stage.classList.contains("show-gallery")) return;
    var W = stage.clientWidth, H = stage.clientHeight;
    var cx = W * 0.5, cy = H * 0.692, rx = W * 0.42, ry = Math.min(H * 0.1, 90);
    var n = photoEls.length;
    for (var i = 0; i < n; i++) {
      var el = photoEls[i];
      var ang = (i / n) * Math.PI * 2 + t * 0.13;
      var depth = (Math.sin(ang) + 1) / 2;             // 0 远 .. 1 近
      var x = cx + Math.cos(ang) * rx;
      var y = cy + Math.sin(ang) * ry + Math.sin(t * 1.2 + i) * 4;
      var s = 0.74 + depth * 0.42;
      el.style.transform = "translate(-50%,-50%) translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + s.toFixed(3) + ")";
      el.style.zIndex = String(10 + Math.round(depth * 60));
      el.style.opacity = String(0.55 + depth * 0.45);
    }
  }
  function openLightbox(i) {
    var p = photos[i]; if (!p) return;
    lightboxOn = true;
    elLightboxImg.src = p.src;
    elLightboxCap.innerHTML = "<b>" + p.name + "</b><span>" + (p.date ? p.date.replace(/-/g, ".") + " · " : "") + (p.caption || "") + "</span>";
    elLightbox.hidden = false;
  }
  function closeLightbox() { lightboxOn = false; elLightbox.hidden = true; }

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
          if (micHit >= 2) {                                     // 连续两帧都够响 → 算一口气
            micHit = 0;
            pressing = true; stage.classList.remove("is-ready"); stage.classList.add("is-blowing"); blowTarget = 1; hideBubble();
            setTimeout(function () { pressing = false; extinguish(); }, 380);
          }
        } else if (rms < 0.06) { micHit = 0; }
      }, 55);
    }).catch(function () {
      elMic.textContent = "麦克风没开成，按住蛋糕吹吧"; elMic.disabled = true;
    });
  }

  /* ---------------- 指针：按住吹气 / 拖拽旋转 ---------------- */
  function onDown(e) {
    if (!stage || stage.hidden) return;
    if (e.target && e.target.closest && e.target.closest("button")) return;
    if (phase === "ready" && !blown) {
      e.preventDefault();
      beginBlow();
    } else if (phase === "ignite" || phase === "final" || phase === "morph") {
      dragging = true; dragStartX = e.clientX; dragLastX = e.clientX;
    }
  }
  function onMove(e) {
    if (!dragging) return;
    var dx = e.clientX - dragLastX; dragLastX = e.clientX;
    dragYaw = clamp(dragYaw + dx * 0.006, -1.15, 1.15);
  }
  function onUp() {
    if (dragging) { dragging = false; }
    if (pressing) blowUp();
  }

  /* ---------------- 主循环 ---------------- */
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts;
    timeT += dt;

    // 火焰 / 吹气缓动
    blowLerp += (blowTarget - blowLerp) * 0.14;
    if (glOk) {
      cakeMat.uniforms.uTime.value = timeT;
      cakeMat.uniforms.uMorph.value = uMorph;
      cakeMat.uniforms.uShift.value = uShift;
      dustPts.material.uniforms.uTime.value = timeT;
      ringPts.material.uniforms.uTime.value = timeT;
      ringPts.rotation.y = timeT * 0.12;
      var showFlames = phase !== "idle";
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
          f.glow.scale.set(0.62 * (0.92 + 0.12 * gflick) * (1 - blowLerp * 0.25), 0.86 * gflick * (1 - blowLerp * 0.35) * (0.4 + 0.6 * alive), 1);
          f.glow.material.opacity = 0.55 * alive * gflick * (1 - blowLerp * 0.25) * smooth01(uMorph);
        }
      }
      // 旋转：蛋糕态轻轻摇头 + 可拖拽；粒子字态回正
      var yawTarget = (phase === "ignite" || phase === "ready" || phase === "out") ? Math.sin(timeT * 0.32) * 0.3 + dragYaw : (phase === "morph" ? 0 : 0);
      root3.rotation.y += (yawTarget - root3.rotation.y) * 0.06;
      renderer.render(scene, camera);
    }
    layoutGallery(timeT);
  }
  function startLoop() { if (raf) cancelAnimationFrame(raf); lastT = 0; raf = requestAnimationFrame(tick); }
  function stopLoop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  /* ---------------- 打开 / 重置 / 关闭 ---------------- */
  function clearT() { timers.forEach(clearTimeout); timers = []; if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; } }

  function resetAll() {
    clearT(); stopMic(); closeLightbox();
    blown = false; pressing = false; dragging = false;
    uMorph = 0; uShift = 0; blowLerp = 0; blowTarget = 0; dragYaw = 0; timeT = 0;
    for (var i = 0; i < 5; i++) flameOut[i] = 0;
    stage.classList.remove("is-ready", "is-blowing", "candles-out", "is-final", "show-gallery", "px-leaving", "is-fallback");
    stage.hidden = true;
    if (elSmoke) elSmoke.innerHTML = "";
    if (elMic) { elMic.hidden = true; elMic.disabled = false; elMic.classList.remove("is-on"); elMic.textContent = "用麦克风吹气"; }
    elBug.classList.remove("is-in", "is-poked");
    hideBubble();
    Array.prototype.forEach.call(elPhotos.children, function (el) { el.style.transitionDelay = "0ms"; });
    if (glOk) {
      cakeMat.uniforms.uMorph.value = 0; cakeMat.uniforms.uShift.value = 0;
      for (var k = 0; k < flames.length; k++) { flames[k].mat.uniforms.uOut.value = 0; flames[k].mat.uniforms.uBlow.value = 0; if (flames[k].glow) { flames[k].glow.visible = false; } }
      root3.rotation.y = 0;
    }
  }

  function open() {
    if (!stage) build();
    photoEls = Array.prototype.slice.call(elPhotos.children);
    resetAll();
    stage.hidden = false;
    document.body.classList.add("ck-lock");
    phase = "ignite";
    setSub("小熊虫把蛋糕端来啦");
    startT = performance.now();

    if (!glOk && !initGL()) {
      // 没有 WebGL / Three 没加载：退化成 DOM 版（照片画廊 + 金色大字 + 按钮）
      stage.classList.add("is-fallback");
      elFallback.hidden = false;
      timers.push(setTimeout(function () { showGallery(); }, 700));
      timers.push(setTimeout(function () { enterFinal(); }, 1400));
      if (!REDUCED) { try { elClose.focus({ preventScroll: true }); } catch (e) {} }
      return;
    }
    elFallback.hidden = true;
    resize();
    // 入场节奏
    var dur = REDUCED ? 500 : 2300;
    var t0 = performance.now();
    (function morphStep() {
      if (phase !== "ignite") return;
      var p = clamp((performance.now() - t0) / dur, 0, 1);
      uMorph = easeOutCubic(p);
      if (p < 1) timers.push(setTimeout(morphStep, 40));
    })();
    timers.push(setTimeout(function () { elBug.classList.add("is-in"); }, REDUCED ? 200 : 1150));
    timers.push(setTimeout(function () {
      if (phase !== "ignite") return;
      phase = "ready";
      stage.classList.add("is-ready");
      setSub("凑近一点 · 吹蜡烛吧");
      elMic.hidden = false;
      say("500 天快乐！凑近一点，吹蜡烛吧～", 3200);
    }, REDUCED ? 700 : 2750));

    startLoop();
    if (!REDUCED) { try { elClose.focus({ preventScroll: true }); } catch (e) {} }
  }

  function close() {
    if (!stage || stage.hidden) return;
    clearT(); stopMic(); stopLoop();
    stage.classList.add("px-leaving");
    setTimeout(function () {
      stage.hidden = true;
      stage.classList.remove("px-leaving");
      document.body.classList.remove("ck-lock");
      phase = "idle";
    }, 420);
  }

  window.BugCake = { open: open, close: close };
})();
