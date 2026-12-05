# Rail Journey Video

一个用于制作三维卫星地图铁路旅行视频的 Codex 技能，附带列车模型、运镜、全程进度小地图和渲染模板。默认按实际铁路里程估算片长，每 100 公里约 1 分钟。

将仓库检出到 Codex 的技能目录，保留目录名 `rail-journey-video`，然后用 `$rail-journey-video` 指定始发站和终到站。技能说明见 [SKILL.md](SKILL.md)。

模板自带合成路线，可用 Node.js 22+ 和 Chrome 或 Chromium 试跑。正式制作时请按项目提供铁路几何、时刻表和有权使用的卫星影像与高程数据。配置、渲染和验收步骤见 [实现与验收](references/production.md)。

仓库源码和文档采用 [MIT 许可证](LICENSE)。安装的第三方依赖和自行接入的数据适用各自的许可。
