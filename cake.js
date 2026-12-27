/* ==========================================================
   500 天蛋糕庆祝舞台（收信后兑换蛋糕时打开）
   1) 蛋糕从屏幕中央渐显 + 回弹弹出（ck-pop）
   2) 小熊虫从左侧走进来（步行动画），随后一起「端到面前」（整幕推近）
   3) 点小熊虫：它会抖一下并冒出气泡说话（「男女生共同养的小宠物」口吻）
   4) 吹蜡烛（高配版）：
      - 火焰逐帧摇曳（rAF 噪声驱动：缩放 / 倾斜 / 摆动 + 底层火光呼吸 + 飘浮火星）
      - 点击蛋糕 = 一口快气；按住蛋糕 = 持续吹气（火苗被吹歪、金白色气流划过、松开后熄灭）
      - 逐根熄灭：火苗塌缩、灯芯余烬由亮转暗、每根冒出多缕带模糊的烟，边升边左右飘散
      - 吹灭瞬间迸出一圈火星，环境光整体变暗
   5) 全部吹灭后：12 张照片快速弹出 → 错峰聚拢拼出「500天快乐」
   ========================================================== */
(function () {
  "use strict";
  var root = null, cakeWrap, bug, bugInner, bubble, mosaic, finalbar, closeBtn, finalCloseBtn, againBtn;
  var firelightEl, embersEl, windEl, smokeEl;
  var flames = [], candleEls = [];
  var timers = [], bubbleTimer = 0;
  var blown = false, pressing = false, pressTimer = 0;
  var fxRaf = 0, fxStopped = false, blowBend = 0, blowTarget = 0;
  var lineIdx = -1, lines = [];
  var CANDLE_X = [35.4, 42.7, 50, 57.3, 65.4];   // 五根蜡烛在蛋糕上的横向位置（%）
  var WICK_Y = 24.2;                              // 灯芯顶端的纵向位置（%）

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

  /* ---------------- 蛋糕插画（五根蜡烛） ---------------- */
  function candle(cx) {
    return '<g class="candle">' +
      '<rect x="' + (cx - 5.5) + '" y="66" width="11" height="38" rx="5" fill="#FFD24A" stroke="#4A2E1B" stroke-width="4"/>' +
      '<path d="M' + (cx - 5.5) + ' 80 h11 M' + (cx - 5.5) + ' 92 h11" stroke="#FF9F9A" stroke-width="3" opacity=".85"/>' +
      '<line x1="' + cx + '" y1="66" x2="' + cx + '" y2="59" stroke="#4A2E1B" stroke-width="3.5" stroke-linecap="round"/>' +
      '<g transform="translate(' + cx + ' 59)"><g class="flame">' +
        '<path class="flame-halo" d="M0 6 C -17 -6, -12 -30, 0 -48 C 12 -30, 17 -6, 0 6 Z" fill="#FF9F3A" opacity=".28" filter="url(#ckBlur)"/>' +
        '<path class="flame-a" d="M0 0 C -10 -9, -6.5 -24, 0 -34 C 6.5 -24, 10 -9, 0 0 Z" fill="url(#ckFlameG)" stroke="#F26B4E" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path class="flame-b" d="M0 -3 C -5.5 -9, -3.4 -19, 0 -25 C 3.4 -19, 5.5 -9, 0 -3 Z" fill="#FFE98A"/>' +
        '<path class="flame-c" d="M0 -5 C -2.6 -9, -1.6 -14, 0 -18 C 1.6 -14, 2.6 -9, 0 -5 Z" fill="#FFFBE8"/>' +
        '<path class="flame-blue" d="M0 1 C -3 -1, -2.4 -4, 0 -6 C 2.4 -4, 3 -1, 0 1 Z" fill="#7FB8FF" opacity=".75"/>' +
      '</g></g>' +
      '<circle class="ember" cx="' + cx + '" cy="60" r="2.6"/>' +
    '</g>';
  }

  var CAKE_SVG =
    '<svg viewBox="0 0 260 250" role="img" aria-label="500 天蛋糕，上面插着五根蜡烛">' +
      '<defs>' +
        '<radialGradient id="ckFlameG" cx="50%" cy="34%" r="66%">' +
          '<stop offset="0%" stop-color="#FFF8D2"/><stop offset="46%" stop-color="#FFD24A"/><stop offset="100%" stop-color="#F26B4E"/>' +
        '</radialGradient>' +
        '<filter id="ckBlur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="3.6"/></filter>' +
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
      candle(92) + candle(111) + candle(130) + candle(149) + candle(168) +
    '</svg>';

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
        '<p class="ck-sub" id="ckSub">小熊虫把蛋糕端来啦</p>' +
      '</div>' +
      '<div class="ck-actors">' +
        '<div class="ck-scene">' +
          '<div class="ck-dream" aria-hidden="true">' +
            '<div class="ck-nebula"></div>' +
            '<div class="ck-bokeh" id="ckBokeh"></div>' +
            '<div class="ck-rings"><i></i><i></i><i></i><i></i><b></b></div>' +
            '<div class="ck-tree" id="ckTree">' +
              '<div class="ck-tree-glow"></div>' +
              '<svg class="ck-tree-svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMax meet">' +
                '<defs>' +
                  '<linearGradient id="ckTrunkG" x1="0" y1="1" x2="0" y2="0">' +
                    '<stop offset="0%" stop-color="#F3B76B"/><stop offset="45%" stop-color="#FFD892"/><stop offset="100%" stop-color="#FFEFD0"/>' +
                  '</linearGradient>' +
                  '<filter id="ckTreeBlur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>' +
                '</defs>' +
                '<g fill="none" stroke="url(#ckTrunkG)" stroke-linecap="round" filter="url(#ckTreeBlur)" opacity=".55">' +
                  '<path d="M200 300 C 197 258 192 228 198 196" stroke-width="20"/>' +
                  '<path d="M197 205 C 172 176 142 154 112 134" stroke-width="11"/>' +
                  '<path d="M199 194 C 224 164 252 144 288 124" stroke-width="11"/>' +
                  '<path d="M197 178 C 186 142 182 112 192 80" stroke-width="9"/>' +
                '</g>' +
                '<g fill="none" stroke="url(#ckTrunkG)" stroke-linecap="round">' +
                  '<path class="ck-t-trunk" d="M200 300 C 197 258 192 228 198 196" stroke-width="17"/>' +
                  '<path class="ck-t-b1" d="M197 205 C 172 176 142 154 112 134" stroke-width="9"/>' +
                  '<path class="ck-t-b2" d="M199 194 C 224 164 252 144 288 124" stroke-width="9"/>' +
                  '<path class="ck-t-b3" d="M197 178 C 186 142 182 112 192 80" stroke-width="7.5"/>' +
                  '<path class="ck-t-b4" d="M176 180 C 152 170 132 160 108 152" stroke-width="5.5"/>' +
                  '<path class="ck-t-b5" d="M222 166 C 244 168 262 166 282 158" stroke-width="5.5"/>' +
                  '<path class="ck-t-b6" d="M150 156 C 146 134 140 118 128 104" stroke-width="4.5"/>' +
                  '<path class="ck-t-b7" d="M252 148 C 258 128 262 114 268 100" stroke-width="4.5"/>' +
                  '<path class="ck-t-b8" d="M190 128 C 170 112 156 102 142 92" stroke-width="4"/>' +
                  '<path class="ck-t-b9" d="M192 108 C 208 94 222 86 238 82" stroke-width="4"/>' +
                '</g>' +
              '</svg>' +
              '<div class="ck-blossoms" id="ckBlossoms"></div>' +
            '</div>' +
            '<div class="ck-big" id="ckBig"><span class="ck-big-num">500</span><span class="ck-big-day">天</span></div>' +
            '<div class="ck-petals" id="ckPetals"></div>' +
          '</div>' +
          '<div class="ck-bug" role="button" tabindex="0" aria-label="摸摸小熊虫，它会说话">' +
            '<div class="ck-bug-inner"><img src="mascot/bug-wave.webp" alt="小熊虫" width="600" height="614"></div>' +
            '<div class="ck-bubble" aria-live="polite"></div>' +
          '</div>' +
          '<div class="ck-cake-wrap" role="button" tabindex="0" aria-label="按住或点击蛋糕，吹蜡烛">' +
            '<div class="ck-glow" aria-hidden="true"></div>' +
            '<div class="ck-firelight" id="ckFirelight" aria-hidden="true"></div>' +
            '<div class="ck-cake">' + CAKE_SVG + '</div>' +
            '<div class="ck-fx" aria-hidden="true">' +
              '<div class="ck-embers" id="ckEmbers"></div>' +
              '<div class="ck-wind" id="ckWind"></div>' +
              '<div class="ck-smoke" id="ckSmoke"></div>' +
            '</div>' +
            '<p class="ck-tip" id="ckTip">按住蛋糕吹气 · 也可以直接点一下</p>' +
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
      '<p class="ck-hint">摸摸小熊虫，它会说话 · 蛋糕可以按住吹气</p>';

    document.body.appendChild(root);
    cakeWrap = root.querySelector(".ck-cake-wrap");
    bug = root.querySelector(".ck-bug");
    bugInner = root.querySelector(".ck-bug-inner");
    bubble = root.querySelector(".ck-bubble");
    mosaic = root.querySelector(".ck-mosaic");
    finalbar = root.querySelector(".ck-finalbar");
    againBtn = root.querySelector("[data-ck='again']");
    closeBtn = root.querySelector(".ck-close");
    finalCloseBtn = root.querySelector("[data-ck='close']");
    firelightEl = root.querySelector("#ckFirelight");
    embersEl = root.querySelector("#ckEmbers");
    windEl = root.querySelector("#ckWind");
    smokeEl = root.querySelector("#ckSmoke");

    candleEls = Array.prototype.slice.call(cakeWrap.querySelectorAll(".candle"));
    flames = candleEls.map(function (c, i) {
      var f = c.querySelector(".flame");
      if (f) f.__ph = i * 1.37 + Math.random();
      return f;
    });
    buildAmbientFx();
    buildDream();

    // 小熊虫：点一下 → 说话 + 抖一下
    bug.addEventListener("click", poke);
    bug.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); poke(); } });
    // 蛋糕：按住吹气 / 点一下也能吹
    cakeWrap.addEventListener("pointerdown", blowDown);
    window.addEventListener("pointerup", blowUp);
    window.addEventListener("pointercancel", blowUp);
    cakeWrap.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) blowDown(e); }
    });
    cakeWrap.addEventListener("keyup", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); blowUp(e); }
    });
    cakeWrap.addEventListener("click", function (e) {
      // 读屏 / 键盘 / 程序触发的 click（没有走过 pointerdown）：快速吹一口
      if (e.detail !== 0 && !e.pointerType && e.isTrusted) return;
      if (blown || pressing || !root.classList.contains("is-ready")) return;
      beginBlowing();
      setTimeout(function () { pressing = false; extinguish(); }, 170);
    });

    againBtn.addEventListener("click", function () { open(); });
    closeBtn.addEventListener("click", close);
    finalCloseBtn.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && root && !root.hidden && !root.classList.contains("is-leaving")) close();
    });
  }

  /* ---------------- 梦境背景：光之树 / 花瓣 / 光斑 / 金环（参考「欢迎来到 2027」的呈现） ---------------- */
  function buildDream() {
    var blossomsEl = root.querySelector("#ckBlossoms");
    var petalsEl = root.querySelector("#ckPetals");
    var bokehEl = root.querySelector("#ckBokeh");

    // 花冠：围绕几簇枝头撒发光的花团（比 svg 更容易做逐朵绽放）
    if (blossomsEl) {
      var clusters = [
        [30, 44, 22, 15], [40, 34, 20, 14], [50, 26, 22, 14], [60, 34, 20, 14], [70, 44, 22, 15],
        [36, 52, 16, 10], [64, 52, 16, 10], [50, 40, 26, 14], [33, 36, 14, 10], [67, 36, 14, 10],
        [45, 46, 16, 10], [55, 46, 16, 10], [50, 33, 14, 9]
      ];
      var html = "", i, k;
      for (i = 0; i < 96; i++) {
        var c = clusters[i % clusters.length];
        var ang = Math.random() * Math.PI * 2, rr = Math.pow(Math.random(), 0.62);
        var x = c[0] + Math.cos(ang) * rr * c[2];
        var y = c[1] + Math.sin(ang) * rr * c[3];
        var size = 5 + Math.random() * 10;
        var delay = Math.round((Math.abs(x - 50) / 50) * 380 + Math.random() * 300 + 120);
        var warm = Math.random() < 0.22;
        html += '<i class="ck-bl" style="left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) + '%;width:' + size.toFixed(1) + 'px;height:' + size.toFixed(1) + 'px;' +
          '--d:' + delay + 'ms;--fl:' + (1.8 + Math.random() * 2.4).toFixed(2) + 's;--fd:' + (Math.random() * 2).toFixed(2) + 's;' +
          '--hue:' + (warm ? '#FFF3D6' : '#FFE4F0') + '"></i>';
      }
      blossomsEl.innerHTML = html;
    }

    // 背景光斑（虚化的暖粉/金圆点，制造景深）
    if (bokehEl) {
      var bh = "";
      for (i = 0; i < 12; i++) {
        var bsize = 14 + Math.random() * 34;
        bh += '<i style="left:' + (4 + Math.random() * 92).toFixed(1) + '%;top:' + (8 + Math.random() * 70).toFixed(1) + '%;width:' + bsize.toFixed(0) + 'px;height:' + bsize.toFixed(0) + 'px;' +
          '--bd:' + (Math.random() * 4).toFixed(2) + 's;--bf:' + (3.4 + Math.random() * 2.6).toFixed(2) + 's;opacity:' + (0.1 + Math.random() * 0.16).toFixed(2) + ';' +
          'background:radial-gradient(circle, ' + (Math.random() < 0.5 ? 'rgba(255,214,240,.95)' : 'rgba(255,226,170,.95)') + ' 0%, rgba(255,200,230,0) 68%)"></i>';
      }
      bokehEl.innerHTML = bh;
    }

    // 持续飘落的花瓣
    if (petalsEl) {
      var ph = "";
      for (i = 0; i < 24; i++) {
        var ps = 7 + Math.random() * 9;
        var dur = 7.5 + Math.random() * 8;
        var del = -(Math.random() * dur);
        ph += '<i class="ck-petal" style="left:' + (-6 + Math.random() * 112).toFixed(1) + '%;width:' + ps.toFixed(1) + 'px;height:' + (ps * 0.72).toFixed(1) + 'px;' +
          '--pd:' + del.toFixed(2) + 's;--pf:' + dur.toFixed(2) + 's;--swx:' + (Math.random() * 90 - 45).toFixed(0) + 'px;--rot:' + (Math.random() * 360 + 180).toFixed(0) + 'deg;' +
          '--po:' + (0.5 + Math.random() * 0.45).toFixed(2) + ';filter:blur(' + (Math.random() < 0.35 ? (0.8 + Math.random() * 1.6) : 0).toFixed(1) + 'px)"></i>';
      }
      petalsEl.innerHTML = ph;
    }
  }

  // 光核落定的那一下：从中间迸出一圈花瓣（只在开场播一次，用完即删）
  function petalBurst() {
    var petalsEl = root && root.querySelector("#ckPetals");
    if (!petalsEl) return;
    for (var i = 0; i < 16; i++) {
      var p = document.createElement("i");
      p.className = "ck-petal burst";
      var ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
      var dist = 90 + Math.random() * 130;
      var sz = 7 + Math.random() * 8;
      p.style.cssText = "left:50%;top:34%;width:" + sz.toFixed(1) + "px;height:" + (sz * 0.74).toFixed(1) + "px;" +
        "--tx:" + (Math.cos(ang) * dist).toFixed(0) + "px;--ty:" + (Math.sin(ang) * dist * 0.62 - 28).toFixed(0) + "px;" +
        "--rot:" + (Math.random() * 320 - 160).toFixed(0) + "deg;--bd:" + (Math.random() * 90).toFixed(0) + "ms";
      petalsEl.appendChild(p);
      (function (el) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1900); })(p);
    }
  }

  /* ---------------- 环境粒子：飘浮火星 + 气流条 ---------------- */
  function buildAmbientFx() {
    if (windEl) {
      var h = "", i;
      for (i = 0; i < 9; i++) {
        h += '<i style="left:' + (8 + i * 9) + '%;bottom:' + (4 + (i * 29) % 46) + '%;--a:' + (-8 - (i * 7) % 15) + 'deg;--d:' + (i * 82) + 'ms;width:' + (20 + (i * 11) % 24) + 'px;--durn:' + (0.62 + (i % 3) * 0.12) + 's"></i>';
      }
      windEl.innerHTML = h;
    }
    if (embersEl) {
      var e = "";
      for (var k = 0; k < 9; k++) {
        var cx = CANDLE_X[k % 5] + (Math.random() * 12 - 6);
        e += '<i style="left:' + cx.toFixed(1) + '%;top:' + (WICK_Y + 1 + Math.random() * 5).toFixed(1) + '%;--dx:' + (Math.random() * 22 - 11).toFixed(0) + 'px;--dur:' + (1.9 + Math.random() * 1.4).toFixed(2) + 's;--d:' + (Math.random() * 2.4).toFixed(2) + 's"></i>';
      }
      embersEl.innerHTML = e;
    }
  }

  /* ---------------- 火焰动画：rAF 噪声驱动 ---------------- */
  function tickFx(ts) {
    fxRaf = requestAnimationFrame(tickFx);
    if (fxStopped) return;
    var t = ts / 1000;
    blowBend += (blowTarget - blowBend) * 0.16;          // 吹气时火苗被吹歪的弯曲量（缓动过渡）
    for (var i = 0; i < flames.length; i++) {
      var f = flames[i];
      if (!f || f.__out) continue;
      var ph = f.__ph;
      var n1 = Math.sin(t * 11.3 + ph * 6.3);
      var n2 = Math.sin(t * 7.1 + ph * 4.1 + 1.7);
      var n3 = Math.sin(t * 5.3 + ph * 8.3 + 0.6);
      var n4 = Math.sin(t * 23.7 + ph * 9.1 + 2.2);
      var sx = 1 + 0.06 * n1 + 0.03 * n4 - blowBend * 0.22 + blowBend * n4 * 0.05;
      var sy = 1 + 0.09 * n2 + 0.04 * n4 - blowBend * 0.52 + blowBend * n1 * 0.06;
      var rot = (-2 + 5 * n3) + blowBend * ((i % 2) ? -34 : -30) + blowBend * n1 * 7;
      f.style.transform = "translate(" + (blowBend * -2.5).toFixed(2) + "px,0) rotate(" + rot.toFixed(1) + "deg) scale(" + Math.max(0.2, sx).toFixed(3) + "," + Math.max(0.12, sy).toFixed(3) + ")";
    }
    if (firelightEl) {
      firelightEl.style.opacity = ((0.76 + 0.13 * Math.sin(t * 9.3) + 0.07 * Math.sin(t * 15.7 + 1) + 0.04 * Math.sin(t * 26.1)) * (1 - blowBend * 0.12)).toFixed(3);
    }
  }
  function startFx() {
    if (fxRaf) cancelAnimationFrame(fxRaf);
    fxStopped = false;
    fxRaf = requestAnimationFrame(tickFx);
  }
  function stopFx() {
    if (fxRaf) { cancelAnimationFrame(fxRaf); fxRaf = 0; }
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
    bug.classList.remove("is-poked");
    void bugInner.offsetWidth;
    bug.classList.add("is-poked");
    setTimeout(function () { if (bug) bug.classList.remove("is-poked"); }, 480);
    say(lines[lineIdx]);
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
  }

  /* ---------------- 吹蜡烛：按住 = 持续吹气，松开/点一下 = 吹灭 ---------------- */
  function beginBlowing() {
    pressing = true;
    root.classList.remove("is-ready");
    root.classList.add("is-blowing");
    blowTarget = 1;
    hideBubble();
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(function () { pressing = false; extinguish(); }, 1050);   // 一直按着也会吹灭
  }
  function blowDown(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (blown || pressing || !root.classList.contains("is-ready")) return;
    beginBlowing();
  }
  function blowUp() {
    if (!pressing || blown) return;
    pressing = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    extinguish();
  }

  function spawnSmoke(ci) {
    if (!smokeEl) return;
    var x = CANDLE_X[ci] || 50;
    var n = 5;
    for (var k = 0; k < n; k++) {
      var w = document.createElement("i");
      w.className = "ck-puff" + (k >= 3 ? " big" : "");
      w.style.left = (x + (Math.random() * 5 - 2.5)).toFixed(1) + "%";
      w.style.top = (WICK_Y + (Math.random() * 1.6 - 0.8)).toFixed(1) + "%";
      var drift = (Math.random() * 46 - 23) + (k % 2 ? 8 : -8);
      w.style.setProperty("--dx", drift.toFixed(0) + "px");
      w.style.setProperty("--s", (0.55 + Math.random() * 0.55).toFixed(2));
      w.style.setProperty("--rot", (Math.random() * 50 - 25).toFixed(0) + "deg");
      w.style.setProperty("--d", (k * 130 + Math.random() * 90).toFixed(0) + "ms");
      w.style.setProperty("--dur", (1750 + Math.random() * 800).toFixed(0) + "ms");
      smokeEl.appendChild(w);
    }
    // 一股更柔的大烟雾，给整根蜡烛一层“气”
    var big = document.createElement("i");
    big.className = "ck-puff plume";
    big.style.left = x.toFixed(1) + "%";
    big.style.top = (WICK_Y - 1).toFixed(1) + "%";
    big.style.setProperty("--dx", (Math.random() * 34 - 17).toFixed(0) + "px");
    big.style.setProperty("--s", "1.5");
    big.style.setProperty("--d", "120ms");
    big.style.setProperty("--dur", "2500ms");
    big.style.setProperty("--rot", "26deg");
    smokeEl.appendChild(big);
  }

  function spawnSparks(ci) {
    if (!smokeEl) return;
    var x = CANDLE_X[ci] || 50;
    for (var k = 0; k < 4; k++) {
      var s = document.createElement("i");
      s.className = "ck-spark";
      s.style.left = x.toFixed(1) + "%";
      s.style.top = WICK_Y.toFixed(1) + "%";
      var ang = Math.random() * Math.PI * 2, r = 14 + Math.random() * 22;
      s.style.setProperty("--tx", (Math.cos(ang) * r).toFixed(0) + "px");
      s.style.setProperty("--ty", (-Math.abs(Math.sin(ang)) * r - 6).toFixed(0) + "px");
      s.style.setProperty("--d", (Math.random() * 80).toFixed(0) + "ms");
      smokeEl.appendChild(s);
    }
  }

  function extinguish() {
    if (blown) return;
    blown = true; pressing = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    root.classList.remove("is-blowing", "is-ready");
    root.classList.add("candles-out");
    cakeWrap.classList.add("is-blown");
    blowTarget = 0;
    hideBubble();
    try { if (navigator.vibrate) navigator.vibrate([12, 36, 18]); } catch (e) {}
    say("呼——吹灭啦！");

    // 五根蜡烛错峰熄灭：火苗塌缩 → 灯芯余烬 → 烟飘起
    var order = [0, 1, 2, 3, 4];
    var stagger = [0, 1, 2, 3, 4].map(function (i) { return i * 82 + Math.random() * 30; }).sort(function (a, b) { return a - b; });
    order.forEach(function (ci, k) {
      timers.push(setTimeout(function () {
        var c = candleEls[ci], f = flames[ci];
        if (f) { f.__out = true; f.style.transform = ""; }
        if (c) c.classList.add("is-out");
        spawnSmoke(ci);
        spawnSparks(ci);
      }, 50 + stagger[k]));
    });
    // 环境光暗下来
    timers.push(setTimeout(function () {
      fxStopped = true;
      if (firelightEl) { firelightEl.style.transition = "opacity 1.15s ease"; firelightEl.style.opacity = "0.05"; }
    }, 50 + stagger[4] + 160));
    timers.push(setTimeout(function () { stopFx(); }, 50 + stagger[4] + 420));
    // 给烟一点时间飘，再切到照片拼字
    timers.push(setTimeout(showMosaic, 1250));
  }

  /* ---------------- 照片拼字 ---------------- */
  function buildMosaic() {
    var cw = mosaic.clientWidth || Math.min(Math.round(window.innerWidth * 0.92), 520);
    var W = 720, H = 190;
    var scale = cw / W;
    var ch = Math.round(H * scale);
    mosaic.style.height = ch + "px";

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
        if (data[((cy | 0) * W + (cx | 0)) * 4 + 3] > 110) pts.push([cx, cy]);
      }
    }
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
    setTimeout(function () { mosaic.classList.add("burst"); }, 40);
    setTimeout(function () { mosaic.classList.add("converge"); }, 470);
    setTimeout(function () {
      mosaic.classList.add("settled");
      root.classList.add("is-final");
    }, 470 + 680 + 190);
  }

  /* ---------------- 打开 / 关闭 / 重置 ---------------- */
  function clearT() { timers.forEach(clearTimeout); timers = []; if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; } }
  function resetScene() {
    root.classList.remove("is-cake", "is-serve", "is-ready", "mosaic-on", "is-final", "is-leaving", "is-blowing", "candles-out", "is-dream");
    cakeWrap.classList.remove("is-pop", "is-blown");
    bug.classList.remove("is-in", "is-walking", "is-poked");
    hideBubble();
    mosaic.classList.remove("on", "burst", "converge", "settled");
    mosaic.innerHTML = "";
    mosaic.style.height = "10px";
    if (smokeEl) smokeEl.innerHTML = "";
    candleEls.forEach(function (c) { c.classList.remove("is-out"); });
    flames.forEach(function (f) { if (f) { f.__out = false; f.style.transform = ""; } });
    if (firelightEl) { firelightEl.style.transition = "none"; firelightEl.style.opacity = "0.8"; }
    blown = false; pressing = false;
    blowBend = 0; blowTarget = 0; fxStopped = false;
  }

  function open() {
    if (!root) build();
    clearT();
    resetScene();
    root.hidden = false;
    document.body.classList.add("ck-lock");
    void root.offsetWidth;

    // ⓪ 梦境开场：金环浮现、光之树开花、巨大琉璃「500」落定、花瓣飘散（参考「欢迎来到 2027」）
    void root.offsetWidth;
    root.classList.add("is-dream");
    timers.push(setTimeout(petalBurst, 1560));

    // ① 蛋糕：在光树上场之后，渐显 + 回弹弹出
    timers.push(setTimeout(function () {
      root.classList.add("is-cake");
      cakeWrap.classList.add("is-pop");
      startFx();
      timers.push(setTimeout(function () {
        cakeWrap.classList.remove("is-pop");
        void cakeWrap.offsetWidth;
      }, 980));
    }, 1360));
    // ② 小熊虫：从左侧走进来
    timers.push(setTimeout(function () { bug.classList.add("is-in", "is-walking"); }, 2420));
    // ③ 一起推到面前
    timers.push(setTimeout(function () {
      root.classList.add("is-serve");
      timers.push(setTimeout(function () { bug.classList.remove("is-walking"); }, 1160));
    }, 3720));
    // ④ 就绪
    timers.push(setTimeout(function () {
      root.classList.add("is-ready");
      say("500 天快乐！凑近一点，吹蜡烛吧～", 3200);
    }, 4980));

    if (!REDUCED) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
  }

  function close() {
    if (!root || root.hidden) return;
    clearT();
    stopFx();
    root.classList.add("is-leaving");
    setTimeout(function () {
      root.hidden = true;
      root.classList.remove("is-leaving");
      document.body.classList.remove("ck-lock");
    }, 460);
  }

  window.BugCake = { open: open, close: close };
})();
