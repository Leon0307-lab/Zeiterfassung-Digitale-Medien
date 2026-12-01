'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const main=$('#main'),dlg=$('#dlg');
let view='clock',arg=null,period=null,review=null,camStop=null;
const ls=(k,v)=>v===undefined?localStorage.getItem('az_'+k):localStorage.setItem('az_'+k,v);
const cfg=()=>Store.get('settings');
const cats=()=>cfg().cats;
const color=n=>{const i=cats().indexOf(n);return COLORS[(i<0?5:i)%COLORS.length]};
const catOpts=v=>[...new Set([...cats(),v].filter(Boolean))].map(c=>`<option ${c===v?'selected':''}>${esc(c)}</option>`).join('');
const sessions=()=>Store.all('session').sort((a,b)=>a.events[0].t-b.events[0].t);
const open=()=>sessions().filter(s=>['running','paused','review'].includes(s.status));
const protocols=()=>Store.all('protocol').sort((a,b)=>b.signedAt-a.signedAt);
const newer=p=>protocols().find(q=>q.replaces===p.number);
const currentShifts=()=>{const best=new Map();for(const p of protocols().filter(p=>p.type==='shift')){const o=best.get(p.sessionId);if(!o||p.version>o.version||(p.version===o.version&&p.signedAt>o.signedAt))best.set(p.sessionId,p)}return [...best.values()].sort((a,b)=>a.start-b.start)};
const saveSession=s=>Store.put('session',s.id,s);
const photo=id=>Store.get(id)?.data;
const say=(msg)=>new Promise(ok=>{dlg.innerHTML=`<p>${esc(msg)}</p><div class="actions"><button class="pri">OK</button></div>`;dlg.querySelector('button').onclick=()=>{dlg.close();ok()};dlg.showModal()});
const ask=(msg)=>new Promise(ok=>{dlg.innerHTML=`<p>${esc(msg)}</p><div class="actions"><button value="">Abbrechen</button><button class="pri" value="1">Ja</button></div>`;dlg.querySelectorAll('button').forEach(b=>b.onclick=()=>{dlg.close();ok(!!b.value)});dlg.showModal()});
dlg.addEventListener('cancel',e=>e.preventDefault());

