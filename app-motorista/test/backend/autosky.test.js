'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
// Robô do Auto.Sky: preenchimento pelo teclado com uma página falsa, e as rotas de aprovação no painel.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { textoDigitavel, preencherOS, SEQUENCIA_PADRAO } = require('../../backend/autosky-robo');
const { lerConfig } = require('../../backend/autosky');
const CHAVE = { 'X-Chave-Motorista': 'c'.repeat(64) }; // chave do aparelho do motorista nos testes

// Página falsa: guarda as teclas e o texto digitado, como se fosse o canvas do Auto.Sky.
function paginaFalsa({ temTela = true } = {}) {
  const eventos = [];
  return {
    eventos,
    locator: () => ({ count: async () => (temTela ? 1 : 0), boundingBox: async () => ({ x: 0, y: 0, width: 1300, height: 650 }) }),
    mouse: { click: async (x, y) => eventos.push(`clique ${x},${y}`) },
    keyboard: {
      press: async (k) => eventos.push(k),
      type: async (t) => eventos.push(`"${t}"`),
    },
    screenshot: async () => Buffer.from('png'),
  };
}

const cfgBase = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autosky-cfg-'));
  const arq = path.join(dir, 'autosky.json');
  fs.writeFileSync(arq, JSON.stringify({ endereco: 'https://exemplo.invalid/software/html5.html', garagem: 'GARAGEM TESTE', responsavel: '999' }));
  const cfg = lerConfig(arq);
  // Sem esperas nos testes.
  return { ...cfg, esperaAbrir: 0, esperaGravar: 0, esperaTab: 0, atrasoTecla: 0, sequencia: cfg.sequencia.map((p) => ({ ...p, esperar: p.esperar ? 1 : undefined })) };
};

const dados = {
  veiculo: '134', garagem: 'GARAGEM TESTE', responsavel: '999', tipo: 'CORRETIVA', area: 'ELETRICA',
  reclamacao: 'Lâmpada do salão apagada,\nlado direito: 3ª fileira', observacoes: 'Aberta pelo app',
};

// Leitor de tela falso: devolve uma resposta por etapa.
function leitor(respostas) {
  let i = 0;
  return async () => respostas[Math.min(i++, respostas.length - 1)];
}
const LISTA = { tela: 'lista_os', numero_os: '', mensagem: '', campos: {} };
const ABERTA = { tela: 'os_simplificada', numero_os: '126054', mensagem: '', campos: {} };
const PREENCHIDA = {
  tela: 'os_simplificada', numero_os: '126054', mensagem: '',
  campos: { veiculo: '134', garagem: 'GARAGEM TESTE', responsavel_codigo: '999', tipo_manutencao: 'CORRETIVA', area: 'ELETRICA', reclamacao: 'Lampada do salao' },
};

test('texto digitável: sem acentos, sem símbolos de teclado e sem Enter', () => {
  assert.equal(textoDigitavel(dados.reclamacao), 'Lampada do salao apagada. lado direito 3a fileira');
  assert.equal(textoDigitavel('Freio: "chiando" / 50%'), 'Freio chiando 50');
  assert.equal(textoDigitavel('a'.repeat(50), 10), 'aaaaaaaaaa');
});

test('preenche a OS pelo teclado na ordem do Tab e para antes do Gravar', async () => {
  const pagina = paginaFalsa();
  const salvos = [];
  const res = await preencherOS({
    pagina, lerTela: leitor([LISTA, ABERTA, PREENCHIDA]), dados, cfg: cfgBase(),
    salvarPrint: (etapa) => { salvos.push(etapa); return `os/x-${etapa}.png`; }, log: () => {},
  });
  assert.deepEqual(res, { numero: '126054', gravada: false, prints: ['os/x-1-antes.png', 'os/x-2-aberta.png', 'os/x-3-preenchida.png'] });
  const teclas = pagina.eventos.filter((e) => !e.startsWith('clique'));
  assert.deepEqual(teclas, [
    'Alt+I',
    '"134"', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab',
    '"GARAGEM TESTE"', 'Tab',
    '"999"', 'Tab', 'Tab',
    'Tab', 'Tab', 'Tab', 'Tab',
    '"CORRETIVA"', 'Tab',
    '"ELETRICA"', 'Tab',
    'Tab',
    '"Lampada do salao apagada. lado direito 3a fileira"', 'Tab',
    '"Aberta pelo app"',
  ]);
  assert.ok(!teclas.includes('Alt+G'));
  assert.equal(SEQUENCIA_PADRAO.length > 0, true);
});

test('com "gravar": true, aperta Alt+G e confere que a OS fechou', async () => {
  const pagina = paginaFalsa();
  const cfg = { ...cfgBase(), gravar: true };
  const res = await preencherOS({ pagina, lerTela: leitor([LISTA, ABERTA, PREENCHIDA, LISTA]), dados, cfg, salvarPrint: (e) => e, log: () => {} });
  assert.equal(res.gravada, true);
  assert.equal(res.numero, '126054');
  assert.equal(pagina.eventos.at(-1), 'Alt+G');
});

test('depois do Gravar com mensagem na tela, pede conferência', async () => {
  const cfg = { ...cfgBase(), gravar: true };
  const res = await preencherOS({
    pagina: paginaFalsa(), dados, cfg, salvarPrint: (e) => e, log: () => {},
    lerTela: leitor([LISTA, ABERTA, PREENCHIDA, { ...PREENCHIDA, mensagem: 'Informe a Área' }]),
  });
  assert.equal(res.gravada, false);
  assert.match(res.aviso, /Informe a Área/);
});

