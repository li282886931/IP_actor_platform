from pathlib import Path
import re, json, zipfile
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader

OUT=Path('/Users/bytedance/IP_actor_platform/deliverables/锐音场全面核对原型')
HERE=Path(__file__).parent
base=Path('/tmp/rypen.0QeZjC/package-coverage.py').read_text()
base=base.replace('Web70屏，小程序67屏','Web92屏，小程序95屏').replace("('Web后台',70,1360,820),('小程序',67,390,844)","('Web后台',92,1360,820),('小程序',95,390,844)")
base=base.replace('每端新增18个主题，补足源文档与会议遗漏。数字、任务、回执均为样例。','保留既有全面核对内容，本次补入七项项目输入、已具备条件勾选、演唱会落地条件、17项接入与确认待办详情。数字、任务、回执均为设计状态。')
base=base.replace("zipname=root.parent/'锐音场全面核对原型-完整交付.zip'","index += ['\\n## 本次重点审阅\\n', 'B02及小程序B02a–B02d：城市、场馆、票档、阵容、预算、档期、版权状态；预算上限与已落实资金分别录入。\\n', 'B27–B28：演唱会落地条件、报批安全与版权；勾选已具备、待确认、不适用，手填实际值并上传依据。\\n', 'B29：本场缺项与平台接入分别建档；AD07–AD08为17项总览，AD10–AD26逐项详情，保留原文于节点context。\\n', '待办不自动分派；原型画面与线上实现分开，具体审批期限以属地要求为准。\\n']; (root/'页面索引.md').write_text('\\n'.join(index));zipname=root.parent/'锐音场全面核对原型-完整交付.zip'")
# 先生成所有预览和PDF，压缩包在交付说明写入后重建。
exec(compile(base,'package-coverage.py','exec'))
