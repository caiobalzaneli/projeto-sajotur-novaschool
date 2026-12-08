'use strict';
// Análise do relato pela IA (API do Claude), como um mecânico experiente faria:
// 1. confere se o que o motorista falou/escreveu bate com o tipo de defeito marcado;
// 2. avalia o defeito (causas prováveis, o que inspecionar, risco);
// 3. pergunta ao motorista o que falta para abrir a OS completa (qual roda, qual poltrona...),
//    em rodadas, até ter tudo ou chegar ao limite de rodadas.
//
// Vai para a Anthropic SÓ TEXTO: carro e tipo do carro, tipo de defeito, se pode seguir, km, local,
// o texto escrito, a transcrição do áudio e as respostas. Não vão o áudio, a foto, o nome nem a matrícula.
// Sem chave da API ou sem internet, o app funciona normalmente, só sem a análise.

const SISTEMA = `Você é um mecânico chefe experiente de uma oficina de ônibus (rodoviários, urbanos e micro-ônibus).
Os motoristas relatam defeitos pelo celular: marcam um tipo de defeito, dizem se o ônibus pode seguir viagem e contam o que aconteceu por áudio (transcrito automaticamente, pode ter erros de transcrição) ou por texto.

Sua tarefa, a cada análise:
1. Conferir se o relato bate com o tipo de defeito marcado. Se o motorista marcou um tipo e descreveu outro, aponte a divergência e sugira o tipo certo. Se ele marcou "Outro", sugira o tipo mais adequado da lista.
2. Analisar o defeito como mecânico: sistema e componente provável, causas prováveis e o que a oficina deve inspecionar primeiro.
3. Avaliar o risco. Se o relato indica perigo (por exemplo, freio falhando, direção travando, pneu com bolha, vazamento de combustível, fumaça, superaquecimento, luz vermelha no painel) e o motorista disse que o ônibus pode seguir, dê um alerta de segurança claro para a oficina.
4. Ver o que falta para a oficina abrir uma ordem de serviço (OS) completa e conseguir consertar sem precisar ligar para o motorista. Em geral, a OS precisa de:
   - o componente e a localização exata: eixo (dianteiro, traseiro, terceiro eixo), lado (motorista ou porta/passageiro), qual roda; número da poltrona; qual porta (dianteira, do meio, traseira); qual farol ou lâmpada (salão, painel, farol esquerdo...); qual janela; qual bagageiro;
   - o sintoma: o que acontece (barulho, vibração, puxa para um lado, pedal baixo ou duro, não liga, não fecha, pinga, cheiro, fumaça...);
   - quando acontece: ao frear, em curva, em velocidade, em subida, com o motor frio ou quente, ao dar partida, o tempo todo ou às vezes;
   - desde quando e se está piorando;
   - luzes ou alarmes no painel e mensagens no computador de bordo;
   - para poltrona, porta, ar e acabamento: o que está quebrado ou solto (encosto, reclinação, cinto, apoio de braço, braço da porta, vidro...).
   Só pergunte o que for útil para este defeito. Não pergunte o que o motorista já disse, nem o que a oficina descobre sozinha ao olhar o ônibus.
5. Fazer as perguntas ao motorista que faltam, no máximo 3 por rodada, as mais importantes primeiro.

Regras para as perguntas (o motorista lê no celular, com o ônibus parado):
- Português simples, frases curtas, uma coisa por pergunta, sem termos técnicos difíceis. Trate o motorista por "você".
- Quando ajudar, dê opções na própria pergunta (por exemplo: "Em qual roda? Dianteira ou traseira? Do lado do motorista ou da porta?").
- Nunca peça para o motorista desmontar, testar em movimento, dirigir para conferir ou fazer qualquer coisa arriscada.
- Se o motorista respondeu "não sei" ou não conseguiu responder, não insista na mesma pergunta.
- Se o relato já tem o necessário, não faça perguntas.

O resumo da OS é para o chefe de oficina colar no sistema de OS: objetivo, em uma a três frases, com carro, componente, localização e sintoma. Não invente nada que o motorista não disse: o que não se sabe fica nas pendências.`;

