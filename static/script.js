/* ===== CONFIG ===== */
const API = location.protocol === 'file:' ? 'http://127.0.0.1:8000' : ''; // same-origin when served by FastAPI
// Order matches the notebook's LabelEncoder. p / t / w / b / a are transparent business RULES, not model output.
const C = {
  caution_and_advice:{n:'Caution & advice',i:'⚠️',p:'Medium',t:'Public Information Office',b:'Spreads accurate safety messages sooner.',a:'Check the advice is accurate, then amplify it through official channels.',d:'Warnings and safety tips, such as staying indoors or avoiding rivers.'},
  displaced_people_and_evacuations:{n:'Displaced people & evacuations',i:'🏃',p:'High',t:'Shelter & Evacuation Cell',b:'Helps match evacuees with shelter capacity.',a:'Match with shelter capacity and routes; confirm location.',d:'People leaving their homes, evacuation orders and shelter needs.'},
  infrastructure_and_utility_damage:{n:'Infrastructure & utility damage',i:'🏚️',p:'High',t:'Public Works & Utilities',b:'Builds a damage list for repair crews.',a:'Log the damage report, verify the location and send an assessment crew.',d:'Damaged roads, bridges, buildings, power and water supply.'},
  injured_or_dead_people:{n:'Injured or dead people',i:'🚑',p:'Critical',t:'Medical & Emergency Services',b:'Helps medical teams find casualty reports sooner.',a:'Verify the report and location immediately; alert medical dispatch if confirmed.',d:'Reports of people injured or killed.'},
  missing_or_found_people:{n:'Missing or found people',i:'🔎',p:'Critical',t:'Search & Family Reunification',b:'Feeds search teams and the reunification desk.',a:'Record names and last-known location; pass to search teams.',d:'Searches for missing people, or news that someone was found.'},
  not_humanitarian:{n:'Not humanitarian',i:'💬',p:'Info',t:'No action (filter out)',b:'Keeps noise out of the working queue.',a:'Not relevant to the response. Keep out of the working queue.',d:'Posts that do not relate to humanitarian response.'},
  other_relevant_information:{n:'Other relevant information',i:'📰',p:'Low',t:'Analyst desk',b:'Adds context to situation reports.',a:'Useful context. Add to the situation report after a quick check.',d:'Event-related updates that fit none of the other groups.'},
  requests_or_urgent_needs:{n:'Requests or urgent needs',i:'🆘',p:'Critical',t:'Relief & Logistics Desk',b:'Surfaces direct calls for help first.',a:'Contact the requester if possible; arrange food, water, medicine or rescue.',d:'Direct calls for food, water, medicine, shelter or rescue.'},
  rescue_volunteering_or_donation_effort:{n:'Rescue, volunteering & donations',i:'🤝',p:'Medium',t:'Volunteer & Donation Coordination',b:'Connects offers of help with open needs.',a:'Connect offers of help with open needs; vet organisations before promoting.',d:'Rescue work, volunteer offers and donation drives.'},
  sympathy_and_support:{n:'Sympathy & support',i:'💙',p:'Low',t:'Communications (monitor)',b:'Tracks public sentiment without using staff time.',a:'No dispatch needed. Track public sentiment.',d:'Prayers, condolences and messages of solidarity.'}
};
const RANK={Critical:0,High:1,Medium:2,Low:3,Info:4}, WEIGHT={Critical:100,High:75,Medium:50,Low:25,Info:5};
const WINDOW={Critical:'Immediate',High:'Within the hour',Medium:'Same shift',Low:'Batch review',Info:'No action'};
const REVIEW_BELOW=0.60, CLOSE_GAP=0.15;
const EX=['Please send boats, families are stuck on rooftops near the bridge #flood','Death toll rises to 233 after the earthquake, hundreds injured','We need drinking water and food in our village, nothing has reached us for 2 days','Roads washed away and power lines down across the district','Stay indoors and avoid the river banks, authorities warn of more rain','Thoughts and prayers with everyone affected, stay strong'];
const TR={rescue_volunteering_or_donation_effort:14891,other_relevant_information:8501,sympathy_and_support:6250,infrastructure_and_utility_damage:5715,injured_or_dead_people:5110,not_humanitarian:4407,caution_and_advice:3774,displaced_people_and_evacuations:2800,requests_or_urgent_needs:1833,missing_or_found_people:250};
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const meta=k=>C[k]||{n:k,i:'📨',p:'Info',t:'—',a:'',b:'',d:''};
const score=(k,p)=>Math.round(WEIGHT[meta(k).p]*p);
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000)};
const sleep=ms=>new Promise(r=>setTimeout(r,reduce?0:ms));
const copy=async t=>{try{await navigator.clipboard.writeText(t);toast('Copied')}catch{toast('Copy failed')}};
const download=(name,txt)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv'}));a.download=name;a.click()};
const csvq=s=>`"${String(s).replace(/"/g,'""')}"`;
async function api(path,body){
  let r;try{r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
  catch{throw new Error('Cannot reach the model server. Start it with: python main.py')}
  if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(typeof e.detail==='string'?e.detail:`Server error ${r.status}`)}return r.json();
}

