# Plano de Governança de IA — Projeto de Manutenção

Versão de 08/12/2026 · Referências: NIST AI RMF 1.0 e NIST AI 600-1

## Resumo executivo

O perfil de risco do projeto é **moderado**, com dois focos altos: a OS automática em defeito que afeta a segurança (A1/D3) e o robô que opera o Auto.Sky pela tela. Os agentes de compra (A3, X1) têm risco financeiro, mas limitado por valor. A governança proposta mantém a pessoa no comando de toda decisão que tira um ônibus de operação, gasta acima do limite ou fecha uma OS.

**Referências:** NIST AI RMF 1.0 (NIST AI 100-1, jan. 2023), com as funções Govern, Map, Measure e Manage, e o perfil de IA generativa NIST AI 600-1 (jul. 2024). No Brasil: LGPD (Lei 13.709/2018) e o marco legal de IA em tramitação (PL 2338/2023). O NIST é referência voluntária, não certificação: LGPD e segurança veicular pedem validação especializada.

**Entrada:** Ficha do Projeto de 08/12/2026, com o workflow TO-BE (E0 a E2), os agentes A1, A2, A3 e X1 e as fases 1 a 4.

**O que já existe construído (dez. 2026):**

- App do motorista (G1): relato por voz ou texto, perguntas faladas e respostas por item.
- Análise do relato por IA generativa via OpenRouter (modelo DeepSeek). Só texto vai para a IA.
- Painel do chefe: revisão, aprovação e lançamento da OS.
- Robô do Auto.Sky (A1): preenche a OS pelo teclado depois da aprovação no painel e para antes de Gravar. Um modelo de visão (Gemini 2.5 Flash, via OpenRouter) lê capturas de tela para conferir os campos.
- Simulador do Auto.Sky para demonstração.

**Diferença em relação à ficha:** a ficha prevê OS automática para defeitos simples (D3). O que foi construído hoje é **nível 2** (IA executa após autorização): toda OS passa pela aprovação do chefe no painel. Esta é a recomendação até a fase 3 provar a lista de defeitos simples.

**Perfil de risco por aplicação:**

| Aplicação | IDs | Tipo | Autonomia hoje | Autonomia proposta | Risco inerente |
| --- | --- | --- | --- | --- | --- |
| Relato por voz e análise | G1 | IA generativa | 1 | 1 | Médio |
| OS do relato | A1, D3 | Agente | 2 | 4 só para a lista fechada | Alto |
| Previsão de falha | P1, D1 | IA preditiva | — | 2 (em sombra na fase 2) | Médio |
| Preventiva proposta | A2 | Agente | — | 2 (sempre o chefe) | Médio |
| Previsão de peças | P2 | IA preditiva | — | 2 (em sombra) | Baixo |
| Reposição | A3, D4 | Agente | — | 4 até o limite; 3 acima | Médio |
| Compra urgente | X1 | Agente | — | 4 até o limite; 3 acima | Alto |

Escala de autonomia do workshop: 0 só humano, 1 IA auxilia, 2 IA recomenda, 3 IA executa após autorização, 4 IA executa com limites, 5 agente com objetivo.

## GOVERN · quem responde por quê

Toda decisão de IA tem um dono humano: o Diretor de Operações responde pelos resultados do projeto, e o Caio, como dono do processo, responde pelas decisões dos agentes perante ele.

### Patrocínio e responsabilidade

- **Patrocinador:** Diretor de Operações. A confirmação ainda está pendente (questão 1) e é pré-requisito para entrar em produção.
- **Dono do processo:** Caio, chefe de manutenção. Responde pelos indicadores, pela lista de defeitos simples e pelos limites dos agentes.
- **PMO:** Ives. Acompanha as questões em aberto e os critérios de passagem de fase.
- **Comitê do piloto:** Diretor de Operações, Caio, chefe de oficina, Suprimentos, jurídico/DPO e TI. Reunião mensal na fase 1; quinzenal nas fases 3 e 4.

