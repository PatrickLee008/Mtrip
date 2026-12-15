# 12 月 14 日 QA 表与证据核对

与 12 月 11 日按页签和用例 ID 配对。全表 1,496 条，新增 20 条、删除 0 条。现有 586 Pass、330 Not Pass、13 Need enhancement、567 空白。消费者 App 含游客模式共 1,088 条，其中 415 Pass、108 Not Pass、9 Need enhancement、556 空白。

新增均为 Lite_TC_045–064，13 条通过，055–058 四条未通过，061–063 三条导航用例未填结果。旧用例仅 Contact Us 的 CU_TC_001–005 从空白转 Pass。周五房价、酒店详情 UI、商户 Dashboard 手机验证码及 R_TC_047 的表内状态未变。

12 月 14 日及 11 日证据 ZIP 中的 233 个文件逐项路径和 SHA-256 一致，也与固定证据目录对应文件一致。四条新失败均无证据文件名或单元格链接。四行的实际结果都写“Need to add Hotel Icon”，各自预期请按对应卡片读取。

用户确认 Lite 首页对应 Home Lite 分区（2312:5964）内的原型页面（2312:6182）。此前核对时选错了同名画板。后续遇到设计差异，先从原型定位到 QA 测试的页面，再核对对应画板。[设计稿](https://www.figma.com/design/k6yJOiDvU0fqkmrHUGBfyT/M-Trip?node-id=2312-5964&t=5WOUPdXLC9aBY73o-0) · [原型页面](https://www.figma.com/proto/k6yJOiDvU0fqkmrHUGBfyT/M-Trip?starting-point-node-id=452%3A2384&node-id=2312-6182&page-id=0%3A1&t=jozjA1M8nNSPhB17-1)

对照正确原型与生产手机网页截图（独立 Chrome，390 像素宽，Lite 首页访问两次），四条图标差异均可确认。原生 App 真机表现待验证。

| 用例 | 原型 | 生产手机网页 |
| --- | --- | --- |
| Lite_TC_055 酒店 | 酒店楼房和棕榈树 | 卡片右侧缺少图标 |
| Lite_TC_056 餐饮 | 刀叉 | 面碗插画 |
| Lite_TC_057 车辆 | 白色正面出租车图标，标题 Car | 带 mTrip 标识的侧前方车图，标题 Cars |
| Lite_TC_058 套餐 | 护照图标，标题 Package | 建筑插画，标题被截短 |

截图位于 `C:/test_result/analysis-261214/`。原型整页为 `figma-home-2312-6182.png`，生产整页为 `lite-home-loaded.png`。[原型车辆卡](https://www.figma.com/design/k6yJOiDvU0fqkmrHUGBfyT/M-Trip?node-id=2312-6204)

## 本地修复与复测

- 从原型四张卡片导出图标。Lite 首页按可用宽度给文字和图标分配空间，车辆标题显示 Car。在独立 Chrome 以 320、390、402 像素宽打开本地英文手机网页，四个图标均加载，标题完整，文字和图片无重叠。截图存于 `C:/test_result/analysis-261214/lite-home-fixed-390.png`。
- 点击 Hotels 进入 Lite 酒店搜索页，点击 Package 进入商品列表。Food 和 Car 显示 Coming soon。此次仅验证套餐入口，静态测试环境未连接商品数据。
- 消费者注册、修改及重置密码统一执行 PRD 19.4.6。8–32 位，须同时含大写字母、小写字母及特殊字符，数字可选，禁止空格。前后端各通过 16 组新密码检查，登录校验另通过 6 位与 7 位旧密码。当前密码字段继续使用现有密码验真。真实账号登录、改密和重置待端到端复测。
- TypeScript 检查、后端共享测试 288 项、Web 导出及 Android/iOS 的 Hermes 包导出通过。待部署、原生真机及 QA 复测。
