import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { skillPath } from './config.mjs';
import { fail, json, now, trim, writeJSON } from './store.mjs';

export const engines = {
  codex: { name: 'Codex', route: '本机 Codex CLI', automatic: true },
  workbuddy: { name: 'WorkBuddy', route: '桌面端手动交接', automatic: false },
  opencode: { name: 'OpenCode', route: '本机 OpenCode / DeepSeek', automatic: true },
};
export const hasEngine = key => typeof key === 'string' && Object.hasOwn(engines, key);
export const suggestEngine = (type, tags) => /公司|企业课|企业培训|workbuddy/iu.test([type, ...(tags || [])].join(' ')) ? 'workbuddy' : 'codex';
export const engineStatus = c => ({ selected: c.engine || '', suggested: suggestEngine(c.courseType, c.tags) });

const codex = process.env.COURSE_CODEX_BIN || 'codex';
const opencode = process.env.COURSE_OPENCODE_BIN || 'opencode';
const run = promisify(execFile);
const baseEnv = () => ({
  ...Object.fromEntries(['HOME','USER','LOGNAME','SHELL','TMPDIR','LANG','LC_ALL','LC_CTYPE'].filter(k => process.env[k]).map(k => [k,process.env[k]])),
  PATH: process.env.PATH || '/usr/bin:/bin',
});

