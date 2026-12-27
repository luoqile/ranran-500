/* ==========================================================
   软体 3D 小熊虫 v2（plush.js）· 纯代码 Three.js 建模 + 软体弹簧物理
   - 出场：蛋糕舞台出现「500 / 天快乐」字样（final）时登场
   - 形象精修：奶油杏黄超椭球柔方身体 + 焦糖色肚皮、圆耳 + 焦糖内耳、倒角橙色三尖皇冠、
     皇冠下藏呆毛（摘冠可见）、豆眼/弯月笑眼/><眼、圆鼻头、白牙大笑嘴/O 嘴、大粉橙腮红、
     下巴焦糖弧线、两侧各 3 只圆润小肉手 + 底部两只小圆脚、深棕反壳粗描边
   - 玩法（无双击逻辑）：
     · 自由拖动：拖到舞台任意位置松手就停在那儿（带落地弹跳），不强行拉回原点
     · 王冠彩蛋：点王冠/拖下王冠 → 摘下王冠触发专属小剧场台词，再点悬浮王冠可戴回
     · 摸脑袋：歪头眯眼笑、冒爱心、撒娇台词（和摸肚子完全不同）
     · 摸肚子：挠痒痒左右扭动、冒音符星星、专属痒痒台词
     · 短按 vs 长按：短按快戳即弹；长按蓄力压扁（进度条）→ 松手高高弹飞释放
     · 双指捏扁/拉宽保留（作用于本玩偶 canvas，不影响背景文字手势）
   - 无 WebGL 时自动降级为可自由拖动、长短按、分区触摸的 DOM 玩偶
   ========================================================== */
