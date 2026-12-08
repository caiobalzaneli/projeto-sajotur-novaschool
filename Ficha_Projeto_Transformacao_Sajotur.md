# Ficha do Projeto de Transformação — Entrada para Governança e Business Case

**Projeto:** Manutenção preditiva e cadeia digital da OS · Sajotur
**Equipe X, turma 2** · Curso Executivo Internacional em Dados e IA no Transporte (Nova SBE · ITL / SEST SENAT)
**Versão:** 08/12/2026 · Trabalho escrito: 29/01/2027 · Pitch: 26/02/2027 (Lisboa)
**Dono do processo no piloto:** Caio Balzoneli, chefe de manutenção · **PMO:** Ives Ribeiro

---

## 1. Contexto empresarial e objetivos estratégicos

- **Empresa:** Sajotur (São João Turismo), Jundiaí (SP). Cerca de 140 ônibus e 230 motoristas. Linhas intermunicipais (incluindo o litoral) e fretamento. Mix exato por serviço: a confirmar.
- **Patrocinador provável:** Diretor de Operações (confirmação pendente).
- **Desafio:** custo alto de manutenção corretiva.
- **Prioridade:** reduzir custos, com ganho de nível de serviço.
- **Maturidade tecnológica:** ERP Auto.Sky (base em VM, acesso pelo navegador, exportável para Excel, sem módulo mobile e sem API confirmada). Sem telemetria; existe odômetro. Processo da oficina majoritariamente em papel.

### Linha de base (02/01 a 09/11/2026)

| Indicador | Valor |
|---|---|
| OS no período | 9.227 |
| Custo de manutenção | R$ 0,33/km (todas as peças); R$ 0,22/km sem Arla e pneus |
| Km médio entre falhas | 1.533 km |
| Piores tipos de veículo | O500, micro 9.160 e OF |
| Piores carros (< 650 km entre falhas) | 134, 094, 105 e 103 |
| Correias que saíram do estoque sem OS | 175 de 284 (cerca de 62%) |
| % de corretiva sobre o total de OS | a obter |

**Limitações da linha de base:** o custo não inclui mão de obra nem terceiros; o km é estimado pela agenda de preventivas; as quebras na via não estão separadas das demais corretivas.

## 2. Escopo do processo

Cadeia completa: **do defeito relatado pelo motorista (ou da previsão de falha) até a OS aprovada, a peça disponível e o carro liberado**, incluindo a reposição de estoque.

Integra as três candidatas da Ficha 1:

| Candidata | Tipo | Nível |
|---|---|---|
| A · Manutenção preditiva | Preditiva + Agente | 3 |
| B · Previsão de peças | Preditiva + Agente | 3 |
| C · Relato de defeito | Generativa + Agente | 3 |

**Abrangência do piloto:** frota toda (140 ônibus, 230 motoristas), sem grupo de comparação. As metas são medidas contra a linha de base histórica.

## 3. Workflow atual (AS-IS)

| ID | Etapa | Quem | Sistema | Observação |
|---|---|---|---|---|
| E0 | Percebe o defeito na viagem | Motorista | — | |
| H1 | Preenche o pedido de OS | Motorista | Papel, na garagem | |
| H2 | Digita a OS | Auxiliar administrativo | Auto.Sky | até 1 dia |
| H3 | Inspeciona e diagnostica | Mecânico | — | |
| H4 | Requisita a peça | Mecânico | Papel | |
| D1 | Tem a peça? | Almoxarifado | — | |
| H7 | Compra a peça (se faltar) | Comprador | — | costuma chegar no mesmo dia |
| H5 | Entrega a peça | Almoxarifado | — | |
| H6 | Executa o reparo; chefe assina; auxiliar fecha a OS | Mecânico, chefe, auxiliar | Papel + Auto.Sky | só fecha com a assinatura do chefe |
| H8 | Lança a peça vinculando à OS, após a entrega | Almoxarifado | Auto.Sky | vínculo tardio; provável origem das peças sem OS (hipótese) |
| P0 | Em paralelo: preventiva por km estimado | Oficina | Auto.Sky | |

**Gargalos:** papel em três pontos; atraso de até 1 dia para a OS existir; vínculo tardio entre peça e OS; preventiva baseada em km estimado; processo reativo.

## 4. Workflow futuro (TO-BE)

