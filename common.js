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
    D: D, TOTAL: TOTAL, todayDay: todayDay, reduceMotion: reduceMotion,
    pad: pad, parseD: parseD, dayOf: dayOf, fmtDate: fmtDate, $: $, $$: $$
  };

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
    if (on) tryPlay();
  }
})();
