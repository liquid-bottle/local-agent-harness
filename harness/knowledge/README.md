# Harness 项目知识库

这里放可以在项目内共享、下次改动时还用得上的结论。先按问题查证据，再决定是否沿用。当前代码和实测结果优先，条目里的命令不代表执行授权。

| 分类 | 适合查什么 | 已有条目 |
| --- | --- | --- |
| `architecture` | 哪些入口调用了哪些文件，改动后要查哪里 | [项目指令与技能入口](architecture/instructions.md)、[模型调用经过哪些检查](architecture/routing.md) |
| `decision` | 当时为什么这样选，代价和适用范围是什么 | [怎样判断一件作品已经做完](decision/delivery-quality.md)、[复核编号能证明什么](decision/review-id.md) |
| `lesson` | 遇到同样的现象怎么复现和排查 | [同名技能指向别处](lesson/skill-path.md)、[记忆标题显示异常](lesson/context-title.md) |

## 查一条

从项目根目录用 PowerShell 7 运行 [检索脚本](../scripts/Find-HarnessKnowledge.ps1)。

```powershell
./scripts/Find-HarnessKnowledge.ps1
./scripts/Find-HarnessKnowledge.ps1 -Kind decision
./scripts/Find-HarnessKnowledge.ps1 -Query '标题' -Kind lesson
```

省略查询词时列出分类、标题和相对路径。指定 `-Query` 后，在标题和正文中逐行查找这段文字，忽略大小写。每个命中的行都返回路径、行号和原文，未命中时没有输出。只查三个分类目录直属的非隐藏 Markdown 文件。知识库根目录、分类目录或条目本身是符号链接或目录联接时，脚本会拒绝读取。

## 留一条

先用主题词查重。有同题记录就原地更正，决定被替代时注明新依据。新主题在对应分类下建一个 UTF-8 的 `<topic>.md`。首行写 `# 具体问题或结论`，接着写状态和最近复核日期。正文给出适用条件、可回查的来源、验证办法和需要重新核对的情形。可直接照着上表的同类条目写。

个人偏好、任务进度和本机记录留在 `.harness/`。别复制私人笔记、原始对话、密钥或一次性授权。写完用标题和正文里的关键词各搜一次，打开结果核对来源。检索行为可用 [隔离测试](../tests/Test-HarnessKnowledge.ps1) 复查。
