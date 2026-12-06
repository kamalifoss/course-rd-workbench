import { promises as fs, createReadStream } from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { vault, zone, prompts, dimensions } from './config.mjs';

export const courses = path.join(zone, '课程档案');
export const library = path.join(zone, '素材库');
const config = path.join(zone, '系统配置', '提示词与自检.json');
const libraryFile = path.join(library, '素材索引.json');
const queue = new Map();

export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function serial(key, fn) {
  const task = (queue.get(key) || Promise.resolve()).catch(() => {}).then(fn);
  queue.set(key, task);
  return task.finally(() => { if (queue.get(key) === task) queue.delete(key); });
}

export const id = () => randomUUID().slice(0, 12);
export const now = () => new Date().toISOString();
export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const trim = (value, max = 24000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const safeName = value => trim(value, 110).replace(/[\\/:*?"<>|\u0000-\u001f]/gu, ' ').replace(/^\.+/u, '').trim() || '未命名';
export const unique = values => [...new Set(values.filter(Boolean))];

export async function write(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    await fs.writeFile(temporary, value);
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
}

export async function json(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; }
}
export const writeJSON = (file, value) => write(file, JSON.stringify(value, null, 2) + '\n');

export function within(root, rel) {
  if (!rel || typeof rel !== 'string' || path.isAbsolute(rel)) fail('文件路径无效。');
  const full = path.resolve(root, rel);
  const difference = path.relative(root, full);
  if (!difference || difference.startsWith('..' + path.sep) || difference === '..' || path.isAbsolute(difference)) fail('文件超出允许目录。');
  return full;
}

export async function opened(root, rel) {
  const full = within(root, rel);
  const real = await fs.realpath(full).catch(error => {
    if (error.code === 'ENOENT') fail('源文件已移动或不可读。', 404);
    throw error;
  });
  const realRoot = await fs.realpath(root);
  within(realRoot, path.relative(realRoot, real));
  const info = await fs.stat(real);
  if (!info.isFile()) fail('请选择单个文件。');
  return { full: real, info };
}

export function courseDir(cid) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{3}$/u.test(cid || '')) fail('课程编号无效。', 404);
  return within(courses, cid);
}

export const current = c => c.rounds.at(-1);
export const version = r => '【V' + r.number + '】';
export const roundDir = (cid, r) => path.join(courseDir(cid), version(r) + '第' + r.number + '轮');
export const emptyDecisions = () => ({ decided: [], options: [], open: [], rejected: [] });

export function makeRound(number, carry = null) {
  return {
    number, created: now(), carry, intake: null, intakeConfirmed: false,
    design: { turns: [], decisions: emptyDecisions() }, outline: null, outlineConfirmed: false,
    quick: { turns: [], plan: null, confirmed: false }, decks: {}, checks: {}, exports: {},
    delivery: { date: '', differences: '', observations: '', feedback: '', transcript: '', audio: [], timings: [], timingNote: '' },
    review: null, reviewConfirmed: false, scenario: [], references: [], pickedAssets: [],
  };
}

export async function loadCourse(cid) {
  return json(path.join(courseDir(cid), '档案.json'), null).then(result => {
    if (!result) fail('找不到课程档案。', 404);
    return result;
  });
}

export async function saveCourse(c) {
  c.updated = now();
  c.rev += 1;
  await writeJSON(path.join(courseDir(c.id), '档案.json'), c);
}

export async function listCourses() {
  const entries = await fs.readdir(courses, { withFileTypes: true });
  const items = await Promise.all(entries.filter(entry => entry.isDirectory() && /^[a-f0-9]{8}-[a-f0-9]{3}$/u.test(entry.name))
    .map(entry => json(path.join(courses, entry.name, '档案.json'), null)));
  return items.filter(Boolean).sort((a, b) => b.updated.localeCompare(a.updated));
}

export async function getConfig() {
  return json(config, {
    prompts: Object.fromEntries(Object.entries(prompts).map(([key, [name, content]]) =>
      [key, { name, active: 1, versions: [{ version: 1, content, created: null }] }])),
    quality: { version: 1, items: dimensions.map(name => ({ name, rule: '' })), history: [] },
  });
}