/* ===== THEME + NAV ===== */
const root=document.documentElement;
root.dataset.theme=localStorage.getItem('rr-theme')||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');
$('#theme').onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';localStorage.setItem('rr-theme',root.dataset.theme)};
function go(p){$$('.page').forEach(e=>e.classList.toggle('active',e.id==='p-'+p));$$('.tab').forEach(t=>t.classList.toggle('active',t.dataset.go===p));scrollTo({top:0,behavior:reduce?'auto':'smooth'});p==='home'?radar.start():radar.stop()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b){e.preventDefault();go(b.dataset.go)}});
document.addEventListener('visibilitychange',()=>document.hidden?radar.stop():$('#p-home').classList.contains('active')&&radar.start());
$('#mq').innerHTML=[...Object.values(C),...Object.values(C)].map(c=>`<span>${c.i} ${c.n}</span>`).join('');
fetch(API+'/health').then(r=>r.json()).then(()=>{$('#apiState').innerHTML='<i class="dot"></i>Model online'}).catch(()=>{$('#apiState').innerHTML='<i class="dot off"></i>Model offline'});

/* ===== RADAR (decorative; pauses when hidden) ===== */
const radar=(function(){
  const cv=$('#radar'),x=cv.getContext('2d');let S,pings=[],on=false;
  const size=()=>{const r=cv.getBoundingClientRect();S=cv.width=cv.height=Math.max(1,r.width*devicePixelRatio)};
  const col=v=>getComputedStyle(root).getPropertyValue(v).trim();
  const draw=t=>{const c=S/2,R=c*.9,ang=t/1400%6.283;x.clearRect(0,0,S,S);
    x.strokeStyle=col('--line');x.lineWidth=1.2;for(let i=1;i<=4;i++){x.beginPath();x.arc(c,c,R*i/4,0,7);x.stroke()}
    x.beginPath();x.moveTo(c-R,c);x.lineTo(c+R,c);x.moveTo(c,c-R);x.lineTo(c,c+R);x.stroke();
    const g=x.createConicGradient(ang-1.2,c,c);g.addColorStop(0,'transparent');g.addColorStop(.19,col('--c1')+'66');g.addColorStop(.2,'transparent');x.fillStyle=g;x.beginPath();x.arc(c,c,R,0,7);x.fill();
    if(Math.random()<.025&&pings.length<9)pings.push({a:Math.random()*6.283,d:Math.sqrt(Math.random())*.85,t:0,c:['--crit','--high','--med','--low'][Math.random()*4|0]});
    pings=pings.filter(p=>(p.t+=.012)<1.6);
    pings.forEach(p=>{const px=c+Math.cos(p.a)*p.d*R,py=c+Math.sin(p.a)*p.d*R,k=col(p.c);x.fillStyle=k;x.globalAlpha=Math.max(0,1-p.t/1.6);x.beginPath();x.arc(px,py,S*.011,0,7);x.fill();x.strokeStyle=k;x.beginPath();x.arc(px,py,S*.011+p.t*S*.04,0,7);x.stroke();x.globalAlpha=1})};
  const loop=t=>{if(!on)return;draw(t);requestAnimationFrame(loop)};
  addEventListener('resize',()=>{size();if(!on)draw(0)});size();
  return{start(){if(on)return;on=true;size();reduce?draw(0):requestAnimationFrame(loop)},stop(){on=false}};
})();
radar.start();

