/*PARSER_START*/
const pad2 = n => String(n).padStart(2, '0');
const CATS = [
  { id: 'food',   name: '식비',       icon: '🍚', color: '#E2703A', kw: ['식비','배달의민족','배민','요기요','쿠팡이츠','맥도날드','버거킹','롯데리아','kfc','맘스터치','김밥','분식','식당','치킨','피자','국밥','한식','중식','일식','초밥','고기','도시락','푸드','키친','반점','떡볶이','서브웨이','bhc','bbq','교촌'] },
  { id: 'cafe',   name: '카페·간식',  icon: '☕', color: '#A0673F', kw: ['카페','간식','커피','스타벅스','starbucks','이디야','메가커피','메가mgc','컴포즈','투썸','빽다방','폴바셋','할리스','블루보틀','베이커리','파리바게뜨','뚜레쥬르','배스킨','던킨','설빙','공차','디저트','제과'] },
  { id: 'mart',   name: '편의점·마트', icon: '🛒', color: '#3C9D5D', kw: ['편의점','마트','gs25','지에스25','cu','씨유','세븐일레븐','7-eleven','이마트','홈플러스','롯데마트','코스트코','노브랜드','다이소','하나로','킴스클럽','트레이더스','잡화'] },
  { id: 'shop',   name: '쇼핑',       icon: '🛍️', color: '#C2477A', kw: ['쇼핑','쿠팡','무신사','아트박스','네이버페이','교보핫트랙스','11번가','g마켓','지마켓','옥션','ssg','올리브영','29cm','지그재그','에이블리','오늘의집','alibaba','알리익스프레스','테무','temu','유니클로','자라','h&m','백화점','아울렛'] },
  { id: 'trans',  name: '교통',       icon: '🚌', color: '#2F7DC4', kw: ['교통','자동차','카카오t','택시','티머니','지하철','버스','코레일','ktx','srt','주유','칼텍스','sk에너지','s-oil','에쓰오일','현대오일','주차','하이패스','쏘카','타다','고속'] },
  { id: 'home',   name: '주거·통신',  icon: '🏠', color: '#6B6FD1', kw: ['주거','통신','skt','sk텔레콤','kt','lg유플러스','lgu','관리비','월세','전기','가스','수도','인터넷','알뜰폰'] },
  { id: 'sub',    name: '구독',       icon: '📺', color: '#8A55C9', kw: ['구독','넷플릭스','netflix','유튜브','youtube','스포티파이','spotify','디즈니','disney','멜론','지니','왓챠','티빙','웨이브','쿠팡와우','apple.com','애플','icloud','google','chatgpt','openai','claude','anthropic','네이버플러스'] },
  { id: 'health', name: '의료·건강',  icon: '💊', color: '#D04545', kw: ['의료','건강','약국','병원','의원','치과','한의원','안과','피부과','내과','정형외과','헬스','필라테스','요가'] },
  { id: 'fun',    name: '문화·여가',  icon: '🎬', color: '#D69A1F', kw: ['문화','여가','cgv','메가박스','롯데시네마','교보문고','yes24','알라딘','영풍문고','인터파크','티켓','노래방','pc방','볼링','전시','공연'] },
  { id: 'travel', name: '여행·숙박',  icon: '✈️', color: '#1F9AA6', kw: ['여행','숙박','호텔','에어비앤비','airbnb','대한항공','아시아나','제주항공','진에어','티웨이','아고다','agoda','야놀자','여기어때','부킹','booking','트립닷컴','펜션'] },
  { id: 'edu',    name: '교육',       icon: '📚', color: '#4E8A3E', kw: ['교육','학원','클래스101','인프런','패스트캠퍼스','유데미','udemy','강의','학교','등록금'] },
  { id: 'gift',   name: '경조·선물',  icon: '🎁', color: '#C25E9E', kw: ['경조','선물','기프티콘','카카오선물','꽃','축의','조의'] },
  { id: 'xfer',   name: '이체',       icon: '🔁', color: '#7C8794', kw: ['이체','송금','토스뱅크','계좌','atm','출금','카드대금','저축','적금','투자','증권'] },
  { id: 'income', name: '수입',       icon: '💰', color: '#1A9E74', kw: ['수입','입금','급여','월급','이자','캐시백','환급','용돈','보너스','정산'] },
  { id: 'etc',    name: '기타',       icon: '📦', color: '#8E8A84', kw: ['기타'] },
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));

