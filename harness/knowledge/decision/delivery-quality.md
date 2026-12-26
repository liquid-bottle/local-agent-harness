# 怎样判断一件作品已经做完

状态　现行

做一张印刷课的招募页，最难回答的可能是初学者心里的那句“我去了能做出什么？”

[Taste Skill 的 Ink Club](https://github.com/Leonxlnx/taste-skill/blob/main/examples/v2.6/README.md) 让人先在屏幕上印一张海报。挑两种油墨，挪动印版，鱼身上重叠的颜色随之改变。把四角的十字对齐，错开的色块合到了一起。访客还没报名，就已经试过一次套印。

这页更值得学的地方藏在后半段。访客调好的图可以带走，选过的油墨会写进场次摘要。示例没有接入预约系统，摘要也明说还没订位。

在 1440 和 390 像素宽的浏览器里离线试了[公开示例](https://github.com/Leonxlnx/taste-skill/tree/main/examples/v2.6/ink-club)。两种宽度下，选到相同的油墨都会得到提示，移动印版 1 毫米后，导出的 SVG 保留了偏移。选同场两人，摘要写明总价 56 英镑。作者说明这是虚构项目，经过挑选和第二轮修改。这个案例能说明做法，不能预测换一份委托还能做到什么水平。

## 值得借来的做法

| 参考 | 值得借鉴的做法 | 什么时候需要变通 |
| --- | --- | --- |
| [Huashu Design 的演示方法](https://github.com/alchaincyf/huashu-design/blob/master/references/modules/deck.md)与[终稿复核](https://github.com/alchaincyf/huashu-design/blob/master/references/polish-loop.md) | 把页标题连起来念，听论证在哪里断了。拿内容最重的一页和封面并排看，确认设计能撑住正文 | 日常取舍自行比较。只有方向会改变交付且缺少依据时，才请委托人选择 |
| [Impeccable 的评审](https://github.com/pbakaus/impeccable/blob/main/skill/reference/critique.md)与[精修](https://github.com/pbakaus/impeccable/blob/main/skill/reference/polish.md) | 先判断设计方向是否合适，再到真实界面走完一次操作，找出让人犹豫、返工或丢失输入的地方 | 精修沿用原有设计。局部委托守住改动范围 |
| OpenAI 的[体验评审](https://github.com/openai/plugins/blob/main/plugins/product-design/skills/audit/SKILL.md)与[设计还原检查](https://github.com/openai/plugins/blob/main/plugins/product-design/skills/design-qa/SKILL.md) | 前者看一件事如何办完，后者把指定原稿与实际渲染结果放在一起比较 | 有明确原稿才谈还原度。与参考图相似，也要另外验证可用性 |
| [pstack 的技术写作](https://github.com/cursor/plugins/blob/main/pstack/skills/technical-writing/SKILL.md) | 区分要跟着做的操作说明和供人查阅的资料。让读者按自己的目的找到入口 | 保留作者口吻，文学作品和演讲不必写成操作手册 |

## 怎样取舍整套 Harness

[ForgetMeAI 的 Design Harness](https://github.com/ForgetMeAI/design-harness/blob/main/docs/WORKFLOW.md) 把需求确认、定方向、实现和独立复核串了起来。需要多方签字的项目值得参考。日常工作保留复核，省去逐关审批。[ictechgy 的同名项目](https://github.com/ictechgy/design-harness/blob/main/docs/criteria-and-checks.md) 把可测缺陷、风险提示和需要判断的项目分开。统计出一页用了多少种字号，仍要亲眼看出哪里打断了阅读。

[Anthropic 的实验](https://www.anthropic.com/research/harness-design-long-running-apps) 把整体感和独创性单独拿出来评。这里沿用这个区分，评审时先收起任务说明，从接收者的第一眼一直看到最后。找到一个最影响结果的地方，改完再从头看。若只剩各有道理的个人喜好，就收手。

试着遮住一段话或一张图，看看读者会失去什么。比如演出临时换了场馆，去掉“为您带来更好的观演体验”毫无损失，少一句“原票能不能用”却会让人犯难。线上订单要能查到新地址，门口的纸质通知得给出路线。票务规则没确认就写明待定。这样的通知只用几行字也能做得很好。

具体做法见[工作提示](../../prompts/visual-brief.md)和[成品验收](../../.agents/skills/check-outcome/SKILL.md)。当读者、交付渠道或参照版本变化时，重走一遍关键过程，按实际结果决定还要保留哪些做法。