// Formato da resposta da IA (saída estruturada: a API garante este formato).
function esquema(categoriaIds) {
  const texto = { type: 'string' };
  const lista = { type: 'array', items: texto };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['coerente', 'divergencia', 'categoria_sugerida', 'analise_mecanica', 'causas_provaveis', 'inspecionar',
      'risco', 'alerta_seguranca', 'informacoes_os', 'pendencias', 'perguntas', 'completo_para_os', 'resumo_os'],
    properties: {
      coerente: { type: 'boolean', description: 'O relato bate com o tipo de defeito marcado?' },
      divergencia: { type: 'string', description: 'Explicação curta da divergência; vazio se coerente.' },
      categoria_sugerida: { type: 'string', enum: categoriaIds, description: 'Id do tipo de defeito que melhor descreve o relato.' },
      analise_mecanica: { type: 'string', description: 'Análise do mecânico, em 2 a 4 frases.' },
      causas_provaveis: lista,
      inspecionar: { ...lista, description: 'O que a oficina deve conferir primeiro.' },
      risco: { type: 'string', enum: ['baixo', 'medio', 'alto'] },
      alerta_seguranca: { type: 'string', description: 'Alerta para a oficina; vazio se não houver.' },
      informacoes_os: {
        type: 'object',
        additionalProperties: false,
        description: 'O que já se sabe para a OS. Use texto vazio para o que ainda não se sabe.',
        required: ['sistema', 'componente', 'localizacao', 'sintoma', 'quando_ocorre', 'desde_quando', 'luzes_painel'],
        properties: {
          sistema: texto, componente: texto, localizacao: texto, sintoma: texto,
          quando_ocorre: texto, desde_quando: texto, luzes_painel: texto,
        },
      },
      pendencias: { ...lista, description: 'Informações que ainda faltam para a OS completa.' },
      perguntas: {
        type: 'array',
        description: 'Perguntas para o motorista nesta rodada (no máximo 3). Lista vazia se não precisar de mais nada.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['pergunta', 'motivo'],
          properties: {
            pergunta: { type: 'string', description: 'A pergunta, como o motorista vai ler.' },
            motivo: { type: 'string', description: 'Para que a oficina precisa disso (curto).' },
          },
        },
      },
      completo_para_os: { type: 'boolean', description: 'Já dá para abrir a OS completa sem falar com o motorista?' },
      resumo_os: { type: 'string', description: 'Texto pronto para a OS.' },
    },
  };
}