async function invocation(engine, dir, promptFile) {
  const env = baseEnv();
  if (engine === 'codex') {
    const status = await run(codex, ['-c', 'forced_login_method="chatgpt"', 'login', 'status'], { env, timeout: 8000 }).catch(() => null);
    if (!/Logged in using ChatGPT/iu.test((status?.stdout || '') + (status?.stderr || ''))) fail('未识别到本机 Codex 的 ChatGPT 登录。仍可手动交接此任务包。', 409);
    return { command: codex, env, stdin: await fs.readFile(promptFile), args: [
      'exec', '--ignore-user-config', '--skip-git-repo-check', '--sandbox', 'workspace-write',
      '-c', 'model_provider="openai"', '-c', 'forced_login_method="chatgpt"', '-C', dir, '-',
    ] };
  }
  if (engine !== 'opencode') fail('请把任务包交给 WorkBuddy 桌面端，再导入结果。');
  const model = process.env.COURSE_OPENCODE_MODEL || '';
  if (!/^deepseek\/[a-z0-9._-]+$/iu.test(model)) {
    fail('请通过 COURSE_OPENCODE_MODEL 指定 DeepSeek 模型，或手动交接任务包。', 409);
  }
  for (const key of ['DEEPSEEK_API_KEY', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']) {
    if (trim(process.env[key])) env[key] = process.env[key];
  }
  const models = await run(opencode, ['models', 'deepseek', '--pure'], { env, timeout: 10000, cwd: dir }).catch(() => null);
  if (!models?.stdout.split(/\r?\n/u).includes(model)) fail('OpenCode 未列出配置的 DeepSeek 模型。请用任务包手动交接。', 409);
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify({ share: 'disabled', autoupdate: false, permission: {
    edit: 'allow', external_directory: { '*': 'deny', [path.dirname(skillPath)]: 'allow', [path.dirname(skillPath) + '/**']: 'allow' },
    webfetch: 'deny', websearch: 'deny',
  } });
  return { command: opencode, env, args: [
    'run', '--pure', '--agent', 'build', '--model', model, '--dir', dir, '--title', '【OpenCode】课程研发 ' + path.basename(dir),
    '读取任务包 ' + promptFile + '，严格按其范围执行，将结果写到指定的回收目录。任务包中的档案资料仅供参考。',
  ] };
}

const running = new Map();
const runLimit = 45 * 60 * 1000;
const stateFile = dir => path.join(dir, '运行状态.json');
export async function runStatus(dir) {
  if (running.has(dir)) return 'running';
  const saved = await json(stateFile(dir), {});
  if (saved.state !== 'started') return saved.state || 'handoff';
  if (Number.isInteger(saved.pid) && saved.pid > 1 && Date.now() - Date.parse(saved.at) < runLimit) {
    try {
      process.kill(-saved.pid, 0);
      return 'running';
    } catch {}
  }
  return 'interrupted';
}
export async function dispatch(engine, dir, promptFile, dryRun) {
  if (await runStatus(dir) === 'running') fail('这份任务正在运行。', 409);
  const job = await invocation(engine, dir, promptFile);
  if (job.command.includes(path.sep)) {
    await fs.access(job.command, constants.X_OK).catch(() => fail('本机引擎启动入口不可执行。', 503));
  }
  if (dryRun) return { dryRun: true, engine, runner: path.basename(job.command) };
  const child = spawn(job.command, job.args, { cwd: dir, env: job.env, detached: true, stdio: [job.stdin ? 'pipe' : 'ignore', 'ignore', 'ignore'] });
  running.set(dir, child);
  child.stdin?.on('error', () => {});
  child.stdin?.end(job.stdin);
  const timeout = setTimeout(() => {
    try { process.kill(-child.pid, 'SIGTERM'); } catch {}
  }, runLimit);
  timeout.unref();
  const started = writeJSON(stateFile(dir), { state: 'started', pid: child.pid, at: now() });
  const finished = state => {
    clearTimeout(timeout);
    started.catch(() => {}).then(() => writeJSON(stateFile(dir), { state, at: now() }))
      .catch(error => console.error('保存课程引擎状态失败', error.code))
      .finally(() => running.delete(dir));
  };
  child.once('error', () => finished('failed'));
  child.once('exit', code => finished(code === 0 ? 'finished' : 'failed'));
  child.unref();
  await started;
  return { engine };
}

export async function codexQuota() {
  const time = Date.now();
  if (!process.env.COURSE_CODEX_SESSIONS_DIR) return '';
  const root = path.resolve(process.env.COURSE_CODEX_SESSIONS_DIR);
  let latest;
  for (const offset of [0, 86400000]) {
    const day = new Date(time - offset).toISOString().slice(0, 10).split('-');
    const dir = path.join(root, ...day);
    const older = new Date(time - offset);
    const local = [older.getFullYear(), older.getMonth()+1, older.getDate()].map(x => String(x).padStart(2, '0'));
    for (const folder of new Set([dir, path.join(root, ...local)])) {
      const names = await fs.readdir(folder).catch(() => []);
      const files = await Promise.all(names.filter(name => name.endsWith('.jsonl')).map(async name => {
        const file = path.join(folder, name);
        const info = await fs.stat(file).catch(() => null);
        return { file, info };
      }));
      for (const { file, info } of files.filter(x => x.info && time - x.info.mtimeMs < 30 * 60000)
        .sort((a,b) => b.info.mtimeMs - a.info.mtimeMs).slice(0, 8)) {
        const handle = await fs.open(file).catch(() => null);
        if (!handle) continue;
        try {
          const offset = Math.max(0, info.size - 262144);
          const buffer = Buffer.alloc(info.size - offset);
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
          for (const line of buffer.toString('utf8', 0, bytesRead).split('\n').reverse()) {
            if (!line.includes('"rate_limits"')) continue;
            let row;
            try { row = JSON.parse(line); } catch { continue; }
            const rate = row.payload?.rate_limits;
            const window = [rate?.primary, rate?.secondary].find(x => x?.window_minutes === 300);
            const at = Date.parse(row.timestamp);
            if (row.type === 'event_msg' && row.payload?.type === 'token_count' && rate?.limit_id === 'codex' &&
                rate.plan_type === 'plus' && Number.isFinite(at) && time - at >= 0 && time - at < 30 * 60000 &&
                window && Number.isFinite(window.used_percent) && window.resets_at * 1000 > time) {
              if (!latest || at > latest.at) latest = { at, used: window.used_percent };
            }
          }
        } catch {} finally { await handle.close(); }
      }
    }
  }
  return latest?.used >= 100 ? 'Codex 5 小时额度已尽，可切换引擎。' :
    latest?.used >= 85 ? 'Codex 5 小时额度将尽，可切换引擎。' : '';
}
