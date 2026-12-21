#!/usr/bin/env bash
#
# Mtrip 自动化部署:拉取当前分支 → 按「哪个项目变了」精准重构建/重启。
# ------------------------------------------------------------------
# 设计目标(与 deploy/docker-compose.app-pool.yml 的双实例池配套):
#   - 前端先在候选目录构建，服务就绪后更新 deploy/web/ 下的对应站点
#   - client-app 和 merchant-app 通过 npm run build:web 导出 H5
#       * 两个移动端都只发 【H5 网页版】。iOS/Android 的 EAS build 与商店提审【刻意不做】:
#         提审是不可回退的对外动作,不适合放进 cron 自动流程,仍走人工。
#   - 后端服务有变更 → 经 deploy/mtrip.sh 精准重启
#       * 改动【全部落在 Controller/{Admin,Merchant,Supplier}】→ 只重启主池,APP 池零打断
#       * 触碰 Controller/App 或服务共享代码(Model/Service/Middleware/config)或 backend/shared
#         → 视为波及 APP,【同步重启 <svc>-app 孪生】并高亮原因(正确性优先)
#       * 开发栈挂载 app/、config/、shared/src。测试目录跳过，启动文件等变更重建镜像
#       * --prod 栈不挂载源码:上述所有重启一律改为重建镜像(restart 只会重跑旧镜像)
#   - 网关配置(deploy/openresty/**)有变更 → 重启网关
#   - 生产模式每次拉取后对比 schema_migrations,先执行 database/migrations/ 的待执行版本
#       * 新迁移必须命名 VYYYYMMDDHHMMSS__lower-kebab.sql,成功后记录 SHA-256/Git/执行节点/耗时
#       * 历史版本被改写、删除、重号或上次执行失败时立即阻断发布
#       * 旧目录快照 SQL(新增或修改)必须同批新增 database/migrations/ 版本,否则阻断(快照不进生产)
#   - Dockerfile / composer.* 变更自动重建镜像，.env / Compose 变更仍需人工核对
#
# 安全策略(ff-only):工作区必须干净;只允许快进合并;分叉或有本地改动即中止,绝不覆盖。
#
# 用法:
#   scripts/auto-deploy.sh [--dry-run] [--branch <name>] [--apply-db|--skip-db] [--no-app-sync] [--dev|--prod]
#   scripts/auto-deploy.sh [--dry-run] <target> [target...]
#
# 模式:命令行 --dev/--prod 优先;未指定时取 deploy/.env 的 MTRIP_DEPLOY_MODE=dev|prod,未配置为 dev。
# 生产服务器建议在 deploy/.env 写 MTRIP_DEPLOY_MODE=prod,cron 与手工执行都不会因漏带参数降级为开发栈。
#
# 强制发布 target(跳过 fetch/merge/变更判断,也不要求工作区干净):
#   admin-web|merchant-web|supplier-web  直接构建并发布静态文件
#   client-app|client|h5                 直接构建并发布移动端 H5 到 deploy/web/client/
#   merchant-app|merchant-h5             直接构建并发布商户移动端 H5 到 deploy/web/merchant-h5/
#   system-service|user-service|...      直接重启对应后端主池服务
#   system-service-app|user-service-app  直接重启 APP 孪生服务
#   gateway|openresty                    直接重启网关
#   database|db|mysql                    立即对比并执行待执行迁移
#   (mobile|native 不是有效目标,只会提示「原生发版走人工 EAS」)
#
# 示例:
#   scripts/auto-deploy.sh admin-web
#   scripts/auto-deploy.sh client-app
#   scripts/auto-deploy.sh merchant-app
#   scripts/auto-deploy.sh goods-service goods-service-app gateway
#
# cron 示例(每 5 分钟,避开整点):
#   3,8,13,18,23,28,33,38,43,48,53,58 * * * * cd /path/to/MTrip && \
#     scripts/auto-deploy.sh --prod >> /var/log/mtrip-deploy.log 2>&1
#
# 环境变量:
#   DOCKER   docker 命令(无权限时设 "sudo docker",会透传给 mtrip.sh)
#   NPM      npm 命令(默认 npm)
#   MYSQL_CONTAINER / MYSQL_ROOT_PASSWORD / MYSQL_MIGRATION_LOCK_TIMEOUT  迁移连接配置
#   MTRIP_DEPLOY_STATE_FILE  上次完整发布成功的 commit 记录(默认 .git/mtrip-last-successful-deploy)

if [ -z "${BASH_VERSION:-}" ]; then exec bash "$0" "$@"; fi
set -uo pipefail

# ---------- 参数 ----------
DRY_RUN=0
APPLY_DB=0
SKIP_DB=0
NO_APP_SYNC=0
PROD=""   # 空 = 命令行未指定,稍后取 deploy/.env 的 MTRIP_DEPLOY_MODE
BRANCH_OVERRIDE=""
FORCE_TARGETS=""
prev=""
for arg in "$@"; do
    case "$arg" in
        --dry-run)     DRY_RUN=1 ;;
        --apply-db)    APPLY_DB=1 ;;
        --skip-db)     SKIP_DB=1 ;;
        --no-app-sync) NO_APP_SYNC=1 ;;
        --prod)        PROD=1 ;;
        --dev)         PROD=0 ;;
        --branch)      : ;;
        --branch=*)    BRANCH_OVERRIDE="${arg#*=}" ;;
        -h|--help)     grep -E '^#( |$)' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *)
            if [ "$prev" = "--branch" ]; then
                BRANCH_OVERRIDE="$arg"  # 兼容 --branch xxx
            else
                FORCE_TARGETS="$FORCE_TARGETS $arg"
            fi
            ;;
    esac
    prev="$arg"