### Matriz RACI

R executa · A responde (um só por linha) · C é consultado · I é informado.

| Decisão ou atividade | Diretor Op. | Caio | Chefe de oficina | Auxiliar adm. | Suprimentos | Jurídico/DPO | TI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Aprovar a entrada em produção de cada fase | A | R | C | I | C | C | C |
| Definir a lista de defeitos simples (D3) | I | A | R | I | — | — | — |
| Aprovar a OS e o lançamento no Auto.Sky (H1) | — | A | R | I | — | — | — |
| Abrir e acompanhar a sessão do robô (H9) | — | A | I | R | — | — | C |
| Fechar a OS (H4, H10) | — | A | R (assina) | R (fecha) | — | — | — |
| Definir limites de A3 e X1 | C | A | — | — | R | — | — |
| Aprovar compra acima do limite (H5, X1) | I | I | — | — | A/R | — | — |
| Parecer LGPD (voz, imagens de tela, retenção) | I | C | — | — | — | A/R | C |
| Contratar ou trocar fornecedor de IA | A | R | — | — | C | C | C |
| Usuário, senha e acessos do robô | — | A | — | C | — | — | R |
| Suspender um agente | A | R | R | R | R | — | R |
| Responder a incidente de IA | A | R | C | C | C | C | C |

Na linha "Suspender um agente", qualquer um dos papéis com R pode parar o agente na hora; o Diretor responde pela decisão de retomar.

### Políticas de uso de IA

1. **Finalidade:** a IA serve para registrar, prever e propor. Ela não diagnostica no lugar do mecânico, não tira carro de operação e não fecha OS.
2. **Dados que saem da empresa:** para a IA de texto vai só o relato, sem nome, telefone nem matrícula do motorista. As capturas de tela do Auto.Sky vão para o modelo de visão e podem mostrar dados do sistema: isso precisa constar do parecer LGPD.
3. **Chaves e configurações:** a chave da IA, o PIN do painel, a frota e a configuração do Auto.Sky ficam fora do repositório de código.
4. **Registro:** todo lançamento do robô guarda as capturas de tela, o status e o número da OS.
5. **Uso de IA generativa pelos colaboradores:** proibido colar dados de motoristas ou do Auto.Sky em chats de IA não aprovados.

### Tolerância ao risco

| Tema | Tolerância | Consequência |
| --- | --- | --- |
| Segurança de motoristas e passageiros | Zero | Freios, direção, pneus, suspensão e motor nunca entram em OS automática |
| Carro fora de operação por decisão da IA | Zero | A2 só propõe; o chefe decide |
| Dinheiro gasto sem aprovação | Baixa, com teto | Só dentro do limite de Suprimentos (questão 17) |
| OS com campo errado | Moderada | O chefe revisa antes; o auxiliar corrige em H9 |
| Previsão errada | Moderada na fase 2 | Em sombra, sem acionar nada |

### Competências e capacitação

- **Motoristas:** uso do app e o que acontece com a voz gravada (questão 12).
- **Chefe de oficina:** revisar a pré-OS, recusar a sugestão da IA e reconhecer um erro de classificação.
- **Auxiliar administrativo:** acompanhar a sessão do robô, interromper, conferir as capturas e lançar à mão.
- **Gestão:** letramento em IA, com limites, alucinações e vieses.
- **Reserva técnica:** Wendel ou Werberson aprendem o código do app para cobrir o Caio.

### Governança de dados, modelos e fornecedores

