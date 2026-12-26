# 让模型按任务分工

日常对话先由当前助手理解需求，查清目标、限制和验收条件。明确只许用当前模型、不能分享材料，或只需回答一个简单问题时，留在当前会话。需要比较方案或独立复核时，再按 [跨 AI 协作约定](COLLABORATION.md) 选用现有会话或这里的文本调度器。

## 先看一次离线演示

在项目根目录用 Node.js 24 运行，不需要安装 npm 包。

先在 Harness 根目录设置 `$H = $PWD.ProviderPath`，再从目标项目根调用 `node "$H/scripts/dispatch.mjs"`。默认配置只读该目录的 `.harness/models.local.json`，没有就停止。不会查找上级或其他项目中的配置。只有明确授权才用 `--config` 指定另一份文件。`--demo` 始终只用工具自带的样例。

```powershell
node scripts/dispatch.mjs --demo
node scripts/dispatch.mjs --demo-refine
```

演示用 [周报样例](examples/report.task.json) 走完选模型、生成候选、复核和核算步骤。预设的第一份答案只数行数，第二份指出“07 的盐少一行、茶多一行”。`simulation: true` 表示两段答案和用量都是演示数据，实际模型调用为零。

第二条命令用同一份样例演示复核后修订。对照 `results` 中的候选、批注和修订稿，能看到核对方法从只比总行数改成逐项比较。两个演示都使用预设数据。

## 从一句话到任务

例如“先帮我设计周报核对办法，找另一个模型挑错。只给方案，不查生产”。当前助手会先把它整理成以下字段。用户可以照常说话，不用手写 JSON。

| 字段 | 怎么填 |
| --- | --- |
| `goal`、`constraints`、`checks` | 一个目标、限制数组、至少一个可以验证的完成条件。要求先确认时停在方案 |
| `kind` | `plan` 给方案，`code` 提供代码或补丁建议，`draft` 出成稿，`review` 审查材料 |
| `risk` | `low` 用于小而易撤回的任务，`normal` 用于一般工作，`high` 用于影响面大或错误代价高的工作 |
| `workflow` | `auto` 自动分工，也可明确指定下表中的一种方式 |
| `material` | 真正获准交给模型的文字、脱敏样本或差异。可以是空字符串。写一个本地路径不会自动附加文件 |
| `allow` | 本轮允许使用的配置 ID 数组。空数组代表没有模型获准调用 |
| `budget` | `maxCalls` 为本次最多请求数，取 0、1 或 2。仅显式选用 `refine` 时可填 3。`maxTokens` 是每次请求的输出上限，`timeoutMs` 为单次超时毫秒数，`maxUSD` 是本轮预估费用上限 |

把“不能发给外部”“最多一次”等约束落实到模型清单和预算。程序按这些明确字段调度，不会靠理解自由文本里的否定词阻断网络。不要把密钥、原始对话或私人笔记填入任务。即使只是提问，问题本身也可能含敏感材料。

## 发送前检查哪些内容

从目标项目根运行调度器。预览核对任务字段、获准模型的名称和拼好的提示。执行时在每次发送前按实际文本复查，收回候选、复核意见或修订稿时也会核对。命中后停止后续请求，通常返回 `blocked`。模型已经作答时保留已产生的用量，命中的回复以 `redacted` 标记，先前通过的结果仍可能可见。若同时缺少用量或超出预算，状态优先显示 `unmetered` 或 `overrun`。

默认检查常见凭据、敏感赋值、部分本机路径和含凭据的网址。项目有专用代号时，可在当前项目的 `.harness/outbound.local.json` 放一个对象。只填需要排除的词，别填真实密钥。

```json
{"terms":["内部样件代号","未公开系列名"]}
```

配置只接受 `terms` 列表，最多 256 项，单项最长 256 个 UTF-16 单元。比较时先做 Unicode 兼容归一化、移除部分不可见字符、忽略大小写，再匹配子串。文件缺省时仍有内置检查。损坏或经链接的配置会阻止执行。`--config` 只切换模型清单，排除词取自当前项目，变化后要重新预览。

这些检查只覆盖此调度器。短语可能误命中，变体、编码和语义也可能漏过。先确认最小共享范围，再用脱敏样本试。不靠改写代号绕过检查。思路参考 [OWASP 的敏感信息披露说明](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)和[日志指南](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)。

## 自动选择

| 方式 | 流程 | 自动采用的情形 |
| --- | --- | --- |
| `single` | 只做一次请求 | 低风险，或普通风险的方案、文稿、审查 |
| `cross` | 第一个模型起草，第二个模型收到同一任务和候选内容，单独找反例 | 普通风险的代码任务，以及高风险的方案、文稿、代码 |
| `pair` | 两个模型依次收到完全相同的输入，彼此看不到对方结论 | 高风险的独立审查，也可以指定用于同题比较 |
| `refine` | 首稿交给另一模型逐项复核。依据充分且确需改动时，把相关意见交回原作者修订一次 | 仅显式选择，`auto` 不会触发 |

先检查本轮许可、是否启用、角色、凭据格式和次数限制。再枚举合适的组合，按总预估费用从低到高选，平价时沿用配置顺序。需要两位助手时要求两个不同的模型名。没有可行组合就返回 `blocked`，不会自动改成一个模型自审。预览不联网，无法验证账号余额、模型是否在线或服务端权限。

`cross` 和 `refine` 的第二个接收方会看到第一份候选内容。要求先检查候选才能外发时，分开两次 `single`，先核内容，再将获准分享的部分作为 `review` 材料。代码候选仅以文字返回，主助手检查和应用后，仍需在目标项目实际验证。