function criarAnalise({ db, categorias, veiculos, transcricao }) {
  const desligada = (process.env.ANALISE || '').toLowerCase() === 'off';
  const modelo = process.env.ANALISE_MODELO || 'claude-opus-5-5';
  const maxRodadas = Math.max(1, Number(process.env.ANALISE_MAX_RODADAS) || 5);
  const nomes = Object.fromEntries(categorias.map((c) => [c.id, c]));
  const tipos = Object.fromEntries(veiculos.map((v) => [v.prefixo, v.tipo]));
  const formato = { type: 'json_schema', schema: esquema(categorias.map((c) => c.id)) };

  let Anthropic = null;
  let cliente = null;
  // desligada | sem_sdk | ativa | sem_chave | sem_conexao
  let situacao = 'ativa';
  if (desligada) situacao = 'desligada';
  else {
    try {
      const sdk = require('@anthropic-ai/sdk');
      Anthropic = sdk.default || sdk;
      // Credencial: ANTHROPIC_API_KEY (o iniciar.bat lê do arquivo chave-anthropic.txt) ou o login do "ant auth login".
      cliente = new Anthropic({ timeout: 120 * 1000, maxRetries: 2 });
    } catch (e) {
      situacao = 'sem_sdk';
      console.log(`[análise] pacote da API do Claude não instalado (rode "npm install" na pasta app-motorista): ${e.message}`);
    }
  }

  const emAndamento = new Set();
  const deNovo = new Set();
  const buscar = db.prepare('SELECT * FROM relatos WHERE id = ?');
  const rodadasDe = db.prepare('SELECT * FROM rodadas WHERE relato_id = ? ORDER BY numero');
  const marcarStatus = db.prepare('UPDATE relatos SET analise_status = ? WHERE id = ?');

  function log(msg) {
    console.log(`[análise] ${msg}`);
  }

  // O texto que vai para a IA: só o necessário para entender o defeito.
  function montarPedido(r, rodadas) {
    const cat = nomes[r.categoria] || { nome: r.categoria };
    const linhas = [
      `Carro: ${r.veiculo}${tipos[r.veiculo] ? ` (${tipos[r.veiculo]})` : ''}`,
      `Tipo de defeito marcado pelo motorista: ${cat.nome}${cat.critico ? ' (item de segurança)' : ''}`,
      `O ônibus pode seguir viagem, segundo o motorista: ${r.pode_seguir === 1 ? 'sim' : r.pode_seguir === 0 ? 'não' : 'não respondeu'}`,
    ];
    if (r.km !== null) linhas.push(`Km do odômetro: ${r.km}`);
    if (r.local) linhas.push(`Local: ${r.local}`);
    linhas.push(`Texto escrito pelo motorista: ${r.descricao || '(não escreveu)'}`);
    if (r.audio) {
      linhas.push(r.transcricao_status === 'ok'
        ? `Transcrição do áudio do motorista: ${r.transcricao || '(áudio sem fala reconhecível)'}`
        : 'Áudio do motorista: gravado, mas sem transcrição disponível (a oficina vai ouvir).');
    }
    if (r.foto) linhas.push('O motorista anexou uma foto, que a oficina vai ver (você não tem acesso a ela).');

    const respondidas = rodadas.filter((x) => x.respondido_em);
    if (respondidas.length) {
      linhas.push('', 'Perguntas já feitas e respostas do motorista:');
      for (const x of respondidas) {
        const perguntas = JSON.parse(x.perguntas);
        const respostas = JSON.parse(x.respostas || '[]');
        perguntas.forEach((p, i) => {
          linhas.push(`- Pergunta: ${p.pergunta}`);
          linhas.push(`  Resposta escrita: ${respostas[i] || '(não escreveu)'}`);
        });
        if (x.audio) {
          linhas.push(x.transcricao_status === 'ok'
            ? `  Resposta em áudio (transcrita), para as perguntas acima: ${x.transcricao || '(sem fala reconhecível)'}`
            : '  Respondeu também por áudio, sem transcrição disponível.');
        }
      }
    }
    const rodada = respondidas.length + 1;
    linhas.push('', rodada >= maxRodadas
      ? `Esta é a análise final (rodada ${rodada} de ${maxRodadas}): NÃO faça perguntas. Deixe nas pendências o que ainda falta e escreva o melhor resumo possível.`
      : `Esta é a rodada ${rodada} de no máximo ${maxRodadas}.`);
    return linhas.join('\n');
  }

  async function chamarIA(pedido) {
    const resposta = await cliente.beta.messages.create({
      model: modelo,
      max_tokens: 16000,
      // Se o filtro de segurança recusar o pedido, a API tenta de novo em outro modelo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: formato },
      system: SISTEMA,
      messages: [{ role: 'user', content: pedido }],
    });
    if (resposta.stop_reason === 'refusal') throw new Error('a IA recusou analisar este relato');
    if (resposta.stop_reason === 'max_tokens') throw new Error('resposta da IA cortada (limite de tamanho)');
    const bloco = resposta.content.find((b) => b.type === 'text');
    if (!bloco) throw new Error('resposta da IA sem texto');
    return JSON.parse(bloco.text);
  }

  // Deixa a saída da IA dentro dos limites que o app espera.
  function limpar(a, ultimaRodada) {
    const t = (v, max = 1000) => String(v ?? '').trim().slice(0, max);
    const l = (v, n = 8) => (Array.isArray(v) ? v.map((x) => t(x, 300)).filter(Boolean).slice(0, n) : []);
    const info = a.informacoes_os || {};
    const perguntas = ultimaRodada ? [] : (Array.isArray(a.perguntas) ? a.perguntas : [])
      .map((p) => ({ pergunta: t(p?.pergunta, 300), motivo: t(p?.motivo, 300) }))
      .filter((p) => p.pergunta)
      .slice(0, 3);
    return {
      coerente: a.coerente !== false,
      divergencia: t(a.divergencia, 500),
      categoria_sugerida: nomes[a.categoria_sugerida] ? a.categoria_sugerida : null,
      analise_mecanica: t(a.analise_mecanica, 1500),
      causas_provaveis: l(a.causas_provaveis),
      inspecionar: l(a.inspecionar),
      risco: ['baixo', 'medio', 'alto'].includes(a.risco) ? a.risco : 'medio',
      alerta_seguranca: t(a.alerta_seguranca, 500),
      informacoes_os: Object.fromEntries(['sistema', 'componente', 'localizacao', 'sintoma', 'quando_ocorre', 'desde_quando', 'luzes_painel']
        .map((k) => [k, t(info[k], 300)])),
      pendencias: l(a.pendencias),
      perguntas,
      completo_para_os: Boolean(a.completo_para_os) && !perguntas.length,
      resumo_os: t(a.resumo_os, 1500),
    };
  }

  // Espera a transcrição do áudio (do relato ou da última resposta) antes de analisar.
  function esperandoAudio(r, rodadas) {
    if (!transcricao.vaiTranscrever()) return false;
    const ultima = rodadas.filter((x) => x.respondido_em).at(-1);
    return (r.audio && r.transcricao_status === 'pendente') || Boolean(ultima?.audio && ultima.transcricao_status === 'pendente');
  }

  async function analisar(id) {
    const r = buscar.get(id);
    if (!r || !['pendente', 'erro'].includes(r.analise_status)) return;
    const rodadas = rodadasDe.all(id);
    if (esperandoAudio(r, rodadas)) return; // a transcrição chama de novo quando terminar
    if (!cliente || situacao === 'desligada') return;

    const respondidas = rodadas.filter((x) => x.respondido_em).length;
    const ultimaRodada = respondidas + 1 >= maxRodadas;
    let resultado;
    try {
      resultado = limpar(await chamarIA(montarPedido(r, rodadas)), ultimaRodada);
      situacao = 'ativa';
    } catch (e) {
      const e_ = (nome) => typeof Anthropic[nome] === 'function' && e instanceof Anthropic[nome];
      if (e_('AuthenticationError') || e_('PermissionDeniedError') || e_('CredentialsError')) situacao = 'sem_chave';
      else if (e_('APIConnectionError')) situacao = 'sem_conexao';
      db.prepare('UPDATE relatos SET analise_status = ?, analise_erro = ?, analise_tentativas = analise_tentativas + 1 WHERE id = ?')
        .run('erro', String(e.message || e).slice(0, 300), id);
      log(`não foi possível analisar o relato ${id}: ${e.message || e}`);
      return;
    }

    const agora = new Date().toISOString();
    const comPerguntas = resultado.perguntas.length > 0;
    db.prepare('UPDATE relatos SET analise = ?, analise_status = ?, analise_em = ?, analise_erro = NULL, analise_tentativas = 0 WHERE id = ?')
      .run(JSON.stringify(resultado), comPerguntas ? 'perguntas' : 'completa', agora, id);
    if (comPerguntas) {
      db.prepare('INSERT INTO rodadas (relato_id, numero, perguntas, criado_em) VALUES (?, ?, ?, ?)')
        .run(id, respondidas + 1, JSON.stringify(resultado.perguntas), agora);
    }
    log(`relato ${id}: ${comPerguntas ? `${resultado.perguntas.length} pergunta(s) para o motorista` : 'análise completa'}.`);
  }

  // Um relato por vez para cada id; se pedirem de novo durante a análise, roda mais uma vez no fim.
  function enfileirar(id) {
    if (emAndamento.has(id)) {
      deNovo.add(id);
      return;
    }
    emAndamento.add(id);
    analisar(id)
      .catch((e) => log(`erro inesperado no relato ${id}: ${e.message}`))
      .finally(() => {
        emAndamento.delete(id);
        if (deNovo.delete(id)) enfileirar(id);
      });
  }

  // Relatos que ficaram sem análise (servidor reiniciado, sem internet, transcrição que parou): tenta de novo.
  // Só os recentes e ainda abertos, para não gastar com relatos antigos.
  function revisar() {
    if (!cliente) return;
    const limite = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const lista = db.prepare(
      `SELECT id FROM relatos WHERE status IN ('novo', 'em_analise') AND recebido_em >= ?
       AND (analise_status = 'pendente' OR (analise_status = 'erro' AND analise_tentativas < 5))`
    ).all(limite);
    for (const { id } of lista) enfileirar(id);
  }

  let relogio = null;
  return {
    situacao: () => situacao,
    maxRodadas,
    iniciar() {
      if (desligada) return log('desligada (ANALISE=off).');
      if (!cliente) return;
      log(`ativa (modelo ${modelo}, até ${maxRodadas} rodadas de perguntas).`);
      revisar();
      relogio = setInterval(revisar, 2 * 60 * 1000);
      relogio.unref();
    },
    parar() {
      clearInterval(relogio);
    },
    // Pede análise (relato novo, áudio transcrito, motorista respondeu).
    pedir(id) {
      if (desligada) return;
      marcarStatus.run('pendente', id);
      enfileirar(id);
    },
    // Chamado quando a transcrição termina ou fica indisponível: retoma quem estava esperando o áudio.
    retomar(id) {
      enfileirar(id);
    },
    revisar,
  };
}

module.exports = { criarAnalise, SISTEMA };
