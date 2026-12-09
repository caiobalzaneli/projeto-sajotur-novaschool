// Lógica sem tela do front end (frontend/js/util.js), testada direto no Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  novoId, dataHora, dataHoraCompleta, duracao, normalizarFrota, acharCarro, tituloRelato, faltando, juntarFrases,
  textoOrientacao, chaveDoAparelho, cabecalhosMotorista,
} from '../../frontend/js/util.js';

const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('novoId usa randomUUID e, sem ele, monta um UUID v4', () => {
  assert.equal(novoId({ randomUUID: () => 'x' }), 'x');
  const id = novoId({ getRandomValues: (b) => b.fill(0xff) });
  assert.match(id, UUID4);
  assert.match(novoId(), UUID4);
});

test('datas em pt-BR, com traço quando falta', () => {
  assert.match(dataHora('2026-03-04T10:05:00'), /^04\/03,? 10:05$/);
  assert.match(dataHoraCompleta('2026-03-04T10:05:00'), /^04\/03\/26,? 10:05$/);
  assert.equal(dataHoraCompleta(null), '—');
});

test('duração em minutos, horas ou dias', () => {
  assert.equal(duracao(null), '—');
  assert.equal(duracao(undefined), '—');
  assert.equal(duracao(12.4), '12 min');
  assert.equal(duracao(90), '1,5 h');
  assert.equal(duracao(3 * 1440), '3,0 dias');
});

test('frota aceita o formato antigo (só prefixos) e acha o carro sem zeros à esquerda', () => {
  const lista = normalizarFrota(['094', { prefixo: 'A10', tipo: 'Micro' }]);
  assert.deepEqual(lista, [{ prefixo: '094', tipo: '' }, { prefixo: 'A10', tipo: 'Micro' }]);
  assert.deepEqual(normalizarFrota(undefined), []);
  assert.equal(acharCarro(lista, ' 94 ').prefixo, '094');
  assert.equal(acharCarro(lista, 'a10').prefixo, 'A10');
  assert.equal(acharCarro(lista, '95'), undefined);
  assert.equal(acharCarro(lista, 'B1'), undefined);
});

test('título do relato mostra o que ainda falta confirmar', () => {
  const nome = (id) => ({ pneu: 'Pneu' })[id] || id;
  assert.equal(tituloRelato({ veiculo: '134', categoria: 'pneu' }, nome), 'Carro 134 · Pneu');
  assert.equal(tituloRelato({}, nome), 'Carro a confirmar · defeito a confirmar');
});

test('faltando lista carro, defeito e "pode rodar" ainda vazios', () => {
  assert.deepEqual(faltando({ veiculo: '', categoria: null, podeSeguir: undefined }), ['veiculo', 'categoria', 'podeSeguir']);
  assert.deepEqual(faltando({ veiculo: '1', categoria: 'pneu', podeSeguir: false }), []);
});

test('juntarFrases usa vírgula e "e"', () => {
  assert.equal(juntarFrases(['a']), 'a');
  assert.equal(juntarFrases(['a', 'b', 'c']), 'a, b e c');
});

test('orientação não repete o começo da mensagem da IA', () => {
  assert.equal(textoOrientacao({ podeSeguir: false, mensagem: 'Não siga viagem. Freio sem pressão.' }), '🛑 Não siga viagem. Freio sem pressão.');
  assert.equal(textoOrientacao({ podeSeguir: true, mensagem: 'Pelo que você contou, pode seguir viagem: é só a lâmpada.' }), '✅ Pode seguir viagem. é só a lâmpada.');
  assert.equal(textoOrientacao({ podeSeguir: true, mensagem: '' }), '✅ Pode seguir viagem.');
});

test('chave do aparelho: criada uma vez e guardada', () => {
  const guardado = new Map();
  const armazenamento = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) };
  const c1 = chaveDoAparelho(armazenamento);
  assert.match(c1, /^[0-9a-f]{64}$/);
  assert.equal(chaveDoAparelho(armazenamento), c1);
  guardado.set('chaveAparelho', 'invalida');
  assert.notEqual(chaveDoAparelho(armazenamento), 'invalida', 'chave estragada é trocada');
  assert.deepEqual(cabecalhosMotorista('ab', { 'Content-Type': 'application/json' }), { 'Content-Type': 'application/json', 'X-Chave-Motorista': 'ab' });
  assert.deepEqual(cabecalhosMotorista('ab'), { 'X-Chave-Motorista': 'ab' });
});