done

[ "$APPLY_DB" -eq 0 ] || [ "$SKIP_DB" -eq 0 ] || { echo "--apply-db 与 --skip-db 不能同时使用" >&2; exit 2; }

# ---------- 常量 ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT" || exit 1

# 模式优先级:命令行 --dev/--prod > deploy/.env 的 MTRIP_DEPLOY_MODE > dev(与 mtrip.sh 一致)
MODE_SOURCE="命令行参数"
if [ -z "$PROD" ]; then
    cfg_mode="$( { grep -E '^[[:space:]]*MTRIP_DEPLOY_MODE=' deploy/.env 2>/dev/null || true; } | tail -n 1 | cut -d= -f2- | tr -d '\r"'"'"' ')"
    case "$cfg_mode" in
        prod) PROD=1; MODE_SOURCE="deploy/.env MTRIP_DEPLOY_MODE" ;;
        dev)  PROD=0; MODE_SOURCE="deploy/.env MTRIP_DEPLOY_MODE" ;;
        "")   PROD=0; MODE_SOURCE="默认值" ;;
        *)    echo "deploy/.env 的 MTRIP_DEPLOY_MODE 只能是 dev 或 prod(当前:$cfg_mode)" >&2; exit 2 ;;
    esac
fi
# 生产发布默认先迁移；--skip-db 仅用于已由外部 DBA 流程完成迁移的应急场景。
[ "$PROD" -eq 0 ] || [ "$SKIP_DB" -eq 1 ] || APPLY_DB=1
MTRIP="$REPO_ROOT/deploy/mtrip.sh"
DOCKER="${DOCKER:-docker}"
NPM="${NPM:-npm}"
LOCK_FILE="/tmp/mtrip-auto-deploy.lock"
DEPLOY_STATE_FILE="${MTRIP_DEPLOY_STATE_FILE:-$REPO_ROOT/.git/mtrip-last-successful-deploy}"

# 前端工程清单(含移动端 H5)。发布目录与构建脚本由下面两个映射函数给出。
FE_WEBS="admin-web merchant-web supplier-web client-app merchant-app"
# 后台 RoomReviewMedia 直接引用的商户端源码，变更判定与临时检出共用此清单。
ADMIN_ROOM_MEDIA=(
    merchant-web/src/views/rooms/components/RoomPanorama.vue
    merchant-web/src/views/rooms/components/RoomFloorPlan.vue
)

# 工程名 -> deploy/web/ 下的发布目录名(网关挂载源,见 docker-compose.yml)
# 三个管理端是 <名>-web 去掉后缀;client-app 的目录刻意叫 client(与网关 root 一致);
# merchant-app 叫 merchant-h5,与 merchant-web 的 deploy/web/merchant/ 区分
web_dist_dir() {
    case "$1" in
        client-app)   echo "client" ;;
        merchant-app) echo "merchant-h5" ;;
        *)            echo "${1%-web}" ;;
    esac
}

# 工程名 -> package.json 里的构建脚本名
# 两个 Expo 移动端用 build:web(= expo export -p web),刻意不叫 build 以免与原生 EAS build 混淆
web_build_script() {
    case "$1" in
        client-app|merchant-app) echo "build:web" ;;
        *)                       echo "build" ;;
    esac
}
# 与 deploy/mtrip.sh 的业务服务清单保持一致
BUSINESS_SERVICES=(
    system-service user-service goods-service order-service
    merchant-service finance-service marketing-service payment-service
)
# 同时服务管理端与 APP 端的共享服务(有 -app 孪生)
APP_SERVING="system-service user-service goods-service order-service marketing-service merchant-service"

# mtrip.sh 模式透传
# 始终显式传递,避免 mtrip.sh 再读一次配置得出不同结论
MODE_FLAG="--dev"
[ "$PROD" -eq 1 ] && MODE_FLAG="--prod"

