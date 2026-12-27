/* ==========================================================
   软体 3D 小熊虫（plush.js）· 纯代码 Three.js 建模 + 软体弹簧物理
   - 出场时机：粒子舞台出现「500 / 天快乐」字样（final 阶段）时登场
   - 形象还原官方：奶油杏黄圆方身体 + 左下焦糖肚皮色块、圆耳 + 焦糖内耳、
     橙色三尖小王冠、豆豆眼 / 弯月笑眼 / >< 紧闭眼、圆鼻头、露齿大笑白牙嘴 / 小圆 O 嘴、
     粉橙腮红、下巴焦糖小弧线、两侧各 3 只小肉手、深棕反壳粗描边
   - 互动：
     · 点一下 / 戳一下：触点表面真实凹陷并 Q 弹回起，切换表情说话
     · 单指按住拖动 / 摇晃：像拎着玩偶一样跟随并拉长，来回摸会眯眼笑冒爱心
     · 双指在玩偶上捏合或张开：把身体捏扁鼓高、或拉宽压扁，松手果冻回弹
   - 完全不依赖外部图片或模型文件；WebGL 不可用时自动降级为可捏可拖的 DOM 玩偶
   ========================================================== */
(function () {
  "use strict";

  var INK = 0x26160e;
  var CREAM = new THREE.Color(0xfcd48e);
  var BELLY = new THREE.Color(0xe4a272);

  var PET_TAP = [
    "呜哇！戳到我痒痒肉啦～",
    "我可是你们俩一起养的小宠物，要轻一点戳哦！",
    "嘿嘿，谁戳我？是爸爸还是妈妈呀～",
    "戳我一下，我就替蛋糕再祝一次 500 天快乐！",
    "我到底是熊还是虫呀？不管啦，反正你们俩都爱我～",
    "摸肚子可以，摸完要给我加一条小鱼干！"
  ];
  var PET_SQUISH = [
    "呜哇——把我捏扁啦！我变成小熊虫饼干了！",
    "轻一点捏轻一点捏，我身体里的奶油要晃出来啦～",
    "捏我可以！捏扁了也是你们俩的小熊虫～",
    "哎呀脸都挤变形了，快松手让我喘口气！",
    "双指捏住两边再捏紧一点试试，我会变得更扁！"
  ];
  var PET_PET = [
    "嘿嘿……摸头好舒服，再摸一下下～",
    "你们俩一起养的小宠物，今天也很乖吧！",
    "摸摸头，500 天的好运都摸摸头给你～",
    "喵呜？不对，我是小熊虫不是小猫！再摸一下～",
    "爸爸摸完妈妈摸，我今天要幸福晕了～"
  ];
  var PET_BOUNCE = [
    "弹回来啦！你看我 Q 不 Q 弹！",
    "呼——差点被捏成一张饼，我又鼓回来咯！",
    "再来一次再来一次，这个好好玩！",
    "我是打不死的小熊虫，软软弹弹！"
  ];
  var PET_PULL = [
    "拎我去哪儿呀？我还要看 500 天的照片呢！",
    "慢点拖慢点拖，我的小短腿跟不上啦～",
    "被你们拎起来咯——放我下来嘛，我要待在字旁边！"
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }

  function outlineMat(thick) {
    return new THREE.ShaderMaterial({
      uniforms: { uThick: { value: thick }, uColor: { value: new THREE.Color(INK) } },
      vertexShader: "uniform float uThick; void main(){ vec3 p = position + normalize(normal) * uThick; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
      fragmentShader: "uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }",
      side: THREE.BackSide
    });
  }

  /* 身体基准形状：超椭球柔方感 + 焦糖肚皮顶点色 */
  function buildBodyGeometry() {
    var geo = new THREE.SphereGeometry(1, 52, 38);
    var pos = geo.attributes.position;
    var base = new Float32Array(pos.array.length);
    var colors = new Float32Array(pos.array.length);
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);
      var x = Math.sign(ux) * Math.pow(Math.abs(ux), 0.8);
      var y = Math.sign(uy) * Math.pow(Math.abs(uy), 0.8);
      var z = uz * 0.68;
      base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
      pos.setXYZ(i, x, y, z);
      /* 官方肚皮焦糖色块：偏左下的一大片，边缘柔和过渡 */
      var bellyMask = clamp(((-y + 0.12 - x * 0.32) - 0.18) / 0.42, 0, 1);
      c.copy(CREAM).lerp(BELLY, bellyMask * 0.95);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.userData.base = base;
    return geo;
  }

  /* 已知局部 (x,y) 求身体前表面 z（用于精准摆放五官） */
  function frontZ(x, y) {
    var ux = Math.sign(x) * Math.pow(Math.abs(x), 1 / 0.8);
    var uy = Math.sign(y) * Math.pow(Math.abs(y), 1 / 0.8);
    return 0.68 * Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
  }

  function makeCrownGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.22, 0);
    s.lineTo(-0.245, 0.19);
    s.lineTo(-0.115, 0.095);
    s.lineTo(0, 0.24);
    s.lineTo(0.115, 0.095);
    s.lineTo(0.245, 0.19);
    s.lineTo(0.22, 0);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 2, curveSegments: 4 });
  }

  function makeMouthOpenGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.165, 0.055);
    s.quadraticCurveTo(0, 0.085, 0.165, 0.055);
    s.bezierCurveTo(0.175, -0.09, 0.08, -0.125, 0, -0.125);
    s.bezierCurveTo(-0.08, -0.125, -0.175, -0.09, -0.165, 0.055);
    return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 18 });
  }

  function arcTube(pts, r) {
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); })), 16, r, 8, false);
  }

  function makeHeartTexture() {
    var cv = document.createElement("canvas"); cv.width = 64; cv.height = 64;
    var g = cv.getContext("2d");
    g.fillStyle = "#F26B4E";
    g.strokeStyle = "#FFF6E0"; g.lineWidth = 4;
    g.beginPath();
    g.moveTo(32, 54);
    g.bezierCurveTo(6, 36, 4, 16, 18, 12);
    g.bezierCurveTo(26, 10, 31, 15, 32, 19);
    g.bezierCurveTo(33, 15, 38, 10, 46, 12);
    g.bezierCurveTo(60, 16, 58, 36, 32, 54);
    g.closePath(); g.fill(); g.stroke();
    return new THREE.CanvasTexture(cv);
  }

  /* 创建软体玩偶实例。opts: { root, canvas, bubble, hint, onStateChange } */
  function create(opts) {
    var root = opts.root, canvas = opts.canvas, bubble = opts.bubble;
    var THREE_OK = typeof THREE !== "undefined";
    var renderer = null, scene, camera;
    var webgl = false;

    if (THREE_OK) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        webgl = true;
      } catch (e) { renderer = null; webgl = false; }
    }

    var active = false, raf = 0, lastT = 0, clock = 0, hideTimer = 0;
    var bubbleTimer = 0, lineCooldown = 0;

    /* ---------- DOM 气泡 ---------- */
    function say(text, hold) {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.add("show");
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(function () { bubble.classList.remove("show"); bubbleTimer = 0; }, hold || 3000);
    }
    function hideBubble() {
      if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; }
      if (bubble) bubble.classList.remove("show");
    }
    function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

    /* ---------- 软体弹簧状态（3D 与 DOM 兜底共用） ---------- */
    var sx = 1, sy = 1, sz = 1, vx = 0, vy = 0;          // 体积守恒形变
    var tx = 1, ty = 1;                                    // 目标形变
    var offX = 0, offY = 0, voX = 0, voY = 0;              // 拖拽位移弹簧
    var toX = 0, toY = 0;
    var rotZ = 0, vRot = 0, tRot = 0;                      // 倾斜弹簧
    var pinchWobble = 0;                                   // 额外果冻抖动能量
    var dents = [];                                        // 触点凹陷 [{x,y,z, amp, v, target}]
    var mood = "normal", moodUntil = 0;                    // normal | happy | squish
    var lastTapAt = 0, lastPetBurst = 0, lastLineAt = 0;
    var heartIdx = 0, hearts = [];

    function setMood(m, dur) { mood = m; moodUntil = performance.now() + (dur || 2400); }

    function pickLine(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

    function addDent(bx, by, bz, kickVel, targetAmp, radius) {
      /* 复用半径相近的已有凹陷，最多保留 7 个 */
      for (var i = 0; i < dents.length; i++) {
        var d = dents[i];
        if (hypot(d.x - bx, d.y - by) < 0.24) {
          d.v += kickVel; d.target = targetAmp || 0; d.r = radius || 0.38; d.ttl = 0.45;
          return d;
        }
      }
      var nd = { x: bx, y: by, z: bz, amp: 0, v: kickVel || 0, target: targetAmp || 0, r: radius || 0.38, ttl: 0.45 };
      dents.push(nd);
      if (dents.length > 7) dents.shift();
      return nd;
    }

    /* ================= WebGL 3D 场景构建 ================= */
    var root3, bodyGroup, detailGroup, bodyGeo;
    var eyeGroups = {}, mouthGroups = {}, crownPivot, limbPivots = [], earPivots = [], cheekMeshes = [];
    var hitProxy;
    var raycaster = (THREE_OK) ? new THREE.Raycaster() : null;

    if (webgl) {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
      camera.position.set(0, 0.06, 6.6);
      camera.lookAt(0, 0.06, 0);
      scene.add(new THREE.AmbientLight(0xfff0d8, 0.95));
      var dl = new THREE.DirectionalLight(0xfff8ea, 0.5); dl.position.set(-3, 5, 6); scene.add(dl);
      var rim = new THREE.DirectionalLight(0xffb26b, 0.22); rim.position.set(3, -2, 2); scene.add(rim);

      var matCream = new THREE.MeshLambertMaterial({ color: 0xfcd48e, emissive: 0x2b1a08, emissiveIntensity: 0.2 });
      var matBellyTan = new THREE.MeshLambertMaterial({ color: 0xe4a272, emissive: 0x2b1a08, emissiveIntensity: 0.15 });
      var matInk = new THREE.MeshBasicMaterial({ color: INK });
      var matCheek = new THREE.MeshBasicMaterial({ color: 0xf28d7b, transparent: true, opacity: 0.92 });
      var matWhite = new THREE.MeshLambertMaterial({ color: 0xfffdf6, emissive: 0x40382c, emissiveIntensity: 0.35 });
      var matOrange = new THREE.MeshLambertMaterial({ color: 0xf7a928, emissive: 0x3a2004, emissiveIntensity: 0.18 });

      function addOutlined(geo, mat, parent, thick) {
        var g = new THREE.Group();
        var m = new THREE.Mesh(geo, mat);
        var ol = new THREE.Mesh(geo, outlineMat(thick == null ? 0.032 : thick));
        g.add(m); g.add(ol); g.userData.main = m;
        parent.add(g);
        return g;
      }

      root3 = new THREE.Group();
      scene.add(root3);

      /* 身体 + 反壳描边（共享同一份每帧形变的 geometry） */
      bodyGroup = new THREE.Group();
      root3.add(bodyGroup);
      bodyGeo = buildBodyGeometry();
      bodyGroup.add(new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2b1a08, emissiveIntensity: 0.18 })));
      bodyGroup.add(new THREE.Mesh(bodyGeo, outlineMat(0.048)));

      /* 五官组：跟随身体 (sx, sy, sz) 同步缩放位移，贴紧表面 */
      detailGroup = new THREE.Group();
      root3.add(detailGroup);

      // 耳朵（圆耳 + 焦糖内耳）
      [-1, 1].forEach(function (side) {
        var pivot = new THREE.Group();
        pivot.position.set(side * 0.63, 0.8, 0.2);
        var ear = addOutlined(new THREE.SphereGeometry(0.255, 26, 20), matCream, pivot, 0.03);
        ear.scale.set(1, 1, 0.62);
        var inner = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), matBellyTan);
        inner.position.set(0, -0.01, 0.14); inner.scale.set(1, 1, 0.5);
        pivot.add(inner);
        detailGroup.add(pivot);
        earPivots.push(pivot);
      });

      // 皇冠（两耳之间的三尖橙色小皇冠）
      crownPivot = new THREE.Group();
      crownPivot.position.set(0, 1.0, 0.2);
      var crown = addOutlined(makeCrownGeo(), matOrange, crownPivot, 0.025);
      crown.position.z = -0.03;
      detailGroup.add(crownPivot);

      // 豆豆眼
      var egN = new THREE.Group();
      [-0.28, 0.28].forEach(function (x) {
        var e = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), matInk);
        e.position.set(x, 0.2, frontZ(x, 0.2) - 0.012); e.scale.set(1, 1.08, 0.55);
        egN.add(e);
      });
      detailGroup.add(egN); eyeGroups.normal = egN;

      // 弯月笑眼 ⌒ ⌒
      var egH = new THREE.Group();
      [-0.28, 0.28].forEach(function (x) {
        var z = frontZ(x, 0.2) + 0.012;
        var arc = new THREE.Mesh(arcTube([[x - 0.072, 0.175, z], [x, 0.235, z + 0.012], [x + 0.072, 0.175, z]] , 0.017), matInk);
        egH.add(arc);
      });
      detailGroup.add(egH); eyeGroups.happy = egH;

      // 紧闭眼 > <
      var egS = new THREE.Group();
      [[-1, -0.28], [1, 0.28]].forEach(function (pair) {
        var s = pair[0], x = pair[1], z = frontZ(x, 0.2) + 0.014;
        var seg = new THREE.Mesh(arcTube([[x + s * 0.06, 0.255, z], [x - s * 0.055, 0.2, z + 0.008], [x + s * 0.06, 0.145, z]], 0.017), matInk);
        egS.add(seg);
      });
      detailGroup.add(egS); eyeGroups.squish = egS;

      // 圆鼻头
      var nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 14), matInk);
      nose.position.set(0, 0.085, frontZ(0, 0.085) - 0.004); nose.scale.set(1.15, 0.88, 0.6);
      detailGroup.add(nose);

      // 大笑白牙嘴（黑底衬边 + 白色嘴面）
      var mgO = new THREE.Group();
      var mouthGeo = makeMouthOpenGeo();
      var mBlack = new THREE.Mesh(mouthGeo, matInk); mBlack.scale.set(1.14, 1.18, 1);
      var mWhite = new THREE.Mesh(mouthGeo, matWhite); mWhite.position.z = 0.022;
      var mBaseZ = frontZ(0, -0.12) - 0.015;
      mgO.position.set(0, -0.11, mBaseZ);
      mWhite.position.z = 0.018;
      mgO.add(mBlack); mgO.add(mWhite);
      detailGroup.add(mgO); mouthGroups.normal = mgO;
      mouthGroups.happy = mgO;

      // 小圆 O 嘴（惊讶/被捏扁）
      var mgS = new THREE.Group();
      var oz = frontZ(0, -0.1) + 0.012;
      var oMouth = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.017, 12, 24), matInk);
      oMouth.position.set(0, -0.095, oz);
      mgS.add(oMouth);
      detailGroup.add(mgS); mouthGroups.squish = mgS;

      // 粉橙腮红两团
      [-1, 1].forEach(function (side) {
        var bx = side * 0.49, by = -0.04, bz = frontZ(bx, by) + 0.01;
        var ch = new THREE.Mesh(new THREE.CircleGeometry(0.128, 28), matCheek);
        ch.position.set(bx, by, bz);
        ch.rotation.y = side * 0.38;
        ch.rotation.x = -0.08;
        detailGroup.add(ch); cheekMeshes.push(ch);
      });

      // 下巴焦糖小弧线（官方嘴下那条小弧）
      var chinZ = frontZ(0, -0.3) + 0.008;
      var chin = new THREE.Mesh(arcTube([[-0.11, -0.285, chinZ - 0.01], [0, -0.305, chinZ], [0.11, -0.285, chinZ - 0.01]], 0.013), matBellyTan);
      detailGroup.add(chin);

      // 两侧各 3 只小肉手（共 6 只），位置与摆动由物理驱动
      var limbGeo = new THREE.SphereGeometry(0.15, 22, 16);
      [-1, 1].forEach(function (side) {
        [0.38, -0.03, -0.48].forEach(function (yy, k) {
          var pivot = new THREE.Group();
          var nub = addOutlined(limbGeo, k === 0 ? matCream : matCream, pivot, 0.03);
          nub.scale.set(1.08, 1.02, 0.85);
          nub.position.x = side * 0.08;
          detailGroup.add(pivot);
          limbPivots.push({ g: pivot, side: side, by: yy, k: k, ang: 0, v: 0 });
        });
      });

      // 宽容触摸命中球（不可见，包含耳朵与小手范围）
      hitProxy = new THREE.Mesh(new THREE.SphereGeometry(1.32, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
      scene.add(hitProxy);

      // 头顶爱心 Sprite 池
      var hTex = makeHeartTexture();
      for (var hi = 0; hi < 12; hi++) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hTex, transparent: true, opacity: 0, depthTest: false }));
        sp.visible = false; sp.scale.set(0.28, 0.28, 1);
        scene.add(sp);
        hearts.push({ sp: sp, life: 0, max: 1.3, vx: 0, vy: 0, x: 0, y: 0, z: 1.2 });
      }
    } else {
      /* 无 WebGL 降级：保留官方图卡片，但赋予拖拽拉伸与捏扁软体 transform */
      root.classList.add("is-dom-fallback");
      canvas.style.display = "none";
    }

    /* ---------- 尺寸自适应 ---------- */
    function resize() {
      var w = root.clientWidth || 220, h = root.clientHeight || 210;
      if (!webgl) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    /* ---------- 粒子爱心 ---------- */
    function burstHearts(n) {
      for (var i = 0; i < n; i++) {
        var h = hearts[(heartIdx++) % Math.max(1, hearts.length)];
        if (!h) break;
        h.life = h.max = 1.1 + Math.random() * 0.5;
        h.x = (Math.random() - 0.5) * 1.1; h.y = 1.05 + Math.random() * 0.25; h.z = 1.15;
        h.vx = (Math.random() - 0.5) * 0.7; h.vy = 1.1 + Math.random() * 0.6;
        h.sp.visible = true;
      }
    }

    /* ---------- 射线拾取：把屏幕点映射到身体局部坐标 ---------- */
    function hitLocal(clientX, clientY) {
      if (!webgl) return { x: 0, y: 0, z: 0.6, hit: true };
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return { x: 0, y: 0, z: 0.6, hit: false };
      var ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      var hits = raycaster.intersectObject(hitProxy, false);
      if (hits.length) {
        var p = hits[0].point.clone();
        // 近似转到 bodyGroup 局部：扣除位移与旋转、除以当前 sx/sy
        root3.updateMatrixWorld(true);
        var lp = root3.worldToLocal(p);
        return { x: clamp(lp.x / sx, -0.9, 0.9), y: clamp(lp.y / sy, -0.9, 0.9), z: 0.6, hit: true };
      }
      return { x: 0, y: 0, z: 0.6, hit: false };
    }
    function screenDeltaToWorld(dxPx, dyPx) {
      var h = root.clientHeight || 220;
      var worldH = 2 * 6.6 * Math.tan(16 * Math.PI / 180);   // ≈3.78
      return { x: dxPx / h * worldH * 1.35, y: -dyPx / h * worldH * 1.35 };
    }

    /* ---------- 指针交互（只作用于本 canvas，不冒泡给文字缩放手势） ---------- */
    var pts = {}, order = [];
    var g = null;            // 单指手势状态
    var pinch = null;        // 双指捏合状态

    function reanchor() {
      if (order.length === 1) {
        var id = order[0], p = pts[id];
        g = { id: id, sx: p.x, sy: p.y, lx: p.x, ly: p.y, path: 0, rev: 0, dirX: 0, moved: false, t: performance.now(), dent: null, maxD: 0 };
      } else if (order.length >= 2) {
        var a = pts[order[0]], b = pts[order[1]];
        pinch = { d0: Math.max(28, hypot(a.x - b.x, a.y - b.y)), sx0: sx, mx0: (a.x + b.x) / 2, my0: (a.y + b.y) / 2, ox0: toX, oy0: toY, saidAt: 0 };
        g = null;
      } else {
        pinch = null;
      }
    }

    function onDown(e) {
      if (!active) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (order.indexOf(e.pointerId) < 0) order.push(e.pointerId);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}

      if (order.length === 1) {
        var h = hitLocal(e.clientX, e.clientY);
        g = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, path: 0, rev: 0, dirX: 0, moved: false, t: performance.now(), dent: h.hit ? addDent(h.x, h.y, h.z, 0, -0.11, 0.36) : null, maxD: 0 };
      } else {
        if (g && g.dent) g.dent.target = 0;
        reanchor();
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
        /* 两指靠拢 → 横向捏扁纵向鼓高；两指外拉 → 拉宽压扁 */
        var nsx = clamp(pinch.sx0 * Math.pow(ratio, 0.85), 0.53, 1.44);
        tx = nsx; ty = clamp(1 / Math.pow(nsx, 0.34), 0.68, 1.25);
        var mdx = ((a.x + b.x) / 2 - pinch.mx0), mdy = ((a.y + b.y) / 2 - pinch.my0);
        var wd = screenDeltaToWorld(mdx, mdy);
        toX = clamp(pinch.ox0 + wd.x * 0.4, -0.9, 0.9);
        toY = clamp(pinch.oy0 + wd.y * 0.4, -0.8, 0.8);
        if (nsx < 0.87 || nsx > 1.22) {
          setMood("squish", 700);
          var now = performance.now();
          if (now - pinch.saidAt > 2300) {
            pinch.saidAt = now; lastLineAt = now;
            say(pickLine(PET_SQUISH), 2800);
            vibrate(10);
          }
        } else {
          setMood("happy", 500);
        }
        return;
      }

      if (g && g.id === e.pointerId) {
        var dx = e.clientX - g.lx, dy = e.clientY - g.ly;
        g.lx = e.clientX; g.ly = e.clientY;
        var step = hypot(dx, dy);
        g.path += step;
        g.maxD = Math.max(g.maxD, hypot(e.clientX - g.sx, e.clientY - g.sy));
        if (Math.abs(dx) > 3) {
          var sgn = dx > 0 ? 1 : -1;
          if (g.dirX && sgn !== g.dirX) g.rev++;
          g.dirX = sgn;
        }
        if (g.maxD > 10) g.moved = true;

        /* 身体随手指柔和跟随（限制最大拉距） */
        var pull = screenDeltaToWorld(e.clientX - g.sx, e.clientY - g.sy);
        var len = hypot(pull.x, pull.y), maxPull = 1.05;
        if (len > maxPull) { pull.x *= maxPull / len; pull.y *= maxPull / len; }
        toX = pull.x; toY = pull.y;
        tRot = clamp(pull.x * -0.28, -0.32, 0.32);

        /* 来回抚摸判定：路径长、有往返、位移不算太离谱 → 开心眯眼冒爱心 */
        var now = performance.now();
        if (g.path > 55 && (g.rev >= 1 || g.path > 170)) {
          setMood("happy", 1500);
          if (g.dent) { g.dent.target = -0.05; }
          if (now - lastPetBurst > 900) {
            lastPetBurst = now;
            burstHearts(3);
            vx += (dx > 0 ? 1 : -1) * 0.9;
            vibrate(8);
            if (now - lastLineAt > 2800) {
              lastLineAt = now;
              say(pickLine(PET_PET), 2900);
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
        /* 松手果冻回弹：弹簧自然过冲 + 一记向上冲量 */
        tx = 1; ty = 1; tRot = 0;
        vy += (sy - 1) * 9; vx += (sx - 1) * 9;
        toX *= 0.3; toY *= 0.3;
        if (order.length === 0) {
          pinch = null;
          burstHearts(4);
          setMood("happy", 2200);
          say(pickLine(PET_BOUNCE), 2600);
          vibrate([12, 30, 18]);
        } else {
          reanchor();
        }
        return;
      }

      if (g && g.id === e.pointerId) {
        var dur = performance.now() - g.t;
        if (g.dent) g.dent.target = 0;
        tRot = 0;
        if (!g.moved && dur < 460) {
          /* 轻点：戳一下，局部凹陷冲击 + 回弹 */
          var h = hitLocal(e.clientX, e.clientY);
          addDent(h.x, h.y, h.z, -3.4, 0, 0.36);
          vy += 1.9; vx -= 1.2;
          var now = Date.now();
          var nextMood = (now - lastTapAt < 900) ? "happy" : (mood === "happy" ? "squish" : "happy");
          lastTapAt = now;
          setMood(nextMood, 2300);
          if (nextMood === "happy" || Math.random() < 0.4) burstHearts(2);
          say(pickLine(PET_TAP), 2800);
          vibrate(14);
        } else {
          /* 拖拽/拉拽松手：弹回原位；原地长按松手也给果冻回弹，杜绝「死点」 */
          if (!g.moved) {
            var h2 = hitLocal(e.clientX, e.clientY);
            addDent(h2.x, h2.y, h2.z, -2.6, 0, 0.38);
            vy += 1.8; vx -= 0.9;
            burstHearts(2);
            setMood("happy", 2000);
            say(pickLine(PET_BOUNCE), 2400);
            vibrate(12);
          }
          toX = 0; toY = 0;
          voY -= 0.6;
          setMood("happy", 1700);
          if (g.maxD > 36 && performance.now() - lastLineAt > 2600) {
            lastLineAt = performance.now();
            say(pickLine(PET_PULL), 2500);
          }
          burstHearts(1);
        }
        g = null;
      }
      if (order.length === 0) {
        pinch = null; toX = 0; toY = 0; tRot = 0; tx = 1; ty = 1;
      } else {
        reanchor();
      }
    }

    if (webgl) {
      canvas.addEventListener("pointerdown", onDown, { passive: false });
      canvas.addEventListener("pointermove", onMove, { passive: false });
      canvas.addEventListener("pointerup", onUp, { passive: false });
      canvas.addEventListener("pointercancel", onUp, { passive: false });
      canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      /* 键盘无障碍：聚焦后按 Enter 也能摸它 */
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "软乎乎的小熊虫，可以摸、可以捏、拖动玩");
      canvas.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault(); e.stopPropagation();
          setMood("happy", 2000); burstHearts(3); vy += 1.8; say(pickLine(PET_TAP), 2600);
        }
      });
    } else {
      /* DOM 兜底也支持单指拖捏与双指捏扁 */
      root.addEventListener("pointerdown", onDown, { passive: false });
      root.addEventListener("pointermove", onMove, { passive: false });
      root.addEventListener("pointerup", onUp, { passive: false });
      root.addEventListener("pointercancel", onUp, { passive: false });
    }

    /* ---------- 每帧物理积分与渲染 ---------- */
    function stepPhysics(dt) {
      /* 阻尼弹簧：Q 弹果冻手感 */
      function spring(cur, vel, target, k, c) {
        var a = (target - cur) * k - vel * c;
        vel += a * dt;
        cur += vel * dt;
        return [cur, vel];
      }
      if (!g && !pinch) { tx = 1; ty = 1; }
      var r1 = spring(sx, vx, tx, 165, 9.5); sx = r1[0]; vx = r1[1];
      var r2 = spring(sy, vy, ty, 165, 9.5); sy = r2[0]; vy = r2[1];
      sx = clamp(sx, 0.5, 1.45); sy = clamp(sy, 0.6, 1.26);
      sz = clamp(1 / Math.sqrt(sx * sy), 0.7, 1.35);

      var r3 = spring(offX, voX, toX, 120, 10); offX = r3[0]; voX = r3[1];
      var r4 = spring(offY, voY, toY, 120, 10); offY = r4[0]; voY = r4[1];
      var r5 = spring(rotZ, vRot, tRot, 140, 9); rotZ = r5[0]; vRot = r5[1];

      for (var i = dents.length - 1; i >= 0; i--) {
        var d = dents[i];
        if (d.target === 0) {
          var ra = spring(d.amp, d.v, 0, 230, 8);
          d.amp = ra[0]; d.v = ra[1];
          if (Math.abs(d.amp) < 0.003 && Math.abs(d.v) < 0.01) dents.splice(i, 1);
        } else {
          d.amp += (d.target - d.amp) * Math.min(1, dt * 14);
          d.v = 0;
        }
      }
      /* 开心戳痒时轻微弹动 */
      pinchWobble = Math.max(0, pinchWobble - dt * 2);

      if (performance.now() > moodUntil && mood !== "normal") mood = "normal";
    }

    function render3D(dt) {
      clock += dt;
      stepPhysics(dt);

      var t = clock;
      var breath = Math.sin(t * 2.5) * 0.016;
      var jiggle = Math.sin(t * 22) * Math.min(0.06, Math.abs(vy) * 0.025 + pinchWobble);
      var esx = sx * (1 + breath + jiggle);
      var esy = sy * (1 - breath * 0.8 - jiggle);

      root3.position.set(offX, offY - 0.16, 0);
      root3.rotation.z = rotZ;
      detailGroup.scale.set(esx, esy, sz);

      /* 身体顶点形变：基准超椭球 × 体积守恒缩放 + 果冻模态波 + 触点凹陷 */
      var posAttr = bodyGeo.attributes.position, arr = posAttr.array, base = bodyGeo.userData.base;
      var nD = dents.length;
      var wobAmp = Math.min(0.09, Math.abs(vx) * 0.03 + Math.abs(vy) * 0.03);
      for (var i = 0; i < posAttr.count; i++) {
        var bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        var x = bx * esx, y = by * esy, z = bz * sz;
        /* 麻薯鼓腹效应：纵向拉高或横向挤扁时，中段向外鼓起呈圆润弧线而不是直筒 */
        var bulge = Math.max(0, esy - 1) * 0.9 + Math.max(0, 1 - esx) * 0.55;
        var mid = Math.cos(clamp(by, -1, 1) * 1.15);   // by≈0 中段最大，两端收拢
        x *= (1 + bulge * mid * 0.52);   // z 厚度只随 sz 变，保证五官层贴合皮肤不被埋住
        if (wobAmp > 0.004) {
          x += Math.sin(by * 3.2 + t * 18) * wobAmp * 0.35;
          y += Math.cos(bx * 3.0 + t * 16) * wobAmp * 0.3;
        }
        for (var j = 0; j < nD; j++) {
          var dd = dents[j];
          var ddx = bx - dd.x, ddy = by - dd.y, ddz = bz - dd.z;
          var d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          var inf = Math.exp(-d2 / (dd.r * dd.r));
          var push = dd.amp * inf;
          /* 沿近似表面法向向体内推：正面点主要往 -z 凹，侧面点往水平法向凹 */
          var nLen = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
          x += (bx / nLen) * push * 0.45;
          y += (by / nLen) * push * 0.45;
          z += (bz / nLen) * push * 1.15;
        }
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
      }
      posAttr.needsUpdate = true;
      bodyGeo.computeVertexNormals();
      hitProxy.position.copy(root3.position);
      hitProxy.scale.set(Math.max(0.7, esx), Math.max(0.7, esy), 1);

      /* 表情切换 */
      var m = mood;
      eyeGroups.normal.visible = m === "normal";
      eyeGroups.happy.visible = m === "happy";
      eyeGroups.squish.visible = m === "squish";
      mouthGroups.normal.visible = (m === "normal" || m === "happy");
      mouthGroups.squish.visible = m === "squish";
      /* 开心时笑嘴张大一点、腮红更红 */
      var mScale = m === "happy" ? 1.14 : 1;
      mouthGroups.normal.scale.set(mScale, mScale, 1);
      cheekMeshes.forEach(function (c) {
        var cs = m === "happy" ? 1.2 : 1;
        c.scale.set(cs, cs, 1);
      });

      /* 皇冠与耳朵的惯性二级晃动 */
      earPivots.forEach(function (ep) { ep.scale.set(Math.pow(esx, -0.32), Math.pow(esy, -0.32), 1); });
      crownPivot.scale.set(Math.pow(esx, -0.42), Math.pow(esy, -0.42), 1);
      crownPivot.rotation.z = clamp(-voX * 0.22 - vRot * 0.4, -0.5, 0.5) + Math.sin(t * 3.1) * 0.045;
      crownPivot.position.y = 1.0 + Math.abs(Math.sin(t * 3)) * 0.015;
      earPivots[0].rotation.z = -0.1 - rotZ * 0.5 - voX * 0.1;
      earPivots[1].rotation.z = 0.1 - rotZ * 0.5 - voX * 0.1;

      /* 六只小肉手：平时轻微摆动，开心时快乐挥舞，被捏时往回收 */
      limbPivots.forEach(function (lp, idx) {
        var wave = Math.sin(t * (m === "happy" ? 11 : 2.6) + idx * 1.1) * (m === "happy" ? 0.42 : 0.12);
        var sideSpread = m === "squish" ? -0.38 : (m === "happy" ? 0.28 : 0.1);
        lp.g.position.set(lp.side * (0.92 * esx), lp.by * esy, 0.16);
        lp.g.rotation.z = lp.side * (-sideSpread) + wave * lp.side + rotZ * 0.6;
        var cs = 1 / Math.sqrt(Math.max(0.55, esx));
        lp.g.scale.set(cs, 1 / Math.sqrt(Math.max(0.55, esy)), 1);
      });

      /* 爱心上浮消散 */
      hearts.forEach(function (h) {
        if (h.life <= 0) { h.sp.visible = false; return; }
        h.life -= dt;
        h.x += h.vx * dt; h.y += h.vy * dt;
        h.vy *= 0.985;
        var k = Math.max(0, h.life / h.max);
        h.sp.position.set(h.x + root3.position.x * 0.6, h.y + root3.position.y * 0.6, h.z);
        var sc = 0.22 + (1 - k) * 0.12;
        h.sp.scale.set(sc, sc, 1);
        h.sp.material.opacity = Math.min(1, k * 1.8);
      });

      renderer.render(scene, camera);
    }

    function frameLoop(ts) {
      if (!active) { raf = 0; return; }
      raf = requestAnimationFrame(frameLoop);
      var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
      lastT = ts;
      if (webgl) render3D(dt);
      else {
        stepPhysics(dt);
        var card = root.querySelector(".px-bug-inner") || root;
        card.style.transform = "translate(" + (offX * 46).toFixed(1) + "px," + (-offY * 46).toFixed(1) + "px) rotate(" + (rotZ * 35).toFixed(1) + "deg) scale(" + sx.toFixed(3) + "," + sy.toFixed(3) + ")";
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
        if (webgl) { lastT = 0; if (!raf) raf = requestAnimationFrame(frameLoop); }
        else if (!root.querySelector(".px-plush-dom-card")) {
          /* 把原 .px-bug 移入或克隆一张软体卡放进容器（用克隆，不动原节点） */
          var srcCard = document.getElementById("pxBug");
          var wrap = document.createElement("div");
          wrap.className = "px-plush-dom-card";
          if (srcCard && srcCard.querySelector(".px-bug-inner")) wrap.appendChild(srcCard.querySelector(".px-bug-inner").cloneNode(true));
          root.appendChild(wrap);
        }
        say("500 天快乐！我现在软乎乎的——摸摸我、捏捏我试试～", 3800);
        setMood("happy", 2600);
        burstHearts(4);
      } else {
        root.classList.remove("is-on");
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () { if (!active) root.setAttribute("hidden", ""); }, 480);
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        g = null; pinch = null; pts = {}; order = []; tx = 1; ty = 1; toX = 0; toY = 0; tRot = 0;
        dents = [];
        var domCard = root.querySelector('.px-bug-inner'); if (domCard) domCard.style.transform = '';
        hideBubble();
      }
    }

    window.addEventListener("resize", function () { if (active) resize(); });

    return { setActive: setActive, frame: function () {}, isActive: function () { return active; } };
  }

  window.BugPlush = { create: create };
})();
