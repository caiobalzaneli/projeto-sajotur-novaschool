'use strict';
// Service worker (frontend/sw.js) rodando no Node com self, caches e fetch simulados.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ARQUIVO = path.join(__dirname, '..', '..', 'frontend', 'sw.js');

function carregar({ rede }) {
  const ouvintes = {};
  const guardado = new Map();
  const apagados = [];
  const caches = {
    nomes: ['relato-v1', 'outro-velho'],
    async open(nome) {
      if (!this.nomes.includes(nome)) this.nomes.push(nome);
      return {
        addAll: async (lista) => lista.forEach((u) => guardado.set(u, `cópia ${u}`)),
        put: async (req, resp) => guardado.set(new URL(req.url).pathname, resp.corpo),
      };
    },
    async keys() { return this.nomes; },
    async delete(nome) { apagados.push(nome); },
    async match(req) {
      const chave = typeof req === 'string' ? req : new URL(req.url).pathname;
      return guardado.has(chave) ? { corpo: guardado.get(chave) } : undefined;
    },
  };
  const self = {
    addEventListener: (nome, fn) => { ouvintes[nome] = fn; },
    skipWaiting: async () => { self.pulou = true; },
    clients: { claim: async () => { self.assumiu = true; } },
  };
  const contexto = { self, caches, URL, location: { origin: 'https://app.local' }, fetch: rede };
  vm.runInNewContext(fs.readFileSync(ARQUIVO, 'utf8'), contexto, { filename: ARQUIVO });

  function evento(nome, dados = {}) {
    let promessa = null;
    const e = { ...dados, waitUntil: (p) => { promessa = p; }, respondWith: (p) => { promessa = p; } };
    ouvintes[nome](e);
    return { respondeu: promessa !== null, resultado: promessa };
  }
  return { evento, guardado, apagados, self };
}

const pedido = (caminho, metodo = 'GET', origem = 'https://app.local') => ({ url: origem + caminho, method: metodo });

test('instala guardando a casca do app, inclusive os módulos', async () => {
  const sw = carregar({ rede: async () => { throw new Error('sem rede'); } });
  await sw.evento('install').resultado;
  for (const arquivo of ['/', '/app.js', '/js/util.js', '/estilo.css']) assert.ok(sw.guardado.has(arquivo), arquivo);
  assert.equal(sw.self.pulou, true);
});

test('ao ativar, apaga as versões antigas e assume as abas', async () => {
  const sw = carregar({ rede: async () => ({}) });
  await sw.evento('install').resultado;
  await sw.evento('activate').resultado;
  assert.deepEqual(sw.apagados, ['relato-v1', 'outro-velho']);
  assert.equal(sw.self.assumiu, true);
});

test('busca na rede primeiro e guarda a cópia; sem rede usa a cópia ou a página inicial', async () => {
  let online = true;
  const sw = carregar({
    rede: async (req) => {
      if (!online) throw new Error('sem rede');
      return { ok: !req.url.endsWith('/falha.css'), corpo: `novo ${req.url}`, clone() { return this; } };
    },
  });
  await sw.evento('install').resultado;
  const r = await sw.evento('fetch', { request: pedido('/estilo.css') }).resultado;
  assert.equal(r.corpo, 'novo https://app.local/estilo.css');
  await new Promise((ok) => setImmediate(ok));
  assert.equal(sw.guardado.get('/estilo.css'), 'novo https://app.local/estilo.css');
  await sw.evento('fetch', { request: pedido('/falha.css') }).resultado;
  assert.equal(sw.guardado.has('/falha.css'), false, 'resposta com erro não vai para a cópia');

  online = false;
  assert.equal((await sw.evento('fetch', { request: pedido('/estilo.css') }).resultado).corpo, 'novo https://app.local/estilo.css');
  assert.equal((await sw.evento('fetch', { request: pedido('/outra-pagina') }).resultado).corpo, 'cópia /');
});

test('não mexe na API, nas mídias, no painel, em POST nem em outro site', () => {
  const sw = carregar({ rede: async () => ({}) });
  for (const req of [pedido('/api/relatos'), pedido('/midia/a.webm'), pedido('/painel'), pedido('/', 'POST'), pedido('/x.js', 'GET', 'https://outro.site')]) {
    assert.equal(sw.evento('fetch', { request: req }).respondeu, false, req.url);
  }
});
