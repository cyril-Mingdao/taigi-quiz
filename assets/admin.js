/*! 本土語線上測驗 — © 2026 詹宗龍（臺中明道中學）保留一切權利。 */
/* 本土語線上測驗：整合教師管理頁（朗讀測驗＋生份字＋選詞塌空＋咱來鬥句＋形音義＋心智圖配對）
   臺中明道中學 詹宗龍 製作
   教師名單由收件程式（CONFIG.TEACHERS）判定。總管理者（CONFIG.SUPER_ADMINS）看得到所有班級，
   並可用「👥 教師班級權限」勾選其他教師能看哪些班；其他教師只看得到被勾選的班級＋自己的紀錄。朗讀測驗的錄音一律經收件程式轉送。
   CATALOG（assets/catalog.js）列出所有課次：{id, cat, book, title, refBase?, sentences?} */

const CATS = [
  { id: 'READ', icon: '🎤', name: '朗讀測驗' },
  { id: 'SIANN', icon: '📖', name: '咱來餾生份字' },
  { id: 'SUANSU', icon: '✏️', name: '選詞塌空' },
  { id: 'TAUKU', icon: '🧩', name: '咱來鬥句' },
  { id: 'HINGIM', icon: '🔤', name: '形音義' },
  { id: 'SIMTI', icon: '🧠', name: '心智圖配對' }
];
/* 版本排序與色塊（2026-11-17）：出版社 真平→康軒→全華→育達，同社依冊號；色塊＝各站分頁圖示（skill common.ICON） */
const PUB_ORDER = ['真平', '康軒', '全華', '育達'];
const PUB_CHAR = { 真平: '真', 康軒: '康', 全華: '華', 育達: '育' };
const BOOK_BADGE = {
  真平第1冊: ['#D32F2F', '#FFFFFF'], 真平第2冊: ['#283593', '#FFFFFF'], 真平第3冊: ['#827717', '#FFFFFF'], 真平第4冊: ['#E91E63', '#FFFFFF'],
  康軒第1冊: ['#AD1457', '#FFFFFF'], 康軒第2冊: ['#1565C0', '#FFFFFF'],
  康軒第3冊: ['#5D4037', '#FFFFFF'], 康軒第4冊: ['#6A1B9A', '#FFFFFF'], 全華第1冊: ['#00838F', '#FFFFFF'],
  全華第2冊: ['#EF6C00', '#FFFFFF'], 全華第3冊: ['#2E7D32', '#FFFFFF'], 全華第4冊: ['#455A64', '#FFFFFF'], 育達全1冊: ['#FFD400', '#111111'], 育達創世紀全1冊: ['#111111', '#FFD400'],
  育達長鴻第1冊: ['#FB8C00', '#111111'], 育達長鴻第2冊: ['#4E342E', '#FFD400'], 育達長鴻第3冊: ['#00695C', '#FFD400'], 育達長鴻第4冊: ['#C62828', '#FFD400']
};
const bookNum = b => { const m = String(b).match(/(\d+)冊/); return m ? +m[1] : 0; };
const bookSortKey = b => { const p = PUB_ORDER.indexOf(String(b).slice(0, 2)); return (p < 0 ? 99 : p) * 100 + bookNum(b); };
const bookBadge = b => {
  const [bg, fg] = BOOK_BADGE[b] || ['#111111', '#FFFFFF'];
  return `<span class="bdg" style="background:${bg};color:${fg}">${PUB_CHAR[String(b).slice(0, 2)] || '・'}</span>`;
};
const READ_SITE = 'https://cyril-mingdao.github.io/Voice-test/';

const admin = { attempts: [], selected: new Set(), audioCache: {}, cat: 'READ', book: '', dept: '', ipExclude: [] };
const CLASS_ORDER = DEPARTMENTS.flatMap(d => d.blocks.flat().flatMap(g => g.classes));
const TEACHER_DEPT = '教師';
const OTHER_DEPT = '其他';
// 校外合作學校：班級欄＝校名（收件程式 CONFIG.EXTERNAL），管理頁當成一個「部別」
const EXTERNAL_SCHOOLS = ['金門大學'];
const OTHER_BOOK = '其他';
const MOBILE = window.matchMedia('(max-width: 640px)');
const adminPlayer = new Audio();
const VERDICT_CLASS = { '通過': 'pass', '需重測': 'retest', '判定作弊': 'cheat' };
const catalogById = {};
CATALOG.forEach(c => { catalogById[c.id] = c; });

const isRead = () => admin.cat === 'READ';
const catOf = id => (catalogById[id] ? catalogById[id].cat : (String(id).split('-')[0] in KIND_SET ? String(id).split('-')[0] : 'READ'));
const KIND_SET = { SIANN: 1, SUANSU: 1, TAUKU: 1, HINGIM: 1, SIMTI: 1 };
const lessonShort = id => (catalogById[id] ? catalogById[id].title : id);
const bookOf = id => (catalogById[id] ? catalogById[id].book : OTHER_BOOK);
const lessonLabel = id => (catalogById[id] ? `${catalogById[id].book} ${catalogById[id].title}` : id);
const catName = id => (CATS.find(c => c.id === id) || { name: id }).name;

/* 朗讀與題型測驗的紀錄都在同一個收件程式；題型測驗的作答ID 開頭是 Q- */
const isQuizId = id => String(id || '').indexOf('Q-') === 0;
const apiFor = (id, body) => api(body);

function catAttempts() {
  return admin.attempts.filter(a => (a.cat || 'READ') === admin.cat);
}

/* ---------- 篩選列 ---------- */

function renderCatChips() {
  const counts = {};
  admin.attempts.forEach(a => { counts[a.cat || 'READ'] = (counts[a.cat || 'READ'] || 0) + 1; });
  document.getElementById('ad-cats').innerHTML = CATS.map(c =>
    `<button type="button" class="chip cat${admin.cat === c.id ? ' on' : ''}" data-cat="${c.id}">${c.icon} ${escapeHtml(c.name)}` +
    `<span class="cnt">${counts[c.id] || 0}</span></button>`).join('');
}

function adminBooks() {
  const books = [...new Set(CATALOG.filter(c => c.cat === admin.cat).map(c => c.book))]
    .sort((x, y) => bookSortKey(x) - bookSortKey(y));
  if (catAttempts().some(a => bookOf(a.lesson) === OTHER_BOOK)) books.push(OTHER_BOOK);
  return books;
}

/* 版本鈕：「全部版本」＋每家出版社一組（社名＋各冊鈕，依冊號由小到大） */
function renderBookChips() {
  const chip = (v, html) =>
    `<button type="button" class="chip${admin.book === v ? ' on' : ''}" data-book="${escapeHtml(v)}">${html}</button>`;
  const books = adminBooks();
  const groups = [];
  PUB_ORDER.forEach(pub => {
    const bs = books.filter(b => String(b).slice(0, 2) === pub);
    if (bs.length) groups.push(`<span class="pub-group"><span class="pub-lbl">${pub}</span>` +
      bs.map(b => chip(b, `${bookBadge(b)}${escapeHtml(String(b).slice(2))}`)).join('') + '</span>');
  });
  const rest = books.filter(b => PUB_ORDER.indexOf(String(b).slice(0, 2)) < 0);
  document.getElementById('ad-books').innerHTML = chip('', '全部版本') + groups.join('') + rest.map(b => chip(b, escapeHtml(b))).join('');
}

