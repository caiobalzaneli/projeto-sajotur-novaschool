'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lerCsv, extrairVeiculos } = require('../importar-frota');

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