(function () {
  "use strict";

  var INK = 0x24150d;
  var CREAM = new THREE.Color(0xfad389);
  var BELLY = new THREE.Color(0xe29f6c);

  /* ---------- 台词库（按交互类型与部位独立） ---------- */
  var LINE_SHORT_FACE = [
    "呜哇！戳到我啦～轻一点戳脸脸！",
    "谁戳我？是冉冉还是爸爸呀，我都闻到香味啦～",
    "戳我一下，我就替蛋糕多祝你们一天快乐！"
  ];
  var LINE_HEAD_TAP = [
    "摸摸头就会乖～我是最听话的小熊虫！",
    "再摸一下脑袋嘛，脑袋要开花啦～",
    "妈妈摸头好温柔……爸爸也要学着点！",
    "嘿嘿，摸头杀对我最管用了～"
  ];
  var LINE_HEAD_PET = [
    "蹭蹭你～最喜欢被你们俩一起摸脑袋了！",
    "头发都要被你摸顺啦（虽然我没有头发）～",
    "摸头可以，可不许把我聪明的小脑袋按扁哦！"
  ];
  var LINE_BELLY_TAP = [
    "哈哈哈痒死啦！肚皮不能随便挠！",
    "揉肚子可以，揉完要给我加肉肉哦～",
    "我的肚皮软乎乎，500 天的好吃的都藏在这啦！",
    "别挠啦别挠啦，笑到我肚子上的奶油都在抖！"
  ];
  var LINE_HOLD_RELEASE = [
    "蓄力完成——啵！飞起来啦！",
    "憋了一个大招，送你一颗 500 天爱心！",
    "按住我这么久，就送你一个超级弹力熊抱！",
    "松手发射！接住满满的小熊虫快乐！"
  ];
  var LINE_CROWN_OFF = [
    "哇，王冠被摘走啦！今天你当大王！",
    "皇冠借你戴！那根是呆毛不是秃哦！",
    "王冠只借你一会儿，记得给我戴回！"
  ];
  var LINE_CROWN_OFF_FOLLOW = [
    "摘下王冠就想躺平……快给我戴回嘛！",
    "没王冠也是你们的小熊虫，给我戴回嘛～"
  ];
  var LINE_CROWN_ON = [
    "嘿嘿，王冠一戴，我又是最威风的小熊虫啦！",
    "谢谢帮我戴好～戴正了吗？帮我瞧瞧歪没歪！",
    "戴好啦！还是戴在我自己头上最舒服～"
  ];
  var LINE_DRAG_PLACE = [
    "这里风景也不错，我就在这儿陪你啦～",
    "把我搬新家啦！记得一会儿还来看我哦～",
    "搬好咯！我要赖在这儿看你们看照片～"
  ];
  var LINE_SQUISH = [
    "呜哇——把我捏扁啦！我变成小熊虫饼干了！",
    "轻一点捏轻一点捏，我身体里的奶油要晃出来啦～",
    "捏我可以！捏扁了也是你们俩的小熊虫～",
    "双指捏住两边一起捏，看我能变成多扁的小饼干！"
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function outlineMat(thick) {
    return new THREE.ShaderMaterial({
      uniforms: { uThick: { value: thick }, uColor: { value: new THREE.Color(INK) } },
      vertexShader: "uniform float uThick; void main(){ vec3 p = position + normalize(normal) * uThick; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
      fragmentShader: "uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }",
      side: THREE.BackSide
    });
  }

  function buildBodyGeometry() {
    var geo = new THREE.SphereGeometry(1, 60, 44);
    var pos = geo.attributes.position;
    var base = new Float32Array(pos.array.length);
    var colors = new Float32Array(pos.array.length);
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);
      var x = Math.sign(ux) * Math.pow(Math.abs(ux), 0.82);
      var y = Math.sign(uy) * Math.pow(Math.abs(uy), 0.82);
      var z = uz * 0.66;
      base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
      pos.setXYZ(i, x, y, z);
      /* 官方焦糖色肚皮：左下月牙色块，过渡柔而不糊 */
      var bellyMask = clamp(((-y - x * 0.28) - 0.24) / 0.34, 0, 1);
      c.copy(CREAM).lerp(BELLY, bellyMask * 0.95);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.userData.base = base;
    return geo;
  }

  function frontZ(x, y) {
    var ux = Math.sign(x) * Math.pow(Math.abs(x), 1 / 0.82);
    var uy = Math.sign(y) * Math.pow(Math.abs(y), 1 / 0.82);
    return 0.66 * Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
  }

  function makeCrownGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.25, 0);
    s.lineTo(-0.275, 0.21);
    s.quadraticCurveTo(-0.27, 0.225, -0.25, 0.21);
    s.lineTo(-0.12, 0.105);
    s.lineTo(-0.02, 0.26);
    s.quadraticCurveTo(0, 0.275, 0.02, 0.26);
    s.lineTo(0.12, 0.105);
    s.lineTo(0.25, 0.21);
    s.quadraticCurveTo(0.27, 0.225, 0.275, 0.21);
    s.lineTo(0.25, 0);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.02, bevelSegments: 3, curveSegments: 6 });
  }

  function makeMouthOpenGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.175, 0.06);
    s.quadraticCurveTo(0, 0.09, 0.175, 0.06);
    s.bezierCurveTo(0.185, -0.1, 0.085, -0.14, 0, -0.14);
    s.bezierCurveTo(-0.085, -0.14, -0.185, -0.1, -0.175, 0.06);
    return new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false, curveSegments: 20 });
  }

  function arcTube(pts, r) {
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); })), 16, r, 8, false);
  }

  function makeParticleTexture(kind) {
    var cv = document.createElement("canvas"); cv.width = 64; cv.height = 64;
    var g = cv.getContext("2d");
    if (kind === "note") {
      g.font = "bold 52px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 7; g.strokeStyle = "#FFF6E0"; g.strokeText("♪", 32, 34);
      g.fillStyle = "#FFD24A"; g.fillText("♪", 32, 34);
    } else {
      g.fillStyle = "#F26B4E"; g.strokeStyle = "#FFF6E0"; g.lineWidth = 4;
      g.beginPath();
      g.moveTo(32, 54);
      g.bezierCurveTo(6, 36, 4, 16, 18, 12);
      g.bezierCurveTo(26, 10, 31, 15, 32, 19);
      g.bezierCurveTo(33, 15, 38, 10, 46, 12);
      g.bezierCurveTo(60, 16, 58, 36, 32, 54);
      g.closePath(); g.fill(); g.stroke();
    }
    return new THREE.CanvasTexture(cv);
  }

  function create(opts) {
    var root = opts.root, canvas = opts.canvas, bubble = opts.bubble, hint = opts.hint, chargeEl = opts.charge || null;
    var hintDefault = hint ? hint.textContent : "";
    var renderer = null, scene, camera;
    var webgl = false;
    if (typeof THREE !== "undefined") {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        webgl = true;
      } catch (e) { renderer = null; webgl = false; }
    }

    var active = false, raf = 0, lastT = 0, clock = 0, hideTimer = 0;
    var bubbleTimer = 0, followTimer = 0;

    function say(text, hold) {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.add("show");
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(function () { bubble.classList.remove("show"); bubbleTimer = 0; }, hold || 3000);
    }
    function clearBubbleTimer() { if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; } }
    function clearFollowTimer() { if (followTimer) { clearTimeout(followTimer); followTimer = 0; } }
    function hideBubble() { clearBubbleTimer(); clearFollowTimer(); if (bubble) bubble.classList.remove("show"); }
    function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

    /* ---------- 物理状态 ---------- */
    var sx = 1, sy = 1, sz = 1, vx = 0, vy = 0, tx = 1, ty = 1;
    var offX = 0, offY = 0, voX = 0, voY = 0, toX = 0, toY = 0;   // 身体在容器内的轻微偏移（容器本身负责位置）
    var jumpY = 0, vJump = 0, jumping = false;                     // 长按弹跳的空中高度
    var rotZ = 0, vRot = 0, tRot = 0;
    var tickleUntil = 0, tickleAmp = 0;
    var charge = 0, charging = false, chargeReady = false;
    var dents = [];
    var mood = "normal", moodUntil = 0;
    var crownOn = true, crownFly = 1;   // 1=戴在头上插值权重，0=悬浮摘下状态插值权重
    var crownOffAt = 0, followSaid = false;
    var heartIdx = 0, noteIdx = 0, hearts = [], notes = [];
    var lastBurstAt = 0, lastLineAt = 0;

    function setMood(m, dur) { mood = m; moodUntil = performance.now() + (dur || 2200); }

    function addDent(bx, by, bz, kickVel, targetAmp, radius) {
      for (var i = 0; i < dents.length; i++) {
        var d = dents[i];
        if (hypot(d.x - bx, d.y - by) < 0.24) { d.v += kickVel; d.target = targetAmp || 0; d.r = radius || 0.36; return d; }
      }
      var nd = { x: bx, y: by, z: bz, amp: 0, v: kickVel || 0, target: targetAmp || 0, r: radius || 0.36 };
      dents.push(nd);
      if (dents.length > 7) dents.shift();
      return nd;
    }

    /* ---------- 容器自由定位（拖到哪停在哪） ---------- */
    var freePos = null;   // {x, y} 相对 stage 的 px 坐标

    function stageRect() {
      var st = root.parentElement || document.body;
      return st.getBoundingClientRect();
    }
    function clampFreePos(x, y) {
      var sr = stageRect(), w = root.offsetWidth || 220, h = root.offsetHeight || 192;
      return { x: clamp(x, 6, Math.max(8, sr.width - w - 6)), y: clamp(y, 126, Math.max(130, sr.height - h - 16)) };
    }
    function applyFreePos() {
      if (freePos) {
        root.classList.add("is-moved");
        root.style.transform = "translate(" + freePos.x.toFixed(1) + "px," + freePos.y.toFixed(1) + "px)";
      } else {
        root.classList.remove("is-moved");
        root.style.transform = "";
      }
      updateBubbleAlign();
    }
    function updateBubbleAlign() {
      if (!bubble) return;
      var r = root.getBoundingClientRect(), sr = stageRect();
      bubble.classList.remove("align-l", "align-r");
      if (r.left < sr.left + 120) bubble.classList.add("align-l");
      else if (r.right > sr.right - 120) bubble.classList.add("align-r");
    }
    function resetPos() { freePos = null; applyFreePos(); }

    /* ================= WebGL 3D 建模 ================= */
    var root3, detailGroup, bodyGeo;
    var eyeGroups = {}, mouthGroups = {}, crownPivot, crownHitBox, hairCurl, limbPivots = [], footPivots = [], earPivots = [], cheekMeshes = [];
    var hitProxy;
    var raycaster = (typeof THREE !== "undefined") ? new THREE.Raycaster() : null;

    if (webgl) {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
      camera.position.set(0, 0.06, 6.6);
      camera.lookAt(0, 0.06, 0);
      scene.add(new THREE.AmbientLight(0xfff0d8, 0.96));
      var dl = new THREE.DirectionalLight(0xfff8ea, 0.48); dl.position.set(-3, 5, 6); scene.add(dl);
      var rim = new THREE.DirectionalLight(0xffb26b, 0.2); rim.position.set(3, -2, 2); scene.add(rim);

      var matCream = new THREE.MeshLambertMaterial({ color: 0xfad389, emissive: 0x2b1a08, emissiveIntensity: 0.2 });
      var matBellyTan = new THREE.MeshLambertMaterial({ color: 0xdc9663, emissive: 0x261508, emissiveIntensity: 0.15 });
      var matInk = new THREE.MeshBasicMaterial({ color: INK });
      var matCheek = new THREE.MeshBasicMaterial({ color: 0xf28b77, transparent: true, opacity: 0.94 });
      var matWhite = new THREE.MeshLambertMaterial({ color: 0xfffdf6, emissive: 0x40382c, emissiveIntensity: 0.35 });
      var matOrange = new THREE.MeshLambertMaterial({ color: 0xf6a623, emissive: 0x3a2004, emissiveIntensity: 0.2 });

      function addOutlined(geo, mat, parent, thick) {
        var g = new THREE.Group();
        var m = new THREE.Mesh(geo, mat);
        var ol = new THREE.Mesh(geo, outlineMat(thick == null ? 0.03 : thick));
        g.add(m); g.add(ol);
        parent.add(g);
        return g;
      }

      root3 = new THREE.Group();
      scene.add(root3);

      bodyGeo = buildBodyGeometry();
      root3.add(new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2b1a08, emissiveIntensity: 0.18 })));
      root3.add(new THREE.Mesh(bodyGeo, outlineMat(0.046)));

      detailGroup = new THREE.Group();
      root3.add(detailGroup);

      // 圆耳 + 清晰焦糖内耳
      [-1, 1].forEach(function (side) {
        var pivot = new THREE.Group();
        pivot.position.set(side * 0.63, 0.8, 0.2);
        var ear = addOutlined(new THREE.SphereGeometry(0.26, 28, 22), matCream, pivot, 0.032);
        ear.scale.set(1, 1, 0.62);
        var inner = new THREE.Mesh(new THREE.SphereGeometry(0.125, 22, 16), matBellyTan);
        inner.position.set(0, -0.01, 0.14); inner.scale.set(1, 1, 0.5);
        pivot.add(inner);
        detailGroup.add(pivot);
        earPivots.push(pivot);
      });

      /* 王冠：挂在 root3 上（方便摘下后飞到旁边悬浮），位置由物理在头位/悬浮位之间插值 */
      crownPivot = new THREE.Group();
      var crownMesh = addOutlined(makeCrownGeo(), matOrange, crownPivot, 0.026);
      crownMesh.position.z = -0.04;
      crownPivot.scale.set(1.1, 1.1, 1.1);
      crownHitBox = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.55), new THREE.MeshBasicMaterial({ visible: false }));
      crownHitBox.position.set(0, 0.1, 0);
      crownPivot.add(crownHitBox);
      root3.add(crownPivot);

      // 呆毛（藏在王冠下，摘冠后才露出来）
      hairCurl = new THREE.Group();
      var curlMesh = new THREE.Mesh(arcTube([[0, 0, 0], [0.02, 0.11, 0.01], [0.11, 0.17, 0.01], [0.15, 0.1, 0]], 0.022), matInk);
      hairCurl.add(curlMesh);
      hairCurl.visible = false;
      detailGroup.add(hairCurl);
      hairCurl.position.set(-0.04, 0.99, 0.22);

      // 豆豆眼（精致居中略收拢）
      var egN = new THREE.Group();
      [-0.25, 0.25].forEach(function (x) {
        var e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 22, 16), matInk);
        e.position.set(x, 0.22, frontZ(x, 0.22) - 0.01); e.scale.set(1, 1.1, 0.55);
        egN.add(e);
      });
      detailGroup.add(egN); eyeGroups.normal = egN;

      // 弯月笑眼
      var egH = new THREE.Group();
      [-0.25, 0.25].forEach(function (x) {
        var z = frontZ(x, 0.22) + 0.014;
        egH.add(new THREE.Mesh(arcTube([[x - 0.075, 0.195, z], [x, 0.26, z + 0.012], [x + 0.075, 0.195, z]], 0.018), matInk));
      });
      detailGroup.add(egH); eyeGroups.happy = egH;

      // 紧闭眼 > <
      var egS = new THREE.Group();
      [[-1, -0.25], [1, 0.25]].forEach(function (pair) {
        var s = pair[0], x = pair[1], z = frontZ(x, 0.22) + 0.014;
        egS.add(new THREE.Mesh(arcTube([[x + s * 0.06, 0.275, z], [x - s * 0.055, 0.22, z + 0.008], [x + s * 0.06, 0.165, z]], 0.018), matInk));
      });
      detailGroup.add(egS); eyeGroups.squish = egS;

      // 圆鼻头
      var nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), matInk);
      nose.position.set(0, 0.09, frontZ(0, 0.09) - 0.004); nose.scale.set(1.15, 0.88, 0.6);
      detailGroup.add(nose);

      // 白牙大笑嘴
      var mgO = new THREE.Group();
      var mouthGeo = makeMouthOpenGeo();
      var mBlack = new THREE.Mesh(mouthGeo, matInk); mBlack.scale.set(1.13, 1.17, 1);
      var mWhite = new THREE.Mesh(mouthGeo, matWhite); mWhite.position.z = 0.02;
      mgO.position.set(0, -0.085, frontZ(0, -0.11) - 0.014);
      mgO.add(mBlack); mgO.add(mWhite);
      detailGroup.add(mgO); mouthGroups.normal = mgO; mouthGroups.happy = mgO;

      // 小圆 O 嘴
      var mgS = new THREE.Group();
      var oMouth = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.018, 14, 26), matInk);
      oMouth.position.set(0, -0.085, frontZ(0, -0.085) + 0.012);
      mgS.add(oMouth);
      detailGroup.add(mgS); mouthGroups.squish = mgS;

      // 大粉橙腮红
      [-1, 1].forEach(function (side) {
        var bx = side * 0.49, by = 0.02, bz = frontZ(bx, by) + 0.012;
        var ch = new THREE.Mesh(new THREE.CircleGeometry(0.138, 30), matCheek);
        ch.position.set(bx, by, bz);
        ch.rotation.y = side * 0.36; ch.rotation.x = -0.06;
        detailGroup.add(ch); cheekMeshes.push(ch);
      });

      // 下巴焦糖小弧线
      var chinZ = frontZ(0, -0.31) + 0.01;
      detailGroup.add(new THREE.Mesh(arcTube([[-0.11, -0.295, chinZ - 0.01], [0, -0.315, chinZ], [0.11, -0.295, chinZ - 0.01]], 0.013), matBellyTan));

      // 两侧各 3 只圆润小肉手（共 6 只）
      var limbGeo = new THREE.SphereGeometry(0.135, 24, 18);
      [-1, 1].forEach(function (side) {
        [0.4, 0.0, -0.44].forEach(function (yy, k) {
          var pivot = new THREE.Group();
          var nub = addOutlined(limbGeo, matCream, pivot, 0.03);
          nub.scale.set(1.12, 1.0, 0.88);
          nub.position.x = side * 0.06;
          detailGroup.add(pivot);
          limbPivots.push({ g: pivot, side: side, by: yy, k: k });
        });
      });

      // 底部两只小圆脚（还原官方底边小圆脚轮廓）
      [-0.44, 0.44].forEach(function (fx) {
        var fp = new THREE.Group();
        var fn = addOutlined(limbGeo, matCream, fp, 0.028);
        fn.scale.set(1.0, 1.15, 0.85);
        detailGroup.add(fp);
        footPivots.push({ g: fp, fx: fx });
      });

      hitProxy = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 14), new THREE.MeshBasicMaterial({ visible: false }));
      scene.add(hitProxy);

      var hTex = makeParticleTexture("heart"), nTex = makeParticleTexture("note");
      for (var hi = 0; hi < 18; hi++) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hTex, transparent: true, opacity: 0, depthTest: false }));
        sp.visible = false; scene.add(sp);
        hearts.push({ sp: sp, life: 0, max: 1.3, vx: 0, vy: 0, x: 0, y: 0 });
        var sn = new THREE.Sprite(new THREE.SpriteMaterial({ map: nTex, transparent: true, opacity: 0, depthTest: false }));
        sn.visible = false; scene.add(sn);
        notes.push({ sp: sn, life: 0, max: 1.2, vx: 0, vy: 0, x: 0, y: 0 });
      }
    } else {
      root.classList.add("is-dom-fallback");
      canvas.style.display = "none";
    }

    function resize() {
      if (!webgl) return;
      var w = root.clientWidth || 220, h = root.clientHeight || 192;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }

    function burst(kind, n) {
      var pool = kind === "note" ? notes : hearts;
      for (var i = 0; i < n; i++) {
        var h = pool[(kind === "note" ? (noteIdx++) : (heartIdx++)) % pool.length];
        h.life = h.max = 1.1 + Math.random() * 0.55;
        h.x = (Math.random() - 0.5) * 1.2; h.y = 0.95 + Math.random() * 0.3;
        h.vx = (Math.random() - 0.5) * 0.9; h.vy = 1.1 + Math.random() * 0.7;
        h.sp.visible = true;
      }
    }

    /* ---------- 射线拾取 ---------- */
    function hitBody(clientX, clientY) {
      if (!webgl) {
        var r = root.getBoundingClientRect();
        var nx = clamp(((clientX - r.left) / Math.max(1, r.width)) - 0.5, -0.5, 0.5) * 2;
        var ny = clamp(0.5 - ((clientY - r.top) / Math.max(1, r.height)), -0.5, 0.5) * 2;
        return { x: nx * 0.7, y: ny * 0.9, z: 0.6, hit: true };
      }
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return { x: 0, y: 0, z: 0.6, hit: false };
      raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      var hits = raycaster.intersectObject(hitProxy, false);
      if (hits.length) {
        root3.updateMatrixWorld(true);
        var lp = root3.worldToLocal(hits[0].point.clone());
        return { x: clamp(lp.x / sx, -0.9, 0.9), y: clamp(lp.y / sy, -0.9, 0.9), z: 0.6, hit: true };
      }
      return { x: 0, y: 0, z: 0.6, hit: false };
    }

    function hitCrown(clientX, clientY) {
      if (!webgl || !crownHitBox) {
        /* DOM 兜底：点容器顶部中央 24% 区域视为点王冠 */
        var r = root.getBoundingClientRect();
        var px = (clientX - r.left) / Math.max(1, r.width), py = (clientY - r.top) / Math.max(1, r.height);
        if (crownOn) return px > 0.3 && px < 0.7 && py > 0.14 && py < 0.34;
        return Math.hypot(px - 0.8, py - 0.3) < 0.2;
      }
      var r2 = canvas.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((clientX - r2.left) / r2.width) * 2 - 1, -((clientY - r2.top) / r2.height) * 2 + 1), camera);
      return raycaster.intersectObject(crownHitBox, false).length > 0;
    }

    function screenDeltaToWorld(dxPx, dyPx) {
      var h = root.clientHeight || 192;
      var worldH = 2 * 6.6 * Math.tan(16 * Math.PI / 180);
      return { x: dxPx / h * worldH * 1.25, y: -dyPx / h * worldH * 1.25 };
    }

    /* ---------- 王冠摘下 / 戴回（专属小剧场内容） ---------- */
    function setCrown(on) {
      if (g && g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = null; }
      if (charging) { charging = false; charge = 0; updateChargeUI(); }
      if (crownOn === on) return;
      clearFollowTimer();
      crownOn = on;
      followSaid = false;
      if (!crownOn) {
        crownOffAt = performance.now();
        setMood("squish", 1800);
        burst("heart", 4); burst("note", 3);
        say(pick(LINE_CROWN_OFF), 3600);
        vibrate([12, 35, 18]);
        if (hint) hint.textContent = "点一下旁边悬浮的王冠，给我戴回去";
        vy += 1.8; vx += 1.1;
        /* 第二段专属小剧场台词 */
        followTimer = setTimeout(function () {
          followTimer = 0;
          if (!active || crownOn) return;
          followSaid = true;
          setMood("happy", 2400);
          say(pick(LINE_CROWN_OFF_FOLLOW), 3800);
        }, 3900);
      } else {
        setMood("happy", 2400);
        burst("heart", 6);
        say(pick(LINE_CROWN_ON), 2800);
        vibrate([10, 25, 14]);
        if (hint) hint.textContent = hintDefault;
        vy += 2.1;
      }
    }

    /* ---------- 摸头 / 挠肚子 / 短按 / 长按弹跳 ---------- */
    function doHeadPat(isStroke) {
      setMood("happy", 2200);
      burst("heart", isStroke ? 3 : 4);
      tRot = clamp(tRot + (Math.random() < 0.5 ? -0.12 : 0.12), -0.22, 0.22);
      var now = performance.now();
      if (now - lastLineAt > 1400 || !isStroke) { lastLineAt = now; say(pick(isStroke ? LINE_HEAD_PET : LINE_HEAD_TAP), 2800); }
      vibrate(8);
    }
    function doBellyTickle(strong) {
      tickleUntil = performance.now() + (strong ? 1700 : 900);
      tickleAmp = strong ? 0.17 : 0.11;
      setMood("happy", 2000);
      burst("note", strong ? 4 : 2);
      var now = performance.now();
      if (now - lastLineAt > 2000 || !strong) { lastLineAt = now; say(pick(LINE_BELLY_TAP), 2800); }
      vibrate([8, 25, 8]);
    }
    function releaseCharge() {
      if (!charging && charge <= 0.02) return;
      var c = Math.max(0.25, charge);
      charging = false; chargeReady = false; charge = 0;
      updateChargeUI();
      /* 弹飞到空中（弹簧重力回落）+ 拉伸身体 */
      jumping = true;
      vJump = 3.6 + c * 4.5;
      vy += 4.2 * c; vx -= 2.4 * c;
      setMood("happy", 2600);
      burst("heart", 5); burst("note", 4);
      say(pick(LINE_HOLD_RELEASE), 3000);
      vibrate([14, 30, 20]);
    }
    function updateChargeUI() {
      if (!chargeEl) return;
      if (charging) {
        chargeEl.hidden = false;
        chargeEl.firstElementChild.style.width = Math.round(charge * 100) + "%";
        if (hint) hint.style.opacity = "0";
      } else {
        chargeEl.hidden = true;
        if (hint) hint.style.opacity = "";
      }
    }

    /* ---------- 指针状态机 ---------- */
    var pts = {}, order = [], g = null, pinch = null;

    function startCharge() {
      if (!g || g.moved || g.isCrown || pinch) return;
      charging = true; chargeReady = false; charge = 0.02;
      setMood("squish", 4000);
      vibrate(8);
    }

    function onDown(e) {
      if (!active) return;
      e.preventDefault(); e.stopPropagation();
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (order.indexOf(e.pointerId) < 0) order.push(e.pointerId);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}

      if (order.length === 1) {
        var crownHit = hitCrown(e.clientX, e.clientY);
        var h = hitBody(e.clientX, e.clientY);
        var zone = h.y > 0.3 ? "head" : (h.y < -0.12 ? "belly" : "face");
        g = {
          id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY,
          t: performance.now(), moved: false, maxD: 0, path: 0,
          zone: zone, isCrown: crownHit,
          dent: (!crownHit && h.hit) ? addDent(h.x, h.y, h.z, 0, -0.1, 0.36) : null,
          holdTimer: setTimeout(startCharge, 380),
          chargeDone: false, lastBurst: 0
        };
        if (!freePos) {
          var r = root.getBoundingClientRect(), sr = stageRect();
          freePos = { x: r.left - sr.left, y: r.top - sr.top };
        }
      } else {
        if (charging) { charging = false; charge = 0; updateChargeUI(); }
        if (g && g.holdTimer) clearTimeout(g.holdTimer);
        var a = pts[order[0]], b = pts[order[1]];
        pinch = { d0: Math.max(28, hypot(a.x - b.x, a.y - b.y)), sx0: sx, saidAt: 0 };
        g = null;
      }
    }

    function onMove(e) {
      if (!active || !pts[e.pointerId]) return;
      e.preventDefault();
      pts[e.pointerId].x = e.clientX; pts[e.pointerId].y = e.clientY;

      if (pinch && order.length >= 2) {
        var a = pts[order[0]], b = pts[order[1]];
        var d = Math.max(20, hypot(a.x - b.x, a.y - b.y));
        var ratio = d / pinch.d0;
        var nsx = clamp(pinch.sx0 * Math.pow(ratio, 0.85), 0.53, 1.44);
        tx = nsx; ty = clamp(1 / Math.pow(nsx, 0.34), 0.68, 1.25);
        if (nsx < 0.87 || nsx > 1.22) {
          setMood("squish", 700);
          var now = performance.now();
          if (now - pinch.saidAt > 2300) {
            pinch.saidAt = now; lastLineAt = now;
            say(pick(LINE_SQUISH), 2800); vibrate(10);
          }
        } else setMood("happy", 500);
        return;
      }

      if (g && g.id === e.pointerId) {
        var dx = e.clientX - g.lx, dy = e.clientY - g.ly;
        g.lx = e.clientX; g.ly = e.clientY;
        g.path += hypot(dx, dy);
        g.maxD = Math.max(g.maxD, hypot(e.clientX - g.sx, e.clientY - g.sy));
        if (g.maxD > 10) {
          g.moved = true;
          if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = 0; }
          if (charging) { charging = false; charge = 0; updateChargeUI(); }
        }

        if (g.isCrown) {
          /* 拖王冠：身体不动，王冠被扯歪；拖开 >26px 且还戴着则直接扯下王冠 */
          if (g.moved && crownOn && g.maxD > 26) setCrown(false);
          return;
        }

        if (g.moved) {
          /* 自由拖动容器位置：拖到哪里松手停在哪里（不拉回原点） */
          var np = clampFreePos(freePos.x + dx, freePos.y + dy);
          freePos = np;
          applyFreePos();

          /* 身体轻微跟随惯性倾斜与拉伸 */
          tRot = clamp(dx * -0.012, -0.28, 0.28);
          var pull = screenDeltaToWorld(dx * 2.5, dy * 2.5);
          toX = clamp(pull.x, -0.26, 0.26); toY = clamp(pull.y, -0.24, 0.24);

          /* 来回抚摸 vs 拖拽搬家的区分：原地路径长且移动范围小 → 部位抚摸 */
          var now = performance.now();
          if (g.path > 75 && g.path > hypot(e.clientX - g.sx, e.clientY - g.sy) * 2.4) {
            if (g.zone === "head") {
              if (now - g.lastBurst > 750) { g.lastBurst = now; doHeadPat(true); }
            } else if (g.zone === "belly") {
              if (now - g.lastBurst > 850) { g.lastBurst = now; doBellyTickle(false); }
            }
          }
        }
      }
    }

    function onUp(e) {
      if (!pts[e.pointerId]) return;
      var wasPinch = !!pinch && order.length >= 2;
      delete pts[e.pointerId];
      order = order.filter(function (id) { return id !== e.pointerId; });
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}

      if (wasPinch) {
        tx = 1; ty = 1;
        vy += (sy - 1) * 9; vx += (sx - 1) * 9;
        toX *= 0.3; toY *= 0.3;
        if (order.length === 0) { pinch = null; burst("heart", 3); setMood("happy", 1800); }
        return;
      }

      if (g && g.id === e.pointerId) {
        if (g.holdTimer) clearTimeout(g.holdTimer);
        if (g.dent) g.dent.target = 0;
        var dur = performance.now() - g.t;
        tRot *= 0.4;

        if (g.isCrown) {
          /* 点王冠切换戴/摘（短按或轻点都切；拖拽扯下已处理） */
          if (!g.moved || dur < 300) setCrown(!crownOn);
        } else if (charging) {
          releaseCharge();
        } else if (!g.moved && dur < 460) {
          /* 短按：按部位给出截然不同的反馈（无连击/双击逻辑） */
          var h = hitLocalSafe(e.clientX, e.clientY);
          addDent(h.x, h.y, h.z, -3.0, 0, 0.34);
          if (g.zone === "head") { vy += 1.5; doHeadPat(false); }
          else if (g.zone === "belly") { vy += 1.2; vx += 1.0; doBellyTickle(true); }
          else { vy += 1.7; vx -= 0.8; setMood("happy", 1600); burst("heart", 1); say(pick(LINE_SHORT_FACE), 2500); vibrate(12); }
        } else if (!g.moved) {
          /* 原地按住后松手（没达到蓄力释放条件）：也给回弹反馈 */
          vy += 1.4; setMood("happy", 1500); burst("heart", 1);
        } else {
          /* 自由拖动结束：留在新位置，给一个落地轻弹 */
          toX = 0; toY = 0;
          vy -= 2.2; vx += 1.0;
          setMood("normal", 100);
          say(pick(LINE_DRAG_PLACE), 2400);
          vibrate(10);
        }
        g = null;
      }
      if (order.length === 0) { pinch = null; toX = 0; toY = 0; tRot = 0; tx = 1; ty = 1; }
      updateChargeUI();
    }

    function hitLocalSafe(x, y) { try { return hitBody(x, y); } catch (e) { return { x: 0, y: 0, z: 0.6 }; } }

    if (webgl) {
      canvas.addEventListener("pointerdown", onDown, { passive: false });
      canvas.addEventListener("pointermove", onMove, { passive: false });
      canvas.addEventListener("pointerup", onUp, { passive: false });
      canvas.addEventListener("pointercancel", onUp, { passive: false });
      canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      canvas.addEventListener("dblclick", function (e) { e.preventDefault(); e.stopPropagation(); });
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "软乎乎的小熊虫：可以拖到任意位置、摸头挠肚子、摘王冠、长按弹飞");
      canvas.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); doHeadPat(false); }
      });
    } else {
      root.addEventListener("pointerdown", onDown, { passive: false });
      root.addEventListener("pointermove", onMove, { passive: false });
      root.addEventListener("pointerup", onUp, { passive: false });
      root.addEventListener("pointercancel", onUp, { passive: false });
    }

    /* ---------- 物理积分与 3D 渲染 ---------- */
    function stepPhysics(dt) {
      var now = performance.now();
      function spring(cur, vel, target, k, c) {
        var a = (target - cur) * k - vel * c;
        vel += a * dt; cur += vel * dt;
        return [cur, vel];
      }
      if (charging) {
        charge = Math.min(1, charge + dt * 0.72);
        if (charge >= 1 && !chargeReady) { chargeReady = true; vibrate(16); burst("note", 2); }
        tx = 1 + charge * 0.28; ty = 1 - charge * 0.24;
        updateChargeUI();
      } else if (!g && !pinch) { tx = 1; ty = 1; }

      var r1 = spring(sx, vx, tx, 165, 9.5); sx = r1[0]; vx = r1[1];
      var r2 = spring(sy, vy, ty, 165, 9.5); sy = r2[0]; vy = r2[1];
      sx = clamp(sx, 0.5, 1.45); sy = clamp(sy, 0.6, 1.28);
      sz = clamp(1 / Math.sqrt(sx * sy), 0.75, 1.3);

      var r3 = spring(offX, voX, toX, 130, 11); offX = r3[0]; voX = r3[1];
      var r4 = spring(offY, voY, toY, 130, 11); offY = r4[0]; voY = r4[1];
      var r5 = spring(rotZ, vRot, tRot, 140, 10); rotZ = r5[0]; vRot = r5[1];

      /* 空中弹跳：重力回落 + 落地果冻弹 */
      if (jumping || Math.abs(jumpY) > 0.001 || Math.abs(vJump) > 0.01) {
        vJump -= 22 * dt; jumpY += vJump * dt;
        if (jumpY <= 0) { jumpY = 0; if (vJump < -1) { vy += vJump * 0.32; } vJump = -vJump * 0.38; if (Math.abs(vJump) < 0.6) { vJump = 0; jumping = false; } }
      }

      for (var i = dents.length - 1; i >= 0; i--) {
        var d = dents[i];
        if (d.target === 0) {
          var ra = spring(d.amp, d.v, 0, 230, 8); d.amp = ra[0]; d.v = ra[1];
          if (Math.abs(d.amp) < 0.003 && Math.abs(d.v) < 0.01) dents.splice(i, 1);
        } else {
          d.amp += (d.target - d.amp) * Math.min(1, dt * 14); d.v = 0;
        }
      }
      if (now > moodUntil && mood !== "normal" && !charging) mood = "normal";
      /* 王冠飞行插值平滑 */
      crownFly += ((crownOn ? 1 : 0) - crownFly) * Math.min(1, dt * 6.5);
    }

    function render3D(dt) {
      clock += dt;
      stepPhysics(dt);
      var t = clock, now = performance.now();

      var breath = Math.sin(t * 2.5) * 0.016;
      var esx = sx * (1 + breath), esy = sy * (1 - breath * 0.8);
      root3.position.set(offX, offY - 0.14 + jumpY * 0.32, 0);
      root3.rotation.z = rotZ;

      /* 挠痒痒扭动叠加 */
      var tickleK = Math.max(0, (tickleUntil - now) / 1500);
      var wiggleRot = tickleK > 0 ? Math.sin(t * 30) * tickleAmp * Math.min(1, tickleK * 1.6) : 0;
      detailGroup.rotation.z = wiggleRot;
      detailGroup.scale.set(esx, esy, sz);

      /* 身体网格软体顶点 */
      var posAttr = bodyGeo.attributes.position, arr = posAttr.array, base = bodyGeo.userData.base;
      var nD = dents.length;
      var wobAmp = Math.min(0.09, (Math.abs(vx) + Math.abs(vy)) * 0.028 + tickleK * 0.035);
      for (var i = 0; i < posAttr.count; i++) {
        var bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        var bulge = Math.max(0, esy - 1) * 0.9 + Math.max(0, 1 - esx) * 0.55;
        var mid = Math.cos(clamp(by, -1, 1) * 1.15);
        var x = bx * esx * (1 + bulge * mid * 0.52), y = by * esy, z = bz * sz;
        if (wobAmp > 0.004) {
          x += Math.sin(by * 3.2 + t * 18) * wobAmp * 0.32;
          y += Math.cos(bx * 3.0 + t * 16) * wobAmp * 0.26;
        }
        for (var j = 0; j < nD; j++) {
          var dd = dents[j];
          var ddx = bx - dd.x, ddy = by - dd.y, ddz = bz - dd.z;
          var inf = Math.exp(-(ddx * ddx + ddy * ddy + ddz * ddz) / (dd.r * dd.r));
          var push = dd.amp * inf, nLen = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
          x += (bx / nLen) * push * 0.45; y += (by / nLen) * push * 0.45; z += (bz / nLen) * push * 1.15;
        }
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
      }
      posAttr.needsUpdate = true;
      bodyGeo.computeVertexNormals();

      hitProxy.position.copy(root3.position);
      hitProxy.scale.set(Math.max(0.7, esx), Math.max(0.7, esy), 1);

      /* 表情 */
      var m = charging ? "squish" : mood;
      eyeGroups.normal.visible = m === "normal";
      eyeGroups.happy.visible = m === "happy";
      eyeGroups.squish.visible = m === "squish";
      mouthGroups.normal.visible = (m === "normal" || m === "happy");
      mouthGroups.squish.visible = m === "squish";
      var mScale = m === "happy" ? 1.14 : 1;
      mouthGroups.normal.scale.set(mScale, mScale, 1);
      cheekMeshes.forEach(function (c) { var cs = (m === "happy" || charging || tickleK > 0) ? 1.22 : 1; c.scale.set(cs, cs, 1); });

      /* 王冠：戴在头上时贴着头、摘下后悬浮在右上方缓慢旋转漂浮 */
      hairCurl.visible = (crownFly < 0.65);   // 摘下过程中逐渐露出呆毛
      earPivots.forEach(function (ep) { ep.scale.set(Math.pow(esx, -0.32), Math.pow(esy, -0.32), 1); });
      crownPivot.scale.setScalar(1.1 * (0.72 + 0.28 * crownFly));
      var headX = 0, headY = 1.03 * esy, headZ = 0.2;
      var flX = 1.38 + Math.sin(t * 2.1) * 0.05, flY = 0.24 + Math.sin(t * 2.8) * 0.09, flZ = 0.6;   // 悬浮在右肩旁，避开气泡与脸
      crownPivot.position.set(
        headX + (flX - headX) * (1 - crownFly),
        headY + (flY - headY) * (1 - crownFly),
        headZ + (flZ - headZ) * (1 - crownFly)
      );
      crownPivot.rotation.z = (crownFly * clamp(-voX * 0.2, -0.35, 0.35)) + (1 - crownFly) * Math.sin(t * 2.4) * 0.25;
      crownPivot.rotation.y = (1 - crownFly) * Math.sin(t * 1.7) * 0.45;

      earPivots[0].rotation.z = -0.1 - rotZ * 0.5 - wiggleRot * 0.6;
      earPivots[1].rotation.z = 0.1 - rotZ * 0.5 - wiggleRot * 0.6;

      limbPivots.forEach(function (lp, idx) {
        var wave = Math.sin(t * (m === "happy" ? 11 : 2.6) + idx * 1.1) * (m === "happy" ? 0.42 : 0.12);
        var sideSpread = m === "squish" ? -0.36 : (m === "happy" ? 0.26 : 0.1);
        lp.g.position.set(lp.side * 0.95, lp.by, 0.16);
        lp.g.rotation.z = lp.side * (-sideSpread) + wave * lp.side + rotZ * 0.6;
        lp.g.scale.set(1 / Math.max(0.55, esx), 1 / Math.max(0.55, esy), 1);
      });
      footPivots.forEach(function (fp, idx) {
        fp.g.position.set(fp.fx, -0.93, 0.14);
        fp.g.rotation.z = (idx === 0 ? -0.18 : 0.18) + rotZ * 0.4 + wiggleRot;
        fp.g.scale.set(1 / Math.max(0.6, esx), 1 / Math.max(0.6, esy), 1);
      });

      function drawPool(pool) {
        pool.forEach(function (h) {
          if (h.life <= 0) { h.sp.visible = false; return; }
          h.life -= dt; h.x += h.vx * dt; h.y += h.vy * dt; h.vy *= 0.985;
          var k = Math.max(0, h.life / h.max);
          h.sp.position.set(h.x + root3.position.x * 0.7, h.y + root3.position.y * 0.6, 1.15);
          var sc = 0.21 + (1 - k) * 0.11;
          h.sp.scale.set(sc, sc, 1);
          h.sp.material.opacity = Math.min(1, k * 1.8);
        });
      }
      drawPool(hearts); drawPool(notes);

      renderer.render(scene, camera);
    }

    function frameLoop(ts) {
      if (!active) { raf = 0; return; }
      raf = requestAnimationFrame(frameLoop);
      var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
      lastT = ts;
      if (webgl) render3D(dt);
      else {
        /* DOM 兜底：自由容器位移已在 onMove 更新，这里处理身体弹跳/压扁 */
        stepPhysics(dt);
        var card = root.querySelector(".px-plush-dom-card .px-bug-inner") || root.querySelector(".px-plush-dom-card");
        if (card) {
          var rot = (rotZ + (performance.now() < tickleUntil ? Math.sin(clock * 28) * 0.16 : 0)) * 35;
          card.style.transform = "translate(0," + (-jumpY * 34 + offY * 30).toFixed(1) + "px) rotate(" + rot.toFixed(1) + "deg) scale(" + sx.toFixed(3) + "," + sy.toFixed(3) + ")";
        }
        if (crownOn !== root.classList.contains("crown-off")) root.classList.toggle("crown-off", !crownOn);
      }
    }

    function setActive(on) {
      on = !!on;
      if (on === active) return;
      active = on;
      if (active) {
        clearTimeout(hideTimer);
        resize();
        root.removeAttribute("hidden");
        void root.offsetWidth;
        root.classList.add("is-on");
        updateBubbleAlign();
        if (webgl) { lastT = 0; if (!raf) raf = requestAnimationFrame(frameLoop); }
        else if (!root.querySelector(".px-plush-dom-card")) {
          var srcCard = document.getElementById("pxBug");
          var wrap = document.createElement("div");
          wrap.className = "px-plush-dom-card";
          if (srcCard && srcCard.querySelector(".px-bug-inner")) {
            var c = srcCard.querySelector(".px-bug-inner").cloneNode(true);
            /* 给 DOM 兜底卡加一顶可摘的 CSS 皇冠标记 */
            var cb = document.createElement("i"); cb.className = "dom-mini-crown"; cb.textContent = "♛";
            wrap.appendChild(c); wrap.appendChild(cb);
          }
          root.appendChild(wrap);
          if (bubble) bubble.classList.add("lifted");
        }
        say(crownOn ? "随便拖我去哪儿！摸头挠肚、点王冠都有彩蛋～" : "王冠在旁边飘着，点它给我戴回去吧～", 3800);
        setMood("happy", 2400);
        burst("heart", 4);
      } else {
        root.classList.remove("is-on");
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () { if (!active) root.setAttribute("hidden", ""); }, 480);
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (g && g.holdTimer) clearTimeout(g.holdTimer);
        g = null; pinch = null; pts = {}; order = []; tx = 1; ty = 1; toX = 0; toY = 0; tRot = 0;
        charging = false; charge = 0; updateChargeUI();
        jumpY = 0; vJump = 0; jumping = false; dents = [];
        hideBubble();
      }
    }

    window.addEventListener("resize", function () {
      if (active) { resize(); if (freePos) { freePos = clampFreePos(freePos.x, freePos.y); applyFreePos(); } }
    });

    function resetToy() {
      resetPos();
      clearFollowTimer();
      crownOn = true; crownFly = 1;
      if (hint) { hint.textContent = hintDefault; hint.style.opacity = ""; }
      charging = false; charge = 0; updateChargeUI();
      jumping = false; jumpY = 0; vJump = 0; tx = 1; ty = 1;
    }
    function localToScreen(x, y, z) {
      if (!webgl) return null;
      scene.updateMatrixWorld(true);
      var v = new THREE.Vector3(x, y, z);
      root3.localToWorld(v);
      v.project(camera);
      var r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) * 0.5 * r.width, y: r.top + (1 - v.y) * 0.5 * r.height };
    }
    function crownScreenPoint() {
      if (!webgl || !crownHitBox) return null;
      scene.updateMatrixWorld(true);
      var v = new THREE.Vector3();
      crownHitBox.getWorldPosition(v);
      v.project(camera);
      var r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) * 0.5 * r.width, y: r.top + (1 - v.y) * 0.5 * r.height };
    }

    return {
      setActive: setActive,
      resetPos: resetPos,
      resetToy: resetToy,
      debugState: function () {
        return { crownOn: crownOn, crownScreen: crownScreenPoint(), headScreen: localToScreen(0, 0.52, 0.45), bellyScreen: localToScreen(0, -0.45, 0.45), bodyScreen: localToScreen(0, 0, 0.6), charging: charging, charge: charge, freePos: freePos, mood: mood, tickling: performance.now() < tickleUntil, jumping: jumping || jumpY > 0.02 };
      },
      frame: function () {}, isActive: function () { return active; }
    };
  }

  window.BugPlush = { create: create };
})();
