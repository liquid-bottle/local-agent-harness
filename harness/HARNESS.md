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
& "$H/scripts/Get-HarnessContext.ps1" -Titles -Kind memory -Limit 6
node "$H/scripts/learn.mjs" report
```

只浏览标题时用 `-Titles`，可按 `-Kind` 限定任务或记忆。需要下一页时，沿用同一条件，把末条的 `NextSkip` 传给 `-Skip`。默认标题清单过长时也会给出续查命令。增删记录后从头查。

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

比较材料时先查分母、统计范围和时点。只改指定部分时同时选一个不能变的对照。把笔记写成稿时，先保住事实和承诺的分寸。有视觉要求时，先想清楚哪些内容值得人停下来看，再借鉴同类成品的表达。四种做法分别见[同口径比较](prompts/compare-evidence.md)、[局部修改](prompts/scoped-change.md)、[笔记成稿](prompts/rewrite.md)和[视觉工作提示](prompts/visual-brief.md)。每次只取需要的那一份。

## 同样是简洁，不同工作怎么取舍

有指定模板、品牌或原稿时，先找一份最接近的成品作参照。没有现成样本时，按使用场景选一种合适的做法。常规取舍我直接定，只有选错会明显影响结果、又找不到依据时才问。

| 工作 | 怎么取舍 | 交付前看什么 |
| --- | --- | --- |
| 前端 | 对账页保留并排比较的列，弱化低频操作。作品集可以用大图和鲜明的字体，让作品成为视觉中心 | 对账出错后能否原位继续？手机上能否看清主图并进入详情？ |
| 代码 | 先读相近实现、调用方和测试。简单分支能说清的逻辑就地写清。多处必须同步变化的业务规则集中维护。注释解释不明显的约束 | 换个人能否看出数据在哪里变了？空值、合法的零、失败路径和已有接口是否仍符合约定？ |
| 文字 | 同一件事，给同事说明下一步，给客户写清影响和恢复时间。个人文章中有辨识度的说法尽量留下 | 作者会这样说吗？有没有把“预计”写成承诺，或为显得具体而编数字？ |
| 论文 | 结果段交代样本和观察值，讨论段解释局限。英文稿按目标刊物和本领域的常用术语写。图表从原始数据复算 | 引用是否真的支持这句话？观察到相关性时有没有擅自写成因果？ |

比如给科研项目做可视化页面，前端负责交互和阅读顺序，代码负责可维护性，论文标准约束坐标、单位、数据来源和结论。跨模型协作时，把关键约束和验法分别放进任务的 `constraints` 和 `checks`，只传本次需要、允许共享的内容。

## 英文论文怎样写到证据允许的位置

直接在论文项目里说要交付什么。比如“按表 2 写一段英文结果，给出实际分母，保留引文键。讨论另列，只写作者能解释的部分”。[写作分册入口](.agents/skills/write-paper/SKILL.md)优先读取该项目的 `english-paper`。想核实当前版本，从项目根运行 `node "$H/scripts/resolve-skill.mjs" paper_en`，首行就是实际入口。

英文期刊整稿先核实刊名、文章类型和初投或返修要求。按该刊模板编译 LaTeX，核对文献、交叉引用与页面，交可复编源码和 PDF。尚未定刊时保留可迁移的稿件，说明还缺哪项期刊核对。

“只改语法”保留原有判断。“重写摘要”可重排重点，数字和限定条件仍回查原表。“只列审稿人希望补的证据”停在问题清单。如果交付是软件实验的论文，先处理文字。确实还要更改系统或重跑程序时，按许可另行验证。

分册可单独用。它的离线工具能比对数字、出现次数、常见引文键和指定术语，不判断文献能否支撑结论。作者原件、底稿、审稿信和项目记忆都留在论文项目里。

## 怎样做一套有辨识度的成品

在一家剧院挑选座位，最让人犹豫的常常是坐在那里到底能看见多少舞台。用一张对应座位的实拍图，标明会挡住视线的栏杆，比一句“沉浸式观演”有用。手里只有座位图，就如实标出已知的遮挡范围。别拿一张漂亮的全景冒充那个座位的视野。

同一家剧院，售票页、节目册和入场券要认得出是一家，拿到手却各有用处。

| 成品 | 要解决的事 | 哪个细节暴露了问题 |
| --- | --- | --- |
| 售票页 | 挑到位置合适、价格能接受的座位 | 从确认页返回，刚才选的场次和座位都丢了 |
| 节目册 | 让读者在开演前认识这部戏，散场后还能查到演职人员 | 翻过几页，才发现每张剧照都配着同一句宣传语 |
| 入场券 | 在人群中迅速找到入口、排号和座位 | 把票存到手机，才发现必须联网才能查到入口 |

[视觉设计技能](.agents/skills/design-pages/SKILL.md)按需使用，保留原稿、品牌和本次委托的范围。更多取舍见[已有设计 Harness 的做法与实测](knowledge/decision/delivery-quality.md)。

### 怎样检查阅读体验

先用一段真实正文和一处容易看错的数据试排。连续读两段，眼睛在换行时是否需要回头找？临时遮住装饰，标题与正文的关系还清楚吗？正文先靠字体、段落和留白组织。文档默认不用装饰性色条。需要标出选中、错误或变化时，文字本身也要说清状态。

网页分别检查[文字放大](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)与[窄屏重排](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)。软件沿用[平台的字号层次](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography)，确认放大后读数、输入和按钮都还在。投影先看最后一排要读的证据。导出 PDF 后，核对放大后的字形与复制得到的文字。

**演示怎样安排画面。** 讲一件修复过的瓷器，可以先让观众看整件器物，猜接缝在哪里。下一页放大口沿，让大家沿着纹样找接缝。讲者备注写清判断依据和修复记录的出处。如果是给修复师比较方案，两张局部照片就该在同一页，方向、比例和拍摄条件要能对照。缺少尺度依据时别从照片推断裂缝宽度。

这种取舍参考了 [Frontend Slides 对现场讲解与独立阅读的区分](https://github.com/zarazhangrui/frontend-slides/blob/main/SKILL.md)、[归藏对图片上文字位置和讲者备注的处理](https://github.com/op7418/guizang-ppt-skill/blob/main/SKILL.md)和 [Academic PPTX 对论点与证据的安排](https://github.com/Gabberflast/academic-pptx-skill/blob/main/SKILL.md)。前两份主要做网页幻灯片。需要编辑的演示保留原生文字、图表和独立图片，放映时核对中文字形与裁切。

**文档怎样排、怎样改。** [中文文档的版式与交付](prompts/print-layout.md)给出了 A4 报告、A5 手册和屏幕阅读的取舍，以及 Word 段落样式的试排值。同样是五号字，换成小开本可以先减少每行字数。短节接排，比较最密的一页和两节交界处。指定模板、装订和大字阅读需要优先。

例如一份需要每周续写的简报，在副本里把一个品名改成两行，再插入记录，让表格跨页。若第二行只露出一半，查固定行高。若下一页没列名，查表头设置和表内的手动分页符。改好源稿，再导出干净的一版，重开核对实际字形、内容和分页。

可在目标项目根做只读预检。下例中的文件名换成本项目已有成品。先在 Harness 根设置 `$H = $PWD.ProviderPath`，再切换到目标项目。

```powershell
& "$H/scripts/Test-HarnessDesign.ps1" -Foreground '#777777' -Background '#FFFFFF'
& "$H/scripts/Test-HarnessDesign.ps1" -Path 'output/report.docx'
& "$H/scripts/Test-HarnessDesign.ps1" -Path 'output/report.pdf' -TextSample '总计','0042','12 kg'
& "$H/scripts/Test-HarnessDesign.ps1" -Path 'output/brief.pptx' -MinSlidePt 18
```

- 第一个组合约为 4.48∶1，不能四舍五入成 4.5 让普通网页文字通过。工具只接受两个不透明的六位十六进制色值。照片和半透明层要检查实际合成后的最差位置。
- DOCX 只读主文档中直接声明的设置。`Sections` 按节列出纸张、页边和装订线毫米数，未声明的尺寸留空。`Tables` 给出表号、直接行数、从首行连续设置的表头行数、固定高度行号和单元格段落里的手动分页数。行号从 1 开始。样式继承、修订和内容控件可能影响结果。短表没有重复表头不一定有问题。页数留空，实际换行和页数以渲染为准。
- PDF 依赖 Poppler 的 `pdftotext`。逐页列出宽高（毫米）、空文本层、疑似替换字符和文字超界。可选 `-TextSample` 最多 12 个短语，每个最多 256 个字符。`TextChecks` 只按序号返回匹配页码，在同一文字块内忽略空白、区分大小写。找不到时核对文字块、扫描图和实际复制结果。它不做 OCR，也不能验证空格是否保留。
- 检查 PDF 时若装有 [pdffonts](https://manpages.debian.org/unstable/poppler-utils/pdffonts.1.en.html)，`FontReport.Entries` 列出字体名称、是否嵌入、是否为子集和显式 Unicode 映射。子集嵌入适合定稿。没有显式映射仍可能复制正确。`Status` 为 `checked` 时才汇总数量，`partial`、`failed` 或 `unavailable` 时打开阅读器的字体属性复核。
- PPTX 按文件里的放映顺序读 XML，提示显式小字号、未直接指定字号的文字和越界的顶层未旋转文字框。默认 18 pt 是复查起点。`LatinFonts` 和 `EastAsianFonts` 只列文本片段直接指定的字体。`check-east-asian-font` 提示有东亚文字依赖主题、继承或回退。切到目标设备放映，核对实际换行与遮挡。若要交接编辑，按[字体授权和嵌入选项](https://support.microsoft.com/en-gb/office/fonts/benefits-of-embedding-custom-fonts)确认对方改字后也能用。
- `NeedsVisualReview` 始终为真。命令成功只说明读取结束，仍须看每页的 `Flags`、实际成品与可访问性。环境缺少依赖时说明具体缺口。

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

### 哪些结论还可以沿用

只有少量文件会影响一项已经通过的检查时，把它们和检查名称一起留在任务里。例如本次已经查过金额及标题，输入分别是当前项目里的 `prices.csv` 和 `title.txt`。在当前项目根执行，文件必须已存在。

```powershell
$note = @{ Kind = 'tasks'; Id = 'quote'; Title = '报价单'; Body = '已核对合计与标题，等待终稿。' }
$inputs = @{ '价格合计' = 'prices.csv'; '标题内容' = 'title.txt' }
& "$H/scripts/Set-HarnessNote.ps1" @note -Evidence $inputs
& "$H/scripts/Get-HarnessContext.ps1" -Kind tasks -Id quote
& "$H/scripts/Get-HarnessContext.ps1" -Kind tasks -Id quote -CheckEvidence
```

读取正文会标出需重验的项。`-CheckEvidence` 单独列出 `changed`、`missing`、`unavailable` 或 `unchanged`。没有快照时为 `untracked`。只改价格表，标题输入未变，原价格合计需重验。文件内容相同也要考虑环境、远端数据和需求是否变化。

脚本在同一份任务笔记里保存检查名、相对路径和 SHA-256 摘要，不复制输入内容。最多 24 个文件引用，正文连同元数据最多 8000 个 UTF-16 单元。只选非敏感项目文件。更新前用 `-ForEdit` 读原文和版本，不把元数据注释粘回正文。`-Update -IfHash` 默认保留原快照，重验后再加 `-Evidence` 替换整组。确认已无需跟踪才加 `-ClearEvidence`。详见[交接](.agents/skills/context-handoff/SKILL.md)。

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

开发期间可先预览受影响的测试，去掉 `-List` 执行。参数只用于维护 Harness 本身。

```powershell
./tests/Run.ps1 -Changed 'scripts/Test-HarnessDesign.ps1','scripts/lib/outbound.mjs' -List
./tests/Run.ps1 -FromGit -List
```

`-Changed` 接受相对路径。`-FromGit` 读取当前工作树的暂存、未暂存和未跟踪文件，改名同时看新旧路径，不比较已提交的历史。未知路径、共享入口、空差异或 Git 不可用时回退全量。配置检查始终保留。交付时运行不带选择参数的完整入口，发布副本另跑全量离线检查。

[记录检索](scripts/Get-HarnessContext.ps1) 只看本项目的任务和记忆。指定 `-Kind tasks` 只看未完成的任务。首行用 `# 简短标题`，含前缀最多 120 个 UTF-16 代码单元。缺少标题或标题太长时，列表只显示提示，保留后面记录的位置。