> Os IDs abaixo são os do TO-BE. H1–H8 do AS-IS não correspondem aos H1–H9 do TO-BE.

Diagrama em Mermaid (aproximação visual da BPMN; a raia aparece entre colchetes):

```mermaid
flowchart TD
  E0((Defeito na viagem)) --> G1[G1 Relato por voz no app · IA generativa · Motorista]
  G1 --> A1[A1 Agente cria pré-OS no Auto.Sky · Sistemas e IA]
  A1 --> D3{D3 Defeito simples?}
  D3 -- Sim --> OSA[OS automática]
  D3 -- Não --> H1
  A1 -. pré-OS incompleta .-> H9[H9 Revisar exceções e qualidade dos dados · Administrativo]

  E1((Km ou OS nova)) --> P1[P1 Prever falha por veículo · IA preditiva]
  P1 --> D1{D1 Risco alto?}
  D1 -- Não --> E1m((Segue monitorando))
  D1 -- Sim --> A2[A2 Agente propõe preventiva com data e peças]
  A2 --> H1[H1 Chefe de oficina aprova a OS · Oficina]

  OSA --> H2
  H1 --> H2[H2 Mecânico diagnostica e confirma a peça]
  H2 --> R1[R1 Requisição digital vinculada à OS · Automação]
  R1 --> D2{D2 Tem peça?}
  D2 -- Não --> X1[X1 Exceção: compra urgente · Agente + Comprador]
  X1 --> H3
  D2 -- Sim --> H3[H3 Reparo · Mecânico]
  H3 --> H4[H4 Chefe aprova o fechamento · assinatura digital]
  H4 --> H10[H10 Auxiliar fecha a OS no Auto.Sky · Administrativo]
  H10 --> L1[L1 Aprender · realimenta P1 e P2]
  L1 --> E2((Carro liberado))

  P1 --> P2[P2 Prever demanda de peças · IA preditiva]
  P2 --> A3[A3 Agente sugere reposição]
  A3 --> D4{D4 Baixo valor e consumo frequente?}
  D4 -- Sim --> PA[Pedido automático]
  D4 -- Não --> H5[H5 Comprador aprova]
```

**Raias (verticais):** Motorista · Administrativo · Oficina · Almoxarifado e Compras · Sistemas e IA.

**Mudanças em relação ao AS-IS:**
- O papel sai do processo: relato pelo app, aprovação e assinatura digitais.
- O lançamento tardio (H8 do AS-IS) deixa de existir, porque a requisição R1 já nasce vinculada à OS.
- A compra urgente passa a ser exceção (X1).
- A preventiva deixa de depender só da agenda e passa a ser guiada por previsão de falha (P1 → A2).
- O auxiliar administrativo deixa de digitar e passa a tratar exceções e qualidade dos dados (H9).
- O processo evolui de **reativo** para **preditivo** (P1, P2), **prescritivo** (A2, A3) e **proativo** (preventiva e reposição antes da falha).

## 5. Catálogo das atividades e tipos de execução

| ID | Etapa | Tipologia | Tipo de execução | Raia |
|---|---|---|---|---|
| E0 | Defeito na viagem | Iniciar | ⚪ Evento | Motorista |
| E1 | Km ou OS nova | Iniciar | ⚪ Evento | Sistemas e IA |
| G1 | Relato por voz (app próprio) | Capturar / Interpretar | 🟣 IA generativa | Motorista |
| A1 | Cria pré-OS no Auto.Sky | Preparar / Executar | 🟣 Agente de IA | Sistemas e IA |
| D3 | Defeito simples? | Classificar / Decidir | 🟡 Decisão | Sistemas e IA |
| P1 | Prever falha por veículo | Prever | 🟪 IA preditiva | Sistemas e IA |
| D1 | Risco alto? | Decidir | 🟡 Decisão | Sistemas e IA |
| A2 | Propõe preventiva com data e peças | Recomendar / Planejar | 🟣 Agente de IA | Sistemas e IA |
| H1 | Aprova a OS | Revisar / Aprovar | 🟢 Papel humano | Oficina |
| H2 | Diagnostica e confirma a peça | Analisar / Decidir | 🟢 Papel humano | Oficina |
| R1 | Requisição digital vinculada à OS | Executar | 🔵 Automação | Sistemas e IA |
| D2 | Tem peça? | Validar | 🟡 Decisão | Almoxarifado e Compras |
| X1 | Compra urgente | Escalonar / Executar | 🔴 Exceção (agente + comprador) | Almoxarifado e Compras |
| H3 | Reparo | Executar | 🟢 Papel humano | Oficina |
| H4 | Aprova o fechamento (assinatura digital) | Revisar / Aprovar | 🟢 Papel humano | Oficina |
| H10 | Fecha a OS no Auto.Sky, após a assinatura digital do chefe | Concluir | 🟢 Papel humano | Administrativo |
| H9 | Revisa exceções e qualidade dos dados | Validar / Monitorar | 🟢 Papel humano | Administrativo |
| L1 | Aprender (realimenta P1 e P2) | Aprender | 🔵 Automação | Sistemas e IA |
| P2 | Prever demanda de peças | Prever | 🟪 IA preditiva | Sistemas e IA |
| A3 | Sugere pedido de reposição | Recomendar / Executar | 🟣 Agente de IA | Sistemas e IA |
| D4 | Baixo valor e consumo frequente? | Decidir | 🟡 Decisão | Sistemas e IA |
| H5 | Aprova a reposição | Revisar / Aprovar | 🟢 Papel humano | Almoxarifado e Compras |
| E2 | Carro liberado | Concluir | ⚪ Resultado | Oficina |

