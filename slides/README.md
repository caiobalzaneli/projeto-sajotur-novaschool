# Slides do projeto

Apresentação do projeto **Manutenção preditiva e cadeia digital da OS**, com 13 slides. Ela cobre o problema, o processo de hoje, três fluxogramas do processo futuro, o que o protótipo já faz, a governança dos agentes, as fases, as metas, os riscos e os próximos passos.

- **PowerPoint:** [`apresentacao.pptx`](apresentacao.pptx), com os 13 slides em 16:9, texto editável (caixas de texto, formas e setas do próprio PowerPoint) e as notas do apresentador em cada slide. Usa as fontes Inter e Space Grotesk (gratuitas, do Google Fonts); sem elas instaladas, o PowerPoint troca por outra fonte e o texto pode mudar um pouco de tamanho.
  Para gerar de novo depois de editar `fonte/`:
  `node fonte/pptx/extrai.js fonte /tmp/layout.json` e depois `python3 fonte/pptx/monta.py /tmp/layout.json apresentacao.pptx` (precisa de Node com Playwright e de Python com python-pptx).
- **Fonte dos slides:** em [`fonte/`](fonte/) ficam:
  - `deck.json`, com a ordem e as seções;
  - `deck.css`, com cores, fontes e layout;
  - `slides/*.html`, um arquivo por slide. As notas para quem apresenta estão no `<aside>` de cada slide.

  Esses arquivos permitem recriar ou alterar a apresentação.
- **Plano de governança de IA:** [`plano-governanca-ia.md`](plano-governanca-ia.md) aplica o NIST AI RMF 1.0 (Govern, Map, Measure, Manage) e o NIST AI 600-1 ao projeto. Traz matriz RACI, 20 riscos ligados às atividades do fluxo, indicadores com critério de aceitação, controles, limites de cada agente e os portões entre as fases.
- **Business case:** [`business-case.md`](business-case.md) traz premissas, benefícios, custos, três cenários de retorno com payback e VPL, sensibilidade e o que falta confirmar.
- **SCQ:** [`scq/`](scq/) conta o projeto em 6 slides com a estrutura Situação, Complicação, Questão e Resposta.
- **Resumo:** [`resumo/`](resumo/) conta a história de todas as apresentações em 9 slides (cerca de 3 minutos e meio), começando pelo QR code do app, pelo as is e to be e pelos fluxogramas do processo antigo e do novo, com o storytelling no README e o roteiro nas notas.
- **Plano de mudança:** [`plano-mudanca/`](plano-mudanca/) traz o diagnóstico D × M × P > C de chefes de oficina, motoristas e comprador (almoxarifado), as ações por grupo, o plano de 90 dias com piloto no turno da noite e a apresentação de 3 minutos em PowerPoint.
- **Business case executivo (ROI ajustado):** [`business-case-roi/`](business-case-roi/) recalcula o retorno sobre o benefício ajustado, com as perdas das armadilhas da produtividade, três versões do ROI, TCO e critérios para parar. Traz a apresentação em PowerPoint (`business-case.pptx`), o painel financeiro interativo (`painel.html`) e o modelo em Excel (`modelo-financeiro.xlsx`).

## Roteiro

| # | Slide | Mensagem |
|---|---|---|
| 1 | Capa | Do defeito relatado (ou da falha prevista) até o carro liberado |
| 2 | O ponto de partida | 9.227 OS no ano, R$ 0,33/km, 1.533 km entre falhas, 62% das correias sem OS |
| 3 | Como é hoje | A OS nasce no papel e só existe no sistema até um dia depois |
| 4 | Três frentes | Relato de defeito, manutenção preditiva e previsão de peças numa cadeia só |
| 5 | Fluxograma 1 | Do relato à OS no Auto.Sky (protótipo funcionando) |
| 6 | Fluxograma 2 | Da OS ao carro liberado, sem papel |
| 7 | Fluxograma 3 | Prever a falha e a peça antes da quebra |
| 8 | O que já está pronto | App, transcrição, IA mecânico chefe, perguntas por voz, painel e robô do Auto.Sky |
| 9 | Governança | O que cada agente decide sozinho e o que passa por uma pessoa |
| 10 | Implantação | Quatro fases, com a fase 3 (app e OS do relato) em destaque |
| 11 | Como vamos medir | Metas contra a linha de base de 2026 |
| 12 | Riscos e controles | Os principais riscos e o controle de cada um |
| 13 | Próximos passos | Patrocínio, LGPD, fornecedor do Auto.Sky e lista de defeitos simples |