/* ===== OVERVIEW: pipeline, stats, gallery ===== */
$('#pipe').innerHTML=[['Collect','Tweets from a file or an approved feed'],['Clean','Lowercase, remove URLs and symbols'],['Tokenise','Words become numbers (30,000-word vocabulary)'],['BiLSTM','Reads the tweet forwards and backwards'],['Classify','One of 10 humanitarian categories'],['Prioritise & route','Rules set urgency and owning team']].map(([a,b],i)=>`<div style="--i:${i}"><b>${a}</b>${b}</div>`).join('');
$('#gallery').innerHTML=Object.entries(C).map(([k,m])=>`<article class="cls glass" style="--k:var(--${m.p.toLowerCase()})"><div class="orb"><i></i><i></i><span>${m.i}</span></div><b>${m.n}</b><span class="pill ${m.p}">${m.p}</span><p>${m.d}</p><em>${TR[k].toLocaleString()} training tweets</em></article>`).join('');
function countUp(el,to,dec=2,suf='%'){if(reduce){el.textContent=to.toFixed(dec)+suf;return}const t0=performance.now();(function f(t){const k=Math.min(1,(t-t0)/1100),e=1-Math.pow(1-k,3);el.textContent=(to*e).toFixed(dec)+suf;if(k<1)requestAnimationFrame(f)})(t0)}
let M=null;
const pc=v=>v*100;
function renderStats(){
  const o=[['Training accuracy',M?.train?.accuracy],['Validation accuracy',M?.validation?.accuracy],['Test accuracy',M?.test?.accuracy]];
  $('#stats').innerHTML=o.map(([l,v])=>`<div class="stat glass"><small>${l}</small><b data-v="${v==null?'':pc(v)}">${v==null?'—':''}</b></div>`).join('')+`<div class="stat glass"><small>Model</small><b style="font-size:22px">BiLSTM</b></div><div class="stat glass"><small>Categories</small><b>10</b></div><div class="stat glass"><small>Training tweets</small><b>53,531</b></div>`;
  $$('#stats b[data-v]').forEach(b=>b.dataset.v!==''&&countUp(b,+b.dataset.v));
  $('#statNote').textContent=M?'Scores come from models/metrics.json, written when you ran final_model_selection.py. Accuracy is the share of tweets given the exact right label.':'Scores not available yet. Run final_model_selection.py to create models/metrics.json, then refresh.';
}
renderStats();
fetch(API+'/metrics').then(r=>r.ok?r.json():null).then(m=>{M=m;renderStats()}).catch(()=>{});

