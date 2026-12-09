from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment,Border,Side
from openpyxl.chart import LineChart,Reference
from openpyxl.comments import Comment
import sys  # uso: python3 gera_planilha.py modelo-financeiro.xlsx
F='Arial'
BLUE=Font(name=F,color='0000FF');BLK=Font(name=F);BOLD=Font(name=F,bold=True);GRN=Font(name=F,color='008000')
H1=Font(name=F,bold=True,size=14,color='0B1F4B');HDR=Font(name=F,bold=True,color='FFFFFF')
HFILL=PatternFill('solid',fgColor='0B1F4B');YEL=PatternFill('solid',fgColor='FFFF00');GREY=PatternFill('solid',fgColor='EEF1F7')
thin=Border(bottom=Side(style='thin',color='D9DFEC'))
BRL='"R$" #,##0;("R$" #,##0);-';PCT='0.0%;(0.0%);-';MULT='0.00"x"'
wb=Workbook()
def hdr(ws,row,vals,col=1):
    for i,v in enumerate(vals):
        c=ws.cell(row,col+i,v);c.font=HDR;c.fill=HFILL;c.alignment=Alignment(wrap_text=True,vertical='center')
def put(ws,ref,v,font=BLK,fmt=None,fill=None,note=None):
    c=ws[ref];c.value=v;c.font=font
    if fmt:c.number_format=fmt
    if fill:c.fill=fill
    if note:c.comment=Comment(note,'Business case')
    return c
# ---------- Leia-me
ws=wb.active;ws.title='Leia-me'
txt=['Modelo financeiro do business case de IA na manutenção da frota',
'',
'Como usar',
'• Edite só as células em azul (premissas). As amarelas são as premissas-chave, que mais mudam o resultado.',
'• Preto = fórmula. Verde = vínculo com outra aba. Não digite por cima das fórmulas.',
'• Abas: Premissas → Perdas (valor em risco por armadilha) → Custos (TCO) → Fluxo Conservador / Base / Otimista (36 meses) → Resultados.',
'',
'Lógica',
'• Benefício bruto = custo de peças por km × km por ano × redução do cenário. Começa no mês de início e chega ao valor cheio após a rampa.',
'• Benefício ajustado = bruto − perdas das armadilhas da produtividade. Com mitigação, cada perda cai pela eficácia da ação, e o custo da mitigação entra no TCO.',
'• ROI = (benefício − TCO) / TCO, em 36 meses. VPL com a taxa de desconto mensal equivalente. TIR mensal anualizada.',
'• Perda máxima tolerável = perda anual constante, a partir do início do benefício, que zera o VPL do "só o ganho".',
'• Redução mínima = corte no custo de peças por km que zera o VPL da versão.',
'',
'Origem dos números',
'• Custo por km, frota e volume de OS: ficha do projeto. Km por ano: hipótese a confirmar pelo odômetro.',
'• Implantação e operação: business case de 08/12 (horas internas, questão 15).',
'• Perdas, eficácia e custo da mitigação: hipóteses do workshop, a medir no piloto.',
'• Horizonte de 3 anos e taxa de 12% ao ano: definidos no workshop.']
for i,t in enumerate(txt,1):
    c=ws.cell(i,1,t);c.font=H1 if i==1 else (BOLD if t in('Como usar','Lógica','Origem dos números') else BLK)