## Fluxogramas

Os fluxogramas a seguir repetem os dos slides 5, 6 e 7. Cores: azul-escuro = evento, branco = pessoa, verde = IA, agente ou robô, amarelo = decisão.

### Fluxograma 1 · Do relato à OS no Auto.Sky (protótipo funcionando)

```mermaid
flowchart LR
  E0([1 · Defeito na viagem]) --> G1[2 · Motorista manda um áudio: carro, defeito e se pode rodar]
  G1 --> T[3 · Áudio vira texto no próprio servidor]
  T --> IA[4 · IA preenche o relato e diz se o ônibus pode seguir]
  IA --> D{Falta informação para a OS?}
  D -- Sim --> R[5 · Motorista confirma e responde de 3 a 5 perguntas]
  R --> IA
  D -- Não --> RES[6 · Resumo e alerta de carro parado no painel]
  RES --> AP[7 · Oficina revisa e aprova no painel]
  AP --> ROB[8 · Robô lança a OS no Auto.Sky]
  ROB --> FIM([9 · OS aberta, com número e horário])

  classDef ev fill:#14213D,color:#F6F5F0,stroke:#14213D
  classDef ia fill:#DCEFEA,stroke:#1F7A6B,color:#14213D
  classDef dec fill:#F3DFAE,stroke:#9A6A0E,color:#14213D
  classDef pes fill:#FBFBF8,stroke:#14213D,color:#14213D
  class E0,FIM ev
  class T,IA,RES,ROB ia
  class D dec
  class G1,R,AP pes
```

A IA tira do áudio o carro e o defeito, diz se o ônibus pode seguir e faz de 3 a 5 perguntas sobre o defeito. Só o texto vai para a IA. Nome, matrícula, áudio e foto não saem da empresa.

### Fluxograma 2 · Da OS ao carro liberado, sem papel

```mermaid
flowchart LR
  H2[1 · Mecânico diagnostica e confirma a peça] --> R1[2 · Requisição digital já vinculada à OS]
  R1 --> D2{Tem a peça no estoque?}
  D2 -- Sim --> H3[3 · Reparo]
  D2 -- Não --> X1[Compra urgente: agente e comprador]
  X1 --> H3
  H3 --> H4[4 · Chefe aprova o fechamento com assinatura digital]
  H4 --> H10[5 · Auxiliar fecha a OS no Auto.Sky]
  H10 --> L1[6 · Aprender: dados voltam para as previsões]
  L1 --> E2([Carro liberado])

  classDef ev fill:#14213D,color:#F6F5F0,stroke:#14213D
  classDef ia fill:#DCEFEA,stroke:#1F7A6B,color:#14213D
  classDef dec fill:#F3DFAE,stroke:#9A6A0E,color:#14213D
  classDef pes fill:#FBFBF8,stroke:#14213D,color:#14213D
  class E2 ev
  class R1,X1,L1 ia
  class D2 dec
  class H2,H3,H4,H10 pes
```

A peça já sai vinculada à OS, e isso acaba com o lançamento tardio.

### Fluxograma 3 · Prever a falha e a peça antes da quebra

```mermaid
flowchart LR
  E1([Km rodado ou OS nova]) --> P1[Prever a falha de cada veículo]
  P1 --> D1{Risco alto?}
  D1 -- Sim --> A2[Agente propõe preventiva, data e peças]
  A2 --> H1[Chefe aprova: carro sai de operação]
  D1 -- Não --> M[Segue monitorando]
  P1 --> P2[Prever a demanda de peças]
  P2 --> A3[Agente sugere a reposição]
  A3 --> D4{Baixo valor e uso frequente?}
  D4 -- Sim --> PA[Pedido automático]
  D4 -- Não --> H5[Comprador aprova]

  classDef ev fill:#14213D,color:#F6F5F0,stroke:#14213D
  classDef ia fill:#DCEFEA,stroke:#1F7A6B,color:#14213D
  classDef dec fill:#F3DFAE,stroke:#9A6A0E,color:#14213D
  classDef pes fill:#FBFBF8,stroke:#14213D,color:#14213D
  class E1 ev
  class P1,A2,P2,A3,PA ia
  class D1,D4 dec
  class H1,M,H5 pes
```

Nenhum carro sai de operação e nenhuma compra fora dos limites é feita sem aprovação. Na fase 2, a previsão roda "em sombra": é comparada com a realidade sem acionar ninguém.