export async function setConfig(value) { return writeJSON(config, value); }
export async function getAssets() { return json(libraryFile, []); }
export async function setAssets(value) { return writeJSON(libraryFile, value); }

export async function setup() {
  if (!process.env.COURSE_VAULT) await fs.mkdir(vault, { recursive: true });
  if (!(await fs.stat(vault).catch(() => null))?.isDirectory()) fail('找不到知识库目录，请检查 COURSE_VAULT。');
  await Promise.all([fs.mkdir(courses, { recursive: true }), fs.mkdir(library, { recursive: true }),
    fs.mkdir(path.dirname(config), { recursive: true })]);
  if (!(await fs.stat(config).catch(() => null))) await setConfig(await getConfig());
}

export const imageExt = new Map([['.png','image/png'], ['.jpg','image/jpeg'], ['.jpeg','image/jpeg'],
  ['.webp','image/webp'], ['.gif','image/gif'], ['.avif','image/avif'], ['.bmp','image/bmp']]);
export const noteExt = new Set(['.md','.txt','.markdown']);
export const audioExt = new Map([['.mp3','audio/mpeg'], ['.wav','audio/wav'], ['.m4a','audio/mp4'], ['.mp4','video/mp4'],
  ['.mov','video/quicktime'], ['.aac','audio/aac'], ['.flac','audio/flac'], ['.ogg','audio/ogg'], ['.opus','audio/ogg'], ['.webm','audio/webm'], ['.amr','audio/amr']]);
export const suffix = file => typeof file === 'string' ? path.extname(file).toLowerCase() : '';
export const classification = file => imageExt.has(suffix(file)) ? 'image' : noteExt.has(suffix(file)) ? 'text' : '';

let indexPromise, indexedAt = 0;
export async function vaultIndex() {
  if (indexPromise && Date.now() - indexedAt < 60000) return indexPromise;
  indexedAt = Date.now();
  indexPromise = (async () => {
    const index = [];
    async function gather(dir) {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if ([courses, library, path.dirname(config)].includes(full)) continue;
        if (entry.isDirectory()) await gather(full);
        if (entry.isFile() && classification(entry.name)) index.push(path.relative(vault, full));
      }
    }
    await gather(vault);
    return index;
  })();
  return indexPromise;
}

export async function readExcerpt(file, max = 180000) {
  const handle = await fs.open(file, 'r');
  try {
    const buffer = Buffer.alloc(max);
    const { bytesRead } = await handle.read(buffer, 0, max, 0);
    return buffer.subarray(0, bytesRead).toString('utf8').replace(/\uFFFD$/u, '');
  } finally { await handle.close(); }
}

export async function preview(rel) {
  const kind = classification(rel);
  if (!kind) fail('这里只支持文本与图片。');
  const { full, info } = await opened(vault, rel);
  if (kind === 'image') return { kind, rel };
  const content = await readExcerpt(full);
  const candidates = new Set();
  for (const match of content.matchAll(/!\[\[([^\]|#]+)(?:[^\]]*)\]\]|!\[[^\]]*\]\(([^)]+)\)/gu)) {
    let target = trim(match[1] || match[2]);
    try { target = decodeURIComponent(target.replace(/^<|>$/gu, '')); } catch {}
    if (imageExt.has(suffix(target))) candidates.add(target);
    if (candidates.size >= 60) break;
  }
  const index = candidates.size ? await vaultIndex() : [];
  const indexSet = new Set(index);
  const pictures = new Set();
  for (const target of candidates) {
    const local = path.normalize(path.join(path.dirname(rel), target));
    if (indexSet.has(local)) pictures.add(local);
    else if (indexSet.has(target)) pictures.add(target);
    else index.filter(item => item.endsWith('/' + target) || path.basename(item) === target).slice(0, 4).forEach(item => pictures.add(item));
  }
  return { kind, rel, content, images: [...pictures], truncated: info.size > 180000 };
}

export async function absoluteMaterial(c, ref) {
  return ref.copy ? opened(courseDir(c.id), ref.copy) : opened(vault, ref.source);
}

export async function sendFile(res, full, info, type, disposition) {
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size, ...(disposition ? { 'Content-Disposition': disposition } : {}) });
  const stream = createReadStream(full);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