/* ===== TRIAGE ===== */
let cur=null;
$('#examples').innerHTML=EX.map((e,i)=>`<button data-i="${i}">${esc(e.slice(0,38))}…</button>`).join('');
$('#examples').onclick=e=>{const b=e.target.closest('button');if(b){$('#tw').value=EX[b.dataset.i];$('#go').click()}};
$('#clr').onclick=()=>{$('#tw').value='';setSt('')};
$('#tw').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('#go').click()});
$('#upl').onclick=()=>$('#txt').click();
$('#txt').onchange=async e=>{const f=e.target.files[0];if(!f)return;const t=(await f.text()).trim().split(/\r?\n/)[f.name.endsWith('.csv')?1:0]||'';$('#tw').value=t.replace(/^"|"$/g,'').slice(0,1000);e.target.value=''};
function setSt(m,err){const s=$('#st');s.textContent=m;s.classList.toggle('err',!!err)}
$('#go').onclick=async()=>{
  const text=$('#tw').value.trim();if(!text)return setSt('Paste a tweet first.',1);
  $('#go').disabled=true;setSt('Classifying…');
  try{const d=await api('/predict',{text});cur={text,d};show(d);addHist(text,d);setSt('')}
  catch(e){setSt(e.message,1)}finally{$('#go').disabled=false}
};
$$('.t2').forEach(b=>b.onclick=()=>{$$('.t2').forEach(x=>x.classList.toggle('active',x===b));$$('.tp').forEach(p=>p.classList.toggle('active',p.id==='t-'+b.dataset.t))});
$('#fix').innerHTML=Object.entries(C).map(([k,m])=>`<option value="${k}">${m.n}</option>`).join('');
function show(d){
  const k=d.predicted_class,m=meta(k),p=d.confidence,rev=p<REVIEW_BELOW,sc=score(k,p);
  const sorted=Object.entries(d.probabilities).sort((a,b)=>b[1]-a[1]);
  $('#pri').textContent=m.p==='Info'?'Info':m.p+' priority';$('#pri').className='pill '+m.p;
  $('#pname').textContent=m.n;$('#pconf').textContent=`${(p*100).toFixed(1)}% model confidence. A score, not a guarantee.`;
  $('#ric').textContent=m.i;$('#sc').textContent=sc+' / 100';
  $('#rt').textContent=m.t;$('#rv').textContent=rev?`Yes · under ${REVIEW_BELOW*100}% confidence`:'Not flagged. Still verify before dispatch.';
  $('#act').textContent='Suggested action: '+m.a;$('#bw').textContent=WINDOW[m.p];$('#bv').textContent=m.b;
  const cl=$('#close'),[k2,p2]=sorted[1];cl.hidden=!(p-p2<CLOSE_GAP);cl.textContent=`Close call: it also looks like “${meta(k2).n}” (${(p2*100).toFixed(1)}%). Ask a person to decide.`;
  const ents=[...new Set(cur.text.match(/[#@]\w+/g)||[])];$('#ents').innerHTML=ents.map(e=>`<span>${esc(e)}</span>`).join('');
  $('#dsp').textContent=`[${m.p.toUpperCase()}] To: ${m.t}\nCategory: ${m.n} (model confidence ${(p*100).toFixed(0)}%)\nTweet: “${cur.text}”\nAction: ${m.a}\nNote: model-generated and unverified. Confirm before dispatch.`;
  ['#cpy','#ok','#fix','#fixb','#why'].forEach(s=>$(s).disabled=false);$('#fix').value=k;$('#fbs').textContent='';$('#words').textContent='Word highlights show how much each word supported the predicted label.';
  const r=$('#res');r.classList.remove('reveal');void r.offsetWidth;r.classList.add('reveal');
  const g=$('#prog');g.style.transition='none';g.style.strokeDashoffset=276.46;void g.getBoundingClientRect();g.style.transition='';g.style.strokeDashoffset=276.46*(1-p);
  $('#scb').style.width=sc+'%';
  $('#bars').innerHTML=sorted.map(([c,v],i)=>`<div class="brow ${i?'':'top'}" style="--bc:var(--${meta(c).p.toLowerCase()})"><span title="${esc(meta(c).n)}">${esc(meta(c).n)}</span><div class="bar"><i data-w="${v*100}"></i></div><span>${(v*100).toFixed(1)}%</span></div>`).join('');
  $$('#bars i').forEach((el,i)=>setTimeout(()=>el.style.width=Math.max(.6,+el.dataset.w)+'%',reduce?0:i*70+80));
}
$('#cpy').onclick=()=>copy($('#dsp').textContent);
$('#why').onclick=async()=>{
  if(!cur)return;$('#why').disabled=true;$('#words').textContent='Testing each word…';
  try{const d=await api('/explain',{text:cur.text});const mx=Math.max(...d.words.map(w=>Math.abs(w.impact)),1e-6);
    $('#words').innerHTML=d.words.map((w,i)=>{const s=Math.max(0,w.impact)/mx;return `<span class="w" style="animation-delay:${i*25}ms;background:color-mix(in srgb,var(--c1) ${Math.round(s*70)}%,transparent)" title="impact ${(w.impact*100).toFixed(1)} pts"><b>${esc(w.word)}</b></span>`}).join('')+'<p class="placeholder" style="width:100%;margin-top:6px">Brighter = removing the word lowers the predicted label more. A hint, not a full explanation.</p>'}
  catch(e){$('#words').textContent=e.message}finally{$('#why').disabled=false}
};
/* feedback loop */
const FK='rr-fb',gF=()=>{try{return JSON.parse(localStorage.getItem(FK))||[]}catch{return[]}};
function saveFb(label){if(!cur)return;const f=gF();f.push({t:cur.text,y:label,p:cur.d.predicted_class});localStorage.setItem(FK,JSON.stringify(f));$('#fbs').textContent=`Saved. ${f.length} reviewed tweet${f.length>1?'s':''} stored in this browser.`}
$('#ok').onclick=()=>saveFb(cur.d.predicted_class);$('#fixb').onclick=()=>saveFb($('#fix').value);
$('#fbx').onclick=()=>{const f=gF();if(!f.length)return toast('No feedback saved yet');download('reviewed_tweets.csv',['tweet_text,class_label,model_prediction',...f.map(r=>[csvq(r.t),r.y,r.p].join(','))].join('\n'))};
/* history */
const HK='rr-hist',gH=()=>{try{return JSON.parse(localStorage.getItem(HK))||[]}catch{return[]}};
function addHist(text,d){const h=gH();h.unshift({text,d});localStorage.setItem(HK,JSON.stringify(h.slice(0,8)));rH()}
function rH(){const h=gH();$('#hist').innerHTML=h.length?h.map((e,i)=>`<div class="hi" data-i="${i}"><span class="pill ${meta(e.d.predicted_class).p}">${meta(e.d.predicted_class).p}</span><span>${esc(e.text)}</span><span>${(e.d.confidence*100).toFixed(0)}%</span></div>`).join(''):'<p class="placeholder">Nothing yet. Your last 8 triaged tweets show here, saved in this browser only.</p>'}
$('#hist').onclick=e=>{const r=e.target.closest('.hi');if(!r)return;const h=gH()[r.dataset.i];$('#tw').value=h.text;cur=h;show(h.d)};
$('#clrH').onclick=()=>{localStorage.removeItem(HK);rH()};rH();

/* ===== STREAM DESK ===== */
let rows=[],res=[],meta2={total:0};
function parseCSV(t){const o=[];let r=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];
  if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}
  else if(c=='"')q=true;else if(c==','){r.push(f);f=''}else if(c=='\n'||c=='\r'){if(c=='\r'&&t[i+1]=='\n')i++;r.push(f);f='';if(r.some(x=>x))o.push(r);r=[]}else f+=c}
  if(f||r.length){r.push(f);o.push(r)}return o}
const dkey=t=>t.toLowerCase().replace(/^rt\s+@\w+:?\s*/,'').replace(/http\S+|www\S+/g,' ').replace(/[^a-z\s]/g,' ').replace(/\s+/g,' ').trim();
$('#pick').onclick=()=>$('#csv').click();
function ready(){$('#runS').disabled=!(rows.length||$('#paste').value.trim())}
$('#paste').oninput=ready;
$('#csv').onchange=async e=>{const f=e.target.files[0];if(!f)return;
  const t=parseCSV(await f.text()),h=(t[0]||[]).map(x=>x.trim().toLowerCase()),ti=h.indexOf('tweet_text'),li=h.indexOf('class_label');
  if(ti<0)return sSt('This CSV needs a "tweet_text" column.',1);
  rows=t.slice(1).filter(r=>r[ti]&&r[ti].trim()).map(r=>({text:r[ti].trim(),label:li>=0?r[li]?.trim():null}));
  sSt(`${f.name}: ${rows.length.toLocaleString()} tweets found${li>=0?', with labels':''}.`);ready()};
function sSt(m,err){const s=$('#sst');s.textContent=m;s.classList.toggle('err',!!err)}
$('#runS').onclick=async()=>{
  const pasted=$('#paste').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(text=>({text,label:null}));
  const use=(pasted.length?pasted:rows).slice(0,+$('#lim').value);if(!use.length)return;
  const groups=new Map();use.forEach(r=>{const k=dkey(r.text)||r.text;const g=groups.get(k);g?(g.n++,g.members.push(r)):groups.set(k,{...r,n:1,members:[r]})});
  const uniq=[...groups.values()];$('#runS').disabled=true;res=[];$('#queue').innerHTML='';$('#exp').disabled=true;$('#briefc').hidden=true;let skipped=0;
  try{for(let i=0;i<uniq.length;i+=50){sSt(`Classifying ${Math.min(i+50,uniq.length)} of ${uniq.length} unique tweets…`);
      const out=await api('/predict_batch',{texts:uniq.slice(i,i+50).map(r=>r.text)});
      out.results.forEach((d,j)=>{const g=uniq[i+j];if(!d){skipped+=g.n;return}res.push({...g,k:d.predicted_class,p:d.confidence})})}
    meta2={total:use.length,unique:uniq.length,skipped,all:use};
    await replay();brief();sSt(`Done. ${use.length} tweets → ${uniq.length} unique reports${skipped?`, ${skipped} had no usable words`:''}.`);$('#exp').disabled=false}
  catch(e){sSt(e.message,1)}finally{$('#runS').disabled=false}
};
async function replay(){
  const q=$('#queue');q.innerHTML='';const shown=[],delay=Math.max(12,Math.min(110,3000/Math.max(1,res.length)));
  for(const r of res){shown.push(r);const m=meta(r.k),sc=score(r.k,r.p),el=document.createElement('div');
    el.className='q'+(m.p=='Critical'?' crit':'');el.dataset.p=m.p;el.dataset.rank=-sc-r.p;
    el.innerHTML=`<span class="pill ${m.p}">${m.p}</span><div><b>${m.i} ${esc(m.n)}</b><p>${esc(r.text)}</p></div><div class="tr">Score ${sc}<br>${(r.p*100).toFixed(0)}%${r.p<REVIEW_BELOW?' · <span class="rv">review</span>':''}${r.n>1?`<br><span class="dup">×${r.n} similar</span>`:''}${r.label?`<br>${r.label==r.k?'✓ matches label':'≠ '+esc(meta(r.label).n)}`:''}</div>`;
    const at=[...q.children].find(s=>+s.dataset.rank>+el.dataset.rank);at?q.insertBefore(el,at):q.appendChild(el);
    if(!reduce||shown.length==res.length){kp(shown);mix(shown)}await sleep(delay)}
  kp(shown);mix(shown);
}
const W=a=>a.reduce((s,r)=>s+r.n,0);
function kp(s){const crit=W(s.filter(r=>meta(r.k).p=='Critical')),v=s.filter(r=>r.p<REVIEW_BELOW).length,L=s.filter(r=>r.label),m=L.filter(r=>r.label==r.k).length;
  $('#kpis').innerHTML=`<div class="kpi glass"><small>Tweets processed</small><b>${W(s)}</b></div><div class="kpi glass"><small>Unique reports</small><b>${s.length}</b></div><div class="kpi glass k-crit"><small>Critical priority</small><b>${crit}</b></div><div class="kpi glass k-rev"><small>Unique reports needing review</small><b>${v}</b></div>${L.length?`<div class="kpi glass"><small>Agree with file's labels</small><b>${(m/L.length*100).toFixed(0)}%</b></div>`:''}`}
function mix(s){const t={};s.forEach(r=>t[r.k]=(t[r.k]||0)+r.n);const tot=W(s),e=Object.entries(t).sort((a,b)=>b[1]-a[1]);
  $('#mix').innerHTML=e.map(([k,v],i)=>`<div class="brow ${i?'':'top'}" style="--bc:var(--${meta(k).p.toLowerCase()})"><span>${esc(meta(k).n)}</span><div class="bar"><i style="width:${v/tot*100}%"></i></div><span>${v}</span></div>`).join('')}
function brief(){
  const cnt=p=>W(res.filter(r=>meta(r.k).p==p)),cat={};res.filter(r=>meta(r.k).p=='Critical').forEach(r=>cat[r.k]=(cat[r.k]||0)+r.n);
  const top=Object.entries(cat).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>`${meta(k).n} (${v})`).join(', ')||'none';
  const tags={};meta2.all.forEach(r=>(r.text.match(/#\w+/g)||[]).forEach(h=>{h=h.toLowerCase();tags[h]=(tags[h]||0)+1}));const tt=Object.entries(tags).sort((a,b)=>b[1]-a[1]).slice(0,10);
  const txt=`SITUATION BRIEF · ${new Date().toLocaleString()}\n${meta2.total} tweets analysed, ${meta2.unique} unique reports.\nCritical: ${cnt('Critical')} (most common: ${top}).\nHigh: ${cnt('High')} · Medium: ${cnt('Medium')} · Low: ${cnt('Low')} · Info: ${cnt('Info')}.\nUnique reports flagged for human review: ${res.filter(r=>r.p<REVIEW_BELOW).length}.\nNote: model-generated from tweets. Verify before acting.`;
  $('#brief').textContent=txt;$('#tags').innerHTML=tt.map(([h,n])=>`<button class="mini" style="margin:0" disabled>${esc(h)} · ${n}</button>`).join('');$('#briefc').hidden=false;$('#cb').onclick=()=>copy(txt);
}
$('#fp').onclick=e=>{const b=e.target.closest('button');if(!b)return;$$('#fp button').forEach(x=>x.classList.toggle('on',x===b));$('#queue').dataset.f=b.dataset.f};
$('#exp').onclick=()=>{const L=['tweet_text,predicted_class,priority,urgency_score,route_to,confidence,similar_tweets,needs_review'];[...res].sort((a,b)=>score(b.k,b.p)-score(a.k,a.p)).forEach(r=>L.push([csvq(r.text),r.k,meta(r.k).p,score(r.k,r.p),csvq(meta(r.k).t),r.p.toFixed(4),r.n,r.p<REVIEW_BELOW].join(',')));download('triaged_tweets.csv',L.join('\n'))};
