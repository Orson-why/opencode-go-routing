#!/usr/bin/env python3
"""patch-opencode-models.py — 把 opencode 官方 /models 里 pi-ai 目录缺失的模型补进 opencode-go.json。

用法: python patch-opencode-models.py
行为:
  1. 自动定位 pi-ai 的 opencode-go.json（优先全局安装的 @deepseek-ai/dsh 下的 pi-ai，
     其次递归搜索 node_modules；也可用环境变量 PI_AI_MODELS_JSON 直接指定）
  2. 备份原文件为 <json>.bak-<时间戳>
  3. 只注入缺失模型（已有 ID 跳过，幂等可重复执行）
  4. 保持紧凑 JSON 格式写回

新模型配置按同系列近似模型推断（价格/通道/能力可能不准，实测后修正）：
  glm-5.3      ← glm-5.2     openai-completions  text
  glm-5        ← glm-5.1     openai-completions  text
  qwen3.8-max  ← qwen3.7-max anthropic-messages   text
  qwen3.5-plus ← qwen3.6-plus openai-completions  text+image
  kimi-k2.5    ← kimi-k2.6   openai-completions  text+image
  minimax-m2.5 ← minimax-m2.7 openai-completions  text
  mimo-v2-pro  ← mimo-v2.5-pro openai-completions text
  mimo-v2-omni ← mimo-v2.5   openai-completions  text+image
  hy3-preview  ← hy3         openai-completions  text
  gpt-5.6-luna ← glm-5.2 结构（通道 openai-completions，价格暂估 2/6，实测后修正）
"""
import glob
import json
import os
import shutil
import sys
import time

# DSH 实际运行加载的是全局安装的 pi-ai（npm 全局 node_modules 下的 @deepseek-ai/dsh），优先打全局；
# 找不到时递归搜索 node_modules；也可用环境变量 PI_AI_MODELS_JSON 直接指定。
GLOBAL_PATTERNS = [
    os.path.join('node_modules', '@deepseek-ai', 'dsh', 'node_modules',
                 '@earendil-works', 'pi-ai', 'dist', 'providers', 'data', 'opencode-go.json'),
    os.path.join('node_modules', '@earendil-works', 'pi-ai', 'dist', 'providers', 'data', 'opencode-go.json'),
]


def find_json():
    env = os.environ.get('PI_AI_MODELS_JSON', '').strip()
    if env and os.path.exists(env):
        return env
    # 常见 npm 全局根
    for root in [os.path.expanduser('~'), os.environ.get('APPDATA', ''), os.environ.get('ProgramFiles', '')]:
        if not root:
            continue
        for pat in GLOBAL_PATTERNS:
            hits = glob.glob(os.path.join(root, '**', pat), recursive=True)
            if hits:
                return hits[0]
    # 兜底：从当前目录往上找 node_modules
    hits = glob.glob(os.path.join('**', 'node_modules', '**', '@earendil-works', 'pi-ai',
                                  'dist', 'providers', 'data', 'opencode-go.json'), recursive=True)
    return hits[0] if hits else None


def build_new_models(data, existing_ids):
    """返回 {id: config}，仅含缺失模型。data 为完整目录 JSON，existing_ids 为已有 id 集合。"""
    add = {}

    def make(base_id, new_id, name, overrides=None):
        if new_id in existing_ids:
            return
        # 从现有模型里找参照（跨 api 组）
        cfg = None
        for group in data.values():
            if base_id in group:
                cfg = json.loads(json.dumps(group[base_id]))
                break
        if cfg is None:
            print(f'  !! 参照模型 {base_id} 不存在，跳过 {new_id}')
            return
        cfg['id'] = new_id
        cfg['name'] = name
        if overrides:
            cfg.update(overrides)
        add[new_id] = cfg

    # 用户清单重点 3 个
    make('glm-5.2', 'glm-5.3', 'GLM-5.3')
    make('qwen3.7-max', 'qwen3.8-max', 'Qwen3.8 Max')
    make('glm-5.2', 'gpt-5.6-luna', 'GPT 5.6 Luna', overrides={'cost': {'input': 2.0, 'output': 6.0, 'cacheRead': 0.4, 'cacheWrite': 0}})
    # 其余 7 个（官方 /models 有但目录缺）
    make('glm-5.1', 'glm-5', 'GLM-5')
    make('qwen3.6-plus', 'qwen3.5-plus', 'Qwen3.5 Plus')
    make('kimi-k2.6', 'kimi-k2.5', 'Kimi K2.5')
    make('minimax-m2.7', 'minimax-m2.5', 'MiniMax-M2.5')
    make('mimo-v2.5-pro', 'mimo-v2-pro', 'MiMo V2 Pro')
    make('mimo-v2.5', 'mimo-v2-omni', 'MiMo V2 Omni')
    make('hy3', 'hy3-preview', 'Hy3 Preview')
    return add


def main():
    path = find_json()
    if not path:
        print('NOT_FOUND: 找不到 opencode-go.json')
        sys.exit(1)
    print('target:', path)
    data = json.load(open(path, encoding='utf-8'))

    # 收集现有 id
    existing = {}
    for api, models in data.items():
        for mid in models:
            existing[mid] = True

    add = build_new_models(data, existing)
    if not add:
        print('NO_NEW: 没有缺失模型（已全部注入过）')
        return

    # 备份
    bak = f'{path}.bak-{time.strftime("%Y%m%d-%H%M%S")}'
    shutil.copy2(path, bak)
    print('backup:', bak)

    # 注入：放各自推断的 api 组（复制参照模型的组）
    for mid, cfg in add.items():
        group = cfg.pop('_group', None)
        # 找参照组：直接放 openai-completions（大多数）或 anthropic-messages
        api = cfg.get('api', 'openai-completions')
        if api not in data:
            data[api] = {}
        data[api][mid] = cfg
        print(f'  + {mid} -> {api}')

    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'DONE: 注入 {len(add)} 个模型')


if __name__ == '__main__':
    main()
