'use strict';
// Análise do relato pela IA, como um mecânico experiente faria:
// 1. tira do relato o carro, o tipo de defeito e se o ônibus pode rodar, quando o motorista contou tudo no áudio;
// 2. confere se o que o motorista falou/escreveu bate com o tipo de defeito marcado;
// 3. avalia o defeito (causas prováveis, o que inspecionar, risco);
// 4. faz de 3 a 5 perguntas sobre o defeito, em uma rodada; na segunda análise não pergunta mais.
//
// A IA fica fora deste servidor, chamada de um destes dois jeitos:
// - direto pela API do OpenRouter (OPENROUTER_API_KEY, modelo em LLM_MODELO), sem precisar do n8n;
// - por um webhook do n8n (ANALISE_WEBHOOK), em que o fluxo do n8n escolhe o modelo. Veja n8n/README.md.
// Com os dois configurados, vale o webhook.
//
// Vai para a IA SÓ TEXTO: carro e tipo do carro, tipo de defeito, se pode seguir, km, local,
// o texto escrito, a transcrição do áudio e as respostas. Não vão o áudio, a foto, o nome nem a matrícula.
// Sem IA configurada, ou com ela fora do ar, o app funciona normalmente, só sem a análise.

const SISTEMA = `Você é um mecânico chefe experiente de uma oficina de ônibus (rodoviários, urbanos e micro-ônibus).
Os motoristas relatam defeitos pelo celular, quase sempre num áudio só (transcrito automaticamente, pode ter erros de transcrição), às vezes por texto. No áudio eles dizem o número do carro, o que aconteceu e se o ônibus pode rodar. Quando o motorista já marcou o carro, o tipo de defeito ou se pode seguir, isso vem no pedido.

Sua tarefa, a cada análise:
0. Tirar do relato os dados que o motorista disse (dados_relato): o número do carro, exatamente como ele falou (só o número ou prefixo, sem a palavra "carro"; vazio se não disse), e se ele disse que o ônibus pode rodar ("sim"), que precisa parar ("nao") ou não disse ("nao_disse"). Não deduza: se ele não falou claramente, use vazio ou "nao_disse". O tipo de defeito vai em categoria_sugerida.
1. Conferir se o relato bate com o tipo de defeito marcado. Se o motorista marcou um tipo e descreveu outro, aponte a divergência e sugira o tipo certo. Se ele marcou "Outro", sugira o tipo mais adequado da lista.
2. Analisar o defeito como mecânico: sistema e componente provável, causas prováveis e o que a oficina deve inspecionar primeiro.
3. Avaliar o risco. Se o relato indica perigo (por exemplo, freio falhando, direção travando, pneu com bolha, vazamento de combustível, fumaça, superaquecimento, luz vermelha no painel) e o motorista disse que o ônibus pode seguir, dê um alerta de segurança claro para a oficina.
4. Dar o veredito: o ônibus pode seguir viagem ou não (veredito_pode_seguir), com o motivo para a oficina e uma mensagem curta para o motorista, que vai ler ou ouvir no celular. Seja conservador: na dúvida sobre a segurança (freio, direção, pneu, suspensão, luz vermelha ou alarme no painel, fumaça, cheiro de queimado, vazamento, superaquecimento, barulho forte), diga que NÃO pode seguir. Se o motorista disse que o ônibus precisa parar, nunca diga que pode seguir. A mensagem ao motorista é direta ("Não siga viagem: pare em local seguro e aguarde a oficina." ou "Pode seguir viagem com atenção. Se piorar, pare e avise."), sem termos técnicos.
5. Fazer de 3 a 5 perguntas sobre o defeito, a mais importante primeiro, para a oficina chegar ao diagnóstico e decidir se o ônibus pode rodar com segurança. Bons exemplos: o sintoma está piorando? Acende luz ou alarme no painel? O freio ou a direção respondem normalmente? Há fumaça, cheiro de queimado, barulho ou vazamento? Em qual roda ou eixo? Quando acontece (ao frear, em curva, com o motor frio)? Desde quando?
   Não pergunte o número do carro, o tipo de defeito nem se o ônibus pode rodar: o app pergunta isso à parte quando falta. Não pergunte o que o motorista já disse, nem detalhes que a oficina descobre sozinha ao olhar o ônibus (número da poltrona, qual lâmpada, qual janela).

Regras para as perguntas (o motorista lê no celular, com o ônibus parado):
- Português simples, frases curtas, uma coisa por pergunta, sem termos técnicos difíceis. Trate o motorista por "você".
- Quando ajudar, dê opções na própria pergunta (por exemplo: "Em qual roda? Dianteira ou traseira? Do lado do motorista ou da porta?").
- Nunca peça para o motorista desmontar, testar em movimento, dirigir para conferir ou fazer qualquer coisa arriscada.
- Se o motorista respondeu "não sei" ou não conseguiu responder, não insista na mesma pergunta.
- Mesmo com um relato bom, faça pelo menos 3 perguntas úteis para o diagnóstico, sem repetir o que ele já disse. No máximo 5.

O resumo da OS é para o chefe de oficina colar no sistema de OS: objetivo, em uma a três frases, com carro, componente, localização e sintoma. Não invente nada que o motorista não disse: o que não se sabe fica nas pendências.`;

