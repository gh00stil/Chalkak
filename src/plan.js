/* ---------- plans (예정 수입·지출) ---------- */
const todayKey = isoDay(today);
const monthKeyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const daysIn = mk => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const man = n => { const a = Math.abs(n); if (a >= 10000) { const v = a / 10000; return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + '만'; } return a.toLocaleString('ko-KR'); };
const signed = n => (n < 0 ? '-' : '') + won(Math.abs(n));
const dayDiff = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5);
const counts = t => t.type === 'in' || t.cat !== 'xfer';           // 이체는 잔액 흐름에서 제외 (내 계좌끼리 옮긴 돈)

function samplePlans() {
  const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const p0 = monthKeyOf(prev), cur = monthKeyOf(today);
  const mk = (mon, day, name, amount, type, cat, repeat) => ({ id: uid(), book: 'main', date: `${mon}-${pad(day)}`, name, amount, type, cat, repeat: repeat ? 'monthly' : null, skip: [], memo: '', sample: true });
  return [
    mk(p0, 25, '급여', 2850000, 'in', 'income', true),
    mk(p0, 10, '부업 정산', 400000, 'in', 'income', true),
    mk(p0, 5, '월세', 650000, 'out', 'home', true),
    mk(p0, 20, '통신비', 69000, 'out', 'home', true),
    mk(p0, 3, '넷플릭스', 13500, 'out', 'sub', true),
    mk(p0, 15, '카드값 (생활비)', 820000, 'out', 'shop', true),
    mk(cur, 13, '친구 결혼식 축의금', 100000, 'out', 'gift', false),
    mk(cur, 19, '제주 여행 숙소', 320000, 'out', 'travel', false),
    Object.assign(mk(cur, 21, '데이트 코스요리', 120000, 'out', 'food', false), { book: 'sample-date' }),
  ];
}

