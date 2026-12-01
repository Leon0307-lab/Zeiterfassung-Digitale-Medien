'use strict';
const COLORS=['#0b63d6','#12a594','#f59e0b','#8b5cf6','#ef4444','#64748b','#ec4899','#84cc16'];
const DEF_CATS=['IT-Support','Webentwicklung','Büro / Verwaltung','Lernen','Kundentermin','Sonstiges'];
const MIN=60000;
const floorMin=t=>Math.floor(t/MIN)*MIN;
const pad2=n=>String(n).padStart(2,'0');
const hm=t=>{const d=new Date(t);return pad2(d.getHours())+':'+pad2(d.getMinutes())};
const dmy=t=>{const d=new Date(t);return pad2(d.getDate())+'.'+pad2(d.getMonth()+1)+'.'+d.getFullYear()};
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())};
const dur=ms=>{const m=Math.round(Math.abs(ms)/MIN);return (ms<0&&m?'-':'')+Math.floor(m/60)+':'+pad2(m%60)+' h'};
const monday=t=>{const d=new Date(t);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d.getTime()};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* Arbeits- und Pausenintervalle aus den Ereignissen einer Sitzung */
function intervals(s,now){
  const work=[],pause=[];let t=s.events[0].t,mode='work';
  for(const e of s.events.slice(1)){
    if(e.type==='note')continue;
    if(e.t>t)(mode==='work'?work:pause).push({from:t,to:e.t});
    t=e.t;mode=e.type==='pause'?'pause':e.type==='resume'?'work':'end';
    if(mode==='end')break;
  }
  if(mode!=='end'&&now>t)(mode==='work'?work:pause).push({from:t,to:now});
  return {work,pause};
}
const total=list=>list.reduce((a,i)=>a+i.to-i.from,0);

/* Vorschlag für Abschnitte: Schnitt an jeder Notiz */
function draftSegments(s){
  const out=[];let cur={cat:s.events[0].cat,text:s.events[0].text||''};
  const notes=s.events.filter(e=>e.type==='note'||e.type==='resume'||e.type==='start');
  for(const w of intervals(s,0).work){
    for(const n of notes) if(n.type==='note'&&n.t<=w.from) cur={cat:n.cat,text:n.text};
    let from=w.from;
    for(const n of notes.filter(n=>n.type==='note'&&n.t>w.from&&n.t<w.to)){
      if(n.t>from){out.push({from,to:n.t,...cur,photos:[]});from=n.t}
      cur={cat:n.cat,text:n.text};
    }
    out.push({from,to:w.to,...cur,photos:[]});
  }
  return out;
}
/* Prüft, ob die Abschnitte die Arbeitszeit lückenlos abdecken */
function checkSegments(segs,work){
  let i=0;
  for(const w of work){
    let t=w.from;
    while(t<w.to){
      const s=segs[i++];
      if(!s||s.from!==t||s.to<=s.from||s.to>w.to)return 'Die Zeiten passen nicht lückenlos. Prüfe die Uhrzeiten.';
      if(!s.text.trim())return 'Bitte bei jedem Abschnitt eine Tätigkeit eintragen ('+hm(s.from)+'–'+hm(s.to)+').';
      t=s.to;
    }
  }
  return i===segs.length?null:'Es gibt überzählige Abschnitte.';
}
/* Statistik aus unterschriebenen Schichtprotokollen */
function stats(shifts){
  const days={},cats={};let work=0,pause=0;
  for(const p of shifts){
    for(const s of p.segments){const d=s.to-s.from,k=dayKey(s.from);days[k]=(days[k]||0)+d;cats[s.cat]=(cats[s.cat]||0)+d;work+=d}
    pause+=total(p.pause);
  }
  return {days,cats:Object.entries(cats).sort((a,b)=>b[1]-a[1]),work,pause,count:shifts.length};
}
/* Tagesliste für einen Zeitraum, inkl. leerer Tage */
function dayRange(from,to){const out=[],d=new Date(from);d.setHours(12,0,0,0);while(dayKey(d)<=dayKey(to)){out.push(dayKey(d));d.setDate(d.getDate()+1)}return out}
/* Soll: Wochenstunden / 5 je Werktag Mo–Fr (Feiertage werden nicht berücksichtigt) */
const target=(days,weekH)=>days.filter(k=>{const w=new Date(k+'T12:00').getDay();return w&&w<6}).length*weekH/5*3600000;
const canon=v=>Array.isArray(v)?'['+v.map(canon)+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+canon(v[k]))+'}':JSON.stringify(v);
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function pinHash(pin,salt){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:310000,hash:'SHA-256'},k,256));
}
