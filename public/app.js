const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const h = value => String(value ?? '').replace(/[&<>"']/gu, x => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[x]);
const lines = xs => (xs || []).join('\n');
const split = value => String(value || '').split(/\r?\n/u).map(s => s.trim()).filter(Boolean);
const query = values => '?' + new URLSearchParams(values);
const base = id => '/api/courses/' + id;
const labels = { intake:'访谈定需求', design:'探讨课程设计', outline:'写课纲与验收任务', delivery:'交付并留样',
  review:'复盘与下一轮', quick:'讨论并确认方案', cover:'封面设计', deck:'课件制作', materials:'课程材料', scenario:'剧本与线索' };
const mainStages = [
  { keys:['intake'] }, { keys:['design'] }, { keys:['outline','cover','deck'] }, { keys:['delivery'] }, { keys:['review'] },
];
const quickStages = [{ keys:['quick'] }, { title:'制作课件', keys:['cover','deck'] }];
const decisionNames = { decided:'已定事项', options:'备选方案', open:'仍开放的问题', rejected:'已否决的重要方案' };
const intakeNames = { audience:'谁来上课', situation:'在哪个情境使用', action:'课后要做的动作', background:'业务或课程背景', constraints:'限制与边界' };
const skillModes = { workshop:'工作坊 / 培训（workshop）', 'speaker-led-course':'讲者主导（speaker-led-course）' };
const state = { home:null, c:null, tab:'home', step:'', round:0, theme:'studio', settings:null, prompt:'intake', assets:[],
  assetType:'experience', lookup:{ term:'', kind:'', offset:0, items:[], more:false, preview:null }, busy:false };

async function api(url, value, binary = false) {
  const res = await fetch(url, value === undefined ? {} : {
    method:'POST', headers: { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' },
    body: binary ? value : JSON.stringify(value),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || '本机请求失败。'), { status:res.status });
  return data;
}
function route(id, step = '', round = '') {
  return '#/course/' + id + (step ? '/' + step : '') + (round ? '/' + round : '');
}
function go(loc) { if (location.hash === loc) return navigate(); location.hash = loc; }
const iconPaths = {
  brand:'<path d="M12 6c-2.7-2-5.4-2.4-9-1v13c3.6-1.4 6.3-1 9 1 2.7-2 5.4-2.4 9-1V5c-3.6-1.4-6.3-1-9 1v13"/><path d="M6.5 9.2c1-.2 1.8 0 2.7.4m-2.7 3c1-.2 1.8 0 2.7.4m5.6-3.4c.9-.4 1.7-.6 2.7-.4m-2.7 3.8c.9-.4 1.7-.6 2.7-.4"/>',
  home:'<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9h17M10 9v11"/>',
  courses:'<path d="M4 6.5h6l2 2H20v10.5H4zM6 6.5V4.5h5l2 2h5v2"/>',
  history:'<path d="M4 11a8 8 0 1 1 1.7 6m-2.5-9v4h4m4.8-5v5l3.5 2"/>',
  assets:'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m4 16 4.5-4.5 3.5 3 2.5-2.5 5 5"/><circle cx="15.5" cy="9" r="1"/>',
  settings:'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M7 17 17 7M8 7h9v9"/>',
  check:'<path d="m5 12 4 4 10-9"/>',
  info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8v.1"/>',
  warning:'<circle cx="12" cy="12" r="8.5"/><path d="M12 8v5m0 3v.1"/>',
  document:'<path d="M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6m-6 4h4"/>',
  quick:'<path d="m13.5 3-8 10H11l-.5 8 8-10H13z"/>',
  scenario:'<rect x="4" y="6" width="16" height="13" rx="2"/><path d="M4 10h16M9 6l3-3m3 3 3-3M9 14h5"/>',
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>';
const btn = (text, action, attrs = '', style = 'secondary', mark = '') => '<button type="button" class="button ' +
  (action.startsWith('reopen-') || action === 'remove-row' ? 'danger' : style) +
  '" data-action="' + action + '" ' + attrs + '>' + (mark ? icon(mark) : '') + h(text) + '</button>';
const link = (text, url, style = '') => '<a class="' + style + '" href="' + h(url) + '">' + h(text) + '</a>';
const external = (text, url) => '<a class="button secondary" target="_blank" rel="noopener" href="' + h(url) + '">' + h(text) + icon('external') + '</a>';
const actionLink = (text, url, style, mark = 'arrow') => '<a class="' + style + '" href="' + h(url) + '">' +
  (mark === 'plus' ? icon(mark) + h(text) : h(text) + icon(mark)) + '</a>';
const list = xs => xs?.length ? '<ul class="plain-list">' + xs.map(x => '<li>' + h(x) + '</li>').join('') + '</ul>' : '';
const field = (label, name, value = '', opt = {}) => '<label class="field' + (opt.wide ? ' wide' : '') + '"><span>' + h(label) +
  (opt.required ? ' <small>必填</small>' : '') + '</span>' + (opt.rows
  ? '<textarea name="' + name + '" rows="' + opt.rows + '" placeholder="' + h(opt.placeholder || '') + '" ' + (opt.read ? 'readonly' : '') + '>' + h(value) + '</textarea>'
  : '<input name="' + name + '" type="' + (opt.type || 'text') + '" value="' + h(value) + '" placeholder="' + h(opt.placeholder || '') + '"' +
    (opt.read ? ' readonly' : '') + (opt.type === 'number' ? ' min="0" max="10000"' : '') + '>') + '</label>';
const select = (label, name, choices, active, disabled = false) => '<label class="field"><span>' + h(label) + '</span><select name="' + name +
  '"' + (disabled ? ' disabled' : '') + '>' + Object.entries(choices).map(([k,v]) => '<option value="' + h(k) + '"' + (String(k) === String(active) ? ' selected' : '') +
  '>' + h(v) + '</option>').join('') + '</select></label>';
const card = (title, content, note = '', className = '') => '<section class="card ' + className + '"><div class="card-title"><h2>' + h(title) +
  '</h2>' + (note ? '<p>' + h(note) + '</p>' : '') + '</div>' + content + '</section>';
const form = (name, content, actions = '') => '<form id="' + name + '">' + content + (actions ? '<div class="actions">' + actions + '</div>' : '') + '</form>';
const notice = (value, tone = '') => '<div class="inline-note ' + tone + '">' +
  icon(tone === 'sage' ? 'check' : ['amber','error'].includes(tone) ? 'warning' : 'info') + '<span>' + h(value) + '</span></div>';
const empty = (content, mark = 'document', variant = '') => '<div class="empty ' + variant + '"><span class="empty-mark">' +
  icon(mark) + '</span><div>' + content + '</div></div>';
const details = (title, body, open = false) => '<details' + (open ? ' open' : '') + '><summary>' + h(title) + '</summary><div>' + body + '</div></details>';
const badge = (text, tone = '') => '<span class="badge ' + tone + '">' + h(text) + '</span>';
const edit = (name, code = name, primary = false) => btn(name, code, '', primary ? 'primary' : 'secondary');
const addButton = (text, action) => btn(text, action, '', 'secondary', 'plus');
const dataPath = (command, params = {}) => base(state.c.id) + '/' + command + query({ round: state.round, ...params });
const currentRound = () => state.c.rounds.find(x=>x.number===state.round);
const isOld = () => state.round !== state.c.rounds.at(-1).number;
const engineChoices = () => Object.fromEntries(Object.entries(state.home.engines).map(([key,value]) => [key,value.name]));
const engineName = key => state.home.engines[key]?.name || '未选择';
const tags = value => value.split(/[，,、\n]/u).map(x=>x.trim()).filter(Boolean);
const isQuick = () => state.c.mode === 'quick';
const values = id => Object.fromEntries(new FormData($('#' + id)));
const read = id => values(id).message || '';
const shortened = (x, max = 75) => x?.length > max ? x.slice(0,max) + '…' : x || '';
let timer;
function toast(text, tone = '') {
  const el = $('#notice');
  window.clearTimeout(timer);
  el.replaceChildren();
  if (text) {
    const mark = tone === 'working' ? '<span class="spinner" aria-hidden="true"></span>' :
      icon(tone === 'error' ? 'warning' : 'check');
    el.append(htmlNode(mark), document.createTextNode(text));
  }
  el.className = text ? 'shown ' + tone : '';
  if (text && tone !== 'error') timer = window.setTimeout(() => toast(''), 3800);
}
function flash(message, tone = 'error') { toast(message, tone); }
function showError(error) {
  flash(error.status === 409 ? error.message + ' 可先复制当前表单内容。' : error.message);
}
function updateBusy(value, action) {
  state.busy = value;
  $('#app').setAttribute('aria-busy', String(value));
  document.body.classList.toggle('busy', value);
  if (value) {
    if (action) action.classList.add('running');
    toast('正在本机处理，请保留此页面。', 'working');
  } else {
    $$('.running').forEach(el=>el.classList.remove('running'));
    if ($('#notice').classList.contains('working')) toast('');
  }
}

async function navigate() {
  if (state.busy) return;
  const [,tab,id,step,round] = (location.hash || '#/home').split('?')[0].split('/');
  try {
    if (tab === 'course') {
      if (!state.c || state.c.id !== id) {
        state.c = await api(base(id));
        state.theme = 'studio';
        state.lookup = { term:'',kind:'',offset:0,items:[],more:false,preview:null };
      }
      state.round = Number(round) || state.c.rounds.at(-1).number;
      if (!currentRound()) state.round = state.c.rounds.at(-1).number;
      state.step = labels[step] ? step : state.c.status.step;
      state.tab = 'course';
      if (state.step === 'materials') state.assets = await api('/api/assets');
    } else {
      state.tab = ['home','courses','history','new','assets','settings'].includes(tab) ? tab : 'home';
      if (state.tab === 'settings') state.settings = await api('/api/config');
      if (state.tab === 'assets') state.assets = await api('/api/assets');
      if (['home','courses','history'].includes(state.tab)) state.home = await api('/api/home');
    }
    render(true);
  } catch (error) { showError(error); }
}
function logo() {
  return '<a href="#/home" class="brand"><span class="brand-icon">' + icon('brand') +
    '</span><span>课程研发<span class="brand-sub">本机工作台</span></span></a>';
}
function navLink(title, tab) {
  const on = state.tab === tab || tab === 'courses' && state.tab === 'course';
  return '<a href="#/' + tab + '" class="nav-link' + (on ? ' selected' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' +
    icon(tab) + '<span>' + h(title) + '</span></a>';
}
function shell(content) {
  return '<aside class="sidenav">' + logo() + '<div class="new-wrap">' + actionLink('新建课程', '#/new', 'button new-button', 'plus') + '</div>' +
    '<nav aria-label="工作台导航">' + navLink('工作台','home') + navLink('课程档案','courses') +
    navLink('课程历史','history') + '<div class="nav-divider"></div>' + navLink('素材库','assets') +
    navLink('提示词与自检','settings') + '</nav></aside><div class="app-body"><header class="topbar"><div class="topbar-inner"><span>' +
    (state.tab === 'course' ? '<a href="#/courses">课程档案</a><span class="crumb" aria-hidden="true">/</span>' + h(shortened(state.c.title, 24)) :
      h({home:'工作台', courses:'课程档案', history:'课程历史', new:'新建课程', assets:'素材库', settings:'提示词与自检'}[state.tab])) +
    '</span><span class="local-label"><i aria-hidden="true"></i>本机</span></div></header><main id="workspace" tabindex="-1">' + content + '</main></div>';
}
function pageHead(title, subtitle, actions = '') {
  return '<div class="page-head"><div><h1>' + h(title) + '</h1>' + (subtitle ? '<p>' + h(subtitle) + '</p>' : '') + '</div>' + (actions ? '<div class="page-actions">' + actions + '</div>' : '') + '</div>';
}
function date(ts) { return ts && new Date(ts).toLocaleDateString('zh-CN', { month:'short', day:'numeric' }); }
const modeIcon = { main:'document', quick:'quick', scenario:'scenario' };
function courseList(items) {
  if (!items.length) return empty('<h3>还没有课程档案</h3><p>新建课程，或导入一份备课笔记。</p>' +
    actionLink('建第一门课', '#/new', 'button primary', 'plus'));
  return '<div class="course-grid">' + items.map(c =>
    '<article class="course-card"><a class="course-link" data-course-card="' + h(c.id) + '" href="' + route(c.id) + '">' +
    '<div class="course-thumb" aria-hidden="true"><span class="thumb-mark">' + icon(modeIcon[c.mode] || 'document') + '<span>未附封面</span></span>' +
    '<img alt="" decoding="async" hidden></div><div class="course-card-copy"><div class="course-card-top">' +
    '<span class="course-mode">' + h(state.home.modes[c.mode]) + '</span><span>' + (c.example ? '虚构示例 · ' : '') + '第 ' + c.round + ' 轮</span></div>' +
    '<h3>' + h(c.title) + '</h3><p class="course-engine">生产引擎 <span data-engine>读取中…</span></p>' +
    '<div class="course-card-foot"><span class="course-stage">' + h(labels[c.step]) + '</span><span class="course-updated">' +
    h(date(c.updated)) + icon('arrow') + '</span></div></div></a></article>').join('') + '</div>';
}
let cardObserver;
function observeCourseCards() {
  cardObserver?.disconnect();
  const cards = $$('[data-course-card]');
  if (!cards.length) return;
  // The existing summary omits engines and covers. Read details for cards near the viewport.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const tile = entry.target;
      api(base(tile.dataset.courseCard)).then(c => {
        if (!tile.isConnected) return;
        $('[data-engine]', tile).textContent = engineName(c.engineInfo.selected);
        const round = c.rounds.at(-1);
        if (!round?.cover?.draft?.file) return;
        const img = $('img', tile);
        img.addEventListener('load', () => { img.hidden = false; }, { once:true });
        img.src = base(c.id) + '/file' + query({ round:round.number, file:round.cover.draft.file, view:'1' });
      }).catch(() => { $('[data-engine]', tile).textContent = '暂未读取'; });
    }
  }, { rootMargin:'160px' });
  cardObserver = observer;
  cards.forEach(tile => observer.observe(tile));
}
function homePage() {
  const { courses, history } = state.home;
  const current = courses.filter(c=>!c.example).at(0) || courses.find(c=>c.mode === 'main') || courses[0];
  const resume = current ? actionLink('继续研发', route(current.id), 'button secondary') : actionLink('导入备课笔记', '#/new?import', 'button secondary');
  const hero = '<section class="hero"><div class="hero-copy"><span class="eyebrow">本机课程档案</span><h1>课程研发工作台</h1><p>把课程需求、设计决定和现场证据留在同一份档案里。</p><div class="actions">' +
    actionLink('新建课程', '#/new', 'button primary', 'plus') + resume + '</div></div>' +
    '<dl class="hero-stats"><div><dt>课程档案</dt><dd>' + courses.length + '</dd></div><div><dt>交付记录</dt><dd>' + history.length +
    '</dd></div><div><dt>快速研发</dt><dd>' + courses.filter(c=>c.mode==='quick').length + '</dd></div></dl></section>';
  return hero + '<section class="list-area"><div class="section-heading"><h2>最近课程</h2>' + actionLink('全部课程', '#/courses', 'quiet-link') + '</div>' +
    courseList(courses.slice(0,8)) + '</section>' + '<nav class="mode-tiles" aria-label="按研发方式新建课程">' +
    Object.entries(state.home.modes).map(([key,title]) => '<a class="mode-tile" href="#/new' + (key==='main'?'':'?'+key) + '">' +
      icon(modeIcon[key]) + '<span>' + h(title) + '</span>' + icon('arrow') + '</a>').join('') + '</nav>';
}
function newPage() {
  const mode = (location.hash.split('?')[1] || '').split('&')[0];
  const definitions = { main:'按五步走，保留设计结论和现场证据。', quick:'先讨论方案，确认封面后做课件。', scenario:'五步研发另加剧本、线索和主持材料。' };
  return pageHead('新建课程', '为一门课建档，或把现有的 Markdown / TXT 备课笔记导入后继续。') +
    card('课程信息', form('new-course','<div class="mode-grid">' + Object.entries(state.home.modes).map(([key,title]) =>
      '<label class="mode-option"><input type="radio" name="mode" value="' + key + '"' + ((mode === key || !['quick','scenario'].includes(mode) && key==='main')?' checked':'') +
      '><strong>' + h(title) + '</strong><span>' + h(definitions[key]) + '</span></label>').join('') + '</div><div class="fields">'+
      field('课程名称','title','',{required:true,wide:true,placeholder:'例如：一天之内把行动项交接清楚'}) +
      field('课程类型','courseType','',{placeholder:'例如：个人课、公司课'}) +
      field('标签','tags','',{placeholder:'例如：课堂练习、团队协作'}) +
      select('本次生产引擎','engine',{ auto:'采用建议 · Codex', ...engineChoices() },'auto')+
      field('已知需求或课程想法','seed','',{rows:5,wide:true,placeholder:'谁来上、什么情境、学完要做什么。现有材料可以一次贴进来。'}) +
      '</div><label class="field file-field"><span>导入备课文本（可选）</span><input name="imported" type="file" accept=".md,.markdown,.txt"></label>',
    edit('创建课程档案','create',true)));
}
function historyPage() {
  const history = state.home.history;
  const patterns=state.home.timingPatterns||[];
  return pageHead('课程历史','按实际交付日期回看留样、复盘和各环节用时。') +
    (patterns.length?card('历次环节用时参考',list(patterns.map(x=>x.title+' · '+x.range+'（'+x.count+' 次）')),
      '汇总至少出现两次的同名环节。'):'')+
    (!history.length ? card('交付记录', empty('<p>完成交付记录后，课程会出现在这里。</p>','history')) :
      '<div class="history-grid">' + history.map(x => card(x.title,
        '<div class="history-meta">' + badge('第 ' + x.round + ' 轮') + badge(x.reviewed?'复盘已确认':'待复盘', x.reviewed?'sage':'amber') +
        (x.example?badge('虚构示例'):'') + '</div><p class="reading">' + h(x.preview) + '</p>' +
        (x.timings.length ? details('查看环节用时', timingTable(x.timings)) : '') + '<div class="actions">' + link('查看交付记录',
          route(x.id,'delivery',x.round), 'button secondary') + link('查看复盘',route(x.id,'review',x.round),'button secondary') + '</div>', x.date)).join('') + '</div>');
}
function timingTable(xs) {
  return '<div class="scroll-table"><table><thead><tr><th>环节</th><th>计划</th><th>实际范围</th><th>时间戳与依据</th></tr></thead><tbody>' +
    xs.map(x=>'<tr><th>'+h(x.title)+'</th><td>'+h(x.planned)+' 分钟</td><td>'+h(x.estimate)+'</td><td>'+h([x.start,x.end].filter(Boolean).join(' → '))+
      '<small>'+h(x.evidence || x.method)+'</small></td></tr>').join('') + '</tbody></table></div>';
}
function progressRail(c, r, old) {
  const stages = isQuick() ? quickStages : mainStages;
  const done = old ? {
    intake:r.intakeConfirmed,design:r.design.decisions.decided.length,outline:r.outlineConfirmed,quick:r.quick.confirmed,
    cover:!!r.cover?.confirmedAt, deck:Object.keys(r.exports).some(key=>key.startsWith('deck-')&&r.exports[key].length), delivery:!!r.delivery.date&&!!r.delivery.differences, review:r.reviewConfirmed,
  } : { ...c.status, quick: r.quick.confirmed, deck: Object.entries(r.exports).some(([key,xs])=>key.startsWith('deck-')&&xs.length) };
  const waiting = {
    intake: r.intake && !done.intake && !c.status.missing.intake.length,
    outline: !done.outline && c.status.quality?.passed,
    quick: r.quick.plan && !done.quick,
    cover: r.cover?.draft && !done.cover,
    review: r.review && !done.review && !c.status.missing.review.length,
  };
  const step = (key, style) => {
    const selected = key === state.step;
    return '<a href="' + route(c.id,key,old?r.number:'') + '" class="' + style +
      (selected?' active':'') + (done[key]?' done':'') + (waiting[key]&&!old?' pending':'') +
      '"' + (selected?' aria-current="step"':'') + '>' + h(labels[key]) + '</a>';
  };
  return '<nav class="step-rail" aria-label="' + (isQuick()?'快速研发':'五步研发') + '步骤"><ol class="stage-rail' + (isQuick()?' two-stage':'') + '">' +
    stages.map(({keys,title}, index) => {
      const viewed = keys.includes(state.step);
      const current = !old && keys.includes(c.status.step);
      const complete = keys.every(key=>done[key]);
      const pending = current && keys.some(key=>waiting[key]);
      const status = pending ? '待确认' : complete ? '已完成' : current ? '当前环节' : keys.some(key=>done[key]) ? '进行中' : '待开始';
      const primary = title ? '<span class="stage-title">' + h(title) + '</span>' : step(keys[0], 'stage-title');
      const substeps = title ? keys : keys.slice(1);
      return '<li class="stage' + (current?' current':'') + (viewed?' viewed':'') + (complete?' done':'') + (pending?' pending':'') +
        '"><div class="stage-meta"><span class="stage-dot" aria-hidden="true">' + (complete?icon('check'):index+1) +
        '</span><span class="stage-status">' + status + '</span></div>' + primary +
        (substeps.length?'<div class="stage-substeps">' + substeps.map(key=>step(key,'stage-substep')).join('') + '</div>':'') + '</li>';
    }).join('') + '</ol></nav>';
}
function coursePage() {
  const { c } = state, r = currentRound(), old = isOld();
  const extra = [['materials','课程材料'], ...c.mode==='scenario'?[['scenario','剧本与线索']]:[],
    ...isQuick()?[['delivery','课后留样'],['review','复盘与下一轮']]:[]];
  const tabs = '<nav class="subtabs" aria-label="附加板块">' + extra.map(([key,title]) =>
    '<a class="soft-link' + (state.step===key?' current':'') + '" href="' + route(c.id,key,old?r.number:'') + '"' +
    (state.step===key?' aria-current="page"':'') + '>' + h(title) + '</a>').join('') + '</nav>';
  const picker = c.rounds.length>1 ? select('研发轮次','round-select',Object.fromEntries(c.rounds.map(x=>[x.number,'第 '+x.number+' 轮'])),r.number) : badge('第 '+r.number+' 轮','sage');
  return pageHead(c.title, '', '<div class="page-badges">' + badge(state.home.modes[c.mode]) + (c.example?badge('虚构示例'):'') + picker + '</div>') +
    progressRail(c,r,old) + tabs + (old ? notice('正在查看已归档轮次。', 'sage') : '') +
    '<div class="course-layout' + (state.step==='cover'?' cover-layout':'') + '"><div class="course-main">' + coursePanel(c,r) +
    '</div>' + sidebar(c,r) + '</div>';
}

function sidebar(c,r) {
  let missing = [], pending = [], status = c.status;
  if (!isOld()) {
    const mapped = state.step==='quick'?'outline':state.step;
    missing = (state.step==='deck' ? status.decks[state.theme].missing : status.missing[mapped]) || [];
    if (state.step==='outline' && !r.outlineConfirmed && !status.quality?.passed && r.outline) pending.push('完成本版课纲自检与确认');
    if (state.step==='deck' && r.productionDecks?.[state.theme] && !status.decks[state.theme].check?.passed) pending.push('完成本风格课件自检');
  }
  if (state.step==='intake') pending.push(...r.intake?.pending || [], ...r.intake?.questions || []);
  if (state.step==='design') pending.push(...r.design.decisions.open);
  if (['delivery','review'].includes(state.step)) {
    if (!r.delivery.audio.length) pending.push('还没有课堂实录文件');
    if (!r.delivery.feedback) pending.push('还没有口头反馈');
    if (!r.delivery.transcript) pending.push('还没有逐字稿');
  }
  if (['outline','quick','deck'].includes(state.step)) pending.push(...(isQuick()?r.quick.plan:r.outline)?.pending || []);
  if (state.step==='review') pending.push(...r.review?.verify || []);
  const summary = (missing.length ? '<h3>缺项</h3>'+list(missing) : '') + (pending.length ? '<h3>待核实</h3>'+list([...new Set(pending)]) : '') ||
    '<p class="muted">本页没有待补事项。</p>';
  const refs = r.references.slice(0,6).map(ref=>pathName(ref.source) + (ref.note?' · '+ref.note:''));
  const conditions = r.carry ? card('上一轮带入',
    details('第 ' + r.carry.from + ' 轮复盘决定', reviewRead(r.carry), true), '', 'side-card carry') : '';
  return '<aside class="course-aside">' + enginePanel(c) + (r.intake && state.step!=='intake' && !isQuick()?card('本课需求',
    '<dl class="brief">'+['audience','situation','action'].map(key=>'<div><dt>'+h(intakeNames[key])+'</dt><dd>'+h(r.intake[key]||'待补')+'</dd></div>').join('')+'</dl>',
    '', 'side-card'):'') + card('缺项与待核实',summary,'','side-card') +
    card('本轮材料', '<p class="muted">'+r.references.length+' 条知识库引用 · '+r.pickedAssets.length+' 条可复用素材</p>' +
      list(refs) + actionLink('查看课程材料',route(c.id,'materials',isOld()?r.number:''),'quiet-link'), '', 'side-card') + conditions +
    (r.generation?.length?card('生成记录',details('查看引擎与提示词版本',list(r.generation.slice().reverse().map(x=>
      (labels[x.action]||({quality:'内部自检'})[x.action]||x.action)+' · '+(x.engine?engineName(x.engine):x.model||'历史记录')+(x.version?' · V'+x.version:'')+' · '+dateTime(x.at)))), '', 'side-card'):'') + '</aside>';
}
const pathName = s => (s || '').split('/').at(-1);
const locked = (r, which) => isOld() || (
  ['intake','design','outline','quick','cover','deck','scenario','materials'].includes(which)
  && Boolean(r.delivery.date && r.delivery.differences));
function thread(turns,d = false) {
  if (!turns.length) return empty('<p>提交第一个问题后，对话会留在这份档案里。</p>', 'document', 'compact');
  return '<div class="thread">' + turns.map((x,i)=>'<article class="thread-turn"><div class="thread-meta"><strong>第 ' + (i+1) +
    ' 轮</strong><span>'+h(date(x.at))+'</span></div><div class="user-turn"><small>你的补充</small><p>'+h(x.message)+'</p></div><div class="model-turn">'+
    '<small>'+h(x.engine?engineName(x.engine):'历史回复')+'</small><p>'+h(x.reply||'本轮直接更新了方案。')+'</p></div>' +
    (d&&x.proposed && Object.values(x.proposed).some(v=>v.length) ? details('查看本轮结论建议',
      Object.entries(decisionNames).map(([key,label])=>x.proposed[key]?.length?'<h3>'+h(label)+'</h3>'+list(x.proposed[key]):'').join('') +
      (!isOld() && x.proposed.decided?.length ? btn('填入已定事项','adopt','data-turn="'+i+'"'):'') ):'') + '</article>').join('') + '</div>';
}
function promptBox(id, label, text, code) {
  return form(id,field(label,'message','',{rows:3,placeholder:text}),edit(
    '准备'+({ 'generate-intake':'需求整理任务包','design-turn':'设计探讨任务包','generate-outline':'课纲任务包',
      'quick-turn':'方案任务包','generate-review':'复盘任务包' }[code]||'任务包'),code,true));
}

function dateTime(at) {
  return new Date(at).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai',hour12:false});
}

async function updateSuggestion(root) {
  const type = $('[name="courseType"]',root).value;
  const values = $('[name="tags"]',root).value;
  const { suggested } = await api('/api/suggest-engine'+query({type,tags:values}));
  if (!root.isConnected || type !== $('[name="courseType"]',root).value || values !== $('[name="tags"]',root).value) return;
  const option = $('option[value="auto"]',root);
  if (option) {
    option.textContent = '采用建议 · '+engineName(suggested);
    if (root.id==='engine-edit') option.textContent = '选用建议 · '+engineName(suggested);
  }
}
function enginePanel(c) {
  const active = c.engineInfo.selected;
  const options = { auto:'选用建议 · '+engineName(c.engineInfo.suggested), ...engineChoices() };
  const recent = (c.engineHistory || []).slice().reverse();
  return card('生产引擎', '<p class="engine-current">'+h(active ? engineName(active) : '请选择引擎')+'</p>' +
    (active ? '<p class="muted">'+h(state.home.engines[active].route)+'</p>' : '') +
    (active==='codex'&&state.home.quota?notice(state.home.quota,'amber'):'') +
    (!isOld()?details(active?'切换引擎或编辑类型':'确认本课引擎',form('engine-edit',
      field('课程类型','courseType',c.courseType||'')+field('标签','tags',(c.tags||[]).join('、'))+
      select('本次使用','engine',options,active||'auto')+field('切换原因（可选）','reason'),
      edit('保存引擎','set-engine',true)),!active):'') +
    (recent.length?details('选择与切换记录',list(recent.map(x=>dateTime(x.at)+' · 第 '+x.round+' 轮 · '+
      (x.from ? engineName(x.from)+' → ' : '')+engineName(x.to)+(x.reason?' · '+x.reason:'')))):''),
    '', 'side-card');
}
const taskStage = { intake:['intake'], design:['design'], outline:['outline','quality'], quick:['quick'],
  cover:['cover'], deck:['deck','quality'], delivery:['timing'], review:['review'] };
const taskRun = { handoff:'等待交接', running:'引擎运行中', finished:'本机进程已结束', failed:'本机进程失败', interrupted:'服务已重启，运行状态待确认' };
const fileAccepts = { cover:'.png,.jpg,.jpeg,.webp', deck:'.html,.pdf,.pptx' };
function taskPanel(c,r) {
  const allowed = taskStage[state.step] || [];
  const jobs = (r.jobs || []).filter(j=>allowed.includes(j.kind) &&
    (j.kind!=='quality'||j.meta.target===(state.step==='deck'?'deck':'outline')) &&
    (state.step!=='deck'||j.meta.theme===state.theme)).reverse();
  if (!jobs.length) return '';
  const current = !isOld();
  const list = jobs.map((j,i)=>{
    const engine = state.home.engines[j.engine];
    const status = j.applied?'已收回':j.run==='running'?taskRun.running:j.ready?'可收回':taskRun[j.run];
    const guidance = j.engine==='workbuddy' ? '在 WorkBuddy 打开任务文件夹，使用其配置中的 ChatGPT 6.1，提交任务包。' :
      j.engine==='opencode' ? '可从这里派给本机 OpenCode，或手动提交任务包。' :
      '可从这里派给本机 Codex。手动交接时，请用 Codex 打开任务目录并提交任务包。';
    const editable = current && !j.applied && j.run!=='running';
    const allowDispatch = editable && !j.ready && c.engine===j.engine && engine.automatic;
    const canCollect = editable && j.ready;
    return details(state.home.jobNames[j.kind]+' · '+engine.name+' · '+status+' · '+dateTime(j.at),
      '<p>'+h(guidance)+'</p><div class="actions">'+
      external('打开任务包',dataPath('file',{file:j.prompt,view:'1'}))+
      btn('复制任务目录','copy-path','data-path="'+h(j.path)+'"')+
      (allowDispatch?btn('派给'+engine.name,'dispatch-task','data-task="'+j.id+'"','primary'):'')+
      (canCollect?btn('收回并写入本轮','collect-task','data-task="'+j.id+'"','primary'):'')+'</div>'+
      '<p class="task-path">回收目录 <code>'+h(j.outputPath)+'</code></p>'+
      (!j.applied&&j.files.length?'<p class="muted">已找到 '+h(j.files.join('、').toUpperCase())+'</p>':'')+
      (j.artifacts?'<div class="actions">'+Object.entries(j.artifacts).map(([ext,file])=>ext==='pptx'?
        link('下载 PPTX',dataPath('file',{file}),'button secondary'):
        external('预览 '+ext.toUpperCase(),dataPath('file',{file,view:'1'}))).join('')+'</div>':'')+
      (editable?form('result-'+j.id,'<label class="field file-field"><span>手动导入结果</span><input type="file" name="artifact" accept="'+
        h(fileAccepts[j.kind]||'.json')+'"'+(j.kind==='deck'?' multiple':'')+'></label>',
        btn('导入到回收目录','import-task','data-task="'+j.id+'"')):''),
      i===0);
  }).join('');
  return card('本环节任务',list+(current?'<div class="actions">'+edit('刷新任务状态','reload-tasks')+'</div>':''),'','task-panel');
}
function intakePanel(c,r) {
  const readOnly = locked(r,'intake')||r.intakeConfirmed||r.outlineConfirmed;
  const original = r.number===1 && c.seed ? details('建档时导入或提交的内容', '<pre class="raw">'+h(c.seed)+'</pre>' +
    (c.import ? link('下载导入文件',dataPath('file',{file:c.import.file}),'quiet-link') : '')) : '';
  const inputs = Object.entries(intakeNames).map(([key,label])=>field(label,key,r.intake?.[key],{
    rows:2,read:readOnly,required:['audience','situation','action'].includes(key),wide:key==='action',
  })).join('');
  return (!readOnly ? card('访谈补充', original + promptBox('intake-note','本次补充','填这一步新拿到的信息，已有档案会一起带上。','generate-intake'),
    '把目标具体到可观察的现场动作。') : original) + card('需求纪要',form('intake-edit','<div class="fields">'+inputs+
    field('待核实','pending',lines(r.intake?.pending),{rows:3,read:readOnly})+
    field('下次追问','questions',lines(r.intake?.questions),{rows:3,read:readOnly})+'</div>',
    !readOnly?edit('保存草稿','save-intake')+edit('确认需求','confirm-intake',true):
      (!locked(r,'intake')&&!r.outlineConfirmed?edit('撤回需求确认','reopen-intake'):'') +
      (r.intakeConfirmed ? actionLink('进入课程设计',route(c.id,'design',isOld()?r.number:''),'button primary') : '')));
}
function designPanel(c,r) {
  if (!r.intakeConfirmed) return card('探讨课程设计',notice('确认访谈需求后即可探讨。','amber') +
    link('回到访谈定需求',route(c.id,'intake'),'button secondary'));
  const readOnly=locked(r,'design')||r.outlineConfirmed;
  return card('设计探讨', thread(r.design.turns,true)+(readOnly?'':promptBox(
    'design-note','这一轮讨论什么','例如：比较工作坊与小组讨论。明确指出你已定、想保留或想否掉的选择。','design-turn')),
    '现有需求、结论、已选素材和上一轮复盘会自动带入。') +
    card('设计结论', form('design-edit','<div class="fields">'+Object.entries(decisionNames).map(([key,title])=>
      field(title,key,lines(r.design.decisions[key]),{rows:5,read:readOnly,required:key==='decided',placeholder:'每条一行'})).join('')+'</div>',
    (readOnly?'':edit('保存设计结论','save-design',true))+
    (r.design.decisions.decided.length?actionLink('进入课纲',route(c.id,'outline',isOld()?r.number:''),'button secondary'):'')),
    '至少保存一项已定事项；仍开放的问题可以带到课纲。');
}
function planForm(p, locked = false, code = 'outline') {
  p ||= { stages:[], criteria:[], pending:[] };
  const named = [['theme','课程主题'],['minutes','总时长（分钟）'],['audience','受众'],['format','课程形式'],
    ['situation','应用情境'],['action','学完要做的动作'],['experience','体验设计'],['task','课末可观察任务']];
  const fields = named.map(([key,name])=>field(name,key,p[key]||'',{required:true,type:key==='minutes'?'number':'text',
    rows:['situation','action','experience','task'].includes(key)?2:0,wide:['experience','task'].includes(key),read:locked})).join('');
  return form('plan-edit','<div class="fields">'+fields+'</div><div class="form-block"><h3>课程安排</h3><div id="stages" class="repeat-list">'+
    (p.stages.length?p.stages:[{}]).map(x=>stageRow(x,locked)).join('')+'</div>'+
    (locked?'':addButton('添加环节','add-stage'))+'</div><div class="fields">'+
    field('合格标准','criteria',lines(p.criteria),{rows:4,read:locked,required:true,placeholder:'每条一行，写学员交出什么、怎么判合格。'})+
    field('待核实','pending',lines(p.pending),{rows:4,read:locked})+'</div>',
    locked ? '' : edit(code==='quick'?'保存方案草稿':'保存课纲草稿','save-'+code,true));
}
function stageRow(x, locked=false) {
  return '<div class="repeat-row stage-row"><div class="row-fields">'+field('环节','stage-title',x.title,{read:locked})+
    field('分钟','stage-minutes',x.minutes||'',{type:'number',read:locked})+
    (locked?'':btn('移除','remove-row','','ghost'))+'</div>'+field('内容','stage-content',x.content,{rows:2,read:locked})+'</div>';
}
function checkPanel(target, theme, check, canCheck = true) {
  const active = check && check.passed;
  return card('内部自检', (!check ? notice('当前草稿还没有有效的自检记录。') :
    '<div class="quality-head">'+badge(active?'自检通过':'需要处理',active?'sage':'amber')+'<span>检查表 V'+check.version+'</span></div>' +
    list(check.issues) + '<div class="quality-items">'+check.items.map(item=>{
      const outcome = item.manual?.pass ?? item.pass;
      const reason = item.manual ? item.manual.reason : item.reason;
      return '<article><div>'+badge(outcome?'通过':'待处理',outcome?'sage':'amber')+'<strong>'+h(item.name)+'</strong></div>'+
        '<p>'+h(reason)+'</p>' +(canCheck?details('人工复核',form('recheck-'+target+'-'+theme+'-'+check.items.indexOf(item),
          field('复核依据','reason','',{rows:2})+
          select('结论','pass',{yes:'通过',no:'仍需处理'},outcome?'yes':'no'),
          btn('保存复核','recheck','data-target="'+target+'" data-theme="'+h(theme)+'" data-name="'+h(item.name)+'"'))):'')+'</article>';
    }).join('')+'</div>') + (canCheck?'<div class="actions">'+btn('建立人工自检','check','data-target="'+target+'" data-theme="'+h(theme)+'"')+
    btn('准备引擎自检任务包','generate-check','data-target="'+target+'" data-theme="'+h(theme)+'"','primary')+'</div>':''),
    '课纲先检查结构和页面边界。空白条文需要填写人工复核依据。');
}
function exportsPanel(target, r, theme = 'studio', enabled=true) {
  const key=target==='deck'?'deck-'+theme:target;
  const entries = (r.exports[key]||[]).slice().reverse();
  const currentCheck=isOld()?r.checks[key]:target==='outline'?state.c.status.quality:state.c.status.decks[theme].check;
  const canExport = enabled && !isOld() && state.c.status.outline && currentCheck?.passed;
  const latest = entries[0];
  return '<div class="actions">'+(canExport?btn(target==='deck'?'定稿并归档课件':'导出对外 PDF','export','data-target="'+target+'" data-theme="'+h(theme)+'"','primary'):'')+
    (latest?Object.entries(latest.files).map(([key,file])=>link(key.toUpperCase(),dataPath('file',{file}),'button secondary')).join(''):'')+
    '</div>' + (entries.length?details('本轮导出记录',entries.map(x=>'<div class="file-entry"><span>'+h(new Date(x.at).toLocaleString('zh-CN'))+
      '</span>'+Object.entries(x.files).map(([key,file])=>link(key.toUpperCase(),dataPath('file',{file}),'quiet-link')).join('')+'</div>').join('')):'');
}
function outlinePanel(c,r) {
  if (!r.design.decisions.decided.length || !r.intakeConfirmed) return card('写课纲与验收任务',
    notice('确认需求并保存至少一项已定设计结论后，可以开始写课纲。','amber')+link('回到设计探讨',route(c.id,'design'),'button secondary'));
  const old = isOld(), closed = locked(r,'outline'), p = r.outline;
  return (!closed&&!r.outlineConfirmed?card('起草课程大纲',promptBox('outline-note','补充写作要求','例如：面向主办方、四个环节、总时长 90 分钟。','generate-outline'),
    '生成时自动带入需求、设计结论、已选材料和上一轮复盘。'):'')+
    card('课纲与验收任务',planForm(p,closed||r.outlineConfirmed)+
      (p?'<div class="actions">'+external('看大纲版式',dataPath('preview',{target:'outline'}))+
        (!closed && !r.outlineConfirmed && c.status.quality?.passed ? edit('确认课纲定稿','confirm-outline',true):'')+
        (!closed && r.outlineConfirmed ? edit('撤回课纲定稿','reopen-outline'):'')+'</div>':'')+
      exportsPanel('outline',r))+
    (p?checkPanel('outline','studio',old?r.checks.outline:c.status.quality,!closed):'')+
    (r.outlineConfirmed?'<div class="actions">'+actionLink('进入封面设计',route(c.id,'cover',old?r.number:''),'button primary')+'</div>':'');
}
function quickPanel(c,r) {
  const closed = locked(r,'quick'), p = r.quick.plan;
  return card('讨论课程方案', (r.number===1&&c.seed?details('建档时提交的想法','<pre class="raw">'+h(c.seed)+'</pre>'):'')+
    thread(r.quick.turns) + (!closed&&!r.quick.confirmed?promptBox('quick-note','这轮的想法或修改意见','首次可直接使用建档的想法；之后补充本轮想改的地方。','quick-turn'):''),
    '方案确认前可以继续讨论。') + card('课程方案',planForm(p,closed||r.quick.confirmed,'quick')+
      '<div class="actions">'+(!closed&&p&&!r.quick.confirmed?edit('确认方案','confirm-quick',true):'')+
      (!closed&&r.quick.confirmed?edit('撤回方案确认','reopen-quick'):'')+(r.quick.confirmed?
        actionLink('进入封面设计',route(c.id,'cover',isOld()?r.number:''),'button primary'):'')+'</div>');
}
function coverPanel(c,r) {
  const plan = isQuick()?r.quick.plan:r.outline;
  if (!(isQuick()?r.quick.confirmed:r.outlineConfirmed)) return card('封面设计',notice('方案确认或课纲定稿后可设计封面。','amber')+
    link('回到方案或课纲',route(c.id,isQuick()?'quick':'outline'),'button secondary'));
  const cover = r.cover || {};
  const old = isOld(), closed = locked(r,'cover');
  const approved = old ? Boolean(cover.confirmedAt) : c.status.cover;
  const draft = cover.draft;
  const round = old?r.number:'';
  const preview = draft ? '<figure class="cover-preview"><div class="cover-image"><img src="' +
    h(dataPath('file',{file:draft.file,view:'1'})) + '" alt="' + h(cover.metaphor||'封面设计稿') + '"></div><figcaption>' +
    (approved?'已确认封面':'封面草稿') + (draft.manual?' · 手动上传':draft.engine?' · '+h(engineName(draft.engine)):'') + '</figcaption></figure>' :
    empty('<h3>还没有封面稿</h3><p>保存设计说明后，可准备封面任务包或上传图片。</p>', 'assets', 'cover-placeholder');
  const brief = '<div class="cover-brief"><div class="design-target"><h3>课程目标</h3>' +
    (plan.theme===c.title?'':'<strong>'+h(plan.theme)+'</strong>') + '<p>'+h(plan.action)+'</p></div>' +
    form('cover-edit',field('要学什么、要达到什么效果','promise',cover.promise,{rows:3,required:true,read:closed,placeholder:'用一句话写下学员会学什么，学完能做到什么。'}) +
      field('视觉隐喻','metaphor',cover.metaphor,{rows:3,required:true,read:closed,placeholder:'哪个视觉元素能让学员看懂这条内容？'}),
    closed?'':edit('保存设计说明','save-cover')) + '</div>';
  const confirm = (!closed && draft ? (approved ? edit('撤回封面确认','reopen-cover') : edit('确认此封面','confirm-cover',true)) : '') +
    (approved?actionLink('进入课件制作',route(c.id,'deck',round),'button primary'):'');
  const files = (!closed?form('cover-upload','<div class="fields">'+select('课件制作模式','skillMode',skillModes,'workshop')+
      '<label class="field file-field"><span>上传已设计的封面稿</span><input type="file" name="artifact" accept=".png,.jpg,.jpeg,.webp"></label></div>',
      (draft?edit('为所选引擎准备封面任务包','generate-cover'):edit('为所选引擎准备封面任务包','generate-cover',true))+
      edit('上传封面稿','upload-cover')):'')+
    ((r.coverFiles||[]).length>1?details('历史设计稿',(r.coverFiles||[]).slice().reverse().map(x=>
      '<div class="file-entry"><span>'+h(dateTime(x.at))+'</span>'+external('预览',dataPath('file',{file:x.file,view:'1'}))+
      (!closed&&x.file!==draft?.file?btn('用这份稿','pick-cover','data-file="'+h(x.file)+'"'):'')+'</div>').join('')):'');
  return '<section class="card cover-studio"><div class="cover-head"><h2>封面设计</h2>' +
    (draft?badge(approved?'已确认':'待确认',approved?'sage':'amber'):'') + '</div><div class="cover-grid">' + preview + brief +
    '</div>' + (confirm?'<div class="cover-actions actions">'+confirm+'</div>':'') + '</section>' +
    (files ? card('制作与上传封面稿', files) : '');
}
function deckPanel(c,r) {
  const theme = state.theme, d = r.productionDecks?.[theme], closed = locked(r,'deck');
  const old = isOld(), approved = old ? Boolean(r.cover?.confirmedAt) : c.status.cover;
  const stale = !old && c.status.decks[theme].stale;
  const legacy = r.decks[theme];
  const access = d ? '<div class="actions">'+Object.entries(d.files).map(([ext,file])=>ext==='pptx'?
    link('下载 PPTX',dataPath('file',{file}),'button secondary'):
    external('预览 '+ext.toUpperCase(),dataPath('file',{file,view:'1'}))).join('')+'</div>' : '';
  return card('上课课件', '<div class="deck-options">'+select('场合风格','deck-theme',state.home.themes,theme)+'</div>'+
    (approved?'':notice('请先确认方案和封面稿，再准备课件任务。','amber')+
      '<div class="actions">'+link('查看封面设计',route(c.id,'cover',old?r.number:''),'button secondary')+'</div>')+
    (stale?notice('方案或封面已变，本课件需重新制作和核对后才能定稿。','amber'):'')+
    (approved&&!closed?form('deck-note','<div class="fields">'+select('课件制作模式','skillMode',skillModes,d?.skillMode||'workshop')+
      field('配图上限（确认封面之外）','limit',d?.limit??3,{type:'number'})+
      field('本次制作要求','message','',{rows:3,wide:true,placeholder:'例如：工作坊投屏，重点提供双人活动口令。'})+'</div>',
      edit('准备课件制作任务包','generate-deck',true)):'')+
    (d?'<div class="form-block"><h3>已收回的课件 · '+h(engineName(d.engine))+'</h3>'+access+'</div>':'')+
    (d&&!stale&&!closed&&!d.coverVerifiedAt?'<div class="actions">'+edit('已预览，确认首页使用本轮封面','verify-deck-cover',true)+'</div>':'')+
    (d?.coverVerifiedAt&&!stale?notice('课件首页已核对。','sage'):'')+
    (legacy?details('第一版课件预览',external('打开原预览',dataPath('preview',{target:'deck',theme}))):'')+
    exportsPanel('deck',r,theme,!!d?.coverVerifiedAt&&!stale),
    '按 课件制作指南 制作。工作台收回文件，核对首页并通过自检后定稿。')+
    (d?.coverVerifiedAt&&!stale?checkPanel('deck',theme,old?r.checks['deck-'+theme]:c.status.decks[theme].check,!closed):'')+
    (approved?'<div class="actions">'+actionLink('进入交付留样',route(c.id,'delivery',old?r.number:''),'button secondary')+'</div>':'');
}
function deliveryPanel(c,r) {
  if (!(isQuick()?r.quick.confirmed:r.outlineConfirmed)) return card('交付并留样',notice('请先完成本轮课纲或方案。','amber'));
  const d=r.delivery, closed=isOld()||r.reviewConfirmed;
  return card('现场记录',form('delivery-edit','<div class="fields">'+field('交付日期','date',d.date,{type:'date',required:true,read:closed})+
    field('计划与现场的差异','differences',d.differences,{rows:4,required:true,wide:true,read:closed,placeholder:'记录计划、实际动作或用时，以及可观察到的区别。'})+
    field('现场观察','observations',d.observations,{rows:3,wide:true,read:closed})+'</div>'+ '<div class="form-block">' +
    field('逐字稿','transcript',d.transcript,{rows:7,read:closed,placeholder:'[00:00] 【开场】…\n[00:08:00] 【练习】…\n[00:30:00] 课程结束'})+
    (!closed?'<label class="field file-field"><span>从 TXT / Markdown 填入逐字稿</span><input type="file" name="transcript-file" accept=".md,.markdown,.txt"></label>':'')+
    '</div><div class="form-block"><h3>学员自述</h3>'+field('手动记录口头反馈','feedback',d.feedback,{rows:4,read:closed,placeholder:'可注明反馈来自谁、发生时点和原话。'})+'</div>',
    closed?'':edit('保存交付记录','save-delivery',true))) +
    card('课堂实录', (d.audio.length ? '<div class="file-list">'+d.audio.map(a=>'<div class="file-entry"><span>'+h(a.name)+'</span>'+
      link('打开录音',dataPath('file',{file:a.file,view:'1'}),'quiet-link')+link('下载',dataPath('file',{file:a.file}),'quiet-link')+'</div>').join('')+'</div>' : '<p class="muted">尚未归档录音文件。</p>')+
    (closed?'':form('audio-upload','<label class="field file-field"><span>选择安克录音豆导出的文件</span><input name="audio" type="file" accept="audio/*,video/mp4,.m4a,.wav,.amr,.mov"></label>',
      edit('归档录音','audio'))),'支持录音文件和部分带音频的容器，单件最多 450 MB。') +
    card('各环节实际用时',(d.timingNote?notice(d.timingNote):'')+(d.timings.length?timingTable(d.timings):'')+(!closed?
      '<div class="actions">'+edit('保存并从逐字稿提取用时','timing')+edit('准备引擎核对任务包','generate-timing')+'</div>':''),
      '匹配已保存的环节名和时间戳，给出大概区间及出处。')+
    (d.date&&d.differences?'<div class="actions">'+actionLink('进入复盘',route(c.id,'review',isOld()?r.number:''),'button primary')+'</div>':'');
}
const reviewNames = { keep:'保留',adjust:'调整',verify:'待核实' };
function reviewRead(p) {
  return Object.entries(reviewNames).map(([k,name])=>'<div class="reading-group"><h3>'+h(name)+'</h3>'+(p[k]?.length?list(p[k]):'<p class="muted">无记录</p>')+'</div>').join('')+
    (p.changes?.length?'<div class="reading-group"><h3>改动及同步物料</h3>'+list(p.changes.map(x=>x.evidence+' → '+x.change+' → '+x.materials))+'</div>':'');
}
function changeRow(x,locked = false) {
  return '<div class="repeat-row change-row">'+field('证据','evidence',x.evidence,{rows:2,read:locked})+
    field('具体改动','change',x.change,{rows:2,read:locked})+field('要同步的物料','materials',x.materials,{rows:2,read:locked})+
    (locked?'':btn('移除','remove-row','','ghost'))+'</div>';
}
function reviewPanel(c,r) {
  if (!r.delivery.date||!r.delivery.differences) return card('复盘与下一轮',notice('记录交付日期和计划与现场的差异后，可以复盘。','amber')+
    link('回到交付留样',route(c.id,'delivery'),'button secondary'));
  const p=r.review||{}, old=isOld(), closed=old||r.reviewConfirmed;
  return (!closed?card('复盘草稿',promptBox('review-note','补充复盘关注点','例如：为什么讨论延长，哪一页课件和哪张活动卡需要同步？','generate-review'),
    '自动带上计划、现场差异、口头反馈、逐字稿、实录归档信息和估时报表。'):'')+
    card('下一轮决定',closed?reviewRead(p):form('review-edit','<div class="fields">'+Object.entries(reviewNames).map(([key,label])=>
      field(label,key,lines(p[key]),{rows:3,placeholder:'每条一行'})).join('')+'</div><div class="form-block"><h3>改动及同步物料</h3><div id="changes" class="repeat-list">'+
      (p.changes||[]).map(x=>changeRow(x)).join('')+'</div>'+addButton('记录一项改动','add-change')+'</div>',edit('保存复盘草稿','save-review',true)),
    '能继续用的做法写进保留项。每项调整要能从现场证据追到需要更新的物料。')+
    (!old?'<div class="actions">'+(r.reviewConfirmed?edit('撤回复盘确认','reopen-review')+edit('开启下一轮','next-round',true):
      (r.review?edit('确认复盘结论','confirm-review',true):''))+'</div>':'')+
    '<div class="actions">'+actionLink('沉淀体验、案例或金句','#/assets','button secondary')+'</div>';
}
function scenarioPanel(c,r) {
  if (c.mode!=='scenario') return card('剧本与线索',notice('请从新建课程选择「剧本杀类课程」。'));
  const closed=locked(r,'scenario');
  return card('剧本杀材料',state.home.scripts.map(type => {
    const assets=r.scenario.filter(x=>x.type===type);
    return details(type+' · '+assets.length, assets.length ? assets.map(a=>details(a.title,
      '<p class="reading">'+h(a.body)+'</p>'+(a.change?'<p class="muted">'+h(a.change)+'</p>':'')+
      (!closed?btn('编辑此项','edit-scenario','data-id="'+h(a.id)+'"'):'') )).join(''):'<p class="muted">暂无材料。</p>');
  }).join(''),'材料和迭代备注会带入设计讨论及下一轮。')+
    (!closed?card('新增或编辑一项材料',form('scenario-edit',select('材料类别','type',Object.fromEntries(state.home.scripts.map(x=>[x,x])))+
      '<input type="hidden" name="id">'+field('标题','title','',{required:true})+field('内容','body','',{rows:6,required:true})+
      field('迭代说明','change','',{rows:3,placeholder:'填写本次修改的原因或受影响的其他材料。'}),
      edit('保存材料','scenario',true))):'');
}
function materialPanel(r) {
  const lookup=state.lookup, refs=r.references;
  const selected=refs.map(ref => {
    const source='<small class="source-path">'+h(ref.source)+'</small>';
    const inner=ref.kind==='image' ? '<img class="material-image" src="'+h(dataPath('material',{id:ref.id}))+'" alt="'+h(ref.note||pathName(ref.source))+'">' :
      '<pre class="raw">'+h(ref.excerpt)+'</pre>';
    return details(pathName(ref.source)+' · '+(ref.copy?'已拷入专区':'已引用'),source+(ref.note?'<p>'+h(ref.note)+'</p>':'')+inner);
  }).join('');
  const result = lookup.items.map(x=>'<button type="button" class="result-item" data-action="vault-preview" data-path="'+h(x.rel)+'"><span>'+
    h(pathName(x.rel))+'</span><small>'+h(x.rel)+'</small></button>').join('');
  const selectedPreview = lookup.preview ? refPreview(lookup.preview) : '';
  return card('本轮已选材料', selected || empty('<p>点选知识库中的笔记片段或图片后，会在这里显示。</p>','assets','compact'))+
    (!locked(r,'materials')?card('从知识库点选',form('vault-search','<div class="search-grid">'+field('按文件名或目录搜索','term',lookup.term,{placeholder:'例如：课程研发、课堂照片'})+
      select('类型','kind',{'':'文本与图片',text:'文本',image:'图片'},lookup.kind)+edit('搜索','vault-search',true)+'</div>')+
      (lookup.term?'<div class="search-results">'+(result||'<p class="muted">没有匹配的文件。</p>')+'</div>':'')+
      (lookup.more?'<div class="actions">'+edit('下一页结果','vault-more')+'</div>':'')+selectedPreview,
      '预览后再点选要带入的内容。文本可在预览框里划选，图片可从搜索结果或笔记内嵌图选择。'):'')+
    card('本轮调用的素材',assetsContent(r,locked(r,'materials')), '选中的体验、案例和金句自动带入生成。');
}
function refPreview(ref) {
  const title=pathName(ref.rel), isImage=ref.kind==='image';
  const hint = ref.truncated ? notice('预览仅显示开头约 180 KB。可在 Obsidian 打开原笔记，另选较小的章节引用。','amber') : '';
  return '<div class="ref-preview"><h3>'+h(title)+'</h3><small class="source-path">'+h(ref.rel)+'</small>'+hint+
    form('reference-edit',(isImage?'<img class="material-image" src="/api/vault/image'+h(query({path:ref.rel}))+'" alt="'+h(title)+'">':
      field('请在框内划选要带入的片段','excerpt',ref.content,{rows:8,read:true}))+
      field('给这份材料的用途或关键词','note','',{placeholder:isImage?'例如：练习案例、流程示意；用于匹配到课件页。':'例如：需求约束、案例证据。'})+
      select('保存方式','method',{ref:'引用原文件',copy:'拷一份到专区'},'ref'),
      edit(isImage?'点选这张图片':'点选文字片段','reference',true))+
    (ref.images?.length?'<div class="form-block"><h3>笔记中的图片</h3><div class="image-results">'+ref.images.map(p=>
      '<button type="button" class="image-result" data-action="vault-preview" data-path="'+h(p)+'"><img loading="lazy" src="/api/vault/image'+h(query({path:p}))+
      '" alt=""><span>'+h(pathName(p))+'</span></button>').join('')+'</div></div>':'')+'</div>';
}
function assetsContent(r = null, closed = false) {
  const cats=state.home.assetNames;
  const xs=state.assets.filter(a=>a.type===state.assetType&&(!closed||r.pickedAssets.includes(a.id)));
  return '<div class="filter-tabs">'+Object.entries(cats).map(([key,title])=>
    btn(title,'asset-filter','data-type="'+key+'"',key===state.assetType?'active-filter':'ghost')).join('')+'</div>'+
    (xs.length?xs.map(a=>'<article class="asset-item"><div class="asset-head"><strong>'+h(a.title)+'</strong>'+
      (r&&!closed?btn(r.pickedAssets.includes(a.id)?'取消调用':'加入本轮','pick-asset','data-id="'+h(a.id)+'"','secondary'):'')+
      '</div><p class="reading">'+h(a.body)+'</p>'+(a.effect?'<p class="muted">适用情境或效果 · '+h(a.effect)+'</p>':'')+
      '<small class="source-path">来源 · '+h(a.source)+(a.linked?' · '+h(a.linked):'')+'</small></article>').join(''):
      empty('<p>这个分类还没有可显示的素材。</p>','assets','compact'));
}
function assetsPage() {
  const forCourse=state.c ? '当前打开 · '+state.c.title : '';
  return pageHead('素材库','保留可反复使用的课堂体验、案例和金句。')+
    '<div class="course-layout"><div>'+card('已有素材',assetsContent())+'</div><div>'+card('沉淀一条素材',form('asset-create',
      select('类别','type',state.home.assetNames,state.assetType)+field('标题','title','',{required:true})+
      field('内容','body','',{rows:5,required:true})+field('适用情境或效果','effect','',{rows:2})+
      field('来源','source','',{required:true,placeholder:'个人积累、学员发言、课堂案例或 AI 建议待核实'})+
      (forCourse?'<label class="checkbox"><input type="checkbox" name="link-course" checked><span>'+h(forCourse)+'</span></label>':''),
      edit('保存到素材库','asset-create',true)))+'</div></div>';
}
function qualityRow(item,locked=false) {
  return '<div class="quality-rule"><div class="row-fields">'+field('维度','name',item.name,{read:locked})+
    (!locked?btn('移除','remove-row','','ghost'):'')+'</div>'+field('具体条文（可留空）','rule',item.rule,{rows:2})+'</div>';
}
function settingsPage() {
  const cfg=state.settings,p=cfg.prompts[state.prompt], active=p.versions.find(v=>v.version===p.active), q=cfg.quality;
  return pageHead('提示词与自检','每次生成保留所用的提示词版本。自检标准按版本保存。')+
    '<div class="course-layout"><div>'+card('生成提示词',form('prompt-edit',select('步骤','prompt-key',Object.fromEntries(Object.entries(cfg.prompts).filter(([k])=>k!=='deck').map(([k,v])=>[k,v.name])),state.prompt)+
      field('当前内容 · V'+active.version,'content',active.content,{rows:7}),edit('保存为新版本并启用','prompt-save',true))+
      '<div class="form-block"><h3>版本记录</h3>'+p.versions.slice().reverse().map(v=>details('V'+v.version+
        (v.version===p.active?' · 使用中':v.created?' · '+date(v.created):''),'<p class="reading">'+h(v.content)+'</p>'+
        (v.version!==p.active?btn('启用这一版','prompt-activate','data-version="'+v.version+'"'):''))).join('')+'</div>')+
    card('内部自检框架 · V'+q.version,form('quality-edit','<div id="quality-rules">'+q.items.map((x,i)=>qualityRow(x,i<6)).join('')+
      '</div>'+addButton('添加维度','quality-add'),edit('保存为新版本','quality-save',true))+
      (q.history.length?details('历史检查表',q.history.slice().reverse().map(x=>details('V'+x.version,list(x.items.map(i=>i.name+(i.rule?' · '+i.rule:''))))).join('')):''),
      '工作台提供六个基础维度。可以把用户确认过的具体条文补在对应维度。')+'</div><aside>'+
    card('底层方法参考',state.home.reading.map(([t,b])=>details(t,'<p>'+h(b)+'</p>')).join(''),'按课程情境选用。')+
    card('课件制作', '<p>课件与封面任务使用 配置的课件制作指南。生成提示词面板可维护其余环节各版本。</p>')+'</aside></div>';
}
function coursePanel(c,r) {
  return stepPanel(c,r)+taskPanel(c,r);
}
function stepPanel(c,r) {
  if (state.step==='cover') return coverPanel(c,r);
  if (state.step==='materials') return materialPanel(r);
  if (state.step==='scenario') return scenarioPanel(c,r);
  if (state.step==='delivery') return deliveryPanel(c,r);
  if (state.step==='review') return reviewPanel(c,r);
  if (state.step==='deck') return deckPanel(c,r);
  if (isQuick()) return quickPanel(c,r);
  if (state.step==='design') return designPanel(c,r);
  if (state.step==='outline') return outlinePanel(c,r);
  return intakePanel(c,r);
}

function render(focus = false) {
  const pages = { home:homePage, new:newPage, course:coursePage, assets:assetsPage, settings:settingsPage, history:historyPage,
    courses:()=>pageHead('课程档案','',actionLink('新建课程','#/new','button primary','plus'))+courseList(state.home.courses) };
  $('#app').innerHTML = shell(pages[state.tab]());
  $('#app').setAttribute('aria-busy',String(state.busy));
  observeCourseCards();
  const rail = $('.step-rail'), activeStep = $('.step-rail .active');
  if (activeStep && rail.scrollWidth > rail.clientWidth) {
    rail.scrollLeft = activeStep.getBoundingClientRect().left - rail.getBoundingClientRect().left -
      (rail.clientWidth - activeStep.offsetWidth) / 2;
  }
  if (focus) $('#workspace').focus({preventScroll:true});
}
const formRows = (name, fields) => $$(name).map(block=>Object.fromEntries(fields.map(k=>[k,$('[name="'+k+'"]',block)?.value||''])));
const planData = () => {
  const p=values('plan-edit');
  return { ...p, minutes:Number(p.minutes), criteria:split(p.criteria), pending:split(p.pending),
    stages:formRows('.stage-row',['stage-title','stage-minutes','stage-content']).map(row=>({
      title:row['stage-title'],minutes:Number(row['stage-minutes']),content:row['stage-content'],
    })) };
};
const designData = () => Object.fromEntries(Object.entries(values('design-edit')).map(([k,v])=>[k,split(v)]));
const addRow = (selector, raw) => {
  $(selector).insertAdjacentHTML('beforeend',raw);
  $(selector).lastElementChild.querySelector('input,textarea,select')?.focus();
};
async function courseAction(action,value={},paint=true) {
  const cid=state.c.id;
  const { course, record, createdTask }=await api(base(cid)+'/'+action,{rev:state.c.rev,...value});
  state.c=course;
  if (action==='next-round') {
    state.round=course.rounds.at(-1).number; state.step=course.status.step;
    history.replaceState(null,'',route(cid));
  }
  if (paint) render();
  if (createdTask && paint) requestAnimationFrame(() => $('#result-'+createdTask)?.closest('section.card')?.scrollIntoView({block:'nearest'}));
  return record;
}
async function uploadArtifact(file,task='',paint=true) {
  state.c=await api(base(state.c.id)+'/artifact'+query({filename:file.name,rev:state.c.rev,task}),file,true);
  if (paint) render();
}
function updateProductionPanels() {
  const r=currentRound();
  $('.engine-current')?.closest('.card').replaceWith(htmlNode(enginePanel(state.c)));
  const target=$('.task-panel');
  if (target) target.replaceWith(htmlNode(taskPanel(state.c,r)));
}
function htmlNode(content) {
  const template=document.createElement('template');
  template.innerHTML=content;
  return template.content;
}
async function searchVault(more) {
  const previous=state.lookup;
  const v=values('vault-search');
  const next={term:v.term.trim(),kind:v.kind,offset:more?previous.offset+60:0,preview:null};
  const r=await api('/api/vault/search'+query({q:next.term,kind:next.kind,offset:next.offset}));
  state.lookup={...next,...r};
  render();
}
async function action(event, action, button) {
  const d=button.dataset;
  switch(action) {
    case 'create': {
      const v=values('new-course'), file=v.imported;
      const imported=file?.size?{name:file.name,content:await file.text()}:undefined;
      if (file?.size > 350000) throw new Error('导入文本过长，请先截取要使用的章节。');
      state.c=await api('/api/courses',{title:v.title||file?.name?.replace(/\.[^.]+$/u,'')||'',mode:v.mode,courseType:v.courseType,tags:tags(v.tags),engine:v.engine==='auto'?undefined:v.engine,seed:v.seed,imported});
      state.round=state.c.rounds.at(-1).number; state.step=state.c.status.step; state.tab='course'; state.theme='studio';
      state.lookup={term:'',kind:'',offset:0,items:[],more:false,preview:null};
      history.replaceState(null,'',route(state.c.id)); render(true); break;
    }
    case 'generate-intake': await courseAction(action,{message:read('intake-note')}); break;
    case 'save-intake':
    case 'confirm-intake': {
      const v=values('intake-edit');
      await courseAction(action,{value:{...v,pending:split(v.pending),questions:split(v.questions)}}); break;
    }
    case 'reopen-intake': await courseAction('save-intake'); break;
    case 'design-turn': await courseAction(action,{message:read('design-note')}); break;
    case 'adopt': {
      const proposed=currentRound().design.turns[Number(d.turn)]?.proposed?.decided||[];
      const el=$('[name="decided"]');
      el.value=lines([...new Set([...split(el.value),...proposed])]);
      el.focus();
      return;
    }
    case 'save-design': await courseAction(action,{value:designData()}); break;
    case 'generate-outline': await courseAction(action,{message:read('outline-note')}); break;
    case 'save-outline':
    case 'save-quick': await courseAction(action,{value:planData()}); break;
    case 'confirm-outline':
    case 'reopen-outline':
    case 'confirm-quick':
    case 'reopen-quick':
    case 'confirm-review':
    case 'reopen-review':
    case 'next-round': await courseAction(action); break;
    case 'quick-turn': await courseAction(action,{message:read('quick-note')}); break;
    case 'set-engine': {
      const v=values('engine-edit');
      const { suggested }=await api('/api/suggest-engine'+query({type:v.courseType,tags:v.tags}));
      await courseAction(action,{...v,tags:tags(v.tags),engine:v.engine==='auto'?suggested:v.engine},false);
      state.home.quota=(await api('/api/quota')).notice;
      updateProductionPanels();
      break;
    }
    case 'save-cover':
    case 'confirm-cover': await courseAction(action,{value:values('cover-edit')}); break;
    case 'reopen-cover': await courseAction(action); break;
    case 'pick-cover': await courseAction(action,{file:d.file}); break;
    case 'generate-cover':
    case 'upload-cover': {
      const v=values('cover-edit');
      const x=values('cover-upload');
      if (action==='upload-cover'&&!x.artifact?.size) throw new Error('请先选择封面稿图片。');
      if (v.promise!==currentRound().cover?.promise || v.metaphor!==currentRound().cover?.metaphor) {
        await courseAction('save-cover',{value:v},false);
      }
      if (action==='generate-cover') await courseAction(action,{skillMode:x.skillMode});
      else await uploadArtifact(x.artifact);
      break;
    }
    case 'generate-deck': await courseAction(action,{...values('deck-note'),theme:state.theme}); break;
    case 'verify-deck-cover': await courseAction(action,{theme:state.theme}); break;
    case 'check':
    case 'generate-check': await courseAction(action,{target:d.target,theme:d.theme}); break;
    case 'reload-tasks':
      state.c=await api(base(state.c.id));
      state.home.quota=(await api('/api/quota')).notice;
      updateProductionPanels();
      return;
    case 'dispatch-task':
      await courseAction(action,{task:d.task},false);
      updateProductionPanels();
      flash('任务已提交给本机引擎。','success'); return;
    case 'collect-task': await courseAction(action,{task:d.task}); break;
    case 'import-task': {
      const files=[...button.closest('form').querySelector('input').files];
      if (!files.length) throw new Error('请先选择要导入的文件。');
      if (new Set(files.map(f=>f.name.toLowerCase().split('.').at(-1))).size!==files.length) throw new Error('同种格式请只选一份。');
      for (const file of files) await uploadArtifact(file,d.task,false);
      updateProductionPanels();
      flash('已导入回收目录。确认文件后可收回到本轮。','success'); return;
    }
    case 'copy-path': await navigator.clipboard.writeText(d.path); flash('任务目录已复制。','success'); return;
    case 'recheck': {
      const v=Object.fromEntries(new FormData(button.closest('form')));
      await courseAction(action,{target:d.target,theme:d.theme,name:d.name,reason:v.reason,pass:v.pass==='yes'}); break;
    }
    case 'export': {
      await courseAction(action,{target:d.target,theme:d.theme,round:state.round,pptx:d.basic!=='1'});
      flash('导出已写入本轮对外物料。','success'); return;
    }
    case 'save-delivery': await courseAction(action,{value:values('delivery-edit')}); break;
    case 'audio': {
      const file=values('audio-upload').audio;
      if (!file?.size) throw new Error('请先选择录音文件。');
      state.c=await api(base(state.c.id)+'/audio'+query({filename:file.name,rev:state.c.rev}),file,true);
      render(); break;
    }
    case 'timing':
    case 'generate-timing': {
      const v=values('delivery-edit');
      const d=currentRound().delivery;
      if (['date','differences','observations','feedback','transcript'].some(k=>v[k]!==d[k])) await courseAction('save-delivery',{value:v},false);
      await courseAction(action); break;
    }
    case 'generate-review': await courseAction(action,{message:read('review-note')}); break;
    case 'save-review': {
      const v=Object.fromEntries(Object.entries(values('review-edit')).map(([k,l])=>[k,split(l)]));
      await courseAction(action,{value:{...v,changes:formRows('.change-row',['evidence','change','materials'])}}); break;
    }
    case 'vault-search': await searchVault(false); return;
    case 'vault-more': await searchVault(true); return;
    case 'vault-preview':
      state.lookup.preview=await api('/api/vault/preview'+query({path:d.path})); render(); $('.ref-preview')?.scrollIntoView({block:'nearest'}); return;
    case 'reference': {
      const v=values('reference-edit'), ref=state.lookup.preview;
      const input=$('#reference-edit [name="excerpt"]');
      const excerpt=input?.value.slice(input.selectionStart,input.selectionEnd).trim();
      if (ref.kind==='text'&&!excerpt) throw new Error('请先在预览框用鼠标或键盘划选文字。');
      state.lookup.preview=null;
      try { await courseAction('reference',{source:ref.rel,excerpt,note:v.note,copy:v.method==='copy'}); }
      catch(error) { state.lookup.preview=ref; throw error; }
      break;
    }
    case 'pick-asset': await courseAction(action,{asset:d.id,enabled:!currentRound().pickedAssets.includes(d.id)}); break;
    case 'asset-filter': state.assetType=d.type; render(); return;
    case 'asset-create': {
      const v=values('asset-create');
      const {all}=await api('/api/assets',{...v,course:v['link-course']?state.c.id:''});
      state.assets=all; state.assetType=v.type; render(); break;
    }
    case 'scenario': await courseAction(action,{value:values('scenario-edit')}); break;
    case 'edit-scenario': {
      const x=currentRound().scenario.find(x=>x.id===d.id);
      for(const k of ['id','title','type','body','change']) $('#scenario-edit [name="'+k+'"]').value=x[k];
      $('#scenario-edit [name="title"]').focus(); return;
    }
    case 'prompt-save': {
      const current=state.settings.prompts[state.prompt];
      state.settings=await api('/api/config',{key:state.prompt,active:current.active,content:values('prompt-edit').content}); render(); break;
    }
    case 'prompt-activate':
      state.settings=await api('/api/config',{key:state.prompt,action:'activate',version:Number(d.version)}); render(); break;
    case 'quality-save':
      state.settings=await api('/api/config',{kind:'quality',version:state.settings.quality.version,items:formRows('.quality-rule',['name','rule'])}); render(); break;
    default: return;
  }
  flash('已保存。','success');
}

const fastActions = {
  'add-stage':()=>addRow('#stages',stageRow({})),
  'add-change':()=>addRow('#changes',changeRow({})),
  'remove-row':button=>button.closest('.repeat-row,.quality-rule')?.remove(),
  'quality-add':()=>addRow('#quality-rules',qualityRow({})),
};
async function clickAction(event,button) {
  const name=button.dataset.action;
  if (Object.hasOwn(fastActions,name)) { fastActions[name](button); return; }
  updateBusy(true,button);
  try { await action(event,name,button); } catch(error) { showError(error); }
  finally { updateBusy(false); }
}
document.addEventListener('click', event=>{
  if (event.target.closest('.skip')) { event.preventDefault(); $('#workspace')?.focus(); return; }
  const button=event.target.closest('button[data-action]');
  const anchor=event.target.closest('a[href^="#/"]');
  if (state.busy&&(button||anchor)) { event.preventDefault(); return; }
  if (button) { event.preventDefault(); clickAction(event,button); }
});
document.addEventListener('submit', event => {
  event.preventDefault();
  const id=event.target.id;
  if (state.busy) return;
  const acts={'new-course':'create','vault-search':'vault-search','prompt-edit':'prompt-save'};
  if(acts[id])clickAction(event,$('[data-action="'+acts[id]+'"]',event.target));
});
document.addEventListener('change',async event=>{
  const name=event.target.name;
  if (state.busy) return;
  if (['courseType','tags'].includes(name)) await updateSuggestion(event.target.form).catch(showError);
  if (name==='deck-theme') { state.theme=event.target.value; render(); $('[name="deck-theme"]')?.focus(); }
  if (name==='round-select') go(route(state.c.id,state.step,Number(event.target.value)));
  if (name==='prompt-key') { state.prompt=event.target.value; render(); $('[name="prompt-key"]')?.focus(); }
  if (name==='transcript-file') {
    const file=event.target.files?.[0];
    if (file) {
      const txt=await file.text();
      if (txt.length>240000) { flash('逐字稿超过 24 万字符，请先选取本轮涉及的部分。'); return; }
      $('#delivery-edit [name="transcript"]').value=txt;
    }
  }
});
window.addEventListener('hashchange',navigate);
(async ()=>{
  try { state.home=await api('/api/home'); await navigate(); }
  catch(error) {
    const app = $('#app');
    app.innerHTML = '<main class="boot"><span class="eyebrow">本机课程档案</span><h1>工作台暂未就绪</h1>' +
      '<div role="alert">' + notice(error.message, 'error') + '</div></main>';
    app.setAttribute('aria-busy', 'false');
  }
})();
