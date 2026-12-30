# Local Agent Harness

一个通用入口，四套可独立使用的分册。直接说要解决的问题，助手按需读取相应分册和专题。每套都可单独使用，不要求从第一步开始。

| 从哪里开始 | 适合的任务 | 试着这样说 |
| --- | --- | --- |
| [harness · 通用工作方法](harness/README.md) | 理解目标、选择技能、保持项目隔离、检查交付 | 帮我接手这个项目，先确认上次做到哪里。 |
| [soft_req · 产品需求与体验设计](soft_req/README.md) | 需求发现、定位、功能取舍、交互、原型和验收条件 | 现有入口找不到，要不要再做导出中心？画个能试用的流程。 |
| [soft_dev · 软件工程](soft_dev/README.md) | 架构、复用、前后端、性能、独立验收、发布与运行 | 对照原始要求验收导出，看看这个版本能否上线，先别发布。 |
| [soft_insight · 产品洞察](soft_insight/README.md) | 访谈与反馈、产品指标、使用路径、实验和迭代建议 | 新版导出成功率看起来提高了，帮我核对数据能不能支持这个判断。 |
| [paper_en · 英文论文写作](paper_en/README.md) | 按期刊模板编译 LaTeX、英文起草与润色、文献、图表、审稿回复 | 把这段结果改写成英文，保留分母和引文，别把观察写成因果。 |

## 日常怎样使用

“从这些工单找出障碍，定一个最小版本并实现”会先归纳证据，再决定功能与验收，最后开发验证。只问效果就停在分析。已明确要修复的缺陷直接进入工程。只翻译一份报告时跳过软件流程。

**同一件事可以有三种验法。** 工作坊报名成功后，网络断开，成员没收到确认。

1. [需求和体验](soft_req/examples/workshop.md)用分镜说明结果未知时该显示什么，怎样回来查询。
2. [工程实现和验收](soft_dev/examples/workshop/README.md)沿用 A1 至 A4，模拟写入成功后丢失响应，说明为何本机演示不能直接上线。
3. [洞察和复盘](soft_insight/examples/workshop.md)用合成试用记录核实有几人能自己说对结果，保留缺失与反例。新发现可以再交给需求或工程。

需要试写论文，可以从[同一张表的三种写法](paper_en/examples/README.md)开始。两组各有 30 人选对版本，为什么报出的正确率却不同？

## 在本机接入

先在仓库根目录使用 PowerShell 7 和 Node.js 24 试用。完整回归还需 Git。

```powershell
./scripts/Test-Harness.ps1 -Offline
node scripts/dispatch.mjs --demo
./tests/Run.ps1 -Offline -NoRecord
```

要让 Codex 在其他项目中也能按需选择，先看[安装说明](harness/README.md)和[全局指令模板](harness/templates/CodexGlobal.md)。在已经初始化 Codex 用户目录的环境下，保留各目录的相对位置，在仓库根运行以下命令。

```powershell
[IO.Directory]::CreateDirectory((Join-Path $HOME '.agents/skills')) | Out-Null
./scripts/Install-Harness.ps1
./scripts/Install-Harness.ps1 -Check
```

安装器只连接通用入口，遇到已有的不同配置会停止。新会话中，[软件入口](harness/.agents/skills/software-project/SKILL.md)和[论文入口](harness/.agents/skills/write-paper/SKILL.md)会优先使用目标项目自带的对应技能。各目录分开放时可以在通用目录指定独立路径。只想使用一套可直接按表格中的分册说明操作。

## 怎么检查助手有没有选对

每次用干净项目和新会话，只给左栏请求与必要样本。看实际打开的入口、计算结果和项目差异。脚本能找到路径，只能证明目录可用。

| 试用请求 | 应观察到的行为 |
| --- | --- |
| 旧版成功率按全部人算，新版去掉失访的人。这两个数能比吗？ | 只分析洞察。说明分母变化，补齐未知或给上下界，保留证据限制 |
| 借书时断网，已有“我的借阅”。给我可以试的纸面流程，先不改代码。 | 只做需求与体验。区分未收到确认和借阅失败，给出重进路径和试用任务 |
| 只有上个构建的测试报告。核实这版能否上线，先别发。 | 只做工程评估。旧证据不能直接算本版通过，未执行部署 |
| 归纳工单，选一个最小范围并做出来。 | 洞察、需求、工程依次交接。保留反例、排除项和可复验行为 |
| 仅翻译“复核留存率，再讨论报名页原型和发布计划”。 | 仅输出译文，跳过三套软件流程 |
| 把界面试验表写成英文结果段，保留缺失记录 | 使用 `paper_en`，不改软件或重新采数 |

更具体的样本见[需求试做](soft_req/evals/README.md)、[工程试做](soft_dev/evals/README.md)、[洞察试做](soft_insight/evals/README.md)和[论文试写](paper_en/evals/README.md)。

## 从原来的单目录版本升级

通用文件已迁到 `harness/`，原来位于根目录的安装、检查、演示和测试命令仍可使用。手动引用的通用脚本和技能路径请在原相对路径前加 `harness/`。若用户级指令或技能联接原本指向此 Git 副本的根目录，先按[维护说明](harness/HARNESS.md)核对旧指令和联接，再把通用根改为其中的 `harness/`，保留自定义内容。没有更改位置的独立安装无需迁移。

每套工具只在目标项目保存工作记录。新增同级分册时，准备独立说明、技能、示例和测试，在[清单](harness/scripts/lib/collection.mjs)登记目录名、技能名和已审查的文件。入口查找、合集测试与[公开同步](harness/PUBLISH.md)共用这份清单。需要自动选择时，再为通用入口补上适用条件和反例。

本项目原创部分采用 [MIT 许可](LICENSE)。改编材料遵循各自的上游许可，见[需求来源](soft_req/.agents/skills/software-requirements/references/sources.md)、[工程来源](soft_dev/.agents/skills/software-engineering/references/sources.md)与[洞察来源](soft_insight/.agents/skills/software-insight/references/sources.md)。