ws.column_dimensions['A'].width=120
# ---------- Premissas
P=wb.create_sheet('Premissas')
put(P,'A1','Premissas',H1)
rows=[('Custo de peças por km hoje (R$)',0.33,'"R$" 0.000',True,'Ficha do projeto'),
('Km rodados por ano',16600000,'#,##0',True,'Hipótese; confirmar pelo odômetro (premissa que mais pesa)'),
('Gasto anual com peças (R$)','=B3*B4',BRL,False,None),
('Implantação (R$)',"=Custos!D12",BRL,False,'Soma da aba Custos'),
('Operação por ano (R$)',"=Custos!D19",BRL,False,'Soma da aba Custos'),
('Meses de implantação',9,'0',False,'Business case de 08/12'),
('Mês de início do benefício (sem atraso)',10,'0',False,'Fim da implantação'),
('Atraso no início do benefício (meses)',0,'0',True,'Use para simular atrasos'),
('Mês de início efetivo','=B9+B10','0',False,None),
('Meses de rampa até o benefício cheio',9,'0',False,'Hipótese'),
('Taxa de desconto (ao ano)',0.12,PCT,True,'Definida no workshop'),
('Taxa de desconto mensal equivalente','=(1+B13)^(1/12)-1','0.000%',False,None),
('Multiplicador dos custos do projeto',1,MULT,False,'1 = custos do business case'),
('Mitigação no projeto (1 = sim, 0 = não)',1,'0',True,'Definido no workshop: sim'),
('Custo da mitigação por ano (R$)',18000,BRL,False,'Quatro ações; hipótese'),
('Horizonte (meses)',36,'0',False,'Definido no workshop')]
for i,(n,v,f,key,note) in enumerate(rows,3):
    put(P,f'A{i}',n)
    isf=isinstance(v,str) and v.startswith('=')
    put(P,f'B{i}',v,GRN if 'Custos!' in str(v) else (BLK if isf else BLUE),f,YEL if key else None,note)
put(P,'A21','Cenários',H1)
hdr(P,22,['Cenário','Redução no custo de peças','Multiplicador das perdas','Custo por km resultante (R$)','Benefício bruto por ano (R$)'])
for i,(n,r,m) in enumerate([('Conservador',0.03,1.5),('Base',0.0909,1),('Otimista',0.15,0.7)],23):
    put(P,f'A{i}',n,BOLD);put(P,f'B{i}',r,BLUE,PCT,YEL);put(P,f'C{i}',m,BLUE,MULT)
    put(P,f'D{i}',f'=$B$3*(1-B{i})','"R$" 0.000');put(P,f'E{i}',f'=$B$5*B{i}',BRL)
P['A27']='Base = meta da ficha (R$ 0,33 → R$ 0,30 por km). Conservador e otimista definidos no workshop.';P['A27'].font=Font(name=F,italic=True,color='55627F')
P.column_dimensions['A'].width=46
for c in 'BCDE':P.column_dimensions[c].width=20
# ---------- Perdas
L=wb.create_sheet('Perdas')
put(L,'A1','Valor em risco: perdas por armadilha (por ano, com o benefício cheio)',H1)
hdr(L,4,['Armadilha','Perda','Valor fixo por ano (R$)','% do benefício bruto','Começa quantos meses após o início','Segue a rampa (1) ou cheia (0)','Eficácia da mitigação','Como foi estimado'])
per=[('Fronteira irregular','Erros que passam pela revisão do chefe',81000,0,0,1,.5,'10,8 mil OS × 3% × R$ 250 (peça errada, retrabalho, carro que volta)'),
('Fronteira irregular','Quebra em rota ("pode seguir" errado ou defeito mal classificado)',20000,0,0,1,.5,'4 por ano × R$ 5 mil (guincho, carro reserva, atraso)'),
('Fronteira irregular','Falsos positivos da previsão',0,.10,0,1,.5,'Peça trocada cedo ou comprada sem uso: 10% do bruto'),
('(Des)aprendizagem','Paradas do sistema com a oficina no papel',24000,0,9,0,.6,'2 paradas por ano de ~1 semana; a partir do ano 2'),
('Relações sociais','Exceções entre motorista e oficina',32000,0,3,1,.5,'10% das OS × 30 min × R$ 60'),
('Relações sociais','Defeito que o motorista deixa de relatar',0,.04,3,1,.5,'4% do bruto'),
('Motivação','Saída de chefe ou auxiliar e queda de engajamento',30000,0,9,0,.5,'1 saída por ano; a partir do ano 2')]
for i,r in enumerate(per,5):
    for j,v in enumerate(r):
        c=L.cell(i,j+1,v);c.font=BLUE if j in(2,3,4,5,6) else BLK
        c.number_format={2:BRL,3:PCT,4:'0',5:'0',6:PCT}.get(j,'General')
        c.alignment=Alignment(wrap_text=True,vertical='top')
