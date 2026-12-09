'use strict';
// Painel da oficina: recebe os relatos, mostra a análise da IA e a sugestão de "defeito simples" (D3) e registra a OS aberta no Auto.Sky.

const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

// Logotipo da empresa: fica em marca/logo.png, fora do Git. Sem o arquivo, o cabeçalho mostra só o título.
(() => {
  const img = document.querySelector('.logo-empresa');
  if (!img) return;
  const mostrar = () => { img.hidden = !(img.complete && img.naturalWidth > 0); };
  img.addEventListener('load', mostrar);
  img.addEventListener('error', mostrar);
  mostrar();
})();
let categorias = {};
let tiposVeiculo = {};
let autosky = { ligado: false, areas: [] }; // lançamento da OS pelo robô (vem nos indicadores)

function dataHora(iso) {
  return iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
}

function duracao(minutos) {
  if (minutos === null || minutos === undefined) return '—';
  if (minutos < 60) return `${Math.round(minutos)} min`;
  if (minutos < 48 * 60) return `${(minutos / 60).toFixed(1).replace('.', ',')} h`;
  return `${(minutos / 1440).toFixed(1).replace('.', ',')} dias`;
}

async function api(caminho, opcoes = {}) {
  const resp = await fetch(caminho, {
    ...opcoes,
    headers: opcoes.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
  });
  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401 && !caminho.endsWith('/login')) {
    mostrar('tela-login');
    throw new Error(dados.erro || 'Sessão expirada');
  }
  if (!resp.ok) throw new Error(dados.erro || `Erro ${resp.status}`);
  return dados;
}

function mostrar(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  $('#btn-sair').hidden = id !== 'tela-painel';
}

function etiqueta(texto, classe = '') {
  return Object.assign(document.createElement('span'), { className: `etiqueta ${classe}`, textContent: texto });
}

async function carregarIndicadores() {
  const i = await api('/api/painel/indicadores');
  const pct = i.total ? Math.round((100 * i.completos) / i.total) : 0;
  const cartoes = [
    [i.total, 'relatos recebidos'],
    [`${pct}%`, 'relatos completos'],
    [i.pendentes, 'aguardando OS'],
    [i.osAbertas, 'viraram OS'],
    [duracao(i.medianaMinutosRelatoOS), 'tempo do relato até a OS (mediana)'],
    [i.sugestaoSimples, 'sugeridos como defeito simples'],
    [i.prontosParaOS, 'prontos para a OS (conferidos pela IA)'],
    [i.aguardandoMotorista, 'aguardando resposta do motorista'],
    [i.divergencias, 'relato diferente do tipo marcado'],
  ];
  const aviso = $('#aviso-transcricao');
  const avisos = {
    indisponivel: 'Transcrição de áudio indisponível: os áudios ficam guardados e serão transcritos quando ela voltar. Veja a janela do servidor.',
    desligada: 'Transcrição de áudio desligada (TRANSCRICAO=off).',
    iniciando: `Transcrição de áudio iniciando. Na primeira vez o modelo é baixado, o que pode levar alguns minutos.${i.transcricoesPendentes ? ` ${i.transcricoesPendentes} áudio(s) na fila.` : ''}`,
  };
  aviso.textContent = avisos[i.transcricao] || '';
  aviso.hidden = !avisos[i.transcricao];
  const avisoIA = $('#aviso-analise');
  const avisosIA = {
    desligada: 'Análise pela IA desligada: o iniciar.bat pede a chave do OpenRouter (para trocar, apague o arquivo chave-openrouter.txt). Os relatos chegam normalmente, sem as perguntas ao motorista.',
    sem_conexao: 'Não foi possível falar com a IA (sem internet, OpenRouter ou n8n fora do ar). Os relatos sem análise são tentados de novo a cada 2 minutos.',
    erro_webhook: 'O n8n respondeu com erro ou num formato inesperado. Veja a execução no n8n e a janela do servidor.',
    sem_chave: 'A chave do OpenRouter foi recusada. Apague o arquivo chave-openrouter.txt e rode o iniciar.bat de novo para colar a chave certa.',
    sem_credito: 'Acabou o crédito no OpenRouter. Coloque mais crédito em openrouter.ai, em Credits; os relatos sem análise são tentados de novo sozinhos.',
    erro_ia: 'A IA respondeu com erro ou num formato inesperado. Veja a mensagem na janela do servidor; se persistir, troque o modelo (LLM_MODELO no iniciar.bat).',
  };
  avisoIA.textContent = avisosIA[i.analise] || '';
  avisoIA.hidden = !avisosIA[i.analise];
  autosky = i.autosky || { ligado: false, areas: [] };
  const avisoAS = $('#aviso-autosky');
  avisoAS.textContent = autosky.erroConfig
    ? `Lançamento no Auto.Sky desligado: ${autosky.erroConfig}`
    : autosky.situacao === 'sem_playwright'
      ? 'O robô do Auto.Sky não está instalado. Feche o servidor e rode o iniciar.bat de novo.'
      : autosky.ligado && !autosky.leTela
        ? 'O robô do Auto.Sky não consegue ler a tela (sem a chave do OpenRouter): ele preenche a OS e para antes do Gravar.'
        : '';
  avisoAS.hidden = !avisoAS.textContent;
  $('#btn-autosky').hidden = !autosky.ligado;
  $('#indicadores').replaceChildren(...cartoes.map(([valor, rotulo]) => {
    const div = Object.assign(document.createElement('div'), { className: 'indicador' });
    div.append(Object.assign(document.createElement('b'), { textContent: valor }), Object.assign(document.createElement('span'), { textContent: rotulo }));
    return div;
  }));
}

