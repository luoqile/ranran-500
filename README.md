# 冉冉的 500 天 · 小熊虫纪念站

一封给冉冉的 500 天纪念信：把一起走过的 9 站、12 张照片、500 天点阵、地图点亮、抽一站和八音盒配乐，装进一个**零依赖的纯静态网站**（原生 HTML / CSS / JS，无构建步骤、无后端），可以直接托管在 GitHub Pages 上。


## 手势倒计时拆信（需要摄像头）

打开封面（`index.html`）时会先进入手势门：

1. 浏览器请求摄像头权限后，MediaPipe Hands 实时识别 21 个手部关键点（画面只在本地识别，不上传）。
2. 依提示对着镜头依次比 **3 → 2 → 1**（每个手势稳定约 0.27 秒确认），同时用 Three.js 粒子（Points + ShaderMaterial）显示大数字；再**张开手掌**即可打开信封，接着播放拆信动画。
3. 开信后右下角保留迷你手势窗：**握拳**即把信合上，封口贴归位后出现「下一站 秦皇岛」。
4. 全程有指引：顶部步骤条（3 / 2 / 1 / 张开）+ 小熊虫气泡提示 + 手部骨架连线。
5. 摄像头被拒 / 无摄像头 / 识别库加载失败 / 不想用手势：右上角「跳过，直接拆信」或回退面板的按钮，照样能拆信。

**手掌张开度 tension 计算**：对食指、中指、无名指、小指分别算
`r = |手腕→指尖| ÷ |手腕→指关节(MCP)|`，线性归一化 `s = clamp((r − 1.05) ÷ (2.15 − 1.05), 0, 1)`（握拳≈0，完全张开≈1），四指取平均得原始 tension；
再平滑 `tensionS += (raw − tensionS) × 0.35`，最后按 `currentSpread += (targetSpread − currentSpread) × 0.1` 缓动，驱动粒子数字的收缩/散开。

> 依赖：`@mediapipe/hands` 与 `three` 通过 jsDelivr CDN 按需加载（首次打开需要联网）；加载失败会自动回退到按钮拆信。

## 页面（6 页，页间可互相跳转）

| # | 页面 | 内容 |
|---|---|---|
| 01 | `index.html` 信 | **拆信开场动画**（封口贴 → 封盖翻开 → 信纸抽出展开）→ 大标题 + 小熊虫 + 信前四行 |
| 02 | `days.html` 日子 | 50×10 点阵（已过 / 记录日小芽 / 今天）+ 10 条大事记 |
| 03 | `map.html` 地图 | 中国地图点亮 5 省 + 8 枚城市编号钉（引线）+ 路线 + 城市小卡 |
| 04 | `road.html` 路 | 9 站拍立得卡片（12 图）+ 秦皇岛「待出发」空位 |
| 05 | `draw.html` 抽一站 | 小熊虫翻车票：随机抽一站，回到那天 |
| 06 | `letter.html` 收信 | 结尾、落款、爪印章、页码、回看入口 |

导航：底部固定 6 键 tabbar（信 / 日子 / 地图 / 路 / 抽一站 / 收信）+ 每页页尾翻页条 + 文中动作链接（含跨页锚点，如 `road.html#st-beijing2`）。

## 特点

- **拆信动画**：纯 CSS 3D + 少量 JS 编排；`prefers-reduced-motion` 下自动跳过；可「跳过，直接看信」；看过一次后本次会话不再自动播，首屏有「再看一遍拆信」。
- **配乐**：自制八音盒《船到桥头》（50.5s 无缝循环，`music/bug-box.mp3`）。**默认开启**；右上角 ♪ 可一键静音；跨页用 `sessionStorage` 接续播放进度，不会每翻一页从头再放；浏览器拦截自动播放时，任意点一下屏幕就出声；切到后台自动暂停，回来续上。
- **500 天数据**：全部由 `data.js` 驱动（起始日 2025-08-18，第 N 天按当天日期实时计算）。
- **地图点亮**：融合 [zkeyoned/map-of-us-template](https://github.com/zkeyoned/map-of-us-template)（MIT）的省界数据与「点亮省份」思路；离线投影简化为 `map-data.js`（53.6KB）；`tools/build_map_data.py` 可重新生成。
- **零外链**：无 CDN、无在线字体、无第三方脚本，微信内置浏览器可直接打开。
- **无障碍**：语义化标签、aria-label、44px 触控目标、`prefers-reduced-motion` 全量降级。

## 本地预览

直接双击 `index.html`，或：

```bash
python -m http.server 8000
# 打开 http://localhost:8000/
```

## 部署到 GitHub Pages

1. 新建公开仓库并推送本目录内容到 `main` 分支。
2. 仓库 **Settings → Pages → Build and deployment**：Source 选 **Deploy from a branch**，Branch 选 `main` / `/ (root)`，保存。
3. 约 1 分钟后访问 `https://<你的用户名>.github.io/<仓库名>/`。

所有链接均为相对路径，放在任意仓库子路径下都能正常工作。

## 改内容

全部内容都在 `data.js`：`meta`（称呼、署名、起始日、信前四行、结尾）、`stations`（站点、日期、照片、一句话）、`nextStop`、`cities`（城市坐标）、`timeline`（事件）。改完保存刷新即可。

## 版权与署名

- 底图省界数据源自 [zkeyoned/map-of-us-template](https://github.com/zkeyoned/map-of-us-template)（MIT License, © 2026 zkeyoned），经简化与投影后用于 `map-data.js`。
- 小熊虫形象版权归原作者 ACHI 所有，本页仅作私人纪念使用，不作商用。
- 配乐《船到桥头》为本项目自制合成，无第三方版权。
- 照片为个人回忆，请勿转载。