# ---------- 输出 ----------
if [ -t 1 ]; then
    C_RED=$'\033[31m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_CYAN=$'\033[36m'; C_OFF=$'\033[0m'
else
    C_RED=''; C_GREEN=''; C_YELLOW=''; C_CYAN=''; C_OFF=''
fi
ts()    { date '+%Y-%m-%d %H:%M:%S'; }
info()  { echo "${C_CYAN}[$(ts)] ==>${C_OFF} $*"; }
ok()    { echo "${C_GREEN}[$(ts)] [OK]${C_OFF} $*"; }
warn()  { echo "${C_YELLOW}[$(ts)] [WARN]${C_OFF} $*"; }
fail()  { echo "${C_RED}[$(ts)] [FAIL]${C_OFF} $*" >&2; }
die()   { fail "$*"; exit 1; }

# ---------- 单实例锁(防 cron 叠跑) ----------
exec 9>"$LOCK_FILE" || die "无法打开锁文件 $LOCK_FILE"
if ! flock -n 9; then
    warn "已有一个 auto-deploy 在运行(锁 $LOCK_FILE),本次跳过"
    exit 0
fi

# ---------- 前置检查 ----------
command -v git >/dev/null 2>&1 || die "未安装 git"
git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$REPO_ROOT" \
    || git config --global --add safe.directory "$REPO_ROOT" 2>/dev/null || true

# 工作区洁净判断(排除 deploy/web —— 那是【发布目标】不是源码)
# 为什么必须排除:deploy/web/<app>/index.html 占位页是被 git 跟踪的,
# 每次发布都会被构建产物覆盖 → git status 永远非空 → 下面的 ff-only 洁净门禁
# 会从「第一次发布之后」开始把每一次 cron 自动部署都判为脏工作区而中止。
workspace_status() { git status --porcelain -- . ':!deploy/web' 2>/dev/null; }

CHANGED=""
if [ -n "$FORCE_TARGETS" ]; then
    info "强制发布目标:$FORCE_TARGETS  仓库:$REPO_ROOT  模式:${MODE_FLAG#--}(${MODE_SOURCE})  dry-run:$DRY_RUN"
    warn "强制发布模式:跳过 git fetch/merge/落后检查,直接使用当前工作区内容"
    if [ -n "$(workspace_status)" ]; then
        warn "当前工作区有未提交改动;强制发布会把这些本地内容一并用于构建/重启:"
        workspace_status
    fi
else
    CUR_BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
    BRANCH="${BRANCH_OVERRIDE:-$CUR_BRANCH}"
    [ -n "$BRANCH" ] && [ "$BRANCH" != "HEAD" ] || die "无法确定当前分支(HEAD 游离?),请用 --branch 指定并先 checkout"
    # ff-only 只能把「当前所在分支」快进到其远端;--branch 必须与当前分支一致,否则要求先 checkout
    if [ "$BRANCH" != "$CUR_BRANCH" ]; then
        die "当前分支是 $CUR_BRANCH,但要求部署 $BRANCH。请先 git checkout $BRANCH 再运行(ff-only 不跨分支合并)"
    fi
    info "目标分支:$BRANCH  仓库:$REPO_ROOT  模式:${MODE_FLAG#--}(${MODE_SOURCE})  dry-run:$DRY_RUN"

    # 工作区必须干净(ff-only 前提,绝不覆盖本地改动;deploy/web 发布产物不算)
    dirty="$(workspace_status)" || die "无法检查 Git 工作区"
    if [ -n "$dirty" ]; then
        fail "工作区有未提交改动,按 ff-only 策略中止(避免覆盖本地)。清理后重试:"
        workspace_status >&2
        exit 1
    fi

    # ---------- 拉取(fetch + 判断是否落后 + 快进) ----------
    info "git fetch origin $BRANCH ..."
    git fetch --quiet origin "$BRANCH" || die "git fetch 失败"

    if ! git rev-parse --verify --quiet "origin/$BRANCH" >/dev/null; then
        die "远端不存在 origin/$BRANCH"
    fi
    AHEAD="$(git rev-list --count "origin/$BRANCH..HEAD" 2>/dev/null || echo 0)"
    BEHIND="$(git rev-list --count "HEAD..origin/$BRANCH" 2>/dev/null || echo 0)"

    if [ "$AHEAD" -gt 0 ]; then
        die "本地领先/分叉 origin/$BRANCH 共 $AHEAD 个提交,ff-only 无法处理,请人工核对(绝不 reset)"
    fi
    BEFORE="$(git rev-parse HEAD)"
    if [ "$BEHIND" -eq 0 ]; then
        AFTER="$BEFORE"
        info "代码已是最新；检查上次成功发布点与数据库迁移账本"
    else
        AFTER="$(git rev-parse "origin/$BRANCH")" || die "读取目标版本失败"
        git merge-base --is-ancestor "$BEFORE" "$AFTER" || die "目标版本无法快进"
        info "落后 $BEHIND 个提交，预构建与迁移成功后再切换源码"
    fi

    # ---------- 变更文件清单 ----------
    # Git 快进不等于发布成功。迁移/构建失败时不推进此标记，下次 cron 仍会重放发布动作。
    DIFF_BASE="$BEFORE"
    if [ -f "$DEPLOY_STATE_FILE" ]; then
        IFS= read -r LAST_DEPLOYED < "$DEPLOY_STATE_FILE" || true
        [[ "${LAST_DEPLOYED:-}" =~ ^[0-9a-f]{40}$ ]] || die "发布状态文件损坏: $DEPLOY_STATE_FILE"
        git rev-parse --verify --quiet "${LAST_DEPLOYED}^{commit}" >/dev/null \
            || die "发布状态记录的 commit 不存在: $LAST_DEPLOYED"
        git merge-base --is-ancestor "$LAST_DEPLOYED" "$AFTER" \
            || die "上次成功发布点不在目标提交祖先链上，请人工核对: $LAST_DEPLOYED"
        DIFF_BASE="$LAST_DEPLOYED"
    elif [ "$DRY_RUN" -eq 0 ]; then
        # 首次启用时先把拉取前的提交记为基线；即使本轮随后失败，下轮也不会丢失发布范围。
        state_dir="$(dirname "$DEPLOY_STATE_FILE")"
        state_tmp="${DEPLOY_STATE_FILE}.tmp.$$"
        mkdir -p "$state_dir" || die "无法创建发布状态目录: $state_dir"
        printf '%s\n' "$BEFORE" > "$state_tmp" \
            && mv -f "$state_tmp" "$DEPLOY_STATE_FILE" \
            || die "无法初始化发布成功点: $DEPLOY_STATE_FILE"
        ok "首次启用发布状态记录，基线: $(git rev-parse --short "$BEFORE")"
    fi
    CHANGED="$(git -c core.quotePath=false diff --no-renames --name-only "$DIFF_BASE" "$AFTER")" || die "读取变更失败"
    if [ -n "$CHANGED" ]; then
        info "待发布范围 $(git rev-parse --short "$DIFF_BASE")..$(git rev-parse --short "$AFTER")，共 $(echo "$CHANGED" | wc -l | tr -d ' ') 个文件"
        # 先过滤，避免同批测试让纯管理端改动误触发 APP 池。移动文件仍按删除和新增分别判断。
        CHANGED="$(printf '%s\n' "$CHANGED" | awk '!/^backend\/(services\/[^\/]+|shared)\/tests?\//')" || die "过滤测试路径失败"
    elif [ "$APPLY_DB" -eq 0 ] && [ "$BEFORE" = "$AFTER" ]; then
        ok "代码与上次成功发布点一致，无需部署"
        exit 0
    fi

    # 生产 SQL 只走统一迁移目录；旧快照(新增或修改)只供空库初始化，必须由同批版本迁移承载生产变更。
    MIGRATION_ORIGIN_VIOLATIONS="$(
        git diff --find-renames=50% --find-copies=50% --find-copies-harder --name-status \
            "$DIFF_BASE" "$AFTER" -- database \
        | awk -F '\t' '$1 ~ /^[RC][0-9]+$/ && $3 ~ /^database\/migrations\/.*\.sql$/ && $2 !~ /^database\/migrations\// { print $2 " -> " $3 }'
    )"
    [ -z "$MIGRATION_ORIGIN_VIOLATIONS" ] \
        || die "禁止将旧初始化快照 rename/copy 为生产迁移；请编写最小增量 SQL:$MIGRATION_ORIGIN_VIOLATIONS"

    NEW_DB_FILES="$(git diff --diff-filter=A --name-only "$DIFF_BASE" "$AFTER" | awk '/^database\/.*\.sql$/')"
    NEW_VERSIONED_DB_FILES="$(printf '%s\n' "$NEW_DB_FILES" | awk '/^database\/migrations\/.*\.sql$/')"
    SNAPSHOT_DB_FILES="$(printf '%s\n' "$CHANGED" | awk '/^database\/.*\.sql$/ && !/^database\/migrations\//')"
    if printf '%s\n' "$NEW_DB_FILES" | grep -qxF 'database/init/01-schema-migrations.sql'; then
        SNAPSHOT_DB_FILES="$(printf '%s\n' "$SNAPSHOT_DB_FILES" | grep -vxF 'database/init/01-schema-migrations.sql' || true)"
    fi
    if [ -n "$SNAPSHOT_DB_FILES" ] && [ -z "$NEW_VERSIONED_DB_FILES" ]; then
        die "新增/修改旧目录快照 SQL 时必须同批新增 database/migrations/VYYYYMMDDHHMMSS__lower-kebab.sql(快照只在空库初始化执行，生产只跑迁移):$SNAPSHOT_DB_FILES"
    fi
fi

# ---------- 分类(累积到集合) ----------
FE_BUILD=""        # 待构建前端(admin-web ...)
MAIN_RESTART=""    # 待重启主池服务
APP_RESTART=""     # 待重启 APP 孪生
REBUILD=""         # 待 build(镜像重建)的服务
GATEWAY_ACTION=""  # ""|restart
DB_FILES=""
DB_REQUESTED=0
NOTE_MOBILE=0
NEED_STACK_UP=0    # .env / compose 变更 -> 需 mtrip.sh start/build 重建容器

add() { case " $2 " in *" $1 "*) : ;; *) eval "$3=\"\${$3} $1\"";; esac; }  # 去重追加:add <item> "$SET" SETVAR

