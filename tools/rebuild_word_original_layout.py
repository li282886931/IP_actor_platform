"""Reconstruct source pages with editable text and a text-free decoration layer.

Development tool only. Historical source contents must never become runtime defaults.
"""
import argparse
import io
import re
import itertools
from pathlib import Path

import pymupdf as fitz
from docx import Document
from docx.oxml import parse_xml
from docx.oxml.ns import qn
from docx.shared import Pt
from lxml import etree
from fontTools.ttLib import TTFont

V = 'urn:schemas-microsoft-com:vml'
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'


def decoration_pdf(source):
    """Remove non-watermark text operators, preserving all original vector geometry."""
    result = fitz.open(stream=source.tobytes(), filetype='pdf')
    for page in result:
        watermark = {row[4] for row in page.get_fonts() if row[3] == 'STSong'}
        for xref in page.get_contents():
            content = result.xref_stream(xref)
            def strip(match):
                block = match.group()
                fonts = re.findall(rb'/([^\s/]+)\s+[\d.]+\s+Tf', block)
                return block if any(f.decode() in watermark for f in fonts) else b''
            result.update_stream(xref, re.sub(rb'\bBT\b.*?\bET\b', strip, content, flags=re.S))
    return result


def floating_picture(paragraph, image, width, height):
    inline = paragraph.add_run().add_picture(io.BytesIO(image), width=Pt(width), height=Pt(height))._inline
    anchor = parse_xml('''<wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV></wp:anchor>''')
    for child in list(inline):
        anchor.append(child)
    anchor.insert(5, parse_xml('<wp:wrapNone xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"/>'))
    inline.getparent().replace(inline, anchor)


def text_shape(paragraph, span, index, font_metrics=None):
    size = span['size']
    x, baseline = span['origin']
    # Writer imports VML textboxes with a 3.6 pt internal inset, even with
    # inset=0. Compensate for that inset and keep each source line unwrapped.
    x -= 4.35
    y = baseline - size * 0.86 - 3.6
    if 'FZYAYH' in span['font']:
        y += max(0, size - 10) * .06
    width = max(span['bbox'][2] - span['origin'][0] + 24, size + 24)
    shape = etree.Element(f'{{{V}}}shape', nsmap={'v': V, 'w': W})
    shape.set('id', f'text_{index}')
    shape.set('type', '#_x0000_t202')
    shape.set('filled', 'f'); shape.set('stroked', 'f')
    shape.set('style', f'position:absolute;margin-left:{x:.3f}pt;margin-top:{y:.3f}pt;width:{width:.3f}pt;height:{size*2.5:.3f}pt;z-index:1;mso-position-horizontal-relative:page;mso-position-vertical-relative:page;mso-wrap-style:none')
    box = etree.SubElement(shape, f'{{{V}}}textbox', inset='3.6pt,3.6pt,3.6pt,3.6pt')
    box.set('style', 'mso-fit-shape-to-text:f')
    content = etree.SubElement(box, qn('w:txbxContent'))
    p = etree.SubElement(content, qn('w:p'))
    props = etree.SubElement(p, qn('w:pPr'))
    for tag in ['autoSpaceDE','autoSpaceDN','overflowPunct']:
        node=etree.SubElement(props,qn('w:'+tag));node.set(qn('w:val'),'0')
    spacing = etree.SubElement(props, qn('w:spacing'))
    for key, value in {'before':'0','after':'0','line':str(round(size*20)), 'lineRule':'exact'}.items():spacing.set(qn('w:'+key), value)
    run = etree.SubElement(p, qn('w:r')); rpr = etree.SubElement(run, qn('w:rPr'))
    fonts = etree.SubElement(rpr, qn('w:rFonts'))
    font = ('PingFang SC' if 'PingFang' in span['font'] else
            'Menlo' if 'Menlo' in span['font'] else
            'Apple Color Emoji' if 'Emoji' in span['font'] else 'FZYaYiHei GB18030L2')
    for attr in ['ascii','hAnsi','eastAsia','cs']:fonts.set(qn('w:'+attr), font)
    for tag, value in [('sz',str(round(size*2))),('szCs',str(round(size*2))),('color',f"{span['color']:06X}")]:
        node=etree.SubElement(rpr,qn('w:'+tag));node.set(qn('w:val'),value)
    if 'Semibold' in span['font'] or span['flags'] & 16 or span.get('synthetic_bold'):etree.SubElement(rpr,qn('w:b'))
    # PDF headings often use explicit tracking. Keep per-character advances
    # instead of letting Word collapse them into default font spacing.
    chars = span.get('chars') or []
    if font_metrics and chars:
        cmap, widths, units = font_metrics
        p.remove(run)
        for j,char in enumerate(chars):
            run=etree.SubElement(p,qn('w:r'))
            props=etree.fromstring(etree.tostring(rpr));run.append(props)
            if j+1<len(chars):
                desired=chars[j+1]['origin'][0]-char['origin'][0]
                actual=widths.get(cmap.get(ord(char['c'])),(units,0))[0]/units*(round(size*2)/2)
                tracking=etree.SubElement(props,qn('w:spacing'));tracking.set(qn('w:val'),str(round((desired-actual)*20)))
            t=etree.SubElement(run,qn('w:t'));t.set('{http://www.w3.org/XML/1998/namespace}space','preserve');t.text=char['c']
    else:
        t=etree.SubElement(run,qn('w:t'));t.set('{http://www.w3.org/XML/1998/namespace}space','preserve');t.text=span['text']
    pict=etree.SubElement(paragraph.add_run()._r,qn('w:pict'));pict.append(shape)