## 6. Papéis humanos, assistentes e agentes

| Papel | Responsabilidade no TO-BE | Mudança |
|---|---|---|
| **Caio (chefe de manutenção)** | Dono do processo: indicadores, lista de defeitos simples, resposta pelas decisões dos agentes perante o Diretor de Operações. Também desenvolve o app do motorista. | Novo papel |
| **Chefe de oficina** | Responsável operacional por A1, A2 e H1; aprova OS (H1) e fechamento (H4); define a lista de defeitos simples | Assinatura passa a ser digital |
| **Mecânico** | Diagnóstico (H2) e reparo (H3); confirma a peça | Sai a requisição em papel |
| **Auxiliar administrativo** | H9: exceções, qualidade dos dados, login e acompanhamento da sessão do agente no Auto.Sky. H10: fecha a OS no Auto.Sky depois da assinatura digital do chefe | Deixa de digitar a OS; continua fechando, agora com assinatura digital |
| **Almoxarifado** | Entrega a peça já vinculada à OS | Sai o lançamento tardio |
| **Comprador / Suprimentos** | Aprova reposições fora do limite (H5) e compras urgentes acima do limite (X1); define os limites de A3 e X1 | Passa a tratar exceções |
| **Motorista** | Relata o defeito por voz no app (G1) | Sai o papel na garagem |
| **Agentes A1, A2, A3, X1** | Ver seção 7 | Novos |

Não há assistentes de IA (sob controle direto de uma pessoa) no desenho atual; os componentes de IA são preditivos, generativos ou agentes com limites definidos.

## 7. Objetivos delegados e níveis de autonomia

| Agente | Objetivo delegado | Decide sozinho | Passa por humano | Quem define os limites |
|---|---|---|---|---|
| **A1 · OS do relato** | Transformar o relato em pré-OS completa no Auto.Sky | OS automática para defeitos simples | Demais defeitos → chefe de oficina (H1) | Chefe de oficina (lista de defeitos simples) |
| **A2 · Preventiva** | Propor preventiva com data e peças quando o risco é alto | Nada: só propõe | Sempre o chefe (H1), porque tira o ônibus de operação | — |
| **A3 · Reposição** | Manter o estoque conforme a demanda prevista | Pedido automático para peças de baixo valor e consumo frequente | Demais → comprador (H5) | Suprimentos (valor máximo e lista de itens) |
| **X1 · Compra urgente** | Conseguir a peça faltante no menor prazo | Fecha com o fornecedor mais rápido dentro do valor limite | Acima do limite → comprador | Suprimentos (assumido, a confirmar) |

**Critério de defeito simples (A1):** não afeta segurança nem a condição de rodar, tem reparo rápido com peça de estoque e não exige diagnóstico. **Fora:** freios, direção, pneus, suspensão e motor. **Exemplos:** lâmpada, limpador, banco solto. A lista completa será levantada a partir do histórico de OS.

**Limites gerais (Ficha 1):** o sistema não tira carro de operação sozinho, não compra peça sem aprovação fora dos limites definidos e não substitui o diagnóstico do mecânico.

