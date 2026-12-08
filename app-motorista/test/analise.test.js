'use strict';
// Análise do relato pela IA, com um webhook do n8n simulado (nenhuma IA de verdade).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-ia-'));
process.env.DATA_DIR = dir;
process.env.PAINEL_PIN = '4321';
process.env.PYTHON = process.env.PYTHON || 'python3';
process.env.TRANSCRITOR_SCRIPT = path.join(__dirname, 'transcritor_falso.py');
process.env.ANALISE_MAX_RODADAS = '3';
process.env.ANALISE_WEBHOOK_TOKEN = 'segredo-de-teste';

// ---------- n8n simulado ----------
const pedidos = [];
let falharProxima = false;
let formato = 0; // alterna o jeito de responder, como nós diferentes do n8n fariam

function respostaIA(texto) {
  const respondeu = texto.includes('Perguntas já feitas');
  const final = texto.includes('análise final');
  const base = {
    coerente: !texto.includes('porta não fecha'),
    divergencia: texto.includes('porta não fecha') ? 'Marcou freio, mas descreveu a porta.' : '',
    categoria_sugerida: texto.includes('porta não fecha') ? 'porta' : 'freio',
    analise_mecanica: 'Pedal baixo com o ônibus puxando indica problema de regulagem ou vazamento no freio.',
    causas_provaveis: ['Lona gasta', 'Vazamento de ar'],
    inspecionar: ['Regulagem do freio', 'Vazamentos no circuito'],
    risco: 'alto',
    alerta_seguranca: 'Freio com pedal baixo: avaliar antes de liberar.',
    informacoes_os: { sistema: 'Freio', componente: 'Freio de serviço', localizacao: respondeu ? 'Roda dianteira direita' : '',
      sintoma: 'Pedal baixo, puxa para a direita', quando_ocorre: 'Ao frear', desde_quando: '', luzes_painel: '' },
    pendencias: respondeu ? [] : ['Qual roda'],
    perguntas: respondeu || final ? [] : [
      { pergunta: 'Em qual roda? Dianteira ou traseira? Lado do motorista ou da porta?', motivo: 'Localizar o freio' },
      { pergunta: 'Acendeu alguma luz no painel?', motivo: 'Alarme de ar' },
    ],
    completo_para_os: respondeu,
    resumo_os: 'Carro 134: freio com pedal baixo, puxando para a direita.',
  };
  return base;
}

const api = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    const pedido = JSON.parse(corpo);
    pedidos.push({ url: req.url, headers: req.headers, corpo: pedido });
    if (falharProxima) {
      falharProxima = false;
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'Workflow could not be started!' }));
    }
    const analise = respostaIA(pedido.pedido);
    const jeitos = [
      () => analise, // objeto direto
      () => ({ message: { role: 'assistant', content: JSON.stringify(analise) } }), // resposta do Ollama repassada
      () => [{ output: '```json\n' + JSON.stringify(analise) + '\n```' }], // nó de agente de IA
    ];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(jeitos[formato++ % jeitos.length]()));
  });
});

let servidor;
let base;
let cookie;

