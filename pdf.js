'use strict';
async function buildPDF(p,ctx){
  const {PDFDocument,StandardFonts,rgb}=PDFLib;
  const doc=await PDFDocument.create(),F=await doc.embedFont(StandardFonts.Helvetica),B=await doc.embedFont(StandardFonts.HelveticaBold);
  const logo=await doc.embedJpg(ctx.logo);
  const mm=v=>v*72/25.4,W=595.28,H=841.89,L=mm(25),R=W-mm(15),CW=R-L,BOT=mm(22);
  const col=h=>rgb(...[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255));
  const ink=col('#111a27'),mut=col('#5b6878'),acc=col('#0b63d6'),line=col('#d8e0ea');
  const okChar=new Set(F.getCharacterSet());
  const clean=s=>[...String(s??'').replace(/\s+/g,' ').replace(/→/g,'->').replace(/[✓✔]/g,'(ok)')].map(c=>okChar.has(c.codePointAt(0))?c:'?').join('');
  let page,y;
  const text=(s,x,yy,o={})=>{const f=o.b?B:F,z=o.s||9.5;s=clean(s);if(o.right)x-=f.widthOfTextAtSize(s,z);page.drawText(s,{x,y:yy,size:z,font:f,color:o.c||ink})};
  const rule=(yy,x1=L,x2=R,c=line,t=.7)=>page.drawLine({start:{x:x1,y:yy},end:{x:x2,y:yy},color:c,thickness:t});
  const wrap=(s,w,z=9.5)=>{const out=[];let cur='';for(let word of clean(s).split(' ')){
      while(F.widthOfTextAtSize(word,z)>w){let n=word.length-1;while(n>1&&F.widthOfTextAtSize(word.slice(0,n),z)>w)n--;if(cur){out.push(cur);cur=''}out.push(word.slice(0,n));word=word.slice(n)}
      const t=cur?cur+' '+word:word;if(F.widthOfTextAtSize(t,z)>w){out.push(cur);cur=word}else cur=t}out.push(cur);return out};
  const newPage=()=>{
    page=doc.addPage([W,H]);
    /* DIN 5008 Form B: Faltmarken 105 / 210 mm, Lochmarke 148,5 mm */
    for(const [d,len] of [[105,5],[148.5,8],[210,5]])rule(H-mm(d),mm(4),mm(4+len),col('#000000'),.5);
    const lh=mm(21),lw=lh*logo.width/logo.height;page.drawImage(logo,{x:L,y:H-mm(8)-lh,width:lw,height:lh});
    /* Code 128 */
    const bars=code128(p.number),mods=bars.reduce((a,b)=>a+b,0),m=Math.min(mm(.33),mm(78)/mods);let x=R-mods*m;
    bars.forEach((w,i)=>{if(i%2===0)page.drawRectangle({x,y:H-mm(23),width:w*m,height:mm(13),color:rgb(0,0,0)});x+=w*m});
    text(p.number,R,H-mm(27.5),{b:true,s:10,right:true});
    rule(H-mm(31),L,R,acc,1.5);y=H-mm(38);
  };
  const need=h=>{if(y-h<BOT){newPage();return true}return false};
  const head=t=>{need(40);y-=8;text(t,L,y,{b:true,s:12,c:acc});y-=16};
  newPage();
  text(p.type==='month'?'Monatsprotokoll':'Tätigkeitsprotokoll (Schicht)',L,y,{b:true,s:17});y-=18;
  const shifts=p.type==='month'?p.shifts:[p],st=stats(shifts);
  const info=[['Protokollnummer',p.number+(p.version>1?'  (Version '+p.version+', ersetzt '+p.replaces+')':'')],
    ['Mitarbeiter',p.name+'  |  Nr. '+p.emp],
    ['Zeitraum',p.type==='month'?p.period+'  |  '+st.count+' Schicht(en)':dmy(p.start)+' '+hm(p.start)+' – '+dmy(p.end)+' '+hm(p.end)],
    ['Arbeitszeit',dur(st.work)+'   Pause: '+dur(st.pause)],['Erstellt',dmy(p.signedAt)+' '+hm(p.signedAt)+'  |  Gerät '+p.device]];
  if(p.target!=null)info.push(['Soll / Ist',dur(p.target)+' / '+dur(st.work)+'   Differenz '+(st.work>=p.target?'+':'')+dur(st.work-p.target)]);
  if(p.reason)info.push(['Korrekturgrund',p.reason]);
  if(p.endNote)info.push(['Ende nachgetragen',p.endNote]);
  for(const [k,v] of info){text(k,L,y,{c:mut});for(const l of wrap(v,CW-100)){text(l,L+100,y);y-=13}}
  /* Tabelle */
  head('Tätigkeiten');
  const header=()=>{[['Datum',0],['Von – Bis',58],['Dauer',130],['Kategorie',178],['Tätigkeit',278]].forEach(([t,x])=>text(t,L+x,y,{b:true,s:8.5,c:mut}));y-=5;rule(y);y-=12};
  header();
  for(const sh of shifts){
    for(const s of sh.segments){
      const t=wrap(s.text+(s.photos.length?' ['+s.photos.length+' Foto(s)]':''),CW-278,9),c=wrap(s.cat,94,9),n=Math.max(t.length,c.length);
      if(need(Math.min(n,4)*11+8))header();
      text(dmy(s.from),L,y,{s:9});text(hm(s.from)+' – '+hm(s.to),L+58,y,{s:9});text(dur(s.to-s.from),L+130,y,{s:9});
      for(let i=0;i<n;i++){if(i&&need(11))header();if(c[i])text(c[i],L+178,y,{s:9});if(t[i])text(t[i],L+278,y,{s:9});y-=11}
      y-=2;rule(y+6);y-=6;
    }
    if(p.type==='month'){need(14);text('Schichtprotokoll '+sh.number+(sh.counter?' (gegengezeichnet)':''),R,y,{s:7.5,c:mut,right:true});y-=14}
  }
  /* Statistik */
  need(230);head('Statistik');
  const keys=p.type==='month'?p.days:Object.keys(st.days).sort(),max=Math.max(3600000,...keys.map(k=>st.days[k]||0));
  text('Arbeitsstunden pro Tag',L,y,{b:true,s:9});y-=12;
  const ch=85,base=y-ch,gx=L+24,bw=(R-gx)/Math.max(keys.length,1),hMax=Math.ceil(max/3600000);
  for(let i=0;i<=2;i++){const yy=base+ch*i/2;rule(yy,gx,R);text((hMax*i/2).toLocaleString('de-DE')+' h',L,yy-3,{s:7,c:mut})}
  keys.forEach((k,i)=>{const h=(st.days[k]||0)/(hMax*3600000)*ch,w=Math.min(bw*.7,34),x=gx+i*bw+(bw-w)/2;
    if(h)page.drawRectangle({x,y:base,width:w,height:h,color:acc});
    if(keys.length<=10||i%2===0)text(k.slice(8)+'.'+(keys.length<=10?k.slice(5,7)+'.':''),x,base-10,{s:7,c:mut})});
  y=base-28;
  const bars=(title,rows)=>{need(20+rows.length*15);text(title,L,y,{b:true,s:9});y-=14;const m=Math.max(1,...rows.map(r=>r[1])),sum=rows.reduce((a,r)=>a+r[1],0)||1;
    for(const [n,v,c,share] of rows){need(15);text(wrap(n,115,8.5)[0],L,y,{s:8.5});page.drawRectangle({x:L+120,y:y-2,width:Math.max(.5,v/m*(CW-220)),height:9,color:col(c)});
      text(dur(v)+(share===false?'':'  '+Math.round(v/sum*100)+' %'),R,y,{s:8.5,right:true});y-=15}y-=8};
  bars('Verteilung nach Kategorie',st.cats.map(([n,v])=>[n,v,ctx.color(n)]));
  bars('Arbeit und Pause',[['Arbeit',st.work,'#0b63d6'],['Pause',st.pause,'#f59e0b']]);
  if(p.type==='month'){const wk={};for(const k of keys){const m=dmy(monday(new Date(k+'T12:00')));wk[m]=(wk[m]||0)+(st.days[k]||0)}
    bars('Wochenvergleich (nur Tage dieses Monats)',Object.entries(wk).map(([k,v])=>['Woche ab '+k,v,'#12a594',false]));
    if(p.target!=null)bars('Soll / Ist',[['Soll',p.target,'#64748b',false],['Ist',st.work,'#15803d',false]])}
  /* Unterschriften */
  need(150);head('Bestätigung');
  for(const l of wrap('Ich bestätige die Richtigkeit der Angaben. Bestätigt mit Mitarbeiternummer '+p.emp+', Unterschrift und PIN am '+dmy(p.signedAt)+' um '+hm(p.signedAt)+' Uhr.',CW)){text(l,L,y);y-=13}
  const sy=y-70,half=CW/2-12;
  const sig=async(d,x)=>{const i=await doc.embedPng(d),s=Math.min(half/i.width,60/i.height);page.drawImage(i,{x,y:sy+3,width:i.width*s,height:i.height*s})};
  await sig(p.signature,L);if(p.counter)await sig(p.counter.signature,L+half+24);
  rule(sy,L,L+half,ink);rule(sy,R-half,R,ink);
  text(p.name+' ('+p.emp+')',L,sy-12,{s:8.5});text('Gegenzeichnung'+(p.counter?': '+p.counter.name:' (Name, Datum)'),R-half,sy-12,{s:8.5});y=sy-30;
  need(30);text('Prüfsumme SHA-256 (Inhalt):',L,y,{s:7,c:mut});y-=10;text(p.hash,L,y,{s:7,c:mut});y-=14;
  /* Fotoanhang */
  let slot=0;
  for(const sh of shifts)for(const s of sh.segments)for(const id of s.photos){
    const d=ctx.photo(id);if(!d)continue;
    if(slot%4===0){newPage();head('Fotoanhang')}
    const img=await doc.embedJpg(d),bx=L+(slot%2)*(CW/2+5),by=y-(Math.floor(slot%4/2))*290,k=Math.min((CW/2-10)/img.width,250/img.height);
    page.drawImage(img,{x:bx,y:by-img.height*k,width:img.width*k,height:img.height*k});
    text(dmy(s.from)+' '+hm(s.from)+' – '+hm(s.to)+'  '+sh.number,bx,by-264,{s:7.5,c:mut});slot++;
  }
  const pages=doc.getPages();pages.forEach((pg,i)=>{page=pg;rule(mm(15));text('Avdija IT & Digitalservice  |  '+p.number,L,mm(10),{s:8,c:mut});text('Seite '+(i+1)+' von '+pages.length,R,mm(10),{s:8,c:mut,right:true})});
  doc.setTitle(p.number);
  return doc.save();
}
