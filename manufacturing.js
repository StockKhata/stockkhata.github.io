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
  const dmy=d=>{ if(!d) return ''; const x=new Date(String(d).slice(0,10)+'T00:00:00'); return Number.isNaN(+x)?'':x.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); };
  const FAM={kg:['kg','g'],g:['kg','g'],l:['l','ml'],ml:['l','ml'],pcs:['pcs']};

  /* ---------- small QR code maker (byte mode, error level M, up to 100 characters; no outside library) ---------- */
  const QR=(()=>{
    const TOT=[0,26,44,70,100,134,172], ECW=[0,10,16,26,18,24,16], BLK=[0,1,1,1,2,2,4], ALP=[0,0,18,22,26,30,34];
    const EXP=[],LOG=[]; (()=>{ let x=1; for(let i=0;i<255;i++){ EXP[i]=x; LOG[x]=i; x<<=1; if(x&256) x^=0x11d; } for(let i=255;i<512;i++) EXP[i]=EXP[i-255]; })();
    const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
    function rs(data,n){
      let g=[1]; for(let i=0;i<n;i++){ const ng=new Array(g.length+1).fill(0); for(let j=0;j<g.length;j++){ ng[j]^=g[j]; ng[j+1]^=mul(g[j],EXP[i]); } g=ng; }
      const r=new Array(n).fill(0);
      for(const d of data){ const f=d^r.shift(); r.push(0); if(f) for(let j=0;j<n;j++) r[j]^=mul(g[j+1],f); }
      return r;
    }
    function make(text){
      const bytes=Array.from(new TextEncoder().encode(String(text)));
      let v=1; while(v<=6&&(TOT[v]-ECW[v]*BLK[v])<bytes.length+2) v++;
      if(v>6) throw new Error('qr_too_long');
      const dcw=TOT[v]-ECW[v]*BLK[v], bits=[]; const put=(val,len)=>{ for(let i=len-1;i>=0;i--) bits.push((val>>i)&1); };
      put(4,4); put(bytes.length,8); bytes.forEach(b=>put(b,8));
      for(let i=0;i<4&&bits.length<dcw*8;i++) bits.push(0); while(bits.length%8) bits.push(0);
      const cw=[]; for(let i=0;i<bits.length;i+=8){ let b=0; for(let j=0;j<8;j++) b=(b<<1)|bits[i+j]; cw.push(b); }
      for(let p=0xec;cw.length<dcw;p^=0xec^0x11) cw.push(p);
      const per=dcw/BLK[v], dat=[], ecs=[];
      for(let b=0;b<BLK[v];b++){ const d=cw.slice(b*per,(b+1)*per); dat.push(d); ecs.push(rs(d,ECW[v])); }
      const all=[]; for(let i=0;i<per;i++) for(const d of dat) all.push(d[i]); for(let i=0;i<ECW[v];i++) for(const e of ecs) all.push(e[i]);
      const size=17+4*v, M=[], F=[]; for(let i=0;i<size;i++){ M.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
      const fn=(x,y,d)=>{ M[y][x]=!!d; F[y][x]=true; };
      for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]]) for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++){ const x=cx+dx,y=cy+dy; if(x<0||y<0||x>=size||y>=size) continue; const d=Math.max(Math.abs(dx),Math.abs(dy)); fn(x,y,d!==4&&d!==2); }
      for(let i=8;i<size-8;i++){ fn(i,6,i%2===0); fn(6,i,i%2===0); }
      if(v>=2){ const c=ALP[v]; for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) fn(c+dx,c+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1); }
      for(let i=0;i<9;i++){ if(!F[8][i]) fn(i,8,0); if(!F[i][8]) fn(8,i,0); }
      for(let i=0;i<8;i++){ fn(size-1-i,8,0); fn(8,size-1-i,0); }
      fn(8,size-8,1);
      const dbits=[]; for(const b of all) for(let i=7;i>=0;i--) dbits.push((b>>i)&1);
      let k=0; for(let x=size-1;x>=1;x-=2){ if(x===6) x=5; for(let j=0;j<size;j++){ for(let c=0;c<2;c++){ const xx=x-c, y=((x+1)&2)===0?size-1-j:j; if(!F[y][xx]){ M[y][xx]=k<dbits.length?dbits[k]===1:false; k++; } } } }
      const MK=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
      const apply=m=>{ for(let y=0;y<size;y++) for(let x=0;x<size;x++) if(!F[y][x]&&MK[m](x,y)) M[y][x]=!M[y][x]; };
      const fmt=m=>{ const d=m; let r=d; for(let i=0;i<10;i++) r=(r<<1)^((r>>>9)*0x537); const b=((d<<10)|r)^0x5412, g=i=>((b>>>i)&1)===1;
        for(let i=0;i<=5;i++) fn(8,i,g(i)); fn(8,7,g(6)); fn(8,8,g(7)); fn(7,8,g(8)); for(let i=9;i<15;i++) fn(14-i,8,g(i));
        for(let i=0;i<8;i++) fn(size-1-i,8,g(i)); for(let i=8;i<15;i++) fn(8,size-15+i,g(i)); fn(8,size-8,1); };
      const pen=()=>{ let p=0;
        for(let pass=0;pass<2;pass++) for(let a=0;a<size;a++){ let run=1; for(let b=1;b<size;b++){ const c=pass?M[b][a]:M[a][b], q=pass?M[b-1][a]:M[a][b-1]; if(c===q){ run++; if(run===5) p+=3; else if(run>5) p++; } else run=1; } }
        for(let y=0;y<size-1;y++) for(let x=0;x<size-1;x++){ const c=M[y][x]; if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1]) p+=3; }
        const pat=[1,0,1,1,1,0,1,0,0,0,0], rp=pat.slice().reverse();
        for(let pass=0;pass<2;pass++) for(let a=0;a<size;a++) for(let b=0;b<=size-11;b++){ let m1=true,m2=true; for(let i=0;i<11;i++){ const c=(pass?M[b+i][a]:M[a][b+i])?1:0; if(c!==pat[i]) m1=false; if(c!==rp[i]) m2=false; } if(m1) p+=40; if(m2) p+=40; }
        let dark=0; for(const r of M) for(const c of r) if(c) dark++; p+=Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10; return p; };
      let best=0,bp=1e9; for(let m=0;m<8;m++){ apply(m); fmt(m); const p=pen(); if(p<bp){ bp=p; best=m; } apply(m); }
      apply(best); fmt(best);
      return {size,get:(x,y)=>M[y][x]};
    }
    /* one square of SVG path text, with a 4-module quiet zone, fixed colour */
    function svg(text,color){ const q=make(text), n=q.size, z=4; let d=''; for(let y=0;y<n;y++){ let x=0; while(x<n){ if(q.get(x,y)){ let w=1; while(x+w<n&&q.get(x+w,y)) w++; d+='M'+(x+z)+' '+(y+z)+'h'+w+'v1h-'+w+'z'; x+=w; } else x++; } }
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(n+2*z)+' '+(n+2*z)+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="'+d+'" fill="'+(color||'#000')+'"/></svg>'; }
    return {make,svg};
  })();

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
  const lowCodes=()=>ov?ov.codes.filter(c=>+c.min_qty>0&&+c.on_hand<=+c.min_qty):[];
  const pct=b=>{ const a=new Date(b.started_at).getTime(), z=new Date(b.ready_at).getTime(); if(b.status!=='processing') return 100; if(!(z>a)) return 100; return Math.max(0,Math.min(99,Math.floor((Date.now()-a)/(z-a)*100))); };
  const ring=b=>{ const p=pct(b), C=150.8; return '<svg class="ring'+(p>=100?' done':'')+'" viewBox="0 0 56 56" data-ring="'+esc(b.id)+'" role="img" aria-label="'+p+' percent"><circle class="bg" cx="28" cy="28" r="24"/><circle class="fg" cx="28" cy="28" r="24" stroke-dasharray="'+C+'" stroke-dashoffset="'+(C*(1-p/100)).toFixed(1)+'" transform="rotate(-90 28 28)"/><text x="28" y="32">'+p+'%</text></svg>'; };
  function tickRings(){ document.querySelectorAll('[data-ring]').forEach(el=>{ const b=ov&&ov.batches.find(x=>x.id===el.dataset.ring); if(!b) return; const p=pct(b); el.querySelector('.fg').setAttribute('stroke-dashoffset',(150.8*(1-p/100)).toFixed(1)); el.querySelector('text').textContent=p+'%'; }); }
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
    s.textContent+='.ring{width:54px;height:54px;flex:0 0 auto}.ring .bg{fill:none;stroke:var(--line);stroke-width:5}.ring .fg{fill:none;stroke:var(--accent);stroke-width:5;stroke-linecap:round;transition:stroke-dashoffset 1.2s ease}.ring text{font:700 12px var(--f-head,inherit);fill:var(--ink);text-anchor:middle}.ring.done .fg{stroke:var(--good,#2fbf71)}.mfwip{display:flex;gap:12px;align-items:center}.mfwip>div{min-width:0;flex:1}.chip.low{background:rgba(255,90,90,.16);color:var(--bad,#ff6b6b)}.mfbtns{display:flex;gap:8px;flex-wrap:wrap}.mfview{animation:mfin .28s ease}@keyframes mfin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}';
    document.head.appendChild(s);
  }
  const VIEWS=[['overview','Overview'],['formulas','Formulas'],['wip','Work in progress'],['batches','Production'],['expenses','Expenses'],['costing','Costing']];
  function shell(){
    const r=root(); if(!r) return;
    r.innerHTML='<div class="subseg" id="mfSeg" role="group" aria-label="Manufacturing">'+VIEWS.map(([k,n])=>'<button type="button" data-v="'+k+'" aria-pressed="'+(k===view)+'">'+n+'</button>').join('')+'</div><div id="mfView"></div>';
    document.getElementById('mfSeg').onclick=e=>{ const b=e.target.closest('[data-v]'); if(!b) return; view=b.dataset.v; shell(); load(true).then(()=>{ if(document.getElementById('mfView')) paint(); }); };
    if(!r._h){ r._h=1; r.addEventListener('click',e=>{ const h=e.target.closest('[data-mfhelp]'); if(h&&HELP[h.dataset.mfhelp]) SK.help(HELP[h.dataset.mfhelp]); }); }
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
    ({overview:pOverview,formulas:pFormulas,wip:pWip,batches:pBatches,expenses:pExpenses,costing:pCosting})[view](v);
    v.insertAdjacentHTML('afterbegin',helpBar(view));
    v.classList.remove('mfview'); void v.offsetWidth; v.classList.add('mfview');
  }


  /* ---------- short help for each screen (English, Hindi, Hinglish) ---------- */
  const HELP={
    overview:{t:['Overview','ओवरव्यू','Overview'],p:[
      ['The top boxes show batches being made, batches waiting for your confirmation, and how many raw materials you have.','ऊपर के बॉक्स में बन रहे बैच, आपकी पुष्टि का इंतज़ार करते बैच और कच्चे माल की गिनती दिखती है।','Upar ke box mein bante batch, aapki confirmation ka intezaar karte batch aur raw material ki ginti dikhti hai.'],
      ['A red banner appears when a raw material is at or below the minimum level you set. Tap Copy list to share it with your supplier.','जब कोई कच्चा माल आपके तय किए न्यूनतम स्तर पर या उससे कम हो जाए तो लाल बैनर आता है। सप्लायर को भेजने के लिए Copy list दबाएँ।','Jab koi raw material aapke set kiye minimum level par ya usse kam ho jaye to laal banner aata hai. Supplier ko bhejne ke liye Copy list dabao.'],
      ['Raw material stock and Work in progress are now in the Stock tab, below the item list.','कच्चे माल का स्टॉक और चालू काम अब Stock टैब में, आइटम लिस्ट के नीचे हैं।','Raw material stock aur Work in progress ab Stock tab mein, item list ke neeche hain.'],
      ['Buy raw material in the Buy tab, on the same bill as other items. Scan its barcode or type its private code, then enter quantity and cost.','कच्चा माल Buy टैब में, दूसरे आइटम के साथ उसी बिल पर खरीदें। बारकोड स्कैन करें या प्राइवेट कोड लिखें, फिर मात्रा और दाम भरें।','Raw material Buy tab mein, dusre items ke saath usi bill par kharido. Barcode scan karo ya private code likho, phir quantity aur cost bharo.'],
      ['Finished goods stock is the ready quantity of your products. Sell them from the Sale tab.','तैयार माल का स्टॉक आपके प्रोडक्ट की तैयार मात्रा है। इन्हें Sale टैब से बेचें।','Finished goods stock aapke products ki ready quantity hai. Inhe Sale tab se becho.']]},
    formulas:{t:['Formulas','फ़ॉर्मूला','Formulas'],p:[
      ['A formula is the recipe for one set: which raw materials, how much of each, how much it gives and how long it takes.','फ़ॉर्मूला एक सेट की रेसिपी है: कौन सा कच्चा माल, कितना, कितना तैयार माल और कितना समय।','Formula ek set ki recipe hai: kaun sa raw material, kitna, kitna taiyar maal aur kitna time.'],
      ['Tap New formula. Type the product name, barcode, selling price (MRP) and unit. The product is added to Items by itself. If the barcode is already in your Items, that item is used.','New formula दबाएँ। प्रोडक्ट का नाम, बारकोड, बिक्री कीमत (MRP) और यूनिट डालें। प्रोडक्ट अपने-आप Items में जुड़ जाता है। बारकोड पहले से Items में हो तो वही आइटम लिया जाता है।','New formula dabao. Product ka naam, barcode, selling price (MRP) aur unit daalo. Product apne aap Items mein jud jata hai. Barcode pehle se Items mein ho to wahi item liya jata hai.'],
      ['Scan each raw material, give it your own private code and unit, then type the quantity. Names of ingredients are never typed.','हर कच्चे माल को स्कैन करें, अपना प्राइवेट कोड और यूनिट दें, फिर मात्रा लिखें। सामग्री का नाम कभी नहीं लिखा जाता।','Har raw material scan karo, apna private code aur unit do, phir quantity likho. Samagri ka naam kabhi nahi likha jata.'],
      ['Enter the output of one set and the time. Choose if production starts by itself and if the output is added automatically or after you confirm.','एक सेट का तैयार माल और समय डालें। चुनें कि उत्पादन अपने-आप शुरू हो और माल अपने-आप जुड़े या आपकी पुष्टि के बाद।','Ek set ka output aur time daalo. Chuno ki production apne aap shuru ho aur maal apne aap jude ya aapki confirmation ke baad.'],
      ['Changing raw materials, output or time saves a new version. If you press back by mistake your entries are kept. Use Clear the form to start again.','कच्चा माल, तैयार माल या समय बदलने पर नया वर्शन बनता है। ग़लती से back दब जाए तो भरी हुई जानकारी बची रहती है। फिर से शुरू करने के लिए Clear the form दबाएँ।','Raw material, output ya time badalne par naya version banta hai. Galti se back dab jaye to bhari hui jaankari bachi rehti hai. Dobara shuru karne ke liye Clear the form dabao.']]},
    wip:{t:['Work in progress','चालू काम','Work in progress'],p:[
      ['Each running batch has a circle that fills as time passes. The percentage is worked out from the start time and the time you set in the formula.','हर चालू बैच में एक गोला है जो समय के साथ भरता है। प्रतिशत शुरू होने के समय और फ़ॉर्मूला में दिए समय से निकलता है।','Har chalu batch mein ek circle hai jo time ke saath bharta hai. Percentage start time aur formula mein diye time se nikalta hai.'],
      ['Running batches finish on their own, even when the app is closed.','चालू बैच अपने आप पूरे होते हैं, ऐप बंद हो तब भी।','Chalu batch apne aap poore hote hain, app band ho tab bhi.'],
      ['Confirm output: enter the units you made and how many failed the quality check. Only the good units go to stock.','Confirm output: कितने यूनिट बने और कितने क्वालिटी चेक में फेल हुए, यह भरें। सिर्फ़ सही यूनिट स्टॉक में जाते हैं।','Confirm output: kitne unit bane aur kitne quality check mein fail hue, ye bharo. Sirf sahi unit stock mein jaate hain.'],
      ['Cancel puts the raw material back in stock and adds nothing to finished goods.','Cancel से कच्चा माल वापस स्टॉक में जाता है और तैयार माल में कुछ नहीं जुड़ता।','Cancel se raw material wapas stock mein jaata hai aur finished goods mein kuch nahi judta.'],
      ['Raw material check: tap Show details on a formula to see what is enough and what is short.','Raw material check: फ़ॉर्मूला पर Show details दबाएँ, कौन सा माल काफ़ी है और कौन सा कम है दिखेगा।','Raw material check: formula par Show details dabao, kaunsa maal kaafi hai aur kaunsa kam hai dikhega.']]},
    batches:{t:['Production','उत्पादन','Production'],p:[
      ['Start production lists the formulas you start yourself. Choose the number of sets and tap Start.','Start production में वे फ़ॉर्मूला हैं जिन्हें आप खुद शुरू करते हैं। सेट की संख्या चुनकर Start दबाएँ।','Start production mein wo formula hain jinhe aap khud shuru karte ho. Sets ki sankhya chun kar Start dabao.'],
      ['Starting takes the raw material out of stock at once, at your average buying price.','शुरू करते ही कच्चा माल आपके औसत ख़रीद भाव पर स्टॉक से निकल जाता है।','Start karte hi raw material aapke average kharid bhaav par stock se nikal jaata hai.'],
      ['Formulas set to automatic start by themselves when all raw material has been bought.','ऑटोमैटिक वाले फ़ॉर्मूला सारा कच्चा माल खरीदते ही अपने आप शुरू हो जाते हैं।','Automatic wale formula saara raw material kharidte hi apne aap shuru ho jaate hain.'],
      ['Production history lists finished and cancelled batches with the cost per unit and any rejected units.','Production history में पूरे और रद्द बैच, प्रति यूनिट लागत और रिजेक्ट यूनिट दिखते हैं।','Production history mein poore aur cancel batch, per unit cost aur reject unit dikhte hain.'],
      ['Reject units: on a finished batch tap Reject units to take damaged or failed units out of stock, with a reason.','Reject units: पूरे बैच पर Reject units दबाकर ख़राब यूनिट वजह के साथ स्टॉक से हटाएँ।','Reject units: poore batch par Reject units dabakar kharab unit wajah ke saath stock se hatao.']]},
    labels:{t:['QR labels for cartons','कार्टन के QR लेबल','Carton ke QR labels'],p:[
      ['Set the shelf life once: Formulas > Shelf life on the product (for example 24 months). When a batch is completed it gets a batch number like B2612-001, the manufacturing date and the expiry date by itself.','शेल्फ लाइफ एक बार तय करें: Formulas > प्रोडक्ट पर Shelf life (जैसे 24 महीने)। बैच पूरा होते ही उसे B2612-001 जैसा बैच नंबर, बनने की तारीख़ और एक्सपायरी की तारीख़ अपने-आप मिल जाती है।','Shelf life ek baar tay karo: Formulas > product par Shelf life (jaise 24 mahine). Batch poora hote hi use B2612-001 jaisa batch number, banne ki tareekh aur expiry ki tareekh apne aap mil jaati hai.'],
      ['On a completed batch tap QR labels. Type how many units go in one carton. The app works out the cartons: 200 units with 25 in a carton = 8 cartons = 8 stickers. You can change the number.','पूरे हुए बैच पर QR labels दबाएँ। एक कार्टन में कितने यूनिट जाते हैं यह लिखें। ऐप कार्टन गिन लेता है: 200 यूनिट, कार्टन में 25 = 8 कार्टन = 8 स्टिकर। संख्या बदल भी सकते हैं।','Poore hue batch par QR labels dabao. Ek carton mein kitne unit jaate hain ye likho. App carton gin leta hai: 200 unit, carton mein 25 = 8 carton = 8 sticker. Number badal bhi sakte ho.'],
      ['Each sticker has a QR code and, beside it, the product, batch number, manufacturing date, expiry date and the carton number with its units.','हर स्टिकर पर QR कोड है और उसके पास प्रोडक्ट, बैच नंबर, बनने की तारीख़, एक्सपायरी और कार्टन नंबर यूनिट के साथ लिखा है।','Har sticker par QR code hai aur uske paas product, batch number, banne ki tareekh, expiry aur carton number unit ke saath likha hai.'],
      ['Tap Print labels. The phone print screen opens: choose a printer, or Save as PDF and send the PDF to a print shop. 24 labels fit on one A4 page. Cut them and stick one on each carton.','Print labels दबाएँ। फ़ोन की प्रिंट स्क्रीन खुलेगी: प्रिंटर चुनें, या Save as PDF करके PDF प्रिंट की दुकान को भेजें। एक A4 पेज पर 24 लेबल आते हैं। काटकर हर कार्टन पर एक चिपकाएँ।','Print labels dabao. Phone ki print screen khulegi: printer chuno, ya Save as PDF karke PDF print ki dukaan ko bhejo. Ek A4 page par 24 label aate hain. Kaat kar har carton par ek chipkao.'],
      ['Scan batch (Production tab) reads a carton QR with the camera and shows the product, batch, dates and how many days are left to expiry. A QR scan works on Android Chrome. If the QR does not scan, check the print is dark and clear.','Scan batch (Production टैब) कैमरे से कार्टन का QR पढ़ता है और प्रोडक्ट, बैच, तारीख़ें और एक्सपायरी में कितने दिन बचे हैं दिखाता है। QR स्कैन Android Chrome पर चलता है। न पढ़े तो देखें कि प्रिंट गहरा और साफ़ है।','Scan batch (Production tab) camera se carton ka QR padhta hai aur product, batch, tareekhen aur expiry mein kitne din bache hain dikhata hai. QR scan Android Chrome par chalta hai. Na padhe to dekho ki print gehra aur saaf hai.']]},
    expenses:{t:['Expenses','ख़र्चे','Expenses'],p:[
      ['Tap Add expense. Choose the type, date and invoice number, then the amount before GST, the discount and the GST %.','Add expense दबाएँ। प्रकार, तारीख़ और इनवॉइस नंबर चुनें, फिर GST से पहले की रक़म, डिस्काउंट और GST % भरें।','Add expense dabao. Type, date aur invoice number chuno, phir GST se pehle ki rakam, discount aur GST % bharo.'],
      ['The amount counted = price after discount + GST. If you claim the GST back, tick the box and the GST is left out of the cost.','गिनी जाने वाली रक़म = डिस्काउंट के बाद का भाव + GST। GST वापस क्लेम करते हैं तो बॉक्स टिक करें, GST लागत में नहीं जुड़ेगा।','Ginti wali rakam = discount ke baad ka bhaav + GST. GST wapas claim karte ho to box tick karo, GST cost mein nahi judega.'],
      ['"How is it counted" decides where the amount goes: monthly (shared by all units of the month), one batch, every unit, or Record only.','"How is it counted" तय करता है रक़म कहाँ जाएगी: मासिक (महीने के सभी यूनिट में बँटेगी), एक बैच, हर यूनिट, या सिर्फ़ रिकॉर्ड।','"How is it counted" tay karta hai rakam kahan jayegi: monthly (mahine ke saare unit mein bantegi), ek batch, har unit, ya sirf record.'],
      ['Record only keeps the expense with its invoice but does not add it to the cost per unit.','Record only में ख़र्चा इनवॉइस के साथ सेव रहता है पर प्रति यूनिट लागत में नहीं जुड़ता।','Record only mein kharcha invoice ke saath save rehta hai par per unit cost mein nahi judta.'],
      ['The boxes at the top show the month total counted in cost, the total recorded only, and the GST. Use Delete to remove a wrong entry.','ऊपर के बॉक्स में महीने का लागत में गिना गया कुल, सिर्फ़ रिकॉर्ड वाला कुल और GST दिखता है। ग़लत एंट्री हटाने के लिए Delete दबाएँ।','Upar ke box mein mahine ka cost mein ginta gaya total, sirf record wala total aur GST dikhta hai. Galat entry hatane ke liye Delete dabao.']]},
    costing:{t:['Costing','लागत','Costing'],p:[
      ['Pick a month. For each product you see the raw material cost, the other costs and the total cost of one unit.','महीना चुनें। हर प्रोडक्ट के लिए कच्चे माल की लागत, दूसरे ख़र्चे और एक यूनिट की कुल लागत दिखती है।','Mahina chuno. Har product ka raw material cost, dusre kharche aur ek unit ka total cost dikhta hai.'],
      ['Raw material uses the average of your real buying prices, fixed when the batch starts.','कच्चा माल आपके असली ख़रीद भाव के औसत पर लगता है, जो बैच शुरू होते ही तय हो जाता है।','Raw material aapke asli kharid bhaav ke average par lagta hai, jo batch shuru hote hi fix ho jaata hai.'],
      ['A monthly cost (rent, salary, electricity) is divided by all units made in that month, sold or not. Rent ₹20,000 and 100 units made = ₹200 on each unit.','मासिक ख़र्च (किराया, वेतन, बिजली) उस महीने बने सभी यूनिट में बँटता है, बिके हों या नहीं। किराया ₹20,000 और 100 यूनिट बने = हर यूनिट पर ₹200।','Monthly kharcha (kiraya, salary, bijli) us mahine bane saare unit mein bantta hai, bike hon ya nahi. Kiraya ₹20,000 aur 100 unit bane = har unit par ₹200.'],
      ['"Every unit" is for an amount added to each unit, like packing ₹2. "One batch" is for the cost of a single batch.','"Every unit" हर यूनिट पर जुड़ने वाली रक़म के लिए है, जैसे पैकिंग ₹2। "One batch" किसी एक बैच के ख़र्च के लिए है।','"Every unit" har unit par judne wali rakam ke liye hai, jaise packing ₹2. "One batch" ek batch ke kharche ke liye hai.'],
      ['Download PDF or Download Excel gives a report with your business name, the month, cost per unit for every product and the expenses.','Download PDF या Download Excel से आपके बिज़नेस के नाम, महीने, हर प्रोडक्ट की प्रति यूनिट लागत और ख़र्चों की रिपोर्ट मिलती है।','Download PDF ya Download Excel se aapke business ke naam, mahine, har product ke per unit cost aur kharchon ki report milti hai.']]}
  };
  const helpBar=k=>'<div class="helpbar"><button type="button" class="helpchip" data-mfhelp="'+k+'">Help</button></div>';

  /* ---------- overview ---------- */
  function lowBanner(){
    const lo=lowCodes(); if(!lo.length) return '';
    return '<div class="banner low"><span><b>'+lo.length+' raw material(s) are low.</b> '+lo.slice(0,6).map(c=>'<span class="code">'+esc(c.code)+'</span> '+fq(c.on_hand)+' '+esc(c.unit)).join(' · ')+(lo.length>6?' and more':'')+'. Buy more in the Buy tab.</span><button class="btn sm line" data-copylow type="button">Copy list</button></div>';
  }
  function copyLow(){
    const txt='Raw material to order:\n'+lowCodes().map(c=>'- '+c.code+': have '+fq(c.on_hand)+' '+c.unit+', minimum '+fq(c.min_qty)+' '+c.unit).join('\n');
    (navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast('List copied'),()=>toast('Could not copy'));
  }
  function pOverview(v){
    const run=ov.batches.filter(b=>b.status==='processing'), wait=ov.batches.filter(b=>b.status==='awaiting_confirm');
    v.innerHTML='<div class="tiles"><div class="tile"><small>Processing</small><b class="num">'+run.length+'</b></div><div class="tile"><small>Waiting for you</small><b class="num">'+wait.length+'</b></div>'
      +'<div class="tile"><small>Raw materials</small><b class="num">'+ov.codes.length+'</b></div></div>'
      +(wait.length?'<div class="banner"><span>'+wait.length+' batch(es) finished and need the actual output to be confirmed.</span><button class="btn sm" data-go="wip" type="button">Open</button></div>':'')
      +lowBanner()
      +(ov.wastage.length?'<div class="panel"><h2>Wastage records</h2>'+ov.wastage.slice(0,30).map(w=>{ const c=codeOf(w.code_id); return '<div class="bill"><div class="mfrow"><span><b class="code">'+esc(c?c.code:'?')+'</b> '+fq(w.qty)+' '+esc(c?c.unit:'')+(w.reason?' · '+esc(w.reason):'')+'</span><span class="num">'+money(w.cost)+'</span></div><div class="hint">'+esc(ist(w.at))+'</div></div>'; }).join('')+'</div>':'')
      +'<div class="panel"><h2>Finished goods stock</h2>'+(ov.formulas.length?ov.formulas.filter((f,i,a)=>a.findIndex(x=>x.product_id===f.product_id)===i).map(f=>'<div class="bill"><div class="mfrow"><b>'+esc(prodName(f.product_id))+'</b><span class="num">'+fq(prodStock(f.product_id))+'</span></div></div>').join('')+'<div class="hint">Finished goods are sold from the normal Sale screen. They are scanned by the barcode you gave in the formula.</div>':empty('Finished products will show here.'))+'</div>';
    v.onclick=e=>{ const g=e.target.closest('[data-go]'); if(g){ view=g.dataset.go; shell(); } batchActions(e); if(e.target.closest('[data-copylow]')) copyLow(); };
  }
  /* ---------- work in progress ---------- */
  function pWip(v){
    v.innerHTML='';
    const open=ov.batches.filter(b=>b.status==='processing'||b.status==='awaiting_confirm');
    const fs=ov.formulas.filter(f=>f.active);
    v.insertAdjacentHTML('beforeend','<div class="panel"><h2>Being made now</h2>'+(open.length?open.map(batchCard).join(''):empty('Nothing is being made right now.'))+'</div>'
      +'<div class="panel"><h2>Raw material check</h2><div class="hint">Tap a formula to see which raw material is enough and which is short.</div>'+(fs.length?fs.map(f=>{
        const rows=need(f,1), ok=rows.filter(r=>r.short<=0).length, ready=f.potential.n>=1;
        return '<div class="bill" data-fid="'+esc(f.id)+'"><div class="mfrow"><div><b>'+esc(f.title)+'</b><div class="hint">'+fq(f.out_qty)+' per set · '+Math.floor(f.minutes/60)+' h '+(f.minutes%60)+' min</div></div>'
          +'<div style="text-align:right">'+(ready?'<span class="chip ok">'+fq(f.potential.n*f.out_qty)+' units possible</span>':'<span class="chip late">Raw material short</span>')+'</div></div>'
          +'<div class="hint">'+ok+' of '+rows.length+' raw materials are enough for one set</div><button class="btn sm line" data-detail type="button">Show details</button></div>'; }).join(''):empty('No formula yet. Create one in Formulas.'))+'</div>');
    v.onclick=e=>{ batchActions(e); const d=e.target.closest('[data-detail]'); if(d) checkDetail(ov.formulas.find(f=>f.id===d.closest('[data-fid]').dataset.fid)); };
  }
  // what one set of this formula needs against what is in stock
  const need=(f,sets)=>f.inputs.map(i=>{ const c=codeOf(i.c)||{code:'?',unit:'',on_hand:0}, req=i.q*sets, have=+c.on_hand||0; return {code:c.code,unit:c.unit,req,have,short:Math.max(0,Math.round((req-have)*1e6)/1e6)}; });
  function checkDetail(f){
    if(!f) return;
    const draw=()=>{
      const sets=Math.max(1,Math.floor(num(document.getElementById('cdN').value)||1)), rows=need(f,sets), miss=rows.filter(r=>r.short>0);
      document.getElementById('cdList').innerHTML=(miss.length?'<div class="banner"><span>'+miss.length+' raw material(s) are short for '+sets+' set(s).</span></div>':'<div class="banner"><span>All raw material is enough for '+sets+' set(s) = '+fq(sets*f.out_qty)+' units.</span></div>')
        +'<table class="mftbl"><tr><th>Raw material</th><th>Needed</th><th>In stock</th><th>Status</th></tr>'+rows.map(r=>'<tr><td><span class="code">'+esc(r.code)+'</span></td><td>'+fq(r.req)+' '+esc(r.unit)+'</td><td>'+fq(r.have)+' '+esc(r.unit)+'</td><td>'+(r.short>0?'<span class="chip late">Short '+fq(r.short)+' '+esc(r.unit)+'</span>':'<span class="chip ok">Enough</span>')+'</td></tr>').join('')+'</table>';
    };
    openModal('<h3>'+esc(f.title)+'</h3><div class="hint">One set gives '+fq(f.out_qty)+' units and takes '+Math.floor(f.minutes/60)+' h '+(f.minutes%60)+' min. In stock means raw material that is free now. Material already inside a running batch is not counted.</div>'
      +'<label class="f">Sets to make<input id="cdN" type="number" inputmode="numeric" min="1" value="1"></label><div id="cdList"></div><button class="btn line" id="cdClose" type="button">Close</button>');
    document.getElementById('cdN').oninput=draw; document.getElementById('cdClose').onclick=closeModal; draw();
  }
  function batchCard(b){
    const st={processing:['Processing','chip'],awaiting_confirm:['Confirm output','chip late'],completed:['Completed','chip ok'],cancelled:['Cancelled','chip late']}[b.status]||[b.status,'chip'];
    const rj=(+b.qc_reject||0)+(+b.late_reject||0), made=(+b.actual_out||0)+(+b.qc_reject||0);
    const showRing=b.status==='processing'||b.status==='awaiting_confirm';
    return '<div class="bill" data-b="'+esc(b.id)+'"><div class="mfwip">'+(showRing?ring(b):'')+'<div><div class="mfrow"><div><b>'+esc(b.product_name)+'</b> <span class="'+st[1]+'">'+st[0]+'</span></div></div>'
      +'<div class="hint">Batch '+esc(b.batch_no||b.id.slice(0,8))+' · '+fq(b.actual_out!=null&&b.status==='completed'?b.actual_out-(+b.late_reject||0):b.out_qty)+' units · started '+esc(ist(b.started_at))+'</div>'
      +(b.status==='processing'?'<div class="hint" data-left="'+esc(b.ready_at)+'">'+esc(left(b.ready_at))+' (ready '+esc(ist(b.ready_at))+')</div>':'')
      +(b.status==='completed'&&b.exp_date?'<div class="hint">Mfg '+esc(dmy(b.mfg_date))+' · <b>Expiry '+esc(dmy(b.exp_date))+'</b></div>':'')
      +(b.status==='completed'?'<div class="hint">Completed '+esc(ist(b.completed_at))+' · raw material '+money(b.material_cost)+' · '+money(b.actual_out>0?b.material_cost/b.actual_out:0)+' per unit</div>':'')
      +(rj>0?'<div class="hint"><span class="chip low">Rejected '+fq(rj)+' ('+(made>0?Math.round(rj/made*1000)/10:0)+'%)</span>'+(b.reject_note?' '+esc(b.reject_note):'')+'</div>':'')+'</div></div>'
      +'<div class="mfbtns">'+(b.status==='awaiting_confirm'?'<button class="btn sm" data-bact="confirm" type="button">Confirm output</button>':'')
      +(b.status==='completed'&&(+b.actual_out||0)-(+b.late_reject||0)>0?'<button class="btn sm" data-bact="label" type="button">QR labels</button><button class="btn sm line" data-bact="reject" type="button">Reject units</button>':'')
      +((b.status==='processing'||b.status==='awaiting_confirm')?'<button class="btn sm line" data-bact="cancel" type="button">Cancel</button>':'')+'</div></div>';
  }
  function batchActions(e){
    const a=e.target.closest('[data-bact]'); if(!a) return;
    const b=ov.batches.find(x=>x.id===a.closest('[data-b]').dataset.b); if(!b) return;
    if(a.dataset.bact==='label'){ labelForm(b); return; }
    if(a.dataset.bact==='confirm'){
      openModal('<h3>Confirm output</h3><div class="hint">'+esc(b.product_name)+' · expected '+fq(b.out_qty)+' units.</div><label class="f">Units made<input id="mfAct" type="number" inputmode="decimal" min="0" step="any" value="'+b.out_qty+'"></label>'
        +'<label class="f">Failed the quality check<input id="mfRej" type="number" inputmode="decimal" min="0" step="any" value="0"></label><label class="f">Reason (optional)<input id="mfRn" type="text" maxlength="100" placeholder="e.g. cracked, wrong weight"></label>'
        +'<div class="hint" id="mfGood"></div><div class="row"><button class="btn" id="mfOk" type="button">Add to stock</button><button class="btn line" id="mfNo" type="button">Back</button></div>');
      const g=()=>{ const t=num(document.getElementById('mfAct').value), r=num(document.getElementById('mfRej').value); document.getElementById('mfGood').textContent='Good units added to stock: '+fq(Math.max(0,t-r))+(r>0?' · rejected '+fq(r):''); };
      document.getElementById('mfAct').oninput=g; document.getElementById('mfRej').oninput=g; g();
      document.getElementById('mfNo').onclick=closeModal;
      document.getElementById('mfOk').onclick=async function(){ const t=num(document.getElementById('mfAct').value), r=num(document.getElementById('mfRej').value);
        if(r>t){ toast('Rejected units cannot be more than units made'); return; } this.disabled=true;
        try{ await call('confirm',{batch_id:b.id,actual_out:t-r,rejected:r,note:document.getElementById('mfRn').value}); closeModal(); toast('Added to finished stock'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
    } else if(a.dataset.bact==='reject'){
      const can=(+b.actual_out||0)-(+b.late_reject||0);
      openModal('<h3>Reject units</h3><div class="hint">'+esc(b.product_name)+' · up to '+fq(can)+' units. They are taken out of stock.</div><label class="f">Units to reject<input id="rjQ" type="number" inputmode="decimal" min="0" step="any"></label>'
        +'<label class="f">Reason<input id="rjN" type="text" maxlength="100" placeholder="e.g. damaged, failed quality check"></label><div class="row"><button class="btn danger" id="mfOk" type="button">Reject</button><button class="btn line" id="mfNo" type="button">Back</button></div>');
      document.getElementById('mfNo').onclick=closeModal;
      document.getElementById('mfOk').onclick=async function(){ const q=num(document.getElementById('rjQ').value); if(!(q>0)||q>can){ toast('Enter a quantity up to '+fq(can)); return; } this.disabled=true;
        try{ await call('reject',{batch_id:b.id,qty:q,note:document.getElementById('rjN').value}); closeModal(); toast('Units rejected'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
    } else {
      openModal('<h3>Cancel this batch?</h3><div class="hint">The raw material used goes back to stock. Nothing is added to finished goods.</div><div class="row"><button class="btn danger" id="mfOk" type="button">Cancel batch</button><button class="btn line" id="mfNo" type="button">Keep it</button></div>');
      document.getElementById('mfNo').onclick=closeModal;
      document.getElementById('mfOk').onclick=async function(){ this.disabled=true; try{ await call('cancel',{batch_id:b.id}); closeModal(); toast('Batch cancelled'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
    }
  }
  async function refresh(){ await load(true); paint(); const b=document.getElementById('mfStockBox'); if(b&&b.offsetParent!==null) paintStock(b); alertDot(); }
  function alertDot(){ try{ if(SK.mfAlert) SK.mfAlert(lowCodes().length+(ov?ov.batches.filter(b=>b.status==='awaiting_confirm').length:0)); }catch(e){} }

  /* ---------- formulas ---------- */
  function pFormulas(v){
    v.innerHTML='<div class="panel"><div class="mfrow"><h2>Formulas</h2><button class="btn sm" id="mfNew" type="button">New formula</button></div>'
      +'<div class="hint">A formula uses your own private codes, so ingredient names are never typed. Only you can see it. It is stored encrypted.</div>'
      +(ov.formulas.length?ov.formulas.map(f=>'<div class="bill" data-f="'+esc(f.id)+'"><div class="mfrow"><div><b>'+esc(f.title)+'</b> '+(f.active?'':'<span class="chip late">Inactive</span>')
        +'<div class="hint">Makes '+esc(prodName(f.product_id))+' · '+money(prodMrp(f.product_id))+' MRP · '+fq(f.out_qty)+' per set · '+Math.floor(f.minutes/60)+' h '+(f.minutes%60)+' min · version '+f.version+'</div>'
        +'<div class="hint">'+f.inputs.map(i=>{ const c=codeOf(i.c); return '<span class="code">'+esc(c?c.code:'?')+'</span> '+fq(i.q)+' '+esc(c?c.unit:''); }).join(' · ')+'</div>'
        +'<div class="hint">Start: '+(f.start_mode==='auto'?'automatic':'by me')+' · Output: '+(f.complete_mode==='auto'?'added automatically':'I confirm')+' · Shelf life: '+(f.shelf_months?f.shelf_months+' months':'not set')+'</div></div>'
        +'<div class="mfbtns"><button class="btn sm line" data-edit type="button">Edit</button><button class="btn sm line" data-shelf type="button">Shelf life</button></div></div></div>').join(''):empty('No formulas yet.'))+'</div>';
    document.getElementById('mfNew').onclick=()=>{ if(!fd||fd.id){ fd=loadDraft(); if(fd) toast('Your unfinished formula was restored'); } editor(null); };
    v.onclick=e=>{ const sh=e.target.closest('[data-shelf]'); if(sh){ shelfForm(ov.formulas.find(f=>f.id===sh.closest('[data-f]').dataset.f)); return; } const b=e.target.closest('[data-edit]'); if(b){ fd=null; editor(ov.formulas.find(f=>f.id===b.closest('[data-f]').dataset.f)); } };
  }
  const DRAFT='mf_draft';
  const saveDraft=()=>{ try{ if(fd&&!fd.id){ const {src,...d}=fd; localStorage.setItem(DRAFT,JSON.stringify(d)); } }catch(e){} };
  const clearDraft=()=>{ try{ localStorage.removeItem(DRAFT); }catch(e){} };
  const loadDraft=()=>{ try{ const d=JSON.parse(localStorage.getItem(DRAFT)||'null'); if(d&&Array.isArray(d.inputs)&&(d.pname||d.inputs.length||d.barcode)) return {...d,src:null,id:null}; }catch(e){} return null; };
  function editor(f){
    if(!fd||f!==undefined&&f!==fd.src){
      const t=f||{}, pr=(f&&ov.products.find(x=>x.id===f.product_id))||{};
      fd={link:null,src:f,id:t.id||null,pname:pr.name||t.title||'',barcode:pr.barcode||'',mrp:pr.mrp!=null?pr.mrp:'',punit:pr.unit||'pcs',out:t.out_qty||'',hr:t.minutes!=null?Math.floor(t.minutes/60):4,mn:t.minutes!=null?t.minutes%60:0,start:t.start_mode||'auto',comp:t.complete_mode||'auto',active:t.active!==false,
        inputs:(t.inputs||[]).map(i=>{ const c=codeOf(i.c); return {code_id:i.c,qty:i.q,unit:c?c.unit:'kg'}; })};
    }
    saveDraft();
    const units=(SK.units&&SK.units())||['pcs','kg','g','l','ml'];
    openModal('<h3>'+(fd.id?'Edit formula':'New formula')+'</h3>'
      +'<div class="hint"><b>1. What you make</b> (it is added to your Items, so you can sell and scan it)</div>'
      +(fd.link?'<div class="banner"><span>This barcode is already an item in your Items. It is used as it is. You can change the selling price only.</span><button class="btn sm line" id="fdUnlink" type="button">Use another item</button></div>':'')
      +'<label class="f">Product name<input id="fdName" type="text" maxlength="80" autocomplete="off" value="'+esc(fd.pname)+'" placeholder="e.g. Atta Noodles 200g"'+(fd.link?' readonly':'')+'></label><div id="fdSug"></div>'
      +'<div class="row"><label class="f">Barcode (optional)<input id="fdBc" type="text" inputmode="numeric" autocomplete="off" value="'+esc(fd.barcode)+'"'+(fd.link?' readonly':'')+'></label><button class="btn line" id="fdBcScan" type="button"'+(fd.link?' disabled':'')+'>Scan</button></div>'
      +'<div class="hint" id="fdBcNote"></div>'
      +'<div class="row"><label class="f">MRP / selling price (₹)<input id="fdMrp" type="number" inputmode="decimal" min="0" step="any" value="'+esc(fd.mrp)+'"></label>'
      +'<label class="f">Unit<select id="fdPU"'+(fd.link?' disabled':'')+'>'+units.map(u=>'<option'+(u===fd.punit?' selected':'')+'>'+esc(u)+'</option>').join('')+'</select></label></div>'
      +'<div class="hint"><b>2. Raw materials for one set</b></div><div id="fdIn"></div>'
      +'<div class="row"><button class="btn line" id="fdScan" type="button">Scan raw material</button><button class="btn line" id="fdNewRaw" type="button">New raw material</button></div><div class="row"><select id="fdPick"><option value="">Pick a saved one</option>'+ov.codes.filter(c=>!fd.inputs.some(i=>i.code_id===c.id)).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.code)+' ('+esc(c.unit)+')</option>').join('')+'</select></div>'
      +'<div class="hint"><b>3. What one set gives, and how long it takes</b></div>'
      +'<div class="row"><label class="f">Output (units)<input id="fdOut" type="number" inputmode="decimal" min="0" step="any" value="'+esc(fd.out)+'"></label>'
      +'<label class="f">Hours<input id="fdHr" type="number" inputmode="numeric" min="0" value="'+esc(fd.hr)+'"></label><label class="f">Minutes<input id="fdMn" type="number" inputmode="numeric" min="0" max="59" value="'+esc(fd.mn)+'"></label></div>'
      +'<label class="f">When all raw material is bought<select id="fdStart"><option value="auto"'+(fd.start==='auto'?' selected':'')+'>Start production automatically</option><option value="manual"'+(fd.start==='manual'?' selected':'')+'>I will start it myself</option></select></label>'
      +'<label class="f">When the time is over<select id="fdComp"><option value="auto"'+(fd.comp==='auto'?' selected':'')+'>Add the full output to stock automatically</option><option value="confirm"'+(fd.comp==='confirm'?' selected':'')+'>Ask me to confirm the actual output</option></select></label>'
      +(fd.id?'<label class="f"><span><input id="fdAct" type="checkbox"'+(fd.active?' checked':'')+'> Formula is active</span></label><div class="hint">Changing raw materials, output or time saves a new version. Old batches keep the version they used.</div>':'')
      +'<div class="row"><button class="btn" id="fdSave" type="button">Save formula</button><button class="btn line" id="fdBack" type="button">Close</button></div>'
      +(fd.id?'':'<div class="hint">Your entries are kept if you close this by mistake.</div><button class="linkbtn" id="fdClear" type="button">Clear the form and start again</button>'));
    drawInputs();
    const sync=()=>{ fd.pname=document.getElementById('fdName').value; fd.barcode=document.getElementById('fdBc').value; fd.mrp=document.getElementById('fdMrp').value; fd.punit=document.getElementById('fdPU').value;
      fd.out=document.getElementById('fdOut').value; fd.hr=document.getElementById('fdHr').value; fd.mn=document.getElementById('fdMn').value;
      fd.start=document.getElementById('fdStart').value; fd.comp=document.getElementById('fdComp').value; const a=document.getElementById('fdAct'); if(a) fd.active=a.checked; saveDraft(); };
    ['fdName','fdBc','fdMrp','fdPU','fdOut','fdHr','fdMn','fdStart','fdComp'].forEach(id=>{ const el=document.getElementById(id); el.addEventListener('input',sync); el.addEventListener('change',sync); });
    document.getElementById('fdPick').onchange=function(){ sync(); if(this.value){ const c=codeOf(this.value); fd.inputs.push({code_id:c.id,qty:'',unit:c.unit}); editor(); } };
    document.getElementById('fdScan').onclick=()=>{ sync(); openScanner('mfform'); };
    document.getElementById('fdNewRaw').onclick=()=>{ sync(); registerForm('',r=>{ if(fd&&!fd.inputs.some(i=>i.code_id===r.code_id)) fd.inputs.push({code_id:r.code_id,qty:'',unit:r.unit}); editor(); }); };
    document.getElementById('fdBcScan').onclick=()=>{ sync(); openScanner('mfout'); };
    document.getElementById('fdBack').onclick=()=>{ closeModal(); };
    const clr=document.getElementById('fdClear'); if(clr) clr.onclick=()=>{ fd=null; clearDraft(); closeModal(); toast('Form cleared'); };
    const un=document.getElementById('fdUnlink'); if(un) un.onclick=()=>{ fd.link=null; fd.pname=''; fd.barcode=''; fd.mrp=''; editor(); };
    document.getElementById('fdBc').addEventListener('change',()=>{ sync(); if(!fd.link) checkBarcode(fd.barcode); });
    document.getElementById('fdBc').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); e.target.blur(); } });
    if(!fd.link&&!fd.id) nameSuggest();
    document.getElementById('fdSave').onclick=async function(){
      sync();
      if(!fd.pname.trim()){ toast('Enter the product name'); return; }
      if(fd.mrp===''||num(fd.mrp)<0){ toast('Enter the MRP'); return; }
      if(!fd.inputs.length||fd.inputs.some(i=>!(num(i.qty)>0))){ toast('Add the raw materials and their quantities'); return; }
      if(!(num(fd.out)>0)){ toast('Enter the output quantity'); return; }
      const minutes=Math.round(num(fd.hr)*60+num(fd.mn));
      this.disabled=true;
      try{
        const r=await call('formula_save',{id:fd.id,product:{name:fd.pname.trim(),barcode:fd.barcode.trim(),mrp:num(fd.mrp),unit:fd.punit,id:!fd.id&&fd.link?fd.link.id:undefined},inputs:fd.inputs.map(i=>({code_id:i.code_id,qty:num(i.qty),unit:i.unit})),out_qty:num(fd.out),minutes,start_mode:fd.start,complete_mode:fd.comp,active:fd.active});
        fd=null; clearDraft(); closeModal(); toast('Formula saved'+(r.started&&r.started.length?' · production started':'')); await refresh();
      }catch(x){ toast(msg(x)); this.disabled=false; }
    };
  }
  const bkey=c=>String(c||'').replace(/\D/g,'').replace(/^0+/,'');
  function itemByBarcode(code){ const k=bkey(code); if(!k) return null; const m=SK.stock(); if(!m) return null; for(const r of m.values()) if(r.p&&r.p.barcode&&bkey(r.p.barcode)===k) return r.p; return null; }
  // A barcode typed or scanned in the formula: use the item that already has it, otherwise look the name up.
  async function checkBarcode(code){
    code=String(code||'').trim(); if(!code||!fd) return;
    const it=itemByBarcode(code);
    if(it){
      if(fd.id&&it.id!==(ov.formulas.find(f=>f.id===fd.id)||{}).product_id){ toast('This barcode already belongs to "'+it.name+'". Use a different barcode.'); fd.barcode=''; editor(); return; }
      if(!fd.id){ fd.link=it; fd.pname=it.name; fd.barcode=it.barcode||code; fd.mrp=it.mrp!=null?it.mrp:''; fd.punit=it.unit||'pcs'; toast('Found in your Items: '+it.name); editor(); }
      return;
    }
    const n=document.getElementById('fdBcNote'); if(n) n.textContent='Looking for the name...';
    let c=null; try{ c=await SK.nameOf(code); }catch(e){}
    if(!fd) return;
    if(c&&c.name){ if(!fd.pname.trim()) fd.pname=c.name; if(c.unit&&UNIT_OK(c.unit)) fd.punit=c.unit; toast('Name found: '+c.name+'. Check it and enter the MRP.'); editor(); }
    else { const n2=document.getElementById('fdBcNote'); if(n2) n2.textContent='New barcode. Enter the name and MRP.'; }
  }
  const UNIT_OK=u=>((SK.units&&SK.units())||[]).includes(u);
  // while typing a name, offer items that already exist
  function nameSuggest(){
    const inp=document.getElementById('fdName'), box=document.getElementById('fdSug'); if(!inp||!box) return;
    inp.addEventListener('input',()=>{
      const q=inp.value.trim().toLowerCase(); box.innerHTML=''; if(q.length<2) return;
      const m=SK.stock(); if(!m) return; const out=[];
      for(const r of m.values()){ if(r.p&&String(r.p.name||'').toLowerCase().includes(q)){ out.push(r.p); if(out.length>=5) break; } }
      if(!out.length) return;
      box.innerHTML='<div class="hint">Already in your Items. Tap to use:</div>'+out.map(p=>'<button type="button" class="btn sm line" data-pick="'+esc(p.id)+'" style="margin:2px 4px 2px 0">'+esc(p.name)+'</button>').join('');
      box.onclick=e=>{ const b=e.target.closest('[data-pick]'); if(!b) return; const r=SK.stock().get(b.dataset.pick); if(!r) return;
        const p=r.p; fd.link=p; fd.pname=p.name; fd.barcode=p.barcode||''; fd.mrp=p.mrp!=null?p.mrp:''; fd.punit=p.unit||'pcs'; editor(); };
    });
  }
  function drawInputs(){
    const el=document.getElementById('fdIn'); if(!el) return;
    el.innerHTML=fd.inputs.length?fd.inputs.map((i,k)=>{ const c=codeOf(i.code_id);
      return '<div class="mfin" data-k="'+k+'"><div><small class="hint">Raw material</small><div class="code"><b>'+esc(c?c.code:'?')+'</b></div></div>'
        +'<label class="f"><small>Quantity</small><input data-q type="number" inputmode="decimal" min="0" step="any" value="'+esc(i.qty)+'"></label>'
        +'<label class="f"><small>Unit</small><select data-u>'+(FAM[c?c.unit:'kg']||['kg']).map(u=>'<option'+(u===i.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label>'
        +'<button class="btn sm line" data-x type="button" aria-label="Remove">&times;</button></div>'; }).join(''):'<div class="hint">No raw material yet. Scan its barcode or pick a saved one.</div>';
    el.oninput=e=>{ const row=e.target.closest('[data-k]'); if(!row) return; const i=fd.inputs[+row.dataset.k]; if(e.target.matches('[data-q]')) i.qty=e.target.value; if(e.target.matches('[data-u]')) i.unit=e.target.value; saveDraft(); };
    el.onclick=e=>{ const x=e.target.closest('[data-x]'); if(!x) return; fd.inputs.splice(+x.closest('[data-k]').dataset.k,1); editor(); };
  }

  /* ---------- barcode registration (used by formulas and purchases) ---------- */
  async function resolveBarcode(code,onDone){
    let r; try{ r=await call('lookup',{barcode:code}); }catch(e){ toast(msg(e)); return; }
    if(r.status==='mapped') return onDone({code_id:r.code_id,code:r.code,unit:r.unit});
    registerForm(code,onDone);
  }
  function registerForm(code,onDone,conflict,pre,fromBuy){
    const tail=String(code||'').slice(-4);
    openModal('<h3>New raw material</h3><div class="hint">'+(code?'Barcode ending '+esc(tail)+' is new. Give this raw material a private code of your own. The barcode itself is not saved on the server.':'This raw material has no barcode. Give it a name or a private code of your own. You can pick it by typing this code in the Buy tab.')+'</div>'
      +(conflict?'<div class="banner"><span>This barcode is already linked to another code. Saving will move it to the code below.</span></div>':'')
      +'<label class="f">Private code<input id="rgCode" type="text" maxlength="40" autocomplete="off" autocapitalize="off" placeholder="e.g. M+$+$!" value="'+esc(pre||'')+'"></label>'
      +'<label class="f">Stock is counted in<select id="rgUnit"><option>kg</option><option>g</option><option>l</option><option>ml</option><option value="pcs">pieces</option></select></label>'
      +(code?'<div class="hint">If you already use this code for another barcode, type the same code and unit. Both barcodes then share one stock.</div>':'')
      +'<div class="row"><button class="btn" id="rgSave" type="button">Save</button><button class="btn line" id="rgNo" type="button">Cancel</button></div>');
    document.getElementById('rgNo').onclick=()=>{ closeModal(); if(!fromBuy&&fd) editor(); };
    document.getElementById('rgSave').onclick=async function(){
      const c=document.getElementById('rgCode').value.trim(), u=document.getElementById('rgUnit').value;
      if(!c){ toast('Enter a code'); return; }
      this.disabled=true;
      try{ const r=await call('register',{barcode:code||'',code:c,unit:u,force:!!conflict}); await load(true); onDone({code_id:r.code_id,code:c,unit:u}); }
      catch(x){ this.disabled=false; if(x.message==='mapping_conflict'){ registerForm(code,onDone,true,c,fromBuy); toast(msg(x)); } else toast(msg(x)); }
    };
  }
  // barcode came from the camera
  function onScan(ctx,code){
    code=String(code||'').trim(); if(!code) return;
    if(ctx==='mfbatch'){ batchInfo(code); return; }
    if(ctx==='mfout'){ if(fd){ fd.barcode=code; editor(); checkBarcode(code); } else editor(); return; }
    if(ctx==='mfform') resolveBarcode(code,r=>{ if(fd&&!fd.inputs.some(i=>i.code_id===r.code_id)) fd.inputs.push({code_id:r.code_id,qty:'',unit:r.unit}); editor(); });
  }
  function afterScanClosed(ctx){ if((ctx==='mfform'||ctx==='mfout')&&fd) editor(); }

  function minForm(c){
    openModal('<h3>Minimum level</h3><div class="hint"><b class="code">'+esc(c.code)+'</b> · available '+fq(c.on_hand)+' '+esc(c.unit)+'. You get a low alert when stock is at or below this. Enter 0 to switch it off.</div>'
      +'<label class="f">Minimum ('+esc(c.unit)+')<input id="mnQ" type="number" inputmode="decimal" min="0" step="any" value="'+(+c.min_qty||'')+'"></label><div class="row"><button class="btn" id="mnOk" type="button">Save</button><button class="btn line" id="mnNo" type="button">Back</button></div>');
    document.getElementById('mnNo').onclick=closeModal;
    document.getElementById('mnOk').onclick=async function(){ this.disabled=true; try{ await call('set_min',{code_id:c.id,min:num(document.getElementById('mnQ').value)}); closeModal(); toast('Saved'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
  }
  /* ---------- raw material rate history: cost per unit at every purchase, one line per supplier ---------- */
  function rateHistory(code){
    const rows=(SK.rates?SK.rates(code.id,code.unit):[]);
    if(!rows.length){ openModal('<h3>'+esc(code.code)+'</h3><div class="hint">No purchase of this raw material yet. The graph appears after you buy it in the Buy tab.</div><button class="btn line" id="rhNo" type="button">Close</button>'); document.getElementById('rhNo').onclick=closeModal; return; }
    const sups=[...new Set(rows.map(r=>r.sup))].slice(0,5), COL=['#8b7bff','#34d399','#fbbf24','#f87171','#38bdf8'];
    const rates=rows.map(r=>r.rate), lo=Math.min(...rates), hi=Math.max(...rates), first=rows[0].rate, last=rows[rows.length-1].rate, ch=first>0?Math.round((last-first)/first*1000)/10:0;
    const W=320,H=170,L=44,R=12,Tp=12,B=26, span=Math.max(1,rows.length-1), yMin=lo===hi?lo*0.9:lo-(hi-lo)*0.1, yMax=lo===hi?hi*1.1:hi+(hi-lo)*0.1;
    const X=i=>rows.length===1?L+(W-L-R)/2:L+(W-L-R)*i/span, Y=v=>Tp+(H-Tp-B)*(1-(v-yMin)/((yMax-yMin)||1));
    let svg='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Rate history of '+esc(code.code)+'" style="display:block">';
    for(const v of [yMax,(yMax+yMin)/2,yMin]) svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="currentColor" stroke-opacity=".12"/><text x="'+(L-6)+'" y="'+(Y(v)+4)+'" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".7">'+Math.round(v*100)/100+'</text>';
    sups.forEach((sp,k)=>{ const pts=rows.map((r,i)=>[X(i),Y(r.rate),r.sup]).filter(p=>p[2]===sp);
      if(pts.length>1) svg+='<polyline fill="none" stroke="'+COL[k]+'" stroke-width="2" points="'+pts.map(p=>p[0]+','+p[1]).join(' ')+'"/>';
      pts.forEach(p=>{ svg+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3.5" fill="'+COL[k]+'"/>'; }); });
    const d0=rows[0].date, d1=rows[rows.length-1].date;
    svg+='<text x="'+L+'" y="'+(H-8)+'" font-size="10" fill="currentColor" fill-opacity=".7">'+esc(d0)+'</text><text x="'+(W-R)+'" y="'+(H-8)+'" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".7">'+(rows.length>1?esc(d1):'')+'</text></svg>';
    const legend=sups.map((sp,k)=>'<span class="chip" style="border-color:'+COL[k]+'"><span style="color:'+COL[k]+'">●</span> '+esc(sp)+'</span>').join(' ');
    openModal('<h3>'+esc(code.code)+' · Rate per '+esc(code.unit)+'</h3>'
      +'<div class="tiles"><div class="tile"><small>Latest</small><b class="num">'+money(last)+'</b></div><div class="tile"><small>Lowest</small><b class="num">'+money(lo)+'</b></div><div class="tile"><small>Highest</small><b class="num">'+money(hi)+'</b></div></div>'
      +(rows.length>1?'<div class="hint">'+(ch>0?'Up ':ch<0?'Down ':'No change ')+(ch!==0?Math.abs(ch)+'% ':'')+'since the first purchase ('+esc(d0)+')</div>':'<div class="hint">Only one purchase so far. The line appears after the next purchase.</div>')
      +svg+'<div class="chips">'+legend+'</div>'
      +'<div>'+rows.slice(-8).reverse().map(r=>'<div class="bill"><div class="mfrow"><div>'+esc(r.date)+' · '+esc(r.sup)+'</div><b class="num">'+money(r.rate)+'</b></div></div>').join('')+'</div>'
      +'<button class="btn line" id="rhNo" type="button">Close</button>');
    document.getElementById('rhNo').onclick=closeModal;
  }
  function rawCards(){
    if(!ov.codes.length) return empty('No raw material yet. Buy it in the Buy tab, or create it in a formula.');
    return ov.codes.map(c=>{ const res=ov.reserved[c.id]||0, low=+c.min_qty>0&&+c.on_hand<=+c.min_qty, out=+c.on_hand<=0;
      return '<div class="prow" data-c="'+esc(c.id)+'"><div><div class="pname">'+esc(c.code)+(low?' <span class="chip low">Low</span>':(out?' <span class="chip late">Out of stock</span>':''))+'</div>'
        +'<div class="pmeta">In production '+fq(res)+' '+esc(c.unit)+(+c.min_qty>0?' · Minimum '+fq(c.min_qty)+' '+esc(c.unit):'')+' · Avg cost '+money(c.avg_cost)+' per '+esc(c.unit)+'</div></div>'
        +'<div><div class="pqty num '+(out?'out':(low?'low':''))+'">'+fq(c.on_hand)+' <small>'+esc(c.unit)+'</small></div><div class="pval num">'+money((+c.on_hand||0)*(+c.avg_cost||0))+'</div></div>'
        +'<div class="pbtns"><button class="btn sm ghost" data-min type="button">Minimum</button><button class="btn sm line" data-waste type="button">Wastage</button><button class="btn sm line" data-hist type="button">Rate history</button></div></div>'; }).join('');
  }
  // shown at the bottom of the normal Stock tab for manufacturers
  async function paintStock(box,force,pane){ pane=pane||box._pane||'raw'; box._pane=pane;
    if(!box) return;
    if(!ov||force){ await load(true); }
    if(!ov){ box.innerHTML=''; return; }
    const open=ov.batches.filter(b=>b.status==='processing'||b.status==='awaiting_confirm');
    box.innerHTML=(pane==='wip'?'<div class="panel"><h2>Work in progress ('+open.length+')</h2>'+(open.length?open.map(batchCard).join(''):empty('Nothing is being made right now.'))+'</div>'
      :'<div class="panel"><h2>Raw material ('+ov.codes.length+')</h2>'+lowBanner()+rawCards()+'</div>');
    if(!box._mf){ box._mf=1; box.addEventListener('click',e=>{ batchActions(e); if(e.target.closest('[data-copylow]')) copyLow();
      const c=e.target.closest('[data-c]'); if(!c) return; const code=codeOf(c.dataset.c); if(!code) return; if(e.target.closest('[data-waste]')) wasteForm(code); if(e.target.closest('[data-min]')) minForm(code); if(e.target.closest('[data-hist]')) rateHistory(code); }); }
    startTick();
  }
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
  // used by the normal Buy bill: records one raw material line (safe to repeat with the same idem)
  async function buyRaw(o){ const d=await call('buy',o); load(true); return d; }
  function showStarted(list){
    openModal('<h3>Production started</h3>'+list.map(s=>'<div class="bill"><b>'+esc(s.formula)+'</b><div>'+fq(s.out_qty)+' units · ready '+esc(ist(s.ready_at))+'</div></div>').join('')+'<button class="btn" id="stOk" type="button">OK</button>');
    document.getElementById('stOk').onclick=closeModal;
  }

  /* ---------- production ---------- */
  /* ---------- shelf life, carton QR labels, batch scan ---------- */
  function shelfForm(f){
    openModal('<h3>Shelf life</h3><div class="hint">'+esc(f.title)+'. Expiry date = manufacturing date + shelf life. It is printed on the carton label. Leave it empty if the product does not expire.</div>'
      +'<label class="f">Shelf life in months<input id="shM" type="number" inputmode="numeric" min="1" max="240" step="1" value="'+(f.shelf_months||'')+'" placeholder="e.g. 24"></label>'
      +'<div class="row"><button class="btn" id="mfOk" type="button">Save</button><button class="btn line" id="mfNo" type="button">Back</button></div>');
    document.getElementById('mfNo').onclick=closeModal;
    document.getElementById('mfOk').onclick=async function(){ const raw=document.getElementById('shM').value.trim(), m=raw===''?null:Math.round(num(raw));
      if(m!==null&&(m<1||m>240)){ toast('Enter months from 1 to 240'); return; } this.disabled=true;
      try{ await call('set_shelf',{formula_id:f.id,months:m}); closeModal(); toast('Shelf life saved'); await refresh(); }catch(x){ toast(msg(x)); this.disabled=false; } };
  }
  const qrText=b=>'SKB:'+b.batch_no;
  const cartonKey=b=>'mf_carton_'+b.product_id;
  function labelForm(b){
    const good=Math.max(0,(+b.actual_out||0)-(+b.late_reject||0));
    let per=''; try{ per=localStorage.getItem(cartonKey(b))||''; }catch(e){}
    openModal('<h3>QR labels for cartons</h3><div class="hint">Getting the batch number and dates...</div>');
    call('label',{batch_id:b.id}).then(r=>{
      b.batch_no=r.batch_no; b.mfg_date=r.mfg_date; b.exp_date=r.exp_date;
      const f=ov.formulas.find(x=>x.id===b.formula_id);
      openModal('<h3>QR labels for cartons</h3><div class="hint"><b>'+esc(b.product_name)+'</b> · Batch '+esc(b.batch_no)+' · '+fq(good)+' units</div>'
        +'<div class="hint">Mfg '+esc(dmy(b.mfg_date))+' · '+(b.exp_date?'<b>Expiry '+esc(dmy(b.exp_date))+'</b>':'<span class="chip late">No expiry: shelf life is not set</span>')+'</div>'
        +(b.exp_date||!f?'':'<div class="row"><button class="btn sm line" id="lbShelf" type="button">Set shelf life</button></div>')
        +'<label class="f">Units in one carton<input id="lbPer" type="number" inputmode="numeric" min="1" step="1" value="'+esc(per)+'" placeholder="e.g. 25"></label>'
        +'<div class="hint" id="lbCalc"></div>'
        +'<label class="f">Stickers to print<input id="lbN" type="number" inputmode="numeric" min="1" max="500" step="1"></label>'
        +'<div class="hint">One sticker for each carton. Print on a sticker sheet or plain paper (24 labels on one A4 page), cut and stick one on each carton.</div>'
        +'<div class="row"><button class="btn" id="lbGo" type="button">Print labels</button><button class="btn line" id="lbNo" type="button">Back</button></div>');
      const calc=()=>{ const p=Math.floor(num(document.getElementById('lbPer').value)); const el=document.getElementById('lbCalc'), nI=document.getElementById('lbN');
        if(p>=1&&good>0){ const c=Math.ceil(good/p), last=good-(c-1)*p; el.textContent=fq(good)+' units ÷ '+p+' per carton = '+c+' carton(s)'+(last!==p?' (the last one has '+fq(last)+' units)':''); nI.value=Math.min(500,c); } else { el.textContent='Type how many units go in one carton and the number of stickers is worked out for you.'; } };
      document.getElementById('lbPer').oninput=calc; calc();
      document.getElementById('lbNo').onclick=closeModal;
      const lbs=document.getElementById('lbShelf'); if(lbs) lbs.onclick=()=>shelfForm(f);
      document.getElementById('lbGo').onclick=()=>{
        const p=Math.floor(num(document.getElementById('lbPer').value)), n=Math.floor(num(document.getElementById('lbN').value));
        if(!(n>=1&&n<=500)){ toast('Enter stickers from 1 to 500'); return; }
        try{ localStorage.setItem(cartonKey(b),p>=1?String(p):''); }catch(e){}
        printLabels(b,n,p>=1?p:0,good);
      };
    }).catch(x=>{ openModal('<h3>QR labels for cartons</h3><div class="hint">'+esc(msg(x))+'</div><div class="row"><button class="btn line" id="lbNo" type="button">Back</button></div>'); document.getElementById('lbNo').onclick=closeModal; });
  }
  function printLabels(b,n,per,good){
    let svg; try{ svg=QR.svg(qrText(b),'#000'); }catch(e){ toast('Could not make the QR code'); return; }
    const cartons=per?Math.ceil(good/per):0;
    let h='';
    for(let i=1;i<=n;i++){
      const q=per?(i<cartons?per:(i===cartons?good-(cartons-1)*per:per)):0;
      h+='<div class="mfl"><div class="mflq">'+svg+'</div><div class="mflt"><b class="mfln">'+esc(b.product_name)+'</b>'
        +'<div>Batch: <b>'+esc(b.batch_no)+'</b></div><div>Mfg: '+esc(dmy(b.mfg_date))+'</div>'+(b.exp_date?'<div>Exp: <b>'+esc(dmy(b.exp_date))+'</b></div>':'')
        +(per?'<div>Carton '+i+(i<=cartons?' of '+cartons:'')+' · '+fq(i<=cartons?q:per)+' units</div>':'')+'</div></div>';
    }
    const old=document.getElementById('mfPrint'); if(old) old.remove();
    const box=document.createElement('div'); box.id='mfPrint';
    box.innerHTML='<style>#mfPrint{display:none}@media print{@page{size:A4;margin:8mm}body>*:not(#mfPrint){display:none!important}#mfPrint{display:grid!important;grid-template-columns:repeat(3,63mm);grid-auto-rows:34mm;gap:0 2mm;justify-content:center;color:#000;background:#fff;font-family:Arial,sans-serif}'
      +'.mfl{box-sizing:border-box;display:flex;align-items:center;gap:2mm;padding:1.5mm;border:.2mm dashed #999;overflow:hidden;break-inside:avoid}.mflq{width:27mm;height:27mm;flex:none}.mflq svg{width:100%;height:100%}'
      +'.mflt{font-size:8pt;line-height:1.25;min-width:0}.mfln{display:block;font-size:9.5pt;margin-bottom:.8mm;overflow-wrap:anywhere}}</style>'+h;
    document.body.appendChild(box);
    const done=()=>{ window.removeEventListener('afterprint',done); setTimeout(()=>{ const x=document.getElementById('mfPrint'); if(x) x.remove(); },300); };
    window.addEventListener('afterprint',done);
    setTimeout(()=>{ try{ window.print(); }catch(e){ toast('Printing is not available in this browser'); } },150);
  }
  function batchInfo(code){
    const m=/^SKB:(B\d{4}-\d{3,})$/.exec(String(code).trim());
    if(!m){ toast('This is not a Stock Khata batch QR'); return; }
    const go=()=>{ const b=ov&&ov.batches.find(x=>x.batch_no===m[1]);
      if(!b){ toast('This batch is not in your account'); return; }
      const good=Math.max(0,(+b.actual_out||0)-(+b.late_reject||0)), rj=(+b.qc_reject||0)+(+b.late_reject||0);
      const dl=b.exp_date?Math.ceil((new Date(b.exp_date+'T00:00:00')-new Date(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})+'T00:00:00'))/86400000):null;
      openModal('<h3>Batch '+esc(b.batch_no)+'</h3><div class="hint"><b>'+esc(b.product_name)+'</b></div>'
        +'<div class="hint">Made '+esc(dmy(b.mfg_date))+(b.exp_date?' · <b>Expiry '+esc(dmy(b.exp_date))+'</b>':'')+'</div>'
        +(dl!==null?'<div class="hint">'+(dl<0?'<span class="chip late">Expired '+(-dl)+' day(s) ago</span>':dl<=30?'<span class="chip low">Expires in '+dl+' day(s)</span>':'<span class="chip ok">'+dl+' days left</span>')+'</div>':'')
        +'<div class="hint">Good units made: '+fq(good)+(rj>0?' · rejected '+fq(rj):'')+'</div>'
        +'<div class="row"><button class="btn" id="biLbl" type="button">Print labels again</button><button class="btn line" id="biNo" type="button">Close</button></div>');
      document.getElementById('biNo').onclick=closeModal; document.getElementById('biLbl').onclick=()=>labelForm(b); };
    if(ov) go(); else load(true).then(go);
  }

  function pBatches(v){
    const manual=ov.formulas.filter(f=>f.active&&f.start_mode==='manual');
    const past=ov.batches.filter(b=>b.status==='completed'||b.status==='cancelled');
    v.innerHTML=(manual.length?'<div class="panel"><h2>Start production</h2>'+manual.map(f=>'<div class="bill" data-fid="'+esc(f.id)+'"><div class="mfrow"><div><b>'+esc(f.title)+'</b><div class="hint">'+(f.potential.n>=1?'Raw material for '+f.potential.n+' set(s) = '+fq(f.potential.n*f.out_qty)+' units':'Raw material is not complete')+'</div></div>'
      +'<button class="btn sm" data-start type="button"'+(f.potential.n>=1?'':' disabled')+'>Start</button></div></div>').join('')+'</div>':'')
      +'<div class="panel"><div class="mfrow"><h2>Production history</h2><div class="mfbtns"><button class="btn sm line" id="mfScanB" type="button">Scan batch</button><button type="button" class="helpchip" data-mfhelp="labels">QR labels help</button></div></div>'+(past.length?past.slice(0,60).map(batchCard).join(''):empty('Nothing yet.'))+'</div>';
    const sb=document.getElementById('mfScanB'); if(sb) sb.onclick=()=>openScanner('mfbatch');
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
    const good=b=>+(b.actual_out!=null?b.actual_out:b.out_qty)-(+b.late_reject||0);
    const units=done.reduce((s,b)=>s+good(b),0);
    const monthly=o.expenses.filter(e=>e.scope==='monthly'&&String(e.month).slice(0,7)===ym), perUnit=o.expenses.filter(e=>e.scope==='per_unit'&&String(e.month).slice(0,7)===ym);
    const waste=o.wastage.filter(w=>istMonth(w.at)===ym).reduce((s,w)=>s+(+w.cost||0),0);
    const prods=new Map();
    for(const b of done){
      const u=good(b); let p=prods.get(b.product_id);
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

  /* ---------- costing report: PDF and Excel ---------- */
  const MONTHN=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const monthLabel=ym=>{ const [y,mm]=ym.split('-').map(Number); return MONTHN[mm-1]+' '+y; };
  const inr=n=>(+n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  function reportData(){
    const rep=costReport(ov,month), B=SK.biz()||{};
    const exp=ov.expenses.filter(e=>e.scope!=='record'&&(e.scope==='batch'?true:String(e.month).slice(0,7)===month));
    return {rep,B,exp};
  }
  const SCOPE_NAME={monthly:'Monthly',batch:'One batch',per_unit:'Every unit',record:'Record only'};
  function exportPdf(){
    if(!window.jspdf){ toast('PDF tool did not load. Check the internet and reload.'); return; }
    const {rep,B,exp}=reportData(), A=SK.ascii||(x=>String(x||'')), d=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
    const W=210,L=14,R=W-14; let y=16;
    const ensure=h=>{ if(y+h>282){ d.addPage(); y=16; } };
    d.setFillColor(30,41,82); d.rect(0,0,W,30,'F');
    d.setTextColor(255,255,255); d.setFont('helvetica','bold'); d.setFontSize(17); d.text(A(B.name)||'Business',L,13);
    d.setFont('helvetica','normal'); d.setFontSize(9);
    const line2=[B.address,B.phone?'Ph: '+B.phone:'',B.gstin?'GSTIN: '+B.gstin:''].filter(Boolean).map(A).join('   |   ');
    if(line2) d.text(d.splitTextToSize(line2,W-28)[0],L,19.5);
    d.setFont('helvetica','bold'); d.setFontSize(11); d.text('Manufacturing Cost Report',L,26);
    d.text(monthLabel(month),R,26,{align:'right'});
    d.setTextColor(40,40,40); y=38;
    d.setFont('helvetica','normal'); d.setFontSize(9);
    d.text('Units made in the month: '+fq(rep.units)+'    Raw material wastage: Rs '+inr(rep.waste)+'    Monthly costs: Rs '+inr(rep.monthlyTotal),L,y); y+=8;
    if(!rep.rows.length){ d.text('No completed batch in this month.',L,y); y+=6; }
    for(const p of rep.rows){
      const rows=[['Raw material',p.unitMat]].concat(KINDS.filter(k=>p.kinds[k]).map(k=>[KIND_NAME[k],p.kinds[k]/p.units]));
      ensure(16+rows.length*6+30);
      d.setFillColor(238,241,250); d.rect(L,y-4.5,R-L,7,'F');
      d.setFont('helvetica','bold'); d.setFontSize(10.5); d.text(A(p.name),L+2,y); d.text(fq(p.units)+' units',R-2,y,{align:'right'}); y+=7;
      d.setFont('helvetica','normal'); d.setFontSize(9.5);
      for(const r of rows){ d.text(A(r[0]),L+2,y); d.text('Rs '+inr(r[1]),R-2,y,{align:'right'}); y+=5.5; d.setDrawColor(225,228,238); d.line(L,y-3.8,R,y-3.8); }
      d.setFont('helvetica','bold'); d.text('Total cost per unit',L+2,y); d.text('Rs '+inr(p.unitCost),R-2,y,{align:'right'}); y+=6;
      d.setFont('helvetica','normal');
      d.text('Selling price per unit',L+2,y); d.text('Rs '+inr(p.price),R-2,y,{align:'right'}); y+=5.5;
      d.text('Gross profit per unit (price - raw material)',L+2,y); d.text('Rs '+inr(p.gross),R-2,y,{align:'right'}); y+=5.5;
      d.text('Estimated net profit per unit (price - all costs)',L+2,y); d.text('Rs '+inr(p.net),R-2,y,{align:'right'}); y+=5.5;
      d.setFontSize(8.5); d.setTextColor(110,110,110); d.text('Total manufacturing cost for the month: Rs '+inr(p.total),L+2,y); d.setTextColor(40,40,40); y+=9;
    }
    ensure(24);
    d.setFont('helvetica','bold'); d.setFontSize(11); d.text('Expenses',L,y); y+=6;
    d.setFontSize(9); d.text('Type',L+2,y); d.text('How counted',90,y); d.text('Amount',R-2,y,{align:'right'}); y+=2; d.setDrawColor(150,155,175); d.line(L,y,R,y); y+=5; d.setFont('helvetica','normal');
    if(!exp.length){ d.text('No expenses added.',L+2,y); y+=6; }
    for(const e of exp){ ensure(7); d.text(A(KIND_NAME[e.kind]||e.kind)+(e.title?' - '+A(e.title):''),L+2,y); d.text(SCOPE_NAME[e.scope]||'',90,y); d.text('Rs '+inr(e.amount),R-2,y,{align:'right'}); y+=5.5; }
    y+=4; ensure(14); d.setFontSize(8); d.setTextColor(110,110,110);
    d.text(d.splitTextToSize('Raw material is costed at the average of actual purchase prices. Monthly costs are divided by all units made in the month. Profit figures are estimates and change as more units are made.',R-L),L,y);
    const n=d.getNumberOfPages?d.getNumberOfPages():1;
    for(let i=1;i<=n;i++){ if(d.setPage) d.setPage(i); d.setFontSize(8); d.setTextColor(130,130,130); d.text('Generated on '+new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+' from Stock Khata',L,291); d.text('Page '+i+' of '+n,R,291,{align:'right'}); }
    SK.download(d.output('blob'),'cost-report-'+month+'.pdf'); toast('PDF ready');
  }
  function exportXlsx(){
    if(!window.XLSX){ toast('Excel tool did not load. Check the internet and reload.'); return; }
    const {rep,B,exp}=reportData(), X=window.XLSX, rows=[], merges=[];
    const head=(t)=>{ rows.push([t]); merges.push({s:{r:rows.length-1,c:0},e:{r:rows.length-1,c:6}}); };
    head(B.name||'Business'); if(B.address) head(B.address); if(B.phone||B.gstin) head([B.phone?'Phone: '+B.phone:'',B.gstin?'GSTIN: '+B.gstin:''].filter(Boolean).join('    '));
    head('Manufacturing Cost Report - '+monthLabel(month)); rows.push([]);
    rows.push(['Units made in the month',rep.units,'','Raw material wastage',rep.waste,'','']); rows.push(['Monthly costs',rep.monthlyTotal]); rows.push([]);
    const hr=rows.length; rows.push(['Product','Units made','Raw material / unit','Other costs / unit','Total cost / unit','Selling price','Net profit / unit']);
    for(const p of rep.rows) rows.push([p.name,p.units,+p.unitMat.toFixed(2),+((p.units>0?p.extra/p.units:0)).toFixed(2),+p.unitCost.toFixed(2),p.price,+p.net.toFixed(2)]);
    rows.push([]); const dr=rows.length; rows.push(['Cost per unit by type']); 
    rows.push(['Product'].concat(KINDS.map(k=>KIND_NAME[k])));
    for(const p of rep.rows) rows.push([p.name].concat(KINDS.map(k=>p.kinds[k]?+(p.kinds[k]/p.units).toFixed(2):0)));
    rows.push([]); rows.push(['Expenses']); rows.push(['Type','Note','How counted','Amount']);
    for(const e of exp) rows.push([KIND_NAME[e.kind]||e.kind,e.title||'',SCOPE_NAME[e.scope]||'',+e.amount]);
    rows.push([]); rows.push(['Raw material is costed at the average of actual purchase prices. Monthly costs are divided by all units made in the month. Profit figures are estimates.']);
    const ws=X.utils.aoa_to_sheet(rows); ws['!cols']=[{wch:30},{wch:14},{wch:18},{wch:18},{wch:16},{wch:14},{wch:16}]; ws['!merges']=merges;
    rows.forEach((r,ri)=>r.forEach((v,ci)=>{ if(typeof v==='number'&&!(ri<hr&&ci===1&&ri>=5)){ const c=ws[X.utils.encode_cell({r:ri,c:ci})]; if(c) c.z='#,##0.00'; } }));
    const wb=X.utils.book_new(); X.utils.book_append_sheet(wb,ws,'Cost report');
    const out=X.write(wb,{type:'array',bookType:'xlsx'});
    SK.download(new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'cost-report-'+month+'.xlsx'); toast('Excel ready');
  }
  function pCosting(v){
    const rep=costReport(ov,month);
    v.innerHTML='<div class="panel"><div class="mfrow"><h2>Cost per unit</h2><input id="mfMonth" type="month" value="'+esc(month)+'" aria-label="Month"></div>'
      +'<div class="mfbtns" style="margin:8px 0"><button class="btn sm line" id="mfPdf" type="button">Download PDF</button><button class="btn sm line" id="mfXls" type="button">Download Excel</button></div>'
      +'<div class="hint">Raw material uses the average of your actual purchase prices, frozen when a batch starts. Monthly costs such as rent are shared across the units made in the month.</div>'
      +(rep.rows.length?rep.rows.map(p=>'<div class="bill"><div class="mfrow"><b>'+esc(p.name)+'</b><span class="num">'+fq(p.units)+' units</span></div><table class="mftbl"><tr><td>Raw material</td><td>'+money(p.unitMat)+'</td></tr>'
        +KINDS.filter(k=>p.kinds[k]).map(k=>'<tr><td>'+KIND_NAME[k]+'</td><td>'+money(p.kinds[k]/p.units)+'</td></tr>').join('')
        +'<tr><th>Total cost per unit</th><th>'+money(p.unitCost)+'</th></tr><tr><td>Selling price per unit (price in Items)</td><td>'+money(p.price)+'</td></tr>'
        +'<tr><td>Gross profit per unit (price - raw material)</td><td>'+money(p.gross)+'</td></tr><tr><td>Estimated net profit per unit (price - all costs)</td><td>'+money(p.net)+'</td></tr></table>'
        +'<div class="hint">Total manufacturing cost '+money(p.total)+'</div></div>').join('')+(rep.monthlyTotal>0&&rep.units>0?'<div class="hint">Monthly costs '+money(rep.monthlyTotal)+' ÷ '+fq(rep.units)+' units made this month = '+money(rep.monthlyTotal/rep.units)+' on each unit. Sold or unsold, every unit made carries the same share.</div>':''):empty('No completed batch in this month.'))
      +'<div class="hint">Wastage of raw material this month: '+money(rep.waste)+' (shown separately, not added to unit cost)</div></div>'
      +'<div class="panel"><div class="mfrow"><h2>Manufacturing expenses</h2><button class="btn sm" id="mfExp" type="button">Open Expenses</button></div><div class="hint">Add rent, labour, packing and other costs in the Expenses tab, with invoice number, date, GST and discount.</div></div>';
    document.getElementById('mfMonth').onchange=function(){ if(this.value){ month=this.value; paint(); } };
    document.getElementById('mfExp').onclick=()=>{ view='expenses'; shell(); paint(); };
    document.getElementById('mfPdf').onclick=exportPdf; document.getElementById('mfXls').onclick=exportXlsx;
  }
  /* ---------- expenses ---------- */
  const expMonth=e=>e.exp_date?String(e.exp_date).slice(0,7):(e.scope==='batch'?istMonth(e.at):String(e.month).slice(0,7));
  function pExpenses(v){
    const all=ov.expenses.filter(e=>expMonth(e)===month);
    const sum=f=>all.filter(f).reduce((t,e)=>t+ +e.amount,0);
    const counted=sum(e=>e.scope!=='record'), rec=sum(e=>e.scope==='record'), gstPaid=all.reduce((t,e)=>t+(+e.gst_amount||0),0), gstClaim=all.filter(e=>e.gst_credit).reduce((t,e)=>t+(+e.gst_amount||0),0);
    v.innerHTML='<div class="panel"><div class="mfrow"><h2>Expenses</h2><button class="btn sm" id="mfExp" type="button">Add expense</button></div>'
      +'<label class="f">Month<input id="mfMonth" type="month" value="'+esc(month)+'"></label>'
      +'<table class="mftbl"><tr><td>Counted in cost per unit</td><td>'+money(counted)+'</td></tr><tr><td>Recorded only (not in cost per unit)</td><td>'+money(rec)+'</td></tr><tr><td>GST on these expenses</td><td>'+money(gstPaid)+'</td></tr>'+(gstClaim>0?'<tr><td>GST you claim back (not in cost)</td><td>'+money(gstClaim)+'</td></tr>':'')+'</table></div>'
      +'<div class="panel">'+(all.length?all.map(e=>{ const sc=({monthly:'Counted: monthly',batch:'Counted: one batch',per_unit:'Counted: every unit',record:'Record only, not in cost per unit'})[e.scope]||'';
        return '<div class="bill" data-e="'+esc(e.id)+'"><div class="mfrow"><div><b>'+esc(KIND_NAME[e.kind]||e.kind)+'</b>'+(e.title?' · '+esc(e.title):'')+'<div class="hint">'+(e.exp_date?esc(e.exp_date)+' · ':'')+(e.invoice_no?'Invoice '+esc(e.invoice_no)+' · ':'')+sc+'</div>'
          +((+e.discount>0||+e.gst_amount>0)?'<div class="hint">'+(e.base_amount!=null?'Price '+money(e.base_amount):'')+(+e.discount>0?' − discount '+money(e.discount):'')+(+e.gst_amount>0?' + GST '+(+e.gst_rate)+'% '+money(e.gst_amount)+(e.gst_credit?' (claimed back)':''):'')+'</div>':'')
          +'</div><div class="row"><span class="num">'+money(e.amount)+'</span><button class="btn sm line" data-edel type="button">Delete</button></div></div></div>'; }).join(''):empty('No expenses in this month.'))+'</div>';
    document.getElementById('mfMonth').onchange=function(){ if(this.value){ month=this.value; paint(); } };
    document.getElementById('mfExp').onclick=expenseForm;
    v.onclick=async e=>{ const d=e.target.closest('[data-edel]'); if(!d) return; try{ await call('expense_del',{id:d.closest('[data-e]').dataset.e}); toast('Deleted'); await refresh(); }catch(x){ toast(msg(x)); } };
  }
  function expenseForm(){
    const open=ov.batches.filter(b=>b.status!=='cancelled').slice(0,30);
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
    openModal('<h3>Add expense</h3><label class="f">Type<select id="exK">'+KINDS.map(k=>'<option value="'+k+'">'+KIND_NAME[k]+'</option>').join('')+'</select></label>'
      +'<label class="f">Note (optional)<input id="exT" type="text" maxlength="80"></label>'
      +'<div class="row"><label class="f" style="flex:1">Date<input id="exD" type="date" value="'+today+'" max="'+today+'"></label><label class="f" style="flex:1">Invoice no.<input id="exI" type="text" maxlength="40"></label></div>'
      +'<label class="f">Amount before GST (₹)<input id="exA" type="number" inputmode="decimal" min="0" step="any"></label>'
      +'<div class="row"><label class="f" style="flex:1">Discount (₹)<input id="exX" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></label><label class="f" style="flex:1">GST %<select id="exG"><option value="0">No GST</option><option value="5">5%</option><option value="12">12%</option><option value="18">18%</option><option value="28">28%</option></select></label></div>'
      +'<label class="chk" id="exCW" hidden><input id="exC" type="checkbox"> <span>I claim this GST back. Do not count it in the cost.</span></label>'
      +'<div class="hint" id="exTot"></div>'
      +'<label class="f">How is it counted<select id="exS"><option value="monthly">Monthly cost (rent, salary, electricity)</option><option value="batch">One batch only</option><option value="per_unit">Extra on every unit (packing, label)</option><option value="record">Record only, not added to cost per unit</option></select></label><div class="hint" id="exHint"></div>'
      +'<label class="f" id="exMW">Month<input id="exM" type="month" value="'+esc(month)+'"></label>'
      +'<label class="f" id="exBW" hidden>Batch<select id="exB">'+open.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.product_name)+' · '+esc(ist(b.started_at))+'</option>').join('')+'</select></label>'
      +'<div class="row"><button class="btn" id="exOk" type="button">Save</button><button class="btn line" id="exNo" type="button">Back</button></div>');
    const HINT={monthly:'The amount is divided by all units made in the month. Example: rent ₹20,000 and 100 units made = ₹200 on each unit.',batch:'The whole amount goes to the one batch you pick.',per_unit:'The amount is added to EVERY unit. Example: packing ₹2 means ₹2 on each unit. Do not use it for rent.',record:'Kept only as a record with its invoice. It is not added to the cost per unit.'};
    const g=id=>document.getElementById(id);
    // same maths as the server: price after discount, plus GST unless you claim the GST back
    const calc=()=>{ const base=+g('exA').value||0, disc=Math.min(+g('exX').value||0,base), rate=+g('exG').value||0, tax=Math.max(base-disc,0), gst=Math.round(tax*rate)/100, claim=rate>0&&g('exC').checked;
      return {base,disc:+g('exX').value||0,rate,tax,gst,claim,total:tax+(claim?0:gst)}; };
    const upd=()=>{ const c=calc(); g('exCW').hidden=!(c.rate>0); if(!(c.rate>0)) g('exC').checked=false;
      g('exTot').textContent=c.base>0?('Amount counted: '+money(c.total)+(c.rate>0?' (price after discount '+money(c.tax)+', GST '+money(c.gst)+(c.claim?' not counted':' included')+')':'')):''; };
    const sw=()=>{ const v=g('exS').value, b=v==='batch'; g('exMW').hidden=b; g('exBW').hidden=!b; g('exHint').textContent=HINT[v]; };
    let warned=false;
    ['exA','exX','exG','exC'].forEach(i=>{ g(i).oninput=upd; g(i).onchange=upd; });
    g('exS').onchange=sw; sw(); upd(); g('exNo').onclick=closeModal;
    g('exOk').onclick=async function(){
      const c=calc(); if(!(c.base>0)){ toast('Enter the amount'); return; }
      if(c.disc>=c.base){ toast('Discount must be less than the amount'); return; }
      const s=g('exS').value; if(s==='batch'&&!open.length){ toast('No batch yet'); return; }
      const cheap=ov.products.filter(p=>p.mrp!=null&&+p.mrp<c.total);
      if(s==='per_unit'&&cheap.length&&!warned){ warned=true; toast('₹'+c.total+' on every unit is more than the selling price of '+cheap[0].name+'. If this is rent or salary, choose Monthly cost. Tap Save again to keep it as is.'); return; }
      this.disabled=true;
      try{ await call('expense_add',{kind:g('exK').value,title:g('exT').value,date:g('exD').value||today,invoice:g('exI').value.trim(),base:c.base,discount:c.disc,gst_rate:c.rate,gst_credit:c.claim,scope:s,month:g('exM').value||month,batch_id:s==='batch'?g('exB').value:undefined}); closeModal(); toast('Expense added'); await refresh(); }
      catch(x){ toast(msg(x)); this.disabled=false; }
    };
  }

  /* ---------- lifecycle ---------- */
  async function show(){
    style(); view=view||'overview'; shell();
    await load(); paint();
    startTick();
    clearInterval(poll); poll=setInterval(()=>{ if(SK.tab()==='make'&&!document.hidden&&document.getElementById('modal').hidden&&navigator.onLine) refresh(); },60000);
  }
  function startTick(){ clearInterval(tick); tick=setInterval(()=>{ document.querySelectorAll('[data-left]').forEach(el=>{ const b=el.dataset.left, t=left(b); el.textContent=t+' (ready '+ist(b)+')'; }); tickRings(); },5000); }
  function hide(){ clearInterval(tick); clearInterval(poll); }
  // raw materials whose private code matches what was typed in the Buy tab
  const matchCodes=q=>{ q=String(q||'').trim().toLowerCase(); return q.length<1||!ov?[]:ov.codes.filter(c=>String(c.code).toLowerCase().includes(q)).slice(0,5).map(c=>({code_id:c.id,code:c.code,unit:c.unit})); };
  const preload=()=>{ (ov?Promise.resolve():load(true)).then(alertDot).catch(()=>{}); };
  async function ping(){ try{ await call('overview'); return true; }catch(e){ return e.message||'error'; } }
  function registerRaw(code,pre,onDone){ registerForm(code,onDone,false,pre,true); }
  return {data:async()=>{ if(!ov) await load(true); return ov; },startSets:async(fid,n)=>{ await call('start',{formula_id:fid,n:Math.floor(n),idem:uid()}); await refresh(); },addExpense:async e=>{ await call('expense_add',{kind:e.kind,title:'',base:e.amount,discount:0,gst_rate:0,gst_credit:false,scope:e.scope,date:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})}); await refresh(); },show,hide,ping,paintStock,lowCount:()=>lowCodes().length,onScan,registerRaw,afterScanClosed,probe,buyRaw,showStarted,errText:e=>msg(e),costReport,matchCodes,preload,_set:o=>{ ov=o; }};
})();
