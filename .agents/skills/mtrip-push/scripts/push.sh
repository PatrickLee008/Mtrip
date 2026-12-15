#!/usr/bin/env bash
# 只推送审查过的提交到同步时记录的上游分支，不使用默认 push refspec。
set -euo pipefail
fail() { echo "$*" >&2; exit 1; }
[[ $# == 4 ]] || fail "用法：push.sh REMOTE refs/heads/BRANCH BASE TIP"
remote=$1
ref=$2
base=$3
tip=$4
[[ $remote && $remote != -* && $remote != . && $ref == refs/heads/* ]] || fail "需要明确的远端和分支"
git check-ref-format "$ref"
[[ $base =~ ^[0-9a-f]{40}$ && $tip =~ ^[0-9a-f]{40}$ ]] || fail "需要完整的提交哈希"
branch=$(git symbolic-ref -q HEAD) || fail "当前未检出分支"
upstream=$(git for-each-ref --format='%(upstream:remotename) %(upstream:remoteref)' "$branch")
[[ $upstream == "$remote $ref" ]] || fail "上游与同步时不一致"
[[ $(git rev-parse HEAD) == "$tip" ]] || fail "HEAD 已变化，需重新审查"
git merge-base --is-ancestor "$base" "$tip" || fail "本地提交无法快进远端"
fetch_url=$(git remote get-url "$remote")
push_urls=$(git remote get-url --push --all "$remote")
[[ $fetch_url == "$push_urls" ]] || fail "推送地址与拉取地址不同或有多个目标，请核实"
[[ $(git config --bool --get "remote.$remote.mirror" || true) != true ]] || fail "不能向镜像远端推送"

remote_tip() {
    git ls-remote --exit-code --refs "$remote" "$ref" | cut -f1
}
before=$(remote_tip) || fail "无法读取远端分支，未推送"
if [[ $before == "$tip" ]]; then
    echo "$remote $ref 已是 $tip"
    exit 0
fi
[[ $before == "$base" ]] || fail "远端已变化，未推送，请重新同步并检查"
git push --no-follow-tags --recurse-submodules=no "$remote" "$tip:$ref" ||
    fail "推送命令失败，保留本地提交，先核实远端状态"
after=$(remote_tip) || fail "推送命令成功，但无法复核远端"
[[ $after == "$tip" ]] || fail "推送后远端为 $after，与目标 $tip 不一致"
echo "已核实 $remote $ref 为 $tip"