put(L,'A12','Total no benefício cheio, cenário base (R$ por ano)',BOLD)
put(L,'C12',"=SUM(C5:C11)+SUM(D5:D11)*Premissas!E24",BRL);L['C12'].font=BOLD
put(L,'D12',"=C12/Premissas!E24",PCT)
L['A14']='Líderes de amanhã (o auxiliar de OS como porta de entrada para o planejamento) fica fora do fluxo de caixa e entra nos riscos.'
L['A14'].font=Font(name=F,italic=True,color='55627F')
for c,w in zip('ABCDEFGH',[20,44,18,14,16,14,14,52]):L.column_dimensions[c].width=w
# ---------- Custos
C=wb.create_sheet('Custos')
put(C,'A1','Custos e TCO',H1)
hdr(C,3,['Item','Base de cálculo','Acima da linha d\'água (1) ou abaixo (0)','Valor (R$)'])
imp=[('App, painel e robô','500 h × R$ 90',1,45000),('Modelos de previsão (fase 2)','300 h × R$ 70',1,21000),('Computador da oficina','1 equipamento',1,5000),('Parecer LGPD','Parecer externo',0,10000),('Revisão do código','80 h × R$ 70',0,5600),('Treinamento','230 motoristas × 30 min, mais oficina',0,5000),('Contingência','15%',0,13740)]
put(C,'A4','Implantação (meses 1 a 9)',BOLD)
for i,(a,b,v,x) in enumerate(imp,5):
    put(C,f'A{i}',a);put(C,f'B{i}',b);put(C,f'C{i}',v,BLUE,'0');put(C,f'D{i}',x,BLUE,BRL)
put(C,'A12','Total implantação',BOLD);put(C,'D12','=SUM(D5:D11)',BOLD,BRL)
ops=[('Manutenção do app e do robô','4 h por semana × R$ 90',0,17280),('Revisão das OS pelo chefe','1 min × 10,8 mil OS × R$ 60/h',0,10800),('Comitê do piloto','6 pessoas, 1 h por mês',0,7200),('Hospedagem e domínio','Servidor na nuvem',1,3600),('IA de texto e de visão','Centavos por OS, com folga',1,2400)]
put(C,'A13','Operação (por ano, desde o mês 1)',BOLD)
for i,(a,b,v,x) in enumerate(ops,14):
    put(C,f'A{i}',a);put(C,f'B{i}',b);put(C,f'C{i}',v,BLUE,'0');put(C,f'D{i}',x,BLUE,BRL)
