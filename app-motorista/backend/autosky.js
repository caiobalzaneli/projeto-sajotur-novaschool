'use strict';
// Lançamento da OS no Auto.Sky depois da aprovação no painel.
// Uma OS por vez: a pessoa aprova no painel (Área, Reclamação, Observações) e o robô preenche a OS
// na janela do Auto.Sky aberta neste computador. Configuração em config/autosky.json (fora do Git);
// sem esse arquivo, o lançamento fica desligado e o painel continua com o registro manual do nº da OS.
//
// Situações do lançamento (coluna os_lancamento_status):
//   fila      → aprovado, esperando o robô
//   lancando  → o robô está preenchendo
//   conferir  → preenchida (ou gravada com aviso): uma pessoa confere na tela do Auto.Sky e confirma aqui
//   lancada   → gravada; o relato vira "OS aberta no Auto.Sky" com o número da OS
//   erro      → o robô parou; a mensagem diz o que fazer. Não tenta de novo sozinho (para não duplicar a OS).

const fs = require('node:fs');
const path = require('node:path');
const robo = require('./autosky-robo');

const AREAS_PADRAO = [
  { nome: 'BORRACHARIA' }, { nome: 'ELETRICA' }, { nome: 'FUNILARIA' }, { nome: 'LIMPEZA' }, { nome: 'LUBRIFICACAO' },
  { nome: 'MANUTENÇÃO / SEGURANÇA', digitar: 'MANUTEN' }, { nome: 'MECANICA' }, { nome: 'MONTAGEM/TORNEARIA', digitar: 'MONTAGEM' },
];
const AREA_POR_CATEGORIA_PADRAO = {
  iluminacao: 'ELETRICA', limpador: 'ELETRICA', eletrica: 'ELETRICA', ar: 'ELETRICA',
  banco: 'FUNILARIA', porta: 'FUNILARIA', carroceria: 'FUNILARIA',
  freio: 'MECANICA', direcao: 'MECANICA', suspensao: 'MECANICA', motor: 'MECANICA', outro: 'MECANICA',
  pneu: 'BORRACHARIA',
};

function lerConfig(arquivo) {
  if (!fs.existsSync(arquivo)) return null;
  const c = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const areas = (Array.isArray(c.areas) && c.areas.length ? c.areas : AREAS_PADRAO)
    .map((a) => (typeof a === 'string' ? { nome: a } : { nome: String(a.nome), digitar: a.digitar ? String(a.digitar) : undefined }));
  return {
    endereco: String(c.endereco || ''),
    garagem: String(c.garagem || ''),
    responsavel: String(c.responsavel || ''),
    tipo: String(c.tipo_manutencao || 'CORRETIVA'),
    areas,
    areaPorCategoria: { ...AREA_POR_CATEGORIA_PADRAO, ...(c.area_por_categoria || {}) },
    gravar: c.gravar === true, // false: o robô para antes do Gravar e uma pessoa confere
    canal: c.navegador === undefined ? 'msedge' : c.navegador,
    escala: Number(c.zoom || 0.9),
    oculto: c.oculto === true, // navegador sem janela (testes)
    sequencia: Array.isArray(c.sequencia) && c.sequencia.length ? c.sequencia : robo.SEQUENCIA_PADRAO,
    seletorTela: c.seletor_tela || '#JWTS_myCanvas',
    cliqueFoco: c.clique_foco === null ? null : { x: 300, doFundo: 15, ...(c.clique_foco || {}) },
    teclaIncluir: c.tecla_incluir || 'Alt+I',
    teclaGravar: c.tecla_gravar || 'Alt+G',
    esperaAbrir: Number(c.espera_abrir_ms || 3000),
    esperaGravar: Number(c.espera_gravar_ms || 4000),
    esperaTab: Number(c.espera_tab_ms || 250),
    atrasoTecla: Number(c.atraso_tecla_ms || 60),
    maxTexto: Number(c.max_texto || 900),
  };
}

