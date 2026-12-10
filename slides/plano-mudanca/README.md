# Plano de mudança: app de OS e cotador de peças

Feito no workshop de gestão da mudança com a fórmula **D × M × P > C**. Patrocinador: gerente de manutenção. Notas de 1 a 5 (C: 5 = custo muito alto). Itens entre colchetes ainda precisam ser confirmados.

- [`plano-mudanca.pptx`](plano-mudanca.pptx): apresentação de 3 minutos, com 5 slides e o roteiro nas notas. A fonte fica em [`fonte/`](fonte/); para gerar de novo, rode na pasta `slides`: `node fonte/pptx/extrai.js plano-mudanca/fonte /tmp/layout.json` e `python3 fonte/pptx/monta.py /tmp/layout.json plano-mudanca/plano-mudanca.pptx`.

**A mudança:** de OS digitada até um dia depois e peça cotada por telefone na urgência, para OS criada no dia do relato e peça cotada automaticamente, com uma pessoa aprovando.

## Plano por grupo

| Grupo | D | M | P | C | Fator fraco | O que ganha | Ações | Justiça | Autodeterminação | Quem comunica e quando |
|---|---|---|---|---|---|---|---|---|---|---|
| Chefe de oficina | 4 | 3 | 3 | 4 | M e P | "A OS chega pronta no mesmo dia, você só confere e aprova" | Escreve com a TI a regra de aceitar, corrigir ou recusar a IA; por escrito, a IA sugere e o chefe decide [RH] | Sim, se a regra de culpa ficar por escrito | Sim | Gerente de manutenção, semana 1 |
| Motoristas | 2 | 2 | 3 | 3 | D e M | "Um áudio, sem papel, e o carro volta consertado" | Caso real de defeito que voltou e demonstração de 5 min; áudio não serve para punição [jurídico e RH, LGPD]; até 5 perguntas; regra de dados móveis [a confirmar] | Falta definir quem explica o que foi feito no carro | Sim: voz ou texto, papel vale na transição | Chefe de tráfego, no DDS, com motoristas referência |
| Comprador (almoxarifado) | 3 | 2 | 1 | 3 | P | "Sai do telefone da peça de rotina e passa a escolher fornecedores e comandar o cotador" | Desenha o cotador (peças, fornecedores, limite); anúncio cedo do novo papel: sem perda de emprego, realocado para buscar novos fornecedores e gerir a IA, com capacitação [formalizar com o RH] | Sim: emprego garantido e pode bloquear a cotação da IA | Sim, se participar do desenho | Gerente de manutenção com o RH, dia 10, antes de anunciar o cotador |

**Risco:** os auxiliares de manutenção, que hoje digitam cerca de 10,8 mil OS por ano. Precisam de uma conversa antes do piloto; o novo papel exige validação do RH.

## 90 dias: piloto na garagem de São Paulo, turno da noite

Menos carros e o turno em que o motorista menos encontra a oficina. O turno tem chefe de oficina, então a OS é aprovada na mesma noite; o chefe da noite participa da regra de quando discordar da IA.

| Fase | Ação | Responsável | Prazo |
|---|---|---|---|
| Preparar | Anúncio do novo papel do comprador e conversa com os auxiliares | Gerente de manutenção e RH | Dia 10 |
| Preparar | Regra de discordar da IA e de responsabilidade, com o chefe da noite | Chefes, TI e RH | Dia 20 |
| Preparar | Uso do áudio (LGPD) e dados móveis | Jurídico e RH | Dia 25 |
| Preparar | Motoristas referência do turno da noite | Chefe de tráfego | Dia 25 |
| Preparar | Treinamento dos chefes no painel | TI | Dia 30 |
| Pilotar | Piloto: a IA sugere e o papel continua valendo | Gerente de manutenção | Dias 31 a 60 |
| Pilotar | DDS com demonstração | Chefe de tráfego | Dia 35 |
| Pilotar | Conversa quinzenal oficina e motoristas | Chefes de oficina | A cada 15 dias |
| Pilotar | Desenho do cotador | Comprador e TI | Dias 40 a 60 |
| Consolidar | Capacitar o comprador em prospecção e gestão do cotador | Gerente de manutenção e RH | Dia 65 |
| Consolidar | Ampliar para a frota, se os indicadores passarem | Gerente de manutenção | Dia 75 |
| Consolidar | Revisão mensal das correções da IA | Chefes e TI | Dia 80 |
| Consolidar | Pesquisa de percepção | RH | Dia 85 |
| Consolidar | Seguir, ajustar ou parar | Gerente de manutenção | Dia 90 |

## Indicadores

| Indicador | Como medir | Meta |
|---|---|---|
| Uso | Relatos pelo app sobre o total de corretivas do turno | [a definir] |
| Qualidade | Erros que passam pela revisão do chefe | Até 3% das OS |
| Percepção de justiça | "Posso discordar da IA", "sou ouvido", "sei para que servem meus dados" | [a definir] |
| Uso voluntário | Motoristas que usam o app enquanto o papel ainda vale | [a definir] |
