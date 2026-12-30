# 一张表，三种写法

一百名读者各选一种检索界面，任务是打开指定版本。参与者和记录均为虚构，每人只参与一次。唯一的真实参考文献说明估计范围的思路，不是这组数据的来源。

| 界面 | 进入人数 | 首次点击有记录 | 首次选对 |
| --- | ---: | ---: | ---: |
| 标题和出版年 | 50 | 40 | 30 |
| 仅标题 | 50 | 50 | 30 |

## 写进论文

**Results**

> Among readers with a recorded first click, 30 of 40 (75%) selected the requested edition in the title-and-year view, compared with 30 of 50 (60%) in the title-only view. First-click records were missing for 10 readers, all in the title-and-year group.

**Discussion**

> A complete log would tell us how often readers in each group chose the right edition. It would still leave open whether displaying the year helped them do so.

**Sensitivity analysis**

> If all 10 readers with missing records chose the wrong edition, accuracy in the title-and-year group would be 60%. If all chose the right edition, it would be 80%. The corresponding difference between the two groups ranges from 0 to 20 percentage points.

这是根据表中人数做的两种极端假设。未观察到那十人的点击，不能写他们选错了，也不能把范围写成置信区间。若作者只委托英文校对，不要擅自把第三段加到稿件里。

## 用 PLOS ONE 模板复编

[期刊 LaTeX 指南](https://journals.plos.org/plosone/s/latex)提供模板和 BibTeX 样式。本练习核过 2026 年 4 月的 3.8 版，保留该版的导言、摘要页、正文换页、行号和表格格式。按模板中的期刊说明省去 Author summary。练习不设虚构署名和投稿声明，不能直接投稿。

1. 从期刊作者页下载模板包，解压到分册内的 `tmp/plos`。确认其中有 `plos_latex_template.tex` 与 `plos2025.bst`。分册不分发期刊文件。需要 Node.js 24 与能运行 pdfLaTeX、BibTeX 的 TeX 环境。
2. 先看[正文](research-note.tex)、[方法与结果段](revised.tex)、[书目](sample.bib)、[返修信](response.tex)。[组装脚本](prepare-plos.mjs)只读取本地文件，核对版本标记、版式命令和样式标头，合成单个 `manuscript.tex`，不运行 TeX。它打印统一换行后的 SHA-256 供项目留存与比对。这些检查不能证明文件来自出版商，先确认下载来源和包内内容。遇到换版要重新核对说明。请保留已有目录，另取一个尚不存在的输出目录。
3. 从分册根运行。以下例子用 PowerShell 7.3 或更高版本，遇错停止。命令显式关闭 shell escape，模板所载 `epstopdf` 会提示无法执行外部转换。本练习无 EPS 图。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
node examples/prepare-plos.mjs tmp/plos tmp/proof
$flags = '-no-shell-escape','-halt-on-error','-file-line-error','-interaction=nonstopmode'
Push-Location tmp/proof
try {
    pdflatex @flags manuscript.tex
    bibtex manuscript
    pdflatex @flags manuscript.tex
    pdflatex @flags manuscript.tex
    pdflatex @flags response.tex
    pdflatex @flags response.tex
} finally {
    Pop-Location
}
$checkBuild = '.agents/skills/english-paper/scripts/check-latex.mjs'
node $checkBuild tmp/proof/manuscript.tex --bib --input tmp/proof/sample.bib --input tmp/proof/plos2025.bst
node $checkBuild tmp/proof/response.tex
```

打开 `tmp/proof/manuscript.pdf` 和 `tmp/proof/response.pdf`，核对[摘要](abstract.txt)、Table 1、正文行号、书目和四条答复。返修信中页行号按本例实际排版填写。更换源稿、字体或 TeX 版本后须对照新 PDF 核对。图书馆例子没有真实研究对象。以 [Horowitz 与 Manski 的论文](https://doi.org/10.1016/S0304-4076%2897%2900077-8)说明缺失结果下仍可讨论参数范围，所用依据是出版页摘要。练习里用 `30/50` 至 `40/50` 分别减去 `30/50`，便得到 0 到 20 个百分点。初投材料和交给作者的源码包分别核对。

## 实际跑一次

从本分册根目录打开 PowerShell。命令只读练习材料。第二条是反例，如已启用原生命令失败即停，请单独运行。

```powershell
$check = '.agents/skills/english-paper/scripts/check-paper.mjs'
node $check examples/revised.tex --before examples/original.tex --bib examples/sample.bib --keep 'requested edition'
node $check examples/problem.tex --before examples/original.tex --bib examples/sample.bib
node $check examples/abstract.txt --limit 80
```

第一条核对[修改前](original.tex)和[修改后](revised.tex)的数字、指定用词与[示例文献键](sample.bib)。第二条故意提供[问题稿](problem.tex)，应返回 `review` 并指出缺失的键、标记变化和待补引文。第三条对[摘要](abstract.txt)估算词数，试着把上限调低，看它能否拦住超长版本。

工具还能漏掉什么？把第一句的两种界面名称互换，保留数字次序和键名。即使工具没有提示，结论已经颠倒。再看第二条中的 `increased`，作者仍需检查这种说法是否有研究设计支持。具体范围见[离线比对说明](../.agents/skills/english-paper/references/check.md)。

## 换成文本分析

假设某部虚构作品里有两句 “Our bridge shook in the wind.” 和 “At dawn I crossed the bridge.” 作者让我们围绕限定词写一个可辩驳的论点。

> At dusk, the speaker calls the bridge “our bridge.” By dawn, it has become “the bridge.”

这里多出了黄昏。原文只有风，没说第一句发生在什么时候。更可靠的一段可以这样写。

> The speaker first claims the bridge for a group, calling it “our bridge.” In the later crossing, “I” replaces that collective perspective and the bridge takes a definite article. The change leaves open whether the speaker has grown apart from the group or simply has no further need to identify the bridge.

这段里精确的字词、可争论的解释和另一种读法可以逐一定位。换到人文材料，核对的重点也会跟着变。