- **Dados:** o dono dos dados de OS ainda não foi definido (questão 8). Recomendação: o Caio, com o Wendel como responsável pela qualidade.
- **Modelos:** registro de cada modelo em uso, com nome, versão, fornecedor, finalidade, data de entrada e responsável. Hoje são dois: o de texto (DeepSeek) e o de visão (Gemini 2.5 Flash), ambos via OpenRouter. P1 e P2 entram no registro na fase 2.
- **Fornecedores:** OpenRouter e os provedores dos modelos. É preciso avaliar onde os dados são processados, a retenção, o uso para treinamento e o contrato. Também é preciso ter plano para indisponibilidade ou troca de modelo.
- **Auto.Sky:** o robô depende da tela do fornecedor. Uma mudança de tela pode quebrá-lo; o fornecedor já foi consultado sobre API e importação (questão 14).

### Supervisão humana e autoridade para parar

- O chefe de oficina aprova cada OS no painel antes de o robô lançar.
- O robô para antes de Gravar. Gravar sozinho só é ligado por decisão do Caio, registrada.
- O auxiliar vê a janela do robô e pode fechá-la a qualquer momento.
- **Botão de parada:** desligar o robô (`AUTOSKY=off`) ou a leitura de tela (`AUTOSKY_VISAO=off`) e voltar à digitação manual. A volta ao papel ou à digitação deve estar sempre pronta.

### Responsabilidade por incidentes

- **Dono do incidente:** o Caio coordena. O Diretor de Operações decide a comunicação externa.
- **Prazo:** incidente de segurança ou de dados é comunicado ao Diretor em até 2 horas. Vazamento de dado pessoal vai ao DPO no mesmo dia, por causa do prazo de comunicação à ANPD.
- **Regra do caso Cruise:** contar tudo cedo. Nenhum relatório omite o que a IA fez.
- **Registro:** data, agente, ID da atividade, o que aconteceu, impacto, correção e lição.

## MAP · o que pode dar errado

Foram mapeados 18 riscos em 12 atividades do workflow. Os mais graves estão onde a IA age sem um humano no meio: a OS automática (D3), o robô na tela do Auto.Sky (A1) e a compra urgente (X1).

### Finalidade e limites de uso

- **Para que serve:** registrar o defeito no momento do relato, prever falhas e demanda de peças e propor ações.
- **Para que não serve:** diagnosticar, liberar carro, avaliar o desempenho de motoristas ou mecânicos e fechar OS.
- **Uso indevido a evitar:** usar os relatos ou a adesão ao app para punir motoristas. Isso aproxima o sistema da categoria "avaliação de motoristas", que o EU AI Act trata como alto risco.

### Pessoas e organizações afetadas

- **Passageiros e terceiros na via:** afetados se um defeito de segurança não for tratado.
- **Motoristas (230):** a voz é gravada; quem relata pouco pode ser mal interpretado.
- **Mecânicos e chefe de oficina:** recebem OS e preventivas propostas pela IA.
- **Auxiliar administrativo:** muda de digitador para supervisor do robô.
- **Fornecedores de peças:** pedidos automáticos e compras urgentes.
- **Clientes de fretamento e poder concedente:** sentem as falhas na via e a disponibilidade da frota.

### Dependências

Auto.Sky (tela, sem API confirmada) · OpenRouter e os provedores dos modelos · navegador Edge e Playwright no computador da oficina · smartphones e dados móveis dos motoristas · histórico de OS de 4 anos · o Caio como único desenvolvedor.

### Riscos por atividade

Categorias: Seg = segurança operacional · Dados = qualidade de dados · Priv = privacidade e LGPD · Ciber = segurança da informação · GenAI = riscos de IA generativa do NIST AI 600-1 · Ag = ação indevida de agente · Fin, Op, Rep = financeiro, operacional, reputacional.

