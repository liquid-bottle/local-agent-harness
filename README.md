# Local Agent Harness

三个可以独立使用的 Harness。通用入口根据本次任务选择需要的材料。需求决定产品该做什么，工程负责怎样实现和验证。

| 从哪里开始 | 适合的任务 | 试着这样说 |
| --- | --- | --- |
| [harness · 通用工作方法](harness/README.md) | 理解目标、选择技能、保持项目隔离、检查交付 | 帮我接手这个项目，先确认上次做到哪里。 |
| [soft_req · 软件需求分析](soft_req/README.md) | 产品定位、功能盘点、优先级、业务规则和验收 | 现有入口找不到，要不要再做一个导出中心？ |
| [soft_dev · 软件工程](soft_dev/README.md) | 架构、复用、迭代开发、前后端、测试、迁移和发布 | 实现订单导出，保留筛选、顺序和编号，补回归测试。 |

## 日常怎样使用

使用通用入口时直接描述目标。只要需求建议就停在需求。功能已经明确就直接开发。两者都要时，先给出范围、排除项和验收条件，再依照用户要求设计或实现。仅做翻译等无关工作不会要求读两套软件资料。

例如“先确定工作坊报名工具的最小范围，再做出可演示版本”。[需求侧](soft_req/examples/workshop.md)写清在争最后一个名额和断网时参与者应该看到什么。[工程侧](soft_dev/examples/workshop/README.md)沿用 A1 至 A4，展示从页面、存储到测试的实现。交接只靠验收条件，两份目录都能单独拿走。

## 在本机接入

先在仓库根目录使用 PowerShell 7 和 Node.js 24 试用。完整回归还需 Git。

```powershell
./scripts/Test-Harness.ps1 -Offline
node scripts/dispatch.mjs --demo
./tests/Run.ps1 -Offline -NoRecord
```

要让 Codex 在其他项目中也能按需选择，先看[安装说明](harness/README.md)和[全局指令模板](harness/templates/CodexGlobal.md)。在已经初始化 Codex 用户目录的环境下，保留这三个目录的相对位置，在仓库根运行以下命令。

```powershell
[IO.Directory]::CreateDirectory((Join-Path $HOME '.agents/skills')) | Out-Null
./scripts/Install-Harness.ps1
./scripts/Install-Harness.ps1 -Check
```

安装器只连接通用入口，遇到已有的不同配置会停止。新会话中，[按需选择规则](harness/.agents/skills/software-project/SKILL.md)会优先使用目标项目自带的对应技能。三份目录分开放时可以在通用目录指定独立路径。只想使用一套可直接按表格中的分册说明操作。

## 从原来的单目录版本升级

通用文件已迁到 `harness/`，原来位于根目录的安装、检查、演示和测试命令仍可使用。手动引用的通用脚本和技能路径请在原相对路径前加 `harness/`。若用户级指令或技能联接原本指向此 Git 副本的根目录，先按[维护说明](harness/HARNESS.md)核对旧指令和联接，再把通用根改为其中的 `harness/`，保留自定义内容。没有更改位置的独立安装无需迁移。

每套工具只在目标项目保存自己的工作记录，不需要在目录之间复制项目资料。新增同级工具时，保留独立说明、技能、示例与检查。若需要自动选择，再添加明确的适用条件和反例。维护者可参阅[公开同步流程](harness/PUBLISH.md)。

[MIT 许可](LICENSE)。改编材料的出处和许可分别见[需求来源](soft_req/.agents/skills/software-requirements/references/sources.md)和[工程来源](soft_dev/.agents/skills/software-engineering/references/sources.md)。
