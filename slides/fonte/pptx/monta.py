import json, re, sys
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.oxml.ns import qn
from lxml import etree

E = 6350  # EMU por px (1920 px = 13,333 pol)
def px(v): return Emu(int(round(v*E)))
def cor(s):
    n = [int(float(x)) for x in re.findall(r'[\d.]+', s)[:3]]
    return RGBColor(*n)

# Uso: python3 monta.py <layout.json> <saida.pptx>
d = json.load(open(sys.argv[1]))
p = Presentation(); p.slide_width = px(1920); p.slide_height = px(1080)
p.core_properties.title = d['title']; p.core_properties.author = ''; p.core_properties.last_modified_by = ''

def sem_sombra(sh):
    st = sh._element.find(qn('p:style'))
    if st is not None: sh._element.remove(st)

for s in d['slides']:
    sl = p.slides.add_slide(p.slide_layouts[6])
    sl.background.fill.solid(); sl.background.fill.fore_color.rgb = cor(s['fundo'])
    for f in s['formas']:
        if f['w'] < 0.5 or f['h'] < 0.5: continue
        tipo = MSO_SHAPE.ROUNDED_RECTANGLE if f['raio'] > 0 else MSO_SHAPE.RECTANGLE
        sh = sl.shapes.add_shape(tipo, px(f['x']), px(f['y']), px(f['w']), px(f['h']))
        if f['raio'] > 0: sh.adjustments[0] = min(0.5, f['raio']/min(f['w'], f['h']))
        if f['fundo']: sh.fill.solid(); sh.fill.fore_color.rgb = cor(f['fundo'])
        else: sh.fill.background()
        if f['borda']:
            sh.line.color.rgb = cor(f['borda']['cor']); sh.line.width = px(f['borda']['w'])
        else: sh.line.fill.background()
        sem_sombra(sh)
    for l in s['linhas']:
        pts = l['pts']
        for i in range(len(pts)-1):
            (x1,y1),(x2,y2) = pts[i], pts[i+1]
            c = sl.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, px(x1), px(y1), px(x2), px(y2))
            c.line.color.rgb = cor(l['cor']) if l['cor'].startswith('rgb') else RGBColor.from_string(l['cor'].lstrip('#').upper())
            c.line.width = px(l['w'])
            if l['cabeca'] and i == len(pts)-2:
                ln = c.line._get_or_add_ln()
                ln.append(etree.SubElement(ln, qn('a:tailEnd'), {'type':'triangle','w':'med','len':'med'}))
    for a in s['setas']:
        sh = sl.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, px(a['x']), px(a['y']), px(a['w']), px(a['h']))
        sh.adjustments[0] = 0.4; sh.adjustments[1] = 0.75
        sh.fill.solid(); sh.fill.fore_color.rgb = cor(a['cor']); sh.line.fill.background(); sem_sombra(sh)
    for im in s.get('imagens', []):
        sl.shapes.add_picture(im['src'], px(im['x']), px(im['y']), px(im['w']), px(im['h']))
    for t in s['textos']:
        runs = t['runs']
        # junta espaços: tira espaço do início/fim do bloco
        folga = t['w']*0.04
        x, w = t['x'], t['w']+folga
        al = {'center':PP_ALIGN.CENTER,'right':PP_ALIGN.RIGHT,'end':PP_ALIGN.RIGHT}.get(t['alinh'], PP_ALIGN.LEFT)
        if al == PP_ALIGN.CENTER: x -= folga/2
        tb = sl.shapes.add_textbox(px(x), px(t['y']), px(w), px(t['h']))
        tf = tb.text_frame; tf.word_wrap = True; tf.auto_size = MSO_AUTO_SIZE.NONE
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE if t.get('meio') else MSO_ANCHOR.TOP
        par = tf.paragraphs[0]; par.alignment = al
        if t['lh']: par.line_spacing = Pt(t['lh']*0.5)
        # limpa espaços nas pontas
        textos = [r for r in runs]
        if textos and not textos[0].get('br'): textos[0] = {**textos[0], 't': textos[0]['t'].lstrip()}
        if textos and not textos[-1].get('br'): textos[-1] = {**textos[-1], 't': textos[-1]['t'].rstrip()}
        for r in textos:
            if r.get('br'):
                par.add_line_break(); continue
            if not r['t']: continue
            rn = par.add_run(); rn.text = r['t']
            fo = rn.font; fo.name = r['font']; fo.size = Pt(r['px']*0.5); fo.bold = r['bold']; fo.color.rgb = cor(r['cor'])
            if t['esp']: rn._r.get_or_add_rPr().set('spc', str(int(round(t['esp']*0.5*100))))
    sl.notes_slide.notes_text_frame.text = s['notas']

p.save(sys.argv[2])