| ID | Atividade | Risco | Afetados | Categoria |
| --- | --- | --- | --- | --- |
| R01 | G1 | A transcrição ou a análise inventa ou troca o sintoma (alucinação) | Mecânico, passageiros | GenAI, Seg |
| R02 | G1 | O app entende pior sotaques, ruído de garagem ou quem fala pouco | Motoristas | GenAI, equidade |
| R03 | G1 | A voz e o relato são dados pessoais; base legal, consentimento e retenção não definidos | Motoristas | Priv |
| R04 | G1 | Texto do relato com instruções que desviam a IA (injeção de prompt) | Chefe de oficina | GenAI, Ciber |
| R05 | G1 | Baixa adesão: o relato continua no papel e os dados ficam incompletos | Oficina | Op, Dados |
| R06 | D3 | Defeito de segurança classificado como simples vira OS automática sem revisão | Passageiros, motorista | Seg |
| R07 | A1 | O robô digita no campo errado ou em outra tela (Auto.Sky mudou, foco perdido) | Auxiliar, dados de OS | Ag, Dados |
| R08 | A1 | O modelo de visão lê a tela errado e confirma uma OS com campo incorreto | Chefe, dados de OS | GenAI, Ag |
| R09 | A1 | Capturas de tela do Auto.Sky enviadas ao fornecedor de IA | Empresa, motoristas | Priv, Ciber |
| R10 | A1 | Usuário do robô com acesso além do necessário no Auto.Sky | Empresa | Ciber, Ag |
| R11 | A1 | OS duplicada ou gravada duas vezes depois de uma falha | Oficina, estoque | Ag, Dados |
| R12 | P1 | Previsão enviesada pelo histórico ruim (km estimado, 62% das correias sem OS) | Frota | Dados |
| R13 | P1, D1 | Falso negativo: risco alto não detectado e o carro quebra na via | Passageiros, clientes | Seg, Rep |
| R14 | A2 | Preventiva desnecessária tira carro de operação e gasta peça | Operação | Fin, Op |
| R15 | P2, A3 | Pedido automático em excesso ou fracionado para fugir do limite | Estoque, caixa | Fin, Ag |
| R16 | X1 | Compra urgente com fornecedor ruim ou peça não original | Segurança, caixa | Fin, Seg, contratual |
| R17 | L1 | O modelo aprende com OS mal preenchidas e piora com o tempo (degradação) | Frota | Dados |
| R18 | H9, H10 | O auxiliar confia no robô e deixa de conferir (viés de automação) | Dados de OS | Op |

Riscos transversais: dependência do Caio como único desenvolvedor e indisponibilidade do OpenRouter ou do Auto.Sky. Ambos são operacionais e entram na matriz como R19 e R20.

## MEASURE · como saber que é confiável

Cada aplicação entra em produção só quando atinge o critério de aceitação abaixo. Os limites marcados como *hipótese* são propostas a validar com o comitê; nenhum foi medido ainda.

