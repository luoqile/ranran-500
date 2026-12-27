/* ==========================================================
   记忆游戏厅（games.html）· v2
   - 题库：猜照片 9 → 24 题（全图 12 + 细节特写 12）；猜谜题 10 → 26 题（新增 16）
   - 规则不变：猜照片 +2 / 猜谜题 +3 / 捉迷藏每只 +1（20 秒）/ 拼图 +3（步数加成 +1~2）；答错、点空不扣分
   - 优化：动画衔接与反馈、选项乱序、跨轮不重复、防连点与重复触发、后台自动暂停、图片异常兜底、积分实时同步
   ========================================================== */
(function () {
  var B = window.BUG || {}, D = B.D || window.DATA || {};
  var THRESHOLD = (B.reward && B.reward.threshold) || 30;
  var PTS_KEY = "bug500-points";
  var reduceMotion = !!B.reduceMotion;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var stations = (D.stations || []).filter(function (s) { return s.photos && s.photos.length; });
  if (!stations.length) return;

  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function readPoints() {
    var p = parseInt(safeGet(PTS_KEY) || "0", 10);
    return (isFinite(p) && p > 0) ? Math.min(p, 999999) : 0;
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }
  function labelOf(st) { return st.name + (st.sub ? " · " + st.sub : ""); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* 防连点：同一动作在 ms 内只响应第一次 */
  function cooldown(ms) {
    var last = -1e9;
    return function () { var n = nowMs(); if (n - last < ms) return false; last = n; return true; };
  }

  /* 不重复抽题队列：重洗时避免紧挨着上一轮最后一题 */
  function makeDeck(list, keyOf) {
    var q = [], lastKey = null;
    return {
      size: function () { return list.length; },
      next: function () {
        if (!q.length) {
          q = shuffle(list);
          if (list.length > 1 && keyOf(q[q.length - 1]) === lastKey) {
            var tmp = q[0]; q[0] = q[q.length - 1]; q[q.length - 1] = tmp;
          }
        }
        var item = q.pop();
        lastKey = keyOf(item);
        return item;
      }
    };
  }

  function replayClass(el, cls) {
    if (!el || reduceMotion) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  /* ================= 共用积分 ================= */
  var points = readPoints();
  var elPts = document.getElementById("gamePts");
  var elBar = document.getElementById("gameBarFill");
  var elDone = document.getElementById("gameDone");
  var elDoneTitle = document.getElementById("gameDoneTitle");
  var elScoreBox = elPts ? elPts.parentNode : null;
  var scoreTimer = 0;
  document.getElementById("gameTarget").textContent = THRESHOLD;

  function paintScore(celebrate) {
    if (!elPts) return;
    elPts.textContent = Math.min(points, 999);
    elBar.style.width = Math.max(0, Math.min(100, points / THRESHOLD * 100)) + "%";
    var wasHidden = elDone.hidden;
    elDone.hidden = points < THRESHOLD;
    if (points >= THRESHOLD) {
      elDoneTitle.textContent = "集满 " + THRESHOLD + " 分啦！";
      if (celebrate && wasHidden) {
        replayClass(elDone, "pop-in");
        replayClass(elScoreBox, "score-bump");
      }
    }
  }
  function addPoints(n) {
    n = parseInt(n, 10);
    if (!isFinite(n) || n <= 0) return;
    points = Math.min(points + n, 999999);
    safeSet(PTS_KEY, String(points));
    paintScore(true);
    replayClass(elScoreBox, "score-bump");
    if (B.reward && B.reward.render) { try { B.reward.render(); } catch (e) {} }
  }
  function syncPointsFromStore() {
    var p = readPoints();
    if (p !== points) { points = p; paintScore(true); }
  }
  paintScore(false);

  /* ================= 游戏厅切换（防重复点击 + 平滑过渡） ================= */
  var tabs = $$(".g-tab"), panels = $$(".game-panel");
  var currentGame = "quiz";
  var panelTimer = 0;
  function showGame(name) {
    if (!panels.some(function (p) { return p.getAttribute("data-panel") === name; })) return;
    var changed = name !== currentGame;
    currentGame = name;
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-game") === name;
      t.classList.toggle("is-on", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
    });
    if (name !== "whack" && typeof whackStop === "function") whackStop();
    if (name !== "puzzle" && typeof puzzleHidePeek === "function") puzzleHidePeek();
    clearTimeout(panelTimer);
    panels.forEach(function (p) {
      var on = p.getAttribute("data-panel") === name;
      if (on) {
        p.hidden = false;
        if (changed && !reduceMotion) {
          p.classList.remove("panel-enter");
          void p.offsetWidth;
          p.classList.add("panel-enter");
          panelTimer = setTimeout(function () { p.classList.remove("panel-enter"); }, 380);
        }
      } else {
        p.hidden = true;
      }
    });
  }
  tabs.forEach(function (t, idx) {
    t.addEventListener("click", function () { showGame(t.getAttribute("data-game")); });
    /* 键盘左右方向键切换 tab，符合 WAI-ARIA tablist 习惯 */
    t.addEventListener("keydown", function (e) {
      var dir = e.key === "ArrowRight" ? 1 : (e.key === "ArrowLeft" ? -1 : 0);
      if (!dir) return;
      e.preventDefault();
      var next = tabs[(idx + dir + tabs.length) % tabs.length];
      next.focus();
      showGame(next.getAttribute("data-game"));
    });
  });

  /* ================= ① 猜照片（24 题：12 全图 + 12 细节特写） ================= */
  var quizGame = (function () {
    var elQ = document.getElementById("gameQ");
    var elPhoto = document.getElementById("gamePhoto");
    var elWrap = elPhoto ? elPhoto.closest(".game-photo") : null;
    var elOptions = document.getElementById("gameOptions");
    var elFeedback = document.getElementById("gameFeedback");
    var elTitle = document.getElementById("gfTitle");
    var elNote = document.getElementById("gfNote");
    var elNext = document.getElementById("gameNext");
    if (!elPhoto || !elOptions) return { active: function () { return false; } };

    /* 特写焦点与倍率（在保持「看照片猜站次」同一题型下形成难度梯度） */
    var CROP = {
      "img/01-handan.jpg":               { z: 2.0, x: 50, y: 42 },
      "img/02-beijing1-rose.jpg":         { z: 2.2, x: 28, y: 88 },
      "img/03-shijiazhuang-snow-night.jpg": { z: 2.1, x: 50, y: 40 },
      "img/04-shijiazhuang-selfie.jpg":   { z: 1.75, x: 48, y: 42 },
      "img/05-yangquan.jpg":              { z: 1.9, x: 50, y: 48 },
      "img/06-shanghai-bagel.jpg":        { z: 2.0, x: 50, y: 52 },
      "img/07-shanghai-drinks.jpg":       { z: 1.85, x: 50, y: 52 },
      "img/08-guilin.jpg":                { z: 2.1, x: 50, y: 48 },
      "img/09-handan2-cake.jpg":          { z: 2.0, x: 50, y: 56 },
      "img/10-taiyuan-ticket.jpg":        { z: 2.1, x: 50, y: 50 },
      "img/11-beijing2-lake.jpg":         { z: 2.0, x: 50, y: 52 },
      "img/12-beijing2-hutong.jpg":       { z: 2.1, x: 56, y: 46 }
    };

    var BANK = [];
    stations.forEach(function (st) {
      st.photos.forEach(function (src) {
        BANK.push({ key: "full|" + src, src: src, label: labelOf(st), stId: st.id, city: st.name, zoom: 1, caption: st.caption || "", closeup: false });
      });
      st.photos.forEach(function (src) {
        var c = CROP[src] || { z: 1.9, x: 50, y: 50 };
        BANK.push({ key: "zoom|" + src, src: src, label: labelOf(st), stId: st.id, city: st.name, zoom: c.z, ox: c.x, oy: c.y, caption: st.caption || "", closeup: true });
      });
    });

    var deck = makeDeck(BANK, function (q) { return q.key; });
    var current = null, answered = false, deadTries = 0, nextLock = cooldown(280);
    var badge = document.createElement("span");
    badge.className = "photo-badge";
    if (elWrap) elWrap.appendChild(badge);

    function distractorsFor(item) {
      /* 干扰项：优先混入同城市或相近城市（难度略高），再随机补足 3 个，绝不与正确项重复 */
      var pool = stations.filter(function (s) { return labelOf(s) !== item.label; });
      var near = shuffle(pool.filter(function (s) { return s.name === item.city; })).map(labelOf);
      var far = shuffle(pool.filter(function (s) { return s.name !== item.city; })).map(labelOf);
      var merged = [];
      near.concat(far).forEach(function (lb) { if (merged.indexOf(lb) < 0 && lb !== item.label) merged.push(lb); });
      var opts = merged.slice(0, 3);
      /* 兜底：若可选不足 3 个（例如站点数少），用剩余凑齐 */
      if (opts.length < 3) {
        pool.forEach(function (s) { var lb = labelOf(s); if (opts.indexOf(lb) < 0 && opts.length < 3) opts.push(lb); });
      }
      return shuffle([item.label].concat(opts));
    }

    function renderQuestion() {
      current = deck.next();
      answered = false;
      elFeedback.hidden = true;
      elQ.textContent = current.closeup ? "细节特写：这是哪一站？" : "这是哪一站？";
      badge.textContent = current.closeup ? "细节特写 · 稍难" : "全图观察";
      badge.classList.toggle("is-zoom", current.closeup);
      if (elWrap) {
        elWrap.classList.toggle("is-closeup", current.closeup);
        elWrap.style.setProperty("--zoom", current.zoom);
        elWrap.style.setProperty("--ox", (current.ox || 50) + "%");
        elWrap.style.setProperty("--oy", (current.oy || 50) + "%");
      }
      elPhoto.alt = "猜猜这是哪一站的照片";   // alt 不写站名，避免读屏提前泄露答案
      elPhoto.src = current.src;
      if (elWrap) replayClass(elWrap, "photo-enter");
      elOptions.style.pointerEvents = "auto";
      elOptions.innerHTML = distractorsFor(current).map(function (label, i) {
        var st = stations.filter(function (s) { return labelOf(s) === label; })[0] || {};
        var sub = st.sub ? '<small>' + esc(st.sub) + '</small>' : '<small class="is-empty" aria-hidden="true">&nbsp;</small>';
        return '<button class="g-opt g-opt-st" type="button" style="--d:' + (i * 45) + 'ms" data-label="' + esc(label) + '"><b>' + esc(st.name || label) + '</b>' + sub + '</button>';
      }).join("");
    }

    elPhoto.addEventListener("error", function () {
      /* 图片加载异常：自动换下一题（只响应当前这张 src 的错误，忽略旧图迟到的 error）；最多连试 4 次防死循环 */
      if (current && elPhoto.getAttribute("src") === current.src && deadTries < 4) { deadTries++; renderQuestion(); }
    });
    elPhoto.addEventListener("load", function () { deadTries = 0; });

    function next() {
      if (!nextLock()) return;
      renderQuestion();
    }

    elOptions.addEventListener("click", function (ev) {
      var btn = ev.target.closest(".g-opt");
      if (!btn || answered || !elOptions.contains(btn)) return;
      answered = true;
      elOptions.style.pointerEvents = "none";
      var correct = current.label;
      var ok = btn.getAttribute("data-label") === correct;
      Array.prototype.forEach.call(elOptions.children, function (b) {
        b.disabled = true;
        var lb = b.getAttribute("data-label");
        if (lb === correct) b.classList.add("is-right");
        else if (b === btn) b.classList.add("is-wrong");
        else b.classList.add("is-dim");
      });
      if (ok) { addPoints(2); vibrate(16); } else vibrate(0);
      elTitle.textContent = ok ? "答对啦！+2 分" : "不是这里哦，正确答案是「" + correct + "」";
      elTitle.className = "gf-title " + (ok ? "ok" : "no");
      elNote.textContent = current.caption;
      elFeedback.hidden = false;
      replayClass(elFeedback, "fb-in");
      setTimeout(function () {
        if (answered && !elFeedback.hidden) {
          try { elFeedback.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" }); } catch (e) {}
        }
      }, 120);
    });
    elNext.addEventListener("click", next);
    renderQuestion();
    return {
      pickKey: function (k) {
        if (currentGame !== "quiz" || answered) return;
        var btns = elOptions.querySelectorAll(".g-opt");
        if (btns[k]) btns[k].click();
      },
      active: function () { return currentGame === "quiz"; }
    };
  })();

  /* ================= ② 猜谜题（26 题，选项乱序、正确项位置不固定） ================= */
  var riddleGame = (function () {
    var elQ = document.getElementById("riddleQ"), elNo = document.getElementById("riddleNo");
    var elOpts = document.getElementById("riddleOptions"), elFb = document.getElementById("riddleFeedback");
    var elTitle = document.getElementById("rfTitle"), elNote = document.getElementById("rfNote");
    var elNext = document.getElementById("riddleNext");
    if (!elQ || !elOpts) return { active: function () { return false; } };

    var RIDDLES = [
      { q: "谜面：一年里有这么一天，我们在邯郸做了一件事来庆祝「满一年」——面粉、奶油和蜡烛凑在一起。做的是什么？",
        opts: ["包了一顿饺子", "做了一个蛋糕", "放了一场烟花", "爬了一次山"], a: 1,
        note: "2026 年 8 月 18 日，第 366 天，一周年在邯郸做蛋糕。" },
      { q: "谜面：在太原，我们没带回特产，只收藏了「两张纸」——能带我们穿过一座城。是什么纸？",
        opts: ["两张电影票", "两张地铁单程票", "两张明信片", "两张景区门票"], a: 1,
        note: "太原 · 两张地铁单程票，当纪念。" },
      { q: "谜面：它总在纠结自己「是熊还是虫」，有六只小手脚，最爱躺平，格言是「船到桥头自然直」。它是谁？",
        opts: ["小熊饼干", "小熊虫", "蜡笔小新", "卡皮巴拉"], a: 1,
        note: "当然是我们一起养的小熊虫呀。" },
      { q: "谜面：9 站里，有一座城市我们去了两次，而且两次都是大雪纷飞的冬天。是哪座？",
        opts: ["邯郸", "北京", "上海", "桂林"], a: 1,
        note: "北京 · 第一次和第二次，都是冬天。" },
      { q: "谜面：地图上亮起来的 5 个省里，有一座靠海、却只点亮了一座城的「市」。是哪里？",
        opts: ["上海", "太原", "石家庄", "阳泉"], a: 0,
        note: "上海，点亮的那一座城也叫上海。" },
      { q: "谜面：2026 年 12 月 6 日，北京下雪了。照片里我们站在哪片水边（旁边就是胡同）？",
        opts: ["昆明湖", "什刹海", "西湖", "洱海"], a: 1,
        note: "什刹海，雪落在肩上。" },
      { q: "谜面：在上海的那顿早午餐，照片里我们手里拿着的、圆圆有洞的面包叫什么？",
        opts: ["可颂", "贝果", "吐司", "甜甜圈"], a: 1,
        note: "贝果，配两杯喝的。" },
      { q: "谜面：这 500 天的第 1 天是哪一天？（信纸最上面那行小小的日期）",
        opts: ["2025 年 8 月 18 日", "2025 年 10 月 5 日", "2026 年 8 月 18 日", "2025 年 12 月 20 日"], a: 0,
        note: "2025.08.18 · 第 1 天。" },
      { q: "谜面：在阳泉，我们只留下一张照片——一棵老树，配着一面什么颜色的墙？",
        opts: ["青灰色的墙", "红色的墙", "白色的墙", "黄色的墙"], a: 1,
        note: "一棵老树，一面红墙。" },
      { q: "谜面：在山西，我们去过两座城市：一座是阳泉，另一座是？",
        opts: ["太原", "大同", "长治", "临汾"], a: 0,
        note: "太原 · 两张地铁单程票。" },
      /* ---------- 以下 16 题为新增 ---------- */
      { q: "谜面：一周年在邯郸做蛋糕那天（2026 年 8 月 18 日），是这 500 天里的第几天？",
        opts: ["第 365 天", "第 366 天", "第 300 天", "第 500 天"], a: 1,
        note: "从 2025.08.18 的第 1 天算起，满一年正好是第 366 天。" },
      { q: "谜面：这封信用「500 天」倒数相聚——第 500 天落在哪一天？",
        opts: ["2026 年 12 月 27 日", "2026 年 12 月 30 日", "2026 年 12 月 31 日", "2027 年 1 月 1 日"], a: 1,
        note: "2026.12.30，第 500 天，写在信的末尾。" },
      { q: "谜面：地图上点亮的不止省份，还有我们一起到过的城。数一数，一共点亮了几座城市？",
        opts: ["5 座", "6 座", "7 座", "9 座"], a: 2,
        note: "邯郸、北京、石家庄、阳泉、上海、桂林、太原，一共 7 座（北京和邯郸各去了两次）。" },
      { q: "谜面：这 7 座城市里，河北、山西各自亮了一座省……一共点亮了几个省级行政区（省/直辖市）？",
        opts: ["3 个", "4 个", "5 个", "7 个"], a: 2,
        note: "河北、北京、山西、上海、广西，一共 5 个省级行政区。" },
      { q: "谜面：第一次去北京的前一晚，比车票更早到手里的是一样什么东西？",
        opts: ["一束花", "一块蛋糕", "一盏灯笼", "一把团扇"], a: 0,
        note: "第一次去北京的前一晚，先捧了一束花。" },
      { q: "谜面：石家庄那一站留下两张照片：一张是雪夜路灯，另一张镜头里装的是什么？",
        opts: ["一桌热气腾腾的火锅", "一张车票特写", "雪天里戴着帽子的两张笑脸", "一座桥上的日落"], a: 2,
        note: "学校下雪了，路灯、雪，还有我们戴着帽子的合影。" },
      { q: "谜面：到了桂林的那一站，我们一点也不着急——第一件事先做了什么？",
        opts: ["先住进一间房", "先去划竹筏", "先去吃米粉", "先去看象鼻山"], a: 0,
        note: "到了桂林，先住进一间房，慢悠悠地来。" },
      { q: "谜面：围着护城河走了一圈、城墙比想象中高的广府古城，我们是哪一天去的？",
        opts: ["2025 年 8 月 18 日", "2025 年 10 月 5 日", "2026 年 3 月 1 日", "2026 年 6 月 28 日"], a: 1,
        note: "2025 年 10 月 5 日 · 邯郸 · 广府古城。" },
      { q: "谜面：贝果、两杯喝的，和一整个下午——上海的那顿惬意早午餐是在哪个月份？",
        opts: ["3 月", "6 月", "8 月", "12 月"], a: 1,
        note: "2026 年 6 月 28 日，初夏的上海。" },
      { q: "谜面：第二次在北京看雪，除了水边的雪，我们还走进老城里那种弯弯窄窄的巷子——它叫什么？",
        opts: ["胡同", "弄堂", "骑楼", "窑洞"], a: 0,
        note: "雪落在北京的胡同里，路灯下像一条安静的画。" },
      { q: "谜面：收地铁单程票的太原之行（9 月 28 日），和做蛋糕的一周年（8 月 18 日）比起来，谁在谁之后？",
        opts: ["太原在一周年之前", "太原在一周年之后", "两天是同一天", "中间隔了三年"], a: 1,
        note: "8 月 18 日做蛋糕，9 月 28 日去太原收了两张地铁单程票。" },
      { q: "谜面：小熊虫最爱躺平，它的人生格言——也是这首配乐的曲名——是哪一句？",
        opts: ["船到桥头自然直", "今天也要用力奔跑", "早睡早起不熬夜", "万事都要争第一"], a: 0,
        note: "「船到桥头自然直」，配乐的八音盒曲子也叫这个名字。" },
      { q: "谜面：我们走过的城市里，以山水出名、位置也最偏南边的是哪一座？",
        opts: ["阳泉", "桂林", "石家庄", "太原"], a: 1,
        note: "桂林，2026 年 7 月 29 日，在最南的那一角。" },
      { q: "谜面：不按喜欢排，只按时间先后排——下面哪一站是我们最晚去到的（不算未来那站）？",
        opts: ["太原 · 2026.09", "上海 · 2026.06", "北京 · 2026.12", "邯郸 · 2026.08"], a: 2,
        note: "2026 年 12 月 6 日的第二次北京看雪，是时间线上最后一站。" },
      { q: "谜面：想兑换 500 天蛋糕，积分账本上要攒到多少分才够？",
        opts: [String(Math.max(5, Math.round(THRESHOLD / 3))) + " 分", String(Math.max(10, Math.round(THRESHOLD * 2 / 3))) + " 分", THRESHOLD + " 分", (THRESHOLD * 2) + " 分"], a: 2,
        note: "攒满 " + THRESHOLD + " 分，去「收信」把信收好，就能兑换 500 天蛋糕啦。" },
      { q: "谜面：关于积分，小熊虫定了条温柔的规矩——答错了或者点到空处，会怎么样？",
        opts: ["扣 2 分", "扣 1 分", "扣掉一半积分", "不扣分，接着玩"], a: 3,
        note: "答错、点空都不扣分，积分只会一直往上攒。" }
    ];

    /* 选项乱序并同步重映射正确项 a：避免正确答案总落在固定位置 */
    function present(item) {
      var order = shuffle([0, 1, 2, 3]);
      var opts = order.map(function (i) { return item.opts[i]; });
      var a = order.indexOf(item.a);
      return { q: item.q, opts: opts, a: a, note: item.note, key: item.q };
    }

    var deck = makeDeck(RIDDLES, function (r) { return r.q; });
    var current = null, answered = false, no = 0, nextLock = cooldown(280);

    function next() {
      if (!nextLock()) return;
      current = present(deck.next());
      answered = false; no++;
      elNo.textContent = "第 " + no + " 题";
      elQ.textContent = current.q;
      elFb.hidden = true;
      elOpts.style.pointerEvents = "auto";
      replayClass(elQ.parentNode, "riddle-in");
      elOpts.innerHTML = current.opts.map(function (t, i) {
        return '<button class="g-opt" type="button" style="--d:' + (i * 40) + 'ms" data-i="' + i + '">' + esc(t) + '</button>';
      }).join("");
    }

    elOpts.addEventListener("click", function (ev) {
      var btn = ev.target.closest(".g-opt");
      if (!btn || answered || !elOpts.contains(btn)) return;
      answered = true;
      elOpts.style.pointerEvents = "none";
      var pick = parseInt(btn.getAttribute("data-i"), 10);
      var ok = pick === current.a;
      Array.prototype.forEach.call(elOpts.children, function (b) {
        b.disabled = true;
        var i = parseInt(b.getAttribute("data-i"), 10);
        if (i === current.a) b.classList.add("is-right");
        else if (b === btn) b.classList.add("is-wrong");
        else b.classList.add("is-dim");
      });
      if (ok) { addPoints(3); vibrate(18); }
      elTitle.textContent = ok ? "猜对啦！+3 分" : "差一点～谜底是「" + current.opts[current.a] + "」";
      elTitle.className = "gf-title " + (ok ? "ok" : "no");
      elNote.textContent = current.note;
      elFb.hidden = false;
      replayClass(elFb, "fb-in");
    });
    elNext.addEventListener("click", next);
    next();
    return {
      pickKey: function (k) {
        if (currentGame !== "riddle" || answered) return;
        var btns = elOpts.querySelectorAll(".g-opt");
        if (btns[k]) btns[k].click();
      },
      active: function () { return currentGame === "riddle"; }
    };
  })();

  /* ================= ③ 小熊虫捉迷藏 ================= */
  var whack = (function () {
    var board = document.getElementById("whackBoard");
    var elTime = document.getElementById("whackTime");
    var elCatch = document.getElementById("whackCatch");
    var btn = document.getElementById("whackStart");
    var tip = document.getElementById("whackTip");
    var DURATION = 20000, RULE_TIP = "小熊虫躲在 " + stations.length + " 张照片小卡后面，探出头来就点它；点到空处不扣分。";
    if (!board) return { stop: function () {} };
    tip.textContent = RULE_TIP;

    var tiles = [], tileLock = [];
    stations.forEach(function (st) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "wk-tile";
      b.setAttribute("aria-label", "照片小卡，点一下试试");
      b.style.backgroundImage = "url('" + st.photos[0] + "')";
      b.innerHTML = '<span class="wk-bug" aria-hidden="true"><img src="mascot/bug-peek.webp" alt="" width="300" height="300"></span>';
      board.appendChild(b);
      tiles.push(b); tileLock.push(0);
    });

    var running = false, paused = false, roundId = 0, active = -1, caught = 0;
    var endAt = 0, remainMs = DURATION, tick = 0, timers = [];

    function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
    function clearTimers() {
      clearInterval(tick); tick = 0;
      timers.forEach(clearTimeout); timers = [];
    }
    function dropAll() {
      tiles.forEach(function (t) { t.classList.remove("is-up", "is-hit", "shake"); });
      active = -1;
    }
    function lifeForNow() {
      var ratio = Math.max(0, Math.min(1, 1 - remainMs / DURATION));
      return Math.max(820, 1360 - ratio * 440);   // 原难度梯度不变：1360ms → 920ms（下限 820ms）
    }

    function spawn() {
      if (!running || paused || roundId !== ridCurrent) return;
      if (endAt - nowMs() < 320) return;          // 最后 320ms 不再探头，避免刚露头就结束
      var i, guard = 0;
      do { i = Math.floor(Math.random() * tiles.length); } while (i === active && guard++ < 20);
      if (tileLock[i] && tileLock[i] > nowMs()) { later(spawn, 160); return; }
      active = i;
      var t = tiles[i];
      t.classList.remove("is-hit");
      t.classList.add("is-up");
      var life = lifeForNow(), rid = roundId;
      later(function () {
        if (rid !== roundId || !running || paused || active !== i) return;
        t.classList.remove("is-up"); active = -1;
        later(spawn, 200 + Math.random() * 220);
      }, life);
    }
    var ridCurrent = 0;

    function finish() {
      if (!running) return;
      running = false; paused = false; roundId++; ridCurrent = roundId;
      clearTimers(); dropAll();
      btn.disabled = false; btn.textContent = "再来一局";
      elTime.textContent = "时间到";
      tip.textContent = "抓到 " + caught + " 只小熊虫" + (caught ? "，本轮 +" + caught + " 分（都已入账）！" : "，它溜得太快了，再来一局吧～");
      replayClass(tip, "tip-flash");
      if (caught) vibrate([15, 40, 20]);
    }

    function start() {
      if (running) return;
      clearTimers(); dropAll();
      running = true; paused = false; caught = 0;
      roundId++; ridCurrent = roundId;
      var n = nowMs(); endAt = n + DURATION; remainMs = DURATION;
      elCatch.textContent = "0"; btn.disabled = true; btn.textContent = "捉迷藏中…";
      elTime.textContent = "剩余 20.0 秒"; tip.textContent = RULE_TIP;
      tick = setInterval(onTick, 100);
      later(spawn, 420);
    }

    function onTick() {
      if (!running || paused) return;
      var left = Math.max(0, endAt - nowMs());
      remainMs = left;
      elTime.textContent = "剩余 " + (left / 1000).toFixed(1) + " 秒";
      if (left <= 0) finish();
    }

    /* 切后台/锁屏时自动暂停：保住剩余秒数和当前探头的剩余停留时间 */
    function pauseForHidden() {
      if (!running || paused) return;
      remainMs = Math.max(0, endAt - nowMs());
      paused = true; running = false; roundId++; ridCurrent = roundId;
      clearTimers(); dropAll();
      btn.disabled = false; btn.textContent = "继续 · 剩 " + (remainMs / 1000).toFixed(1) + "s";
      elTime.textContent = "已暂停";
      tip.textContent = "你去忙别的啦，计时已帮你暂停，点「继续」接着玩。";
    }

    function resume() {
      if (!paused) return;
      paused = false; running = true; roundId++; ridCurrent = roundId;
      endAt = nowMs() + remainMs;
      btn.disabled = true; btn.textContent = "捉迷藏中…";
      elTime.textContent = "剩余 " + (remainMs / 1000).toFixed(1) + " 秒";
      tip.textContent = RULE_TIP;
      tick = setInterval(onTick, 100);
      later(spawn, 360);
    }

    btn.addEventListener("click", function () {
      if (paused) resume(); else start();
    });

    board.addEventListener("click", function (ev) {
      var t = ev.target.closest(".wk-tile");
      if (!t || !board.contains(t)) return;
      var i = tiles.indexOf(t);
      if (i < 0) return;
      if (running && !paused && i === active && t.classList.contains("is-up")) {
        if (tileLock[i] > nowMs()) return;        // 同一张卡防多指连点
        tileLock[i] = nowMs() + 340;
        t.classList.remove("is-up"); t.classList.add("is-hit"); active = -1;
        caught++; elCatch.textContent = caught;
        addPoints(1);
        vibrate(10);
        var plus = document.createElement("span"); plus.className = "wk-plus"; plus.textContent = "+1";
        t.appendChild(plus);
        later(function () { if (plus.parentNode) plus.parentNode.removeChild(plus); }, 620);
        later(function () { t.classList.remove("is-hit"); }, 320);
        later(spawn, 180);
      } else if (!paused) {
        replayClass(t, "shake");
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pauseForHidden();
    });
    window.addEventListener("pagehide", function () { pauseForHidden(); });

    return {
      stop: function () {
        if (!running && !paused) return;
        running = false; paused = false; roundId++; ridCurrent = roundId;
        clearTimers(); dropAll();
        btn.disabled = false; btn.textContent = "开始 · 20 秒"; elTime.textContent = "还没开始";
        tip.textContent = caught ? "刚才抓到的 " + caught + " 只小熊虫已经加分啦，随时再开一局～" : RULE_TIP;
      }
    };
  })();
  function whackStop() { if (whack && whack.stop) whack.stop(); }

  /* ================= ④ 照片拼图 ================= */
  var puzzleHidePeek = function () {};
  (function () {
    var board = document.getElementById("puzzleBoard");
    var elMoves = document.getElementById("puzMoves");
    var elPeekBtn = document.getElementById("puzPeek");
    var elPeekImg = document.getElementById("puzPeekImg");
    var elShuffle = document.getElementById("puzShuffle");
    var elFb = document.getElementById("puzFeedback");
    var elTitle = document.getElementById("puzTitle");
    var elNote = document.getElementById("puzNote");
    if (!board) return;
    var allPhotos = [];
    stations.forEach(function (st) { st.photos.forEach(function (p) { allPhotos.push({ src: p, label: labelOf(st) }); }); });

    var state = [], tilesEl = [], selected = null, moves = 0, solved = false, current = null, lastSrc = "";
    var shuffleLock = cooldown(450), peekTimer = 0, pointerHolding = false;

    for (var i = 0; i < 9; i++) {
      (function (pos) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "pz-tile";
        b.style.setProperty("--i", pos);
        b.setAttribute("aria-label", "拼图第 " + (pos + 1) + " 块");
        b.addEventListener("click", function () { onTile(pos); });
        board.appendChild(b); tilesEl.push(b);
      })(i);
    }

    function render() {
      if (!current) return;
      for (var pos = 0; pos < 9; pos++) {
        var piece = state[pos];
        var col = piece % 3, row = Math.floor(piece / 3);
        var el = tilesEl[pos];
        el.style.backgroundImage = "url('" + current.src + "')";
        el.style.backgroundPosition = (col * 50) + "% " + (row * 50) + "%";
        el.classList.toggle("is-sel", selected === pos);
        el.classList.toggle("is-dimmed", solved);
      }
      elMoves.textContent = moves;
    }
    function isSolved() { for (var i = 0; i < 9; i++) if (state[i] !== i) return false; return true; }

    function pickPhoto() {
      var idx = Math.floor(Math.random() * allPhotos.length);
      if (allPhotos.length > 1 && allPhotos[idx].src === lastSrc) idx = (idx + 1) % allPhotos.length;
      return allPhotos[idx];
    }
    function newPuzzle() {
      if (!shuffleLock()) return;
      current = pickPhoto(); lastSrc = current.src;
      var tries = 0;
      do { state = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]); } while (isSolved() && tries++ < 20);
      if (isSolved()) { var t = state[0]; state[0] = state[1]; state[1] = t; }   // 极小概率兜底：必定打乱
      selected = null; moves = 0; solved = false;
      elFb.hidden = true;
      elPeekImg.src = current.src;
      puzzleHidePeek();
      tilesEl.forEach(function (t) { t.classList.remove("is-swap"); });
      replayClass(board, "is-shuffling");
      render();
    }

    function onTile(pos) {
      if (solved || currentGame !== "puzzle") return;
      if (selected === null) { selected = pos; render(); return; }
      if (selected === pos) { selected = null; render(); return; }
      var from = selected;
      var tmp = state[from]; state[from] = state[pos]; state[pos] = tmp;
      selected = null; moves++;
      render();
      tilesEl[from].classList.remove("is-swap"); tilesEl[pos].classList.remove("is-swap");
      void tilesEl[from].offsetWidth;
      tilesEl[from].classList.add("is-swap"); tilesEl[pos].classList.add("is-swap");
      if (isSolved()) {
        solved = true;                              // 先上锁，连点或延时事件都不会重复加分
        selected = null;
        tilesEl.forEach(function (t) { t.classList.remove("is-dimmed"); });
        replayClass(board, "board-win");
        var base = 3, bonus = moves <= 14 ? 2 : (moves <= 22 ? 1 : 0);
        addPoints(base + bonus);
        vibrate([15, 40, 20]);
        elTitle.textContent = "拼好啦！+" + (base + bonus) + " 分";
        elNote.textContent = "用了 " + moves + " 步 · 这张照片是「" + current.label + "」" + (bonus ? "（步数加成 +" + bonus + "）" : "");
        elFb.hidden = false;
        replayClass(elFb, "fb-in");
      }
    }

    /* 修复「按住看原图」：松手后 click 又把原图弹出来 1.4 秒的问题 */
    function showPeek(ms) {
      clearTimeout(peekTimer);
      elPeekImg.hidden = false;
      if (ms) peekTimer = setTimeout(function () { elPeekImg.hidden = true; }, ms);
    }
    function hidePeek() {
      clearTimeout(peekTimer); peekTimer = 0;
      pointerHolding = false;
      elPeekImg.hidden = true;
    }
    puzzleHidePeek = hidePeek;

    elPeekBtn.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      pointerHolding = true;
      try { elPeekBtn.setPointerCapture(e.pointerId); } catch (err) {}
      showPeek(0);
    });
    function releasePointer() { if (pointerHolding) { pointerHolding = false; hidePeek(); } }
    elPeekBtn.addEventListener("pointerup", releasePointer);
    elPeekBtn.addEventListener("pointercancel", releasePointer);
    elPeekBtn.addEventListener("lostpointercapture", releasePointer);
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("blur", hidePeek);
    elPeekBtn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    elPeekBtn.addEventListener("click", function (e) {
      /* 仅键盘（Enter/Space，detail === 0）触发的 click 走「点一下看 1.4 秒」 */
      if (e.detail === 0) {
        if (elPeekImg.hidden) showPeek(1400); else hidePeek();
      }
    });
    elPeekBtn.addEventListener("keydown", function (e) {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); showPeek(0); }
    });
    elPeekBtn.addEventListener("keyup", function (e) {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); hidePeek(); }
    });

    elShuffle.addEventListener("click", newPuzzle);
    document.addEventListener("keydown", function (e) {
      if (currentGame !== "puzzle" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") { selected = null; render(); return; }
      if (/^[1-9]$/.test(e.key)) onTile(parseInt(e.key, 10) - 1);
    });

    /* 首次直接生成（不受换图冷却限制） */
    current = pickPhoto(); lastSrc = current.src;
    do { state = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]); } while (isSolved());
    elPeekImg.src = current.src;
    render();
  })();

  /* 全局键盘 1–4 作答（仅当前可见的猜照片 / 猜谜题面板生效） */
  document.addEventListener("keydown", function (e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!/^[1-4]$/.test(e.key)) return;
    var k = parseInt(e.key, 10) - 1;
    if (quizGame.active()) quizGame.pickKey(k);
    else if (riddleGame.active()) riddleGame.pickKey(k);
  });

  /* 积分跨页 / 跨标签同步（含 bfcache 后退恢复、切回标签页） */
  window.addEventListener("storage", function (e) {
    if (e.key === PTS_KEY) syncPointsFromStore();
  });
  window.addEventListener("pageshow", function (e) {
    syncPointsFromStore();
    if (e.persisted) showGame(currentGame);
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) syncPointsFromStore();
  });

  /* 支持 hash 直达某个游戏（如 games.html#puzzle），原有 #game 仍然有效 */
  function applyHash() {
    var h = (location.hash || "").replace("#", "");
    if (h === "quiz" || h === "riddle" || h === "whack" || h === "puzzle") showGame(h);
  }
  applyHash();
})();
