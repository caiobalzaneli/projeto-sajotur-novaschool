const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
// Uso: node extrai.js <pasta slides/fonte> <saida layout.json> [pasta das fontes]
const fonte = process.argv[2];
const deck = JSON.parse(fs.readFileSync(path.join(fonte,'deck.json'),'utf8'));
const css = fs.readFileSync(path.join(fonte,'deck.css'),'utf8');
// Fontes opcionais: pasta com os .woff2 do Space Grotesk (pacote @fontsource/space-grotesk)
const pastaFontes = process.argv[4] || '';
const f = p => 'file://' + path.resolve(pastaFontes, p);
const extra = `
@font-face{font-family:'Space Grotesk';font-weight:400;src:url(${f('space-grotesk-latin-400-normal.woff2')})}
@font-face{font-family:'Space Grotesk';font-weight:600;src:url(${f('space-grotesk-latin-600-normal.woff2')})}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
section{width:1920px;height:1080px;box-sizing:border-box;position:relative}
aside{display:none} *{animation:none!important}
x-shape[kind=arrow-right]{display:block;clip-path:polygon(0 30%,55% 30%,55% 0,100% 50%,55% 100%,55% 70%,0 70%)}
x-connector{position:absolute;left:0;top:0;width:0;height:0;overflow:visible;display:block;border:0!important}`;
const poly = `
document.querySelectorAll('x-connector').forEach(c=>{
 const g=k=>parseFloat(c.getAttribute(k)); const x1=g('x1'),y1=g('y1'),x2=g('x2'),y2=g('y2');
 const cor=c.style.color||'#14213D'; const w=parseFloat(c.style.borderWidth)||3;
 const pts=c.getAttribute('route')==='hv'?[[x1,y1],[x2,y1],[x2,y2]]:c.getAttribute('route')==='vh'?[[x1,y1],[x1,y2],[x2,y2]]:[[x1,y1],[x2,y2]];
 const head=c.getAttribute('head')!=='none'; const id='m'+Math.random().toString(36).slice(2);
 c.innerHTML='<svg style="position:absolute;left:0;top:0;overflow:visible" width="1" height="1"><defs><marker id="'+id+'" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,0 L12,6 L0,12 z" fill="'+cor+'"/></marker></defs><polyline fill="none" stroke="'+cor+'" stroke-width="'+w+'" points="'+pts.map(p=>p.join(',')).join(' ')+'" '+(head?'marker-end="url(#'+id+')"':'')+'/></svg>';
});`;
const coleta = () => {
  const out = { fundo:null, formas:[], textos:[], linhas:[], setas:[], imagens:[] };
  const sec = document.querySelector('section');
  out.fundo = getComputedStyle(sec).backgroundColor;
  const R = e => e.getBoundingClientRect();
  const vis = c => c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
  const inline = n => n.nodeType===3 || (n.nodeType===1 && getComputedStyle(n).display==='inline' && n.tagName!=='X-CONNECTOR');
  const run = (n, st) => {
    let t = n.textContent.replace(/\s+/g,' ');
    if (st.textTransform==='uppercase') t = t.toUpperCase();
    return { t, font: st.fontFamily.split(',')[0].replace(/['"]/g,'').trim(), px: parseFloat(st.fontSize), bold: parseInt(st.fontWeight)>=600, cor: st.color };
  };
  const runsDe = el => { const rs=[]; const walk=(n)=>{ for (const c of n.childNodes){ if(c.nodeType===3){ if(c.textContent.length) rs.push(run(c,getComputedStyle(c.parentElement))); } else if(c.tagName==='BR') rs.push({br:true}); else if(c.nodeType===1) walk(c);} }; walk(el); return rs; };
  for (const el of sec.querySelectorAll('*')) {
    if (el.closest('aside') || el.tagName==='ASIDE') continue;
    const st = getComputedStyle(el), r = R(el);
    if (el.tagName==='IMG') { out.imagens.push({x:r.x,y:r.y,w:r.width,h:r.height,src:el.getAttribute('src')}); continue; }
    if (el.tagName==='X-SHAPE') { out.setas.push({x:r.x,y:r.y,w:r.width,h:r.height,cor:st.backgroundColor}); continue; }
    if (el.tagName==='X-CONNECTOR') {
      const pl = el.querySelector('polyline'); const pts = pl.getAttribute('points').split(' ').map(p=>p.split(',').map(Number));
      const h = el.getBoundingClientRect();
      out.linhas.push({pts:pts.map(([a,b])=>[a+h.x,b+h.y]), cor:pl.getAttribute('stroke'), w:+pl.getAttribute('stroke-width'), cabeca:pl.hasAttribute('marker-end')});
      continue;
    }
    if (el.closest('x-connector')) continue;
    const bw = ['Top','Right','Bottom','Left'].map(s=>parseFloat(st['border'+s+'Width'])||0);
    const bc = ['Top','Right','Bottom','Left'].map(s=>st['border'+s+'Color']);
    const uniforme = bw.every(w=>w===bw[0]) && bw[0]>0;
    if (vis(st.backgroundColor) || uniforme) {
      out.formas.push({x:r.x,y:r.y,w:r.width,h:r.height,fundo:vis(st.backgroundColor)?st.backgroundColor:null, borda:uniforme?{w:bw[0],cor:bc[0]}:null, raio:parseFloat(st.borderTopLeftRadius)||0});
    }
    if (!uniforme) bw.forEach((w,i)=>{ if(w>0){ const s=[ {x:r.x,y:r.y,w:r.width,h:w},{x:r.right-w,y:r.y,w:w,h:r.height},{x:r.x,y:r.bottom-w,w:r.width,h:w},{x:r.x,y:r.y,w:w,h:r.height}][i]; out.formas.push({...s,fundo:bc[i],borda:null,raio:0}); }});
    const kids=[...el.childNodes];
    const temTexto = el.textContent.trim().length>0;
    if (st.display!=='inline' && temTexto && kids.every(inline)) {
      const p = ['Top','Right','Bottom','Left'].map(s=>parseFloat(st['padding'+s])||0);
      // caixa justa do texto
      const rg=document.createRange(); rg.selectNodeContents(el); const tr=rg.getBoundingClientRect();
      const centroV = st.display==='flex' && st.alignItems==='center';
      out.textos.push({x:r.x+bw[3]+p[3], y:(centroV?r.y+bw[0]+p[0]:tr.y), w:r.width-bw[1]-bw[3]-p[1]-p[3], h:centroV?r.height-bw[0]-bw[2]-p[0]-p[2]:tr.height,
        alinh: st.display==='flex' ? ({center:'center','flex-end':'right'}[st.justifyContent]||st.textAlign) : st.textAlign, meio:centroV,
        lh: st.lineHeight==='normal'?null:parseFloat(st.lineHeight), esp: parseFloat(st.letterSpacing)||0, runs: runsDe(el)});
    } else if (st.display!=='inline') {
      for (const c of kids) if (c.nodeType===3 && c.textContent.trim()) { const rg=document.createRange(); rg.selectNodeContents(c); const tr=rg.getBoundingClientRect(); out.textos.push({x:tr.x,y:tr.y,w:tr.width+4,h:tr.height,alinh:'left',lh:parseFloat(st.lineHeight)||null,esp:0,runs:[run(c,st)]}); }
    }
  }
  out.notas = document.querySelector('aside')?.textContent.trim()||'';
  return out;
};
(async()=>{
 const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1920,height:1080}});
 const slides=[];
 for(const id of deck.order){
  const html=fs.readFileSync(path.join(fonte,'slides',id+'.html'),'utf8');
  await p.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${html}<script>${poly}</script></body></html>`,{waitUntil:'load'});
  await p.evaluate(()=>document.fonts.ready);
  const s = await p.evaluate(coleta);
  s.imagens.forEach(i => { i.src = path.resolve(fonte, i.src); });
  slides.push({id, ...s});
 }
 fs.writeFileSync(process.argv[3],JSON.stringify({title:deck.title,slides},null,1));
 await b.close();
})();
