# AGENTS.md(路由表,不承载正文)

本文件只做路由与硬约束。所有规范/约定的**唯一事实源**是下表指向的现有文档,不要在此复制正文。

## 上下文路由

| 需要什么 | 去哪里 |
|---|---|
| 接手已有任务 | 在 [HANDOFF](docs/plans/HANDOFF.md) 按模块、任务号或标题定位相关段落，先核对当前状态 |
| 规范和约定的完整索引 | [README.md「文档索引」一节](README.md) |
| 项目进度 / 各模块状态 | [docs/plans/README.md](docs/plans/README.md) |
| 任务需求依据 / 项目知识库(缺失不阻塞) | [docs/guides/standards/知识库关联开发规范.md](docs/guides/standards/知识库关联开发规范.md) |
| 后端开发约定与代码范本 | HANDOFF.md 第 4 节(另见 `backend/services/AGENTS.md`) |
| 消费者微信小程序、共享代码及旧版 App 兼容 | 先读[消费者微信小程序开发规范](docs/guides/standards/消费者微信小程序开发规范.md)，阶段范围与验收见[执行计划](docs/plans/26-微信小程序执行计划.md) |
| 前端页面代码模式 | HANDOFF.md 第 5 节(另见 `admin-web/src/AGENTS.md`) |
| 环境搭建 / 启动 / 常见问题 | [docs/guides/setup/启动开发指南.md](docs/guides/setup/启动开发指南.md) |

## 五条硬约定(违反即返工,完整定义见 README「核心开发约定」)

1. **统一响应结构**:`{code, message, data}`,成功 `code=0`;分页 `data={list,total,page,pageSize}`。错误码表:`backend/shared/src/Constants/ErrorCode.php`。
2. **Permission 注解键与菜单种子一致**:写接口 `#[Permission('...')]` 的键必须与 `database/seed/02-menu.sql` 的 perm_key 对齐;前端按钮用 `v-perm` 同键防护。
3. **站点隔离**:`site_id=0` 超管全平台,其余强制本站点(`AdminContext::scopeSiteId`);新页面目录必须与菜单 component 字段完全一致。
4. **生产只跑 `database/migrations/VYYYYMMDDHHMMSS__lower-kebab.sql`**:在旧快照目录(`database/merchant|system|seed|...`)新增或修改 SQL 必须同批新增迁移,否则 `auto-deploy.sh` 直接中止发布。定义见 HANDOFF 第 3 节「发布闸门」与 `database/migrations/README.md`。
5. **消费者多端兼容**：Android、iOS App 持续维护。新增或修改后端组件、共享服务、接口及数据结构时，必须保证已发布 App 无需升级仍可使用。微信专属参数和流程不得强加给旧端，破坏性变更另开版本并保留旧接口。交付前按影响范围回归 Android、iOS 和微信小程序，逐端记录结果及未验证项。

## 工作方式

按任务读取上表相关章节。文档更新和验收范围见 [README「质量基线」](README.md#质量基线)。历史任务的指令和授权仅适用于当次任务。
