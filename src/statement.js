/*STATEMENT_START*/
/* ---------- 거래내역 파일 (PDF · 엑셀 · CSV) → 거래 목록 ---------- */
const HDR = {
  date: /^(거래일시|거래일자|거래일|일시|일자|날짜|이용일시|이용일자|이용일|승인일시|승인일자|결제일|사용일|사용일시|date)$/,
  time: /^(거래시간|시간|이용시간|승인시간|time)$/,
  desc: /^(적요|내용|거래내용|거래처|가맹점|가맹점명|이용가맹점|이용하신곳|사용처|기재내용|받는분|보낸분|받는분보낸분|상대방|거래대상|내역|description)$/,
  memo: /^(메모|비고|통장표시|통장메모|내통장표시|받는분통장표시)$/,
  type: /^(거래유형|거래구분|구분|입출금구분|입출구분|유형|거래종류)$/,
  out: /^(출금|출금액|출금금액|찾으신금액|지출|지출액|이용금액|결제금액|승인금액|사용금액|withdrawal)$/,
  in: /^(입금|입금액|입금금액|맡기신금액|수입|수입액|deposit)$/,
  amt: /^(거래금액|금액|거래액|amount)$/,
  cat: /^(카테고리|분류|업종|소비분류|category)$/,
  bal: /^(잔액|거래후잔액|거래후잔고|잔고|balance)$/,
};
const hnorm = s => String(s ?? '').replace(/[\s()\[\]/·.\-_:]/g, '').toLowerCase();

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const cols = {};
    rows[i].forEach((c, j) => {
      const h = hnorm(c);
      if (!h || h.length > 12) return;
      for (const [k, rx] of Object.entries(HDR)) if (rx.test(h)) { if (k === 'desc') (cols.descAll ||= []).push(j); if (cols[k] === undefined) cols[k] = j; break; }
    });
    if (cols.date !== undefined && (cols.amt !== undefined || cols.out !== undefined || cols.in !== undefined)) return { row: i, cols };
  }
  return null;
}

function parseCellDate(v, ref) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) {                 // Excel serial date
    const ms = Math.round((v - 25569) * 864e5), d = new Date(ms);
    return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: (v % 1) ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : null };
  }
  const s = String(v).trim();
  let m = s.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/) || s.match(/^(20\d{2})(\d{2})(\d{2})(?!\d)/);
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(?!\d)/))) { y = 2000 + +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?(?![\d,])/))) { mo = +m[1]; d = +m[2]; y = mo > ref.getMonth() + 1 ? ref.getFullYear() - 1 : ref.getFullYear(); }
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const tm = s.slice(m.index + m[0].length).match(/(\d{1,2}):(\d{2})/);
  return { date: `${y}-${pad(mo)}-${pad(d)}`, time: tm ? `${pad(+tm[1])}:${tm[2]}` : null };
}
function parseMoney(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[원₩\s]/g, '');
  if (!/\d/.test(s)) return null;
  const neg = /^[-−(]/.test(s) || /\)$/.test(s);
  const n = parseFloat(s.replace(/[^0-9.]/g, ''));
  return isNaN(n) ? null : (neg ? -n : n);
}

// rows: array of arrays (cells). returns parsed transactions or null when no header could be found
const cell0 = t => (t.hint && t.hint !== '이체') ? t.hint : '';             // a real 카테고리 column in the file
function tableToTx(rows, opts = {}) {
  const ref = opts.ref || new Date();
  const h = findHeader(rows);
  if (!h) return null;
  const c = h.cols, out = [];
  // several description-like columns (적요 + 기재내용): use the one that varies most, e.g. 가맹점 name over "체크카드"
  if (c.descAll && c.descAll.length > 1) {
    const body = rows.slice(h.row + 1, h.row + 200);
    c.desc = c.descAll.map(j => [j, new Set(body.map(r => String(r[j] || '').trim()).filter(Boolean)).size]).sort((a, b) => b[1] - a[1])[0][0];
  }
  let last = null;
  for (let i = h.row + 1; i < rows.length; i++) {
    const r = rows[i];
    const cell = k => c[k] === undefined ? '' : r[c[k]];
    const dt = parseCellDate(cell('date'), ref);
    if (!dt) {
      // wrapped description line in a PDF: no date, only text in the description column
      if (last && opts.joinWrapped && c.desc !== undefined && r[c.desc] && r.filter(x => String(x || '').trim()).length === 1) last.name = (last.name + ' ' + String(r[c.desc]).trim()).trim();
      continue;
    }
    if (hnorm(cell('date')) && HDR.date.test(hnorm(cell('date')))) continue;   // repeated header on the next page
    let type = null, amount = null;
    const o = parseMoney(cell('out')), n = parseMoney(cell('in'));
    if (o) { type = o > 0 ? 'out' : 'in'; amount = Math.abs(o); }
    else if (n) { type = n > 0 ? 'in' : 'out'; amount = Math.abs(n); }
    else {
      const a = parseMoney(cell('amt'));
      if (!a) continue;
      const tt = String(cell('type') || '');
      const rawAmt = String(cell('amt') || '');
      if (/입금|수입|환불|취소|이자|캐시백/.test(tt)) type = 'in';
      else if (/출금|지출|결제|이체|송금|자동납부|카드/.test(tt)) type = 'out';
      else type = a < 0 ? 'out' : /^\s*\+/.test(rawAmt) ? 'in' : (opts.defaultIn ? 'in' : 'out');
      amount = Math.abs(a);
    }
    if (!amount) continue;
    let time = dt.time;
    if (!time && c.time !== undefined) { const tm = String(r[c.time] || '').match(/(\d{1,2}):(\d{2})/); if (tm) time = `${pad(+tm[1])}:${tm[2]}`; }
    const name = String(cell('desc') || cell('memo') || cell('type') || '').replace(/\s+/g, ' ').trim() || '(내용 없음)';
    const hint = String(cell('cat') || '').trim() || (/이체|송금/.test(String(cell('type') || '')) ? '이체' : '');
    const sec = (String(cell('date') || '').match(/\d{1,2}:\d{2}:(\d{2})/) || [])[1];
    last = { date: dt.date, time, sec: sec ? +sec : 0, name, amount: Math.round(amount), type, hint, typeTxt: String(cell('type') || '').replace(/\s/g, ''), memo: String(cell('memo') || '').trim(), conf: 100, dateGuessed: false };
    out.push(last);
  }
  const rules = opts.rules || {};
  out.forEach(t => { t.cat = String(cell0(t)).trim() ? guessCategory(t.name, t.hint, t.type, rules) : catFromStatement(t.name, t.typeTxt, t.type, rules); });
  return out;
}