## 8. Dados, sistemas e integrações necessários

| Item | Situação | Observação |
|---|---|---|
| Histórico de OS (4 anos: km, componente, causa, peça) | Disponível no Auto.Sky, exportável para Excel | Base para P1, P2 e a lista de defeitos simples |
| Km por veículo | Estimado pela agenda de preventivas | Verificar se o odômetro (abastecimento) substitui (questão 7) |
| Movimentação de estoque | Disponível | 62% das correias sem OS; corrigido por R1 e H9 |
| Integração com o Auto.Sky | Acesso pelo navegador confirmado; API não confirmada | Agente opera pela interface web em sessão aberta por pessoa autorizada (auxiliar); API como evolução |
| App do motorista | A desenvolver internamente (Caio, com Claude Code) | O Auto.Sky não tem módulo mobile |
| Transcrição e interpretação de voz | A contratar (serviço de IA) | Depende do parecer LGPD |
| Hospedagem do app, dos áudios e dos modelos | A definir | Requisito para a governança |
| Relatório de socorros | Na Operação/Tráfego | Separar quebras na via (questão 5) |
| Telemetria | Não existe | Evolução futura, fora do piloto |

## 9. Avaliação dos quatro Vs

| Dimensão | Avaliação preliminar |
|---|---|
| **Volume** | Favorável. 4 anos de histórico de OS e 9.227 OS só em 2026 (até 09/11). Suficiente para começar a modelar, por tipo de veículo e componente, a confirmar na fase 2. |
| **Variedade** | Limitada. Uma fonte principal (Auto.Sky) mais papel; sem telemetria. A voz dos motoristas será uma fonte nova (não estruturada). |
| **Velocidade** | Insuficiente hoje. A OS leva até 1 dia para existir, a peça é lançada depois da entrega e o km é estimado. O app (G1), R1 e o odômetro podem trazer os dados a tempo da decisão. |
| **Veracidade** | Principal fragilidade. Cerca de 62% das correias sem OS, km estimado, quebras na via misturadas e custo sem mão de obra e terceiros. A fase 1 e a H9 existem para corrigir isso. |

## 10. Riscos e controles preliminares (para o Assistente de Governança de IA)

| Risco | Controle preliminar |
|---|---|
| OS automática errada em defeito que afeta segurança | Lista fechada de defeitos simples; sistemas críticos fora; acompanhamento pelo chefe (forma a definir, por exemplo amostragem) |
| Agente operando o Auto.Sky pela interface web | Usuário próprio para o agente; registro de tudo o que ele lança; sessão aberta e acompanhada pelo auxiliar; plano para quando a tela mudar |
| Previsão errada levando a preventiva ou compra desnecessária | Fase 2 "em sombra"; A2 nunca decide sozinho; L1 realimenta os modelos |
| Compras automáticas fora do controle | Valor limite e lista de itens definidos por Suprimentos; acima disso, o comprador decide |
| LGPD na gravação de voz e eventual localização | Parecer do jurídico/DPO; consentimento no app; política de retenção dos áudios |
| Baixa adesão dos motoristas ao app | Indicador de adesão; período de transição com papel; treinamento; confirmar acesso a smartphone e dados móveis |
| Concentração no Caio (dono do processo e desenvolvedor do app) | Apoio técnico de reserva (por exemplo Wendel ou Werberson) para revisão de código e cobertura |
| Segurança e manutenção do app desenvolvido internamente | Requisitos de hospedagem, autenticação, backup, suporte e publicação nas lojas |
| Metas medidas sem grupo de comparação | Fechar as limitações da linha de base antes de medir (fase 1) |

## 11. Implantação em fases (aprovada em 08/12/2026)

| Fase | O que entra | Pré-requisitos |
|---|---|---|
| **1 · Base de dados** | H9, requisição R1 vinculada à OS, correção da linha de base | Questões 3, 5 e 7 |
| **2 · Previsão em sombra** | P1 e P2 rodando e comparados com a realidade, sem acionar A2 e A3 | Fase 1 |
| **3 · App e A1** | Relato por voz, pré-OS e OS automática para defeitos simples | Questões 12, 13 e 16; app desenvolvido |
| **4 · Agentes de compra** | A2, A3 e X1 com limites | Questão 17; resultados das fases 2 e 3 |

Critérios para passar de uma fase para a outra: a definir.

