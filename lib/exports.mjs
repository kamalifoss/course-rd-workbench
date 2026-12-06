import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { python, chrome, themes } from './config.mjs';
import { absoluteMaterial, fail, imageExt, suffix, roundDir, courseDir, safeName, write, version } from './store.mjs';

const run = promisify(execFile);
const renderer = fileURLToPath(new URL('../render.py', import.meta.url));
const css = await fs.readFile(new URL('../public/export.css', import.meta.url), 'utf8');
export const esc = value => String(value ?? '').replace(/[&<>"']/gu, x => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[x]);
const items = xs => xs.map(x => '<li>' + esc(x) + '</li>').join('');
const head = (title, body, className = '', script = '') => '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
  esc(title) + '</title><style>' + css + '</style><body class="' + className + '">' + body + script + '</body></html>';

export function outlineHTML(p, example = false) {
  return head(p.theme, '<main class="outline"><header><span>课程大纲' + (example ? ' · 虚构验收示例' : '') + '</span><h1>' + esc(p.theme) + '</h1><div class="meta"><b>' + p.minutes +
    ' 分钟</b><b>' + esc(p.format) + '</b></div></header><section class="intro"><div><h2>适合谁</h2><p>' + esc(p.audience) +
    '</p></div><div><h2>学完能做什么</h2><p>' + esc(p.situation) + '<br>' + esc(p.action) + '</p></div></section>' +
    '<section><h2>课程安排</h2><div class="agenda">' + p.stages.map(s => '<article><span class="duration">' + s.minutes +
      ' 分钟</span><div><h3>' + esc(s.title) + '</h3><p>' + esc(s.content) + '</p></div></article>').join('') +
    '</div></section><section class="trial"><h2>课程体验</h2><p>' + esc(p.experience) +
    '</p></section><section class="end-task"><h2>课末任务与合格标准</h2><p>' + esc(p.task) + '</p><ul>' + items(p.criteria) +
    '</ul></section></main>', 'paper');
}

const navigation = `<nav class="deck-nav" aria-label="课件翻页"><button type="button" id="prev" aria-label="上一页">←</button><span id="count"></span><button type="button" id="next" aria-label="下一页">→</button><button type="button" id="full" aria-label="全屏">⛶</button></nav>
<script>
const slides=Array.from(document.querySelectorAll('.slide')); let position=0;
const paint=()=>{slides.forEach((s,i)=>s.classList.toggle('current',i===position));document.querySelector('#count').textContent=(position+1)+' / '+slides.length;document.querySelector('#prev').disabled=!position;document.querySelector('#next').disabled=position===slides.length-1;};
const move=delta=>{position=Math.max(0,Math.min(slides.length-1,position+delta));paint();};
document.querySelector('#prev').onclick=()=>move(-1);document.querySelector('#next').onclick=()=>move(1);document.querySelector('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.addEventListener('keydown',e=>{if(e.target.tagName==='BUTTON'&&e.key===' ')return;if(['ArrowRight','PageDown',' '].includes(e.key)){e.preventDefault();move(1);}if(['ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();move(-1);}if(e.key==='Home'){position=0;paint();}if(e.key==='End'){position=slides.length-1;paint();}});
paint();
</script>`;

export function deckHTML(title, deck, pictures, example = false) {
  const labels = { title: example ? '虚构验收示例' : '', teach: '', case: '课堂案例', activity: '现场练习', recap: '课末收束' };
  const slides = deck.slides.map((s, i) => {
    const picture = pictures.get(s.image);
    const hasVisual = picture || s.nodes.length;
    const visual = picture ?
      '<figure><img src="' + picture.data + '" alt="' + esc(picture.alt) + '"></figure>' :
      (s.nodes.length ? '<div class="diagram" aria-label="环节图示">' + s.nodes.map(x => '<div>' + esc(x) + '</div>').join('') + '</div>' : '');
    return '<section class="slide ' + esc(s.kind) + '" data-slide="' + (i + 1) + '"><div class="slide-content">' +
      (labels[s.kind] ? '<p class="slide-label">' + labels[s.kind] + '</p>' : '') +
      '<h1>' + esc(s.title) + '</h1>' +
      (s.subtitle ? '<p class="slide-lead">' + esc(s.subtitle) + '</p>' : '') +
      '<div class="slide-body' + (hasVisual ? ' split' : '') + '">' +
      (s.points.length ? '<ul>' + items(s.points) + '</ul>' : '<div></div>') + visual +
      '</div><footer>' + esc(title) + '<span>' + (i + 1) + ' / ' + deck.slides.length + '</span></footer></div></section>';
  }).join('');
  return head(title, '<main class="slide-stage">' + slides + '</main>', 'deck ' + deck.theme, navigation);
}

export async function visuals(c, r, deck) {
  const pictures = new Map();
  for (const slide of deck.slides) {
    if (!slide.image || pictures.has(slide.image)) continue;
    const ref = r.references.find(x => x.id === slide.image && x.kind === 'image');
    if (!ref) fail('课件选中的图片已不在本轮参考材料中。');
    const { full, info } = await absoluteMaterial(c, ref);
    if (info.size > 15 * 1024 * 1024) fail('课件图片超过 15 MB，请换用较小的本地文件。');
    const blob = await fs.readFile(full);
    pictures.set(ref.id, { data: 'data:' + imageExt.get(suffix(full)) + ';base64,' + blob.toString('base64'), alt: ref.note || path.basename(ref.source) });
  }
  return pictures;
}

export async function render(c, r, type, content, { inspect = false, pptx = true } = {}) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'course-rd-'));
  try {
    const pictures = type === 'deck' ? await visuals(c, r, content) : new Map();
    const html = type === 'deck' ? deckHTML(c.title, content, pictures, c.example) : outlineHTML(content, c.example);
    const source = path.join(tmp, 'source.html');
    await fs.writeFile(source, html);
    const args = [renderer, '--kind', type, '--input', source, '--out', tmp];
    if (chrome) args.push('--chrome', chrome);
    if (inspect) args.push('--inspect');
    if (type === 'deck' && !inspect && pptx) {
      const deckData = path.join(tmp, 'deck.json');
      await fs.writeFile(deckData, JSON.stringify({ title: c.title, example: c.example, ...content, pictures: Object.fromEntries(pictures) }));
      args.push('--pptx', deckData);
    }
    let stdout;
    try { ({ stdout } = await run(python, args, { timeout: 70000, maxBuffer: 1024 * 1024 })); }
    catch (error) { fail('本机渲染失败。' + String(error.stderr || error.message).trim().split('\n').slice(-2).join(' ').slice(0, 550), 500); }
    const { issues } = JSON.parse(stdout);
    if (inspect) return issues;
    if (issues.length) fail(issues.join('；'));
    const title = safeName(c.title).slice(0, 58);
    const file = version(r) + (type === 'deck' ? '课件_' + content.theme + '_' : '课程大纲_') + title;
    const dest = path.join(roundDir(c.id, r), '对外物料');
    const ext = type === 'outline' ? ['pdf'] : pptx ? ['html','pdf','pptx'] : ['html','pdf'];
    const stamp = new Date().toISOString().replace(/\D/gu, '').slice(0, 17);
    const record = {};
    for (const e of ext) {
      const output = path.join(dest, file + '_' + stamp + '.' + e);
      const payload = e === 'html' ? html : await fs.readFile(path.join(tmp, 'output.' + e));
      await write(output, payload);
      record[e] = path.relative(courseDir(c.id), output);
    }
    return { files: record, theme: themes[content.theme] || '', at: new Date().toISOString() };
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
}
