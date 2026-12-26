# 不同 AI 怎么一起做一件事

在这个项目里，最实用的起点是让一个助手负责改动，另一个独立检查。只有任务能拆开、复核能发现不同问题，才值得多开会话。改个错字或查一条配置，直接做更快。

在别的项目里做复核，先在 Harness 根目录设置 `$H = $PWD.ProviderPath`，再切换到要审查的项目根。下文 `./scripts/New-HarnessReview.ps1` 改为 `& "$H/scripts/New-HarnessReview.ps1"`，材料路径按目标项目填写。每个项目分别生成复核单，不混用同名任务的上下文。

## 先决定怎么分

| 工作 | 第一位助手 | 另一位助手 | 谁收尾 |
| --- | --- | --- | --- |
| 修复导出漏行 | 复现，定位首次丢行的位置，修复 | 只给原始要求、样本和改后版本，独立找反例 | 实现者复跑反例，再验正常导出 |
| 调研技术选型 | 查当前版本的文档、兼容性和限制 | 查仓库实现、问题记录和反面证据 | 主助手按同一组条件对照，指出尚无证据的部分 |
| 同题比较两个方案 | 用固定样本产出方案甲 | 在另一份副本中产出乙，看不到甲的答案 | 先按相同标准比较，再核对合并后的成品 |
| 长任务换工具 | 概括当前要求、已验证结果和剩余问题 | 先核对手头的版本和已有改动，再接下一步 | 只有当前负责人更新交接记录 |

可以由 Codex 写代码、Claude Code 做只读复核，也可以互换。选谁取决于谁能访问对应材料、能不能实际运行测试、要花多少时间和额度。两个使用同一模型的会话可以独立检查，但不能当成两个模型互相印证。

把共用文件、数据库和测试窗口当作同一份可被修改的东西。两个窗口打开同一个目录，改动仍会互相影响。需要同时写时先分开工作副本和数据，再由一个人整合。如果项目未使用 Git，优先用独立临时副本，别为协作擅自初始化仓库。