put(C,'A19','Total operação por ano',BOLD);put(C,'D19','=SUM(D14:D18)',BOLD,BRL)
put(C,'A21','TCO em 36 meses (cenário base)',H1)
hdr(C,22,['Parte','','','Valor (R$)'])
put(C,'A23','Acima da linha: desenvolvimento, equipamento, hospedagem e IA')
put(C,'D23','=(SUMIF(C5:C11,1,D5:D11)+SUMIF(C14:C18,1,D14:D18)*Premissas!B18/12)*Premissas!B15',BRL)
put(C,'A24','Abaixo da linha: LGPD, revisão, treinamento, contingência, manutenção, supervisão e comitê')
put(C,'D24','=(SUMIF(C5:C11,0,D5:D11)+SUMIF(C14:C18,0,D14:D18)*Premissas!B18/12)*Premissas!B15',BRL)
put(C,'A25','Abaixo da linha: mitigação');put(C,'D25',"=SUM('Fluxo Base'!K6:K41)",GRN,BRL)
put(C,'A26','TCO total',BOLD);put(C,'D26','=SUM(D23:D25)',BOLD,BRL)
put(C,'A27','Parte abaixo da linha d\'água');put(C,'D27','=(D24+D25)/D26',BLK,PCT)
for c,w in zip('ABCD',[62,38,16,16]):C.column_dimensions[c].width=w
# ---------- Fluxos
def fluxo(nome,crow):
    S=wb.create_sheet(nome)
    put(S,'A1',nome.replace('Fluxo','Fluxo mensal —'),H1)
    put(S,'A2','Redução');put(S,'B2',f'=Premissas!B{crow}',GRN,PCT)
    put(S,'C2','Mult. perdas');put(S,'D2',f'=Premissas!C{crow}',GRN,MULT)
    put(S,'E2','Bruto por ano');put(S,'F2',f'=Premissas!E{crow}',GRN,BRL)
    put(S,'G2','Início');put(S,'H2','=Premissas!B11',GRN,'0')
    hdr(S,5,['Mês','Rampa','Benefício bruto','Perda fixa','Perda % do bruto','Perdas (sem mitigação)','Perda fixa c/ mitigação','Perda % c/ mitigação','Perdas (com mitigação)','Custo do projeto','Custo da mitigação','Fluxo: só o ganho','Fluxo: com as perdas','Fluxo: com mitigação','Acumulado: só o ganho','Acumulado: com as perdas','Acumulado: com mitigação','Fator de desconto','Perda extra (R$ 1/ano)'])
    for r in range(6,42):
        m=r-5
        act=f'(A{r}>=$H$2+Perdas!$E$5:$E$11)*(Perdas!$F$5:$F$11*B{r}+(1-Perdas!$F$5:$F$11))'
        f={'A':m,'B':f'=IF(A{r}<$H$2,0,MIN(1,(A{r}-$H$2+1)/Premissas!$B$12))','C':f'=$F$2/12*B{r}',
        'D':f'=SUMPRODUCT({act}*Perdas!$C$5:$C$11)/12*$D$2',
        'E':f'=SUMPRODUCT({act}*Perdas!$D$5:$D$11)*$F$2/12*$D$2',
        'F':f'=D{r}+E{r}',
        'G':f'=SUMPRODUCT({act}*Perdas!$C$5:$C$11*(1-Perdas!$G$5:$G$11))/12*$D$2',
        'H':f'=SUMPRODUCT({act}*Perdas!$D$5:$D$11*(1-Perdas!$G$5:$G$11))*$F$2/12*$D$2',
        'I':f'=G{r}+H{r}',
        'J':f'=(IF(A{r}<=Premissas!$B$8,Premissas!$B$6/Premissas!$B$8,0)+Premissas!$B$7/12)*Premissas!$B$15',
        'K':f'=IF(AND(Premissas!$B$16=1,A{r}>=$H$2),Premissas!$B$17/12,0)',
        'L':f'=C{r}-J{r}','M':f'=C{r}-F{r}-J{r}','N':f'=C{r}-I{r}-J{r}-K{r}',
        'O':f'=L{r}' if r==6 else f'=O{r-1}+L{r}','P':f'=M{r}' if r==6 else f'=P{r-1}+M{r}','Q':f'=N{r}' if r==6 else f'=Q{r-1}+N{r}',
        'R':f'=1/(1+Premissas!$B$14)^A{r}','S':f'=IF(A{r}>=$H$2,1/12,0)'}
        for col,v in f.items():
            c=S[f'{col}{r}'];c.value=v;c.font=BLK;c.border=thin
            c.number_format='0' if col=='A' else ('0%' if col=='B' else ('0.0000' if col in 'RS' else BRL))
    for col in 'ABCDEFGHIJKLMNOPQRS':S.column_dimensions[col].width=8 if col=='A' else 15
    S.freeze_panes='B6'
    return S
for n,cr in [('Fluxo Conservador',23),('Fluxo Base',24),('Fluxo Otimista',25)]:fluxo(n,cr)
# ---------- Resultados
R=wb.create_sheet('Resultados',1)
put(R,'A1','Resultados em 36 meses',H1)
R['A2']='Versão do ROI a defender: ajustado com mitigação, cenário base.';R['A2'].font=Font(name=F,italic=True,color='55627F')
hdr(R,4,['Cenário e versão','Benefício bruto','Perdas','Benefício ajustado','TCO','ROI','Payback (mês)','VPL','TIR (ao ano)'])
row=5
VER=[('Só o ganho','L','O',None,'J'),('Com as perdas','M','P','F','J'),('Com mitigação','N','Q','I','JK')]
for sc in ['Conservador','Base','Otimista']:
    s=f"'Fluxo {sc}'!"
    put(R,f'A{row}',sc,BOLD);R[f'A{row}'].fill=GREY
    for c in 'BCDEFGHI':R[f'{c}{row}'].fill=GREY
    row+=1
    for nm,fc,ac,pc,cc in VER:
        rng=lambda col:f'{s}{col}6:{col}41'
        put(R,f'A{row}','   '+nm)
        put(R,f'B{row}',f'=SUM({rng("C")})',GRN,BRL)
        put(R,f'C{row}',f'=SUM({rng(pc)})' if pc else 0,GRN if pc else BLK,BRL)
        put(R,f'D{row}',f'=B{row}-C{row}',BLK,BRL)
        put(R,f'E{row}','+'.join(f'SUM({rng(x)})' for x in cc).join(['=','']),GRN,BRL)
        put(R,f'F{row}',f'=IF(E{row}=0,0,(D{row}-E{row})/E{row})',BLK,'0%;(0%);-')
        put(R,f'G{row}',f'=IF({s}{ac}41<0,"Não se paga",SUMPRODUCT(MAX(({rng(ac)}<0)*{rng("A")}))+1)',GRN,'0')
        put(R,f'H{row}',f'=SUMPRODUCT({rng(fc)},{rng("R")})',GRN,BRL)
        put(R,f'I{row}',f'=IFERROR((1+IRR({rng(fc)},0.05))^12-1,"—")',GRN,'0%')
        if sc=='Base' and nm=='Com mitigação':
            for c in 'ABCDEFGHI':R[f'{c}{row}'].font=Font(name=F,bold=True,color='008000' if c!='A' else '000000')
        row+=1