before(async () => {
  await new Promise((ok) => api.listen(0, '127.0.0.1', ok));
  process.env.ANALISE_WEBHOOK = `http://127.0.0.1:${api.address().port}/webhook/relato`;
  const { iniciar } = require('../server');
  servidor = await iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
  const login = await post('/api/painel/login', { pin: '4321' });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(() => {
  servidor.close();
  api.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function post(caminho, corpo) {
  return fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
}

async function esperar(fn, mensagem) {
  for (let i = 0; i < 100; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  throw new Error(mensagem);
}

const perguntasDe = (id, matricula = '1020') =>
  fetch(`${base}/api/relatos/${id}/perguntas?matricula=${matricula}`).then((r) => r.json());
const doPainel = async (id) =>
  (await (await fetch(base + '/api/painel/relatos', { headers: { cookie } })).json()).find((r) => r.id === id);

const ID = '6a1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
const relato = {
  id: ID,
  matricula: '1020',
  motorista: 'Fulano de Teste',
  veiculo: '134',
  categoria: 'freio',
  podeSeguir: true,
  descricao: '',
  criadoEm: new Date().toISOString(),
  audio: { mime: 'audio/webm', data: Buffer.from('audio-falso').toString('base64') },
};

test('analisa depois da transcrição e pergunta o que falta ao motorista', async () => {
  assert.equal((await post('/api/relatos', relato)).status, 201);
  const p = await esperar(async () => { const x = await perguntasDe(ID); return x.situacao === 'perguntas' && x; }, 'sem perguntas');
  assert.equal(p.rodada.numero, 1);
  assert.equal(p.rodada.perguntas.length, 2);
  assert.match(p.rodada.perguntas[0], /Em qual roda/);
  assert.equal(p.respostaPorAudio, true);

  // Só texto vai para o webhook: transcrição sim; nome, matrícula e áudio não.
  const enviado = pedidos[0];
  assert.equal(enviado.url, '/webhook/relato');
  assert.equal(enviado.headers.authorization, 'Bearer segredo-de-teste');
  assert.match(enviado.corpo.instrucoes, /mecânico chefe/);
  assert.equal(enviado.corpo.esquema.type, 'object');
  assert.equal(enviado.corpo.rodada, 1);
  assert.equal(enviado.corpo.max_rodadas, 3);
  const texto = enviado.corpo.pedido;
  assert.match(texto, /Pedal do freio baixo/);
  assert.match(texto, /Freio \(item de segurança\)/);
  assert.doesNotMatch(JSON.stringify(enviado.corpo), /Fulano|1020|audio-falso|YXVkaW8tZmFsc28/);

  // Outro motorista não vê as perguntas
  assert.equal((await fetch(`${base}/api/relatos/${ID}/perguntas?matricula=9999`)).status, 404);

  // "Meus relatos" avisa que há pergunta
  const meus = await (await fetch(`${base}/api/relatos?matricula=1020`)).json();
  assert.equal(meus[0].perguntasPendentes, true);

  // Painel mostra a análise e as perguntas
  const r = await doPainel(ID);
  assert.equal(r.analise_status, 'perguntas');
  assert.equal(r.analise.risco, 'alto');
  assert.equal(r.rodadas.length, 1);
  assert.equal(r.rodadas[0].respostas, null);
});

test('o motorista responde (texto e áudio) e o relato fica pronto para a OS', async () => {
  const vazio = await post(`/api/relatos/${ID}/respostas`, { matricula: '1020', numero: 1, respostas: ['', ''] });
  assert.equal(vazio.status, 400);

  const resp = await post(`/api/relatos/${ID}/respostas`, {
    matricula: '1020', numero: 1, respostas: ['Dianteira, lado da porta', 'Não sei'],
    audio: { mime: 'audio/webm', data: Buffer.from('resposta-falsa').toString('base64') },
  });
  assert.equal(resp.status, 201);
  // reenvio da mesma resposta não duplica
  const repetida = await post(`/api/relatos/${ID}/respostas`, { matricula: '1020', numero: 1, respostas: ['x', 'y'] });
  assert.equal((await repetida.json()).repetido, true);

  const pronto = await esperar(async () => { const x = await perguntasDe(ID); return x.situacao === 'completa' && x; }, 'análise não terminou');
  assert.equal(pronto.rodada, null);

  const segundo = pedidos.at(-1).corpo.pedido;
  assert.match(segundo, /Resposta escrita: Dianteira, lado da porta/);
  assert.match(segundo, /Resposta em áudio \(transcrita\)/);

  const r = await doPainel(ID);
  assert.equal(r.analise_status, 'completa');
  assert.equal(r.analise.completo_para_os, true);
  assert.equal(r.analise.informacoes_os.localizacao, 'Roda dianteira direita');
  assert.deepEqual(r.rodadas[0].respostas, ['Dianteira, lado da porta', 'Não sei']);
  assert.equal(r.rodadas[0].transcricao_status, 'ok');

  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.analise, 'ativa');
  assert.equal(ind.prontosParaOS, 1);
  assert.equal(ind.aguardandoMotorista, 0);

  const csv = await (await fetch(base + '/api/painel/relatos.csv', { headers: { cookie } })).text();
  assert.match(csv, /freio com pedal baixo/);
  assert.match(csv, /P: Em qual roda.*R: Dianteira, lado da porta/);
});

test('aponta quando o relato não bate com o tipo marcado (relato só com texto)', async () => {
  const id = '6a1c2b9a-7d4e-4a1b-9c2d-0000000000bb';
  await post('/api/relatos', { ...relato, id, audio: undefined, descricao: 'A porta não fecha direito' });
  const r = await esperar(async () => { const x = await doPainel(id); return x?.analise && x; }, 'sem análise');
  assert.equal(r.analise.coerente, false);
  assert.equal(r.analise.categoria_sugerida, 'porta');
  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.divergencias, 1);
});

test('n8n com erro: registra, o relato segue e o painel pode pedir de novo', async () => {
  const id = '6a1c2b9a-7d4e-4a1b-9c2d-0000000000cc';
  falharProxima = true;
  await post('/api/relatos', { ...relato, id, audio: undefined, descricao: 'Pedal do freio baixo' });
  const comErro = await esperar(async () => { const x = await doPainel(id); return x?.analise_status === 'erro' && x; }, 'sem erro');
  assert.ok(comErro.analise_erro);
  assert.equal(comErro.completo, 1);
  assert.equal((await perguntasDe(id)).situacao, 'sem_analise');
  assert.match(comErro.analise_erro, /erro 500/);
  assert.equal((await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json()).analise, 'erro_webhook');

  const de = await fetch(`${base}/api/painel/relatos/${id}/analisar`, { method: 'POST', headers: { cookie } });
  assert.equal(de.status, 202);
  await esperar(async () => (await perguntasDe(id)).situacao === 'perguntas', 'não analisou de novo');
});

test('lê a análise nos formatos que o n8n costuma devolver', () => {
  const { extrairAnalise } = require('../analise');
  const a = { perguntas: [], resumo_os: 'ok' };
  assert.deepEqual(extrairAnalise(JSON.stringify(a)), a);
  assert.deepEqual(extrairAnalise([{ json: a }]), a);
  assert.deepEqual(extrairAnalise({ choices: [{ message: { content: JSON.stringify(a) } }] }), a);
  assert.deepEqual(extrairAnalise({ text: '```json\n' + JSON.stringify(a) + '\n```' }), a);
  assert.throws(() => extrairAnalise({ outra: 1 }), /formato esperado/);
});

test('cada pergunta precisa de resposta, escrita ou falada (com áudio por pergunta)', async () => {
  const id = '6a1c2b9a-7d4e-4a1b-9c2d-0000000000dd';
  await post('/api/relatos', { ...relato, id, audio: undefined, descricao: 'Pedal do freio baixo' });
  const p = await esperar(async () => { const x = await perguntasDe(id); return x.situacao === 'perguntas' && x; }, 'sem perguntas');
  assert.equal(p.rodada.perguntas.length, 2);

  const faltando = await post(`/api/relatos/${id}/respostas`, { matricula: '1020', numero: 1, respostas: [{ texto: 'Dianteira' }, { texto: '' }] });
  assert.equal(faltando.status, 400);
  assert.match((await faltando.json()).erro, /pergunta 2/);

  const ok = await post(`/api/relatos/${id}/respostas`, {
    matricula: '1020', numero: 1,
    respostas: [{ texto: 'Dianteira, lado da porta' }, { texto: '', audio: { mime: 'audio/webm', data: Buffer.from('fala').toString('base64') } }],
  });
  assert.equal(ok.status, 201);
  await esperar(async () => (await perguntasDe(id)).situacao === 'completa', 'análise não terminou');

  const pedido = pedidos.at(-1).corpo.pedido;
  assert.match(pedido, /Resposta escrita: Dianteira, lado da porta/);
  assert.match(pedido, /Acendeu alguma luz[^\n]*\n  Resposta falada \(transcrita\): Pedal do freio baixo/);

  const r = await doPainel(id);
  assert.equal(r.rodadas[0].audios.length, 1);
  assert.equal(r.rodadas[0].audios[0].indice, 1);
  assert.equal(r.rodadas[0].audios[0].transcricao_status, 'ok');
  const csv = await (await fetch(base + '/api/painel/relatos.csv', { headers: { cookie } })).text();
  assert.match(csv, /falou: Pedal do freio baixo/);
});
