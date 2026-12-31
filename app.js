'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
const money=n=>(num(n)<0?'-¥':'¥')+Math.abs(num(n)).toLocaleString('zh-HK',{minimumFractionDigits:2,maximumFractionDigits:2});
let me=null, page='overview', cache={};
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;setTimeout(()=>t.hidden=true,3200)}
function parseDateInput(s){
  if(!s)return''; s=String(s).trim(); if(!s)return'';
  let m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)||s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/)||s.match(/^(\d{4})(\d{2})(\d{2})$/);
  let y,mo,d;
  if(m){y=+m[1];mo=+m[2];d=+m[3]}
  else{m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);if(!m)return null;d=+m[1];mo=+m[2];y=+m[3]}
  const dt=new Date(Date.UTC(y,mo-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;
  return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function ageOf(birth){
  const b=parseDateInput(birth); if(!b)return'';
  const t=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Hong_Kong'}));
  const [y,m,d]=b.split('-').map(Number);
  let a=t.getFullYear()-y; if(t.getMonth()+1<m||(t.getMonth()+1===m&&t.getDate()<d))a--;
  return a>=0?a:'';
}
function nights(a,b){const x=parseDateInput(a),y=parseDateInput(b);if(!x||!y)return'';
  const n=(Date.parse(y)-Date.parse(x))/86400000;return n<0?'⚠ 退房早於入住':n}
function openModal(html,narrow){const c=$('#modalCard');c.innerHTML=html;c.className='modal-card'+(narrow?' narrow':'');$('#modal').hidden=false;$('#modal').scrollTop=0;c.scrollTop=0}
function closeModal(){$('#modal').hidden=true;$('#modalCard').innerHTML=''}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
async function fileToProof(input){
  const f=input&&input.files&&input.files[0]; if(!f)return null;
  if(f.size>10*1024*1024)throw new Error('證明附件不可超過 10MB');
  const dataUrl=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f)});
  return {name:f.name,dataUrl};
}
const proofLink=(file,name)=>file?`<a href="#" onclick="openProof(decodeURIComponent('${encodeURIComponent(file)}'));return false">${esc(name||'查看證明')}</a>`:'';

// 欄寬自行調整：拖表頭右邊，寬度記住喺本機；雙擊還原
function makeResizable(table,key){
  if(!table||table.dataset.resizable)return; table.dataset.resizable='1';
  const ths=[...table.querySelectorAll('tr:first-child th')];
  let saved=[]; try{saved=JSON.parse(localStorage.getItem('qyColWidths-'+key)||'[]')}catch(e){}
  const apply=ws=>{ if(!ws.length)return; table.style.tableLayout='fixed'; table.style.width='100%';
    const total=ws.reduce((a,b)=>a+(b||0),0)||1;
    ths.forEach((th,i)=>{if(ws[i])th.style.width=(ws[i]/total*100)+'%'}); };
  apply(saved);
  ths.forEach((th,i)=>{
    if(i===ths.length-1)return;
    th.style.position='relative';
    const h=document.createElement('span'); h.className='col-resize'; h.title='拖動調整欄寬，雙擊還原';
    th.appendChild(h);
    h.addEventListener('dblclick',e=>{e.preventDefault();localStorage.removeItem('qyColWidths-'+key);
      table.style.tableLayout='';table.style.width='';ths.forEach(x=>x.style.width='')});
    h.addEventListener('mousedown',e=>{
      e.preventDefault();
      if(table.style.tableLayout!=='fixed'){
        const ws=ths.map(x=>Math.round(x.getBoundingClientRect().width)); apply(ws);
      }
      const next=ths[i+1];
      const startX=e.clientX, startW=th.getBoundingClientRect().width;
      const startNext=next?next.getBoundingClientRect().width:0;
      const move=ev=>{let dx=ev.clientX-startX;
        dx=Math.max(50-startW,Math.min(dx,startNext-50));
        const total=table.getBoundingClientRect().width;
        th.style.width=((startW+dx)/total*100)+'%';
        if(next)next.style.width=((startNext-dx)/total*100)+'%'};
      const up=()=>{document.removeEventListener('mousemove',move);document.removeEventListener('mouseup',up);
        try{localStorage.setItem('qyColWidths-'+key,JSON.stringify(ths.map(x=>Math.round(x.getBoundingClientRect().width))))}catch(err){}};
      document.addEventListener('mousemove',move);document.addEventListener('mouseup',up);
    });
  });
}