// pdf text items of one document → table rows aligned to the header's columns
// lines: [{ y, items: [{ x, w, s }] }] top→bottom (y grows downward), pages concatenated
function pdfLinesToRows(lines) {
  const cellsOf = line => {
    const its = [...line.items].sort((a, b) => a.x - b.x), cells = [];
    its.forEach(it => {
      const prev = cells[cells.length - 1];
      if (prev && it.x - (prev.x + prev.w) < Math.max(4, (it.h || 8) * 0.6)) { prev.s += (it.x - (prev.x + prev.w) > 1.5 ? ' ' : '') + it.s; prev.w = it.x + it.w - prev.x; }
      else cells.push({ ...it });
    });
    return cells.filter(c => c.s.trim());
  };
  const rowsCells = lines.map(cellsOf);
  // header line: the one whose cells best match header keywords (allowing a header split over two lines)
  let best = -1, bestCols = null;
  for (let i = 0; i < Math.min(rowsCells.length, 80); i++) {
    const cand = [rowsCells[i]];
    if (rowsCells[i + 1]) cand.push(rowsCells[i].concat(rowsCells[i + 1]));
    for (const cells of cand) {
      const hd = findHeader([cells.map(c => c.s)]);
      if (hd) { best = i; bestCols = cells; break; }
    }
    if (best >= 0) break;
  }
  if (best < 0) return null;
  const heads = bestCols.filter(c => { const h = hnorm(c.s); return h && h.length <= 12 && Object.values(HDR).some(rx => rx.test(h)); })
    .map(c => ({ ...c, cx: c.x + c.w / 2 })).sort((a, b) => a.x - b.x);
  const data = rowsCells.slice(best + 1).map((cells, i) => ({ y: lines[best + 1 + i].y, cells }));
  // column boundary between two headers = the x where the fewest text cells sit (the gutter), so long names don't swallow the next column
  const cellsAll = data.flatMap(r => r.cells);
  const cov = x => cellsAll.reduce((n, c) => n + (x >= c.x && x <= c.x + c.w ? 1 : 0), 0);
  const cuts = heads.slice(0, -1).map((h, i) => {
    const a = Math.round(h.cx), b = Math.round(heads[i + 1].cx);
    let best = Infinity, run = [];
    for (let x = a; x <= b; x++) { const v = cov(x); if (v < best) { best = v; run = [x]; } else if (v === best && run[run.length - 1] === x - 1) run.push(x); }
    return run.length ? (run[0] + run[run.length - 1]) / 2 : (a + b) / 2;
  });
  const colOf = c => { const cx = c.x + c.w / 2; let j = 0; while (j < cuts.length && cx > cuts[j]) j++; return j; };
  const dateCol = heads.findIndex(h => HDR.date.test(hnorm(h.s)));
  const table = [heads.map(h => h.s)];
  // one record = a line with a date + the lines right under it (wrapped names, time on the next line) until the next date
  let rec = null, lastY = 0;
  const flush = () => { if (rec) table.push(rec.map(x => x.join(' ').trim())); rec = null; };
  data.forEach(({ y, cells }) => {
    const row = heads.map(() => []);
    cells.forEach(c => row[colOf(c)].push(c.s));
    const joined = row.map(x => x.join(' '));
    if (findHeader([joined])) { flush(); return; }                              // header repeated on the next page
    const isStart = parseCellDate(joined[dateCol], new Date()) !== null && !/^\d{1,2}:\d{2}/.test(joined[dateCol].trim());
    if (isStart) { flush(); rec = row; }
    else if (rec && y - lastY < 26) row.forEach((x, j) => rec[j].push(...x));
    else { flush(); return; }
    lastY = y;
  });
  flush();
  return table;
}
/*STATEMENT_END*/
if (typeof module !== 'undefined') module.exports = { tableToTx, pdfLinesToRows, findHeader, parseCellDate };