// every occurrence of a plan inside month mk (monthly repeats land on the same day, clamped to month length)
function planOcc(mk, { allBooks = false } = {}) {
  const out = [];
  (db.plans || []).forEach(p => {
    if (!allBooks && !db.view.includes(p.book)) return;
    const startM = p.date.slice(0, 7);
    if (p.repeat === 'monthly') {
      if (mk < startM || (p.skip || []).includes(mk) || (p.until && mk > p.until)) return;
      const day = Math.min(+p.date.slice(8, 10), daysIn(mk));
      out.push({ ...p, pid: p.id, date: `${mk}-${pad(day)}` });
    } else if (startM === mk) out.push({ ...p, pid: p.id });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// link plans to the actual transaction that fulfilled them (same direction, amount within 15%, within a week)
function matchPlans(occ, actual) {
  const used = new Set();
  occ.forEach(o => {
    let best = null, bestScore = 1e9;
    actual.forEach(t => {
      if (used.has(t.id) || t.type !== o.type) return;
      const dd = Math.abs(dayDiff(t.date, o.date));
      if (dd > 7) return;
      const ratio = Math.abs(t.amount - o.amount) / o.amount;
      const nameHit = normName(t.name).includes(normName(o.name)) || normName(o.name).includes(normName(t.name));
      if (ratio > 0.15 && !nameHit) return;
      if (t.cat !== o.cat && !nameHit) return;
      const score = dd + ratio * 20 - (nameHit ? 5 : 0);
      if (score < bestScore) { best = t; bestScore = score; }
    });
    if (best) { used.add(best.id); o.matched = best.id; }
  });
}

// everything the calendar and the flow chart need for one month
const mmCache = new Map();
const prevMonthKey = mk => { const [y, m] = mk.split('-').map(Number); return monthKeyOf(new Date(y, m - 2, 1)); };
const hasExplicitStart = mk => db.startBal && db.startBal[mk] !== undefined && db.startBal[mk] !== null;
// opening balance: typed-in value, else last month's (expected) closing balance, back to the first month with any data
function startOf(mk, depth) {
  if (hasExplicitStart(mk)) return db.startBal[mk];
  const first = `${mk}-01`;
  const earlier = db.tx.some(t => t.date < first && db.view.includes(t.book)) || (db.plans || []).some(p => p.date < first && db.view.includes(p.book))
    || Object.keys(db.startBal || {}).some(k => k < mk);
  if (!earlier || depth > 36) return 0;
  return monthModel(prevMonthKey(mk), depth + 1).end;
}
function monthModel(mk, depth = 0) {
  if (mmCache.has(mk)) return mmCache.get(mk);
  const N = daysIn(mk), cm = monthKeyOf(today);
  const tIdx = mk < cm ? N + 1 : mk > cm ? 0 : today.getDate();       // 1-based day number of today; N+1 = whole month is past
  const start = startOf(mk, depth);
  const actual = db.tx.filter(t => t.date.startsWith(mk) && db.view.includes(t.book) && !t.hidden && counts(t));
  const occ = planOcc(mk).filter(counts);
  matchPlans(occ, db.tx.filter(t => db.view.includes(t.book) && !t.hidden));
  const day = s => +s.slice(8, 10);
  const net = t => t.type === 'in' ? t.amount : -t.amount;
  const D = Array.from({ length: N + 1 }, (_, i) => ({ d: i, actual: [], plans: [], proj: [], ghost: [] }));
  actual.forEach(t => D[day(t.date)].actual.push(t));
  occ.forEach(o => D[day(o.date)].plans.push(o));
  let pb = start, gb = start;
  for (let d = 1; d <= N; d++) {
    const x = D[d];
    // projected = what really happened up to yesterday, today's actuals + today's not-yet-done plans, then remaining plans
    x.proj = d < tIdx ? x.actual : d === tIdx ? [...x.actual, ...x.plans.filter(o => !o.matched)] : x.plans.filter(o => !o.matched);
    x.ghost = x.plans;
    pb += x.proj.reduce((s, t) => s + net(t), 0);
    gb += x.ghost.reduce((s, t) => s + net(t), 0);
    x.bal = pb; x.gbal = gb;
    x.risk = d >= tIdx && pb < 0;
  }
  const sum = (arr, type) => arr.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
  const allPlans = occ, futurePlans = D.slice(Math.max(tIdx, 1)).flatMap(x => x === D[tIdx] ? x.plans.filter(o => !o.matched) : x.proj);
  const model = {
    mk, N, tIdx, start, D, occ, carried: !hasExplicitStart(mk),
    inActual: sum(actual, 'in'), outActual: sum(actual, 'out'),
    inPlan: sum(allPlans, 'in'), outPlan: sum(allPlans, 'out'),
    inLeft: sum(futurePlans, 'in'), outLeft: sum(futurePlans, 'out'),
    end: pb, riskDays: D.filter(x => x.risk).map(x => x.d),
    minBal: Math.min(...D.slice(1).map(x => x.bal)),
  };
  mmCache.set(mk, model);
  return model;
}

/* ---------- tabs ---------- */
let tab = (() => { try { const t = localStorage.getItem('chalkak-tab'); return ['list', 'cal', 'flow'].includes(t) ? t : 'list'; } catch (e) { return 'list'; } })();
let selDay = null;
function setTab(t) {
  tab = t; try { localStorage.setItem('chalkak-tab', t); } catch (e) {}
  if (selMode) exitSel();
  closeOpen(); render(); window.scrollTo(0, 0);
}
function renderTabs() {
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#tab-list').hidden = tab !== 'list'; $('#tab-cal').hidden = tab !== 'cal'; $('#tab-flow').hidden = tab !== 'flow';
  $('#fab').hidden = selMode;
  $('#selBtn').hidden = tab !== 'list';
  $('#fabLabel').textContent = tab === 'list' ? '캡쳐 올리기' : '계획 추가';
  $('#fabIcon').innerHTML = tab === 'list'
    ? '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2.5h5L16 6"/>'
    : '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>';
}

/* ---------- calendar ---------- */
const riskSvg = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.2" fill="var(--risk)"/><rect x="7" y="3.6" width="2" height="5.6" rx="1" fill="#fff"/><circle cx="8" cy="11.6" r="1.15" fill="#fff"/></svg>';
function renderCal(scope) {
  const M = monthModel(curMonth), [y, m] = curMonth.split('-').map(Number);
  if (!selDay || !selDay.startsWith(curMonth)) selDay = M.tIdx >= 1 && M.tIdx <= M.N ? todayKey : `${curMonth}-01`;
  const first = new Date(y, m - 1, 1).getDay();
  const firstRisk = M.riskDays[0];
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span class="cell blank"></span>';
  for (let d = 1; d <= M.N; d++) {
    const x = M.D[d], key = `${curMonth}-${pad(d)}`, past = d < M.tIdx, isT = d === M.tIdx;
    const src = past ? x.actual : isT ? x.proj : x.proj;
    const inc = src.filter(t => t.type === 'in').reduce((s, t) => s + t.amount, 0);
    const out = src.filter(t => t.type === 'out').reduce((s, t) => s + t.amount, 0);
    const planOnly = !past && !(isT && x.actual.length && !x.plans.some(o => !o.matched));
    const wd = (first + d - 1) % 7;
    cells += `<button class="cell ${past ? 'past' : ''} ${isT ? 'today' : ''} ${key === selDay ? 'sel' : ''} ${wd === 0 ? 'sun' : ''} ${wd === 6 ? 'sat' : ''}" data-cday="${key}">
      <span class="dn num">${d}</span>
      ${inc ? `<span class="ci num ${planOnly ? 'pl' : ''}">+${man(inc)}</span>` : ''}
      ${out ? `<span class="co num ${planOnly ? 'pl' : ''}">-${man(out)}</span>` : ''}
      ${x.risk ? `<span class="risk" title="잔액 부족 예상">${riskSvg}</span>` : ''}</button>`;
  }
  const x = M.D[+selDay.slice(8, 10)];
  const dt = new Date(selDay + 'T00:00:00');
  const dIdx = +selDay.slice(8, 10);
  const actualRows = x.actual.map(t => detailRow(t, 'actual')).join('');
  const planRows = x.plans.map(o => detailRow(o, o.matched ? 'done' : dIdx < M.tIdx ? 'missed' : 'plan')).join('');
  $('#tab-cal').innerHTML = `
    <section class="summary calsum">
      <div class="sumrow">
        <div><div class="label">${scope}${m}월 예상 월말 잔액</div><div class="big num ${M.end < 0 ? 'neg' : ''}">${signed(M.end)}</div></div>
        <button class="inc startbal" id="startBal"><div class="label">${M.carried ? '월초 잔액 · 지난달 이월' : '월초 잔액 ✎'}</div><div class="v num">${won(M.start)}</div></button>
      </div>
      <div class="kv"><span>남은 계획 수입</span><b class="num pos">+${won(M.inLeft)}</b><span>남은 계획 지출</span><b class="num">-${won(M.outLeft)}</b></div>
      ${firstRisk ? `<div class="alert">${riskSvg}<p><b>${m}월 ${firstRisk}일</b>부터 잔액이 모자랄 것 같아요. 가장 낮을 때 <b class="num">${signed(M.minBal)}</b>까지 내려가요.</p></div>`
        : `<div class="ok">이번 달은 계획대로라면 잔액이 0원 아래로 내려가지 않아요.</div>`}
    </section>
    <section class="cal">
      <div class="wk">${WD.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div>
      <div class="grid">${cells}</div>
      <div class="callegend"><span><i class="lg-a"></i>실제</span><span><i class="lg-p"></i>계획</span><span class="lg-r">${riskSvg}잔액 부족 예상</span></div>
    </section>
    <section class="day">
      <div class="dayh"><span>${dt.getDate()}일 ${WD[dt.getDay()]}요일</span><span class="tot num ${x.bal < 0 ? 'negt' : ''}">${dIdx >= M.tIdx ? '예상 ' : ''}잔액 ${signed(x.bal)}</span></div>
      <div class="group">${actualRows}${planRows}${!actualRows && !planRows ? '<div class="drow empty1">이 날은 내역도 계획도 없어요</div>' : ''}
        <button class="drow addp" data-addplan="${selDay}">＋ 이 날 계획 추가</button></div>
    </section>`;
}
function detailRow(t, kind) {
  const c = CAT[t.cat] || CAT.etc;
  const tag = { actual: '', plan: t.repeat ? '계획 · 매달' : '계획', done: '계획 · 처리됨', missed: '계획 · 지남' }[kind];
  const attr = kind === 'actual' ? `data-tx="${t.id}"` : `data-plan="${t.pid}" data-occ="${t.date}"`;
  return `<button class="drow ${kind}" ${attr}>
    <span class="ic ${kind !== 'actual' ? 'planic' : ''}" style="--cc:${c.color}">${c.icon}</span>
    <span class="mid"><span class="nm2">${esc(t.name)}</span><span class="sub">${tag ? `<span class="ptag">${tag}</span>·` : ''}<span>${c.name}</span>${db.books.length > 1 && db.view.length > 1 ? `·<span class="bktag"><i style="background:${bookOf(t.book).color}"></i>${esc(bookOf(t.book).name)}</span>` : ''}</span></span>
    <span class="amt2 num ${t.type === 'in' ? 'in' : ''} ${kind === 'done' || kind === 'missed' ? 'strike' : ''}">${t.type === 'in' ? '+' : '-'}${won(t.amount)}</span></button>`;
}

/* ---------- plan sheet ---------- */
function planSheet(pid, occDate, presetDate) {
  const base = pid && db.plans.find(p => p.id === pid);
  const isNew = !base;
  const t = base ? { ...base, date: occDate || base.date } : { id: uid(), book: defaultBook(), date: presetDate || todayKey, name: '', amount: 0, type: 'out', cat: 'etc', repeat: null, skip: [], memo: '' };
  if (isNew && bookOf(t.book).sample) t.book = 'main';
  const sh = openSheet(isNew ? '계획 추가' : '계획 수정', `
    <p class="hint">아직 오지 않은 수입·지출을 적어 두면 캘린더와 흐름에 반영돼요. 실제 내역이 들어오면 비슷한 계획은 자동으로 '처리됨'이 돼요.</p>
    <div class="field"><div class="seg" id="pType"><button data-v="out" class="${t.type === 'out' ? 'on' : ''}">지출 예정</button><button data-v="in" class="${t.type === 'in' ? 'on' : ''}">수입 예정</button></div></div>
    <div class="field"><label for="pName">내용</label><input class="inp" id="pName" value="${esc(t.name)}" placeholder="예: 월세, 급여, 카드값"></div>
    <div class="field"><label for="pAmt">금액</label><input class="inp num" id="pAmt" inputmode="numeric" value="${t.amount ? t.amount.toLocaleString('ko-KR') : ''}" placeholder="0"></div>
    <div class="two"><div class="field"><label for="pDate">날짜</label><input class="inp" type="date" id="pDate" value="${t.date}"></div>
      <div class="field"><label for="pBook">가계부</label>${bookPickHtml(t.book, 'pBook')}</div></div>
    <label class="chk" style="margin:0 0 16px"><input type="checkbox" id="pRep" ${t.repeat ? 'checked' : ''}> 매달 같은 날 반복</label>
    <div class="field"><label>카테고리</label>${catGridHtml(t.cat)}</div>
    <div class="field"><label for="pMemo">메모</label><input class="inp" id="pMemo" value="${esc(t.memo)}" placeholder="선택"></div>`,
    `${isNew ? '' : base.repeat ? `<button class="btn dng" id="pSkip" style="flex:0 0 auto">이번 달만 빼기</button><button class="btn dng" id="pDel" style="flex:0 0 auto">반복 삭제</button>` : `<button class="btn dng" id="pDel" style="flex:0 0 auto">삭제</button>`}<button class="btn pri" id="pSave">저장</button>`);
  sh.querySelector('#pAmt').oninput = e => { const v = e.target.value.replace(/[^0-9]/g, ''); e.target.value = v ? (+v).toLocaleString('ko-KR') : ''; };
  sh.querySelectorAll('#pType button').forEach(b => b.onclick = () => {
    t.type = b.dataset.v; sh.querySelectorAll('#pType button').forEach(x => x.classList.toggle('on', x === b));
    if (t.type === 'in' && t.cat === 'etc') { t.cat = 'income'; sh.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x.dataset.c === 'income')); }
  });
  sh.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { t.cat = b.dataset.c; sh.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
  sh.querySelector('#pName').onchange = e => { if (t.cat === 'etc') { const c = guessCategory(e.target.value, '', t.type, db.rules); if (c !== 'etc') { t.cat = c; sh.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x.dataset.c === c)); } } };
  if (!isNew) {
    sh.querySelector('#pDel').onclick = () => { const undo = snapshot(); db.plans = db.plans.filter(p => p.id !== base.id); save(); closeSheet(); render(); toast(base.repeat ? '반복 계획을 삭제했어요' : '계획을 삭제했어요', undo); };
    const sk = sh.querySelector('#pSkip');
    if (sk) sk.onclick = () => { const undo = snapshot(); (base.skip ||= []).push(occDate.slice(0, 7)); save(); closeSheet(); render(); toast(`${+occDate.slice(5, 7)}월만 뺐어요`, undo); };
  }
  sh.querySelector('#pSave').onclick = () => {
    const name = sh.querySelector('#pName').value.trim();
    const amount = +sh.querySelector('#pAmt').value.replace(/[^0-9]/g, '') || 0;
    const date = sh.querySelector('#pDate').value || todayKey;
    if (!amount) { sh.querySelector('#pAmt').focus(); toast('금액을 입력해 주세요'); return; }
    const rep = sh.querySelector('#pRep').checked;
    const undo = snapshot();
    const fields = { name: name || (t.type === 'in' ? '수입 예정' : '지출 예정'), amount, type: t.type, cat: t.cat, book: sh.querySelector('#pBook').value, memo: sh.querySelector('#pMemo').value.trim(), repeat: rep ? 'monthly' : null };
    if (isNew) {
      const sb = db.plans.some(p => p.sample) || db.tx.some(x => x.sample);
      if (sb) { clearSamples(); if (!db.books.some(b => b.id === fields.book)) fields.book = 'main'; }
      db.plans.push({ id: t.id, date, skip: [], ...fields });
    } else if (base.repeat && rep) {
      // editing one month of a repeating plan changes the whole series; keep its first month, move the day
      Object.assign(base, fields, { date: `${base.date.slice(0, 7)}-${date.slice(8, 10)}` });
      delete base.sample;
    } else { Object.assign(base, fields, { date }); delete base.sample; }
    if (!db.view.includes(fields.book)) { db.view.push(fields.book); fixBooks(); }
    save(); closeSheet(); curMonth = date.slice(0, 7); selDay = date; render();
    toast(isNew ? '계획을 추가했어요' : '계획을 저장했어요', undo);
  };
}
function startBalSheet() {
  const [, m] = curMonth.split('-').map(Number);
  const M = monthModel(curMonth), cur = M.start, auto = M.carried;
  const sh = openSheet(`${m}월 1일 잔액`, `<p class="hint">이 달을 시작할 때 통장에 있던 돈이에요. 이 금액에서 수입은 더하고 지출은 빼서 날마다 잔액을 예상해요.</p>
    <p class="hint">${auto ? '지금은 <b>지난달 예상 월말 잔액</b>이 자동으로 넘어와 있어요. 실제 통장 잔액을 적으면 그 금액으로 바뀌어요.' : '직접 입력한 금액이에요. 자동 이월로 되돌리면 지난달 월말 잔액을 다시 가져와요.'}</p>
    <div class="field"><label for="sbAmt">금액</label><input class="inp num" id="sbAmt" inputmode="numeric" value="${cur ? (cur < 0 ? '-' : '') + Math.abs(cur).toLocaleString('ko-KR') : ''}" placeholder="0"></div>`,
    `${auto ? '' : '<button class="btn" id="sbAuto">자동 이월로 되돌리기</button>'}<button class="btn pri" id="sbSave">저장</button>`);
  const ab = sh.querySelector('#sbAuto');
  if (ab) ab.onclick = () => { delete db.startBal[curMonth]; save(); closeSheet(); render(); toast('지난달 잔액을 이어받도록 바꿨어요'); };
  const inp = sh.querySelector('#sbAmt');
  inp.oninput = e => { const neg = e.target.value.trim().startsWith('-'); const v = e.target.value.replace(/[^0-9]/g, ''); e.target.value = (neg ? '-' : '') + (v ? (+v).toLocaleString('ko-KR') : ''); };
  sh.querySelector('#sbSave').onclick = () => {
    const raw = inp.value.trim(); const v = (raw.startsWith('-') ? -1 : 1) * (+raw.replace(/[^0-9]/g, '') || 0);
    (db.startBal ||= {})[curMonth] = v; save(); closeSheet(); render(); toast('월초 잔액을 저장했어요');
  };
}

