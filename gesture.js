/* ==========================================================
   点头拆信（封面 index.html 专用，纯原生 JS，不依赖任何外部库）
   之前「手势 3/2/1」用的识别库总会加载失败 → 改成「点头」：
   - 摄像头只做本地分析，不把画面显示在页面上（视频元素藏在屏幕外）
   - 点头检测：把每帧缩成 96×72 灰度图，取脸部中央带的「行亮度投影」，
     与上一帧做一维平移匹配得到头部上下位移 dy；先明显向下、再明显回正 → 判定一次点头
   - 点头 → 小熊虫也向你点头 → 慢慢把信打开（交给拆信封动画）
   - 开信后右下角留一枚提示：再点个头，把信合上 → 倒放合信 → 「下一站 秦皇岛」
   - 摄像头不可用 / 拒绝权限：直接给按钮拆信，功能不受影响
   ========================================================== */
(function () {
  "use strict";
  var gate = document.getElementById("nodGate");
  if (!gate) return;

  var KEY = "bug500-env";
  var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var seen = false;
  try { seen = sessionStorage.getItem(KEY) === "1"; } catch (e) {}
  var canMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  // 不启用：让拆信脚本走原来的按钮模式（已看过 / 减少动画 / 不支持摄像头）
  if (reduced || seen || !canMedia || /[?&]replay=1/.test(location.search)) {
    window.BUG_GATE = { willShow: false };
    return;
  }

  /* ---------------- DOM ---------------- */
  var video = document.getElementById("nodVideo");
  var nodMain = document.getElementById("nodMain");
  var nodSub = document.getElementById("nodSub");
  var nodPrimary = document.getElementById("nodPrimary");
  var nodRetry = document.getElementById("nodRetry");
  var nodSkip = document.getElementById("nodSkip");
  var nodFbText = document.getElementById("nodFbText");
  var nodDock = document.getElementById("nodDock");
  var nodDockClose = document.getElementById("nodDockClose");

  /* ---------------- 状态 ---------------- */
  var mode = "gate";                 // gate | opening | idle | dock | closing | closed
  var stream = null, rafId = 0, lastSample = 0, acked = false, wantDock = false, bootTimer = 0;
  var W = 96, H = 72;
  var work = document.createElement("canvas"); work.width = W; work.height = H;
  var wctx = work.getContext("2d", { willReadFrequently: true });
  var prevProf = null, dyS = 0, downRun = 0, upRun = 0, armed = false, armedAt = 0;
  var nextNodAllowedAt = 0;

  // 阈值（单位：72 行灰度图里的像素；1.7px ≈ 画面高度的 2.4%）
  var DOWN_TH = 1.7;                 // 先向下累计这么多
  var UP_TH = 1.1;                   // 再回正这么多
  var MAX_SHIFT = 5;                 // 单帧最多估 5 像素位移
  var COOLDOWN = 1300;               // 两次点头之间的冷却（毫秒）

  function setBubble(main, sub) {
    nodMain.textContent = main;
    nodSub.textContent = sub || "";
  }
  function resetNod() {
    prevProf = null; dyS = 0; downRun = 0; upRun = 0; armed = false;
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ---------------- 摄像头（画面不显示，只用于分析） ---------------- */
  function startCamera() {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } }
    }).then(function (s) {
      stream = s;
      video.srcObject = s;
      return video.play().catch(function () {});
    });
  }
  function stopCamera() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stream = null;
    }
    try { video.srcObject = null; } catch (e) {}
    resetNod();
  }
  function errText(err) {
    var n = err && err.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "摄像头权限没开，没关系，用按钮拆信也一样～";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "这台设备上没找到摄像头，用按钮拆信也一样～";
    if (n === "NotReadableError") return "摄像头被别的程序占用了，关掉它再试一次，或者直接点按钮拆信。";
    return "摄像头没打开成功，可以直接用按钮拆信。";
  }

  /* ---------------- 点头检测 ---------------- */
  // 1) 每 ~66ms 抓一帧，缩成 96×72 灰度
  // 2) 取脸部中央带（x 28%~72%，y 10%~80%）的逐行平均亮度，得到一条 1D「行投影」
  // 3) 与上一帧做 −5..+5 像素的一维平移匹配：当前第 y 行 ≈ 上一帧第 y−s 行，取误差最小的 s 作为 dy
  //    （s>0 表示画面内容整体下移 = 低头；s<0 = 抬头）
  // 4) 先累计向下位移 ≥ DOWN_TH，再累计向上回正 ≥ UP_TH，且在 1.8 秒内完成 → 判定一次「明显点头」
  function sample(now) {
    if (!stream || video.readyState < 2 || video.videoWidth === 0) return;
    wctx.drawImage(video, 0, 0, W, H);
    var d;
    try { d = wctx.getImageData(0, 0, W, H).data; } catch (e) { return; }

    var x0 = Math.round(W * 0.28), x1 = Math.round(W * 0.72);
    var y0 = Math.round(H * 0.10), y1 = Math.round(H * 0.80);
    var rows = y1 - y0, cols = x1 - x0;
    var prof = new Float32Array(rows);
    var mn = 255, mx = 0;
    for (var y = 0; y < rows; y++) {
      var sum = 0, base = (y + y0) * W * 4;
      for (var x = x0; x < x1; x++) {
        var i = base + x * 4;
        sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      }
      var v = sum / cols;
      prof[y] = v;
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    // 画面太黑 / 太平（没有纹理）：不做位移估计
    if (mx - mn < 6) { prevProf = prof; decay(); return; }

    if (prevProf && prevProf.length === rows) {
      var bestS = 0, bestCost = Infinity, zeroCost = 0;
      for (var s = -MAX_SHIFT; s <= MAX_SHIFT; s++) {
        var c = 0, n = 0;
        var ys = Math.max(0, s), ye = Math.min(rows, rows + s);
        for (var k = ys; k < ye; k++) {
          var diff = prof[k] - prevProf[k - s];
          c += diff * diff; n++;
        }
        c = n ? c / n : Infinity;
        if (c < bestCost) { bestCost = c; bestS = s; }
        if (s === 0) zeroCost = c;
      }
      // 只有「确实比不动更像」时才认这个位移
      if (zeroCost - bestCost > 1.2 && bestCost < 150) {
        dyS = dyS * 0.45 + bestS * 0.55;      // 轻度平滑
        feed(dyS, now);
      } else {
        decay();
      }
    }
    prevProf = prof;
  }

  function decay() {
    dyS *= 0.7;
    downRun *= 0.9;
    if (!armed) upRun *= 0.9;
  }

  function feed(dy, now) {
    if (now < nextNodAllowedAt) return;
    if (dy > 0.4) {                            // 头在往下
      downRun = Math.min(9, downRun + dy);
      upRun = 0;
    } else if (dy < -0.4) {                    // 头在往上回
      upRun += -dy;
      downRun = Math.max(0, downRun - 0.3);
    }
    if (!armed && downRun >= DOWN_TH) { armed = true; armedAt = now; upRun = 0; }
    if (armed && upRun >= UP_TH) {             // 下去又回来 → 一次明显点头
      armed = false; downRun = 0; upRun = 0; dyS = 0;
      nextNodAllowedAt = now + COOLDOWN;
      onNod(now);
    } else if (armed && now - armedAt > 1800) {
      armed = false; downRun = 0; upRun = 0;
    }
  }

  function frame(t) {
    rafId = requestAnimationFrame(frame);
    if (mode !== "gate" && mode !== "dock") return;
    if (!stream || document.hidden) return;
    if (t - lastSample < 66) return;
    lastSample = t;
    sample(t);
  }

  /* ---------------- 点头之后发生了什么 ---------------- */
  function onNod(now) {
    if (mode === "gate" && !acked) {
      acked = true;
      wantDock = true;
      stopCamera();   // 点头一成功立刻关掉摄像头硬件流，避免开信叠化/展开动画与摄像头抢 GPU
      gate.classList.add("is-ack");                      // 小熊虫也向你点头
      setBubble("好嘞！收到啦", "小熊虫慢慢帮你把信拆开～");
      vibrate([20, 40, 30]);
      /* 先让点头回弹和气泡留足时间（1.15s），随后点头页慢慢淡出，
         信封同时在底下柔和淡入叠化（不再瞬间隐藏硬切），开信动作等信封落定后再开始 */
      setTimeout(function () {
        gate.classList.add("is-leaving");
        document.body.classList.remove("gate-lock");
        mode = "opening";
        if (window.bugEnv && window.bugEnv.play) window.bugEnv.play({ fromNod: true });
      }, 1150);
      setTimeout(function () {
        gate.hidden = true;
        gate.classList.remove("is-leaving");
        setTimeout(function () { gate.classList.remove("is-ack"); }, 100);
      }, 2300);
    } else if (mode === "dock") {
      wantDock = false;
      mode = "closing";
      nodDock.hidden = true;
      vibrate([20, 40, 30]);
      stopCamera();
      if (window.bugEnv && window.bugEnv.closeByGesture) window.bugEnv.closeByGesture();
    }
  }

  /* 拆信完成后：显示右下角提示，再点个头就合上信 */
  function onOpened() {
    if (!wantDock || mode === "closed" || mode === "closing") return;
    mode = "dock";
    nodDock.hidden = false;
    resetNod();
    nextNodAllowedAt = performance.now() + 1500;         // 刚拆完先别误触
    if (stream) { if (!rafId) { lastSample = 0; rafId = requestAnimationFrame(frame); } return; }
    startCamera().then(function () {
      if (mode === "dock" && !rafId) { lastSample = 0; rafId = requestAnimationFrame(frame); }
    }).catch(function () {});
  }

  /* ---------------- 跳过 / 回退 ---------------- */
  function skipGate() {
    wantDock = false;
    if (gate.hidden) return;
    stopCamera();
    gate.classList.add("is-leaving");
    document.body.classList.remove("gate-lock");
    setTimeout(function () {
      gate.hidden = true;
      gate.classList.remove("is-leaving", "is-ack", "is-fallback");
    }, 320);
    if (window.bugEnv && window.bugEnv.showClosed) window.bugEnv.showClosed();
  }
  function showFallback(msg) {
    gate.classList.add("is-fallback");
    nodFbText.textContent = msg;
  }
  function boot() {
    gate.hidden = false;
    document.body.classList.add("gate-lock");
    gate.classList.remove("is-fallback", "is-leaving", "is-ack");
    acked = false; mode = "gate";
    resetNod(); nextNodAllowedAt = 0;
    setBubble("正在叫醒摄像头…", "稍等一下下");
    clearTimeout(bootTimer);
    /* 先把点头指引画面画出来，再拉起摄像头硬件（避免首帧和权限框/ISP 初始化抢主线程） */
    bootTimer = setTimeout(function () {
      if (mode !== "gate") return;
      startCamera().then(function () {
        if (mode !== "gate") { stopCamera(); return; }
        if (!acked) setBubble("对着镜头，点个头", "小熊虫收到，就帮你把信打开");
        if (!rafId) { lastSample = 0; rafId = requestAnimationFrame(frame); }
      }).catch(function (err) {
        if (mode === "gate") showFallback(errText(err));
      });
    }, 200);
  }

  nodSkip.addEventListener("click", skipGate);
  nodPrimary.addEventListener("click", skipGate);
  nodRetry.addEventListener("click", boot);
  nodDockClose.addEventListener("click", function () {
    wantDock = false; nodDock.hidden = true; mode = "closed"; stopCamera();
  });

  window.addEventListener("pagehide", function () { if (rafId) stopCamera(); });
  window.BUG_GATE = { willShow: true, onOpened: onOpened };
  boot();
})();