// ---------- auth ----------
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=e.target.querySelector('button[type=submit]');
  $('#loginError').textContent='登入中…'; if(btn)btn.disabled=true;
  try{ me=await supabaseLogin($('#loginUser').value,$('#loginPass').value); $('#loginError').textContent='登入成功，載入系統中…'; enterApp(); }
  catch(err){ const m=/invalid login credentials/i.test(err.message)?'電郵或密碼不正確，或帳號未在 Supabase 建立／未確認':err.message;
    $('#loginError').textContent=m; }
  finally{ if(btn)btn.disabled=false; }
});
$('#logoutBtn').addEventListener('click',async()=>{await supabaseLogout();location.reload()});
$('#changePwBtn').addEventListener('click',()=>{
  openModal(`<h3>更改密碼</h3><div class="grid" style="grid-template-columns:1fr">
    
    <label>新密碼（最少 6 位）<input type="password" id="cpNew"></label></div>
    <div class="toolbar"><button class="primary" id="cpSave">儲存</button><button onclick="closeModal()">取消</button></div>`,true);
  $('#cpSave').onclick=async()=>{try{await supabaseChangePassword($('#cpNew').value);
    closeModal();toast('密碼已更改')}catch(e){alert(e.message)}};
});
function enterApp(){
  $('#loginView').hidden=true;$('#appView').hidden=false;
  $('#whoami').textContent=me.username+(me.role==='admin'?'（管理員）':'');
  showPage('overview');
}
$$('#mainNav button').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
async function showPage(p){
  page=p;
  $$('#mainNav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));
  const main=$('#main'); main.innerHTML='<p class="muted">載入中…</p>';
  try{
    if(p==='overview')await renderOverview(main);
    else if(p==='records')await renderRecords(main);
    else if(p==='expenses')await renderExpenses(main);
    else if(p==='accounting')await renderAccounting(main);
    
  }catch(e){ main.innerHTML=`<p class="error">${esc(e.message)}</p>`; }
}

// ---------- overview ----------
async function renderOverview(main){
  const o=await api('/api/overview');
  main.innerHTML=`<h2>總覽</h2>
  <div class="cards cards-2">
    <div class="card"><div class="k">收客訂單</div><div class="v">${o.recordCount} 張</div></div>
    <div class="card"><div class="k">客人總數</div><div class="v">${o.guestCount} 位</div></div>
  </div>
  <div class="cards cards-3">
    <div class="card"><div class="k">應收總額（人民幣）</div><div class="v money">${money(o.receivableTotal)}</div></div>
    <div class="card"><div class="k">已收款（人民幣）</div><div class="v money">${money(o.receivedTotal)}</div></div>
    <div class="card"><div class="k">應收餘額（人民幣）</div><div class="v money">${money(o.receivableBalance)}</div></div>
  </div>
  <div class="cards cards-3">
    <div class="card"><div class="k">應付總額（人民幣）</div><div class="v money">${money(o.payableTotal)}</div></div>
    <div class="card"><div class="k">已付款（人民幣）</div><div class="v money">${money(o.paidTotal)}</div></div>
    <div class="card"><div class="k">應付餘額（人民幣）</div><div class="v money">${money(o.payableBalance)}</div></div>
  </div>
  <div class="cards cards-1">
    <div class="card"><div class="k">利潤（人民幣）</div><div class="v money">${money(o.profit)}</div></div>
  </div>
  <h3>按行程統計</h3>
  <table><tr><th>行程</th><th>訂單</th><th>客人</th><th>應收</th></tr>
  ${o.byItinerary.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.count}</td><td>${x.guests}</td><td class="money">${money(x.receivable)}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">暫無資料</td></tr>'}</table>
  <h3>按組團社統計</h3>
  <table><tr><th>組團社</th><th>訂單</th><th>客人</th><th>應收</th><th>已收</th></tr>
  ${o.byAgency.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.count}</td><td>${x.guests}</td><td class="money">${money(x.receivable)}</td><td class="money">${money(x.received)}</td></tr>`).join('')||'<tr><td colspan="5" class="muted">暫無資料</td></tr>'}</table>
  <h3>備份與還原</h3>
  <div class="card">
    <p class="muted" style="margin-top:0">免費版資料庫沒有自動備份，建議每星期下載一次完整備份檔，存放在公司電腦或雲端硬碟。
    備份包含全部訂單、支出、會計記錄、名單及單號流水；證明附件本身存放在 Supabase Storage，備份只記錄檔案名，不包含附件。</p>
    <div class="toolbar" style="margin-bottom:0">
      <button class="primary" onclick="downloadBackup()">⬇ 下載備份</button>
      <button class="danger" onclick="document.querySelector('#restoreFile').click()">還原備份…</button>
      <input type="file" id="restoreFile" accept=".json,application/json" hidden onchange="pickRestoreFile(this)">
    </div>
  </div>`;
}
async function downloadBackup(){
  try{
    const r=await exportBackup();
    const total=Object.values(r.counts).reduce((a,b)=>a+b,0);
    toast(`備份已下載：${r.filename}（共 ${total} 筆）`);
  }catch(e){alert('備份失敗：'+e.message)}
}
async function pickRestoreFile(input){
  const f=input.files&&input.files[0]; input.value='';
  if(!f)return;
  let backup;
  try{ backup=parseBackup(await f.text()); }
  catch(e){alert(e.message);return}
  const rows=Object.keys(BACKUP_LABELS).map(t=>
    `<tr><td>${esc(BACKUP_LABELS[t])}</td><td>${backup.counts[t]} 筆</td></tr>`).join('');
  openModal(`<h3>還原備份</h3>
    <p>備份時間：<b>${esc(backup.exported_at||'（未記錄）')}</b>${backup.exported_by?` · 備份者：${esc(backup.exported_by)}`:''}</p>
    <table>${rows}</table>
    <p class="error" style="margin-top:12px">⚠ 警告：還原會刪除現時全部資料，改為備份檔的內容，無法復原。
    還原前請先下載一次現時資料的備份。證明附件不在備份檔內，還原不會刪改 Storage 附件。</p>
    <div class="toolbar"><button class="danger" id="restoreConfirm">確認還原，取代全部資料</button>
    <button onclick="closeModal()">取消</button></div>`,true);
  $('#restoreConfirm').onclick=async()=>{
    const btn=$('#restoreConfirm'); btn.disabled=true; btn.textContent='還原中，請勿關閉頁面…';
    try{
      const r=await restoreBackup(backup);
      closeModal();
      const total=Object.values(r.counts).reduce((a,b)=>a+b,0);
      alert(`還原成功，共 ${total} 筆，筆數核對無誤。`);
      showPage('overview');
    }catch(e){ btn.disabled=false; btn.textContent='確認還原，取代全部資料'; alert(e.message); }
  };
}

// ---------- records ----------
let recordFilter={q:'',day:'all',date:''};
function hktDate(offset=0){const d=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Hong_Kong'}));
  d.setDate(d.getDate()+offset);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
async function renderRecords(main){
  const [records,agencies]=await Promise.all([api('/api/records'),api('/api/agencies')]);
  cache.records=records;cache.agencies=agencies;
  main.innerHTML=`<h2>收客記錄</h2>
  <div class="toolbar">
    ${[['all','全部'],['yesterday','昨天'],['today','今天'],['tomorrow','明天']].map(([k,v])=>
      `<button data-day="${k}" class="${recordFilter.day===k?'primary':''}">${v}</button>`).join('')}
    <input id="recDate" placeholder="自訂出團日期，如 20261220" value="${esc(recordFilter.date)}" style="max-width:200px">
    <input type="search" id="recSearch" placeholder="搜尋訂單號／曾用訂單號／客人／組團社…" value="${esc(recordFilter.q)}">
    <span class="spacer"></span>
    <button onclick="exportCsv('records')">匯出 CSV</button>
    <button class="primary" id="newRecord">＋ 新增收客記錄</button>
  </div><div id="recSummary" class="muted"></div><div id="recList"></div>`;
  $$('#main [data-day]').forEach(b=>b.onclick=()=>{recordFilter.day=b.dataset.day;renderRecords(main)});
  $('#recDate').onchange=e=>{const p=parseDateInput(e.target.value);
    if(e.target.value&&!p){alert('日期無法識別');return} recordFilter.date=p||'';recordFilter.day=p?'custom':'all';drawRecords()};
  $('#recSearch').oninput=e=>{recordFilter.q=e.target.value;drawRecords()};
  $('#newRecord').onclick=()=>openRecordForm(null);
  drawRecords();
}
function drawRecords(){
  const q=recordFilter.q.trim().toLowerCase();
  let list=cache.records.filter(r=>{
    if(recordFilter.day==='yesterday'&&r.departureDate!==hktDate(-1))return false;
    if(recordFilter.day==='today'&&r.departureDate!==hktDate(0))return false;
    if(recordFilter.day==='tomorrow'&&r.departureDate!==hktDate(1))return false;
    if(recordFilter.day==='custom'&&r.departureDate!==recordFilter.date)return false;
    if(!q)return true;
    const hay=[r.orderNo,...r.prevOrderNos,...(r.agencyCollectDocs||[]),r.agency,r.departureDate,r.data.itinerary,r.data.pickup,r.data.endPlace,
      ...(r.data.guests||[]).flatMap(g=>[g.name,g.phone,g.idInfo])].join(' ').toLowerCase();
    return hay.includes(q);
  });
  const guests=list.reduce((s,r)=>s+r.guestCount,0);
  const recv=list.reduce((s,r)=>s+r.receivable,0), out=list.reduce((s,r)=>s+r.outstanding,0);
  $('#recSummary').textContent=`共 ${list.length} 張訂單 · ${guests} 位客人 · 應收 ${money(recv)} · 未收／應付 ${money(out)}（按出團日期篩選）`;
  $('#recList').innerHTML=list.length?`<table><tr><th>訂單號</th><th>出團日期</th><th>組團社／行程</th><th>客人</th><th><span style="color:#1565c0">應收</span>/<span style="color:#d32f2f">應付</span>（人民幣）</th><th>已收</th><th>狀態</th><th></th></tr>
  ${list.map(r=>`<tr>
    <td><b>${esc(r.orderNo)}</b>${r.prevOrderNos.length?`<div class="muted">曾用：${esc(r.prevOrderNos.join('、'))}</div>`:''}
      <div class="muted">錄單 ${esc(r.recordedAt.replace('T',' '))}</div></td>
    <td>${esc(r.departureDate||'—')}<div class="muted">${esc(r.data.pickup||'')} → ${esc(r.data.endPlace||'')}</div></td>
    <td>${esc(r.agency||'—')}<div class="muted">${esc(r.data.itinerary||'')}</div></td>
    <td>${esc((r.data.guests||[]).map(g=>g.name).filter(Boolean).join('、')||'—')}<div class="muted">${r.guestCount} 位</div></td>
    <td class="money">${r.receivable<0?`<span style="color:#d32f2f;font-weight:700">${money(-r.receivable)}</span>`:`<span style="color:#1565c0;font-weight:700">${money(r.receivable)}</span>`}</td>
    <td class="money">${money(r.received)}${r.agencyCollect>0?`<div class="muted">代收 ${money(r.agencyCollect)}${r.agencyCollectDocs.length?'（'+esc(r.agencyCollectDocs.join('、'))+'）':''}${r.agencyCollectPending?' <span class="badge orange">待選代收方式生成單號</span>':''}</div>`:''}</td>
    <td>${r.outstanding>0.005?`<span class="badge orange">${r.receivable<0?'未付':'未收'} ${money(r.outstanding)}</span>`:'<span class="badge green">已結清</span>'}</td>
    <td style="white-space:nowrap"><button onclick="openRecordForm(${r.id})">查看／編輯</button>
      <button onclick="copyRecord(${r.id})">複製</button>
      <button onclick="deleteRecord(${r.id},'${esc(r.orderNo)}')">刪除</button></td></tr>`).join('')}</table>`
    :'<p class="muted">沒有符合的記錄。</p>';
  makeResizable($('#recList table'),'records');
}
async function copyRecord(id){try{const r=await post(`/api/records/${id}/copy`);toast('已複製，新訂單號 '+r.orderNo);showPage('records')}catch(e){alert(e.message)}}
async function deleteRecord(id,no){if(!confirm(`確定刪除訂單 ${no}？訂單號不會重用。`))return;
  try{await post(`/api/records/${id}/delete`);toast('已刪除');showPage('records')}catch(e){alert(e.message)}}

const GROUP_COLORS=[['#eef4fb','#1769c2'],['#eef7ee','#2e7d32'],['#fdf3e7','#b45f06'],['#f3eefb','#6a3fb5'],
  ['#fdeef2','#b03060'],['#eaf6f6','#0f766e'],['#eef0fd','#3f51b5'],['#f7f3e8','#8a6d1a'],
  ['#eaf1fb','#2557a7'],['#e9f7ef','#1e7d4f']];
function groupHtml(idx,title,inner){
  const [bg,head]=GROUP_COLORS[idx%GROUP_COLORS.length];
  return `<section class="group" style="background:${bg};border-color:${head}"><h3 style="background:${head}">${title}</h3>${inner}</section>`;
}
const F=(label,field,type='text',extra='')=>`<label>${label}<input data-f="${field}" type="${type}" ${extra}></label>`;
const SEL=(label,field,opts)=>`<label>${label}<select data-f="${field}"><option value="">（未選）</option>${opts.map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>`;
const qtyPrice=(label,prefix)=>`${F(label+'數量',prefix+'Qty','number','min="0" step="any"')}${F(label+'單價 ¥',prefix+'Price','number','step="any"')}
  <label>${label}費用<input data-fee="${prefix}" readonly></label>`;

async function openRecordForm(id){
  if(!cache.records)cache.records=await api('/api/records');
  if(!cache.agencies)cache.agencies=await api('/api/agencies');
  const rec=id?cache.records.find(r=>r.id===id):null;
  const d=rec?JSON.parse(JSON.stringify(rec.data)):{guests:[{}],simMethod:'收客',sim1Price:8,sim2Price:0,simMultiPrice:0,insuranceMethod:'收客',insurancePrice:1,contractMethod:'收客',contractCopies:1,contractPrice:5};
  const agencies=(cache.agencies||[]).map(a=>a.name);
  if(d.agency&&!agencies.includes(d.agency))agencies.push(d.agency);
  const row3=inner=>`<div class="grid row3">${inner}</div>`;
  const park=(title,p)=>row3(qtyPrice('車位',p+'Seat'))+row3(qtyPrice('成人門票',p+'Adult'))
    +row3(qtyPrice('小童門票',p+'Child'))+row3(qtyPrice('老人門票',p+'Senior'))
    +`<div class="grid row3"><label>${title}應收費用<input data-park-total="${p}" readonly></label></div>`;
  const stay=(side,p)=>`<div class="grid">
    ${F(side+'酒店要求',p+'HotelReq')}${F('酒店鑽級',p+'Diamond')}${F('房數（雙人間）',p+'Double','number','min="0"')}
    ${F('房數（三人間／加床房）',p+'Triple','number','min="0"')}
    ${F(side+'入住日期',p+'Checkin','text','placeholder="如 20261220"')}
    ${F(side+'退房日期',p+'Checkout','text','placeholder="如 20261222"')}
    <label>${side}住宿晚數<input data-nights="${p}" readonly></label></div>`;
  openModal(`<h2>${rec?'編輯收客記錄':'新增收客記錄'}</h2>
  ${rec?`<p class="muted">訂單號 <b>${esc(rec.orderNo)}</b>${rec.prevOrderNos.length?' · 曾用訂單號 '+esc(rec.prevOrderNos.join('、')):''}
    · 錄單日期及時間 ${esc(rec.recordedAt.replace('T',' '))}（香港時間）</p>`
    :'<p class="muted">訂單號按出發日期自動生成（QY+YYMMDD+101起），錄單日期及時間自動生成。</p>'}
  <section class="group" style="background:#fff8e6;border-color:#b45f06">
    <h3 style="background:#b45f06">自動識別文字</h3>
    <label>貼上客人文字（簡繁混雜、任意次序均可），識別後填入下方欄位供核對，不會自動儲存；已有內容的欄位不會被覆寫。
      <textarea id="recognizeText" rows="4" placeholder="例如：明杰客人，12月20日出發，深圳接團，姓名：張三 13800138000，團費2人x300，兩日流量卡2張贈送…"></textarea></label>
    <div class="toolbar" style="margin:8px 0 0"><button type="button" class="primary" id="recognizeBtn">識別並填入</button></div>
    <div id="recognizeResult"></div>
  </section>
  <div class="grid">
    <label>組團社<select id="agencySel"><option value="">（未選）</option>
      ${agencies.map(a=>`<option ${a===d.agency?'selected':''}>${esc(a)}</option>`).join('')}
      <option value="__new">＋ 新增組團社…</option></select></label>
    <label id="agencyNewWrap" hidden>新組團社名稱<input id="agencyNew"></label>
  </div>
  ${groupHtml(0,'客人資料',`<div id="guests"></div><button type="button" id="addGuest">＋ 加一位客人</button>`)}
  ${groupHtml(1,'線路安排',`<div class="grid">
    ${SEL('篩選行程','itinerary',['香港一天遊','香港一天遊+自由行+澳門一天遊'])}
    ${SEL('接團地','pickup',['深圳','黃大仙','珠海','廣州'])}
    ${SEL('完團地','endPlace',['深圳','香港','廣州','珠海'])}
    ${F('出發日期','departureDate','text','placeholder="如 20261220"')}
    ${F('返程日期','returnDate','text','placeholder="如 20261222"')}
    ${F('線路人數','routePeople','number','min="0" step="any"')}${F('線路單價 ¥','routePrice','number','step="any"')}
    <label>線路費用<input data-fee="route" readonly></label></div>
    <label style="margin-top:10px">行程備註<textarea data-f="remarks" rows="2"></textarea></label>`)}
  ${groupHtml(2,'流量卡',`<div class="grid row3">${SEL('流量卡收費方式','simMethod',['收客','贈送'])}</div>
    ${row3(qtyPrice('一日流量卡','sim1'))}${row3(qtyPrice('兩日流量卡','sim2'))}${row3(qtyPrice('多日流量卡','simMulti'))}
    <div class="grid row3">${F('轉換插數量（贈送）','adapterQty','number','min="0"')}</div>`)}
  ${groupHtml(3,'保險及合同安排',row3(SEL('保險收費方式','insuranceMethod',['收客','贈送']))
    +`<div class="grid row4">${F('保險人數','insurancePeople','number','min="0" step="any"')}${F('保險天數','insuranceDays','number','min="0" step="any"')}${F('保險單價 ¥','insurancePrice','number','step="any"')}<label>保險費用<input data-fee="insurance" readonly></label></div>`
    +row3(SEL('合同收費方式','contractMethod',['收客','贈送']))
    +`<div class="grid row4">${F('合同份數','contractCopies','number','min="0" step="any"')}${F('合同單價 ¥','contractPrice','number','step="any"')}<label>合同費用<input data-fee="contract" readonly></label></div>`)}
  ${groupHtml(4,'其他',row3(F('公賬已收款 ¥','publicReceived','number','step="any"')
      +'<label>公賬收款證明（JPG/PNG/PDF）<input type="file" id="proofFile" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf"></label>')
    +row3(F('代收款（領隊早上代收）¥','agencyCollect','number','step="any" min="0"')
      +`<label>代收方式<select data-f="agencyCollectMethod"><option value="">（待選）</option>
      ${Object.entries(METHODS).map(([k,v])=>`<option value="${k}">${k}. ${v}</option>`).join('')}</select></label>`)
    +row3(F('離團費用 ¥','leavingFee','number','step="any"'))+`
    <p class="muted" id="agencyCollectHint"></p>
    <p class="muted">儲存後公賬已收款會同步會計已收記錄並生成 RA 單號；代收款選好代收方式儲存後亦會同步會計已收並生成 RA–RE 代收單號（不計入應收、不扣減未收）。${d.proofFile?'現有證明：'+proofLink(d.proofFile,d.proofName):''}</p>`)}
  ${groupHtml(5,'提前自費項目',row3(qtyPrice('提前購買飛車','fly'))+row3(qtyPrice('提前購買夜遊','night'))+row3(qtyPrice('提前購買蠟像館','wax')))}
  ${groupHtml(6,'香港住宿安排',stay('香港','hk'))}
  ${groupHtml(7,'珠海住宿安排',stay('珠海','zh'))}
  ${groupHtml(8,'迪士尼',park('迪士尼','disney'))}
  ${groupHtml(9,'海洋公園',park('海洋公園','ocean'))}
  <div class="footer-bar"><span class="total-big" id="receivableTotal"></span><span class="spacer" style="flex:1"></span>
    <button onclick="closeModal()">取消</button><button class="primary" id="saveRecord">儲存</button></div>`);
  // fill values
  $$('#modalCard [data-f]').forEach(el=>{const f=el.dataset.f;if(d[f]!==undefined&&d[f]!==null)el.value=d[f]});
  const guestsEl=$('#guests');
  function drawGuests(){
    guestsEl.innerHTML=d.guests.map((g,i)=>`<div class="guest"><div class="grid">
      <label>姓名<input data-g="${i}" data-k="name" value="${esc(g.name||'')}"></label>
      <label>身份資訊<input data-g="${i}" data-k="idInfo" value="${esc(g.idInfo||'')}"></label>
      <label>性別<select data-g="${i}" data-k="gender"><option value="">（未選）</option>
        ${['男','女'].map(x=>`<option ${g.gender===x?'selected':''}>${x}</option>`).join('')}</select></label>
      <label>出生年月日<input data-g="${i}" data-k="birth" value="${esc(g.birth||'')}" placeholder="如 19900101"></label>
      <label>年齡（自動）<input readonly value="${ageOf(g.birth)}"></label>
      <label>手機號<input data-g="${i}" data-k="phone" value="${esc(g.phone||'')}"></label></div>
      ${d.guests.length>1?`<button type="button" data-del-guest="${i}" style="margin-top:8px">刪除這位客人</button>`:''}</div>`).join('');
    $$('#guests [data-g]').forEach(el=>el.oninput=()=>{d.guests[+el.dataset.g][el.dataset.k]=el.value});
    $$('#guests [data-g]').forEach(el=>el.onchange=()=>{d.guests[+el.dataset.g][el.dataset.k]=el.value;if(el.dataset.k==='birth')drawGuests()});
    $$('#guests [data-del-guest]').forEach(b=>b.onclick=()=>{d.guests.splice(+b.dataset.delGuest,1);drawGuests()});
  }
  drawGuests();
  $('#addGuest').onclick=()=>{d.guests.push({});drawGuests()};
  $('#agencySel').onchange=e=>{$('#agencyNewWrap').hidden=e.target.value!=='__new'};
  function collect(){
    const out={...d,guests:d.guests};
    $$('#modalCard [data-f]').forEach(el=>out[el.dataset.f]=el.value);
    out.agency=$('#agencySel').value==='__new'?$('#agencyNew').value.trim():$('#agencySel').value;
    return out;
  }
  let autoReturn='',autoInsPeople='',autoInsDays='';
  function refresh(){
    const v0=collect();
    // 香港一天遊：返程日期默認等於出發日期（手動改過就唔覆寫）
    if(v0.itinerary==='香港一天遊'){
      const dep=parseDateInput(v0.departureDate||'');
      const retEl=$('#modalCard [data-f="returnDate"]');
      if(dep&&retEl&&(!retEl.value.trim()||retEl.value.trim()===autoReturn)){
        retEl.value=dep;autoReturn=dep;
      }
    }
    // 保險默認：人數=報名客數，天數=返程-出發（最少1日）；手動改過唔覆寫
    {
      const ipEl=$('#modalCard [data-f="insurancePeople"]');
      const guestN=d.guests.filter(g=>g.name||g.phone||g.idInfo).length||d.guests.length;
      if(ipEl&&(!ipEl.value.trim()||ipEl.value.trim()===autoInsPeople)){
        ipEl.value=guestN;autoInsPeople=String(guestN);
      }
      const idEl=$('#modalCard [data-f="insuranceDays"]');
      const dep=parseDateInput(v0.departureDate||''),ret=parseDateInput(v0.returnDate||'');
      if(idEl&&dep&&ret&&(!idEl.value.trim()||idEl.value.trim()===autoInsDays)){
        const days=Math.max(1,Math.round((Date.parse(ret)-Date.parse(dep))/86400000));
        idEl.value=days;autoInsDays=String(days);
      }
    }
    const v=collect();
    const fee=(prefix,q,p)=>{const el=$(`[data-fee="${prefix}"]`);if(el)el.value=money(num(v[q])*num(v[p]))};
    fee('route','routePeople','routePrice');
    const simGift=v.simMethod==='贈送';
    for(const k of ['sim1','sim2','simMulti']){
      const priceEl=$(`[data-f="${k}Price"]`);priceEl.readOnly=simGift;if(simGift)priceEl.value=0;
      fee(k,k+'Qty',k+'Price');
    }
    const insGift=v.insuranceMethod==='贈送',conGift=v.contractMethod==='贈送';
    const ip=$('[data-f="insurancePrice"]');ip.readOnly=insGift;if(insGift)ip.value=0;
    const cp=$('[data-f="contractPrice"]');cp.readOnly=conGift;if(conGift)cp.value=0;
    $('[data-fee="insurance"]').value=money(insGift?0:num(v.insurancePeople)*num(v.insuranceDays)*num(v.insurancePrice));
    $('[data-fee="contract"]').value=money(conGift?0:num(v.contractCopies)*num(v.contractPrice));
    for(const k of ['fly','night','wax'])fee(k,k+'Qty',k+'Price');
    let total=num(v.routePeople)*num(v.routePrice)+num(v.leavingFee);
    if(!simGift)for(const k of ['sim1','sim2','simMulti'])total+=num(v[k+'Qty'])*num(v[k+'Price']);
    if(!insGift)total+=num(v.insurancePeople)*num(v.insuranceDays)*num(v.insurancePrice);
    if(!conGift)total+=num(v.contractCopies)*num(v.contractPrice);
    for(const k of ['fly','night','wax'])total+=num(v[k+'Qty'])*num(v[k+'Price']);
    for(const p of ['disney','ocean']){
      let sub=0;
      for(const k of ['Seat','Adult','Child','Senior']){fee(p+k,p+k+'Qty',p+k+'Price');sub+=num(v[p+k+'Qty'])*num(v[p+k+'Price'])}
      $(`[data-park-total="${p}"]`).value=money(sub);total+=sub;
    }
    for(const p of ['hk','zh'])$(`[data-nights="${p}"]`).value=nights(v[p+'Checkin'],v[p+'Checkout']);
    const hintEl=$('#agencyCollectHint');
    if(hintEl){
      const amt=num(v.agencyCollect), docs=rec?rec.agencyCollectDocs||[]:[];
      const synced=rec?num(rec.agencyCollectSynced):0;
      hintEl.innerHTML=
        (docs.length?`代收單號：<b>${esc(docs.join('、'))}</b>（已同步會計已收 ${money(synced)}）`:'')+
        (amt>synced+0.005
          ?(v.agencyCollectMethod
            ?` ${docs.length?'· ':''}儲存後將生成 R${esc(v.agencyCollectMethod)} 代收單號（新增 ${money(amt-synced)}）`
            :` ${docs.length?'· ':''}<span class="badge orange">待選代收方式生成單號</span>`)
          :'');
    }
    $('#receivableTotal').innerHTML=total<0?`<span style="color:#d32f2f">應付總計（人民幣）${money(-total)}</span>`:`<span style="color:#1565c0">應收總計（人民幣）${money(total)}</span>`;
  }
  $$('#modalCard [data-f]').forEach(el=>{el.addEventListener('input',refresh);
    el.addEventListener('blur',()=>{if(/Date$|Checkin|Checkout/.test(el.dataset.f)&&el.value){
      const p=parseDateInput(el.value);if(p)el.value=p;refresh()}})});
  refresh();
  $('#recognizeBtn').onclick=()=>{
    const text=$('#recognizeText').value.trim();
    if(!text){alert('請先貼上要識別的文字');return}
    const r=QYRecognize.parse(text,agencies);
    const filled=[...r.filled],confirm=[...r.confirm];
    const dropFilled=label=>{const i=filled.findIndex(x=>x.startsWith(label+'：'));if(i>=0)filled.splice(i,1)};
    for(const [f,v] of Object.entries(r.fields)){
      if(f==='agency'){
        const cur=$('#agencySel').value==='__new'?$('#agencyNew').value.trim():$('#agencySel').value;
        if(cur&&cur!==v){dropFilled('組團社');confirm.push(`組團社已有內容「${cur}」，識別為「${v}」，未覆寫`);continue}
        if(agencies.includes(v)){$('#agencySel').value=v;$('#agencyNewWrap').hidden=true}
        else{$('#agencySel').value='__new';$('#agencyNew').value=v;$('#agencyNewWrap').hidden=false}
        continue;
      }
      const el=$(`#modalCard [data-f="${f}"]`); if(!el)continue;
      const cur=el.value.trim();
      // 新增記錄時收費方式預設「收客」可被識別結果覆寫；贈送鎖定的 ¥0 亦然
      const overwritable=(!rec&&/Method$/.test(f)&&cur==='收客')||(el.readOnly&&num(cur)===0)
        ||(!rec&&((f==='sim1Price'&&cur==='8')||((f==='sim2Price'||f==='simMultiPrice')&&cur==='0')
        ||(f==='insurancePrice'&&cur==='1')||(f==='contractCopies'&&cur==='1')||(f==='contractPrice'&&cur==='5')));
      if(cur&&cur!==String(v)&&!overwritable){
        confirm.push(`欄位已有內容（${cur}），識別值 ${v} 未覆寫（${f}）`);
        dropFilled(QYRecognize.LABELS[f]||f);continue;
      }
      el.value=v;
    }
    if(r.guests.length){
      const existing=d.guests.filter(g=>g.name||g.phone||g.idInfo);
      const same=existing.length===r.guests.length&&existing.every((g,i)=>
        (g.name||'')===(r.guests[i].name||'')&&(g.phone||'')===(r.guests[i].phone||''));
      if(existing.length&&!same){
        confirm.push('客人資料已有內容，識別到的客人未覆寫，請手動核對');
        filled.splice(0,filled.length,...filled.filter(x=>!x.startsWith('客人 ')));
      }else if(!existing.length){d.guests=r.guests.map(g=>({...g}));drawGuests()}
    }
    refresh();
    $('#recognizeResult').innerHTML=
      (filled.length?`<p style="margin:10px 0 4px"><b>已填項目（${filled.length}）</b></p>
        <ul style="margin:0;padding-left:20px">${filled.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`
        :'<p class="muted" style="margin:10px 0 4px">沒有填入任何項目。</p>')+
      (confirm.length?`<p style="margin:10px 0 4px;color:#b45f06"><b>需確認（${confirm.length}）</b></p>
        <ul style="margin:0;padding-left:20px;color:#b45f06">${confirm.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')+
      '<p class="muted" style="margin:8px 0 0">請核對下方欄位後再按「儲存」。</p>';
  };
  $('#saveRecord').onclick=async()=>{
    try{
      const data=collect();
      for(const f of ['departureDate','returnDate','hkCheckin','hkCheckout','zhCheckin','zhCheckout'])
        if(data[f]&&!parseDateInput(data[f]))throw new Error('有日期無法識別，請檢查');
      for(const g of data.guests)if(g.birth&&!parseDateInput(g.birth))throw new Error('有出生日期無法識別，請檢查');
      const proof=await fileToProof($('#proofFile'));
      const saved=await post('/api/records',{id:rec?rec.id:null,data,proof});
      closeModal();
      toast('已儲存，訂單號 '+saved.orderNo
        +(saved.agencyCollectDocs&&saved.agencyCollectDocs.length?'，代收單號 '+saved.agencyCollectDocs.join('、'):'')
        +(saved.agencyCollectPending?'（待選代收方式生成單號）':''));
      showPage('records');
    }catch(e){alert(e.message)}
  };
}

// ---------- expenses ----------
let expenseFilter={q:'',category:'',day:'all'};
async function renderExpenses(main){
  const [expenses,suppliers,categories]=await Promise.all([api('/api/expenses'),api('/api/suppliers'),api('/api/categories')]);
  cache.expenses=expenses;cache.suppliers=suppliers;cache.categories=categories;
  main.innerHTML=`<h2>支出記錄</h2><p class="muted">訂單號自動生成（XO-000000），錄單日期及時間自動生成；負數金額入應收賬。付款在會計記錄登記。</p>
  <div class="toolbar">
    ${[['all','全部'],['yesterday','昨天'],['today','今日']].map(([k,v])=>
      `<button data-exp-day="${k}" class="${expenseFilter.day===k?'primary':''}">${v}</button>`).join('')}
    <input type="search" id="expSearch" placeholder="搜尋 XO 號／供應商／類別…" value="${esc(expenseFilter.q)}">
    <select id="expCat" style="max-width:180px"><option value="">全部類別</option>
      ${categories.map(c=>`<option ${expenseFilter.category===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
    <span class="spacer"></span>
    <button id="supplierMgr">供應商名單</button><button id="categoryMgr">支出類別名單</button>
    <button onclick="exportCsv('expenses')">匯出 CSV</button>
    <button class="primary" id="newExpense">＋ 新增支出</button>
  </div><div id="expSummary" class="muted"></div><div id="expList"></div>`;
  $$('#main [data-exp-day]').forEach(b=>b.onclick=()=>{expenseFilter.day=b.dataset.expDay;renderExpenses(main)});
  $('#expSearch').oninput=e=>{expenseFilter.q=e.target.value;drawExpenses()};
  $('#expCat').onchange=e=>{expenseFilter.category=e.target.value;drawExpenses()};
  $('#newExpense').onclick=()=>openExpenseForm(null);
  $('#supplierMgr').onclick=()=>openListManager('suppliers','供應商名單');
  $('#categoryMgr').onclick=()=>openListManager('categories','支出類別名單');
  drawExpenses();
}
function drawExpenses(){
  const q=expenseFilter.q.trim().toLowerCase();
  const list=cache.expenses.filter(e=>(!expenseFilter.category||e.category===expenseFilter.category)&&
    (expenseFilter.day==='all'||(e.tourDate||e.departureDate)===hktDate(expenseFilter.day==='today'?0:-1))&&
    (!q||[e.orderNo,e.supplier,e.category,e.tourDate,e.departureDate,e.remarks].join(' ').toLowerCase().includes(q)));
  $('#expSummary').textContent=`共 ${list.length} 筆 · 費用總數合計 ${money(list.reduce((s,e)=>s+e.totalCny,0))}（人民幣）`
    +(expenseFilter.day==='all'?'':`（按出團日期：${expenseFilter.day==='today'?'今日':'昨天'} ${hktDate(expenseFilter.day==='today'?0:-1)}）`);
  $('#expList').innerHTML=list.length?`<table><tr><th>訂單號</th><th>出團日期</th><th>使用日期</th><th>供應商／類別</th><th>數量 × 單價</th><th>費用總數（人民幣）</th><th>狀態</th><th></th></tr>
  ${list.map(e=>{
    const settled=e.totalCny>=0?e.paid:e.received, total=Math.abs(e.totalCny), bal=Math.round((total-settled)*100)/100;
    return `<tr><td><b>${esc(e.orderNo)}</b><div class="muted">錄單 ${esc(e.recordedAt.replace('T',' '))}</div></td>
    <td>${esc(e.tourDate||e.departureDate||'—')}</td><td>${esc(e.departureDate||'—')}</td><td>${esc(e.supplier||'—')}<div class="muted">${esc(e.category||'')}</div></td>
    <td>${e.quantity} × ${e.currency==='HKD'?'HK$':'¥'}${e.unitPrice}${e.currency==='HKD'?`<div class="muted">匯率 ${e.rate}</div>`:''}</td>
    <td class="money">${e.totalCny<0?`<span class="badge">應收賬 ${money(-e.totalCny)}</span>`:money(e.totalCny)}
      ${e.remarks?`<div class="muted">${esc(e.remarks)}</div>`:''}</td>
    <td>${bal>0.005?`<span class="badge orange">${e.totalCny<0?'未收':'未付'} ${money(bal)}</span>`:'<span class="badge green">已結清</span>'}</td>
    <td style="white-space:nowrap"><button onclick="openExpenseForm(${e.id})">編輯</button>
      <button onclick="deleteExpense(${e.id},'${esc(e.orderNo)}')">刪除</button></td></tr>`}).join('')}</table>`
    :'<p class="muted">沒有符合的支出。</p>';
  makeResizable($('#expList table'),'expenses');
}
async function deleteExpense(id,no){if(!confirm(`確定刪除支出 ${no}？訂單號不會重用。`))return;
  try{await post(`/api/expenses/${id}/delete`);toast('已刪除');showPage('expenses')}catch(e){alert(e.message)}}
function openExpenseForm(id){
  const e=id?cache.expenses.find(x=>x.id===id):null;
  const selWithNew=(label,field,items,val)=>`<label>${label}<select id="${field}Sel"><option value="">（未選）</option>
    ${(val&&!items.some(i=>i.name===val)?[{name:val},...items]:items).map(i=>`<option ${i.name===val?'selected':''}>${esc(i.name)}</option>`).join('')}
    <option value="__new">＋ 新增${label}…</option></select></label>
    <label id="${field}NewWrap" hidden>新${label}名稱<input id="${field}New"></label>`;
  openModal(`<h2>${e?'編輯支出':'新增支出'}</h2>
  ${e?`<p class="muted">訂單號 <b>${esc(e.orderNo)}</b> · 錄單日期及時間 ${esc(e.recordedAt.replace('T',' '))}</p>`
     :'<p class="muted">儲存後自動生成 XO-000000 訂單號及錄單日期及時間。</p>'}
  <div class="grid">
    <label>出團日期<input id="expTour" placeholder="如 20261220" value="${esc(e?(e.tourDate||e.departureDate):hktDate(0))}"></label>
    <label>使用日期<input id="expDeparture" placeholder="如 20261220" value="${esc(e?e.departureDate:hktDate(0))}"></label>
    ${selWithNew('供應商','supplier',cache.suppliers,e?e.supplier:'')}
    ${selWithNew('類別','category',cache.categories,e?e.category:'')}
    <label>數量<input id="expQty" type="number" step="any" value="${e?e.quantity:''}"></label>
    <label>單價（可填負數入應收賬）<input id="expPrice" type="number" step="any" value="${e?e.unitPrice:''}"></label>
    <label>貨幣<select id="expCurrency"><option ${!e||e.currency==='RMB'?'selected':''}>RMB</option>
      <option ${e&&e.currency==='HKD'?'selected':''}>HKD</option></select></label>
    <label id="expRateWrap">匯率（1港幣 = ?人民幣）<input id="expRate" type="number" step="any" value="${e?e.rate:''}"></label>
    <label>費用總數（人民幣）<input id="expTotal" readonly></label>
  </div>
  <label style="margin-top:10px">備註<textarea id="expRemarks" rows="2">${esc(e?e.remarks:'')}</textarea></label>
  <div class="toolbar"><span class="spacer"></span><button onclick="closeModal()">取消</button>
    <button class="primary" id="saveExpense">儲存</button></div>`,true);
  for(const f of ['supplier','category'])$('#'+f+'Sel').onchange=ev=>{$('#'+f+'NewWrap').hidden=ev.target.value!=='__new'};
  function refresh(){
    const hkd=$('#expCurrency').value==='HKD';
    $('#expRateWrap').style.opacity=hkd?1:.4;$('#expRate').disabled=!hkd;
    const total=num($('#expQty').value)*num($('#expPrice').value)*(hkd?num($('#expRate').value):1);
    $('#expTotal').value=(total<0?'應收賬 ':'')+money(Math.abs(total))+' = 數量 × 單價'+(hkd?' × 匯率':'');
  }
  let autoUse=$('#expDeparture').value;
  $('#expTour').addEventListener('input',()=>{const u=$('#expDeparture');
    if(!u.value.trim()||u.value.trim()===autoUse){u.value=$('#expTour').value;autoUse=u.value}});
  ['expQty','expPrice','expRate','expCurrency'].forEach(i=>$('#'+i).addEventListener('input',refresh));
  refresh();
  $('#saveExpense').onclick=async()=>{
    try{
      const pick=f=>$('#'+f+'Sel').value==='__new'?$('#'+f+'New').value.trim():$('#'+f+'Sel').value;
      const saved=await post('/api/expenses',{id:e?e.id:null,tourDate:$('#expTour').value,departureDate:$('#expDeparture').value,
        supplier:pick('supplier'),category:pick('category'),quantity:$('#expQty').value,
        unitPrice:$('#expPrice').value,currency:$('#expCurrency').value,rate:$('#expRate').value,
        remarks:$('#expRemarks').value});
      closeModal();toast('已儲存，訂單號 '+saved.orderNo);showPage('expenses');
      if(saved.tourDateNotSaved)alert('出團日期未儲存：資料庫未加 tour_date 欄，請將 expense-tour-date.sql 貼去 Supabase SQL Editor 執行一次，之後再編輯儲存。');
    }catch(err){alert(err.message)}
  };
}
async function openListManager(kind,title){
  const items=await api('/api/'+kind);
  openModal(`<h3>${title}（${items.length} 項）</h3>
  <div class="toolbar"><input id="lmNew" placeholder="新名稱" style="max-width:260px">
    <button class="primary" id="lmAdd">新增</button></div>
  <table><tr><th>名稱</th><th>使用筆數</th><th></th></tr>
  ${items.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.count}</td><td style="white-space:nowrap">
    <button data-rename="${i.id}" data-name="${esc(i.name)}">改名／合併</button>
    <button data-del="${i.id}" data-name="${esc(i.name)}">刪除</button></td></tr>`).join('')}</table>
  <p class="muted">改名為已有名稱即合併；已有記錄使用的項目不可刪除。</p>
  <div class="toolbar"><button onclick="closeModal();showPage(page)">關閉</button></div>`,true);
  $('#lmAdd').onclick=async()=>{try{await post('/api/'+kind,{action:'add',name:$('#lmNew').value});
    openListManager(kind,title)}catch(e){alert(e.message)}};
  $$('#modalCard [data-rename]').forEach(b=>b.onclick=async()=>{
    const name=prompt('新名稱（填已有名稱即合併）',b.dataset.name);if(!name)return;
    try{await post('/api/'+kind,{action:'rename',id:+b.dataset.rename,name});openListManager(kind,title)}catch(e){alert(e.message)}});
  $$('#modalCard [data-del]').forEach(b=>b.onclick=async()=>{
    if(!confirm('確定刪除「'+b.dataset.name+'」？'))return;
    try{await post('/api/'+kind,{action:'delete',id:+b.dataset.del});openListManager(kind,title)}catch(e){alert(e.message)}});
}

// ---------- accounting ----------
let acctFilter={q:'',from:'',to:''};
let acctCollectDay=0; // 當天代收框塊日期：-1 昨天 / 0 今日 / 1 明天
let acctTourDate=''; // 每團收支指定出團日期，空=今日
async function renderAccounting(main){
  const qs=new URLSearchParams();if(acctFilter.from)qs.set('from',acctFilter.from);if(acctFilter.to)qs.set('to',acctFilter.to);
  const [a,records,expenses]=await Promise.all([api('/api/accounting?'+qs),api('/api/records'),api('/api/expenses')]);
  cache.accounting=a;cache.records=records;cache.expenses=expenses;
  const collectDate=hktDate(acctCollectDay);
  const collectOrders=records.filter(r=>r.departureDate===collectDate);
  const collectTotal=collectOrders.reduce((s,r)=>s+(r.agencyCollect||0),0);
  const tourDate=acctTourDate||hktDate(0);
  const tRecs=records.filter(r=>r.departureDate===tourDate);
  const tExps=expenses.filter(e=>(e.tourDate||e.departureDate)===tourDate);
  const tIncome=tRecs.reduce((s,r)=>s+Math.max(r.receivable,0),0)
    +tExps.reduce((s,e)=>s+Math.max(-e.totalCny,0),0);
  const tExpense=tExps.reduce((s,e)=>s+Math.max(e.totalCny,0),0)
    +tRecs.reduce((s,r)=>s+Math.max(-r.receivable,0),0);
  const tReceived=tRecs.filter(r=>r.receivable>=0).reduce((s,r)=>s+r.received,0)
    +tExps.filter(e=>e.totalCny<0).reduce((s,e)=>s+e.received,0);
  const tPaid=tExps.filter(e=>e.totalCny>=0).reduce((s,e)=>s+e.paid,0)
    +tRecs.filter(r=>r.receivable<0).reduce((s,r)=>s+r.paid,0);
  const tGuests=tRecs.reduce((s,r)=>s+(r.guestCount||0),0);
  const tCollect=tRecs.reduce((s,r)=>s+(r.agencyCollect||0),0);
  const byAgency={};for(const r of tRecs){const k=r.agency||'（未填組團社）';
    byAgency[k]=byAgency[k]||{n:0,g:0,amt:0};byAgency[k].n++;byAgency[k].g+=r.guestCount||0;byAgency[k].amt+=r.receivable}
  const bySupplier={};for(const e of tExps){const k=(e.supplier||'（未填供應商）')+(e.category?' · '+e.category:'');
    bySupplier[k]=bySupplier[k]||{n:0,amt:0};bySupplier[k].n++;bySupplier[k].amt+=e.totalCny}
  const q=acctFilter.q.trim().toLowerCase();
  const matchCompany=c=>!q||c.company.toLowerCase().includes(q)||c.orders.some(o=>o.orderNo.toLowerCase().includes(q));
  const companies=a.companies.filter(matchCompany);
  const settlements=a.settlements.filter(s=>!q||[s.docNo,s.batchNo,s.orderNo,s.company,s.note].join(' ').toLowerCase().includes(q));
  const totals=a.methodSummary.reduce((t,b)=>({received:t.received+b.received,paid:t.paid+b.paid}),{received:0,paid:0});
  main.innerHTML=`<h2>會計記錄</h2>
  <div class="toolbar">
    <input type="search" id="acctSearch" placeholder="搜尋公司／QY／XO／批次號…" value="${esc(acctFilter.q)}">
    <input id="acctFrom" placeholder="由日期" value="${esc(acctFilter.from)}" style="max-width:140px">
    <input id="acctTo" placeholder="至日期" value="${esc(acctFilter.to)}" style="max-width:140px">
    <button id="acctRange">按期間彙總</button><span class="spacer"></span>
    <button onclick="exportCsv('accounting')">匯出 CSV</button>
    <button class="primary" id="newManual">＋ 新增入賬（其他收入／支出）</button>
  </div>
  <div class="collect-box">
    <h3>當天代收 <span class="muted">（${esc(collectDate)} 出發 ${collectOrders.length} 張訂單，代收合計 ${money(collectTotal)}）</span></h3>
    <div class="toolbar">
      <button data-collect-day="-1" class="${acctCollectDay===-1?'active':''}">昨天</button>
      <button data-collect-day="0" class="${acctCollectDay===0?'active':''}">今日</button>
      <button data-collect-day="1" class="${acctCollectDay===1?'active':''}">明天</button>
      <span class="spacer"></span>
      <button class="primary" id="agencyCollectBtn">登記代收</button>
    </div>
  </div>
  <div class="collect-box">
    <h3>每團收支（按出團日期） <span class="muted">${esc(tourDate)} · ${tRecs.length} 張訂單 · ${tGuests} 位客人 · ${tExps.length} 筆支出</span></h3>
    <div class="toolbar">
      <button data-tour-day="-1">昨天</button>
      <button data-tour-day="0">今日</button>
      <button data-tour-day="1">明天</button>
      <input id="tourDateInput" placeholder="指定出團日期，如 20261231" value="${esc(tourDate)}" style="max-width:220px">
      <button id="tourDateGo">查看</button>
    </div>
    <table><tr><th>收入（人民幣）</th><th>支出（人民幣）</th><th>利潤（人民幣）</th><th>已收 / 未收</th><th>已付 / 未付</th><th>代收合計（不計利潤）</th></tr>
    <tr><td class="money" style="color:#1565c0;font-weight:700">${money(tIncome)}</td>
    <td class="money" style="color:#d32f2f;font-weight:700">${money(tExpense)}</td>
    <td class="money" style="color:${tIncome-tExpense>=0?'#1565c0':'#d32f2f'};font-weight:700">${tIncome-tExpense<0?'-':''}${money(Math.abs(tIncome-tExpense))}</td>
    <td class="money">${money(tReceived)} / ${money(Math.max(tIncome-tReceived,0))}</td>
    <td class="money">${money(tPaid)} / ${money(Math.max(tExpense-tPaid,0))}</td>
    <td class="money">${money(tCollect)}</td></tr></table>
    ${Object.keys(byAgency).length?`<table><tr><th>組團社</th><th>訂單</th><th>客人</th><th>應收／應付（人民幣）</th></tr>
      ${Object.entries(byAgency).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v.n} 張</td><td>${v.g} 位</td>
      <td class="money" style="color:${v.amt>=0?'#1565c0':'#d32f2f'};font-weight:700">${money(Math.abs(v.amt))}</td></tr>`).join('')}</table>`:''}
    ${Object.keys(bySupplier).length?`<table><tr><th>供應商 · 類別</th><th>筆數</th><th>支出（人民幣）</th></tr>
      ${Object.entries(bySupplier).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v.n} 筆</td>
      <td class="money" style="color:${v.amt>=0?'#d32f2f':'#1565c0'};font-weight:700">${money(Math.abs(v.amt))}</td></tr>`).join('')}</table>`:''}
  </div>
  <h3>應收應付／未收未付（未結清訂單）</h3>
  <div class="toolbar"><button id="expandAll">全部展開</button><button id="collapseAll">全部收起</button></div>
  <div id="companyList">
  ${companies.length?companies.map((c,ci)=>`
    <details class="company" ${q?'open':''}>
      <summary><span class="badge ${c.direction==='receivable'?'':'orange'}">${c.direction==='receivable'?'應收':'應付'}</span>
        ${esc(c.company)} <span class="muted">${c.orders.length} 張</span><span class="spacer"></span>
        <span class="money">${c.direction==='receivable'?'未收':'未付'} ${money(c.balance)}</span></summary>
      <p class="muted">${c.direction==='receivable'?'應收':'應付'} ${money(c.total)} ·
        ${c.direction==='receivable'?'已收':'已付'} ${money(c.settled)} ·
        ${c.direction==='receivable'?'未收':'未付'} ${money(c.balance)}</p>
      <div class="toolbar"><button class="primary" onclick="openBulk(${ci})">一次過${c.direction==='receivable'?'收款':'付款'}</button></div>
      <table><tr><th>訂單號</th><th>日期</th><th>說明</th><th>總額</th><th>已結</th><th>餘額</th><th></th></tr>
      ${c.orders.map(o=>`<tr><td><b>${esc(o.orderNo)}</b></td><td>${esc(o.date||'—')}</td><td>${esc(o.label||'')}</td>
        <td class="money">${money(o.total)}</td><td class="money">${money(o.settled)}</td><td class="money">${money(o.balance)}</td>
        <td style="white-space:nowrap"><button onclick="jumpToOrder('${o.type}',${o.id})">查看訂單</button> <button onclick="openSettle('${o.type}',${o.id})">登記${c.direction==='receivable'?'已收':'已付'}</button></td></tr>`).join('')}
      </table>
    </details>`).join(''):'<p class="muted">沒有未結清訂單。</p>'}
  </div>
  <h3>按收付方式彙總</h3>
  <table><tr><th>收付方式</th><th>已收</th><th>已付</th><th>結餘</th></tr>
  ${a.methodSummary.map(b=>`<tr><td>${b.method?b.method+'. ':''}${esc(b.name)}</td>
    <td class="money">${money(b.received)}</td><td class="money">${money(b.paid)}</td>
    <td class="money">${money(b.balance)}</td></tr>`).join('')}
  <tr><th>合計</th><th class="money">${money(totals.received)}</th><th class="money">${money(totals.paid)}</th>
    <th class="money">${money(totals.received-totals.paid)}</th></tr></table>
  <h3>一次過收／付批次</h3>
  ${a.batches.length?`<table><tr><th>批次號</th><th>公司</th><th>方式</th><th>日期</th><th>總金額</th><th>分配</th><th>證明</th><th>狀態</th><th></th></tr>
  ${a.batches.map(b=>`<tr><td><b>${esc(b.batchNo)}</b>${b.kind==='agency_collect'?' <span class="badge">當天代收</span>':''}</td><td>${esc(b.company)}</td>
    <td>${b.method}. ${esc(METHODS[b.method]||'')}</td><td>${esc(b.date)}</td><td class="money">${money(b.total)}</td>
    <td>${b.allocations.map(x=>esc(x.orderNo)+' '+money(x.amount)).join('<br>')}</td>
    <td>${proofLink(b.proofFile,b.proofName)}</td>
    <td>${b.voided?'<span class="badge grey">已撤銷</span>':'<span class="badge green">有效</span>'}</td>
    <td>${b.voided?'':`<button onclick="voidBatch(${b.id},'${esc(b.batchNo)}')">成批撤銷</button>`}</td></tr>`).join('')}</table>`
    :'<p class="muted">暫無批次。</p>'}
  <h3>已收／已付記錄</h3>
  ${settlements.length?`<table><tr><th>單號</th><th>類型</th><th>訂單號</th><th>公司</th><th>方式</th><th>日期</th><th>金額</th><th>備註</th><th></th></tr>
  ${settlements.map(s=>`<tr style="${s.voided?'opacity:.45':''}"><td><b>${esc(s.docNo)}</b>${s.batchId?' <span class="badge">批次</span>':''}${s.source==='agency_collect'?' <span class="badge">代收</span>':''}</td>
    <td>${s.source==='agency_collect'?'已收（代收）':(s.kind==='received'?'已收':'已付')}</td>
    <td><a href="#" onclick="jumpToOrder('${s.targetType}',${s.targetId});return false">${esc(s.orderNo)}</a></td><td>${esc(s.company)}</td>
    <td>${s.method}. ${esc(METHODS[s.method]||'')}</td><td>${esc(s.date)}</td><td class="money">${money(s.amount)}</td>
    <td>${esc(s.note)} ${proofLink(s.proofFile,s.proofName)}${s.voided?'（已撤銷）':''}</td>
    <td style="white-space:nowrap">${(!s.voided&&!s.batchId&&s.source!=='public'&&s.source!=='agency_collect')
      ?`<button onclick="editSettlement(${s.id})">編輯</button><button onclick="deleteSettlement(${s.id})">刪除</button>`:''}</td></tr>`).join('')}</table>`
    :'<p class="muted">暫無已收／已付記錄。</p>'}
  <h3>手動入賬（其他收入／支出）</h3>
  <p class="muted">團款收入已由訂單應收自動計算，手動入賬只填其他收入，避免重複。</p>
  ${a.manual.length?`<table><tr><th>日期</th><th>類型</th><th>對方</th><th>類別</th><th>方式</th><th>金額</th><th>關聯訂單號</th><th>備註</th><th></th></tr>
  ${a.manual.map(m=>`<tr><td>${esc(m.date)}</td><td>${m.kind==='income'?'收入':'支出'}</td><td>${esc(m.counterparty)}</td>
    <td>${esc(m.category)}</td><td>${m.method}. ${esc(METHODS[m.method]||'')}</td><td class="money">${money(m.amount)}</td>
    <td>${esc(m.relatedOrder)}</td><td>${esc(m.note)}</td>
    <td style="white-space:nowrap"><button onclick="openManual(${m.id})">編輯</button>
    <button onclick="deleteManual(${m.id})">刪除</button></td></tr>`).join('')}</table>`
    :'<p class="muted">暫無手動入賬。</p>'}`;
  cache.companiesShown=companies;
  $('#acctSearch').oninput=e=>{acctFilter.q=e.target.value;
    clearTimeout(window._acctSearchT);window._acctSearchT=setTimeout(async()=>{
      await renderAccounting(main);const el=$('#acctSearch');
      if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}},350)};
  $('#acctRange').onclick=()=>{
    const f=$('#acctFrom').value,t=$('#acctTo').value;
    acctFilter.from=f?(parseDateInput(f)||''):'';acctFilter.to=t?(parseDateInput(t)||''):'';
    if((f&&!acctFilter.from)||(t&&!acctFilter.to)){alert('日期無法識別');return}
    renderAccounting(main)};
  $('#expandAll').onclick=()=>$$('#companyList details').forEach(d=>d.open=true);
  $('#collapseAll').onclick=()=>$$('#companyList details').forEach(d=>d.open=false);
  $('#newManual').onclick=()=>openManual(null);
  $$('[data-collect-day]').forEach(b=>b.onclick=()=>{acctCollectDay=+b.dataset.collectDay;renderAccounting(main)});
  $('#agencyCollectBtn').onclick=()=>openAgencyCollect(hktDate(acctCollectDay));
  $$('[data-tour-day]').forEach(b=>b.onclick=()=>{acctTourDate=hktDate(+b.dataset.tourDay);renderAccounting(main)});
  $('#tourDateGo').onclick=()=>{const v=$('#tourDateInput').value.trim();
    const d=v?parseDateInput(v):hktDate(0);
    if(!d){alert('出團日期無法識別');return}acctTourDate=d;renderAccounting(main)};
}
async function openAgencyCollect(initialDate){
  const records=await api('/api/records');cache.records=records;
  openModal(`<h3>登記代收（當天代收）</h3>
  <div class="toolbar">
    <label style="flex:1">代收日期<input id="acDate" placeholder="如 20261218 或 2026/12/18" value="${esc(initialDate||hktDate(0))}"></label>
    <button type="button" data-ac-day="-1">昨天</button>
    <button type="button" data-ac-day="0">今日</button>
    <button type="button" data-ac-day="1">明天</button>
  </div>
  <p class="muted" id="acDateHint"></p>
  <div class="alloc-row" style="font-weight:600">
    <input type="checkbox" id="acAll" style="width:auto"><span>全選（當日出發訂單）</span><span>代收金額 ¥</span></div>
  <div id="acRows"></div>
  <div class="toolbar" style="margin-top:12px">
    <span class="total-big" id="acTotal">代收總數 ¥0.00</span>
    <label style="min-width:190px">收款方式<select id="acMethod">
      <option value="">（請選擇）</option>${methodOptions('')}</select></label>
    <span class="spacer"></span>
    <button onclick="closeModal()">取消</button>
    <button class="primary" id="acSave">確認登記</button>
  </div>
  <p class="muted">儲存後生成一個 RA–RE 批次號（按收款方式），各訂單代收款同步增加；代收不計入應收、不扣減未收。</p>`);
  let shown=[];
  function draw(){
    const raw=$('#acDate').value.trim();
    const date=parseDateInput(raw);
    $('#acDateHint').textContent=!raw?'請填代收日期':!date?'日期無法識別，請用如 20261218、2026/12/18、2026年12月18日'
      :`出發日期 ${date} 的訂單（香港時間）`;
    shown=date?records.filter(r=>r.departureDate===date)
      .sort((a,b)=>a.orderNo.localeCompare(b.orderNo)):[];
    $('#acAll').checked=false;
    $('#acRows').innerHTML=shown.length?shown.map((r,i)=>`<div class="alloc-row">
      <input type="checkbox" data-ac-check="${i}" style="width:auto">
      <span><b>${esc(r.orderNo)}</b> <span class="muted">${esc(r.agency||'—')} ${esc(r.data.itinerary||'')}
        · ${esc((r.data.guests||[]).map(g=>g.name).filter(Boolean).join('、')||'—')}（${r.guestCount} 位）
        ${r.agencyCollect>0?'· 現有代收 '+money(r.agencyCollect):''}</span></span>
      <input type="number" step="any" min="0" data-ac-amt="${i}" placeholder="代收金額" disabled></div>`).join('')
      :'<p class="muted">該日沒有出發訂單。</p>';
    $$('#acRows [data-ac-check]').forEach(el=>el.addEventListener('change',()=>{
      const amt=$(`[data-ac-amt="${el.dataset.acCheck}"]`);amt.disabled=!el.checked;
      if(el.checked)amt.focus();sum();
    }));
    $$('#acRows [data-ac-amt]').forEach(el=>el.addEventListener('input',sum));
    sum();
  }
  function sum(){
    let total=0,count=0;
    shown.forEach((r,i)=>{
      if($(`[data-ac-check="${i}"]`)&&$(`[data-ac-check="${i}"]`).checked){
        total+=num($(`[data-ac-amt="${i}"]`).value);count++;
      }
    });
    $('#acTotal').textContent=`代收總數 ${money(total)}（已勾選 ${count} 張）`;
    return total;
  }
  $$('#modalCard [data-ac-day]').forEach(b=>b.onclick=()=>{$('#acDate').value=hktDate(+b.dataset.acDay);draw()});
  $('#acDate').addEventListener('change',draw);
  $('#acAll').addEventListener('change',e=>{
    $$('#acRows [data-ac-check]').forEach(el=>{el.checked=e.target.checked;
      $(`[data-ac-amt="${el.dataset.acCheck}"]`).disabled=!e.target.checked});
    sum();
  });
  draw();
  $('#acSave').onclick=async()=>{try{
    const date=parseDateInput($('#acDate').value);
    if(!date)throw new Error('代收日期無法識別');
    if(!$('#acMethod').value)throw new Error('請選擇收款方式 A–E');
    const allocations=shown.map((r,i)=>({recordId:r.id,
      amount:$(`[data-ac-check="${i}"]`).checked?num($(`[data-ac-amt="${i}"]`).value):0}))
      .filter(a=>a.amount>0);
    if(!allocations.length)throw new Error('請勾選訂單並填寫代收金額');
    const total=allocations.reduce((s,a)=>s+a.amount,0);
    const r=await post('/api/agency-collect-batch',{date,method:$('#acMethod').value,allocations});
    closeModal();
    toast(`代收已登記，批次號 ${r.batchNo}，共 ${r.count} 張訂單，代收總數 ${money(r.total)}`);
    showPage('accounting');
  }catch(e){alert(e.message)}};
}
async function jumpToOrder(type,id){
  try{
    if(type==='record'){cache.records=await api('/api/records');cache.agencies=await api('/api/agencies');openRecordForm(id)}
    else{const [expenses,suppliers,categories]=await Promise.all([api('/api/expenses'),api('/api/suppliers'),api('/api/categories')]);
      cache.expenses=expenses;cache.suppliers=suppliers;cache.categories=categories;openExpenseForm(id)}
  }catch(e){alert(e.message)}
}
const methodOptions=sel=>Object.entries(METHODS).map(([k,v])=>`<option value="${k}" ${sel===k?'selected':''}>${k}. ${v}</option>`).join('');
function openSettle(type,id){
  const c=cache.companiesShown.find(x=>x.orders.some(o=>o.type===type&&o.id===id));
  const o=c.orders.find(x=>x.type===type&&x.id===id);
  const recv=c.direction==='receivable';
  openModal(`<h3>登記${recv?'已收':'已付'} — ${esc(o.orderNo)}</h3>
  <p class="muted">${esc(c.company)} · 未結清餘額 ${money(o.balance)}</p>
  <div class="grid" style="grid-template-columns:1fr 1fr">
    <label>金額 ¥<input id="stAmount" type="number" step="any" value="${o.balance}"></label>
    <label>收付方式<select id="stMethod">${methodOptions('A')}</select></label>
    <label>日期<input id="stDate" placeholder="如 20261216"></label>
    <label>證明附件（可選）<input type="file" id="stProof" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf"></label>
  </div><label style="margin-top:10px">備註<input id="stNote"></label>
  <p class="muted" id="stDocHint"></p>
  <div class="toolbar"><span class="spacer"></span><button onclick="closeModal()">取消</button>
    <button class="primary" id="stSave">確認登記</button></div>`,true);
  const hint=()=>{$('#stDocHint').textContent=`將生成單號 ${(recv?'R':'P')+$('#stMethod').value}000000 格式`};
  $('#stMethod').onchange=hint;hint();
  $('#stSave').onclick=async()=>{try{
    const r=await post('/api/settlements',{targetType:type,targetId:id,amount:$('#stAmount').value,
      method:$('#stMethod').value,date:$('#stDate').value,note:$('#stNote').value,
      proof:await fileToProof($('#stProof'))});
    closeModal();toast('已登記，單號 '+r.docNo);showPage('accounting');
  }catch(e){alert(e.message)}};
}
function openBulk(ci){
  const c=cache.companiesShown[ci];const recv=c.direction==='receivable';
  const orders=[...c.orders].sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  openModal(`<h3>一次過${recv?'收款':'付款'} — ${esc(c.company)}</h3>
  <div class="grid" style="grid-template-columns:1fr 1fr">
    <label>總金額 ¥<input id="bulkTotal" type="number" step="any" value="${c.balance}"></label>
    <label>收付方式<select id="bulkMethod">${methodOptions('A')}</select></label>
    <label>日期<input id="bulkDate" placeholder="如 20261216"></label>
    <label>證明附件（可選）<input type="file" id="bulkProof" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf"></label>
  </div><label style="margin-top:10px">備註<input id="bulkNote"></label>
  <p class="muted" id="bulkHint"></p><h3>分配預覽（按出發日期先後，可取消勾選或改金額）</h3>
  <div id="bulkRows">${orders.map((o,i)=>`<div class="alloc-row">
    <input type="checkbox" data-bulk-check="${i}" checked style="width:auto">
    <span><b>${esc(o.orderNo)}</b> <span class="muted">${esc(o.date||'')} ${esc(o.label||'')} · 餘額 ${money(o.balance)}</span>
      <span data-bulk-state="${i}"></span></span>
    <input type="number" step="any" data-bulk-amt="${i}"></div>`).join('')}</div>
  <div class="toolbar"><span id="bulkSum" class="muted"></span><span class="spacer"></span>
    <button onclick="closeModal()">取消</button><button class="primary" id="bulkSave">確認分配</button></div>`,true);
  function autoAllocate(){
    let remain=num($('#bulkTotal').value);
    orders.forEach((o,i)=>{
      const amtEl=$(`[data-bulk-amt="${i}"]`);
      if(!$(`[data-bulk-check="${i}"]`).checked){amtEl.value=0;return}
      const give=Math.max(0,Math.min(o.balance,remain));
      amtEl.value=Math.round(give*100)/100;remain=Math.round((remain-give)*100)/100;
    });preview();
  }
  function preview(){
    let sum=0;
    orders.forEach((o,i)=>{
      const amt=num($(`[data-bulk-amt="${i}"]`).value);sum+=amt;
      $(`[data-bulk-state="${i}"]`).innerHTML=amt>=o.balance-0.005&&amt>0
        ?'<span class="badge green">結清移走</span>':amt>0?`<span class="badge orange">尚欠 ${money(o.balance-amt)}</span>`:'';
    });
    $('#bulkSum').textContent=`已分配 ${money(sum)} / 總金額 ${money(num($('#bulkTotal').value))}`;
    $('#bulkHint').textContent=`批次號將為 ${(recv?'R':'P')+$('#bulkMethod').value}000000 格式`;
  }
  $('#bulkTotal').addEventListener('input',autoAllocate);
  $('#bulkMethod').addEventListener('change',preview);
  $$('#bulkRows [data-bulk-check]').forEach(el=>el.addEventListener('change',autoAllocate));
  $$('#bulkRows [data-bulk-amt]').forEach(el=>el.addEventListener('input',preview));
  autoAllocate();
  $('#bulkSave').onclick=async()=>{try{
    const allocations=orders.map((o,i)=>({targetType:o.type,targetId:o.id,
      amount:$(`[data-bulk-check="${i}"]`).checked?num($(`[data-bulk-amt="${i}"]`).value):0}));
    const sum=allocations.reduce((s,a)=>s+a.amount,0);
    if(Math.abs(sum-num($('#bulkTotal').value))>0.005&&!confirm(`分配合計 ${money(sum)} 與總金額不同，仍要確認？`))return;
    const r=await post('/api/bulk-settlement',{company:c.company,method:$('#bulkMethod').value,
      date:$('#bulkDate').value,note:$('#bulkNote').value,allocations,
      proof:await fileToProof($('#bulkProof'))});
    closeModal();toast(`已完成，批次號 ${r.batchNo}，分配 ${r.count} 張訂單`);showPage('accounting');
  }catch(e){alert(e.message)}};
}
async function voidBatch(id,no){
  const b=cache.accounting&&cache.accounting.batches.find(x=>x.id===id);
  const msg=b&&b.kind==='agency_collect'
    ?`確定成批撤銷代收批次 ${no}？各訂單代收款會沖回，批次號不會重用。`
    :`確定成批撤銷 ${no}？各訂單餘額會沖回，批次號不會重用。`;
  if(!confirm(msg))return;
  try{await post(`/api/batches/${id}/void`);toast('已成批撤銷 '+no);showPage('accounting')}catch(e){alert(e.message)}}
function editSettlement(id){
  const s=cache.accounting.settlements.find(x=>x.id===id);
  openModal(`<h3>編輯${s.kind==='received'?'已收':'已付'}記錄 ${esc(s.docNo)}</h3>
  <div class="grid" style="grid-template-columns:1fr 1fr">
    <label>金額 ¥<input id="esAmount" type="number" step="any" value="${s.amount}"></label>
    <label>收付方式<select id="esMethod">${methodOptions(s.method)}</select></label>
    <label>日期<input id="esDate" value="${esc(s.date)}"></label>
    <label>備註<input id="esNote" value="${esc(s.note)}"></label></div>
  <div class="toolbar"><span class="spacer"></span><button onclick="closeModal()">取消</button>
    <button class="primary" id="esSave">儲存</button></div>`,true);
  $('#esSave').onclick=async()=>{try{await post('/api/settlements/'+id,{action:'edit',
    amount:$('#esAmount').value,method:$('#esMethod').value,date:$('#esDate').value,note:$('#esNote').value});
    closeModal();toast('已儲存');showPage('accounting')}catch(e){alert(e.message)}};
}
async function deleteSettlement(id){if(!confirm('確定刪除這筆記錄？訂單餘額會回復。'))return;
  try{await post('/api/settlements/'+id,{action:'delete'});toast('已刪除');showPage('accounting')}catch(e){alert(e.message)}}
function openManual(id){
  const m=id?cache.accounting.manual.find(x=>x.id===id):null;
  openModal(`<h3>${m?'編輯':'新增'}手動入賬</h3>
  <p class="muted">只填其他收入／支出，團款不要重複入賬。</p>
  <div class="grid" style="grid-template-columns:1fr 1fr">
    <label>類型<select id="mnKind"><option value="income" ${!m||m.kind==='income'?'selected':''}>收入</option>
      <option value="expense" ${m&&m.kind==='expense'?'selected':''}>支出</option></select></label>
    <label>日期<input id="mnDate" placeholder="如 20261216" value="${esc(m?m.date:'')}"></label>
    <label>對方<input id="mnCounterparty" value="${esc(m?m.counterparty:'')}"></label>
    <label>類別<input id="mnCategory" value="${esc(m?m.category:'')}"></label>
    <label>金額 ¥<input id="mnAmount" type="number" step="any" value="${m?m.amount:''}"></label>
    <label>收付方式<select id="mnMethod">${methodOptions(m?m.method:'A')}</select></label>
    <label>關聯訂單號（可選）<input id="mnRelated" value="${esc(m?m.relatedOrder:'')}"></label>
    <label>備註<input id="mnNote" value="${esc(m?m.note:'')}"></label></div>
  <div class="toolbar"><span class="spacer"></span><button onclick="closeModal()">取消</button>
    <button class="primary" id="mnSave">儲存</button></div>`,true);
  $('#mnSave').onclick=async()=>{try{await post('/api/manual-entries',{id:m?m.id:null,kind:$('#mnKind').value,
    date:$('#mnDate').value,counterparty:$('#mnCounterparty').value,category:$('#mnCategory').value,
    amount:$('#mnAmount').value,method:$('#mnMethod').value,relatedOrder:$('#mnRelated').value,note:$('#mnNote').value});
    closeModal();toast('已儲存');showPage('accounting')}catch(e){alert(e.message)}};
}
async function deleteManual(id){if(!confirm('確定刪除這筆手動入賬？'))return;
  try{await post(`/api/manual-entries/${id}/delete`);toast('已刪除');showPage('accounting')}catch(e){alert(e.message)}}

(async()=>{
  if(!QY_CONFIGURED){
    $('#loginView').hidden=false;
    $('#loginForm').innerHTML='<h1>QY統計系統</h1><p>系統尚未設定，請管理員先完成設定：</p>'
      +'<ol style="margin:0;padding-left:20px;line-height:1.9">'
      +'<li>到 supabase.com 開免費專案</li><li>在 SQL Editor 執行 schema.sql</li>'
      +'<li>在 Authentication 建立同事帳號並關閉公開註冊</li>'
      +'<li>把 Project URL 和 anon key 填入 config.js 後重新上傳</li></ol>'
      +'<p class="muted">詳細步驟見 README。</p>';
    return;
  }
  try{me=await api('/api/me');enterApp()}catch{$('#loginView').hidden=false}
})();