def split_script_spans(span):
    def script(char):
        c=char['c']
        return 'han' if '\u3400'<=c<='\u9fff' else 'latin' if c.isascii() and c.isalnum() else c
    for _,group in itertools.groupby(span['chars'],script):
        chars=list(group);part=dict(span);part['chars']=chars;part['text']=''.join(c['c'] for c in chars)
        part['origin']=chars[0]['origin']
        part['bbox']=(min(c['bbox'][0] for c in chars),min(c['bbox'][1] for c in chars),
                      max(c['bbox'][2] for c in chars),max(c['bbox'][3] for c in chars))
        yield part


def rebuild(source_path, target, max_pages=None):
    source=fitz.open(source_path); decoration=decoration_pdf(source); doc=Document()
    section=doc.sections[0];section.page_width=Pt(source[0].rect.width);section.page_height=Pt(source[0].rect.height)
    for field in ['top_margin','bottom_margin','left_margin','right_margin','header_distance','footer_distance']:setattr(section,field,Pt(0))
    count=0
    metrics={}
    for page in source:
        for row in page.get_fonts():
            if row[3].split('+')[-1] in metrics:continue
            _,_,_,data=source.extract_font(row[0])
            if data:
                font=TTFont(io.BytesIO(data))
                metrics[row[3].split('+')[-1]]=(font.getBestCmap() or {},dict(font['hmtx'].metrics),font['head'].unitsPerEm)
    for i,page in enumerate(source):
        if max_pages and i>=max_pages:break
        p=doc.add_paragraph();p.paragraph_format.space_after=Pt(0);p.paragraph_format.space_before=Pt(0);p.paragraph_format.line_spacing=Pt(1)
        if i:p.paragraph_format.page_break_before=True
        floating_picture(p,decoration[i].get_pixmap(matrix=fitz.Matrix(2,2),alpha=False).tobytes('png'),page.rect.width,page.rect.height)
        stroked={(round(c[2][0],1),round(c[2][1],1)) for trace in page.get_texttrace() if trace['type']==1 for c in trace['chars']}
        for block in page.get_text('rawdict')['blocks']:
            for line in block.get('lines',[]):
                if abs(line['dir'][1])>.01:continue
                for span in line['spans']:
                    span['text']=''.join(c['c'] for c in span['chars'])
                    if span['font']=='STSong' or not span['text']:continue
                    span['synthetic_bold']=(round(span['origin'][0],1),round(span['origin'][1],1)) in stroked
                    # Reset positions at script boundaries so Word cannot
                    # accumulate spacing between Chinese text and numbers.
                    parts=split_script_spans(span) if metrics.get(span['font']) else [span]
                    for part in parts:
                        count+=1;text_shape(p,part,count,metrics.get(span['font']))
    doc.core_properties.comments='原稿版式复刻审阅件；历史内容仅供原稿对照，不作为系统数据。正文为可编辑文本框，底纹为无正文装饰图层。'
    target=Path(target);target.parent.mkdir(parents=True,exist_ok=True);doc.save(target)
    return count


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('source');parser.add_argument('target');parser.add_argument('--max-pages',type=int)
    args=parser.parse_args();print(rebuild(args.source,args.target,args.max_pages))
