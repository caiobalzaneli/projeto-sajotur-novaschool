'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lerCsv, extrairVeiculos } = require('../../backend/importar-frota');

// Trecho fictício no formato do relatório (três variações de colunas que aparecem entre páginas).
const CSV = [
  '"","","","EMPRESA","","Relação de Veículos Cadastrados"',
  '"","","","","Veículo","Placa","","","UF","","Tipo Veículo"',
  '"001","","","","","ABC1234","","","SP","","DIESEL OFICINA","","","1.000","","","","","","","","","","1","","",""',
  '"Fabricante Carroceria","","","","","","","","","Modelo Carroceria"',
  '"","094","","","","DEF5G67","","","SP","","ONIBUS MBB DIANT.","x","","300","","CHASSI","","","2020","","","BRANCA","","1.000","","",""',
  '"900","","","","","","GHI8J90","","","SP","","ONIBUS MBB DIANT.","","","300"',
  '"Página","","1"',
].join('\r\n');

test('importa prefixo e tipo nas três variações de colunas, sem placa', () => {
  const v = extrairVeiculos(lerCsv(CSV));
  assert.deepEqual(v, [
    { prefixo: '001', tipo: 'DIESEL OFICINA' },
    { prefixo: '094', tipo: 'ONIBUS MBB DIANT.' },
    { prefixo: '900', tipo: 'ONIBUS MBB DIANT.' },
  ]);
  assert.ok(!JSON.stringify(v).includes('ABC1234'));
});

test('arquivo em Latin-1 (como o Auto.Sky exporta) é lido sem estragar os acentos', () => {
  const { decodificar } = require('../../backend/importar-frota');
  assert.equal(decodificar(Buffer.from('ÔNIBUS', 'latin1')), 'ÔNIBUS');
  assert.equal(decodificar(Buffer.from('ÔNIBUS', 'utf8')), 'ÔNIBUS');
});

test('pela linha de comando grava a frota no destino e resume por tipo', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frota-'));
  const script = path.join(__dirname, '..', '..', 'backend', 'importar-frota.js');
  const rodar = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, FROTA_DESTINO: path.join(dir, 'frota.json') } });
  try {
    const semArquivo = rodar();
    assert.equal(semArquivo.status, 1);
    assert.match(semArquivo.stdout, /Uso:/);

    fs.writeFileSync(path.join(dir, 'vazio.csv'), '"a","b"\n');
    const vazio = rodar(path.join(dir, 'vazio.csv'));
    assert.equal(vazio.status, 1);
    assert.match(vazio.stdout, /Nenhum veículo/);

    fs.writeFileSync(path.join(dir, 'frota.csv'), Buffer.from(CSV, 'latin1'));
    const ok = rodar(path.join(dir, 'frota.csv'));
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /3 veículos salvos/);
    assert.match(ok.stdout, /2 {2}ONIBUS MBB DIANT\./);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'frota.json'), 'utf8')).length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