# 该 svc 的本次改动是否波及 APP(命中非 Admin/Merchant/Supplier 控制器的任何文件)
svc_touches_app() {
    local svc="$1" f
    while IFS= read -r f; do
        case "$f" in
            backend/services/"$svc"/*) ;;
            *) continue ;;
        esac
        case "$f" in
            backend/services/"$svc"/app/Controller/Admin/*|\
            backend/services/"$svc"/app/Controller/Merchant/*|\
            backend/services/"$svc"/app/Controller/Supplier/*) ;;  # 纯管理端,不算
            *) return 0 ;;  # App 控制器 or Model/Service/Middleware/config 等共享代码
        esac
    done <<< "$CHANGED"
    return 1
}
is_business_service() {
    local service
    for service in "${BUSINESS_SERVICES[@]}"; do
        [ "$service" = "$1" ] && return 0
    done
    return 1
}
is_app_serving() { case " $APP_SERVING " in *" $1 "*) return 0 ;; esac; return 1; }

if [ -n "$FORCE_TARGETS" ]; then
    INVALID_TARGETS=""
    for target in $FORCE_TARGETS; do
        target="${target#./}"
        target="${target%/}"
        case "$target" in
            admin|admin-web)         add admin-web    "$FE_BUILD" FE_BUILD ;;
            merchant|merchant-web)   add merchant-web "$FE_BUILD" FE_BUILD ;;
            supplier|supplier-web)   add supplier-web "$FE_BUILD" FE_BUILD ;;
            gateway|openresty)       GATEWAY_ACTION="restart" ;;
            database|db|mysql)
                [ "$SKIP_DB" -eq 0 ] || die "$target 与 --skip-db 冲突"
                DB_REQUESTED=1
                APPLY_DB=1
                ;;
            client-app|client|h5)    add client-app "$FE_BUILD" FE_BUILD; NOTE_MOBILE=1 ;;
            merchant-app|merchant-h5) add merchant-app "$FE_BUILD" FE_BUILD; NOTE_MOBILE=1 ;;
            mobile|native)
                warn "$target:iOS/Android 原生商店发版不在本脚本范围(需人工 EAS build + 提审)"
                warn "  若你要发的是 H5 网页版,请用:scripts/auto-deploy.sh client-app 或 merchant-app"
                ;;
            backend/services/*)
                s="${target#backend/services/}"
                s="${s%%/*}"
                if [ -d "$REPO_ROOT/backend/services/$s" ]; then
                    add "$s" "$MAIN_RESTART" MAIN_RESTART
                else
                    INVALID_TARGETS="$INVALID_TARGETS $target"
                fi
                ;;
            *-service-app)
                s="${target%-app}"
                if is_app_serving "$s"; then
                    add "$target" "$APP_RESTART" APP_RESTART
                else
                    INVALID_TARGETS="$INVALID_TARGETS $target"
                fi
                ;;
            *-service)
                if [ -d "$REPO_ROOT/backend/services/$target" ]; then
                    add "$target" "$MAIN_RESTART" MAIN_RESTART
                else
                    INVALID_TARGETS="$INVALID_TARGETS $target"
                fi
                ;;
            *)
                INVALID_TARGETS="$INVALID_TARGETS $target"
                ;;
        esac
    done
    [ -z "$INVALID_TARGETS" ] || die "未知强制发布目标:$INVALID_TARGETS"
else
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        case "$f" in
            admin-web/*)     add admin-web    "$FE_BUILD" FE_BUILD ;;
            merchant-web/*)
                add merchant-web "$FE_BUILD" FE_BUILD
                for component in "${ADMIN_ROOM_MEDIA[@]}"; do
                    if [ "$f" = "$component" ]; then add admin-web "$FE_BUILD" FE_BUILD; fi
                done
                ;;
            supplier-web/*)  add supplier-web "$FE_BUILD" FE_BUILD ;;
            # H5 网页版自动构建发布;原生商店发版仍需人工(NOTE_MOBILE 只用于末尾提醒)
            client-app/*|client-shared/*) add client-app "$FE_BUILD" FE_BUILD; NOTE_MOBILE=1 ;;
            merchant-app/*)  add merchant-app "$FE_BUILD" FE_BUILD; NOTE_MOBILE=1 ;;

            backend/shared/*)
                # 影响所有业务服务 + 所有孪生
                for s in "${BUSINESS_SERVICES[@]}"; do
                    add "$s" "$MAIN_RESTART" MAIN_RESTART
                done
                for s in $APP_SERVING; do add "${s}-app" "$APP_RESTART" APP_RESTART; done
                case "$f" in
                    backend/shared/src/*) ;;
                    *) for s in "${BUSINESS_SERVICES[@]}"; do
                        add "$s" "$REBUILD" REBUILD
                        is_app_serving "$s" && add "${s}-app" "$REBUILD" REBUILD
                    done ;;
                esac
                ;;

            backend/services/*/*)
                # 只处理已登记服务下的文件，跳过 services 根目录文档及非服务目录。
                s="${f#backend/services/}"
                s="${s%%/*}"
                is_business_service "$s" || continue
                # 开发栈只挂载 app/、config/。镜像和依赖文件始终需要重建。
                case "$f" in
                    */Dockerfile|*/composer.json|*/composer.lock) ;;
                    backend/services/"$s"/app/*|backend/services/"$s"/config/*)
                        add "$s" "$MAIN_RESTART" MAIN_RESTART
                        if is_app_serving "$s" && svc_touches_app "$s"; then
                            add "${s}-app" "$APP_RESTART" APP_RESTART
                        fi
                        continue
                        ;;
                esac
                add "$s" "$REBUILD" REBUILD
                is_app_serving "$s" && add "${s}-app" "$REBUILD" REBUILD
                ;;

            deploy/openresty/*)   GATEWAY_ACTION="restart" ;;
            deploy/.env|deploy/docker-compose*.yml) NEED_STACK_UP=1 ;;
            database/*.sql)
                DB_FILES="$DB_FILES $f"
                case "$f" in database/migrations/*.sql) DB_REQUESTED=1 ;; esac
                ;;
            *) : ;;  # 其余(docs、脚本、UI 设计稿等)不触发部署动作
        esac
    done <<< "$CHANGED"
fi

# --prod 栈不挂载本地源码,restart 只会重跑镜像里的旧代码:后端一律改为重建镜像
if [ "$PROD" -eq 1 ]; then
    for x in $MAIN_RESTART $APP_RESTART; do add "$x" "$REBUILD" REBUILD; done
fi

# 去重后,凡进入 REBUILD 的服务从 restart 集合剔除(build 已含重启)
prune_rebuilt() {
    local kept="" x
    for x in $1; do case " $REBUILD " in *" $x "*) : ;; *) kept="$kept $x";; esac; done
    echo "$kept"
}
MAIN_RESTART="$(prune_rebuilt "$MAIN_RESTART")"
APP_RESTART="$(prune_rebuilt "$APP_RESTART")"

# --no-app-sync:强制不动 APP 孪生,但打印风险
SKIPPED_APP=""
if [ "$NO_APP_SYNC" -eq 1 ]; then
    SKIPPED_APP="$APP_RESTART"
    APP_RESTART=""
    kept=""
    for svc in $REBUILD; do
        case "$svc" in *-app) SKIPPED_APP="$SKIPPED_APP $svc" ;; *) kept="$kept $svc" ;; esac
    done
    REBUILD="$kept"
fi

# ---------- 决策摘要 ----------
echo
info "===== 部署决策 ====="
[ -n "$FORCE_TARGETS" ] && echo "  强制目标     :$FORCE_TARGETS (跳过 fetch/merge/变更判断)"
echo "  前端构建     :${FE_BUILD:- (无)}"
echo "  主池重启     :${MAIN_RESTART:- (无)}"
echo "  APP 孪生重启 :${APP_RESTART:- (无)}"
echo "  镜像重建     :${REBUILD:- (无)}"
echo "  网关动作     :${GATEWAY_ACTION:- (无)}"
[ "$APPLY_DB" -eq 1 ] && echo "  数据库迁移   :对比完整账本并在代码发布前执行待执行版本"
[ "$SKIP_DB" -eq 1 ] && echo "  ${C_YELLOW}数据库迁移   :已用 --skip-db 显式跳过${C_OFF}"
[ "$NEED_STACK_UP" -eq 1 ] && echo "  ${C_YELLOW}.env/compose 变更:需 ./mtrip.sh build 或 start 重建容器(本脚本不自动执行)${C_OFF}"
[ -n "$DB_FILES" ] && echo "  DB 文件变更(含快照，仅 migrations 待执行版本会入库):$DB_FILES"
[ "$NOTE_MOBILE" -eq 1 ] && echo "  移动端(client-app/merchant-app):本次只发 H5 网页版(见上方前端构建);iOS/Android 商店发版仍需人工 EAS build + 提审"
if [ -n "$SKIPPED_APP" ]; then
    warn "--no-app-sync:跳过 APP 孪生重启或重建 [$SKIPPED_APP]"
    warn "  风险:APP 池仍跑旧代码;若本次共享代码/接口不兼容,/api/v1/app/* 可能报错。请尽快手动同步。"
fi
echo

if [ -n "$FORCE_TARGETS" ] && [ -z "$FE_BUILD$MAIN_RESTART$APP_RESTART$REBUILD$GATEWAY_ACTION$DB_FILES" ] && [ "$DB_REQUESTED" -eq 0 ]; then
    die "强制发布目标未产生可执行部署动作"
fi

# ---------- APP 相关性提示(用户核心诉求) ----------
if [ -n "$APP_RESTART" ] || [ -n "$(echo "$REBUILD" | grep -o -- '-app' || true)" ]; then
    warn "检测到【波及 APP 端】的后端改动(命中 Controller/App 或共享代码/backend/shared),已纳入 APP 孪生同步。"
fi

# ---------- dry-run:到此为止 ----------
if [ "$DRY_RUN" -eq 1 ]; then
    if [ "$APPLY_DB" -eq 1 ]; then
        info "[dry-run] 读取迁移账本并列出待执行版本"
        migration_root="$REPO_ROOT"
        migration_tmp=""
        if [ -z "$FORCE_TARGETS" ] && [ "$AFTER" != "$(git rev-parse HEAD)" ]; then
            migration_tmp="$(mktemp -d /tmp/mtrip-db-dry-run.XXXXXX)" || die "无法创建 dry-run 临时目录"
            if ! git archive "$AFTER" database/migrations database/init/01-schema-migrations.sql \
                | tar -x -C "$migration_tmp"; then
                rm -rf -- "$migration_tmp"
                die "无法读取目标提交中的迁移文件"
            fi
            migration_root="$migration_tmp"
        fi
        DB_DRY_RC=0
        MTRIP_REPO_ROOT="$migration_root" DOCKER="$DOCKER" \
            bash "$REPO_ROOT/scripts/db-migrate.sh" --dry-run || DB_DRY_RC=$?
        if [ -n "$migration_tmp" ]; then
            case "$migration_tmp" in /tmp/mtrip-db-dry-run.*) rm -rf -- "$migration_tmp" ;; esac
        fi
        [ "$DB_DRY_RC" -eq 0 ] || die "数据库迁移预检失败"
    fi
    info "[dry-run] 仅打印决策,不执行迁移/构建/重启/合并"
    exit 0
fi

# ---------- 准备：临时检出目标提交，保留在线目录和已有镜像 ----------
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/mtrip-release-XXXXXXXX")" || die "无法创建发布暂存目录"
BUILD_ROOT="$REPO_ROOT"
export MTRIP_IMAGE_STATE="$STAGE"
SWITCHED=0
SERVICES_TOUCHED=0
IMAGES_TOUCHED=0
WEB_TOUCHED=""
COMPLETE=0

run_mtrip() {
    info "mtrip.sh $*"
    DOCKER="$DOCKER" bash "$MTRIP" "$@" "$MODE_FLAG"
}

wait_health() {
    local attempt
    for attempt in 1 2 3 4 5; do
        # Ops 分别收集 stdout 和 stderr，把本轮诊断留在对应的重试提示旁。
        if MTRIP_HEALTH_RETRY=$((attempt < 5)) run_mtrip health 2>&1; then
            if [ "$attempt" -gt 1 ]; then ok "第 $attempt 次探活通过，服务已就绪"; fi
            return 0
        fi
        if [ "$attempt" -lt 5 ]; then
            warn "第 $attempt/5 次探活未通过，2 秒后自动重试"
            sleep 2
        fi
    done
    return 1
}

# 宝塔的 .user.ini 可能带 immutable。保留站点根目录本身，兼容面板和 Docker 目录挂载。
sync_web() {
    local src="$1" dst="$2" item name link
    [ -d "$src" ] && [ ! -L "$src" ] && [ ! -L "$dst" ] && mkdir -p "$dst" || return 1
    if command -v rsync >/dev/null 2>&1; then
        rsync -ac --delay-updates --delete-delay --exclude='/.user.ini' --exclude='/.htaccess' "$src/" "$dst/"
        return
    fi
    # 无 rsync 时先写资源，最后在同一目录换入口。旧资源在入口切换后清理。
    link="$(find "$src" "$dst" -type l -print -quit)" || return 1
    [ -z "$link" ] || { fail "站点含符号链接，请使用 rsync 发布"; return 1; }
    for item in "$src"/* "$src"/.[!.]* "$src"/..?*; do
        [ -e "$item" ] || continue
        name="${item##*/}"
        case "$name" in .user.ini|.htaccess|index.html) continue ;; esac
        cp -a "$item" "$dst/" || return 1
    done
    if [ -f "$src/index.html" ]; then
        cp -p "$src/index.html" "$dst/.index.$$" && mv -f "$dst/.index.$$" "$dst/index.html" || return 1
    fi
    find "$dst" -depth -mindepth 1 -print0 > "$STAGE/web-files" || return 1
    while IFS= read -r -d '' item; do
        name="${item#"$dst"/}"
        case "$name" in .user.ini|.htaccess) continue ;; esac
        if [ ! -e "$src/$name" ]; then
            if [ -d "$item" ]; then rmdir -- "$item"; else rm -f -- "$item"; fi || return 1
        fi
    done < "$STAGE/web-files"
}

