# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 文档优先级(本仓库的硬规矩)

开发约定查 `docs/plans/HANDOFF.md`，工作方式和验收查 [README「质量基线」](README.md#质量基线)。

1. 按任务定位 HANDOFF 相关段落。后端见第 4 节，前端见第 5 节，模块 08 历史结论见第 6 节。
2. 找规范/约定的完整索引看 **`README.md`「文档索引」一节**;找进度看 `docs/plans/README.md`。
3. 在子目录开发前读该目录的 `AGENTS.md`(`backend/services/AGENTS.md`、`admin-web/src/AGENTS.md`)。
4. 更新约定时修改对应来源，其他文件只留指针。

## ⚠️ 数据库发布闸门(多次因此发布失败)

**生产库只执行 `database/migrations/VYYYYMMDDHHMMSS__lower-kebab.sql`。** 旧目录 `database/merchant|system|goods|seed|...` 是空库快照,生产永远不跑;在旧目录新增或修改 SQL 时**必须同批新增一份迁移**,否则 `auto-deploy.sh` 报 `[FAIL] 新增/修改旧目录快照 SQL 时必须同批新增 database/migrations/...` 中止发布。迁移目录无需登记 compose;快照副本可选。完整定义:HANDOFF 第 3 节「发布闸门」、`database/migrations/README.md`。

## 常用命令

```powershell
# Windows 代码交付检查，macOS 等价命令见 README「质量基线」
powershell -ExecutionPolicy Bypass -File scripts/check.ps1
#   1) backend 全量 php -l  2) shared 单测  3) admin-web build  4) client-app typecheck

# 单独跑后端纯逻辑单测(无需 vendor/Swoole)
php backend/shared/tests/run.php

# 单个 PHP 文件语法检查(服务实际跑 Docker,本机 PHP 仅用于 lint)
php -l backend/services/system-service/app/Controller/XxxController.php

# admin-web(管理后台,cwd 必须在 admin-web/)
cd admin-web; npm install; npm run dev      # http://localhost:5173,接口经网关 8081
cd admin-web; npm run build                 # vue-tsc --noEmit && vite build,要求零 TS 报错

# client-app(Expo 移动端)
cd client-app; npm run typecheck            # tsc --noEmit
cd client-app; npm start                    # expo start

# 全栈起服务:一律走 deploy/mtrip.sh,【不要直接敲 docker compose】
# —— 裸 `docker compose up -d` 只加载 yml+override,起不出 APP 孪生池(*-service-app),
#    而网关 conf 的 5 条 upstream 指向它们,nginx 启动期解析不到主机名会 [emerg] 退出并无限重启。
cd deploy; ./mtrip.sh start                 # 开发栈(自动补 .env);dev 模式固定合并 4 个 compose 文件
cd deploy; ./mtrip.sh build                 # 改 Dockerfile / 新增 composer 依赖时才用(up -d --build)
cd deploy; ./mtrip.sh restart goods-service # 开发期改后端代码后重启(约 2 秒,override 已挂载本地代码)
cd deploy; ./mtrip.sh restart goods-service-app   # 同一个服务的 APP 孪生要单独重启(/api/v1/app/* 走它)
cd deploy; ./mtrip.sh status                # 容器状态;./mtrip.sh health 探活 8 个服务 + 网关链路
# 网关会在 start/build 后自动刷新(容器 IP 变了不刷会全量 502/50200),无需手动 restart gateway

# 增量执行 SQL 到开发库(脚本幂等,不必 down -v 重建)
powershell -ExecutionPolicy Bypass -File scripts/db-apply.ps1 database/migrations/V20261026100000__merchant-support.sql
# 生产迁移(生产只跑 database/migrations/,见上方「数据库发布闸门」)
bash scripts/db-migrate.sh --validate; bash scripts/db-migrate.sh --status
# 彻底清库重来(会删数据):cd deploy; ./mtrip.sh clean; ./mtrip.sh build
```

后端 shared 测试使用 `php backend/shared/tests/run.php`，由 `tests/bootstrap.php` 提供 Hyperf 桩，无需 composer install。

## 环境约束(win32 / PowerShell)

- 命令分隔符用 `;`,**禁用 `&&`**(PowerShell 5.1)。
- 本机 PHP 只用于 `php -l` 语法检查,服务实际运行在 Docker;前端构建的 cwd 必须切到对应子目录。
- 网关对外端口是 **8081**(无签名 POST 返 401 属预期);容器内 MySQL 映射 3307、Redis 6380。

## 架构大图(需跨多文件才能看懂的部分)

**五端 + 网关 + 双库**。请求经 OpenResty 网关按路由前缀的**二级模块**分发到对应微服务:

- 路由前缀:管理端 `/api/v1/admin/{merchant|goods|order|finance|user|marketing|payment}/*`,移动端 `/api/v1/app/{模块}/*`。网关按 `{admin|app}` + 二级模块 map 到服务,路由表在 `deploy/openresty/conf.d/mtrip.conf`。
- 8 个 Hyperf 微服务(端口固定):system 9501 / user 9502 / goods 9503 / order 9504 / merchant 9505 / finance 9506 / marketing 9507 / payment 9508。`backend/shared`(composer 包 `mtrip/shared`)提供响应/JWT/RBAC/站点隔离/审计/加密。
- **工程范本唯一标准是 `backend/services/system-service`**(Controller/Model/Service、`#[Inject]`、验证、软删除、操作日志);业务五服务用 `Db::table` 直查不建 Model,新服务由现有服务整目录复制后改 6 处差异(见 HANDOFF 第 6 节「骨架复制法」)。

三条跨层强一致链(违反即返工,完整定义见 README「核心开发约定」/ 根 `AGENTS.md`):

1. **统一响应**:`{code, message, data}`,成功 `code=0`;分页 `data={list,total,page,pageSize}`(page/pageSize 默认 20 最大 200)。全码表 `backend/shared/src/Constants/ErrorCode.php`(40101/40102 未登录、40301/40302 无权限)。字段命名:**请求入参驼峰,列表行 snake_case 直出**(例外见 HANDOFF 第 4 节)。
2. **RBAC 权限键三处对齐**:后端写接口 `#[Permission('模块:菜单:按钮')]` ↔ 菜单种子 `database/seed/02-menu.sql` 的 `perm_key` ↔ 前端按钮 `v-perm` 同键。注解支持 `string|array` 多键任一匹配(`hasAnyPermission`)。改任一处必须三处同改。
3. **站点隔离**:`site_id=0` 超管全平台,其余强制本站点(`AdminContext::scopeSiteId`)。

**前端动态路由 ↔ 菜单强绑定**:`admin-web/src/router/dynamic.ts` 用 `import.meta.glob` 按菜单 `component` 字段解析 `views/{component}.vue` —— **新增页面目录必须与 `02-menu.sql` 的 component 字段完全一致**;未实现页面自动回退 `views/wip/index.vue`。前端页面代码模式(useTable / 弹窗表单 / StatusTag 等)见 HANDOFF 第 5 节,模板中**禁用 `as` 断言与 TS 类型标注**。多语言(vue-i18n,默认/fallback 均 en-US)规范见 `docs/guides/standards/README.md`。

需求以 `设计文档/*.docx` 为准(提取文本在 `docs/reference/`)。

## 工作方式

文档更新、验收范围和平台命令见 [README「质量基线」](README.md#质量基线)。