// Formato da resposta da IA (saída estruturada: a API garante este formato).
function esquema(categoriaIds) {
  const texto = { type: 'string' };
  const lista = { type: 'array', items: texto };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['dados_relato', 'coerente', 'divergencia', 'categoria_sugerida', 'analise_mecanica', 'causas_provaveis', 'inspecionar',
      'risco', 'alerta_seguranca', 'veredito_pode_seguir', 'motivo_veredito', 'mensagem_motorista', 'informacoes_os', 'pendencias', 'perguntas', 'completo_para_os', 'resumo_os'],
    properties: {
      dados_relato: {
        type: 'object',
        additionalProperties: false,
        description: 'O que o motorista disse no relato sobre o carro e se o ônibus pode rodar.',
        required: ['carro', 'pode_seguir'],
        properties: {
          carro: { type: 'string', description: 'Número ou prefixo do carro como o motorista disse; vazio se não disse.' },
          pode_seguir: { type: 'string', enum: ['sim', 'nao', 'nao_disse'], description: 'O motorista disse que o ônibus pode rodar?' },
        },
      },
      coerente: { type: 'boolean', description: 'O relato bate com o tipo de defeito marcado?' },
      divergencia: { type: 'string', description: 'Explicação curta da divergência; vazio se coerente.' },
      categoria_sugerida: { type: 'string', enum: categoriaIds, description: 'Id do tipo de defeito que melhor descreve o relato.' },
      analise_mecanica: { type: 'string', description: 'Análise do mecânico, em 2 a 4 frases.' },
      causas_provaveis: lista,
      inspecionar: { ...lista, description: 'O que a oficina deve conferir primeiro.' },
      risco: { type: 'string', enum: ['baixo', 'medio', 'alto'] },
      alerta_seguranca: { type: 'string', description: 'Alerta para a oficina; vazio se não houver.' },
      veredito_pode_seguir: { type: 'string', enum: ['sim', 'nao'], description: 'O ônibus pode seguir viagem com segurança? Na dúvida, "nao".' },
      motivo_veredito: { type: 'string', description: 'Por que pode ou não seguir, para a oficina (uma frase).' },
      mensagem_motorista: { type: 'string', description: 'O que o motorista deve fazer agora, em português simples (uma ou duas frases).' },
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
        description: 'Perguntas para o motorista nesta rodada: de 3 a 5 sobre o defeito. Lista vazia na análise final.',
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

// A resposta do n8n pode vir em formatos diferentes, conforme o nó que respondeu:
// o objeto da análise, uma lista com ele, { analise }, ou o texto do modelo em output, text ou message.content
// (como devolve o Ollama), às vezes entre ```json e ```.
function extrairAnalise(dados) {
  if (Array.isArray(dados)) return extrairAnalise(dados[0]);
  if (typeof dados === 'string') {
    const limpo = dados.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return extrairAnalise(JSON.parse(limpo));
  }
  if (!dados || typeof dados !== 'object') throw new Error('resposta do webhook vazia');
  if ('perguntas' in dados || 'resumo_os' in dados) return dados;
  for (const chave of ['analise', 'json', 'output', 'text', 'response', 'content']) {
    if (dados[chave] !== undefined) return extrairAnalise(dados[chave]);
  }
  if (dados.message?.content !== undefined) return extrairAnalise(dados.message.content);
  if (dados.choices?.[0]?.message?.content !== undefined) return extrairAnalise(dados.choices[0].message.content);
  throw new Error('resposta do webhook sem a análise no formato esperado');
}

function criarAnalise({ db, categorias, veiculos, transcricao, aoAnalisar = () => {} }) {
  const webhook = (process.env.ANALISE_WEBHOOK || '').trim();
  const chaveOpenRouter = (process.env.OPENROUTER_API_KEY || '').trim();
  // LLM_BASE_URL e LLM_MODELO (com LLM_PROVEDOR=openrouter), como nos outros projetos.
  // OPENROUTER_URL e ANALISE_MODELO, os nomes antigos, ainda valem.
  const baseUrl = (process.env.LLM_BASE_URL || '').trim().replace(/\/+$/, '');
  const urlOpenRouter = process.env.OPENROUTER_URL || `${baseUrl || 'https://openrouter.ai/api/v1'}/chat/completions`;
  const modelo = (process.env.LLM_MODELO || process.env.ANALISE_MODELO || '').trim() || 'deepseek/deepseek-v4.1-flash';
  // Nem todo modelo aceita a saída estruturada (json_schema). Se o OpenRouter recusar, o servidor passa a
  // pedir o JSON pelas instruções (modo texto) e guarda essa escolha até reiniciar.
  let modoTexto = false;
  const via = webhook ? 'n8n' : chaveOpenRouter ? 'openrouter' : null;
  const desligada = (process.env.ANALISE || '').toLowerCase() === 'off' || !via;
  const token = (process.env.ANALISE_WEBHOOK_TOKEN || '').trim();
  const tempoLimite = Math.max(10, Number(process.env.ANALISE_TEMPO_LIMITE) || 300) * 1000;
  const maxRodadas = Math.max(1, Number(process.env.ANALISE_MAX_RODADAS) || 2);
  const nomes = Object.fromEntries(categorias.map((c) => [c.id, c]));
  const tipos = Object.fromEntries(veiculos.map((v) => [v.prefixo, v.tipo]));
  const formato = esquema(categorias.map((c) => c.id));

  // desligada | ativa | sem_conexao | erro_webhook | sem_chave | sem_credito | erro_ia
  let situacao = desligada ? 'desligada' : 'ativa';

  const emAndamento = new Set();
  const deNovo = new Set();
  const buscar = db.prepare('SELECT * FROM relatos WHERE id = ?');
  const rodadasDe = db.prepare('SELECT * FROM rodadas WHERE relato_id = ? ORDER BY numero');
  const marcarStatus = db.prepare('UPDATE relatos SET analise_status = ? WHERE id = ?');
  const audiosDe = db.prepare('SELECT indice, transcricao, transcricao_status FROM respostas_audio WHERE rodada_id = ? ORDER BY indice');

  function log(msg) {
    console.log(`[análise] ${msg}`);
  }

  // O texto que vai para a IA: só o necessário para entender o defeito.
  async function montarPedido(r, rodadas) {
    const cat = nomes[r.categoria] || { nome: r.categoria };
    const linhas = [
      r.veiculo
        ? `Carro: ${r.veiculo}${tipos[r.veiculo] ? ` (${tipos[r.veiculo]})` : ''}`
        : 'Carro: não marcado no app (procure no relato o número que o motorista disse)',
      r.categoria
        ? `Tipo de defeito marcado pelo motorista: ${cat.nome}${cat.critico ? ' (item de segurança)' : ''}`
        : `Tipo de defeito: não marcado no app (identifique pelo relato). Tipos: ${categorias.map((c) => `${c.id} = ${c.nome}`).join('; ')}`,
      `O ônibus pode seguir viagem, segundo o motorista: ${r.pode_seguir === 1 ? 'sim' : r.pode_seguir === 0 ? 'não' : 'não marcado no app (veja se ele disse no relato)'}`,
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
        const falas = Object.fromEntries((await audiosDe.all(x.id)).map((a) => [a.indice, a]));
        perguntas.forEach((p, i) => {
          linhas.push(`- Pergunta: ${p.pergunta}`);
          if (respostas[i]) linhas.push(`  Resposta escrita: ${respostas[i]}`);
          const fala = falas[i];
          if (fala) {
            linhas.push(fala.transcricao_status === 'ok'
              ? `  Resposta falada (transcrita): ${fala.transcricao || '(sem fala reconhecível)'}`
              : '  Respondeu falando, mas o áudio ficou sem transcrição (a oficina vai ouvir).');
          }
          if (!respostas[i] && !fala) linhas.push('  (sem resposta)');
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

  // Pela API do OpenRouter, no formato da OpenAI, com saída estruturada no formato do esquema.
  function corpoOpenRouter(pedido) {
    const base = { model: modelo, temperature: 0.2 };
    if (modoTexto) {
      return { ...base, messages: [
        { role: 'system', content: `${SISTEMA}\n\nResponda SOMENTE com um objeto JSON válido, sem texto antes ou depois, seguindo exatamente este JSON Schema:\n${JSON.stringify(formato)}` },
        { role: 'user', content: pedido },
      ] };
    }
    return {
      ...base,
      provider: { require_parameters: true }, // só provedores que aceitam a saída estruturada
      response_format: { type: 'json_schema', json_schema: { name: 'analise_relato', strict: true, schema: formato } },
      messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: pedido }],
    };
  }

  async function chamarOpenRouter(pedido) {
    let resp;
    try {
      resp = await fetch(urlOpenRouter, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chaveOpenRouter}`, 'X-Title': 'Relato de defeito' },
        body: JSON.stringify(corpoOpenRouter(pedido)),
        signal: AbortSignal.timeout(tempoLimite),
      });
    } catch (e) {
      situacao = 'sem_conexao';
      throw new Error(e.name === 'TimeoutError' ? `o OpenRouter não respondeu em ${tempoLimite / 1000} s` : `não foi possível falar com o OpenRouter (${e.cause?.code || e.message})`);
    }
    const corpo = await resp.text();
    let dados = null;
    try { dados = JSON.parse(corpo); } catch { /* corpo não é JSON */ }
    if (!resp.ok || dados?.error) {
      const status = dados?.error?.code || resp.status;
      // Nenhum provedor do modelo aceita a saída estruturada: tenta de novo pedindo o JSON pelas instruções.
      if (!modoTexto && (status === 400 || status === 404)) {
        modoTexto = true;
        log(`o modelo ${modelo} não aceitou a saída estruturada (${String(dados?.error?.message || corpo).slice(0, 120)}). Passando a pedir o JSON pelas instruções.`);
        return chamarOpenRouter(pedido);
      }
      situacao = status === 401 || status === 403 ? 'sem_chave' : status === 402 ? 'sem_credito' : 'erro_ia';
      throw new Error(`o OpenRouter respondeu com erro ${status}: ${String(dados?.error?.message || corpo).slice(0, 200)}`);
    }
    const escolha = dados?.choices?.[0];
    if (escolha?.finish_reason === 'length') {
      situacao = 'erro_ia';
      throw new Error('resposta da IA cortada (limite de tamanho)');
    }
    try {
      return extrairAnalise(escolha?.message?.content ?? '');
    } catch (e) {
      situacao = 'erro_ia';
      throw new Error(`${e.message}: ${String(escolha?.message?.content || corpo).slice(0, 200)}`);
    }
  }

  async function chamarIA(pedido, extra) {
    if (via === 'openrouter') return chamarOpenRouter(pedido);
    let resp;
    try {
      resp = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ instrucoes: SISTEMA, pedido, esquema: formato, ...extra }),
        signal: AbortSignal.timeout(tempoLimite),
      });
    } catch (e) {
      situacao = 'sem_conexao';
      throw new Error(e.name === 'TimeoutError' ? `o n8n não respondeu em ${tempoLimite / 1000} s` : `não foi possível falar com o n8n (${e.cause?.code || e.message})`);
    }
    const corpo = await resp.text();
    if (!resp.ok) {
      situacao = 'erro_webhook';
      throw new Error(`o n8n respondeu com erro ${resp.status}: ${corpo.slice(0, 200)}`);
    }
    try {
      return extrairAnalise(corpo);
    } catch (e) {
      situacao = 'erro_webhook';
      throw new Error(`${e.message}: ${corpo.slice(0, 200)}`);
    }
  }

  // Deixa a saída da IA dentro dos limites que o app espera.
  function limpar(a, ultimaRodada) {
    const t = (v, max = 1000) => String(v ?? '').trim().slice(0, max);
    const l = (v, n = 8) => (Array.isArray(v) ? v.map((x) => t(x, 300)).filter(Boolean).slice(0, n) : []);
    const info = a.informacoes_os || {};
    const perguntas = ultimaRodada ? [] : (Array.isArray(a.perguntas) ? a.perguntas : [])
      .map((p) => ({ pergunta: t(p?.pergunta, 300), motivo: t(p?.motivo, 300) }))
      .filter((p) => p.pergunta)
      .slice(0, 5);
    const dados = a.dados_relato || {};
    return {
      dados_relato: {
        carro: t(dados.carro, 20),
        pode_seguir: ['sim', 'nao'].includes(dados.pode_seguir) ? dados.pode_seguir : 'nao_disse',
      },
      coerente: a.coerente !== false,
      divergencia: t(a.divergencia, 500),
      categoria_sugerida: nomes[a.categoria_sugerida] ? a.categoria_sugerida : null,
      analise_mecanica: t(a.analise_mecanica, 1500),
      causas_provaveis: l(a.causas_provaveis),
      inspecionar: l(a.inspecionar),
      risco: ['baixo', 'medio', 'alto'].includes(a.risco) ? a.risco : 'medio',
      alerta_seguranca: t(a.alerta_seguranca, 500),
      // Na dúvida, não segue: só "sim" explícito libera.
      veredito_pode_seguir: a.veredito_pode_seguir === 'sim' ? 'sim' : 'nao',
      motivo_veredito: t(a.motivo_veredito, 500),
      mensagem_motorista: t(a.mensagem_motorista, 300),
      informacoes_os: Object.fromEntries(['sistema', 'componente', 'localizacao', 'sintoma', 'quando_ocorre', 'desde_quando', 'luzes_painel']
        .map((k) => [k, t(info[k], 300)])),
      pendencias: l(a.pendencias),
      perguntas,
      completo_para_os: Boolean(a.completo_para_os) && !perguntas.length,
      resumo_os: t(a.resumo_os, 1500),
    };
  }

  // Espera a transcrição do áudio (do relato ou da última resposta) antes de analisar.
  async function esperandoAudio(r, rodadas) {
    if (!transcricao.vaiTranscrever()) return false;
    const ultima = rodadas.filter((x) => x.respondido_em).at(-1);
    if (r.audio && r.transcricao_status === 'pendente') return true;
    if (!ultima) return false;
    if (ultima.audio && ultima.transcricao_status === 'pendente') return true;
    return (await audiosDe.all(ultima.id)).some((a) => a.transcricao_status === 'pendente');
  }

  async function analisar(id) {
    const r = await buscar.get(id);
    if (!r || !['pendente', 'erro'].includes(r.analise_status)) return;
    const rodadas = await rodadasDe.all(id);
    if (await esperandoAudio(r, rodadas)) return; // a transcrição chama de novo quando terminar
    if (desligada) return;

    const respondidas = rodadas.filter((x) => x.respondido_em).length;
    const ultimaRodada = respondidas + 1 >= maxRodadas;
    let resultado;
    try {
      const extra = { relato_id: id, carro: r.veiculo, categoria: r.categoria, rodada: respondidas + 1, max_rodadas: maxRodadas, ultima_rodada: ultimaRodada };
      resultado = limpar(await chamarIA(await montarPedido(r, rodadas), extra), ultimaRodada);
      situacao = 'ativa';
    } catch (e) {
      await db.prepare('UPDATE relatos SET analise_status = ?, analise_erro = ?, analise_tentativas = analise_tentativas + 1 WHERE id = ?')
        .run('erro', String(e.message || e).slice(0, 300), id);
      log(`não foi possível analisar o relato ${id}: ${e.message || e}`);
      return;
    }

    try { await aoAnalisar(id, resultado); } catch (e) { log(`não foi possível preencher os dados do relato ${id}: ${e.message}`); }
    // Se o motorista disse que precisa parar, a IA não libera o carro.
    if ((await buscar.get(id))?.pode_seguir === 0) resultado.veredito_pode_seguir = 'nao';
    if (!resultado.mensagem_motorista) {
      resultado.mensagem_motorista = resultado.veredito_pode_seguir === 'sim'
        ? 'Pode seguir viagem com atenção. Se piorar, pare em local seguro e avise a oficina.'
        : 'Não siga viagem. Pare em local seguro e aguarde a orientação da oficina.';
    }
    const agora = new Date().toISOString();
    const comPerguntas = resultado.perguntas.length > 0;
    await db.prepare('UPDATE relatos SET analise = ?, analise_status = ?, analise_em = ?, analise_erro = NULL, analise_tentativas = 0 WHERE id = ?')
      .run(JSON.stringify(resultado), comPerguntas ? 'perguntas' : 'completa', agora, id);
    if (comPerguntas) {
      await db.prepare('INSERT INTO rodadas (relato_id, numero, perguntas, criado_em) VALUES (?, ?, ?, ?)')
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
  async function revisar() {
    if (desligada) return;
    const limite = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const lista = await db.prepare(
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
      if (desligada) return log('desligada: coloque a chave do OpenRouter (OPENROUTER_API_KEY) ou o webhook do n8n (ANALISE_WEBHOOK) para analisar os relatos.');
      log(`ativa (${via === 'n8n' ? 'webhook do n8n' : `OpenRouter, modelo ${modelo}`}, até ${maxRodadas} rodadas de perguntas).`);
      const revisarComAviso = () => revisar().catch((e) => log(`não foi possível revisar os relatos pendentes: ${e.message}`));
      revisarComAviso();
      relogio = setInterval(revisarComAviso, 2 * 60 * 1000);
      relogio.unref();
    },
    parar() {
      clearInterval(relogio);
    },
    // Pede análise (relato novo, áudio transcrito, motorista respondeu).
    async pedir(id) {
      if (desligada) return;
      await marcarStatus.run('pendente', id);
      enfileirar(id);
    },
    // Chamado quando a transcrição termina ou fica indisponível: retoma quem estava esperando o áudio.
    retomar(id) {
      enfileirar(id);
    },
    revisar,
  };
}

module.exports = { criarAnalise, extrairAnalise, SISTEMA };