rollback() {
    local web rc=0
    warn "切换失败，恢复本次切换前的版本，保留迁移账本。已触及网页[${WEB_TOUCHED:-无}] 源码[$SWITCHED] 服务[$SERVICES_TOUCHED] 镜像[$IMAGES_TOUCHED]"
    if [ "$SWITCHED" = 1 ]; then
        [ "$(git rev-parse HEAD)" = "$BEFORE" ] && [ "$(git symbolic-ref --short HEAD)" = "$BRANCH" ] \
            || { fail "切换期间分支已被其他操作改动，停止自动回退"; return 1; }
    fi
    for web in $WEB_TOUCHED; do
        sync_web "$STAGE/previous/$web" "$REPO_ROOT/deploy/web/$(web_dist_dir "$web")" || rc=1
    done
    if [ "$SWITCHED" = 1 ]; then
        # 双树切换只还原本轮写入的文件，遇到并发编辑由 Git 拒绝覆盖。
        git read-tree -m -u "$AFTER" "$BEFORE" || return 1
    fi
    if [ "$IMAGES_TOUCHED" = 1 ]; then
        run_mtrip rollback-images $REBUILD || rc=1
    fi
    if [ "$SERVICES_TOUCHED" = 1 ]; then
        if [ -n "$MAIN_RESTART$APP_RESTART" ]; then
            run_mtrip restart $MAIN_RESTART $APP_RESTART || rc=1
        elif [ "$GATEWAY_ACTION" = restart ]; then
            run_mtrip restart gateway || rc=1
        fi
    fi
    if [ "$SERVICES_TOUCHED" = 1 ] || [ -n "$WEB_TOUCHED" ]; then wait_health || rc=1; fi
    return "$rc"
}

