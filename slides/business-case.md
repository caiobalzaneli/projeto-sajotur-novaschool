# Business case — Manutenção preditiva e cadeia digital da OS

> **Revisão de 09/12:** o business case foi recalculado sobre o benefício ajustado, descontando as perdas das armadilhas da produtividade. Os números a defender agora estão em [`business-case-roi/`](business-case-roi/): ROI de 169%, payback no mês 19 e VPL de R$ 337 mil, com mitigação.

Versão de 08/12/2026 · Complementa o [plano de governança de IA](plano-governanca-ia.md)

## Resumo

**Recomendação: aprovar o piloto.** Com cerca de R$ 105 mil de implantação e R$ 41 mil por ano de operação, o projeto se paga no 17º mês no cenário base. Em 3 anos, deixa um saldo acumulado de cerca de R$ 725 mil.

- **De onde vem o retorno:** a meta da ficha de reduzir o custo de peças de R$ 0,33/km para R$ 0,30/km, aplicada a cerca de 16,6 milhões de km por ano, vale cerca de R$ 498 mil por ano.
- **Por que o risco é baixo:** o projeto empata com uma redução de apenas 1,4% no custo de peças, sete vezes menos que a meta. Mesmo o cenário conservador (−3%) se paga, no 28º mês.
- **O que não entra na conta:** mão de obra e terceiros, socorros na via, carro reserva e viagens perdidas. Por isso o retorno real tende a ser maior que o calculado.
- **Benefícios operacionais:** a OS passa a existir no mesmo dia do relato (hoje leva até 1 dia). O auxiliar deixa de digitar cerca de 10,8 mil OS por ano e passa a cuidar da qualidade dos dados. As peças passam a sair com OS (hoje 62% das correias saem sem).

O km anual e os custos de horas são *hipóteses* derivadas da ficha. As questões 2, 4, 7 e 15 da ficha confirmam esses valores até 15/01/2027.

## Linha de base e premissas

O gasto anual com peças é de cerca de R$ 5,5 milhões, calculado a partir do custo por km da ficha e de um km anual estimado. O km anual é a premissa que mais pesa no resultado e precisa ser confirmado.

| Premissa | Valor | Origem |
| --- | --- | --- |
| Frota | 140 ônibus, 230 motoristas | Dado da ficha |
| Período da linha de base | 02/01 a 09/11/2026 (311 dias) | Dado da ficha |
| OS no período | 9.227 (cerca de 10,8 mil por ano) | Dado da ficha |
| Km médio entre falhas | 1.533 km | Dado da ficha |
| Custo de peças por km | R$ 0,33 (todas as peças) | Dado da ficha |
| Km rodado por ano | Cerca de 16,6 milhões (118 mil por ônibus) | *Hipótese*: 9.227 OS × 1.533 km, anualizado. Confirmar com o odômetro (questões 2 e 7) |
| Gasto anual com peças | Cerca de R$ 5,48 milhões | Calculado: R$ 0,33 × km anual |
| Custo hora (Caio) | R$ 90/h com encargos | *Hipótese* (questão 15) |
| Custo hora (analista, reserva técnica) | R$ 70/h | *Hipótese* |
| Custo hora (chefe de oficina) | R$ 60/h | *Hipótese* |
| Início do benefício | Mês 10, com rampa até o pleno no mês 18 | *Hipótese*: fases 1 e 2 levam cerca de 9 meses |
| Horizonte e taxa | 36 meses; 12% ao ano para o VPL | *Hipótese* |

**Limitações herdadas da linha de base:** o custo por km não inclui mão de obra nem terceiros (questão 4). As quebras na via não estão separadas das demais corretivas (questão 5). Não há grupo de comparação: o resultado será medido contra o histórico.

## Benefícios

Só um benefício entra no fluxo de caixa: a redução do custo de peças por km. Os demais são reais, mas ficam fora da conta até terem linha de base.

### Benefício financeiro contado

