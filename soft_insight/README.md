# 软件产品洞察 Harness

把反馈和使用数据变成可检查的产品判断。一个问题可以直接从任一主题开始，最终给出证据、反例、适用范围与改判条件。项目还没有上线时可以分析替代方案、试用观察和公开竞品反馈。

## 怎样使用

使用通用 Harness 时，直接要求分析产品证据。单独使用时，让助手读取[洞察入口](.agents/skills/software-insight/SKILL.md)，保持目标项目为工作目录。也可以把完整的 `.agents/skills/software-insight/` 复制到项目自己的 `.agents/skills/`，已有同名目录先比较。支持 Agent Skills 的客户端可在新会话里使用 `$software-insight`。

| 直接这样问 | 入口会用到的主题 |
| --- | --- |
| 客服说导出需求很多，这批工单到底说明了什么？ | [反馈分析](.agents/skills/software-insight/references/feedback-analysis.md)与[访谈证据](.agents/skills/software-insight/references/user-research.md) |
| 还没有产品，能从这些竞品 Issues 中得出什么？ | [机会发现](.agents/skills/software-insight/references/opportunity-discovery.md) |
| 新用户变多，注册后真正完成任务的比例反而降了。 | [口径复核](.agents/skills/software-insight/references/metrics.md)与[路径和留存](.agents/skills/software-insight/references/product-analytics.md) |
| 这次改版值得保留吗？先看现有实验记录。 | [实验分析](.agents/skills/software-insight/references/experimentation.md)与[产品复盘](.agents/skills/software-insight/references/product-review.md) |

只做分析时停在建议。要求决定功能时，将脱敏证据、反例和限制带给需求阶段。已明确要修复的缺陷可带最小复现交给工程。无需安装其他 Harness。

## 试一次离线复算

[工作坊案例](examples/workshop.md)展示同一批观察为什么会得到三个不同数字。阅读不需要工具。使用 Node.js 24 时，可在本目录运行以下命令，无需 npm 依赖或模型密钥。

```sh
node .agents/skills/software-insight/scripts/outcomes.mjs examples/observations.json
node --test
```

脚本读取本地脱敏观察，不收集数据或连接分析平台。项目已有同口径报表时直接使用。见[来源和许可](.agents/skills/software-insight/references/sources.md)、[行为评测](evals/README.md)与[维护约定](AGENTS.md)。
