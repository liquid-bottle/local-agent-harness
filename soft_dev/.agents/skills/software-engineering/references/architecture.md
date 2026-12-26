# 架构与边界

优先解决会限制下一步的选择。先把目标写成“什么环境下，什么刺激，系统如何响应，怎么测”。例如两个独立连接同时申请最后一个名额，提交完成后记录只有一条。吞吐、延迟、恢复时间和数据丢失容忍度来自需求或测量。未知就标记并说明如何验证。

## 画到足以做决定

- **环境。** 谁使用系统，信任从哪里开始，外部系统、凭据和运维分别归谁。例如标出第三方支付渠道和现有统一登录的边界。
- **部署与数据。** 哪些进程需要分开部署、独立扩缩或隔离故障。每类数据谁有权写，何时一致，能否丢失，备份怎样恢复。用上下文图和容器图就能回答时停在这里。
- **模块。** 按一起变化的业务规则组织。给每项能力写“拥有的规则和数据、公开入口、允许依赖、不能做的事”。只有读者需要改某个模块时再展开内部图。
- **运行。** 画成功和一次失败的交互顺序，标出事务、外部调用、超时和重试。运行时谁调用谁，与源码依赖方向分开说明。例如用例通过一个端口请求存储，装配处把具体实现传进来。

## 从一个可变更的结构起步

| 条件 | 可先尝试 | 代价和重新评估的信号 |
| --- | --- | --- |
| 单一脚本、CLI、小组件 | 函数和明确输入输出，隔离文件、时钟、网络 | 多入口开始复制同一规则，抽出用例 |
| 需求仍在探索，同一团队、同一发布节奏 | 一个可部署应用，内部按业务能力划分模块。强一致约束落在同一事务边界 | 模块边界靠约定时容易被穿透。检查越界访问和循环 |
| 外部通知慢、可延后，失败可恢复 | 先沿用任务队列或持久任务表，明确状态、去重、积压与补偿 | 若业务必须同步得到结果，确认可否改变交互协议 |
| 隔离、容量、团队自治或独立发布有实证要求 | 比较进程隔离、模块改造、缓存和独立服务。只拆边界稳定、数据权责明确的部分 | 要能承担契约版本、跨边界失败、可观测和独立运维。先用实际流量或演练量化收益 |

已有工程沿其边界演进。有明确隔离要求时可一开始就独立部署。没有需求支持的服务、通用基类和分层目录先留空。简单读写用框架直接处理即可，复杂规则逐步移出控制器、页面和数据库适配代码。

## 用报名场景检查边界

| 能力 | 拥有的事实 | 对外承诺 | 允许依赖 |
| --- | --- | --- | --- |
| 身份 | 当前已核实的主体与权限 | 提供受信主体上下文 | 既有认证设施 |
| 报名 | 场次容量、报名关系、报名规则 | 查询本人状态、申请名额 | 本模块数据入口、身份结果 |
| 页面 | 用户选择、在途请求、错误与焦点 | 展示服务器确认的结果 | 公开契约与设计系统 |
| 通知（若需要） | 投递结果和重试状态 | 接收已提交的报名事实 | 事件契约和发送渠道 |

页面不能直接改余量，通知失败不能悄悄撤销报名。写入事务里完成容量判断与唯一约束。只有确需可靠异步通知才将待投递事件一起提交。若禁止跨模块直接查表，报表用已定义的读接口或可重建的投影。

## 用改变来检验设计

1. 假设增加一个命令行入口。报名规则应该直接复用，不能在新入口重写。再假设换一个投递渠道，列出必须变的文件，若容量算法也要动就追查耦合。
2. 画依赖箭头。循环常来自两方共享可变数据、取用内部类型或相互调度。可把编排上移到用例、把最小契约交给调用方，或合并真正不可拆的模块。不要只靠懒加载消去报错。
3. 用现有工具固化最重要的一条。前端可用 [ESLint 导入限制](https://eslint.org/docs/latest/rules/no-restricted-imports)，Python 可用 [Import Linter](https://import-linter.readthedocs.io/en/stable/contract_types/)，JVM 可用 [ArchUnit](https://www.archunit.org/userguide/html/000_Index.html)。先验证合法依赖能过，再在副本加入一次越界依赖确认会失败。别名、相对路径、动态加载与生成代码要核实覆盖范围。
4. 难撤回或跨团队的选择留一份 [决策记录](../assets/decision.md)。记录备选、放弃的好处、怎么验证、何时重选。后续决定替换旧决定时留相互引用，避免下一轮重复争论。

## 把决定交给已有工具执行

按项目语言选一段，替换为真实模块和路径，合并进已有配置。先在副本做“合法用法能过，越界用法能报出具体边”两次检查，才接入项目现有 CI。

**JavaScript。** 假设 `src/ui` 只能经用例调用存储。在使用扁平配置的 ESLint 项目，把以下对象追加到已有配置数组，沿用原解析器和运行命令。这个例子展示独立的 `eslint.config.mjs`。

```js
export default [{
  files: ["src/ui/**/*.js"],
  rules: {
    "no-restricted-imports": ["error", {
      paths: ["node:sqlite", "sqlite"],
      patterns: [{
        group: ["@app/storage", "@app/storage/**", "**/storage", "**/storage/**"],
        message: "页面通过应用用例读取数据。"
      }]
    }]
  }
}];
```

在 `src/ui/list.js` 用 `import "../usecases/list.js"` 作对照，再试 `import "../storage/db.js"` 和 `import "node:sqlite"`。运行 `eslint src/ui`。规则匹配导入字面量，不能替代对解析后的路径、间接依赖和环的检查。需要依赖图时可复用 [dependency-cruiser 的规则](https://github.com/sverweij/dependency-cruiser/blob/6e535efbb6c985ef8a750afbfd7e9a75fb5382b7/doc/rules-reference.md)。

**Python。** 若项目已有 Import Linter，且包 `app` 在测试环境中可导入，可在 `.importlinter` 定义以下契约。已有根包配置时只合并契约。

```ini
[importlinter]
root_package = app

[importlinter:contract:domain-boundary]
name = Domain stays independent
type = forbidden
source_modules =
    app.domain
forbidden_modules =
    app.web
    app.db
```

运行 `lint-imports`。让 `app.web` 调用 `app.domain` 应通过。副本中让 `app.domain` 经辅助模块间接导入 `app.db` 应失败。工具无法证明运行时装配和数据库权限，仍要保留集成检查。

结构参考 [C4](https://c4model.com/diagrams)、[arc42](https://arc42.org/overview/) 和 [MADR](https://github.com/adr/madr/blob/4.0.0/template/adr-template-minimal.md)。[Monolith First](https://martinfowler.com/bliki/MonolithFirst.html) 是经验建议，决策仍取决于项目证据。
