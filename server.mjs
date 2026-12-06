import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vault, zone, themes, scripts, reading } from './lib/config.mjs';
import {
  setup, trim, id, now, current, makeRound, loadCourse, listCourses, saveCourse, getAssets, setAssets,
  getConfig, setConfig, serial, fail, vaultIndex, preview, opened, classification, imageExt, audioExt, suffix,
  courseDir, absoluteMaterial, sendFile, within, safeName, write,
} from './lib/store.mjs';
import { engines, hasEngine, suggestEngine, engineStatus, codexQuota } from './lib/engines.mjs';
import { jobNames, pipelineFileLimit, taskPromptFile, taskSummary } from './lib/production.mjs';
import { list } from './lib/generate.mjs';
import { workflow, courseStatus, addAudio, addPipelineArtifact, draftPlan } from './lib/workflow.mjs';
import { deckHTML, outlineHTML, visuals } from './lib/exports.mjs';
import { seconds } from './lib/timing.mjs';

const publicRoot = fileURLToPath(new URL('./public', import.meta.url));
const port = Number(process.env.COURSE_PORT || 8765);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('COURSE_PORT 需要 1 到 65535 之间的端口。');
const serverHost = '127.0.0.1';
const allowedHosts = new Set([serverHost + ':' + port, 'localhost:' + port]);
const modeNames = { main: '五步研发', quick: '快速研发', scenario: '剧本杀类课程' };
const assetNames = { experience: '体验', case: '案例', quote: '金句' };
const staticFiles = { '/': ['index.html','text/html'], '/app.js': ['app.js','text/javascript'], '/style.css': ['style.css','text/css'] };
const exportTypes = { '.pdf': 'application/pdf', '.html': 'text/html; charset=utf-8', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const info = c => ({ id: c.id, title: c.title, mode: c.mode, example: c.example, updated: c.updated, round: current(c).number });
const disposition = (name, how = 'attachment') => how + "; filename*=UTF-8''" + encodeURIComponent(name).replace(/'/gu, '%27');

async function readBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) fail('上传超过大小限制。', 413);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail('上传超过大小限制。', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
async function readJSON(req) {
  if (!/^application\/json\b/iu.test(req.headers['content-type'] || '')) fail('期望 JSON 请求。', 415);
  const buffer = await readBody(req, 2 * 1024 * 1024);
  let body;
  try { body = JSON.parse(buffer.toString('utf8')); } catch { fail('请求内容不是有效 JSON。'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('请求需为对象。');
  return body;
}
function reply(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function html(res, content, isApp = false) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': isApp ? "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" :
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
  res.end(content);
}

async function serializedCourse(c) {
  const cfg = await getConfig();
  const rounds = await Promise.all(c.rounds.map(async r => ({ ...r,
    jobs: await Promise.all((r.jobs || []).map(job => taskSummary(c, r, job))),
  })));
  return { ...c, rounds, path: courseDir(c.id), engineInfo: engineStatus(c), status: courseStatus(c, current(c), cfg) };
}

async function createCourse(data) {
  const title = trim(data.title, 110);
  if (!title) fail('请填写课程名称。');
  const mode = typeof data.mode === 'string' && Object.hasOwn(modeNames, data.mode) ? data.mode : 'main';
  const imported = trim(data.imported?.content, 140000);
  if (data.imported && (!imported || !classification(data.imported.name) || classification(data.imported.name) !== 'text')) fail('请导入非空的 Markdown 或 TXT 文件。');
  if (imported.length > 90000) fail('文本超过 9 万字符。请先选取与本轮有关的章节再导入。');
  const seed = [trim(data.seed, 18000), imported].filter(Boolean).join('\n\n');
  const courseType = trim(data.courseType, 100);
  const tags = list(data.tags, 20, 40);
  if (data.engine && !hasEngine(data.engine)) fail('请选择Codex、WorkBuddy 或OpenCode。');
  const engine = data.engine || suggestEngine(courseType, tags);
  const engineHistory = [{ from: '', to: engine, at: now(), round: 1, reason: '' }];
  const c = { schema: 1, courseType, tags, engine, engineHistory, id: id(), rev: 0, title, mode, example: data.example === true, seed, created: now(), rounds: [makeRound(1)] };
  if (imported) {
    const output = within(courseDir(c.id), '导入材料/【V1】' + safeName(data.imported.name));
    await write(output, imported + '\n');
    c.import = { name: safeName(data.imported.name), file: path.relative(courseDir(c.id), output) };
  }
  await saveCourse(c);
  return serializedCourse(c);
}

async function home() {
  const [all, config, quota] = await Promise.all([listCourses(), getConfig(), codexQuota()]);
  const summary = all.map(c => ({ ...info(c), step: courseStatus(c, current(c), config).step }));
  const history = all.flatMap(c => c.rounds.flatMap(r => r.delivery.date && r.delivery.differences ?
    [{ ...info(c), round: r.number, date: r.delivery.date, reviewed: r.reviewConfirmed,
      timings: r.delivery.timings, preview: r.delivery.differences.slice(0, 180) }] : []))
    .sort((a,b) => b.date.localeCompare(a.date));
  const timingSamples = new Map();
  for (const run of history.filter(row => !row.example)) {
    for (const { title, start, end } of run.timings) {
      if (!start || !end) continue;
      const minutes = (seconds(end) - seconds(start)) / 60;
      if (minutes > 0) timingSamples.set(title, [...(timingSamples.get(title) || []), minutes]);
    }
  }
  const timingPatterns = [...timingSamples].filter(([, values]) => values.length > 1).map(([title, values]) => ({
    title, count: values.length, range: Math.floor(Math.min(...values)) + '–' + Math.ceil(Math.max(...values)) + ' 分钟',
  }));
  return { courses: summary, history, timingPatterns, engines, quota, jobNames, themes, modes: modeNames, assetNames, scripts, reading, zone };
}

async function promptsEdit(data) {
  return serial('config', async () => {
    const config = await getConfig();
    if (data.kind === 'quality') {
      if (data.version !== config.quality.version) fail('标准已更新，请刷新。', 409);
      if (!Array.isArray(data.items) || data.items.length < 6 || data.items.length > 30) fail('请保留六项基础维度，最多可保存 30 项。');
      const items = data.items.map(x => ({ name: trim(x?.name, 60), rule: trim(x?.rule, 3000) }));
      if (items.some(x => !x.name) || new Set(items.map(x => x.name)).size !== items.length) fail('维度名称必须填写且唯一。');
      const baseline = config.quality.history[0]?.items || config.quality.items;
      if (!baseline.slice(0,6).every(item => items.some(x => x.name === item.name))) fail('请保留六项基础维度。');
      const { version, items: previous, history } = config.quality;
      config.quality = { version: version + 1, items, history: [...history, { version, items: previous, at: now() }] };
    } else {
      const prompt = config.prompts[data.key];
      if (data.key === 'deck' || !Object.hasOwn(config.prompts, data.key) || !prompt) fail('未知提示词。');
      if (data.action === 'activate') {
        if (!prompt.versions.some(x => x.version === data.version)) fail('找不到该版本。');
        prompt.active = data.version;
      } else {
        const content = trim(data.content, 8000);
        if (!content) fail('提示词不可为空。');
        if (data.active !== prompt.active) fail('提示词已更新，请刷新。', 409);
        const version = Math.max(...prompt.versions.map(x => x.version)) + 1;
        prompt.versions.push({ version, content, created: now() });
        prompt.active = version;
      }
    }
    await setConfig(config);
    return config;
  });
}

async function createAsset(data) {
  return serial('assets', async () => {
    const all = await getAssets();
    const type = data.type;
    const title = trim(data.title, 100), body = trim(data.body, 18000);
    if (!Object.hasOwn(assetNames, type) || !title || !body) fail('请选择素材类型并填入标题和内容。');
    const source = trim(data.source, 350), effect = trim(data.effect, 3500);
    if (type === 'experience' && !effect) fail('体验素材需要记录适用情境或预期效果。');
    if (!source) fail('请填写素材来源，例如个人积累、课堂现场或 AI 建议待核实。');
    let linked = '';
    if (data.course) {
      const c = await loadCourse(data.course);
      linked = c.title + ' · 第 ' + current(c).number + ' 轮';
    }
    const existing = all.find(x => x.type === type && x.title === title && x.body === body);
    if (existing) return { all, asset: existing };
    const asset = { id: id(), type, title, body, source, effect, linked, at: now() };
    const target = path.join(zone, '素材库', assetNames[type], '【V1】' + safeName(title) + '_' + asset.id + '.md');
    await write(target, '# ' + title + '\n\n' + body + '\n\n来源 · ' + source + (linked ? '\n\n课程 · ' + linked : '') +
      (effect ? '\n\n适用情境或效果 · ' + effect : '') + '\n');
    all.unshift(asset);
    await setAssets(all);
    return { all, asset };
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const host = req.headers.host;
    if (!allowedHosts.has(host)) fail('工作台仅接受本机地址。', 403);
    if (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== 'http://' + host)) fail('工作台仅接受同源请求。', 403);
    const { pathname, searchParams: q } = new URL(req.url, 'http://' + host);
    const get = req.method === 'GET', post = req.method === 'POST';
    if (get && pathname === '/healthz') return reply(res, { service: 'course-rd-workbench', status: 'ok' });
    if (get && Object.hasOwn(staticFiles, pathname)) {
      const [name, type] = staticFiles[pathname];
      const data = await fs.readFile(path.join(publicRoot, name), 'utf8');
      if (pathname === '/') return html(res, data, true);
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return res.end(data);
    }
    if (get && pathname === '/api/quota') return reply(res, { notice: await codexQuota() });
    if (get && pathname === '/api/suggest-engine') return reply(res, { suggested: suggestEngine(trim(q.get('type'), 100), [trim(q.get('tags'), 900)]) });
    if (get && pathname === '/api/home') return reply(res, await home());
    if (post && pathname === '/api/courses') return reply(res, await createCourse(await readJSON(req)), 201);
    if (get && pathname === '/api/config') return reply(res, await getConfig());
    if (post && pathname === '/api/config') return reply(res, await promptsEdit(await readJSON(req)));
    if (get && pathname === '/api/assets') return reply(res, await getAssets());
    if (post && pathname === '/api/assets') return reply(res, await createAsset(await readJSON(req)), 201);
    if (get && pathname === '/api/vault/search') {
      const query = trim(q.get('q'), 250).normalize('NFC').toLowerCase();
      const kind = q.get('kind');
      if (!query) return reply(res, { items: [], more: false });
      const words = query.split(/\s+/u);
      const items = (await vaultIndex()).filter(rel => {
        const value = rel.normalize('NFC').toLowerCase();
        return (!kind || classification(rel) === kind) && words.every(x => value.includes(x));
      }).sort((a,b) => Number(path.basename(b).toLowerCase().includes(query)) -
        Number(path.basename(a).toLowerCase().includes(query)) || a.length - b.length);
      const offset = Math.max(0, Math.min(100000, Number(q.get('offset')) || 0));
      return reply(res, { items: items.slice(offset, offset + 60).map(rel => ({ rel, kind: classification(rel) })), more: items.length > offset + 60 });
    }
    if (get && pathname === '/api/vault/preview') return reply(res, await preview(q.get('path')));
    if (get && pathname === '/api/vault/image') {
      const rel = q.get('path');
      const type = imageExt.get(suffix(rel || ''));
      if (!type) fail('请选择图片。');
      const { full, info } = await opened(vault, rel);
      return sendFile(res, full, info, type);
    }
    const matched = pathname.match(/^\/api\/courses\/([a-z0-9-]+)(?:\/([a-z-]+))?$/u);
    if (matched) {
      const [, cid, command] = matched;
      if (get) {
        const c = await loadCourse(cid);
        if (!command) return reply(res, await serializedCourse(c));
        const rn = Number(q.get('round')) || current(c).number;
        const r = c.rounds.find(x => x.number === rn);
        if (!r) fail('找不到这一轮。', 404);
        if (command === 'preview') {
          const theme = q.get('theme');
          const deck = Object.hasOwn(themes, theme) ? r.decks[theme] : null;
          if (q.get('target') === 'deck' && deck) return html(res, deckHTML(c.title, deck, await visuals(c, r, deck), c.example));
          if (q.get('target') !== 'deck' && draftPlan(c, r)) return html(res, outlineHTML(draftPlan(c, r), c.example));
          fail('本轮还没有预览内容。', 404);
        }
        if (command === 'material') {
          const ref = r.references.find(x => x.id === q.get('id'));
          if (!ref) fail('档案中没有该参考材料。', 404);
          if (ref.kind === 'text') return reply(res, { excerpt: ref.excerpt, source: ref.source });
          const { full, info } = await absoluteMaterial(c, ref);
          return sendFile(res, full, info, imageExt.get(suffix(full)));
        }
        if (command === 'file') {
          const file = q.get('file');
          const recordings = r.delivery.audio.map(x => x.file);
          const exports = Object.values(r.exports).flat().flatMap(x => Object.values(x.files));
          const coverFiles = (r.coverFiles || []).map(x => x.file);
          const production = Object.values(r.productionDecks || {}).flatMap(deck => Object.values(deck.files));
          const taskPrompts = (r.jobs || []).map(job => taskPromptFile(c, r, job));
          const taskResults = (r.jobs || []).flatMap(job => Object.values(job.artifacts || {}));
          if (![...recordings, ...exports, ...coverFiles, ...production, ...taskPrompts, ...taskResults, c.import?.file].includes(file) || !file) fail('该文件不属于本档案。', 404);
          const { full, info } = await opened(courseDir(cid), file);
          const type = exportTypes[suffix(full)] || audioExt.get(suffix(full)) || imageExt.get(suffix(full)) || 'text/plain; charset=utf-8';
          if (suffix(full) === '.html') res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; img-src data: blob:; media-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'");
          return sendFile(res, full, info, type, disposition(path.basename(full), q.get('view') === '1' ? 'inline' : 'attachment'));
        }
      }
      if (post && command === 'artifact') {
        if (req.headers['content-type'] !== 'application/octet-stream') fail('期望二进制文件。', 415);
        const filename = q.get('filename');
        if (!filename || filename.length > 220) fail('请选择受支持的文件。');
        const task = q.get('task');
        const data = await readBody(req, task ? pipelineFileLimit : 15 * 1024 * 1024);
        const c = await serial(cid, () => addPipelineArtifact(cid, Number(q.get('rev')), task, filename, data));
        return reply(res, await serializedCourse(c));
      }
      if (post && command === 'audio') {
        const file = q.get('filename');
        if (!file || file.length > 220) fail('录音文件名无效。');
        const upload = await readBody(req, 450 * 1024 * 1024);
        if (!upload.length) fail('录音文件为空。');
        const c = await serial(cid, () => addAudio(cid, upload, file, Number(q.get('rev'))));
        return reply(res, await serializedCourse(c));
      }
      if (post && command) {
        const value = await readJSON(req);
        const result = await serial(cid, () => workflow(cid, command, value));
        return reply(res, { ...result, course: await serializedCourse(result.course) });
      }
    }
    fail('找不到这个地址。', 404);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (!error.status) console.error(new Date().toISOString(), error.stack);
    reply(res, { error: error.status ? error.message : '本机操作失败，请查看启动终端中的错误。' }, error.status || 500);
  }
});
server.requestTimeout = 600000;

await setup();
server.listen(port, serverHost, () => console.log('课程研发工作台 · http://' + serverHost + ':' + port));
