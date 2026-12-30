# 改稿前后，哪些地方值得重读

这个工具在本机读取指定文件，报告行号、标记和次数，不改稿、不开网络、不编译 LaTeX。整稿交付还要做[期刊模板与编译检查](latex.md)。这个工具能缩小复核范围。即便所有数字顺序一致，主语对调仍会改变结论。

## 从论文项目里用

若已从通用入口设置 `$H`，保留论文项目为当前目录。在 PowerShell 中取到本次实际选用的技能。单独使用时，将 `$check` 直接设为本技能 [check-paper.mjs](../scripts/check-paper.mjs) 的完整路径。

```powershell
$entry = @(node "$H/scripts/resolve-skill.mjs" paper_en)
if ($LASTEXITCODE -ne 0) { throw '请检查论文技能入口' }
$check = Join-Path (Split-Path -Parent $entry[0]) 'scripts/check-paper.mjs'
```

把下面各行的文件名换成手头材料。项目自带的同名技能若没有此脚本，按项目约定人工核对。

```powershell
node $check revised.tex --before original.tex --bib sources.bib
node $check revised.md --before original.md --keep 'retrieval time' --keep 'first visit'
node $check abstract.txt --limit 200 --json
```

用 Node.js 24 验过，无需安装包或密钥。输入是项目内 UTF-8 的 `.tex`、`.txt`、`.md` 与可选的 `.bib`，单份最多 1 MiB。只接受相对路径与普通文件，不走父目录、符号链接或硬链接。稿件较长时使用同一章节的前后版本。含真实研究数据的输出也留在项目内。

## 读报告

| 现象 | 先做什么 |
| --- | --- |
| `count` | 顺着 `beforeLines` 和 `afterLines` 读两个版本。同一个数出现两次，就要核两次。数字或单位替换通常会分别列出旧值和新值 |
| `order` | 标记与次数全相同但顺序变了。看第一处变化前后的组名、参照方向和引文指向 |
| `term` | 指定的原样字符串在新稿中缺失，或两版出现次数不等。区分大小写，按不重叠子串计数，含注释。每个术语单独给 `--keep` |
| `citation-syntax`、`empty-reference`、`placeholder` | 查未闭合的常见引用、空引用和待补项。`??` 也可能只是普通标点 |
| `missing-key`、`duplicate-key` | `line` 从 1 开始计。重复键看书目行，缺失键看正文行。键名区分大小写，库中没用到的条目不删 |
| `no-citation-keys`、`no-bibliography-keys` | 已要求核书目却未识别到可比的键。检查项目是否使用自定义命令、其他格式或拆分的文献库 |
| `word-limit` | 用一份只有摘要正文的纯文本再数一次，核对投稿系统的计数方法 |

`--json` 返回检查范围、估计词数、标记数、键出现次数和问题明细。最多列前 50 条提示，单个标记每版最多列 6 个行号。完整次数照算。退出码 `0` 表示所选检查没有提示，`1` 表示有差异或需要复核，`2` 表示参数或输入错误。遇到 `2` 不使用本次结果。主动删掉重复数字或调序也会提示，核实后可保留合理修改。

## 哪些情况要人工看

- 标记包括阿拉伯数字、常见比较号、百分比、部分时间和计量单位、方括号编号、常见 DOI 形式、LaTeX 引用和交叉引用、Pandoc 的 `@key`。数字忽略部分间距、百分号转义和常用负号差异。核对带量纲结果还要逐项看原表。工具不会判断数值归属、显著性、否定或因果。
- 识别同一行中常见的 `\cite`、`\citep`、`\citet`、`\parencite`、`\textcite`、`\ref`、`\label` 等。只对正文里读出的键查一份 BibTeX 库，库的条目类型和键要同一行。`.tex` 扫描略过普通行尾注释。代码块、宏定义、跨行参数、复杂嵌套、作者年份制、数字制参考文献及用文献管理器维护的域，需用原工具复核。查到键不能证明文献存在或支持原句。
- `--limit` 按整份输入估算。字母和数字组成词，内部连字符和撇号通常连计，小数按一个数。标题、标签和引用若在文本中也可能计入。不接受直接对 `.tex` 设限。Word 或 PDF 先在原稿中定位一段获准检查的纯文本，排版和域仍回原文件验。