这些做法参考了 [OpenAI 的并行分工建议](https://developers.openai.com/codex/multi-agent/)、[Claude Code 对文件冲突的说明](https://code.claude.com/docs/en/agent-teams) 和 [Anthropic 的多智能体研究经验](https://www.anthropic.com/engineering/multi-agent-research-system)。也可以对照 pstack 的 [并行调查](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/swarm/SKILL.md)、[同题多解](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/arena/SKILL.md) 和 [独立找反例](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/interrogate/SKILL.md)。

## 让不同工具读同一份规则

维护 [AGENTS.md](AGENTS.md) 这一份正文。入口文件只负责引用，执行细节由助手从相对路径读取。项目规则、技能发现和不同助手间发消息是三件事。导入成功不会自动启动另一个 AI。

| 客户端 | 在本目录怎么接入 | 怎么检查 |
| --- | --- | --- |
| Codex | 从本目录启动，直接读 [AGENTS.md](AGENTS.md) 和项目技能 | [本地检查](scripts/Test-Harness.ps1) 核对指令与技能真实路径。见 [官方加载顺序](https://developers.openai.com/codex/guides/agents-md/) |
| Claude Code | [CLAUDE.md](CLAUDE.md) 用 `@AGENTS.md` 导入，兼容只加载 CLAUDE.md 的会话 | 用 `/context all` 查项目指令。不要假定 `.agents/skills` 自动出现在技能菜单。见 [项目指令说明](https://code.claude.com/docs/en/memory) |
| Gemini CLI | [GEMINI.md](GEMINI.md) 用 `@./AGENTS.md` 引入同一份规则 | 用 `/memory show` 查看实际上下文。若另有自定义文件名，检查是否重复导入。见 [上下文文件说明](https://geminicli.com/docs/cli/gemini-md/) |
| Grok Build | 终端从项目根启动，直接读 AGENTS.md。桌面与终端发现项目技能的位置不同 | 终端用 `grok inspect` 看规则。桌面可发现 `.agents/skills/`，终端可按入口链接直接读文件。见 [项目规则](https://docs.grok.com/build/features/project-rules) 和 [技能目录](https://docs.grok.com/build/agents-window/skills) |
| 只能聊天的助手 | 给它单次任务、获准分享的摘录和必要背景 | 路径不能传递本地文件。对方只看过摘录，就只能核对摘录 |

## 让另一位助手复核记忆列表

在本项目根目录用 PowerShell 7 执行下面的示例，或让当前助手代做。脚本只读指定文件，输出问题、验收条件、相对路径、文件摘要及复核编号。它不附加正文、不调用模型，也不把结果写入笔记。

```powershell
$request = @{
    Path = @('scripts/Get-HarnessContext.ps1','tests/Test-HarnessContext.ps1')
    Question = '未指定记录 ID 时，标题列表会不会输出笔记正文？'
    Criteria = '首行没有标题、标题过长时只列提示。后面的正常记录仍应可见。'
}
$review = ./scripts/New-HarnessReview.ps1 @request -AsObject
$review.Prompt
```

把生成的内容交给能读到同一版材料的复核者。**先确认接收方和允许分享的范围**。问题和文件名本身也可能包含私密信息。若只能分享脱敏副本，就以副本生成编号，不要把原件的摘要套到副本上。只读要求还应配合客户端的实际权限。

拿回结果时，先核对对方回传的编号，再在原来的 PowerShell 会话复算。

```powershell
./scripts/New-HarnessReview.ps1 @request -ExpectedId $review.Id
```

问题、条件、文件内容或模板变了，脚本会报错。重新出单，复查受影响的结论。编号只覆盖列出的材料，不证明对方实际读过、运行过测试，或整个工作区未变。环境和外部数据有影响时，把版本、样本和运行条件也写进任务。

**意见不一致怎么判？** 假设一位助手说“导出有三行，编号也齐了”，另一位说少了一条。拿 `0012, 0012, 12` 和 `0012, 12, 12` 对照。两边都是三行，编号也一样，逐项计数才看出哪条少了。让负责整合的一方复跑这个样例，再决定采纳哪条意见。

## 没有共享目录时的交接

给下一位助手一段能直接用的说明。删掉不适用的行。内部交接沿用 [现有记录](.agents/skills/context-handoff/SKILL.md)，对外只摘录获准共享的内容。

```text
这次只负责……
允许读取……，允许修改……，不要……
材料版本和样本是……，已确认……，还缺……
请独立核对……，返回复现步骤、预期、实际结果和证据位置。
如果材料缺失或版本不同，请标出差异，停在可验证的范围内。
最后由……整合。未经许可不外发、不再次转派。
```

## 什么时候值得自动调度

临时合作用上面的复核单和 [跨 AI 技能](.agents/skills/cross-ai/SKILL.md)。需要按任务选择模型、交叉复核候选稿或比较同题结果时，用 [本项目的调度器](DISPATCH.md)。它走文本 API，只收到明确提供的材料。复核单里的文件路径并不能让远程模型读到文件，需先准备获准共享的内容。不要把外部答复直接当成验证结果。

可用入口包括 [Codex 的 `codex exec`](https://developers.openai.com/codex/noninteractive/)、[Claude Code 的 `claude -p`](https://code.claude.com/docs/en/headless)、[Gemini CLI 的 `gemini -p`](https://geminicli.com/docs/cli/headless/) 和 [Grok 的 `grok -p`](https://docs.grok.com/build/cli/headless-scripting)。它们的认证、输出格式、工具权限和会话保存方式各有不同，不能只替换命令名。这里没有注册后台服务，也没有配置外部账号。

接入编辑器时看 [ACP](https://agentclientprotocol.com/overview/introduction)。让模型访问工具和资料时看 MCP。两个独立运行的智能体服务需要发现对方、交换任务与结果时，再看 [A2A 与 MCP 的分工](https://a2a-protocol.org/latest/topics/a2a-and-mcp/)。本地文件交接不需要先架设这些服务。
