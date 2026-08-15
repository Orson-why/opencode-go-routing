---
name: model-routing
description: 复杂任务三档模型路由：heavy规划→人工验收→fast/medium执行
---

# Model Routing（OpenCode Go 三档路由）

把 $10/月 Go 套餐额度榨干：便宜模型干杂活、贵模型攻坚。复杂任务先规划后人验收，再分层执行。

## When To Use

**触发条件（满足其一）**：
- 任务 ≥3 步，或跨多个文件/模块
- 需要先出方案/计划再动手（方向不确定）
- 批量、可拆分的独立子任务（fan-out）
- 疑难 bug、架构设计、长文档推理、代码评审

**不要用**：
- 单步小任务（改一行、查个东西、部署验证）→ 主模型直接做
- 需要真实文件操作/真机交互/需要审批的操作链 → workflow 子代理模式不适合，主模型直接做

## 两段式流程（核心）

**第一段：规划（mode=plan）**——heavy 出计划，**人验收后再放行**：

```
workflow 调用参数：
  script = 下方脚本（或引用 opencode-go-routing/router-demo.js 的等价实现）
  args   = { "mode": "plan", "target": "<目标>" }
```

- `log` 输出计划（分步计划 + 验收标准 + 风险 ≤300 字）
- **主模型把计划交给用户验收（30 秒）**：方向对 → 第二段；方向错 → 改 target 重跑（规划免费，未执行）

**第二段：执行（mode=exec）**——把验收过的计划原样传回：

```
  args = { "mode": "exec", "target": "<目标>", "plan": "<第一段计划原文>", "files": { "<路径>": "<文件真实内容>" } }
```

执行流程：fast 并行侦察（3 路）→ medium 按计划产出修改 → heavy 兜底评审。

## 模型档位（PROFILE.routes，改 ID 即换分工）

| 档位 | 候选（第一个为默认） | 用途 | 占比目标 |
|---|---|---|---|
| fast | mimo-v2.5, deepseek-v4-flash, hy3, minimax-m3 | 侦察、格式化、批量小任务 | 70-80% |
| medium | deepseek-v4-pro, qwen3.7-plus, glm-5.2, kimi-k2.7-code | 常规编码、改 bug、写测试 | 15-25% |
| heavy | qwen3.8-max, kimi-k3, grok-4.5 | 规划、攻坚、评审 | <5% |

铁律：
- provider 一律 `opencode-go`；每个 `agent()` **必须显式**指定 model（子代理不继承主模型）
- 默认全 fast；升档必须显式、必须少；heavy 规划+攻坚 ≤5 次/天
- 并行只在任务可拆时用（`parallel([...])`）；有依赖链 → 串行
- **防幻觉执行**：把目标文件真实内容喂进 `files`，子代理只输出「修改点+替换后代码块」，**不得声称已执行**；真实文件写入由主会话用编辑工具应用后再验证（跑测试/语法检查）
- grok-4.5 在 workflow 子代理中曾返回 null，heavy 优先 qwen3.8-max / kimi-k3

## 预算账本

每次调用记账（fast/medium/heavy 计数），`log` 输出，供一周校准：
- heavy >5 次/天 → 规划门槛提高（≥3 步或跨模块才规划）
- 执行返工 ≥2 次 → 计划验收不严或没传全

## 备注

- 脚本样板：`E:\Myproject\opencode-go-routing\router-demo.js`（含约束测试 `router-demo.test.js`）
- workflow 子代理具备真实工具能力（实测可重构项目），但仍建议喂 `files` 减少其读文件消耗
- 模型 ID 实测（2026-08-15）：glm-5.3/qwen3.8-max 补注册可用；gpt-5.6-luna 网关返回但 pi-ai 解析异常，勿用于 agent()
