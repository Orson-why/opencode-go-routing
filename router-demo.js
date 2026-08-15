// OpenCode Go 三档路由样板（DSH workflow）—— 规划前置版
// ------------------------------------------------------------
// 两段式用法（人验收计划后再执行，防止便宜模型照着错计划干）：
//   1) mode=plan（默认）：heavy 出计划+验收标准，log 输出 → 人花 30 秒验收计划（免费）
//   2) mode=exec：把验收过的计划通过 args.plan 传回，fast 侦察 + medium 按计划执行
// 规则（详见同目录 README.md）：
//   heavy 管方向（规划/攻坚，<5%）、medium 干日常（15-25%）、fast 干杂活（70-80%）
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
    heavy:  ["qwen3.8-max", "kimi-k3", "grok-4.5"], // 2.5/7.5 > 3/15(2x)；grok-4.5(2/6) pi-ai 栈正常但 workflow 子代理返回 null，勿用于 agent()
  },
};

// 预算账本：每次调用记账，供一周校准（见 README 校准表）
const ledger = { fast: 0, medium: 0, heavy: 0 };
const pick = (tier) => { ledger[tier]++; return PROFILE.routes[tier][0]; };
const run = (tier, prompt, label) =>
  agent(prompt, { provider: PROFILE.provider, model: pick(tier), label });

// 目标与模式从 workflow args 传入（勿留裸占位符）；plan 模式产出计划，exec 模式消费计划
const target = args?.target ?? "（未指定目标：请在 workflow args 里传 target）";
const mode = args?.mode ?? "plan"; // "plan" | "exec"

// ---------- 模式 1：规划（heavy 出计划，人工验收后放行） ----------
if (mode === "plan") {
  phase("0. heavy 规划");
  const plan = await run(
    "heavy",
    `你是规划者。目标：${target}\n` +
      `输出格式：\n1. 分步计划（≤5 步，每步一句话）\n2. 每步的验收标准\n3. 主要风险（≤3 条）\n控制在 300 字内，只给结论。`,
    "plan"
  );
  log("=== 计划（请人工验收）===\n" + plan);
  log("下一步：确认计划无误后，用 args { mode: 'exec', target, plan: '<上面的计划>' } 重跑执行");
  return {
    provider: PROFILE.provider,
    routes: PROFILE.routes,
    ledger,
    mode,
    target,
    plan,
  };
}

// ---------- 模式 2：执行（fast 侦察 + medium 按计划干活 + heavy 兜底评审） ----------
if (!args?.plan) {
  log("⚠ 未传 args.plan：请先跑 mode=plan 拿到计划并人工验收，再带 plan 重跑执行");
}
const plan = args?.plan ?? "（无计划，按常识执行）";

phase("1. fast 层 fan-out 侦察");
const probes = await parallel([
  () => run("fast", `按计划侦察：一句话总结 ${target} 的主要结构。`, "probe-1"),
  () => run("fast", `按计划侦察：用一句话指出 ${target} 最明显的问题点。`, "probe-2"),
  () => run("fast", `按计划侦察：用一句话概括 ${target} 当前状态。`, "probe-3"),
]);
const findings = probes.filter(Boolean).join("\n");

phase("2. medium 产出修改（子代理只出补丁，不声称执行）");
// files: { "路径": "文件内容" } —— 由调用方（主会话）在运行前把目标文件真实内容填入，
// 因为 workflow 子代理没有文件工具，只能基于喂进去的内容推理
const files = args?.files ?? {};
const fileBlock = Object.entries(files)
  .map(([p, c]) => `### 文件 ${p}\n\`\`\`\n${String(c).slice(0, 8000)}\n\`\`\``)
  .join("\n\n");
const result = await run(
  "medium",
  `计划（人工已验收）：\n${plan}\n\n侦察结果：\n${findings}\n\n` +
    (fileBlock ? `目标文件真实内容：\n${fileBlock}\n\n` : "") +
    `任务：基于上面的真实文件内容，输出具体修改。每个文件给出：修改点定位 + 替换后的完整代码块。\n` +
    `铁律：你只能输出修改内容文本，禁止声称"已修改/已执行/已测试"——你没有执行能力，执行由主会话完成。`,
  "execute"
);

phase("3. heavy 兜底评审（可选，按需）");
const review = await run(
  "heavy",
  `用 2 句话评审以下执行结果的主要风险：\n${result}`,
  "review"
);

log("预算账本：" + JSON.stringify(ledger));
return {
  provider: PROFILE.provider,
  routes: PROFILE.routes,
  ledger,
  mode,
  target,
  plan,
  findings,
  result,
  review,
  note: "子代理输出的是修改补丁文本，真实文件写入由主会话用编辑工具应用后再验证",
};
