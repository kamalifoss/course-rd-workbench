import { trim, unique } from './store.mjs';

const str = { type: 'string' };
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };
const arr = items => ({ type: 'array', items });
const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const strings = arr(str);
export const decisionKeys = ['decided', 'options', 'open', 'rejected'];
export const intakeKeys = ['audience', 'situation', 'action', 'background', 'constraints'];
export const planKeys = ['theme', 'audience', 'situation', 'action', 'format', 'experience', 'task'];
const shape = keys => Object.fromEntries(keys.map(key => [key, str]));
const intake = obj({ ...shape(intakeKeys), pending: strings, questions: strings });
const decisions = obj(Object.fromEntries(decisionKeys.map(key => [key, strings])));
const stage = obj({ title: str, minutes: integer, content: str });
const plan = obj({ ...shape(planKeys), minutes: integer, stages: arr(stage), criteria: strings, pending: strings });
const review = obj({
  keep: strings, adjust: strings, verify: strings, changes: arr(obj({ evidence: str, change: str, materials: str })),
});
const quality = obj({ items: arr(obj({ name: str, pass: boolean, reason: str })) });
const timing = obj({ matches: arr(obj({ title: str, at: str, evidence: str })) });

export const schemas = {
  intake, design: obj({ reply: str, decisions }), outline: plan, quick: obj({ reply: str, plan }),
  review, quality, timing,
};

export const list = (value, max = 25, length = 550) => unique((Array.isArray(value) ? value : []).map(v => trim(v, length))).slice(0, max);
const plain = text => text.replace(/\*\*([^*]+)\*\*|__([^_]+)__/gu, (_, a, b) => a || b);
const fields = (value, keys, limit = 3000) => Object.fromEntries(keys.map(key => [key, plain(trim(value?.[key], limit))]));
const integerMinutes = value => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 10000 ? n : 0;
};
export const cleanDecisions = input => Object.fromEntries(decisionKeys.map(key => [key, list(input?.[key])]));
export const cleanIntake = input => ({ ...fields(input, intakeKeys), pending: list(input?.pending), questions: list(input?.questions) });
export function cleanPlan(input) {
  const stages = Array.isArray(input?.stages) ? input.stages.slice(0, 40).map(x => ({
    ...fields(x, ['title','content'], 1600), minutes: integerMinutes(x?.minutes),
  })).filter(x => x.title || x.content) : [];
  return { ...fields(input, planKeys, 1800), minutes: integerMinutes(input?.minutes),
    stages, criteria: list(input?.criteria), pending: list(input?.pending) };
}

export function cleanReview(input) {
  return {
    ...Object.fromEntries(['keep','adjust','verify'].map(key => [key, list(input?.[key])])),
    changes: (Array.isArray(input?.changes) ? input.changes : []).slice(0, 40).map(x => fields(x, ['evidence','change','materials'], 2000))
      .filter(x => x.evidence || x.change || x.materials),
  };
}

export function missingIntake(r) {
  const labels = { audience: '谁来上课', situation: '要在哪个情境使用', action: '课后要做什么动作' };
  return Object.keys(labels).filter(key => !r.intake?.[key]).map(key => labels[key]);
}

export function missingPlan(p) {
  if (!p) return ['先写课纲或方案'];
  const labels = { theme: '主题', audience: '受众', situation: '应用情境', action: '关键动作', format: '课程形式',
    minutes: '总时长', experience: '体验设计', task: '可观察的课末任务' };
  const missing = Object.keys(labels).filter(key => !p[key]).map(key => labels[key]);
  if (!p.criteria.length) missing.push('课末任务的合格标准');
  if (!p.stages.length || p.stages.some(x => !x.title || !x.content || !x.minutes)) missing.push('每个环节的名称、内容和时长');
  if (p.minutes && p.stages.length && p.stages.reduce((sum, x) => sum + x.minutes, 0) !== p.minutes) missing.push('各环节时长之和须等于总时长');
  return missing;
}

export function missingReview(r) {
  const p = r?.review;
  if (!p || ![p.keep, p.adjust, p.verify, p.changes].some(x => x.length)) return ['下一轮保留、调整或待核实决定'];
  if (p.adjust.length && !p.changes.length || p.changes.some(x => !x.evidence || !x.change || !x.materials)) {
    return ['每项迭代需写齐证据、改动和同步物料'];
  }
  return [];
}
