# AGENTS.md — backend/services 作用域(路由,不承载正文)

微服务开发查 [HANDOFF 第 4 节「后端关键约定」](../../docs/plans/HANDOFF.md) 中与变更相关的条目。

## 硬约束

- **工程范本以 `system-service` 为唯一标准**:新服务/新代码的工程组织与代码风格(Controller/Model/Service、`#[Inject]`、验证、软删除、操作日志)一律对照 [backend/services/system-service](system-service/),共享能力用 `backend/shared`。
- **多端服务的 Controller 按端分子目录**:一个服务同时服务多个端时,控制器按端归入子目录 —— `App/`(C端 `/api/v1/app/*`)、`Admin/`(总平台 `/api/v1/admin/*`)、`Merchant/`(商户端 `/api/v1/merchant/*`)、`Supplier/`(供应商端 `/api/v1/supplier/*`)。`Controller/` 根目录**只允许**放:公共基类(`AbstractController` / `AppAbstractController` 等)与**真正跨端共用**的控制器(须在类注释标注跨哪些端,例:merchant-service 的 `MerchantSecurityController` 跨 admin+merchant、system-service 的 `ThemeController` 跨 app+admin);外部渠道回调(payment-service `CallbackController`)不属任何 UI 端,亦留根并注释。**URL 前缀由 `config/routes.php` 显式定义,与控制器目录/namespace 完全解耦** —— 移动控制器只改类的 `namespace`、routes 的 `use`/内联 FQCN 与引用它的测试,**不改任何 URL、不动网关、不动前端**。
- 响应结构、写接口权限键和站点隔离遵循[根目录约定 1–3](../../AGENTS.md)。

## 相关路由

| 需要什么 | 去哪里 |
|---|---|
| 服务分工 / 端口 / 骨架复制法 / 已知陷阱 | HANDOFF.md 第 6 节 |
| 移动端双前缀路由方案 | [docs/plans/09-移动端微服务.md](../../docs/plans/09-移动端微服务.md) |
| 各服务模块的任务清单与踩坑记录 | `docs/plans/02、06、09-*.md` |
