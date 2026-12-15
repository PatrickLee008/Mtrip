# AGENTS.md — admin-web/src 作用域(路由,不承载正文)

页面开发查 [HANDOFF 第 5 节「前端页面代码模式」](../../docs/plans/HANDOFF.md) 中与变更相关的条目。

## 硬约束

- 页面目录、菜单 component 和按钮权限键遵循[根目录约定 2、3](../../AGENTS.md)。
- 模板中禁用 `as` 断言与 TS 类型标注(定义见 HANDOFF 第 5 节)。

## 相关路由

| 需要什么 | 去哪里 |
|---|---|
| 多语言/菜单标题词条详细规范 | [docs/guides/standards/README.md](../../docs/guides/standards/README.md) |
| 接口响应结构与错误码 | 根 [AGENTS.md](../../AGENTS.md) 硬约定 1 |
| 管理后台各页面模块任务与踩坑记录 | `docs/plans/04、05、07-*.md` |