/* ---------- flow (date-axis sankey) ---------- */
function renderFlow(scope) {
  const M = monthModel(curMonth), [, m] = curMonth.split('-').map(Number);
  const N = M.N, dayW = 30, L = dayW * 2.2, padL = 74, padR = 70;
  const W = padL + N * dayW + padR, H = 400, yc = 196, axisY = H - 22, inTop = 18, outBot = axisY - 22;
  const X = d => padL + (d - 0.5) * dayW;
  const tX = M.tIdx > N ? W - padR / 2 : M.tIdx < 1 ? padL - 10 : X(M.tIdx);
  // group flows per day per (direction, category) so the picture stays readable
  const group = list => { const g = {}; list.forEach(t => { const k = t.type + '|' + t.cat; (g[k] ||= { type: t.type, cat: t.cat, amount: 0, names: [] }); g[k].amount += t.amount; g[k].names.push(t.name); }); return Object.values(g).sort((a, b) => b.amount - a.amount); };
  const days = M.D.slice(1);
  const layers = {
    ghost: days.map(x => ({ d: x.d, flows: x.d < M.tIdx ? group(x.ghost) : [] })),
    actual: days.map(x => ({ d: x.d, flows: x.d <= M.tIdx ? group(x.actual) : [] })),
    future: days.map(x => ({ d: x.d, flows: x.d > M.tIdx ? group(x.proj) : x.d === M.tIdx ? group(x.plans.filter(o => !o.matched)) : [] })),
  };
  const maxFlow = Math.max(1, ...Object.values(layers).flatMap(l => l.flatMap(x => x.flows.map(f => f.amount))));
  const maxBal = Math.max(1, M.start, ...days.map(x => Math.max(x.bal, x.gbal, -x.bal * 2)));
  const k = Math.min(150 / maxBal, (yc - inTop - 26) / maxFlow, (outBot - yc - 26) / maxFlow);
  const th = a => Math.max(1.5, a * k);
  const half = b => Math.max(0, b) * k / 2;

  // river = running balance, drawn as a band around yc that grows with income and shrinks with spending
  function riverPath(balAt, from, to, neg) {
    // positive balance: band centred on the 0 line; negative (neg=true): red band hanging below it
    const up = b => neg ? yc : yc - half(b), dn = b => neg ? yc + Math.max(0, -b) * k : yc + half(b);
    let top = '', bot = [];
    for (let d = from; d <= to; d++) {
      const b0 = d === 1 ? M.start : balAt(d - 1), b1 = balAt(d);
      const x0 = padL + (d - 1) * dayW, xm = X(d), x1 = padL + d * dayW, h = dayW * 0.32;
      top += `${top ? 'L' : 'M'}${x0},${up(b0)} L${xm - h},${up(b0)} C${xm},${up(b0)} ${xm},${up(b1)} ${xm + h},${up(b1)} L${x1},${up(b1)} `;
      bot.unshift(`L${x1},${dn(b1)} L${xm + h},${dn(b1)} C${xm},${dn(b1)} ${xm},${dn(b0)} ${xm - h},${dn(b0)} L${x0},${dn(b0)} `);
    }
    return top + bot.join('') + 'Z';
  }
  // ribbons: income comes in from the upper left, spending leaves to the lower right
  function ribbons(layer, balAt, cls) {
    let s = '';
    layer.forEach(({ d, flows }) => {
      if (!flows.length) return;
      let b = d === 1 ? M.start : balAt(d - 1);
      const x = X(d);
      flows.filter(f => f.type === 'in').forEach(f => {
        const t = th(f.amount); b += f.amount;
        const yA = yc - half(b), x0 = x - L, y0 = inTop;
        const c = CAT[f.cat] || CAT.etc;
        s += `<path class="rb ${cls}" style="--cc:${c.color}" data-info="${esc(`${m}월 ${d}일 · ${f.names.join(', ')} · +${won(f.amount)}`)}" d="M${x0},${y0} C${x0 + L * 0.6},${y0} ${x - L * 0.5},${yA} ${x},${yA} L${x},${yA + t} C${x - L * 0.5},${yA + t} ${x0 + L * 0.6},${y0 + t} ${x0},${y0 + t} Z"/>`;
      });
      flows.filter(f => f.type === 'out').forEach(f => {
        const t = th(f.amount);
        const yB = yc + half(b); b -= f.amount;
        const x1 = x + L, y1 = outBot;
        const c = CAT[f.cat] || CAT.etc;
        s += `<path class="rb ${cls}" style="--cc:${c.color}" data-info="${esc(`${m}월 ${d}일 · ${f.names.join(', ')} · -${won(f.amount)}`)}" d="M${x},${yB - t} C${x + L * 0.5},${yB - t} ${x1 - L * 0.6},${y1 - t} ${x1},${y1 - t} L${x1},${y1} C${x1 - L * 0.6},${y1} ${x + L * 0.5},${yB} ${x},${yB} Z"/>`;
      });
    });
    return s;
  }
  // labels for the biggest flows only; the rest are a tap away
  const labelled = [...layers.actual, ...layers.future].flatMap(({ d, flows }) => flows.map(f => ({ d, ...f, fut: d > M.tIdx || (d === M.tIdx && layers.future[d - 1].flows.includes(f)) })))
    .sort((a, b) => b.amount - a.amount).slice(0, 8);
  const labels = labelled.map(f => {
    const c = CAT[f.cat] || CAT.etc;
    const name = f.names.length > 1 ? `${c.name} ${f.names.length}건` : f.names[0];
    return f.type === 'in'
      ? `<text class="lab ${f.fut ? 'fut' : ''}" x="${X(f.d) - L}" y="${inTop - 5}">${esc(name.slice(0, 10))} +${man(f.amount)}</text>`
      : `<text class="lab ${f.fut ? 'fut' : ''}" x="${X(f.d) + L}" y="${outBot + 13}" text-anchor="end">${esc(name.slice(0, 10))} -${man(f.amount)}</text>`;
  }).join('');
  const ticks = days.map(x => {
    const wd = new Date(`${curMonth}-${pad(x.d)}T00:00:00`).getDay();
    return `<text class="tick ${wd === 0 ? 'sun' : ''} ${x.d === M.tIdx ? 'now' : ''}" x="${X(x.d)}" y="${axisY + 14}" text-anchor="middle">${x.d}</text>` +
      (x.risk ? `<g transform="translate(${X(x.d) - 7},${axisY - 15})" data-info="${esc(`${m}월 ${x.d}일 · 예상 잔액 ${signed(x.bal)}`)}"><svg width="14" height="14" viewBox="0 0 16 16">${riskSvg.replace(/<\/?svg[^>]*>/g, '')}</svg></g>` : '');
  }).join('');
  const pastClipW = Math.max(0, Math.min(W, tX) - 0);
  const svg = `<svg class="flow" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${m}월 날짜별 수입·지출 흐름">
    <defs><clipPath id="cpPast"><rect x="0" y="0" width="${pastClipW}" height="${H}"/></clipPath><clipPath id="cpFut"><rect x="${tX}" y="0" width="${Math.max(0, W - tX)}" height="${H}"/></clipPath></defs>
    ${days.map(x => x.d % 2 ? '' : `<rect class="band" x="${padL + (x.d - 1) * dayW}" y="0" width="${dayW}" height="${axisY}"/>`).join('')}
    <line class="axis" x1="${padL}" x2="${W - padR}" y1="${axisY}" y2="${axisY}"/>
    <text class="lane" x="8" y="${inTop + 12}">수입</text><text class="lane" x="8" y="${yc + 4}">잔액</text><text class="lane" x="8" y="${outBot - 4}">지출</text>
    <g clip-path="url(#cpPast)"><path class="river ghost" d="${riverPath(d => M.D[d].gbal, 1, N)}"/></g>
    ${ribbons(layers.ghost, d => M.D[d].gbal, 'ghost')}
    <g clip-path="url(#cpPast)"><path class="river real" d="${riverPath(d => M.D[d].bal, 1, N)}"/></g>
    <g clip-path="url(#cpFut)"><path class="river fut" d="${riverPath(d => M.D[d].bal, 1, N)}"/></g>
    ${M.minBal < 0 ? `<path class="river negb" d="${riverPath(d => M.D[d].bal, 1, N, true)}"/>` : ''}
    ${ribbons(layers.future, d => M.D[d].bal, 'fut')}
    ${ribbons(layers.actual, d => M.D[d].bal, 'real')}
    <line class="zero" x1="${padL}" x2="${W - padR}" y1="${yc}" y2="${yc}"/>
    ${labels}${ticks}
    <text class="endbal ${M.end < 0 ? 'neg' : ''}" x="${W - padR + 6}" y="${yc + 4}">${M.end < 0 ? '-' : ''}${man(M.end)}</text>
    ${M.tIdx >= 1 && M.tIdx <= N ? `<line class="today" x1="${tX}" x2="${tX}" y1="4" y2="${axisY}"/><text class="todaytxt" x="${tX + 4}" y="${yc - 6 - half(M.D[M.tIdx].bal)}">오늘</text>` : ''}
  </svg>`;
  const catsUsed = [...new Set(Object.values(layers).flatMap(l => l.flatMap(x => x.flows.map(f => f.cat))))];
  $('#tab-flow').innerHTML = `
    <section class="summary flowsum">
      <div class="label">${scope}${m}월 수입·지출 흐름</div>
      <div class="fs">
        <div><span>수입</span><b class="num pos">+${won(M.inActual)}</b><em class="num">계획 ${won(M.inPlan)}</em></div>
        <div><span>지출</span><b class="num">-${won(M.outActual)}</b><em class="num">계획 ${won(M.outPlan)}</em></div>
        <div><span>예상 월말</span><b class="num ${M.end < 0 ? 'neg' : ''}">${signed(M.end)}</b><em class="num">월초 ${won(M.start)}</em></div>
      </div>
    </section>
    <div class="flowwrap" id="flowWrap">${svg}</div>
    <p class="flowinfo" id="flowInfo">띠를 누르면 어떤 내역인지 보여줘요. 같은 날 같은 카테고리는 한 줄기로 묶었어요.</p>
    <div class="flowlegend">
      <span><i class="sw-real"></i>실제</span><span><i class="sw-ghost"></i>지난 계획</span><span><i class="sw-fut"></i>남은 계획</span><span class="lg-r">${riskSvg}잔액 부족 예상</span>
    </div>
    <div class="flowcats">${catsUsed.map(c => `<span><i style="background:${CAT[c].color}"></i>${CAT[c].name}</span>`).join('')}</div>`;
  const wrap = $('#flowWrap');
  requestAnimationFrame(() => { wrap.scrollLeft = Math.max(0, tX - wrap.clientWidth * 0.45); });
  wrap.onclick = e => { const el = e.target.closest('[data-info]'); if (el) { $('#flowInfo').textContent = el.dataset.info; wrap.querySelectorAll('.pick').forEach(p => p.classList.remove('pick')); el.classList.add('pick'); } };
}

