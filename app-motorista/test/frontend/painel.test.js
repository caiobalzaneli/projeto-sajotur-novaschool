'use strict';
// Painel da oficina no Chromium: login de verdade e, para ver todos os casos, relatos simulados.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { subirServidor, abrirNavegador, esperar } = require('./ajuda');

let srv;
let nav;
before(async () => {
  srv = await subirServidor();
  nav = await abrirNavegador();
});
after(async () => {
  await nav.fechar();
  srv.fechar();
});

test('login com PIN errado avisa; com o certo abre o painel vazio; sair volta ao login', async () => {
  const page = await nav.pagina();
  await page.goto(`${srv.base}/painel`);
  await page.waitForSelector('#tela-login:not([hidden])');
  await page.fill('input[name=pin]', '0000');
  await page.click('#form-login button');
  await esperar(async () => /PIN incorreto/.test(await page.textContent('#erro-login')));
  await page.fill('input[name=pin]', '4321');
  await page.click('#form-login button');
  await page.waitForSelector('#tela-painel:not([hidden])');
  assert.equal(await page.isVisible('#vazio'), true);
  assert.match(await page.textContent('#indicadores'), /relatos recebidos/);
  await page.click('#btn-sair');
  await page.waitForSelector('#tela-login:not([hidden])');
  assert.deepEqual(page.erros, []);
});

const agora = new Date().toISOString();
const ANALISE = {
  coerente: false, categoria_sugerida: 'freio', divergencia: 'Fala de freio.', alerta_seguranca: 'Freio fraco.',
  resumo_os: 'Freio dianteiro sem pressão.', informacoes_os: { sistema: 'Freio', sintoma: 'Pedal baixo' },
  pendencias: ['Desde quando'], analise_mecanica: 'Pode ser vazamento.', causas_provaveis: ['Vazamento'], inspecionar: ['Fluido'],
  risco: 'alto', veredito_pode_seguir: 'nao', motivo_veredito: 'Freio sem pressão.',
};
const base = (n, extra) => ({
  id: `7c7c7c7c-0000-4000-8000-00000000000${n}`, matricula: '10', motorista: null, veiculo: '094', categoria: 'pneu', km: null, local: null,
  pode_seguir: 1, descricao: `Relato ${n}`, audio: null, foto: null, sugestao_simples: 0, completo: 1, status: 'novo', numero_os: null,
  observacao: null, criado_em: agora, os_aberta_em: null, analise: null, analise_status: null, rodadas: [], lancamento: null, ...extra,
});
const RELATOS = [
  base(1, {
    motorista: 'Ana', km: 152300, local: 'Garagem', audio: 'a.webm', foto: 'f.jpg', transcricao_status: 'ok', transcricao: '',
    analise: ANALISE, analise_status: 'perguntas', preenchido_ia: ['veiculo', 'pode_seguir', 'outro'], pode_seguir: 0, completo: 0, sugestao_simples: 1,
    rodadas: [
      { perguntas: [{ pergunta: 'Qual lado?' }, { pergunta: 'Barulho?' }, { pergunta: 'Luz?' }], respostas: ['Direito', '', ''], respondido_em: agora,
        audios: [{ indice: 1, audio: 'r1.webm', transcricao_status: 'ok', transcricao: 'sim' }, { indice: 2, audio: 'r2.webm', transcricao_status: 'pendente' }] },
      { perguntas: [{ pergunta: 'Mais algo?' }], respostas: null, respondido_em: null },
    ],
    lancamento: { rascunho: { area: 'Elétrica', reclamacao: 'Freio', observacoes: 'obs' } },
  }),
  base(2, {
    categoria: 'iluminacao', audio: 'b.webm', transcricao_status: 'pendente', analise: { ...ANALISE, coerente: true, risco: 'medio', veredito_pode_seguir: 'sim', resumo_os: '', informacoes_os: null, pendencias: [], analise_mecanica: '', causas_provaveis: [], inspecionar: [], alerta_seguranca: '' },
    analise_status: 'pendente',
    rodadas: [{ perguntas: [{ pergunta: 'Onde?' }], respostas: [''], respondido_em: agora, audio: 'rod.webm', transcricao_status: 'pendente' },
      { perguntas: [{ pergunta: 'E agora?' }], respostas: [''], respondido_em: agora, audio: 'rod2.webm', transcricao_status: 'ok', transcricao: '' },
      { perguntas: [{ pergunta: 'Fim?' }], respostas: [''], respondido_em: agora, audio: 'rod3.webm', transcricao_status: 'erro' },
      { perguntas: [{ pergunta: 'Vazia?' }], respostas: [''], respondido_em: agora, audios: [{ indice: 0, audio: 'x.webm', transcricao_status: 'erro' }] },
      { perguntas: [{ pergunta: 'Sem nada?' }], respostas: [''], respondido_em: agora }],
    lancamento: { status: 'conferir', erro: 'Confira a tela.', prints: ['p1.png', 'p2.png'], numero: '55', rascunho: { area: 'Outra', reclamacao: 'x' } },
  }),
  base(3, { veiculo: '', categoria: '', audio: 'c.webm', transcricao_status: 'erro', analise_status: 'erro', analise_erro: 'sem crédito', lancamento: { status: 'erro', erro: 'Robô caiu.' } }),
  base(4, { status: 'os_aberta', numero_os: '9', os_aberta_em: agora, analise: { ...ANALISE, coerente: true, veredito_pode_seguir: 'sim' }, analise_status: 'completa', lancamento: { status: 'lancada', numero: '9', lancado_em: agora, prints: ['p.png'] } }),
  base(5, { analise_status: 'pendente', lancamento: { status: 'fila' } }),
  base(6, { veiculo: '', status: 'em_analise', analise: { ...ANALISE, categoria_sugerida: null }, analise_status: 'completa', lancamento: { status: 'conferir', erro: '' } }),
];
const INDICADORES = {
  total: 6, completos: 3, pendentes: 4, osAbertas: 1, medianaMinutosRelatoOS: 95, sugestaoSimples: 1, prontosParaOS: 1,
  aguardandoMotorista: 1, divergencias: 1, transcricao: 'iniciando', transcricoesPendentes: 2, analise: 'sem_credito',
  autosky: { ligado: true, leTela: false, areas: ['Mecânica', 'Elétrica'] },
};

