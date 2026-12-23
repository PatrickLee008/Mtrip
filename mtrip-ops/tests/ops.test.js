import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { startFixture } from './fixture.js';
import { setDisabled, setRole, createSession, getSession } from '../src/auth.js';
import { actionSummary, layout, renderActions } from '../src/render.js';
import { runWhitelistedCommand } from '../src/runner.js';

let site;
before(async () => { site = await startFixture(); });
after(async () => { await site?.close(); });

function request(route, cookie = '', form) {
  return fetch(site.url + route, {
    redirect: 'manual', headers: { cookie },
    method: form ? 'POST' : 'GET', body: form ? new URLSearchParams(form) : undefined
  });
}

async function login(username, next = '/', expected = next) {
  const r = await request('/login', '', { username, password: site.password, next });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), expected);
  return r.headers.get('set-cookie').split(';')[0];
}

async function redirect(cookie, next, expected) {
  const r = await request('/login?next=' + encodeURIComponent(next), cookie);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), expected);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('set-cookie'), null);
}

test('原页面和查询参数在表单登录及有效会话回跳时均保留', async () => {
  const page = '/logs?q=%E9%85%92%E5%BA%97&status=500';
  const guest = await request(page);
  const where = guest.headers.get('location');
  assert.equal(where, '/login?next=' + encodeURIComponent(page));
  const form = await request(where);
  assert.equal(form.status, 200);
  assert.match(await form.text(), /&amp;status=500/);
  const cookie = await login('operator', page);
  await redirect(cookie, '/logs?q=酒店&status=500', page);
  await redirect(cookie, '/actions?target=merchant-app', '/actions?target=merchant-app');
  assert.equal((await request('/login', cookie)).headers.get('location'), '/');
});

test('仅回到有权限的站内 GET 页面，权限变化立即生效', async () => {
  const cookie = await login('viewer', '/actions', '/');
  await redirect(cookie, '/actions', '/');
  assert.equal((await request('/actions', cookie)).status, 403);
  const admin = await login('admin', '/users');
  await redirect(admin, '/users', '/users');
  const op = await login('operator', '/users', '/');
  for (const next of ['/login', '/users', '/logout', '/api/health', '/actions/deploy-auto', '/users/create',
    '/unknown', '//example.org', '/\\example.org', 'https://example.org', '/logs\n', '/docs/../login']) {
    await redirect(op, next, '/');
  }
  await setRole(site.config, 'viewer', 'operator');
  await redirect(cookie, '/actions', '/actions');
  await setRole(site.config, 'viewer', 'viewer');
});

test('退出后、会话无效及账号禁用时显示表单；不重放动作', async () => {
  const cookie = await login('viewer');
  const html = await (await request('/audit', cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await request('/logout', cookie, { csrf })).status, 302);
  for (const c of [cookie, '', 'mtrip_ops_sid=%', 'mtrip_ops_sid=invalid']) {
    const r = await request('/login', c);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /登录运维控制台/);
    assert.equal((await request('/api/health', c)).status, 401);
    assert.equal((await request('/actions/deploy-auto', c, {})).headers.get('location'), '/login?next=%2F');
  }
  const revoked = await login('viewer');
  await setDisabled(site.config, 'viewer', true);
  assert.equal((await request('/login', revoked)).status, 200);
  await setDisabled(site.config, 'viewer', false);
  const old = await login('viewer');
  const admin = await login('admin');
  const page = await (await request('/users', admin)).text();
  const token = page.match(/name="csrf" value="([^"]+)"/)[1];
  const reset = await request('/users/password', admin, { csrf: token, username: 'viewer', password: site.password + '2' });
  assert.equal(reset.status, 200);
  assert.equal((await request('/login', old)).status, 200);
});

