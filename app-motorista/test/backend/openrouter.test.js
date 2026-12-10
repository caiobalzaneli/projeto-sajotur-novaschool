'use strict';
process.env.DISABLE_AUTOSTART = '1'; // o teste liga o servidor pela função iniciar()
require('./banco-teste'); // MySQL quando TESTE_MYSQL_URL existe; senão, SQLite
// Análise direto pela API do OpenRouter (sem n8n), com o OpenRouter simulado.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const CHAVE = { 'X-Chave-Motorista': 'c'.repeat(64) }; // chave do aparelho do motorista nos testes

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relatos-or-'));
process.env.DATA_DIR = dir;
process.env.PAINEL_PIN = '4321';
process.env.TRANSCRICAO = 'off';
process.env.OPENROUTER_API_KEY = 'sk-or-teste';
process.env.LLM_MODELO = 'fornecedor/modelo-teste';
delete process.env.ANALISE_WEBHOOK;

const pedidos = [];
let proximaFalha = null;
let semEstruturada = false; // simula um modelo sem saída estruturada
const analise = {
  coerente: true, divergencia: '', categoria_sugerida: 'banco', analise_mecanica: 'Reclinação travada.',
  causas_provaveis: ['Trava quebrada'], inspecionar: ['Mecanismo de reclinação'], risco: 'baixo', alerta_seguranca: '',
  informacoes_os: { sistema: 'Salão', componente: 'Poltrona', localizacao: '', sintoma: 'Não reclina', quando_ocorre: '', desde_quando: '', luzes_painel: '' },
  pendencias: ['Número da poltrona'], perguntas: [{ pergunta: 'Qual é o número da poltrona?', motivo: 'Localizar' }],
  completo_para_os: false, resumo_os: 'Poltrona não reclina.',
};
const api = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    const pedido = JSON.parse(corpo);
    pedidos.push({ url: req.url, headers: req.headers, corpo: pedido });
    if (semEstruturada && pedido.response_format) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { code: 404, message: 'No endpoints found that can handle the requested parameters.' } }));
    }
    res.writeHead(proximaFalha || 200, { 'Content-Type': 'application/json' });
    if (proximaFalha) {
      const codigo = proximaFalha;
      proximaFalha = null;
      return res.end(JSON.stringify({ error: { code: codigo, message: 'Insufficient credits' } }));
    }
    res.end(JSON.stringify({ id: 'gen-1', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(analise) } }] }));
  });
});

let servidor;
let base;
before(async () => {
  await new Promise((ok) => api.listen(0, '127.0.0.1', ok));
  process.env.LLM_BASE_URL = `http://127.0.0.1:${api.address().port}/api/v1/`;
  servidor = await require('../../backend/server').iniciar(0);
  base = `http://localhost:${servidor.address().port}`;
});
after(() => {
  servidor.close();
  api.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (c, corpo) => fetch(base + c, { method: 'POST', headers: { 'Content-Type': 'application/json', ...CHAVE }, body: JSON.stringify(corpo) });
async function esperar(fn) {
  for (let i = 0; i < 100; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  throw new Error('tempo esgotado');
}
const relato = (id, descricao) => ({
  id, matricula: '77', motorista: 'Beltrano', veiculo: '210', categoria: 'banco', podeSeguir: true, descricao, criadoEm: new Date().toISOString(),
});

test('chama o OpenRouter direto, com saída estruturada, e mostra a pergunta ao motorista', async () => {
  const id = '7b1c2b9a-7d4e-4a1b-9c2d-1234567890ab';
  await post('/api/relatos', relato(id, 'Poltrona não reclina'));
  const p = await esperar(async () => {
    const x = await (await fetch(`${base}/api/relatos/${id}/perguntas?matricula=77`, { headers: CHAVE })).json();
    return x.situacao === 'perguntas' && x;
  });
  assert.deepEqual(p.rodada.perguntas, ['Qual é o número da poltrona?']);
  const { url, headers, corpo } = pedidos[0];
  assert.equal(url, '/api/v1/chat/completions');
  assert.equal(headers.authorization, 'Bearer sk-or-teste');
  assert.equal(corpo.model, 'fornecedor/modelo-teste');
  assert.equal(corpo.response_format.type, 'json_schema');
  assert.equal(corpo.response_format.json_schema.strict, true);
  assert.equal(corpo.provider.require_parameters, true);
  assert.match(corpo.messages[0].content, /mecânico chefe/);
  assert.match(corpo.messages[1].content, /Poltrona não reclina/);
  assert.doesNotMatch(JSON.stringify(corpo), /Beltrano|"77"/);
});

test('sem crédito no OpenRouter: avisa no painel e o relato segue', async () => {
  proximaFalha = 402;
  const id = '7b1c2b9a-7d4e-4a1b-9c2d-0000000000aa';
  await post('/api/relatos', relato(id, 'Encosto solto'));
  const login = await post('/api/painel/login', { pin: '4321' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await esperar(async () => {
    const lista = await (await fetch(base + '/api/painel/relatos', { headers: { cookie } })).json();
    return lista.find((r) => r.id === id)?.analise_status === 'erro';
  });
  const ind = await (await fetch(base + '/api/painel/indicadores', { headers: { cookie } })).json();
  assert.equal(ind.analise, 'sem_credito');
});

test('modelo sem saída estruturada: tenta de novo pedindo o JSON pelas instruções', async () => {
  semEstruturada = true;
  const antes = pedidos.length;
  const id = '7b1c2b9a-7d4e-4a1b-9c2d-0000000000bb';
  await post('/api/relatos', relato(id, 'Apoio de braço solto'));
  await esperar(async () => (await (await fetch(`${base}/api/relatos/${id}/perguntas?matricula=77`, { headers: CHAVE })).json()).situacao === 'perguntas');
  const [recusado, aceito] = pedidos.slice(antes);
  assert.ok(recusado.corpo.response_format);
  assert.equal(aceito.corpo.response_format, undefined);
  assert.match(aceito.corpo.messages[0].content, /SOMENTE com um objeto JSON/);
});
