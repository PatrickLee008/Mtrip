import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createUser } from '../src/auth.js';

// 只复制程序文件。临时项目没有真实 Git 远端、数据库、部署脚本或 Ops 数据。
export async function startFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mtrip-ops-test-'));
  const app = path.join(root, 'ops');
  const config = { dataDir: path.join(app, 'data') };
  const password = randomBytes(20).toString('hex');
  let child;
  async function close() {
    if (child && child.exitCode === null && !child.signalCode) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
  try {
    await fs.mkdir(app);
    for (const name of ['src', 'package.json', 'public']) {
      await fs.cp(new URL('../' + name, import.meta.url), path.join(app, name), { recursive: true });
    }
    for (const role of ['operator', 'admin', 'viewer']) {
      await createUser(config, { username: role, password, role });
    }
    await fs.mkdir(path.join(root, 'scripts'));
    await fs.writeFile(path.join(root, 'scripts/auto-deploy.sh'), `set -eu
echo "$*" >> calls
echo "模拟命令 $*"
case "$*" in
  --dry-run*) echo "[dry-run] 仅打印决策,不执行迁移/构建/重启/合并"; exit 0 ;;
  --apply-db)
    echo "[OK] 第 2 次探活通过，服务已就绪"
    echo "[OK] 已记录完整发布成功点: 47af1b49" ;;
esac
echo "[OK] 自动部署完成:数据库[已核对]"
echo "npm warn deprecated" >&2
`);
    const file = path.join(app, 'config.test.json');
    await fs.writeFile(file, JSON.stringify({
      projectRoot: root, host: '127.0.0.1', port: 0, enableActions: true,
      dockerCommand: ['mock-docker-not-installed'], servicePorts: {}, appPoolServices: [], gatewayUrl: 'http://127.0.0.1:1'
    }));
    const env = { ...process.env, MTRIP_OPS_CONFIG: file };
    for (const key of ['MTRIP_OPS_HOST', 'MTRIP_OPS_PORT', 'MTRIP_OPS_ENABLE_ACTIONS', 'GIT_DIR', 'GIT_WORK_TREE']) delete env[key];
    if (process.platform === 'win32') {
      const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
      env[key] = path.join(env.ProgramFiles, 'Git', 'bin') + path.delimiter + env[key];
    }
    child = spawn(process.execPath, ['src/server.js'], { cwd: app, env, windowsHide: true });
    const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    const url = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (!url) throw new Error('Ops test startup failed');
    return { root, config, password, url, close };
  } catch (error) {
    await close();
    throw error;
  }
}