/* ---------- books popover (⋯) ---------- */
let popOpen = false;
function renderPop() {
  const pop = $('#pop');
  pop.hidden = !popOpen;
  $('#menuBtn').classList.toggle('on', popOpen);
  if (!popOpen) return;
  const cnt = {}; db.tx.forEach(t => cnt[t.book] = (cnt[t.book] || 0) + 1);
  const multi = db.books.length > 1;
  pop.innerHTML = `<div class="pop-h">보여줄 가계부</div>
    ${multi ? `<button class="pi" data-bk="all"><span class="box ${db.view.length === db.books.length ? 'on' : ''}" style="--c:var(--ink)"></span><span class="pn">전체</span></button>` : ''}
    ${db.books.map(b => `<button class="pi" data-bk="${b.id}"><span class="box ${db.view.includes(b.id) ? 'on' : ''}" style="--c:${b.color}"></span><span class="pn">${esc(b.name)}</span><span class="pc num">${cnt[b.id] || 0}</span></button>`).join('')}
    <div class="pop-sep"></div>
    <button class="pi" id="popBooks"><span class="pn">${multi ? '가계부 편집' : '＋ 가계부 추가'}</span></button>
    <button class="pi" id="popSettings"><span class="pn">설정</span></button>`;
}

/* ---------- appearance: color theme + app icon ---------- */
const MUTED = { food: '#A99891', cafe: '#8E7B74', mart: '#8AAEAE', shop: '#8B90A0', trans: '#718DA4', home: '#7584A2', sub: '#909BB4',
  health: '#74A1A8', fun: '#A3B3BF', travel: '#5F8E95', edu: '#6F7E81', gift: '#B09A9F', xfer: '#9E9FA0', income: '#5B7BA6', etc: '#8F8F8F' };
