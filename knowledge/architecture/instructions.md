# 共享指令与技能从哪里加载

状态　现行

本机 Codex 的用户级 [入口模板](../../templates/CodexGlobal.md) 由 [安装脚本](../../scripts/Install-Harness.ps1) 写入 Codex 用户目录。技能联接指到本项目的 `.agents/skills`。Codex 清单只保留用户级路径时，检查联接实际指到哪，不能只认技能名。具体项目的指令仍然单独加载。

读取笔记、知识库和复核材料的 PowerShell 脚本以当前工作目录或明确指定的项目根为准。Node 脚本从当前工作目录定位学习记录和模型配置。不要根据脚本文件所在目录查私人记录。[双项目检查](../../tests/Test-HarnessProjects.ps1) 加 `-WithCodex` 可验证同名项目和全局入口。

修改跨客户端的工作约定，先看 [AGENTS.md](../../AGENTS.md)。[CLAUDE.md](../../CLAUDE.md) 仅写 `@AGENTS.md`，[GEMINI.md](../../GEMINI.md) 仅写 `@./AGENTS.md`。两处入口共用同一份正文，改约定时只需维护一份。

单项做法放在 `.agents/skills/<名称>/SKILL.md`，由 AGENTS.md 的任务表链接过去。新增技能时，把目录名、文件头的 `name` 和表中链接一起核对，补上能说明使用场景的 `description`。

**来源与复核**　[配置检查](../../scripts/Test-Harness.ps1) 的 `-Offline` 模式检查本地导入、链接和技能字段。改入口或技能目录后，再在有 Codex 的环境运行 `./scripts/Test-Harness.ps1`，确认正文只出现一次且技能指向本项目。其他客户端的实际加载情况按[协作指南](../../COLLABORATION.md)分别检查。