finish_release() {
    local rc=$? svc image
    trap - EXIT
    trap '' HUP INT TERM
    if [ "$COMPLETE" = 0 ] && { [ -n "$WEB_TOUCHED" ] || [ "$SWITCHED" = 1 ] || [ "$SERVICES_TOUCHED" = 1 ]; }; then
        if ! rollback; then
            fail "回退未全部成功，保留恢复资料 $STAGE（含本机配置，请勿外传），请核对服务后再发布"
            exit 1
        fi
        warn "已恢复切换前的版本"
    fi
    for svc in $REBUILD; do
        [ -s "$STAGE/$svc" ] || continue
        image="$(cat "$STAGE/$svc")"
        docker image rm "$image:${STAGE##*/}-new" "$image:${STAGE##*/}-old" >/dev/null 2>&1 || true
    done
    if [ "$BUILD_ROOT" != "$REPO_ROOT" ] && [ -e "$BUILD_ROOT/.git" ]; then
        git worktree remove --force "$BUILD_ROOT" || { warn "暂存目录清理失败: $STAGE"; exit "$rc"; }
    fi
    rm -rf -- "$STAGE"
    exit "$rc"
}
trap finish_release EXIT
trap 'exit 130' HUP INT TERM

# Bash 等待 Git 子进程时收到 TERM 会在赋值前执行 trap。先记录信号，再按实际切换状态退出。
interrupted=0

