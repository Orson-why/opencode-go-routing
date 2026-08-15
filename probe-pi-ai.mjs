// probe-pi-ai.mjs — 用 pi-ai 自身栈调用 opencode-go 模型，验证通道/解析是否正常
// 用法: node probe-pi-ai.mjs <model-id> [<model-id>...]
// pi-ai 位置：环境变量 PI_AI_DIST 指定，或自动在常见 npm 全局目录搜索
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function findPiAiDist() {
  const env = process.env.PI_AI_DIST;
  if (env && fs.existsSync(env)) return env;
  const rels = [
    path.join('npm', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@earendil-works', 'pi-ai', 'dist'),
    path.join('node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@earendil-works', 'pi-ai', 'dist'),
    path.join('npm', 'node_modules', '@earendil-works', 'pi-ai', 'dist'),
    path.join('node_modules', '@earendil-works', 'pi-ai', 'dist'),
  ];
  const roots = [os.homedir(), process.env.APPDATA || '', process.env.ProgramFiles || ''];
  for (const root of roots) {
    for (const rel of rels) {
      const p = path.join(root, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const dist = findPiAiDist();
if (!dist) {
  console.error('找不到 pi-ai dist 目录：请设置环境变量 PI_AI_DIST 指向 pi-ai 的 dist 目录');
  process.exit(1);
}

const { createModels } = await import(pathToFileURL(path.join(dist, 'models.js')).href);
const { opencodeGoProvider } = await import(pathToFileURL(path.join(dist, 'providers', 'opencode-go.js')).href);

let key = process.env.OPENCODE_GO_API_KEY || '';
if (!key) {
  const credPath = path.join(os.homedir(), '.dsh', '.credentials.yaml');
  if (fs.existsSync(credPath)) {
    const text = fs.readFileSync(credPath, 'utf8');
    const m = text.match(/OPENCODE_GO_API_KEY\s*:\s*(.+)/);
    if (m) key = m[1].trim();
  }
}
if (!key) {
  console.error('未找到 API key：设置 OPENCODE_GO_API_KEY 或写入 ~/.dsh/.credentials.yaml');
  process.exit(1);
}

const models = createModels({});
models.setProvider(opencodeGoProvider());

const ids = process.argv.slice(2);
for (const id of ids) {
  const model = models.getModels('opencode-go').find((mm) => mm.id === id);
  if (!model) { console.log('==', id, '== NOT_IN_CATALOG'); continue; }
  const context = { messages: [{ role: 'user', content: '只回复两个字：正常' }] };
  try {
    const r = await models.completeSimple(model, context, { apiKey: key, maxTokens: 200 });
    const blocks = Array.isArray(r?.content) ? r.content : [];
    const summary = blocks
      .map((b) => b.type + (b.text ? '=' + JSON.stringify(b.text) : '') + (b.thinking ? '(thinking' + String(b.thinking).length + ')' : ''))
      .join(' | ');
    console.log('==', id, '==', blocks.length, 'blocks:', summary);
  } catch (e) {
    console.log('==', id, '== FAIL:', String(e?.message || e).slice(0, 200));
  }
}
