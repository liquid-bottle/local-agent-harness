# 多套 Harness 的共同入口

本仓库包含通用入口和三套并列的软件 Harness。维护仓库时，先确定改动属于哪些目录。各自读取维护约定，在各自目录运行检查。不要把其他目录的私有记录、在办任务或本地配置当作当前项目依据。

- [通用 Harness](harness/AGENTS.md) 负责通用约定、项目隔离和任务选择。
- [产品需求](soft_req/AGENTS.md) 负责定位、功能范围、交互与业务验收条件。
- [软件工程](soft_dev/AGENTS.md) 负责架构、实现、独立验收、发布评估和运行。
- [产品洞察](soft_insight/AGENTS.md) 负责反馈、指标、实验和改进机会。

从其他项目引用本仓库时，通用根 H 指向本文件旁的 `harness/`。读取其中的 [AGENTS.md](harness/AGENTS.md) 并按任务选择技能。保留当前项目根 P。按需传递脱敏证据与限制、已定范围与验收条件。每套都能独立使用。

修改仓库入口或相对路径后，从仓库根运行 `./tests/Run.ps1 -Offline -NoRecord`，并检查[使用说明](README.md)中的入口。