// Alerta grande: a IA diz se o ônibus pode seguir viagem ou não. Só some quando a OS é aberta ou o relato encerrado.
function mostrarVeredito(caixa, r) {
  const a = r.analise;
  if (!a?.veredito_pode_seguir || ['os_aberta', 'descartado'].includes(r.status)) return;
  const para = a.veredito_pode_seguir === 'nao';
  caixa.className = `veredito ${para ? 'para' : 'segue'}`;
  caixa.replaceChildren(
    elemento('strong', para ? '🛑 NÃO PODE SEGUIR VIAGEM' : '✅ PODE SEGUIR VIAGEM'),
    elemento('span', `${a.motivo_veredito || ''} ${r.analise_status === 'perguntas' ? '(avaliação inicial da IA, aguardando o motorista)' : '(avaliação da IA: confira)'}`.trim()),
  );
  caixa.hidden = false;
}

// Faixa no topo: carros que a IA disse que não podem seguir e ainda não têm OS.
function mostrarParados(lista) {
  const parados = lista.filter((r) => r.analise?.veredito_pode_seguir === 'nao' && ['novo', 'em_analise'].includes(r.status));
  const faixa = $('#alerta-parados');
  faixa.hidden = !parados.length;
  if (!parados.length) return;
  const carros = parados.map((r) => r.veiculo || 'sem número');
  faixa.replaceChildren(
    elemento('strong', `🛑 ${parados.length === 1 ? '1 carro não pode seguir viagem' : `${parados.length} carros não podem seguir viagem`}`),
    elemento('span', `Segundo a IA, pelo relato do motorista: ${carros.map((c) => `carro ${c}`).join(', ')}.`),
  );
}

