#!/usr/bin/env bash
# 使用真实 Git 和临时仓库，替代外部 npm、数据库和容器操作。
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fixture="$(mktemp -d)" || exit 1
trap 'rm -rf -- "$fixture"' EXIT
export fixture GIT_CONFIG_GLOBAL="$fixture/gitconfig" TMPDIR="$fixture"
# 临时仓库模拟 Linux，避免 Windows 的自动换行转换干扰逐行断言。
git config --global core.autocrlf false
export PATH="$fixture/bin:$PATH" NPM=fake-npm
mkdir -p "$fixture/bin" "$fixture/src"
cd "$fixture/src"
git init -q -b dev
git config user.name test
git config user.email test@example.com
mkdir -p scripts deploy client-app client-shared backend/services/user-service/app/Controller/Admin
cp "$root/scripts/auto-deploy.sh" scripts/
echo old > client-app/version
echo shared > client-shared/index.ts
echo old > backend/services/user-service/app/version
media=merchant-web/src/views/rooms/components
mkdir -p "$media" admin-web
echo admin > "$media/RoomPanorama.vue"
echo floor > "$media/RoomFloorPlan.vue"
echo merchant > merchant-web/version
echo old > admin-web/version
printf 'deploy/web/\nclient-app/.env.local\nmerchant-web/.env.local\n' > .gitignore
printf '#!/bin/bash\nexit 0\n' > "$fixture/bin/flock"
cp "$fixture/bin/flock" "$fixture/bin/sleep"
cat > "$fixture/bin/fake-npm" <<'SH'
#!/bin/bash
set -eu
echo "$*" >> "$fixture/events"
test "$1" != ci || exit 0
test "$PWD" != "$fixture/live/client-app"
case "${PWD##*/}" in
    client-app)
        test "$(cat .env.local)" = local
        cmp ../client-shared/index.ts "$fixture/src/client-shared/index.ts"
        ;;
    admin-web)
        media=../merchant-web/src/views/rooms/components
        test "$(cat "$media/RoomPanorama.vue")" = "$(cat version)"
        test -s "$media/RoomFloorPlan.vue"
        if [ "${admin_only:-0}" = 1 ]; then
            test ! -e ../merchant-web/version
            test ! -e ../merchant-web/.env.local
            test ! -e ../client-shared
        fi
        ;;
    merchant-web) test -f version ;;
    *) exit 1 ;;
