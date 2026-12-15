---
name: mtrip-sync
description: 在 Mtrip 项目一键拉取当前 Git 分支的远端更新，并立即为本地开发 MySQL 执行这次新增的待执行迁移。用于「一键同步」「拉取并同步增量脚本」或显式调用 $mtrip-sync。只看差异、只拉代码、部署或历史补迁移时按用户限定范围操作。
---

# Mtrip 一键同步

在仓库根目录执行。调用 `$mtrip-sync` 即请求同步代码和本次本机增量，无需逐步确认。用户只要求查看时保持只读，只要求拉代码时跳过整个数据库步骤。不要推送、发布、改远端或重放初始化快照。

## 拉取当前分支

1. 记录 `git status --short --branch`、`git rev-parse HEAD`（下称 OLD）、上游和本地暂存、未暂存与未跟踪文件。遇到未完成的合并、变基、冲突或无上游先解决范围问题。按当前分支配置的 remote 和 merge ref 执行 `git fetch <remote> <merge-ref>`，成功后用 `git rev-parse FETCH_HEAD` 固定 NEW。不要假设远端叫 origin。
2. 用 `git rev-list --left-right --count OLD...NEW` 核对。远端无新提交则保留本地领先提交，若需要续办上次中断的迁移，按下节核实原范围，否则结束。分叉时报告两侧提交，未经授权不变基或合并。可快进时用 `git diff --name-status --no-renames OLD NEW` 检查交叉改动、数据库和执行工具变化。
3. 执行 `git merge --ff-only --no-overwrite-ignore NEW`。若同文件有未暂存改动，先确认修改互不冲突，暂存区为空时可加 `--autostash`。有暂存内容时保留暂存边界，必要时仅保存到本次专用的命名 stash 并按对象 ID 用 `git stash apply --index` 恢复。不要覆盖未跟踪文件或操作已有 stash。核实 HEAD 等于 NEW、原改动和暂存状态均恢复且无冲突。即使 Git 返回成功也检查 autostash 恢复提示。恢复失败时保留副本并暂停迁移。

## 立即同步本机增量

- 比对 OLD 到 NEW。没有新增迁移时不连接数据库。旧快照单独变化、历史迁移修改或删除均需报告。上次拉取中断时，只有在确认原始 OLD、NEW 和当前授权仍覆盖该范围后，才用原范围续办。
- 按 [迁移规范](../../../database/migrations/README.md) 和 [本机启动指南](../../../docs/guides/setup/启动开发指南.md) 逐个阅读新增 SQL，以及本次变动的迁移工具和本 Skill 脚本。遇到删表、删列、批量删数据、外部操作或专项恢复要求，先核实风险和授权。不要执行任意新脚本、修改账本或放开倒序。
- 确认 Docker 指向本机开发环境，记录原先运行的 Mtrip 容器。若本项目已有的开发 MySQL 已停止，先启动该容器并等待可连接，避免新建空库。用下方命令预检，把 OLD、NEW 替换为完整提交哈希。

  ```bash
  bash .agents/skills/mtrip-sync/scripts/migrate.sh OLD NEW
  ```

- 仅在预检成功且有待执行版本时，短暂停止本机正在写库的 Mtrip 业务服务（包括 App 池），保留 MySQL 和 Redis。立即执行同一命令加 `--apply`。脚本复查版本范围、备份双库、调用项目迁移工具并复核账本。备份或预检失败且尚未写库时恢复原有服务。SQL 失败时保留备份，核对实际结构和账本，勿自动重试或启动不兼容的服务。
- 成功后恢复本次调整前的运行状态，核对 MySQL 和原运行服务健康情况。报告分支、提交范围、本地改动、迁移执行或跳过原因、备份路径和未恢复项。若有阻塞，区分代码与数据库各自的完成状态。
