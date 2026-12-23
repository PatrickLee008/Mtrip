import path from 'node:path';
import { ROLE_LABELS, ROLES, can } from './auth.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function icon(path) {
  return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

// 导航按权限过滤:viewer 看不到「发布」,非 admin 看不到「用户」。
// 这只是界面收敛,真正的拦截在 server.js 的路由权限表 —— 两处都要有。
function nav(user) {
  const links = [
    ['/', '总览', 'view', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    ['/services', '服务', 'view', 'M3 3h18v7H3z M3 14h18v7H3z M7 6.5h1 M7 17.5h1'],
    ['/logs', '日志', 'view', 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3'],
    ['/actions', '发布', 'action', 'M12 16V3 M6 9l6-6 6 6 M4 15v5h16v-5'],
    ['/audit', '审计', 'view', 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 11l3 3 5-5'],
    ['/users', '用户', 'admin', 'M15 21v-2a6 6 0 0 0-12 0v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M16 4a4 4 0 0 1 0 7 M18 15q4 1 4 6'],
    ['/docs', '计划', 'view', 'M5 4h14v17H5z M9 2v4 M15 2v4 M5 9h14 M9 14l2 2 4-4']
  ];
  return links
    .filter(([, , perm]) => can(user, perm))
    .map(([href, label, , glyph]) => `<a href="${href}">${icon(glyph)}${label}</a>`)
    .join('\n    ');
}

/** 所有状态变更表单都要带上它;服务端 requireCsrf() 比对 session 里的 token */
function csrfField(user) {
  return `<input type="hidden" name="csrf" value="${escapeHtml(user?.csrf || '')}">`;
}

function railUser(user) {
  if (!user) return '';
  return `<div class="rail-user">
    <div class="rail-user-id"><strong>${escapeHtml(user.username)}</strong><span class="badge neutral">${escapeHtml(ROLE_LABELS[user.role] || user.role)}</span></div>
    <form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(user.csrf || '')}"><button class="secondary" type="submit">退出登录</button></form>
  </div>`;
}

function themeSwitcher() {
  return `<div class="theme-switcher" role="group" aria-label="主题切换">
    <label>界面模板<select id="themeSelect" data-theme-select>
      <option value="glass">玻璃</option>
      <option value="classic-dark">黑色经典</option>
      <option value="pro-light">浅色专业</option>
      <option value="terminal">终端矩阵</option>
    </select></label>
    <label>显示密度<select id="densitySelect" data-density-select>
      <option value="dense">紧凑</option>
      <option value="roomy">舒展</option>
    </select></label>
  </div>`;
}

export function layout(title, body, user = null) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · Mtrip Ops</title>
  <link rel="stylesheet" href="/public/app.css">
</head>
<body>
  <script>
    const opsTheme = localStorage.getItem('mtrip-ops-theme') || 'glass';
    const opsDensity = localStorage.getItem('mtrip-ops-density') || 'dense';
    document.body.dataset.theme = opsTheme;
    document.body.dataset.density = opsDensity;
  </script>
  <header class="mobile-bar" hidden>
    <button type="button" aria-label="打开导航" aria-expanded="false" aria-controls="mobile-nav" aria-haspopup="dialog">${icon('M3 5h18 M3 12h18 M3 19h18')}</button>
    <strong>Mtrip Ops</strong><span>${escapeHtml(title)}</span>
  </header>
  <dialog id="mobile-nav" aria-label="运维导航"></dialog>
  <div class="shell">
    <aside class="rail">
      <div class="brand"><span class="brand-mark">MO</span><div><strong>Mtrip Ops</strong><small>Control room</small></div></div>
      <button class="rail-close" type="button" aria-label="收起导航">${icon('M5 5l14 14 M19 5L5 19')}</button>
      <nav aria-label="主导航">${nav(user)}</nav>
      ${themeSwitcher()}
      ${railUser(user)}
    </aside>
    <main class="main">${body}</main>
  </div>
  <script src="/public/app.js"></script>
</body>
</html>`;
}

function healthBadge(item) {
  if (item.ok === null) return '<span class="badge neutral">内网待接</span>';
  return item.ok ? '<span class="badge good">OK</span>' : '<span class="badge bad">FAIL</span>';
}

function serviceScore(row) {
  if (row.health.ok === false) return 'danger';
  if (row.logStats.errors > 0 || row.logStats.slow > 0) return 'warn';
  if (row.health.ok === true) return 'good';
  return 'neutral';
}

// 退出码反映命令状态。部署是否完成还要看脚本的最终标记，不能按 stderr 是否为空判断。
export function actionSummary({ name, ok, interrupted, stdout = '', stderr = '' }) {
  const dry = name === 'deploy-dry-run' || name === 'deploy-target-dry';
  const deploy = dry || name === 'deploy-auto' || name === 'deploy-target';
  const unknown = ['warn', '结果待核实', '请核对操作审计、服务器进程和发布记录，再决定是否重试。'];
  if (interrupted) return ['warn', '命令中断或超时，结果待核实', unknown[2]];
  if (!deploy) {
    const label = { 'db-backup': '数据库备份', 'mtrip-health': '全局健康检查' }[name] || '命令执行';
    return ok ? ['good', label + '成功', '详细信息见命令输出。'] : ['bad', label + '失败', '请检查命令输出。'];
  }

  const last = stdout.trimEnd().split('\n').pop();
  if (!ok) {
    const title = dry ? '预检失败' : '发布失败';
    if (stderr.includes('回退未全部成功')) return ['bad', title, '回退未完成，请先核对恢复资料和服务状态。'];
    if (stdout.includes('已恢复切换前的版本')) return ['bad', title, '已恢复切换前的版本，已执行的迁移保留。'];
    if (/\[FAIL\].*预构建/.test(stderr)) return ['bad', title, '预构建阶段停止，尚未执行本轮迁移或切换。'];
    if (stderr.includes('数据库迁移失败')) return ['bad', title, '请核对迁移账本，部分数据库变更可能已生效。'];
    return ['bad', title, '请检查命令输出，确认失败阶段和恢复情况。'];
  }
  if (last.includes('已有一个 auto-deploy 在运行') && last.endsWith('本次跳过')) {
    return ['warn', '本次已跳过', '已有部署任务在运行，请等待该任务结束。'];
  }
  if (last.endsWith('代码与上次成功发布点一致，无需部署')) return ['good', '无需部署', '代码与成功版本一致。'];
  if (dry) {
    return last.includes('[dry-run] 仅打印决策')
      ? ['good', '预检完成，尚未发布', '请核对下方发布范围和迁移计划。实际执行时会重新比对。']
      : unknown;
  }
  if (!last.includes('[OK] 自动部署完成:') || /\[FAIL\]/.test(stderr)) return unknown;
  const migrated = stdout.match(/全部迁移成功，共执行 (\d+) 个版本，完整账本复核通过/);
  const db = migrated ? '已执行 ' + migrated[1] + ' 项迁移，账本已复核。' : '';
  const retry = stdout.match(/第 ([2-5]) 次探活通过，服务已就绪/);
  const recovered = retry ? '探活重试后恢复（第 ' + retry[1] + ' 次通过）。' : '';
  if (name === 'deploy-target') return ['good', '指定目标发布完成', recovered + db + '未更新自动发布成功点。'];
  const point = stdout.match(/\[OK\] 已记录完整发布成功点: ([a-f0-9]{7,40})\s*$/m);
  return point ? ['good', '发布成功 · ' + point[1], recovered + db + '已记录完整发布成功点。'] : unknown;
}

function resultPanel(result) {
  if (!result) return '';
  const [tone, title, detail] = actionSummary(result);
  return `<section class="panel action-result ${tone}" role="status">
    <div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(detail)}</p></div>
    <a href="#command-output">查看命令输出 ↓</a>
  </section>`;
}

function commandOutput(result) {
  if (!result) return '尚未执行命令。';
  if (typeof result === 'string') return result;
  const sections = [result.stdout?.trimEnd()];
  if (result.stderr) sections.push(`标准错误输出（单独收集，可能包含较早的警告）\n${result.stderr.trimEnd()}`);
  const [tone, title] = actionSummary(result);
  sections.push('[' + { good: 'OK', bad: 'FAIL', warn: 'WARN' }[tone] + '] ' + title);
  return sections.filter(Boolean).join('\n\n');
}

function serviceOptions(services, selected = '') {
  return services.map((service) => `<option value="${escapeHtml(service)}" ${service === selected ? 'selected' : ''}>${escapeHtml(service)}</option>`).join('');
}

function renderDockerDiagnosticsCard(diagnostics) {
  if (!diagnostics) return '';
  const checks = diagnostics.checks.map((check) => `<tr><td><strong>${escapeHtml(check.name)}</strong><small>${escapeHtml(check.args.join(' '))}</small></td><td><span class="badge ${check.ok ? 'good' : 'bad'}">${check.ok ? 'OK' : 'FAIL'}</span></td><td>${escapeHtml(check.code)}</td><td>${escapeHtml(check.signal || '-')}</td><td>${escapeHtml(check.ms)}ms</td><td><code>${escapeHtml(check.stderr || check.stdout || '-')}</code></td></tr>`).join('');
  const advice = diagnostics.advice.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const socket = diagnostics.socket.exists
    ? `存在, mode=${escapeHtml(diagnostics.socket.mode)}, uid=${escapeHtml(diagnostics.socket.uid)}, gid=${escapeHtml(diagnostics.socket.gid)}`
    : `不存在或不可读: ${escapeHtml(diagnostics.socket.error || '-')}`;
  return `<section class="panel wide docker-diagnostics">
    <div class="panel-head"><h2>Docker 权限诊断</h2><a class="button secondary" href="/api/diagnostics/docker">查看 JSON</a></div>
    <div class="diag-summary"><span>命令: <code>${escapeHtml(diagnostics.command)}</code></span><span>运行用户: <code>${escapeHtml(diagnostics.effectiveUser.user || '-')}:${escapeHtml(diagnostics.effectiveUser.uid ?? '-')}/${escapeHtml(diagnostics.effectiveUser.gid ?? '-')}</code></span><span>socket: <code>${socket}</code></span></div>
    <ul class="diag-advice">${advice}</ul>
    <table><thead><tr><th>检查项</th><th>结果</th><th>退出码</th><th>信号</th><th>耗时</th><th>输出/错误</th></tr></thead><tbody>${checks}</tbody></table>
  </section>`;
}

export function renderDashboard({ health, status, traffic, config, user }) {
  const failed = health.filter((item) => item.ok === false).length;
  const healthy = health.filter((item) => item.ok === true).length;
  const appPool = health.filter((item) => item.kind === 'app-pool').length;
  const cards = [
    ['健康服务', healthy, 'healthz 返回 2xx'],
    ['异常服务', failed, '需要查看日志或重启'],
    ['APP 孪生', appPool, '/api/v1/app/* 独立实例池'],
    ['请求样本', traffic.total, '最近日志 tail 聚合'],
    ['慢请求', traffic.slow, `阈值 ${config.slowRequestMs}ms`],
    ['5xx 错误', traffic.errors, '最近日志样本']
  ];

  const healthRows = health.map((item) => `
    <tr>
      <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.kind)}</small></td>
      <td>${healthBadge(item)}</td>
      <td>${escapeHtml(item.status)}</td>
      <td>${item.ms == null ? '-' : `${item.ms}ms`}</td>
      <td class="mono">${escapeHtml(item.url)}</td>
    </tr>`).join('');
  const topPaths = traffic.topPaths.map((item) => `<li><span>${escapeHtml(item.key)}</span><b>${item.count}</b></li>`).join('');
  const statuses = Object.entries(traffic.statuses).map(([statusCode, count]) => `<span class="chip">${escapeHtml(statusCode)}: ${count}</span>`).join('');

  return layout('总览', `
    <header class="hero">
      <div><p class="eyebrow">Mtrip operation cockpit</p><h1>平台态势总览</h1><p>读取当前部署目录: <code>${escapeHtml(config.deployDir)}</code></p></div>
      <div class="hero-actions"><a class="button secondary" href="/services">服务矩阵</a>${can(user, 'action') ? '<a class="button" href="/actions">发布管理</a>' : ''}</div>
    </header>
    <section class="metrics">${cards.map(([label, value, hint]) => `<article><small>${label}</small><strong>${value}</strong><span>${hint}</span></article>`).join('')}</section>
    <section class="grid">
      <article class="panel wide"><div class="panel-head"><h2>服务健康</h2><span>${new Date().toLocaleString()}</span></div><table><thead><tr><th>服务</th><th>状态</th><th>HTTP</th><th>耗时</th><th>探测地址</th></tr></thead><tbody>${healthRows}</tbody></table></article>
      <article class="panel"><div class="panel-head"><h2>流量摘要</h2><span>request log</span></div><div class="chips">${statuses || '<span class="chip">暂无请求样本</span>'}</div><ul class="rank">${topPaths || '<li><span>暂无可解析日志</span><b>0</b></li>'}</ul></article>
      <article class="panel"><div class="panel-head"><h2>容器状态</h2><span>mtrip.sh status</span></div><pre>${escapeHtml(status.output || '暂无输出')}</pre></article>
    </section>`, user);
}

export function renderServices({ matrix, dockerOk, dockerError, dockerPsOk, dockerPsError, dockerInspectOk, dockerInspectError, dockerDiagnostics, appPoolRisk, services, user }) {
  const dockerBanner = (!dockerPsOk || !dockerOk) ? `<section class="risk-banner docker-risk"><strong>Docker 访问异常</strong><span>当前 Ops 进程无法读取 Docker API,容器状态/启动时间/运行时长/负载会显示 unknown 或 not available。当前配置支持 dockerCommand,本机需 sudo 时建议设为 [\"sudo\",\"-n\",\"docker\"] 并配置 NOPASSWD,避免 Web 进程等待密码。</span></section>` : '';
  const riskBanner = appPoolRisk.length ? `<section class="risk-banner"><strong>APP 路由风险</strong><span>${appPoolRisk.map((row) => escapeHtml(row.name)).join(', ')} 未运行、缺失或 Docker 状态不可读。当前网关 /api/v1/app/* 固定指向 APP 孪生池,不会自动回退主池,可能 502。</span></section>` : '';
  const rows = matrix.map((row) => {
    const stats = row.container;
    const stateClass = row.containerState === 'running' ? 'good' : row.containerState === 'missing' ? 'danger' : row.containerState === 'unknown' ? 'neutral' : 'warn';
    return `<article class="service-card ${serviceScore(row)}">
      <div class="service-title"><div><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.kind)} · port ${escapeHtml(row.port)}</small></div>${healthBadge(row.health)}</div>
      <div class="service-state"><span class="badge ${stateClass}">${escapeHtml(row.containerState)}</span><code>${escapeHtml(row.containerStatus)}</code></div>
      ${row.routeRisk ? `<p class="risk-text">${escapeHtml(row.routeRisk)}</p>` : ''}
      <dl>
        <div><dt>版本</dt><dd>${escapeHtml(row.release.version || '未配置')}</dd></div>
        <div><dt>发布</dt><dd>${escapeHtml(row.release.publishedAt || '未配置')}</dd></div>
        <div><dt>启动</dt><dd>${escapeHtml(row.release.startedAt || '-')}</dd></div>
        <div><dt>运行时长</dt><dd>${escapeHtml(row.release.uptime || '-')}</dd></div>
        <div><dt>Git</dt><dd>${escapeHtml(row.release.gitSha || '未配置')}</dd></div>
        <div><dt>镜像</dt><dd title="${escapeHtml(row.release.image || '-')}">${escapeHtml(row.release.image || '-')}</dd></div>
        <div><dt>请求</dt><dd>${row.logStats.total}</dd></div>
        <div><dt>慢请求</dt><dd>${row.logStats.slow}</dd></div>
        <div><dt>5xx</dt><dd>${row.logStats.errors}</dd></div>
        <div><dt>Health</dt><dd>${row.health.ms == null ? '-' : `${row.health.ms}ms`}</dd></div>
        <div><dt>CPU</dt><dd>${escapeHtml(stats?.CPUPerc || '-')}</dd></div>
        <div><dt>内存</dt><dd>${escapeHtml(stats?.MemUsage || '-')}</dd></div>
        <div><dt>网络</dt><dd>${escapeHtml(stats?.NetIO || '-')}</dd></div>
        <div><dt>Block IO</dt><dd>${escapeHtml(stats?.BlockIO || '-')}</dd></div>
        <div><dt>PIDs</dt><dd>${escapeHtml(stats?.PIDs || '-')}</dd></div>
      </dl>
      <p class="release-note">${escapeHtml(row.release.releaseNotes || '发布说明未配置')}</p>
      <footer><a href="/logs?service=${encodeURIComponent(row.name)}">服务日志</a><a href="/actions?service=${encodeURIComponent(row.name)}">服务操作</a></footer>
    </article>`;
  }).join('');

  const tableRows = matrix.map((row) => `<tr><td><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.kind)}</small></td><td>${escapeHtml(row.port)}</td><td>${healthBadge(row.health)}</td><td>${escapeHtml(row.containerState)}</td><td>${escapeHtml(row.release.version || '未配置')}</td><td>${escapeHtml(row.release.publishedAt || '未配置')}</td><td>${escapeHtml(row.release.startedAt || '-')}</td><td>${escapeHtml(row.release.uptime || '-')}</td><td>${escapeHtml(row.container?.CPUPerc || '-')}</td><td>${escapeHtml(row.container?.MemUsage || '-')}</td><td>${row.logStats.total}</td><td>${row.logStats.slow}</td><td>${row.logStats.errors}</td><td>${escapeHtml(row.release.releaseNotes || '')}</td><td>${escapeHtml(row.routeRisk || '')}</td></tr>`).join('');

  return layout('服务', `
    <header class="page-head"><div><p class="eyebrow">Service observatory</p><h1>服务状态与负载</h1><p>Docker stats: <code>${dockerOk ? 'ok' : escapeHtml(dockerError || 'not available')}</code> · Docker ps: <code>${dockerPsOk ? 'ok' : escapeHtml(dockerPsError || 'not available')}</code> · inspect: <code>${dockerInspectOk ? 'ok' : escapeHtml(dockerInspectError || 'not available')}</code></p></div><a class="button" href="/logs">查日志</a></header>
    ${dockerBanner}
    ${riskBanner}
    ${renderDockerDiagnosticsCard(dockerDiagnostics)}
    <section class="service-grid">${rows}</section>
    <section class="panel wide dense-table"><div class="panel-head"><h2>全量服务表</h2><span>面向大平台的高密度视图</span></div><table><thead><tr><th>服务</th><th>端口</th><th>Health</th><th>容器</th><th>版本</th><th>发布时间</th><th>启动时间</th><th>运行时长</th><th>CPU</th><th>内存</th><th>请求</th><th>慢</th><th>5xx</th><th>说明</th><th>风险</th></tr></thead><tbody>${tableRows}</tbody></table></section>
    <section class="panel action-strip"><h2>快速跳转</h2><form method="get" action="/actions"><select name="service">${serviceOptions(services)}</select><button type="submit">打开服务操作</button></form></section>`, user);
}