function montarRelato(r) {
  let etiquetaIA = null;
  const no = $('#modelo-relato').content.firstElementChild.cloneNode(true);
  const cat = categorias[r.categoria] || { nome: r.categoria };
  $('.titulo', no).textContent = `Carro ${r.veiculo || 'não informado'} · ${r.categoria ? cat.nome : 'defeito não informado'}`;
  if (r.preenchido_ia?.length) {
    const nomesCampos = { veiculo: 'carro', categoria: 'tipo de defeito', pode_seguir: '"pode rodar"' };
    etiquetaIA = etiqueta('Preenchido pela IA', 'aguardando');
    etiquetaIA.title = `A IA tirou do relato do motorista: ${r.preenchido_ia.map((k) => nomesCampos[k] || k).join(', ')}`;
  }
  if (tiposVeiculo[r.veiculo]) $('.titulo', no).title = tiposVeiculo[r.veiculo];

  const etiquetas = $('.etiquetas', no);
  if (etiquetaIA) etiquetas.append(etiquetaIA);
  if (cat.critico) etiquetas.append(etiqueta('Segurança', 'critico'));
  if (r.pode_seguir === 0) etiquetas.append(etiqueta('Não pode seguir', 'parado'));
  if (r.sugestao_simples) etiquetas.append(etiqueta('Sugestão: defeito simples', 'simples'));
  if (!r.completo) etiquetas.append(etiqueta('Incompleto', 'incompleto'));
  if (r.analise_status === 'perguntas') etiquetas.append(etiqueta('Aguardando motorista', 'aguardando'));
  if (r.analise_status === 'completa') etiquetas.append(etiqueta('Pronto para OS', 'pronto'));
  if (r.analise && !r.analise.coerente) etiquetas.append(etiqueta('Relato diferente do tipo', 'divergente'));
  if (r.analise?.risco === 'alto' && !cat.critico) etiquetas.append(etiqueta('Risco alto (IA)', 'risco'));

  mostrarVeredito($('.veredito', no), r);

  const partes = [
    tiposVeiculo[r.veiculo],
    `${r.motorista || 'Motorista'} (mat. ${r.matricula})`,
    `relato ${dataHora(r.criado_em)}`,
    r.km !== null ? `${r.km.toLocaleString('pt-BR')} km` : null,
    r.local,
    r.os_aberta_em ? `OS aberta ${dataHora(r.os_aberta_em)}` : null,
  ].filter(Boolean);
  $('.meta', no).textContent = partes.join(' · ');
  $('.descricao', no).textContent = r.descricao || '';

  if (r.audio) {
    const audio = $('audio', no);
    audio.src = `/midia/${encodeURIComponent(r.audio)}`;
    audio.hidden = false;
    const t = $('.transcricao', no);
    const textos = {
      pendente: ['Transcrevendo o áudio…', 'aguardando'],
      erro: ['Não foi possível transcrever este áudio. Ouça a gravação.', 'falhou'],
    };
    if (r.transcricao_status === 'ok') {
      t.textContent = r.transcricao || '(áudio sem fala reconhecível)';
    } else if (textos[r.transcricao_status]) {
      [t.textContent, t.className] = [textos[r.transcricao_status][0], `transcricao ${textos[r.transcricao_status][1]}`];
    }
    t.hidden = !t.textContent;
  }
  if (r.foto) {
    const link = $('.foto', no);
    link.href = `/midia/${encodeURIComponent(r.foto)}`;
    $('img', link).src = link.href;
    link.hidden = false;
  }

  montarAnalise($('.analise', no), r);
  montarLancamento($('.lancar-os', no), r);

  const form = $('.acoes', no);
  form.status.value = r.status;
  form.numeroOS.value = r.numero_os || '';
  form.observacao.value = r.observacao || '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('.erro', form);
    msg.hidden = true;
    try {
      await api(`/api/painel/relatos/${r.id}`, {
        method: 'PATCH',
        body: { status: form.status.value, numeroOS: form.numeroOS.value, observacao: form.observacao.value },
      });
      await atualizar();
    } catch (erro) {
      msg.textContent = erro.message;
      msg.hidden = false;
    }
  });
  return no;
}

function elemento(tag, texto, classe) {
  const el = document.createElement(tag);
  if (texto !== undefined) el.textContent = texto;
  if (classe) el.className = classe;
  return el;
}

function listaSimples(itens) {
  const ul = elemento('ul');
  ul.append(...itens.map((t) => elemento('li', t)));
  return ul;
}

const CAMPOS_OS = [
  ['sistema', 'Sistema'], ['componente', 'Componente'], ['localizacao', 'Localização'], ['sintoma', 'Sintoma'],
  ['quando_ocorre', 'Quando ocorre'], ['desde_quando', 'Desde quando'], ['luzes_painel', 'Painel'],
];