## 12. Benefícios esperados e indicadores de desempenho

| Candidata | Indicador | Linha de base | Meta |
|---|---|---|---|
| A | Km médio entre falhas | 1.533 km | cerca de 1.840 km (+20%) em 12 meses |
| A | Custo de manutenção por km | R$ 0,33/km | cerca de R$ 0,30/km (−10%) em 12 meses |
| B | Compras emergenciais por mês | não medida (a empresa não classifica) | a definir após a linha de base |
| B | Tempo entre abertura da OS e saída da peça | a verificar se o Auto.Sky registra (questão 10) | a definir |
| C | % de OS completas | a levantar (questão 11) | a definir |
| C | Tempo entre o relato e a OS | até 1 dia (só a digitação, AS-IS) | a definir |
| C | % de relatos feitos pelo app sobre o total de corretivas (adesão) | 0% (novo) | a definir |
| Dados | % de peças saídas do estoque com OS | cerca de 38% (correias) | a definir |

**Benefícios qualitativos:** fim do papel na oficina; OS disponível no momento do relato; rastreabilidade de peças; preventiva orientada por risco; menos compras urgentes; auxiliar administrativo dedicado à qualidade dos dados.

Nenhum benefício financeiro além das metas da candidata A foi quantificado. O business case depende das questões 4 e 15.

## 13. Hipóteses e decisões pendentes

### Hipóteses assumidas
- O vínculo tardio da peça (H8 do AS-IS) é a principal origem das peças sem OS.
- Suprimentos define os limites de X1 (assumido).
- A preventiva guiada por previsão reduz corretivas o suficiente para atingir as metas da candidata A.
- Os motoristas têm smartphone e aceitam usar o app.

### Questões em aberto (prazo: 15/01/2027; PMO: Ives)

| # | Questão | Responsável |
|---|---|---|
| 1 | Apresentar o projeto e confirmar o patrocínio | Caio |
| 2 | Mix de operação dos 140 ônibus | Caio |
| 3 | % de corretiva sobre o total de OS | Wendel |
| 4 | Custo de mão de obra e terceiros no custo/km | Luzandro |
| 5 | Separar as quebras na via (relatório de socorros) | Caio |
| 6 | Por que 62% das peças não têm OS, e como corrigir | Caio |
| 7 | Odômetro: onde fica e se substitui o km estimado | Wendel |
| 8 | Dono dos dados de OS | Caio |
| 9 | Critério de compra emergencial e linha de base | Caio |
| 10 | O Auto.Sky registra a data da OS e a da saída da peça? | Werberson |
| 11 | Linha de base e meta da candidata C | Wendel |
| 12 | Letramento em IA e acesso a app (smartphone e dados móveis dos motoristas) | Luzandro |
| 13 | LGPD para gravar a voz dos motoristas | Cintia |
| 14 | API do Auto.Sky (evolução; hoje, acesso pelo navegador) | Werberson |
| 15 | Orçamento e equipe do piloto (hospedagem, IA, lojas de aplicativos, horas do Caio) | Wellington com Caio |
| 16 | Lista completa de defeitos simples (A1) | Caio com o chefe de oficina |
| 17 | Valor limite e lista de itens para compra automática (A3 e X1) | Caio |

### Novas pendências desta sessão
- Como o chefe acompanha as OS automáticas (por exemplo, amostragem). **Governança.**
- Critérios para passar de uma fase para a outra.
- Duração do período de transição entre o papel e o app.
- Hospedagem, autenticação, suporte e publicação do app.
- Apoio técnico de reserva para o app.

### Decisões registradas em 08/12/2026
- Gateways D3 (defeito simples) e D4 (baixo valor e consumo frequente) e regra de X1.
- Níveis de autonomia de A1, A2, A3 e X1.
- Integração com o Auto.Sky pelo navegador, com sessão acompanhada pelo auxiliar.
- Piloto com a frota toda.
- Dono do processo: Caio (chefe de manutenção).
- Novo papel do auxiliar administrativo: H9.
- Canal do motorista: app próprio, desenvolvido internamente pelo Caio com Claude Code.
- Implantação em quatro fases.
- Sem fechamento autônomo da OS: a etapa R2 (automação) foi excluída; o auxiliar administrativo fecha a OS no Auto.Sky (H10) depois da assinatura digital do chefe (H4).