const THEMES = {
  classic: { name: '클래식', l: ['#03468F', '#E3EAF3'], d: ['#7FA6DE', '#16233A'], cats: MUTED,
    books: ['#03468F', '#A99891', '#74A1A8', '#7584A2', '#8AAEAE', '#718DA4', '#6F7E81', '#909BB4'],
    // 빨간색 대신 쓰는 색 (경고·삭제·일요일·잔액 부족)
    vars: { l: { '--danger': '#006781', '--risk': '#006781', '--sun': '#006781', '--income': '#03468F', '--hide': '#7584A2', '--sw': '#718DA4', '--river': '#CBD6DD' },
            d: { '--danger': '#4FA9BE', '--risk': '#4FA9BE', '--sun': '#4FA9BE', '--income': '#7FA6DE', '--hide': '#8B96B4', '--sw': '#8FAAC0', '--river': '#2A3540' } } },
  green:  { name: '초록', l: ['#0E7A68', '#DDF0EB'], d: ['#3CC3A8', '#163A32'] },
  blue:   { name: '파랑', l: ['#2563C9', '#E1EBFA'], d: ['#6FA4F5', '#172A47'] },
  purple: { name: '보라', l: ['#6D4AC4', '#ECE6FA'], d: ['#A890F0', '#2A2245'] },
  pink:   { name: '핑크', l: ['#C23A73', '#F9E3EC'], d: ['#F07AAA', '#3F1E2D'] },
  orange: { name: '주황', l: ['#C8601A', '#FBEADC'], d: ['#F29A5A', '#3D2716'] },
  mono:   { name: '모노', l: ['#1F2421', '#E6E9E6'], d: ['#E4E8E5', '#2C322F'] },
};
const MODES = { system: '자동', light: '밝게', dark: '어둡게' };
const ICONS = { white: '흰 바탕 원화', snap: '찰칵', won: '원화', pig: '돼지', money: '돈주머니', book: '수첩', clover: '네잎클로버', sky: '노을 찰칵', peach: '복숭아 원화' };
function applyAppearance() {
  const th = THEMES[db.theme] || THEMES.classic;
  // category + book colours follow the theme; books keep their slot in the palette
  CATS.forEach(c => { c.color0 ||= c.color; c.icon0 ||= c.icon; c.color = (db.catColors && db.catColors[c.id]) || (th.cats && th.cats[c.id]) || c.color0; c.icon = (db.catIcons && db.catIcons[c.id]) || c.icon0; });
  const oldPal = [...BOOK_COLORS], newPal = th.books || BOOK_COLORS_BRIGHT;
  newPal.forEach((c, i) => BOOK_COLORS[i] = c);
  db.books.forEach(b => { const i = oldPal.indexOf(b.color) >= 0 ? oldPal.indexOf(b.color) : BOOK_COLORS_BRIGHT.indexOf(b.color); if (i >= 0) b.color = newPal[i]; });
  let st = document.getElementById('themeStyle');
  if (!st) { st = document.createElement('style'); st.id = 'themeStyle'; document.body.append(st); }
  const ex = m => Object.entries((th.vars && th.vars[m]) || {}).map(([k, v]) => `${k}:${v};`).join('');
  const v = ([a, b], m) => `--accent:${a};--accent-soft:${b};${ex(m)}`;
  st.textContent = `:root{${v(th.l, 'l')}} @media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${v(th.d, 'd')}}} :root[data-theme="dark"]{${v(th.d, 'd')}}`;
  const root = document.documentElement;
  if (db.mode === 'light' || db.mode === 'dark') root.setAttribute('data-theme', db.mode);
  else if (db.modeSet) root.removeAttribute('data-theme');
  const icon = ICONS[db.appIcon] ? db.appIcon : 'white';
  document.querySelectorAll('link[rel="apple-touch-icon"], link[rel="icon"]').forEach(l => { l.href = `icons/${icon}-${l.rel === 'icon' ? 512 : 180}.png`; });
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = th.l[0];
}
const standalone = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
function appearanceHtml() {
  const icon = ICONS[db.appIcon] ? db.appIcon : 'white';
  return `
    <div class="sec"><h3>앱 아이콘</h3>
      <div class="icongrid">${Object.entries(ICONS).map(([id, n]) => `<button data-icon="${id}" class="${id === icon ? 'on' : ''}"><img src="icons/${id}-180.png" alt="">${n}</button>`).join('')}</div>
      <p class="note" style="margin-top:8px">${standalone
        ? '아이콘을 고른 뒤 Safari 공유 버튼 → "홈 화면에 추가"를 다시 하면 새 아이콘으로 설치돼요. 이미 추가한 아이콘은 길게 눌러 지우고 다시 추가해 주세요.'
        : '홈 화면 아이콘은 이 앱을 내 웹 주소에 올려서 설치했을 때 적용돼요. 지금처럼 Claude 링크로 열면 홈 화면에 Claude 아이콘이 보여요.'}</p></div>
    <div class="sec"><h3>색깔 테마</h3>
      <div class="themegrid">${Object.entries(THEMES).map(([id, t]) => `<button data-theme-pick="${id}" class="${(db.theme || 'classic') === id ? 'on' : ''}"><span class="tsw"><i style="background:${t.l[0]}"></i><i style="background:${t.d[0]}"></i></span>${t.name}</button>`).join('')}</div>
      <div class="seg3" style="margin-top:10px">${Object.entries(MODES).map(([id, n]) => `<button data-mode="${id}" class="${(db.mode || 'system') === id ? 'on' : ''}">${n}</button>`).join('')}</div></div>`;
}
function wireAppearance(root, redraw) {
  const after = () => { save(); applyAppearance(); render(); redraw(); };
  root.querySelectorAll('[data-icon]').forEach(b => b.onclick = () => { db.appIcon = b.dataset.icon; after(); toast(`${ICONS[db.appIcon]} 아이콘으로 바꿨어요`); });
  root.querySelectorAll('[data-theme-pick]').forEach(b => b.onclick = () => { db.theme = b.dataset.themePick; after(); });
  root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { db.mode = b.dataset.mode; db.modeSet = true; after(); });
}

