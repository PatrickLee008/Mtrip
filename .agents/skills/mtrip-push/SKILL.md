---
name: mtrip-push
description: 在 Mtrip 中先同步上游及本机增量，再检查、提交本地改动并推送当前上游分支。仅用于用户调用 $mtrip-push 或明确要求提交并推送的任务。仅拉取、仅本地提交、查看状态、创建或修改 Skill 时不执行推送。
---

# Mtrip 同步、提交并推送

在仓库根目录工作。直接调用 `$mtrip-push` 表示本次要求执行完整流程。用户明确限定的文件、提交或只预览等范围优先。无须对已授权的常规步骤反复确认。不要推送其他分支或标签、强推、绕过钩子、创建 PR 或执行部署。

## 同步

1. 检查 `git status --short --branch -uall`、暂存和未暂存差异、当前分支与上游。记录 `git for-each-ref --format='%(upstream:remotename) %(upstream:remoteref)' "$(git symbolic-ref HEAD)"` 返回的 REMOTE 和 REF。没有明确上游时不猜目标。
2. 若钩子需要 Git LFS 而 PATH 缺失，本机可在相关 Git 命令所在的 shell 临时执行 `export PATH="$PATH:/Applications/GitHub Desktop.app/Contents/Resources/app/git/libexec/git-core"` 并用 `git lfs version` 核实。保留仓库配置和钩子。
3. 按 [mtrip-sync](../mtrip-sync/SKILL.md) 完成快进、恢复改动与本次新增迁移，记录其 NEW（本次抓取的远端提交）为 BASE。同步阶段只读远端。若分叉、冲突、迁移或服务恢复尚未解决，保留现场并停止提交与推送。若同步改动了本 Skill 或辅助脚本，执行前重新核对变化。

## 确定内容并验收

- 复核 `git log --oneline BASE..HEAD` 及各提交的实际内容。推送会包含所有领先提交，包括后来删除的文件历史。若已有提交超出授权，先厘清范围。没有文件改动但有已授权的领先提交时，验证后直接推送。两者都没有则报告已同步，不创建空提交。
- 默认纳入本次明确可交付的本地源码、测试、文档和配套文件。逐一审查新文件、删除和暂存内容，排除凭据、真实环境配置、备份、构建产物、临时文件与无关工作。不同任务混杂且无法确定范围时集中询问。不要用 `git add .` 或 `git add -A`。按明确路径或分块暂存，保护用户原有的部分暂存和范围外改动。已有无关暂存时可用 `git commit --only -- <路径>` 仅提交已完整审查的文件，注意该命令会取这些路径的工作区内容。
- 按 [README 质量基线](../../../README.md#质量基线) 验证实际要交付的内容。代码变更跑完整基线和相关专项，纯文档或规则变更核对差异与引用。若工作区混有范围外改动，确保验证针对拟提交版本。按 `git diff --cached --check` 和实际差异核查暂存结果。涉及 SQL 时对整个待推送范围检查 [迁移规则](../../../database/migrations/README.md)，运行 `bash scripts/db-migrate.sh --validate`。旧快照变动必须配套新增增量，不能修改历史迁移或用快照充当迁移。不要因推送而额外执行本地新写的 SQL。
- 验收通过后按项目风格生成概括实际改动的提交说明，用 `git commit` 提交。用 `git rev-parse HEAD` 固定 TIP，核对 `git log --oneline BASE..TIP`、`git diff --check BASE TIP` 和完整差异。检查失败或内容不符时不推送。

## 推送与核实

仅在本次明确要求推送且上述核对通过后运行。用同步时记录的远端名、完整目标引用、远端和本地的完整哈希替换四个占位符。

```bash
bash .agents/skills/mtrip-push/scripts/push.sh REMOTE REF BASE TIP
```

脚本只向指定上游执行一次普通推送，并读取远端确认结果。远端变化、拒绝或网络异常时，先查目标引用，保留本地提交，不自动变基、改写提交或循环推送。最后运行 `git status --short --branch`，说明同步和迁移结果、验收、提交摘要与哈希、远端核实结果及剩余改动。区分本地已提交、推送未确认和已核实成功。
