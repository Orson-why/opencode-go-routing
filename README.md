# OpenCode Go 三档路由策略

> 目标：把 $10/月的 Go 套餐额度价值榨干——便宜模型干杂活，贵模型攻坚，并行只用在真能并行的任务上。

## 模型分工矩阵

> 依据 Go 套餐实际模型清单（DSH 模型选择器，2026-08-15 确认）：
> 注意：套餐**没有 Claude/GPT 系**，全部为国产系 + Grok；Kimi K3 标注 `2x usage`（双倍消耗额度）。
> 实测：**GLM-5.3 / Qwen3.8 Max 已补注册可用；GPT 5.6 Luna 补注册但 pi-ai 解析异常暂不可用**；详见文末「实测记录」。

| 档位 | 候选模型 | 用途 | 调用占比目标 |
|---|---|---|---|
| **fast**（便宜量大） | **MiMo V2.5**（0.14/0.28 带图）、DeepSeek V4 Flash（0.14/0.28）、Hy3（0.14/0.58）、GLM-5.1 | 读文件、格式化、批量小任务、fan-out 侦察 | 70-80% |
| **medium**（日常主力） | **DeepSeek V4 Pro**（0.435/0.87）、MiniMax-M3（0.3/1.2 带图）、Qwen3.7 Plus（0.4/1.6 带图）、GLM-5.2 | 常规编码、改 bug、写测试、日常实现 | 15-25% |
| **heavy**（攻坚少用） | **Grok 4.5**（2/6 带图）、Qwen3.8 Max（2.5/7.5）、Kimi K3（3/15，2x usage 慎用） | 架构设计、疑难 bug、代码评审、长文档推理 | <5% |

## 使用规则

1. **规划前置**：复杂任务先让 heavy 出计划+验收标准，**人花 30 秒验收计划后再放行执行**——方向错了当场打回，绝不让便宜模型照着错计划干
2. **默认全 fast**：执行阶段的子代理、批量任务一律 fast，升档必须显式、必须少
3. **heavy 配额**：规划+攻坚合计每天 ≤5 次，或占当月 token ≤10%，到线换 medium
4. **子代理不继承分层**：workflow 里每个 `agent()` 必须显式指定 model，不指定 = 用会话默认主模型
5. **并行只在任务可拆时用**：多文件、多测试、多来源调研 → fan-out；有依赖链的任务 → 串行
6. **上下文瘦身**：任务描述写精确，减少无效往返（DeepSeek 缓存命中价也涨了）

> ⚠️ **能力边界（实测修正）**：workflow 子代理（`agent()`）**具备真实工具能力**——实测一次 exec 中 deepseek-v4-pro 完整重构了目标项目的 server.mjs（拆 7 模块、建 8 个测试文件、写交付报告到输出目录），75+ 测试全过，全部真实落盘。脚本的 `agent()` 选项只接受 `label/phase/schema/provider/model`，但子代理内部自带工具链。**建议仍使用 `files` 喂入目标文件内容**：让子代理基于真实内容产出补丁、减少其自行读文件的 token 消耗，主会话应用后验证。另外实测 `grok-4.5` 在 workflow 子代理中稳定返回 null（pi-ai 直调正常），heavy 档请用 `qwen3.8-max`/`kimi-k3`。

## 一周校准表（记录三天即可）

| 日期 | heavy 调用数 | fast 调用数 | medium 调用数 | 额度消耗估算 |
|---|---|---|---|---|
| 第 1 天 | | | | |
| 第 2 天 | | | | |
| 第 3 天 | | | | |

校准判断：
- heavy 超 5 次/天 → 小任务混进了规划，规划门槛要提高（≥3 步或跨模块才规划）
- 执行返工多（同一目标重跑 ≥2 次）→ 计划验收不够严，或计划没传全
- 额度消耗符合预期 → 按矩阵跑满一个月，月底对比原套餐成本

## 如何使用（workflow 样板，两段式）

样板已**实测跑通**：provider `opencode-go` 被接受、三档模型 override 生效、预算账本输出正常、`args.target`/`args.mode`/`args.plan` 机制已验证。

**第一段：规划（mode=plan，默认）**——heavy 出计划，人验收：

```json
{ "mode": "plan", "target": "你的目标（项目/文件/问题描述）" }
```

跑完 `log` 会输出计划（分步计划 + 验收标准 + 风险）。**人花 30 秒看计划**：方向对 → 进入第二段；方向错 → 改 target 重跑规划（这步免费，因为计划还没执行）。

