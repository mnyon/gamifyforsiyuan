# 思源 Task Adapter

## 边界

Task 功能依赖 `TaskSource`，不直接依赖思源的 URL、SQL 字段或响应格式。当前实现分为：

- `features/task/domain`：页面、块、Todo、查询范围和文本统计等中立类型。
- `features/task/application/ports.ts`：Task 侧可调用的稳定接口。
- `adapters/siyuan/SiYuanKernelClient.ts`：HTTP 与 `code/msg/data` 响应边界。
- `adapters/siyuan/SiYuanTaskAdapter.ts`：把 Task 查询和编辑转换为思源内核 API。

只读发现使用 `/api/query/sql` 的 `readonly` 模式。页面与块的实际写入使用 `/api/block/*`，不直接写 SQL 索引库。官方文档明确说明直接 SQL 写入不会更新源文档、全文索引和块缓存。

## 当前可组合的 Task 数据

这些是能力组合，不代表产品最终应采用的任务或难度：

| 数据或动作 | 当前来源 | 可组合条件 |
| --- | --- | --- |
| Todo 候选 | `findTodos` | 未完成/已完成、创建时间、更新时间、页面、笔记本、新旧排序 |
| 页面候选 | `findPages` | 创建时间、更新时间、笔记本、新旧排序 |
| 块候选 | `findBlocks` | 页面、笔记本、创建时间、更新时间、新旧排序 |
| 页面当前文本量 | `getPageTextStats` | 块数量、当前字符数量 |
| Todo 完成转换 | 现有 `TodoProgress` + 编辑器/事务观察 | 挑战开始后的未完成 → 完成，而不是把历史完成项算作新完成 |
| 新增/删除字符 | 现有 `EditTracker` + `ActivityProgress` | 本机可信编辑输入的新增量、删除量 |
| 编辑旧内容 | `updated` 元数据 + 现有编辑事件 | 编辑发生前最后更新时间、被编辑块数量 |
| 页面/块编辑 | `updateBlock`、`insertBlock`、`deleteBlock` | 未来由明确用例调用；Adapter 本身不决定何时修改笔记 |
| Task 状态或归属标记 | `getBlockAttrs`、`setBlockAttrs` | 可记录 challenge ID、分配时间、版本等自定义属性 |

据此可以表达“完成若干较新 Todo”“完成若干较旧 Todo”“在指定页面完成 Todo”“编辑若干长期未更新块”“新增或删除一定字符”“让页面当前文本量发生一定变化”等条件。Task 的选择、奖励和难度不属于 Adapter。

## 不能仅由当前快照可靠推导的事实

- 当前字符数不能证明期间实际新增或删除了多少；精确增删量来自现有编辑事件记录。
- 当前已勾选 Todo 不能证明它是在挑战期间完成；需要挑战开始快照或现有转换观察。
- SQL 查询读取的是派生索引，编辑器刚发生的变化可能短暂领先于索引。
- 目前没有思源客户端可做端到端验证，因此 HTTP 路径和响应解析只由官方文档与 mock 测试覆盖。

## 官方依据

- [思源内核 API（中文）](https://github.com/siyuan-note/siyuan/blob/master/docs/API.zh-CN.md)
- [思源 API 路由](https://github.com/siyuan-note/siyuan/blob/master/kernel/api/router.go)