async function painelSimulado({ indicadores = INDICADORES } = {}) {
  const page = await nav.pagina();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const chamadas = [];
  const estado = { falhar: false, lista: RELATOS, indicadores, sessao: true };
  await page.route('**/api/config', (route) => route.fulfill({
    json: { categorias: [{ id: 'pneu', nome: 'Pneu / roda', critico: true }, { id: 'freio', nome: 'Freio', critico: true }, { id: 'iluminacao', nome: 'Lâmpada' }],
      veiculos: [{ prefixo: '094', tipo: 'Urbano' }, 'A10'] },
  }));
  await page.route('**/api/painel/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    chamadas.push(`${req.method()} ${url.pathname}${url.search}`);
    if (!estado.sessao) return route.fulfill({ status: 401, json: { erro: 'Entre com o PIN do painel' } });
    if (url.pathname === '/api/painel/indicadores') return route.fulfill({ json: estado.indicadores });
    if (url.pathname === '/api/painel/relatos') {
      const filtro = url.searchParams.get('status');
      return route.fulfill({ json: filtro ? estado.lista.filter((r) => r.status === filtro) : estado.lista });
    }
    if (estado.falhar) return route.fulfill({ status: 400, json: { erro: 'Recusado pelo teste' } });
    return route.fulfill({ json: { ok: true } });
  });
  page.on('dialog', (d) => { chamadas.push(`alerta ${d.message()}`); d.accept(); });
  await page.goto(`${srv.base}/painel`);
  await page.waitForSelector('#tela-painel:not([hidden])');
  return { page, chamadas, estado };
}

// Procura pela descrição exata: "relato 10/12" (a data no cartão) também contém "Relato 1" sem diferenciar maiúsculas.
const cartao = (page, n) => page.locator('article.relato', { has: page.locator('.descricao', { hasText: new RegExp(`^Relato ${n}$`) }) });

test('painel mostra análise, veredito, perguntas, áudios e situação do robô', async () => {
  const { page } = await painelSimulado();
  await page.selectOption('#filtro', '');
  await esperar(async () => (await page.locator('article.relato').count()) === 6);
  const texto = await page.textContent('#relatos');
  for (const trecho of ['NÃO PODE SEGUIR VIAGEM', 'aguardando o motorista', 'Preenchido pela IA', 'Relato diferente do tipo marcado (parece ser: Freio)',
    '⚠️ Freio fraco.', 'Resumo para a OS', 'Ainda falta saber', 'risco alto', 'aguardando resposta', '(sem resposta)', 'Transcrevendo a resposta…',
    '(áudio sem fala reconhecível)', 'Não foi possível transcrever', 'IA analisando as respostas', 'A análise pela IA falhou: sem crédito',
    'OS Nº 9 lançada', 'Na fila do robô', 'Confira a tela.', 'Robô caiu.', 'Carro não informado · defeito não informado', '152.300 km',
    'Resposta em áudio sem transcrição', 'Resposta falada sem transcrição', 'risco médio']) {
    assert.ok(texto.includes(trecho), `faltou: ${trecho}`);
  }
  assert.match(await page.textContent('#alerta-parados'), /2 carros não podem seguir viagem.*carro 094, carro sem número/s);
  assert.match(await page.textContent('#aviso-transcricao'), /2 áudio\(s\) na fila/);
  assert.match(await page.textContent('#aviso-analise'), /crédito/);
  assert.match(await page.textContent('#aviso-autosky'), /não consegue ler a tela/);
  assert.match(await page.textContent('#indicadores'), /1,6 h/);
  assert.equal(await page.getAttribute('article.relato h2', 'title'), 'Urbano');
  assert.deepEqual(page.erros, []);
});