// Análise da IA: conferência com o tipo marcado, visão do mecânico, perguntas e respostas e o resumo para a OS.
function montarAnalise(caixa, r) {
  const a = r.analise;
  const partes = [];
  const situacoes = {
    pendente: 'IA analisando o relato…',
    erro: `A análise pela IA falhou${r.analise_erro ? `: ${r.analise_erro}` : ''}.`,
  };
  if (situacoes[r.analise_status] && !(r.analise_status === 'pendente' && a)) partes.push(elemento('p', situacoes[r.analise_status], 'situacao-ia'));
  if (r.analise_status === 'pendente' && a) partes.push(elemento('p', 'IA analisando as respostas do motorista…', 'situacao-ia'));

  if (a) {
    if (!a.coerente) {
      const sugerida = categorias[a.categoria_sugerida]?.nome;
      partes.push(elemento('p', `Relato diferente do tipo marcado${sugerida ? ` (parece ser: ${sugerida})` : ''}. ${a.divergencia}`, 'alerta-ia'));
    }
    if (a.alerta_seguranca) partes.push(elemento('p', `⚠️ ${a.alerta_seguranca}`, 'alerta-ia'));
    if (a.resumo_os) {
      partes.push(elemento('h3', 'Resumo para a OS'));
      partes.push(elemento('p', a.resumo_os, 'resumo'));
    }
    const conhecidos = CAMPOS_OS.filter(([k]) => a.informacoes_os?.[k]);
    if (conhecidos.length) {
      const dl = elemento('dl');
      for (const [k, rotulo] of conhecidos) dl.append(elemento('dt', rotulo), elemento('dd', a.informacoes_os[k]));
      partes.push(elemento('h3', 'Informações para a OS'), dl);
    }
    if (a.pendencias?.length) partes.push(elemento('h3', 'Ainda falta saber'), listaSimples(a.pendencias));

    const mecanico = elemento('details');
    mecanico.append(elemento('summary', `Visão do mecânico (IA) · risco ${({ baixo: 'baixo', medio: 'médio', alto: 'alto' })[a.risco] || a.risco}`));
    if (a.analise_mecanica) mecanico.append(elemento('p', a.analise_mecanica));
    if (a.causas_provaveis?.length) mecanico.append(elemento('h3', 'Causas prováveis'), listaSimples(a.causas_provaveis));
    if (a.inspecionar?.length) mecanico.append(elemento('h3', 'Conferir primeiro'), listaSimples(a.inspecionar));
    partes.push(mecanico);
  }

  if (r.rodadas?.length) {
    partes.push(elemento('h3', 'Perguntas ao motorista'));
    const ol = elemento('ol', undefined, 'conversa');
    for (const rodada of r.rodadas) {
      const falas = Object.fromEntries((rodada.audios || []).map((x) => [x.indice, x]));
      rodada.perguntas.forEach((p, i) => {
        const li = elemento('li', p.pergunta);
        const resposta = rodada.respostas?.[i];
        const fala = falas[i];
        if (!rodada.respondido_em) li.append(elemento('span', 'aguardando resposta', 'resposta sem-resposta'));
        if (resposta) li.append(elemento('span', resposta, 'resposta'));
        if (fala) {
          const audio = elemento('audio');
          audio.controls = true;
          audio.preload = 'none';
          audio.src = `/midia/${encodeURIComponent(fala.audio)}`;
          const transcrito = fala.transcricao_status === 'ok'
            ? fala.transcricao || '(áudio sem fala reconhecível)'
            : fala.transcricao_status === 'pendente' ? 'Transcrevendo a resposta…' : 'Resposta falada sem transcrição. Ouça a gravação.';
          li.append(audio, elemento('p', transcrito, 'transcricao'));
        }
        if (rodada.respondido_em && !resposta && !fala && !rodada.audio) li.append(elemento('span', '(sem resposta)', 'resposta sem-resposta'));
        ol.append(li);
      });
      if (rodada.audio) {
        const audio = elemento('audio');
        audio.controls = true;
        audio.preload = 'none';
        audio.src = `/midia/${encodeURIComponent(rodada.audio)}`;
        const transcrito = rodada.transcricao_status === 'ok'
          ? rodada.transcricao || '(áudio sem fala reconhecível)'
          : rodada.transcricao_status === 'pendente' ? 'Transcrevendo a resposta…' : 'Resposta em áudio sem transcrição. Ouça a gravação.';
        ol.append(elemento('li', 'Resposta em áudio:', 'resposta'), audio, elemento('p', transcrito, 'transcricao'));
      }
    }
    partes.push(ol);
  }

  if (r.analise_status || a) {
    const botoes = elemento('div', undefined, 'botoes-ia');
    if (a?.resumo_os) {
      const copiar = elemento('button', 'Copiar resumo para a OS', 'link');
      copiar.type = 'button';
      copiar.addEventListener('click', async () => {
        const linhas = [a.resumo_os, ...CAMPOS_OS.filter(([k]) => a.informacoes_os?.[k]).map(([k, rotulo]) => `${rotulo}: ${a.informacoes_os[k]}`)];
        try {
          await navigator.clipboard.writeText(linhas.join('\n'));
          copiar.textContent = 'Copiado!';
        } catch {
          copiar.textContent = 'Não foi possível copiar: selecione o texto do resumo';
        }
      });
      botoes.append(copiar);
    }
    if (r.analise_status !== 'pendente') {
      const deNovo = elemento('button', 'Analisar de novo', 'link');
      deNovo.type = 'button';
      deNovo.addEventListener('click', async () => {
        try {
          await api(`/api/painel/relatos/${r.id}/analisar`, { method: 'POST' });
          await atualizar();
        } catch (erro) {
          alert(erro.message);
        }
      });
      botoes.append(deNovo);
    }
    partes.push(botoes);
  }

  caixa.replaceChildren(...partes);
  caixa.hidden = partes.length === 0;
}

