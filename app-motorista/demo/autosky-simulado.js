'use strict';
// Auto.Sky SIMULADO, para demonstrar o robô sem mexer no sistema real.
// Imita o que o robô usa da tela "Ordem de Serviço Simplificada": tudo desenhado num canvas,
// Alt+I para incluir, campos na mesma ordem do Tab, Alt+G para gravar e Esc para sair sem gravar.
// Também responde no lugar da IA de visão (a "leitura da tela"), sem custo e sem internet.
//
// Uso:  node demo/autosky-simulado.js        (abre em http://localhost:5680)
// As OS gravadas ficam só na memória: fechar o simulador apaga tudo.

const http = require('node:http');

const PORTA = Number(process.env.PORTA_SIMULADOR || 5680);

// Estado atual da tela, enviado pela página a cada mudança e lido pela "IA de visão" simulada.
let estado = { tela: 'lista_os', numero: '', campos: {}, mensagem: '' };

const PAGINA = String.raw`<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Auto.Sky (simulado) - Web Access</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#0d4a73}canvas{display:block}</style></head>
<body><canvas id="JWTS_myCanvas" tabindex="0"></canvas>
<script>
'use strict';
const cv = document.getElementById('JWTS_myCanvas');
const cx = cv.getContext('2d');
const GARAGENS = ['GARAGEM CENTRAL', 'GARAGEM DEMO'];
const TIPOS = ['CORRETIVA', 'PREVENTIVA', 'PREDITIVA'];
const AREAS = ['BORRACHARIA', 'ELETRICA', 'FUNILARIA', 'LIMPEZA', 'LUBRIFICACAO', 'MANUTENÇÃO / SEGURANÇA', 'MECANICA', 'MONTAGEM/TORNEARIA'];
// Campos na ordem do Tab, com a posição dentro da janela da OS.
const CAMPOS = [
  { id: 'veiculo', rotulo: 'Veículo', x: 20, y: 82, w: 140, lista: true },
  { id: 'abertura', rotulo: 'Abertura', x: 180, y: 82, w: 160 },
  { id: 'fechamento', rotulo: 'Fechamento', x: 360, y: 82, w: 160 },
  { id: 'odometro', rotulo: 'Odômetro', x: 540, y: 82, w: 120 },
  { id: 'vala', rotulo: 'Vala', x: 680, y: 82, w: 80 },
  { id: 'garagem', rotulo: 'Garagem', x: 20, y: 142, w: 300, lista: true, opcoes: GARAGENS },
  { id: 'responsavel_codigo', rotulo: 'Responsável', x: 340, y: 142, w: 100, lista: true },
  { id: 'responsavel_nome', rotulo: '', x: 450, y: 142, w: 310, lista: true },
  { id: 'motorista_codigo', rotulo: 'Motorista', x: 20, y: 202, w: 100, lista: true },
  { id: 'motorista_nome', rotulo: '', x: 130, y: 202, w: 630, lista: true },
  { id: 'fiscal_codigo', rotulo: 'Fiscal', x: 20, y: 262, w: 100, lista: true },
  { id: 'fiscal_nome', rotulo: '', x: 130, y: 262, w: 630, lista: true },
  { id: 'tipo_manutencao', rotulo: 'Tipo de Manutenção', x: 20, y: 322, w: 280, lista: true, opcoes: TIPOS },
  { id: 'area', rotulo: 'Área', x: 320, y: 322, w: 280, lista: true, opcoes: AREAS },
  { id: 'previsao', rotulo: 'Previsão Liberação', x: 620, y: 322, w: 140 },
  { id: 'reclamacao', rotulo: 'Reclamação', x: 20, y: 382, w: 740, h: 76 },
  { id: 'observacoes', rotulo: 'Observações', x: 20, y: 482, w: 740, h: 64 },
];
const OBRIGATORIOS = [['veiculo', 'Veículo'], ['garagem', 'Garagem'], ['responsavel_codigo', 'Responsável'], ['tipo_manutencao', 'Tipo de Manutenção'], ['area', 'Área'], ['reclamacao', 'Reclamação']];
const JANELA = { w: 780, h: 600 };

let s = { tela: 'lista_os', numero: '', campos: {}, foco: 0, mensagem: '', proximo: 126100, gravadas: [] };

const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');

function enviar() {
  fetch('/estado', { method: 'POST', body: JSON.stringify({ tela: s.tela, numero: s.numero, campos: s.campos, mensagem: s.mensagem }) }).catch(() => {});
}

// ---------- Desenho ----------
function caixa(x, y, w, h, fundo, borda, largura = 1) {
  cx.fillStyle = fundo; cx.fillRect(x, y, w, h);
  cx.strokeStyle = borda; cx.lineWidth = largura; cx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function texto(t, x, y, { cor = '#1b1b1b', tam = 14, peso = '' } = {}) {
  cx.fillStyle = cor; cx.font = peso + ' ' + tam + 'px Segoe UI, Arial, sans-serif'; cx.fillText(t, x, y);
}
function quebrar(t, largura, maxLinhas) {
  const linhas = []; let atual = '';
  for (const p of String(t).split(' ')) {
    const teste = atual ? atual + ' ' + p : p;
    if (cx.measureText(teste).width > largura && atual) { linhas.push(atual); atual = p; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas.slice(0, maxLinhas);
}

function desenhar() {
  cv.width = innerWidth; cv.height = innerHeight;
  const W = cv.width, H = cv.height;
  cx.fillStyle = '#0d4a73'; cx.fillRect(0, 0, W, H);
  // Janela principal
  const mx = 20, my = 16, mw = W - 40, mh = H - 60;
  caixa(mx, my, mw, mh, '#ffffff', '#3b3b3b');
  caixa(mx, my, mw, 30, '#1f2b38', '#1f2b38');
  texto('Ordens de Serviço  ·  SIMULADOR PARA DEMONSTRAÇÃO (não é o sistema real)', mx + 14, my + 20, { cor: '#ffffff', tam: 15, peso: '600' });
  texto('Alt+I  Incluir', mx + 16, my + 60, { tam: 14, peso: '600', cor: '#0d4a73' });
  texto('OS gravadas nesta demonstração', mx + 16, my + 92, { tam: 15, peso: '600' });
  const cols = [['Nº OS', 0], ['Veículo', 90], ['Área', 180], ['Abertura', 400], ['Reclamação', 560]];
  caixa(mx + 16, my + 104, mw - 32, 26, '#e8ebef', '#c4c9cf');
  for (const [t, dx] of cols) texto(t, mx + 24 + dx, my + 122, { tam: 13, peso: '600' });
  s.gravadas.slice(-14).forEach((o, i) => {
    const y = my + 150 + i * 24;
    texto(o.numero, mx + 24, y, { tam: 13 });
    texto(o.campos.veiculo || '', mx + 114, y, { tam: 13 });
    texto(o.campos.area || '', mx + 204, y, { tam: 13 });
    texto(o.abertura, mx + 424, y, { tam: 13 });
    texto(quebrar(o.campos.reclamacao || '', mw - 620, 1)[0] || '', mx + 584, y, { tam: 13 });
  });
  if (!s.gravadas.length) texto('Nenhuma OS gravada ainda.', mx + 24, my + 152, { tam: 13, cor: '#6b7280' });
  // Barra de status
  caixa(0, H - 34, W, 34, '#1f2b38', '#1f2b38');
  texto('Usuário: DEMONSTRAÇÃO  |  Local: GARAGEM DEMO  |  Auto.Sky simulado', 16, H - 12, { cor: '#ffffff', tam: 13 });

  if (s.tela === 'os_simplificada') desenharOS(W, H);
  if (s.mensagem) desenharMensagem(W, H);
}

function desenharOS(W, H) {
  const x0 = Math.max(10, Math.round((W - JANELA.w) / 2)), y0 = Math.max(10, Math.round((H - 34 - JANELA.h) / 2));
  cx.shadowColor = 'rgba(0,0,0,.35)'; cx.shadowBlur = 18;
  caixa(x0, y0, JANELA.w, JANELA.h, '#f4f4f4', '#555');
  cx.shadowBlur = 0;
  caixa(x0, y0, JANELA.w, 30, '#ffffff', '#999');
  texto('Ordem de Serviço Simplificada - Nº ' + s.numero, x0 + 10, y0 + 20, { tam: 14, peso: '700' });
  texto('Dados Gerais', x0 + 16, y0 + 50, { tam: 13, peso: '600' });
  CAMPOS.forEach((c, i) => {
    const x = x0 + c.x, y = y0 + c.y, h = c.h || 24, focado = i === s.foco;
    if (c.rotulo) texto(c.rotulo, x, y - 6, { tam: 13 });
    caixa(x, y, c.w, h, '#ffffff', focado ? '#0078d4' : '#8a8a8a', focado ? 2 : 1);
    const valor = s.campos[c.id] || '';
    cx.font = '13px Segoe UI, Arial, sans-serif';
    const linhas = c.h ? quebrar(valor, c.w - 12, Math.floor((h - 6) / 17)) : [valor];
    linhas.forEach((l, k) => texto(l, x + 6, y + 17 + k * 17, { tam: 13 }));
    if (c.lista) texto('▾', x + c.w - 14, y + 16, { tam: 11, cor: '#555' });
    if (focado) { // cursor
      const ultima = linhas[linhas.length - 1] || '';
      cx.font = '13px Segoe UI, Arial, sans-serif';
      const cxp = x + 7 + cx.measureText(ultima).width;
      cx.fillStyle = '#000'; cx.fillRect(cxp, y + 5 + (linhas.length - 1) * 17, 1, 15);
    }
  });
  const by = y0 + JANELA.h - 44;
  [['Limpar', 400], ['Gravar  (Alt+G)', 510], ['Sair  (Esc)', 650]].forEach(([t, dx]) => {
    caixa(x0 + dx, by, t.length > 8 ? 130 : 100, 30, '#ffffff', '#8a8a8a');
    texto(t, x0 + dx + 12, by + 20, { tam: 13 });
  });
}

function desenharMensagem(W, H) {
  const w = 420, h = 150, x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
  cx.shadowColor = 'rgba(0,0,0,.4)'; cx.shadowBlur = 20;
  caixa(x, y, w, h, '#ffffff', '#555');
  cx.shadowBlur = 0;
  caixa(x, y, w, 28, '#f0f0f0', '#999');
  texto('Atenção', x + 10, y + 19, { tam: 13, peso: '600' });
  cx.font = '14px Segoe UI, Arial, sans-serif';
  quebrar(s.mensagem, w - 40, 3).forEach((l, i) => texto(l, x + 20, y + 58 + i * 20, { tam: 14 }));
  caixa(x + w - 110, y + h - 42, 90, 28, '#ffffff', '#0078d4', 2);
  texto('OK', x + w - 75, y + h - 23, { tam: 13 });
}

// ---------- Teclado ----------
function completar(c) {
  const valor = s.campos[c.id] || '';
  if (!c.opcoes || !valor) return;
  const achada = c.opcoes.find((o) => semAcento(o).startsWith(semAcento(valor)));
  s.campos[c.id] = achada || ''; // como uma lista de verdade: o que não existe na lista não fica
}

function aoSair(c) {
  completar(c);
  const v = s.campos[c.id] || '';
  if (c.id === 'veiculo' && v) {
    let h = 0; for (const ch of v) h = (h * 31 + ch.charCodeAt(0)) % 100000;
    s.campos.odometro = String(40000 + (h * 137) % 110000);
  }
  if (c.id === 'responsavel_codigo' && v) s.campos.responsavel_nome = 'RESPONSÁVEL DA OFICINA';
}

function gravar() {
  const falta = OBRIGATORIOS.find(([id]) => !(s.campos[id] || '').trim());
  if (falta) { s.mensagem = 'Informe o campo ' + falta[1] + '.'; return; }
  s.gravadas.push({ numero: s.numero, campos: { ...s.campos }, abertura: s.campos.abertura });
  s.tela = 'lista_os'; s.numero = ''; s.campos = {};
}

addEventListener('keydown', (e) => {
  const tecla = e.key;
  if (s.mensagem) { // caixa de mensagem: Enter, Esc ou espaço fecham
    if (tecla === 'Enter' || tecla === 'Escape' || tecla === ' ') { s.mensagem = ''; e.preventDefault(); desenhar(); enviar(); }
    return;
  }
  if (s.tela === 'lista_os') {
    if (e.altKey && tecla.toLowerCase() === 'i') {
      e.preventDefault();
      s.tela = 'os_simplificada'; s.numero = String(s.proximo++); s.foco = 0;
      s.campos = { abertura: agora(), odometro: '0' };
      desenhar(); enviar();
    }
    return;
  }
  e.preventDefault();
  const c = CAMPOS[s.foco];
  if (e.altKey && tecla.toLowerCase() === 'g') { aoSair(c); gravar(); }
  else if (tecla === 'Escape') { s.tela = 'lista_os'; s.numero = ''; s.campos = {}; } // sai sem gravar: o número fica perdido
  else if (tecla === 'Tab') { aoSair(c); s.foco = (s.foco + (e.shiftKey ? CAMPOS.length - 1 : 1)) % CAMPOS.length; }
  else if (tecla === 'Backspace') s.campos[c.id] = (s.campos[c.id] || '').slice(0, -1);
  else if (tecla.length === 1 && !e.ctrlKey && !e.altKey) s.campos[c.id] = (s.campos[c.id] || '') + (c.lista ? tecla.toUpperCase() : tecla);
  else return;
  desenhar(); enviar();
});
addEventListener('resize', desenhar);
desenhar(); enviar();
cv.focus();
</script></body></html>`;

