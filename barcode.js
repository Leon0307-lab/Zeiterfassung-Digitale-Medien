'use strict';
/* Code 128 (Zeichensatz B): Erzeugen und Lesen */
const C128='212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
/* Balken/Lücken-Breiten in Modulen, beginnend mit Balken */
function code128(text){
  const v=[104,...[...text].map(c=>c.charCodeAt(0)-32)];
  v.push(v.reduce((a,x,i)=>a+x*(i||1),0)%103,106);
  return v.map(x=>C128[x]).join('').split('').map(Number);
}
function barcodeSVG(text){
  let x=10,r='';code128(text).forEach((w,i)=>{if(i%2===0)r+=`<rect x="${x}" width="${w}" height="50"/>`;x+=w});
  return `<svg viewBox="0 0 ${x+10} 50" style="background:#fff;max-width:360px" fill="#000">${r}</svg>`;
}
/* Liest eine Bildzeile (Graustufen). Rückgabe: Text oder null */
function decodeLine(g){
  const mid=(Math.min(...g)+Math.max(...g))/2,runs=[];let dark=g[0]<mid,n=0,first=dark;
  for(const p of g){const d=p<mid;if(d===dark)n++;else{runs.push(n);dark=d;n=1}}runs.push(n);
  const match=(s,len)=>{const part=runs.slice(s,s+len);if(part.length<len)return null;const sum=part.reduce((a,b)=>a+b),mod=len===7?13:11;
    let best=null,err=1.6;C128.forEach((p,i)=>{if(p.length!==len)return;const e=part.reduce((a,w,k)=>a+Math.abs(w*mod/sum-+p[k]),0);if(e<err){err=e;best=i}});return best};
  for(let s=first?0:1;s<runs.length-18;s+=2){
    if(match(s,6)!==104)continue;
    const v=[];let i=s+6;
    while(i<runs.length){if(match(i,7)===106){const c=v.pop();
        if(v.length&&v.reduce((a,x,k)=>a+x*(k+1),104)%103===c&&v.every(x=>x<95))return v.map(x=>String.fromCharCode(x+32)).join('');break}
      const x=match(i,6);if(x===null||x>102)break;v.push(x);i+=6}
  }
  return null;
}
function decodeImage(data,w,h){
  for(let k=1;k<16;k++){const y=Math.floor(h*k/16),g=new Array(w);
    for(let x=0;x<w;x++){const o=(y*w+x)*4;g[x]=data[o]*.3+data[o+1]*.6+data[o+2]*.1}
    const t=decodeLine(g)||decodeLine(g.reverse());if(t)return t}
  return null;
}
