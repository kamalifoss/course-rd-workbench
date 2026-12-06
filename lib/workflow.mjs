import { promises as fs } from 'node:fs';
import path from 'node:path';
import { themes, scripts, skillPath } from './config.mjs';
import {
  fail, trim, id, now, hash, safeName, current, roundDir, courseDir, version, loadCourse, getConfig,
  getAssets, opened, audioExt, suffix, classification, readExcerpt, write, saveCourse, makeRound,
} from './store.mjs';
import { vault } from './config.mjs';
import {
  cleanIntake, cleanDecisions, cleanPlan, cleanReview, missingIntake, missingPlan, missingReview, list,
} from './generate.mjs';
import { render } from './exports.mjs';
import { extractTiming } from './timing.mjs';
import { hasEngine } from './engines.mjs';
import { collectResult, createTask, dispatchTask, exportProduction, getTask, stashResult, storeCover } from './production.mjs';

const need = (condition, message, status) => { if (!condition) fail(message, status); };
const needEmpty = items => need(!items.length, items.join('；'));
const message = value => trim(value, 18000);
const own = (object, key) => typeof key === 'string' && Object.hasOwn(object, key);
const dateOK = value => /^\d{4}-\d\d-\d\d$/u.test(value) && !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const themeOf = theme => own(themes, theme) ? theme : 'studio';

export const approvedPlan = (c, r) => (c.mode === 'quick' ? r.quick.confirmed && r.quick.plan : r.outlineConfirmed && r.outline) || null;
export const draftPlan = (c, r) => c.mode === 'quick' ? r.quick.plan : r.outline;
export const dispatched = r => Boolean(r.delivery.date && r.delivery.differences);
async function assetInputs(r) {
  const assets = await getAssets();
  return r.pickedAssets.map(i => assets.find(a => a.id === i)).filter(Boolean)
    .map(({ type, title, body, effect, source }) => ({ type, title, body, effect, source }));
}

async function context(c, r) {
  return {
    title: c.title, mode: c.mode, submitted: r.number === 1 ? c.seed : '',
    carriedFromReview: r.carry, intake: r.intake, decisions: r.design.decisions,
    materials: r.references.map(({ id, source, note, kind, excerpt }) => ({ id, name: path.basename(source), note, kind, excerpt })),
    reusableAssets: await assetInputs(r), scenario: r.scenario,
  };
}

const outlineInputs = r => hash([r.intake, r.design.decisions, r.carry, r.references, r.pickedAssets, r.scenario]);
const outdatedOutline = (c,r) => c.mode !== 'quick' && r.outline && r.outlineInputs && r.outlineInputs !== outlineInputs(r);

const targetKey = (target, theme) => target === 'deck' ? 'deck-' + theme : target;
function getTarget(c, r, target, theme) {
  return target === 'outline' ? draftPlan(c, r) : target === 'deck' ? r.productionDecks?.[theme] : null;
}
function fingerprint(c, r, target, content) {
  return hash(target === 'deck' ? [content.task, content.files, coverKey(c, r)] : content);
}

function getCheck(c, r, cfg, target, theme) {
  const content = getTarget(c, r, target, theme);
  if (target === 'outline' && outdatedOutline(c,r)) return null;
  const check = r.checks[targetKey(target, theme)];
  return content && check && check.fingerprint === fingerprint(c, r, target, content) &&
    check.version === cfg.quality.version ? check : null;
}
function requireQuality(c, r, cfg, target, theme) {
  const check = getCheck(c, r, cfg, target, theme);
  need(check?.passed, '先对当前版本执行内部自检，并处理所有待核实项。');
  return check;
}

const coverKey = (c, r) => hash([approvedPlan(c, r), r.cover?.promise, r.cover?.metaphor, r.cover?.draft?.file]);
const coverBrief = r => Boolean(r.cover?.promise && r.cover?.metaphor);
export const approvedCover = (c, r) => Boolean(approvedPlan(c, r) && r.cover?.confirmedAt &&
  coverBrief(r) && r.cover.draft && r.cover.key === coverKey(c, r));