function fillLessonSelect() {
  const sel = document.getElementById('ad-lesson');
  const cur = sel.value;
  const order = id => { const i = CATALOG.findIndex(c => c.id === id); return i < 0 ? 999999 : bookSortKey(bookOf(id)) * 1000 + i; };
  const lessons = [...new Set([...CATALOG.filter(c => c.cat === admin.cat).map(c => c.id), ...catAttempts().map(a => a.lesson)])]
    .filter(id => !admin.book || bookOf(id) === admin.book)
    .sort((x, y) => order(x) - order(y));
  sel.innerHTML = `<option value="">${admin.book ? escapeHtml(admin.book) + ' 全部課次' : '全部版本、全部課次'}</option>` +
    lessons.map(id => `<option value="${escapeHtml(id)}">${escapeHtml(admin.book ? lessonShort(id) : lessonLabel(id))}</option>`).join('');
  if (lessons.includes(cur)) sel.value = cur;
  return lessons;
}

function deptOfAttempt(a) {
  if (EXTERNAL_SCHOOLS.includes(a.cls)) return a.cls;
  return deptOfClass(a.cls) || (a.cls === TEACHER_DEPT ? TEACHER_DEPT : OTHER_DEPT);
}

function classRank(cls) {
  const i = CLASS_ORDER.indexOf(cls);
  if (i >= 0) return i;
  const e = EXTERNAL_SCHOOLS.indexOf(cls);
  return CLASS_ORDER.length + (e >= 0 ? 1 + e : cls === TEACHER_DEPT ? 1 + EXTERNAL_SCHOOLS.length : 0);
}

function lessonScope() {
  const lesson = document.getElementById('ad-lesson').value;
  return catAttempts().filter(a => lesson ? a.lesson === lesson : (!admin.book || bookOf(a.lesson) === admin.book));
}

function renderDeptChips() {
  const present = new Set(admin.attempts.map(deptOfAttempt));
  const mine = admin.myClasses;   // 一般教師：只列出有開放班級的部別
  const depts = mine   // 有班級權限設定（含校外教師）時只列開放的部別
      ? [...DEPARTMENTS.filter(d => d.blocks.flat().some(g => g.classes.some(c => mine.includes(c)))).map(d => d.name),
        ...EXTERNAL_SCHOOLS.filter(s => mine.includes(s) || present.has(s)), ...[TEACHER_DEPT, OTHER_DEPT].filter(d => present.has(d))]
      : admin.school
      ? [admin.school, ...[TEACHER_DEPT, OTHER_DEPT].filter(d => present.has(d))]   // 舊版收件程式：校外教師只看自己學校
      : [...DEPARTMENTS.map(d => d.name), ...[...EXTERNAL_SCHOOLS, TEACHER_DEPT, OTHER_DEPT].filter(d => present.has(d))];
  document.getElementById('ad-depts').innerHTML = [['', '全部部別'], ...depts.map(d => [d, d])].map(([v, label]) =>
    `<button type="button" class="chip${admin.dept === v ? ' on' : ''}" data-dept-filter="${escapeHtml(v)}">${escapeHtml(label)}</button>`).join('');
}

