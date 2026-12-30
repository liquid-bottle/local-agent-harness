# Local Agent Harness

在多个项目中共用 AI 助手的工作方法，每个项目单独保存进度、约定和返工经验。面向使用中文的开发者和写作者。规则是 Markdown，工具用 PowerShell 和 Node.js 编写。

[现有功能与新增建议](FEATURES.md)列出了每项能力的入口、启用条件和验证方式。常见任务可以直接复用[资料对比](prompts/compare-evidence.md)、[局部修改](prompts/scoped-change.md)、[笔记成稿](prompts/rewrite.md)和[视觉改版](prompts/visual-brief.md)四份提示。

网页、演示和文档各有[设计与验收方法](HARNESS.md#怎样做一套有辨识度的成品)。从一场印刷课的报名体验，可以看出[怎样判断一件作品已经做完](knowledge/decision/delivery-quality.md)。

比如周报要求工单号保留前导零，某一份需要英文。下次接手时，助手仍应保留 `0042`，语言则按新任务决定。项目换了时区就更新原来的约定，工具下线就把失效的说明移出检索。可以用[四次独立对话](evals/README.md#跨会话检查记忆)试试这个过程。

## 先在本地试用

在通用 Harness 目录打开 PowerShell。完整仓库中这里是 `harness/`。建议使用 PowerShell 7.4 或更高版本、Node.js 24 和 Git。无需安装 npm 依赖，也不用提供模型密钥。

```powershell
./scripts/Test-Harness.ps1 -Offline
node scripts/dispatch.mjs --demo
./tests/Run.ps1 -Offline -NoRecord
```

第一条核对规则、技能入口和文档链接。第二条演示如何发现报表中一行重复、一行缺失。把 `--demo` 换成 `--demo-refine` 可看复核意见如何用于修订。两个演示都用预设回答。第三条运行本地回归。只想了解方法，可以从[工作约定](AGENTS.md)读起。

## 按任务使用独立的 Harness

直接说目标，[软件项目入口](.agents/skills/software-project/SKILL.md)按交付物选择。只查用户反馈和产品效果时读洞察。决定做哪些功能、怎样交互时读需求。给出明确要求要实现、验收或评估发布时读工程。多项任务分阶段交接，只要方案时到方案为止。

例如“分析这些工单，判断要不要再做导出中心”先从洞察提取障碍、反例和证据限制，再由需求阶段比较方案。直接说“导出按钮找不到，要不要新做一个页面”时只需需求分析。说“给订单列表加导出，保留筛选条件”就直接开发。

写英文论文时，直接说“根据这张表写 Results，只用附件，给我一段英文”。[写作入口](.agents/skills/write-paper/SKILL.md)会读取 `paper_en`，按需核对论证、英文表达、数据与引文。英文期刊整稿先用目标期刊的 LaTeX 模板编译，交源码和 PDF。要写审稿回复，交代哪些修改已经完成。普通邮件翻译或解释他人论文不启动写作流程。

完整仓库中，`harness/`、`soft_req/`、`soft_dev/`、`soft_insight/`、`paper_en/` 位于同一级。每份可以单独使用。使用其他位置时，在通用目录中新建不提交的 `harnesses.local.json`，只填写需要更改的项。路径用绝对路径，可用正斜杠。

```json
{
  "soft_req": "<需求分析目录>",
  "soft_dev": "<软件工程目录>",
  "soft_insight": "<产品洞察目录>",
  "paper_en": "<英文论文写作目录>"
}
```

目标项目 `.agents/skills/` 中已有的 `software-requirements`、`software-engineering`、`software-insight` 和 `english-paper` 分别优先。在项目根用 `node "$H/scripts/resolve-skill.mjs" soft_insight` 核对实际来源。需求、工程和英文论文分别换用 `soft_req`、`soft_dev` 和 `paper_en`。这里的 `$H` 是通用 Harness 的根目录。解析工具只读指定的单个入口，任务意图由助手按规则判断。

用 `node "$H/scripts/resolve-skill.mjs" --list` 查看已登记的名称。这条命令不读本机配置或技能正文。指定名称后才核对入口。项目根可以有别名，根目录下的技能路径和独立来源须使用真实目录与普通文件。入口损坏时会报错，不会自动换版。

## 让 Codex 在其他项目中使用

先查看[入口模板](templates/CodexGlobal.md)。确定要让当前用户的 Codex 读取这些规则后，把仓库放在长期保留的位置。以下命令适用于已经初始化 Codex 用户目录的环境。

```powershell
# 在通用 Harness 目录执行
[IO.Directory]::CreateDirectory((Join-Path $HOME '.agents/skills')) | Out-Null
./scripts/Install-Harness.ps1
./scripts/Install-Harness.ps1 -Check
```

安装脚本在 Codex 用户目录创建 `AGENTS.md`，并把 `~/.agents/skills/harness` 联接到本仓库的技能目录。已有其他指令或同名入口时会停止。保留现有配置，核对模板后自行合并。安装后的指令引用本地仓库，更新代码前请检查变更。

在目标项目新开对话即可。项目自己的约定优先。若已安装 Codex CLI，可在本仓库运行 `./tests/Test-HarnessProjects.ps1 -WithCodex`，用两个临时目录验证加载和隔离。其他客户端可按[协作指南](COLLABORATION.md)使用各自的项目入口。

## 哪些内容会保留

| 项目内的位置 | 用途 |
| --- | --- |
| `.harness/memory/` | 经核实、能影响后续工作的约定和事实 |
| `.harness/tasks/` | 长任务的当前状态、验证证据和下一步 |
| `.harness/closed/` | 已完成的任务，子目录 `memory/` 保存停用的记忆 |
| `.harness/learning/` | 脱敏后的失败案例和复盘记录 |

助手在工作期间按需维护这些文件。没有常驻进程，不扫描聊天历史。笔记是本地明文，目录隔离不能代替系统权限。请勿在笔记中保存密钥或个人资料。发布前仍需检查 Git 暂存区，忽略规则对已跟踪的文件无效。

## 继续阅读

- [使用与维护](HARNESS.md)涵盖任务澄清、按领域选择风格、交接和卸载。
- [多模型调度](DISPATCH.md)说明复核、调用预算和数据范围。示例模型默认禁用，真实请求需另外配置和授权。
- [记录与复盘](LEARNING.md)介绍如何用失败样本和对照题验证规则改动，默认不设置定时任务。
- [开源同步](PUBLISH.md)介绍如何筛选公开文件、先看差异再推送。默认关闭，安装共享技能不会启用发布。
- [知识库](knowledge/README.md)提供架构、技术决策和故障记录的写法。

采用 [MIT 许可证](LICENSE)。
