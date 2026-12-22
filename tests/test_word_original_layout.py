"""Layout reconstruction must retain editable text, rather than page screenshots."""
import io
import zipfile
from pathlib import Path

import pymupdf as fitz
from docx import Document
from lxml import etree

from app.documents.report_suite import replace_marker
from tools.rebuild_word_original_layout import decoration_pdf, rebuild, text_shape, split_script_spans
from tools.verify_word_original_layout import page_metrics


def test_marker_split_across_runs_preserves_style_and_paragraph_properties():
    doc = Document()
    p = doc.add_paragraph()
    p.paragraph_format.keep_with_next = True
    first = p.add_run('标题 {{pro'); first.bold = True
    second = p.add_run('ject}} 尾文'); second.italic = True
    replace_marker(p, '{{project}}', '当前项目')
    assert p.text == '标题 当前项目 尾文'
    assert first.bold and second.italic and p.paragraph_format.keep_with_next
    assert len(p.runs) == 2


def test_replacement_value_may_itself_contain_marker():
    p = Document().add_paragraph('{{project}} 与 {{project}}')
    replace_marker(p, '{{project}}', '名称含{{project}}')
    assert p.text == '名称含{{project}} 与 名称含{{project}}'


def test_rebuild_preserves_page_size_text_and_separate_decoration(tmp_path):
    source = fitz.open()
    for text in ['first source page', 'second source page']:
        page = source.new_page(width=600, height=420)
        page.insert_text((40,60),text, fontsize=12)
        page.draw_rect((30,30,300,80),color=(.1,.2,.3))
    path = tmp_path/'source.pdf';source.save(path)
    decoration = decoration_pdf(source)
    assert all(not page.get_text().strip() for page in decoration)
    assert all(page.get_drawings() for page in decoration)
    output = tmp_path/'editable.docx'
    assert rebuild(path,output) == 2
    doc = Document(output)
    assert abs(doc.sections[0].page_width.pt-600)<.1
    assert abs(doc.sections[0].page_height.pt-420)<.1
    archive = zipfile.ZipFile(output)
    xml = etree.fromstring(archive.read('word/document.xml'))
    ns = {'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
          'wp':'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'}
    assert xml.xpath('count(//w:txbxContent)',namespaces=ns)==2
    assert xml.xpath('count(//wp:anchor)',namespaces=ns)==2
    assert xml.xpath('count(//w:pageBreakBefore)',namespaces=ns)==1
    assert 'first source page' in ''.join(xml.xpath('//w:t/text()',namespaces=ns))


def test_source_tracking_is_retained_as_editable_character_runs():
    p=Document().add_paragraph()
    span={'size':10,'origin':(40,60),'bbox':(40,50,65,63),'font':'FZYAYH-GB18030L2-Regular',
          'flags':0,'color':0,'text':'ab','chars':[{'c':'a','origin':(40,60)}, {'c':'b','origin':(55,60)}]}
    metrics=({ord('a'):'a',ord('b'):'b'},{'a':(500,0),'b':(500,0)},1000)
    text_shape(p,span,1,metrics)
    ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
    xml=etree.fromstring(etree.tostring(p._p))
    assert xml.xpath('//w:txbxContent//w:t/text()',namespaces=ns)==['a','b']
    assert xml.xpath('//w:txbxContent//w:rPr/w:spacing/@w:val',namespaces=ns)==['200']
    assert xml.xpath('//w:txbxContent//w:pPr/w:autoSpaceDN/@w:val',namespaces=ns)==['0']


def test_comparison_detects_missing_text_and_displacement():
    original=fitz.open();a=original.new_page();a.insert_text((40,60),'ABCDE')
    rendered=fitz.open();b=rendered.new_page();b.insert_text((43,64),'ABC')
    metrics=page_metrics(a,b)
    assert metrics['text_coverage']==.6 and metrics['missing_characters']=={'D':1,'E':1}
    assert metrics['position_distance_median_pt']==5


def test_script_boundaries_reset_positions_without_losing_text_or_style():
    span={'font':'PingFangSC-Semibold','synthetic_bold':True,'chars':[
        {'c':c,'origin':(40+10*i,60),'bbox':(40+10*i,50,50+10*i,63)} for i,c in enumerate('甲12乙')]}
    parts=list(split_script_spans(span))
    assert [p['text'] for p in parts]==['甲','12','乙']
    assert [p['origin'][0] for p in parts]==[40,50,70]
    assert parts[1]['bbox']==(50,50,70,63)
    assert all(p['synthetic_bold'] and p['font']==span['font'] for p in parts)
