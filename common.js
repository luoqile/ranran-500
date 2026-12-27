/* ==========================================================
   500 天纪念页 · 公共脚本（每个页面都会加载）
   - 算「今天是第几天」并填进 [data-day] 等占位
   - 顶部 500 天进度条
   - 底部导航高亮当前页
   - 滚动出现（只播一次，可被“减少动态效果”关闭）
   - 配乐播放器：默认不播放，点右上角 ♪ 才响；换页后记住状态
   ========================================================== */
(function () {
  var D = window.DATA || {};
  var TOTAL = (D.meta && D.meta.totalDays) || 500;
  var startStr = (D.meta && D.meta.startDate) || "2025-08-18";

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function parseD(s) { var p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayOf(s) { return Math.round((parseD(s) - parseD(startStr)) / 86400000) + 1; }
  function fmtDate(s) { return s.replace(/-/g, "."); }
  function todayStr() {
    var n = new Date();
    return n.getFullYear() + "-" + pad(n.getMonth() + 1) + "-" + pad(n.getDate());
  }
  function clampDay(n) { return Math.max(1, Math.min(TOTAL, n)); }

  var todayDay = clampDay(dayOf(todayStr()));
  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // 给各页面脚本用
  window.BUG = {
    D: D, TOTAL: TOTAL, todayDay: todayDay, rawTodayDay: dayOf(todayStr()), todayStr: todayStr, reduceMotion: reduceMotion,
    pad: pad, parseD: parseD, dayOf: dayOf, fmtDate: fmtDate, $: $, $$: $$
  };

  /* 蛋糕舞台脚本按需加载（three.min.js 约 594KB + cake.js + plush.js，避免首屏白解析） */
  var cakeLoading = false, cakeCbs = [];
  function loadCake(cb) {
    if (window.BugCake) { if (cb) cb(); return; }
    if (cb) cakeCbs.push(cb);
    if (cakeLoading) return;
    cakeLoading = true;
    var files = ["vendor/three.min.js", "cake.js", "plush.js"];
    (function nextFile() {
      if (!files.length) {
        cakeLoading = false;
        var fns = cakeCbs.slice(); cakeCbs = [];
        fns.forEach(function (fn) { try { fn(); } catch (e) {} });
        return;
      }
      var el = document.createElement("script");
      el.src = files.shift();
      el.async = false;
      el.onload = nextFile;
      el.onerror = nextFile;   // 单个文件网络失败不卡死队列，由调用方判空
      document.head.appendChild(el);
    })();
  }
  window.BUG.loadCake = loadCake;

  /* ---------- 共用文字占位 ---------- */
  $$("[data-day]").forEach(function (el) { el.textContent = todayDay; });
  $$("[data-total]").forEach(function (el) { el.textContent = TOTAL; });
  if (D.meta) {
    $$("[data-recipient]").forEach(function (el) { el.textContent = D.meta.recipient; });
    $$("[data-sender]").forEach(function (el) { el.textContent = D.meta.sender; });
    $$("[data-hook]").forEach(function (el) { el.textContent = D.meta.heroHook; });
  }

  /* ---------- 顶部 500 天进度 ---------- */
  var fill = $("#barFill"), mark = $("#barMark");
  if (fill && mark) {
    var pct = (todayDay / TOTAL * 100).toFixed(3) + "%";
    fill.style.width = pct;
    mark.style.left = pct;
  }

  /* ---------- 底部导航高亮 ---------- */
  var page = document.body.getAttribute("data-page") || "";
  $$(".tabbar a").forEach(function (a) {
    if (a.getAttribute("data-tab") === page) {
      a.classList.add("is-active");
      a.setAttribute("aria-current", "page");
    } else {
      a.removeAttribute("aria-current");
    }
  });

  /* ---------- 滚动出现（只播一次） ---------- */
  function initReveal() {
    var revs = $$(".reveal");
    if (reduceMotion || !("IntersectionObserver" in window)) {
      revs.forEach(function (el) { el.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12 });
    revs.forEach(function (el) { io.observe(el); });
  }

  /* ---------- 带 hash 打开某页（如 road.html#st-beijing2）时定位过去 ---------- */
  function hashScroll() {
    if (!location.hash) return;
    var t = null;
    try { t = document.querySelector(location.hash); } catch (e) {}
    if (!t) return;
    requestAnimationFrame(function () {
      try { t.scrollIntoView({ block: "start", behavior: "instant" }); }
      catch (e) { window.scrollTo(0, t.getBoundingClientRect().top + window.pageYOffset - 78); }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { initReveal(); hashScroll(); });
  } else {
    initReveal(); hashScroll();
  }

  /* ---------- 配乐：八音盒《船到桥头》 ----------
     默认就有声（on），翻页不从头再来：每页把播放进度写进 sessionStorage，
     下一页接着那一秒往下放；浏览器拦截自动播放时，任意点一下屏幕就响。
     ------------------------------------------------ */
  var MUSIC_KEY = "bug500-music";
  var POS_KEY = "bug500-music-pos";
  var SONG_LEN = 50.53;                      // 曲子时长（秒），元数据没到时先用它取模
  var btn = $("#musicBtn");
  if (btn && window.Audio) {
    var audio = new Audio("music/bug-box.mp3");
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0.5;

    // 默认开：只有明确关过（"off"）才默认静音
    var on = true;
    var storedPos = null;
    try {
      var saved = localStorage.getItem(MUSIC_KEY);
      on = (saved === null) ? true : (saved === "on");
      storedPos = JSON.parse(sessionStorage.getItem(POS_KEY) || "null");
    } catch (e) {}

    function paint() {
      var playing = on && !audio.paused;
      btn.classList.toggle("on", on);
      btn.classList.toggle("playing", playing);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "暂停配乐《船到桥头》" : "播放配乐《船到桥头》");
      btn.title = !on ? "点一下播放配乐（八音盒《船到桥头》）"
        : (playing ? "点一下暂停配乐" : "点一下屏幕，配乐就响");
      /* 同步开场音乐提示：被微信自动播放策略拦截时明确告诉用户可以点屏幕唤醒 */
      $$("[data-music-hint]").forEach(function (el) {
        if (playing) el.textContent = "♪ 配乐《船到桥头》播放中 · 点右上角可暂停";
        else if (on) el.textContent = "点右上角 ♪ 有配乐 · 还没响的话点一下屏幕也会响";
        else el.textContent = "点右上角 ♪ 有配乐《船到桥头》";
      });
    }
    function saveState() { try { localStorage.setItem(MUSIC_KEY, on ? "on" : "off"); } catch (e) {} }
    function savePos() {
      if (!on || audio.paused && !audio.currentTime) return;
      try { sessionStorage.setItem(POS_KEY, JSON.stringify({ t: audio.currentTime, at: Date.now() })); } catch (e) {}
    }
    function clearPos() { try { sessionStorage.removeItem(POS_KEY); } catch (e) {} }

    // 把上一页存下的进度接上（按离开的秒数往前推一点，听感上就是同一首在放）
    function resumeFromStored() {
      if (!storedPos || !on) return;
      var dur = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : SONG_LEN;
      var t = (storedPos.t + (Date.now() - storedPos.at) / 1000) % dur;
      try { audio.currentTime = t; } catch (e) {}
      storedPos = null;
    }
    function tryPlay() {
      if (!on) return;
      if (audio.readyState >= 1) resumeFromStored();
      var p = audio.play();
      if (p && p.catch) p.catch(function () { paint(); });   // 被自动播放策略拦下：等下一次手势
    }

    audio.addEventListener("loadedmetadata", resumeFromStored);
    audio.addEventListener("playing", paint);
    audio.addEventListener("pause", paint);
    audio.addEventListener("play", paint);

    btn.addEventListener("click", function () {
      on = !on;
      saveState(); paint();
      if (on) { tryPlay(); } else { audio.pause(); clearPos(); }
    });

    // 被浏览器拦下自动播放时：任意点一下 / 按一下键，就接着响
    function wake() { if (on && audio.paused) tryPlay(); }
    document.addEventListener("pointerdown", wake, { passive: true });
    document.addEventListener("keydown", wake);

    // 切到后台：先记下进度再暂停；切回来：从原地接着放
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { savePos(); if (!audio.paused) audio.pause(); }
      else if (on && audio.paused) { tryPlay(); }
    });
    // 翻页 / 关页前把进度存档
    window.addEventListener("pagehide", savePos);
    window.addEventListener("beforeunload", savePos);
    // 播放中每 2 秒存一次，防止意外刷新丢进度
    setInterval(function () { if (on && !audio.paused) savePos(); }, 2000);

    paint();
    /* 延迟到首屏 load 后再起播，避免 691KB MP3 抢占首屏网络与解码线程；用户首次点屏/按键仍会立即唤醒 */
    function startLater() { setTimeout(function () { if (on && audio.paused) tryPlay(); }, 500); }
    if (document.readyState === "complete") startLater();
    else window.addEventListener("load", startLater);
  }
})();


