'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
// Proteções do servidor de ponta a ponta: chave do aparelho, tentativas de PIN, limite de relatos,
// origem e tipo do corpo, cookie seguro no https e endereço mal codificado.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { criarBanco, configDoAmbiente } = require('../../backend/banco');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'protecoes-'));
const { obterCertificado } = require('../../backend/certificado');
const pastaCert = path.join(dir, 'cert');
const primeiro = obterCertificado(pastaCert);
const segundo = obterCertificado(pastaCert); // o mesmo certificado é reaproveitado
assert.equal(primeiro.novo, true);
assert.equal(segundo.novo, false);

Object.assign(process.env, {
  DATA_DIR: dir,
  PAINEL_PIN: '4321',
  ANALISE: 'off',
  TRANSCRICAO: 'off',
  HTTPS: 'on',
  TLS_CERT: path.join(pastaCert, 'certificado.pem'),
  TLS_KEY: path.join(pastaCert, 'chave.pem'),
  LIMITE_PIN: '3',
  LIMITE_RELATOS: '4',
});
const { iniciar } = require('../../backend/server');

let servidor;
let porta;
let base;
before(async () => {
  servidor = await iniciar(0);
  porta = servidor.address().port;
  base = `http://localhost:${porta}`;
});
after(() => {
  servidor.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const CHAVE = crypto.randomBytes(32).toString('hex');
const OUTRA = crypto.randomBytes(32).toString('hex');
const id = (n) => `5a5a5a5a-0000-4000-8000-${String(n).padStart(12, '0')}`;

function post(caminho, corpo, cabecalhos = {}) {
  return fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) });
}
const relato = (n, extra = {}) => ({ id: id(n), matricula: '500', veiculo: '134', categoria: 'pneu', podeSeguir: true, descricao: 'Pneu baixo', ...extra });

test('relato novo exige a chave do aparelho', async () => {
  assert.equal((await post('/api/relatos', relato(1))).status, 400);
  assert.equal((await post('/api/relatos', relato(1), { 'X-Chave-Motorista': 'curta' })).status, 400);
  assert.equal((await post('/api/relatos', relato(1), { 'X-Chave-Motorista': CHAVE })).status, 201);
});

test('só o aparelho que enviou vê e completa o relato, mesmo sabendo a matrícula', async () => {
  const semChave = await fetch(`${base}/api/relatos/${id(1)}/perguntas?matricula=500`);
  assert.equal(semChave.status, 404);
  const outra = await fetch(`${base}/api/relatos/${id(1)}/perguntas?matricula=500`, { headers: { 'X-Chave-Motorista': OUTRA } });
  assert.equal(outra.status, 404);
  const certa = await fetch(`${base}/api/relatos/${id(1)}/perguntas?matricula=500`, { headers: { 'X-Chave-Motorista': CHAVE } });
  assert.equal(certa.status, 200);

  assert.equal((await post(`/api/relatos/${id(1)}/dados`, { matricula: '500', veiculo: '999' }, { 'X-Chave-Motorista': OUTRA })).status, 404);
  assert.equal((await post(`/api/relatos/${id(1)}/dados`, { matricula: '500', veiculo: '210' }, { 'X-Chave-Motorista': CHAVE })).status, 200);
  assert.equal((await post(`/api/relatos/${id(1)}/respostas`, { matricula: '500', numero: 1, respostas: ['x'] }, { 'X-Chave-Motorista': OUTRA })).status, 404);

  const meus = await (await fetch(`${base}/api/relatos?matricula=500`, { headers: { 'X-Chave-Motorista': CHAVE } })).json();
  assert.deepEqual(meus.map((r) => r.id), [id(1)]);
  const deOutro = await (await fetch(`${base}/api/relatos?matricula=500`, { headers: { 'X-Chave-Motorista': OUTRA } })).json();
  assert.deepEqual(deOutro, []);
  assert.deepEqual(await (await fetch(`${base}/api/relatos?matricula=500`)).json(), []);
});

test('relato antigo, gravado antes da chave, continua visível pela matrícula', async () => {
  assert.equal((await post('/api/relatos', relato(2), { 'X-Chave-Motorista': CHAVE })).status, 201);
  const db = criarBanco();
  await db.abrir(configDoAmbiente(process.env, dir)); // o mesmo banco do servidor (SQLite ou MySQL)
  await db.prepare('UPDATE relatos SET chave_hash = NULL WHERE id = ?').run(id(2));
  await db.fechar();
  const r = await fetch(`${base}/api/relatos/${id(2)}/perguntas?matricula=500`, { headers: { 'X-Chave-Motorista': OUTRA } });
  assert.equal(r.status, 200);
  assert.equal((await fetch(`${base}/api/relatos/${id(2)}/perguntas?matricula=501`)).status, 404);
});

test('limita relatos novos por endereço; reenvio do mesmo relato não conta', async () => {
  const cab = { 'X-Chave-Motorista': CHAVE };
  assert.equal((await post('/api/relatos', relato(1), cab)).status, 200); // repetido
  assert.equal((await post('/api/relatos', relato(3), cab)).status, 201);
  assert.equal((await post('/api/relatos', relato(4), cab)).status, 201);
  const demais = await post('/api/relatos', relato(5), cab);
  assert.equal(demais.status, 429);
  assert.ok(Number(demais.headers.get('retry-after')) > 0);
});

test('recusa escrita vinda de outro site e corpo que não é JSON', async () => {
  const deFora = await post('/api/painel/login', { pin: '4321' }, { Origin: 'https://site-mau.example' });
  assert.equal(deFora.status, 403);
  const texto = await fetch(base + '/api/painel/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"pin":"4321"}' });
  assert.equal(texto.status, 415);
  const mesmo = await post('/api/painel/login', { pin: '4321' }, { Origin: base });
  assert.equal(mesmo.status, 200);
  assert.doesNotMatch(mesmo.headers.get('set-cookie'), /Secure/, 'no http local o cookie não pode exigir https');
});

test('bloqueia o PIN depois de várias tentativas erradas', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await post('/api/painel/login', { pin: '0000' })).status, 401);
  const bloqueado = await post('/api/painel/login', { pin: '4321' });
  assert.equal(bloqueado.status, 429);
  assert.ok(Number(bloqueado.headers.get('retry-after')) > 0);
});

test('endereço mal codificado dá 400, não erro interno', async () => {
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
  assert.equal((await fetch(base + '/marca/%E0%A4%A')).status, 400);
});

function pedirHttps(caminho, opcoes = {}, corpo) {
  return new Promise((resolve, reject) => {
    const req = https.request({ host: 'localhost', port: porta, path: caminho, rejectUnauthorized: false, ...opcoes }, (res) => {
      res.resume();
      res.on('end', () => resolve(res));
    });
    req.on('error', reject);
    req.end(corpo);
  });
}

test('no https o cookie do painel sai com Secure', async () => {
  const r = await pedirHttps('/api/painel/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }, '{}');
  assert.equal(r.statusCode, 200);
  assert.match(r.headers['set-cookie'][0], /; Secure/);
});

test('celular que abre o http pelo IP é levado ao https', async () => {
  const r = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: porta, path: '/', headers: { Host: `192.168.0.10:${porta}` } }, (res) => { res.resume(); resolve(res); })
      .on('error', reject);
  });
  assert.equal(r.statusCode, 302);
  assert.equal(r.headers.location, `https://192.168.0.10:${porta}/`);
});