if [ -z "$FORCE_TARGETS" ] && { [ "$BEFORE" != "$AFTER" ] || [ -n "$FE_BUILD$REBUILD" ]; }; then
    BUILD_ROOT="$STAGE/source"
    git worktree add --quiet --detach --no-checkout "$BUILD_ROOT" "$AFTER" || die "创建临时检出失败"
    # 仅检出构建所需目录，避免复制历史文档及设计稿。
    checkout_paths=(scripts database deploy backend $FE_BUILD)
    if [[ " $FE_BUILD " == *" admin-web "* && " $FE_BUILD " != *" merchant-web "* ]]; then
        checkout_paths+=("${ADMIN_ROOM_MEDIA[@]}")
    fi
    # Metro 监听并导入同级的 client-shared，它只提供源码，不单独安装或发布。
    if [[ " $FE_BUILD " == *" client-app "* ]]; then
        checkout_paths+=(client-shared)
    fi
    paths="$(git ls-tree --name-only "$AFTER" -- "${checkout_paths[@]}")" || die "读取构建目录失败"
    git -C "$BUILD_ROOT" checkout --quiet "$AFTER" -- $paths || die "读取候选版本失败"
    for dir in deploy $FE_BUILD; do
        for file in "$REPO_ROOT/$dir"/.env "$REPO_ROOT/$dir"/.env.* "$REPO_ROOT/$dir"/.npmrc; do
            [ -f "$file" ] || continue
            git ls-files --error-unmatch -- "${file#"$REPO_ROOT"/}" >/dev/null 2>&1 && continue
            [ -e "$BUILD_ROOT/$dir/${file##*/}" ] || cp -p "$file" "$BUILD_ROOT/$dir/" || die "复制本机配置失败"
        done
    done
