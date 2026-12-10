'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
// Demonstração de ponta a ponta: o robô de verdade lança a OS no Auto.Sky SIMULADO (navegador sem janela).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let temPlaywright = true;
try { require.resolve('playwright'); } catch { temPlaywright = false; }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-sim-'));
const { servidor: simulador } = require('../../demo/autosky-simulado');
const CHAVE = { 'X-Chave-Motorista': 'c'.repeat(64) }; // chave do aparelho do motorista nos testes
let servidor;
let base;
let cookie;

before(async () => {
  if (!temPlaywright) return;
  await new Promise((ok) => simulador.listen(0, '127.0.0.1', ok));
  const porta = simulador.address().port;
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../demo/autosky-demo.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'autosky.json'), JSON.stringify({
    ...cfg, endereco: `http://127.0.0.1:${porta}/software/html5.html`, navegador: '', oculto: true,
    espera_abrir_ms: 600, espera_gravar_ms: 800, espera_tab_ms: 30, atraso_tecla_ms: 5,
  }));
  Object.assign(process.env, {
    DATA_DIR: dir, PAINEL_PIN: '4321', ANALISE: 'off', TRANSCRICAO: 'off', HTTPS: 'off',
    AUTOSKY_CONFIG: path.join(dir, 'autosky.json'), AUTOSKY_PERFIL: path.join(dir, 'perfil'),
    AUTOSKY_VISAO_URL: `http://127.0.0.1:${porta}/api/v1/chat/completions`,
  });
  servidor = await require('../../backend/server').iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
  const login = await fetch(`${base}/api/painel/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '4321' }) });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(async () => {
  if (servidor) await new Promise((ok) => { servidor.close(ok); setTimeout(ok, 3000); });
  simulador.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('demonstração: aprovação no painel → robô → OS gravada no Auto.Sky simulado', { skip: !temPlaywright && 'Playwright não instalado', timeout: 90000 }, async () => {
  const ID = '9a1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
  const post = (c, corpo) => fetch(base + c, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...CHAVE }, body: JSON.stringify(corpo) });
  assert.equal((await post('/api/relatos', { id: ID, matricula: '1020', veiculo: '134', categoria: 'pneu', podeSeguir: false, descricao: 'Pneu dianteiro direito furado', km: 1000 })).status, 201);
  assert.equal((await post(`/api/painel/relatos/${ID}/autosky`, { area: 'MANUTENÇÃO / SEGURANÇA', reclamacao: 'Pneu dianteiro direito furado', observacoes: 'Demonstração' })).status, 202);
  let r;
  for (let i = 0; i < 300; i++) {
    r = (await (await fetch(`${base}/api/painel/relatos`, { headers: { Cookie: cookie } })).json()).find((x) => x.id === ID);
    if (['lancada', 'erro', 'conferir'].includes(r.lancamento.status)) break;
    await new Promise((ok) => setTimeout(ok, 200));
  }
  assert.equal(r.lancamento.status, 'lancada', r.lancamento.erro || '');
  assert.equal(r.status, 'os_aberta');
  assert.equal(r.numero_os, '126100');
  assert.equal(r.lancamento.prints.length, 4);
});