test('ações do painel: salvar, copiar resumo, analisar de novo, lançar, confirmar e cancelar no robô', async () => {
  const { page, chamadas, estado } = await painelSimulado();
  await page.selectOption('#filtro', '');
  await esperar(async () => (await page.locator('article.relato').count()) === 6);

  const c1 = cartao(page, 1);
  await c1.locator('button', { hasText: 'Copiar resumo' }).click();
  await esperar(async () => (await c1.locator('button', { hasText: 'Copiado!' }).count()) === 1);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Freio dianteiro sem pressão.\nSistema: Freio\nSintoma: Pedal baixo/);
  await c1.locator('button', { hasText: 'Analisar de novo' }).click();
  await c1.locator('summary', { hasText: 'Revisar e lançar' }).click();
  assert.equal(await c1.locator('select[name=area]').inputValue(), 'Elétrica');
  await c1.locator('textarea[name=reclamacao]').fill('Freio dianteiro');
  await c1.locator('button', { hasText: 'Aprovar e lançar' }).click();

  const c2 = cartao(page, 2);
  await c2.locator('input[name=numero]').fill('56');
  await c2.locator('button', { hasText: 'Confirmar: OS gravada' }).click();
  await c2.locator('summary', { hasText: 'lançar de novo' }).click();
  assert.equal(await c2.locator('select[name=area]').inputValue(), 'Mecânica', 'área que não existe volta para a primeira');
  await c2.locator('button', { hasText: 'Lançar de novo no Auto.Sky' }).click();
  await cartao(page, 3).locator('button', { hasText: 'Desistir do robô' }).click();

  const c4 = cartao(page, 4);
  await c4.locator('select[name=status]').selectOption('descartado');
  await c4.locator('input[name=observacao]').fill('ok');
  await c4.locator('.acoes button').click();
  await page.click('#btn-autosky');
  await page.click('#btn-atualizar');

  await esperar(() => chamadas.some((c) => c.startsWith('alerta Janela do Auto.Sky')));
  for (const esperado of ['POST /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000001/analisar', 'POST /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000001/autosky',
    'POST /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000002/autosky/confirmar', 'POST /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000002/autosky',
    'POST /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000003/autosky/cancelar', 'PATCH /api/painel/relatos/7c7c7c7c-0000-4000-8000-000000000004',
    'POST /api/painel/autosky/abrir']) {
    assert.ok(chamadas.includes(esperado), `faltou: ${esperado}`);
  }

  // Erros das ações aparecem no cartão ou num alerta.
  estado.falhar = true;
  await esperar(async () => (await page.locator('article.relato').count()) === 6);
  await cartao(page, 4).locator('.acoes button').click();
  await esperar(async () => /Recusado pelo teste/.test(await cartao(page, 4).locator('.acoes .erro').textContent()));
  await cartao(page, 3).locator('button', { hasText: 'Desistir do robô' }).click();
  await esperar(async () => /Recusado pelo teste/.test(await cartao(page, 3).locator('.lancar-os .erro').textContent()));
  await cartao(page, 1).locator('button', { hasText: 'Analisar de novo' }).click();
  await page.click('#btn-autosky');
  await esperar(() => chamadas.filter((c) => c === 'alerta Recusado pelo teste').length === 2);

  // Copiar sem permissão mostra o aviso.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('negado')); });
  await cartao(page, 1).locator('button', { hasText: 'Copiar resumo' }).click();
  await esperar(async () => (await cartao(page, 1).locator('button', { hasText: 'Não foi possível copiar' }).count()) === 1);

  // Sessão vencida volta ao login.
  estado.sessao = false;
  await page.click('#btn-atualizar');
  await page.waitForSelector('#tela-login:not([hidden])');
  assert.deepEqual(page.erros, []);
});

test('avisos do painel para cada situação da transcrição, da IA e do robô', async () => {
  const casos = [
    [{ transcricao: 'indisponivel', analise: 'desligada', autosky: { erroConfig: 'falta a área', areas: [] } }, /indisponível/, /desligada/, /falta a área/],
    [{ transcricao: 'desligada', analise: 'erro_webhook', autosky: { situacao: 'sem_playwright', areas: [] } }, /desligada/, /n8n/, /não está instalado/],
    [{ transcricao: 'ok', analise: 'ativa', total: 0 }, /^$/, /^$/, /^$/],
  ];
  for (const [ind, transcricao, analise, autosky] of casos) {
    const { page } = await painelSimulado({ indicadores: { ...INDICADORES, autosky: undefined, ...ind } });
    assert.match(await page.textContent('#aviso-transcricao'), transcricao);
    assert.match(await page.textContent('#aviso-analise'), analise);
    assert.match(await page.textContent('#aviso-autosky'), autosky);
  }
});
