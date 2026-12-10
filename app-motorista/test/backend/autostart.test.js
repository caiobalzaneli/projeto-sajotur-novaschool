'use strict';
// Na Hostinger o servidor é carregado por outro arquivo (require), e não rodado direto com "node backend/server.js".
// Ele precisa subir sozinho mesmo assim; só não sobe com DISABLE_AUTOSTART=1 (usado pelos testes).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SERVIDOR = path.join(__dirname, '..', '..', 'backend', 'server.js');

function carregarPorOutroArquivo(env, ms = 15000) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autostart-'));
  const ambiente = { ...process.env, DATA_DIR: dir, PORT: '0', HTTPS: 'off', ANALISE: 'off', TRANSCRICAO: 'off', AUTOSKY: 'off', PAINEL_PIN: '1', ...env };
  delete ambiente.NODE_TEST_CONTEXT;
  if (env.DISABLE_AUTOSTART === undefined) delete ambiente.DISABLE_AUTOSTART;
  const filho = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '-e',
    `require(${JSON.stringify(SERVIDOR)}); setTimeout(() => process.exit(0), ${ms})`], { env: ambiente });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  const fim = new Promise((ok) => filho.on('exit', ok));
  return {
    saida: () => saida,
    fim,
    async parar() {
      filho.kill();
      await fim;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('carregado por outro arquivo (como na Hostinger), o servidor sobe e atende', async () => {
  const p = carregarPorOutroArquivo({});
  try {
    let porta;
    const limite = Date.now() + 10000;
    while (!porta && Date.now() < limite) {
      porta = p.saida().match(/localhost:(\d+)\/painel/)?.[1];
      if (!porta) await new Promise((ok) => setTimeout(ok, 50));
    }
    assert.ok(porta, `o servidor não subiu. Saída: ${p.saida()}`);
    assert.equal((await fetch(`http://localhost:${porta}/api/config`)).status, 200);
  } finally {
    await p.parar();
  }
});

test('com DISABLE_AUTOSTART=1, carregar não liga o servidor', async () => {
  const p = carregarPorOutroArquivo({ DISABLE_AUTOSTART: '1' }, 800);
  await p.fim;
  assert.doesNotMatch(p.saida(), /painel/);
  await p.parar();
});