**第二段：执行（mode=exec）**——把验收过的计划原样传回：

```json
{ "mode": "exec", "target": "你的目标", "plan": "<第一段输出的计划原文>" }
```

执行流程：fast 并行侦察 → medium 按计划执行 → heavy 兜底评审（可选）。计划有问题只会回到第二段重跑，返工率大幅下降。

**真实文件修改（防止幻觉执行）**：workflow 子代理**没有文件工具**（DSH 设计），直接让它"改代码"会幻觉汇报（声称已改实际没改）。正确姿势——把文件真实内容喂进去，让子代理**产出补丁**，主会话负责应用：

```json
{
  "mode": "exec",
  "target": "改进 xxx 文件：加超时保护",
  "plan": "<计划原文>",
  "files": { "E:/path/to/file.mjs": "<文件真实内容，由主会话读取后填入>" }
}
```

子代理会基于真实内容给出「修改点定位 + 替换后的完整代码块」，且被要求**不得声称已执行**；主会话用编辑工具应用补丁后再验证（跑测试/语法检查）。实测：喂内容前子代理编造行号、谎称"已实施"，喂内容后准确定位、产出可用补丁、零幻觉声称。

- `router-demo.js` 里的 `PROFILE.routes` 是档位映射：改模型 ID 即切换分工
- `ledger` 账本每次调用记账，`log` 输出，供校准表使用
- 约束测试：`node router-demo.test.js`（纯 JS、无 export meta、顶层 return、只用允许 hooks、必须用 args 传目标）

## 文件

- `router-demo.js` — workflow 样板脚本（规划前置两段式：heavy 规划 → fast/medium 执行 + 预算账本）
- `router-demo.test.js` — 样板约束验证测试（red/green 守护）
- `patch-opencode-models.py` — 把官方 `/models` 里 pi-ai 缺失的模型补进目录（自动备份、幂等）
- `probe-models.py` — 探测 opencode 官方模型列表（需要浏览器 UA）
- `probe-pi-ai.mjs` — 用 pi-ai 自身栈复现调用，验证通道/解析
- 本文件 — 策略说明

> 待办：~~确认 Qwen3.7 Max / Kimi K2.7 Code / Grok 4.5 等模型的**确切 ID**~~ —— 已实测确认（2026-08-15），见下。

## 实测记录（2026-08-15）

用最小 workflow（每模型一句话）实测 opencode-go provider 的模型 override，并用 pi-ai 自身栈复现验证：

| 模型 ID | API 通道 | 结果 |
|---|---|---|
| `deepseek-v4-flash` / `deepseek-v4-pro` | openai-completions | ✅ |
| `qwen3.7-plus` / `qwen3.7-max` | anthropic-messages | ✅ |
| `kimi-k3` | openai-completions（2x usage） | ✅ |
| `grok-4.5` | openai-responses | ✅（pi-ai 栈复现正常，最初 workflow 显示 null 系 DSH 旧目录缓存） |
| `glm-5.3`（补注册） | openai-completions | ✅ |
| `qwen3.8-max`（补注册） | anthropic-messages | ✅ |
| `gpt-5.6-luna`（补注册） | openai-completions | ⚠️ 网关直调返回正常内容，但 pi-ai 解析出 0 块（网关流式行为特殊），待 pi-ai 更新 |

**套餐 19 个模型 vs pi-ai 目录（16 个已注册）**：`GLM-5.3`、`GPT 5.6 Luna`、`Qwen3.8 Max` 三个未注册模型已通过 `patch-opencode-models.py` 补进 pi-ai 目录（含官方 `/models` 里多出的 `glm-5`、`qwen3.5-plus`、`kimi-k2.5`、`minimax-m2.5`、`mimo-v2-pro`、`mimo-v2-omni`、`hy3-preview` 共 10 个；配置按同系列近似模型推断）。**注意：DSH 加载的是全局安装的 pi-ai（npm 全局 node_modules 下的 `@deepseek-ai/dsh`），补丁后需重启 DSH 生效，升级 DSH 后需重打补丁（重跑脚本即可，自动备份）。** `kimi-k3` 单价 3/15（$M in/out）确认是 2x；`deepseek-v4-flash` 0.14/0.28 与 `hy3` 0.14/0.58 是最便宜的 fast 档。

## Skill ��װ
- \model-routing\ skill λ�ڱ��ֿ� \model-routing/SKILL.md\��װ�� \.agents/skills\ ����ģ�ͻ��ڸ�������ʱ�Զ���������·�ɡ�
