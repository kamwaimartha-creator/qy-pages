'use strict';
/* QY統計系統（免費試用版）資料層：GitHub Pages 靜態前端 + Supabase。
   不載入任何 CDN 函式庫，全部用原生 fetch() 呼叫 Supabase Auth / PostgREST / Storage，
   國內網絡少一個被攔截的來源。業務邏輯與 qy-web/server.js 一致。 */
const QY_CFG = window.QY_CONFIG || {};
const SUPABASE_URL = String(QY_CFG.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(QY_CFG.SUPABASE_ANON_KEY || '');
const QY_CONFIGURED = /^https:\/\/.+\.supabase\.co$/.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;
const METHODS = { A:'公賬', B:'KIT微信', C:'ROY微信', D:'儀微信', E:'香港金威' };
const _num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const _round2 = n => Math.round((Number(n)||0)*100)/100;
const _nowHKT = () => new Date().toLocaleString('sv-SE',{timeZone:'Asia/Hong_Kong'}).replace(' ','T');
const _todayHKT = () => _nowHKT().slice(0,10);
function _parseDate(s){
  if(!s) return '';
  s = String(s).trim(); if(!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/) || s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/)
       || s.match(/^(\d{4})(\d{2})(\d{2})$/);
  let y,mo,d;
  if(m){ y=+m[1]; mo=+m[2]; d=+m[3]; }
  else { m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if(!m) return null; d=+m[1]; mo=+m[2]; y=+m[3]; }
  const dt = new Date(Date.UTC(y,mo-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d) return null;
  return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

// ---------- session / auth (Supabase Auth email+password) ----------
let _session = null;
try { _session = JSON.parse(localStorage.getItem('qy_session') || 'null'); } catch {}
function _saveSession(s){
  _session = s;
  if(s) localStorage.setItem('qy_session', JSON.stringify(s));
  else localStorage.removeItem('qy_session');
}
async function _authFetch(path, opts = {}){
  const r = await fetch(SUPABASE_URL + path, {
    ...opts,
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json',
      ...(_session?.access_token ? { 'Authorization': 'Bearer ' + _session.access_token } : {}),
      ...(opts.headers || {}) }
  });
  const data = await r.json().catch(() => ({}));
  if(!r.ok) throw new Error(data.error_description || data.msg || data.message || ('錯誤 ' + r.status));
  return data;
}
let _refreshPromise=null;
async function _refreshIfNeeded(){
  if(!_session) return false;
  if(_session.expires_at && _session.expires_at * 1000 > Date.now() + 60000) return true;
  if(_refreshPromise) return _refreshPromise;
  _refreshPromise=(async()=>{ try {
    const d = await _authFetch('/auth/v1/token?grant_type=refresh_token',
      { method:'POST', body: JSON.stringify({ refresh_token: _session.refresh_token }) });
    _saveSession({ access_token:d.access_token, refresh_token:d.refresh_token,
      expires_at:d.expires_at, email:d.user?.email || _session.email });
    return true;
  } catch { _saveSession(null); return false; } finally { _refreshPromise=null; } })();
  return _refreshPromise;
}
async function supabaseLogin(email, password){
  _saveSession(null);
  if(!QY_CONFIGURED) throw new Error('系統尚未設定 Supabase（config.js），請聯絡管理員');
  const d = await _authFetch('/auth/v1/token?grant_type=password',
    { method:'POST', body: JSON.stringify({ email: String(email||'').trim(), password }) });
  _saveSession({ access_token:d.access_token, refresh_token:d.refresh_token,
    expires_at:d.expires_at, email:d.user?.email || String(email).trim() });
  return { username: _session.email, role: 'user' };
}
async function supabaseLogout(){
  try { await _authFetch('/auth/v1/logout', { method:'POST' }); } catch {}
  _saveSession(null);
}
async function supabaseChangePassword(newPassword){
  if(String(newPassword||'').length < 6) throw new Error('新密碼最少 6 位');
  if(!(await _refreshIfNeeded())) throw new Error('請先登入');
  await _authFetch('/auth/v1/user', { method:'PUT', body: JSON.stringify({ password: newPassword }) });
}

// ---------- PostgREST helpers ----------
async function _rest(path, opts = {}){
  if(!QY_CONFIGURED) throw new Error('系統尚未設定 Supabase（config.js）');
  if(!(await _refreshIfNeeded())) throw new Error('請先登入');
  const r = await fetch(SUPABASE_URL + '/rest/v1' + path, {
    ...opts,
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + _session.access_token,
      'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if(!r.ok) throw new Error((data && (data.message || data.hint)) || ('錯誤 ' + r.status));
  return data;
}
const _select = (table, query='select=*') => _rest(`/${table}?${query}`);
async function _insert(table, row){
  const rows = await _rest('/' + table, { method:'POST',
    headers:{ 'Prefer':'return=representation' }, body: JSON.stringify(row) });
  return rows[0];
}
const _update = (table, id, patch) => _rest(`/${table}?id=eq.${id}`,
  { method:'PATCH', headers:{ 'Prefer':'return=representation' }, body: JSON.stringify(patch) })
  .then(r => r[0]);
const _delete = (table, id) => _rest(`/${table}?id=eq.${id}`, { method:'DELETE' });
async function _insertIgnore(table, row){
  await _rest('/' + table + '?on_conflict=name', { method:'POST',
    headers:{ 'Prefer':'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(row) });
}
async function _allocSeq(key, start){
  const v = await _rest('/rpc/alloc_seq', { method:'POST',
    body: JSON.stringify({ p_key: key, p_start: start }) });
  return Number(v);
}
async function _allocQY(departureDate){
  const d = departureDate || _todayHKT();
  const seq = await _allocSeq('QY:' + d, 101);
  return 'QY' + d.slice(2,4) + d.slice(5,7) + d.slice(8,10) + seq;
}
const _allocXO = async () => 'XO-' + String(await _allocSeq('XO', 1)).padStart(6,'0');
const _allocDoc = async prefix => prefix + String(await _allocSeq('DOC:' + prefix, 1)).padStart(6,'0');

// ---------- proof upload (Supabase Storage bucket: proofs) ----------
async function _saveProof(proof){
  if(!proof || !proof.dataUrl) return { file:'', name:'' };
  const m = String(proof.dataUrl).match(/^data:([\w/+.-]+);base64,(.+)$/);
  if(!m) throw new Error('證明附件格式錯誤');
  const extMap = {'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','image/gif':'.gif','application/pdf':'.pdf'};
  const ext = extMap[m[1]]; if(!ext) throw new Error('證明只支援 JPG/PNG/WebP/GIF/PDF');
  const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  if(bytes.length > 10*1024*1024) throw new Error('證明附件不可超過 10MB');
  await _refreshIfNeeded();
  const path = Date.now() + '-' + Math.random().toString(36).slice(2,10) + ext;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/proofs/${path}`, {
    method:'POST',
    headers:{ 'apikey':SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + _session.access_token,
      'Content-Type': m[1] },
    body: bytes });
  if(!r.ok){
    const d = await r.json().catch(() => ({}));
    throw new Error('證明上傳失敗：' + (d.message || r.status) + '（請確認已建立 proofs 儲存桶，見 README）');
  }
  return { file: path, name: String(proof.name || path).slice(0,200) };
}
async function openProof(path){
  try {
    await _refreshIfNeeded();
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/proofs/${path}`, {
      method:'POST',
      headers:{ 'apikey':SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + _session.access_token,
        'Content-Type':'application/json' },
      body: JSON.stringify({ expiresIn: 3600 }) });
    const d = await r.json().catch(() => ({}));
    if(!r.ok || !d.signedURL) throw new Error(d.message || '無法開啟證明');
    window.open(SUPABASE_URL + '/storage/v1' + d.signedURL, '_blank', 'noopener');
  } catch(e){ alert(e.message); }
}

// ---------- business logic (mirrors qy-web/server.js) ----------
function _calcReceivable(d){
  let total = 0;
  total += _num(d.routePeople) * _num(d.routePrice);
  if(d.simMethod !== '贈送') for(const k of ['sim1','sim2','simMulti']) total += _num(d[k+'Qty']) * _num(d[k+'Price']);
  if(d.insuranceMethod !== '贈送') total += _num(d.insurancePeople)*_num(d.insuranceDays)*_num(d.insurancePrice);
  if(d.contractMethod !== '贈送') total += _num(d.contractCopies)*_num(d.contractPrice);
  for(const k of ['fly','night','wax']) total += _num(d[k+'Qty']) * _num(d[k+'Price']);
  for(const p of ['disney','ocean']) for(const k of ['Seat','Adult','Child','Senior'])
    total += _num(d[p+k+'Qty']) * _num(d[p+k+'Price']);
  total += _num(d.leavingFee);
  return _round2(total);
}
function _normalizeRecordData(raw){
  const d = { ...(raw||{}) };
  for(const f of ['departureDate','returnDate','hkCheckin','hkCheckout','zhCheckin','zhCheckout']){
    if(d[f]){ const p = _parseDate(d[f]); if(p===null) throw new Error(`日期格式無法識別：${d[f]}`); d[f]=p; }
  }
  d.guests = Array.isArray(d.guests) ? d.guests.map(g=>{
    const gg = { name:String(g.name||''), idInfo:String(g.idInfo||''), gender:String(g.gender||''),
                 birth:String(g.birth||''), phone:String(g.phone||'') };
    if(gg.birth){ const p = _parseDate(gg.birth); if(p===null) throw new Error(`出生日期無法識別：${gg.birth}`); gg.birth=p; }
    return gg;
  }) : [];
  if(d.simMethod==='贈送') for(const k of ['sim1','sim2','simMulti']) d[k+'Price']=0;
  if(d.insuranceMethod==='贈送') d.insurancePrice=0;
  if(d.contractMethod==='贈送') d.contractPrice=0;
  if(_num(d.publicReceived) < 0) throw new Error('公賬已收款不可為負數');
  d.agencyCollect = _round2(_num(d.agencyCollect));
  if(d.agencyCollect < 0) throw new Error('代收款不可為負數');
  d.agencyCollectMethod = METHODS[d.agencyCollectMethod] ? d.agencyCollectMethod : '';
  return d;
}
const _who = () => (_session && _session.email) || '';
async function _loadAll(){
  const [records, expenses, settlements, batches, manual] = await Promise.all([
    _select('records','select=*&order=departure_date.desc,order_no.desc'),
    _select('expenses','select=*&order=departure_date.desc,order_no.desc'),
    _select('settlements','select=*&order=id.desc'),
    _select('settlement_batches','select=*&order=id.desc'),
    _select('manual_entries','select=*&order=date.desc,id.desc'),
  ]);
  return { records, expenses, settlements, batches, manual };
}
function _settlementSums(settlements){
  const map = {};
  for(const s of settlements){
    if(s.voided || s.source === 'agency_collect') continue; // 代收不扣減未收
    const k = s.target_type+':'+s.target_id+':'+s.kind;
    map[k] = _round2((map[k]||0) + _num(s.amount));
  }
  return map;
}
function _recordView(r, settlements, sums){
  const received = sums['record:'+r.id+':received']||0;
  const paid = sums['record:'+r.id+':paid']||0;
  const data = r.data || {};
  const collectRows = settlements.filter(s=>s.target_type==='record'&&s.target_id===r.id
    &&s.source==='agency_collect'&&!s.voided).sort((a,b)=>a.id-b.id);
  const agencyCollect = _round2(_num(data.agencyCollect));
  const agencyCollectSynced = _round2(collectRows.reduce((s,x)=>s+_num(x.amount),0));
  const receivable = _num(r.receivable);
  return { id:r.id, orderNo:r.order_no, prevOrderNos:r.prev_order_nos||[],
    agency:r.agency, departureDate:r.departure_date, receivable,
    publicReceived:_num(r.public_received), guestCount:r.guest_count, data,
    recordedAt:r.recorded_at, createdBy:r.created_by, received, paid,
    agencyCollect, agencyCollectMethod:data.agencyCollectMethod||'',
    agencyCollectDocs:[...new Set(collectRows.map(x=>x.doc_no))],
    agencyCollectSynced,
    agencyCollectPending: agencyCollect > agencyCollectSynced + 0.005,
    outstanding: receivable>=0 ? _round2(receivable-received) : _round2(-receivable-paid) };
}
function _expenseView(e, sums){
  return { id:e.id, orderNo:e.order_no, departureDate:e.departure_date, tourDate:e.tour_date||e.departure_date, supplier:e.supplier,
    category:e.category, quantity:_num(e.quantity), unitPrice:_num(e.unit_price), currency:e.currency,
    rate:_num(e.rate), totalCny:_num(e.total_cny), remarks:e.remarks, recordedAt:e.recorded_at,
    received:sums['expense:'+e.id+':received']||0, paid:sums['expense:'+e.id+':paid']||0 };
}
function _outstandingItems(records, expenses, sums){
  const items = [];
  for(const r of [...records].sort((a,b)=>(a.departure_date+a.order_no).localeCompare(b.departure_date+b.order_no))){
    const received = sums['record:'+r.id+':received']||0, paid = sums['record:'+r.id+':paid']||0;
    const receivable = _num(r.receivable);
    if(receivable >= 0){
      const balance = _round2(receivable - received);
      if(balance > 0.005) items.push({type:'record',id:r.id,orderNo:r.order_no,company:r.agency||'未填對方',
        direction:'receivable',total:receivable,settled:received,balance,date:r.departure_date,
        label:(r.data&&r.data.itinerary)||''});
    } else {
      const total = _round2(-receivable), balance = _round2(total-paid);
      if(balance > 0.005) items.push({type:'record',id:r.id,orderNo:r.order_no,company:r.agency||'未填對方',
        direction:'payable',total,settled:paid,balance,date:r.departure_date,label:'應收為負數（應付）'});
    }
  }
  for(const e of [...expenses].sort((a,b)=>(a.departure_date+a.order_no).localeCompare(b.departure_date+b.order_no))){
    const received = sums['expense:'+e.id+':received']||0, paid = sums['expense:'+e.id+':paid']||0;
    const totalCny = _num(e.total_cny);
    if(totalCny >= 0){
      const balance = _round2(totalCny-paid);
      if(balance > 0.005) items.push({type:'expense',id:e.id,orderNo:e.order_no,company:e.supplier||'未填對方',
        direction:'payable',total:totalCny,settled:paid,balance,date:e.tour_date||e.departure_date,label:e.category});
    } else {
      const total = _round2(-totalCny), balance = _round2(total-received);
      if(balance > 0.005) items.push({type:'expense',id:e.id,orderNo:e.order_no,company:e.supplier||'未填對方',
        direction:'receivable',total,settled:received,balance,date:e.tour_date||e.departure_date,label:(e.category||'')+'（應收賬）'});
    }
  }
  return items;
}
function _methodSummary(settlements, manual, from, to){
  const inRange = d => (!from || d>=from) && (!to || d<=to);
  const out = {};
  for(const k of Object.keys(METHODS)) out[k] = {method:k,name:METHODS[k],received:0,paid:0};
  out[''] = {method:'',name:'未填收付方式',received:0,paid:0};
  for(const s of settlements){
    if(s.voided || !inRange(s.date)) continue;
    const bucket = out[s.method] || out[''];
    if(s.kind==='received') bucket.received = _round2(bucket.received+_num(s.amount));
    else bucket.paid = _round2(bucket.paid+_num(s.amount));
  }
  for(const m of manual){
    if(!inRange(m.date)) continue;
    const bucket = out[m.method] || out[''];
    if(m.kind==='income') bucket.received = _round2(bucket.received+_num(m.amount));
    else bucket.paid = _round2(bucket.paid+_num(m.amount));
  }
  return Object.values(out).map(b=>({...b,balance:_round2(b.received-b.paid)}));
}
// 公賬已收款 -> RA 單號同步（加額生成新 RA，減額改細最新一張）
async function _syncPublicReceived(rec, settlements){
  const target = _round2(_num(rec.data.publicReceived));
  const rows = settlements.filter(s=>s.target_type==='record'&&s.target_id===rec.id
    &&s.source==='public'&&!s.voided).sort((a,b)=>a.id-b.id);
  const current = _round2(rows.reduce((s,r)=>s+_num(r.amount),0));
  const delta = _round2(target-current);
  if(Math.abs(delta) < 0.005) return;
  if(delta > 0){
    await _insert('settlements', { doc_no: await _allocDoc('RA'), kind:'received',
      target_type:'record', target_id:rec.id, order_no:rec.order_no, company:rec.agency,
      amount:delta, method:'A', date:_todayHKT(), note:'公賬已收款', source:'public',
      proof_file:rec.data.proofFile||'', proof_name:rec.data.proofName||'',
      recorded_at:_nowHKT(), created_by:_who() });
  } else {
    let remain = -delta;
    for(const r of [...rows].reverse()){
      if(remain<=0) break;
      const cut = Math.min(_num(r.amount), remain), left = _round2(_num(r.amount)-cut);
      await _update('settlements', r.id, left<=0 ? {voided:true} : {amount:left});
      remain = _round2(remain-cut);
    }
  }
}
// 代收款 -> RA–RE 同步（未選方式只標待選，不亂估；不計入應收、不扣減未收）
async function _syncAgencyCollect(rec, settlements, batches){
  const target = _round2(_num(rec.data.agencyCollect));
  const method = METHODS[rec.data.agencyCollectMethod] ? rec.data.agencyCollectMethod : '';
  const rows = settlements.filter(s=>s.target_type==='record'&&s.target_id===rec.id
    &&s.source==='agency_collect'&&!s.voided).sort((a,b)=>a.id-b.id);
  const current = _round2(rows.reduce((s,r)=>s+_num(r.amount),0));
  const delta = _round2(target-current);
  const insertDoc = async amount => _insert('settlements', {
    doc_no: await _allocDoc('R'+method), kind:'received', target_type:'record',
    target_id:rec.id, order_no:rec.order_no, company:rec.agency, amount, method,
    date:_todayHKT(), note:'代收（領隊早上代收）', source:'agency_collect',
    recorded_at:_nowHKT(), created_by:_who() });
  if(delta > 0.005){
    if(method) await insertDoc(delta);
  } else if(delta < -0.005){
    let remain = -delta;
    for(const r of [...rows].reverse()){
      if(remain<=0) break;
      const cut = Math.min(_num(r.amount), remain), left = _round2(_num(r.amount)-cut);
      await _update('settlements', r.id, left<=0 ? {voided:true} : {amount:left});
      if(r.batch_id){
        const b = batches.find(x=>x.id===r.batch_id);
        if(b){ b.total=_round2(_num(b.total)-cut);
          await _update('settlement_batches', b.id, { total:b.total }); }
      }
      remain = _round2(remain-cut);
    }
  } else if(method && target>0 && rows.length && rows.every(r=>!r.batch_id)
      && rows.every(r=>r.method!==method)){
    for(const r of rows) await _update('settlements', r.id, {voided:true});
    await insertDoc(target);
  }
}

// ---------- api() shim：與 qy-web 相同路徑，前端 app.js 不用改邏輯 ----------
const LIST_TABLES = { agencies:'agencies', suppliers:'suppliers', categories:'expense_categories' };
async function _listView(kind){
  const table = LIST_TABLES[kind];
  const order = kind==='suppliers' ? 'name' : 'sort,id';
  const rows = await _select(table, `select=*&order=${order}`);
  const usage = {};
  if(kind==='suppliers'||kind==='categories'){
    const exps = await _select('expenses','select=supplier,category');
    for(const e of exps){ const n = kind==='suppliers'?e.supplier:e.category; usage[n]=(usage[n]||0)+1; }
  } else {
    const recs = await _select('records','select=agency');
    for(const r of recs) usage[r.agency]=(usage[r.agency]||0)+1;
  }
  return rows.map(r=>({id:r.id,name:r.name,count:usage[r.name]||0}));
}
async function _listMutate(kind, b){
  const table = LIST_TABLES[kind];
  if(b.action==='add'){
    const name=String(b.name||'').trim(); if(!name) throw new Error('名稱必填');
    await _insertIgnore(table, kind==='suppliers' ? {name} : {name, sort:99});
    return {ok:true,name};
  }
  const rows = await _select(table, `select=*&id=eq.${Number(b.id)}`);
  const row = rows[0]; if(!row) throw new Error('找不到該項');
  const usageCount = async () => {
    if(kind==='agencies') return (await _select('records',`select=id&agency=eq.${encodeURIComponent(row.name)}`)).length;
    const col = kind==='suppliers'?'supplier':'category';
    return (await _select('expenses',`select=id&${col}=eq.${encodeURIComponent(row.name)}`)).length;
  };
  if(b.action==='rename'){
    const name=String(b.name||'').trim(); if(!name) throw new Error('名稱必填');
    if(kind==='agencies') await _rest(`/records?agency=eq.${encodeURIComponent(row.name)}`,
      {method:'PATCH',body:JSON.stringify({agency:name})});
    else await _rest(`/expenses?${kind==='suppliers'?'supplier':'category'}=eq.${encodeURIComponent(row.name)}`,
      {method:'PATCH',body:JSON.stringify(kind==='suppliers'?{supplier:name}:{category:name})});
    if(kind!=='categories'){
      await _rest(`/settlements?company=eq.${encodeURIComponent(row.name)}`,
        {method:'PATCH',body:JSON.stringify({company:name})});
      await _rest(`/manual_entries?counterparty=eq.${encodeURIComponent(row.name)}`,
        {method:'PATCH',body:JSON.stringify({counterparty:name})});
    }
    const exist = await _select(table, `select=id&name=eq.${encodeURIComponent(name)}`);
    if(exist.length && exist[0].id!==row.id) await _delete(table, row.id); // 合併
    else await _update(table, row.id, {name});
    return {ok:true,name};
  }
  if(b.action==='delete'){
    const c = await usageCount();
    if(c>0) throw new Error(`已有 ${c} 筆記錄使用，不可刪除（可改名合併）`);
    await _delete(table, row.id);
    return {ok:true};
  }
  throw new Error('未知操作');
}
function _validateAllocation(item, amount){
  if(!(amount>0)) throw new Error(`${item.orderNo} 金額必須大於 0`);
  if(amount > item.balance+0.005) throw new Error(`${item.orderNo} 金額 ¥${amount} 超過未結清餘額 ¥${item.balance}`);
}
async function api(path, opts = {}){
  const method = (opts.method || 'GET').toUpperCase();
  const body = opts.body ? JSON.parse(opts.body) : {};
  const [pathname, qs] = path.split('?');
  const params = new URLSearchParams(qs || '');
  const seg = pathname.split('/').filter(Boolean); // ['api', ...]

  if(pathname==='/api/me'){
    if(!QY_CONFIGURED) throw new Error('未設定');
    if(!(await _refreshIfNeeded())) throw new Error('請先登入');
    return { username:_session.email, role:'user' };
  }
  if(seg[1] && LIST_TABLES[seg[1]] && seg.length===2)
    return method==='GET' ? _listView(seg[1]) : _listMutate(seg[1], body);

  if(pathname==='/api/records' && method==='GET'){
    const {records, settlements} = await _loadAll();
    const sums = _settlementSums(settlements);
    return records.map(r=>_recordView(r, settlements, sums));
  }
  if(pathname==='/api/records' && method==='POST'){
    const d = _normalizeRecordData(body.data);
    if(body.proof){ const p = await _saveProof(body.proof); d.proofFile=p.file; d.proofName=p.name; }
    const agency = String(d.agency||'').trim();
    if(agency) await _insertIgnore('agencies', {name:agency, sort:99});
    const receivable = _calcReceivable(d);
    const guests = (d.guests||[]).filter(g=>g.name||g.phone||g.idInfo).length;
    let rec;
    if(body.id){
      const old = (await _select('records',`select=*&id=eq.${Number(body.id)}`))[0];
      if(!old) throw new Error('找不到訂單');
      let orderNo = old.order_no; const prev = [...(old.prev_order_nos||[])];
      const newDate = d.departureDate || old.recorded_at.slice(0,10);
      const prefix = 'QY'+newDate.slice(2,4)+newDate.slice(5,7)+newDate.slice(8,10);
      if(!orderNo.startsWith(prefix)){
        if(!prev.includes(orderNo)) prev.push(orderNo);
        orderNo = await _allocQY(d.departureDate || newDate);
      }
      { const st=(await _loadAll()).settlements.filter(x=>x.target_type==='record'&&x.target_id===old.id&&!x.voided&&x.source!=='agency_collect'&&x.source!=='public');
        const got=_round2(st.filter(x=>x.kind==='received').reduce((a,x)=>a+_num(x.amount),0));
        const paidOut=_round2(st.filter(x=>x.kind==='paid').reduce((a,x)=>a+_num(x.amount),0));
        if(receivable>=0&&got>receivable+0.005) throw new Error(`應收 ¥${receivable} 細過已登記收款 ¥${got}，請先在會計記錄調整已收記錄`);
        if(receivable<0&&paidOut>-receivable+0.005) throw new Error(`應付 ¥${-receivable} 細過已登記付款 ¥${paidOut}，請先在會計記錄調整已付記錄`); }
      if(!d.proofFile){ d.proofFile=(old.data||{}).proofFile||''; d.proofName=(old.data||{}).proofName||''; }
      await _update('records', old.id, { order_no:orderNo, prev_order_nos:prev, agency,
        departure_date:d.departureDate||'', receivable,
        public_received:_round2(_num(d.publicReceived)), guest_count:guests,
        data:d, updated_at:_nowHKT() });
      rec = { id:old.id, order_no:orderNo, agency, data:d };
    } else {
      const orderNo = await _allocQY(d.departureDate);
      const row = await _insert('records', { order_no:orderNo, agency,
        departure_date:d.departureDate||'', receivable,
        public_received:_round2(_num(d.publicReceived)), guest_count:guests, data:d,
        recorded_at:_nowHKT(), created_by:_who(), updated_at:_nowHKT() });
      rec = { id:row.id, order_no:orderNo, agency, data:d };
    }
    const {settlements, batches} = await _loadAll();
    await _syncPublicReceived(rec, settlements);
    await _syncAgencyCollect(rec, settlements, batches);
    const fresh = await _loadAll();
    const row = fresh.records.find(r=>r.id===rec.id);
    return _recordView(row, fresh.settlements, _settlementSums(fresh.settlements));
  }
  if(seg[1]==='records' && seg[3]==='delete'){
    const doomed=await _select('settlements',`select=*&target_type=eq.record&target_id=eq.${Number(seg[2])}&voided=eq.false`);
    await _rest(`/settlements?target_type=eq.record&target_id=eq.${Number(seg[2])}`,
      {method:'PATCH',body:JSON.stringify({voided:true})});
    for(const bid of [...new Set(doomed.map(x=>x.batch_id).filter(Boolean))]){
      const b=(await _select('settlement_batches',`select=*&id=eq.${bid}`))[0];
      if(b&&!b.voided) await _update('settlement_batches',bid,
        {total:Math.max(0,_round2(_num(b.total)-doomed.filter(x=>x.batch_id===bid).reduce((a,x)=>a+_num(x.amount),0)))});
    }
    await _delete('records', Number(seg[2]));
    return {ok:true};
  }
  if(seg[1]==='records' && seg[3]==='copy'){
    const old = (await _select('records',`select=*&id=eq.${Number(seg[2])}`))[0];
    if(!old) throw new Error('找不到訂單');
    const d = { ...(old.data||{}) };
    d.publicReceived=0; d.proofFile=''; d.proofName=''; d.agencyCollect=0; d.agencyCollectMethod='';
    const orderNo = await _allocQY(d.departureDate);
    const row = await _insert('records', { order_no:orderNo, agency:old.agency,
      departure_date:old.departure_date, receivable:old.receivable, public_received:0,
      guest_count:old.guest_count, data:d, recorded_at:_nowHKT(), created_by:_who(),
      updated_at:_nowHKT() });
    const {settlements} = await _loadAll();
    return _recordView(row, settlements, _settlementSums(settlements));
  }

  if(pathname==='/api/expenses' && method==='GET'){
    const {expenses, settlements} = await _loadAll();
    const sums = _settlementSums(settlements);
    return expenses.map(e=>_expenseView(e, sums));
  }
  if(pathname==='/api/expenses' && method==='POST'){
    const departure = body.departureDate ? _parseDate(body.departureDate) : '';
    if(departure===null) throw new Error('使用日期無法識別');
    const tour = body.tourDate ? _parseDate(body.tourDate) : departure;
    if(tour===null) throw new Error('出團日期無法識別');
    const supplier=String(body.supplier||'').trim(), category=String(body.category||'').trim();
    if(supplier) await _insertIgnore('suppliers', {name:supplier});
    if(category) await _insertIgnore('expense_categories', {name:category, sort:99});
    const qty=_num(body.quantity), price=_num(body.unitPrice);
    const currency = body.currency==='HKD' ? 'HKD' : 'RMB';
    const rate = currency==='HKD' ? _num(body.rate) : 1;
    if(currency==='HKD' && !(rate>0)) throw new Error('港幣支出必須填匯率（1港幣 = ?人民幣）');
    const total = _round2(qty*price*rate);
    const fields = { departure_date:departure, tour_date:tour, supplier, category, quantity:qty,
      unit_price:price, currency, rate, total_cny:total, remarks:String(body.remarks||'') };
    let row;
    if(body.id){
      const old = (await _select('expenses',`select=*&id=eq.${Number(body.id)}`))[0];
      if(!old) throw new Error('找不到支出');
      { const st=(await _loadAll()).settlements.filter(x=>x.target_type==='expense'&&x.target_id===old.id&&!x.voided);
        const paidAmt=_round2(st.filter(x=>x.kind==='paid').reduce((a,x)=>a+_num(x.amount),0));
        const gotAmt=_round2(st.filter(x=>x.kind==='received').reduce((a,x)=>a+_num(x.amount),0));
        if(total>=0&&paidAmt>total+0.005) throw new Error(`費用總數 ¥${total} 細過已登記付款 ¥${paidAmt}，請先在會計記錄調整已付記錄`);
        if(total<0&&gotAmt>-total+0.005) throw new Error(`應收賬 ¥${-total} 細過已登記收款 ¥${gotAmt}，請先在會計記錄調整已收記錄`); }
      try{ row = await _update('expenses', old.id, fields); }
      catch(err){ if(!/tour_date/.test(err.message)) throw err;
        const f2={...fields}; delete f2.tour_date; row=await _update('expenses', old.id, f2); row._tourDateNotSaved=true; }
    } else {
      try{ row = await _insert('expenses', { order_no: await _allocXO(), ...fields,
        recorded_at:_nowHKT(), created_by:_who() }); }
      catch(err){ if(!/tour_date/.test(err.message)) throw err;
        const f2={...fields}; delete f2.tour_date;
        row = await _insert('expenses', { order_no: await _allocXO(), ...f2,
          recorded_at:_nowHKT(), created_by:_who() }); row._tourDateNotSaved=true; }
    }
    const {settlements} = await _loadAll();
    const view=_expenseView(row, _settlementSums(settlements));
    if(row._tourDateNotSaved) view.tourDateNotSaved=true;
    return view;
  }
  if(seg[1]==='expenses' && seg[3]==='delete'){
    const doomed=await _select('settlements',`select=*&target_type=eq.expense&target_id=eq.${Number(seg[2])}&voided=eq.false`);
    await _rest(`/settlements?target_type=eq.expense&target_id=eq.${Number(seg[2])}`,
      {method:'PATCH',body:JSON.stringify({voided:true})});
    for(const bid of [...new Set(doomed.map(x=>x.batch_id).filter(Boolean))]){
      const b=(await _select('settlement_batches',`select=*&id=eq.${bid}`))[0];
      if(b&&!b.voided) await _update('settlement_batches',bid,
        {total:Math.max(0,_round2(_num(b.total)-doomed.filter(x=>x.batch_id===bid).reduce((a,x)=>a+_num(x.amount),0)))});
    }
    await _delete('expenses', Number(seg[2]));
    return {ok:true};
  }

  if(pathname==='/api/accounting'){
    const {records, expenses, settlements, batches, manual} = await _loadAll();
    const sums = _settlementSums(settlements);
    const items = _outstandingItems(records, expenses, sums);
    const companies = {};
    for(const it of items){
      const key = it.direction+':'+it.company;
      companies[key] = companies[key] || {company:it.company,direction:it.direction,total:0,settled:0,balance:0,orders:[]};
      const c = companies[key];
      c.total=_round2(c.total+it.total); c.settled=_round2(c.settled+it.settled);
      c.balance=_round2(c.balance+it.balance); c.orders.push(it);
    }
    const batchNoById = Object.fromEntries(batches.map(b=>[b.id,b.batch_no]));
    const settlementViews = settlements.map(s=>({id:s.id,docNo:s.doc_no,kind:s.kind,
      targetType:s.target_type,targetId:s.target_id,orderNo:s.order_no,company:s.company,
      amount:_num(s.amount),method:s.method,date:s.date,note:s.note,batchId:s.batch_id,
      batchNo:batchNoById[s.batch_id]||'',source:s.source,proofFile:s.proof_file,
      proofName:s.proof_name,voided:!!s.voided,recordedAt:s.recorded_at,createdBy:s.created_by}));
    return {
      companies:Object.values(companies).sort((a,b)=>b.balance-a.balance),
      settlements:settlementViews,
      batches:batches.map(b=>({id:b.id,batchNo:b.batch_no,kind:b.kind,company:b.company,
        method:b.method,total:_num(b.total),date:b.date,note:b.note,proofFile:b.proof_file,
        proofName:b.proof_name,voided:!!b.voided,recordedAt:b.recorded_at,createdBy:b.created_by,
        allocations:settlementViews.filter(s=>s.batchId===b.id)
          .map(s=>({orderNo:s.orderNo,amount:s.amount}))})),
      manual:manual.map(m=>({id:m.id,kind:m.kind,date:m.date,counterparty:m.counterparty,
        category:m.category,amount:_num(m.amount),method:m.method,
        relatedOrder:m.related_order,note:m.note,recordedAt:m.recorded_at})),
      methodSummary:_methodSummary(settlements, manual, params.get('from')||'', params.get('to')||''),
      methods:METHODS };
  }
  if(pathname==='/api/settlements' && method==='POST'){
    const {records, expenses, settlements} = await _loadAll();
    const items = _outstandingItems(records, expenses, _settlementSums(settlements));
    const item = items.find(i=>i.type===body.targetType && i.id===Number(body.targetId));
    if(!item) throw new Error('該訂單已結清或不存在');
    const amount = _round2(_num(body.amount)); _validateAllocation(item, amount);
    const methodCode = METHODS[body.method] ? body.method : null;
    if(!methodCode) throw new Error('請選擇收付方式 A–E');
    const kind = item.direction==='receivable' ? 'received' : 'paid';
    const doc = await _allocDoc((kind==='received'?'R':'P')+methodCode);
    const proof = body.proof ? await _saveProof(body.proof) : {file:'',name:''};
    const date = body.date ? (_parseDate(body.date) || (()=>{throw new Error('日期無法識別')})()) : _todayHKT();
    const row = await _insert('settlements', { doc_no:doc, kind, target_type:item.type,
      target_id:item.id, order_no:item.orderNo, company:item.company, amount,
      method:methodCode, date, note:String(body.note||''), source:'manual',
      proof_file:proof.file, proof_name:proof.name, recorded_at:_nowHKT(), created_by:_who() });
    return { id:row.id, docNo:doc };
  }
  if(seg[1]==='settlements' && seg.length===3){
    const s = (await _select('settlements',`select=*&id=eq.${Number(seg[2])}`))[0];
    if(!s || s.voided) throw new Error('找不到記錄');
    if(s.batch_id) throw new Error('批次內記錄不可逐筆編輯／刪除，請成批撤銷');
    if(s.source==='public') throw new Error('公賬已收款請在收客訂單表單修改');
    if(s.source==='agency_collect') throw new Error('代收記錄請在收客訂單表單修改代收款');
    if(body.action==='delete'){ await _update('settlements', s.id, {voided:true}); return {ok:true}; }
    if(body.action==='edit'){
      const amount = _round2(_num(body.amount));
      if(!(amount>0)) throw new Error('金額必須大於 0');
      const newMethod = METHODS[body.method] ? body.method : s.method;
      const all=await _loadAll();
      const target = s.target_type==='record'
        ? all.records.find(x=>x.id===s.target_id) : all.expenses.find(x=>x.id===s.target_id);
      if(target){
        const totalAbs = Math.abs(_num(s.target_type==='record'?target.receivable:target.total_cny));
        const others = _round2(all.settlements.filter(x=>x.id!==s.id&&!x.voided
          &&x.target_type===s.target_type&&x.target_id===s.target_id&&x.kind===s.kind
          &&x.source!=='agency_collect').reduce((a,x)=>a+_num(x.amount),0));
        if(amount > totalAbs-others+0.005)
          throw new Error(`金額 ¥${amount} 超過未結清餘額 ¥${_round2(totalAbs-others)}`);
      }
      const patch = { amount, method:newMethod,
        date: body.date ? (_parseDate(body.date)||s.date) : s.date,
        note: String(body.note ?? s.note) };
      if(newMethod!==s.method)
        patch.doc_no = await _allocDoc((s.kind==='received'?'R':'P')+newMethod);
      await _update('settlements', s.id, patch);
      return {ok:true, docNo:patch.doc_no||s.doc_no};
    }
    throw new Error('未知操作');
  }
  if(pathname==='/api/bulk-settlement'){
    const methodCode = METHODS[body.method] ? body.method : null;
    if(!methodCode) throw new Error('請選擇收付方式 A–E');
    const allocMap=new Map();
    for(const a of (body.allocations||[])){ if(!(_num(a.amount)>0)) continue;
      const k=a.targetType+':'+Number(a.targetId);
      allocMap.set(k,{targetType:a.targetType,targetId:Number(a.targetId),
        amount:_round2((allocMap.get(k)?.amount||0)+_num(a.amount))}); }
    const allocs=[...allocMap.values()];
    if(!allocs.length) throw new Error('沒有分配金額');
    const {records, expenses, settlements} = await _loadAll();
    const items = _outstandingItems(records, expenses, _settlementSums(settlements));
    let kind=null, total=0; const resolved=[];
    for(const a of allocs){
      const item = items.find(i=>i.type===a.targetType && i.id===Number(a.targetId));
      if(!item) throw new Error('有訂單已結清或不存在，請刷新再試');
      if(item.company!==body.company) throw new Error('分配訂單與公司不符');
      const k = item.direction==='receivable' ? 'received' : 'paid';
      if(kind && kind!==k) throw new Error('一次過收／付不可混合應收與應付');
      kind=k;
      const amount = _round2(_num(a.amount)); _validateAllocation(item, amount);
      total = _round2(total+amount); resolved.push({item, amount});
    }
    const proof = body.proof ? await _saveProof(body.proof) : {file:'',name:''};
    const batchNo = await _allocDoc((kind==='received'?'R':'P')+methodCode);
    const date = body.date ? (_parseDate(body.date) || (()=>{throw new Error('日期無法識別')})()) : _todayHKT();
    const batch = await _insert('settlement_batches', { batch_no:batchNo, kind,
      company:body.company, method:methodCode, total, date, note:String(body.note||''),
      proof_file:proof.file, proof_name:proof.name, recorded_at:_nowHKT(), created_by:_who() });
    for(const {item, amount} of resolved){
      await _insert('settlements', { doc_no:batchNo, kind, target_type:item.type,
        target_id:item.id, order_no:item.orderNo, company:item.company, amount,
        method:methodCode, date, note:String(body.note||''), batch_id:batch.id,
        source:'bulk', recorded_at:_nowHKT(), created_by:_who() });
    }
    return { batchNo, total, count:resolved.length };
  }
  if(pathname==='/api/agency-collect-batch'){
    const methodCode = METHODS[body.method] ? body.method : null;
    if(!methodCode) throw new Error('請選擇收款方式 A–E');
    const date = body.date ? (_parseDate(body.date) || (()=>{throw new Error('代收日期無法識別')})()) : _todayHKT();
    const merged = new Map();
    for(const a of (body.allocations||[])){
      const amount = _round2(_num(a.amount));
      if(amount<0) throw new Error('代收金額不可為負數');
      const id = Number(a.recordId ?? a.targetId);
      if(amount>0) merged.set(id, (merged.get(id)||0)+amount);
    }
    if(!merged.size) throw new Error('請勾選訂單並填寫代收金額');
    let total=0; const resolved=[];
    for(const [recordId, raw] of merged){
      const rec = (await _select('records',`select=*&id=eq.${recordId}`))[0];
      if(!rec) throw new Error('有訂單不存在，請刷新再試');
      if(rec.departure_date!==date) throw new Error(`${rec.order_no} 出發日期不是 ${date}，請刷新再試`);
      const amount = _round2(raw); total = _round2(total+amount); resolved.push({rec, amount});
    }
    const batchNo = await _allocDoc('R'+methodCode);
    const batch = await _insert('settlement_batches', { batch_no:batchNo,
      kind:'agency_collect', company:'當天代收', method:methodCode, total, date,
      note:String(body.note||'當天代收'), recorded_at:_nowHKT(), created_by:_who() });
    for(const {rec, amount} of resolved){
      await _insert('settlements', { doc_no:batchNo, kind:'received', target_type:'record',
        target_id:rec.id, order_no:rec.order_no, company:rec.agency, amount,
        method:methodCode, date, note:'代收（領隊早上代收）', batch_id:batch.id,
        source:'agency_collect', recorded_at:_nowHKT(), created_by:_who() });
      const d = { ...(rec.data||{}) };
      d.agencyCollect = _round2(_num(d.agencyCollect)+amount);
      d.agencyCollectMethod = methodCode;
      await _update('records', rec.id, { data:d, updated_at:_nowHKT() });
    }
    return { batchNo, total, count:resolved.length, date };
  }
  if(seg[1]==='batches' && seg[3]==='void'){
    const b = (await _select('settlement_batches',`select=*&id=eq.${Number(seg[2])}`))[0];
    if(!b) throw new Error('找不到批次');
    if(b.voided) throw new Error('批次已撤銷');
    if(b.kind==='agency_collect'){
      const rows = await _select('settlements',`select=*&batch_id=eq.${b.id}&voided=eq.false`);
      for(const s of rows){
        const rec = (await _select('records',`select=*&id=eq.${s.target_id}`))[0];
        if(!rec) continue;
        const d = { ...(rec.data||{}) };
        d.agencyCollect = Math.max(0, _round2(_num(d.agencyCollect)-_num(s.amount)));
        if(d.agencyCollect<=0.005){ d.agencyCollect=0; d.agencyCollectMethod=''; }
        await _update('records', rec.id, { data:d, updated_at:_nowHKT() });
      }
    }
    await _update('settlement_batches', b.id, {voided:true});
    await _rest(`/settlements?batch_id=eq.${b.id}`,
      {method:'PATCH',body:JSON.stringify({voided:true})});
    return {ok:true};
  }
  if(pathname==='/api/manual-entries'){
    const date = body.date ? (_parseDate(body.date) || (()=>{throw new Error('日期無法識別')})()) : _todayHKT();
    const amount = _round2(_num(body.amount));
    if(!(amount>0)) throw new Error('金額必須大於 0');
    const fields = { kind: body.kind==='expense'?'expense':'income', date,
      counterparty:String(body.counterparty||''), category:String(body.category||''),
      amount, method: METHODS[body.method]?body.method:(()=>{throw new Error('請選擇收付方式 A–E')})(),
      related_order:String(body.relatedOrder||''), note:String(body.note||'') };
    if(body.id) await _update('manual_entries', Number(body.id), fields);
    else await _insert('manual_entries', { ...fields, recorded_at:_nowHKT(), created_by:_who() });
    return {ok:true};
  }
  if(seg[1]==='manual-entries' && seg[3]==='delete'){
    await _delete('manual_entries', Number(seg[2]));
    return {ok:true};
  }
  if(pathname==='/api/overview'){
    const {records, expenses, settlements} = await _loadAll();
    const sums = _settlementSums(settlements);
    const recViews = records.map(r=>_recordView(r, settlements, sums));
    const expViews = expenses.map(e=>_expenseView(e, sums));
    const items = _outstandingItems(records, expenses, sums);
    const byItinerary={}, byAgency={};
    for(const r of recViews){
      const it = r.data.itinerary || '未填行程';
      byItinerary[it] = byItinerary[it] || {name:it,count:0,guests:0,receivable:0};
      byItinerary[it].count++; byItinerary[it].guests+=r.guestCount;
      byItinerary[it].receivable=_round2(byItinerary[it].receivable+r.receivable);
      const ag = r.agency || '未填組團社';
      byAgency[ag] = byAgency[ag] || {name:ag,count:0,guests:0,receivable:0,received:0};
      byAgency[ag].count++; byAgency[ag].guests+=r.guestCount;
      byAgency[ag].receivable=_round2(byAgency[ag].receivable+r.receivable);
      byAgency[ag].received=_round2(byAgency[ag].received+r.received);
    }
    // 總覽四組數字（與會計邏輯一致：代收不計入已收，撤銷不計）
    const receivableTotal=_round2(
      recViews.filter(r=>r.receivable>0).reduce((s,r)=>s+r.receivable,0) +
      expViews.filter(e=>e.totalCny<0).reduce((s,e)=>s-e.totalCny,0));
    const receivedTotal=_round2(settlements
      .filter(x=>!x.voided && x.source!=='agency_collect' && x.kind==='received')
      .reduce((s,x)=>s+_num(x.amount),0));
    const payableTotal=_round2(
      expViews.filter(e=>e.totalCny>0).reduce((s,e)=>s+e.totalCny,0) +
      recViews.filter(r=>r.receivable<0).reduce((s,r)=>s-r.receivable,0));
    const paidTotal=_round2(settlements
      .filter(x=>!x.voided && x.source!=='agency_collect' && x.kind==='paid')
      .reduce((s,x)=>s+_num(x.amount),0));
    return {
      recordCount:recViews.length,
      guestCount:recViews.reduce((s,r)=>s+r.guestCount,0),
      receivable:_round2(recViews.reduce((s,r)=>s+r.receivable,0)),
      received:_round2(recViews.reduce((s,r)=>s+r.received,0)),
      expenseTotal:_round2(expViews.reduce((s,e)=>s+e.totalCny,0)),
      outstandingReceivable:_round2(items.filter(i=>i.direction==='receivable').reduce((s,i)=>s+i.balance,0)),
      outstandingPayable:_round2(items.filter(i=>i.direction==='payable').reduce((s,i)=>s+i.balance,0)),
      receivableTotal, receivedTotal,
      receivableBalance:_round2(receivableTotal-receivedTotal),
      payableTotal, paidTotal,
      payableBalance:_round2(payableTotal-paidTotal),
      profit:_round2(receivableTotal-payableTotal),
      byItinerary:Object.values(byItinerary), byAgency:Object.values(byAgency) };
  }
  throw new Error('找不到接口 ' + pathname);
}
const post = (path, body) => api(path, { method:'POST', body: JSON.stringify(body||{}) });

// ---------- CSV export (client-side) ----------
const _escCsv = v => '"' + String(v ?? '').replace(/"/g,'""') + '"';
function _downloadCsv(filename, rows){
  const blob = new Blob(['\uFEFF' + rows.map(r=>r.map(_escCsv).join(',')).join('\r\n')],
    { type:'text/csv; charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
}
async function exportCsv(kind){
  try {
    const {records, expenses, settlements, manual} = await _loadAll();
    const sums = _settlementSums(settlements);
    if(kind==='records'){
      const rows = [['訂單號','曾用訂單號','錄單日期及時間','組團社','篩選行程','接團地','完團地','出發日期','返程日期',
        '客人姓名','客人人數','手機號','線路費用(人民幣)','應收(人民幣)','已收(人民幣)','未收/應付(人民幣)','公賬已收款(人民幣)',
        '代收款(人民幣)','代收方式','代收單號']];
      for(const r of [...records].sort((a,b)=>(a.departure_date+a.order_no).localeCompare(b.departure_date+b.order_no))
          .map(x=>_recordView(x, settlements, sums))){
        rows.push([r.orderNo, r.prevOrderNos.join(' '), r.recordedAt.replace('T',' '), r.agency,
          r.data.itinerary||'', r.data.pickup||'', r.data.endPlace||'', r.departureDate,
          r.data.returnDate||'', (r.data.guests||[]).map(g=>g.name).filter(Boolean).join('、'),
          r.guestCount, (r.data.guests||[]).map(g=>g.phone).filter(Boolean).join('、'),
          _round2(_num(r.data.routePeople)*_num(r.data.routePrice)), r.receivable, r.received,
          r.outstanding, r.publicReceived, r.agencyCollect,
          r.agencyCollectMethod ? r.agencyCollectMethod+'. '+METHODS[r.agencyCollectMethod]
            : (r.agencyCollectPending ? '待選代收方式生成單號' : ''),
          r.agencyCollectDocs.join(' ')]);
      }
      _downloadCsv('qy-records.csv', rows);
    } else if(kind==='expenses'){
      const rows = [['訂單號','錄單日期及時間','出團日期','使用日期','供應商','類別','數量','單價','貨幣','匯率','費用總數(人民幣)','已付(人民幣)','已收(人民幣)','備註']];
      for(const e of [...expenses].sort((a,b)=>(a.departure_date+a.order_no).localeCompare(b.departure_date+b.order_no))
          .map(x=>_expenseView(x, sums)))
        rows.push([e.orderNo, e.recordedAt.replace('T',' '), e.tourDate, e.departureDate, e.supplier,
          e.category, e.quantity, e.unitPrice, e.currency, e.rate, e.totalCny, e.paid,
          e.received, e.remarks]);
      _downloadCsv('qy-expenses.csv', rows);
    } else {
      const rows = [['類型','單號/批次號','訂單號','公司','收付方式','日期','金額(人民幣)','狀態','備註']];
      for(const s of [...settlements].sort((a,b)=>a.id-b.id))
        rows.push([s.source==='agency_collect'?'已收（代收）':(s.kind==='received'?'已收':'已付'),
          s.doc_no, s.order_no, s.company, s.method+'. '+(METHODS[s.method]||''), s.date,
          _num(s.amount), s.voided?'已撤銷':'有效', s.note]);
      for(const m of [...manual].sort((a,b)=>a.id-b.id))
        rows.push([m.kind==='income'?'手動收入':'手動支出','',m.related_order,m.counterparty,
          m.method+'. '+(METHODS[m.method]||''), m.date, _num(m.amount), '有效', m.note]);
      _downloadCsv('qy-accounting.csv', rows);
    }
  } catch(e){ alert(e.message); }
}

// ---------- backup export / restore（完整備份 JSON） ----------
/* 備份包全部資料表（連單號流水），證明附件本身在 Storage，備份只記檔案名。
   還原需要一次性 SQL（見 backup-setup.sql / schema.sql 尾段）：
   id 改 generated by default、order_number_sequences 授權、
   qy_fix_identity_sequences() 把 identity 流水推到 max(id) 之後。
   還原前會先做 preflight，未做 SQL 就中止，唔會刪現有資料。 */
const BACKUP_VERSION = 1;
const BACKUP_TABLES = ['records','expenses','settlements','settlement_batches',
  'manual_entries','suppliers','expense_categories','agencies','order_number_sequences'];
const BACKUP_LABELS = { records:'收客訂單', expenses:'支出記錄', settlements:'已收／已付記錄',
  settlement_batches:'收付批次', manual_entries:'手動會計入賬', suppliers:'供應商',
  expense_categories:'支出類別', agencies:'組團社', order_number_sequences:'單號流水' };
const BACKUP_COLUMNS = {
  agencies:['id','name','sort'],
  suppliers:['id','name'],
  expense_categories:['id','name','sort'],
  records:['id','order_no','prev_order_nos','agency','departure_date','receivable',
    'public_received','guest_count','data','recorded_at','created_by','updated_at'],
  expenses:['id','order_no','departure_date','tour_date','supplier','category','quantity','unit_price',
    'currency','rate','total_cny','remarks','recorded_at','created_by'],
  settlement_batches:['id','batch_no','kind','company','method','total','date','note',
    'proof_file','proof_name','voided','recorded_at','created_by'],
  settlements:['id','doc_no','kind','target_type','target_id','order_no','company','amount',
    'method','date','note','batch_id','source','proof_file','proof_name','voided',
    'recorded_at','created_by'],
  manual_entries:['id','kind','date','counterparty','category','amount','method',
    'related_order','note','recorded_at','created_by'],
  order_number_sequences:['key','next_val'],
};
async function _selectAllRows(table){
  const order = table==='order_number_sequences' ? 'key.asc' : 'id.asc';
  const rows = [], pageSize = 1000;
  for(let offset=0; ; offset+=pageSize){
    const page = await _rest(`/${table}?select=*&order=${order}&limit=${pageSize}&offset=${offset}`);
    rows.push(...page);
    if(page.length < pageSize) break;
  }
  return rows;
}
function _backupCounts(tables){
  const counts = {};
  for(const t of BACKUP_TABLES) counts[t] = (tables[t]||[]).length;
  return counts;
}
async function exportBackup(){
  const tables = {};
  try {
    for(const t of BACKUP_TABLES) tables[t] = await _selectAllRows(t);
  } catch(e){
    if(/permission denied|order_number_sequences/i.test(e.message))
      throw new Error('未有單號流水表權限，備份前要先在 Supabase SQL Editor 執行一次備份設定 SQL（backup-setup.sql）。（' + e.message + '）');
    throw e;
  }
  const now = _nowHKT(); // YYYY-MM-DDTHH:mm:ss（香港時間）
  const backup = { app:'QY統計系統', version:BACKUP_VERSION,
    exported_at:now.replace('T',' ') + ' (HKT)',
    exported_by:_who(),
    note:'證明附件在 Supabase Storage，備份只包含檔案名，不包含附件本身。',
    counts:_backupCounts(tables), tables };
  const filename = `QY備份-${now.slice(0,10).replace(/-/g,'')}-${now.slice(11,13)}${now.slice(14,16)}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type:'application/json; charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
  return { filename, counts:backup.counts, exported_at:backup.exported_at };
}
function parseBackup(text){
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('備份檔不是有效的 JSON，無法還原'); }
  if(!b || typeof b!=='object' || Array.isArray(b)) throw new Error('備份檔格式不正確');
  if(b.app !== 'QY統計系統') throw new Error('這不是 QY統計系統 的備份檔');
  if(b.version !== BACKUP_VERSION)
    throw new Error(`備份檔版本不支援（version=${b.version}，系統支援 version=${BACKUP_VERSION}）`);
  if(!b.tables || typeof b.tables!=='object') throw new Error('備份檔缺少 tables 資料');
  for(const t of BACKUP_TABLES){
    const rows = b.tables[t];
    if(!Array.isArray(rows)) throw new Error(`備份檔缺少「${BACKUP_LABELS[t]}」資料表`);
    const seen = new Set();
    for(const row of rows){
      if(!row || typeof row!=='object' || Array.isArray(row))
        throw new Error(`備份檔「${BACKUP_LABELS[t]}」有不正確的記錄`);
      if(t==='order_number_sequences'){
        if(typeof row.key!=='string' || !row.key || !Number.isFinite(Number(row.next_val)))
          throw new Error('備份檔單號流水格式不正確');
        if(seen.has(row.key)) throw new Error(`備份檔單號流水重複：${row.key}`);
        seen.add(row.key);
      } else {
        if(!Number.isInteger(Number(row.id)) || Number(row.id)<=0)
          throw new Error(`備份檔「${BACKUP_LABELS[t]}」有不正確的 id`);
        if(seen.has(Number(row.id))) throw new Error(`備份檔「${BACKUP_LABELS[t]}」id 重複：${row.id}`);
        seen.add(Number(row.id));
      }
    }
  }
  // 唯一鍵檢查（避免還原中途先撞 unique）
  for(const [t,field] of [['records','order_no'],['expenses','order_no'],
      ['settlement_batches','batch_no'],['agencies','name'],['suppliers','name'],
      ['expense_categories','name']]){
    const seen = new Set();
    for(const row of b.tables[t]){
      const v = String(row[field] ?? '');
      if(!v) throw new Error(`備份檔「${BACKUP_LABELS[t]}」有記錄缺少 ${field}`);
      if(seen.has(v)) throw new Error(`備份檔「${BACKUP_LABELS[t]}」${field} 重複：${v}`);
      seen.add(v);
    }
  }
  // 批次外鍵必須存在，否則 insert 會失敗
  const batchIds = new Set(b.tables.settlement_batches.map(r=>Number(r.id)));
  for(const s of b.tables.settlements){
    if(s.batch_id!=null && !batchIds.has(Number(s.batch_id)))
      throw new Error(`備份檔已收／已付記錄 id=${s.id} 指向不存在的批次 id=${s.batch_id}`);
  }
  b.counts = _backupCounts(b.tables);
  return b;
}
const BACKUP_SQL_HINT = '還原前要先在 Supabase SQL Editor 執行一次備份設定 SQL（backup-setup.sql），執行後再還原。現有資料未有被刪改。';
async function _restorePreflight(){
  try { await _rest('/order_number_sequences?select=key&limit=1'); }
  catch(e){ throw new Error('未有單號流水表權限。' + BACKUP_SQL_HINT + '（' + e.message + '）'); }
  try { await _rest('/rpc/qy_fix_identity_sequences', { method:'POST', body:'{}' }); }
  catch(e){ throw new Error('未有 qy_fix_identity_sequences 函數。' + BACKUP_SQL_HINT + '（' + e.message + '）'); }
  // 試 explicit id insert（generated always 會失敗）；用負 id + 臨時名，試完即刪
  const testName = '__qy_restore_test__';
  await _rest('/suppliers?id=eq.-987654321', { method:'DELETE',
    headers:{ 'Prefer':'return=minimal' } }).catch(()=>{});
  try {
    await _rest('/suppliers', { method:'POST', headers:{ 'Prefer':'return=minimal' },
      body: JSON.stringify({ id:-987654321, name:testName }) });
  } catch(e){
    throw new Error('資料表 id 未改成 generated by default。' + BACKUP_SQL_HINT + '（' + e.message + '）');
  }
  await _rest('/suppliers?id=eq.-987654321', { method:'DELETE',
    headers:{ 'Prefer':'return=minimal' } }).catch(()=>{});
}
async function restoreBackup(backup){
  const b = parseBackup(JSON.stringify(backup)); // 再驗一次，唔信 caller
  await _restorePreflight(); // 未做 SQL 就喺刪資料前中止
  const deleteOrder = ['settlements','settlement_batches','manual_entries','records',
    'expenses','suppliers','expense_categories','agencies','order_number_sequences'];
  const insertOrder = ['agencies','suppliers','expense_categories','records','expenses',
    'settlement_batches','settlements','manual_entries','order_number_sequences'];
  const done = [];
  try {
    for(const t of deleteOrder){
      const filter = t==='order_number_sequences' ? 'key=not.is.null' : 'id=not.is.null';
      await _rest(`/${t}?${filter}`, { method:'DELETE', headers:{ 'Prefer':'return=minimal' } });
      done.push(`已清空${BACKUP_LABELS[t]}`);
    }
    for(const t of insertOrder){
      const cols = BACKUP_COLUMNS[t];
      const rows = b.tables[t].map(row=>{
        const clean = {};
        for(const c of cols) if(row[c]!==undefined) clean[c] = row[c];
        return clean;
      });
      for(let i=0; i<rows.length; i+=500){
        await _rest('/' + t, { method:'POST', headers:{ 'Prefer':'return=minimal' },
          body: JSON.stringify(rows.slice(i, i+500)) });
      }
      done.push(`已還原${BACKUP_LABELS[t]} ${rows.length} 筆`);
    }
    await _rest('/rpc/qy_fix_identity_sequences', { method:'POST', body:'{}' });
    done.push('已校正 identity 流水');
    // 核對筆數
    const actual = {};
    for(const t of BACKUP_TABLES) actual[t] = (await _selectAllRows(t)).length;
    for(const t of BACKUP_TABLES)
      if(actual[t] !== b.counts[t])
        throw new Error(`還原後核對不符：「${BACKUP_LABELS[t]}」應有 ${b.counts[t]} 筆，實際 ${actual[t]} 筆`);
    return { counts:b.counts, exported_at:b.exported_at || '' };
  } catch(e){
    const err = new Error('還原中途失敗，資料可能不完整（還原不是交易性操作，無法自動回復）。'
      + '請勿繼續入單，先重新還原同一備份檔，或聯絡管理員。'
      + `\n已完成步驟：${done.join('；') || '未開始刪資料'}`
      + `\n錯誤：${e.message}`);
    err.partial = done;
    throw err;
  }
}
