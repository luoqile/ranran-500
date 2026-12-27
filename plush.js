/* ==========================================================
   软体 3D 小熊虫 v3（场景内嵌版，plush.js）
   - 不再自建 WebGLRenderer / 第二块 canvas / 第二个 rAF：
     直接挂进蛋糕舞台同一个 Three.js scene，由 cake.js 主循环 update(dt) 统一驱动、一次渲染
     —— 消除手机双 WebGL 上下文并发导致的显存爆掉「闪退」
   - 位置用主场景世界坐标记录（拖到哪停在哪），弹簧用半隐式欧拉 + 子步长积分，绝不乱跳
   - 玩法：自由拖动停驻 / 点或拖王冠摘下（露呆毛 + 两段专属小剧场，点悬浮王冠戴回）/
     摸头（歪头眯眼冒爱心）与挠肚子（扭动冒音符）区分 / 短按与长按蓄力弹飞区分 / 无双击逻辑
   ========================================================== */
(function () {
  "use strict";

  var INK = 0x24150d;
  var CREAM = new THREE.Color(0xfad389);
  var BELLY = new THREE.Color(0xe29f6c);

  var LINE_SHORT_FACE = [
    "呜哇！戳到我啦～轻一点戳脸脸！",
    "谁戳我？是冉冉还是爸爸呀～",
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
    "摸头可以，可不许把我按扁哦！"
  ];
  var LINE_BELLY_TAP = [
    "哈哈哈痒死啦！肚皮不能随便挠！",
    "揉肚子可以，揉完要给我加肉肉哦～",
    "我的肚皮软乎乎，500 天的好吃的都藏在这啦！",
    "别挠啦，笑到我肚子上的奶油都在抖！"
  ];
  var LINE_HOLD_RELEASE = [
    "蓄力完成——啵！飞起来啦！",
    "憋了一个大招，送你一颗 500 天爱心！",
    "送你一个超级弹力熊抱！",
    "松手发射！接住满满的快乐！"
  ];
  var LINE_CROWN_OFF = [
    "哇，王冠被摘走啦！今天你当大王！",
    "皇冠借你戴！那根是呆毛不是秃！",
    "王冠只借你一会儿，给我戴回哦！"
  ];
  var LINE_CROWN_OFF_FOLLOW = [
    "摘下王冠就想躺平……给我戴回嘛！",
    "没王冠也是你的小熊虫，给我戴回嘛！"
  ];
  var LINE_CROWN_ON = [
    "嘿嘿，王冠一戴又是最威风的我！",
    "谢谢帮我戴好，帮我瞧瞧正不正！",
    "戴好啦！还是戴我头上最舒服～"
  ];
  var LINE_DRAG_PLACE = [
    "这里风景也不错，我就在这儿陪你！",
    "搬好新家咯，我要赖在这儿看照片～"
  ];
  var LINE_SQUISH = [
    "呜哇——把我捏扁啦！变饼干了！",
    "轻一点捏，里面的奶油要晃出来啦！",
    "捏扁了也是你们俩的小熊虫～"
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
    var geo = new THREE.SphereGeometry(1, 44, 32);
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
      var bellyMask = clamp(((-y - x * 0.28) - 0.24) / 0.34, 0, 1);
      c.copy(CREAM).lerp(BELLY, bellyMask * 0.95);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.userData.base = base;
    geo.userData.baseN = new Float32Array(geo.attributes.normal.array);
    return geo;
  }

  function frontZ(x, y) {
    var ux = Math.sign(x) * Math.pow(Math.abs(x), 1 / 0.82);
    var uy = Math.sign(y) * Math.pow(Math.abs(y), 1 / 0.82);
    return 0.66 * Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
  }

  function makeCrownGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.25, 0); s.lineTo(-0.275, 0.21);
    s.quadraticCurveTo(-0.27, 0.225, -0.25, 0.21);
    s.lineTo(-0.12, 0.105); s.lineTo(-0.02, 0.26);
    s.quadraticCurveTo(0, 0.275, 0.02, 0.26);
    s.lineTo(0.12, 0.105); s.lineTo(0.25, 0.21);
    s.quadraticCurveTo(0.27, 0.225, 0.275, 0.21);
    s.lineTo(0.25, 0); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.02, bevelSegments: 2, curveSegments: 5 });
  }

  function makeMouthOpenGeo() {
    var s = new THREE.Shape();
    s.moveTo(-0.175, 0.06); s.quadraticCurveTo(0, 0.09, 0.175, 0.06);
    s.bezierCurveTo(0.185, -0.1, 0.085, -0.14, 0, -0.14);
    s.bezierCurveTo(-0.085, -0.14, -0.185, -0.1, -0.175, 0.06);
    return new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false, curveSegments: 16 });
  }

  function arcTube(pts, r) {
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); })), 14, r, 7, false);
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
      g.beginPath(); g.moveTo(32, 54);
      g.bezierCurveTo(6, 36, 4, 16, 18, 12);
      g.bezierCurveTo(26, 10, 31, 15, 32, 19);
      g.bezierCurveTo(33, 15, 38, 10, 46, 12);
      g.bezierCurveTo(60, 16, 58, 36, 32, 54);
      g.closePath(); g.fill(); g.stroke();
    }
    return new THREE.CanvasTexture(cv);
  }

  /* opts: { scene, camera, stage, uiRoot, bubble, hint, charge, getCamDist, galleryTip } */
  function create(opts) {
    var scene = opts.scene, camera = opts.camera, stage = opts.stage;
    var uiRoot = opts.uiRoot, bubble = opts.bubble, chargeEl = opts.charge;
    var galleryTip = opts.galleryTip;
    var tipDefault = galleryTip ? galleryTip.textContent : "";

    var active = false;
    var root3 = new THREE.Group();
    scene.add(root3);

    /* 灯光：复用主舞台已有灯光即可，但为玩偶补充一点点暖光保证在字态背景上也通透 */
    var fillLight = new THREE.DirectionalLight(0xfff3da, 0.42);
    fillLight.position.set(-2, 4, 5);
    scene.add(fillLight);

    var matCream = new THREE.MeshLambertMaterial({ color: 0xfad389, emissive: 0x3a240c, emissiveIntensity: 0.28 });
    var matBellyTan = new THREE.MeshLambertMaterial({ color: 0xdc9663, emissive: 0x2b1908, emissiveIntensity: 0.22 });
    var matInk = new THREE.MeshBasicMaterial({ color: INK });
    var matCheek = new THREE.MeshBasicMaterial({ color: 0xf28b77, transparent: true, opacity: 0.94 });
    var matWhite = new THREE.MeshLambertMaterial({ color: 0xfffdf6, emissive: 0x504636, emissiveIntensity: 0.4 });
    var matOrange = new THREE.MeshLambertMaterial({ color: 0xf6a623, emissive: 0x4a2a06, emissiveIntensity: 0.25 });

    function addOutlined(geo, mat, parent, thick) {
      var g = new THREE.Group();
      g.add(new THREE.Mesh(geo, mat));
      g.add(new THREE.Mesh(geo, outlineMat(thick == null ? 0.03 : thick)));
      parent.add(g);
      return g;
    }

    var detailGroup = new THREE.Group();
    root3.add(detailGroup);
    var bodyGeo = buildBodyGeometry();
    root3.add(new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a240c, emissiveIntensity: 0.26 })));
    root3.add(new THREE.Mesh(bodyGeo, outlineMat(0.046)));

    var earPivots = [];
    [-1, 1].forEach(function (side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.63, 0.8, 0.2);
      var ear = addOutlined(new THREE.SphereGeometry(0.26, 24, 18), matCream, pivot, 0.032);
      ear.scale.set(1, 1, 0.62);
      var inner = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), matBellyTan);
      inner.position.set(0, -0.01, 0.14); inner.scale.set(1, 1, 0.5);
      pivot.add(inner);
      detailGroup.add(pivot); earPivots.push(pivot);
    });

    var crownPivot = new THREE.Group();
    var crownMesh = addOutlined(makeCrownGeo(), matOrange, crownPivot, 0.026);
    crownMesh.position.z = -0.04;
    var crownHitBox = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.5, 0.55), new THREE.MeshBasicMaterial({ visible: false }));
    crownHitBox.position.set(0, 0.1, 0);
    crownPivot.add(crownHitBox);
    root3.add(crownPivot);

    var hairCurl = new THREE.Group();
    hairCurl.add(new THREE.Mesh(arcTube([[0, 0, 0], [0.02, 0.11, 0.01], [0.11, 0.17, 0.01], [0.15, 0.1, 0]], 0.022), matInk));
    hairCurl.position.set(-0.04, 0.99, 0.22); hairCurl.visible = false;
    detailGroup.add(hairCurl);

    var eyeGroups = {};
    var egN = new THREE.Group();
    [-0.25, 0.25].forEach(function (x) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 14), matInk);
      e.position.set(x, 0.22, frontZ(x, 0.22) - 0.01); e.scale.set(1, 1.1, 0.55); egN.add(e);
    });
    detailGroup.add(egN); eyeGroups.normal = egN;

    var egH = new THREE.Group();
    [-0.25, 0.25].forEach(function (x) {
      var z = frontZ(x, 0.22) + 0.014;
      egH.add(new THREE.Mesh(arcTube([[x - 0.075, 0.195, z], [x, 0.26, z + 0.012], [x + 0.075, 0.195, z]], 0.018), matInk));
    });
    detailGroup.add(egH); eyeGroups.happy = egH;

    var egS = new THREE.Group();
    [[-1, -0.25], [1, 0.25]].forEach(function (pair) {
      var s = pair[0], x = pair[1], z = frontZ(x, 0.22) + 0.014;
      egS.add(new THREE.Mesh(arcTube([[x + s * 0.06, 0.275, z], [x - s * 0.055, 0.22, z + 0.008], [x + s * 0.06, 0.165, z]], 0.018), matInk));
    });
    detailGroup.add(egS); eyeGroups.squish = egS;

    var nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), matInk);
    nose.position.set(0, 0.09, frontZ(0, 0.09) - 0.004); nose.scale.set(1.15, 0.88, 0.6);
    detailGroup.add(nose);

    var mouthGeo = makeMouthOpenGeo();
    var mgO = new THREE.Group();
    var mBlack = new THREE.Mesh(mouthGeo, matInk); mBlack.scale.set(1.13, 1.17, 1);
    var mWhite = new THREE.Mesh(mouthGeo, matWhite); mWhite.position.z = 0.02;
    mgO.position.set(0, -0.085, frontZ(0, -0.11) - 0.014);
    mgO.add(mBlack); mgO.add(mWhite);
    detailGroup.add(mgO);

    var mgS = new THREE.Group();
    var oMouth = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.018, 12, 22), matInk);
    oMouth.position.set(0, -0.085, frontZ(0, -0.085) + 0.012);
    mgS.add(oMouth); detailGroup.add(mgS);

    var cheekMeshes = [];
    [-1, 1].forEach(function (side) {
      var bx = side * 0.49, by = 0.02, bz = frontZ(bx, by) + 0.012;
      var ch = new THREE.Mesh(new THREE.CircleGeometry(0.138, 24), matCheek);
      ch.position.set(bx, by, bz); ch.rotation.y = side * 0.36; ch.rotation.x = -0.06;
      detailGroup.add(ch); cheekMeshes.push(ch);
    });
    var chinZ = frontZ(0, -0.31) + 0.01;
    detailGroup.add(new THREE.Mesh(arcTube([[-0.11, -0.295, chinZ - 0.01], [0, -0.315, chinZ], [0.11, -0.295, chinZ - 0.01]], 0.013), matBellyTan));

    var limbPivots = [], footPivots = [];
    var limbGeo = new THREE.SphereGeometry(0.135, 18, 14);
    [-1, 1].forEach(function (side) {
      [0.4, 0.0, -0.44].forEach(function (yy) {
        var pivot = new THREE.Group();
        var nub = addOutlined(limbGeo, matCream, pivot, 0.03);
        nub.scale.set(1.12, 1.0, 0.88); nub.position.x = side * 0.06;
        detailGroup.add(pivot); limbPivots.push({ g: pivot, side: side, by: yy });
      });
    });
    [-0.44, 0.44].forEach(function (fx) {
      var fp = new THREE.Group();
      addOutlined(limbGeo, matCream, fp, 0.028).scale.set(1.0, 1.15, 0.85);
      detailGroup.add(fp); footPivots.push({ g: fp, fx: fx });
    });

    var hitProxy = new THREE.Mesh(new THREE.SphereGeometry(1.32, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
    root3.add(hitProxy);   // 挂在 root3 下，自动跟随玩偶世界位置与缩放

    var hearts = [], notes = [], heartIdx = 0, noteIdx = 0;
    var hTex = makeParticleTexture("heart"), nTex = makeParticleTexture("note");
    for (var i = 0; i < 12; i++) {
      var s1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: hTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
      s1.visible = false; scene.add(s1); hearts.push({ sp: s1, life: 0, max: 1.2, vx: 0, vy: 0, x: 0, y: 0, z: 0 });
      var s2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: nTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
      s2.visible = false; scene.add(s2); notes.push({ sp: s2, life: 0, max: 1.2, vx: 0, vy: 0, x: 0, y: 0, z: 0 });
    }
    /* 粒子 sprite 也只在 active 时 visible（用完放回） */
    function setPoolVisible(flag) {
      hearts.concat(notes).forEach(function (h) { if (!flag) { h.life = 0; h.sp.visible = false; } });
    }

    root3.visible = false;

    /* ---------- 状态 ---------- */
    var sx = 1, sy = 1, sz = 1, vx = 0, vy = 0, tx = 1, ty = 1;
    var offX = 0, offY = 0, voX = 0, voY = 0, toX = 0, toY = 0;
    var jumpY = 0, vJump = 0, jumping = false;
    var rotZ = 0, vRot = 0, tRot = 0;
    var tickleUntil = 0, tickleAmp = 0;
    var charge = 0, charging = false, chargeReady = false;
    var dents = [];
    var mood = "normal", moodUntil = 0;
    var crownOn = true, crownFly = 1, followTimer = 0, interactSeq = 0;
    var bubbleTimer = 0, lastLineAt = 0, clock = 0;
    var freePos = null;         // 世界坐标 {x, y}，拖到哪停在哪

    function say(text, hold) {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.add("show");
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(function () { bubble.classList.remove("show"); bubbleTimer = 0; }, hold || 3000);
    }
    function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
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

    /* ---------- 世界坐标换算 ---------- */
    var PLUSH_Z = 0.6;
    function viewMetrics() {
      var camZ = (opts.getCamDist ? opts.getCamDist() : camera.position.z) || 6.4;
      var dist = Math.max(2.5, camZ - PLUSH_Z);
      var halfH = dist * Math.tan((camera.fov * Math.PI / 180) / 2);
      var halfW = halfH * camera.aspect;
      var baseScale = clamp(halfW * 0.36, 0.26, 0.34);
      return { camZ: camZ, halfH: halfH, halfW: halfW, baseScale: baseScale, worldPerPxY: (2 * halfH) / Math.max(1, stage.clientHeight) };
    }
    function defaultWorldPos(m) { return { x: 0, y: -m.halfH * 0.32 }; }
    function clampWorldPos(x, y, m) {
      var marginX = m.baseScale * 1.05, marginY = m.baseScale * 1.05;
      return { x: clamp(x, -m.halfW + marginX, m.halfW - marginX), y: clamp(y, -m.halfH + marginY, m.halfH - marginY * 1.25) };
    }

    var _planeZ = (typeof THREE !== "undefined") ? new THREE.Plane(new THREE.Vector3(0, 0, 1), 0) : null;
    var _hitV = (typeof THREE !== "undefined") ? new THREE.Vector3() : null;
    var _rayc = (typeof THREE !== "undefined") ? new THREE.Raycaster() : null;
    function screenToLocal(clientX, clientY) {
      var r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      root3.updateMatrixWorld(true);
      /* 与玩偶中心平面求交（而不是球面最前端），保证触摸 y 坐标真实对应头/肚位置 */
      _planeZ.constant = -root3.position.z;
      _rayc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      var hit = _rayc.ray.intersectPlane(_planeZ, _hitV);
      if (!hit) return null;
      var lp = root3.worldToLocal(hit.clone());
      if (Math.sqrt(lp.x * lp.x + lp.y * lp.y) > 1.18) return null;   // 超出身体范围不抢占轨道照片点击
      return { x: clamp(lp.x / sx, -0.95, 0.95), y: clamp(lp.y / sy, -0.95, 0.95), z: 0.6 };
    }

    function hitCrown(clientX, clientY) {
      var r = stage.getBoundingClientRect();
      if (!r.width) return false;
      var rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      return rc.intersectObject(crownHitBox, false).length > 0;
    }

    function burst(kind, n) {
      var pool = kind === "note" ? notes : hearts;
      for (var i = 0; i < n; i++) {
        var h = pool[(kind === "note" ? (noteIdx++) : (heartIdx++)) % pool.length];
        h.life = h.max = 1.0 + Math.random() * 0.45;
        h.x = root3.position.x + (Math.random() - 0.5) * 0.6;
        h.y = root3.position.y + 0.42;
        h.z = PLUSH_Z + 0.5;
        h.vx = (Math.random() - 0.5) * 0.7; h.vy = 0.8 + Math.random() * 0.5;
        h.sp.visible = true;
      }
    }

    function updateChargeUI() {
      if (!chargeEl) return;
      if (charging) {
        chargeEl.hidden = false;
        chargeEl.firstElementChild.style.width = Math.round(charge * 100) + "%";
      } else chargeEl.hidden = true;
    }

    /* ---------- 行为反应 ---------- */
    function doHeadPat(isStroke) {
      interactSeq++;
      setMood("happy", 2200); burst("heart", isStroke ? 3 : 4);
      tRot = clamp(tRot + (Math.random() < 0.5 ? -0.1 : 0.1), -0.2, 0.2);
      var now = performance.now();
      if (!isStroke || now - lastLineAt > 1600) { lastLineAt = now; say(pick(isStroke ? LINE_HEAD_PET : LINE_HEAD_TAP), 2800); }
      vibrate(8);
    }
    function doBellyTickle(strong) {
      interactSeq++;
      tickleUntil = performance.now() + (strong ? 1600 : 800); tickleAmp = strong ? 0.16 : 0.1;
      setMood("happy", 2000); burst("note", strong ? 4 : 2);
      var now = performance.now();
      if (!strong || now - lastLineAt > 2000) { lastLineAt = now; say(pick(LINE_BELLY_TAP), 2800); }
      vibrate([8, 25, 8]);
    }
    function releaseCharge() {
      interactSeq++;
      var c = Math.max(0.25, charge);
      charging = false; chargeReady = false; charge = 0; updateChargeUI();
      jumping = true; vJump = 2.4 + c * 3.0;
      vy += 2.8 * c; vx -= 1.6 * c;
      setMood("happy", 2600); burst("heart", 5); burst("note", 4);
      say(pick(LINE_HOLD_RELEASE), 3000); vibrate([14, 30, 20]);
    }
    function setCrown(on) {
      clearTimeout(followTimer); followTimer = 0;
      if (charging) { charging = false; charge = 0; updateChargeUI(); }
      if (crownOn === on) return;
      crownOn = on;
      if (!on) {
        var seqAtOff = ++interactSeq;
        setMood("squish", 1800); burst("heart", 3); burst("note", 3);
        say(pick(LINE_CROWN_OFF), 3600); vibrate([12, 35, 18]);
        vy += 1.2;
        followTimer = setTimeout(function () {
          followTimer = 0;
          if (!active || crownOn || interactSeq !== seqAtOff) return;
          setMood("happy", 2400); say(pick(LINE_CROWN_OFF_FOLLOW), 3600);
        }, 3900);
        if (galleryTip) galleryTip.textContent = "点旁边悬浮的王冠给我戴回 · 捏合文字可放大进照片";
      } else {
        setMood("happy", 2400); burst("heart", 5);
        say(pick(LINE_CROWN_ON), 2800); vibrate([10, 25, 14]); vy += 1.4;
        if (galleryTip) galleryTip.textContent = tipDefault;
      }
    }

    /* ---------- 多指针跟踪（全部来自主 canvas 的事件路由） ---------- */
    var pPts = {}, order = [], g = null, pinch = null;

    function hitTest(clientX, clientY) {
      if (!active) return false;
      return hitCrown(clientX, clientY) || !!screenToLocal(clientX, clientY);
    }
    function owns(id) { return pPts[id] !== undefined; }
    function activePointerCount() { return order.length; }

    function startCharge() {
      if (!g || g.moved || g.isCrown || pinch) return;
      charging = true; charge = 0.02; chargeReady = false;
      setMood("squish", 4000); vibrate(8); updateChargeUI();
    }

    function pointerDown(clientX, clientY, id) {
      if (!active) return false;
      pPts[id] = { x: clientX, y: clientY };
      if (order.indexOf(id) < 0) order.push(id);
      if (order.length === 1) {
        var crownHit = hitCrown(clientX, clientY);
        var h = screenToLocal(clientX, clientY) || { x: 0, y: 0, z: 0.6 };
        var zone = h.y > 0.3 ? "head" : (h.y < -0.12 ? "belly" : "face");
        g = {
          id: id, sx: clientX, sy: clientY, lx: clientX, ly: clientY, t: performance.now(),
          moved: false, maxD: 0, path: 0, zone: zone, isCrown: crownHit,
          dent: (!crownHit) ? addDent(h.x, h.y, h.z, 0, -0.09, 0.36) : null,
          holdTimer: setTimeout(startCharge, 380), lastBurst: 0, fx0: freePos.x, fy0: freePos.y
        };
      } else {
        if (g && g.holdTimer) clearTimeout(g.holdTimer);
        if (charging) { charging = false; charge = 0; updateChargeUI(); }
        if (g && g.dent) g.dent.target = 0;
        var a = pPts[order[0]], b = pPts[order[1]];
        pinch = { d0: Math.max(28, hypot(a.x - b.x, a.y - b.y)), sx0: sx, saidAt: 0 };
        g = null;
      }
      return true;
    }

    function pointerMove(clientX, clientY, id) {
      if (!pPts[id]) return;
      pPts[id].x = clientX; pPts[id].y = clientY;
      if (pinch && order.length >= 2) {
        var a = pPts[order[0]], b = pPts[order[1]];
        var ratio = Math.max(20, hypot(a.x - b.x, a.y - b.y)) / pinch.d0;
        var nsx = clamp(pinch.sx0 * Math.pow(ratio, 0.85), 0.53, 1.44);
        tx = nsx; ty = clamp(1 / Math.pow(nsx, 0.34), 0.68, 1.25);
        if (nsx < 0.87 || nsx > 1.22) {
          setMood("squish", 700);
          var now = performance.now();
          if (now - pinch.saidAt > 2400) { pinch.saidAt = now; lastLineAt = now; say(pick(LINE_SQUISH), 2600); vibrate(10); }
        } else setMood("happy", 500);
        return;
      }
      if (g && g.id === id) {
        var dx = clientX - g.lx, dy = clientY - g.ly;
        g.lx = clientX; g.ly = clientY;
        g.path += hypot(dx, dy);
        g.maxD = Math.max(g.maxD, hypot(clientX - g.sx, clientY - g.sy));
        if (g.maxD > 10) {
          g.moved = true;
          if (g.holdTimer) { clearTimeout(g.holdTimer); g.holdTimer = 0; }
          if (charging) { charging = false; charge = 0; updateChargeUI(); }
        }
        if (g.isCrown) {
          if (g.moved && crownOn && g.maxD > 26) setCrown(false);
          return;
        }
        if (g.moved && freePos) {
          /* 位置存世界坐标，直接跟随手指位移（不再切 DOM 坐标系，绝不跳变） */
          var m = viewMetrics();
          var np = clampWorldPos(g.fx0 + (clientX - g.sx) * m.worldPerPxY, g.fy0 - (clientY - g.sy) * m.worldPerPxY, m);
          freePos.x = np.x; freePos.y = np.y;
          tRot = clamp(dx * -0.008, -0.22, 0.22);
          toX = clamp(dx * 0.006, -0.2, 0.2); toY = clamp(-dy * 0.006, -0.2, 0.2);
          var now2 = performance.now();
          if (g.path > 85 && g.path > hypot(clientX - g.sx, clientY - g.sy) * 2.5) {
            if (g.zone === "head" && now2 - g.lastBurst > 800) { g.lastBurst = now2; doHeadPat(true); }
            else if (g.zone === "belly" && now2 - g.lastBurst > 900) { g.lastBurst = now2; doBellyTickle(false); }
          }
        }
      }
    }

    function pointerUp(clientX, clientY, id) {
      if (!pPts[id]) return;
      var wasPinch = !!pinch && order.length >= 2;
      delete pPts[id];
      order = order.filter(function (x) { return x !== id; });

      if (wasPinch) {
        tx = 1; ty = 1;
        vy += (sy - 1) * 6; vx += (sx - 1) * 6;
        toX = 0; toY = 0;
        if (order.length === 0) { pinch = null; burst("heart", 3); setMood("happy", 1800); }
        return;
      }
      if (g && g.id === id) {
        if (g.holdTimer) clearTimeout(g.holdTimer);
        if (g.dent) g.dent.target = 0;
        var dur = performance.now() - g.t;
        tRot = 0;
        if (g.isCrown) {
          if (!g.moved || dur < 320) setCrown(!crownOn);
        } else if (charging) {
          releaseCharge();
        } else if (!g.moved && dur < 460) {
          var h = screenToLocal(clientX, clientY) || { x: 0, y: 0, z: 0.6 };
          addDent(h.x, h.y, h.z, -2.6, 0, 0.34);
          if (g.zone === "head") { vy += 1.1; doHeadPat(false); }
          else if (g.zone === "belly") { vy += 0.9; vx += 0.8; doBellyTickle(true); }
          else { interactSeq++; vy += 1.2; vx -= 0.6; setMood("happy", 1600); burst("heart", 1); say(pick(LINE_SHORT_FACE), 2500); vibrate(12); }
        } else if (!g.moved) {
          vy += 1.1; setMood("happy", 1500); burst("heart", 1);
        } else {
          toX = 0; toY = 0; vy -= 1.5; interactSeq++;
          setMood("normal", 100); say(pick(LINE_DRAG_PLACE), 2400); vibrate(8);
        }
        g = null;
      }
      if (order.length === 0) { pinch = null; toX = 0; toY = 0; tRot = 0; tx = 1; ty = 1; }
      updateChargeUI();
    }

    /* ---------- 稳定子步长物理（半隐式欧拉，120Hz 子步，绝不发散乱跳） ---------- */
    function subStep(h) {
      function sp(cur, vel, target, k, c) {
        var a = (target - cur) * k - vel * c;
        vel = clamp(vel + a * h, -10, 10);
        cur += vel * h;
        return [cur, vel];
      }
      var r1 = sp(sx, vx, tx, 170, 12); sx = r1[0]; vx = r1[1];
      var r2 = sp(sy, vy, ty, 170, 12); sy = r2[0]; vy = r2[1];
      sx = clamp(sx, 0.52, 1.42); sy = clamp(sy, 0.6, 1.26);
      sz = clamp(1 / Math.sqrt(sx * sy), 0.78, 1.28);
      var r3 = sp(offX, voX, toX, 130, 14); offX = r3[0]; voX = r3[1];
      var r4 = sp(offY, voY, toY, 130, 14); offY = r4[0]; voY = r4[1];
      var r5 = sp(rotZ, vRot, tRot, 150, 13); rotZ = r5[0]; vRot = r5[1];

      vJump -= 9.5 * h; jumpY += vJump * h;
      if (jumpY <= 0) {
        jumpY = 0;
        if (vJump < -0.8) { vJump = -vJump * 0.32; vy += vJump * 0.12; } else { vJump = 0; jumping = false; }
      }
      crownFly += ((crownOn ? 1 : 0) - crownFly) * Math.min(1, h * 8);
      for (var i = dents.length - 1; i >= 0; i--) {
        var d = dents[i];
        if (d.target === 0) {
          var ra = sp(d.amp, d.v, 0, 220, 14); d.amp = ra[0]; d.v = ra[1];
          if (Math.abs(d.amp) < 0.003 && Math.abs(d.v) < 0.01) dents.splice(i, 1);
        } else {
          d.amp += (d.target - d.amp) * Math.min(1, h * 14); d.v = 0;
        }
      }
    }

    var tmpV = null;
    function update(dt) {
      if (!active) return;
      dt = Math.min(dt, 0.05);
      clock += dt;
      var now = performance.now();
      if (charging) {
        charge = Math.min(1, charge + dt * 0.72);
        if (charge >= 1 && !chargeReady) { chargeReady = true; vibrate(16); burst("note", 2); }
        tx = 1 + charge * 0.26; ty = 1 - charge * 0.22;
        updateChargeUI();
      } else if (!g && !pinch) { tx = 1; ty = 1; }

      var steps = Math.max(1, Math.min(10, Math.ceil(dt / 0.0083)));
      for (var s = 0; s < steps; s++) subStep(dt / steps);
      if (now > moodUntil && mood !== "normal" && !charging) mood = "normal";

      var m = viewMetrics();
      if (!freePos) freePos = defaultWorldPos(m);
      var t = clock, breath = Math.sin(t * 2.5) * 0.015;
      var esx = sx * (1 + breath), esy = sy * (1 - breath * 0.8);
      root3.scale.setScalar(m.baseScale);
      root3.position.set(freePos.x + offX * 0.22, freePos.y + offY * 0.22 + jumpY * 0.32, PLUSH_Z);
      root3.rotation.z = rotZ;
      detailGroup.scale.set(esx, esy, sz);

      var tickleK = Math.max(0, (tickleUntil - now) / 1400);
      var wiggleRot = tickleK > 0 ? Math.sin(t * 26) * tickleAmp * Math.min(1, tickleK * 1.6) : 0;
      detailGroup.rotation.z = wiggleRot;

      /* 网格顶点与近似法线更新 */
      var posAttr = bodyGeo.attributes.position, arr = posAttr.array, base = bodyGeo.userData.base;
      var nAttr = bodyGeo.attributes.normal, narr = nAttr.array, baseN = bodyGeo.userData.baseN;
      var nD = dents.length, invX = 1 / esx, invY = 1 / esy, invZ = 1 / sz;
      var wobAmp = Math.min(0.06, (Math.abs(vx) + Math.abs(vy)) * 0.02 + tickleK * 0.025);
      for (var i = 0; i < posAttr.count; i++) {
        var bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        var bulge = Math.max(0, esy - 1) * 0.9 + Math.max(0, 1 - esx) * 0.55;
        var mid = Math.cos(clamp(by, -1, 1) * 1.15);
        var x = bx * esx * (1 + bulge * mid * 0.48), y = by * esy, z = bz * sz;
        if (wobAmp > 0.003) { x += Math.sin(by * 3.2 + t * 18) * wobAmp * 0.3; y += Math.cos(bx * 3 + t * 16) * wobAmp * 0.24; }
        for (var j = 0; j < nD; j++) {
          var dd = dents[j];
          var ddx = bx - dd.x, ddy = by - dd.y, ddz = bz - dd.z;
          var inf = Math.exp(-(ddx * ddx + ddy * ddy + ddz * ddz) / (dd.r * dd.r));
          var push = dd.amp * inf, nl0 = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
          x += (bx / nl0) * push * 0.45; y += (by / nl0) * push * 0.45; z += (bz / nl0) * push * 1.15;
        }
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
        var nx = baseN[i * 3] * invX, ny = baseN[i * 3 + 1] * invY, nz = baseN[i * 3 + 2] * invZ;
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        narr[i * 3] = nx / nl; narr[i * 3 + 1] = ny / nl; narr[i * 3 + 2] = nz / nl;
      }
      posAttr.needsUpdate = true; nAttr.needsUpdate = true;

      /* 表情 */
      var md = charging ? "squish" : mood;
      eyeGroups.normal.visible = md === "normal";
      eyeGroups.happy.visible = md === "happy";
      eyeGroups.squish.visible = md === "squish";
      mgO.visible = (md === "normal" || md === "happy");
      mgS.visible = md === "squish";
      var mScale = md === "happy" ? 1.12 : 1;
      mgO.scale.set(mScale, mScale, 1);
      cheekMeshes.forEach(function (c) { var cs = (md === "happy" || charging || tickleK > 0) ? 1.2 : 1; c.scale.set(cs, cs, 1); });

      /* 王冠与呆毛 */
      hairCurl.visible = crownFly < 0.65;
      earPivots.forEach(function (ep) { ep.scale.set(Math.pow(esx, -0.32), Math.pow(esy, -0.32), 1); });
      crownPivot.scale.setScalar(1.1 * (0.72 + 0.28 * crownFly));
      var headX = 0, headY = 1.03 * esy, headZ = 0.2;
      var flX = 1.38 + Math.sin(t * 2.1) * 0.05, flY = 0.24 + Math.sin(t * 2.8) * 0.08, flZ = 0.6;
      crownPivot.position.set(headX + (flX - headX) * (1 - crownFly), headY + (flY - headY) * (1 - crownFly), headZ + (flZ - headZ) * (1 - crownFly));
      crownPivot.rotation.z = (crownFly * clamp(-voX * 0.2, -0.3, 0.3)) + (1 - crownFly) * Math.sin(t * 2.4) * 0.22;
      crownPivot.rotation.y = (1 - crownFly) * Math.sin(t * 1.7) * 0.4;

      earPivots[0].rotation.z = -0.1 - wiggleRot * 0.5;
      earPivots[1].rotation.z = 0.1 - wiggleRot * 0.5;
      limbPivots.forEach(function (lp, idx) {
        var wave = Math.sin(t * (md === "happy" ? 10 : 2.6) + idx * 1.1) * (md === "happy" ? 0.38 : 0.1);
        var sp2 = md === "squish" ? -0.3 : (md === "happy" ? 0.24 : 0.1);
        lp.g.position.set(lp.side * 0.95, lp.by, 0.16);
        lp.g.rotation.z = lp.side * (-sp2) + wave * lp.side;
        lp.g.scale.set(1 / Math.max(0.6, esx), 1 / Math.max(0.6, esy), 1);
      });
      footPivots.forEach(function (fp, idx) {
        fp.g.position.set(fp.fx, -0.93, 0.14);
        fp.g.rotation.z = (idx === 0 ? -0.18 : 0.18) + wiggleRot;
        fp.g.scale.set(1 / Math.max(0.6, esx), 1 / Math.max(0.6, esy), 1);
      });

      /* 爱心/音符（世界坐标飘升，z 略靠前） */
      [hearts, notes].forEach(function (pool) {
        pool.forEach(function (h) {
          if (h.life <= 0) { h.sp.visible = false; return; }
          h.life -= dt; h.x += h.vx * dt; h.y += h.vy * dt; h.vy *= 0.985;
          var k = Math.max(0, h.life / h.max);
          h.sp.position.set(h.x, h.y, h.z);
          var sc = 0.24 + (1 - k) * 0.12;
          h.sp.scale.set(sc, sc, 1);
          h.sp.material.opacity = Math.min(1, k * 1.8);
        });
      });

      /* 头顶气泡 UI 跟随投影屏幕位置（transform 单元素合成更新） */
      if (uiRoot) {
        if (!tmpV) tmpV = new THREE.Vector3();
        tmpV.copy(root3.position); tmpV.z = PLUSH_Z;
        tmpV.project(camera);
        var r = stage.getBoundingClientRect();
        var px = (tmpV.x + 1) * 0.5 * r.width, py = (1 - tmpV.y) * 0.5 * r.height;
        uiRoot.style.transform = "translate3d(" + px.toFixed(1) + "px," + py.toFixed(1) + "px,0)";
        if (bubble) {
          bubble.classList.toggle("align-l", px < 130);
          bubble.classList.toggle("align-r", px > r.width - 130);
        }
      }
    }

    function setActive(on) {
      on = !!on;
      if (on === active) return;
      active = on;
      root3.visible = on;
      fillLight.visible = on;
      setPoolVisible(on);
      if (uiRoot) {
        if (on) { uiRoot.removeAttribute("hidden"); uiRoot.classList.add("is-on"); }
        else { uiRoot.classList.remove("is-on"); uiRoot.setAttribute("hidden", ""); }
      }
      if (galleryTip) galleryTip.textContent = on ? (crownOn ? "可摸摸我/捏王冠/随便拖 · 捏合文字进照片" : "点旁边悬浮的王冠给我戴回 · 捏合文字进照片") : tipDefault;
      if (on) {
        var m = viewMetrics();
        if (!freePos) freePos = clampWorldPos(defaultWorldPos(m).x, defaultWorldPos(m).y, m);
        updateChargeUI();
        say(crownOn ? "随便拖我去哪儿！摸头挠肚、点王冠有彩蛋～" : "点旁边的王冠，给我戴回去吧～", 3800);
        setMood("happy", 2400);
        burst("heart", 3);
      } else {
        if (g && g.holdTimer) clearTimeout(g.holdTimer);
        clearTimeout(followTimer); followTimer = 0;
        if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = 0; }
        if (bubble) bubble.classList.remove("show");
        g = null; pinch = null; pPts = {}; order = []; tx = 1; ty = 1; toX = 0; toY = 0; tRot = 0;
        charging = false; charge = 0; updateChargeUI();
        jumpY = 0; vJump = 0; jumping = false; dents = [];
      }
    }

    function resetToy() {
      freePos = null;
      clearTimeout(followTimer); followTimer = 0;
      crownOn = true; crownFly = 1;
      charging = false; charge = 0; updateChargeUI();
      jumping = false; jumpY = 0; vJump = 0; tx = 1; ty = 1; toX = 0; toY = 0; tRot = 0;
      if (galleryTip) galleryTip.textContent = tipDefault;
    }

    function debugState() {
      var cs = null;
      if (root3.visible) {
        root3.updateMatrixWorld(true);
        var v = new THREE.Vector3(); crownHitBox.getWorldPosition(v); v.project(camera);
        var r = stage.getBoundingClientRect();
        var toS = function (lx, ly, lz) { var q = new THREE.Vector3(lx, ly, lz); root3.localToWorld(q); q.project(camera); return { x: r.left + (q.x + 1) * 0.5 * r.width, y: r.top + (1 - q.y) * 0.5 * r.height }; };
        cs = { crown: { x: r.left + (v.x + 1) * 0.5 * r.width, y: r.top + (1 - v.y) * 0.5 * r.height }, head: toS(0, 0.52, 0.45), belly: toS(0, -0.45, 0.45), body: toS(0, 0, 0.6) };
      }
      return { crownOn: crownOn, charging: charging, charge: charge, freePos: freePos, mood: mood, tickling: performance.now() < tickleUntil, jumping: jumping || jumpY > 0.02, pts: cs };
    }

    fillLight.visible = false;
    return { setActive: setActive, update: update, hitTest: hitTest, owns: owns, activePointerCount: activePointerCount, pointerDown: pointerDown, pointerMove: pointerMove, pointerUp: pointerUp, resetToy: resetToy, debugState: debugState, isActive: function () { return active; } };
  }

  window.BugPlush = { create: create };
})();
