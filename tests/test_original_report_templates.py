import io
import zipfile

import pytest
from docx import Document
from lxml import etree

from app.documents import report_suite as docs
from tools.build_original_report_templates import SOURCES, HEADINGS, SAFE_HEADERS, build_template
from test_live_analysis import live


def geometry(doc):
    return ([s._sectPr.xml for s in doc.sections],
            [t._tbl.tblGrid.xml for t in doc.tables])


@pytest.mark.parametrize('key', SOURCES)
def test_original_geometry_and_all_historical_text_removed(key, tmp_path):
    if not SOURCES[key].is_file():
        pytest.skip("Original business documents are local-only fixtures")
    path = tmp_path/f'{key}.docx'
    build_template(key, SOURCES[key], path)
    source, template = Document(SOURCES[key]), Document(path)
    assert geometry(source) == geometry(template)
    assert len(template.tables) == {'R02':14, 'R03':87, 'R04':55}[key]
    allowed = {'{{title}}','{{project}}','{{notice}}','暂无记录', *HEADINGS[key], *SAFE_HEADERS,
               *(f'{{{{section{i}}}}}' for i in range(len(HEADINGS[key])))}
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if name.startswith('word/') and name.endswith('.xml'):
                root = etree.fromstring(archive.read(name))
                text = root.xpath('//*[local-name()="t"]/text()')
                assert set(text) <= allowed
        assert not any('/media/' in n or '/embeddings/' in n for n in archive.namelist())


@pytest.mark.parametrize('key', SOURCES)
def test_current_data_in_full_width_editable_paragraphs_without_truncation(key):
    long = '真实数据长段落' * 300
    snapshot = {'project':{'name':'当前项目核验','artist_name':'当前艺人'},
                'finance':{'status':'pending_input'}, 'analysis':{'model_analysis':long},
                'tasks':[], 'facts':[], 'risks':[], 'evidences':[], 'gates':[]}
    result = Document(io.BytesIO(docs.build_report(key, snapshot)))
    text = '\n'.join(p.text for p in result.paragraphs)
    assert long in text and '当前项目核验' in text
    assert '{{section' not in text and '{{title}}' not in text
    assert geometry(result) == geometry(Document(docs.TEMPLATES/f'{key}.docx'))


def test_template_change_creates_new_archive_without_modifying_old(live, monkeypatch):
    from test_report_suites import analyze
    from app.models import Evidence
    monkeypatch.setenv('OSS_PROVIDER','local-placeholder')
    client, sessions, headers, (pid, *_) = live
    first = analyze(client, headers, pid)
    with sessions() as db:
        old_meta = db.get(Evidence, first['id']).meta
    monkeypatch.setattr(docs, 'RULE_VERSION', docs.RULE_VERSION + '-updated')
    second = analyze(client, headers, pid)
    assert second['id'] != first['id']
    assert analyze(client, headers, pid)['id'] == second['id']
    with sessions() as db:
        assert db.get(Evidence, first['id']).meta == old_meta
