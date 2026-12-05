export default {
  title: '铁路旅行 · 合成示例',
  startClockMinutes: 480,
  // durationSeconds: 90, // 省略时按实际里程每 100 公里约 60 秒计算
  startOverview: {label:'示例线路 · 起点', center:[12,47], zoom:10},
  endOverview: {label:'示例线路 · 终点', center:[12.32,47.085], zoom:11},
  credits: '合成轨道及地形 · 用于验证模板',
  // 正式制作时配置带 {z}/{x}/{y} 的 XYZ URL，可使用本地 HTTP 瓦片服务。
  imageryTiles: null,
  terrainTiles: null,
  // 可选，北向经纬度底图。坐标顺序为 west, south, east, north。
  overviewImage: null,
  overviewBounds: null,
  // 可选，突出展示的洞口区间，必须来自 rail-profile.json。
  featuredTunnelKm: [12, 13.4],
  places: [],
  // [结束时刻（归一化 0–300）, 视高 m, 俯仰, 相对航向偏角, 水平/垂直屏幕偏移]
  shots: [[40,680,48,20,0,0],[120,4400,38,-46,185,115],
    [195,6000,31,52,-197,130],[260,3900,42,84,-185,125],[300,675,48,21,0,0]]
};