function criarAutosky({
  db, categorias, mediaDir, arquivoConfig, perfilDir,
  // Para os testes: substituem o navegador e a leitura da tela.
  abrirPagina = null, lerTela = undefined,
}) {
  const log = (msg) => console.log(`[auto.sky] ${msg}`);
  let cfg = null;
  let erroConfig = '';
  try {
    cfg = lerConfig(arquivoConfig);
  } catch (e) {
    erroConfig = `config/autosky.json com erro: ${e.message}`;
    log(erroConfig);
  }
  const ligado = Boolean(cfg && cfg.endereco && cfg.garagem && cfg.responsavel) && (process.env.AUTOSKY || '').toLowerCase() !== 'off';
  if (cfg && !ligado && !erroConfig) erroConfig = 'config/autosky.json incompleto: preencha endereco, garagem e responsavel.';

  // AUTOSKY_VISAO_URL: outro endereço para a leitura da tela (o simulador de demonstração tem a sua, sem custo).
  const urlVisao = process.env.AUTOSKY_VISAO_URL || '';
  // A chave do OpenRouter só vai para o OpenRouter: com outro endereço, usa AUTOSKY_VISAO_CHAVE (ou nenhuma).
  const chave = urlVisao ? process.env.AUTOSKY_VISAO_CHAVE || 'demonstracao' : process.env.OPENROUTER_API_KEY || '';
  const urlIA = urlVisao || process.env.OPENROUTER_URL || `${(process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '')}/chat/completions`;
  const modeloVisao = process.env.AUTOSKY_MODELO_VISAO ?? 'google/gemini-2.5-flash';
  const leitor = lerTela !== undefined ? lerTela
    : (process.env.AUTOSKY_VISAO || '').toLowerCase() === 'off' ? null
      : robo.criarLeitorDeTela({ chave, url: urlIA, modelo: modeloVisao });
  // Sem a leitura da tela, o robô não tem como conferir: nunca grava sozinho.
  if (cfg && !leitor) cfg.gravar = false;

  const navegador = ligado && !abrirPagina
    ? robo.criarNavegador({ endereco: cfg.endereco, perfilDir, canal: cfg.canal, escala: cfg.escala, oculto: cfg.oculto, log })
    : null;
  const abrir = abrirPagina || (() => navegador.abrir());

  const printsDir = path.join(mediaDir, 'os');
  fs.mkdirSync(printsDir, { recursive: true });

  const colunas = new Set(db.prepare('PRAGMA table_info(relatos)').all().map((c) => c.name));
  for (const [nome, tipo] of [
    ['os_lancamento', 'TEXT'], ['os_lancamento_status', 'TEXT'], ['os_lancamento_erro', 'TEXT'],
    ['os_lancamento_prints', 'TEXT'], ['os_lancamento_numero', 'TEXT'], ['os_aprovado_em', 'TEXT'], ['os_lancado_em', 'TEXT'],
  ]) if (!colunas.has(nome)) db.exec(`ALTER TABLE relatos ADD COLUMN ${nome} ${tipo}`);

  const marcar = db.prepare(`UPDATE relatos SET os_lancamento_status = ?, os_lancamento_erro = ?, os_lancamento_prints = ?,
    os_lancamento_numero = COALESCE(?, os_lancamento_numero), atualizado_em = ? WHERE id = ?`);

  // Lançamento interrompido no meio (servidor fechado): pode ter ficado uma OS na tela. Uma pessoa confere.
  db.prepare(`UPDATE relatos SET os_lancamento_status = 'erro',
    os_lancamento_erro = 'O servidor foi fechado no meio do lançamento. Confira no Auto.Sky se a OS foi criada antes de tentar de novo.'
    WHERE os_lancamento_status = 'lancando'`).run();

  let ocupado = false;
  let situacao = ligado ? 'pronto' : 'desligado';
  let ultimoErro = '';

  function areaSugerida(r) {
    let a = null;
    try { a = r.analise ? JSON.parse(r.analise) : null; } catch { a = null; }
    // Se a IA viu que o relato é de outro tipo, usa o tipo que ela sugeriu.
    const categoria = a && a.coerente === false && a.categoria_sugerida ? a.categoria_sugerida : r.categoria;
    return cfg?.areaPorCategoria[categoria] || cfg?.areas[0]?.nome || '';
  }

  // O que o painel mostra já preenchido no formulário de aprovação.
  function rascunho(r) {
    let a = null;
    try { a = r.analise ? JSON.parse(r.analise) : null; } catch { a = null; }
    const nomes = Object.fromEntries(categorias.map((c) => [c.id, c.nome]));
    const reclamacao = a?.resumo_os || [nomes[r.categoria], r.descricao, r.transcricao].filter(Boolean).join('. ');
    const info = a?.informacoes_os || {};
    const obs = [
      'Aberta pelo app de relato do motorista',
      r.km !== null && r.km !== undefined ? `km informado ${r.km}` : null,
      r.pode_seguir === 0 ? 'motorista disse que NAO pode seguir' : null,
      a?.risco ? `risco ${a.risco}` : null,
      info.localizacao ? `local ${info.localizacao}` : null,
      info.quando_ocorre ? `quando ${info.quando_ocorre}` : null,
      info.desde_quando ? `desde ${info.desde_quando}` : null,
      info.luzes_painel ? `painel ${info.luzes_painel}` : null,
    ].filter(Boolean).join('. ');
    return { area: areaSugerida(r), reclamacao, observacoes: obs };
  }

  function salvarPrint(id) {
    return (etapa, png) => {
      const nome = `os/${id}-${etapa}.png`;
      fs.writeFileSync(path.join(mediaDir, nome), png);
      return nome;
    };
  }

  async function lancar(id) {
    const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
    if (!r || r.os_lancamento_status !== 'fila') return;
    const aprovado = JSON.parse(r.os_lancamento || '{}');
    const area = cfg.areas.find((x) => x.nome === aprovado.area);
    const dados = {
      veiculo: r.veiculo,
      garagem: cfg.garagem,
      responsavel: cfg.responsavel,
      tipo: cfg.tipo,
      area: area?.digitar || aprovado.area,
      reclamacao: aprovado.reclamacao,
      observacoes: aprovado.observacoes,
    };
    marcar.run('lancando', null, null, null, new Date().toISOString(), id);
    log(`lançando a OS do relato ${id} (carro ${r.veiculo})...`);
    try {
      const pagina = await abrir();
      const res = await robo.preencherOS({ pagina, lerTela: leitor, dados, cfg, salvarPrint: salvarPrint(id), log });
      const agora = new Date().toISOString();
      if (res.gravada && res.numero) {
        db.prepare(`UPDATE relatos SET os_lancamento_status = 'lancada', os_lancamento_erro = NULL, os_lancamento_prints = ?,
          os_lancamento_numero = ?, os_lancado_em = ?, status = 'os_aberta', numero_os = ?, os_aberta_em = COALESCE(os_aberta_em, ?),
          atualizado_em = ? WHERE id = ?`).run(JSON.stringify(res.prints), res.numero, agora, res.numero, agora, agora, id);
        log(`OS ${res.numero} gravada (relato ${id}).`);
      } else {
        const aviso = res.aviso || (res.gravada
          ? 'O robô apertou Gravar, mas não conseguiu ler o número da OS. Confira no Auto.Sky e digite o número.'
          : 'OS preenchida na tela do Auto.Sky. Confira os campos e aperte Gravar lá; depois confirme aqui o número da OS.');
        marcar.run('conferir', aviso, JSON.stringify(res.prints), res.numero || null, agora, id);
      }
      situacao = 'pronto';
      ultimoErro = '';
    } catch (e) {
      ultimoErro = e.message;
      situacao = e.codigo === 'sem_playwright' ? 'sem_playwright' : 'pronto';
      marcar.run('erro', e.message, JSON.stringify(e.prints || []), null, new Date().toISOString(), id);
      log(`não foi possível lançar a OS do relato ${id}: ${e.message}`);
    }
  }

  async function processarFila() {
    if (ocupado || !ligado) return;
    ocupado = true;
    try {
      for (;;) {
        const proximo = db.prepare("SELECT id FROM relatos WHERE os_lancamento_status = 'fila' ORDER BY os_aprovado_em LIMIT 1").get();
        if (!proximo) break;
        await lancar(proximo.id);
      }
    } finally {
      ocupado = false;
    }
  }

  function erro(msg, status = 400) {
    return Object.assign(new Error(msg), { status });
  }

  return {
    ligado,
    situacao: () => situacao,
    // Para o painel: se está ligado, as áreas e o modo (conferir antes de gravar ou gravar sozinho).
    info: () => ({
      ligado,
      situacao,
      erroConfig,
      ultimoErro,
      gravaSozinho: Boolean(cfg?.gravar),
      leTela: Boolean(leitor),
      areas: cfg ? cfg.areas.map((a) => a.nome) : [],
      fila: db.prepare("SELECT COUNT(*) AS n FROM relatos WHERE os_lancamento_status IN ('fila', 'lancando')").get().n,
    }),
    rascunho,
    // Aprovação no painel: confere os dados e põe na fila.
    aprovar(id, corpo) {
      if (!ligado) throw erro(erroConfig || 'Lançamento no Auto.Sky desligado: falta o arquivo config/autosky.json.', 503);
      const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
      if (!r) throw erro('Relato não encontrado', 404);
      if (!r.veiculo) throw erro('O relato ainda não tem o número do carro: confirme com o motorista antes de lançar');
      if (['fila', 'lancando'].includes(r.os_lancamento_status)) throw erro('Este relato já está sendo lançado no Auto.Sky', 409);
      if (r.os_lancamento_status === 'lancada' || r.status === 'os_aberta') throw erro(`Este relato já tem OS no Auto.Sky (Nº ${r.numero_os || r.os_lancamento_numero})`, 409);
      if (r.os_lancamento_status === 'conferir' && !corpo.deNovo) throw erro('A OS deste relato está esperando conferência no Auto.Sky. Confirme o número ou, se ela não foi gravada, use "Lançar de novo".', 409);
      const area = String(corpo.area || '');
      if (!cfg.areas.some((a) => a.nome === area)) throw erro('Escolha a Área');
      const reclamacao = String(corpo.reclamacao || '').trim().slice(0, 2000);
      if (!robo.textoDigitavel(reclamacao)) throw erro('Escreva a Reclamação');
      const observacoes = String(corpo.observacoes || '').trim().slice(0, 2000);
      const agora = new Date().toISOString();
      db.prepare(`UPDATE relatos SET os_lancamento = ?, os_lancamento_status = 'fila', os_lancamento_erro = NULL,
        os_lancamento_prints = NULL, os_lancamento_numero = NULL, os_aprovado_em = ?, atualizado_em = ? WHERE id = ?`)
        .run(JSON.stringify({ area, reclamacao, observacoes }), agora, agora, id);
      setImmediate(() => processarFila().catch((e) => log(`erro na fila: ${e.message}`)));
      return { ok: true };
    },
    // A pessoa conferiu e gravou no Auto.Sky: registra o número da OS.
    confirmar(id, numero) {
      const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
      if (!r) throw erro('Relato não encontrado', 404);
      if (!['conferir', 'erro'].includes(r.os_lancamento_status)) throw erro('Este relato não está esperando conferência', 409);
      const n = String(numero || '').trim().slice(0, 30);
      if (!n) throw erro('Informe o número da OS no Auto.Sky');
      const agora = new Date().toISOString();
      db.prepare(`UPDATE relatos SET os_lancamento_status = 'lancada', os_lancamento_erro = NULL, os_lancamento_numero = ?, os_lancado_em = ?,
        status = 'os_aberta', numero_os = ?, os_aberta_em = COALESCE(os_aberta_em, ?), atualizado_em = ? WHERE id = ?`)
        .run(n, agora, n, agora, agora, id);
      return { ok: true };
    },
    // Desiste do lançamento pelo robô (a OS não foi gravada, ou será registrada à mão).
    cancelar(id) {
      const r = db.prepare('SELECT os_lancamento_status FROM relatos WHERE id = ?').get(id);
      if (!r) throw erro('Relato não encontrado', 404);
      if (r.os_lancamento_status === 'lancando') throw erro('O robô está preenchendo esta OS agora. Espere terminar.', 409);
      if (r.os_lancamento_status === 'lancada') throw erro('Esta OS já foi lançada', 409);
      db.prepare(`UPDATE relatos SET os_lancamento_status = NULL, os_lancamento_erro = NULL, atualizado_em = ? WHERE id = ?`)
        .run(new Date().toISOString(), id);
      return { ok: true };
    },
    // Abre a janela do Auto.Sky para a pessoa fazer o login.
    async abrirJanela() {
      if (!ligado) throw erro(erroConfig || 'Lançamento no Auto.Sky desligado: falta o arquivo config/autosky.json.', 503);
      try {
        await abrir();
        situacao = 'pronto';
      } catch (e) {
        if (e.codigo === 'sem_playwright') situacao = 'sem_playwright';
        throw erro(e.message, 503);
      }
      return { ok: true };
    },
    iniciar() {
      if (!ligado) return log(erroConfig ? `desligado: ${erroConfig}` : 'desligado (sem config/autosky.json). O nº da OS é registrado à mão no painel.');
      log(`ligado: ${cfg.gravar ? 'grava a OS sozinho' : 'preenche a OS e para antes do Gravar, para uma pessoa conferir'}${leitor ? `; confere a tela pela IA (${urlVisao ? `leitura em ${urlVisao}` : modeloVisao})` : '; sem leitura da tela (AUTOSKY_VISAO=off ou sem chave do OpenRouter)'}.`);
      setImmediate(() => processarFila().catch((e) => log(`erro na fila: ${e.message}`)));
    },
    async parar() {
      if (navegador) await navegador.fechar();
    },
    processarFila, // para os testes
  };
}

module.exports = { criarAutosky, lerConfig, AREAS_PADRAO };
