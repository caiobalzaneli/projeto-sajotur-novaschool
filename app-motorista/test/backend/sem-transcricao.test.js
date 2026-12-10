'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
// Sem Python instalado, o servidor continua recebendo relatos e guarda o áudio para transcrever depois.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const CHAVE = { 'X-Chave-Motorista': 'c'.repeat(64) }; // chave do aparelho do motorista nos testes

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-'));
process.env.DATA_DIR = dir;
process.env.PAINEL_PIN = '4321';
process.env.PYTHON = path.join(dir, 'python-que-nao-existe');
process.env.ANALISE = 'off';
const { iniciar } = require('../../backend/server');

let servidor;
let base;
before(async () => {
  servidor = await iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
});
after(() => {
  servidor.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sem Python: recebe o relato e deixa o áudio na fila', async () => {
  const id = '9a1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
  const resp = await fetch(base + '/api/relatos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...CHAVE },
    body: JSON.stringify({
      id, matricula: '1', veiculo: '103', categoria: 'motor', podeSeguir: false,
      audio: { mime: 'audio/webm', data: Buffer.from('x').toString('base64') },
    }),
  });
  assert.equal(resp.status, 201);
  const login = await fetch(base + '/api/painel/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '4321' }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await new Promise((ok) => setTimeout(ok, 200));
  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.transcricao, 'indisponivel');
  assert.equal(ind.transcricoesPendentes, 1);
});