## 什么时候值得修订一次

只有在标准明确、可以对照文字核实、双方都获准接收相应材料时，才把 `workflow` 设为 `refine`，把 `budget.maxCalls` 设为 3。预览为首稿、复核、可能的修订三步预留费用。第三步标有 `condition: "revise"`。如果只有评审任务，继续用 `single` 或 `pair`。

复核回复要按 `checks` 顺序覆盖每一项。示例如下。

```json
{"checks":[
  {"id":1,"status":"pass","evidence":"工单 007"},
  {"id":2,"status":"revise","evidence":"明天交付","fix":"原始材料只说预计明天，恢复不确定性。"}
]}
```

- 全部通过时只调用两次，保留首稿。某项无法判断时，回复 `unknown` 并在 `evidence` 写缺少的证据。缺项、错位、格式不符或任一项证据不足都会返回 `inconclusive`，不再调用。
- `pass` 和 `revise` 必须逐字引用首稿，后者还要写明改法。仅将待修订项连同原任务、首稿交回原作者。修订结果的 `revisionOf` 和 `feedbackFrom` 分别对应首稿和复核的输出编号。
- 流程正常完成后，`candidate.step` 指向第 1 或第 3 步，`needsVerification` 恒为真。程序能核实片段是否存在，无法证明批注意见正确。最终由主助手重查原始材料、运行测试，不自动应用补丁，也不进入下一轮互评。

## 配置模型

参考 [本机配置示例](examples/models.example.json)。示例全部禁用，不带密钥。真实配置放在 `.harness/models.local.json`，也可用 `--config` 指定另一份。只启用能使用且允许接收本次材料的模型。登录 Codex 客户端不代表其他 API 已经开通。

每项填写唯一的 `id`、`provider`、服务端实际 `model` 名称、支持的 `roles`、`enabled` 布尔值及费用。云端的 `inputPerMillion` 和 `outputPerMillion` 按账号适用的每百万输入、输出 token 美元单价填写，均需大于零。本地 Ollama 可填零。价格变动后更新，不在项目内保存账号密钥。

| provider | 认证来源与接口 |
| --- | --- |
| `openai` | `OPENAI_API_KEY`，[Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/) |
| `anthropic` | `ANTHROPIC_API_KEY`，[Messages](https://platform.claude.com/docs/en/api/messages/create) |
| `gemini` | `GEMINI_API_KEY`，[OpenAI 兼容接口](https://ai.google.dev/gemini-api/docs/openai) |
| `xai` | `XAI_API_KEY`，[Grok Chat Completions](https://docs.grok.com/developers/model-capabilities/legacy/chat-completions.md) |
| `ollama` | 本机 [兼容接口](https://docs.ollama.com/api/openai-compatibility)，仅访问 `127.0.0.1:11434`。若要求完全离线，还需确认[服务端已关闭云功能](https://docs.ollama.com/faq)，只靠地址和模型名无法证明 |

## 预览和执行

以下预览不发送请求。直接使用示例配置会看到“未启用”。实际任务可以用 `--task -` 从标准输入读取，避免把材料写入文件。需临时保存时优先放在本机的 `.harness/jobs/`。

```powershell
node scripts/dispatch.mjs --task examples/report.task.json --config examples/models.example.json
```

已配置模型时，先用目标任务做预览。核对每一步的接收方、输入范围、用量和费用。预览编号绑定任务、模型、单价、提示模板与目的地址。它用于发现材料变化，不能代替用户授权。

```powershell
node scripts/dispatch.mjs --task examples/report.task.json
```

以下命令会调用实际模型，可能计费。只有在材料、接收方和预算已经获得授权后，才把占位符换成原预览的 `id`。同一项授权不必反复询问。

```powershell
node scripts/dispatch.mjs --task examples/report.task.json --run '填入预览编号'
```

## 怎么核对结果

- `ready` 是预览成功。执行后检查 `results` 中的实际模型、输入与输出摘要、用量、文本和复核关系。`cross` 的 `reviewOf` 应等于首份 `outputId`，`pair` 两份 `inputId` 应相同。`complete` 只表示所选请求正常返回，内容仍需验收。两个不同标识也不能保证底层权重不同。
- `unconfirmed` 表示模型身份不足以确认独立性。`failed` 表示请求异常。`unmetered` 表示缺用量，`stopped` 或 `overrun` 表示费用或输出约束触发。程序保留已有结果，停止追加请求，不重试。失败、超时或没有用量时，先查服务商记录，别把 `null` 费用当成零。
- 常规流程每轮最多两次调用，条件修订最多三次。输出只打印到终端，可能含原始业务信息。进程退出码 0 表示预览就绪或调用完成，2 表示阻断或未完整完成，1 表示输入、配置或编号错误。

**费用是估算值。** 调用前按输入的 UTF-8 字节数加消息开销和输出上限预留，交叉审查另为尚未生成的候选预留空间。第二次请求前用实际候选复算。每轮按返回的输入、输出 token 和配置单价折算，`knownUSD` 只累计用量完整的请求。缓存、推理和分档定价可能带来偏差，例如 [Grok 的输出限制](https://docs.grok.com/developers/rest-api-reference/inference/chat-completions.md) 只约束可见输出。严格的账单限额需要在服务商侧另设，重复执行不会继承上一轮已花费用。

实现见 [调度代码](scripts/lib/dispatch.mjs) 和 [服务接口](scripts/lib/model-http.mjs)。[离线测试](tests/Run.ps1) 模拟了五种服务的请求和异常，不验证真实账号或计费。