function fillClassSelect() {
  const sel = document.getElementById('ad-cls');
  const cur = sel.value;
  const counts = {};
  lessonScope().forEach(a => { counts[a.cls] = (counts[a.cls] || 0) + 1; });
  const dept = DEPARTMENTS.find(d => d.name === admin.dept);
  let classes = dept
    ? dept.blocks.flat().flatMap(g => g.classes).filter(c => !admin.myClasses || admin.myClasses.includes(c))
    : [...new Set(admin.attempts.filter(a => !admin.dept || deptOfAttempt(a) === admin.dept).map(a => a.cls).filter(Boolean))];
  classes = classes.sort((x, y) => classRank(x) - classRank(y) || String(x).localeCompare(String(y)));
  sel.innerHTML = `<option value="">${admin.dept ? escapeHtml(admin.dept) + ' 全部班級' : '全部班級'}</option>` +
    classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}（${counts[c] || 0} 筆）</option>`).join('');
  if (classes.includes(cur)) sel.value = cur;
}

function fillStatusSelect() {
  const sel = document.getElementById('ad-status');
  const cur = sel.value;
  const opts = [['', '全部紀錄']];
  if (isRead()) opts.push(['suspected', '可疑音檔'], ['unreviewed', '可疑音檔且未審查']);
  opts.push(['cheat', '判定作弊'], ['retest', '需重測']);
  if (!isRead()) opts.push(['low', '低於 60 分'], ['hidden', '有離開頁面']);
  opts.push(['dupip', '重複 IP'], ['adjusted', '有調整分數'], ['reviewed', '已審查（有審查人員）']);
  sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  if (opts.some(o => o[0] === cur)) sel.value = cur;
}

function refreshFilters() {
  renderCatChips();
  renderBookChips();
  fillLessonSelect();
  renderDeptChips();
  fillClassSelect();
  fillStatusSelect();
}

function adminFilter(opts) {
  const lesson = document.getElementById('ad-lesson').value;
  const cls = document.getElementById('ad-cls').value;
  const status = opts && opts.ignoreStatus ? '' : document.getElementById('ad-status').value;
  const q = opts && opts.ignoreStatus ? '' : document.getElementById('ad-search').value.trim().toLowerCase();
  const deptOk = a => cls ? a.cls === cls : (!admin.dept || deptOfAttempt(a) === admin.dept);
  return catAttempts().filter(a =>
    (lesson ? a.lesson === lesson : (!admin.book || bookOf(a.lesson) === admin.book)) &&
    deptOk(a) &&
    (!status ||
      (status === 'suspected' && a.suspected > 0) ||
      (status === 'unreviewed' && a.suspected > 0 && !a.verdict) ||
      (status === 'cheat' && a.verdict === '判定作弊') ||
      (status === 'retest' && a.verdict === '需重測') ||
      (status === 'low' && Number(a.total) < 60) ||
      (status === 'hidden' && Number(a.hidden) > 0) ||
      (status === 'dupip' && !!a.dupWith) ||
      (status === 'adjusted' && isAdjusted(a)) ||
      (status === 'reviewed' && !!a.reviewTime)) &&
    (!q || (a.name + ' ' + a.email).toLowerCase().includes(q)));
}

function byClassSeat(a, b) {
  return classRank(a.cls) - classRank(b.cls) ||
    String(a.cls).localeCompare(String(b.cls), 'zh-Hant', { numeric: true }) ||
    (Number(a.seat) || 0) - (Number(b.seat) || 0) || (b.ts || 0) - (a.ts || 0);
}

function adminSorter() {
  switch (document.getElementById('ad-sort').value) {
    case 'time-desc': return (a, b) => b.ts - a.ts;
    case 'time-asc': return (a, b) => a.ts - b.ts;
    case 'score-desc': return (a, b) => (Number(b.total) || 0) - (Number(a.total) || 0) || byClassSeat(a, b);
    default: return byClassSeat;
  }
}

function verdictHtml(v) {
  return v ? `<span class="verdict ${VERDICT_CLASS[v] || ''}">${escapeHtml(v)}</span>` : '<span class="hint">未審查</span>';
}

/* 分數：total＝目前有效分數；orig＝系統自動評分；adjusted＝老師調整後的分數（空白＝沒調整） */
const isAdjusted = a => a.adjusted !== '' && a.adjusted != null;
const origScore = a => (a.orig !== '' && a.orig != null ? a.orig : a.total);

/* 審查者：收件程式記下儲存審查的教師帳號姓名（舊紀錄只有信箱） */
function reviewerLabel(a) {
  if (a.reviewerName) return a.reviewerName;
  return a.reviewer ? String(a.reviewer).split('@')[0] : '';
}

function reviewLogHtml(log) {
  if (!log) return '';
  return `<details class="review-log"><summary>審查紀錄（${log.split('\n').length} 筆）</summary>` +
    `<div>${log.split('\n').map(escapeHtml).join('<br>')}</div></details>`;
}

/* ---------- 重複 IP ----------
   同 IP ＋ 同課次 ＋ 不同學生（Email 不同），且 IP 不在排除清單（校內出口 IP）→ 標示。
   IP 由學生網頁自報，僅供老師參考；舊紀錄沒有 IP 不參與判定。a.dupWith＝同 IP 的其他學生 */

function computeDupIp() {
  const groups = {};
  admin.attempts.forEach(a => {
    a.dupWith = null;
    if (!a.ip || admin.ipExclude.includes(a.ip)) return;
    const g = groups[a.lesson + '|' + a.ip] || (groups[a.lesson + '|' + a.ip] = {});
    g[a.email] = a.cls + (a.seat ? '-' + a.seat : '') + ' ' + a.name;
  });
  admin.attempts.forEach(a => {
    if (!a.ip || admin.ipExclude.includes(a.ip)) return;
    const g = groups[a.lesson + '|' + a.ip];
    if (Object.keys(g).length > 1) a.dupWith = Object.keys(g).filter(e => e !== a.email).map(e => g[e]);
  });
}

const dupTitle = a => '同課次同 IP 還有：' + a.dupWith.join('、');
const ipCell = a => !a.ip ? '' : a.dupWith
  ? `<span class="dup-badge" title="${escapeHtml(dupTitle(a))}">⚠️ ${escapeHtml(a.ip)}</span>` : escapeHtml(a.ip);

async function saveIpExclude() {
  const input = document.getElementById('ad-ip-exclude');
  try {
    const data = await api({ action: 'admin_ip_exclude_set', list: input.value });
    admin.ipExclude = data.ipExclude || [];
    input.value = admin.ipExclude.join(', ');
    computeDupIp();
    fillStatusSelect();
    renderAdminTable();
    toast('已儲存排除 IP 清單');
  } catch (err) { toast('儲存失敗：' + (err.message || err)); }
}

/* ---------- 列表 ---------- */

function renderAdminTable() {
  const list = adminFilter().sort(adminSorter());
  const visible = new Set(list.map(a => a.id));
  [...admin.selected].forEach(id => { if (!visible.has(id)) admin.selected.delete(id); });

  const read = isRead();
  const allChecked = list.length && admin.selected.size === list.length ? 'checked' : '';
  const chk = a => `<input type="checkbox" class="ad-chk" data-id="${escapeHtml(a.id)}" ${admin.selected.has(a.id) ? 'checked' : ''} aria-label="勾選">`;
  const rowCls = a => a.verdict === '判定作弊' ? 'cheat' : (read && a.suspected > 0) ? 'suspect' : a.dupWith ? 'dupip' : '';
  const reviewBtn = a => `<button class="qbtn small" data-review="${escapeHtml(a.id)}">${read ? '🎧 檢核' : '🔍 檢核'}</button>`;
  let html;
  if (MOBILE.matches) {
    html = (list.length ? `<label class="ad-all-line"><input type="checkbox" id="ad-all" ${allChecked}> 全選目前顯示的 ${list.length} 筆</label>` : '') +
      (list.map(a => `
        <div class="ad-card ${rowCls(a)}">
          ${chk(a)}
          <div>
            <div><b>${escapeHtml(a.cls)}${a.seat ? '-' + escapeHtml(a.seat) : ''} ${escapeHtml(a.name)}</b> <span class="hint">第 ${a.attempt} 次</span></div>
            <div class="hint">${escapeHtml(a.time)}｜${escapeHtml(lessonShort(a.lesson))}</div>
            <div>${read ? (a.suspected > 0 ? `<b>⚠️ 可疑音檔 ${a.suspected} 句</b>　` : '') : `答對 ${a.correct}/${a.count}　`}${verdictHtml(a.verdict)}</div>
            ${a.ip ? `<div class="hint">IP：${ipCell(a)}</div>` : ''}
            ${a.reviewTime ? `<div class="hint">審查：${escapeHtml(reviewerLabel(a))}　${escapeHtml(a.reviewTime)}</div>` : ''}
          </div>
          <div class="ad-card-side"><div class="ad-card-score">${a.total}</div>${isAdjusted(a) ? `<div class="hint">原始 ${origScore(a)}</div>` : ''}${reviewBtn(a)}</div>
        </div>`).join('') || '<div class="hint">沒有符合條件的紀錄</div>');
  } else {
    const head = read
      ? '<th>可疑<br>音檔</th><th>聽<br>範例</th><th>離開<br>頁面</th>'
      : '<th>答對</th><th>作答<br>秒數</th><th>離開<br>頁面</th>';
    const rows = list.map(a => `<tr class="${rowCls(a)}">
      <td>${chk(a)}</td>
      <td class="when">${escapeHtml(a.time)}</td><td>${escapeHtml(a.cls)}</td><td>${escapeHtml(a.seat)}</td>
      <td title="${escapeHtml(a.email)}">${escapeHtml(a.name)}</td><td class="lesson" title="${escapeHtml(lessonLabel(a.lesson))}">${escapeHtml(lessonShort(a.lesson))}</td>
      <td>${a.attempt}</td>
      <td>${isAdjusted(a) ? origScore(a) : `<b>${a.total}</b>`}</td>
      <td>${isAdjusted(a) ? `<b class="adjusted">${a.adjusted}</b>` : ''}</td>
      <td class="nowrap">${ipCell(a)}</td>
      ${read
        ? `<td>${a.suspected > 0 ? '⚠️ ' + a.suspected : ''}</td><td>${a.listens}</td><td>${a.hidden || ''}</td>`
        : `<td class="nowrap">${a.correct}/${a.count}</td><td>${a.seconds || ''}</td><td>${a.hidden || ''}</td>`}
      <td>${verdictHtml(a.verdict)}</td>
      <td>${escapeHtml(reviewerLabel(a))}</td>
      <td class="when">${escapeHtml(a.reviewTime || '')}</td>
      <td>${reviewBtn(a)}</td>
    </tr>`).join('');
    html = `<table class="admin-table">
      <tr><th><input type="checkbox" id="ad-all" ${allChecked}></th>
        <th>時間</th><th>班級</th><th>座號</th><th>姓名</th><th>課次</th><th>次</th><th>原始<br>分數</th><th>調整後<br>分數</th><th>IP</th>${head}<th>審查</th><th>審查<br>人員</th><th>審查<br>時間</th><th></th></tr>` +
      (rows || '<tr><td colspan="17">沒有符合條件的紀錄</td></tr>') + '</table>';
  }
  document.getElementById('ad-list').innerHTML = html;
  document.getElementById('ad-count').textContent =
    `${catName(admin.cat)}：顯示 ${list.length} 筆（此類別全部 ${catAttempts().length} 筆）` + (admin.selected.size ? `｜已勾選 ${admin.selected.size} 筆` : '');
  document.getElementById('ad-delete').disabled = !admin.selected.size;
}

async function loadAdmin() {
  document.getElementById('ad-count').textContent = '⏳ 讀取中…';
  try {
    const data = await api({ action: 'admin_list' });
    admin.attempts = data.attempts.map(a => Object.assign(a, { cat: a.cat || 'READ' }));
    admin.ipExclude = data.ipExclude || [];
    admin.school = data.school || '';   // 校外教師帳號（例如金門大學）：只回傳自己學校的紀錄
    document.getElementById('ad-ip-exclude').value = admin.ipExclude.join(', ');
    document.querySelectorAll('#ad-ip-exclude, #ad-ip-save, a[href="makeup.html"]').forEach(el => el.classList.toggle('hidden', !!admin.school));
    admin.isSuper = !!data.isSuper;
    admin.myClasses = Array.isArray(data.myClasses) ? data.myClasses : null;   // null＝不限（總管理者）或校外教師
    document.getElementById('ad-scope').classList.toggle('hidden', !admin.isSuper);
    const scopeHint = document.getElementById('ad-scope-hint');
    scopeHint.classList.toggle('hidden', !admin.myClasses);
    if (admin.myClasses) {
      scopeHint.innerHTML = admin.myClasses.length
        ? '👥 您可檢視的班級：' + admin.myClasses.slice().sort((x, y) => classRank(x) - classRank(y)).map(escapeHtml).join('、')
        : '<span class="warn">⚠️ 目前尚未開放任何班級給您檢視（只看得到自己的作答紀錄），請洽詹宗龍老師在管理頁勾選。</span>';
    }
    computeDupIp();
    admin.selected.clear();
    refreshFilters();
    if (admin.presetLesson && !admin.presetApplied) {
      admin.presetApplied = true;
      const sel = document.getElementById('ad-lesson');
      if ([...sel.options].some(o => o.value === admin.presetLesson)) sel.value = admin.presetLesson;
      fillClassSelect();
    }
    renderAdminTable();
  } catch (err) {
    document.getElementById('ad-count').textContent = '⚠️ 讀取失敗：' + (err.message || err);
  }
}

/* ---------- 檢核 ---------- */

function reviewFooter(a, d) {
  const radios = ['', '通過', '需重測', '判定作弊'].map(v =>
    `<label><input type="radio" name="rv-verdict" value="${v}" ${(a.verdict || '') === v ? 'checked' : ''}> ${v || '未審查'}</label>`).join('');
  // 朗讀測驗：系統評分含「模仿音調」，準確度有限，老師聽過錄音後可手動調整總分（空白＝用原始分數）
  const adjust = a.cat === 'READ' ? `
    <div class="score-adjust">
      <b>分數調整</b>　原始分數 <b>${origScore(a)}</b>　→　調整後分數
      <input type="number" id="rv-adjust" min="0" max="100" step="1" inputmode="numeric" value="${isAdjusted(a) ? escapeHtml(a.adjusted) : ''}" placeholder="不調整">
      <span class="hint">（0～100 整數；清空＝恢復原始分數）</span>
    </div>` : '';
  const who = a.reviewTime
    ? `<div class="hint">上次儲存審查：<b>${escapeHtml(reviewerLabel(a))}</b>${a.reviewer ? `（${escapeHtml(a.reviewer)}）` : ''}　${escapeHtml(a.reviewTime)}</div>` : '';
  const ipLine = a.ip
    ? `<div class="hint">作答 IP：<b>${escapeHtml(a.ip)}</b>${a.dupWith ? `　<span class="dup-badge">⚠️ 重複 IP：${escapeHtml(a.dupWith.join('、'))}</span>` : ''}</div>` : '';
  return `${adjust}${ipLine}
    <div><b>審查結果</b>（「判定作弊」的那次不計入最高分）</div>
    <div class="verdict-choices">${radios}</div>
    <textarea class="review-note" id="rv-note" rows="2" maxlength="500" placeholder="備註（選填）">${escapeHtml(a.note || '')}</textarea>
    ${who}${reviewLogHtml(d && d.log)}
    <div class="quiz-actions">
      <button class="qbtn" id="rv-save">💾 儲存審查</button>
      <button class="qbtn danger" id="rv-delete">🗑️ 刪除這筆</button>
      <button class="qbtn light" id="rv-close">關閉</button>
    </div>`;
}

function bindReviewFooter(a) {
  const body = document.getElementById('quiz-modal-body');
  document.getElementById('rv-close').addEventListener('click', () => { adminPlayer.pause(); closeModal(); });
  document.getElementById('rv-delete').addEventListener('click', () => { adminPlayer.pause(); confirmDelete([a.id]); });
  document.getElementById('rv-save').addEventListener('click', async () => {
    const btn = document.getElementById('rv-save');
    const verdict = (body.querySelector('input[name=rv-verdict]:checked') || {}).value || '';
    const note = document.getElementById('rv-note').value.trim();
    const body_ = { action: 'admin_review', attemptId: a.id, verdict: verdict, note: note };
    // 題型測驗：一併送出「允許」勾選的題目（依檢核結果重新計分）
    if (a.cat !== 'READ') body_.allow = [...body.querySelectorAll('.rv-allow:checked')].map(c => Number(c.dataset.k));
    // 朗讀測驗：手動調整分數（空白＝取消調整）
    const adj = document.getElementById('rv-adjust');
    if (adj) {
      const v = adj.value.trim();
      if (v !== '' && !(/^\d{1,3}$/.test(v) && Number(v) <= 100)) { toast('調整後分數請填 0～100 的整數，或清空'); return; }
      body_.adjust = v === '' ? '' : Number(v);
    }
    btn.disabled = true;
    try {
      const res = await apiFor(a.id, body_);
      a.verdict = verdict;
      a.note = note;
      const regraded = res.total != null && (res.total !== a.total || (res.correct != null && res.correct !== a.correct));
      if (res.total != null) { a.total = res.total; if (res.correct != null) a.correct = res.correct; }
      if (res.orig != null) a.orig = res.orig;
      if (res.adjusted !== undefined) a.adjusted = res.adjusted;
      if (res.reviewTime) { a.reviewer = res.reviewer; a.reviewerName = res.reviewerName; a.reviewTime = res.reviewTime; }
      adminPlayer.pause();
      closeModal();
      renderAdminTable();
      if (!res.reviewTime) {
        toast('⚠️ 審查結果已儲存，但收件程式尚未更新到記錄審查人員／調整分數的版本，請部署新版本。');
      } else if (a.cat === 'READ') {
        toast(regraded ? `已儲存審查結果，總分改為 ${a.total} 分（原始 ${origScore(a)}）` : '已儲存審查結果');
      } else {
        toast(regraded ? `已儲存審查結果，重新計分為 ${a.total} 分（答對 ${a.correct}/${a.count}）` : '已儲存審查結果');
      }
    } catch (err) {
      toast('儲存失敗：' + (err.message || err));
      btn.disabled = false;
    }
  });
}

async function openReview(id) {
  const a = admin.attempts.find(x => x.id === id);
  if (!a) return;
  openModal('<h3>讀取中…</h3>', true);
  let d;
  try {
    d = (await apiFor(id, { action: 'admin_attempt', attemptId: id })).attempt;
  } catch (err) {
    openModal(`<h3>讀取失敗</h3><div>${escapeHtml(String(err.message || err))}</div>
      <div class="quiz-actions"><button class="qbtn light" id="rv-x">關閉</button></div>`, true);
    document.getElementById('rv-x').addEventListener('click', closeModal);
    return;
  }
  if (a.cat === 'READ') openReadReview(a, d);
  else openQuizReview(a, d);
}

/* 題型測驗：逐題列出題目、學生作答、參考答案與得分。
   自動判定沒拿滿分的題目有「允許」勾選處（例如咱來鬥句的答案不只一種）：
   勾選後按「儲存審查」，收件程式把勾選的題目改以滿分計、重新計算總分；取消勾選即恢復原判定。 */
function openQuizReview(a, d) {
  const rows = (d.detail || []).map((r, i) => {
    const orig = r.orig != null ? Number(r.orig) : Number(r.pts);
    const wrong = orig < 4 - 1e-6;
    const full = Number(r.pts) >= 4 - 1e-6;
    const mark = r.allowed ? `✔ 允許（原 ${orig}）` : `${full ? '✔' : Number(r.pts) > 0 ? '△' : '✘'} ${r.pts}`;
    const allowBox = wrong ? `<label class="rv-allow-label"><input type="checkbox" class="rv-allow" data-k="${i}" ${r.allowed ? 'checked' : ''}> 允許</label>` : '';
    return MOBILE.matches
      ? `<div class="rv-item ${full ? '' : 'suspect'}"><div class="rv-head"><span><b>#${i + 1}</b> ${escapeHtml(r.q)}</span><b>${mark}</b></div>
          <div>作答：${escapeHtml(r.a || '（未作答）')}</div><div>正解：<b>${escapeHtml(r.c)}</b></div>${allowBox ? `<div>${allowBox}</div>` : ''}</div>`
      : `<tr class="${full ? '' : 'suspect'}"><td>${i + 1}</td><td>${escapeHtml(r.q)}</td><td>${escapeHtml(r.a || '（未作答）')}</td>
          <td><b>${escapeHtml(r.c)}</b></td><td>${mark}${r.steps ? ` <span class="hint">(${r.steps})</span>` : ''}</td><td>${allowBox}</td></tr>`;
  }).join('');
  const hasWrong = (d.detail || []).some(r => (r.orig != null ? Number(r.orig) : Number(r.pts)) < 4 - 1e-6);
  const listHtml = (MOBILE.matches ? `<div>${rows}</div>`
    : `<table class="review-list"><tr><th>#</th><th>題目</th><th>學生作答</th><th>參考答案</th><th>得分</th><th>允許</th></tr>${rows}</table>`) +
    (hasWrong ? '<div class="hint">學生答案也說得通的題目，勾選「允許」後按「💾 儲存審查」，該題改以滿分（4 分）計並重新計算總分；取消勾選即恢復原判定。</div>' : '');
  openModal(`
    <h3>🔍 檢核：${escapeHtml(a.cls)}${EXTERNAL_SCHOOLS.includes(a.cls) ? "" : " 班"} ${escapeHtml(a.seat)} 號 ${escapeHtml(a.name)}</h3>
    <div class="hint">${escapeHtml(a.email)}｜${escapeHtml(catName(a.cat))}｜${escapeHtml(lessonLabel(a.lesson))} 第 ${a.attempt} 次｜${escapeHtml(a.time)}｜
      總分 <b>${a.total}</b>${isAdjusted(a) ? `（原始 ${origScore(a)}）` : ''}｜答對 ${a.correct}/${a.count}｜作答 ${a.seconds || 0} 秒｜離開頁面 ${a.hidden || 0} 次</div>
    ${listHtml}${reviewFooter(a, d)}`, true);
  bindReviewFooter(a);
}

