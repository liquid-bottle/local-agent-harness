# 英文论文写作 Harness

给习惯用中文讨论、用英文发表的作者。可以从几行读书笔记开始，也可以只改一句英文。稿件、审稿意见和项目术语都留在论文项目里。英文期刊整稿先找目标期刊的模板，按模板写作和编译 LaTeX，交可复编源码与核过的 PDF。只改一句就直接交那一句。

## 写整稿时，从目标期刊开始

> 目标是 PLOS ONE 初投。请先核对项目里的模板和期刊说明，按模板写英文研究论文。用 LaTeX 编译，给我可复编的源码、PDF 和还需作者确认的事项。先不投稿。

会先认准文章类型、投稿阶段、模板和文献样式，在副本中试编，再写正文。拿不到专用模板时先保留可迁移的工作稿，说明哪几项还不能确认。例子选 PLOS ONE，实际用你指定的期刊。见[模板、编译与交稿](.agents/skills/english-paper/references/latex.md)。

## 只改一段时，先试这组数据

> 表里两组各有 50 人。显示出版年的一组有 40 人留下首次点击记录，其中 30 人点对。只显示标题的 50 人都有记录，30 人点对。读者自选界面。写两句英文，一句给 Results，一句给 Discussion。别编检验结果。

**Results**

Among readers with a recorded first click, 30 of 40 (75%) chose the requested edition when the publication year was visible, compared with 30 of 50 (60%) when only the title was visible.

**Discussion**

Because readers chose their own view, we cannot tell whether displaying the year helped them choose the right edition.

两组都有 30 人选对，分母却分别是 40 和 50。对照[论文正文](examples/research-note.tex)和[逐条审稿回复](examples/response.tex)，看补齐记录能回答什么问题。可按[复编说明](examples/README.md)用官方模板生成论文和返修信，也可以试一份有错的稿子和一则短诗。

## 从你现在的位置开始

| 手头有什么 | 可以直接说 | 按需阅读 |
| --- | --- | --- |
| 初投或返修的整稿 | 先用本刊模板完成 LaTeX 版，保留引文键。核对图表、页码和匿名要求后再交。 | [期刊模板与编译](.agents/skills/english-paper/references/latex.md) |
| 开题笔记、章节散稿 | 只给一条能回答的研究问题和分章论证。指出哪些章节在重复，先别起草。 | [论证与文章结构](.agents/skills/english-paper/references/argument.md) |
| 中文初稿或导师改过的英文 | 只改第二段，沿用第一段的语气。别动术语、引文和公式。只给改稿。 | [英文编辑与翻译](.agents/skills/english-paper/references/editing.md) |
| 原表、图注或推导 | 从原表写结果，区分实际人数和可分析人数。讨论单列。 | [结果与证据](.agents/skills/english-paper/references/results.md) |
| 几篇附件 | 只用附件写一段综述，按分歧组织。给我看哪句话有全文支持，哪些只看到摘要。 | [文献与引文](.agents/skills/english-paper/references/sources.md) |
| 审稿意见和两版论文 | 先逐条核实改动，再用英文答复。没做的新分析不要写成已经完成。 | [审阅、返修与投稿](.agents/skills/english-paper/references/revision.md) |
| 投稿前的最后两版 | 比较数字、百分号、术语和引用键，再读一遍结论有没有写过头。 | [离线比对](.agents/skills/english-paper/references/check.md) |

在长文里，可以借用[论文工作底稿](.agents/skills/english-paper/assets/paper-notes.md)跟踪关键判断和术语，用[返修信底稿](.agents/skills/english-paper/assets/response.md)对照修改。材料已经有自己的组织方式时继续沿用。作者不需要先填表。

## 接入方法

**已有通用 Harness。** 完整合集里将本分册放在 `harness` 同级的 `paper_en`。独立放置时，在通用目录的 `harnesses.local.json` 里把 `paper_en` 指向包含此文件的目录，保留已有配置。重新开对话，在论文项目中直接提要求。项目自己的 `.agents/skills/english-paper/SKILL.md` 优先。

**单独使用。** 直接让助手按[写作技能](.agents/skills/english-paper/SKILL.md)处理你的材料，或将完整的 `.agents/skills/english-paper` 目录装入目标项目的技能目录。保留子目录的相对位置。已有同名入口时先核对差异。可发现该技能的客户端也可显式指定 `$english-paper`。不使用工具时只需 Markdown。

**运行检查。** 在本分册根用 Node.js 24 运行，不依赖第三方 npm 包。正式编译还要安装目标模板需要的 TeX 环境。

```powershell
node --test
node .agents/skills/english-paper/scripts/check-paper.mjs examples/abstract.txt --limit 80
```

更多边界见[试写题](evals/README.md)。离线工具只看给定文本，无法替作者确认来源、研究合规、结论是否成立或投稿是否获准。按实际期刊与学校要求核对最终版本。

## 设计参考

段落、引文、学科差异与投稿规范的来源附在对应参考页。也对照了 [Scientific Writing](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/scientific-writing/SKILL.md) 将证据复核与投稿准备分开的做法。本分册的英文例句、合成数据与工具独立编写。练习用的期刊模板从官方获取，示例书目出处见[复编说明](examples/README.md)。
