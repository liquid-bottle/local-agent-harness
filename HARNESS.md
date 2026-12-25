# 在不同项目里使用 Harness

装好用户级入口后，在本机 Codex 打开目标项目，开始新对话。助手会主动判断哪些信息需要留到下次，可以直接说“接着做上次的导出”。日常工作无需从 Harness 目录启动，也不用向各仓库复制规则。

查功能、限制和后续建议，见[功能清单](FEATURES.md)。

## 什么共用，什么分开

用户级入口 `~/.codex/AGENTS.md` 引用这份 [工作约定](AGENTS.md)。`~/.agents/skills/harness` 只联接这里的技能目录。共用的内容包括整理需求、分领域风格、执行、协作和验收方法。已有的项目指令和模板继续生效。改公共正文或技能后开新对话使用。不要把单个项目的技术选型或业务约定写进公共文件。

每个项目单独保存长期记忆、在办任务、归档、失败案例和默认模型配置。按实际目录区分，同名仓库、不同工作树也分开。没有记录的项目从空白开始。第一次确实需要写笔记或案例时才创建本项目的 `.harness/`，同时维护其中的 `.gitignore`。本地文件是明文，已被 Git 跟踪的文件不会因为新增忽略规则自动取消跟踪。

换项目时另开对话，避免把旧对话中已经出现的内容带过来。项目笔记由助手按任务读写，不会自动保存全部聊天。工具按运行目录定位项目，无法代替操作系统访问控制。Codex 自带的跨会话记忆另有设置，安装脚本不改这个开关。详见 [Codex 的指令层级](https://developers.openai.com/codex/guides/agents-md/)、[技能目录](https://developers.openai.com/codex/skills/) 和 [内置记忆](https://developers.openai.com/codex/memories/)。

先在 Harness 根目录运行 `$H = $PWD.ProviderPath`，再在同一个 PowerShell 7 窗口切换到目标项目根目录。下列命令只读本项目的记录。

```powershell
# $H 指向 Harness，当前目录是要检查的项目
& "$H/scripts/Get-HarnessContext.ps1" -Kind memory
& "$H/scripts/Get-HarnessContext.ps1" -Kind tasks
& "$H/scripts/Get-HarnessContext.ps1" -Query '取件码' -Limit 3
node "$H/scripts/learn.mjs" report
```

`-Query` 按字面搜索当前项目在办任务和记忆的标题、正文，忽略大小写。每个匹配行只给一条短摘录和编号、行号，不读归档。默认给 5 条，可用 `-Limit` 设为 1 到 20。末条有 `NextSkip` 时用同样的查询加 `-Skip` 续查。期间有改动就从头查。只搜索单行，遇到超过 1 MiB 的单条记录会提示单独处理。摘录不代替原文，不能据此覆盖笔记。

从别处调用笔记、知识库和复核单脚本时，可加 `-ProjectRoot` 指定目标项目的绝对目录。默认只认执行时的当前目录，不向上查找或回退到 Harness。没有 Git 的项目也一样。写入、更新和归档见 [笔记命令](scripts/Set-HarnessNote.ps1)。新建时不覆盖同名记录。已有条目先加 `-ForEdit` 核对全文，再带上 `-IfHash` 更新或归档。原文有变化就重读。超过 8000 个 UTF-16 单元时编辑读取会停止，避免据截断的预览改写。具体用法见[记忆管理](.agents/skills/project-memory/SKILL.md)。

## 本机入口怎么维护

在 Harness 根目录运行 `./scripts/Install-Harness.ps1 -Check` 核对安装，运行 `./tests/Test-HarnessProjects.ps1 -WithCodex` 可在两个临时项目里核验真实加载。安装命令不带 `-Check` 时只创建缺失入口，遇到不同内容或其他目标就停下，不覆盖。新机器需要先有 Codex 用户目录和 `~/.agents/skills/`。移动 Harness 或修改[入口模板](templates/CodexGlobal.md)后，核对旧入口并重新安装。卸载时仅移除属于本套配置的用户级指令和目录联接，保留源文件和各个项目的数据。

以下维护命令和范例默认在 Harness 根目录使用。

## 从原话到执行方案

假设你说“报表打开太慢了，可能是图表库。别换依赖，改完给我看差别。”

我会先把它整理成下面这段工作提示，然后继续做。

> 保持依赖不变，先分别测第一次打开和切回同一份报表时，从操作到内容可读需要多久。找出时间花在等待请求、处理数据还是渲染上。针对实际瓶颈改动，再按原条件复测两条路径，核对数据和显示结果，给出前后差异。

假如切回来才慢，而且每次都重复取数，就先查触发请求的条件。假如数据已到，页面却迟迟画不出来，再看图表渲染。先有区分两种情况的办法，才能决定改哪一处。用不上复杂计划的事，直接做完核对。

只要方案时，我会给出推荐做法、关键依据、先后次序和可检查的结果。若你把取舍交给我，有明确依据的选择就由我定。涉及会改变范围、费用或数据去留的未知项，先说清具体分歧。

| 你怎么说 | 我会做到哪一步 |
| --- | --- |
| “先把需求理顺再做” | 先整理，接着执行和验证 |
| “把整理后的提示词也给我看” | 先给工作提示，按要求继续 |
| “写成提示词就行” | 只给可以复制的提示词 |
| “等我看完再动手” | 给出整理结果，等确认 |
| “只输出正文” | 内部整理，交付正文，不附过程 |
| “刚才说错了，只做桌面端” | 复查已改和正在改的部分，更新剩余步骤，保留其他限制 |

整理发生在 Codex 处理请求时。没有安装拦截输入的程序，也不把你的原话另发给改写服务。

比较材料时先查分母、统计范围和时点。只改指定部分时同时选一个不能变的对照。把笔记写成稿时，先保住事实和承诺的分寸。三种做法分别见[同口径比较](prompts/compare-evidence.md)、[局部修改](prompts/scoped-change.md)和[笔记成稿](prompts/rewrite.md)。每次只取需要的那一份。

## 同样是简洁，不同工作怎么取舍

有指定模板、品牌或原稿时，先找一份最接近的成品作参照。没有现成样本时，按使用场景选一种合适的做法。常规取舍我直接定，只有选错会明显影响结果、又找不到依据时才问。

| 工作 | 怎么取舍 | 交付前看什么 |
| --- | --- | --- |
| 前端 | 对账页保留并排比较的列，弱化低频操作。作品集可以用大图和鲜明的字体，让作品成为视觉中心 | 对账出错后能否原位继续？手机上能否看清主图并进入详情？ |
| 代码 | 先读相近实现、调用方和测试。简单分支能说清的逻辑就地写清。多处必须同步变化的业务规则集中维护。注释解释不明显的约束 | 换个人能否看出数据在哪里变了？空值、合法的零、失败路径和已有接口是否仍符合约定？ |
| 文字 | 同一件事，给同事说明下一步，给客户写清影响和恢复时间。个人文章中有辨识度的说法尽量留下 | 作者会这样说吗？有没有把“预计”写成承诺，或为显得具体而编数字？ |
| 论文 | 结果段交代样本和观察值，讨论段解释局限。英文稿按目标刊物和本领域的常用术语写。图表从原始数据复算 | 引用是否真的支持这句话？观察到相关性时有没有擅自写成因果？ |

比如给科研项目做可视化页面，前端负责交互和阅读顺序，代码负责可维护性，论文标准约束坐标、单位、数据来源和结论。跨模型协作时，把关键约束和验法分别放进任务的 `constraints` 和 `checks`，只传本次需要、允许共享的内容。

## 怎么知道上次的错误有没有再犯

测试入口自动标记失败和恢复。若我漏了原来的要求，哪怕当场改好了，也会在本项目记下脱敏后的问题和核对办法。你临时换了需求，不算我返工。记录仅限使用本项目约定的工作，不扫描聊天历史。

现在按需复盘。你可以说“看看最近有哪些返工”。同类问题在另一个任务中再次出现时，我也会核对这个问题。运行 `node scripts/learn.mjs report` 只查看待办，不会触发定时任务。详见 [记录与复盘](LEARNING.md)。

## 怎样让不同助手分工

可以直接说“你来修，另一个助手只查反例。先别把代码发到外面”。没有合适的独立助手时会说明限制。要交换同一版本的材料，见 [跨 AI 协作指南](COLLABORATION.md)。

需要在多个已配置模型中自动选择时，见 [调度与费用](DISPATCH.md)。运行 `node scripts/dispatch.mjs --demo` 可离线看一次起草和复核。平常在本项目聊天不会自动发起计费请求。

## 做到一半，下次怎么接上

长任务在阶段切换、暂停或准备压缩时，由助手主动更新目标、限制、证据和下一步。下次可以直接说“继续上次的报表提速”。同时有好几个任务时，给个名字就能缩小范围。

| 信息 | 位置 | 生命周期 |
| --- | --- | --- |
| 默认工作习惯 | [AGENTS.md](AGENTS.md) | 每轮遵守，改变惯例时更新 |
| 适合团队共享的架构、决策和故障经验 | [项目知识库](knowledge/README.md) | 留依据和失效条件，复用前核对现状 |
| 正在做的任务 | `.harness/tasks/<id>.md` | 按需建立，更新同一份，完成后移到 `.harness/closed/` |
| 可复用的项目事实、稳定偏好 | `.harness/memory/<topic>.md` | 接手、发现变化和交付前按需核对，部分过时就原地纠正 |

助手只整理当前工作涉及的主题，合并重复记录。整条失效时，用 `-Retire` 把原文移入 `.harness/closed/memory/`，默认检索不再返回。没有按天数删除的后台任务。用户明确要求忘记时，按指定范围清除对应内容和副本。

比如“报表导出的日期以后都按北京时间写”适合记住。“这次客户要英文”只影响这次。你也可以问“这个项目记了哪些偏好”，或说“忘掉报表日期那条”。这些是当前目录里的 Markdown 文件，客户端自带的记忆开关保持原样。

笔记按需读取，默认由 `.harness/.gitignore` 排除在普通 Git 新增之外。它们是本地明文，不能存口令和私密材料。命令或发布意图写进交接后，接手时仍要按最新要求核对。

## 检查这套约定

在项目根目录用 PowerShell 7 运行。完整测试另用 Node.js 和 Git，已在 Node 24 验证，无需 npm 安装依赖。发布测试只使用临时的本地 Git 仓库。

```powershell
# 先列出标题，具体内容按需查看
./scripts/Get-HarnessContext.ps1
./scripts/Get-HarnessContext.ps1 -Kind memory
./scripts/Find-HarnessKnowledge.ps1 -Query '复核编号'

# 核对实际加载的指令和技能，再跑隔离的回归测试
./tests/Run.ps1
```

[记录检索](scripts/Get-HarnessContext.ps1) 只看本项目的任务和记忆。指定 `-Kind tasks` 只看未完成的任务。首行用 `# 简短标题`，含前缀最多 120 个 UTF-16 代码单元。缺少标题或标题太长时，列表只显示提示，保留后面记录的位置。

[测试入口](tests/Run.ps1) 加 `-Offline` 可跳过真实 Codex 清单检查，保留本地回归测试。只查配置用 [Test-Harness.ps1](scripts/Test-Harness.ps1)。它检查共享规则的导入、文档中的本地行内链接、Codex 入口出现次数，以及技能清单指向的实际文件。它不判断具体问题有没有选对技能。改提示词或技能时，在隔离副本里用自然说法试一次，再换一种说法，并试一个容易误判的反例。

用 [行为评估](evals/README.md) 查看真实请求和判定标准。可以拿“只给我排查顺序”和“直接告诉我少了哪一行”做一组对照，检查助手会不会一律交计划。跨会话的记忆行为可用 M01 到 M04 连续检查。

技能入口检查还会核对名称长度、连字符、重复字段和描述上限，参照 [Agent Skills 规范](https://agentskills.io/specification)和[参考校验器](https://github.com/agentskills/agentskills/blob/main/skills-ref/src/skills_ref/validator.py)。支持仓库常用的简明写法，复杂 YAML 仍需用目标客户端验证。

维护者可单独启用[开源同步](PUBLISH.md)。从本项目调用通用工具、读取记忆、运行测试或更新本地笔记都不会自行推送。

## 哪些做法来自哪里

- 界面设计参考 [Anthropic 的前端技能](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) 和 [Vercel 的界面检查表](https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/references/command.md)。代码取舍参考 [Google 的代码评审指南](https://github.com/google/eng-practices/blob/master/review/reviewer/looking-for.md)，重点看复杂度、命名、测试和项目一致性。
- 保留作者语气参考 [Humanizer](https://github.com/blader/humanizer/blob/main/SKILL.md)，中文说明参考 [中文技术文档规范](https://github.com/ruanyf/document-style-guide/blob/master/docs/text.md)。学术写作参考 [Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/scientific-writing/SKILL.md) 中对证据和不确定性的处理。

- 整理意图时参考了 pstack 的 [sharpen](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/sharpen/SKILL.md)、[提示词写法](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-help/references/prompting.md) 和 [reframe](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/reframe/SKILL.md)。这些参考文件不需要复制到本项目才能使用。
- 交接参考了 [pstack 的暂停流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/pause-safely.md)、[接手流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/session-pickup.md) 和 [OpenAI 长任务计划](https://developers.openai.com/cookbook/articles/codex_exec_plans)。采用可恢复的记录，不默认提交未完成代码。
- 上下文取舍参考了 [Anthropic 的上下文管理实践](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) 和 [GitHub 上的上下文压缩技能](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/blob/main/skills/context-compression/SKILL.md)。只更新变动部分，保留决定、证据位置和未完成项。
- 项目记忆参考了 [记忆系统的选择](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/blob/main/skills/memory-systems/SKILL.md) 和插件 `continual-learning/agents/agents-memory-updater.md` 的去重、纠正规则。这里不扫描个人历史，也不依赖 [Codex 自带记忆](https://developers.openai.com/codex/memories/)。
- 排错和验证参考了 [Superpowers 的排错步骤](https://github.com/obra/superpowers/blob/main/skills/systematic-debugging/SKILL.md)、[GitHub Spec Kit 的回归测试要求](https://github.com/github/spec-kit/blob/main/AGENTS.md)、[pstack 的评估流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/eval.md) 和插件 `cursor-team-kit/skills/verify-this/SKILL.md`。
- 中文写作参考了 [unslop](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/unslop/SKILL.md) 和 [technical-writing](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/technical-writing/SKILL.md)。保留具体信息、作者口吻和读者需要的细节，英文句长和标点规则不硬套。
- 文件布局采用 [Codex 本地技能约定](https://developers.openai.com/codex/skills/) 和 [OpenAI 的项目指令写法](https://openai.com/index/harness-engineering/)。仅在主动运行安装命令时创建用户级入口，源插件保持原样。