export function renderLogs({ files, services, filters, rows, selected, content, config, user }) {
  const selectedFile = filters.file || selected || '';
  const serviceSelect = [''].concat(services).map((service) => `<option value="${escapeHtml(service)}" ${service === filters.service ? 'selected' : ''}>${service ? escapeHtml(service) : '全部服务'}</option>`).join('');
  const fileSelect = [''].concat(files.slice(0, 100).map((file) => file.path)).map((filePath) => {
    const label = filePath ? files.find((file) => file.path === filePath)?.name || filePath : '全部日志文件';
    return `<option value="${escapeHtml(filePath)}" ${filePath === selectedFile ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
  const list = files.slice(0, 80).map((file) => {
    const active = selectedFile && path.resolve(selectedFile) === path.resolve(file.path) ? 'active' : '';
    return `<a class="${active}" href="/logs?file=${encodeURIComponent(file.path)}">${escapeHtml(file.name)}<small>${Math.round(file.size / 1024)} KB · ${escapeHtml(file.service)}</small></a>`;
  }).join('');
  const resultRows = rows.map((row) => `<tr><td>${escapeHtml(row.service)}</td><td>${escapeHtml(row.file)}:${row.lineNo}</td><td>${row.parsed ? `<span class="chip">${row.parsed.status}</span>` : '-'}</td><td>${row.parsed ? `${row.parsed.ms}ms` : '-'}</td><td><code>${escapeHtml(row.line)}</code></td></tr>`).join('');

  return layout('日志', `
    <header class="page-head"><div><p class="eyebrow">Log explorer</p><h1>日志中心</h1><p>来源: <code>${escapeHtml(config.logsDir)}</code></p></div></header>
    <section class="filter-panel">
      <form method="get" action="/logs">
        <input name="q" value="${escapeHtml(filters.q || '')}" placeholder="关键词 / API / 错误信息">
        <select name="service">${serviceSelect}</select>
        <select name="file">${fileSelect}</select>
        <input name="status" value="${escapeHtml(filters.status || '')}" placeholder="状态码,如 500">
        <label><input type="checkbox" name="slow" value="1" ${filters.slow ? 'checked' : ''}> 慢请求</label>
        <label><input type="checkbox" name="errors" value="1" ${filters.errors ? 'checked' : ''}> 仅 5xx</label>
        <button type="submit">搜索</button>
      </form>
    </section>
    <section class="logs enhanced">
      <aside class="log-list">${list || '<p>未发现日志文件</p>'}</aside>
      <article class="log-results">
        <div class="panel-head"><h2>搜索结果</h2><span>最多 500 行</span></div>
        <table><thead><tr><th>服务</th><th>位置</th><th>状态</th><th>耗时</th><th>内容</th></tr></thead><tbody>${resultRows || '<tr><td colspan="5">暂无命中。可输入关键词、状态码或勾选慢请求/5xx。</td></tr>'}</tbody></table>
        <div class="panel-head tail-head"><h2>文件 Tail</h2><span>${selectedFile ? escapeHtml(selectedFile) : '未选择文件'}</span></div>
        <pre>${escapeHtml(content || '选择左侧日志文件查看 tail 内容')}</pre>
      </article>
    </section>`, user);
}

function deployTargetOptions(groups, selected = '') {
  const labels = { 'client-app': '消费者 H5 · client-app', 'merchant-app': '商户 H5 · merchant-app', 'merchant-web': '商户 Web · merchant-web' };
  return groups.map((group) => `<optgroup label="${escapeHtml(group.label)}">${
    group.targets.map((target) => `<option value="${escapeHtml(target)}" ${target === selected ? 'selected' : ''}>${escapeHtml(labels[target] || target)}</option>`).join('')
  }</optgroup>`).join('');
}

export function renderActions({ config, result, services, selectedService, selectedTarget, git, deployGroups, user }) {
  const disabled = !config.enableActions;
  const disabledBanner = disabled
    ? '<section class="risk-banner"><strong>动作当前被禁用</strong><span>本页所有按钮都不会真正执行。需在 <code>ops.config.json</code> 设置 <code>enableActions=true</code>(或环境变量 <code>MTRIP_OPS_ENABLE_ACTIONS=1</code>)后重启 Ops。</span></section>'
    : '';
  // 工作区脏时 ff-only 会中止,提前提示,省得点了才在输出里看到失败
  const dirtyWarn = git?.dirty
    ? `<section class="risk-banner"><strong>工作区有 ${git.dirtyCount} 个未提交改动</strong><span>「自动部署」走 ff-only 策略,会在洁净门禁处直接中止(<code>deploy/web</code> 下的发布产物已被排除,不计入)。请先处理改动再自动部署。指定发布可能携带未提交内容。</span></section>`
    : '';

  return layout('发布', `
    <header class="page-head"><div><p class="eyebrow">Release desk</p><h1>发布管理</h1><p>分支 <code>${escapeHtml(git?.branch || 'unknown')}</code> · HEAD <code>${escapeHtml(git?.sha || 'unknown')}</code> · 动作开关 <code>enableActions=${escapeHtml(config.enableActions)}</code></p></div><a class="button secondary" href="/audit">查看审计</a></header>
    ${disabledBanner}
    ${dirtyWarn}
    ${resultPanel(result)}
    <section class="release-flow" aria-label="建议操作顺序">
      <div><b>1</b>核对分支</div><div><b>2</b>预检范围</div><div><b>3</b>按需单独备份</div><div><b>4</b>确认发布</div><div><b>5</b>查看最终结果</div>
    </section>

    <section class="deploy-grid">
      <article class="panel deploy-card primary">
        <div class="deploy-head"><h2>自动部署</h2><span class="badge warn">高风险</span></div>
        <p>自动获取远端代码，与上次成功发布点比对。<strong>无需先 Pull。</strong> 工作区须干净，分支只允许快进。</p>
        <ul class="deploy-notes">
          <li>预检只分析影响并读取迁移账本，不合并代码、构建、迁移或重启。正式发布时重新比对。</li>
          <li>先按需预构建网页和镜像，再执行待办迁移。预构建失败会停止发布。</li>
          <li>按变更切换服务并探活，再更新网页并复查。全部通过后记录成功点。切换失败会尝试恢复，已执行的迁移保留。</li>
          <li>共享业务改动会同步 APP 池。移动端只发布 H5，原生安装包另行构建。</li>
        </ul>
        <div class="deploy-actions">
          <form method="post" action="/actions/deploy-dry-run">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>预检发布范围</button></form>
          <form method="post" action="/actions/deploy-auto" onsubmit="return confirm('将按最新变更执行自动部署，包括待办迁移。数据库需单独备份，回退时保留已执行的迁移。确认继续？')">${csrfField(user)}<button type="submit" ${disabled ? 'disabled' : ''}>执行自动部署</button></form>
        </div>
        <p class="small-text">整条部署命令限时 15 分钟。超时后请先核实服务器状态。</p>
      </article>

      <article class="panel deploy-card">
        <div class="deploy-head"><h2>指定目标发布</h2><span class="badge warn">高风险</span></div>
        <p>直接使用<strong>服务器当前工作区</strong>，跳过远端拉取、版本比对和洁净检查，可能包含未提交改动。</p>
        <ul class="deploy-notes">
          <li>网页构建后更新站点并探活。消费者和商户移动端均只发布 H5。</li>
          <li>主池和 APP 池需分别选择。服务切换会联动刷新网关。</li>
          <li>dev 默认重启服务，不执行迁移。prod 默认重建服务并执行待办迁移。请先预检确认模式。</li>
          <li>指定发布不会更新自动发布成功点。</li>
        </ul>
        <form class="deploy-target-form" method="post" action="/actions/deploy-target"
          onsubmit="return event.submitter?.value === 'dry' || (event.submitter?.value === 'run' &amp;&amp; confirm('确认发布 ' + this.elements.target.value + '？将使用服务器当前工作区，prod 模式还会执行待办迁移。'))">
          ${csrfField(user)}
          <select name="target" aria-label="发布目标">${deployTargetOptions(deployGroups, selectedTarget)}</select>
          <button class="secondary" type="submit" name="mode" value="dry" ${disabled ? 'disabled' : ''}>预检</button>
          <button type="submit" name="mode" value="run" ${disabled ? 'disabled' : ''}>发布所选目标</button>
        </form>
      </article>
    </section>

    <section class="release-grid">
      <article class="panel release-card git-card"><h2>Git 仓库</h2><div class="git-state ${!git?.ok || git.dirty ? 'dirty' : 'clean'}">${!git?.ok ? 'Git 状态不可用' : git.dirty ? `工作区有 ${git.dirtyCount} 个改动` : '工作区干净'}</div><p class="mono small-text">${escapeHtml(git?.remoteLine || '')}</p><div class="deploy-actions"><form method="post" action="/actions/git-status">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>Git 状态</button></form><form method="post" action="/actions/git-fetch">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>Fetch</button></form></div><details><summary>高级操作</summary><p>手动拉取会提前更新挂载源码。</p><form method="post" action="/actions/git-pull-ff-only" onsubmit="return confirm('将直接更新服务器工作区，确认手动 Pull？')">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>Pull --ff-only</button></form></details></article>
      <article class="panel release-card"><h2>发布前备份</h2><p>自动部署不包含数据库备份。高风险变更建议先单独生成 MySQL 逻辑备份。</p><form method="post" action="/actions/db-backup">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>单独备份数据库</button></form></article>
      <article class="panel release-card"><h2>全局健康检查</h2><p>服务或网页切换后会自动探活，每轮最多 5 次，间隔 2 秒。需要时可手动复查主池、网关和 APP 池。</p><form method="post" action="/actions/mtrip-health">${csrfField(user)}<button class="secondary" type="submit" ${disabled ? 'disabled' : ''}>手动复查</button></form></article>
      <article class="panel release-card service-action"><h2>单服务操作(mtrip.sh)</h2><p>不经 auto-deploy,直接对单个容器做操作:看日志、热重启、单服务 build。</p><form method="post" action="/actions/service">${csrfField(user)}<select name="service">${serviceOptions(services, selectedService)}</select><select name="command"><option value="service-logs">查看容器日志</option><option value="service-restart">热重启服务</option><option value="service-build">单服务 build</option></select><button type="submit" ${disabled ? 'disabled' : ''}>执行</button></form></article>
      <article class="panel wide git-log"><div class="panel-head"><h2>最近提交</h2><span>git log --oneline -8</span></div><pre>${escapeHtml(git?.log || git?.error || '暂无 Git 信息')}</pre></article>
      <article id="command-output" class="panel wide"><div class="panel-head"><h2>命令输出</h2><span>audit: data/audit.log</span></div><pre>${escapeHtml(commandOutput(result))}</pre></article>
    </section>`, user);
}

export function renderAudit({ lines, user }) {
  const rows = lines.map((line) => {
    let row = {};
    try { row = JSON.parse(line); } catch { row = { raw: line }; }
    return `<tr><td>${escapeHtml(row.at || '-')}</td><td>${escapeHtml(row.user || '-')}</td><td>${escapeHtml(row.ip || '-')}</td><td>${escapeHtml(row.type || '-')}</td><td>${escapeHtml(row.name || '-')}</td><td>${escapeHtml(JSON.stringify(row.payload || {}))}</td><td>${escapeHtml(row.ok ?? '')}</td><td><code>${escapeHtml(row.raw || JSON.stringify(row.args || []))}</code></td></tr>`;
  }).join('');
  return layout('审计', `
    <header class="page-head"><div><p class="eyebrow">Audit trail</p><h1>操作审计</h1><p>记录发布、备份、健康检查和服务操作的开始/结束事件,含操作人与来源 IP。</p></div></header>
    <article class="panel wide"><table><thead><tr><th>时间</th><th>操作人</th><th>来源 IP</th><th>类型</th><th>动作</th><th>参数</th><th>结果</th><th>命令</th></tr></thead><tbody>${rows || '<tr><td colspan="8">暂无审计记录</td></tr>'}</tbody></table></article>
    <p class="small-text">启用账号体系之前产生的历史记录,操作人与来源 IP 会显示为 <code>-</code>。</p>`, user);
}

export function renderDocs(user) {
  return layout('计划', `
    <header class="page-head"><div><p class="eyebrow">Design documents</p><h1>设计与计划</h1><p>详细文档位于 <code>mtrip-ops/docs/</code>。</p></div></header>
    <section class="panel docs"><a href="/docs/01">01 方案设计</a><a href="/docs/02">02 实施计划</a><a href="/docs/03">03 安全模型</a><a href="/docs/04">04 成熟软件调研</a><a href="/docs/05">05 发布版本信息配置</a><a href="/docs/06">06 Git 发布流程</a><a href="/docs/07">07 下一步执行计划</a></section>`, user);
}

/**
 * 登录页:刻意不套 layout(没有侧栏/导航,未登录时也没有用户上下文可显示)。
 * next 参数用于登录后跳回原本想访问的页面,服务端已校验它必须是站内相对路径。
 */
export function renderLogin({ error, next, notice } = {}) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>登录 · Mtrip Ops</title>
  <link rel="stylesheet" href="/public/app.css">
</head>
<body data-theme="glass" data-density="dense">
  <div class="login-wrap">
    <form class="login-card" method="post" action="/login">
      <div class="brand"><span class="brand-mark">MO</span><div><strong>Mtrip Ops</strong><small>Control room</small></div></div>
      <h1>登录运维控制台</h1>
      ${error ? `<p class="login-error">${escapeHtml(error)}</p>` : ''}
      ${notice ? `<p class="login-notice">${escapeHtml(notice)}</p>` : ''}
      <label>用户名<input name="username" autocomplete="username" autofocus required></label>
      <label>密码<input name="password" type="password" autocomplete="current-password" required></label>
      <input type="hidden" name="next" value="${escapeHtml(next || '/')}">
      <button type="submit">登录</button>
      <p class="login-hint">首次启动时,初始管理员密码打印在服务端控制台(<code>./ops.sh logs</code>)。</p>
    </form>
  </div>
</body>
</html>`;
}

export function renderForbidden(user, message) {
  return layout('无权访问', `
    <header class="page-head"><div><p class="eyebrow">Forbidden</p><h1>无权访问</h1><p>${escapeHtml(message || '当前账号的角色不允许访问该页面或执行该操作。')}</p></div><a class="button secondary" href="/">返回总览</a></header>
    <article class="panel"><p>当前账号 <code>${escapeHtml(user?.username || '-')}</code>,角色 <strong>${escapeHtml(ROLE_LABELS[user?.role] || user?.role || '-')}</strong>。</p><p>如需更高权限,请联系管理员在「用户」页调整角色。</p></article>`, user);
}

export function renderUsers({ users, user, message, error }) {
  const roleOptions = (selected) => ROLES
    .map((role) => `<option value="${role}" ${role === selected ? 'selected' : ''}>${escapeHtml(ROLE_LABELS[role])}(${role})</option>`)
    .join('');

  const rows = users.map((row) => {
    const isSelf = row.username.toLowerCase() === String(user?.username || '').toLowerCase();
    return `<tr>
      <td><strong>${escapeHtml(row.username)}</strong>${isSelf ? '<small>当前登录</small>' : ''}</td>
      <td><form method="post" action="/users/role" class="inline-form">${csrfField(user)}<input type="hidden" name="username" value="${escapeHtml(row.username)}"><select name="role">${roleOptions(row.role)}</select><button class="secondary" type="submit">保存</button></form></td>
      <td><span class="badge ${row.disabled ? 'bad' : 'good'}">${row.disabled ? '已禁用' : '正常'}</span></td>
      <td>${escapeHtml((row.createdAt || '').slice(0, 19).replace('T', ' '))}</td>
      <td>${escapeHtml(row.lastLoginAt ? row.lastLoginAt.slice(0, 19).replace('T', ' ') : '从未登录')}</td>
      <td class="user-ops">
        <form method="post" action="/users/password" class="inline-form">${csrfField(user)}<input type="hidden" name="username" value="${escapeHtml(row.username)}"><input name="password" type="password" placeholder="新密码(≥8位)" required><button class="secondary" type="submit">重置</button></form>
        <form method="post" action="/users/toggle" class="inline-form">${csrfField(user)}<input type="hidden" name="username" value="${escapeHtml(row.username)}"><input type="hidden" name="disabled" value="${row.disabled ? '0' : '1'}"><button class="secondary" type="submit">${row.disabled ? '启用' : '禁用'}</button></form>
        <form method="post" action="/users/delete" class="inline-form" onsubmit="return confirm('确认删除账号 ${escapeHtml(row.username)}?')">${csrfField(user)}<input type="hidden" name="username" value="${escapeHtml(row.username)}"><button class="danger" type="submit">删除</button></form>
      </td>
    </tr>`;
  }).join('');

  return layout('用户', `
    <header class="page-head"><div><p class="eyebrow">Access control</p><h1>账号与权限</h1><p>三级角色对应 <a href="/docs/03">安全模型</a> 的风险分级。修改角色或禁用账号对目标用户的<strong>当前会话立即生效</strong>。</p></div></header>
    ${message ? `<section class="risk-banner ok-banner"><strong>操作成功</strong><span>${escapeHtml(message)}</span></section>` : ''}
    ${error ? `<section class="risk-banner"><strong>操作失败</strong><span>${escapeHtml(error)}</span></section>` : ''}
    <section class="panel wide">
      <div class="panel-head"><h2>角色说明</h2><span>权限自上而下累加</span></div>
      <table><thead><tr><th>角色</th><th>可访问</th></tr></thead><tbody>
        <tr><td><strong>只读 viewer</strong></td><td>总览、服务、日志、审计、计划文档</td></tr>
        <tr><td><strong>运维 operator</strong></td><td>以上 + 发布页全部白名单动作(git、dry-run、备份、health、单服务重启/build)</td></tr>
        <tr><td><strong>管理员 admin</strong></td><td>以上 + 本页账号管理</td></tr>
      </tbody></table>
    </section>
    <section class="panel wide">
      <div class="panel-head"><h2>账号列表</h2><span>共 ${users.length} 个</span></div>
      <table><thead><tr><th>用户名</th><th>角色</th><th>状态</th><th>创建时间</th><th>最近登录</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small-text">为避免把自己锁在门外:最后一个可用管理员不能被降级、禁用或删除;也不能删除当前登录的账号。</p>
    </section>
    <section class="panel wide">
      <div class="panel-head"><h2>新建账号</h2><span>密码至少 8 位</span></div>
      <form method="post" action="/users/create" class="user-create">
        ${csrfField(user)}
        <input name="username" placeholder="用户名(3-32 位字母数字 _ . -)" required>
        <input name="password" type="password" placeholder="初始密码(≥8位)" required>
        <select name="role">${roleOptions('viewer')}</select>
        <button type="submit">创建</button>
      </form>
    </section>`, user);
}

export function renderMarkdownDoc(title, markdown, user) {
  const html = escapeHtml(markdown)
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^- \[x\] (.+)$/gm, '<p class="task done">✓ $1</p>')
    .replace(/^- \[ \] (.+)$/gm, '<p class="task">□ $1</p>')
    .replace(/^- (.+)$/gm, '<p class="bullet">• $1</p>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n{2,}/g, '\n');

  return layout(title, `
    <header class="page-head"><div><p class="eyebrow">Design document</p><h1>${escapeHtml(title)}</h1></div><a class="button secondary" href="/docs">返回计划</a></header>
    <article class="panel markdown">${html}</article>`, user);
}
