import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
export const vault = path.resolve(process.env.COURSE_VAULT || path.join(project, 'data', 'vault'));
export const zone = path.resolve(process.env.COURSE_DATA_DIR || path.join(project, 'data', 'workbench'));
export const skillPath = path.resolve(process.env.COURSE_PPT_GUIDE || path.join(project, 'docs', 'slides-guide.md'));
export const python = process.env.COURSE_PYTHON || 'python3';
export const chrome = process.env.COURSE_CHROME || undefined;
export const themes = { studio: '工作坊 · 暖白苔绿', lecture: '讲授 · 深蓝浅沙', lab: '推演 · 炭黑琥珀' };
export const reading = [
  ['《追求理解的教学设计（第二版）》', '结果→可观察的验收证据→学习活动。课末表现任务可用 GRASPS 推敲情境、角色、产出和标准。'],
  ['《行动导图：战略培训设计指导手册》', '仅用于企业培训。由业务目标倒推现场关键行为，辨别技能缺口与流程或资源问题。'],
  ['《4C法颠覆培训课堂》', '用联系、概念、实练、总结推敲活动组合与体验节奏。'],
  ['《学问ORID》修订本', '以事实、感受、诠释、决定串起讨论提问和课后复盘。'],
  ['《游戏设计艺术（第 3 版）》', '体验课和剧本杀按需用透镜视角检查玩家体验、规则、信息流和反馈。'],
];
export const dimensions = ['视觉效果', '审美', '互动', '课程体验', '知识点完整性', '案例完整性'];
export const scripts = ['主持人手册', '角色剧本', '线索卡', '场景与时间线', '分幕与触发', '机制和逻辑', '复盘与备选'];
export const prompts = {
  intake: ['访谈定需求', '从提交的材料提炼需求。仅记录已知事实。谁、在什么场景、课后做什么写成具体行为；缺失时留空，并给出可直接询问的问题。'],
  design: ['探讨课程设计', '围绕本轮新问题与用户来回讨论。用建议、取舍和可选项回应。reply 直接回答这轮的问题，指出具体做法、选择的代价和取舍，最多保留一两个需要用户定的问题。四类结论为当前累计快照，保留之前明确的决定、否决及开放问题；只有用户明确同意的方案才写入 decided。'],
  outline: ['写课纲与验收任务', '按已定设计写可对外的课纲，描述受众、形式、总时长、过程、可观察课末产物和判定标准。每段时长用整数并让总和等于明确的总时长（如有）。写清独立的体验、案例、引导和练习，保留待核实项。禁止虚构用户过往经历。教学方法仅在适用时融入做法，无须把方法术语写进对外稿。文本不要附带 Markdown 标记。'],
  quick: ['快速出方案', '把需求和想法形成可确认的方案。按用户最新意见修改，把点名更换的案例或操作明确写进相应环节，保留此前确认过的内容。写出主题、受众、情境、关键动作、时长、形式、体验、带时长的环节、可观察结果和判定标准。没有依据的写到待核实。'],
  quality: ['内部自检', '按给定维度和用户补充的质量条文审查提交对象。逐维度返回原样的 name、pass 布尔值与具体中文依据。超出对象可判断范围的内容写明适用范围，依据不足或有问题时标记 false。不得自行添加用户未确认的质量条文。'],
  review: ['课后复盘与下一轮', '围绕口头反馈、逐字稿、现场记录及计划做 ORID 复盘。音频文件名仅表示已归档，不能假定听过。逐项记录保留、调整、待核实。每项修改引用可在现场资料中逐字找到的原句，注明来源、改动及须同步的物料。用户本轮要求和设计计划不能充当现场证据。'],
};