row+=1
put(R,f'A{row}','Limites de viabilidade',H1);row+=1
hdr(R,row,['Indicador','Conservador','Base','Otimista']);row+=1
lims=[('Perda máxima tolerável por ano (R$)',lambda s:f"=SUMPRODUCT({s}L6:L41,{s}R6:R41)/SUMPRODUCT({s}S6:S41,{s}R6:R41)",BRL),
('Perda máxima tolerável (% do bruto)',None,PCT),
('Quanto as perdas podem crescer até o VPL com mitigação zerar (×)',lambda s:f"=IFERROR((SUMPRODUCT({s}C6:C41,{s}R6:R41)-SUMPRODUCT({s}J6:J41+{s}K6:K41,{s}R6:R41))/SUMPRODUCT({s}I6:I41,{s}R6:R41),0)",MULT),
('Redução mínima no custo de peças, sem mitigação',lambda s:f"=(SUMPRODUCT({s}D6:D41,{s}R6:R41)+SUMPRODUCT({s}J6:J41,{s}R6:R41))/((SUMPRODUCT({s}C6:C41,{s}R6:R41)-SUMPRODUCT({s}E6:E41,{s}R6:R41))/{s}F2)/Premissas!$B$5",PCT),
('Redução mínima no custo de peças, com mitigação',lambda s:f"=(SUMPRODUCT({s}G6:G41,{s}R6:R41)+SUMPRODUCT({s}J6:J41+{s}K6:K41,{s}R6:R41))/((SUMPRODUCT({s}C6:C41,{s}R6:R41)-SUMPRODUCT({s}H6:H41,{s}R6:R41))/{s}F2)/Premissas!$B$5",PCT)]
first=row
for nm,fn,fmt in lims:
    put(R,f'A{row}',nm)
    for j,sc in enumerate(['Conservador','Base','Otimista']):
        col='BCD'[j];s=f"'Fluxo {sc}'!"
        v=fn(s) if fn else f"={col}{first}/{s}F2"
        put(R,f'{col}{row}',v,GRN,fmt)
    row+=1
R[f'A{row}']='A redução mínima vale para o multiplicador de perdas de cada cenário. Meta da ficha: 9,1%.';R[f'A{row}'].font=Font(name=F,italic=True,color='55627F')
R.column_dimensions['A'].width=58
for c in 'BCDEFGHI':R.column_dimensions[c].width=16
ch=LineChart();ch.title='Saldo acumulado — cenário base (R$)';ch.height=9;ch.width=22
data=Reference(wb['Fluxo Base'],min_col=15,max_col=17,min_row=5,max_row=41)
ch.add_data(data,titles_from_data=True);ch.set_categories(Reference(wb['Fluxo Base'],min_col=1,min_row=6,max_row=41))
ch.x_axis.title='Mês';ch.roundedCorners=False;ch.legend.overlay=False;ch.title.overlay=False;ch.x_axis.title.overlay=False
ch.x_axis.delete=False;ch.y_axis.delete=False;ch.y_axis.number_format='#,##0'
for sser,col in zip(ch.series,['9AA3B8','2F6BFF','E0115F']):sser.graphicalProperties.line.solidFill=col;sser.graphicalProperties.line.width=28000;sser.smooth=False
R.add_chart(ch,f'A{row+2}')
for ws in wb.worksheets:
    ws.sheet_view.showGridLines=False
wb.save(sys.argv[1])