[测试入口](tests/Run.ps1) 加 `-Offline` 可跳过真实 Codex 清单检查，保留本地回归测试。只查配置用 [Test-Harness.ps1](scripts/Test-Harness.ps1)。它检查共享规则的导入、文档中的本地行内链接、Codex 入口出现次数，以及技能清单指向的实际文件。它不判断具体问题有没有选对技能。改提示词或技能时，在隔离副本里用自然说法试一次，再换一种说法，并试一个容易误判的反例。

用 [行为评估](evals/README.md) 查看真实请求和判定标准。可以拿“只给我排查顺序”和“直接告诉我少了哪一行”做一组对照，检查助手会不会一律交计划。跨会话的记忆行为可用 M01 到 M04 连续检查。

技能入口检查还会核对名称长度、连字符、重复字段和描述上限，参照 [Agent Skills 规范](https://agentskills.io/specification)和[参考校验器](https://github.com/agentskills/agentskills/blob/main/skills-ref/src/skills_ref/validator.py)。支持仓库常用的简明写法，复杂 YAML 仍需用目标客户端验证。

维护者可单独启用[开源同步](PUBLISH.md)。从本项目调用通用工具、读取记忆、运行测试或更新本地笔记都不会自行推送。

## 哪些做法来自哪里

- 子目录约定参考 [OpenAI 的项目指令查找顺序](https://learn.chatgpt.com/docs/agent-configuration/agents-md)。技能校验与试用参考 [OpenAI 的示例校验器](https://github.com/openai/codex/blob/main/codex-rs/skills/src/assets/samples/skill-creator/scripts/quick_validate.py)、[技能评测](https://developers.openai.com/blog/eval-skills)和 [Google 的 skill-reach](https://github.com/google/skill-reach)。首次选用、最终到达与产物质量分别看。
- [Anthropic 的长任务实践](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)提醒交接时保住验收动作，[工具设计](https://www.anthropic.com/engineering/writing-tools-for-agents)用于标题分页。批量操作的部分失败参考 [Google AIP-234](https://google.aip.dev/234) 和 [ADK 的工具重试处理](https://github.com/google/adk-python/blob/main/src/google/adk/plugins/reflect_retry_tool_plugin.py)。这里只借用检查方法。

- 产品页可观察 [Apple 的产品展示](https://www.apple.com/macbook-air/)如何切换全景与细节。颜色含义参考 [Primer](https://github.com/primer/primitives/blob/main/DESIGN_TOKENS_GUIDE.md)、[Carbon](https://carbondesignsystem.com/elements/color/overview/) 和[数据图表用色](https://carbondesignsystem.com/data-visualization/color-palettes/)。网页对比度见 [WCAG 文字](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)、[非文字](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)和[计算方法](https://www.w3.org/WAI/WCAG22/Techniques/general/G18)。
- 演示的渲染检查参考 [Anthropic 的 PPTX 技能](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md)，阅读顺序参考 [Microsoft 的演示](https://support.microsoft.com/en-us/powerpoint/accessibility/video-create-slides-with-an-accessible-reading-order)。排版另看 [W3C 中文禁则](https://www.w3.org/TR/clreq/#prohibition_rules_for_line_start_end)、[PDF 阅读顺序](https://www.w3.org/WAI/WCAG22/Techniques/pdf/PDF3.html)和 [GOV.UK 的表格](https://design-system.service.gov.uk/components/table/)。英文期刊论文从目标期刊的作者页取 LaTeX 模板，例如 [PLOS ONE 的说明](https://journals.plos.org/plosone/s/latex)。
- 界面设计参考 [Anthropic 的前端技能](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) 和 [Vercel 的界面检查表](https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/references/command.md)。代码取舍参考 [Google 的代码评审指南](https://github.com/google/eng-practices/blob/master/review/reviewer/looking-for.md)，重点看复杂度、命名、测试和项目一致性。
- 保留作者语气参考 [Humanizer](https://github.com/blader/humanizer/blob/main/SKILL.md)，中文说明参考 [中文技术文档规范](https://github.com/ruanyf/document-style-guide/blob/master/docs/text.md)。学术写作参考 [Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/scientific-writing/SKILL.md) 中对证据和不确定性的处理。

- 整理意图时参考了 pstack 的 [sharpen](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/sharpen/SKILL.md)、[提示词写法](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-help/references/prompting.md) 和 [reframe](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/reframe/SKILL.md)。这些参考文件不需要复制到本项目才能使用。
- 交接参考了 [pstack 的暂停流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/pause-safely.md)、[接手流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/session-pickup.md) 和 [OpenAI 长任务计划](https://developers.openai.com/cookbook/articles/codex_exec_plans)。采用可恢复的记录，不默认提交未完成代码。
- 上下文取舍参考了 [Anthropic 的上下文管理实践](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) 和 [GitHub 上的上下文压缩技能](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/blob/main/skills/context-compression/SKILL.md)。只更新变动部分，保留决定、证据位置和未完成项。
- 项目记忆参考了 [记忆系统的选择](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/blob/main/skills/memory-systems/SKILL.md) 和插件 `continual-learning/agents/agents-memory-updater.md` 的去重、纠正规则。这里不扫描个人历史，也不依赖 [Codex 自带记忆](https://developers.openai.com/codex/memories/)。
- 排错和验证参考了 [Superpowers 的排错步骤](https://github.com/obra/superpowers/blob/main/skills/systematic-debugging/SKILL.md)、[GitHub Spec Kit 的回归测试要求](https://github.com/github/spec-kit/blob/main/AGENTS.md)、[pstack 的评估流程](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/poteto-mode/playbooks/eval.md) 和插件 `cursor-team-kit/skills/verify-this/SKILL.md`。
- 中文写作参考了 [unslop](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/unslop/SKILL.md) 和 [technical-writing](https://github.com/cursor/plugins/blob/dc596cc050ee187d0a3d67360e764e4c8238f543/pstack/skills/technical-writing/SKILL.md)。保留具体信息、作者口吻和读者需要的细节，英文句长和标点规则不硬套。
- 文件布局采用 [Codex 本地技能约定](https://developers.openai.com/codex/skills/) 和 [OpenAI 的项目指令写法](https://openai.com/index/harness-engineering/)。仅在主动运行安装命令时创建用户级入口，源插件保持原样。