/* ---------- statement files: loaders + import flow ---------- */
const LIBURL = p => new URL(p, location.href).href;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('불러오기 실패: ' + src)); }; document.head.append(s); }); }
let xlsxReady = null, pdfReady = null;
function needXLSX() {
  if (window.XLSX) return Promise.resolve();
  return xlsxReady ||= loadScript(LIBURL('lib/xlsx.full.min.js'))
    .catch(() => loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'))
    .catch(e => { xlsxReady = null; throw e; });
}
function needPDF() {
  if (window.pdfjsLib) return Promise.resolve();
  return pdfReady ||= loadScript(LIBURL('lib/pdf.min.js'))
    .catch(() => loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'))
    .then(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = LIBURL('lib/pdf.worker.min.js'); })
    .catch(e => { pdfReady = null; throw e; });
}
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
  catch (e) { return new TextDecoder('euc-kr').decode(buf); }                // 은행 CSV는 EUC-KR인 경우가 많아요
}
function askPdfPassword(again) {
  return new Promise(res => {
    let done = false;
    const sh = openSheet('PDF 비밀번호', `<p class="hint">${again ? '비밀번호가 맞지 않아요. 다시 입력해 주세요.' : '잠긴 거래내역서예요. 발급할 때 정한 비밀번호(보통 생년월일 6자리)를 입력해 주세요.'}</p>
      <div class="field"><input class="inp" type="password" id="pdfPw" autocomplete="off"></div>`, `<button class="btn pri" id="pdfGo">열기</button>`, () => { if (!done) res(null); });
    const go = () => { done = true; const v = sh.querySelector('#pdfPw').value; closeSheet(); res(v); };
    sh.querySelector('#pdfGo').onclick = go;
    sh.querySelector('#pdfPw').onkeydown = e => { if (e.key === 'Enter') go(); };
    setTimeout(() => sh.querySelector('#pdfPw').focus(), 300);
  });
}
async function pdfLines(buf) {
  await needPDF();
  const task = pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false });
  task.onPassword = (update, reason) => askPdfPassword(reason === 2).then(pw => pw === null ? task.destroy() : update(pw));
  const doc = await task.promise;
  const lines = []; let off = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
    const its = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ x: it.transform[4], y: off + vp.height - it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8, s: it.str }))
      .sort((a, b) => a.y - b.y);
    its.forEach(it => {
      const ln = lines.find(l => l.y > off && Math.abs(l.y - it.y) < Math.max(2.5, it.h * 0.4));
      if (ln) ln.items.push(it); else lines.push({ y: it.y, items: [it] });
    });
    off += vp.height + 40;
  }
  lines.sort((a, b) => a.y - b.y);
  return lines;
}
async function runFileImport(files) {
  let cancelled = false;
  const sh = openSheet('거래내역 파일 읽는 중', `<div class="prog"><i id="pg"></i></div><p class="hint" id="pgMsg">파일을 여는 중…</p>`, '', () => { cancelled = true; });
  const pg = sh.querySelector('#pg'), msg = sh.querySelector('#pgMsg');
  const found = [], raws = [], fails = [];
  const opts = { ref: today, rules: db.rules };
  for (let i = 0; i < files.length; i++) {
    const f = files[i], name = f.name || '파일', ext = (name.split('.').pop() || '').toLowerCase();
    msg.textContent = `${i + 1} / ${files.length} · ${name}`;
    pg.style.width = `${(i / files.length) * 100}%`;
    try {
      const buf = await f.arrayBuffer();
      let tx = [];
      if (ext === 'pdf' || f.type === 'application/pdf') {
        const lines = await pdfLines(buf);
        const table = pdfLinesToRows(lines);
        tx = (table && tableToTx(table, { ...opts, joinWrapped: true })) || [];
        if (!tx.length) tx = parseRows(lines.map(l => ({ text: [...l.items].sort((a, b) => a.x - b.x).map(x => x.s).join(' '), conf: 100 })), opts);
        raws.push(`[${name}]\n` + (table || lines.map(l => l.items.map(x => x.s))).slice(0, 40).map(r => r.join(' | ')).join('\n'));
      } else {
        await needXLSX();
        const wb = ext === 'csv' || ext === 'txt' || f.type === 'text/csv' ? XLSX.read(decodeText(buf), { type: 'string', raw: true }) : XLSX.read(buf, { type: 'array' });
        wb.SheetNames.forEach(sn => {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
          const t = tableToTx(rows, opts);
          if (t) tx.push(...t);
          raws.push(`[${name} · ${sn}]\n` + rows.slice(0, 40).map(r => r.join(' | ')).join('\n'));
        });
      }
      if (!tx.length) fails.push(name);
      tx.forEach(t => found.push({ ...t, img: i }));
    } catch (err) {
      console.error(err);
      if (cancelled) return;
      fails.push(`${name} (${/password|Password/.test(err && err.name + err.message) ? '비밀번호 필요' : '읽을 수 없는 형식'})`);
    }
    if (cancelled) return;
  }
  pg.style.width = '100%';
  reviewSheet(found, [], raws, fails);
}

