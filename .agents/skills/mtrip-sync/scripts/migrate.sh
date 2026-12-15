#!/usr/bin/env bash
# 仅在同步并检查 SQL 后调用。默认只读，--apply 先备份再运行标准迁移。
set -euo pipefail
fail() { echo "同步中止：$*" >&2; exit 1; }
[[ $# == 2 || ( $# == 3 && $3 == --apply ) ]] || fail "用法：migrate.sh OLD NEW [--apply]"
cd "$(git rev-parse --show-toplevel)"
old=$1
new=$2
[[ $old =~ ^[0-9a-f]{40}$ && $new =~ ^[0-9a-f]{40}$ ]] || fail "需要完整的提交哈希"
git merge-base --is-ancestor "$old" "$new" || fail "提交范围不是快进"
[[ $(git rev-parse HEAD) == "$new" ]] || fail "当前 HEAD 与同步结果不一致"

dir=database/migrations
git diff --quiet --no-renames --diff-filter=DMT "$old" "$new" -- "$dir/*.sql" ||
    fail "历史迁移有变动，请核对"
added=$(git diff --name-only --no-renames --diff-filter=A "$old" "$new" -- "$dir/*.sql")
if [[ -z $added ]]; then
    git diff --quiet "$old" "$new" -- 'database/*.sql' || fail "数据库 SQL 变动但缺少新增迁移"
    echo "本次无增量迁移，跳过数据库"
    exit 0
fi

# 固定本机 Docker 端点及本项目容器，避免继承远端或测试脚本的配置。
[[ -z ${DOCKER_HOST:-} ]] || fail "请先核对并取消 DOCKER_HOST 覆盖"
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
case "$endpoint" in unix:///*|npipe://*) ;; *) fail "Docker 端点不在本机" ;; esac
unset DOCKER_CONTEXT DOCKER MTRIP_REPO_ROOT MYSQL_ROOT_PASSWORD
export DOCKER_HOST="$endpoint" MYSQL_CONTAINER=mtrip-mysql-1
labels=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}/{{index .Config.Labels "com.docker.compose.service"}}' "$MYSQL_CONTAINER")
[[ $labels == mtrip/mysql ]] || fail "无法确认 Mtrip 开发库"

check_files() {
    [[ $(git rev-parse HEAD) == "$new" ]] || fail "提交已变化"
    local changes
    changes=$(git status --porcelain --untracked-files=all --ignored -- "$dir" database/init/01-schema-migrations.sql scripts/db-migrate.sh)
    [[ -z $changes ]] || fail "迁移输入存在本地变动：$changes"
}
check_files
migrate() { bash scripts/db-migrate.sh "$@"; }
migrate --validate
preview=$(migrate --dry-run) || { echo "$preview"; fail "预检失败"; }
printf '%s\n' "$preview"
# db-migrate.sh 会执行所有 PENDING，逐一核对文件名及总数后才允许写库。
count=0
while read -r state name; do
    [[ $state == PENDING ]] || continue
    grep -Fxq "$dir/$name" <<< "$added" || fail "还有本次范围外的待执行版本：$name"
    count=$((count + 1))
done <<< "$preview"
grep -Eq "版本对比完成: 已执行 [0-9]+，待执行 $count$" <<< "$preview" || fail "账本缺失或待执行数量不符"
if [[ $count == 0 || $# == 2 ]]; then exit 0; fi

umask 077
mkdir -p deploy/backups
git check-ignore -q deploy/backups/mtrip-sync.sql || fail "备份目录未被 Git 忽略"
backup=$(mktemp deploy/backups/mtrip-sync-XXXXXXXX)
echo "正在备份双库到 $backup"
docker exec "$MYSQL_CONTAINER" sh -c \
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --events --triggers --no-tablespaces --databases mtrip_system mtrip_business' > "$backup" || fail "双库备份失败，未执行迁移"
test -s "$backup" || fail "双库备份为空"
mv "$backup" "$backup.sql"
echo "双库备份完成：$backup.sql"
check_files
migrate
result=$(migrate --status) || { echo "$result"; fail "执行后复核失败"; }
echo "$result"
grep -Eq '版本对比完成: 已执行 [0-9]+，待执行 0$' <<< "$result" || fail "迁移未全部完成"
