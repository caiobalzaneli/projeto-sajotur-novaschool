'use strict';
// Apoio aos testes do front end: sobe o servidor num diretório temporário, abre o Chromium pelo Playwright
// e grava a cobertura do JavaScript que rodou no navegador no formato do V8, para o c8 somar com a do Node.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');

require('../backend/banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite

const FRONTEND = path.join(__dirname, '..', '..', 'frontend');

function carregarPlaywright() {
  try {
    return require('playwright');
  } catch {
    // Instalado globalmente no ambiente (não entra no package.json para não baixar o navegador junto).
    const { execSync } = require('node:child_process');
    const raiz = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(raiz, 'playwright'));
  }
}

async function subirServidor(env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontend-'));
  Object.assign(process.env, { DISABLE_AUTOSTART: '1', DATA_DIR: dir, PAINEL_PIN: '4321', ANALISE: 'off', TRANSCRICAO: 'off', HTTPS: 'off', ...env });
  const { iniciar } = require('../../backend/server');
  const servidor = await iniciar(0);
  const base = `http://localhost:${servidor.address().port}`;
  return {
    base,
    dir,
    fechar() {
      servidor.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function abrirNavegador() {
  const { chromium } = carregarPlaywright();
  const navegador = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const paginas = [];
  return {
    navegador,
    async pagina(opcoes = {}) {
      const contexto = await navegador.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', ...opcoes });
      const page = await contexto.newPage();
      await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
      page.erros = [];
      page.on('pageerror', (e) => page.erros.push(e.message));
      paginas.push(page);
      return page;
    },
    async fechar() {
      for (const page of paginas) {
        if (page.isClosed()) continue;
        const entradas = await page.coverage.stopJSCoverage();
        gravarCobertura(entradas);
      }
      await navegador.close();
    },
  };
}

// Converte a URL servida (http://localhost:porta/app.js) no arquivo de frontend/ e grava no NODE_V8_COVERAGE.
function gravarCobertura(entradas) {
  const destino = process.env.NODE_V8_COVERAGE;
  if (!destino) return;
  const result = [];
  for (const e of entradas) {
    let caminho;
    try {
      caminho = new URL(e.url).pathname;
    } catch {
      continue;
    }
    if (caminho === '/' || !caminho.endsWith('.js')) continue;
    const arquivo = path.join(FRONTEND, decodeURIComponent(caminho));
    if (!arquivo.startsWith(FRONTEND) || !fs.existsSync(arquivo)) continue;
    result.push({ scriptId: e.scriptId, url: pathToFileURL(arquivo).href, functions: e.functions });
  }
  if (!result.length) return;
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, `coverage-navegador-${crypto.randomUUID()}.json`), JSON.stringify({ result }));
}

/** Espera uma condição assíncrona virar verdadeira. */
async function esperar(condicao, ms = 10000) {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await condicao();
    if (v) return v;
    if (Date.now() > fim) throw new Error('tempo esgotado esperando a condição');
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

module.exports = { subirServidor, abrirNavegador, esperar, FRONTEND };
