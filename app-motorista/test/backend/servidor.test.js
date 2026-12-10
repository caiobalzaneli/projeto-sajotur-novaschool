'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const CHAVE = { 'X-Chave-Motorista': 'c'.repeat(64) }; // chave do aparelho do motorista nos testes

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-'));
process.env.DATA_DIR = dir;
process.env.PAINEL_PIN = '4321';
process.env.ANALISE = 'off'; // a análise pela IA tem o próprio teste, com a API simulada
process.env.PYTHON = process.env.PYTHON || 'python3';
process.env.TRANSCRITOR_SCRIPT = path.join(__dirname, 'transcritor_falso.py');
const { iniciar } = require('../../backend/server');

let servidor;
let base;
let cookie;

before(async () => {
  servidor = await iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
});
after(() => {
  servidor.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ID = '3f1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
const relato = {
  id: ID,
  matricula: '1020',
  motorista: 'Motorista Teste',
  veiculo: '134',
  categoria: 'iluminacao',
  podeSeguir: true,
  descricao: 'Lâmpada do salão apagada',
  km: 152300,
  criadoEm: new Date(Date.now() - 30 * 60000).toISOString(),
  audio: { mime: 'audio/webm;codecs=opus', data: Buffer.from('audio-falso').toString('base64') },
};

function post(caminho, corpo, extra = {}) {
  return fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', ...CHAVE, ...extra }, body: JSON.stringify(corpo) });
}

test('serve o app e a configuração', async () => {
  const pagina = await fetch(base + '/');
  assert.equal(pagina.status, 200);
  assert.match(await pagina.text(), /Relato de defeito/);
  const config = await (await fetch(base + '/api/config')).json();
  assert.ok(config.categorias.length > 5);
});

test('recebe o relato, sugere defeito simples e é idempotente', async () => {
  const r1 = await post('/api/relatos', relato);
  assert.equal(r1.status, 201);
  assert.equal((await r1.json()).sugestao_simples, 1);
  const r2 = await post('/api/relatos', relato);
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).repetido, true);
});

test('defeito de segurança nunca é sugerido como simples', async () => {
  const r = await post('/api/relatos', { ...relato, id: '3f1c2b9a-7d4e-4a1b-9c2d-0000000000aa', categoria: 'freio', audio: undefined });
  assert.equal((await r.json()).sugestao_simples, 0);
});

test('recusa relato inválido', async () => {
  assert.equal((await post('/api/relatos', { ...relato, id: 'x' })).status, 400);
  assert.equal((await post('/api/relatos', { ...relato, id: '3f1c2b9a-7d4e-4a1b-9c2d-0000000000bb', categoria: 'inventada' })).status, 400);
  const midia = await post('/api/relatos', { ...relato, id: '3f1c2b9a-7d4e-4a1b-9c2d-0000000000cc', audio: { mime: 'text/html', data: 'PGI+' } });
  assert.equal(midia.status, 400);
});

test('motorista vê só o andamento dos próprios relatos', async () => {
  const lista = await (await fetch(base + '/api/relatos?matricula=1020', { headers: CHAVE })).json();
  assert.equal(lista.length, 2);
  assert.equal(lista[0].descricao, undefined);
  assert.deepEqual(await (await fetch(base + '/api/relatos?matricula=9999', { headers: CHAVE })).json(), []);
});

test('painel exige PIN', async () => {
  assert.equal((await fetch(base + '/api/painel/relatos')).status, 401);
  assert.equal((await fetch(base + `/midia/${ID}-audio.webm`)).status, 401);
  assert.equal((await post('/api/painel/login', { pin: '0000' })).status, 401);
  const ok = await post('/api/painel/login', { pin: '4321' });
  assert.equal(ok.status, 200);
  cookie = ok.headers.get('set-cookie').split(';')[0];
});

