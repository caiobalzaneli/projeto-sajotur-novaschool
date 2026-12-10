# Business case executivo: ROI sobre o benefício ajustado

Revisão do [business case](../business-case.md) feita no workshop de Business Case e ROI da IA. O retorno agora é calculado sobre o **benefício ajustado**: o ganho bruto menos o valor que pode se perder nas armadilhas da produtividade (fronteira irregular, (des)aprendizagem, relações sociais, motivação e líderes de amanhã).

Arquivos desta pasta:

- [`business-case.pptx`](business-case.pptx): apresentação em PowerPoint, com 11 slides em 16:9, texto editável e notas do apresentador. Vai da recomendação às premissas, benefício, custos, perdas, cascata do bruto ao ajustado, três versões do ROI, cenários, critérios para parar e decisão pedida. A fonte fica em [`fonte/`](fonte/); para gerar de novo, rode na pasta `slides`: `node fonte/pptx/extrai.js business-case-roi/fonte /tmp/layout.json` e `python3 fonte/pptx/monta.py /tmp/layout.json business-case-roi/business-case.pptx`.
- [`painel.html`](painel.html): painel financeiro interativo. Abra no navegador. As premissas mudam com controles deslizantes e com a tabela de perdas, e o gráfico de saldo acumulado muda junto.
- [`modelo-financeiro.xlsx`](modelo-financeiro.xlsx): o mesmo modelo em Excel, com fórmulas. Edite só as células em azul; as amarelas são as premissas-chave.
- [`gera_planilha.py`](gera_planilha.py): gera a planilha de novo (`python3 gera_planilha.py modelo-financeiro.xlsx`, com openpyxl). Os valores aparecem depois que o Excel recalcula ao abrir.

## Recomendação: aprovar o piloto com mitigação e critérios claros para parar

| Indicador (36 meses, 12% ao ano) | Valor a defender |
|---|---|
| ROI ajustado com mitigação | **169%** |
| Payback | **Mês 19** |
| VPL | **R$ 337 mil** |
| TIR | Cerca de 158% ao ano |
| TCO em 3 anos | R$ 270 mil |
| Perda máxima tolerável | R$ 304 mil por ano (61% do benefício bruto) |

- **O retorno depende da redução no custo de peças.** O projeto só se paga se a redução passar de **4,7%** do custo por km. A meta da ficha é cerca de 9%.
- **Sem mitigação, a margem quase some.** O ROI cai para 113% e o VPL para R$ 183 mil, e um erro de 18% nas perdas já deixa o VPL negativo. Com mitigação, as perdas podem chegar a cerca de 2,9 vezes o estimado.
- **No cenário conservador o projeto destrói valor:** redução de 3% e perdas 50% maiores dão VPL de −R$ 207 mil, mesmo com mitigação.

**Decisão pedida:** aprovar o piloto, incluir R$ 18 mil por ano de mitigação no orçamento e adotar os critérios para parar.

## Valor em risco: R$ 257 mil por ano

Com o benefício cheio, as perdas estimadas chegam a 52% do benefício bruto. São hipóteses do workshop, a medir no piloto.

| Armadilha | Como o valor se perde | Perda por ano | Eficácia da mitigação |
|---|---|---|---|
| Fronteira irregular | Erros que passam pela revisão do chefe: 10,8 mil OS × 3% × R$ 250 | R$ 81 mil | 50% |
| Fronteira irregular | Quebra em rota por um "pode seguir" errado ou defeito mal classificado: 4 por ano × R$ 5 mil | R$ 20 mil | 50% |
| Fronteira irregular | Falsos positivos da previsão: 10% do bruto | R$ 50 mil | 50% |
| (Des)aprendizagem | Duas paradas do sistema por ano, com a oficina no papel (a partir do ano 2) | R$ 24 mil | 60% |
| Relações sociais | Exceções entre motorista e oficina: 10% das OS × 30 min × R$ 60 | R$ 32 mil | 50% |
| Relações sociais | Defeito que o motorista deixa de relatar: 4% do bruto | R$ 20 mil | 50% |
| Motivação | Saída de chefe ou auxiliar e queda de engajamento (a partir do ano 2) | R$ 30 mil | 50% |
| **Total** | | **R$ 257 mil** | |

Líderes de amanhã fica fora do fluxo de caixa e entra nos riscos.

**Mitigação, R$ 18 mil por ano:** revisão mensal dos falsos positivos com o chefe; simulação semestral de trabalho sem o sistema; conversa quinzenal entre a oficina e os motoristas; o auxiliar passa a analista de dados, com um mentor.

## Do bruto ao ajustado (36 meses, cenário base)

| Passo | R$ mil |
|---|---|
| Benefício bruto | 954 |
| Fronteira irregular | −289 |
| (Des)aprendizagem | −36 |
| Relações sociais | −97 |
| Motivação | −45 |
| **Ajustado sem mitigação** | **488** |
| Recuperado pela mitigação | +237 |
| **Ajustado com mitigação** | **725** |

## TCO: dois terços abaixo da linha d'água

| Parte do TCO (36 meses) | Valor |
|---|---|
| Acima da linha: desenvolvimento, equipamento, hospedagem e IA | R$ 89 mil |
| Abaixo da linha: LGPD, revisão do código, treinamento e contingência | R$ 34 mil |
| Abaixo da linha: manutenção, revisão das OS pelo chefe e comitê | R$ 106 mil |
| Abaixo da linha: mitigação (27 meses) | R$ 41 mil |
| **Total** | **R$ 270 mil** |

## Três versões do ROI (cenário base)

| | Só o ganho | Com as perdas | Com mitigação |
|---|---|---|---|
| Benefício | R$ 954 mil | R$ 488 mil | R$ 725 mil |
| Perdas | — | R$ 467 mil | R$ 230 mil |
| TCO | R$ 229 mil | R$ 229 mil | R$ 270 mil |
| ROI acumulado | 316% | 113% | **169%** |
| Payback | Mês 17 | Mês 21 | **Mês 19** |
| VPL | R$ 551 mil | R$ 183 mil | **R$ 337 mil** |

## Cenários (com mitigação)

| Cenário | Premissas | Payback | VPL |
|---|---|---|---|
| Conservador | Redução de 3%, perdas 50% maiores | Não se paga em 3 anos | −R$ 207 mil |
| **Base** | **Redução de 9,1%, perdas estimadas** | **Mês 19** | **R$ 337 mil** |
| Otimista | Redução de 15%, perdas 30% menores | Mês 16 | R$ 860 mil |

Simulações no cenário base: benefício 6 meses depois, payback no mês 26 e VPL de R$ 186 mil; custos 50% maiores, mês 23 e R$ 235 mil; perdas em dobro, mês 22 e R$ 156 mil.

## Critérios para parar no fim do piloto

| O que medir | Avança se | Para se |
|---|---|---|
| Redução projetada do custo de peças por km | Acima de 4,7% | Abaixo de 4,7% |
| Perdas medidas, com o benefício cheio | Abaixo de R$ 300 mil por ano | Acima de R$ 300 mil por ano |
| Erros que passam pela revisão do chefe | Até 3% das OS | Acima de 5% das OS |
| Quebras em rota ligadas a uma orientação da IA | Até 4 por ano | Qualquer uma grave sem controle |