| Cenário | Custo de peças por km | Redução | Economia por ano |
| --- | --- | --- | --- |
| Conservador | R$ 0,32 | −3% | Cerca de R$ 164 mil |
| Base (meta da ficha) | R$ 0,30 | −9% | Cerca de R$ 498 mil |
| Otimista | R$ 0,28 | −15% | Cerca de R$ 822 mil |

A redução vem de três fontes: preventiva guiada por risco (P1 e A2) no lugar de quebras, peça comprada antes da urgência (P2 e A3) e peças que deixam de sair sem OS (R1 e H9).

### Benefícios fora da conta

- **Falhas evitadas:** com a meta de 1.840 km entre falhas, são cerca de 1.800 corretivas a menos por ano (de 10,8 mil para 9 mil). Cada uma evita mão de obra, socorro e, na via, carro reserva e viagem perdida. O valor depende das questões 4 e 5.
- **Tempo do auxiliar:** cerca de 10,8 mil OS por ano deixam de ser digitadas. Com 5 minutos por OS (*hipótese*), são cerca de 900 horas por ano, realocadas para a qualidade dos dados (H9). Por isso não entram como economia de caixa.
- **OS no mesmo dia:** hoje a OS leva até 1 dia para existir; com o app e o robô, ela nasce no dia do relato.
- **Rastreabilidade de peças:** hoje 62% das correias saem do estoque sem OS. Com R1, toda requisição nasce vinculada à OS.
- **Compras urgentes:** devem cair com P2 e A3, mas ainda não têm linha de base (questão 9).
- **Segurança e reputação:** menos quebras na via com passageiros e com clientes de fretamento.

## Custos

O projeto custa cerca de R$ 105 mil para implantar e R$ 41 mil por ano para operar. Quase tudo são horas de pessoas da casa; o gasto com IA e hospedagem é pequeno, porque o áudio vira texto no próprio servidor e só texto e capturas de tela vão para a IA.

### Implantação (meses 1 a 9)

| Item | Base do cálculo | Valor |
| --- | --- | --- |
| App, painel e robô do Auto.Sky | 500 h do Caio × R$ 90 | R$ 45.000 |
| Modelos de previsão P1 e P2 (fase 2) | 300 h de analista × R$ 70 | R$ 21.000 |
| Parecer LGPD (voz, relato, capturas) | Estimativa de parecer externo | R$ 10.000 |
| Reserva técnica: revisão do código | 80 h × R$ 70 | R$ 5.600 |
| Treinamento de motoristas, chefe e auxiliar | 230 motoristas × 30 min, mais oficina | R$ 5.000 |
| Computador da oficina para o robô | Um equipamento | R$ 5.000 |
| Contingência | 15% | R$ 13.740 |
| **Total** | | **R$ 105.340** |

### Operação (por ano)

| Item | Base do cálculo | Valor |
| --- | --- | --- |
| Manutenção do app e do robô | 4 h por semana do Caio | R$ 17.280 |
| Revisão das OS pelo chefe (governança) | 1 min por OS × 10,8 mil OS × R$ 60/h | R$ 10.800 |
| Comitê do piloto (governança) | 6 pessoas, 1 h por mês | R$ 7.200 |
| Hospedagem e domínio | Servidor na nuvem | R$ 3.600 |
| IA de texto e de visão (OpenRouter) | Centavos por OS, com folga | R$ 2.400 |
| **Total** | | **R$ 41.280** |

Todos os valores são *hipóteses* a confirmar na questão 15. O custo da IA é uma ordem de grandeza e será medido no piloto. Os motoristas usam o próprio smartphone (*hipótese*, questão 12); se a empresa precisar subsidiar dados móveis, esse custo entra aqui. O app é web (PWA) e não depende de publicação nas lojas.

## Retorno

Os três cenários se pagam em até 3 anos: no base, o saldo vira positivo no 17º mês; no conservador, no 28º; no otimista, no 15º.

