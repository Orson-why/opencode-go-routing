#!/usr/bin/env python3
"""probe-models.py — 探测 opencode Go 官方模型列表，拿真实模型 ID。
用法: python probe-models.py
key 来源: 环境变量 OPENCODE_GO_API_KEY 或 ~/.dsh/.credentials.yaml
"""
import json
import os
import re
import sys
import urllib.request

key = os.environ.get('OPENCODE_GO_API_KEY', '').strip()
if not key:
    try:
        text = open(os.path.expanduser('~/.dsh/.credentials.yaml'), encoding='utf-8').read()
        m = re.search(r'^\s*OPENCODE_GO_API_KEY\s*:\s*(.+?)\s*$', text, re.M)
        if m:
            key = m.group(1).strip()
    except Exception as e:
        print('cred read fail:', e)
if not key:
    print('NO_KEY')
    sys.exit(1)

urls = [
    'https://opencode.ai/zen/go/v1/models',
    'https://opencode.ai/zen/go/models',
    'https://opencode.ai/api/v1/models',
]
for url in urls:
    try:
        req = urllib.request.Request(
            url,
            headers={'Authorization': 'Bearer ' + key, 'Accept': 'application/json'},
        )
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read().decode('utf-8', 'replace')
        data = json.loads(raw)
        print('== OK', url, '==')
        models = data.get('data', data) if isinstance(data, dict) else data
        if isinstance(models, list):
            for mm in models:
                mid = mm.get('id') if isinstance(mm, dict) else mm
                name = mm.get('name', '') if isinstance(mm, dict) else ''
                print(f'{mid} | {name}')
        else:
            print(json.dumps(data, ensure_ascii=False, indent=2)[:2000])
        sys.exit(0)
    except Exception as e:
        print('FAIL', url, ':', e)
print('ALL_FAILED')
sys.exit(1)