// "IA de visão" simulada: lê o estado que a página mandou, no mesmo formato da IA de verdade.
function lerTela() {
  const c = estado.campos || {};
  const aberta = estado.tela === 'os_simplificada';
  return {
    tela: estado.tela,
    numero_os: aberta ? estado.numero : '',
    mensagem: estado.mensagem || '',
    campos: aberta ? {
      veiculo: c.veiculo || '', garagem: c.garagem || '', responsavel_codigo: c.responsavel_codigo || '',
      tipo_manutencao: c.tipo_manutencao || '', area: c.area || '', reclamacao: String(c.reclamacao || '').slice(0, 60),
    } : {},
  };
}

const servidor = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; if (corpo.length > 1e6) req.destroy(); });
  req.on('end', () => {
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && (url === '/' || url === '/software/html5.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(PAGINA);
    }
    if (req.method === 'POST' && url === '/estado') {
      try { estado = JSON.parse(corpo); } catch { /* ignora */ }
      res.writeHead(204);
      return res.end();
    }
    if (req.method === 'GET' && url === '/estado') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(estado));
    }
    if (req.method === 'POST' && url.endsWith('/chat/completions')) {
      const leitura = lerTela();
      console.log(`[simulador] leitura da tela: ${leitura.tela}${leitura.numero_os ? ` (OS ${leitura.numero_os})` : ''}${leitura.mensagem ? ` · mensagem: ${leitura.mensagem}` : ''}`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(leitura) } }] }));
    }
    res.writeHead(404);
    res.end();
  });
});

if (require.main === module) {
  servidor.listen(PORTA, '127.0.0.1', () => {
    console.log(`Auto.Sky SIMULADO em http://localhost:${PORTA}/software/html5.html`);
    console.log(`Leitura da tela simulada em http://localhost:${PORTA}/api/v1/chat/completions`);
    console.log('Feche esta janela para encerrar (as OS gravadas são apagadas).');
  });
}

module.exports = { servidor, lerTela: () => lerTela() };
