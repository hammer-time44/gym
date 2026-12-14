(function(){
    'use strict';
    const SPLITS={
      ct:{name:'Chest & Tricep',short:'CT',groups:[['Chest',['Bench press','Incline press','Cable fly']],['Tricep',['Pushdown','Overhead rope extension']]]},
      bb:{name:'Back & Bicep',short:'BB',groups:[['Back',['Lat pulldown','Rower','T-bar row']],['Bicep',['Support curl','Bench curl','Curl','Hammer curl']]]},
      sl:{name:'Shoulder',short:'SH',groups:[['Shoulder',['Shoulder press','Lateral raise','Face pull']]]}
    };
    const KEYS=['ct','bb','sl'];
    const LS='lift-ledger-v1';
    const $=s=>document.querySelector(s);
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const fmt=n=>Number.isInteger(n)?String(n):n.toFixed(1).replace(/\.0$/,'');
    const pad=n=>String(n).padStart(2,'0');
    const todayStr=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
    const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
    const wd=s=>parse(s).toLocaleDateString('en-IN',{weekday:'short'});
    const wdLong=s=>parse(s).toLocaleDateString('en-IN',{weekday:'long'});
    const dm=s=>parse(s).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
    const full=s=>parse(s).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
    
    let entries=[], store={mode:'local',db:null}, split='ct', dateTouched=false;
    let hFilter='all', hQuery='', aEx=null, aMetric='weight';
    
    /* ---------- storage ---------- */
    function loadLocal(){try{return JSON.parse(localStorage.getItem(LS)||'[]')}catch(e){return []}}
    function saveLocal(){try{localStorage.setItem(LS,JSON.stringify(entries))}catch(e){}}
    function setEntries(list){entries=list.slice().sort((a,b)=>a.createdAt-b.createdAt);renderAll()}
    async function putEntry(e){
      if(store.db){await store.db.collection('logs').doc(e.id).set(e)}
      else{entries.push(e);entries.sort((a,b)=>a.createdAt-b.createdAt);saveLocal();renderAll()}
    }
    async function delEntry(id){
      if(store.db){await store.db.collection('logs').doc(id).delete()}
      else{entries=entries.filter(e=>e.id!==id);saveLocal();renderAll()}
    }
    async function boot(){
      setEntries(loadLocal());
      $('#storeMode').textContent='Saved in this browser';
      try{
        const db=await window.claude?.use?.('db');
        if(db){
          store.db=db;store.mode='db';
          $('#storeMode').textContent='Saved to your page';
          let t=setTimeout(()=>{$('#storeMode').textContent='Can’t reach saved data yet'},10000);
          db.collection('logs').onSnapshot(snap=>{
            clearTimeout(t);
            setEntries(snap.docs.map(d=>({id:d.id,...d.data()})));
          },err=>{clearTimeout(t);store.db=null;$('#storeMode').textContent='Saved in this browser'});
        }
      }catch(e){}
    }
    
    /* ---------- derived ---------- */
    const exList=()=>{const m=new Map();entries.forEach(e=>{const k=e.exercise.toLowerCase();if(!m.has(k))m.set(k,{name:e.exercise,split:e.split,list:[]});m.get(k).list.push(e)});return [...m.values()]};
    const e1rm=e=>e.weight*(1+e.reps/30);
    const vol=e=>e.weight*e.sets*e.reps;
    const metricFn={weight:e=>e.weight,rm:e1rm,vol};
    function sessions(){
      const m=new Map();
      entries.forEach(e=>{const k=e.date+'|'+e.split;if(!m.has(k))m.set(k,{date:e.date,split:e.split,at:e.createdAt,items:[]});const s=m.get(k);s.items.push(e);s.at=Math.min(s.at,e.createdAt)});
      return [...m.values()].sort((a,b)=>a.at-b.at);
    }
    
    /* ---------- log view ---------- */
    function buildSplitPick(){
      $('#splitPick').innerHTML=KEYS.map(k=>`<button type="button" class="${k}" style="--c:var(--${k})" data-k="${k}" aria-pressed="${k===split}"><b>${esc(SPLITS[k].name.replace(' & ',' + '))}</b><span>${SPLITS[k].groups.flatMap(g=>g[1]).length} exercises</span></button>`).join('');
      $('#splitPick').querySelectorAll('button').forEach(b=>b.onclick=()=>{split=b.dataset.k;buildSplitPick();$('#ex').value='';$('#w').value='';buildExPick();lastHint()});
    }
    function buildExPick(){
      const sel=$('#ex').value;
      $('#exPick').innerHTML=SPLITS[split].groups.map(([g,list])=>`<div><div class="label" style="margin-bottom:8px">${g}</div><div class="chips">${list.map(x=>`<button type="button" class="chip" data-x="${esc(x)}" aria-pressed="${x===sel}">${esc(x)}</button>`).join('')}</div></div>`).join('');
      $('#exPick').querySelectorAll('button').forEach(b=>b.onclick=()=>{
        $('#ex').value=b.dataset.x;const l=lastFor(b.dataset.x);
        $('#w').value=l?l.weight:'';$('#sets').value=l?l.sets:3;$('#reps').value=l?l.reps:10;
        buildExPick();lastHint();
      });
    }
    function lastFor(name){
      const k=name.trim().toLowerCase();
      const l=entries.filter(e=>e.exercise.toLowerCase()===k);
      return l[l.length-1];
    }
    function plates(){
      $('#fill').style.width=Math.min(100,parseFloat($('#w').value)||0)+'%';
    }
    function lastHint(){
      plates();
      const n=$('#ex').value;const el=$('#last');
      if(!n.trim()){el.textContent='Choose an exercise.';return}
      const l=lastFor(n);
      el.textContent=l?`Last noted: ${fmt(l.weight)} kg × ${l.sets}×${l.reps} on ${full(l.date)}.`:'First time logging this one.';
    }
    function dayHint(){
      const v=$('#date').value||todayStr();
      $('#dayhint').textContent=wdLong(v)+(dateTouched?'':' · today unless you change the date');
    }
    function recent(){
      const last=entries.slice(-5).reverse();
      $('#recent').innerHTML=last.length?`<div class="day ${last[0].split}" style="--c:var(--${last[0].split})">${last.map(rowHtml).join('')}</div>`:'<div class="card note">Nothing logged yet. Your first entry will show up here.</div>';
      bindDel($('#recent'));
    }
    function rowHtml(e){
      const c=e.split;
      return `<div class="row" style="--c:var(--${c})"><div class="ex"><div style="font-weight:700">${esc(e.exercise)}</div><div class="sr">${esc(wd(e.date))}, ${esc(dm(e.date))} · <span class="tag ${c}"><i class="dot"></i>${SPLITS[c].short}</span>${e.note?' · '+esc(e.note):''}</div></div><div class="num">${fmt(e.weight)}<small>kg</small><div class="sr mono">${e.sets}×${e.reps}</div></div><button class="del" data-id="${esc(e.id)}">Delete</button></div>`;
    }
    function bindDel(root){
      root.querySelectorAll('.del').forEach(b=>b.onclick=async()=>{
        if(!b.classList.contains('arm')){b.classList.add('arm');b.textContent='Sure?';setTimeout(()=>{b.classList.remove('arm');b.textContent='Delete'},2500);return}
        try{await delEntry(b.dataset.id)}catch(e){toast('Could not delete. You may have view-only access.')}
      });
    }
    function toast(m){const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2600)}
    function initForm(){
      $('#date').value=todayStr();dayHint();buildSplitPick();buildExPick();lastHint();
      $('#date').addEventListener('input',()=>{dateTouched=true;dayHint()});
      const step=d=>{const v=parseFloat($('#w').value)||0;$('#w').value=Math.max(0,v+d);plates()};
      $('#w').addEventListener('input',plates);
      $('#wm').onclick=()=>step(-2.5);$('#wp').onclick=()=>step(2.5);
      $('#form').addEventListener('submit',async ev=>{
        ev.preventDefault();
        const ex=$('#ex').value.trim(),w=parseFloat($('#w').value);
        if(!ex||isNaN(w)){toast('Choose an exercise and enter a weight.');return}
        const now=Date.now();
        const entry={id:'e'+now.toString(36)+Math.random().toString(36).slice(2,6),split,exercise:ex,weight:w,
          sets:Math.max(1,parseInt($('#sets').value)||1),reps:Math.max(1,parseInt($('#reps').value)||1),
          date:dateTouched?($('#date').value||todayStr()):todayStr(),note:$('#nt').value.trim(),createdAt:now};
        try{await putEntry(entry)}catch(e){toast('Could not save. You may have view-only access.');return}
        toast(`Saved ${ex} · ${fmt(w)} kg`);
        $('#ex').value='';$('#w').value='';$('#nt').value='';buildExPick();lastHint();
      });
    }
    
    /* ---------- history ---------- */
    function renderHistory(){
      const chips=[['all','All']].concat(KEYS.map(k=>[k,SPLITS[k].name]));
      $('#hfilter').innerHTML=chips.map(([k,n])=>`<button class="chip ${k}" style="--c:var(--${k==='all'?'ink':k})" data-k="${k}" aria-pressed="${hFilter===k}">${k==='all'?'':'<i class="dot"></i>'}${esc(n)}</button>`).join('');
      $('#hfilter').querySelectorAll('button').forEach(b=>b.onclick=()=>{hFilter=b.dataset.k;renderHistory()});
      const q=hQuery.trim().toLowerCase();
      const list=entries.filter(e=>(hFilter==='all'||e.split===hFilter)&&(!q||e.exercise.toLowerCase().includes(q)));
      if(!entries.length){$('#hlist').innerHTML=emptyHtml('Nothing logged yet','Every entry you save appears here with the date and weekday you noted it.');return}
      if(!list.length){$('#hlist').innerHTML='<div class="card note">No entries match that filter.</div>';return}
      const m=new Map();
      list.forEach(e=>{const k=e.date+'|'+e.split;if(!m.has(k))m.set(k,{date:e.date,split:e.split,at:0,items:[]});const g=m.get(k);g.items.push(e);g.at=Math.max(g.at,e.createdAt)});
      const groups=[...m.values()].sort((a,b)=>b.at-a.at);
      $('#hlist').innerHTML=groups.map(g=>`<div class="day ${g.split}" style="--c:var(--${g.split})"><div class="day-h"><strong>${esc(wdLong(g.date))}, ${esc(dm(g.date))}</strong><span class="tag"><i class="dot"></i>${esc(SPLITS[g.split].name)}</span></div>${g.items.slice().sort((a,b)=>a.createdAt-b.createdAt).map(rowHtml).join('')}</div>`).join('');
      bindDel($('#hlist'));
    }
    
    /* ---------- analysis ---------- */
    function emptyHtml(t,s){return `<div class="card empty"><h2>${esc(t)}</h2><div>${esc(s)}</div></div>`}
    function niceTicks(lo,hi,n){
      const raw=(hi-lo)/n;const p=Math.pow(10,Math.floor(Math.log10(raw)));
      const step=[1,2,2.5,5,10].map(x=>x*p).find(s=>s>=raw)||raw;
      const out=[];for(let v=Math.ceil(lo/step)*step;v<=hi+1e-9;v+=step)out.push(+v.toFixed(4));return out;
    }
    function renderAnalysis(){
      const root=$('#analysis');
      if(!entries.length){root.innerHTML=emptyHtml('Nothing to analyse yet','Log a few entries and your progress per exercise shows up here, ordered by entry number rather than calendar date.');return}
      const exs=exList().sort((a,b)=>KEYS.indexOf(a.split)-KEYS.indexOf(b.split)||a.name.localeCompare(b.name));
      if(!aEx||!exs.find(x=>x.name.toLowerCase()===aEx))aEx=exs.slice().sort((a,b)=>b.list.length-a.list.length)[0].name.toLowerCase();
      const cur=exs.find(x=>x.name.toLowerCase()===aEx);
      const sess=sessions();
      const counts=KEYS.map(k=>sess.filter(s=>s.split===k).length);
      const maxC=Math.max(1,...counts);
      const wk=[1,2,3,4,5,6,0].map(d=>sess.filter(s=>parse(s.date).getDay()===d).length);
      const maxW=Math.max(1,...wk);
      const names=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      const opts=KEYS.map(k=>{const g=exs.filter(x=>x.split===k);return g.length?`<optgroup label="${esc(SPLITS[k].name)}">${g.map(x=>`<option value="${esc(x.name.toLowerCase())}" ${x.name.toLowerCase()===aEx?'selected':''}>${esc(x.name)} (${x.list.length})</option>`).join('')}</optgroup>`:''}).join('');
      const f=metricFn[aMetric];
      const pts=cur.list.map((e,i)=>({n:i+1,y:f(e),e}));
      let best=-Infinity;pts.forEach(p=>{p.pr=p.y>best&&pts.indexOf(p)>0;if(p.y>best)best=p.y});
      const first=pts[0],lastp=pts[pts.length-1];
      const bestP=pts.reduce((a,b)=>b.y>=a.y?b:a);
      const d=lastp.y-first.y,pc=first.y?d/first.y*100:0;
      const prs=pts.filter(p=>p.pr).length;
      const mLabel={weight:'Weight',rm:'Est. 1RM',vol:'Volume'}[aMetric];
      root.innerHTML=`
      <div class="card stack">
        <div class="sec-h"><div><h2>Progress by exercise</h2><div class="note">Entries are ordered by when you logged them, not by date.</div></div></div>
        <div class="grid2">
          <div class="field"><label class="label" for="aex">Exercise</label><select id="aex">${opts}</select></div>
          <div class="field"><span class="label">Measure</span><div class="seg" role="group" aria-label="Measure">
            ${[['weight','Weight'],['rm','Est. 1RM'],['vol','Volume']].map(([k,n])=>`<button type="button" data-m="${k}" aria-pressed="${aMetric===k}">${n}</button>`).join('')}</div></div>
        </div>
        <div class="stats">
          <div class="stat"><div class="label">First</div><div class="v">${fmt(+first.y.toFixed(1))}<small>kg</small></div></div>
          <div class="stat"><div class="label">Latest</div><div class="v">${fmt(+lastp.y.toFixed(1))}<small>kg</small></div></div>
          <div class="stat"><div class="label">Best</div><div class="v">${fmt(+bestP.y.toFixed(1))}<small>kg</small></div></div>
          <div class="stat"><div class="label">Change</div><div class="v">${pts.length<2?'–':(d>0?'▲ ':d<0?'▼ ':'')+fmt(+Math.abs(d).toFixed(1))}<small>${pts.length<2?'':'kg · '+(pc>=0?'+':'')+pc.toFixed(0)+'%'}</small></div></div>
          <div class="stat"><div class="label">Entries · PRs</div><div class="v">${pts.length}<small>· ${prs}</small></div></div>
        </div>
        <div class="chartwrap" id="cw" role="img" aria-label="${esc(cur.name)} ${esc(mLabel)} across ${pts.length} entries, from ${fmt(+first.y.toFixed(1))} to ${fmt(+lastp.y.toFixed(1))} kilograms"></div>
        <div class="note">${pts.length<2?'Log this exercise again to see a trend.':'X axis is entry number. Hover or tap a point to see the date and weekday you noted. Ringed points are new bests.'}</div>
      </div>
    
      <div class="card stack">
        <div class="sec-h"><h2>All exercises</h2><span class="note">First entry to latest, in kg</span></div>
        <div class="scroll"><table class="ex"><thead><tr><th>Exercise</th><th>Entries</th><th>First → latest</th><th>Change</th><th>Trend</th></tr></thead><tbody>
        ${exs.map(x=>{const ys=x.list.map(e=>e.weight);const a=ys[0],b=ys[ys.length-1];const dd=b-a;
          return `<tr class="pick ${x.name.toLowerCase()===aEx?'on':''}" data-ex="${esc(x.name.toLowerCase())}" tabindex="0"><td><span class="tag ${x.split}"><i class="dot"></i>${esc(x.name)}</span></td><td class="mono">${x.list.length}</td><td class="mono">${fmt(a)} → ${fmt(b)}</td><td class="mono">${x.list.length<2?'–':(dd>0?'▲ ':dd<0?'▼ ':'')+fmt(Math.abs(dd))}</td><td>${spark(ys,x.split)}</td></tr>`}).join('')}
        </tbody></table></div>
      </div>
    
      <div class="card stack">
        <div class="sec-h"><h2>Your rotation</h2><span class="note">${sess.length} sessions, oldest to newest</span></div>
        <div class="seq">${sess.slice(-28).map(s=>`<div class="${s.split}" style="--c:var(--${s.split})" title="${esc(full(s.date)+' · '+SPLITS[s.split].name)}"><span>${SPLITS[s.split].short}</span>${esc(wd(s.date))}<br>${esc(dm(s.date))}</div>`).join('')}</div>
        <div class="stack" style="gap:10px">${KEYS.map((k,i)=>`<div class="bar ${k}" style="--c:var(--${k})"><span class="tag"><i class="dot"></i>${esc(SPLITS[k].name)}</span><div class="track"><div class="fill" style="width:${counts[i]/maxC*100}%"></div></div><span class="mono">${counts[i]} · ${sess.length?Math.round(counts[i]/sess.length*100):0}%</span></div>`).join('')}</div>
      </div>
    
      <div class="card stack">
        <div class="sec-h"><h2>Days you noted</h2><span class="note">Sessions by weekday</span></div>
        <div class="week">${wk.map((c,i)=>`<div><b>${c}</b><i style="height:${c/maxW*85}px"></i>${names[i]}</div>`).join('')}</div>
      </div>`;
      root.querySelector('#aex').onchange=e=>{aEx=e.target.value;renderAnalysis()};
      root.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{aMetric=b.dataset.m;renderAnalysis()});
      root.querySelectorAll('tr.pick').forEach(r=>{const go=()=>{aEx=r.dataset.ex;renderAnalysis();$('#aex').scrollIntoView({block:'center'})};r.onclick=go;r.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}}});
      drawChart(pts,cur.split,mLabel);
    }
    function spark(ys,k){
      if(ys.length<2)return '<span class="note">–</span>';
      const W=84,H=24,lo=Math.min(...ys),hi=Math.max(...ys),r=hi-lo||1;
      const p=ys.map((y,i)=>[2+i*(W-6)/(ys.length-1),H-3-(y-lo)/r*(H-8)]);
      return `<svg width="${W}" height="${H}" aria-hidden="true"><path d="${p.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join('')}" fill="none" stroke="var(--${k})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${p[p.length-1][0]}" cy="${p[p.length-1][1]}" r="3" fill="var(--${k})"/></svg>`;
    }
    function drawChart(pts,k,mLabel){
      const wrap=$('#cw');if(!wrap)return;
      const W=Math.max(280,wrap.clientWidth||600),H=250,L=40,R=22,T=16,B=30;
      const ys=pts.map(p=>p.y);let lo=Math.min(...ys),hi=Math.max(...ys);
      if(lo===hi){lo-=2.5;hi+=2.5}
      const padv=(hi-lo)*.18;lo=Math.max(0,lo-padv);hi=hi+padv;
      const ticks=niceTicks(lo,hi,4);lo=Math.min(lo,ticks[0]);hi=Math.max(hi,ticks[ticks.length-1]);
      const X=i=>pts.length===1?(L+W-R)/2:L+i*(W-L-R)/(pts.length-1);
      const Y=v=>T+(1-(v-lo)/(hi-lo))*(H-T-B);
      const path=pts.map((p,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(p.y).toFixed(1)).join('');
      const stepX=Math.ceil(pts.length/Math.floor((W-L-R)/42));
      const lastP=pts[pts.length-1];
      wrap.innerHTML=`<svg viewBox="0 0 ${W} ${H}" height="${H}" aria-hidden="true">
        ${ticks.map(t=>`<line x1="${L}" x2="${W-R}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${L-8}" y="${Y(t)+4}" text-anchor="end" font-size="11" fill="var(--mute)" font-family="Manrope,sans-serif">${fmt(+t.toFixed(1))}</text>`).join('')}
        ${pts.map((p,i)=>i%stepX===0||i===pts.length-1?`<text x="${X(i)}" y="${H-10}" text-anchor="middle" font-size="11" fill="var(--mute)" font-family="Manrope,sans-serif">${p.n}</text>`:'').join('')}
        ${pts.length>1?`<path d="${path}" fill="none" stroke="var(--${k})" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" style="filter:drop-shadow(0 0 6px var(--${k}))"/>`:''}
        ${pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.y)}" r="${p.pr?7:4.5}" fill="${p.pr?'var(--surface)':'var(--'+k+')'}" stroke="${p.pr?'var(--'+k+')':'var(--surface)'}" stroke-width="${p.pr?2.5:2}"/>${p.pr?`<circle cx="${X(i)}" cy="${Y(p.y)}" r="3" fill="var(--${k})"/>`:''}`).join('')}
        <text x="${Math.min(X(pts.length-1),W-R-2)}" y="${Y(lastP.y)-12}" text-anchor="end" font-size="12" font-weight="700" fill="var(--ink)" font-family="Manrope,sans-serif">${fmt(+lastP.y.toFixed(1))} kg</text>
        <line id="xh" y1="${T}" y2="${H-B}" stroke="var(--mute)" stroke-width="1" stroke-dasharray="3 3" style="display:none"/>
        <circle id="xd" r="7" fill="none" stroke="var(--ink)" stroke-width="2" style="display:none"/>
      </svg><div class="tip" id="tip" style="display:none"></div>`;
      const svg=wrap.querySelector('svg'),tip=$('#tip'),xh=$('#xh'),xd=$('#xd');
      const move=ev=>{
        const r=svg.getBoundingClientRect();const x=(ev.clientX-r.left)*(W/r.width);
        let bi=0,bd=1e9;pts.forEach((p,i)=>{const dd=Math.abs(X(i)-x);if(dd<bd){bd=dd;bi=i}});
        const p=pts[bi],e=p.e;
        xh.setAttribute('x1',X(bi));xh.setAttribute('x2',X(bi));xh.style.display='';
        xd.setAttribute('cx',X(bi));xd.setAttribute('cy',Y(p.y));xd.style.display='';
        tip.innerHTML=`Entry ${p.n}${p.pr?' · new best':''}<br><b>${fmt(+p.y.toFixed(1))} kg</b> · ${fmt(e.weight)} kg ${e.sets}×${e.reps}<br>${esc(full(e.date))}`;
        tip.style.display='';
        const tx=Math.min(Math.max(X(bi)*(r.width/W),70),r.width-70);
        tip.style.left=tx+'px';tip.style.top=(Y(p.y)*(r.height/H))+'px';
      };
      const out=()=>{tip.style.display='none';xh.style.display='none';xd.style.display='none'};
      wrap.onpointermove=move;wrap.onpointerdown=move;wrap.onpointerleave=out;
    }
    
    async function clearSamples(){
      const ids=entries.filter(e=>e.sample).map(e=>e.id);
      try{if(store.db){for(const id of ids)await store.db.collection('logs').doc(id).delete()}
        else{entries=entries.filter(e=>!e.sample);saveLocal();renderAll()}}catch(e){toast('Could not clear samples.')}
    }
    
    /* ---------- shell ---------- */
    function renderBanner(){
      const has=entries.some(e=>e.sample);
      $('#banner').innerHTML=has?'<div class="banner"><span>Sample entries are showing. They are not your lifts.</span><button class="btn ghost" id="clr">Clear samples</button></div>':'';
      if(has)$('#clr').onclick=clearSamples;
    }
    function renderAll(){renderBanner();lastHint();recent();renderHistory();renderAnalysis();
      const s=sessions();$('#subline').textContent=entries.length?`${entries.length} entries · ${s.length} sessions · last noted ${full(entries[entries.length-1].date)}`:'Chest & tricep · Back & bicep · Shoulder'}
    function route(){
      const t=['log','history','analysis'].includes(location.hash.slice(1))?location.hash.slice(1):'log';
      ['log','history','analysis'].forEach(k=>{$('#v-'+k).hidden=k!==t});
      document.querySelectorAll('nav.tabs a').forEach(a=>{if(a.dataset.tab===t)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
      if(t==='analysis')renderAnalysis();
    }
    window.addEventListener('hashchange',route);
    let rz;window.addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(!$('#v-analysis').hidden)renderAnalysis()},150)});
    $('#hq').addEventListener('input',e=>{hQuery=e.target.value;renderHistory()});
    initForm();route();boot();
    })();