/* ---------- iCloud sync (file based) ----------
   Every saved item carries u = last change time; deletions are kept in db.del {id: time}.
   Two devices exchange one JSON file through iCloud Drive and merge item by item (newest wins). */
const SYNC_NAME = '찰칵가계부-동기화.json';
let lastHash = new Map();
const itemsAll = () => [...db.tx, ...(db.plans || []), ...db.books].filter(x => !x.sample);
const strip = x => { const { u, ...rest } = x; return JSON.stringify(rest); };
function rehash() { lastHash = new Map(itemsAll().map(x => [x.id, strip(x)])); }
function stampChanges() {
  const now = Date.now(), seen = new Set();
  db.del ||= {};
  itemsAll().forEach(x => {
    seen.add(x.id);
    const h = strip(x);
    if (lastHash.get(x.id) !== h) { x.u = now; lastHash.set(x.id, h); }
    if (db.del[x.id]) delete db.del[x.id];
  });
  [...lastHash.keys()].forEach(id => { if (!seen.has(id)) { db.del[id] = now; lastHash.delete(id); } });
}
function syncPayload() {
  return { app: 'chalkak', v: 3, exportedAt: Date.now(), tx: db.tx.filter(t => !t.sample), plans: (db.plans || []).filter(t => !t.sample),
    books: db.books.filter(b => !b.sample), rules: db.rules, startBal: db.startBal, catColors: db.catColors || {}, catIcons: db.catIcons || {}, del: db.del || {} };
}
function mergeIn(d) {
  if (!d || !Array.isArray(d.tx)) throw new Error('형식이 맞지 않아요');
  clearSamples();
  const del = { ...(db.del || {}) };
  Object.entries(d.del || {}).forEach(([k, v]) => { del[k] = Math.max(del[k] || 0, v); });
  let added = 0, updated = 0, removed = 0;
  const merge = (local, remote) => {
    const map = new Map(local.map(x => [x.id, x]));
    (remote || []).forEach(r => {
      const l = map.get(r.id);
      if (!l) { map.set(r.id, r); added++; }
      else if ((r.u || 0) > (l.u || 0)) { map.set(r.id, r); if (strip(r) !== strip(l)) updated++; }
    });
    return [...map.values()].filter(x => { const gone = del[x.id] && del[x.id] >= (x.u || 0); if (gone) removed++; return !gone; });
  };
  const before = new Set(db.books.map(b => b.id));
  db.tx = merge(db.tx, d.tx);
  const a0 = added; db.plans = merge(db.plans || [], d.plans); const planAdded = added - a0;
  db.books = merge(db.books, d.books);
  db.books.forEach(b => { if (!before.has(b.id)) db.view.push(b.id); });
  db.rules = { ...(d.rules || {}), ...db.rules };
  db.startBal = { ...(d.startBal || {}), ...db.startBal };
  db.catColors = { ...(d.catColors || {}), ...(db.catColors || {}) };
  db.catIcons = { ...(d.catIcons || {}), ...(db.catIcons || {}) };
  db.del = del;
  fixBooks();
  rehash();
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {}
  return { added, updated, removed, planAdded };
}
function pendingChanges() {
  const t = db.lastExport || 0;
  return itemsAll().filter(x => (x.u || 0) > t).length + Object.values(db.del || {}).filter(v => v > t).length;
}
const ago = ts => { if (!ts) return '아직 안 함'; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
async function exportSync() {
  const json = JSON.stringify(syncPayload());
  const file = new File([json], SYNC_NAME, { type: 'application/json' });
  if (!standalone) { copyText(json, '동기화 코드를 복사했어요. iCloud 메모에 붙여 두고 다른 기기에서 "백업 코드로 복원"에 붙여넣어 주세요'); db.lastExport = Date.now(); save(); return; }
  const done = () => { db.lastExport = Date.now(); save(); render(); if (sheetEl && sheetEl.sh.querySelector('#syncSec')) renderSettings(sheetEl.sh.querySelector('.bd')); };
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });             // 공유 시트 → "파일에 저장" → iCloud Drive
      done(); toast('저장했어요. 다른 기기에서 불러오면 합쳐져요'); return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = SYNC_NAME;
    document.body.append(a); a.click(); a.remove();
    done(); toast('동기화 파일을 내려받았어요');
  } catch (e) { copyText(json, '동기화 코드를 복사했어요'); }
}
function importSync(file) {
  file.text().then(txt => {
    const r = mergeIn(JSON.parse(txt));
    db.lastImport = Date.now(); save(); render();
    const parts = [r.added && `새로 ${r.added}건`, r.updated && `바뀐 ${r.updated}건`, r.removed && `지운 ${r.removed}건`].filter(Boolean);
    toast(parts.length ? `합쳤어요 · ${parts.join(' · ')}` : '이미 같은 내용이에요');
    if (sheetEl && sheetEl.sh.querySelector('#syncSec')) renderSettings(sheetEl.sh.querySelector('.bd'));
  }).catch(() => toast('찰칵 가계부 동기화 파일이 아니에요'));
}
function syncHtml() {
  const n = pendingChanges();
  return `<div class="sec" id="syncSec"><h3>iCloud 동기화 (아이폰 ↔ 아이패드)</h3>
    <div class="list">
      <button id="syncOut"><span>iCloud에 저장하기</span><span class="x">${n ? `바뀐 내용 ${n}건` : ago(db.lastExport)}</span></button>
      <button id="syncIn"><span>iCloud에서 불러와 합치기</span><span class="x">${ago(db.lastImport)}</span></button>
    </div>
    <p class="note" style="margin-top:10px">① 이 기기에서 <b>저장하기</b> → 공유 창에서 <b>"파일에 저장"</b> → iCloud Drive에 저장 (같은 이름이면 "대치")<br>
    ② 다른 기기에서 <b>불러와 합치기</b> → iCloud Drive의 <b>${SYNC_NAME}</b> 선택<br>
    두 기기에서 따로 고친 내용도 항목별로 더 최근 것으로 합쳐지고, 지운 내역은 다른 기기에서도 지워져요. 기기를 바꿔 쓰기 전에 저장 → 불러오기를 한 번씩 해 주세요.</p></div>`;
}
function wireSync(root) {
  root.querySelector('#syncOut').onclick = exportSync;
  root.querySelector('#syncIn').onclick = () => { $('#file3').value = ''; $('#file3').click(); };
}