function normName(s) { return String(s || '').toLowerCase().replace(/[\s·.,()\[\]\-_/|]+/g, ''); }

function guessCategory(name, hint, type, rules) {
  const n = normName(name);
  if (rules && rules[n]) return rules[n];
  // Category label printed on the screenshot (e.g. "14:32 | 식비") wins over keywords
  if (hint) {
    const h = normName(hint);
    for (const c of CATS) if (h.includes(normName(c.name)) || c.name.split('·').some(p => p.length > 1 && h.includes(p))) return c.id;
  }
  let best = null, bestLen = 0;
  for (const c of CATS) for (const k of c.kw) {
    const kk = normName(k);
    if (kk.length >= 2 && n.includes(kk) && kk.length > bestLen) { best = c.id; bestLen = kk.length; }
  }
  if (best) return best;
  if (type === 'in') return 'income';
  return 'etc';
}

function cleanOcr(t) {
  return String(t)
    .replace(/[−–—~]/g, '-')
    .replace(/[，]/g, ',')
    .replace(/[|│¦]/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
}

const RX = {
  ymdKo: /(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/,
  ymdDot: /^(?:(20\d{2})\s*[.\-/]\s*)?(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*\.?\s*(?:[(（]?\s*[월화수목금토일](?:요일)?\s*[)）]?)?$/,
  dayOnly: /^(\d{1,2})\s*일\s*[(（]?\s*[월화수목금토일]\s*(?:요일)?\s*[)）]?/,
  rel: /^(오늘|어제)(?:\s|$)/,
  monthHead: /^(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월(?:\s*[▾▼vV>›]?)?$/,
  amountWon: /([+\-])?\s*(\d{1,3}(?:[,.]\s?\d{3})+|\d{1,9})\s*(?:원|윈|웜|원\.)/g,
  amountBare: /([+\-])?\s*(\d{1,3}(?:,\d{3})+)\s*$/,
  time: /(?:^|\s)([01]?\d|2[0-3])\s*[:;]\s*([0-5]\d)(?=\s|$|\|)/,
  balance: /잔액|잔고|남은\s*금액/,
  skip: /^(이번\s*달|지난\s*달|총|합계|전체|더\s*보기|검색|필터|소비|지출|수입\s*$|입출금|내역|조회|최신순|오래된순)/,
};

function ymd(y, m, d) { return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
function inferYear(m, ref) { const cy = ref.getFullYear(); return m > ref.getMonth() + 1 ? cy - 1 : cy; }

function parseDateRow(t, ctx, ref) {
  let m;
  if ((m = t.match(RX.ymdKo)) && t.indexOf(m[0]) <= 2 && !/원/.test(t.slice(0, t.indexOf(m[0]) + m[0].length + 1))) {
    const mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const y = m[1] ? +m[1] : (ctx.year || inferYear(mo, ref));
    ctx.month = mo; return ymd(y, mo, d);
  }
  if ((m = t.match(RX.ymdDot))) {
    const mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const y = m[1] ? +m[1] : (ctx.year || inferYear(mo, ref));
    ctx.month = mo; return ymd(y, mo, d);
  }
  if ((m = t.match(RX.dayOnly))) {
    const d = +m[1]; if (d < 1 || d > 31) return null;
    const mo = ctx.month || ref.getMonth() + 1;
    const y = ctx.year || inferYear(mo, ref);
    return ymd(y, mo, d);
  }
  if ((m = t.match(RX.rel))) {
    const dt = new Date(ref); if (m[1] === '어제') dt.setDate(dt.getDate() - 1);
    return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }
  return null;
}

function stripName(s) {
  let t = s.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
  // drop OCR junk from round logo icons at the start: short non-Hangul tokens
  const parts = t.split(' ');
  while (parts.length > 1 && /^[^가-힣0-9]{1,2}$/.test(parts[0]) && !/^(cu|gs|kt|sk|lg)$/i.test(parts[0])) parts.shift();
  t = parts.join(' ');
  t = t.replace(/^[^가-힣A-Za-z0-9(]+/, '').replace(/[\s\-+:.,·]+$/, '').trim();
  return t;
}

// rows: [{text, y, h, x0, x1, conf}] sorted top→bottom (one visual line each)
function parseRows(rows, opts = {}) {
  const ref = opts.ref || new Date();
  const ctx = { month: null, year: null };
  const out = [];
  let curDate = null, last = null, pending = null;
  for (const row of rows) {
    const t = cleanOcr(row.text);
    if (!t) continue;
    let m;
    if ((m = t.match(RX.monthHead))) { ctx.month = +m[2]; if (m[1]) ctx.year = +m[1]; pending = null; continue; }
    const d = parseDateRow(t, ctx, ref);
    if (d) { curDate = d; last = null; pending = null; continue; }

    const isBal = RX.balance.test(t);
    // amount = the last "…원" on the row that isn't a balance figure
    let amt = null;
    if (!isBal) {
      RX.amountWon.lastIndex = 0; let mm, lastM = null;
      while ((mm = RX.amountWon.exec(t))) lastM = mm;
      if (!lastM && (mm = t.match(RX.amountBare))) lastM = Object.assign(mm, { index: t.lastIndexOf(mm[0]) });
      if (lastM) {
        const v = parseInt(lastM[2].replace(/[^0-9]/g, ''), 10);
        if (v > 0 && v < 1e10) amt = { v, sign: lastM[1] || '', idx: lastM.index };
      }
    }
    if (amt && !RX.skip.test(t)) {
      let name = stripName(t.slice(0, amt.idx));
      if (!name && pending) name = stripName(pending.text);
      const tm = name.match(RX.time); if (tm) name = stripName(name.replace(tm[0], ' '));
      if (!name) name = '(이름 확인)';
      last = {
        date: curDate, time: tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : null,
        name, amount: amt.v, type: amt.sign === '+' ? 'in' : 'out', hint: '',
        conf: row.conf ?? 100, dateGuessed: !curDate,
      };
      out.push(last); pending = null; continue;
    }
    // detail line under a transaction: time and/or category label, maybe balance
    if (last) {
      const tm = t.match(RX.time);
      if (tm && !last.time) last.time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
      const rest = t.replace(RX.time, ' ').replace(/잔액.*$/, '').replace(/\|/g, ' ').trim();
      if ((tm || isBal) && /[가-힣]{2}/.test(rest) && !last.hint) last.hint = rest;
      if (tm || isBal) continue;
    }
    if (!isBal && !RX.skip.test(t)) pending = { text: t };
  }
  const rules = opts.rules || {};
  for (const tx of out) tx.cat = guessCategory(tx.name, tx.hint, tx.type, rules);
  return out;
}

// Tesseract words → visual rows (group by vertical overlap)
function wordsToRows(words, minConf = 0) {
  const ws = words.filter(w => w.text && w.text.trim() && (w.confidence >= minConf || /\d/.test(w.text)))
    .map(w => ({ t: w.text.trim(), x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, c: w.confidence }))
    .sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const rows = [];
  for (const w of ws) {
    const cy = (w.y0 + w.y1) / 2, h = w.y1 - w.y0;
    let r = rows.find(r => Math.abs(r.cy - cy) < Math.max(6, Math.min(r.h, h) * 0.55));
    if (!r) { r = { cy, h, ws: [] }; rows.push(r); }
    r.ws.push(w); r.cy = r.ws.reduce((s, x) => s + (x.y0 + x.y1) / 2, 0) / r.ws.length; r.h = Math.max(r.h, h);
  }
  rows.sort((a, b) => a.cy - b.cy);
  return rows.filter(r => { const s = r.ws.map(w => w.t).join(''); const c = r.ws.reduce((a, w) => a + w.c, 0) / r.ws.length; return /\d/.test(s) || (s.length > 2 && c > 40) || (s.length > 0 && c > 75); }).map(r => {
    r.ws.sort((a, b) => a.x0 - b.x0);
    let text = '';
    r.ws.forEach((w, i) => { if (i) { const gap = w.x0 - r.ws[i - 1].x1; text += gap > r.h * 1.6 ? ' | ' : (gap < r.h * 0.55 && /[가-힣]$/.test(r.ws[i - 1].t) && /^[가-힣]/.test(w.t)) ? '' : ' '; } text += w.t; });
    return { text, y: r.cy, h: r.h, conf: r.ws.reduce((s, w) => s + w.c, 0) / r.ws.length };
  });
}

// ---- 거래내역 "표" 캡쳐 (토스뱅크 거래내역서 등): 거래일시 | 적요 | 거래유형 | 기관 | 계좌 | 금액 | 잔액 | 메모 ----
const TX_TYPES = ['체크카드결제', '체크카드결세', '카드결제', '프로모션입금', '펌뱅킹출금', '펌뱅킹입금', '오픈뱅킹', '이자입금', '자동이체', '자동납부', '타행이체', '이체출금', '이체입금', '출금', '입금', '결제', '송금', '환불'];
const BANKS = /^(토스뱅크|토스|하나은행|신한은행|국민은행|KB국민은행|우리은행|농협|NH농협|카카오뱅크|케이뱅크|기업은행|IBK기업은행|SC제일은행|씨티은행|새마을금고|우체국|수협|부산은행|대구은행|광주은행|경남은행|전북은행|제주은행|토스증권|미래에셋|키움증권|삼성증권)$/;
const DT_HEAD = /^\D{0,4}(20\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})\.?\s*(\d{1,2})\s*[:;.]?\s*(\d{2})(?:\s*[:;.]\s*(\d{2}))?/;
const isMoneyTok = s => /^[+\-−–~]?\s?(\d{1,3}([,.]\d{3})+|\d{1,6})$/.test(s.replace(/\s/g, ''));
const moneyVal = s => { const neg = /^[\-−–~]/.test(s.trim()); const n = parseInt(s.replace(/[^0-9]/g, ''), 10); return { v: isNaN(n) ? null : n, neg, plus: /^\+/.test(s.trim()) }; };
function cleanCellName(s) {
  return s.replace(/\s+/g, ' ').split(' ').filter(w => !/^[ㄱ-ㅎㅏ-ㅣ\[\]{}|_~`'"”“’‘]+$/.test(w)).join(' ')
    .replace(/\(\s*주\s*\)/g, '(주)').replace(/\s*\(\s*/g, ' (').replace(/\s*\)\s*/g, ') ').replace(/_\s*\d?$/, '').replace(/\s+/g, ' ').trim();
}
// category from the statement's 거래유형 + name (bank transfers vs card payments vs cashback/interest)
function catFromStatement(name, typeTxt, type, rules) {
  const n = normName(name);
  if (rules && rules[n]) return rules[n];
  const t = String(typeTxt || '');
  if (/캐시백|이자|복권|당첨|리워드|포인트/.test(name + t) && type === 'in') return 'income';
  if (/환전|계좌이체|퀵이체/.test(name)) return 'xfer';
  if (/결제|승인/.test(t)) return guessCategory(name, '', type, rules);
  if (/펌뱅킹|오픈뱅킹|이체|송금/.test(t)) return 'xfer';
  if (type === 'in' && /입금/.test(t)) { const g = guessCategory(name, '', type, rules); return g === 'etc' ? 'income' : g; }
  if (type === 'out' && /출금/.test(t)) { const g = guessCategory(name, '', type, rules); return g === 'etc' || g === 'income' ? 'xfer' : g; }
  const g = guessCategory(name, '', type, rules);
  return type === 'out' && g === 'income' ? 'xfer' : g;
}
function parseTableRows(rows, opts = {}) {
  const out = [];
  rows.forEach(row => {
    const t = String(row.text).replace(/[−–—]/g, '-');
    const m = t.match(DT_HEAD);
    if (!m) return;
    const [, y, mo, d, hh, mi] = m;
    if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +hh > 23 || +mi > 59) return;
    let cells = t.slice(m.index + m[0].length).split('|').map(c => c.trim()).filter(Boolean);
    // split cells further when the gap was too small to make a '|'
    cells = cells.flatMap(c => { if (TX_TYPES.includes(c.replace(/\s/g, ''))) return [c]; const k = TX_TYPES.find(x => c.replace(/\s/g, '').includes(x)) && TX_TYPES.find(x => c.includes(x)); if (!k) return [c]; const i = c.indexOf(k); return [c.slice(0, i), k, c.slice(i + k.length)].map(x => x.trim()).filter(Boolean); });
    const ti = cells.findIndex(c => TX_TYPES.some(x => c.replace(/\s/g, '') === x));
    const typeTxt = ti >= 0 ? cells[ti].replace(/\s/g, '').replace('결세', '결제') : '';
    // money: the last two money-looking cells after the type are 거래금액 and 거래후잔액; anything after is 메모
    const after = ti >= 0 ? cells.slice(ti + 1) : cells.slice(1);
    const mIdx = after.map((c, i) => isMoneyTok(c) ? i : -1).filter(i => i >= 0);
    if (!mIdx.length) return;
    let amtCell, balCell = null, memo = '';
    if (mIdx.length >= 2) { amtCell = after[mIdx[mIdx.length - 2]]; balCell = after[mIdx[mIdx.length - 1]]; memo = after.slice(mIdx[mIdx.length - 1] + 1).join(' '); }
    else { amtCell = after[mIdx[0]]; memo = after.slice(mIdx[0] + 1).join(' '); }
    const a = moneyVal(amtCell), b = balCell ? moneyVal(balCell) : null;
    if (!a.v) return;
    const nameCells = ti >= 0 ? cells.slice(0, ti) : cells.slice(0, 1);
    const name = cleanCellName(nameCells.join(' ')) || typeTxt || '(내용 확인)';
    let type = a.neg ? 'out' : a.plus ? 'in' : /입금|환불/.test(typeTxt) ? 'in' : /출금|이체|송금|오픈뱅킹|펌뱅킹/.test(typeTxt) ? 'out' : null;
    out.push({ date: `${y}-${pad2(mo)}-${pad2(d)}`, time: `${pad2(hh)}:${mi}`, sec: m[6] ? +m[6] : 0, name, amount: a.v, type, signKnown: a.neg || a.plus,
      bal: b && b.v !== null ? (b.neg ? -b.v : b.v) : null, typeTxt, memo: memo.replace(/[|]/g, ' ').trim(), conf: row.conf ?? 100, hint: typeTxt, dateGuessed: false });
  });
  // balance check: rows run newest → oldest, so amount = balance(this) − balance(next row). Fixes a lost minus sign or a misread digit.
  for (let i = 0; i < out.length; i++) {
    const r = out[i], nx = out[i + 1];
    if (nx && r.bal !== null && nx.bal !== null) {
      const dlt = r.bal - nx.bal;
      if (Math.abs(dlt) === r.amount) { r.type = dlt < 0 ? 'out' : 'in'; r.checked = true; }
      else if (dlt !== 0 && Math.abs(dlt) < 1e8 && String(Math.abs(dlt)).length === String(r.amount).length) { r.amount = Math.abs(dlt); r.type = dlt < 0 ? 'out' : 'in'; r.fixed = true; r.conf = Math.min(r.conf, 55); }
    }
    if (!r.type) r.type = 'out';
    if (!r.checked && !r.fixed) r.conf = Math.min(r.conf, 59);
  }
  const rules = opts.rules || {};
  out.forEach(r => { r.cat = catFromStatement(r.name, r.typeTxt, r.type, rules); });
  return out;
}
// pairs that cancel out (가승인 → 취소, 캐시백 → 용돈 통장으로 이동): same size, opposite direction, within 2 minutes
function markOffsets(list) {
  const secs = t => { const [h, m] = (t.time || '00:00').split(':').map(Number); return h * 3600 + m * 60 + (t.sec || 0); };
  list.forEach((a, i) => {
    if (a.offset) return;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.offset || b.date !== a.date || b.amount !== a.amount || b.type === a.type) continue;
      if (Math.abs(secs(a) - secs(b)) > 120) continue;
      const same = normName(a.name) === normName(b.name);
      const cash = /캐시백/.test(a.name + b.name) && /용돈|캐시백/.test(a.name) && /용돈|캐시백/.test(b.name);
      if (same || cash) { a.offset = b.offset = cash ? '캐시백 이동' : '승인 후 취소'; break; }
    }
  });
  return list;
}
/*PARSER_END*/
if (typeof module !== 'undefined') module.exports = { parseRows, wordsToRows, guessCategory, CATS, parseTableRows, markOffsets };
