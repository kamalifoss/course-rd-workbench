import { trim } from './store.mjs';

const pattern = /(?:^|[\s\[【(（])((?:\d{1,3}:)?\d{1,3}:\d{2})(?!\d)/gu;
export const seconds = text => {
  const parts = text.split(':').map(Number);
  if (parts.at(-1) > 59 || (parts.length === 3 && parts[1] > 59)) return null;
  return parts.reduce((sum, bit) => sum * 60 + bit, 0);
};
const normalized = v => v.toLowerCase().replace(/[\s\p{P}]/gu, '');
const range = value => {
  const m = value / 60;
  if (m < 1) return '不到 1 分钟';
  return [Math.max(1, Math.floor(m) - 1), Math.ceil(m) + 1].join('–') + ' 分钟';
};

export function extractTiming(transcript, plan, matches = []) {
  const rows = transcript.split(/\r?\n/u).flatMap((line, i) =>
    [...line.matchAll(pattern)].flatMap(hit => {
      const at = seconds(hit[1]);
      return at === null ? [] : [{ i, at, stamp: hit[1], text: line.trim() }];
    }));
  if (rows.length < 2) return { timings: [], timingNote: '至少需要两个有效时间戳。建议逐段加上 [00:00] 环节名，最后加 [总时长] 结束。' };
  const stages = plan?.stages || [];
  if (!stages.length) return { timings: [], timingNote: '档案缺少课纲环节，无法把时间戳对应到环节。' };
  const marks = new Map();
  for (const stage of stages) {
    const name = normalized(stage.title);
    const row = rows.find(r => r.text.includes('【' + stage.title + '】') ||
      normalized(r.text.slice(r.text.indexOf(r.stamp) + r.stamp.length)).startsWith(name));
    if (row) marks.set(stage.title, row);
  }
  let usedModel = false;
  const unmapped = stages.filter(s => !marks.has(s.title)).map(s => s.title);
  for (const hit of Array.isArray(matches) ? matches : []) {
    if (!unmapped.includes(hit?.title) || !trim(hit.evidence)) continue;
    const row = rows.find(r => r.stamp === hit.at && r.text.includes(hit.evidence));
    if (row && !marks.has(hit.title)) {
      marks.set(hit.title, { ...row, model: true });
      usedModel = true;
    }
  }
  const ending = rows.findLast(r => /(?:下课|结束录制|课程结束|^.{0,15}结束[。！! ]*$)/u.test(r.text));
  const timings = stages.map((s, i) => {
    const start = marks.get(s.title);
    const next = i === stages.length - 1 ? ending : marks.get(stages[i + 1].title);
    const end = start && next && next.at > start.at ? next : null;
    return { title: s.title, planned: s.minutes, start: start?.stamp || '', end: end?.stamp || '',
      estimate: end ? range(end.at - start.at) : '待核实', evidence: [start?.text, end?.text].filter(Boolean).join(' → '),
      method: start ? (start.model || end?.model ? '模型识别，时间戳已核对' : '逐字稿标记') : '未定位起点' };
  });
  return { timings, timingNote: (usedModel ? '部分边界由所选引擎识别，请根据原句核对。' : '区间按相邻环节起点估算。') +
    (!ending ? ' 未找到标记明确的课程结束时间。' : '') };
}
