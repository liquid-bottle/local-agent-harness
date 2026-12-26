# 软件需求与体验设计 Harness

先确定产品解决谁的问题，现有能力还缺哪一步，再决定要提供哪些功能。结果可以是一句话的判断、一份首版清单，或一份能交给开发验收的需求文档。范围由问题决定。

## 怎么使用

**已有通用 Harness**　直接提出需求。问“这个功能该不该加”时只做需求分析。要求把确定的功能做出来时才进入工程工作。两部分都要时，先把目标、范围和验收说清楚，再带着这些条件继续。只要文档或先等确认时就停在那里。

**单独使用**　让助手读取[需求技能](.agents/skills/software-requirements/SKILL.md)，工作目录保持在你的目标项目根。如果客户端支持 Agent Skills，可把本目录的 `.agents/skills/software-requirements/` 整个复制到目标项目的 `.agents/skills/` 下。已有同名版本时先比较，避免覆盖项目规则。新会话里可用 `$software-requirements` 点名。无需工程工具、脚手架、网络或模型密钥来阅读这些文件。

## 常见问题

| 直接这样提问 | 应得到的内容 |
| --- | --- |
| 报名确认收不到，先给页面流和一份可以拿去试的纸面原型。 | [关键状态与返回路径](.agents/skills/software-requirements/references/ux-design.md)、[任务分镜](.agents/skills/software-requirements/references/prototyping.md)和[试用记录](.agents/skills/software-requirements/assets/prototype.md)，不修改业务代码 |
| 老有人打电话催确认。是真的需要短信吗？ | [需求发现](.agents/skills/software-requirements/references/discovery.md)会先区分流程要求、入口问题和真实通知需求，交付验证办法 |
| 想做给小店店员用的交接工具。现在靠群消息，首版做什么才有用？ | 目标使用者、最重要的一次交接、已有替代、必须做与暂缓的能力 |
| 管理员想要导出全部记录。现在列表已经能下载本页，该加什么？ | 当前范围、真实使用目的、角色权限、保留行为、扩展方案和反例 |
| 我把取消截止时间提前一天，老订单怎么办？只写需求变更。 | 生效边界、存量与新订单的规则、仍待决定的项和验收例 |

已有反馈统计或访谈结论时，注明来源、人群、反例和限制，再决定产品范围。只想知道反馈有多普遍、改版效果如何，可单独用产品洞察。没有其他 Harness 也能从现有材料直接分析需求。

## 先看两个例子

- [工作坊报名](examples/workshop.md)把三项功能和四个验收例对应起来。后续即使换开发工具，这份文字也能独立使用。
- [PetClinic 姓氏搜索](examples/petclinic.md)对照真实项目的固定版本，区分已有能力、新需求和潜在故障。

需要留档时可使用[产品简报](.agents/skills/software-requirements/assets/brief.md)、[功能变更单](.agents/skills/software-requirements/assets/change.md)和[需求与验收](.agents/skills/software-requirements/assets/requirements.md)。已有团队模板可直接沿用。

[来源与许可](.agents/skills/software-requirements/references/sources.md)说明了对 GitHub Spec Kit、OpenSpec 和其他方法的取舍。维护时看[项目约定](AGENTS.md)，在本目录运行 `node --test` 检查本地引用和样例，再用[自然请求](evals/README.md)检验实际决策。