const NAV=[['clock','Erfassen'],['protocols','Protokolle'],['month','Monat'],['stats','Statistik'],['search','Suchen'],['settings','Einstellungen']];
function go(v,a=null){camStop?.();view=v;arg=a;render();scrollTo(0,0)}
function render(){
  $('#banner').innerHTML='';
  if(!cfg()){$('#nav').innerHTML='';return setup()}
  $('#nav').innerHTML=NAV.map(([k,n])=>`<button data-v="${k}" class="${view===k?'on':''}">${n}</button>`).join('');
  $$('#nav button').forEach(b=>b.onclick=()=>go(b.dataset.v));
  if(!ls('device'))return deviceSetup();
  ({clock,review:reviewView,protocols:listView,detail,month,stats:statsView,search,settings})[view]();
}
/* ---------- Ersteinrichtung ---------- */
const deviceField=()=>`<label>Gerätekürzel (je Gerät verschieden, z. B. IPAD, LAPTOP, PC)<input id="dev" maxlength="8" value="${esc(ls('device')||'')}"></label>`;
function readDevice(){const d=$('#dev').value.trim().toUpperCase();if(!/^[A-Z0-9]{1,8}$/.test(d))throw new Error('Gerätekürzel: 1–8 Buchstaben oder Zahlen.');ls('device',d)}
const loginBox=()=>Sync.user?`<p>Angemeldet als ${esc(Sync.user.email)}</p><button id="logout">Abmelden</button>`:`<div class="row"><label>E-Mail<input id="mail" type="email" autocomplete="username"></label><label>Firebase-Passwort<input id="pw" type="password" autocomplete="current-password"></label><button id="login">Anmelden</button></div>`;
function bindLogin(){
  if($('#login'))$('#login').onclick=async()=>{try{await Sync.login($('#mail').value,$('#pw').value);setTimeout(render,1500)}catch(e){say('Anmeldung fehlgeschlagen: '+e.message)}};
  if($('#logout'))$('#logout').onclick=async()=>{await Sync.logout();render()};
}
function deviceSetup(){main.innerHTML=`<div class="card"><h2>Dieses Gerät benennen</h2>${deviceField()}<button class="pri" id="ok">Speichern</button></div>`;$('#ok').onclick=()=>{try{readDevice();render()}catch(e){say(e.message)}}}
function setup(){
  main.innerHTML=(window.FIREBASE_CONFIG?`<div class="card"><h2>Schon auf einem anderen Gerät eingerichtet?</h2><p class="mut">Zuerst anmelden. Deine Daten und deine PIN werden dann geladen.</p>${loginBox()}</div>`:'')+
  `<div class="card"><h2>Neu einrichten</h2><label>Name<input id="name" autocomplete="name"></label><label>Mitarbeiternummer (A–Z, 0–9, Minus, Klammern)<input id="emp" placeholder="z. B. EMP-DE-0000" autocapitalize="characters"></label>${deviceField()}
  <div class="row"><label>PIN (6 Ziffern)<input id="p1" type="password" inputmode="numeric" maxlength="6"></label><label>PIN wiederholen<input id="p2" type="password" inputmode="numeric" maxlength="6"></label></div><button class="pri" id="create">Einrichten</button></div>`;
  bindLogin();
  $('#create').onclick=async()=>{try{
    if(Sync.user&&!await ask('In der Cloud wurden (noch) keine Einstellungen gefunden. Wirklich neu einrichten?'))return;
    const name=$('#name').value.trim(),emp=$('#emp').value.trim().toUpperCase(),pin=$('#p1').value;
    if(!name)throw new Error('Name fehlt.');if(!/^[A-Z0-9()\-]{3,24}$/.test(emp))throw new Error('Mitarbeiternummer: 3–24 Zeichen, nur A–Z, 0–9, Minus und Klammern.');
    if(!/^\d{6}$/.test(pin)||pin!==$('#p2').value)throw new Error('PIN: genau 6 Ziffern, zweimal gleich.');
    readDevice();const salt=uid()+uid();
    await Store.put('settings','settings',{name,emp,salt,pin:await pinHash(pin,salt),cats:DEF_CATS,weekH:40,maxH:10,pauseH:4.5});render();
  }catch(e){say(e.message)}};
}
/* ---------- Stempeluhr ---------- */
const lastAct=s=>[...s.events].reverse().find(e=>e.cat)||{cat:cats()[0],text:''};
const clockStr=ms=>{const t=Math.max(0,Math.floor(ms/1000));return pad2(Math.floor(t/3600))+':'+pad2(Math.floor(t/60)%60)+':'+pad2(t%60)};
async function addEvent(id,type,extra={}){const s=structuredClone(Store.get(id));s.events.push({type,t:floorMin(Date.now()),...extra});s.status=type==='pause'?'paused':'running';await saveSession(s);render()}
function clock(){
  const all=open(),s=all.find(s=>s.status!=='review');
  const pending=all.filter(s=>s.status==='review').map(s=>`<div class="card warn">Schicht vom ${dmy(s.events[0].t)} ist noch nicht unterschrieben. <button class="pri" data-r="${s.id}">Einteilen &amp; unterschreiben</button></div>`).join('');
  const week=stats(currentShifts().filter(p=>p.start>=monday(Date.now()))).work,goal=cfg().weekH*3600000;
  const form=a=>`<div class="row"><label>Kategorie<select id="cat">${catOpts(a.cat)}</select></label><label style="flex:3">Was machst du?<input id="txt" placeholder="optional"></label></div>`;
  main.innerHTML=pending+(!s?`<div class="card"><div class="big">00:00:00</div><p class="mut" style="text-align:center">Keine laufende Schicht</p>${form({cat:cats()[0]})}<div class="actions"><button class="pri" id="start">▶ Starten</button></div></div>`
  :`<div class="card"><p style="text-align:center"><b class="${s.status==='paused'?'bad':'ok'}">${s.status==='paused'?'⏸ Pause':'● Arbeit läuft'}</b> · Start ${dmy(s.events[0].t)} ${hm(s.events[0].t)} · Gerät ${esc(s.device)}</p><div class="big" id="timer"></div><p class="mut" style="text-align:center" id="sub"></p>
   <div class="actions">${s.status==='paused'?'<button class="pri" id="resume">▶ Weiter</button>':'<button id="pause">⏸ Pause</button>'}<button class="bad" id="end">■ Beenden</button></div></div>
   <div class="card"><h2>Notiz / Tätigkeitswechsel</h2>${form(lastAct(s))}<button id="note">Ab jetzt eintragen</button><div class="scroll"><table>${s.events.map(e=>`<tr><td>${hm(e.t)}</td><td>${{start:'Start',pause:'Pause',resume:'Weiter',note:'Wechsel'}[e.type]||e.type}</td><td>${esc([e.cat,e.text].filter(Boolean).join(' · '))}</td></tr>`).join('')}</table></div><button class="ghost bad" id="discard">Schicht verwerfen</button></div>`)+
  `<div class="card"><h2>Wochenziel</h2><progress max="${goal||1}" value="${week}" style="width:100%;height:18px"></progress><p>${dur(week)} von ${dur(goal)} unterschrieben</p></div>`;
  $$('[data-r]').forEach(b=>b.onclick=()=>startReview(b.dataset.r));
  if($('#start'))$('#start').onclick=async e=>{e.target.disabled=true;const id='s-'+uid();await saveSession({id,device:ls('device'),status:'running',events:[{type:'start',t:floorMin(Date.now()),cat:$('#cat').value,text:$('#txt').value.trim()}]});render()};
  if(!s)return;
  if($('#pause'))$('#pause').onclick=()=>addEvent(s.id,'pause');
  if($('#resume'))$('#resume').onclick=()=>addEvent(s.id,'resume');
  $('#note').onclick=()=>{const text=$('#txt').value.trim();if(!text)return say('Bitte kurz eintragen, was du machst.');addEvent(s.id,'note',{cat:$('#cat').value,text}).then(()=>{if(s.status==='paused')say('Notiz gespeichert. Die Pause läuft weiter.')})};
  $('#discard').onclick=async()=>{if(await ask('Diese Schicht wirklich verwerfen? Sie erscheint in keinem Protokoll.')){await saveSession({...s,status:'discarded'});render()}};
  $('#end').onclick=()=>endDialog(s.id);
  tick();
}
function tick(){
  if(view!=='clock'||!cfg())return;const s=open().find(s=>s.status!=='review');if(!s||!$('#timer'))return;
  const now=Date.now(),{work,pause}=intervals(s,now);
  $('#timer').textContent=clockStr(total(work));$('#sub').textContent='Pause gesamt: '+clockStr(total(pause));
  const msgs=[],c=cfg(),last=work.at(-1);
  if(now-s.events[0].t>c.maxH*3600000)msgs.push('Die Schicht läuft seit über '+c.maxH+' Stunden. Beenden vergessen? Beim Beenden kannst du die Uhrzeit korrigieren.');
  if(s.status==='running'&&last&&now-last.from>c.pauseH*3600000)msgs.push('Du arbeitest seit über '+c.pauseH+' Stunden ohne Pause.');
  const html=msgs.map(m=>`<div class="card warn">${m}</div>`).join('');if($('#banner').innerHTML!==html)$('#banner').innerHTML=html;
}
setInterval(tick,1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();Sync.push()}});
const localInput=t=>dayKey(t)+'T'+hm(t);
function endDialog(id){
  const s=Store.get(id),now=floorMin(Date.now()),last=s.events.at(-1).t;
  dlg.innerHTML=`<h2>Schicht beenden</h2><label>Ende (nur ändern, falls vergessen)<input type="datetime-local" id="endt" value="${localInput(now)}" min="${localInput(last)}" max="${localInput(now)}"></label><div class="actions"><button id="no">Abbrechen</button><button class="pri" id="yes">Beenden</button></div>`;
  $('#no').onclick=()=>dlg.close();
  $('#yes').onclick=async()=>{const t=new Date($('#endt').value).getTime();dlg.close();
    if(!(t>=last&&t<=Date.now()))return say('Das Ende muss zwischen '+dmy(last)+' '+hm(last)+' und jetzt liegen.');
    const x=structuredClone(Store.get(id));x.events.push({type:'end',t});
    if(!intervals(x,0).work.length)return say('Noch keine volle Minute Arbeitszeit. Warte kurz oder verwirf die Schicht.');
    x.status='review';if(now-t>=MIN)x.endNote='Ende manuell auf '+dmy(t)+' '+hm(t)+' gesetzt (erfasst '+dmy(now)+' '+hm(now)+')';
    x.draft=draftSegments(x);await saveSession(x);startReview(id)};
  dlg.showModal();
}
/* ---------- Einteilen ---------- */
function startReview(id){const s=Store.get(id),{work,pause}=intervals(s,0);review={sessionId:id,work,pause,start:s.events[0].t,end:s.events.at(-1).t,endNote:s.endNote,segments:structuredClone(s.draft||draftSegments(s))};go('review')}
function startCorrection(p){review={...structuredClone({sessionId:p.sessionId,work:p.work,pause:p.pause,start:p.start,end:p.end,endNote:p.endNote,segments:p.segments}),base:p,reason:''};go('review')}
function keepDraft(){if(review.base)return;saveSession({...Store.get(review.sessionId),draft:structuredClone(review.segments)})}
async function shrink(file){const img=await createImageBitmap(file),k=Math.min(1,1100/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.72)}
function reviewView(){
  if(!review)return go('clock');const r=review,segs=r.segments;
  const endOf=i=>r.work.find(w=>segs[i].from>=w.from&&segs[i].from<w.to).to;
  main.innerHTML=`<div class="card"><h2>${r.base?'Korrektur zu '+esc(r.base.number):'Was hast du gemacht?'}</h2><p class="mut">${dmy(r.start)} ${hm(r.start)} – ${hm(r.end)} · Arbeit ${dur(total(r.work))} · Pause ${dur(total(r.pause))}<br>„Teilen“ trennt einen Abschnitt. Die „Bis“-Zeit verschiebt automatisch den Beginn des nächsten.</p>
  ${r.base?`<label>Korrekturgrund (Pflicht)<input id="reason" value="${esc(r.reason)}"></label>`:''}
  ${segs.map((s,i)=>{const last=s.to===endOf(i);return `<div class="seg" data-i="${i}"><div class="row"><label>Von<input value="${hm(s.from)}" disabled></label><label>Bis<input type="time" class="to" value="${hm(s.to)}" ${last?'disabled':''}></label><label style="flex:2">Kategorie<select class="cat">${catOpts(s.cat)}</select></label></div>
   <label>Tätigkeit (${dmy(s.from)}, ${dur(s.to-s.from)})<textarea class="text">${esc(s.text)}</textarea></label><div class="row"><button class="split" ${s.to-s.from<2*MIN?'disabled':''}>✂ Teilen</button>${i&&segs[i-1].to===s.from&&r.work.some(w=>s.from>w.from&&s.from<w.to)?'<button class="join">⤒ Mit vorherigem verbinden</button>':''}<label>Foto anhängen<input type="file" accept="image/*" class="file"></label></div>
   <div class="thumbs">${s.photos.map(id=>`<img src="${photo(id)||''}" data-p="${id}" title="Zum Entfernen antippen" alt="Foto">`).join('')}</div></div>`}).join('')}
  <div class="actions"><button id="later">Später</button><button class="pri" id="sign">Weiter zur Unterschrift</button></div></div>`;
  if($('#reason'))$('#reason').oninput=e=>r.reason=e.target.value;
  $$('.seg').forEach(el=>{const i=+el.dataset.i,s=segs[i],q=c=>el.querySelector(c),done=()=>{keepDraft();render()};
    q('.text').oninput=e=>s.text=e.target.value;q('.text').onchange=keepDraft;
    q('.cat').onchange=e=>{s.cat=e.target.value;keepDraft()};
    q('.to').onchange=e=>{const [h,m]=e.target.value.split(':').map(Number),d=new Date(s.from);d.setHours(h,m,0,0);if(d<=s.from)d.setDate(d.getDate()+1);
      const n=segs[i+1],t=d.getTime();if(!(t<n.to)){say('Die Zeit muss nach '+hm(s.from)+' und vor '+hm(n.to)+' liegen.').then(render);return}s.to=n.from=t;done()};
    q('.split').onclick=()=>{const mid=floorMin((s.from+s.to)/2);segs.splice(i+1,0,{from:mid,to:s.to,cat:s.cat,text:'',photos:[]});s.to=mid;done()};
    if(q('.join'))q('.join').onclick=()=>{const p=segs[i-1];p.to=s.to;p.text=[p.text,s.text].filter(Boolean).join('; ');p.photos.push(...s.photos);segs.splice(i,1);done()};
    q('.file').onchange=async e=>{try{const data=await shrink(e.target.files[0]);if(data.length>900000)throw new Error('zu groß');const id='f-'+uid();await Store.put('photo',id,{data});s.photos.push(id);done()}catch(x){say('Foto konnte nicht gespeichert werden: '+x.message)}};
    el.querySelectorAll('[data-p]').forEach(img=>img.onclick=async()=>{if(await ask('Foto aus diesem Abschnitt entfernen?')){s.photos=s.photos.filter(p=>p!==img.dataset.p);done()}});
  });
  $('#later').onclick=()=>{keepDraft();go('clock')};
  $('#sign').onclick=()=>{const err=checkSegments(segs,r.work)||(r.base&&!r.reason.trim()?'Bitte einen Korrekturgrund angeben.':null);if(err)return say(err);keepDraft();
    signDialog(r.base?'Korrektur unterschreiben':'Schicht unterschreiben',async sig=>{
      const base=r.base,root=base?base.number.replace(/-V\d+$/,''):null;
      if(base&&newer(base))throw new Error('Zu diesem Protokoll gibt es bereits eine neuere Version.');
      if(!base&&currentShifts().some(p=>p.sessionId===r.sessionId))throw new Error('Diese Schicht wurde bereits unterschrieben.');
      const version=base?base.version+1:1;
      const p=await finalize({type:'shift',number:base?root+'-V'+version:nextNumber('ZP',r.start),version,replaces:base?.number,reason:base?r.reason.trim():undefined,sessionId:r.sessionId,start:r.start,end:r.end,endNote:r.endNote,work:r.work,pause:r.pause,segments:segs},sig);
      if(!base)await saveSession({...Store.get(r.sessionId),status:'signed'});
      review=null;go('detail',p.number)});
  };
}
function nextNumber(prefix,t){const d=new Date(t),head=prefix+'-'+d.getFullYear()+pad2(d.getMonth()+1)+'-'+ls('device')+'-';
  const n=Math.max(0,...protocols().filter(p=>p.number.startsWith(head)).map(p=>parseInt(p.number.slice(head.length),10)));return head+String(n+1).padStart(3,'0')}