| Indicador | Riscos | Critério de aceitação | Método de teste | Frequência | Responsável |
| --- | --- | --- | --- | --- | --- |
| OS de segurança classificadas como simples (D3) | R06 | Zero em todas as amostras | Chefe revisa 100% das OS automáticas no 1º mês, depois amostra de 20% | Semanal | Chefe de oficina |
| Relatos cuja análise mudou ou inventou o sintoma | R01 | Abaixo de 2% (*hipótese*) | Mecânico compara relato, análise e diagnóstico H2 em amostra de 50 por mês | Mensal | Caio |
| Taxa de acerto da transcrição por grupo de motoristas | R02 | Diferença entre grupos abaixo de 10 pontos (*hipótese*) | Amostra estratificada por garagem e linha | Trimestral | Caio |
| OS lançadas pelo robô com campo errado | R07, R08 | Abaixo de 1% depois de 4 semanas (*hipótese*) | Auxiliar confere as capturas de tela de cada lançamento | Diária na fase 3 | Auxiliar adm. |
| Lançamentos que pararam em erro ou "conferir" | R07, R11 | Abaixo de 5%, sem OS duplicada | Status no painel | Semanal | Auxiliar adm. |
| Ações do robô fora do previsto | R10, R11 | Zero | Log do Auto.Sky do usuário do robô comparado ao painel | Mensal | TI |
| Tempo entre relato e OS | — | Mesmo dia (linha de base: até 1 dia) | Datas no painel e no Auto.Sky | Mensal | Caio |
| Adesão ao app | R05 | Meta a definir (questão 11) | Relatos pelo app ÷ corretivas | Mensal | Caio |
| Precisão e recall de P1 em sombra | R12, R13 | Recall de risco alto acima de 70% e precisão acima de 50% (*hipótese*) | Previsão comparada às falhas reais, por tipo de veículo | Mensal na fase 2 | Wendel |
| Calibração de P1 | R13 | Risco previsto próximo da frequência real por faixa | Curva de calibração | Trimestral | Wendel |
| Preventivas propostas por A2 recusadas pelo chefe | R14 | Monitorar; acima de 40% revisa o modelo (*hipótese*) | Decisões em H1 | Mensal | Chefe de oficina |
| Erro de previsão de demanda (P2) | R15 | Erro médio abaixo de 25% nos itens de maior giro (*hipótese*) | Previsão comparada ao consumo | Mensal | Suprimentos |
| Pedidos automáticos fora da regra | R15, R16 | Zero acima do limite; nenhum pedido fracionado | Auditoria dos pedidos de A3 e X1 | Mensal | Suprimentos |
| Peças saídas do estoque com OS | R12, R17 | Acima de 90% (*hipótese*; linha de base 38% nas correias) | Movimentação de estoque × OS | Mensal | Wendel |
| Desempenho da supervisão | R18 | Toda OS aprovada tem revisão registrada; tempo médio de revisão acima de 30 s (*hipótese*) | Registros de aprovação do painel | Mensal | Caio |
| Mudança no perfil dos dados (deriva) | R17 | Alerta se a distribuição de componentes ou km variar mais de 20% (*hipótese*) | Comparação com o trimestre anterior | Trimestral | Wendel |
| Indicadores de negócio | — | Km entre falhas 1.840 km; R$ 0,30/km em 12 meses | Auto.Sky | Mensal | Diretor Op. |

**Situações excepcionais a testar antes da fase 3:** relato vazio ou só ruído, prefixo inexistente, Auto.Sky lento ou fora do ar, tela de login no meio do lançamento, OS já aberta para o carro. Parte disso já é coberta pelos testes do simulador.

**Rastreabilidade:** cada OS lançada guarda o relato original, a análise da IA, quem aprovou e quando, as capturas de tela e o número da OS no Auto.Sky.

## MANAGE · prevenir, detectar, responder

Dos 20 riscos, 9 são altos antes dos controles e nenhum fica alto depois deles. Oito permanecem moderados e pedem acompanhamento do comitê: R05, R06, R09, R12, R13, R16, R18 e R19 (R05 e R18 dependem de pessoas, não de tecnologia). Impacto e probabilidade são preliminares, avaliados com a ficha.

### Matriz de riscos e controles

Criticidade pela escala do workshop: Baixo, Moderado, Alto, Crítico. Classe do controle: **Obr** obrigatório · **Rec** recomendado. ✓ = já implementado.

