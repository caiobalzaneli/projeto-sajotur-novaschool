// Lógica sem tela do app do motorista e do painel. Roda igual no navegador e no Node (testes).

export function novoId(cripto = globalThis.crypto) {
  if (cripto.randomUUID) return cripto.randomUUID();
  const b = cripto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function dataHora(iso) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function dataHoraCompleta(iso) {
  return iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
}

export function duracao(minutos) {
  if (minutos === null || minutos === undefined) return '—';
  if (minutos < 60) return `${Math.round(minutos)} min`;
  if (minutos < 48 * 60) return `${(minutos / 60).toFixed(1).replace('.', ',')} h`;
  return `${(minutos / 1440).toFixed(1).replace('.', ',')} dias`;
}

// Lista da frota (aceita o formato antigo, só com prefixos).
export function normalizarFrota(veiculos) {
  return (veiculos || []).map((v) => (typeof v === 'string' ? { prefixo: v, tipo: '' } : v));
}

// Acha o carro na frota mesmo se o motorista digitar sem os zeros à esquerda ("94" -> "094").
export function acharCarro(lista, digitado) {
  const t = digitado.trim().toUpperCase();
  return lista.find((v) => v.prefixo.toUpperCase() === t)
    || (/^\d+$/.test(t) ? lista.find((v) => /^\d+$/.test(v.prefixo) && Number(v.prefixo) === Number(t)) : undefined);
}

// Relato enviado só com o áudio pode ainda estar sem carro ou sem tipo de defeito.
export function tituloRelato(l, nomeCategoria) {
  return `Carro ${l.veiculo || 'a confirmar'} · ${l.categoria ? nomeCategoria(l.categoria) : 'defeito a confirmar'}`;
}

// O que ainda falta entre carro, tipo de defeito e "pode rodar".
export function faltando(d) {
  return ['veiculo', 'categoria', 'podeSeguir'].filter((k) => d[k] === null || d[k] === undefined || d[k] === '');
}

export function juntarFrases(itens) {
  return itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens[0];
}

// Orientação da IA em destaque, sem repetir o começo da mensagem ("Não siga viagem. Não siga viagem...").
export function textoOrientacao(o) {
  const resto = o.mensagem.replace(/^(pelo que você contou,\s*)?(não siga viagem|pode seguir viagem)[.!:,]?\s*/i, '');
  return `${o.podeSeguir ? '✅ Pode seguir viagem.' : '🛑 Não siga viagem.'} ${resto}`.trim();
}

// Chave deste celular: só quem tem a chave vê e completa os relatos enviados daqui (o servidor guarda o hash).
export function chaveDoAparelho(armazenamento, cripto = globalThis.crypto) {
  const atual = armazenamento.getItem('chaveAparelho');
  if (atual && /^[0-9a-f]{64}$/.test(atual)) return atual;
  const nova = [...cripto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
  armazenamento.setItem('chaveAparelho', nova);
  return nova;
}

export function cabecalhosMotorista(chave, extra = {}) {
  return { ...extra, 'X-Chave-Motorista': chave };
}
