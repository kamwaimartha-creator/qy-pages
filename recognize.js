'use strict';
/* 自動識別文字：自由格式（簡繁混雜、任意次序）→ 表單欄位。純函數，可在 Node 測試。
   parse(text, agencies) -> {fields, guests, filled[], confirm[]}；不儲存、不覆寫由 app.js 處理。 */
(function (root) {
const CN = {一:1,二:2,兩:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
const N = '(?:\\d+(?:\\.\\d+)?|[一二兩两三四五六七八九十])';
const num = s => s == null ? null : (CN[s] !== undefined ? CN[s] : Number(s));
const LABELS = {agency:'組團社',itinerary:'篩選行程',pickup:'接團地',endPlace:'完團地',
 departureDate:'出發日期',returnDate:'返程日期',remarks:'行程備註',routePeople:'線路人數',routePrice:'線路單價',
 simMethod:'流量卡收費方式',sim1Qty:'一日流量卡數量',sim1Price:'一日流量卡單價',
 sim2Qty:'兩日流量卡數量',sim2Price:'兩日流量卡單價',simMultiQty:'多日流量卡數量',
 simMultiPrice:'多日流量卡單價',adapterQty:'轉換插數量',insuranceMethod:'保險收費方式',
 insurancePeople:'保險人數',insuranceDays:'保險天數',insurancePrice:'保險單價',
 contractMethod:'合同收費方式',contractCopies:'合同份數',contractPrice:'合同單價',
 publicReceived:'公賬已收款',agencyCollect:'代收款',leavingFee:'離團費用',
 flyQty:'飛車數量',flyPrice:'飛車單價',nightQty:'夜遊數量',nightPrice:'夜遊單價',
 waxQty:'蠟像館數量',waxPrice:'蠟像館單價'};
for (const [p,pl] of [['hk','香港'],['zh','珠海']])
  Object.assign(LABELS,{[p+'HotelReq']:pl+'酒店要求',[p+'Diamond']:pl+'酒店鑽級',
   [p+'Double']:pl+'雙人間房數',[p+'Triple']:pl+'三人間／加床房數',
   [p+'Checkin']:pl+'入住日期',[p+'Checkout']:pl+'退房日期'});
for (const [p,pl] of [['disney','迪士尼'],['ocean','海洋公園']])
  for (const [k,kl] of [['Seat','車位'],['Adult','成人門票'],['Child','小童門票'],['Senior','老人門票']])
    Object.assign(LABELS,{[p+k+'Qty']:pl+kl+'數量',[p+k+'Price']:pl+kl+'單價'});

function parse(raw, agencies) {
  const t = String(raw || '');
  const F = {}, filled = [], confirm = [];
  const set = (f, v) => { if (v === null || v === undefined || v === '') return;
    if (F[f] !== undefined && String(F[f]) !== String(v)) {
      confirm.push(`${LABELS[f]||f}出現兩個不同值（${F[f]}／${v}），已保留第一個`); return; }
    if (F[f] === undefined) { F[f] = v; filled.push(`${LABELS[f]||f}：${v}`); } };
  const clauses = t.split(/[，。；;、\n]+/).map(s => s.trim()).filter(Boolean);
  const addRemark = txt => { txt = String(txt||'').trim(); if (!txt) return;
    if (F.remarks && F.remarks.includes(txt)) return;
    F.remarks = F.remarks ? F.remarks + '；' + txt : txt;
    const i = filled.findIndex(x => x.startsWith('行程備註：'));
    if (i >= 0) filled[i] = '行程備註：' + F.remarks; else filled.push('行程備註：' + F.remarks); };
  const segAfter = (re, len) => { const m = t.match(re); return m ? t.slice(m.index, m.index + (len||60)) : ''; };

  /* ---- 試算表貼上（Excel 複製：表頭列 + 每位客人一行，Tab 分隔） ---- */
  if (t.includes('\t')) {
    // Excel 複製格式：含換行嘅儲存格會用引號包住，要按引號解析，唔可以逐行切
    const rows = []; { let row = [], cell = '', q = false;
      for (let i = 0; i < t.length; i++) { const ch = t[i];
        if (q) { if (ch === '"') { if (t[i+1] === '"') { cell += '"'; i++; } else q = false; }
          else cell += ch; }
        else if (ch === '"' && cell === '') q = true;
        else if (ch === '\t') { row.push(cell.trim()); cell = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i+1] === '\n') i++;
          row.push(cell.trim()); cell = ''; rows.push(row); row = []; }
        else cell += ch; }
      row.push(cell.trim()); rows.push(row); }
    const normH = h => String(h || '').replace(/[\s　"“”]/g, '');
    const hi = rows.findIndex(r => { const j = r.map(normH).join('|');
      return /姓名/.test(j) && /(日期|出生)/.test(j); });
    if (hi >= 0) {
      const heads = rows[hi].map(normH);
      const col = re => heads.findIndex(h => re.test(h));
      const C = { date: col(/^日期$|出[發发]日期|參[團团]日期/), name: col(/^姓名$/),
        id: col(/身份|證件|证件/), gender: col(/^性[別别]$/), birth: col(/出生/),
        phone: col(/手機|手机|電話|电话/), route: col(/線路|线路|行程名稱|行程名称/),
        diamond: col(/鑽|钻/), dbl: col(/雙人|双人/), tpl: col(/三人|加床/),
        hkNights: col(/香港住宿晚數|香港住宿晚数/), hotel: col(/指定酒店|酒店要求/),
        pickup: col(/^出[發发]$/), end: col(/^返程$|完[團团]/), remarks: col(/行程備註|行程备注/),
        sim: col(/^流量卡$/), collect: col(/^代收/), pub: col(/公[賬帐账].*收款.*金額|公[賬帐账].*收款.*金额/),
        agency: col(/^組團社$|^组团社$/), settle: col(/結算價|结算价/), leaving: col(/[離离][團团]費用|[離离][團团]费用/),
        routeFee: col(/^團費\/房費$|^团费\/房费$|^團費$|^团费$/),
        fly: col(/飛車|飞车/), night: col(/夜遊|夜游/), wax: col(/蠟像|蜡像/) };
      const data = rows.slice(hi + 1).filter(r =>
        (C.name >= 0 && r[C.name] && /[一-鿿]{2,4}/.test(r[C.name])) ||
        (C.id >= 0 && r[C.id]));
      if (data.length) {
        const isoS = (y, mo, d) => { const dt = new Date(Date.UTC(y, mo - 1, d));
          return (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d)
            ? `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}` : null; };
        const parseD = s => { if (!s) return null; let mm;
          if ((mm = s.match(/(20\d{2}|19\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/)))
            return isoS(+mm[1], +mm[2], +mm[3]);
          if ((mm = s.match(/(\d{1,2})月(\d{1,2})[日号號]?/))) {
            const now = new Date(); let y = now.getFullYear();
            if ((now - new Date(y, +mm[1] - 1, +mm[2])) / 86400000 > 60) y++;
            return isoS(y, +mm[1], +mm[2]); }
          return null; };
        const guestsS = data.map(r => { const g = {};
          if (C.name >= 0 && r[C.name]) g.name = r[C.name];
          if (C.id >= 0 && r[C.id]) g.idInfo = r[C.id].toUpperCase();
          if (C.gender >= 0 && /[男女]/.test(r[C.gender] || '')) g.gender = r[C.gender].match(/[男女]/)[0];
          if (C.birth >= 0) { const b = parseD(r[C.birth]); if (b) g.birth = b; }
          if (C.phone >= 0 && r[C.phone]) g.phone = r[C.phone].replace(/\D/g, '');
          return g; });
        // 共用欄位：取第一個非空值，各行不同就提示
        const shared = ci => { if (ci < 0) return '';
          const vals = [...new Set(data.map(r => r[ci] || '').filter(Boolean))];
          if (vals.length > 1) confirm.push(`試算表「${heads[ci]}」各行不同（${vals.join('／')}），已取第一個`);
          return vals[0] || ''; };
        const dep = parseD(shared(C.date)); if (dep) set('departureDate', dep);
        const route = shared(C.route);
        if (/澳[門门]/.test(route) && /自由行/.test(route)) set('itinerary', '香港一天遊+自由行+澳門一天遊');
        else if (/香港/.test(route)) set('itinerary', '香港一天遊');
        else if (route) confirm.push('線路名稱「' + route + '」未能對應篩選行程，請手動揀');
        const normP = p => p.replace('黄','黃').replace('广','廣');
        const pk = shared(C.pickup), en = shared(C.end);
        if (/^(深圳|黃大仙|黄大仙|珠海|[廣广]州|香港)$/.test(pk)) set('pickup', normP(pk));
        if (/^(深圳|黃大仙|黄大仙|珠海|[廣广]州|香港)$/.test(en)) set('endPlace', normP(en));
        const ag = shared(C.agency);
        if (ag) { const hit = (agencies || []).find(a => a === ag) ||
          [['抖音 - 明杰',/明杰/],['抖音 - 楊小林',/[楊杨]小林/],['環球青旅 - 謝總',/[謝谢][總总]|青旅/],
           ['天天假期',/天天假期/],['環球國旅 - 李總',/李[總总]|[國国]旅/],['深圳金威',/金威/],
           ['Q遊直客',/Q\s*[遊游]|直客/i]].find(([, re]) => re.test(ag));
          set('agency', Array.isArray(hit) ? hit[0] : (hit || ag)); }
        set('routePeople', guestsS.length);
        const fee = shared(C.routeFee);
        if (fee !== '' && !isNaN(Number(fee))) {
          const total = Number(fee);
          if (total % guestsS.length === 0) { set('routePrice', total / guestsS.length);
            confirm.push(`線路單價 ${total / guestsS.length} 係由團費／房費總額 ${total} ÷ ${guestsS.length} 人推算，請確認`); }
          else confirm.push(`團費／房費總額 ${total} 未能平均拆分 ${guestsS.length} 人，請手動填線路單價`); }
        const settle = shared(C.settle);
        if (settle !== '') { addRemark('組團社結算價：' + settle);
          confirm.push('組團社結算價 ' + settle + ' 已放入行程備註，未用作線路單價，請確認'); }
        const simQ = shared(C.sim);
        if (simQ !== '' && !isNaN(Number(simQ)) && Number(simQ) > 0) {
          if (F.itinerary === '香港一天遊') { set('sim1Qty', Number(simQ));
            confirm.push('流量卡 ' + simQ + ' 張已填一日流量卡，收客／贈送同單價未註明，請確認'); }
          else confirm.push('流量卡 ' + simQ + ' 張未註明一日／兩日／多日，請確認'); }
        const colAmt = shared(C.collect);
        if (colAmt !== '' && !isNaN(Number(colAmt))) set('agencyCollect', Number(colAmt));
        const pubAmt = shared(C.pub);
        if (pubAmt !== '' && !isNaN(Number(pubAmt))) set('publicReceived', Number(pubAmt));
        const hotel = shared(C.hotel); if (hotel) set('hkHotelReq', hotel);
        const dia = shared(C.diamond);
        if (dia && /[1-5]/.test(dia)) set('hkDiamond', dia.match(/[1-5]/)[0] + '鑽');
        const dbl = shared(C.dbl), tpl = shared(C.tpl);
        if (dbl !== '' && !isNaN(Number(dbl)) && Number(dbl) > 0) set('hkDouble', Number(dbl));
        if (tpl !== '' && !isNaN(Number(tpl)) && Number(tpl) > 0) set('hkTriple', Number(tpl));
        const nights = shared(C.hkNights);
        if (nights !== '' && Number(nights) > 0 && !hotel && !dbl && !tpl)
          confirm.push('香港住宿晚數 ' + nights + '，入住／退房日期未註明，請手動填');
        const rem = shared(C.remarks); if (rem) addRemark(rem);
        const lv = shared(C.leaving);
        if (lv !== '' && !isNaN(Number(lv))) set('leavingFee', Number(lv));
        for (const [ci, pre] of [[C.fly,'fly'],[C.night,'night'],[C.wax,'wax']]) {
          if (ci < 0) continue;
          const v = shared(ci);
          if (v === '' || isNaN(Number(v)) || Number(v) <= 0) continue;
          set(pre + 'Qty', Number(v));
          const pm = heads[ci].match(/(\d+(?:\.\d+)?)\s*\/\s*[位張张]/);
          if (pm) set(pre + 'Price', +pm[1]); }
        if (F.itinerary === '香港一天遊' && F.departureDate && !F.returnDate)
          set('returnDate', F.departureDate);
        filled.push('客人 ' + guestsS.length + ' 位：' +
          guestsS.map(g => [g.name, g.gender, g.birth, g.phone, g.idInfo].filter(Boolean).join(' ')).join('；'));
        return { fields: F, guests: guestsS, filled, confirm };
      }
    }
  }

  /* ---- 組團社 ---- */
  const VARIANTS = [
    ['抖音 - 明杰', /明杰/], ['抖音 - 楊小林', /[楊杨]小林/],
    ['環球青旅 - 謝總', /[謝谢][總总]|[環环]球青旅/], ['天天假期', /天天假期/],
    ['環球國旅 - 李總', /李[總总]|[環环]球[國国]旅/],
    ['深圳金威', /(?<!香港)金威/], ['Q遊直客', /Q\s*[遊游](?:直客)?|直客/i]];
  const found = new Set();
  for (const a of (agencies || [])) if (a && t.includes(a)) found.add(a);
  for (const [name, re] of VARIANTS) if (re.test(t)) found.add(name);
  // 同一間的完整名與簡稱只算一間
  if (found.size === 1) set('agency', [...found][0]);
  else if (found.size > 1) confirm.push('組團社可能有多間：' + [...found].join('、') + '，請確認');

  /* ---- 行程 / 接完團地 ---- */
  if (/澳[門门].{0,6}一天[遊游]|自由行/.test(t) && /香港/.test(t))
    set('itinerary', '香港一天遊+自由行+澳門一天遊');
  else if (/香港(?:一天[遊游]|一日[遊游])/.test(t)) set('itinerary', '香港一天遊');
  const PLACE = '(深圳|黃大仙|黄大仙|珠海|[廣广]州|香港)';
  const normPlace = p => p.replace('黄','黃').replace('广','廣');
  let m = t.match(new RegExp('(?:接[團团]地|集合地?[點点]|上[車车]地?[點点]|接客地|接[團团](?=\\s*[:：]))\\s*[:：是為为]?\\s*' + PLACE));
  if (!m) m = t.match(new RegExp(PLACE + '\\s*(?:接[團团]|接客|上[車车]|集合|接(?=[，,、\\s]|$))'));
  if (m) set('pickup', normPlace(m[1]));
  m = t.match(new RegExp('(?:完[團团]地|散[團团]地?[點点]|[結结]束地|完[團团](?=\\s*[:：])|散[團团](?=\\s*[:：]))\\s*[:：是為为]?\\s*' + PLACE));
  if (!m) m = t.match(new RegExp(PLACE + '\\s*(?:完[團团]|散[團团]|散(?=[，,、\\s]|$))'));
  if (m) set('endPlace', normPlace(m[1]));
  m = t.match(new RegExp(PLACE + '\\s*往返'));
  if (m) { set('pickup', normPlace(m[1])); set('endPlace', normPlace(m[1])); }
  if (F.pickup === undefined) {
    for (const dm of t.matchAll(new RegExp(PLACE + '\\s*出[發发]', 'g'))) {
      const after = t.slice(dm.index + dm[0].length, dm.index + dm[0].length + 14);
      if (/[結结]算/.test(after) || /^\\s*[Kk]?\\d/.test(after)) continue; // 結算價備註，不是接團地
      set('pickup', normPlace(dm[1])); break; } }
  m = t.match(/(?:集合地?[點点]|上[車车]地?[點点])\s*[:：是為为]?\s*([^，。；;\n]{2,30})/);
  if (m) addRemark('集合點：' + m[1].trim());

  /* ---- 日期（按前文關鍵字歸類） ---- */
  const iso = (y, mo, d) => { const dt = new Date(Date.UTC(y, mo - 1, d));
    return (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d)
      ? `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}` : null; };
  const thisYear = new Date().getFullYear();
  const yearFor = (mo, d) => { const now = new Date();
    const cand = new Date(thisYear, mo - 1, d);
    return (now - cand) / 86400000 > 60 ? thisYear + 1 : thisYear; };
  const dates = []; // {iso, index, end}
  const dateRes = [
    /(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g,
    /(?<!\d)(20\d{2})年(\d{1,2})月(\d{1,2})[日号號]?/g,
    /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g,
    /(?<!\d)(\d{1,2})月(\d{1,2})[日号號]/g,
    /(?<![\d/.])(1[0-2]|0?[1-9])[/.](\d{1,2})(?![\d/.])/g];
  for (let ri = 0; ri < dateRes.length; ri++)
    for (const dm of t.matchAll(dateRes[ri])) {
      if (ri === 4 && (+dm[1] > 12 || +dm[2] > 31)) continue;
      const v = ri < 3 ? iso(+dm[1], +dm[2], +dm[3])
                       : iso(yearFor(+dm[1], +dm[2]), +dm[1], +dm[2]);
      if (v && !dates.some(x => dm.index < x.end && x.index < dm.index + dm[0].length))
        dates.push({ iso: v, index: dm.index, end: dm.index + dm[0].length });
    }
  dates.sort((a, b) => a.index - b.index);
  // 只寫日子（21号退房）：月份承接上一個日期，日子細過上一個即下個月
  if (dates.length) for (const dm of t.matchAll(/(?<!\d)(\d{1,2})[号號](?!\d)/g)) {
    if (dates.some(x => dm.index < x.end && x.index < dm.index + dm[0].length)) continue;
    const prev = [...dates].filter(x => x.end <= dm.index).pop();
    if (!prev) continue;
    let [y, mo, pd] = prev.iso.split('-').map(Number);
    if (+dm[1] < pd) { mo++; if (mo > 12) { mo = 1; y++; } }
    const v = iso(y, mo, +dm[1]);
    if (v) dates.push({ iso: v, index: dm.index, end: dm.index + dm[0].length });
  }
  dates.sort((a, b) => a.index - b.index);
  // 日期範圍尾：12月20日-22日 / 2026/12/20-22（只寫日）
  const rangeTail = i => { const rest = t.slice(dates[i].end, dates[i].end + 12);
    const rm = rest.match(/^\s*[-~～至到]\s*(?:(\d{1,2})月)?(\d{1,2})[日号號](?!\d)/);
    if (!rm) return null;
    const [y, mo] = dates[i].iso.split('-').map(Number);
    return iso(y, rm[1] ? +rm[1] : mo, +rm[2]); };
  const ctxOf = i => t.slice(Math.max(0, dates[i].index - 16), dates[i].index);
  const sideOf = s => { const hk = Math.max(s.lastIndexOf('香港'), s.lastIndexOf('港'));
    const zh = s.lastIndexOf('珠海'); return hk < 0 && zh < 0 ? null : (hk > zh ? 'hk' : 'zh'); };
  const usedDate = new Set();
  dates.forEach((dt, i) => {
    const before = ctxOf(i), after = t.slice(dates[i].end, dates[i].end + 6), tail = rangeTail(i);
    const KINDS = [['birth',/出生|生日/g],['checkin',/入住|check\s*in/gi],
      ['checkout',/退房|check\s*out/gi],['return',/返程|回程|返回/g],
      ['departure',/出[發发團团]|行程日期|參[團团]|参[團团]|集合|接[團团]|日期/g]];
    let kind = null, best = 1e9;
    for (const [k, re] of KINDS) {
      for (const km of before.matchAll(re)) { const d = before.length - km.index - km[0].length;
        if (d < best) { best = d; kind = k; } }
      const am = new RegExp(re.source,'i').exec(after); if (am && am.index < best) { best = am.index; kind = k; } }
    const put = (f, tf) => { set(f, dt.iso); usedDate.add(i); if (tail && tf) set(tf, tail); };
    const side = () => sideOf(before) || sideOf(t.slice(Math.max(0, dt.index - 40), dt.index));
    if (kind === 'birth') return;
    if (kind === 'checkin') { const sd = side();
      if (sd) put(sd+'Checkin', sd+'Checkout');
      else { confirm.push(`入住日期 ${dt.iso} 未註明香港／珠海`); usedDate.add(i); } }
    else if (kind === 'checkout') { const sd = side();
      if (sd) put(sd+'Checkout');
      else { confirm.push(`退房日期 ${dt.iso} 未註明香港／珠海`); usedDate.add(i); } }
    else if (kind === 'return') put('returnDate');
    else if (kind === 'departure') put('departureDate', 'returnDate');
  });
  dates.forEach((dt, i) => { if (usedDate.has(i) || /出生|生日/.test(ctxOf(i))) return;
    if (F.departureDate === undefined && dates.filter((x,j)=>!usedDate.has(j)).length === 1)
      set('departureDate', dt.iso);
    else confirm.push(`日期 ${dt.iso} 未能歸類（出發／返程／入住／退房？）`); });

  /* ---- 客人（姓名／手機／身份證／出生／性別，多位） ---- */
  const phones = [...t.matchAll(/(?<!\d)(1[3-9]\d)[ -]?(\d{4})[ -]?(\d{4})(?!\d)/g)]
    .map(x => ({ v: x[1]+x[2]+x[3], index: x.index }));
  const ids = [...t.matchAll(/(?<!\d)(\d{17}[\dXx])(?![\dXx])/g)]
    .map(x => ({ v: x[1].toUpperCase(), index: x.index }));
  // 非內地證件：身份證/證件號碼後跟英數串
  for (const x of t.matchAll(/(?:身份[證证]|證件|证件|護照|护照)(?:號碼|号码|號|号)?\s*[:：]?\s*([A-Za-z0-9]{6,18})/g))
    if (!ids.some(y => Math.abs(y.index - x.index) < 30) && !phones.some(y => y.v === x[1]))
      ids.push({ v: x[1], index: x.index });
  for (const x of t.matchAll(/(?<![A-Za-z0-9])([A-Z]{1,2}\d{7,9})(?![0-9])/g))
    if (!ids.some(y => y.v === x[1])) ids.push({ v: x[1], index: x.index });
  ids.sort((a,b) => a.index - b.index);
  const nameHits = [...t.matchAll(/(?:(?:姓名|名字)\s*[:：]?|(?:客人|遊客|游客|旅客)\s*[:：])\s*([一-鿿]{2,4}(?:·[一-鿿]{1,3})?)/g)]
    .filter(x => !/資料|资料|人數|人数|電話|电话|手機|手机|身份|香港|澳[門门]|一天|一日|出[發发]|行程/.test(x[1]))
    .map(x => ({ v: x[1], index: x.index }));
  const birthIn = s => { const b = s.match(/(?:出生|生日)(?:日期|年月日)?\s*[:：]?\s*(20\d{2}|19\d{2})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})[日号號]?/);
    return b ? iso(+b[1], +b[2], +b[3]) : null; };
  const guests = [];
  const mkGuest = (seg, base) => {
    const g = {};
    const ph = phones.find(p => p.index >= base && p.index < base + seg.length && !guests.some(x => x.phone === p.v));
    const id = ids.find(p => p.index >= base && p.index < base + seg.length && !guests.some(x => x.idInfo === p.v));
    if (ph) g.phone = ph.v;
    if (id) { g.idInfo = id.v;
      const b = id.v.match(/^\d{6}((?:19|20)\d{2})(\d{2})(\d{2})\d{3}[\dX]$/);
      if (b) g.birth = iso(+b[1], +b[2], +b[3]); }
    const be = birthIn(seg); if (be) g.birth = be;
    const gm = seg.match(/性[別别]\s*[:：]?\s*([男女])/) || seg.match(/(?:^|[\s，,、/])([男女])(?:性|士)?(?=[\s，,、/]|$)/);
    if (gm) g.gender = gm[1];
    return g; };
  const lineGuest = idx => {
    const ls = t.lastIndexOf('\n', idx) + 1;
    const le = t.indexOf('\n', idx); const seg = t.slice(ls, le < 0 ? t.length : le);
    const g = mkGuest(seg, ls);
    const nm = seg.match(/^[\s\d.、)）]*([一-鿿]{2,4})\s*(?:[男女]\s*)?(?=[\s，,、:：/]|1[3-9]\d{9}|\d{17})/);
    if (nm && !/組團|组团|出[發发]|流量|保險|保险|合同|酒店|迪士尼|海洋|飛車|飞车|夜遊|夜游|蠟像|蜡像|公[賬帐账]|代收|[離离][團团]|接[團团]|完[團团]|行程|線路|线路|團費|团费|姓名|客人|聯絡|联络|聯繫|联系|電話|电话/.test(nm[1]))
      g.name = nm[1];
    return g; };
  const contactPhones = new Set();
  for (const x of t.matchAll(/(?:聯絡人|联络人|聯繫人|联系人|聯絡電話|联系电话|聯繫電話|联系方式)\s*[:：]?\s*(1[3-9]\d{9})/g))
    contactPhones.add(x[1]);
  const lines = t.split('\n');
  const structured = [];
  lines.forEach((ln, li) => {
    const gm = ln.match(/^\s*(?:\d+[.、)）]\s*)?([一-鿿]{2,4})\s*([男女])?\s*((?:19|20)\d{2})[.\-/年](\d{1,2})[.\-/月](\d{1,2})日?\s*([男女])?\s*$/);
    if (!gm || /聯絡|联系|出[發发]|參團|参团|集合|流量|保險|保险|合同|團費|团费/.test(gm[1])) return;
    const g = { name: gm[1], birth: iso(+gm[3], +gm[4], +gm[5]) };
    if (gm[2] || gm[6]) g.gender = gm[2] || gm[6];
    for (const lj of [li - 1, li + 1]) {
      const idm = (lines[lj] || '').match(/^\s*([A-Za-z]{1,2}\d{6,10}|\d{17}[\dXx])\s*$/);
      if (idm && !structured.some(x => x.idInfo === idm[1].toUpperCase())) { g.idInfo = idm[1].toUpperCase(); break; } }
    if (!g.idInfo) { const id = ids.find(x => Math.abs(x.index - t.indexOf(ln)) < ln.length + 2
      && !structured.some(y => y.idInfo === x.v)); if (id) g.idInfo = id.v; }
    structured.push(g); });
  if (structured.length) {
    guests.push(...structured);
    for (const cp of contactPhones) {
      const g = guests.find(x => !x.phone); if (g) g.phone = cp; }
  } else if (nameHits.length) {
    nameHits.forEach((nh, i) => {
      const end = i + 1 < nameHits.length ? nameHits[i+1].index : t.length;
      const g = mkGuest(t.slice(nh.index, end), nh.index); g.name = nh.v; guests.push(g); });
    for (const a of [...phones, ...ids].sort((x,y)=>x.index-y.index)) {
      if (contactPhones.has(a.v)) { const g = guests.find(x => !x.phone); if (g) g.phone = a.v; continue; }
      if (guests.some(g => g.phone === a.v || g.idInfo === a.v)) continue;
      const g = lineGuest(a.index);
      if ((g.name || g.phone || g.idInfo) && !guests.some(x => x.phone && x.phone === g.phone)) guests.push(g); }
    guests.sort((x,y) => t.indexOf(x.phone||x.idInfo||x.name) - t.indexOf(y.phone||y.idInfo||y.name));
  } else if (phones.length || ids.length) {
    const anchors = [...phones.map(p=>({...p,k:'phone'})), ...ids.map(p=>({...p,k:'id'}))]
      .sort((a,b)=>a.index-b.index);
    const seen = new Set();
    for (const a of anchors) {
      if (contactPhones.has(a.v)) continue;
      if ([...seen].some(i => Math.abs(i - a.index) < 60)) continue; seen.add(a.index);
      const g = lineGuest(a.index);
      if (g.name || g.phone || g.idInfo) guests.push(g); }
  }
  // 未被任何客人用上的手機／證件要提示
  for (const p of phones) if (!guests.some(g => g.phone === p.v)) confirm.push('手機號 ' + p.v + ' 未能對應客人');
  for (const p of ids) if (!guests.some(g => g.idInfo === p.v)) confirm.push('證件號 ' + p.v + ' 未能對應客人');
  if (guests.length) filled.push('客人 ' + guests.length + ' 位：' +
    guests.map(g => [g.name, g.gender, g.birth, g.phone, g.idInfo].filter(Boolean).join(' ')).join('；'));

  /* ---- 數量×單價 通用抽取 ---- */
  // 在 seg（關鍵字起的一段）內找數量（張/位/個/份/人/xN/數量N）與單價（單價N/¥N/N元/每X N）
  function qtyPriceIn(seg) {
    let qty = null, price = null, mm;
    if ((mm = seg.match(new RegExp('(?:數量|数量)\\s*[:：]?\\s*(' + N + ')')))) qty = num(mm[1]);
    else if ((mm = seg.match(new RegExp('[x×*]\\s*(' + N + ')\\s*(?:[張张位個个份人]|$)')))) qty = num(mm[1]);
    else if ((mm = seg.match(new RegExp('(' + N + ')\\s*[張张位個个份]')))) qty = num(mm[1]);
    const cands = [];
    for (const re of [/(\d+(?:\.\d+)?)\s*\/\s*[張张位個个份人](?![\d])/,
                      /(?:單價|单价|每[張张位個个份人])\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/,
                      /[¥￥]\s*(\d+(?:\.\d+)?)/, /(\d+(?:\.\d+)?)\s*元/,
                      /[/／]\s*(?:[張张位個个份人])\s*(\d+(?:\.\d+)?)/]) {
      const cm = seg.match(re); if (cm) cands.push([cm.index, +cm[1]]); }
    if (cands.length) price = cands.sort((a,b)=>a[0]-b[0])[0][1];
    return { qty, price };
  }
  const methodIn = (kwRe, field) => {
    const hit = clauses.filter(c => kwRe.test(c));
    const gift = hit.some(c => /贈送|赠送|免費送|免费送|送(?![達达])/.test(c) && !/轉換插|转换插|轉換頭|转换头/.test(c.replace(kwRe,'')) || (/贈送|赠送/.test(c) && kwRe.test(c)));
    const charge = hit.some(c => /收客|收費|收费/.test(c));
    if (gift && charge) confirm.push((LABELS[field]||field) + '同時出現收客與贈送，請確認');
    else if (gift) set(field, '贈送'); else if (charge) set(field, '收客');
  };

  /* ---- 線路人數／單價 ---- */
  m = t.match(new RegExp('(?:線路|线路|團費|团费)(?:人數|人数)?\\s*[:：]?\\s*(' + N + ')\\s*(?:人|位)?\\s*[x×*]\\s*[¥￥]?\\s*(\\d+(?:\\.\\d+)?)'));
  if (m) { set('routePeople', num(m[1])); set('routePrice', +m[2]); }
  m = t.match(/(\d+(?:\.\d+)?)\s*\/\s*[位人]\s*[x×*]\s*(\d+(?:\.\d+)?)/)
    || t.match(/(\d+(?:\.\d+)?)\s*[位人]\s*[x×*]\s*(\d+(?:\.\d+)?)\s*\/\s*[位人]/);
  if (m && /團費|团费|線路|线路/.test(t.slice(Math.max(0, m.index - 12), m.index + m[0].length))) {
    const perFirst = /\//.test(m[0].split(/[x×*]/)[0]);
    set('routePrice', +(perFirst ? m[1] : m[2])); set('routePeople', +(perFirst ? m[2] : m[1])); }
  m = t.match(/(?:線路人數|线路人数|參團人數|参团人数)\s*[:：]?\s*(\d+(?:\.\d+)?)/);
  if (m) set('routePeople', +m[1]);
  m = t.match(/(?:線路單價|线路单价|團費單價|团费单价)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/);
  if (m) set('routePrice', +m[1]);
  if (F.routePrice === undefined) {
    m = t.match(/(?:團費|团费|線路費|线路费)[^，。；;\n]{0,10}?(?:每人|每位|\/\s*[人位])\s*[¥￥]?\s*(\d+(?:\.\d+)?)/)
      || t.match(/(?:每人|每位)(?:團費|团费|線路費|线路费)?\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/);
    if (m && /團費|团费|線路|线路|每人|每位/.test(m[0])) set('routePrice', +m[1]); }
  if (F.routePeople === undefined) {
    m = t.match(new RegExp('(' + N + ')\\s*(?:人|位)\\s*(?:參團|参团|出[發发]|報名|报名)'));
    if (m) set('routePeople', num(m[1])); }
  m = t.match(/(?:團費|团费|線路費|线路费)(?:共|合[計计]|總|总)?\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*元/);
  if (m && F.routePrice === undefined) {
    if (F.routePeople && +m[1] % F.routePeople === 0) set('routePrice', +m[1] / F.routePeople);
    else confirm.push(`線路費用總額 ¥${m[1]} 未能拆分人數×單價`); }

  const settleNotes = clauses.filter(c => /[結结]算/.test(c) && /\d/.test(c));
  if (settleNotes.length) { settleNotes.forEach(c => addRemark(c));
    confirm.push('結算價備註已放入行程備註，未用作線路單價，請確認'); }

  /* ---- 流量卡 + 轉換插 ---- */
  const SIM = [['sim1', /(?:一[日天]|1[日天])\s*(?:流量卡|電話卡|电话卡|上網卡|上网卡|流量)/],
               ['sim2', /(?:[兩两二][日天]|2[日天])\s*(?:流量卡|電話卡|电话卡|上網卡|上网卡|流量)/],
               ['simMulti', /(?:多[日天]|[三四五][日天]|[345][日天])\s*(?:流量卡|電話卡|电话卡|上網卡|上网卡|流量)/]];
  for (const [prefix, re] of SIM) {
    const sm = t.match(re); if (!sm) continue;
    // 數量可能在關鍵字前（2張一日流量卡）或後
    const before = t.slice(Math.max(0, sm.index - 8), sm.index);
    const after = t.slice(sm.index, sm.index + 40).split(/[，。；;\n]/)[0];
    const qp = qtyPriceIn(after);
    const bq = before.match(new RegExp('(' + N + ')\\s*[張张個个份]\\s*$'));
    set(prefix + 'Qty', qp.qty !== null ? qp.qty : (bq ? num(bq[1]) : null));
    set(prefix + 'Price', qp.price);
    if (qp.qty === null && !bq) confirm.push((LABELS[prefix+'Qty']) + '未註明數量');
  }
  methodIn(/流量卡|電話卡|电话卡|上網卡|上网卡/, 'simMethod');
  if (F.sim1Qty === undefined && F.sim2Qty === undefined && F.simMultiQty === undefined) {
    const gm = t.match(/(?:流量卡|電話卡|电话卡|上網卡|上网卡)\s*[x×*]?\s*(\d+)\s*[張张]/)
      || t.match(/(\d+)\s*[張张]\s*(?:流量卡|電話卡|电话卡|上網卡|上网卡)/);
    if (gm) {
      if (F.itinerary === '香港一天遊') set('sim1Qty', +gm[1]);
      else confirm.push('流量卡 ' + gm[1] + ' 張未註明一日／兩日／多日，請確認'); } }
  if (F.sim1Qty !== undefined && F.sim1Price === undefined) {
    const pm = t.match(/(?:流量卡|電話卡|电话卡|上網卡|上网卡)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*(?:元|\/|$|，|,|。|；|;)/m);
    if (pm && !/^[張张日天]/.test(t.slice(pm.index + pm[0].length))) set('sim1Price', +pm[1]); }
  m = t.match(/(?:轉換插|转换插|轉換頭|转换头|插頭|插头)/);
  if (m) { const seg = t.slice(Math.max(0, m.index - 8), m.index + 30).split(/[，。；;\n]/).join(' ');
    const qp = qtyPriceIn(seg.slice(seg.indexOf(m[0])));
    const bq = t.slice(Math.max(0, m.index - 8), m.index).match(new RegExp('(' + N + ')\\s*[個个]\\s*$'));
    const q = qp.qty !== null ? qp.qty : (bq ? num(bq[1]) : null);
    if (q !== null) set('adapterQty', q); else confirm.push('轉換插未註明數量'); }

  /* ---- 保險及合同 ---- */
  let x;
  if ((x = t.match(/(?:保險|保险)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*\/\s*[人位]/))) set('insurancePrice', +x[1]);
  const insSeg = segAfter(/保險|保险/, 50).split(/[，。；;\n]/)[0];
  if (insSeg) {
    if ((x = insSeg.match(new RegExp('(' + N + ')\\s*(?:人|位)(?!\\s*\\/)')))) set('insurancePeople', num(x[1]));
    if ((x = insSeg.match(new RegExp('(' + N + ')\\s*天')))) set('insuranceDays', num(x[1]));
    if (F.insurancePrice === undefined) { const qp = qtyPriceIn(insSeg);
      if (qp.price !== null) set('insurancePrice', qp.price); } }
  if (F.insurancePrice !== undefined) {
    if (F.insurancePeople === undefined && guests.length) set('insurancePeople', guests.length);
    if (F.insuranceDays === undefined && F.itinerary === '香港一天遊') set('insuranceDays', 1); }
  methodIn(/保險|保险/, 'insuranceMethod');
  if ((x = t.match(/合同\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*\/\s*份/))) set('contractPrice', +x[1]);
  if ((x = t.match(/合同(?:單價|单价)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/))) set('contractPrice', +x[1]);
  for (const cm of t.matchAll(/合同/g)) {
    const seg = t.slice(cm.index, cm.index + 40).split(/[，。；;\n]/)[0];
    if (/團費|团费/.test(seg)) continue; // 簽合同團費…是線路費，不是合同費
    if ((x = seg.match(new RegExp('(' + N + ')\\s*份(?!\\s*\\/)')))) set('contractCopies', num(x[1]));
    if (F.contractPrice === undefined) { const qp = qtyPriceIn(seg);
      if (qp.price !== null) set('contractPrice', qp.price); } }
  if (F.contractPrice !== undefined && F.contractCopies === undefined)
    confirm.push('合同單價 ' + F.contractPrice + '，份數未註明，請確認');
  methodIn(/合同/, 'contractMethod');

  /* ---- 其他金額 ---- */
  const amountAfter = re => { const mm = t.match(re); return mm ? +mm[1] : null; };
  set('publicReceived', amountAfter(/(?:公[賬帐账](?:已)?收款?|已收公[賬帐账])\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/));
  set('agencyCollect', amountAfter(/代收款?(?:（[^）]*）)?\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/));
  set('leavingFee', amountAfter(/[離离][團团](?:費用|费用|費|费)?\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/));
  if (F.publicReceived === undefined && /(?:已收款|已收)\s*[:：]?\s*[¥￥]?\s*\d/.test(t)
      && !/公[賬帐账]/.test(t))
    confirm.push('出現「已收款」金額但未註明公賬，未自動填入公賬已收款');

  /* ---- 自費項目 ---- */
  for (const [prefix, re] of [['fly', /飛車|飞车/], ['night', /夜遊|夜游/], ['wax', /蠟像館|蜡像馆|蠟像|蜡像/]]) {
    const sm = t.match(re); if (!sm) continue;
    const after = t.slice(sm.index, sm.index + 40).split(/[，。；;\n]/)[0];
    const qp = qtyPriceIn(after);
    const bq = t.slice(Math.max(0, sm.index - 8), sm.index).match(new RegExp('(' + N + ')\\s*[位張张個个]\\s*$'));
    set(prefix + 'Qty', qp.qty !== null ? qp.qty : (bq ? num(bq[1]) : null));
    set(prefix + 'Price', qp.price);
  }

  /* ---- 香港／珠海住宿 ---- */
  for (const c of clauses) {
    if (!/酒店|住宿|房間|房间|雙人間|双人间|三人間|三人间|加床/.test(c)) continue;
    const side = /珠海/.test(c) ? 'zh' : (/香港/.test(c) ? 'hk' : null);
    if (!side) { confirm.push('住宿要求未註明香港／珠海：「' + c.slice(0, 30) + '」'); continue; }
    let x;
    if ((x = c.match(/(?:酒店要求|住宿要求|指定酒店|酒店)\s*[:：]\s*([^，,；;]+)/))
        && !/^\d/.test(x[1].trim())) set(side + 'HotelReq', x[1].trim());
    if ((x = c.match(new RegExp('(' + N + ')\\s*[鑽钻星]')))) set(side + 'Diamond', num(x[1]) + '鑽');
    if ((x = c.match(new RegExp('(?:雙人間|双人间|雙人房|双人房)\\s*[x×*]?\\s*(' + N + ')\\s*[間间房]?')))) set(side + 'Double', num(x[1]));
    else if ((x = c.match(new RegExp('(' + N + ')\\s*[間间]\\s*(?:雙人間|双人间|雙人房|双人房)')))) set(side + 'Double', num(x[1]));
    if ((x = c.match(new RegExp('(?:三人間|三人间|三人房|加床房?)\\s*[x×*]?\\s*(' + N + ')\\s*[間间房]?')))) set(side + 'Triple', num(x[1]));
    else if ((x = c.match(new RegExp('(' + N + ')\\s*[間间]\\s*(?:三人間|三人间|加床)')))) set(side + 'Triple', num(x[1]));
    if (F[side+'Double'] === undefined && F[side+'Triple'] === undefined
        && (x = c.match(new RegExp('(?:房數|房数|訂房|订房|開房|开房)\\s*[:：]?\\s*(' + N + ')\\s*[間间]'))))
      confirm.push((side === 'hk' ? '香港' : '珠海') + '房數 ' + num(x[1]) + ' 間未分雙人間／三人間');
  }

  /* ---- 迪士尼／海洋公園 ---- */
  const PARK = [['disney', /迪士尼|迪斯尼/], ['ocean', /海洋公[園园]/]];
  const parkHits = PARK.map(([p, re]) => { const mm = t.match(re); return mm ? { p, index: mm.index } : null; })
    .filter(Boolean).sort((a, b) => a.index - b.index);
  parkHits.forEach((hit, i) => {
    const end = i + 1 < parkHits.length ? parkHits[i+1].index : Math.min(t.length, hit.index + 160);
    const seg = t.slice(hit.index, end);
    for (const [k, re] of [['Seat', /車位|车位/], ['Adult', /成人|大人/],
                           ['Child', /小童|兒童|儿童|小孩/], ['Senior', /老人|長者|长者/]]) {
      const sm = seg.match(re); if (!sm) continue;
      const after = seg.slice(sm.index, sm.index + 36).split(/[，。；;\n]/)[0];
      const qp = qtyPriceIn(after);
      const bq = seg.slice(Math.max(0, sm.index - 8), sm.index)
        .match(new RegExp('(' + N + ')\\s*[張张位個个]\\s*$'));
      set(hit.p + k + 'Qty', qp.qty !== null ? qp.qty : (bq ? num(bq[1]) : null));
      set(hit.p + k + 'Price', qp.price);
    }
  });

  /* ---- 未歸類金額 ---- */
  const KNOWN = /單價|单价|每人|每位|團費|团费|線路|线路|流量|保險|保险|合同|飛車|飞车|夜遊|夜游|蠟像|蜡像|迪士尼|迪斯尼|海洋|成人|大人|小童|兒童|儿童|老人|長者|长者|車位|车位|公[賬帐账]|代收|[離离][團团]|已收|酒店|住宿|房/;
  for (const mm of t.matchAll(/[¥￥]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元/g)) {
    const before = t.slice(Math.max(0, mm.index - 10), mm.index);
    if (!KNOWN.test(before) && !KNOWN.test(t.slice(mm.index, mm.index + 10)))
      confirm.push('未歸類金額 ¥' + (mm[1] || mm[2]) + '，請確認用途');
  }
  // 贈送時單價由表單鎖定 ¥0，不填入識別到的單價
  const giftPrices = [];
  if (F.simMethod === '贈送') giftPrices.push('sim1Price','sim2Price','simMultiPrice');
  if (F.insuranceMethod === '贈送') giftPrices.push('insurancePrice');
  if (F.contractMethod === '贈送') giftPrices.push('contractPrice');
  for (const f of giftPrices) if (F[f] !== undefined) { const v = F[f]; delete F[f];
    const i = filled.findIndex(x => x.startsWith((LABELS[f]||f) + '：')); if (i >= 0) filled.splice(i, 1);
    filled.push((LABELS[f]||f) + '：' + v + '（贈送，表單填 ¥0）'); }
  if (F.itinerary === '香港一天遊' && F.departureDate && !F.returnDate)
    set('returnDate', F.departureDate);
  if (!filled.length && !confirm.length) confirm.push('未能識別任何項目，請檢查文字');
  return { fields: F, guests, filled, confirm };
}
root.QYRecognize = { parse, LABELS };
if (typeof module !== 'undefined' && module.exports) module.exports = { parse, LABELS };
})(typeof window !== 'undefined' ? window : globalThis);