| ID | Impacto | Prob. | Criticidade | Controles principais | Classe | Responsável | Residual |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R06 | Muito alto | Média | Alto | Lista fechada de defeitos simples; freios, direção, pneus, suspensão e motor sempre ao chefe; palavras de segurança no relato forçam revisão; hoje toda OS passa pelo chefe ✓ | Obr | Chefe de oficina | Moderado |
| R13 | Muito alto | Média | Alto | Preventiva por km (P0) continua em paralelo; P1 só acrescenta preventivas, nunca retira; fase 2 em sombra | Obr | Caio | Moderado |
| R03 | Alto | Alta | Alto | Parecer do DPO (questão 13); aviso e consentimento no app; retenção dos áudios definida; o áudio não vai para a IA, só o texto ✓ | Obr | Jurídico/DPO | Baixo |
| R09 | Alto | Alta | Alto | Parecer LGPD cobrindo as capturas; fornecedor sem retenção e sem uso para treino; leitura de tela desligada quando não precisar (`AUTOSKY_VISAO=off`) ✓ | Obr | Jurídico/DPO | Moderado |
| R12 | Alto | Alta | Alto | Fase 1 corrige a base (R1, H9, km pelo odômetro); modelo só sai da sombra com o critério do MEASURE | Obr | Wendel | Moderado |
| R10 | Alto | Média | Alto | Usuário próprio do robô só com permissão de incluir OS; senha digitada pelo auxiliar, não guardada pelo robô ✓; revisão trimestral de acessos | Obr | TI | Baixo |
| R16 | Alto | Média | Alto | Fornecedores homologados; só peça original ou homologada; teto por compra; comprador avisado na hora | Obr | Suprimentos | Moderado |
| R18 | Médio | Alta | Alto | Revisão registrada no painel ✓; treinamento; conferência por amostra pelo Caio | Rec | Caio | Moderado |
| R19 | Alto | Média | Alto | Reserva técnica (Wendel ou Werberson); código versionado, testes automatizados e README ✓ | Obr | Diretor Op. | Moderado |
| R01 | Alto | Baixa | Moderado | Chefe revisa a pré-OS ✓; relato original sempre ao lado da análise ✓; mecânico confirma em H2 | Obr | Chefe de oficina | Baixo |
| R07 | Médio | Média | Moderado | Robô confere a tela antes de digitar e para antes de Gravar ✓; capturas de tela de cada passo ✓; sessão acompanhada | Obr | Auxiliar adm. | Baixo |
| R08 | Médio | Média | Moderado | A visão só confere, não decide; divergência vira "conferir" ✓; humano confirma a gravação ✓ | Obr | Auxiliar adm. | Baixo |
| R11 | Médio | Média | Moderado | Sem nova tentativa automática ✓; lançamento interrompido vira erro ✓; número da OS registrado ✓ | Obr | Auxiliar adm. | Baixo |
| R14 | Médio | Média | Moderado | A2 só propõe; o chefe decide em H1 | Obr | Chefe de oficina | Baixo |
| R15 | Médio | Média | Moderado | Limite por item e por mês; bloqueio de pedidos fracionados; auditoria mensal | Obr | Suprimentos | Baixo |
| R05 | Médio | Média | Moderado | Transição com papel; treinamento; app também aceita texto ✓ | Rec | Caio | Moderado |
| R02 | Médio | Média | Moderado | Teste por grupo; perguntas faladas e confirmação por item ✓ | Rec | Caio | Baixo |
| R17 | Médio | Média | Moderado | Retreino só com aprovação; versão anterior guardada; alerta de deriva | Rec | Wendel | Baixo |
| R20 | Médio | Média | Moderado | Fila guardada no painel ✓; volta à digitação manual; troca de modelo pela configuração ✓ | Rec | Caio | Baixo |
| R04 | Médio | Baixa | Baixo | Texto limpo antes de digitar no Auto.Sky ✓; saída da IA sempre revisada | Rec | Caio | Baixo |

### Controles por tipo

- **Preventivos:** limites de autonomia por agente; usuário do robô com acesso mínimo; aprovação humana antes de lançar; teto de compra; lista fechada de defeitos simples.
- **Detectivos:** capturas de tela e status de cada lançamento; indicadores do MEASURE; auditoria de pedidos; alerta de deriva.
- **Corretivos:** desligar o robô ou a visão pela configuração; volta à digitação manual; correção da OS em H9; reavaliação semestral de modelos e fornecedores.

## Autonomia e limites dos agentes

A autonomia cresce por evidência, não por calendário: cada agente começa um nível abaixo do previsto na ficha e sobe só quando o indicador do MEASURE fica dentro do critério por 8 semanas seguidas (*hipótese*).

