# 软件工程 Harness

围绕已定功能做技术选型、架构设计、实现和验证。产品定位与功能取舍留给需求阶段。项目约定优先。

开发时先走一遍真实调用路径，优先复用现有能力。小修可以只改一行。多个入口遵守同一条业务规则时，让它只在一处维护。写入失败时核对实际状态，再决定能否重试。交付前从调用方重读差异，去掉没有当前用途的层次，保留必要的兼容与保护。

这是一份独立的中文 [Agent Skill](https://agentskills.io/specification)。模型从 [SKILL.md](.agents/skills/software-engineering/SKILL.md) 进入。迁移时保留整个 `software-engineering` 目录，里面的参考页和模板可以随入口一起使用。日常使用只需要能读 Markdown 的助手。安装脚本和运行示例用 Node.js 24，不依赖其他 Harness。

## 现在就用

**已用通用 Harness。** 新会话里直接描述要解决的开发问题。通用入口会按需读取这里的软件工程技能，不必点名。普通写作、翻译和仅改文案的任务沿用原流程。只有需求分析时不会启动工程流程。直接给出明确的开发任务即可独立使用，无需先写需求文档。

**独立使用。** 只想临时试用时，让助手读取本目录的 `.agents/skills/software-engineering/SKILL.md`，工作目录仍用目标项目根。要长期放进一个项目，可在本目录打开 PowerShell。完整仓库中这里是 `soft_dev/`，独立下载时就是软件工程目录。把示例目标换成实际项目根目录。

```powershell
$project = Read-Host '输入已有项目根目录的绝对路径'
node ./scripts/install.mjs "$project"
node ./scripts/install.mjs "$project" --apply
```

第一条 Node 命令预览，第二条执行。脚本只复制技能，不改项目的 `AGENTS.md`、全局设置或依赖。若同名技能已存在，内容一致就跳过，有差异就停止。没有 Node.js 时可将 `.agents/skills/software-engineering/` 整个目录复制到目标项目的 `.agents/skills/` 下。两种方式都得到一个本地副本，后续修改互不传播。

在支持该技能的客户端新开会话，直接用 `$software-engineering` 指定。支持项目指令的工具也可以在已有 `AGENTS.md` 中合入下面这句，保留其他约定。

> 软件开发、选型和评审时，按需读取 `.agents/skills/software-engineering/SKILL.md`。本项目已有约定优先。

客户端能否自动选择技能取决于其配置。可先问“只读当前项目，说明你实际读取的工程入口，以及一条能验证核心行为的命令和出处”。没有加载时直接指明文件。已采用 [skills CLI](https://github.com/vercel-labs/skills/blob/cf40f6eb937e8ec9212250622e95d59b276f6802/docs/commands.md) 的团队也能用 `skills add . --list` 在本目录查看可用技能。

## 三种请求

| 当你想做什么 | 可以直接这样说 |
| --- | --- |
| 启动新项目 | `$software-engineering 实现工作坊报名，只有一个名额，两人同时提交必须只有一人成功，刷新可查，不接支付。` |
| 接手已有代码 | `$software-engineering 搜索时旧请求偶尔盖掉新结果。复用项目现有请求层，修好并验证乱序和失败恢复。` |
| 只需判断 | `$software-engineering 两处金额展示很像，判断应该共享哪一部分。给出具体调用方和反例，先别改代码。` |

## 遇到什么再读什么

| 工作 | 重点 | 需要留档时可用 |
| --- | --- | --- |
| [敏捷交付](.agents/skills/software-engineering/references/delivery.md) | 找第一项能演示的结果，安排反馈和范围变化 | [迭代卡](.agents/skills/software-engineering/assets/change.md) |
| [架构](.agents/skills/software-engineering/references/architecture.md) 与 [工程原则](.agents/skills/software-engineering/references/reuse.md) | 模块权责、数据归属、依赖约束、复用与抽象 | [项目地图](.agents/skills/software-engineering/assets/project.md) 和 [架构决策](.agents/skills/software-engineering/assets/decision.md) |
| [前端](.agents/skills/software-engineering/references/frontend.md) 与 [后端](.agents/skills/software-engineering/references/backend.md) | 状态、交互、可访问性、契约、幂等与并发 | 沿用项目已有的设计系统和接口定义 |
| [数据演进](.agents/skills/software-engineering/references/data.md) 与 [运行](.agents/skills/software-engineering/references/operations.md) | 混合版本、对账、持续集成、观测和回退 | [迁移与发布检查](.agents/skills/software-engineering/assets/rollout.md) |
| [测试与评审](.agents/skills/software-engineering/references/verification.md) 和 [安全](.agents/skills/software-engineering/references/security.md) | 真实入口、失败副作用、权限隔离、可复现缺陷 | 测试、现有评审记录或简短的证据表 |
| [独立验收](.agents/skills/software-engineering/references/qa.md) | “逐条检查原始要求，只报问题，不修” | [验收证据](.agents/skills/software-engineering/assets/qa.md)，分开记录覆盖范围与实测结果 |
| [性能](.agents/skills/software-engineering/references/performance.md) | “导出变慢，先定位最耗时的一步” | 同条件基线、剖析位置、正确性对照和复测 |
| [发布评估](.agents/skills/software-engineering/references/release.md) | “这个版本今天能上吗？先别发布” | [上线判断](.agents/skills/software-engineering/assets/release.md)，标出阻断项、缺失证据与恢复条件 |

入口和参考页都可以离线阅读。迭代卡改写自 GitHub Spec Kit，架构决策改写自 MADR。项目里若已有等效流程，优先补到原处。[来源、取舍与许可](.agents/skills/software-engineering/references/sources.md) 列出了改写范围和依据。

## 看一次真实用法

- [一场工作坊，一个名额](examples/workshop/README.md) 从用户故事追到页面、HTTP、SQLite 和回归测试。两个本地地址模拟两个账号。可试抢名额和丢失响应后的恢复。
- [接手 Spring PetClinic](examples/petclinic.md) 展示怎样从固定提交的入口、模板和测试判断功能已经存在，避免重复实现。

在本 Harness 根目录，用 Node.js 24 运行下列命令。第一条执行离线回归，第二条启动示例。看到两个地址后分别打开，用 Ctrl+C 退出。

```sh
node --test
node examples/workshop/start.mjs
```

维护入口见 [AGENTS.md](AGENTS.md)。[自然请求评测](evals/README.md) 用来验证提示实际改变了什么。实际运行记录保留在本地。

如需只带走技能，在本目录用 PowerShell 打包。压缩包不含测试、演示、项目记录或本机配置。

```powershell
[IO.Directory]::CreateDirectory((Join-Path $PWD 'dist')) | Out-Null
Compress-Archive -LiteralPath .agents/skills/software-engineering -DestinationPath dist/software-engineering.zip
```