test('隔离脚本记录四种发布参数，缺少模式、越权、缺少 CSRF 和未知目标不执行', async () => {
  const cookie = await login('operator');
  const html = await (await request('/actions', cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)[1];
  assert.match(html, /商户 H5 · merchant-app/);
  assert.match(html, /Git 状态不可用/);
  assert.doesNotMatch(html, /工作区干净/);
  const url = '/actions/deploy-target';
  const target = 'merchant-app';
  assert.equal((await request(url, cookie, { mode: 'run', target })).status, 403);
  assert.equal((await request(url, cookie, { csrf, target })).status, 400);
  assert.equal((await request('/actions/service', cookie, { csrf, command: 'deploy-auto' })).status, 400);
  assert.match(await (await request(url, cookie, { csrf, target: 'other', mode: 'run' })).text(), /Unknown or forbidden/);
  for (const [route, form, expected] of [
    [url, { target, mode: 'dry' }, '预检完成，尚未发布'],
    [url, { target, mode: 'run' }, '指定目标发布完成'],
    ['/actions/deploy-dry-run', {}, '预检完成，尚未发布'],
    ['/actions/deploy-auto', {}, '发布成功 · 47af1b49']
  ]) {
    const response = await request(route, cookie, { csrf, ...form });
    const body = await response.text();
    assert.ok(body.includes(expected), body.slice(-380));
  }
  const calls = await readFile(path.join(site.root, 'calls'), 'utf8');
  assert.deepEqual(calls.trim().split(/\r?\n/), ['--dry-run merchant-app', 'merchant-app', '--dry-run --apply-db', '--apply-db']);
  const events = (await readFile(path.join(site.config.dataDir, 'audit.log'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(events.filter(e => e.type === 'command-end' && e.ok && e.user === 'operator').length, 4);
});

test('动作关闭时界面和服务端均禁止操作', async () => {
  const config = { enableActions: false };
  const html = renderActions({ config, deployGroups: [], services: [], user: { role: 'operator' } });
  assert.match(html, /disabled>执行自动部署/);
  assert.equal((await runWhitelistedCommand(config, 'deploy-auto')).code, 403);
});

const success = '[OK] 已记录完整发布成功点: 47af1b49\n[OK] 自动部署完成:数据库[已核对]';
for (const [label, data, expected] of [
  ['迁移复核', { stdout: '全部迁移成功，共执行 1 个版本，完整账本复核通过\n' + success }, '已执行 1 项迁移'],
  ['探活重试', { stdout: '000\n[OK] 第 2 次探活通过，服务已就绪\n401\n' + success, stderr: 'npm warn' }, '探活重试后恢复'],
  ['占锁返回零', { stdout: '[WARN] 已有一个 auto-deploy 在运行(锁 test),本次跳过' }, '本次已跳过'],
  ['超时', { stdout: success, ok: false, interrupted: true }, '待核实'],
  ['无变更', { stdout: '[OK] 代码与上次成功发布点一致，无需部署' }, '无需部署'],
  ['缺少成功点', { stdout: '[OK] 自动部署完成:数据库[已核对]' }, '待核实'],
  ['结果冲突', { stdout: success, stderr: '[FAIL] 操作失败' }, '待核实'],
  ['预构建失败', { ok: false, stderr: '[FAIL] 网页预构建或备份失败' }, '预构建阶段停止'],
  ['回退成功', { ok: false, stdout: '[WARN] 已恢复切换前的版本' }, '已恢复切换前的版本'],
  ['回退失败', { ok: false, stderr: '[FAIL] 回退未全部成功' }, '回退未完成']
]) {
  test('结果摘要 · ' + label, () => {
    const summary = actionSummary({ name: 'deploy-auto', ok: true, ...data });
    assert.ok(summary.join(' ').includes(expected));
  });
}

test('闲置超过 8 小时的会话失效', (t) => {
  const start = Date.now();
  const id = createSession({ username: 'operator', role: 'operator' }, '127.0.0.1');
  t.mock.method(Date, 'now', () => start + 8 * 3600000 + 100);
  assert.equal(getSession(site.config, id), null);
});

test('移动导航和桌面共用一套按角色过滤的菜单，登录页不加载抽屉', async () => {
  for (const role of ['viewer', 'operator', 'admin']) {
    const html = layout('总览', '', { role, username: role });
    assert.match(html, /aria-expanded="false" aria-controls="mobile-nav"/);
    assert.match(html, /<dialog id="mobile-nav"/);
    assert.equal(html.match(/<nav /g).length, 1);
    assert.equal(html.includes('href="/actions"'), role !== 'viewer');
    assert.equal(html.includes('href="/users"'), role === 'admin');
  }
  assert.doesNotMatch(await (await request('/login')).text(), /mobile-nav/);
  assert.match((await request('/public/app.js')).headers.get('content-type'), /javascript/);
});