fi

prepare_web() {
    local web="$1" script dst
    script="$(web_build_script "$web")"
    dst="$REPO_ROOT/deploy/web/$(web_dist_dir "$web")"
    info "预构建 $web ($NPM run $script)"
    ( cd "$BUILD_ROOT/$web" || exit 1
      if [ ! -d node_modules ] || grep -qE "^$web/(package-lock\.json|package\.json)$" <<< "$CHANGED"; then
          $NPM ci || exit 1
      fi
      rm -rf dist && $NPM run "$script" && [ -s dist/index.html ] ) || return 1
    mkdir -p "$STAGE/previous/$web" || return 1
    if [ -d "$dst" ]; then
        sync_web "$dst" "$STAGE/previous/$web" || return 1
    fi
}

for web in $FE_BUILD; do
    prepare_web "$web" || die "$web 预构建或备份失败，已停止发布"
done
if [ -n "$REBUILD" ]; then
    info "预构建镜像 $REBUILD"
    DOCKER="$DOCKER" bash "$BUILD_ROOT/deploy/mtrip.sh" prepare-images $REBUILD "$MODE_FLAG" || die "镜像预构建失败，已停止发布"
fi

# ---------- 迁移：使用候选版本的工具、SQL 和 Git 提交号 ----------
if [ "$APPLY_DB" -eq 1 ]; then
    info "对比并执行 MySQL 待执行迁移 ..."
    DOCKER="$DOCKER" bash "$BUILD_ROOT/scripts/db-migrate.sh" || die "数据库迁移失败，已停止发布"
elif [ "$DB_REQUESTED" -eq 1 ] || [ -n "$DB_FILES" ]; then
    warn "检测到数据库文件变更但未执行生产迁移；开发环境可加 --apply-db，生产请使用 --prod"
fi

# ---------- 切换：先使后端就绪，再开放新网页 ----------
if [ -z "$FORCE_TARGETS" ]; then
    dirty="$(workspace_status)" || die "无法复核 Git 工作区"
    [ "$(git rev-parse HEAD)" = "$BEFORE" ] && [ "$(git symbolic-ref --short HEAD)" = "$BRANCH" ] && [ -z "$dirty" ] || die "预构建期间工作区发生变化，已停止发布"
    if [ "$BEFORE" != "$AFTER" ]; then
        # 等价于快进的两步：先更新索引和挂载源码，通过探活后再移动分支。
        trap 'interrupted=1' HUP INT TERM
        git read-tree -m -u "$BEFORE" "$AFTER" || die "切换源码失败"
        SWITCHED=1
        trap 'exit 130' HUP INT TERM
        [ "$interrupted" = 0 ] || exit 130
    fi
fi
if [ -n "$REBUILD$MAIN_RESTART$APP_RESTART$GATEWAY_ACTION" ]; then
    SERVICES_TOUCHED=1
    if [ -n "$REBUILD" ]; then
        IMAGES_TOUCHED=1
        run_mtrip activate-images $REBUILD || die "镜像切换失败"
    fi
    if [ -n "$MAIN_RESTART$APP_RESTART" ]; then
        run_mtrip restart $MAIN_RESTART $APP_RESTART || die "服务重启失败"
    elif [ "$GATEWAY_ACTION" = restart ] && [ -z "$REBUILD" ]; then
        run_mtrip restart gateway || die "网关重启失败"
    fi
    wait_health || die "后端或网关未通过探活"
fi
for web in $FE_BUILD; do
    dst="$REPO_ROOT/deploy/web/$(web_dist_dir "$web")"
    WEB_TOUCHED="$web $WEB_TOUCHED"
    sync_web "$BUILD_ROOT/$web/dist" "$dst" && cmp -s "$BUILD_ROOT/$web/dist/index.html" "$dst/index.html" || die "$web 发布或入口校验失败"
    ok "$web 已更新 -> $dst"
done
if [ -n "$FE_BUILD" ]; then
    wait_health || die "网页切换后探活失败"
fi

if [ -z "$FORCE_TARGETS" ]; then
    state_tmp="${DEPLOY_STATE_FILE}.tmp.$$"
    [ "$(git symbolic-ref --short HEAD)" = "$BRANCH" ] && [ "$(git rev-parse HEAD)" = "$BEFORE" ] \
        && git diff --cached --quiet "$AFTER" -- . ':!deploy/web' && git diff --quiet -- . ':!deploy/web' \
        || die "切换期间 Git 分支或源码被其他操作改动"
    printf '%s\n' "$AFTER" > "$state_tmp" || die "暂存发布记录失败"
    # 已通过所有探活，完成分支和成功点的短写入，避免在两次写入之间触发回退。
    trap '' HUP INT TERM
    if [ "$SWITCHED" = 1 ]; then
        git update-ref -m "auto-deploy: fast-forward" "refs/heads/$BRANCH" "$AFTER" "$BEFORE" || die "快进分支失败"
    fi
    COMPLETE=1
    mv -f "$state_tmp" "$DEPLOY_STATE_FILE" || die "服务已就绪，更新成功点失败，下次会重放发布"
    ok "已记录完整发布成功点: $(git rev-parse --short "$AFTER")"
fi
COMPLETE=1
ok "自动部署完成:数据库[$([ "$APPLY_DB" -eq 1 ] && echo 已核对 || echo 未执行)] 前端[${FE_BUILD:-无}] 主池[${MAIN_RESTART:-无}] APP孪生[${APP_RESTART:-无}] 重建[${REBUILD:-无}] 网关[${GATEWAY_ACTION:-无}]"
