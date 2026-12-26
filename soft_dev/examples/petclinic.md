# 接手现有项目，先查缺口

**请求**　“查主人的时候，翻到下一页别把姓氏筛选丢了。先查还缺什么。”

**结论**　在 [Spring PetClinic 的这个版本](https://github.com/spring-projects/spring-petclinic/tree/3be767b4d6ebde5e331302c546d31a3e6884737c) 里，常规翻页已保留姓氏，测试源码还覆盖了越界跳转。先核对用户遇到问题的版本、输入和具体入口。已有证据不支持重写分页或另加一套浏览器状态。

## 沿一次请求找到复用点

| 位置 | 直接看到的事实 | 对当前请求的含义 |
| --- | --- | --- |
| [查找表单](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/resources/templates/owners/findOwners.html#L7-L18) | 通过 GET 请求 `/owners`，输入绑定 `lastName` | 从浏览器地址和请求参数排查 |
| [控制器](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/java/org/springframework/samples/petclinic/owner/OwnerController.java#L94-L147) | 去首尾空白，按页查询。多条结果把姓氏放回模型，越界时跳回第一页并保留非空姓氏 | 单条结果直接进详情，空结果回查找页，这两种不能当作翻页丢条件 |
| [仓储](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/java/org/springframework/samples/petclinic/owner/OwnerRepository.java#L35-L46) | 现有方法按姓氏前缀和分页参数查询 | 不需要新增搜索服务 |
| [结果模板](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/resources/templates/owners/ownersList.html#L31-L55) | 页码和前后导航链接同时传递页码与姓氏 | 以生成后的链接为证据，不能只看控制器变量 |
| [控制器测试](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/test/java/org/springframework/samples/petclinic/owner/OwnerControllerTests.java#L185-L256) | 测试构造 11 条总记录，在第二页检查第一、三页目标，各有三个含 Franklin 的链接。另有越界、空白和无结果场景 | 先沿用这些断言，选择尚能区分问题的输入 |

## 如果被要求继续验证

对照部署版本和上游提交，检查 [构建要求](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/pom.xml#L17-L24)。在该版本的独立副本里用现有 Maven 测试运行 `OwnerControllerTests`。可选一个需 URL 编码的合法姓氏和足够翻页的测试数据，在浏览器里点击下一页，核对请求解码后的姓氏与结果。若确有差异，先写能揭露它的回归测试，再改第一个发生偏差的边界。

这里做了固定版本的源码对照。没有启动 PetClinic、连接实际数据库或宣称上游测试已通过。这个例子展示的是如何判断现有能力和证据缺口。
