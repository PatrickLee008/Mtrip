# Mtrip 微信小程序

Taro 4.3.3、React 18、TypeScript。与 [Expo 消费者 App](../client-app/package.json) 共用[接口类型和金额格式](../client-shared/index.ts)。开发前阅读[开发规范](../docs/guides/standards/消费者微信小程序开发规范.md)及[模块 26](../docs/plans/26-微信小程序执行计划.md)。

## 本地启动

1. 使用完整仓库和 Node.js 22。按[启动指南](../docs/guides/setup/启动开发指南.md)运行本地网关和 App 服务池。默认网关是 `http://127.0.0.1:8081`，默认站点为 7。
2. 在本目录执行 `npm ci`，然后执行 `npm run dev:weapp`，等待首次构建完成。入口是 `dist/app.json`。修改页面会重新编译，改全局配置、App 素材或词条后重启监听。
3. 微信开发者工具选择「小程序 → 导入」，选择含 [project.config.json](project.config.json) 的 `client-mini` 目录。游客模式可用 `touristappid` 进行界面调试。部分版本的 CLI 不接受游客 AppID，此时通过图形界面导入。仅在访问本地 HTTP 网关时，在项目本地设置中关闭域名校验。私有配置不提交。
4. 首次进入选择语言，在「更多」切换站点和显示模式。首页可下拉刷新。点击酒店进入分包搜索。列表失败会标明当前仅展示推荐酒店并提供重试，其他未接入的服务有提示。

## 环境与验证

- 构建前用环境变量 `MTRIP_API_URL` 指定远端 HTTPS 网关。需客户端签名的环境同时提供 `MTRIP_CLIENT_ID` 与 `MTRIP_CLIENT_KEY`。这些变量会被打进前端包，不得使用微信 AppSecret、商户私钥或其他服务端密钥。本地默认仅调公开 GET 接口。
- 真机无法通过手机的 127.0.0.1 访问开发机。真机与发布前要设置实际 AppID、HTTPS 合法域名并恢复域名检查。当前未实现授权、交易、上传与推送。
- `npm run typecheck`、`npm test`、`npm run build:weapp` 分别做类型检查、离线测试和单次构建。监听和单次构建都写入 `dist/`，不要同时执行。
- 本地构建后执行 `npm run smoke:local`，用简化版微信接口加载编译后的首页并访问本地网关。该检查不替代微信模拟器和真机验证。
- 构建前自动从 App 资源中选取三语词条、Logo 和 Lite 插图，写入忽略目录 `src/generated/`。Tab 图标来自 [App TabBarIcon 的 24 单位图形](../client-app/src/components/common/TabBarIcon.tsx)，按微信原生 Tab 要求预先导出为 PNG。
