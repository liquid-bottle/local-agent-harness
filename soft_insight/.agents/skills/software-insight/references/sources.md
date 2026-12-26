# 方法来源与复用边界

分册可以离线使用。原项目有同类流程或平台时，沿用现成工具和口径。下面区分改编的模板、借鉴的方法与本地样例。

## 重新编排的模板

以下文件根据 [Product on Purpose / PM Skills](https://github.com/product-on-purpose/pm-skills/tree/aef06920755264927775ebe3524e5d40d3454223) 的模板改编。各文件标注了上游版本、改动和[Apache-2.0 许可](../assets/pm-skills-LICENSE.txt)。

| 本地材料 | 上游内容和调整 |
| --- | --- |
| [发现记录](../assets/finding.md) | [访谈综合](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/discover-interview-synthesis/references/TEMPLATE.md)的参与者与主题证据，合并[调查分析](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/measure-survey-analysis/references/TEMPLATE.md)的偏差、反例与未覆盖项。用脱敏编号代替原始引语 |
| [口径单](../assets/metric.md) | [采集规范](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/measure-instrumentation-spec/references/TEMPLATE.md)的业务问题、事件触发与隐私项，增加分母、窗口和离线核对 |
| [实验记录](../assets/experiment.md) | [实验结果](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/measure-experiment-results/references/TEMPLATE.md)的假设、主要指标、保护条件和未知项。补充数据质量与分组偏差 |

## 借鉴的方法

- [PM Skills 机会树](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/define-opportunity-tree/references/TEMPLATE.md)按结果、障碍、解法和验证逐层追溯。保留影响决策的分支，证据不足时允许暂缓。
- [GOV.UK 效果评估](https://www.gov.uk/service-manual/measuring-success/measuring-the-success-of-your-service)把行为数据、支持记录和可用性研究放在一起解释。一次观察不能外推整个用户群。
- [GrowthBook 漏斗指标](https://github.com/growthbook/growthbook/blob/4ec5b24dbf891c86e959e79a9dd8ac0299a09875/docs/app/metrics/funnel.mdx)帮助区分有序步骤、固定起点分母和逐步流失。相邻转化率单列，不假定项目已购买或启用该功能。
- [GrowthBook 实验健康检查](https://github.com/growthbook/growthbook/blob/4ec5b24dbf891c86e959e79a9dd8ac0299a09875/docs/app/experiment-results.mdx#L169-L224)用于检查样本分配、实验前偏差和交叉曝光。保护指标与提前查看的处理参考 [Microsoft ExP](https://www.microsoft.com/en-us/research/group/experimentation-platform-exp/articles/) 的 Patterns of Trustworthy Experimentation 系列中实验前和实验中两篇。具体检验方法和阈值以项目分析方案为准。

离线复算脚本和工作坊数据是本项目自编的有限示例，不包含上游运行时代码，不连接外部服务。
