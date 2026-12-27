// ============================================================
//  500 天纪念页 · 数据文件（想改内容只动这里）
//  改完保存、刷新页面即可；图片放在 img/ 里、名字对上就行
// ============================================================

window.DATA = {
  meta: {
    recipient: "冉冉",
    sender: "你的我",                 // 落款署名，想改就改
    startDate: "2025-08-18",          // 第 1 天
    totalDays: 500,
    heroHook: "有些话，走着走着就到了。",
    // 信前那几行（可增删）
    letter: [
      "500 天啦，冉冉。",
      "这封信不急，慢慢往下滑——",
      "一面是日子，一面是我们走过的路。",
      "看完了，记得翻到最后。"
    ],
    // 结尾（占位文案，想换成你自己的话就改这里）
    closingTitle: "500 天快乐",
    closingLines: [
      "500 天不是终点。",
      "下一站是秦皇岛，再下一站，还有很多。",
      "慢慢走，我都在。"
    ],
    closingDate: "2026.12.30",
    quote: "船到桥头自然直。"
  },

  // 去过的地方（按时间排）。date 缺了会自动归到「没记下来的日子」
  stations: [
    {
      id: "handan1",
      name: "邯郸",
      sub: "第一次 · 广府古城",
      date: "2025-10-05",
      photos: ["img/01-handan.jpg"],
      caption: "围着护城河走了一圈，城墙比想象中高。"
    },
    {
      id: "beijing1",
      name: "北京",
      sub: "第一次",
      date: "2025-12-20",
      photos: ["img/02-beijing1-rose.jpg"],
      caption: "第一次去北京的前一晚，先捧了一束花。"
    },
    {
      id: "shijiazhuang",
      name: "石家庄",
      sub: "学校",
      date: "2026-03-01",
      photos: [
        "img/03-shijiazhuang-snow-night.jpg",
        "img/04-shijiazhuang-selfie.jpg"
      ],
      caption: "学校下雪了。路灯、雪，还有我们。"
    },
    {
      id: "yangquan",
      name: "阳泉",
      sub: "",
      date: "2026-04-16",
      photos: ["img/05-yangquan.jpg"],
      caption: "一棵老树，一面红墙。"
    },
    {
      id: "shanghai",
      name: "上海",
      sub: "",
      date: "2026-06-28",
      photos: [
        "img/06-shanghai-bagel.jpg",
        "img/07-shanghai-drinks.jpg"
      ],
      caption: "贝果、两杯喝的，和一整个下午。"
    },
    {
      id: "guilin",
      name: "桂林",
      sub: "",
      date: "2026-07-29",
      photos: ["img/08-guilin.jpg"],
      caption: "到了桂林，先住进一间房。"
    },
    {
      id: "handan2",
      name: "邯郸",
      sub: "第二次 · 一周年",
      date: "2026-08-18",
      photos: ["img/09-handan2-cake.jpg"],
      caption: "一周年，在邯郸做了个蛋糕。"
    },
    {
      id: "taiyuan",
      name: "太原",
      sub: "",
      date: "2026-09-28",
      photos: ["img/10-taiyuan-ticket.jpg"],
      caption: "收了两张地铁单程票，当纪念。"
    },
    {
      id: "beijing2",
      name: "北京",
      sub: "第二次 · 冬天",
      date: "2026-12-06",
      photos: [
        "img/11-beijing2-lake.jpg",
        "img/12-beijing2-hutong.jpg"
      ],
      caption: "北京下雪了，什刹海的雪落在肩上。"
    }
  ],

  // 下一站：空位，不参与抽签
  nextStop: {
    name: "秦皇岛",
    note: "还没去，先占个座。"
  },

  // 地图用：城市坐标 + 所属省级 adcode（点亮省份用）。融合自 map-of-us-template 的城市记忆地图思路
  cities: {
    "邯郸":   { lat: 36.625, lng: 114.539, adcode: "130000" },
    "北京":   { lat: 39.904, lng: 116.407, adcode: "110000" },
    "石家庄": { lat: 38.042, lng: 114.514, adcode: "130000" },
    "阳泉":   { lat: 37.857, lng: 113.583, adcode: "140000" },
    "上海":   { lat: 31.230, lng: 121.474, adcode: "310000" },
    "桂林":   { lat: 25.274, lng: 110.290, adcode: "450000" },
    "太原":   { lat: 37.870, lng: 112.549, adcode: "140000" },
    "秦皇岛": { lat: 39.935, lng: 119.600, adcode: "130000" }
  },

  // 时间线事件（有事件的日子会在点阵上长出小芽）
  timeline: [
    { date: "2025-08-18", title: "第 1 天，我们在一起", milestone: true },
    { date: "2025-10-05", title: "第一次去邯郸，逛了广府古城" },
    { date: "2025-12-20", title: "第一次去北京的前一晚", note: "先捧了一束花" },
    { date: "2026-03-01", title: "石家庄下雪了", note: "在学校" },
    { date: "2026-04-16", title: "去了一趟阳泉", note: "一棵老树，一面红墙" },
    { date: "2026-06-28", title: "上海", note: "贝果和两杯喝的" },
    { date: "2026-07-29", title: "桂林", note: "先住进了一间房" },
    { date: "2026-08-18", title: "一周年，在邯郸做了个蛋糕", milestone: true },
    { date: "2026-09-28", title: "太原", note: "收了两张地铁单程票" },
    { date: "2026-12-06", title: "北京下雪了", note: "什刹海" }
  ]
};
