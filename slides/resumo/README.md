# Resumo: a história do projeto em uma apresentação

[`resumo.pptx`](resumo.pptx) junta, em 9 slides e cerca de 3 minutos e meio, as quatro peças do projeto:
- a [apresentação do projeto](../apresentacao.pptx);
- o [plano de governança de IA](../plano-governanca-ia.md);
- o [business case](../business-case-roi/);
- o [plano de mudança](../plano-mudanca/).

O roteiro completo está nas notas de cada slide. A fonte fica em [`fonte/`](fonte/). Para gerar de novo, rode na pasta `slides`: `node fonte/pptx/extrai.js resumo/fonte /tmp/layout.json` e depois `python3 fonte/pptx/monta.py /tmp/layout.json resumo/resumo.pptx`.

## Storytelling

**1. Onde estamos (as is).** A oficina reage à quebra. O defeito vai no papel, e a OS só existe até um dia depois. 62% das correias saem do estoque sem OS, então não sabemos onde está o custo. Um ônibus roda 1.533 km entre falhas, a R$ 0,33 de peças por km, e a peça é cotada por telefone, na urgência.

**2. Aonde vamos (to be).** Uma oficina que antecipa a falha:
- o motorista fala o defeito num áudio, a IA preenche e a OS nasce no mesmo dia;
- toda peça sai com OS;
- um cotador automático traz as cotações, e o comprador aprova;
- a previsão leva a 1.840 km entre falhas e cerca de R$ 0,30 por km.

**3. O que já funciona.** A primeira onda roda de ponta a ponta no protótipo: áudio, texto, IA, aprovação do chefe e robô que lança a OS. Depois vêm o cotador de peças, desenhado com o comprador, e a previsão da falha, que só entra se provar que acerta.

**4. Quanto vale.** O retorno vem da redução do custo de peças. Já descontamos as perdas que a IA e as pessoas podem causar e somamos R$ 18 mil por ano de mitigação. O resultado é ROI de 169%, payback no mês 19, VPL de R$ 337 mil e custo total de R$ 270 mil em 3 anos. O projeto só se paga se as peças caírem mais de 4,7%; a meta é 9%.

**5. Como controlamos a IA.** A IA sugere e uma pessoa decide: o chefe aprova a OS, o comprador aprova a compra e o robô para antes de gravar. Só texto vai para a IA. Os critérios para parar estão combinados antes de começar.

**6. As pessoas.** A IA precisa ser adotada, e não só implantada:
- o chefe de oficina decide e escreve a regra de quando discordar da IA;
- o motorista ouve a mudança do chefe de tráfego, no DDS, e o áudio não serve para punição;
- o comprador não perde o emprego: passa a buscar novos fornecedores e a gerir o cotador.

Começamos com um piloto de 90 dias na garagem de São Paulo, no turno da noite, onde o papel mais se perde.

**7. O pedido.** Aprovar:
- o piloto, com R$ 105 mil de implantação;
- os R$ 18 mil por ano de mitigação;
- os critérios para parar.

Formalizar:
- o novo papel do comprador, com o RH, até o dia 10;
- o uso do áudio do motorista, com o jurídico e o RH, até o dia 25.

## Slides

| # | Slide | Tempo |
|---|---|---|
| 1 | QR code do app (https://10.130.22.98:3000, na rede da garagem) | 15 s |
| 2 | As is e to be | 30 s |
| 3 | Fluxograma do processo antigo, com os gargalos | 25 s |
| 4 | Fluxograma do processo novo, com os pontos onde a IA entra | 30 s |
| 5 | O que já funciona | 25 s |
| 6 | Quanto vale | 25 s |
| 7 | Como controlamos a IA | 20 s |
| 8 | As pessoas e o piloto | 25 s |
| 9 | Decisão pedida | 15 s |
