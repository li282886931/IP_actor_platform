"""Local, read-only MCP stdio tool server for the Harness attachment worker."""
import base64
import csv
import io
import json
import sys
from pathlib import Path
from zipfile import ZipFile

LIMIT = 6 * 1024 * 1024
EXTENSIONS = {'.pdf', '.docx', '.xlsx', '.csv', '.txt', '.md'}
TOOL = 'extract_attachment'
VERSION = '2025-06-18'


class AttachmentProblem(ValueError):
    """Safe, user-facing reason; never include document contents."""


def document_text(data):
    if data.startswith((b'\xff\xfe', b'\xfe\xff')):
        codecs = ('utf-16',)
    else:
        codecs = ('utf-8-sig', 'gb18030')
    for codec in codecs:
        try:
            text = data.decode(codec)
        except UnicodeError:
            continue
        if not any(ord(c) < 32 and c not in '\r\n\t\f' for c in text):
            return text
    raise AttachmentProblem('无法识别文本编码，请另存为 UTF-8 后重试。')


def extract(name, data):
    suffix = Path(name).suffix.lower()
    if suffix not in EXTENSIONS or not data or len(data) > LIMIT:
        raise ValueError('Unsupported attachment')
    buffer = io.BytesIO(data)
    truncated = False
    if suffix in {'.docx', '.xlsx'}:
        with ZipFile(buffer) as package:
            entries = package.infolist()
            if len(entries) > 500 or sum(entry.file_size for entry in entries) > 24 * 1024 * 1024:
                raise AttachmentProblem('文档展开后过大，请拆分文件后重试。')
        buffer.seek(0)
    if suffix == '.pdf':
        import pymupdf
        with pymupdf.open(stream=data, filetype='pdf') as pdf:
            if pdf.is_encrypted or not pdf.is_pdf:
                raise AttachmentProblem('PDF 已加密或格式无效，请选择可读取的 PDF。')
            truncated = len(pdf) > 40
            text = '\n'.join(pdf[i].get_text() for i in range(min(40, len(pdf))))
            if not text.strip():
                raise AttachmentProblem('PDF 前 40 页内没有可提取的文字。扫描件请先进行文字识别（OCR），再上传。')
    elif suffix == '.docx':
        from docx import Document
        document = Document(buffer)
        text = '\n'.join([p.text for p in document.paragraphs] + [
            ' | '.join(cell.text for cell in row.cells) for table in document.tables for row in table.rows
        ])
    elif suffix == '.xlsx':
        from openpyxl import load_workbook
        workbook = load_workbook(buffer, read_only=True, data_only=True, keep_links=False)
        try:
            truncated = len(workbook.worksheets) > 10
            lines = []
            for sheet in workbook.worksheets[:10]:
                lines.append(sheet.title)
                truncated |= (sheet.max_row or 0) > 200 or (sheet.max_column or 0) > 30
                for row in sheet.iter_rows(max_row=200, max_col=30, values_only=True):
                    cells = [str(x) if x is not None else '' for x in row]
                    while cells and not cells[-1]:
                        cells.pop()
                    if cells:
                        lines.append(' | '.join(cells))
            text = '\n'.join(lines)
        finally:
            workbook.close()
    else:
        text = document_text(data)
        if suffix == '.csv':
            text = '\n'.join(' | '.join(row) for row in csv.reader(io.StringIO(text)))
    if not text.strip() or '\x00' in text:
        raise AttachmentProblem('附件没有可提取的文字，请检查文件内容。')
    return {'text': text[:12000], 'truncated': bool(truncated or len(text) > 12000)}


def serve():
    initialized = False
    for line in sys.stdin.buffer:
        request = json.loads(line)
        method = request.get('method')
        if 'id' not in request:
            initialized |= method == 'notifications/initialized'
            continue
        reply = {'jsonrpc': '2.0', 'id': request['id']}
        try:
            if method == 'initialize':
                result = {'protocolVersion': VERSION, 'capabilities': {'tools': {}},
                          'serverInfo': {'name': 'ruiyin-file', 'version': '1.0'}}
            elif initialized and method == 'tools/list':
                result = {'tools': [{'name': TOOL, 'description': 'Extract text from an uploaded document',
                    'annotations': {'readOnlyHint': True}, 'inputSchema': {'type': 'object',
                    'properties': {'name': {'type': 'string'}, 'data': {'type': 'string'}},
                    'required': ['name', 'data']}}]}
            elif initialized and method == 'tools/call' and request['params']['name'] == TOOL:
                args = request['params']['arguments']
                result = {'content': [{'type': 'text', 'text': json.dumps(
                    extract(args['name'], base64.b64decode(args['data'], validate=True)), ensure_ascii=False)}]}
            else:
                raise ValueError('Unknown method')
            reply['result'] = result
        except AttachmentProblem as exc:
            reply['error'] = {'code': -32602, 'message': str(exc)}
        except Exception:
            reply['error'] = {'code': -32602, 'message': 'Attachment extraction failed'}
        print(json.dumps(reply, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    serve()