// Lançamento da OS no Auto.Sky pelo robô: aprovação (Área, Reclamação, Observações) e acompanhamento.
const SITUACAO_LANCAMENTO = {
  fila: 'Aprovada. Na fila do robô para lançar no Auto.Sky…',
  lancando: 'O robô está preenchendo a OS no Auto.Sky. Não mexa na janela do Auto.Sky até terminar.',
};

function botao(texto, classe, acao) {
  const b = elemento('button', texto, classe);
  b.type = 'button';
  b.addEventListener('click', acao);
  return b;
}

async function acaoLancamento(caminho, corpo, msg) {
  msg.hidden = true;
  try {
    await api(caminho, { method: 'POST', body: corpo || {} });
    await atualizar();
  } catch (erro) {
    msg.textContent = erro.message;
    msg.hidden = false;
  }
}

function linksPrints(prints) {
  const div = elemento('div', undefined, 'prints-os');
  prints.forEach((nome, i) => {
    const a = elemento('a', `print ${i + 1}`);
    a.href = `/midia/${encodeURIComponent(nome)}`;
    a.target = '_blank';
    a.rel = 'noopener';
    div.append(a);
  });
  if (prints.length) div.prepend(elemento('span', 'Telas do Auto.Sky: '));
  return div;
}

function formularioAprovacao(r, deNovo, msg) {
  const l = r.lancamento;
  const base = l.aprovado || l.rascunho;
  const form = elemento('form', undefined, 'form-lancar');
  const area = elemento('select');
  area.name = 'area';
  area.append(...autosky.areas.map((a) => Object.assign(elemento('option', a), { value: a })));
  area.value = autosky.areas.includes(base.area) ? base.area : autosky.areas[0];
  const reclamacao = Object.assign(elemento('textarea'), { name: 'reclamacao', rows: 4, maxLength: 2000, required: true });
  reclamacao.value = base.reclamacao || '';
  const obs = Object.assign(elemento('textarea'), { name: 'observacoes', rows: 3, maxLength: 2000 });
  obs.value = base.observacoes || '';
  const rotulo = (texto, campo) => { const lb = elemento('label', texto); lb.append(campo); return lb; };
  const fixo = elemento('p', 'Garagem, Responsável e Tipo de Manutenção (Corretiva) são preenchidos pelo robô. O Odômetro vem da frota no Auto.Sky. Acentos e símbolos são tirados ao digitar.', 'dica');
  const enviar = elemento('button', deNovo ? 'Lançar de novo no Auto.Sky' : 'Aprovar e lançar no Auto.Sky', 'botao principal');
  enviar.type = 'submit';
  form.append(rotulo('Área', area), rotulo('Reclamação', reclamacao), rotulo('Observações', obs), fixo, enviar);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    enviar.disabled = true;
    acaoLancamento(`/api/painel/relatos/${r.id}/autosky`, { area: area.value, reclamacao: reclamacao.value, observacoes: obs.value, deNovo }, msg)
      .finally(() => { enviar.disabled = false; });
  });
  return form;
}