test('não grava se um campo não ficou certo', async () => {
  const cfg = { ...cfgBase(), gravar: true };
  const pagina = paginaFalsa();
  await assert.rejects(
    preencherOS({ pagina, dados, cfg, salvarPrint: (e) => e, log: () => {},
      lerTela: leitor([LISTA, ABERTA, { ...PREENCHIDA, campos: { ...PREENCHIDA.campos, garagem: '' } }]) }),
    (e) => /Garagem/.test(e.message) && e.prints.length === 3,
  );
  assert.ok(!pagina.eventos.includes('Alt+G'));
});

test('para antes de começar se o Auto.Sky pede login, está em outra tela ou já tem uma OS aberta', async () => {
  const rodar = (tela, opcoes) => preencherOS({ pagina: paginaFalsa(opcoes), dados, cfg: cfgBase(), salvarPrint: (e) => e, log: () => {}, lerTela: leitor([tela]) });
  await assert.rejects(rodar(LISTA, { temTela: false }), /não está aberto ou pede login/);
  await assert.rejects(rodar({ ...LISTA, tela: 'login' }), /pede login/);
  await assert.rejects(rodar({ ...LISTA, tela: 'outra' }), /não está na tela Ordens de Serviço/);
  await assert.rejects(rodar(ABERTA), /Já há uma OS aberta/);
  await assert.rejects(rodar({ ...LISTA, mensagem: 'Sessão expirada' }), /Sessão expirada/);
});

// ---------- Rotas do painel ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-autosky-'));
const cfgArq = path.join(dir, 'autosky.json');
fs.writeFileSync(cfgArq, JSON.stringify({
  endereco: 'https://exemplo.invalid/software/html5.html', garagem: 'GARAGEM TESTE', responsavel: '999',
  navegador: 'canal-que-nao-existe', // o navegador não abre: o lançamento termina em erro, sem abrir janela
}));
process.env.DATA_DIR = dir;
process.env.PAINEL_PIN = '4321';
process.env.ANALISE = 'off';
process.env.TRANSCRICAO = 'off';
process.env.AUTOSKY_CONFIG = cfgArq;
process.env.AUTOSKY_PERFIL = path.join(dir, 'perfil');
process.env.AUTOSKY_VISAO = 'off';

let servidor;
let base;
let cookie;
before(async () => {
  servidor = await require('../../backend/server').iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
  const login = await fetch(`${base}/api/painel/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '4321' }) });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(() => {
  servidor.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ID = '7a1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
const post = (caminho, corpo) => fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...CHAVE }, body: JSON.stringify(corpo || {}) });
const relatoNoPainel = async () => (await (await fetch(`${base}/api/painel/relatos`, { headers: { Cookie: cookie } })).json()).find((r) => r.id === ID);

test('painel: rascunho, aprovação, erro do robô, confirmação do número', async () => {
  const novo = await post('/api/relatos', { id: ID, matricula: '1020', veiculo: '134', categoria: 'freio', podeSeguir: false, descricao: 'Freio chiando', km: 1000 });
  assert.equal(novo.status, 201);

  const ind = await (await fetch(`${base}/api/painel/indicadores`, { headers: { Cookie: cookie } })).json();
  assert.equal(ind.autosky.ligado, true);
  assert.equal(ind.autosky.gravaSozinho, false);
  assert.ok(ind.autosky.areas.includes('MECANICA'));

  let r = await relatoNoPainel();
  assert.equal(r.lancamento.rascunho.area, 'MECANICA');
  assert.match(r.lancamento.rascunho.reclamacao, /Freio chiando/);
  assert.match(r.lancamento.rascunho.observacoes, /NAO pode seguir/);

  assert.equal((await post(`/api/painel/relatos/${ID}/autosky`, { area: 'XYZ', reclamacao: 'a' })).status, 400);
  assert.equal((await post(`/api/painel/relatos/${ID}/autosky`, { area: 'MECANICA', reclamacao: '' })).status, 400);
  const aprovar = await post(`/api/painel/relatos/${ID}/autosky`, { area: 'MECANICA', reclamacao: 'Freio chiando na frente', observacoes: 'teste' });
  assert.equal(aprovar.status, 202);

  // O navegador não abre (canal inexistente): o robô para com erro e não tenta sozinho de novo.
  for (let i = 0; i < 100; i++) {
    r = await relatoNoPainel();
    if (r.lancamento.status === 'erro') break;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.equal(r.lancamento.status, 'erro');
  assert.ok(r.lancamento.erro);
  assert.deepEqual(r.lancamento.aprovado, { area: 'MECANICA', reclamacao: 'Freio chiando na frente', observacoes: 'teste' });

  assert.equal((await post(`/api/painel/relatos/${ID}/autosky/confirmar`, { numero: '' })).status, 400);
  assert.equal((await post(`/api/painel/relatos/${ID}/autosky/confirmar`, { numero: '126054' })).status, 200);
  r = await relatoNoPainel();
  assert.equal(r.status, 'os_aberta');
  assert.equal(r.numero_os, '126054');
  assert.equal(r.lancamento.status, 'lancada');
  assert.equal(r.lancamento.rascunho, null);
  assert.equal((await post(`/api/painel/relatos/${ID}/autosky`, { area: 'MECANICA', reclamacao: 'de novo' })).status, 409);
});