/* 朗讀測驗：聽學生錄音與範例音、看播放偵測數值 */
function openReadReview(a, d) {
  const cat = catalogById[a.lesson] || {};
  const refBase = cat.refBase || `https://cyril-mingdao.github.io/pen/${a.lesson}/`;
  const items = d.detail.slice().sort((x, y) => x.seq - y.seq).map(det => {
    const pad = 's' + String(det.seq + 1).padStart(2, '0') + '_';
    const f = (d.files || []).find(ff => ff.name.indexOf(pad) === 0);
    const rp = det.replay || {};
    const sent = cat.sentences && cat.sentences[det.seq];
    const text = sent ? escapeHtml(sent.slice(0, 20)) + (sent.length > 20 ? '…' : '') : `第 ${det.seq + 1} 句`;
    const metrics = `<div class="metrics">包絡 ${rp.envCorr ?? '—'}｜音高差 ${rp.pitchDiff ?? '—'}｜長度比 ${rp.durRatio ?? '—'}</div>`;
    const btns = (f ? `<button class="qbtn small" data-play="${escapeHtml(f.name)}">▶ 學生</button>` : '<span class="hint">無檔案</span>') +
      ` <button class="qbtn small light" data-ref="${det.seq}">▶ 範例</button>`;
    if (MOBILE.matches) {
      return `<div class="rv-item ${rp.suspected ? 'suspect' : ''}">
        <div class="rv-head"><span><b>#${det.seq + 1}</b> ${text}</span><b>${det.total} 分</b></div>
        <div>${rp.suspected ? '<b>⚠️ 可疑音檔</b>　' : ''}<span class="hint">聽範例 ${det.listens || 0}</span></div>
        ${metrics}<div class="rv-btns">${btns}</div></div>`;
    }
    return `<tr class="${rp.suspected ? 'suspect' : ''}">
      <td>${det.seq + 1}</td><td>${text}</td><td><b>${det.total}</b></td>
      <td>${rp.suspected ? '<b>⚠️ 可疑音檔</b>' : ''}${metrics}</td>
      <td>聽範例 ${det.listens || 0}</td><td>${btns}</td></tr>`;
  }).join('');
  const listHtml = MOBILE.matches ? `<div>${items}</div>` : `<table class="review-list">
      <tr><th>#</th><th>句子</th><th>分數</th><th>播放偵測</th><th></th><th>聽</th></tr>${items}</table>`;
  openModal(`
    <h3>🎧 檢核：${escapeHtml(a.cls)}${EXTERNAL_SCHOOLS.includes(a.cls) ? "" : " 班"} ${escapeHtml(a.seat)} 號 ${escapeHtml(a.name)}</h3>
    <div class="hint">${escapeHtml(a.email)}｜朗讀測驗｜${escapeHtml(lessonLabel(a.lesson))} 第 ${a.attempt} 次｜${escapeHtml(a.time)}｜總分 <b>${a.total}</b>${isAdjusted(a) ? `（原始 ${origScore(a)}）` : ''}｜離開頁面 ${a.hidden || 0} 次</div>
    ${dlAudioHtml(d)}${listHtml}${reviewFooter(a, d)}`, true);
  const body = document.getElementById('quiz-modal-body');
  const dlBtn = document.getElementById('rv-dl-audio');
  if (dlBtn) dlBtn.addEventListener('click', () => downloadAllAudio(a, d, dlBtn));
  body.querySelectorAll('[data-play]').forEach(btn => btn.addEventListener('click', () => playStudentAudio(a.id, btn.dataset.play, btn)));
  body.querySelectorAll('[data-ref]').forEach(btn => btn.addEventListener('click', () => {
    adminPlayer.src = `${refBase}s${btn.dataset.ref}.mp3`;
    adminPlayer.play().catch(() => toast('範例音播放失敗'));
  }));
  bindReviewFooter(a);
}