function montarLancamento(caixa, r) {
  const l = r.lancamento || {};
  const partes = [];
  const msg = elemento('p', '', 'erro');
  msg.setAttribute('role', 'alert');
  msg.hidden = true;

  if (l.status === 'lancada') {
    partes.push(elemento('p', `OS Nº ${l.numero} lançada no Auto.Sky em ${dataHora(l.lancado_em)}.`, 'ok-os'));
    if (l.prints?.length) partes.push(linksPrints(l.prints));
  } else if (SITUACAO_LANCAMENTO[l.status]) {
    partes.push(elemento('p', SITUACAO_LANCAMENTO[l.status], 'situacao-ia'));
  } else if (l.status === 'conferir' || l.status === 'erro') {
    partes.push(elemento('p', l.erro || '', l.status === 'erro' ? 'alerta-ia' : 'aviso-os'));
    if (l.prints?.length) partes.push(linksPrints(l.prints));
    // Gravou (ou conferiu e gravou) no Auto.Sky: registra o número.
    const confirmar = elemento('form', undefined, 'confirmar-os');
    const numero = Object.assign(elemento('input'), { name: 'numero', maxLength: 30, inputMode: 'numeric', placeholder: 'Nº da OS' });
    numero.value = l.numero || '';
    const ok = elemento('button', 'Confirmar: OS gravada', 'botao principal');
    ok.type = 'submit';
    confirmar.append(numero, ok);
    confirmar.addEventListener('submit', (e) => {
      e.preventDefault();
      acaoLancamento(`/api/painel/relatos/${r.id}/autosky/confirmar`, { numero: numero.value }, msg);
    });
    partes.push(confirmar);
    if (l.rascunho) {
      const deNovo = elemento('details');
      deNovo.append(elemento('summary', 'A OS não foi gravada: lançar de novo'), formularioAprovacao(r, true, msg));
      partes.push(deNovo);
    }
    partes.push(botao('Desistir do robô (registrar a OS à mão)', 'link', () => acaoLancamento(`/api/painel/relatos/${r.id}/autosky/cancelar`, null, msg)));
  } else if (autosky.ligado && l.rascunho) {
    const abrir = elemento('details');
    abrir.append(elemento('summary', 'Revisar e lançar a OS no Auto.Sky'), formularioAprovacao(r, false, msg));
    partes.push(abrir);
  }

  if (partes.length) partes.unshift(elemento('h3', 'OS no Auto.Sky'));
  partes.push(msg);
  caixa.replaceChildren(...partes);
  caixa.hidden = partes.length === 1;
}

async function atualizar() {
  const filtro = $('#filtro').value;
  const [lista] = await Promise.all([
    api(`/api/painel/relatos${filtro ? `?status=${filtro}` : ''}`),
    carregarIndicadores(),
  ]);
  $('#relatos').replaceChildren(...lista.map(montarRelato));
  // A faixa do topo olha todos os relatos abertos, não só os do filtro.
  mostrarParados(filtro ? await api('/api/painel/relatos') : lista);
  // Enquanto o robô trabalha, acompanha mais de perto.
  clearTimeout(atualizar.rapido);
  if (lista.some((r) => ['fila', 'lancando'].includes(r.lancamento?.status))) {
    atualizar.rapido = setTimeout(() => { if (!document.activeElement?.closest('.lancar-os, .acoes')) atualizar().catch(() => {}); }, 4000);
  }
  $('#vazio').hidden = lista.length > 0;
}

async function entrarNoPainel() {
  const config = await api('/api/config');
  categorias = Object.fromEntries(config.categorias.map((c) => [c.id, c]));
  tiposVeiculo = Object.fromEntries((config.veiculos || []).map((v) => (typeof v === 'string' ? [v, ''] : [v.prefixo, v.tipo])));
  await atualizar();
  mostrar('tela-painel');
}

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#erro-login');
  msg.hidden = true;
  try {
    await api('/api/painel/login', { method: 'POST', body: { pin: e.target.pin.value } });
    e.target.reset();
    await entrarNoPainel();
  } catch (erro) {
    msg.textContent = erro.message;
    msg.hidden = false;
  }
});

$('#btn-sair').addEventListener('click', async () => {
  await api('/api/painel/logout', { method: 'POST' }).catch(() => {});
  mostrar('tela-login');
});
$('#filtro').addEventListener('change', () => atualizar().catch(() => {}));
$('#btn-atualizar').addEventListener('click', () => atualizar().catch(() => {}));
$('#btn-autosky').addEventListener('click', async () => {
  try {
    await api('/api/painel/autosky/abrir', { method: 'POST' });
    alert('Janela do Auto.Sky do robô aberta neste computador. Faça o login, abra Ordem de Serviço no SIGA e deixe a janela nessa tela.');
  } catch (erro) {
    alert(erro.message);
  }
});

// Atualiza sozinho a cada 20 segundos (para mostrar as transcrições e a análise), sem atrapalhar quem está editando um relato.
setInterval(() => {
  const tocando = [...document.querySelectorAll('#relatos audio')].some((a) => !a.paused);
  const aberto = document.querySelector('#relatos details[open]');
  if (!$('#tela-painel').hidden && !tocando && !aberto && !document.activeElement?.closest('.acoes, .lancar-os')) atualizar().catch(() => {});
}, 20000);

entrarNoPainel().catch(() => mostrar('tela-login'));
