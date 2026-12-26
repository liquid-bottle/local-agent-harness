# 一场工作坊，一个名额

> 两个人都看到还剩一个名额。即使同时提交，也只有一人成功。成功后网络断开，重新进入还能确认自己已经报名。

## 先试用

从 Harness 根目录运行 `node examples/workshop/start.mjs`。同时打开终端显示的两个地址，等两边都显示“仅剩 1 个名额”。在 A 页按 Tab、Enter，再去 B 页报名。A 会确认报名，B 会收到名额已满的提示。刷新两页，各自仍能看到正确结果。

按 Ctrl+C 退出。演示只监听本机，两个临时端口分别代表 A 和 B，服务器固定演示身份。数据放在内存 SQLite，**刷新保留，重启重置**。这套身份模拟不提供真实登录或用户隔离保障。生产接入必须沿用自己的身份、授权和持久化机制。

## 从需求到代码

| 验收条件 | 由谁保证 | 可见证据 |
| --- | --- | --- |
| A1　两人不能占同一席 | [报名与存储](booking.mjs) 让数据库按唯一席位裁决，先原子写入，再判断归属 | 两个工作线程各开一个连接，对同一个文件库发起申请，再从第三个连接回读唯一一行 |
| A2　同一人重复提交不重扣 | [HTTP 入口](http.mjs) 将新报名映射为 201，已是本人为 200，其他人占用为 409 | 同一主体重放后结果稳定，其他主体看不到报名人身份 |
| A3　写入后断网仍能恢复 | [浏览器逻辑](public/page.js) 区分失败和结果未知，下一次操作重新读取状态 | Playwright 丢弃已经提交的响应，观察后续只有 GET |
| A4　不用鼠标也能操作 | [页面](public/index.html) 用原生按钮和状态区，[样式](public/style.css) 保留焦点与窄屏布局 | 用键盘提交，检查焦点、320 像素宽度和冲突提示 |

## 如果有人问今天能否上线

对本机演示，按[独立验收](../../.agents/skills/software-engineering/references/qa.md)核对 A1 至 A4。只运行基础测试时，浏览器中的断网恢复与键盘操作仍缺证据。确认写入后丢弃响应和提交前掉线要分开验证。

对真实成员，[发布评估](../../.agents/skills/software-engineering/references/release.md)会判为阻断。即使演示用例全部通过，两个端口的模拟身份和重启清空的记录也无法满足真实成员隔离与跨重启保存。应先明确身份与保存承诺，再验证越权拒绝、重启回读、备份恢复与版本兼容。此例没有执行生产发布。

## 一个小型架构决定

**问题。** 只剩一个名额，两个页面都可能显示旧余量。如何避免超额，又不为一次演示引入额外服务？

**选项。** 页面禁用按钮能减少连点，无法协调两位用户。先读余量再写入若没有并发保护，两个请求都可能读到空位。这里用 SQLite 单条插入，在固定的唯一席位上处理竞争。写入冲突后仍查归属，避免把成功者的重试误报为满额。

**代价。** 只支持一场、一个席位，报名后不能取消。在此前提下状态只会从空位变为已占，写入后的查询不会遇到释放与重新分配。需要多场、多席或取消时重做不变量和事务设计，重新验证并发与重放。要部署到多副本时另评存储、锁与故障恢复。此例不用于推断其他数据库的并发语义。

**边界。** [启动文件](start.mjs) 负责装配。浏览器只经 HTTP 交互，HTTP 层不发 SQL，报名模块不依赖页面和传输协议。没有分布式队列、通用仓储基类或第二份余量计数。接口示例见 [后端与契约](../../.agents/skills/software-engineering/references/backend.md)。

## 怎样复核

从 Harness 根目录执行。基础测试不需要安装第三方包。

```sh
node --test tests/workshop.test.mjs
```

下面两项沿用已有工具，按环境选择。不要为运行本例改动业务项目依赖。

- 已有可被 Node 解析的 [Playwright](https://playwright.dev/docs/best-practices) 和浏览器时，运行 `node examples/workshop/check-browser.mjs`。默认使用配套 Chromium。使用已安装的 Chrome 时，先在 PowerShell 设置 `$env:PLAYWRIGHT_CHANNEL='chrome'`。检查会自行开启并关闭本地服务。
- 已有 [dependency-cruiser](https://github.com/sverweij/dependency-cruiser/blob/6e535efbb6c985ef8a750afbfd7e9a75fb5382b7/doc/cli.md) 时运行 `depcruise --config examples/workshop/boundaries.json examples/workshop`。[配置](boundaries.json) 检查循环、页面越界、SQLite 归属以及报名代码反向依赖入口。可在副本的 `public/page.js` 顶部加 `import "../booking.mjs"`，预期 `browser-stays-in-public` 拦截。保持副本末级目录名为 `workshop`，或同步修改路径规则。

运行时使用 [Node.js SQLite](https://nodejs.org/api/sqlite.html) 与 [测试运行器](https://nodejs.org/api/test.html)。席位约束依赖 [SQLite 冲突处理](https://www.sqlite.org/lang_conflict.html) 和 [事务语义](https://www.sqlite.org/lang_transaction.html)。