async function finalize(core,sig){
  const c=cfg(),p=JSON.parse(JSON.stringify({...core,name:c.name,emp:c.emp,device:ls('device'),signedAt:Date.now(),...sig}));
  p.hash=await sha(canon(p));await Store.put('protocol',p.number,p);return p;
}
/* ---------- Unterschrift + PIN ---------- */
function sigPad(c){let down=false,len=0,last;const x=c.getContext('2d');c.width=700;c.height=210;x.lineWidth=3;x.lineCap='round';x.strokeStyle='#0a1a3a';
  const pos=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*700/r.width,(e.clientY-r.top)*210/r.height]};
  c.onpointerdown=e=>{down=true;last=pos(e);c.setPointerCapture(e.pointerId)};c.onpointerup=c.onpointercancel=()=>down=false;
  c.onpointermove=e=>{if(!down)return;const p=pos(e);x.beginPath();x.moveTo(...last);x.lineTo(...p);x.stroke();len+=Math.hypot(p[0]-last[0],p[1]-last[1]);last=p};
  return {ok:()=>len>150,data:()=>c.toDataURL('image/png'),clear(){x.clearRect(0,0,700,210);len=0}}}
function signDialog(title,done){
  let pin='',busy=false;
  dlg.innerHTML=`<h2>${title}</h2><label>Mitarbeiternummer<input id="semp" autocapitalize="characters" autocomplete="off"></label>
  <label>Unterschrift</label><canvas class="sig" id="s1"></canvas><button id="c1">Löschen</button>
  <details><summary>Gegenzeichnen (optional)</summary><label>Name<input id="cname"></label><canvas class="sig" id="s2"></canvas><button id="c2">Löschen</button></details>
  <h3>PIN</h3><div class="dots" id="dots"></div><div class="pad">${[1,2,3,4,5,6,7,8,9,'⌫',0,'C'].map(k=>`<button data-k="${k}">${k}</button>`).join('')}</div><p class="bad" id="err" role="alert"></p>
  <div class="actions"><button id="no">Abbrechen</button><button class="pri" id="yes">Verbindlich bestätigen</button></div>`;
  const a=sigPad($('#s1')),b=sigPad($('#s2'));$('#c1').onclick=a.clear;$('#c2').onclick=b.clear;
  const dots=()=>$('#dots').textContent='●'.repeat(pin.length)+'○'.repeat(6-pin.length);dots();
  dlg.querySelectorAll('[data-k]').forEach(k=>k.onclick=()=>{const v=k.dataset.k;pin=v==='⌫'?pin.slice(0,-1):v==='C'?'':(pin+v).slice(0,6);dots()});
  $('#no').onclick=()=>dlg.close();
  $('#yes').onclick=async()=>{if(busy)return;busy=true;const err=m=>{$('#err').textContent=m;busy=false};
    const c=cfg(),wait=+ls('lock')-Date.now();
    if(wait>0)return err('Gesperrt. Noch '+Math.ceil(wait/1000)+' Sekunden warten.');
    if($('#semp').value.trim().toUpperCase()!==c.emp)return err('Mitarbeiternummer stimmt nicht.');
    if(!a.ok())return err('Bitte unterschreiben.');
    const name=$('#cname').value.trim();if(!!name!==b.ok())return err('Gegenzeichnung: Name und Unterschrift angeben oder beides leer lassen.');
    if(pin.length!==6)return err('PIN hat 6 Ziffern.');
    if(await pinHash(pin,c.salt)!==c.pin){const f=+ls('fails')+1;ls('fails',f>=5?0:f);if(f>=5)ls('lock',Date.now()+60000);pin='';dots();return err(f>=5?'5 Fehlversuche – 60 Sekunden gesperrt.':'PIN falsch.')}
    ls('fails',0);
    const sig={signature:a.data(),counter:name?{name,signature:b.data()}:undefined};
    try{await done(sig);if(dlg.open&&$('#yes'))dlg.close()}catch(e){err(e.message)}
  };
  dlg.showModal();
}
/* ---------- Protokolle ---------- */
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
const pdfFor=async p=>buildPDF(p,{logo:await (await fetch('logo.jpg')).arrayBuffer(),color,photo});
function csv(list,name){const q=v=>{v=String(v??'');if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
  const rows=[['Protokoll','Datum','Von','Bis','Minuten','Kategorie','Tätigkeit'],...list.flatMap(p=>p.segments.map(s=>[p.number,dmy(s.from),hm(s.from),hm(s.to),(s.to-s.from)/MIN,s.cat,s.text]))];
  download(name,'﻿'+rows.map(r=>r.map(q).join(';')).join('\r\n'),'text/csv;charset=utf-8')}
const row=p=>`<tr><td><b>${esc(p.number)}</b>${newer(p)?'<br><small>ersetzt</small>':''}</td><td>${p.type==='month'?'Monat '+esc(p.period):'Schicht '+dmy(p.start)}</td><td>${dur(stats(p.type==='month'?p.shifts:[p]).work)}</td><td><button data-o="${esc(p.number)}">Öffnen</button></td></tr>`;
const bindOpen=()=>$$('[data-o]').forEach(b=>b.onclick=()=>go('detail',b.dataset.o));
function listView(){const l=protocols();main.innerHTML=`<div class="card"><h2>Unterschriebene Protokolle</h2>${l.length?`<div class="scroll"><table>${l.map(row).join('')}</table></div><button id="csv">Alle Schichten als CSV</button>`:'<p class="mut">Noch keine Protokolle.</p>'}</div>`;bindOpen();if($('#csv'))$('#csv').onclick=()=>csv(currentShifts(),'zeiterfassung.csv')}
function detail(){
  const p=Store.get(arg);if(!p)return go('protocols');const shifts=p.type==='month'?p.shifts:[p],st=stats(shifts),n=newer(p);
  main.innerHTML=`<div class="card"><h2>${esc(p.number)}</h2>${barcodeSVG(p.number)}<p>${esc(p.name)} · ${esc(p.emp)}<br>Arbeit ${dur(st.work)} · Pause ${dur(st.pause)} · unterschrieben ${dmy(p.signedAt)} ${hm(p.signedAt)}${p.reason?'<br>Korrekturgrund: '+esc(p.reason):''}</p>
  ${n?`<p class="bad">Ersetzt durch ${esc(n.number)}</p>`:''}<div class="actions"><button class="pri" id="pdf">⬇ PDF herunterladen</button><button id="print">Öffnen / Drucken</button>${p.type==='shift'&&!n?'<button id="fix">Korrigieren (neue Version)</button>':''}<button id="csv">CSV</button></div><p class="mut">Drucken mit „100 %“ bzw. „Tatsächliche Größe“, sonst verschieben sich die Faltmarken. <span id="chk"></span></p></div>
  <div class="card scroll"><table>${shifts.flatMap(x=>x.segments).map(s=>`<tr><td>${dmy(s.from)}<br>${hm(s.from)}–${hm(s.to)}</td><td>${esc(s.cat)}</td><td>${esc(s.text)}</td></tr>`).join('')}</table></div>`;
  const {hash,...rest}=p;sha(canon(rest)).then(h=>{if($('#chk'))$('#chk').textContent=h===hash?'Prüfsumme: unverändert ✔':'Prüfsumme stimmt NICHT – Daten wurden verändert!'});
  const fail=e=>say('PDF-Fehler: '+e.message);
  $('#pdf').onclick=()=>pdfFor(p).then(b=>download(p.number+'.pdf',b,'application/pdf')).catch(fail);
  $('#print').onclick=()=>{const w=window.open('','_blank');pdfFor(p).then(b=>{const u=URL.createObjectURL(new Blob([b],{type:'application/pdf'}));if(w)w.location=u;else download(p.number+'.pdf',b,'application/pdf')}).catch(fail)};
  if($('#fix'))$('#fix').onclick=()=>startCorrection(p);$('#csv').onclick=()=>csv(shifts,p.number+'.csv');
}
const monthName=k=>new Date(k+'-15').toLocaleDateString('de-DE',{month:'long',year:'numeric'});
const thisMonth=()=>dayKey(Date.now()).slice(0,7);
const monthDays=k=>{const [y,m]=k.split('-').map(Number);return dayRange(new Date(y,m-1,1),new Date(y,m,0))};
function month(){
  const k=period||thisMonth(),list=currentShifts().filter(p=>dayKey(p.start).startsWith(k)),st=stats(list),days=monthDays(k),soll=target(days,cfg().weekH);
  const unsigned=open().filter(s=>dayKey(s.events[0].t).startsWith(k)).length,old=protocols().filter(p=>p.type==='month'&&p.month===k);
  main.innerHTML=`<div class="card"><h2>Monatsprotokoll</h2><label>Monat<input type="month" id="m" value="${k}"></label><p>${list.length} Schicht(en) · ${dur(st.work)} Arbeit · Soll ${dur(soll)} (Mo–Fr, ohne Feiertagsabzug)</p>${unsigned?`<p class="bad">${unsigned} Schicht(en) dieses Monats sind noch nicht unterschrieben und fehlen.</p>`:''}${k>=thisMonth()?'<p class="mut">Der Monat ist noch nicht vorbei.</p>':''}
  <button class="pri" id="make" ${list.length?'':'disabled'}>Unterschreiben &amp; erstellen</button></div>${old.length?`<div class="card scroll"><table>${old.map(row).join('')}</table></div>`:''}`;
  $('#m').onchange=e=>{period=e.target.value||null;render()};bindOpen();
  $('#make').onclick=()=>signDialog('Monatsprotokoll '+monthName(k),async sig=>{
    const [y,m]=k.split('-').map(Number);
    const shifts=list.map(({signature,counter,...s})=>({...s,counter:counter?{name:counter.name}:undefined}));
    const p=await finalize({type:'month',month:k,period:monthName(k),version:1,number:nextNumber('ZM',new Date(y,m-1,15)),shifts,days,target:soll},sig);go('detail',p.number)});
}
/* ---------- Statistik ---------- */
function barSVG(rows,col='#0b63d6',line){const max=Math.max(3600000,line||0,...rows.map(r=>r[1])),w=640/rows.length;
  return `<svg viewBox="0 0 680 200" role="img">${[0,.5,1].map(f=>`<line x1="38" x2="680" y1="${170-f*150}" y2="${170-f*150}" stroke="var(--line)"/><text x="0" y="${174-f*150}">${(max*f/3600000).toFixed(1)}h</text>`).join('')}
  ${rows.map(([l,v],i)=>`<rect x="${40+i*w+w*.15}" y="${170-v/max*150}" width="${Math.min(w*.7,60)}" height="${v/max*150}" rx="2" fill="${col}"><title>${esc(l)}: ${dur(v)}</title></rect>${rows.length<=10||i%3===0?`<text x="${40+i*w+w*.15}" y="188">${esc(l)}</text>`:''}`).join('')}
  ${line?`<line x1="38" x2="680" y1="${170-line/max*150}" y2="${170-line/max*150}" stroke="#ef4444" stroke-dasharray="6 4"/>`:''}</svg>`}
function donut(rows){const sum=rows.reduce((a,r)=>a+r[1],0);if(!sum)return '<p class="mut">Keine Daten.</p>';let off=25;
  return `<svg viewBox="0 0 42 42" style="max-width:220px;margin:auto">${rows.map(([n,v,c])=>{const q=v/sum*100,e=`<circle cx="21" cy="21" r="15.915" fill="none" stroke="${c}" stroke-width="7" stroke-dasharray="${q} ${100-q}" stroke-dashoffset="${off}"><title>${esc(n)}</title></circle>`;off-=q;return e}).join('')}</svg><div class="legend">${rows.map(([n,v,c])=>`<span><i style="background:${c}"></i>${esc(n)} ${dur(v)} (${Math.round(v/sum*100)} %)</span>`).join('')}</div>`}
function statsView(){
  const k=period||thisMonth(),all=currentShifts(),st=stats(all.filter(p=>dayKey(p.start).startsWith(k))),days=monthDays(k),soll=target(days,cfg().weekH),everything=stats(all);
  const weeks=[...Array(8)].map((_,i)=>{const d=new Date(monday(Date.now()));d.setDate(d.getDate()-7*(7-i));const e=new Date(d);e.setDate(e.getDate()+6);return [pad2(d.getDate())+'.'+pad2(d.getMonth()+1)+'.',dayRange(d,e).reduce((a,x)=>a+(everything.days[x]||0),0)]});
  const tile=(n,v)=>`<div class="tile"><small>${n}</small><b>${v}</b></div>`,worked=Object.keys(st.days).length;
  main.innerHTML=`<label>Monat<input type="month" id="m" value="${k}"></label><div class="tiles">${tile('Arbeit',dur(st.work))}${tile('Pause',dur(st.pause))}${tile('Schichten',st.count)}${tile('Ø pro Arbeitstag',dur(worked?st.work/worked:0))}${tile('Differenz zum Monats-Soll',(st.work>=soll?'+':'')+dur(st.work-soll))}</div>
  <div class="card"><h2>Stunden pro Tag</h2>${barSVG(days.map(d=>[d.slice(8)+'.',st.days[d]||0]))}</div>
  <div class="card"><h2>Kategorien</h2>${donut(st.cats.map(([n,v])=>[n,v,color(n)]))}</div>
  <div class="card"><h2>Arbeit / Pause</h2>${donut([['Arbeit',st.work,'#0b63d6'],['Pause',st.pause,'#f59e0b']])}</div>
  <div class="card"><h2>Wochenvergleich (letzte 8 Wochen)</h2>${barSVG(weeks,'#12a594',cfg().weekH*3600000)}<small>Rote Linie = Wochen-Soll</small></div>
  <div class="card"><h2>Soll / Ist im Monat</h2>${barSVG([['Soll',soll],['Ist',st.work]],'#15803d')}</div><p class="mut">Nur unterschriebene Schichten, je Schicht die neueste Version.</p>`;
  $('#m').onchange=e=>{period=e.target.value||null;render()};
}
/* ---------- Suche / Scanner ---------- */
function search(){
  main.innerHTML=`<div class="card"><h2>Protokoll finden</h2><p class="mut">Nummer eintippen oder mit USB-/Bluetooth-Scanner in das Feld scannen.</p><input id="q" placeholder="ZP-…" autocomplete="off"><div class="actions"><button id="cam">📷 Mit Kamera scannen</button></div><video id="v" playsinline muted hidden></video><div class="scroll"><table id="res"></table></div></div>`;
  const q=$('#q'),find=()=>{const t=q.value.trim().toUpperCase().replace(/ß/g,'-'),l=protocols().filter(p=>t&&p.number.includes(t));$('#res').innerHTML=l.map(row).join('')||(t?'<tr><td>Nichts gefunden.</td></tr>':'');bindOpen();return l};
  q.oninput=find;q.onkeydown=e=>{if(e.key==='Enter'){const l=find(),x=l.find(p=>p.number===q.value.trim().toUpperCase())||(l.length===1&&l[0]);if(x)go('detail',x.number)}};q.focus();
  $('#cam').onclick=async()=>{camStop?.();try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1920}}}),v=$('#v'),c=document.createElement('canvas');let on=true;
    camStop=()=>{on=false;stream.getTracks().forEach(t=>t.stop());camStop=null};v.hidden=false;v.srcObject=stream;await v.play();
    const loop=()=>{if(!on)return;if(v.videoWidth){c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(v,0,0);const t=decodeImage(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      if(t){camStop();if(Store.get(t))return go('detail',t);q.value=t;v.hidden=true;find();return}}setTimeout(loop,250)};loop();
  }catch(e){say('Kamera nicht verfügbar: '+e.message)}};
}
/* ---------- Einstellungen ---------- */
function settings(){
  const c=cfg();
  main.innerHTML=`<div class="card"><h2>Synchronisation</h2><p>${esc(Sync.state)}</p>${window.FIREBASE_CONFIG?loginBox():'<p class="mut">Trage deine Firebase-Daten in config.js ein (siehe README).</p>'}</div>
  <div class="card"><h2>Person &amp; Gerät</h2><label>Name<input id="name" value="${esc(c.name)}"></label><p class="mut">Mitarbeiternummer: ${esc(c.emp)}</p>${deviceField()}</div>
  <div class="card"><h2>Arbeit</h2><div class="row"><label>Soll-Stunden pro Woche<input id="weekH" type="number" min="0" max="80" step="0.5" value="${c.weekH}"></label><label>Warnung „Ende vergessen“ nach Std.<input id="maxH" type="number" min="1" max="24" value="${c.maxH}"></label><label>Pausenhinweis nach Std.<input id="pauseH" type="number" min="0.5" max="12" step="0.5" value="${c.pauseH}"></label></div>
  <label>Kategorien (eine pro Zeile)<textarea id="cats" rows="7">${esc(c.cats.join('\n'))}</textarea></label><button class="pri" id="save">Speichern</button></div>
  <div class="card"><h2>PIN ändern</h2><div class="row"><label>Alte PIN<input id="o" type="password" inputmode="numeric" maxlength="6"></label><label>Neue PIN<input id="n1" type="password" inputmode="numeric" maxlength="6"></label><label>Wiederholen<input id="n2" type="password" inputmode="numeric" maxlength="6"></label></div><button id="chg">PIN ändern</button></div>
  <div class="card"><h2>Backup</h2><div class="row"><button id="exp">⬇ Backup speichern</button><label>Backup einspielen<input type="file" id="imp" accept=".json"></label></div></div>`;
  bindLogin();
  $('#save').onclick=async()=>{try{readDevice();const list=[...new Set($('#cats').value.split('\n').map(s=>s.trim()).filter(Boolean))];if(!list.length)throw new Error('Mindestens eine Kategorie.');
    const num=id=>{const e=$('#'+id),v=+e.value;if(e.value===''||v<+e.min||v>+e.max)throw new Error('Ungültiger Wert bei den Stunden.');return v};
    await Store.put('settings','settings',{...cfg(),name:$('#name').value.trim()||c.name,weekH:num('weekH'),maxH:num('maxH'),pauseH:num('pauseH'),cats:list});say('Gespeichert.')}catch(e){say(e.message)}};
  $('#chg').onclick=async()=>{const x=cfg();if(+ls('lock')>Date.now())return say('Gesperrt, bitte 60 Sekunden warten.');
    if(await pinHash($('#o').value,x.salt)!==x.pin){const f=+ls('fails')+1;ls('fails',f>=5?0:f);if(f>=5)ls('lock',Date.now()+60000);return say('Alte PIN falsch.')}
    const n=$('#n1').value;if(!/^\d{6}$/.test(n)||n!==$('#n2').value)return say('Neue PIN: 6 Ziffern, zweimal gleich.');await Store.put('settings','settings',{...x,pin:await pinHash(n,x.salt)});ls('fails',0);say('PIN geändert.')};
  $('#exp').onclick=()=>download('zeit-backup-'+dayKey(Date.now())+'.json',JSON.stringify({app:'avdija-zeit',items:[...Store.items.values()]}),'application/json');
  $('#imp').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(j.app!=='avdija-zeit')throw new Error('Keine Backup-Datei dieser App.');let n=0;for(const i of j.items)if(await Store.merge({...i,dirty:true}))n++;Sync.push();await say(n+' Einträge übernommen.');render()}catch(x){say('Import fehlgeschlagen: '+x.message)}};
}
/* ---------- Start ---------- */
const theme=t=>document.documentElement.dataset.theme=t;
$('#themeBtn').onclick=()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';ls('theme',t);theme(t)};
theme(ls('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
/* Neu zeichnen nach Sync – aber nie während einer Eingabe */
Store.onchange=()=>{if(!dlg.open&&view!=='review'&&view!=='search'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))render()};
(async()=>{try{await Store.open()}catch(e){main.textContent='Speicher nicht verfügbar (privater Modus?): '+e.message;return}
  render();navigator.storage?.persist?.();
  if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js');
  await Sync.init();Store.onchange()})();
