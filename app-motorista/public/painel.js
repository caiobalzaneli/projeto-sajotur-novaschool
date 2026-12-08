'use strict';
// Painel da oficina: recebe os relatos, mostra a sugestão de "defeito simples" (D3) e registra a OS aberta no Auto.Sky.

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
  ];
  const aviso = $('#aviso-transcricao');
  const avisos = {
    indisponivel: 'Transcrição de áudio indisponível: os áudios ficam guardados e serão transcritos quando ela voltar. Veja a janela do servidor.',
    desligada: 'Transcrição de áudio desligada (TRANSCRICAO=off).',
    iniciando: `Transcrição de áudio iniciando. Na primeira vez o modelo é baixado, o que pode levar alguns minutos.${i.transcricoesPendentes ? ` ${i.transcricoesPendentes} áudio(s) na fila.` : ''}`,
  };
  aviso.textContent = avisos[i.transcricao] || '';
  aviso.hidden = !avisos[i.transcricao];
  $('#indicadores').replaceChildren(...cartoes.map(([valor, rotulo]) => {
    const div = Object.assign(document.createElement('div'), { className: 'indicador' });
    div.append(Object.assign(document.createElement('b'), { textContent: valor }), Object.assign(document.createElement('span'), { textContent: rotulo }));
    return div;
  }));
}

function montarRelato(r) {
  const no = $('#modelo-relato').content.firstElementChild.cloneNode(true);
  const cat = categorias[r.categoria] || { nome: r.categoria };
  $('.titulo', no).textContent = `Carro ${r.veiculo} · ${cat.nome}`;
  if (tiposVeiculo[r.veiculo]) $('.titulo', no).title = tiposVeiculo[r.veiculo];

  const etiquetas = $('.etiquetas', no);
  if (cat.critico) etiquetas.append(etiqueta('Segurança', 'critico'));
  if (r.pode_seguir === 0) etiquetas.append(etiqueta('Não pode seguir', 'parado'));
  if (r.sugestao_simples) etiquetas.append(etiqueta('Sugestão: defeito simples', 'simples'));
  if (!r.completo) etiquetas.append(etiqueta('Incompleto', 'incompleto'));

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

async function atualizar() {
  const filtro = $('#filtro').value;
  const [lista] = await Promise.all([
    api(`/api/painel/relatos${filtro ? `?status=${filtro}` : ''}`),
    carregarIndicadores(),
  ]);
  $('#relatos').replaceChildren(...lista.map(montarRelato));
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

// Atualiza sozinho a cada 20 segundos (para mostrar as transcrições), sem atrapalhar quem está editando um relato.
setInterval(() => {
  if (!$('#tela-painel').hidden && !document.activeElement?.closest('.acoes')) atualizar().catch(() => {});
}, 20000);

entrarNoPainel().catch(() => mostrar('tela-login'));