/* ---------- 一鍵下載這次作答的全部錄音（打包成 zip；zip 元件載入失敗就逐檔下載） ---------- */

function dlAudioHtml(d) {
  const files = d.files || [];
  if (!files.length) return '<div class="hint">這次作答沒有錄音檔。</div>';
  const mb = files.reduce((s, f) => s + (Number(f.size) || 0), 0) / 1048576;
  return `<div class="quiz-actions" style="justify-content:flex-start"><button class="qbtn" id="rv-dl-audio">⬇️ 一鍵下載這次全部錄音（${files.length} 個檔，約 ${mb.toFixed(1)} MB）</button></div>`;
}

let jszipPromise = null;
function loadJsZip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  if (!jszipPromise) {
    jszipPromise = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      sc.onload = () => (window.JSZip ? resolve(window.JSZip) : reject(new Error('JSZip 未載入')));
      sc.onerror = () => { jszipPromise = null; reject(new Error('JSZip 載入失敗')); };
      document.head.appendChild(sc);
    });
  }
  return jszipPromise;
}

async function studentAudioBlob(attemptId, fileName) {
  const key = attemptId + '/' + fileName;
  if (!admin.audioCache[key]) {
    const d = await apiFor(attemptId, { action: 'admin_audio', attemptId: attemptId, file: fileName });
    const bin = atob(d.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    admin.audioCache[key] = URL.createObjectURL(new Blob([bytes], { type: d.mime }));
  }
  return (await fetch(admin.audioCache[key])).blob();
}

function saveBlob(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function downloadAllAudio(a, d, btn) {
  const files = (d.files || []).slice();
  if (!files.length) return;
  const label = btn.textContent;
  const safe = s => String(s == null ? '' : s).replace(/[\\/:*?"<>|\s]+/g, '');
  const base = `${safe(a.lesson)}_${safe(a.cls)}-${safe(a.seat)}${safe(a.name)}_第${a.attempt}次`;
  btn.disabled = true;
  try {
    const blobs = new Array(files.length);
    let done = 0;
    let next = 0;
    const worker = async () => {   // 同時 3 個請求，避免收件程式忙不過來
      while (next < files.length) {
        const k = next++;
        blobs[k] = await studentAudioBlob(a.id, files[k].name);
        btn.textContent = `⏳ 下載中 ${++done}/${files.length}`;
      }
    };
    btn.textContent = `⏳ 下載中 0/${files.length}`;
    await Promise.all([worker(), worker(), worker()]);
    let JSZip = null;
    try { JSZip = await loadJsZip(); } catch (e) { JSZip = null; }
    if (JSZip) {
      btn.textContent = '⏳ 打包中…';
      const zip = new JSZip();
      files.forEach((f, k) => zip.file(f.name, blobs[k]));
      saveBlob(await zip.generateAsync({ type: 'blob' }), base + '.zip');
      toast(`已下載 ${files.length} 個錄音檔（${base}.zip）`);
    } else {
      for (let k = 0; k < files.length; k++) {
        saveBlob(blobs[k], base + '_' + files[k].name);
        await new Promise(r => setTimeout(r, 300));
      }
      toast(`壓縮元件載入失敗，已逐檔下載 ${files.length} 個錄音檔`);
    }
  } catch (err) {
    toast('下載失敗：' + (err.message || err));
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

async function playStudentAudio(attemptId, fileName, btn) {
  const key = attemptId + '/' + fileName;
  try {
    if (!admin.audioCache[key]) {
      btn.disabled = true;
      btn.textContent = '⏳';
      const d = await apiFor(attemptId, { action: 'admin_audio', attemptId: attemptId, file: fileName });
      const bin = atob(d.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      admin.audioCache[key] = URL.createObjectURL(new Blob([bytes], { type: d.mime }));
    }
    adminPlayer.src = admin.audioCache[key];
    await adminPlayer.play();
  } catch (err) {
    toast('錄音播放失敗：' + (err.message || err));
  } finally {
    btn.disabled = false;
    btn.textContent = '▶ 學生';
  }
}

/* ---------- 教師班級權限（只有總管理者看得到這個按鈕；伺服器也會再檢查） ---------- */

const scopeEd = { teachers: [], classes: [], cur: '', picked: new Set(), dirty: false };

function scopeGroups() {
  const groups = DEPARTMENTS.map(d => ({ name: d.name, classes: d.blocks.flat().flatMap(g => g.classes).filter(c => scopeEd.classes.includes(c)) }));
  const known = new Set(groups.flatMap(g => g.classes));
  const rest = scopeEd.classes.filter(c => !known.has(c));
  if (rest.length) groups.push({ name: '校外合作學校', classes: rest });
  return groups.filter(g => g.classes.length);
}

const scopeTeacherLabel = t => (t.school ? `${t.school}・` : '') + (t.name ? `${t.name}（${t.email}）` : t.email);

function renderScopeEditor() {
  const t = scopeEd.teachers.find(x => x.email === scopeEd.cur);
  const chips = scopeEd.teachers.map(x =>
    `<button type="button" class="chip${x.email === scopeEd.cur ? ' on' : ''}" data-scope-t="${escapeHtml(x.email)}">` +
    `${escapeHtml(scopeTeacherLabel(x))}<span class="cnt">${x.classes.length}</span></button>`).join('');
  const groups = t ? scopeGroups().map((g, gi) => {
    const n = g.classes.filter(c => scopeEd.picked.has(c)).length;
    return `<div class="scope-dept">
      <label class="scope-dept-head"><input type="checkbox" data-scope-dept="${gi}"${n === g.classes.length ? ' checked' : ''}>
        ${escapeHtml(g.name)} 全選 <span class="cnt-txt">（已勾 ${n}／${g.classes.length} 班）</span></label>
      <div class="scope-grid">${g.classes.map(c => `<label class="${scopeEd.picked.has(c) ? 'on' : ''}">` +
        `<input type="checkbox" data-scope-cls="${escapeHtml(c)}"${scopeEd.picked.has(c) ? ' checked' : ''}>${escapeHtml(c)}</label>`).join('')}</div>
    </div>`;
  }).join('') : '<div class="hint">目前沒有其他教師帳號。</div>';
  openModal(`
    <h3>👥 教師班級權限</h3>
    <div class="hint">先點選老師，再勾選這位老師可以看到的班級，按「✅ 確認儲存」後立即生效（老師按「🔄 重新整理」即可看到）。
      沒勾任何班級的老師只看得到自己的作答紀錄；總管理者看得到所有班級。</div>
    <div class="chip-row admin-books scope-teachers">${chips}</div>
    ${t ? `<div class="scope-sum"><b>${escapeHtml(scopeTeacherLabel(t))}</b>：已勾選 <b>${scopeEd.picked.size}</b> 班${scopeEd.dirty ? '　<span class="warn">（尚未儲存）</span>' : ''}</div>` : ''}
    ${groups}
    <div class="quiz-actions">
      ${t ? `<button class="qbtn" id="scope-save"${scopeEd.dirty ? '' : ' disabled'}>✅ 確認儲存</button>
      <button class="qbtn light" id="scope-reset"${scopeEd.dirty ? '' : ' disabled'}>↩️ 復原</button>` : ''}
      <button class="qbtn light" id="scope-close">關閉</button>
    </div>`, true);
  const body = document.getElementById('quiz-modal-body');
  scopeGroups().forEach((g, gi) => {
    const box = body.querySelector(`[data-scope-dept="${gi}"]`);
    const n = g.classes.filter(c => scopeEd.picked.has(c)).length;
    if (box) box.indeterminate = n > 0 && n < g.classes.length;
  });
}

function scopeSelect(email) {
  const t = scopeEd.teachers.find(x => x.email === email);
  scopeEd.cur = t ? t.email : '';
  scopeEd.picked = new Set(t ? t.classes : []);
  scopeEd.dirty = false;
  renderScopeEditor();
}

const scopeDiscardOk = () => !scopeEd.dirty || confirm('這位老師的勾選還沒儲存，要放棄變更嗎？');

async function openScopeEditor() {
  openModal('<h3>👥 教師班級權限</h3><div>⏳ 讀取中…</div>', true);
  try {
    const d = await api({ action: 'admin_scope_get' });
    scopeEd.teachers = d.teachers || [];
    scopeEd.classes = d.classes || [];
    scopeSelect(scopeEd.teachers.some(x => x.email === scopeEd.cur) ? scopeEd.cur : (scopeEd.teachers[0] || {}).email || '');
  } catch (err) {
    openModal(`<h3>👥 教師班級權限</h3><div class="warn">⚠️ 讀取失敗：${escapeHtml(err.message || err)}</div>
      <div class="hint">若訊息是「未知的管理動作」，代表收件程式尚未部署到支援班級權限的新版本。</div>
      <div class="quiz-actions"><button class="qbtn light" id="scope-close">關閉</button></div>`, true);
  }
}

async function saveScope() {
  const t = scopeEd.teachers.find(x => x.email === scopeEd.cur);
  if (!t) return;
  const btn = document.getElementById('scope-save');
  btn.disabled = true;
  btn.textContent = '儲存中…';
  try {
    const order = scopeEd.classes;
    const d = await api({ action: 'admin_scope_set', email: t.email, classes: [...scopeEd.picked].sort((x, y) => order.indexOf(x) - order.indexOf(y)) });
    t.classes = d.classes || [];
    scopeEd.picked = new Set(t.classes);
    scopeEd.dirty = false;
    renderScopeEditor();
    toast(`已儲存：${t.name || t.email} 可檢視 ${t.classes.length} 班，立即生效`);
  } catch (err) {
    toast('儲存失敗：' + (err.message || err));
    btn.disabled = false;
    btn.textContent = '✅ 確認儲存';
  }
}

document.getElementById('quiz-modal-body').addEventListener('click', e => {
  const chip = e.target.closest('[data-scope-t]');
  if (chip) { if (chip.dataset.scopeT !== scopeEd.cur && scopeDiscardOk()) scopeSelect(chip.dataset.scopeT); return; }
  if (e.target.id === 'scope-save') saveScope();
  else if (e.target.id === 'scope-reset') scopeSelect(scopeEd.cur);
  else if (e.target.id === 'scope-close' && scopeDiscardOk()) { scopeEd.dirty = false; closeModal(); }
});
document.getElementById('quiz-modal-body').addEventListener('change', e => {
  const c = e.target.dataset.scopeCls;
  const gi = e.target.dataset.scopeDept;
  if (c === undefined && gi === undefined) return;
  if (c !== undefined) { if (e.target.checked) scopeEd.picked.add(c); else scopeEd.picked.delete(c); }
  else scopeGroups()[Number(gi)].classes.forEach(x => { if (e.target.checked) scopeEd.picked.add(x); else scopeEd.picked.delete(x); });
  scopeEd.dirty = true;
  renderScopeEditor();
});

/* ---------- 刪除 ---------- */

function confirmDelete(ids) {
  const list = admin.attempts.filter(a => ids.includes(a.id));
  if (!list.length) return;
  const names = [...new Set(list.map(a => `${a.cls}-${a.seat} ${a.name}`))];
  const hasRead = list.some(a => a.cat === 'READ');
  openModal(`
    <h3>🗑️ 確定刪除 ${list.length} 筆作答紀錄？</h3>
    <div>${names.slice(0, 12).map(escapeHtml).join('、')}${names.length > 12 ? ` 等 ${names.length} 位` : ''}</div>
    <ul>
      <li>成績列會從試算表刪除，成績總表自動重算。</li>
      ${hasRead ? '<li>朗讀錄音資料夾會移到擁有者（cyril）雲端硬碟的垃圾桶，30 天內可還原，之後永久刪除。</li>' : ''}
    </ul>
    <label><input type="checkbox" id="del-roster"> 一併刪除這些學生的班級、座號資料（學生下次登入需重新填寫）</label>
    <div class="quiz-actions">
      <button class="qbtn danger" id="del-ok">確定刪除</button>
      <button class="qbtn light" id="del-cancel">取消</button>
    </div>`, true);
  document.getElementById('del-cancel').addEventListener('click', closeModal);
  document.getElementById('del-ok').addEventListener('click', async () => {
    const btn = document.getElementById('del-ok');
    btn.disabled = true;
    btn.textContent = '刪除中…';
    try {
      const purgeRoster = document.getElementById('del-roster').checked;
      const deleted = (await api({ action: 'admin_delete', attemptIds: ids, purgeRoster: purgeRoster })).deleted;
      closeModal();
      toast(`已刪除 ${deleted} 筆`);
      loadAdmin();
    } catch (err) {
      toast('刪除失敗：' + (err.message || err));
      btn.disabled = false;
      btn.textContent = '確定刪除';
    }
  });
}

/* ---------- 成績 CSV（每人每課一列，判定作弊的那次不計入最高分）
   最高分、最近一次分數都是採計分數（有調整就是調整後分數），旁邊各附那一次的原始分數與調整後分數（空白＝沒調整） ---------- */

function downloadCsv() {
  const map = {};
  adminFilter({ ignoreStatus: true }).slice().sort((a, b) => a.ts - b.ts).forEach(a => {
    const k = a.email + '|' + a.lesson;
    const m = map[k] || (map[k] = { cls: a.cls, seat: a.seat, name: a.name, email: a.email, lesson: a.lesson, count: 0, best: '', bestOrig: '', bestAdj: '', latest: '', time: '', flag: 0, cheat: 0, ip: '', dup: 0 });
    m.count++;
    if (a.verdict === '判定作弊') m.cheat++;
    else if (m.best === '' || (Number(a.total) || 0) > (Number(m.best) || 0)) {
      m.best = Number(a.total) || 0; m.bestOrig = origScore(a); m.bestAdj = isAdjusted(a) ? a.adjusted : '';
    }
    m.latest = a.total;
    m.latestOrig = origScore(a);
    m.latestAdj = isAdjusted(a) ? a.adjusted : '';
    m.time = a.time;
    if (a.ip) m.ip = a.ip;
    if (a.dupWith) m.dup++;
    if (a.suspected > 0) m.flag++;
    m.cls = a.cls; m.seat = a.seat; m.name = a.name;
  });
  const read = isRead();
  const head = ['班級', '座號', '姓名', 'Email', '類別', '版本', '課次', '作答次數', '最高分', '最高分的原始分數', '最高分的調整後分數',
    '最近一次分數', '最近一次原始分數', '最近一次調整後分數', '最近作答時間']
    .concat(read ? ['可疑音檔次數'] : [], ['判定作弊次數', '最近作答IP', '重複IP次數']);
  const rows = Object.values(map).sort(byClassSeat).map(m =>
    [m.cls, m.seat, m.name, m.email, catName(admin.cat), bookOf(m.lesson), lessonShort(m.lesson), m.count, m.best, m.bestOrig, m.bestAdj,
      m.latest, m.latestOrig, m.latestAdj, m.time]
      .concat(read ? [m.flag] : [], [m.cheat, m.ip, m.dup]));
  const esc = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  const csv = '﻿' + [head, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const lesson = document.getElementById('ad-lesson').value;
  const cls = document.getElementById('ad-cls').value || admin.dept || '全部班級';
  link.download = `${catName(admin.cat)}成績_${lesson ? lessonShort(lesson) : admin.book || '全部版本'}_${cls}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- 啟動 ---------- */

function showAdmin() {
  document.getElementById('admin-user').innerHTML = userBadgeHtml('<div class="hint" style="margin-left:auto">教師帳號</div>');
  showSection('admin-panel');
  loadAdmin();
}

/* 從某一課的測驗頁切過來（?lesson=課次）：預設顯示那一課 */
(function presetFromUrl() {
  const id = new URLSearchParams(location.search).get('lesson');
  if (!id) return;
  admin.cat = catOf(id);
  admin.book = catalogById[id] ? catalogById[id].book : '';
  admin.presetLesson = id;
})();

app.onReady = () => {
  if (!app.isTeacher) {
    document.getElementById('gate-msg').innerHTML =
      `<span class="warn">⚠️ ${escapeHtml(app.user.email)} 不是教師帳號，無法使用管理頁。</span><br><a href="index.html">回測驗列表</a>`;
    showSection('quiz-gate');
    return;
  }
  showAdmin();
};

function studentModeUrl() {
  const id = admin.presetLesson || document.getElementById('ad-lesson').value;
  if (!id) return 'index.html';
  return catOf(id) === 'READ' ? READ_SITE + id + '.html' : id + '.html';
}

document.getElementById('ad-cats').addEventListener('click', e => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  admin.cat = b.dataset.cat;
  admin.book = '';
  admin.presetLesson = null;
  document.getElementById('ad-lesson').value = '';
  admin.selected.clear();
  refreshFilters();
  renderAdminTable();
});
document.getElementById('ad-books').addEventListener('click', e => {
  const b = e.target.closest('[data-book]');
  if (!b) return;
  admin.book = b.dataset.book;
  renderBookChips();
  fillLessonSelect();
  document.getElementById('ad-lesson').value = '';
  fillClassSelect();
  renderAdminTable();
});
document.getElementById('ad-depts').addEventListener('click', e => {
  const b = e.target.closest('[data-dept-filter]');
  if (!b) return;
  admin.dept = b.dataset.deptFilter;
  renderDeptChips();
  document.getElementById('ad-cls').value = '';
  fillClassSelect();
  renderAdminTable();
});
['ad-cls', 'ad-status', 'ad-sort'].forEach(id => document.getElementById(id).addEventListener('change', renderAdminTable));
document.getElementById('ad-lesson').addEventListener('change', () => { fillClassSelect(); renderAdminTable(); });
document.getElementById('ad-search').addEventListener('input', renderAdminTable);
document.getElementById('ad-refresh').addEventListener('click', loadAdmin);
document.getElementById('ad-csv').addEventListener('click', downloadCsv);
document.getElementById('ad-ip-save').addEventListener('click', saveIpExclude);
document.getElementById('ad-delete').addEventListener('click', () => confirmDelete([...admin.selected]));
document.getElementById('ad-student').addEventListener('click', () => {
  try { sessionStorage.setItem(TOKEN_KEY, app.user.idToken); } catch (e) {}
  location.href = studentModeUrl();
});
document.getElementById('ad-signout').addEventListener('click', signOut);
document.getElementById('ad-scope').addEventListener('click', openScopeEditor);
MOBILE.addEventListener('change', () => { if (admin.attempts.length) renderAdminTable(); });

const table = document.getElementById('ad-list');
table.addEventListener('change', e => {
  if (e.target.id === 'ad-all') {
    adminFilter().forEach(a => { if (e.target.checked) admin.selected.add(a.id); else admin.selected.delete(a.id); });
    renderAdminTable();
  } else if (e.target.classList.contains('ad-chk')) {
    if (e.target.checked) admin.selected.add(e.target.dataset.id); else admin.selected.delete(e.target.dataset.id);
    renderAdminTable();
  }
});
table.addEventListener('click', e => {
  const btn = e.target.closest('[data-review]');
  if (btn) openReview(btn.dataset.review);
});

showSection('quiz-gate');
tryStoredLogin();
