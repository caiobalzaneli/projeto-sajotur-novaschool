# Apresentação no formato SCQ

[`scq.pptx`](scq.pptx) conta o projeto em 6 slides, em cerca de 2 minutos e meio, com a estrutura **Situação, Complicação, Questão e Resposta**. As notas de cada slide trazem a fala. A fonte fica em [`fonte/`](fonte/); para gerar de novo, rode na pasta `slides`: `node fonte/pptx/extrai.js scq/fonte /tmp/layout.json` e `python3 fonte/pptx/monta.py /tmp/layout.json scq/scq.pptx`.

| # | Slide | Mensagem | Tempo |
|---|---|---|---|
| 1 | A história em uma página | S, C, Q e R lado a lado | 20 s |
| 2 | **S · Situação** | 140 ônibus, 10,8 mil OS por ano, 1.533 km entre falhas e R$ 0,33 de peças por km: a oficina reage à quebra | 25 s |
| 3 | **C · Complicação** | O defeito anda no papel, a OS chega até um dia depois, 62% das correias saem sem OS e a compra é feita na urgência | 30 s |
| 4 | **Q · Questão** | Como reduzir o custo de peças por km sem tirar a decisão da oficina e com as pessoas a favor? | 15 s |
| 5 | **R · Resposta** | IA que sugere e pessoa que decide: funciona (OS no mesmo dia), vale (ROI de 169%) e é adotável (duas decisões com pessoas, ninguém perde o emprego) | 35 s |
| 6 | O que pedimos | Piloto de 90 dias em São Paulo, no turno da noite, com mitigação e critérios para parar | 20 s |
