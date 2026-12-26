# 有人说“给查找主人加一个姓氏搜索”

**建议先沿用现有查找入口。** 在 [Spring PetClinic 固定版本](https://github.com/spring-projects/spring-petclinic/tree/3be767b4d6ebde5e331302c546d31a3e6884737c)里，已有按姓氏开头查找的依据。要先区分“找不到入口”“只记得姓氏开头”和“只记得中间几位”。

## 已有证据

- [查找页](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/resources/templates/owners/findOwners.html#L7-L18)有姓氏输入框。[查询定义](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/java/org/springframework/samples/petclinic/owner/OwnerRepository.java#L35-L46)描述了前缀匹配。
- [结果处理](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/java/org/springframework/samples/petclinic/owner/OwnerController.java#L94-L147)对无匹配、单条和多条分别处理。[翻页入口](https://github.com/spring-projects/spring-petclinic/blob/3be767b4d6ebde5e331302c546d31a3e6884737c/src/main/resources/templates/owners/ownersList.html#L31-L55)带着原来的姓氏条件。
- 这些是固定版本的源码证据。没有在用户的部署环境完成操作，也没有证据表明问题出现频率或用户更喜欢哪种入口。

## 用具体例子确定缺口

假设目标版本有姓氏为 Franklin 的记录。让提出需求的人回想最近一次查找，或用以下合成样本核对他期望的结果。

| 输入或情境 | 已知范围 | 决定 |
| --- | --- | --- |
| 输入 Fra，希望找到 Franklin | 属于前缀查找 | 先核验现有路径，避免新增重复入口 |
| 输入 ank，也希望找到 Franklin | 前缀能力不能满足这个条件 | 有真实场景时评估扩展匹配，先估计额外误命中对辨认同名用户的影响 |
| 根本找不到入口 | 现有证据不能证明使用者容易发现它 | 先观察能否定位，核对角色和版本，再判断是否调整入口 |
| 输入已知前缀却找不到 | 可能是数据、环境或行为偏差 | 保存能复现的输入和期望，先按故障核实 |

只需要一个问题就能改变当前判断。“上次你记住了哪几个字母，希望看到哪位主人？”没有得到答案前，不把任意片段匹配写成已定需求。
