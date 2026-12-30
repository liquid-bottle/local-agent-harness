# 先用期刊模板，再写英文整稿

先从本项目的投稿记录、稿件、编辑来信或作者指定的文件确定期刊、文章类型、投稿阶段和审稿模式。只校一句、拟提纲或只写审稿意见，按委托交付即可。

## 先找模板，试编一次

1. 先看项目已有的模板包、说明和主文件。获准外查时从目标期刊的作者页核实，留出处、版本或访问日。优先该刊该栏目的专用要求，再看它明确采用的出版商通用模板。出版社可能重新排版，别照着已发表的 PDF 重画。
2. 核对主 `.tex`、`.cls` 及选项、`.sty`、`.bst` 或 `.bbx`、文献库、编译器和文献处理程序。保留原包。在新目录用核过的副本试编，记下原有警告。清除示例作者、声明、结果和引文。原稿已有定制命令时，先看能否在指定类中保留。
3. 把标题页、匿名、摘要结构与字数、行号、图表和补充材料、声明和书目要求落实到源文件，再写正文。多人接续时将适用条目写入[工作底稿](../assets/paper-notes.md)。新要求与旧模板冲突时，指出具体差异，先做相容部分。

**还没有目标刊。** 项目里找不到时，只问会影响交稿的刊名或文章类型。可以继续润色文本、核表和准备可迁移的 LaTeX 源码。没有可用的专用模板且需要整稿预览时，用项目已有类或最小 `article` 编译，标明临时工作稿。练习中的刊物不作默认选择。

**只有 Word 模板或期刊不接收 TeX。** 提取栏目、篇幅与匿名要求，仍用 LaTeX 交源码和阅读 PDF，说明刊方要求的其他上传格式及尚缺项。保留作者原稿。没有核实规则或取得模板时，不能声称已符合投稿要求。

## 写作和编译

- 先把一个主要结果写成带分母、单位和范围的英文，再看标题、摘要与讨论是否作出了同样的承诺。用[英文编辑](editing.md)检查作者口吻、限定语和术语，用[结果核对](results.md)查图表与计算。保留公式、标签、不可断行空格和引文键。
- 跟随模板的实际编译链。pdfLaTeX、XeLaTeX、LuaLaTeX 由类、字体和说明决定。传统 `\bibliographystyle` 通常配 BibTeX。`biblatex` 查看 `backend` 决定是否用 Biber。
- 只编译来源明确、已经核查的副本。先检查自定义类、构建脚本、外部读写与依赖。默认关闭 shell escape，不运行附件夹带的脚本，不上传到在线编辑器。关闭 shell escape 无法隔离不可信 TeX。需要外部程序时另核权限和环境。
- 在干净副本里用相对路径构建。下面以主文件 `main.tex`、pdfLaTeX 和 BibTeX 为例。用 Biber 时按模板换掉书目步骤。没有书目工具时跳过该步骤。重跑到交叉引用和页码稳定。

```powershell
$flags = '-no-shell-escape','-halt-on-error','-file-line-error','-interaction=nonstopmode'
pdflatex @flags main.tex
if ($LASTEXITCODE) { throw 'Initial typesetting failed' }
bibtex main
if ($LASTEXITCODE) { throw 'Bibliography failed' }
1..2 | ForEach-Object {
    pdflatex @flags main.tex
    if ($LASTEXITCODE) { throw 'Typesetting failed' }
}
```

## 交给作者之前

1. 从交付副本复编。用最后一轮的 `.log`、`.blg` 和实际 PDF 核对引用、未定义命令、缺字、字体替换、行列溢出与必要的重跑。解释未处理的警告。缺编译器或关键文件时指出缺项，先交可用源码和确实完成的检查。不能拿旧 PDF 当本轮结果。
2. 用[编译结果检查器](../scripts/check-latex.mjs)辅助定位。站在论文项目根，`$skill` 指实际加载的 `english-paper` 目录。例如 `node "$skill/scripts/check-latex.mjs" main.tex --bib --input sources.bib --input results.tex`。末两项仅在确有这两个依赖时使用。输出在子目录加 `--out build`。有 BibTeX 或 Biber 时加 `--bib` 要求非空 `.bbl` 和 `.blg`。时间比较只覆盖主文件及列出的 `--input`，列出的书目和样式还会比对 `.bbl` 的时间，不自动推断依赖。
3. 退出码 0 表示未见指定异常，1 时按 `file` 后缀、`line` 日志行号和 `kind` 检查，2 时核对参数和路径。`class-warning` 需要核对期刊文档类的要求。另看 `otherWarningLines` 列出的其他警告，最多列 50 行。工具只读项目内非链接文件，检查直接输出 PDF 的标准 TeX 日志、字节数、首尾标记、常见警告及时间，不调用编译器。XeTeX 有时只报告页数，`bytesChecked` 为 `false` 时没有比对字节数，要重开 PDF 核对。改名输出、先出 XDV 或 DVI 再转 PDF 时，须另查转换记录。仍需查全部警告和实际页面。
4. 逐页看 PDF。查匿名信息、行号、页眉页脚、图例、表注、公式断行、链接、参考文献和空白页。复核代表性的复制结果与字体嵌入。返修信的页码和行号最后更新。对照[投稿要求](revision.md)给作者源码、PDF 和最短可复编命令。按许可带上必需的样式、文献和图，不能附带的文件标来源与版本。排除缓存、私有批注、未授权数据与无关文件。
5. **交给作者与上传期刊分开。** 例如 [PLOS ONE](https://journals.plos.org/plosone/s/latex) 初投要求正文 PDF、图另交，录用阶段有单个 TeX 主文件要求。别的刊物逐项另查。交付不包含代投。

编译器选择见 [TeX 引擎](https://www.overleaf.com/learn/latex/Choosing_a_LaTeX_Compiler)与 [biblatex 文献处理](https://www.overleaf.com/learn/latex/Bibliography_management_with_biblatex)。以项目实际工具和期刊模板为准。
