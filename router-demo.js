// OpenCode Go 三档路由样板（DSH workflow）
// ------------------------------------------------------------
// 通用骨架：改 PROFILE 里的模型 ID 和三个 phase 的任务描述即可复用。
// 规则（详见同目录 README.md）：
//   fast   70-80%  杂活/fan-out 默认
//   medium 15-25%  日常主力
//   heavy  <5%     攻坚，配额内使用
// 注意：子代理不继承主模型，每个 agent() 必须显式指定 provider+model。
// ------------------------------------------------------------

const PROFILE = {
  // DSH 里配置的 provider 名（实测确认过可用）
  provider: "opencode-go",
  routes: {
    // 按 DSH 模型选择器里的实际 ID 填；第一个为档位默认
    // 实测确认（2026-08-15）：ID 全部真实可用；价格单位 $/M tokens（in/out）
    // 性价比依据：kimi-k3 是 2x usage（3/15）最贵；deepseek 系无图；mimo-v2.5 与 flash 同价但带图；
    // glm 系（1.4/4.4）实际是中档价，不放 fast
    fast:   ["mimo-v2.5", "deepseek-v4-flash", "hy3", "minimax-m3"], // 0.14~0.3 档；前两个带图
    medium: ["deepseek-v4-pro", "qwen3.7-plus", "glm-5.2", "kimi-k2.7-code"], // 文本主力 v4-pro；带图 qwen3.7-plus
    heavy:  ["grok-4.5", "qwen3.8-max", "kimi-k3"], // 2/6 带图 > 2.5/7.5 > 3/15(2x)；gpt-5.6-luna 解析异常暂不可用
  },
};

// 预算账本：每次调用记账，供一周校准（见 README 校准表）
const ledger = { fast: 0, medium: 0, heavy: 0 };
const pick = (tier) => { ledger[tier]++; return PROFILE.routes[tier][0]; };
const run = (tier, prompt, label) =>
  agent(prompt, { provider: PROFILE.provider, model: pick(tier), label });

// 目标从 workflow args 传入（如 {"target": "你的目标"}），勿留裸占位符
const target = args?.target ?? "（未指定目标：请在 workflow args 里传 target）";

// 1) fast 层 fan-out 侦察：任务可拆时并行
phase("1. fast 层 fan-out 侦察");
const probes = await parallel([
  () => run("fast", `一句话总结 ${target} 的主要结构。`, "probe-1"),
  () => run("fast", `用一句话指出 ${target} 最明显的问题点。`, "probe-2"),
  () => run("fast", `用一句话概括 ${target} 当前状态。`, "probe-3"),
]);
const findings = probes.filter(Boolean).join("\n");

// 2) medium 层主任务：汇总侦察结果，产出方案
phase("2. medium 层主任务");
const plan = await run(
  "medium",
  `基于以下侦察结果，用 3 句话给出下一步方案：\n${findings}`,
  "plan"
);

// 3) heavy 层攻坚（可选）：只在需要架构级判断时启用，注意配额
phase("3. heavy 层攻坚");
const review = await run(
  "heavy",
  `用 2 句话评审该方案的主要风险：\n${plan}`,
  "review"
);

log("预算账本：" + JSON.stringify(ledger));
return {
  provider: PROFILE.provider,
  routes: PROFILE.routes,
  ledger,
  target,
  probes,
  plan,
  review,
};