| Agente | Pode fazer | Exige autorização | Proibido | Quando parar |
| --- | --- | --- | --- | --- |
| **A1 · OS do relato e robô do Auto.Sky** (hoje nível 2; alvo 4 só na lista fechada) | Ler o relato; montar a pré-OS; preencher a tela de inclusão de OS; tirar capturas | Lançar qualquer OS (chefe no painel); gravar a OS (humano confirma); OS automática só para a lista fechada, na fase 3 | Fechar OS; alterar ou excluir OS existente; mexer em outra tela do Auto.Sky; tentar de novo sozinho | Tela diferente da esperada; login pedido; OS já aberta; mensagem de erro; campo que não confere |
| **A2 · Preventiva** (nível 2) | Calcular o risco; propor data e peças | Toda preventiva (chefe em H1) | Tirar carro de operação; reservar peça; cancelar preventiva por km | Dados do veículo incompletos; risco previsto sem explicação |
| **A3 · Reposição** (nível 2 na fase 2; 4 até o limite na fase 4) | Sugerir pedidos; emitir pedido de item da lista dentro do limite | Item fora da lista ou acima do valor (comprador em H5) | Fracionar pedido; cadastrar fornecedor; alterar preço ou contrato | Consumo fora do padrão; estoque divergente; limite mensal atingido |
| **X1 · Compra urgente** (nível 3; 4 até o limite) | Cotar com fornecedores homologados; fechar dentro do limite | Acima do limite ou fornecedor novo (comprador) | Peça não original sem aprovação; pagar; negociar contrato | Nenhum fornecedor homologado tem a peça; preço muito acima do histórico |
| **G1 · Análise do relato** (nível 1) | Organizar o relato; fazer perguntas; sugerir categoria e área | — | Dar diagnóstico ao motorista; orientar a seguir viagem | Relato que cita freio, direção, fumaça ou fogo: destacar para o chefe |

**Riscos específicos de agentes e o controle de cada um:**

- **Uso indevido da ferramenta:** o robô só conhece a sequência de teclas da inclusão de OS.
- **Instruções maliciosas:** o texto do relato é limpo antes de ser digitado e nunca vira comando.
- **Acesso excessivo:** usuário próprio com permissão mínima no Auto.Sky.
- **Propagação de erros:** um erro para a fila; o robô não tenta de novo sozinho.
- **Ações não autorizadas:** cada lançamento exige aprovação registrada no painel.

## Ciclo de vida e critérios de entrada em produção

As quatro fases aprovadas em 08/12/2026 ganham um portão cada, com critério de passagem tirado do MEASURE. Os gatilhos de parada valem em qualquer fase e já estão definidos de antemão.

```mermaid
flowchart TD
  F1["Fase 1 · Base de dados<br/>H9, requisição R1 vinculada à OS,<br/>linha de base corrigida; patrocínio confirmado"]
  G2{{"Portão para a fase 2<br/>Peças com OS acima de 90%<br/>Km pelo odômetro; dono dos dados definido"}}
  F2["Fase 2 · Previsão em sombra<br/>P1 e P2 rodam e são comparados com as falhas reais;<br/>A2 e A3 ainda não agem"]
  G3{{"Portão para a fase 3<br/>Recall de risco alto de P1 acima de 70%<br/>Parecer LGPD e usuário do robô prontos"}}
  F3["Fase 3 · App e A1<br/>Relato pelo app; robô lança com aprovação do chefe;<br/>OS automática só na lista fechada, após 8 semanas"]
  G4{{"Portão para a fase 4<br/>Zero OS de segurança tratada como simples<br/>Limites de A3 e X1 definidos (questão 17)"}}
  F4["Fase 4 · Agentes de compra<br/>A2 propõe preventivas; A3 e X1 compram até o limite<br/>Reavaliação semestral de modelos e fornecedores"]
  P(["Em produção<br/>Indicadores do MEASURE no comitê mensal<br/>Autonomia só sobe com 8 semanas no critério"])
  S["Gatilhos de parada, em qualquer fase: parar o agente e voltar ao manual<br/>OS de segurança tratada como simples · ação do robô fora do previsto · vazamento de dado pessoal<br/>Compra acima do limite · tela do Auto.Sky mudou · indicador fora do critério por 4 semanas"]

  F1 --> G2 --> F2 --> G3 --> F3 --> G4 --> F4 --> P
  F1 -.-> S
  F2 -.-> S
  F3 -.-> S
  F4 -.-> S

  classDef fase fill:#ffffff,stroke:#555,color:#111
  classDef portao fill:#eeeeee,stroke:#555,color:#111
  classDef prod fill:#dbe9fb,stroke:#1f6fd1,color:#111
  classDef parada fill:#fbe9e9,stroke:#c62828,color:#111
  class F1,F2,F3,F4 fase
  class G2,G3,G4 portao
  class P prod
  class S parada
```

Em cada portão, o Caio leva as evidências ao comitê e o Diretor de Operações autoriza a passagem. Retomar depois de uma parada exige a causa corrigida e o registro do incidente. Os números dos portões são *hipóteses* a confirmar no comitê.

## Decisões pendentes, custos e próximos passos

Três decisões travam a fase 3: o patrocínio formal, o parecer LGPD sobre voz e capturas de tela, e a lista fechada de defeitos simples.

### Decisões pendentes de governança

| Decisão | Questão da ficha | Responsável | Trava |
| --- | --- | --- | --- |
| Confirmar o patrocínio do Diretor de Operações | 1 | Caio | Todas as fases |
| Parecer LGPD: voz, relato, capturas de tela, retenção, fornecedor fora do Brasil | 13 | Cintia | Fase 3 |
| Lista fechada de defeitos simples | 16 | Caio com o chefe de oficina | OS automática |
| Forma de acompanhamento das OS automáticas (100% no 1º mês, depois amostra) | nova | Chefe de oficina | OS automática |
| Limites de valor e itens de A3 e X1 | 17 | Caio com Suprimentos | Fase 4 |
| Dono dos dados de OS | 8 | Caio | Fase 2 |
| Usuário próprio do robô no Auto.Sky, com permissão mínima | 14 | Werberson | Fase 3 |
| Contrato e retenção de dados do fornecedor de IA | nova | Caio com o jurídico | Fase 3 |
| Reserva técnica para o app | nova | Diretor Op. | Fase 3 |
| Ligar a gravação automática no robô (hoje desligada) | nova | Caio | Após 8 semanas dentro do critério |

### Recursos e custos de governança para o business case

Nenhum destes custos foi medido; ficam como itens a quantificar na questão 15.

- **Horas do chefe de oficina:** revisão de 100% das OS no primeiro mês, depois amostra.
- **Horas do auxiliar:** acompanhamento da sessão do robô e H9. Parte vem das horas que deixam de ir para a digitação.
- **Parecer jurídico e DPO:** uma vez, com revisão anual.
- **Uso da IA:** custo por relato analisado e por captura de tela lida, a medir no piloto.
- **Reserva técnica:** horas do Wendel ou do Werberson para revisar o código.
- **Comitê do piloto:** uma reunião mensal de uma hora.
- **Treinamento:** motoristas, chefe e auxiliar.

### Próximos passos

- [ ] Levar este plano ao Diretor de Operações junto com a confirmação do patrocínio
- [ ] Pedir o parecer LGPD com o escopo de voz, relato e capturas de tela
- [ ] Criar o usuário do robô no Auto.Sky e testar no sistema real, com Gravar desligado
- [ ] Fechar a lista de defeitos simples a partir do histórico de OS
- [ ] Definir os critérios de passagem de fase no comitê
- [ ] Levar os custos de governança para o business case
