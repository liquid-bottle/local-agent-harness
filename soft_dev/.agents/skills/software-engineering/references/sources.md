# 复用了哪些实践

核对日期为 2026-12-26。这里区分改写的上游模板、按项目选用的实践和本地建议。标准的版本、推荐阈值和工具特性应对照目标项目重新确认。阅读和执行本技能无需联网。

## 实际改写的模板

| 来源与许可 | 沿用部分 | 本地改动 |
| --- | --- | --- |
| [PM Skills 发布清单](https://github.com/product-on-purpose/pm-skills/blob/aef06920755264927775ebe3524e5d40d3454223/skills/deliver-launch-checklist/references/TEMPLATE.md)，[Apache-2.0](../assets/pm-skills-LICENSE.txt) | 发布范围、工程、支持、监控、阻断与恢复 | [上线判断单](../assets/release.md)压缩为按风险取用的项目，区分证据与授权 |
| GitHub Spec Kit 的 [spec-template](https://github.com/github/spec-kit/blob/571736d35db0f0611f2faf90bc0703f2eb632670/templates/spec-template.md) 与 [tasks-template](https://github.com/github/spec-kit/blob/571736d35db0f0611f2faf90bc0703f2eb632670/templates/tasks-template.md)，[MIT](https://github.com/github/spec-kit/blob/571736d35db0f0611f2faf90bc0703f2eb632670/LICENSE) | 按用户旅程排优先级，每项有独立验证方法，任务能回到场景 | [迭代卡](../assets/change.md) 把场景、改动、失败副作用和证据接在一起，去掉分支命名和工具目录前提。保留 [上游许可全文](../assets/spec-kit-LICENSE.txt) |
| MADR 的 [4.0.0 minimal](https://github.com/adr/madr/blob/4.0.0/template/adr-template-minimal.md)，[MIT 或 CC0-1.0](https://github.com/adr/madr/blob/4.0.0/LICENSE)，此处选 CC0-1.0 | 问题、可行选项、决定与后果 | [中文决策记录](../assets/decision.md) 补入了证据、验证、退出路径和重评触发条件 |

已使用 Spec Kit、MADR 或其他等效格式的项目，继续使用原来的产物和命令。把缺失的检查补到那里，避免再维护两套规格。

## 采用方法，按条件落地

| 方法 | 在这份 Harness 里的取舍 |
| --- | --- |
| [BMAD TEA 的需求追踪](https://github.com/bmad-code-org/bmad-method-test-architecture-enterprise/blob/bd8a25f701103bd2e4804068477f20ce35aa2599/docs/how-to/workflows/run-trace.md) 和 [Playwright 测试规划](https://github.com/microsoft/playwright/blob/e37c0154b5ba3016ff215a628dd05238c6c993e7/docs/src/test-agents-js.md) | 先把原始条件映射到用例，独立记录覆盖与运行结果。沿用已有框架，失败不能自动改预期 |
| [Kubernetes 生产就绪问卷](https://github.com/kubernetes/enhancements/blob/f14d7a29aef265cbe175e3fc7108366015163004/keps/NNNN-kep-template/README.md#L453-L647) | 复用启停、兼容、恢复与观察问题。按部署环境裁剪，无集群依赖 |
| [web.dev 受控测试与现场数据](https://web.dev/articles/lab-and-field-data-differences) | 按缓存、设备和网络分组，区分本地结果和真实体验 |
| [OpenAI Harness Engineering](https://openai.com/index/harness-engineering/) 和 [Agent Skills 规范](https://agentskills.io/specification) | 短入口、按需读取、机械可验证的约束交给测试。没有引入另一套调度器或后台服务 |
| [敏捷原则](https://agilemanifesto.org/iso/zhchs/principles.html)、[Scrum Guide](https://scrumguides.org/scrum-guide.html)、[DORA](https://dora.dev/capabilities/working-in-small-batches/) | 优先小批量交付、演示和反馈。已有 Scrum 团队沿用共享完成定义。独立开发不强设角色和会议 |
| [C4](https://c4model.com/diagrams)、[arc42](https://arc42.org/overview/)、[架构原则](https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/architectural-principles) | 只记录能解释当前取舍的结构、运行路径和质量约束。项目地图可嵌入现有文档 |
| [Bulletproof React](https://github.com/alan2207/bulletproof-react/blob/9506629ed003a561c6627735480cce4994244bb4/docs/project-structure.md) 与 [React](https://react.dev/learn/choosing-the-state-structure) | 采用按功能组织、由上层组合和减少冗余状态的做法。框架、目录结构和数据层留给项目决定 |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/)、[Playwright](https://playwright.dev/docs/best-practices) | 前端把关键流程落到键盘、焦点、错误恢复和可见结果。不能据此声称全站达标 |
| [OpenAPI](https://spec.openapis.org/oas/v3.1.1.html)、[HTTP 语义](https://www.rfc-editor.org/rfc/rfc9110.html)、[问题详情](https://www.rfc-editor.org/rfc/rfc9457.html)、[AWS 幂等 API](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) | 复用项目实际协议。区分幂等效果、响应语义和重复意图。示例的资源路径和错误类型属于示例本身 |
| [Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)、[DORA 数据库变更](https://dora.dev/capabilities/database-change-management/) | 兼容扩展、回填、切换、收缩。另加旧端仍写入、逐键核对和不可逆点 |
| [Google Engineering Practices](https://github.com/google/eng-practices/blob/3bb3ec25b3b0199f4940b1aa75f0ac5c5753301c/review/reviewer/looking-for.md)、[实际测试金字塔](https://martinfowler.com/articles/practical-test-pyramid.html) | 从调用方检查可读性、复杂度和测试是否真能发现错误。按风险选检查，不设固定测试比例 |
| [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction)、[YAGNI](https://martinfowler.com/bliki/Yagni.html) | 用实际变化判断哪些规则值得共享。推迟没有现实用途的扩展，同时保留能降低当前风险的重构和测试 |
| [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)、[Google SRE](https://sre.google/workbook/canarying-releases/) | 把权限、数据暴露和发布风险配上反例与停止条件。按目标服务定义门槛 |

这些页面提供方法和判断条件。报名案例、评判场景、接入检查和项目地图是本项目的示例或建议。引用不意味着依赖相关工具，也不构成上游背书。若引入上游文件或代码，另核所用版本的许可及保留要求。
