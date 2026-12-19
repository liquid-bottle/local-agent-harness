# 技能同名，为什么清单检查还会失败

状态　已复现

清单里能找到技能名，检查却提示缺少本项目的技能。先看清单里这次声明的根目录别名，再展开该条目的路径。另一个目录也可以有同名的 `SKILL.md`，只按名字查会漏掉这个差异。

例如在[配置回归测试](../../tests/Test-HarnessCatalog.ps1)里，`r1` 指向样本根，`r27` 指向样本的 `.agents/skills`。所以 `r1/demo/SKILL.md` 应失败，`r27/demo/SKILL.md` 和 `r1/.agents/skills/demo/SKILL.md` 都应通过。这里的别名只对该样本有效。

**来源与复核**　运行 `./tests/Test-HarnessCatalog.ps1` 可用模拟清单核对这些情况。清单格式或别名规则变化时，对照[路径解析代码](../../scripts/Test-Harness.ps1)和实际清单重新验证。