```mermaid
xychart-beta
  title "Saldo de caixa acumulado (R$ mil) — base em destaque, empata no mês 17"
  x-axis "Mês" [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36]
  y-axis "R$ mil" -200 --> 1400
  line [-45, -91, -136, -137, -125, -99, -68, -37, -6, 24, 55, 86]
  line [-45, -91, -136, -119, -60, 40, 154, 269, 383, 497, 611, 725]
  line [-45, -91, -136, -101, 3, 175, 370, 565, 760, 956, 1151, 1346]
```

| Mês | Conservador (−3%) | Base (meta, −9%) | Otimista (−15%) |
| --- | --- | --- | --- |
| 9 (fim da implantação) | −136 | −136 | −136 |
| 18 | −99 | 40 | 175 |
| 24 | −37 | 269 | 565 |
| 36 | 86 | 725 | 1.346 |
| Payback | Mês 28 | Mês 17 | Mês 15 |

Saldo acumulado em R$ mil. No gráfico, as linhas aparecem na ordem conservador, base e otimista.

O saldo cai até cerca de R$ 136 mil nos 9 meses de implantação e depois sobe com a economia de peças. Com desconto de 12% ao ano, o VPL em 36 meses é de cerca de R$ 551 mil no base, R$ 45 mil no conservador e R$ 1,04 milhão no otimista.

**Ponto de equilíbrio:** o projeto empata em 3 anos se o custo de peças cair 1,4%, de R$ 0,33 para cerca de R$ 0,325 por km. A meta da ficha é sete vezes maior.

## Sensibilidade e riscos ao retorno

Nenhuma variação testada torna o cenário base negativo em 3 anos. O que mais pesa é o tamanho da redução de custo, seguido do atraso para começar a colher o benefício.

| Variação sobre o cenário base | Payback | Saldo em 36 meses |
| --- | --- | --- |
| Cenário base | Mês 17 | R$ 725 mil |
| Km anual de 20 milhões | Mês 17 | R$ 921 mil |
| Custos 50% maiores | Mês 20 | R$ 611 mil |
| Benefício começa 6 meses depois (mês 16) | Mês 24 | R$ 476 mil |
| Km anual de 12 milhões | Mês 19 | R$ 461 mil |
| Metade da meta (−4,5%) | Mês 22 | R$ 248 mil |

**Riscos ao retorno e a resposta de cada um:**

- **A previsão não acerta o bastante:** a fase 2 roda em sombra e mede o acerto antes de qualquer gasto com A2 e A3. Se o critério não for atingido, o projeto para ali com cerca de R$ 136 mil gastos e mantém o app e a rastreabilidade.
- **Os motoristas não aderem ao app:** o benefício de dados cai. A resposta é a transição com papel, o treinamento e o indicador de adesão.
- **O Auto.Sky muda de tela:** o robô para e o auxiliar volta a digitar. O custo é de horas, não de dinheiro perdido.
- **Dependência do Caio:** coberta pela reserva técnica, que está no custo.
- **Sem grupo de comparação:** parte da melhora pode vir de outros fatores, como a renovação da frota. A fase 1 corrige a linha de base para reduzir esse erro.

## O que falta confirmar e próximos passos

Quatro questões da ficha transformam as hipóteses deste business case em dados.

| Questão | O que confirma | Responsável |
| --- | --- | --- |
| 2 e 7 · Mix de operação e odômetro | Km anual real, a premissa que mais pesa | Caio e Wendel |
| 4 · Mão de obra e terceiros no custo/km | Valor das falhas evitadas, hoje fora da conta | Luzandro |
| 5 · Quebras na via | Custo de socorro e de carro reserva | Caio |
| 15 · Orçamento e equipe | Custos de horas, hospedagem e IA | Wellington com Caio |

- [ ] Confirmar o km anual pelo odômetro e recalcular os três cenários
- [ ] Levantar o custo de mão de obra, terceiros e socorros para valorizar as falhas evitadas
- [ ] Validar com o Wellington os custos de horas e a contingência
- [ ] Apresentar o business case ao Diretor de Operações junto com o plano de governança
- [ ] Definir o critério de parada da fase 2: se a previsão não atingir o acerto mínimo, o projeto encerra a frente preditiva
