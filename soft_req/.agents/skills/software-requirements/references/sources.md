# 复用说明

以下链接用于复查。日常分析不需要联网或安装这些工具。本目录保留适合从问题到业务验收的做法，优先沿用目标项目已经使用的格式。

| 来源 | 本目录怎样用 | 使用边界 |
| --- | --- | --- |
| GOV.UK [识别用户需求](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs) 与[编写用户故事](https://www.gov.uk/service-manual/agile-delivery/writing-user-stories) | 先看当前做法和问题，把具体建议与观察分开，再用角色、动作、目标和验收结果描述功能 | 公共服务情境中的方法可借用，个别服务的政策不移植 |
| GOV.UK [衡量服务效果](https://www.gov.uk/service-manual/measuring-success/how-to-set-performance-metrics-for-your-service) | 让效果指标对应假设，先找基线 | 示例指标仅是建议，不能充当实测值 |
| [GitHub Spec Kit 的功能规格](https://github.com/github/spec-kit/blob/571736d35db0f0611f2faf90bc0703f2eb632670/templates/spec-template.md) | [需求与验收](../assets/requirements.md)改编了按优先级安排可独立验证场景、边界与成功条件的做法 | 省去分支和命令要求，补上现有能力、保留项和未决内容。[MIT 许可](../assets/spec-kit-LICENSE.txt) |
| OpenSpec 的[变更提议](https://github.com/Fission-AI/OpenSpec/blob/4f1cfc7be541eb04ecb11f4356d2642bdf6c9d17/schemas/spec-driven/templates/proposal.md)、[规格差异](https://github.com/Fission-AI/OpenSpec/blob/4f1cfc7be541eb04ecb11f4356d2642bdf6c9d17/schemas/spec-driven/templates/spec.md)和[工作流定义](https://github.com/Fission-AI/OpenSpec/blob/4f1cfc7be541eb04ecb11f4356d2642bdf6c9d17/schemas/spec-driven/schema.yaml) | [功能变更单](../assets/change.md)改编了变更原因、能力增减和按场景表达差异的做法 | 只保留业务规则，不导入实现阶段。该表供人阅读，不保证被其 CLI 解析。[MIT 许可](../assets/openspec-LICENSE.txt) |
| [Cucumber Gherkin 参考](https://cucumber.io/docs/gherkin/reference/) | 验收采用初始条件、行为、可观察结果的顺序 | 可用自然语言或表格，未运行的例子只说明预期 |

功能盘点中的判断顺序、范围取舍、交接方式与演示场景是本项目的建议。遵循这些步骤也不能代替真实使用者的反馈。
