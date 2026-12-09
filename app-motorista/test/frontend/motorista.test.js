'use strict';
// App do motorista no Chromium, contra o servidor de verdade. Onde seria preciso a IA, a resposta é simulada.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { subirServidor, abrirNavegador, esperar, FRONTEND } = require('./ajuda');

let srv;
let nav;
let cookie;
before(async () => {
  srv = await subirServidor();
  nav = await abrirNavegador();
  const login = await fetch(`${srv.base}/api/painel/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"pin":"4321"}' });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(async () => {
  await nav.fechar();
  srv.fechar();
});

const FROTA = { veiculos: [{ prefixo: '094', tipo: 'Urbano' }, 'A10'] };
const FOTO = path.join(FRONTEND, 'icone-192.png');

// Voz falsa em pt-BR: o Chromium sem tela não tem vozes.
function vozFalsa(lingua) {
  window.falas = [];
  const voz = { lang: lingua, localService: true, name: 'Teste' };
  const sintese = {
    speaking: false,
    pending: false,
    getVoices: () => [voz],
    speak(u) {
      window.falas.push(u.text);
      u.onstart?.();
      setTimeout(() => (window.falhaNaFala ? u.onerror?.() : u.onend?.()), 5);
    },
    cancel() { window.cancelou = (window.cancelou || 0) + 1; },
    addEventListener(nome, fn) { if (nome === 'voiceschanged') window.mudarVozes = fn; },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: sintese, configurable: true });
}

async function abrirApp({ frota = FROTA, voz = 'pt-BR', perfil = true } = {}) {
  const page = await nav.pagina();
  await page.addInitScript(vozFalsa, voz);
  await page.route('**/api/config', async (route) => {
    const resp = await route.fetch();
    route.fulfill({ response: resp, json: { ...(await resp.json()), ...frota } });
  });
  page.on('dialog', (d) => d.accept());
  await page.goto(srv.base);
  if (perfil) await cadastrar(page);
  return page;
}

async function cadastrar(page, matricula = '700', nome = 'Joana Teste') {
  await page.fill('input[name=matricula]', matricula);
  await page.fill('input[name=motorista]', nome);
  await page.check('input[name=consentimento]');
  await page.click('#form-cadastro button[type=submit]');
  await page.waitForSelector('#tela-chat:not([hidden])');
}

const ultimaDela = (page) => page.locator('.balao.dela .texto').last().textContent();
const esperarFala = (page, trecho, ms) => esperar(async () => (await page.locator('.balao .texto, .msg-sistema', { hasText: trecho }).count()) > 0, ms);
const opcao = (page, nome) => page.locator('.opcoes-rapidas button', { hasText: nome }).first().click();
async function escrever(page, texto) {
  await page.fill('#msg', texto);
  await page.click('#btn-enviar');
}

async function relatosNoServidor() {
  return (await fetch(`${srv.base}/api/painel/relatos`, { headers: { cookie } })).json();
}

test('relato por escrito com foto, sem IA: o app pergunta carro, defeito e "pode rodar"', async () => {
  const page = await abrirApp();
  assert.match(await ultimaDela(page), /Olá, Joana!/);
  await page.setInputFiles('#foto', FOTO);
  await esperarFala(page, 'Foto recebida');
  await page.setInputFiles('#foto', FOTO); // a segunda substitui a primeira
  await esperarFala(page, 'Esta foto substitui a anterior');
  await escrever(page, 'Pneu dianteiro murcho');
  await escrever(page, 'perto da porta');
  await esperarFala(page, 'Posso enviar para a oficina?');
  await opcao(page, 'Enviar relato');

  await esperarFala(page, 'Para completar o relato');
  await esperarFala(page, 'Qual é o carro?');
  await escrever(page, '95');
  await esperarFala(page, 'Não achei o carro 95');
  await escrever(page, '94');
  await esperarFala(page, 'Qual é o defeito?');
  await opcao(page, 'Pneu / roda');
  await esperarFala(page, 'pode rodar com segurança');
  await opcao(page, 'Não, precisa parar');
  await esperarFala(page, 'avise também o tráfego');
  await esperarFala(page, 'Meus relatos');

  const [r] = await relatosNoServidor();
  assert.equal(r.veiculo, '094');
  assert.equal(r.categoria, 'pneu');
  assert.equal(r.pode_seguir, 0);
  assert.match(r.descricao, /murcho\nperto da porta/);
  assert.ok(r.foto);
  assert.equal(await page.locator('.tique.recebido').count() > 0, true);

  // Meus relatos mostra o enviado; a chave deste celular é que dá acesso.
  await page.click('#abas button[data-tela=tela-meus]');
  await page.waitForSelector('#lista-meus li');
  assert.match(await page.textContent('#lista-meus'), /Carro 094 · Pneu \/ roda/);
  assert.deepEqual(page.erros, []);
});

test('relato por áudio: grava, a IA preenche, o motorista confirma e responde as perguntas', async () => {
  const page = await abrirApp();
  let consultas = 0;
  let respostas = null;
  await page.route('**/api/relatos/*/perguntas*', (route) => {
    consultas++;
    const rodada = { numero: 1, perguntas: ['Qual lado?', 'Desde quando?'] };
    const orientacao = { podeSeguir: false, mensagem: 'Não siga viagem. Pneu sem ar.' };
    if (consultas === 1) return route.fulfill({ json: { situacao: 'analisando', dados: {} } });
    if (consultas === 2) {
      return route.fulfill({ json: { situacao: 'perguntas', rodada, respostaPorAudio: true, orientacao, dados: { veiculo: 'A10', categoria: 'pneu', podeSeguir: false } } });
    }
    return route.fulfill({ json: { situacao: 'completa', orientacao: { podeSeguir: false, mensagem: 'Chame o socorro.' }, dados: {} } });
  });
  await page.route('**/api/relatos/*/respostas', (route) => {
    respostas = route.request().postDataJSON();
    route.fulfill({ status: 201, json: { repetido: false } });
  });

  // Grava e descarta; depois grava de novo e envia.
  await page.click('#btn-enviar');
  await page.waitForSelector('#gravando:not([hidden])');
  await page.click('#btn-descartar');
  await page.waitForSelector('#gravando', { state: 'hidden' });
  for (let i = 0; i < 2; i++) {
    await page.click('#btn-enviar');
    await page.waitForSelector('#gravando:not([hidden])');
    await page.waitForTimeout(1200);
    await page.click('#btn-enviar');
    await esperarFala(page, 'Posso enviar para a oficina?');
  }
  await esperarFala(page, 'Este áudio substitui o anterior');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'Estou ouvindo o seu áudio', 8000);

  await esperarFala(page, 'Entendi: carro A10, pneu / roda e o ônibus precisa parar. Está certo?', 10000);
  await opcao(page, 'Sim, está certo');
  await esperarFala(page, '🛑 Não siga viagem. Pneu sem ar.');
  await esperarFala(page, '1. Qual lado?');
  await escrever(page, 'Lado direito');
  await esperarFala(page, '2. Desde quando?');
  await page.click('#btn-enviar'); // responde a segunda por áudio
  await page.waitForSelector('#gravando:not([hidden])');
  await page.waitForTimeout(800);
  await page.click('#btn-enviar');
  await esperarFala(page, 'As respostas foram para a oficina');
  await esperarFala(page, 'Relato completo. Obrigado!', 10000);
  assert.equal(respostas.respostas[0].texto, 'Lado direito');
  assert.ok(respostas.respostas[1].audio.data.length > 0);
  assert.ok(await page.evaluate(() => window.falas.length > 0), 'leu as mensagens em voz alta');
  assert.deepEqual(page.erros, []);
});

test('corrigir o que a IA entendeu', async () => {
  const page = await abrirApp();
  await page.route('**/api/relatos/*/perguntas*', (route) => route.fulfill({
    json: { situacao: 'sem_analise', dados: { veiculo: '094', categoria: 'freio', podeSeguir: true } },
  }));
  await escrever(page, 'Freio fazendo barulho');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'Entendi: carro 094');
  await opcao(page, 'Corrigir');
  await esperarFala(page, 'Qual é o carro?');
  await escrever(page, '094');
  await esperarFala(page, 'Qual é o defeito?');
  await opcao(page, 'Motor / câmbio');
  await opcao(page, 'Não, precisa parar');
  await esperarFala(page, 'Se a oficina precisar de mais algum detalhe');
  const r = (await relatosNoServidor()).find((x) => x.descricao === 'Freio fazendo barulho');
  assert.equal(r.categoria, 'motor');
  assert.equal(r.pode_seguir, 0);
});

test('sem sinal: guarda no celular, completa os dados e envia quando o sinal volta', async () => {
  const page = await abrirApp();
  await page.context().setOffline(true);
  await esperar(async () => (await page.textContent('#conexao')) === 'Sem sinal');
  await escrever(page, 'Porta não fecha');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'Sem sinal agora');
  await escrever(page, 'A10');
  await opcao(page, 'Porta / janela');
  await opcao(page, 'Sim, pode rodar');
  await esperarFala(page, 'Pronto, ficou tudo guardado');
  assert.equal(await page.textContent('#pendentes'), '1');
  await page.click('#abas button[data-tela=tela-meus]');
  await esperar(async () => /Aguardando sinal/.test(await page.textContent('#lista-meus')));

  await page.context().setOffline(false);
  await esperar(async () => (await relatosNoServidor()).some((x) => x.descricao === 'Porta não fecha' && x.veiculo === 'A10' && x.categoria === 'porta'));
  await esperar(async () => page.locator('#pendentes').isHidden());
});

test('servidor fora do ar: avisa que não falou com a oficina (não é falta de sinal)', async () => {
  const page = await abrirApp();
  await page.route('**/api/relatos', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 503, body: '' }) : route.continue()));
  await escrever(page, 'Ar-condicionado pingando');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'Não consegui falar com a oficina agora');
});

test('servidor recusa o relato: mostra o motivo e deixa descartar em Meus relatos', async () => {
  const page = await abrirApp();
  await page.route('**/api/relatos', (route) => (route.request().method() === 'POST'
    ? route.fulfill({ status: 400, json: { erro: 'Tipo de defeito inválido' } })
    : route.continue()));
  await escrever(page, 'Banco rasgado');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'A oficina não aceitou o relato: Tipo de defeito inválido');
  await opcao(page, 'Novo relato');
  await esperarFala(page, 'Use só com o ônibus parado');
  await page.click('#abas button[data-tela=tela-meus]');
  await page.locator('#lista-meus button', { hasText: 'Descartar' }).click();
  await esperar(async () => (await page.locator('#lista-meus li').count()) === 0);
  assert.equal(await page.isVisible('#meus-vazio'), true);
});

test('responder pelas perguntas em Meus relatos, com nova tentativa quando falha', async () => {
  const page = await abrirApp({ voz: 'en-US' });
  const ID = '6b6b6b6b-0000-4000-8000-000000000001';
  await page.route('**/api/relatos?matricula=*', (route) => route.fulfill({
    json: [{ id: ID, veiculo: '094', categoria: 'pneu', status: 'novo', numero_os: null, criado_em: new Date().toISOString(), perguntasPendentes: true },
      { id: '6b6b6b6b-0000-4000-8000-000000000002', veiculo: '', categoria: '', status: 'os_aberta', numero_os: '77', criado_em: new Date().toISOString() }],
  }));
  await page.route('**/api/relatos/*/perguntas*', (route) => route.fulfill({
    json: { situacao: 'perguntas', rodada: { numero: 2, perguntas: ['Qual pneu?'] }, respostaPorAudio: false, dados: {} },
  }));
  let tentativa = 0;
  await page.route('**/api/relatos/*/respostas', (route) => {
    tentativa++;
    return tentativa === 1 ? route.fulfill({ status: 500, json: { erro: 'falhou' } }) : route.fulfill({ status: 201, json: {} });
  });
  await page.reload();
  await esperar(async () => (await page.textContent('#com-perguntas')) === '1');
  await page.click('#abas button[data-tela=tela-meus]');
  await esperar(async () => /OS 77/.test(await page.textContent('#lista-meus')));
  assert.match(await page.textContent('#lista-meus'), /Carro a confirmar · defeito a confirmar/);
  await page.locator('#lista-meus button', { hasText: 'Responder perguntas' }).click();
  await esperarFala(page, 'A oficina tem uma pergunta sobre o defeito do carro 094');
  await opcao(page, 'Não sei');
  await esperarFala(page, 'Não foi possível enviar as respostas (falhou)');
  await opcao(page, 'Tentar de novo');
  await esperarFala(page, 'As respostas foram para a oficina');
  assert.equal(await page.isVisible('#btn-voz'), false, 'sem voz em português, o botão de voz some');
});

test('voz, recomeçar e trocar de motorista', async () => {
  const page = await abrirApp();
  await esperar(async () => page.evaluate(() => window.falas.length > 0));
  // Desliga a leitura automática e ouve uma mensagem pelo 🔊 do balão.
  await page.click('#btn-voz');
  assert.equal(await page.getAttribute('#btn-voz', 'aria-pressed'), 'false');
  const antes = await page.evaluate(() => window.falas.length);
  await page.evaluate(() => { window.falhaNaFala = true; });
  await page.locator('.balao.dela .ouvir').last().click();
  await esperar(async () => (await page.evaluate(() => window.falas.length)) > antes);
  await page.click('#btn-voz');
  assert.equal(await page.getAttribute('#btn-voz', 'aria-pressed'), 'true');
  await page.evaluate(() => window.mudarVozes?.());

  await escrever(page, 'Lâmpada queimada');
  await opcao(page, 'Recomeçar');
  await esperarFala(page, 'Use só com o ônibus parado');
  await page.click('#abas button[data-tela=tela-meus]');
  await page.click('#abas button[data-tela=tela-chat]');
  await page.click('#abas button[data-acao=sair]');
  await page.waitForSelector('#tela-cadastro:not([hidden])');
  await cadastrar(page, '701', '');
  assert.match(await ultimaDela(page), /^Olá! /);
});

test('sem frota cadastrada, aceita qualquer prefixo', async () => {
  const page = await abrirApp({ frota: { veiculos: [] } });
  await page.unroute('**/api/config');
  await page.route('**/api/config', (route) => route.fulfill({ status: 500, body: '' })); // usa a cópia guardada
  await page.reload();
  await page.route('**/api/relatos/*/perguntas*', (route) => route.fulfill({ json: { situacao: 'sem_analise', dados: {} } }));
  await escrever(page, 'Limpador parado');
  await opcao(page, 'Enviar relato');
  await esperarFala(page, 'Estou lendo o seu relato');
  await esperarFala(page, 'Qual é o carro?');
  await escrever(page, 'xyz');
  await esperarFala(page, 'Qual é o defeito?');
  await opcao(page, 'Limpador de para-brisa');
  await opcao(page, 'Sim, pode rodar');
  await esperar(async () => (await relatosNoServidor()).some((x) => x.veiculo === 'XYZ'));
});
