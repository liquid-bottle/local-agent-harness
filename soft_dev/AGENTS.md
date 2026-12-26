# 软件工程 Harness 的入口

在目标项目里做软件开发时，先遵循用户本轮目标、停止点和项目自己的约定。按需读取 [软件工程技能](.agents/skills/software-engineering/SKILL.md)，从实际代码、测试和运行结果判断。只读、方案、评审和实现分别交到约定的位置。

## 维护这份 Harness

- 可移植部分只有 [软件工程技能目录](.agents/skills/software-engineering/SKILL.md)。入口要短。具体取舍写在对应参考页，供项目复用的材料放在同目录的 `assets/`。技能内的链接必须能随目录单独复制。
- 改规则先选一条 [自然请求和反例](evals/README.md)，预先确定要观察的行为。核实引用文件和许可，把来源的结论与这里的建议分开。
- 从此目录运行 `node --test` 检查分发和示例。改示例页面还要实际用键盘、窄屏和失败路径走一遍。行为验证看生成物和操作记录，不能用文本匹配替代。
- 只发布可复用的源码和合成样例。`evals/results.md`、`dist/` 和项目的私有记录留在本地。需要更新已有的本机分发包时，先按 [使用说明](README.md) 核对目录，再用 PowerShell 的 `Compress-Archive -LiteralPath .agents/skills/software-engineering -DestinationPath dist/software-engineering.zip -Force` 更新。解压到临时项目的 `.agents/skills/`，从这里用 `node scripts/install.mjs <临时项目根>` 检查内容相同，再运行 `node --test`。
- 试装和试做使用隔离目录。维护本项目不顺带安装到其他项目、改全局设置或发布。

面向使用者的接入方法在 [使用说明](README.md)。
