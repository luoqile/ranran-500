/* ==========================================================
   500 天蛋糕庆祝舞台（收信后兑换蛋糕时打开）
   1) 蛋糕从屏幕中央渐显 + 回弹弹出（ck-pop）
   2) 小熊虫从左侧走进来（步行动画），随后一起「端到面前」（整幕推近）
   3) 点小熊虫：它会抖一下并冒出气泡说话（「男女生共同养的小宠物」口吻）
   4) 点蛋糕吹蜡烛：火苗熄灭冒烟 → 全部照片快速弹出 → 聚拢拼出「500天快乐」
   ========================================================== */
(function () {
  "use strict";
  var root = null, cakeWrap, bug, bugInner, bubble, mosaic, finalbar, tipEl, againBtn, closeBtn, finalCloseBtn;
  var timers = [], bubbleTimer = 0, blown = false, poked = false;
  var lineIdx = -1, lines = [];

  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* 小熊虫（你们俩一起养的小宠物）的口语化台词 */
  var PET_LINES = [
    "呜哇——是我呀！你们俩一起养的小熊虫，今天也吃得饱饱的～",
    "爸爸刚才又偷偷看妈妈了，被我抓到了！",
    "我可是你们共同养的小宠物，要天天摸摸我才行！",
    "蛋糕是爸爸订的，夸奖都归妈妈，嘿嘿～",
    "摸摸头可以，摸肚子要加一条小鱼干！",
    "500 天啦！蜡烛我数过了，五根，一根都不许少吹！",
    "谁先吃第一口呀？我建议你们俩一起～",
    "哼，今天我可不躺平了，我要负责端蛋糕！",
    "你们俩吵架的时候，我都蹲在角落里假装是熊……现在终于不用啦！",
    "我到底是熊还是虫呀？不管啦，反正你们俩都爱我～"
  ];

  var CAKE_SVG =
    '<svg viewBox="0 0 260 250" role="img" aria-label="500 天蛋糕，上面插着五根蜡烛">' +
      '<defs>' +
        '<radialGradient id="ckFlameG" cx="50%" cy="34%" r="66%">' +
          '<stop offset="0%" stop-color="#FFF8D2"/><stop offset="52%" stop-color="#FFD24A"/><stop offset="100%" stop-color="#F26B4E"/>' +
        '</radialGradient>' +
      '</defs>' +
      '<ellipse cx="130" cy="230" rx="104" ry="12" fill="#120A05" opacity=".5"/>' +
      '<ellipse cx="130" cy="216" rx="114" ry="17" fill="#FFFDF6" stroke="#4A2E1B" stroke-width="6"/>' +
      '<ellipse cx="130" cy="212" rx="94" ry="11" fill="#F3E2BC"/>' +
      /* 下层 */
      '<rect x="36" y="152" width="188" height="62" rx="18" fill="#FFE38F" stroke="#4A2E1B" stroke-width="6"/>' +
      '<path d="M44 170 q10 15 20 0 q10 15 20 0 q10 15 20 0 q10 15 20 0 q10 15 20 0 q10 15 20 0 q10 15 20 0 q10 15 20 0" fill="none" stroke="#F26B4E" stroke-width="5.5" stroke-linecap="round"/>' +
      '<text x="130" y="203" text-anchor="middle" font-size="28" font-weight="900" fill="#4A2E1B" font-family="PingFang SC, Microsoft YaHei, sans-serif">500</text>' +
      /* 上层 */
      '<rect x="66" y="102" width="128" height="58" rx="18" fill="#FFFDF6" stroke="#4A2E1B" stroke-width="6"/>' +
      '<path d="M74 121 q9 14 18 0 q9 14 18 0 q9 14 18 0 q9 14 18 0 q9 14 18 0 q9 14 17 0" fill="none" stroke="#FF9F8A" stroke-width="5.5" stroke-linecap="round"/>' +
      /* 果子装饰 */
      '<g stroke="#4A2E1B" stroke-width="4">' +
        '<circle cx="92" cy="140" r="7" fill="#F26B4E"/><circle cx="114" cy="146" r="7" fill="#FFD24A"/>' +
        '<circle cx="146" cy="146" r="7" fill="#FF9F8A"/><circle cx="168" cy="140" r="7" fill="#F26B4E"/>' +
        '<circle cx="46" cy="204" r="7" fill="#F26B4E"/><circle cx="214" cy="204" r="7" fill="#F26B4E"/>' +
      '</g>' +
      /* 五根蜡烛 + 火苗 + 烟 */
      candle(92) + candle(111) + candle(130) + candle(149) + candle(168) +
    '</svg>';

  function candle(cx) {
    return '<g class="candle">' +
      '<rect x="' + (cx - 5.5) + '" y="66" width="11" height="38" rx="5" fill="#FFD24A" stroke="#4A2E1B" stroke-width="4"/>' +
      '<path d="M' + (cx - 5.5) + ' 80 h11 M' + (cx - 5.5) + ' 92 h11" stroke="#FF9F9A" stroke-width="3" opacity=".85"/>' +
      '<line x1="' + cx + '" y1="66" x2="' + cx + '" y2="59" stroke="#4A2E1B" stroke-width="3.5" stroke-linecap="round"/>' +
      '<g transform="translate(' + cx + ' 59)"><g class="flame">' +
        '<path d="M0 0 C -10 -9, -6 -24, 0 -33 C 6 -24, 10 -9, 0 0 Z" fill="url(#ckFlameG)" stroke="#F26B4E" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M0 -6 C -4 -11, -2 -18, 0 -22 C 2 -18, 4 -11, 0 -6 Z" fill="#FFF8D2"/>' +
      '</g></g>' +
      '<g transform="translate(' + cx + ' 56)"><circle class="smoke" cx="0" cy="-4" r="4.5" fill="#F3E7D2"/></g>' +
    '</g>';
  }

  /* ---------------- 建舞台 ---------------- */
  function build() {
    root = document.createElement("div");
    root.className = "cake-stage";
    root.id = "cakeStage";
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "500 天蛋糕");
    root.innerHTML =
      '<div class="ck-stars" aria-hidden="true"></div>' +
      '<button class="ck-close" type="button" aria-label="收起蛋糕画面">×</button>' +
      '<div class="ck-head">' +
        '<p class="ck-kicker">信收好了 · 给你们的 500 天</p>' +
        '<p class="ck-sub">小熊虫把蛋糕端来啦</p>' +
      '</div>' +
      '<div class="ck-actors">' +
        '<div class="ck-scene">' +
          '<div class="ck-bug" role="button" tabindex="0" aria-label="摸摸小熊虫，它会说话">' +
            '<div class="ck-bug-inner"><img src="mascot/bug-wave.webp" alt="小熊虫" width="600" height="614"></div>' +
            '<div class="ck-bubble" aria-live="polite"></div>' +
          '</div>' +
          '<div class="ck-cake-wrap" role="button" tabindex="0" aria-label="吹蜡烛">' +
            '<div class="ck-glow" aria-hidden="true"></div>' +
            '<div class="ck-cake">' + CAKE_SVG + '</div>' +
            '<p class="ck-tip">点一下蛋糕，吹灭蜡烛</p>' +
          '</div>' +
        '</div>' +
        '<div class="ck-mosaic" aria-hidden="true"></div>' +
        '<div class="ck-finalbar">' +
          '<p>呼——蜡烛吹灭啦 · <span style="color:#FFD24A">500 天快乐</span></p>' +
          '<div class="ck-fb-actions">' +
            '<button class="btn small" type="button" data-ck="again">再吹一次</button>' +
            '<button class="btn ghost small" type="button" data-ck="close">收下蛋糕</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<p class="ck-hint">摸摸小熊虫，它会说话</p>';

    document.body.appendChild(root);
    cakeWrap = root.querySelector(".ck-cake-wrap");
    bug = root.querySelector(".ck-bug");
    bugInner = root.querySelector(".ck-bug-inner");
    bubble = root.querySelector(".ck-bubble");
    mosaic = root.querySelector(".ck-mosaic");
    finalbar = root.querySelector(".ck-finalbar");
    tipEl = root.querySelector(".ck-tip");
    againBtn = root.querySelector("[data-ck='again']");
    closeBtn = root.querySelector(".ck-close");
    finalCloseBtn = root.querySelector("[data-ck='close']");

    // 小熊虫：点一下 → 说话 + 抖一下
    bug.addEventListener("click", poke);
    bug.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); poke(); } });
    // 蛋糕：点一下 → 吹蜡烛
    cakeWrap.addEventListener("click", blow);
    cakeWrap.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); blow(); } });

    againBtn.addEventListener("click", function () { open(); });
    closeBtn.addEventListener("click", close);
    finalCloseBtn.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && root && !root.hidden && !root.classList.contains("is-leaving")) close();
    });
  }

  /* ---------------- 小熊虫说话 ---------------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function say(text, hold) {
    if (!bubble) return;
    bubble.textContent = text;
    bubble.classList.add("show");
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { bubble.classList.remove("show"); bubbleTimer = 0; }, hold || 2800);
  }
  function hideBubble() {
    if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; }
    if (bubble) bubble.classList.remove("show");
  }
  function poke() {
    if (!lines.length) lines = shuffle(PET_LINES.slice());
    lineIdx = (lineIdx + 1) % lines.length;
    // 抖一下 + 说一句
    bug.classList.remove("is-poked");
    void bugInner.offsetWidth;
    bug.classList.add("is-poked");
    setTimeout(function () { if (bug) bug.classList.remove("is-poked"); }, 480);
    say(lines[lineIdx]);
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
  }

  /* ---------------- 照片拼字 ---------------- */
  function buildMosaic() {
    var cw = mosaic.clientWidth || Math.min(Math.round(window.innerWidth * 0.92), 520);
    var W = 720, H = 190;
    var scale = cw / W;
    var ch = Math.round(H * scale);
    mosaic.style.height = ch + "px";

    // 1) 把「500天快乐」画到离屏 canvas，按格子采样出字形里的点
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var x = cv.getContext("2d", { willReadFrequently: true });
    x.clearRect(0, 0, W, H);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = '900 128px "PingFang SC","HarmonyOS Sans SC","Microsoft YaHei","Arial Black",sans-serif';
    x.fillText("500天快乐", W / 2, H / 2 + 4);
    var data = x.getImageData(0, 0, W, H).data;
    var step = 15.5, pts = [];
    for (var gy = 0; gy < H; gy += step) {
      for (var gx = 0; gx < W; gx += step) {
        var cx = gx + step / 2, cy = gy + step / 2;
        if (cx >= W || cy >= H) continue;
        var a = data[((cy | 0) * W + (cx | 0)) * 4 + 3];
        if (a > 110) pts.push([cx, cy]);
      }
    }
    // 2) 收集走过的所有照片，循环铺在每个字形点上
    var photos = [];
    var D = window.DATA || {};
    (D.stations || []).forEach(function (st) { (st.photos || []).forEach(function (p) { photos.push(p); }); });
    if (!photos.length) photos = ["mascot/bug-wave.webp"];
    shuffle(photos);

    var tile = Math.max(8, step * scale * 1.07);
    mosaic.innerHTML = '<span class="ck-ghost" aria-hidden="true">500天快乐</span>';
    var ghost = mosaic.firstChild;
    ghost.style.fontSize = Math.round(cw * 0.176) + "px";

    var html = "";
    for (var i = 0; i < pts.length; i++) {
      var px = (pts[i][0] - W / 2) * scale;
      var py = (pts[i][1] - H / 2) * scale;
      var ang = Math.random() * Math.PI * 2;
      var rad = (0.34 + Math.random() * 0.34) * cw;
      var sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.86;
      var sr = (Math.random() * 2 - 1) * 46;
      // 聚拢延迟：离中心越远越晚一点点，收得更有层次
      var td = Math.round(Math.random() * 70 + (Math.hypot(px, py) / (cw * 0.42)) * 110);
      html += '<i style="width:' + tile.toFixed(1) + 'px;height:' + tile.toFixed(1) + 'px;' +
        'background-image:url(\'' + photos[i % photos.length] + '\');' +
        '--sx:' + sx.toFixed(1) + 'px;--sy:' + sy.toFixed(1) + 'px;--sr:' + sr.toFixed(0) + 'deg;' +
        '--tx:' + px.toFixed(1) + 'px;--ty:' + py.toFixed(1) + 'px;--td:' + td + 'ms"></i>';
    }
    mosaic.insertAdjacentHTML("beforeend", html);
  }

  function showMosaic() {
    mosaic.classList.remove("on", "burst", "converge", "settled");
    mosaic.innerHTML = "";
    buildMosaic();
    root.classList.add("mosaic-on");
    void mosaic.offsetWidth;
    mosaic.classList.add("on");
    setTimeout(function () { mosaic.classList.add("burst"); }, 40);          // 快速弹出
    setTimeout(function () { mosaic.classList.add("converge"); }, 470);      // 再聚拢
    setTimeout(function () {                                                // 拼好啦
      mosaic.classList.add("settled");
      root.classList.add("is-final");
    }, 470 + 680 + 190);
  }

  /* ---------------- 吹蜡烛 ---------------- */
  function blow() {
    if (blown || !root.classList.contains("is-ready")) return;
    blown = true;
    root.classList.remove("is-ready");
    cakeWrap.classList.add("is-blown");
    hideBubble();
    try { if (navigator.vibrate) navigator.vibrate([12, 36, 18]); } catch (e) {}
    say("呼——吹灭啦！");
    setTimeout(showMosaic, 640);
  }

  /* ---------------- 打开 / 关闭 / 重置 ---------------- */
  function clearT() { timers.forEach(clearTimeout); timers = []; if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } }
  function resetScene() {
    root.classList.remove("is-cake", "is-serve", "is-ready", "mosaic-on", "is-final", "is-leaving");
    cakeWrap.classList.remove("is-pop", "is-blown");
    bug.classList.remove("is-in", "is-walking", "is-poked");
    hideBubble();
    mosaic.classList.remove("on", "burst", "converge", "settled");
    mosaic.innerHTML = "";
    mosaic.style.height = "10px";
    blown = false;
  }

  function open() {
    if (!root) build();
    clearT();
    resetScene();
    root.hidden = false;
    document.body.classList.add("ck-lock");
    void root.offsetWidth;

    // ① 蛋糕：渐显 + 回弹弹出
    root.classList.add("is-cake");
    cakeWrap.classList.add("is-pop");
    timers.push(setTimeout(function () {
      cakeWrap.classList.remove("is-pop");          // 动画结束，改由 .is-cake 的同位置终态接管
      void cakeWrap.offsetWidth;
    }, 980));
    // ② 小熊虫：从左侧走进来
    timers.push(setTimeout(function () { bug.classList.add("is-in", "is-walking"); }, 1040));
    // ③ 一起推到面前（整幕推近，小熊虫站到蛋糕后）
    timers.push(setTimeout(function () {
      root.classList.add("is-serve");
      timers.push(setTimeout(function () { bug.classList.remove("is-walking"); }, 1160));
    }, 2380));
    // ④ 就绪：提示吹蜡烛 + 小熊虫招呼
    timers.push(setTimeout(function () {
      root.classList.add("is-ready");
      say("500 天快乐！快吹蜡烛吧～", 3200);
    }, 3660));

    if (!REDUCED) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
  }

  function close() {
    if (!root || root.hidden) return;
    clearT();
    root.classList.add("is-leaving");
    setTimeout(function () {
      root.hidden = true;
      root.classList.remove("is-leaving");
      document.body.classList.remove("ck-lock");
    }, 460);
  }

  window.BugCake = { open: open, close: close };
})();
