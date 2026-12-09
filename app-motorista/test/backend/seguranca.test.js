'use strict';
// Peças de segurança do servidor, testadas sem rede e com relógio controlado.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criarSessoes, criarLimitador, hashChave, chaveConfere, origemConfere, decodificar } = require('../../backend/seguranca');

function relogio(inicio = 1_000_000) {
  let t = inicio;
  return { agora: () => t, andar: (ms) => { t += ms; } };
}

test('sessão do painel vale até expirar e depois some do mapa', () => {
  const r = relogio();
  const s = criarSessoes({ duracao: 1000, agora: r.agora });
  const token = s.criar();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(s.valida(token), true);
  assert.equal(s.valida('outro'), false);
  assert.equal(s.valida(undefined), false);
  r.andar(1001);
  assert.equal(s.valida(token), false);
  assert.equal(s.tamanho(), 0);
});

test('sessões vencidas são apagadas ao criar outra, e há um teto', () => {
  const r = relogio();
  const s = criarSessoes({ duracao: 1000, agora: r.agora, maximo: 3 });
  s.criar();
  s.criar();
  r.andar(2000);
  s.criar();
  assert.equal(s.tamanho(), 1, 'as duas vencidas saíram');
  const a = s.criar();
  s.criar();
  s.criar(); // passa do teto: a mais antiga sai
  assert.equal(s.tamanho(), 3);
  assert.equal(s.valida(a), true);
  s.encerrar(a);
  assert.equal(s.valida(a), false);
});

test('limitador bloqueia depois do limite na janela e libera quando a janela passa', () => {
  const r = relogio();
  const l = criarLimitador({ limite: 2, janela: 1000, agora: r.agora });
  assert.equal(l.bloqueado('ip1'), false);
  l.registrar('ip1');
  l.registrar('ip1');
  assert.equal(l.bloqueado('ip1'), true);
  assert.equal(l.bloqueado('ip2'), false);
  assert.ok(l.esperaSegundos('ip1') >= 1);
  r.andar(1001);
  assert.equal(l.bloqueado('ip1'), false);
  assert.equal(l.esperaSegundos('ip1'), 0);
});

test('limitador esquece quem acertou e limpa entradas vencidas', () => {
  const r = relogio();
  const l = criarLimitador({ limite: 2, janela: 1000, agora: r.agora });
  l.registrar('a');
  l.registrar('a');
  l.limpar('a');
  assert.equal(l.bloqueado('a'), false);
  l.registrar('b');
  r.andar(5000);
  l.registrar('c'); // a cada registro, as janelas vencidas saem
  assert.equal(l.tamanho(), 1);
});

test('chave do aparelho: guarda só o hash e compara em tempo constante', () => {
  const chave = 'a'.repeat(64);
  const h = hashChave(chave);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, chave);
  assert.equal(chaveConfere(chave, h), true);
  assert.equal(chaveConfere('b'.repeat(64), h), false);
  assert.equal(chaveConfere('', h), false);
  assert.equal(chaveConfere(undefined, h), false);
  assert.equal(chaveConfere(chave, null), false);
  assert.equal(hashChave('curta'), null, 'chave fraca não é aceita');
  assert.equal(hashChave(undefined), null);
});

test('origem: aceita sem Origin ou do mesmo endereço, recusa de outro site', () => {
  assert.equal(origemConfere({ headers: { host: 'localhost:3000' } }), true);
  assert.equal(origemConfere({ headers: { host: 'localhost:3000', origin: 'http://localhost:3000' } }), true);
  assert.equal(origemConfere({ headers: { host: '192.168.0.5:3000', origin: 'https://192.168.0.5:3000' } }), true);
  assert.equal(origemConfere({ headers: { host: 'localhost:3000', origin: 'https://site-mau.example' } }), false);
  assert.equal(origemConfere({ headers: { host: 'localhost:3000', origin: 'null' } }), false);
  assert.equal(origemConfere({ headers: { host: 'localhost:3000', origin: '::lixo' } }), false);
});

test('decodificar devolve null para endereço mal codificado', () => {
  assert.equal(decodificar('a%20b'), 'a b');
  assert.equal(decodificar('%E0%A4%A'), null);
});