test('painel lista, abre OS, mede o tempo e exporta', async () => {
  const lista = await (await fetch(base + '/api/painel/relatos', { headers: { cookie } })).json();
  assert.equal(lista.length, 2);

  const audio = await fetch(base + `/midia/${ID}-audio.webm`, { headers: { cookie } });
  assert.equal(audio.status, 200);
  assert.equal(await audio.text(), 'audio-falso');

  const semOS = await fetch(base + `/api/painel/relatos/${ID}`, {
    method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'os_aberta' }),
  });
  assert.equal(semOS.status, 400);

  const comOS = await fetch(base + `/api/painel/relatos/${ID}`, {
    method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'os_aberta', numeroOS: '=88123' }),
  });
  assert.equal(comOS.status, 200);
  assert.ok((await comOS.json()).os_aberta_em);

  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.total, 2);
  assert.equal(ind.osAbertas, 1);
  assert.ok(ind.medianaMinutosRelatoOS >= 29 && ind.medianaMinutosRelatoOS < 40);

  const csv = await (await fetch(base + '/api/painel/relatos.csv', { headers: { cookie } })).text();
  assert.match(csv, /Lâmpada \/ iluminação/);
  assert.match(csv, /'=88123/); // fórmula neutralizada para o Excel
});

async function esperarTranscricao(id) {
  for (let i = 0; i < 50; i++) {
    const lista = await (await fetch(base + '/api/painel/relatos', { headers: { cookie } })).json();
    const r = lista.find((x) => x.id === id);
    if (r && r.transcricao_status !== 'pendente') return r;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error('transcrição não terminou');
}

test('transcreve o áudio e mostra no painel e no CSV', async () => {
  const r = await esperarTranscricao(ID);
  assert.equal(r.transcricao_status, 'ok');
  assert.equal(r.transcricao, 'Pedal do freio baixo, puxando para a direita.');
  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.transcricao, 'ativa');
  const csv = await (await fetch(base + '/api/painel/relatos.csv', { headers: { cookie } })).text();
  assert.match(csv, /Pedal do freio baixo/);
});

test('áudio vazio deixa o relato incompleto; falha fica registrada', async () => {
  const vazio = '3f1c2b9a-7d4e-4a1b-9c2d-0000000000dd';
  const quebrado = '3f1c2b9a-7d4e-4a1b-9c2d-0000000000ee';
  const semTexto = { ...relato, descricao: '' };
  await post('/api/relatos', { ...semTexto, id: vazio, audio: { mime: 'audio/webm', data: Buffer.from('silencio').toString('base64') } });
  await post('/api/relatos', { ...semTexto, id: quebrado, audio: { mime: 'audio/webm', data: Buffer.from('quebrado').toString('base64') } });
  const rv = await esperarTranscricao(vazio);
  assert.equal(rv.transcricao, '');
  assert.equal(rv.completo, 0);
  const rq = await esperarTranscricao(quebrado);
  assert.equal(rq.transcricao_status, 'erro');
  assert.equal(rq.completo, 1); // o áudio continua lá para ser ouvido
});

test('não deixa sair da pasta pública', async () => {
  assert.equal((await fetch(base + '/..%2Fserver.js')).status, 404);
  assert.equal((await fetch(base + '/midia/..%2Frelatos.db', { headers: { cookie } })).status, 404);
});

test('http e https na mesma porta, com redirecionamento do celular', async () => {
  const https = require('node:https');
  const http = require('node:http');
  const porta = servidor.address().port;
  const status = await new Promise((ok, falha) => {
    https.get({ host: '127.0.0.1', port: porta, path: '/api/config', rejectUnauthorized: false }, (r) => { r.resume(); ok(r.statusCode); }).on('error', falha);
  });
  assert.equal(status, 200);
  // celular abrindo o endereço http pela rede: vai para o https na mesma porta
  const destino = await new Promise((ok, falha) => {
    http.get({ host: '127.0.0.1', port: porta, path: '/', headers: { host: '192.168.0.50:3000' } }, (r) => { r.resume(); ok(r.headers.location); }).on('error', falha);
  });
  assert.equal(destino, 'https://192.168.0.50:3000/');
  // o próprio computador continua em http
  assert.equal((await fetch(base + '/')).status, 200);
});