/* ---------- 카테고리 색 직접 고르기 ---------- */
const EMOJIS = ['🍚', '🍜', '🍔', '🍕', '🍣', '🥗', '🍗', '🥐', '☕', '🧋', '🍰', '🍺', '🛒', '🏪', '🧺', '🛍️', '👗', '👟', '💄', '🚌', '🚇', '🚕', '🚗', '⛽', '🏠', '💡', '📱', '📺', '🎧', '💊', '🏥', '💪', '🎬', '🎮', '🎨', '🎵', '✈️', '🏖️', '🏨', '📚', '✏️', '🎓', '🎁', '💐', '💌', '🔁', '🏦', '💳', '💰', '💵', '🐶', '🐱', '👶', '💇', '🧾', '📦', '⭐', '❤️'];
// 고르는 색 20개 (5개씩 4줄) — 가계부 색·카테고리 색 공통
const SWATCHES = ['#03468F', '#A99891', '#74A1A8', '#7584A2', '#909BB4', '#5F8E95', '#B09A9F', '#5B7BA6', '#006781', '#B9C8D0',
  '#C9B8B1', '#5E6B8C', '#E2703A', '#C2477A', '#2F7DC4', '#6B6FD1', '#D04545', '#D69A1F', '#1F9AA6', '#4E8A3E'];
function catColorsHtml() {
  const custom = Object.keys(db.catColors || {}).length + Object.keys(db.catIcons || {}).length;
  return `<div class="sec"><h3>카테고리 아이콘 · 색</h3>
    <div class="catcolors">${CATS.map(c => `<button data-catcolor="${c.id}"><span class="ccsw" style="background:${c.color}"></span><span class="ccn">${c.icon} ${c.name}</span>${(db.catColors && db.catColors[c.id]) || (db.catIcons && db.catIcons[c.id]) ? '<span class="ccmark">변경</span>' : ''}</button>`).join('')}</div>
    ${custom ? `<button class="txtbtn" id="ccReset" style="margin-top:8px;padding-left:0">아이콘·색 모두 기본으로 되돌리기</button>` : ''}</div>`;
}
function wireCatColors(root) {
  root.querySelectorAll('[data-catcolor]').forEach(b => b.onclick = () => catColorSheet(b.dataset.catcolor));
  const r = root.querySelector('#ccReset');
  if (r) r.onclick = () => { db.catColors = {}; db.catIcons = {}; save(); applyAppearance(); render(); renderSettings(root); toast('카테고리 아이콘과 색을 되돌렸어요'); };
}
function catColorSheet(id) {
  const c = CAT[id];
  const sh = openSheet(`${c.name} 꾸미기`, `
    <div class="field"><label>아이콘</label>
      <div class="emgrid">${EMOJIS.map(e => `<button data-em="${e}" class="${e === c.icon ? 'on' : ''}">${e}</button>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:10px;align-items:center"><input class="inp" id="emIn" placeholder="다른 이모지 입력" maxlength="8" style="flex:1"><button class="btn" id="emSet" style="flex:none">적용</button><button class="btn" id="emDef" style="flex:none">기본</button></div></div>
    <div class="field" style="margin-top:6px"><label>색</label>
    <div class="swgrid">${SWATCHES.map(col => `<button data-col="${col}" class="${col.toLowerCase() === c.color.toLowerCase() ? 'on' : ''}" style="background:${col}" aria-label="${col}"></button>`).join('')}</div>
    </div>
    <label class="chk" style="margin-top:12px"><input type="color" id="ccPick" value="${c.color}" style="width:44px;height:32px;border:0;background:none;padding:0"> 직접 고르기</label>`,
    `<button class="btn" id="ccDef">테마 기본 색</button><button class="btn pri" id="ccDone">완료</button>`);
  const set = col => {
    (db.catColors ||= {})[id] = col; if (!col) delete db.catColors[id];
    save(); applyAppearance(); render();
    sh.querySelectorAll('[data-col]').forEach(x => x.classList.toggle('on', x.dataset.col === col));
  };
  sh.querySelectorAll('[data-col]').forEach(b => b.onclick = () => set(b.dataset.col));
  const setIcon = em => {
    (db.catIcons ||= {})[id] = em; if (!em) delete db.catIcons[id];
    save(); applyAppearance(); render();
    sh.querySelectorAll('[data-em]').forEach(x => x.classList.toggle('on', x.dataset.em === CAT[id].icon));
    sh.querySelector('.hd h2').textContent = `${CAT[id].name} 꾸미기`;
  };
  sh.querySelectorAll('[data-em]').forEach(b => b.onclick = () => setIcon(b.dataset.em));
  sh.querySelector('#emSet').onclick = () => { const raw = sh.querySelector('#emIn').value.trim(); let v; try { v = [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(raw)][0]?.segment; } catch (e) { v = Array.from(raw).slice(0, 2).join(''); } if (v) setIcon(v); };
  sh.querySelector('#emDef').onclick = () => setIcon(null);
  sh.querySelector('#ccPick').oninput = e => set(e.target.value.toUpperCase());
  sh.querySelector('#ccDef').onclick = () => { set(null); settingsSheet(); };
  sh.querySelector('#ccDone').onclick = () => settingsSheet();
}

/* ---------- 가계부 색 고르기 ---------- */
function bookColorSheet(id) {
  const b = bookOf(id);
  const pal = SWATCHES;
  const sh = openSheet(`${esc(b.name)} 색`, `
    <div class="swgrid">${pal.map(col => `<button data-col="${col}" class="${col.toLowerCase() === b.color.toLowerCase() ? 'on' : ''}" style="background:${col}" aria-label="${col}"></button>`).join('')}</div>
    <label class="chk" style="margin-top:12px"><input type="color" id="bcPick" value="${b.color}" style="width:44px;height:32px;border:0;background:none;padding:0"> 직접 고르기</label>`,
    `<button class="btn pri" id="bcDone">완료</button>`);
  const set = col => { b.color = col; save(); render(); sh.querySelectorAll('[data-col]').forEach(x => x.classList.toggle('on', x.dataset.col === col)); };
  sh.querySelectorAll('[data-col]').forEach(x => x.onclick = () => set(x.dataset.col));
  sh.querySelector('#bcPick').oninput = e => set(e.target.value.toUpperCase());
  sh.querySelector('#bcDone').onclick = () => booksSheet();
}