const currentDeck = (c, r, deck) => Boolean(deck && approvedCover(c, r) && deck.coverKey === coverKey(c, r));
const engineDate = at => new Date(at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

async function taskContext(c, r, kind, input, cfg) {
  const live = () => need(!dispatched(r), '本轮已有交付记录。请将设计改动带到下一轮。');
  if (!['review','timing'].includes(kind)) live();
  if (['design','outline'].includes(kind)) need(c.mode !== 'quick' && r.intakeConfirmed && !r.outlineConfirmed, '请先确认需求。课纲定稿后要先撤回。');
  const theme = themeOf(input.theme);
  const meta = {};
  const notes = message(input.message);
  let extra = {}, cover, prior;
  switch (kind) {
    case 'intake':
      need(c.mode !== 'quick' && !r.outlineConfirmed && !r.intakeConfirmed, '请使用主流程，并先撤回已确认的需求或课纲。');
      extra = { currentDraft: r.intake };
      break;
    case 'design':
      extra = { thread: r.design.turns };
      break;
    case 'outline':
      need(r.design.decisions.decided.length, '先保存至少一项已定的设计结论。');
      extra = { existing: r.outline };
      break;
    case 'quick':
      need(c.mode === 'quick' && !r.quick.confirmed, '请在快速方案确认前继续讨论。');
      extra = { thread: r.quick.turns, priorPlan: r.quick.plan };
      break;
    case 'cover':
    case 'deck': {
      const plan = approvedPlan(c, r);
      need(plan, '请先定稿课纲或确认快速方案。');
      need(coverBrief(r), '请先保存封面要传达的一句话和与课程相关的视觉隐喻。');
      if (kind === 'deck') {
        need(approvedCover(c, r), '请先预览并确认本轮封面设计稿。');
        cover = { ...r.cover.draft, promise: r.cover.promise, metaphor: r.cover.metaphor };
        prior = r.productionDecks?.[theme];
        Object.assign(meta, { theme, limit: Math.max(0, Math.min(15, Math.floor(Number(input.limit ?? prior?.limit ?? 3) || 0))) });
      }
      meta.skillMode = input.skillMode === 'speaker-led-course' ? 'speaker-led-course' : 'workshop';
      extra = { plan, skillMode: meta.skillMode, coverDesign: r.cover, theme: kind === 'deck' ? themes[theme] : undefined,
        pictureLimit: meta.limit, priorDeckTask: prior?.task };
      break;
    }
    case 'quality': {
      const { target } = input;
      const draft = getTarget(c, r, target, theme);
      need(draft, '请先保存要自检的草稿。');
      if (target === 'outline') {
        need(!outdatedOutline(c, r), '需求或设计结论已改变，请更新课纲。');
        needEmpty(missingPlan(draft));
      }
      if (target === 'deck') {
        need(currentDeck(c, r, draft) && draft.coverVerifiedAt, '请先核对课件首页，确认它采用本轮已确认的封面。');
        prior = draft;
        cover = { ...r.cover.draft, promise: r.cover.promise, metaphor: r.cover.metaphor };
      }
      Object.assign(meta, { target, theme, qualityVersion: cfg.quality.version });
      extra = { target: target === 'deck' ? '课件' : '课纲', standard: cfg.quality.items,
        draft: target === 'outline' ? draft : undefined, deckTask: prior?.task, plan: approvedPlan(c, r), skillMode: prior?.skillMode,
        requirement: '按原维度名称及条文返回具体依据。空条文留待人工复核。课件按 课件制作指南核对实际页面。指南路径 ' + skillPath };
      break;
    }
    case 'review': {
      need(dispatched(r) && !r.reviewConfirmed, '先记录交付日期和现场差异，或撤回复盘确认。');
      const d = r.delivery;
      extra = { plan: approvedPlan(c, r), existing: r.review, delivery: { ...d, transcript: d.transcript.length > 20000
        ? d.transcript.slice(0, 14000) + '\n[中段见档案原稿]\n' + d.transcript.slice(-6000) : d.transcript },
        evidencePolicy: '每项 evidence 引用现场差异、现场观察、口头反馈、逐字稿或用时依据中的原句。方案和文件名不能作为现场证据。' };
      break;
    }
    case 'timing': {
      need(!r.reviewConfirmed && r.delivery.transcript && approvedPlan(c, r), '请先保存带时间戳的逐字稿及已确认的方案。');
      extra = { stages: approvedPlan(c, r).stages.map(x => x.title), transcript: r.delivery.transcript };
      break;
    }
  }
  if (kind === 'design' && !notes && !input.collecting) fail('请输入这轮要讨论的内容。');
  if (['intake','quick'].includes(kind) && !notes && !c.seed && !r.carry && !r.intake && !r.quick.plan && !input.collecting) {
    fail('请先填写课程背景或补充本轮需求。');
  }
  const contents = { ...await context(c, r), ...extra };
  return { meta, cover, prior, fingerprint: hash([kind, contents]), content: { ...contents, notes } };
}

function recordQuality(c, r, cfg, target, theme, issues, data = {}) {
  const found = Array.isArray(data.items) ? data.items : [];
  const previous = getCheck(c, r, cfg, target, theme);
  const items = issues.length ? [] : cfg.quality.items.map(({ name, rule }) => {
    const result = found.find(item => item?.name === name);
    const reason = trim(result?.reason, 900);
    const old = previous?.items.find(x => x.name === name);
    if (old && !result) return old;
    return { name, manual: old?.manual, pass: Boolean(trim(rule) && result?.pass === true && reason), reason: !trim(rule) ?
      '当前条文为空，待人工填写复核依据。' : reason || '请填写人工复核依据，或用所选引擎评审。' };
  });
  r.checks[targetKey(target, theme)] = { target, version: cfg.quality.version,
    fingerprint: fingerprint(c, r, target, getTarget(c, r, target, theme)), at: now(), issues, items,
    passed: items.length > 0 && items.every(item => item.manual?.pass ?? item.pass) };
}

async function applyTask(c, r, job, cfg) {
  need(!job.applied, '这份任务已经收回。', 409);
  const latest = await taskContext(c, r, job.kind, { ...job.meta, collecting: true }, cfg);
  need(latest.fingerprint === job.fingerprint && latest.meta.qualityVersion === job.meta.qualityVersion,
    '任务对应的档案内容已变，原产物和任务包仍保留。请按当前档案另建任务。', 409);
  const notes = job.notes;
  const data = await collectResult(c, r, job);
  switch (job.kind) {
    case 'intake':
      need(Object.hasOwn(data, 'audience'), '结果缺少需求纪要字段。');
      r.intake = cleanIntake(data);
      break;
    case 'design': {
      const reply = trim(data.reply, 6500);
      need(reply, '设计结果缺少讨论回复。');
      const proposed = cleanDecisions(data.decisions);
      r.design.turns.push({ message: notes, reply, proposed, at: now(), engine: job.engine });
      for (const key of ['options','open','rejected']) r.design.decisions[key] = list([...r.design.decisions[key], ...proposed[key]]);
      break;
    }
    case 'outline':
      need(Object.hasOwn(data, 'theme'), '结果缺少课纲字段。');
      r.outline = cleanPlan(data);
      r.outlineInputs = outlineInputs(r);
      break;
    case 'quick':
      need(data.plan && Object.hasOwn(data.plan, 'theme'), '结果缺少方案字段。');
      r.quick.plan = cleanPlan(data.plan);
      r.quick.turns.push({ message: notes || '使用建档时提交的课程想法', reply: trim(data.reply, 5000), at: now(), engine: job.engine });
      break;
    case 'cover':
      (r.coverFiles ||= []).push(data);
      Object.assign(r.cover, { draft: data, confirmedAt: '', key: '' });
      job.artifacts = { [suffix(data.file).slice(1)]: data.file };
      break;
    case 'deck': {
      const { theme, limit, skillMode } = job.meta;
      (r.productionDecks ||= {})[theme] = { task: job.id, theme, limit, skillMode, engine: job.engine, files: data, coverKey: coverKey(c, r), at: now() };
      job.artifacts = data;
      break;
    }
    case 'quality': {
      const { target, theme } = job.meta;
      const issues = target === 'outline' ? await render(c, r, target, draftPlan(c, r), { inspect: true }) : [];
      recordQuality(c, r, cfg, target, theme, issues, data);
      break;
    }
    case 'review':
      need(Array.isArray(data.keep) && Array.isArray(data.changes), '结果缺少复盘字段。');
      r.review = reviewedEvidence(cleanReview(data), latest.content.delivery);
      break;
    case 'timing':
      need(Array.isArray(data.matches), '结果缺少环节时间匹配字段。');
      Object.assign(r.delivery, extractTiming(r.delivery.transcript, approvedPlan(c, r), data.matches));
      break;
  }
  job.applied = now();
  (r.generation ||= []).push({ action: job.kind, engine: job.engine, version: job.promptVersion, task: job.id, at: job.applied });
}

async function project(c) {
  const r = current(c);
  const root = roundDir(c.id, r);
  const name = base => version(r) + base + '.md';
  const writeDoc = (category, title, value) => write(path.join(root, category, name(title)), '# ' + title + '\n\n' + value + '\n');
  const bullets = xs => xs.map(x => '- ' + x).join('\n');
  const school = c.example ? '> 虚构验收示例\n\n' : '';
  if (r.intake) {
    const p = r.intake;
    await writeDoc('教案', '需求纪要', school + [
      '## 学员\n' + p.audience, '## 场景\n' + p.situation, '## 关键动作\n' + p.action,
      '## 背景与限制\n' + p.background + '\n' + p.constraints, '## 待核实\n' + bullets(p.pending), '## 待追问\n' + bullets(p.questions),
    ].join('\n\n'));
  }
  if (r.design.turns.length || Object.values(r.design.decisions).some(x => x.length)) {
    await writeDoc('教案', '设计探讨', school + Object.entries({ decided:'已定', options:'备选', open:'开放', rejected:'否决' })
      .map(([key, label]) => '## ' + label + '\n' + bullets(r.design.decisions[key])).concat(
        r.design.turns.map((turn, i) => '## 第 ' + (i + 1) + ' 轮\n\n' + turn.message + '\n\n' + turn.reply)).join('\n\n'));
  }
  const p = draftPlan(c, r);
  if (p) {
    const title = c.mode === 'quick' ? '快速方案' : '课纲与验收任务';
    await writeDoc('教案', title, school + (approvedPlan(c, r) ? '状态 · 已确认\n\n' : '状态 · 草稿\n\n') +
      '## ' + p.theme + '\n\n' + [p.audience, p.situation, p.action, p.format, p.minutes ? p.minutes + ' 分钟' : ''].filter(Boolean).join('\n\n') +
      '\n\n## 体验\n' + p.experience + '\n\n## 课程安排\n' + p.stages.map(s => '- ' + s.title + ' · ' + s.minutes + ' 分钟 · ' + s.content).join('\n') +
      '\n\n## 课末任务\n' + p.task + '\n\n## 合格标准\n' + bullets(p.criteria) + '\n\n## 待核实\n' + bullets(p.pending));
  }
  if (r.cover) {
    await writeDoc('封面设计', '设计说明', school + '状态 · ' + (approvedCover(c, r) ? '已确认' : '草稿') +
      '\n\n## 学员要学什么、达到什么效果\n' + r.cover.promise + '\n\n## 视觉隐喻或设计元素\n' + r.cover.metaphor +
      (r.cover.draft ? '\n\n![封面设计稿](<' + path.basename(r.cover.draft.file) + '>)' : '') +
      (approvedCover(c, r) ? '\n\n确认时间 · ' + engineDate(r.cover.confirmedAt) : ''));
  }
  const d = r.delivery;
  if (d.date || d.differences || d.observations || d.audio.length || d.timings.length) {
    await writeDoc('现场记录', '交付与留样', school + '日期 · ' + d.date + '\n\n## 计划与现场的差异\n' + d.differences +
      '\n\n## 现场观察\n' + d.observations + '\n\n## 实录\n' + bullets(d.audio.map(a => a.name)) +
      '\n\n## 用时估算\n' + d.timingNote + '\n' + bullets(d.timings.map(t => t.title + ' · ' + t.estimate + ' · ' + t.evidence)));
  }
  if (d.transcript || (await fs.stat(path.join(root, '现场记录', name('逐字稿'))).catch(() => null))) {
    await writeDoc('现场记录', '逐字稿', school + d.transcript);
  }
  if (d.feedback || (await fs.stat(path.join(root, '学员自述', name('口头反馈'))).catch(() => null))) {
    await writeDoc('学员自述', '口头反馈', school + d.feedback);
  }
  if (r.review) {
    await writeDoc('复盘', '复盘与下一轮决定', school + (r.reviewConfirmed ? '状态 · 已确认\n\n' : '状态 · 草稿\n\n') +
      Object.entries({ keep:'保留', adjust:'调整', verify:'待核实' }).map(([key, label]) => '## ' + label + '\n' + bullets(r.review[key])).join('\n\n') +
      '\n\n## 改动及同步物料\n' + bullets(r.review.changes.map(x => x.evidence + ' → ' + x.change + ' → ' + x.materials)));
  }
  for (const card of r.scenario) {
    await writeDoc('剧本杀材料', safeName(card.type + '_' + card.title + '_' + card.id), card.body + '\n\n迭代说明 · ' + card.change);
  }
}

export async function saveAndProject(c) {
  await saveCourse(c);
  await project(c);
}

function reviewedEvidence(draft, d) {
  const sources = [['现场差异',d.differences], ['现场观察',d.observations], ['口头反馈',d.feedback],
    ['逐字稿',d.transcript], ['估时依据',d.timings.map(t => t.evidence).join('\n')]];
  const changes = [];
  const verify = [...draft.verify];
  for (const row of draft.changes) {
    const cited = [...row.evidence.matchAll(/[“‘"'](.+?)[”’"']/gu)].map(x=>x[1]);
    cited.push(row.evidence.replace(/^.{0,24}?[：:]\s*/u,''));
    const excerpt = cited.find(text => text.length >= 5 && sources.some(([,value]) => value.includes(text)));
    if (excerpt) {
      const [source] = sources.find(([,value]) => value.includes(excerpt));
      changes.push({ ...row, evidence: source + ' · ' + excerpt });
    } else if (row.change) {
      verify.push('核对原始证据后再决定 · ' + row.change);
    }
  }
  return { ...draft, adjust: list(changes.map(x => x.change)), verify: list(verify), changes };
}

export async function workflow(cid, command, input) {
  const c = await loadCourse(cid);
  if (input.rev !== c.rev) fail('档案已在另一处更新。请刷新页面后再保存。', 409);
  const r = command === 'export' && input.round ? c.rounds.find(row => row.number === Number(input.round)) : current(c);
  need(r, '找不到这一轮。', 404);
  const cfg = await getConfig();
  const theme = themeOf(input.theme);
  const inQuick = c.mode === 'quick';
  const checkMainDesign = () => {
    need(!inQuick, '请在快速研发页继续。');
    need(r.intakeConfirmed, '先确认访谈需求。');
  };
  const canDesign = () => {
    checkMainDesign();
    need(!r.outlineConfirmed, '课纲已定稿，如需返回请先撤回课纲定稿。');
  };
  const canPlan = () => {
    canDesign();
    need(r.design.decisions.decided.length, '先保存至少一项已定的设计结论。');
  };
  const beforeDelivery = () => need(!dispatched(r), '本轮已有交付记录。请在复盘中记录改动并带到下一轮。');
  const generated = {
    'generate-intake':'intake', 'design-turn':'design', 'generate-outline':'outline', 'quick-turn':'quick',
    'generate-cover':'cover', 'generate-deck':'deck', 'generate-check':'quality', 'generate-review':'review', 'generate-timing':'timing',
  };
  if (own(generated, command)) {
    const kind = generated[command];
    const data = await taskContext(c, r, kind, input, cfg);
    const job = await createTask(c, r, kind, data, cfg);
    job.notes = message(input.message);
    await saveCourse(c);
    return { course: c, createdTask: job.id };
  }
  let extra = {};
  switch (command) {
    case 'set-engine': {
      need(hasEngine(input.engine), '请选择Codex、WorkBuddy 或OpenCode。');
      c.courseType = trim(input.courseType ?? c.courseType, 100);
      if (Array.isArray(input.tags)) c.tags = list(input.tags, 20, 40);
      if (c.engine !== input.engine) {
        (c.engineHistory ||= []).push({ from: c.engine || '', to: input.engine, at: now(), round: r.number, reason: trim(input.reason, 500) });
        c.engine = input.engine;
      }
      await saveCourse(c);
      return { course: c };
    }
    case 'dispatch-task': {
      const job = getTask(r, input.task);
      await taskContext(c, r, job.kind, { ...job.meta, collecting: true }, cfg).then(data =>
        need(data.fingerprint === job.fingerprint && data.meta.qualityVersion === job.meta.qualityVersion, '任务材料已变，请另建任务包。', 409));
      return { course: c, dispatch: await dispatchTask(c, r, job, input.dryRun === true) };
    }
    case 'collect-task':
      await applyTask(c, r, getTask(r, input.task), cfg);
      break;
    case 'save-intake':
    case 'confirm-intake':
      beforeDelivery();
      need(!inQuick && !r.outlineConfirmed, '请在当前流程中编辑需求。');
      if (input.value) r.intake = cleanIntake(input.value);
      if (command === 'confirm-intake') needEmpty(missingIntake(r));
      r.intakeConfirmed = command === 'confirm-intake';
      break;
    case 'save-design':
      beforeDelivery();
      canDesign();
      r.design.decisions = cleanDecisions(input.value);
      break;
    case 'save-outline':
      beforeDelivery();
      canPlan();
      r.outline = cleanPlan(input.value);
      r.outlineInputs = outlineInputs(r);
      break;
    case 'confirm-outline':
      beforeDelivery();
      canPlan();
      needEmpty(missingIntake(r));
      needEmpty(missingPlan(r.outline));
      requireQuality(c, r, cfg, 'outline', theme);
      r.outlineConfirmed = true;
      break;
    case 'reopen-outline':
      beforeDelivery();
      need(!inQuick && r.outlineConfirmed, '当前没有定稿课纲。');
      r.outlineConfirmed = false;
      break;
    case 'save-quick':
    case 'confirm-quick':
    case 'reopen-quick':
      beforeDelivery();
      need(inQuick, '当前课程未使用快速研发。');
      if (command === 'save-quick') {
        need(!r.quick.confirmed, '先撤回方案确认。');
        r.quick.plan = cleanPlan(input.value);
      } else if (command === 'confirm-quick') needEmpty(missingPlan(r.quick.plan));
      r.quick.confirmed = command === 'confirm-quick';
      break;
    case 'save-cover':
    case 'confirm-cover':
    case 'reopen-cover': {
      beforeDelivery();
      need(approvedPlan(c, r), '请先定稿课纲或确认快速方案。');
      r.cover ||= { promise: '', metaphor: '' };
      if (input.value) {
        const promise = trim(input.value.promise, 550), metaphor = trim(input.value.metaphor, 2500);
        if (promise !== r.cover.promise || metaphor !== r.cover.metaphor) {
          Object.assign(r.cover, { promise, metaphor, confirmedAt: '', key: '' });
        }
      }
      if (command === 'confirm-cover') {
        need(coverBrief(r) && r.cover.draft, '请保存学习结果、视觉隐喻和一份可预览的封面稿。');
        await opened(courseDir(c.id), r.cover.draft.file);
        Object.assign(r.cover, { confirmedAt: now(), key: coverKey(c, r) });
      } else if (command === 'reopen-cover') Object.assign(r.cover, { confirmedAt: '', key: '' });
      break;
    }
    case 'pick-cover': {
      beforeDelivery();
      need(approvedPlan(c, r) && coverBrief(r), '请先确认方案并保存封面设计说明。');
      const draft = r.coverFiles?.find(x => x.file === input.file);
      need(draft, '找不到本轮封面稿。');
      Object.assign(r.cover, { draft, confirmedAt: '', key: '' });
      break;
    }
    case 'verify-deck-cover': {
      beforeDelivery();
      const deck = r.productionDecks?.[theme];
      need(currentDeck(c, r, deck), '当前课件须与本轮已确认的封面对应。');
      deck.coverVerifiedAt = now();
      break;
    }
    case 'check': {
      beforeDelivery();
      const target = input.target;
      const content = getTarget(c, r, target, theme);
      need(content, '请先保存要自检的草稿。');
      if (target === 'outline') need(!outdatedOutline(c, r), '需求或设计结论已改变，请更新课纲。');
      if (target === 'deck') need(currentDeck(c, r, content) && content.coverVerifiedAt, '请先核对课件首页。');
      const issues = target === 'outline' ? missingPlan(content) : [];
      if (target === 'outline' && !issues.length) issues.push(...await render(c, r, target, content, { inspect: true }));
      recordQuality(c, r, cfg, target, theme, issues);
      break;
    }
    case 'recheck': {
      beforeDelivery();
      const check = getCheck(c, r, cfg, input.target, theme);
      need(check && !check.issues.length && check.items.length, '请先通过结构与版式检查。');
      const reason = trim(input.reason, 1500);
      need(reason, '请写明复核依据。');
      const item = check.items.find(x => x.name === input.name);
      need(item, '找不到要复核的维度。');
      item.manual = { reason, pass: input.pass === true, at: now() };
      check.passed = check.items.every(x => x.manual?.pass ?? x.pass);
      break;
    }
    case 'export': {
      const target = input.target;
      const approved = approvedPlan(c, r);
      need(approved, '请先确认课纲或快速方案。');
      const content = getTarget(c, r, target, theme);
      need(content, '找不到要导出的内容。');
      if (target === 'deck') need(currentDeck(c, r, content) && content.coverVerifiedAt, '本轮课件需要采用已核对的确认封面。');
      requireQuality(c, r, cfg, target, theme);
      const key = targetKey(target, theme);
      const records = r.exports[key] ||= [];
      const existing = content.task && records.find(x => x.task === content.task && x.qualityVersion === cfg.quality.version);
      if (existing) return { course: c, record: existing };
      const record = target === 'deck' ? await exportProduction(c, r, content) : await render(c, r, target, content);
      record.fingerprint = fingerprint(c, r, target, content);
      record.qualityVersion = cfg.quality.version;
      records.push(record);
      if (r !== current(c)) {
        await saveCourse(c);
        return { course: c, record };
      }
      extra = { record };
      break;
    }
    case 'reference': {
      beforeDelivery();
      const { source } = input;
      need(typeof source === 'string', '请选择要引用的文件。');
      const kind = classification(source);
      need(kind, '只支持知识库的图片和文本。');
      const { full, info } = await opened(vault, source);
      const excerpt = kind === 'text' ? trim(input.excerpt, 14000) : '';
      need(kind === 'image' || excerpt && (await readExcerpt(full)).includes(excerpt), '请选择预览中存在的文本片段。');
      const copy = input.copy === true;
      const previous = r.references.find(x => x.source === source && x.excerpt === excerpt);
      if (previous && (!copy || previous.copy)) {
        previous.note = trim(input.note, 320) || previous.note;
        break;
      }
      const ref = previous || { id: id(), source, kind, excerpt, at: now() };
      ref.note = trim(input.note, 320) || ref.note || '';
      if (copy) {
        need(kind === 'text' || info.size <= 15 * 1024 * 1024, '单张图片上限 15 MB。');
        const name = version(r) + ref.id + '_' + safeName(path.basename(source));
        const output = path.join(roundDir(c.id, r), '引用材料', kind === 'text' ? name + '.md' : name);
        await write(output, kind === 'text' ? excerpt + '\n' : await fs.readFile(full));
        ref.copy = path.relative(courseDir(c.id), output);
      }
      if (!previous) r.references.push(ref);
      break;
    }
    case 'pick-asset': {
      beforeDelivery();
      need((await getAssets()).some(x => x.id === input.asset), '找不到该条素材。');
      r.pickedAssets = input.enabled ? [...new Set([...r.pickedAssets, input.asset])] : r.pickedAssets.filter(x => x !== input.asset);
      break;
    }
    case 'scenario': {
      beforeDelivery();
      need(c.mode === 'scenario', '该板块适用于剧本杀类课程。');
      const value = input.value;
      need(scripts.includes(value?.type) && trim(value?.title, 110) && trim(value?.body), '请选择材料类别并填写标题和内容。');
      const card = { id: id(), type: value.type, title: trim(value.title, 110), body: trim(value.body, 14000),
        change: trim(value.change, 2500), at: now() };
      const index = r.scenario.findIndex(x => x.id === value.id);
      if (index < 0) r.scenario.push(card);
      else r.scenario[index] = { ...card, id: value.id };
      break;
    }
    case 'save-delivery': {
      need(approvedPlan(c, r), '请先定稿课纲或确认方案。');
      need(!r.reviewConfirmed, '复盘已确认，请先撤回复盘确认。');
      const { value } = input;
      const date = trim(value?.date, 10);
      if (date) need(dateOK(date), '请填写有效的交付日期。');
      const transcript = trim(value?.transcript, 240000);
      if (r.delivery.transcript !== transcript) Object.assign(r.delivery, { timings: [], timingNote: '' });
      Object.assign(r.delivery, { date, transcript, differences: trim(value?.differences, 18000),
        feedback: trim(value?.feedback, 36000), observations: trim(value?.observations, 18000) });
      break;
    }
    case 'timing': {
      need(!r.reviewConfirmed, '复盘已确认，请先撤回复盘确认。');
      need(r.delivery.transcript, '请先保存带时间戳的逐字稿。');
      Object.assign(r.delivery, extractTiming(r.delivery.transcript, approvedPlan(c, r)));
      break;
    }
    case 'save-review':
    case 'confirm-review':
    case 'reopen-review':
      need(dispatched(r), '先记录交付日期和计划与现场的差异。');
      if (command === 'save-review') {
        need(!r.reviewConfirmed, '请先撤回复盘确认。');
        r.review = cleanReview(input.value);
      } else if (command === 'confirm-review') needEmpty(missingReview(r));
      r.reviewConfirmed = command === 'confirm-review';
      break;
    case 'next-round': {
      need(r.reviewConfirmed && dispatched(r), '请先完成交付与复盘确认。');
      const next = makeRound(r.number + 1, {
        from: r.number, ...r.review,
      });
      next.intake = r.intake;
      next.references = structuredClone(r.references);
      next.pickedAssets = [...r.pickedAssets];
      next.scenario = structuredClone(r.scenario);
      c.rounds.push(next);
      break;
    }
    default: fail('未知操作。', 404);
  }
  await saveAndProject(c);
  return { course: c, ...extra };
}

export function courseStatus(c, r = current(c), config) {
  const draft = draftPlan(c, r);
  const checked = getCheck(c, r, config, 'outline', 'studio');
  const quick = c.mode === 'quick';
  const missing = {
    intake: missingIntake(r),
    design: r.design.decisions.decided.length ? [] : ['至少一项已定设计结论'],
    outline: [...missingPlan(draft), ...(outdatedOutline(c,r) ? ['更新课纲以纳入现在的需求、结论和材料'] : [])],
    delivery: [...(!r.delivery.date ? ['交付日期'] : []), ...(!r.delivery.differences ? ['计划与现场的差异'] : [])],
    review: missingReview(r),
  };
  return {
    intake: r.intakeConfirmed, design: !!r.design.decisions.decided.length, outline: !!approvedPlan(c, r),
    delivery: dispatched(r), review: r.reviewConfirmed, missing, quality: checked,
    cover: approvedCover(c, r),
    decks: Object.fromEntries(Object.keys(themes).map(theme => {
      const deck = r.productionDecks?.[theme];
      return [theme, { check: getCheck(c, r, config, 'deck', theme), stale: !!deck && !currentDeck(c, r, deck) }];
    })),
    step: quick ? (!r.quick.confirmed ? 'quick' : approvedCover(c, r) || dispatched(r) ? 'deck' : 'cover') :
      !r.intakeConfirmed ? 'intake' : !r.design.decisions.decided.length ? 'design' : !r.outlineConfirmed ? 'outline' :
      dispatched(r) ? 'review' : !approvedCover(c, r) ? 'cover' : Object.keys(r.exports).some(key => key.startsWith('deck-') && r.exports[key].length) ? 'delivery' : 'deck',
  };
}

export async function addPipelineArtifact(cid, revision, jobId, filename, bytes) {
  const c = await loadCourse(cid);
  need(c.rev === revision, '档案已更新，请刷新后重试。', 409);
  const r = current(c);
  if (jobId) {
    await stashResult(c, r, getTask(r, jobId), filename, bytes);
    return c;
  }
  need(approvedPlan(c, r) && !dispatched(r) && coverBrief(r), '请先确认方案，再保存封面设计说明。');
  const draft = await storeCover(c, r, filename, bytes, { engine: c.engine || '', manual: true });
  (r.coverFiles ||= []).push(draft);
  Object.assign(r.cover, { draft, confirmedAt: '', key: '' });
  await saveAndProject(c);
  return c;
}

export async function addAudio(cid, upload, filename, revision) {
  const c = await loadCourse(cid);
  need(c.rev === revision, '档案已更新，请刷新后重试。', 409);
  const r = current(c);
  need(approvedPlan(c, r) && !r.reviewConfirmed, '先定稿课纲或确认方案，已有复盘时须先撤回复盘确认。');
  need(audioExt.has(suffix(filename)), '请选择 MP3、M4A、MP4、WAV 或其他受支持的录音格式。');
  const tag = id();
  const output = path.join(roundDir(cid, r), '现场记录', '录音', version(r) + tag + '_' + safeName(filename));
  await write(output, upload);
  r.delivery.audio.push({ name: safeName(filename), file: path.relative(courseDir(cid), output), at: now(), size: upload.length });
  await saveAndProject(c);
  return c;
}
