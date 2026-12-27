/* ==========================================================
   手势倒计时拆信（仅封面 index.html 加载，放在拆信脚本之前）
   - 摄像头 + MediaPipe Hands 实时识别 21 个手部关键点
   - 手掌张开度 tension：手腕→指尖 ÷ 手腕→指关节，归一化到 0~1，再平滑
   - 手势 3 → 2 → 1 → 张开手掌：依次确认后交给拆信动画
   - Three.js Points + ShaderMaterial 显示粒子数字，顶点着色器里插值位置
   - 开信后缩成右下角小窗：握拳即合上信（关闭），关闭后展示「下一站 秦皇岛」
   - 无摄像头 / 无权限 / 库加载失败：一律可回退到按钮拆信
   ========================================================== */
(function () {
  "use strict";
  var gate = document.getElementById("gestureGate");
  if (!gate) return;

  var HANDS_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/";
  var THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
  var KEY = "bug500-env";
  var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var seen = false;
  try { seen = sessionStorage.getItem(KEY) === "1"; } catch (e) {}
  var canMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  // 不满足条件：不启用，让拆信脚本按原来的按钮模式走
  if (reduced || seen || !canMedia) {
    window.BUG_GATE = { willShow: false };
    return;
  }

  /* ---------------- DOM ---------------- */
  var gateVideo = document.getElementById("gateVideo");
  var gateSkel = document.getElementById("gateSkel");
  var gateCtx = gateSkel.getContext("2d");
  var gateThree = document.getElementById("gateThree");
  var gateSkelBox = document.getElementById("gateSkel");
  var stepsEl = document.getElementById("gateSteps");
  var bubbleEl = document.getElementById("gateBubble");
  var fbText = document.getElementById("fbText");
  var fbRetry = document.getElementById("fbRetry");
  var fbSkip = document.getElementById("fbSkip");
  var gateSkip = document.getElementById("gateSkip");
  var gateDigit = document.getElementById("gateDigit");
  var dock = document.getElementById("gestureDock");
  var dockV = document.getElementById("dockVideo");
  var dockSkel = document.getElementById("dockSkel");
  var dockCtx = dockSkel.getContext("2d");
  var dockTip = document.getElementById("dockTip");
  var dockClose = document.getElementById("dockClose");

  /* ---------------- 常量与状态 ---------------- */
  var SEQ = [3, 2, 1];
  var HOLD = 16;                       // 同一手势连稳多少帧才确认（60fps 下约 0.27s）
  var HAND_CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

  var mode = "gate";                   // gate | opening | idle | dock | closing
  var phase = "digits";                // digits | open | done
  var seqIdx = 0;
  var stream = null, hands = null, ready = false, busy = false, lastSend = 0;
  var rafId = 0, lastT = 0;
  var latest = null;
  var tensionS = 0;                    // 平滑后的 tension（0~1）
  var currentSpread = 0;               // 缓动后的 spread（驱动粒子）
  var H = {};                          // 手势稳定帧计数
  var three = null;                    // Three.js 粒子数字
  var booted = false;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function resetHolds() { H = { "3": 0, "2": 0, "1": 0, open: 0, fist: 0 }; }
  resetHolds();

  /* ---------------- 手势小图标（内联 SVG，无图片） ---------------- */
  function handSVG(state) {
    var ext, thumb;
    if (state === "3") { ext = [1, 1, 1, 0]; thumb = 0; }
    else if (state === "2") { ext = [1, 1, 0, 0]; thumb = 0; }
    else if (state === "1") { ext = [1, 0, 0, 0]; thumb = 0; }
    else if (state === "open") { ext = [1, 1, 1, 1]; thumb = 1; }
    else { ext = [0, 0, 0, 0]; thumb = 0; }
    var xs = [19.5, 27.5, 35.5, 43.5];
    var fingers = ext.map(function (e, i) {
      var h = e ? 24 : 9, y = e ? 7 : 25;
      return '<rect x="' + xs[i] + '" y="' + y + '" width="6.6" height="' + h + '" rx="3.3"/>';
    }).join("");
    var th = thumb
      ? '<rect x="8" y="30" width="7" height="18" rx="3.5" transform="rotate(-38 12 40)"/>'
      : '<rect x="11" y="40" width="11" height="7" rx="3.5"/>';
    return '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="#FFD24A" stroke="#4A2E1B" stroke-width="3" stroke-linejoin="round">' +
      th + fingers + '<rect x="16" y="30" width="34" height="27" rx="11"/></g></svg>';
  }

  /* ---------------- 指引 UI ---------------- */
  var STEP_DEFS = [
    { key: "3", label: "3" }, { key: "2", label: "2" }, { key: "1", label: "1" }, { key: "open", label: "张开" }
  ];
  function renderSteps() {
    stepsEl.innerHTML = STEP_DEFS.map(function (s, i) {
      return '<span class="g-step" data-i="' + i + '">' + handSVG(s.key === "open" ? "open" : s.key) + '<span>' + s.label + '</span></span>';
    }).join("");
    markSteps();
  }
  function markSteps() {
    var cur = phase === "digits" ? seqIdx : (phase === "open" ? 3 : 4);
    Array.prototype.forEach.call(stepsEl.children, function (el, i) {
      el.classList.toggle("is-done", i < cur);
      el.classList.toggle("is-now", i === cur);
    });
  }
  var PROMPTS = {
    load:  { main: "正在叫醒摄像头…", sub: "稍等一下下", hand: "" },
    "3":   { main: "对着镜头，比个「3」", sub: "三根手指，停一小下", hand: "3" },
    "2":   { main: "很好！再比个「2」", sub: "两根手指，保持住", hand: "2" },
    "1":   { main: "最后比个「1」", sub: "一根手指，稳住", hand: "1" },
    open:  { main: "张开手掌，把信打开！", sub: "五指张开，掌心朝镜头", hand: "open" },
    dock:  { main: "握拳，把信合上", sub: "", hand: "fist" }
  };
  function setBubble(key) {
    var p = PROMPTS[key];
    if (!p) return;
    bubbleEl.innerHTML =
      '<img class="g-bug" src="mascot/bug-wave.webp" alt="" width="600" height="614">' +
      (p.hand ? '<span class="g-hand" aria-hidden="true">' + handSVG(p.hand) + '</span>' : "") +
      '<div class="g-txt"><b>' + p.main + '</b><span>' + p.sub + '</span></div>';
  }

  /* ---------------- 骨架线 ---------------- */
  function fitCanvas(c) {
    if (!c) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = c.clientWidth || c.parentNode.clientWidth, h = c.clientHeight || c.parentNode.clientHeight;
    if (!w || !h) return;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  }
  function sizeCanvases() {
    fitCanvas(gateSkel);
    if (!dock.hidden) fitCanvas(dockSkel);
    if (three) three.resize();
  }
  function drawSkeleton(lm) {
    var c, ctx, video;
    if (mode === "dock" && !dock.hidden) { c = dockSkel; ctx = dockCtx; video = dockV; }
    else if (mode !== "idle" && mode !== "opening" && !gate.hidden) { c = gateSkel; ctx = gateCtx; video = gateVideo; }
    else return;
    if (!c || !c.width) return;
    var cw = c.width, ch = c.height;
    ctx.clearRect(0, 0, cw, ch);
    if (!lm) return;
    var vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
    var s = Math.max(cw / vw, ch / vh), dw = vw * s, dh = vh * s, ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    function P(i) {
      var p = lm[i];
      return [cw - (p.x * vw * s + ox), p.y * vh * s + oy];   // 画面是镜像的，x 也翻一下
    }
    var m = Math.min(cw, ch);
    ctx.lineWidth = Math.max(1.6, m * 0.011);
    ctx.strokeStyle = "rgba(255,243,214,.86)";
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (var k = 0; k < HAND_CONNECTIONS.length; k++) {
      var a = P(HAND_CONNECTIONS[k][0]), b = P(HAND_CONNECTIONS[k][1]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    ctx.fillStyle = "#FFD24A";
    for (var i = 0; i < lm.length; i++) {
      var q = P(i);
      ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(1.8, m * 0.011), 0, 6.2832); ctx.fill();
    }
    ctx.fillStyle = "#F26B4E";
    [4, 8, 12, 16, 20].forEach(function (i) {
      var q = P(i);
      ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(2.6, m * 0.016), 0, 6.2832); ctx.fill();
    });
  }
  function clearSkeletons() {
    [gateCtx, dockCtx].forEach(function (ctx) {
      if (!ctx) return;
      var c = ctx.canvas;
      ctx.clearRect(0, 0, c.width, c.height);
    });
  }

  /* ---------------- 手掌张开度 tension + 手势判定 ---------------- */
  // tension：四指各自算 r = |手腕→指尖| ÷ |手腕→指关节(MCP)|，
  // 把 r 从 [1.05, 2.15] 线性归一到 [0,1]（握拳≈0、完全张开≈1），四指平均即 raw tension
  function analyze(L) {
    function dist(a, b) {
      var dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0);
      return Math.sqrt(dx * dx + dy * dy + dz * dz * 0.35);
    }
    var w = L[0];
    var pairs = [[5, 8], [9, 12], [13, 16], [17, 20]];   // [MCP, TIP] 食指/中指/无名指/小指
    var sum = 0, ext = 0;
    for (var i = 0; i < 4; i++) {
      var mcp = L[pairs[i][0]], tip = L[pairs[i][1]];
      var r = dist(w, tip) / Math.max(0.0001, dist(w, mcp));
      var s = clamp((r - 1.05) / (2.15 - 1.05), 0, 1);
      sum += s;
      if (s > 0.5) ext++;
    }
    var tension = sum / 4;
    // 拇指：拇指尖到小指根 ÷ 掌宽，归一化
    var palmW = Math.max(0.0001, dist(L[5], L[17]));
    var thumbS = clamp((dist(L[4], L[17]) / (palmW * 1.9) - 0.45) / 0.5, 0, 1);
    return {
      tension: tension,
      count: ext,                                   // 只数四指（拇指姿势多变，不参与计数）
      fist: ext === 0 && tension < 0.30,
      openPalm: ext === 4 && tension > 0.55 && thumbS > 0.25
    };
  }

  /* ---------------- 摄像头 ---------------- */
  function startCamera() {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }
    }).then(function (s) {
      stream = s;
      gateVideo.srcObject = s;
      dockV.srcObject = s;
      return gateVideo.play().catch(function () {});
    });
  }
  function stopCamera() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stream = null;
    }
    try { gateVideo.srcObject = null; dockV.srcObject = null; } catch (e) {}
    if (hands && hands.close) { try { hands.close(); } catch (e) {} }
    hands = null; ready = false; busy = false;
    clearSkeletons();
  }
  function cameraErrMsg(err) {
    var n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "摄像头权限没开——没关系，点下面按钮也能拆信。";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "这台设备上没找到摄像头——用按钮拆信也一样。";
    if (n === "NotReadableError") return "摄像头被别的程序占用了，关掉它再试一次，或者直接点按钮拆信。";
    return "摄像头没打开成功——可以直接用按钮拆信。";
  }

  /* ---------------- MediaPipe Hands ---------------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var sc = document.createElement("script");
      sc.src = src; sc.async = true;
      sc.onload = function () { res(); };
      sc.onerror = function () { rej(new Error("load-fail")); };
      document.head.appendChild(sc);
    });
  }
  function loadRecognizer() {
    var p = window.Hands ? Promise.resolve() : loadScript(HANDS_BASE + "hands.js");
    return p.then(function () {
      if (hands) return null;
      hands = new window.Hands({ locateFile: function (f) { return HANDS_BASE + f; } });
      hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.6, selfieMode: false });
      hands.onResults(onResults);
      return hands.initialize ? hands.initialize().catch(function () {}) : null;
    }).then(function () {
      ready = true;
      if (!rafId) { lastT = 0; rafId = requestAnimationFrame(frame); }
    });
  }
  function onResults(res) {
    busy = false;
    if (mode === "idle" || mode === "closing") return;
    var lm = res && res.multiHandLandmarks && res.multiHandLandmarks[0];
    if (lm) {
      var a = analyze(lm);
      latest = { present: true, tension: a.tension, count: a.count, fist: a.fist, openPalm: a.openPalm, t: performance.now() };
      drawSkeleton(lm);
    } else {
      latest = { present: false, tension: 0, count: 0, fist: false, openPalm: false, t: performance.now() };
      drawSkeleton(null);
    }
  }

  /* ---------------- 主循环：平滑、缓动、状态机 ---------------- */
  function bump(key, cond) { H[key] = cond ? (H[key] || 0) + 1 : 0; }

  function frame(t) {
    rafId = requestAnimationFrame(frame);
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    lastT = t;

    // 1) 送一帧给 MediaPipe（约 30fps，不叠帧）
    var vid = (mode === "dock") ? dockV : gateVideo;
    if (ready && hands && vid && vid.readyState >= 2 && !busy && (t - lastSend) > 30) {
      lastSend = t; busy = true;
      try { hands.send({ image: vid }).catch(function () { busy = false; }); } catch (e) { busy = false; }
    }

    // 2) tension 平滑 → 题目要求的缓动 currentSpread += (targetSpread - currentSpread) * 0.1
    var fresh = latest && (performance.now() - latest.t < 260);
    var rawT = fresh ? latest.tension : 0;
    tensionS += (rawT - tensionS) * 0.35;         // 平滑（低通）
    var targetSpread = tensionS;
    currentSpread += (targetSpread - currentSpread) * 0.1;
    if (three) three.setSpread(currentSpread);

    // 3) 手势稳定帧计数
    var act = fresh ? latest : null;
    bump("3", !!act && act.count === 3);
    bump("2", !!act && act.count === 2);
    bump("1", !!act && act.count === 1);
    bump("open", !!act && act.openPalm);
    bump("fist", !!act && act.fist);

    // 4) 状态机
    if (mode === "gate") {
      if (phase === "digits") {
        var need = SEQ[seqIdx];
        if (H[String(need)] >= HOLD) confirmDigit(need);
      } else if (phase === "open") {
        if (H.open >= HOLD) fireOpen();
      }
    } else if (mode === "dock") {
      if (H.fist >= HOLD) fireClose();
    }

    // 5) 粒子数字
    if (three) three.tick(dt);
  }

  /* ---------------- 三个数字 → 张开手掌 ---------------- */
  function confirmDigit(d) {
    resetHolds();
    seqIdx++;
    markSteps();
    if (three) three.setDigit(String(d));
    else {
      gateDigit.textContent = String(d);
      gateDigit.classList.add("show");
    }
    try { if (navigator.vibrate) navigator.vibrate(18); } catch (e) {}
    if (seqIdx < SEQ.length) {
      setBubble(String(SEQ[seqIdx]));
    } else {
      phase = "open";
      markSteps();
      setBubble("open");
    }
  }
  function fireOpen() {
    phase = "done"; seqIdx = SEQ.length; mode = "opening";
    resetHolds();
    if (three) three.burst();
    gate.classList.add("is-leaving");
    try { if (navigator.vibrate) navigator.vibrate([20, 40, 30]); } catch (e) {}
    setTimeout(function () {
      gate.hidden = true;
      document.body.classList.remove("gate-lock");
      mode = "idle";
      if (window.bugEnv && window.bugEnv.play) window.bugEnv.play();
    }, 460);
  }

  /* ---------------- 拆信完成后：缩成 dock，握拳合上 ---------------- */
  function onOpened() {
    if (!stream) return;                 // 没有摄像头（按钮模式）就不显示 dock
    mode = "dock";
    dock.hidden = false;
    dockTip.textContent = "握拳合上";
    latest = null; tensionS = 0; currentSpread = 0;
    resetHolds();
    sizeCanvases();
    if (!rafId) { lastT = 0; rafId = requestAnimationFrame(frame); }
  }
  function fireClose() {
    mode = "closing"; dock.hidden = true;
    try { if (navigator.vibrate) navigator.vibrate([20, 40, 30]); } catch (e) {}
    stopCamera();
    if (window.bugEnv && window.bugEnv.closeByGesture) window.bugEnv.closeByGesture();
  }
  function dismissDock() {
    dock.hidden = true;
    stopCamera();
    mode = "closed";
  }

  /* ---------------- 跳过 / 回退 ---------------- */
  function skipGate() {
    if (gate.hidden) return;
    stopCamera();
    gate.classList.add("is-leaving");
    document.body.classList.remove("gate-lock");
    setTimeout(function () {
      gate.hidden = true;
      gate.classList.remove("is-leaving", "is-fallback");
    }, 320);
    if (window.bugEnv && window.bugEnv.showClosed) window.bugEnv.showClosed();
  }
  function showFallback(msg) {
    gate.classList.add("is-fallback");
    fbText.textContent = msg;
    clearSkeletons();
  }
  fbRetry.addEventListener("click", function () {
    gate.classList.remove("is-fallback");
    boot();
  });
  fbSkip.addEventListener("click", skipGate);
  gateSkip.addEventListener("click", skipGate);
  dockClose.addEventListener("click", dismissDock);

  /* ---------------- Three.js 粒子数字 ---------------- */
  var VERT = [
    "uniform float uSpread; uniform float uMorph; uniform float uBurst; uniform float uTime; uniform float uSize; uniform float uPixelRatio;",
    "attribute vec3 aFrom; attribute vec3 aTo; attribute vec3 aScatter; attribute float aSeed;",
    "varying float vGlow; varying float vSeed;",
    "void main(){",
    "  float m = smoothstep(0.0, 1.0, uMorph);",
    "  vec3 p = mix(aFrom, aTo, m);",
    "  vec3 wob = vec3(sin(aSeed*17.0 + uTime*0.9), cos(aSeed*13.0 + uTime*0.8), sin(aSeed*7.0 + uTime*1.1)) * 0.26;",
    "  vec3 dir = normalize(aScatter + wob * 0.55 + vec3(0.0001));",
    "  float freeAmt = 1.0 - smoothstep(0.15, 0.85, uSpread);",   // 手越握紧，粒子越散；张开则收拢成数字
    "  float amt = freeAmt * (0.5 + aSeed * 0.55) + uBurst * (1.15 + aSeed);",
    "  p += dir * amt;",
    "  p.z += sin(uTime * 0.8 + aSeed * 6.2831) * 0.05;",
    "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
    "  gl_Position = projectionMatrix * mv;",
    "  gl_PointSize = uSize * (0.62 + 0.95 * aSeed) * (1.0 + uBurst * 1.1) * (3.3 / max(0.6, -mv.z)) * uPixelRatio;",
    "  vGlow = mix(0.3, 1.0, smoothstep(0.05, 0.9, uSpread));",
    "  vSeed = aSeed;",
    "}"
  ].join("\n");
  var FRAG = [
    "precision highp float;",
    "varying float vGlow; varying float vSeed; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uBurst;",
    "void main(){",
    "  vec2 c = gl_PointCoord - vec2(0.5);",
    "  float d = length(c);",
    "  if (d > 0.5) discard;",
    "  float a = smoothstep(0.5, 0.10, d);",
    "  vec3 col = mix(uColorA, uColorB, smoothstep(0.86, 0.99, vSeed));",
    "  col = mix(col, vec3(1.0, 0.97, 0.9), uBurst * 0.5);",
    "  gl_FragColor = vec4(col, a * vGlow);",
    "}"
  ].join("\n");

  function initThree() {
    return import(THREE_URL).then(function (THREE) {
      var renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
      gateThree.appendChild(renderer.domElement);
      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
      camera.position.set(0, 0, 3.55);

      var COUNT = window.innerWidth < 520 ? 900 : 1500;
      var pos = new Float32Array(COUNT * 3), scatter = new Float32Array(COUNT * 3), seeds = new Float32Array(COUNT);
      for (var i = 0; i < COUNT; i++) {
        var u = Math.random() * 2 - 1, a = Math.random() * 6.2832, rr = Math.sqrt(Math.max(0, 1 - u * u));
        var rad = 0.45 + Math.random() * 0.9;
        scatter[i * 3] = rr * Math.cos(a) * rad;
        scatter[i * 3 + 1] = rr * Math.sin(a) * rad;
        scatter[i * 3 + 2] = u * rad * 0.6;
        pos[i * 3] = scatter[i * 3]; pos[i * 3 + 1] = scatter[i * 3 + 1]; pos[i * 3 + 2] = scatter[i * 3 + 2];
        seeds[i] = Math.random();
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      var aFrom = new THREE.BufferAttribute(scatter.slice(), 3);
      var aTo = new THREE.BufferAttribute(scatter.slice(), 3);
      geo.setAttribute("aFrom", aFrom);
      geo.setAttribute("aTo", aTo);
      geo.setAttribute("aScatter", new THREE.BufferAttribute(scatter.slice(), 3));
      geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

      var uniforms = {
        uSpread: { value: 0 }, uMorph: { value: 1 }, uBurst: { value: 0 }, uTime: { value: 0 },
        uSize: { value: window.innerWidth < 520 ? 3.2 : 3.6 },
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
        uColorA: { value: new THREE.Color(0xFFD24A) },
        uColorB: { value: new THREE.Color(0xF26B4E) }
      };
      var mat = new THREE.ShaderMaterial({
        uniforms: uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, depthTest: false
      });
      var points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      scene.add(points);

      function sampleGlyph(ch) {
        var W = 200, Hh = 260;
        var c = document.createElement("canvas"); c.width = W; c.height = Hh;
        var x = c.getContext("2d", { willReadFrequently: true });
        x.clearRect(0, 0, W, Hh);
        x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
        x.font = '900 232px "Arial Black","Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
        x.fillText(ch, W / 2, Hh / 2 + 6);
        var d = x.getImageData(0, 0, W, Hh).data, pts = [];
        for (var y = 0; y < Hh; y += 2) for (var px = 0; px < W; px += 2) {
          if (d[(y * W + px) * 4 + 3] > 128) pts.push([px, y]);
        }
        for (var j = pts.length - 1; j > 0; j--) {
          var k = Math.floor(Math.random() * (j + 1)), tmp = pts[j]; pts[j] = pts[k]; pts[k] = tmp;
        }
        var out = new Float32Array(COUNT * 3), n = pts.length || 1, S = 0.9;
        for (var i = 0; i < COUNT; i++) {
          var p = pts[i % n];
          var jx = i >= n ? (Math.random() - 0.5) * 2.2 : 0;
          var jy = i >= n ? (Math.random() - 0.5) * 2.2 : 0;
          out[i * 3] = (p[0] + jx - W / 2) / 100 * S;
          out[i * 3 + 1] = -(p[1] + jy - Hh / 2) / 100 * S;
          out[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
        }
        return out;
      }

      var api = {
        targetMorph: 1, targetBurst: 0,
        setSpread: function (v) { uniforms.uSpread.value = v; },
        setDigit: function (ch) {
          aFrom.array.set(aTo.array); aFrom.needsUpdate = true;
          aTo.array.set(sampleGlyph(ch)); aTo.needsUpdate = true;
          uniforms.uMorph.value = 0; api.targetMorph = 1;
          uniforms.uBurst.value = 0; api.targetBurst = 0;
        },
        burst: function () { api.targetBurst = 1; },
        resize: function () {
          var w = gateThree.clientWidth, h = gateThree.clientHeight;
          if (!w || !h) return;
          renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
          renderer.setSize(w, h, false);
          camera.aspect = w / h; camera.updateProjectionMatrix();
          uniforms.uPixelRatio.value = Math.min(2, window.devicePixelRatio || 1);
        },
        tick: function (dt) {
          uniforms.uTime.value += dt;
          uniforms.uMorph.value += (api.targetMorph - uniforms.uMorph.value) * 0.12;
          uniforms.uBurst.value += (api.targetBurst - uniforms.uBurst.value) * 0.085;
          if (gate.hidden) return;
          renderer.render(scene, camera);
        }
      };
      three = api;
      api.resize();
    }).catch(function () { gate.classList.add("no-three"); });
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    gate.hidden = false;
    document.body.classList.add("gate-lock");
    mode = "gate"; phase = "digits"; seqIdx = 0; resetHolds();
    latest = null; tensionS = 0; currentSpread = 0;
    gate.classList.remove("is-fallback", "is-leaving");
    gateDigit.classList.remove("show");
    gateDigit.textContent = "";
    renderSteps();
    setBubble("load");
    sizeCanvases();
    if (!three && !gate.classList.contains("no-three")) initThree();
    if (!rafId) { lastT = 0; rafId = requestAnimationFrame(frame); }

    startCamera().then(function () {
      sizeCanvases();
      return loadRecognizer();
    }).then(function () {
      if (mode === "gate" && phase === "digits") setBubble(String(SEQ[seqIdx]));
    }).catch(function (err) {
      showFallback(
        (err && err.message === "load-fail")
          ? "手势识别库没加载出来（可能是网络问题）。用按钮拆信也一样～"
          : cameraErrMsg(err)
      );
    });
  }

  window.addEventListener("resize", function () { sizeCanvases(); });
  window.addEventListener("orientationchange", function () { setTimeout(sizeCanvases, 260); });

  window.BUG_GATE = { willShow: true, onOpened: onOpened };
  if (!booted) { booted = true; boot(); }
})();