/* ==========================================================
   积分与「500 天蛋糕」兑换（路页小游戏集分；收信后按积分显示）
   - 积分存在 localStorage: bug500-points；兑换记录: bug500-cake
   - 兑换入口显示条件：积分 >= 30 且尚未兑换
   - 积分不足：只提醒继续收集（不出现兑换按钮/兑换界面）
   ========================================================== */
(function () {
  var THRESHOLD = 30;
  var PTS_KEY = "bug500-points";
  var CAKE_KEY = "bug500-cake";

  var CAKE_SVG =
    '<svg viewBox="0 0 96 96" aria-hidden="true">' +
      '<ellipse cx="48" cy="86" rx="34" ry="5" fill="#E8D5B0"/>' +
      '<rect x="20" y="58" width="56" height="24" rx="9" fill="#FFE38F" stroke="#4A2E1B" stroke-width="4"/>' +
      '<path d="M25 65 q6 7 11 0 q6 7 12 0 q6 7 11 0 q6 7 12 0" fill="none" stroke="#F26B4E" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="28" y="40" width="40" height="22" rx="9" fill="#FFFDF6" stroke="#4A2E1B" stroke-width="4"/>' +
      '<path d="M32 47 q5 6 10 0 q5 6 10 0 q5 6 10 0" fill="none" stroke="#FF9F8A" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="45" y="27" width="6" height="14" rx="2" fill="#F26B4E" stroke="#4A2E1B" stroke-width="3"/>' +
      '<circle cx="48" cy="21" r="5" fill="#FFD24A" stroke="#4A2E1B" stroke-width="3"/>' +
      '<g fill="#F26B4E" stroke="#4A2E1B" stroke-width="3"><circle cx="33" cy="39" r="5"/><circle cx="48" cy="36" r="5"/><circle cx="63" cy="39" r="5"/></g>' +
    '</svg>';

  function getPoints() {
    var p = 0;
    try { p = parseInt(localStorage.getItem(PTS_KEY) || "0", 10); } catch (e) {}
    if (!isFinite(p) || p < 0) p = 0;
    return p;
  }
  function getCake() { try { return localStorage.getItem(CAKE_KEY) || ""; } catch (e) { return ""; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  function renderReward() {
    var p = getPoints(), cake = getCake();
    var slots = document.querySelectorAll(".reward-slot");
    Array.prototype.forEach.call(slots, function (slot) {
      var state, html;
      if (cake) {
        scheduleCakePrefetch();
        state = "redeemed";
        html =
          '<div class="reward-box reward-done">' +
            '<span class="rc-cake">' + CAKE_SVG + '</span>' +
            '<span class="rc-txt"><b>500 天蛋糕</b><span>已兑换 · ' + esc(cake) + '<br>凭这张券，什么时候兑现都有效</span></span>' +
            '<span class="rc-stamp">已兑换</span>' +
          '</div>' +
          '<div class="reward-more"><button class="btn ghost small" type="button" data-act="view-cake">端出蛋糕 · 吹蜡烛 →</button></div>';
      } else if (p >= THRESHOLD) {
        scheduleCakePrefetch();
        state = "ready";
        html =
          '<div class="reward-box reward-ready">' +
            '<b>积分集满啦：' + Math.min(p, 999) + ' / ' + THRESHOLD + '</b>' +
            '<span>小熊虫把 500 天蛋糕端上来了，点一下兑换。</span>' +
            '<button class="btn" type="button" data-act="redeem-cake">兑换 500 天蛋糕</button>' +
          '</div>';
      } else {
        state = "short";
        html =
          '<div class="reward-box reward-short">' +
            '<b>蛋糕积分还不够：' + p + ' / ' + THRESHOLD + '</b>' +
            '<span>还差 ' + (THRESHOLD - p) + ' 分。去「游戏厅」玩小游戏就能集分。</span>' +
            '<a class="btn ghost small" href="games.html#game">去集分 →</a>' +
          '</div>';
      }
      /* 幂等渲染：状态与内容没变就不重写 DOM，避免焦点丢失、动画被打断 */
      var cached = htmlCache ? htmlCache.get(slot) : slot.getAttribute("data-rep");
      if (slot.getAttribute("data-state") !== state || cached !== html) {
        slot.setAttribute("data-state", state);
        if (htmlCache) htmlCache.set(slot, html); else slot.setAttribute("data-rep", html);
        slot.innerHTML = html;
      }
    });
  }

  var prefetchDone = false;
  function scheduleCakePrefetch() {
    if (prefetchDone) return;
    prefetchDone = true;
    setTimeout(runPrefetch, 1200);
  }
  function runPrefetch() {
    if (prefetchDone && window.BugCake) return;
    if (document.hidden) { setTimeout(runPrefetch, 2500); return; }
    try { window.BUG.loadCake(function () {}); } catch (e) { prefetchDone = false; }
  }
  var htmlCache = (typeof WeakMap !== "undefined") ? new WeakMap() : null;
  var redeeming = false;
  function redeem() {
    if (redeeming) return false;                              // 重入锁：同一帧内的连点只放行一次
    redeeming = true;
    try {
      if (getCake() || getPoints() < THRESHOLD) return false;   // 条件不满足绝不兑换
      var d = new Date();
      var stamp = d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate();
      try { localStorage.setItem(CAKE_KEY, stamp); } catch (e) {}
      if (!getCake()) return false;                           // 存储不可用（如隐私模式配额满）时明确失败，不假装成功
      renderReward();
      return true;
    } finally {
      redeeming = false;
    }
  }

  var loadToast = null;
  function showLoadToast(show) {
    if (show) {
      if (!loadToast) {
        loadToast = document.createElement('div');
        loadToast.className = 'cake-load-toast';
        loadToast.textContent = '小熊虫正在端蛋糕过来…';
        document.body.appendChild(loadToast);
      }
    } else if (loadToast && loadToast.parentNode) {
      loadToast.parentNode.removeChild(loadToast);
      loadToast = null;
    }
  }
  var lastViewAt = 0;
  document.addEventListener("click", function (ev) {
    var view = ev.target.closest("[data-act='view-cake']");
    if (view) {
      var now = Date.now();
      if (now - lastViewAt < 650) return;                     // 防连点：舞台正在打开时忽略重复触发
      lastViewAt = now;
      if (!getCake()) return;
      if (window.BugCake) { try { window.BugCake.open(); } catch (e) {} return; }
      var oldTxt = view.textContent;
      view.disabled = true; view.textContent = "端蛋糕中…";
      showLoadToast(true);
      window.BUG.loadCake(function () {
        view.disabled = false; view.textContent = oldTxt;
        showLoadToast(false);
        if (window.BugCake) { try { window.BugCake.open(); } catch (e) {} }
      });
      return;
    }
    var btn = ev.target.closest("[data-act='redeem-cake']");
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    if (redeem()) {
      var slot = btn.closest(".reward-slot");
      if (slot) {
        slot.classList.remove("pop");
        void slot.offsetWidth;
        slot.classList.add("pop");
      }
      try { if (navigator.vibrate) navigator.vibrate([15, 40, 25]); } catch (e) {}
      // 兑换成功 → 端出 500 天蛋糕（渐显回弹 → 小熊虫端出来 → 摸它说话 → 吹蜡烛拼字）
      var tRedeem = Date.now();
      if (!window.BugCake) showLoadToast(true);
      window.BUG.loadCake(function () {
        showLoadToast(false);
        var wait = Math.max(0, 480 - (Date.now() - tRedeem));
        setTimeout(function () { if (window.BugCake) { try { window.BugCake.open(); } catch (e) {} } }, wait);
      });
    } else {
      btn.disabled = false;      // 条件不满足或存储写入失败时恢复可点，避免按钮卡死
      renderReward();
    }
  });

  /* 其他标签页积分或兑换状态变化时同步刷新 */
  window.addEventListener("storage", function (e) {
    if (e.key === PTS_KEY || e.key === CAKE_KEY) renderReward();
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) renderReward(); });

  window.BUG = window.BUG || {};
  window.BUG.reward = { threshold: THRESHOLD, points: getPoints, cake: getCake, render: renderReward, redeem: redeem };
  renderReward();
})();