esac
mkdir -p dist/assets
cp version dist/index.html
echo fresh > dist/assets/new.js
SH
chmod +x "$fixture"/bin/*
cat > scripts/db-migrate.sh <<'SH'
set -eu
echo check >> "$fixture/events"
test "$(git -C "$(dirname "$0")" rev-parse HEAD)" = "$(git -C "$fixture/src" rev-parse HEAD)"
if [ ! -e "$fixture/ledger" ]; then
    echo apply >> "$fixture/events"
    touch "$fixture/ledger"
fi
SH
cat > deploy/mtrip.sh <<'SH'
set -eu
echo "$*" >> "$fixture/events"
case "$1" in
    prepare-images) test "$failure" != build ;;
    activate-images) echo new > "$fixture/image" ;;
    rollback-images) echo old > "$fixture/image" ;;
    health)
        if [ "$failure" = warming ] && [ ! -e "$fixture/first-probe" ]; then
            touch "$fixture/first-probe"
            echo 'gateway 502' >&2
            test "$MTRIP_HEALTH_RETRY" = 1 || echo '[FAIL] premature' >&2
            exit 1
        fi
        if [ "$failure" = health ] && grep -qx new deploy/web/client/index.html; then
            test "$MTRIP_HEALTH_RETRY" = 1 || echo '[FAIL] exhausted' >&2
            exit 1
        fi
        ;;
esac
SH
commit_source() {
    git -C "$fixture/src" add .
    git -C "$fixture/src" commit -qm "$1"
}
commit_source base
git clone -q . "$fixture/live"
cd "$fixture/live"
export failure=none
deploy() { bash scripts/auto-deploy.sh "$@" > "$fixture/out" 2>&1 || { cat "$fixture/out"; return 1; }; }
assert_absent() { if grep -Eq "$1" "$2"; then cat "$2"; exit 1; fi; }
svc="$fixture/src/backend/services/user-service"
mkdir -p "$svc"/{test,tests} "$fixture/src/backend/shared/tests"
touch "$svc/test/traveler.php" "$svc/tests/unit.php" "$fixture/src/backend/shared/tests/unit.php"
commit_source tests
deploy --dev
test -f backend/services/user-service/test/traveler.php
test ! -e "$fixture/events"
touch "$svc/app/Controller/Admin/Demo.php" "$svc/test/admin.php"
commit_source admin
deploy --dev --dry-run
grep -q '主池重启.*: user-service$' "$fixture/out"
assert_absent 'user-service-app|镜像重建.*user-service' "$fixture/out"
deploy --prod --skip-db --dry-run
grep -q '镜像重建.*: user-service$' "$fixture/out"
assert_absent 'user-service-app' "$fixture/out"

state=.git/mtrip-last-successful-deploy
base="$(git rev-parse HEAD)"
web=deploy/web/client
mkdir -p "$web/assets" "$fixture/src/backend/services/goods-service/config"
echo old > "$web/index.html"
echo before > "$web/assets/old.js"
echo panel > "$web/.user.ini"
echo panel > "$web/.htaccess"
echo old > "$fixture/image"
echo local > client-app/.env.local
echo new > "$fixture/src/client-app/version"
echo new > "$svc/app/version"
touch "$svc/Dockerfile" "$fixture/src/backend/services/goods-service/config/api.php"
commit_source mixed
assert_old() {
    test "$(git rev-parse HEAD)" = "$base"
    test "$(cat "$state")" = "$base"
    test "$(cat backend/services/user-service/app/version)" = old
    test "$(cat "$fixture/image")" = old
    test "$(cat "$web/index.html")" = old
    test "$(cat "$web/assets/old.js")" = before
    test ! -e "$web/assets/new.js"
    git diff --cached --exit-code
    grep -qx panel "$web/.user.ini"
    grep -qx panel "$web/.htaccess"
}
expect_failure() {
    failure="$1"
    if bash scripts/auto-deploy.sh --dev --apply-db > "$fixture/out" 2>&1; then exit 1; fi
    grep -q "$2" "$fixture/out" || { cat "$fixture/out"; exit 1; }
    assert_old
}
expect_failure build '镜像预构建失败'
test ! -e "$fixture/ledger"
grep -Fxq 'run build:web' "$fixture/events"
grep -Fxq 'prepare-images user-service user-service-app --dev' "$fixture/events"
assert_absent '^(check|apply|activate-images|health|restart)' "$fixture/events"
expect_failure health '已恢复切换前的版本'
test "$(grep -c '自动重试' "$fixture/out")" = 4
test "$(grep -Fxc '[FAIL] exhausted' "$fixture/out")" = 1
grep -Fxq 'rollback-images user-service user-service-app --dev' "$fixture/events"
test "$(grep -c '^restart goods-service goods-service-app --dev$' "$fixture/events")" = 2
test -e "$fixture/ledger"
failure=warming
bash scripts/auto-deploy.sh --dev --apply-db > "$fixture/out" 2> "$fixture/err"
grep -q 'gateway 502' "$fixture/out"
grep -q '第 1/5 次探活未通过' "$fixture/out"
grep -q '第 2 次探活通过' "$fixture/out"
assert_absent 'FAIL' "$fixture/out"
assert_absent 'FAIL|gateway 502' "$fixture/err"
test "$(grep -cx check "$fixture/events")" = 2
test "$(grep -cx apply "$fixture/events")" = 1
test "$(cat "$state")" = "$(git -C "$fixture/src" rev-parse HEAD)"
test "$(git rev-parse HEAD)" = "$(cat "$state")"
test "$(cat "$web/index.html")" = new
test "$(cat "$fixture/image")" = new
test -f "$web/assets/new.js"
test ! -e "$web/assets/old.js"
grep -qx panel "$web/.user.ini"
grep -qx panel "$web/.htaccess"
test "$(git worktree list --porcelain | grep -c '^worktree ')" = 1

# 只改共享源码也要重建消费者 H5，使用候选提交的内容，不单独构建共享目录。
echo updated > "$fixture/src/client-shared/index.ts"
commit_source client-shared-only
deploy --dev
grep -q '前端构建 .*: client-app$' "$fixture/out"
test "$(cat "$state")" = "$(git -C "$fixture/src" rev-parse HEAD)"

# 后台单独发布时只检出审核所需的组件，不构建商户端或复制其本机配置。
echo private > merchant-web/.env.local
echo admin > "$fixture/src/admin-web/version"
commit_source admin-only
admin_only=1 deploy --dev
grep -q '前端构建 .*: admin-web$' "$fixture/out"
grep -qx admin deploy/web/admin/index.html
test ! -e deploy/web/merchant/index.html

# 普通商户改动不牵连后台，两个共享组件各自变化时都要重建两端。
echo other > "$fixture/src/merchant-web/version"
commit_source merchant-only
deploy --dev --dry-run
grep -q '前端构建 .*: merchant-web$' "$fixture/out"
for component in RoomFloorPlan RoomPanorama; do
    echo changed >> "$fixture/src/$media/$component.vue"
    commit_source "$component"
    deploy --dev --dry-run
    grep -q '前端构建 .*: merchant-web admin-web$' "$fixture/out"
    if [ "$component" = RoomFloorPlan ]; then
        deploy --dev
        grep -qx other deploy/web/merchant/index.html
    fi
done
echo "auto-deploy 分类、跨端组件检出、构建中止、探活回退与重试测试通过"
