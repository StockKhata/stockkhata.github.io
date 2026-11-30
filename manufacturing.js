/* Stock Khata - Manufacturing section (loaded only for manufacturer accounts).
   All formula, barcode and stock work is done by the "mf" server function; this file only shows screens. */
const MF=(()=>{
  const SK=window.SK, esc=SK.esc, money=SK.money, toast=SK.toast, openModal=SK.openModal, closeModal=SK.closeModal, openScanner=SK.openScanner;
  const FN='mf', KINDS=['rent','electricity','labour','transport','packaging','maintenance','other'];
  const KIND_NAME={rent:'Rent',electricity:'Electricity',labour:'Labour',transport:'Transportation',packaging:'Packaging',maintenance:'Maintenance',other:'Other'};
  const ERR={not_allowed:'This account cannot use Manufacturing.',rate_limited:'Too many requests. Wait a minute and try again.',bad_request:'Please check the details and try again.',
    unmapped:'This barcode is not registered yet.',mapping_conflict:'This barcode is already linked to a different raw material code.',unit_conflict:'That code already exists with a different unit.',barcode_used:'This barcode already belongs to another item.',
    unit_mismatch:'That unit does not fit this raw material (weight and volume cannot be mixed).',insufficient_stock:'Not enough raw material in stock.',not_found:'Not found.',bad_qty:'Enter a valid quantity.',
    bad_price:'Enter a valid amount.',bad_output:'Enter a valid output quantity.',bad_minutes:'Enter a valid time.',name_required:'Enter a name.',unknown_code:'Unknown raw material code.',
    not_configured:'The manufacturing server keys are not set up yet. Ask the administrator.',net:'No connection to the manufacturing service. Check the internet and that the service is deployed.',server_error:'Something went wrong on the server. Try again.'};
  let ov=null, view='overview', tick=null, poll=null, ready=false, month=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}).slice(0,7);
  let fd=null;
  const root=()=>document.getElementById('mfBody');
  const uid=()=>(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9-]/g,'');
  const msg=e=>ERR[e&&e.message]||ERR.server_error;
  const num=v=>{ const n=parseFloat(v); return Number.isFinite(n)?n:0; };
  const fq=n=>(Math.round((+n||0)*1000)/1000).toLocaleString('en-IN',{maximumFractionDigits:3});
  const ist=t=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true}):'';
  const istMonth=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}).slice(0,7);
  const left=t=>{ const ms=new Date(t)-Date.now(); if(ms<=0) return 'finishing now'; const m=Math.ceil(ms/60000), h=Math.floor(m/60); return (h?h+' h ':'')+(m%60)+' min left'; };
  const FAM={kg:['kg','g'],g:['kg','g'],l:['l','ml'],ml:['l','ml'],pcs:['pcs']};

  async function call(action,body){
    if(!navigator.onLine) throw new Error('net');
    let r; try{ r=await SK.sb().functions.invoke(FN,{body:{action,...(body||{})}}); }catch(e){ throw new Error('net'); }
    if(r.error) throw new Error('net');
    const d=r.data; if(!d||!d.ok) throw new Error((d&&d.error)||'server_error');
    return d;
  }
  async function load(quiet){
    try{ ov=await call('overview'); }catch(e){ if(!quiet) toast(msg(e)); if(!ov) ov=null; return false; }
    return true;
  }
  const codeOf=id=>ov&&ov.codes.find(c=>c.id===id);
  const prodName=id=>{ const p=ov&&ov.products.find(x=>x.id===id); return p?p.name:'(item removed)'; };
  const prodMrp=id=>{ const p=ov&&ov.products.find(x=>x.id===id); return p&&p.mrp!=null?+p.mrp:0; };
  const prodStock=id=>{ const m=SK.stock(), s=m&&m.get(id); return s?s.qty:0; };

  /* ---------- shell ---------- */
  function style(){
    if(document.getElementById('mfStyle')) return;
    const s=document.createElement('style'); s.id='mfStyle';
    s.textContent='#mfSeg{flex-wrap:wrap}#mfBody{max-width:100%;overflow-x:hidden}.mfrow{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}.mfin{display:grid;grid-template-columns:1fr 84px 76px 36px;gap:6px;align-items:end;margin-bottom:6px}'
      +'.mfin .code{font-family:var(--f-mono,monospace);word-break:break-all}.mfk{font-variant-numeric:tabular-nums}.mfbar{height:6px;border-radius:3px;background:var(--line);overflow:hidden}.mfbar i{display:block;height:100%;background:var(--accent)}'
      +'.mftbl{width:100%;border-collapse:collapse;font-size:14px}.mftbl td,.mftbl th{padding:6px 4px;border-bottom:1px solid var(--line);text-align:right}.mftbl td:first-child,.mftbl th:first-child{text-align:left}';
    document.head.appendChild(s);
  }
  const VIEWS=[['overview','Overview'],['formulas','Formulas'],['batches','Production'],['costing','Costing']];
  function shell(){
    const r=root(); if(!r) return;
    r.innerHTML='<div class="subseg" id="mfSeg" role="group" aria-label="Manufacturing">'+VIEWS.map(([k,n])=>'<button type="button" data-v="'+k+'" aria-pressed="'+(k===view)+'">'+n+'</button>').join('')+'</div><div id="mfView"></div>';
    document.getElementById('mfSeg').onclick=e=>{ const b=e.target.closest('[data-v]'); if(!b) return; view=b.dataset.v; shell(); load(true).then(()=>{ if(document.getElementById('mfView')) paint(); }); };
    paint();
  }
  function empty(t){ return '<div class="empty">'+t+'</div>'; }
  function unavailable(){
    const v=document.getElementById('mfView'); if(!v) return;
    v.innerHTML='<div class="panel"><h2>Manufacturing</h2><div class="hint">'+esc(navigator.onLine?ERR.net:'Manufacturing needs the internet. Connect and open this section again.')+'</div><button class="btn" id="mfRetry" type="button">Try again</button></div>';
    document.getElementById('mfRetry').onclick=async()=>{ await load(); paint(); };
  }
  function paint(){
    const v=document.getElementById('mfView'); if(!v) return;
    if(!ov){ unavailable(); return; }
    ({overview:pOverview,formulas:pFormulas,batches:pBatches,costing:pCosting})[view](v);
  }

  /* ---------- overview ---------- */
  function pOverview(v){
    const run=ov.batches.filter(b=>b.status==='processing'), wait=ov.batches.filter(b=>b.status==='awaiting_confirm');
    const need=ov.formulas.filter(f=>f.active);
    v.innerHTML='<div class="tiles"><div class="tile"><small>Processing</small><b class="num">'+run.length+'</b></div><div class="tile"><small>Waiting for you</small><b class="num">'+wait.length+'</b></div>'
      +'<div class="tile"><small>Raw materials</small><b class="num">'+ov.codes.length+'</b></div></div>'
      +(wait.length?'<div class="banner"><span>'+wait.length+' batch(es) finished and need the actual output to be confirmed.</span><button class="btn sm" data-go="batches" type="button">Open</button></div>':'')
      +'<div class="panel"><h2>What you can make now</h2>'+(need.length?need.map(f=>{
        const ready=f.potential.n>=1, lim=codeOf(f.potential.limit);
        return '<div class="bill"><div class="mfrow"><div><b>'+esc(f.title)+'</b><div class="hint">Output per set: '+fq(f.out_qty)+' · '+Math.floor(f.minutes/60)+' h '+(f.minutes%60)+' min · version '+f.version+'</div></div>'
          +'<div style="text-align:right">'+(ready?'<span class="chip ok">'+fq(f.potential.n*f.out_qty)+' units possible</span>':'<span class="chip late">Incomplete inputs</span>')+'</div></div>'
          +(!ready&&lim?'<div class="hint">Waiting for more of input <b class="code">'+esc(lim.code)+'</b></div>':'')+'</div>'; }).join(''):empty('No formula yet. Create one in Formulas.'))+'</div>'
      +'<div class="panel"><h2>Processing now</h2>'+(run.length?run.map(batchCard).join(''):empty('Nothing is being produced right now.'))+'</div>'
      +'<div class="panel"><h2>Raw material stock</h2><div class="hint">Buy raw material in the Buy tab: scan its barcode and the app shows your private code.</div>'+(ov.codes.length?ov.codes.map(c=>{ const res=ov.reserved[c.id]||0;
        return '<div class="bill" data-c="'+esc(c.id)+'"><div class="mfrow"><div><b class="code">'+esc(c.code)+'</b><div class="hint">Available '+fq(c.on_hand)+' '+esc(c.unit)+' · in production '+fq(res)+' · average cost '+money(c.avg_cost)+' per '+esc(c.unit)+'</div></div>'
          +'<button class="btn sm line" data-waste type="button">Wastage</button></div></div>'; }).join(''):empty('No raw material yet. Scan one while making a formula.'))+'</div>'
      +(ov.wastage.length?'<div class="panel"><h2>Wastage records</h2>'+ov.wastage.slice(0,30).map(w=>{ const c=codeOf(w.code_id); return '<div class="bill"><div class="mfrow"><span><b class="code">'+esc(c?c.code:'?')+'</b> '+fq(w.qty)+' '+esc(c?c.unit:'')+(w.reason?' · '+esc(w.reason):'')+'</span><span class="num">'+money(w.cost)+'</span></div><div class="hint">'+esc(ist(w.at))+'</div></div>'; }).join('')+'</div>':'')
      +'<div class="panel"><h2>Finished goods stock</h2>'+(ov.formulas.length?ov.formulas.filter((f,i,a)=>a.findIndex(x=>x.product_id===f.product_id)===i).map(f=>'<div class="bill"><div class="mfrow"><b>'+esc(prodName(f.product_id))+'</b><span class="num">'+fq(prodStock(f.product_id))+'</span></div></div>').join('')+'<div class="hint">Finished goods are sold from the normal Sale screen. Add a barcode in Stock &gt; Items so they can be scanned.</div>':empty('Finished products will show here.'))+'</div>';
    v.onclick=e=>{ const g=e.target.closest('[data-go]'); if(g){ view=g.dataset.go; shell(); } batchActions(e); const w=e.target.closest('[data-waste]'); if(w) wasteForm(codeOf(w.closest('[data-c]').dataset.c)); };
  }
  function batchCard(b){
    const st={processing:['Processing','chip'],awaiting_confirm:['Confirm output','chip late'],completed:['Completed','chip ok'],cancelled:['Cancelled','chip late']}[b.status]||[b.status,'chip'];
    return '<div class="bill" data-b="'+esc(b.id)+'"><div class="mfrow"><div><b>'+esc(b.product_name)+'</b> <span class="'+st[1]+'">'+st[0]+'</span>'
      +'<div class="hint">Batch '+esc(b.id.slice(0,8))+' · v'+b.version+' · '+fq(b.actual_out!=null&&b.status==='completed'?b.actual_out:b.out_qty)+' units · started '+esc(ist(b.started_at))+'</div>'
      +(b.status==='processing'?'<div class="hint" data-left="'+esc(b.ready_at)+'">'+esc(left(b.ready_at))+' (ready '+esc(ist(b.ready_at))+')</div>':'')
      +(b.status==='completed'?'<div class="hint">Completed '+esc(ist(b.completed_at))+' · raw material '+money(b.material_cost)+' · '+money(b.actual_out>0?b.material_cost/b.actual_out:0)+' per unit</div>':'')+'</div>'
      +'<div class="row">'+(b.status==='awaiting_confirm'?'<button class="btn sm" data-bact="confirm" type="button">Confirm output</button>':'')
      +((b.status==='processing'||b.status==='awaiting_confirm')?'<button class="btn sm line" data-bact="cancel" type="button">Cancel</button>':'')+'</div></div></div>';
  }
  function batchActions(e){
    const a=e.target.closest('[data-bact]'); if(!a) return;
    const b=ov.batches.find(x=>x.id===a.closest('[data-b]').dataset.b); if(!b) return;
    if(a.dataset.bact==='confirm'){
      openModal('<h3>Confirm output</h3><div class="hint">'+esc(b.product_name)+' · expected '+fq(b.out_qty)+' units. Enter how many you actually got.</div><label class="f">Actual output<input id="mfAct" type="number" inputmode="decimal" min="0" step="any" value="'+b.out_qty+'"></label><div class="row"><button class="btn" id="mfOk" type="button">Add to stock</button><button class="btn line" id="mfNo" type="button">Back</button></div>');
      document.getElementById('mfNo').onclick=closeModal;
      document.getElementById('mfOk').onclick=async function(){ this.disabled=true;
        try{ await call('confirm',{batch_id:b.id,actual_out:num(document.getElementById('mfAct').value)}); closeModal(); toast('Added to finished stock'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
    } else {
      openModal('<h3>Cancel this batch?</h3><div class="hint">The inputs used go back to stock. Nothing is added to finished goods.</div><div class="row"><button class="btn danger" id="mfOk" type="button">Cancel batch</button><button class="btn line" id="mfNo" type="button">Keep it</button></div>');
      document.getElementById('mfNo').onclick=closeModal;
      document.getElementById('mfOk').onclick=async function(){ this.disabled=true; try{ await call('cancel',{batch_id:b.id}); closeModal(); toast('Batch cancelled'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
    }
  }
  async function refresh(){ await load(true); paint(); }

  /* ---------- formulas ---------- */
  function pFormulas(v){
    v.innerHTML='<div class="panel"><div class="mfrow"><h2>Formulas</h2><button class="btn sm" id="mfNew" type="button">New formula</button></div>'
      +'<div class="hint">A formula uses your own private codes, so ingredient names are never typed. Only you can see it. It is stored encrypted.</div>'
      +(ov.formulas.length?ov.formulas.map(f=>'<div class="bill" data-f="'+esc(f.id)+'"><div class="mfrow"><div><b>'+esc(f.title)+'</b> '+(f.active?'':'<span class="chip late">Inactive</span>')
        +'<div class="hint">Makes '+esc(prodName(f.product_id))+' · '+money(prodMrp(f.product_id))+' MRP · '+fq(f.out_qty)+' per set · '+Math.floor(f.minutes/60)+' h '+(f.minutes%60)+' min · version '+f.version+'</div>'
        +'<div class="hint">'+f.inputs.map(i=>{ const c=codeOf(i.c); return '<span class="code">'+esc(c?c.code:'?')+'</span> '+fq(i.q)+' '+esc(c?c.unit:''); }).join(' · ')+'</div>'
        +'<div class="hint">Start: '+(f.start_mode==='auto'?'automatic':'by me')+' · Output: '+(f.complete_mode==='auto'?'added automatically':'I confirm')+'</div></div>'
        +'<button class="btn sm line" data-edit type="button">Edit</button></div></div>').join(''):empty('No formulas yet.'))+'</div>';
    document.getElementById('mfNew').onclick=()=>{ fd=null; editor(null); };
    v.onclick=e=>{ const b=e.target.closest('[data-edit]'); if(b){ fd=null; editor(ov.formulas.find(f=>f.id===b.closest('[data-f]').dataset.f)); } };
  }
  function editor(f){
    if(!fd||f!==undefined&&f!==fd.src){
      const t=f||{}, pr=(f&&ov.products.find(x=>x.id===f.product_id))||{};
      fd={src:f,id:t.id||null,pname:pr.name||t.title||'',barcode:pr.barcode||'',mrp:pr.mrp!=null?pr.mrp:'',punit:pr.unit||'pcs',out:t.out_qty||'',hr:t.minutes!=null?Math.floor(t.minutes/60):4,mn:t.minutes!=null?t.minutes%60:0,start:t.start_mode||'auto',comp:t.complete_mode||'auto',active:t.active!==false,
        inputs:(t.inputs||[]).map(i=>{ const c=codeOf(i.c); return {code_id:i.c,qty:i.q,unit:c?c.unit:'kg'}; })};
    }
    const units=(SK.units&&SK.units())||['pcs','kg','g','l','ml'];
    openModal('<h3>'+(fd.id?'Edit formula':'New formula')+'</h3>'
      +'<div class="hint"><b>1. What you make</b> (it is added to your Items, so you can sell and scan it)</div>'
      +'<label class="f">Product name<input id="fdName" type="text" maxlength="80" value="'+esc(fd.pname)+'" placeholder="e.g. Atta Noodles 200g"></label>'
      +'<div class="row"><label class="f">Barcode (optional)<input id="fdBc" type="text" inputmode="numeric" autocomplete="off" value="'+esc(fd.barcode)+'"></label><button class="btn line" id="fdBcScan" type="button">Scan</button></div>'
      +'<div class="row"><label class="f">MRP / selling price (₹)<input id="fdMrp" type="number" inputmode="decimal" min="0" step="any" value="'+esc(fd.mrp)+'"></label>'
      +'<label class="f">Unit<select id="fdPU">'+units.map(u=>'<option'+(u===fd.punit?' selected':'')+'>'+esc(u)+'</option>').join('')+'</select></label></div>'
      +'<div class="hint"><b>2. Raw materials for one set</b></div><div id="fdIn"></div>'
      +'<div class="row"><button class="btn line" id="fdScan" type="button">Scan raw material</button><select id="fdPick"><option value="">Pick a saved one</option>'+ov.codes.filter(c=>!fd.inputs.some(i=>i.code_id===c.id)).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.code)+' ('+esc(c.unit)+')</option>').join('')+'</select></div>'
      +'<div class="hint"><b>3. What one set gives, and how long it takes</b></div>'
      +'<div class="row"><label class="f">Output (units)<input id="fdOut" type="number" inputmode="decimal" min="0" step="any" value="'+esc(fd.out)+'"></label>'
      +'<label class="f">Hours<input id="fdHr" type="number" inputmode="numeric" min="0" value="'+esc(fd.hr)+'"></label><label class="f">Minutes<input id="fdMn" type="number" inputmode="numeric" min="0" max="59" value="'+esc(fd.mn)+'"></label></div>'
      +'<label class="f">When all raw material is bought<select id="fdStart"><option value="auto"'+(fd.start==='auto'?' selected':'')+'>Start production automatically</option><option value="manual"'+(fd.start==='manual'?' selected':'')+'>I will start it myself</option></select></label>'
      +'<label class="f">When the time is over<select id="fdComp"><option value="auto"'+(fd.comp==='auto'?' selected':'')+'>Add the full output to stock automatically</option><option value="confirm"'+(fd.comp==='confirm'?' selected':'')+'>Ask me to confirm the actual output</option></select></label>'
      +(fd.id?'<label class="f"><span><input id="fdAct" type="checkbox"'+(fd.active?' checked':'')+'> Formula is active</span></label><div class="hint">Changing raw materials, output or time saves a new version. Old batches keep the version they used.</div>':'')
      +'<div class="row"><button class="btn" id="fdSave" type="button">Save formula</button><button class="btn line" id="fdBack" type="button">Close</button></div>');
    drawInputs();
    const sync=()=>{ fd.pname=document.getElementById('fdName').value; fd.barcode=document.getElementById('fdBc').value; fd.mrp=document.getElementById('fdMrp').value; fd.punit=document.getElementById('fdPU').value;
      fd.out=document.getElementById('fdOut').value; fd.hr=document.getElementById('fdHr').value; fd.mn=document.getElementById('fdMn').value;
      fd.start=document.getElementById('fdStart').value; fd.comp=document.getElementById('fdComp').value; const a=document.getElementById('fdAct'); if(a) fd.active=a.checked; };
    ['fdName','fdBc','fdMrp','fdPU','fdOut','fdHr','fdMn','fdStart','fdComp'].forEach(id=>{ const el=document.getElementById(id); el.addEventListener('input',sync); el.addEventListener('change',sync); });
    document.getElementById('fdPick').onchange=function(){ sync(); if(this.value){ const c=codeOf(this.value); fd.inputs.push({code_id:c.id,qty:'',unit:c.unit}); editor(); } };
    document.getElementById('fdScan').onclick=()=>{ sync(); openScanner('mfform'); };
    document.getElementById('fdBcScan').onclick=()=>{ sync(); openScanner('mfout'); };
    document.getElementById('fdBack').onclick=()=>{ fd=null; closeModal(); };
    document.getElementById('fdSave').onclick=async function(){
      sync();
      if(!fd.pname.trim()){ toast('Enter the product name'); return; }
      if(fd.mrp===''||num(fd.mrp)<0){ toast('Enter the MRP'); return; }
      if(!fd.inputs.length||fd.inputs.some(i=>!(num(i.qty)>0))){ toast('Add the raw materials and their quantities'); return; }
      if(!(num(fd.out)>0)){ toast('Enter the output quantity'); return; }
      const minutes=Math.round(num(fd.hr)*60+num(fd.mn));
      this.disabled=true;
      try{
        const r=await call('formula_save',{id:fd.id,product:{name:fd.pname.trim(),barcode:fd.barcode.trim(),mrp:num(fd.mrp),unit:fd.punit},inputs:fd.inputs.map(i=>({code_id:i.code_id,qty:num(i.qty),unit:i.unit})),out_qty:num(fd.out),minutes,start_mode:fd.start,complete_mode:fd.comp,active:fd.active});
        fd=null; closeModal(); toast('Formula saved'+(r.started&&r.started.length?' · production started':'')); await refresh();
      }catch(x){ toast(msg(x)); this.disabled=false; }
    };
  }
  function drawInputs(){
    const el=document.getElementById('fdIn'); if(!el) return;
    el.innerHTML=fd.inputs.length?fd.inputs.map((i,k)=>{ const c=codeOf(i.code_id);
      return '<div class="mfin" data-k="'+k+'"><div><small class="hint">Raw material</small><div class="code"><b>'+esc(c?c.code:'?')+'</b></div></div>'
        +'<label class="f"><small>Quantity</small><input data-q type="number" inputmode="decimal" min="0" step="any" value="'+esc(i.qty)+'"></label>'
        +'<label class="f"><small>Unit</small><select data-u>'+(FAM[c?c.unit:'kg']||['kg']).map(u=>'<option'+(u===i.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label>'
        +'<button class="btn sm line" data-x type="button" aria-label="Remove">&times;</button></div>'; }).join(''):'<div class="hint">No raw material yet. Scan its barcode or pick a saved one.</div>';
    el.oninput=e=>{ const row=e.target.closest('[data-k]'); if(!row) return; const i=fd.inputs[+row.dataset.k]; if(e.target.matches('[data-q]')) i.qty=e.target.value; if(e.target.matches('[data-u]')) i.unit=e.target.value; };
    el.onclick=e=>{ const x=e.target.closest('[data-x]'); if(!x) return; fd.inputs.splice(+x.closest('[data-k]').dataset.k,1); editor(); };
  }

  /* ---------- barcode registration (used by formulas and purchases) ---------- */
  async function resolveBarcode(code,onDone){
    let r; try{ r=await call('lookup',{barcode:code}); }catch(e){ toast(msg(e)); return; }
    if(r.status==='mapped') return onDone({code_id:r.code_id,code:r.code,unit:r.unit});
    registerForm(code,onDone);
  }
  function registerForm(code,onDone,conflict){
    const tail=String(code).slice(-4);
    openModal('<h3>New raw material</h3><div class="hint">Barcode ending '+esc(tail)+' is new. Give this raw material a private code of your own. The barcode itself is not saved on the server.</div>'
      +(conflict?'<div class="banner"><span>This barcode is already linked to another code. Saving will move it to the code below.</span></div>':'')
      +'<label class="f">Private code<input id="rgCode" type="text" maxlength="40" autocomplete="off" autocapitalize="off" placeholder="e.g. M+$+$!"></label>'
      +'<label class="f">Stock is counted in<select id="rgUnit"><option>kg</option><option>g</option><option>l</option><option>ml</option><option value="pcs">pieces</option></select></label>'
      +'<div class="hint">If you already use this code for another barcode, type the same code and unit. Both barcodes then share one stock.</div>'
      +'<div class="row"><button class="btn" id="rgSave" type="button">Save</button><button class="btn line" id="rgNo" type="button">Cancel</button></div>');
    document.getElementById('rgNo').onclick=()=>{ closeModal(); if(fd) editor(); };
    document.getElementById('rgSave').onclick=async function(){
      const c=document.getElementById('rgCode').value.trim(), u=document.getElementById('rgUnit').value;
      if(!c){ toast('Enter a code'); return; }
      this.disabled=true;
      try{ const r=await call('register',{barcode:code,code:c,unit:u,force:!!conflict}); await load(true); onDone({code_id:r.code_id,code:c,unit:u}); }
      catch(x){ this.disabled=false; if(x.message==='mapping_conflict'){ registerForm(code,onDone,true); toast(msg(x)); } else toast(msg(x)); }
    };
  }
  // barcode came from the camera
  function onScan(ctx,code){
    code=String(code||'').trim(); if(!code) return;
    if(ctx==='mfout'){ if(fd){ fd.barcode=code; } editor(); return; }
    if(ctx==='mfform') resolveBarcode(code,r=>{ if(fd&&!fd.inputs.some(i=>i.code_id===r.code_id)) fd.inputs.push({code_id:r.code_id,qty:'',unit:r.unit}); editor(); });
  }
  function afterScanClosed(ctx){ if((ctx==='mfform'||ctx==='mfout')&&fd) editor(); }

  function wasteForm(c){
    openModal('<h3>Record wastage</h3><div class="hint"><b class="code">'+esc(c.code)+'</b> · available '+fq(c.on_hand)+' '+esc(c.unit)+'</div>'
      +'<div class="row"><label class="f">Quantity lost<input id="wsQ" type="number" inputmode="decimal" min="0" step="any"></label><label class="f">Unit<select id="wsU">'+(FAM[c.unit]||[c.unit]).map(u=>'<option'+(u===c.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label></div>'
      +'<label class="f">Reason<input id="wsR" type="text" maxlength="100" placeholder="spill, damaged, expired"></label><div class="row"><button class="btn" id="wsOk" type="button">Save</button><button class="btn line" id="wsNo" type="button">Back</button></div>');
    document.getElementById('wsNo').onclick=closeModal;
    document.getElementById('wsOk').onclick=async function(){ const q=num(document.getElementById('wsQ').value); if(!(q>0)){ toast('Enter the quantity'); return; } this.disabled=true;
      try{ await call('waste',{code_id:c.id,qty:q,unit:document.getElementById('wsU').value,reason:document.getElementById('wsR').value}); closeModal(); toast('Wastage recorded'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
  }


  /* ---------- the normal Buy screen: a raw material barcode is recognised there ---------- */
  async function probe(code){
    try{ const r=await call('lookup',{barcode:code}); return r.status==='mapped'?{code_id:r.code_id,code:r.code,unit:r.unit}:null; }catch(e){ return null; }
  }
  function rawForm(r){
    const idem=uid();
    openModal('<h3>Raw material</h3><div class="hint">Private code</div><div class="code" style="font-size:24px"><b>'+esc(r.code)+'</b></div>'
      +'<div class="row"><label class="f">Quantity bought<input id="byQ" type="number" inputmode="decimal" min="0" step="any"></label><label class="f">Unit<select id="byU">'+(FAM[r.unit]||[r.unit]).map(u=>'<option'+(u===r.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label></div>'
      +'<label class="f">Price paid, total (₹)<input id="byP" type="number" inputmode="decimal" min="0" step="any"></label><div class="hint" id="byRate"></div>'
      +'<div class="row"><button class="btn" id="bySave" type="button">Save purchase</button><button class="btn line" id="byNo" type="button">Cancel</button></div>');
    const rate=()=>{ const q=num(document.getElementById('byQ').value), p=num(document.getElementById('byP').value); document.getElementById('byRate').textContent=q>0&&p>=0?'Cost: '+money(p/q)+' per '+document.getElementById('byU').value:''; };
    ['byQ','byP','byU'].forEach(id=>document.getElementById(id).oninput=rate);
    document.getElementById('byNo').onclick=closeModal;
    document.getElementById('bySave').onclick=async function(){
      const q=num(document.getElementById('byQ').value), p=document.getElementById('byP').value;
      if(!(q>0)){ toast('Enter the quantity'); return; } if(p===''||num(p)<0){ toast('Enter the price paid'); return; }
      this.disabled=true;
      try{
        const d=await call('buy',{code_id:r.code_id,qty:q,unit:document.getElementById('byU').value,total:num(p),idem});
        closeModal(); load(true);
        if(d.started&&d.started.length){
          openModal('<h3>Production started</h3>'+d.started.map(s=>'<div class="bill"><b>'+esc(s.formula)+'</b><div>'+fq(s.out_qty)+' units · ready '+esc(ist(s.ready_at))+'</div></div>').join('')+'<button class="btn" id="stOk" type="button">OK</button>');
          document.getElementById('stOk').onclick=closeModal;
        } else toast(d.duplicate?'Already saved':'Raw material purchase saved');
      }catch(x){ toast(msg(x)); this.disabled=false; }
    };
  }

  /* ---------- production ---------- */
  function pBatches(v){
    const manual=ov.formulas.filter(f=>f.active&&f.start_mode==='manual');
    const open=ov.batches.filter(b=>b.status==='processing'||b.status==='awaiting_confirm'), past=ov.batches.filter(b=>b.status==='completed'||b.status==='cancelled');
    v.innerHTML=(manual.length?'<div class="panel"><h2>Start production</h2>'+manual.map(f=>'<div class="bill" data-fid="'+esc(f.id)+'"><div class="mfrow"><div><b>'+esc(f.title)+'</b><div class="hint">'+(f.potential.n>=1?'Inputs for '+f.potential.n+' set(s) = '+fq(f.potential.n*f.out_qty)+' units':'Inputs are not complete')+'</div></div>'
      +'<button class="btn sm" data-start type="button"'+(f.potential.n>=1?'':' disabled')+'>Start</button></div></div>').join('')+'</div>':'')
      +'<div class="panel"><h2>In progress</h2>'+(open.length?open.map(batchCard).join(''):empty('No batch in progress.'))+'</div>'
      +'<div class="panel"><h2>Production history</h2>'+(past.length?past.slice(0,60).map(batchCard).join(''):empty('Nothing yet.'))+'</div>';
    v.onclick=e=>{ batchActions(e); const s=e.target.closest('[data-start]'); if(s) startForm(ov.formulas.find(f=>f.id===s.closest('[data-fid]').dataset.fid)); };
  }
  function startForm(f){
    openModal('<h3>Start '+esc(f.title)+'</h3><div class="hint">You can make up to '+f.potential.n+' set(s). One set gives '+fq(f.out_qty)+' units.</div><label class="f">Sets to make<input id="stN" type="number" inputmode="numeric" min="1" max="'+f.potential.n+'" value="'+f.potential.n+'"></label>'
      +'<div class="row"><button class="btn" id="stGo" type="button">Start</button><button class="btn line" id="stNo" type="button">Back</button></div>');
    const idem=uid(); document.getElementById('stNo').onclick=closeModal;
    document.getElementById('stGo').onclick=async function(){ this.disabled=true;
      try{ await call('start',{formula_id:f.id,n:Math.floor(num(document.getElementById('stN').value)),idem}); closeModal(); toast('Production started'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
  }

  /* ---------- costing ---------- */
  function costReport(o,ym){
    const done=o.batches.filter(b=>b.status==='completed'&&istMonth(b.completed_at)===ym);
    const units=done.reduce((s,b)=>s+(+(b.actual_out!=null?b.actual_out:b.out_qty)),0);
    const monthly=o.expenses.filter(e=>e.scope==='monthly'&&String(e.month).slice(0,7)===ym), perUnit=o.expenses.filter(e=>e.scope==='per_unit'&&String(e.month).slice(0,7)===ym);
    const waste=o.wastage.filter(w=>istMonth(w.at)===ym).reduce((s,w)=>s+(+w.cost||0),0);
    const prods=new Map();
    for(const b of done){
      const u=+(b.actual_out!=null?b.actual_out:b.out_qty); let p=prods.get(b.product_id);
      if(!p){ const pr=o.products.find(x=>x.id===b.product_id); p={id:b.product_id,name:b.product_name,units:0,material:0,kinds:{},price:pr&&pr.mrp!=null?+pr.mrp:0}; prods.set(b.product_id,p); }
      p.units+=u; p.material+=+b.material_cost;
      for(const e of o.expenses) if(e.scope==='batch'&&e.batch_id===b.id) p.kinds[e.kind]=(p.kinds[e.kind]||0)+ +e.amount;
      for(const e of perUnit) p.kinds[e.kind]=(p.kinds[e.kind]||0)+ +e.amount*u;
      if(units>0) for(const e of monthly) p.kinds[e.kind]=(p.kinds[e.kind]||0)+ +e.amount*u/units;
    }
    const rows=[...prods.values()].map(p=>{ const extra=Object.values(p.kinds).reduce((s,x)=>s+x,0), total=p.material+extra;
      return {...p,extra,total,unitCost:p.units>0?total/p.units:0,unitMat:p.units>0?p.material/p.units:0,gross:p.price-(p.units>0?p.material/p.units:0),net:p.price-(p.units>0?total/p.units:0)}; });
    return {units,rows,waste,monthlyTotal:monthly.reduce((s,e)=>s+ +e.amount,0)};
  }
  function pCosting(v){
    const rep=costReport(ov,month);
    v.innerHTML='<div class="panel"><div class="mfrow"><h2>Cost per unit</h2><input id="mfMonth" type="month" value="'+esc(month)+'" aria-label="Month"></div>'
      +'<div class="hint">Raw material uses the average of your actual purchase prices, frozen when a batch starts. Monthly costs such as rent are shared across the units made in the month.</div>'
      +(rep.rows.length?rep.rows.map(p=>'<div class="bill"><div class="mfrow"><b>'+esc(p.name)+'</b><span class="num">'+fq(p.units)+' units</span></div><table class="mftbl"><tr><td>Raw material</td><td>'+money(p.unitMat)+'</td></tr>'
        +KINDS.filter(k=>p.kinds[k]).map(k=>'<tr><td>'+KIND_NAME[k]+'</td><td>'+money(p.kinds[k]/p.units)+'</td></tr>').join('')
        +'<tr><th>Total cost per unit</th><th>'+money(p.unitCost)+'</th></tr><tr><td>Selling price per unit (price in Items)</td><td>'+money(p.price)+'</td></tr>'
        +'<tr><td>Gross profit per unit (price - raw material)</td><td>'+money(p.gross)+'</td></tr><tr><td>Estimated net profit per unit (price - all costs)</td><td>'+money(p.net)+'</td></tr></table>'
        +'<div class="hint">Total manufacturing cost '+money(p.total)+'</div></div>').join(''):empty('No completed batch in this month.'))
      +'<div class="hint">Wastage of raw material this month: '+money(rep.waste)+' (shown separately, not added to unit cost)</div></div>'
      +'<div class="panel"><div class="mfrow"><h2>Manufacturing expenses</h2><button class="btn sm" id="mfExp" type="button">Add expense</button></div>'
      +(ov.expenses.length?ov.expenses.slice(0,60).map(e=>'<div class="bill" data-e="'+esc(e.id)+'"><div class="mfrow"><div><b>'+esc(KIND_NAME[e.kind]||e.kind)+'</b>'+(e.title?' · '+esc(e.title):'')+'<div class="hint">'+({monthly:'Monthly ('+esc(String(e.month).slice(0,7))+')',batch:'One batch',per_unit:'Per unit ('+esc(String(e.month).slice(0,7))+')'})[e.scope]+'</div></div><div class="row"><span class="num">'+money(e.amount)+'</span><button class="btn sm line" data-edel type="button">Delete</button></div></div></div>').join(''):empty('No expenses added.'))+'</div>';
    document.getElementById('mfMonth').onchange=function(){ if(this.value){ month=this.value; paint(); } };
    document.getElementById('mfExp').onclick=expenseForm;
    v.onclick=async e=>{ const d=e.target.closest('[data-edel]'); if(!d) return; try{ await call('expense_del',{id:d.closest('[data-e]').dataset.e}); toast('Deleted'); await refresh(); }catch(x){ toast(msg(x)); } };
  }
  function expenseForm(){
    const open=ov.batches.filter(b=>b.status!=='cancelled').slice(0,30);
    openModal('<h3>Add expense</h3><label class="f">Type<select id="exK">'+KINDS.map(k=>'<option value="'+k+'">'+KIND_NAME[k]+'</option>').join('')+'</select></label>'
      +'<label class="f">Note (optional)<input id="exT" type="text" maxlength="80"></label><label class="f">Amount (₹)<input id="exA" type="number" inputmode="decimal" min="0" step="any"></label>'
      +'<label class="f">How is it counted<select id="exS"><option value="monthly">Monthly cost, shared across the month\'s units</option><option value="per_unit">Cost per unit made (amount per unit)</option><option value="batch">For one batch only</option></select></label>'
      +'<label class="f" id="exMW">Month<input id="exM" type="month" value="'+esc(month)+'"></label>'
      +'<label class="f" id="exBW" hidden>Batch<select id="exB">'+open.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.product_name)+' · '+esc(ist(b.started_at))+'</option>').join('')+'</select></label>'
      +'<div class="row"><button class="btn" id="exOk" type="button">Save</button><button class="btn line" id="exNo" type="button">Back</button></div>');
    const sw=()=>{ const b=document.getElementById('exS').value==='batch'; document.getElementById('exMW').hidden=b; document.getElementById('exBW').hidden=!b; };
    document.getElementById('exS').onchange=sw; document.getElementById('exNo').onclick=closeModal;
    document.getElementById('exOk').onclick=async function(){
      const a=num(document.getElementById('exA').value); if(!(a>0)){ toast('Enter the amount'); return; }
      const s=document.getElementById('exS').value; if(s==='batch'&&!open.length){ toast('No batch yet'); return; }
      this.disabled=true;
      try{ await call('expense_add',{kind:document.getElementById('exK').value,title:document.getElementById('exT').value,amount:a,scope:s,month:document.getElementById('exM').value||month,batch_id:s==='batch'?document.getElementById('exB').value:undefined}); closeModal(); toast('Expense added'); await refresh(); }
      catch(x){ toast(msg(x)); this.disabled=false; }
    };
  }

  /* ---------- lifecycle ---------- */
  async function show(){
    style(); view=view||'overview'; shell();
    await load(); paint();
    clearInterval(tick); tick=setInterval(()=>{ document.querySelectorAll('[data-left]').forEach(el=>{ const b=el.dataset.left, t=left(b); el.textContent=t+' (ready '+ist(b)+')'; }); },30000);
    clearInterval(poll); poll=setInterval(()=>{ if(SK.tab()==='make'&&!document.hidden&&document.getElementById('modal').hidden&&navigator.onLine) refresh(); },60000);
  }
  function hide(){ clearInterval(tick); clearInterval(poll); }
  return {show,hide,onScan,afterScanClosed,probe,rawForm,costReport,_set:o=>{ ov=o; }};
})();
