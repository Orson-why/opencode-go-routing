// router-demo.js 的约束验证测试（无框架，node:assert 即可）
// 验证：纯 JS、无 export meta、顶层 return、只用允许的 hooks、三档路由+账本齐全
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const file = path.join(__dirname, 'router-demo.js');
const src = fs.readFileSync(file, 'utf8');

// 去掉注释后再检查代码语句（注释里出现 hook 字样不算数）
const noComments = src
  .replace(/\/\/[^\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '');

// 1. 纯 JS：无 import/require 调用
assert.ok(
  !/\b(import|require)\s*\(/.test(noComments),
  '不应有 import/require 调用（workflow 环境无 Node API）'
);

// 2. 无 export const meta
assert.ok(!/export\s+const\s+meta/.test(src), '不应有 export const meta');

// 3. 顶层 return 对象收尾
assert.ok(/\nreturn\s+{/.test(src), '应有顶层 return { ... }');

// 4. 只用允许的 hooks
const allowed = ['agent', 'pipeline', 'parallel', 'phase', 'log', 'args'];
const hookRe = /\b(agent|pipeline|parallel|phase|log)\s*\(/g;
let m;
const used = new Set();
while ((m = hookRe.exec(noComments))) used.add(m[1]);
for (const u of used) {
  assert.ok(allowed.includes(u), `使用了不允许的 hook: ${u}`);
}

// 5. 三档路由 + provider
for (const tier of ['fast', 'medium', 'heavy']) {
  assert.ok(src.includes(`${tier}:`), `缺少 ${tier} 档路由`);
}
assert.ok(src.includes('provider'), '缺少 provider 定义');

// 6. 预算账本
assert.ok(src.includes('ledger'), '缺少预算账本 ledger');

// 7. 目标应来自 workflow args（可复用），而非裸占位符
assert.ok(src.includes('args'), '脚本应使用 args 传入目标');
assert.ok(!src.includes('<目标>'), '任务 prompt 不应含裸占位符 <目标>');

console.log('PASS: router-demo.js 符合 workflow 约束');
