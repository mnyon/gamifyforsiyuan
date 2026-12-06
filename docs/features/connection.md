# Connection：凭据与 Habitica 会话

## 1. 入口

- 凭据规则：`src/features/connection/domain/credentials.ts`
- 连接用例：`src/features/connection/application/manageConnection.ts`
- 本机存储：`LocalCredentialsRepository.ts`
- 共享文件：`SiYuanConnectionRepository.ts`
- 插件协调：`src/plugin/connectionFlow.ts`
- HTTP 会话：`src/adapters/habitica/HabiticaClient.ts`

## 2. 数据流

1. 设置面板提交 User ID、API Token 和声音偏好。
2. `ConnectionFlow.saveConnection()` 根据同步开关选择本机或共享保存。
3. 连接时先校验格式，再读取 `/user`，创建或复用专用习惯。
4. 账号和习惯别名先写入进度，再保存凭据并建立 `HabiticaClient`。
5. 连接完成后预热角色目录，并执行奖励核对和队列刷新。

## 3. 状态

- 本机偏好：声音、最近使用的凭据。
- 共享连接：思源工作空间文件；只有用户主动开启同步时写入。
- 会话状态：`client`、`user`、`content`、`shops`、`habit`。
- 连接标志：`connecting`、`switchingMode`、`active`。

## 4. 约束

- 同步必须显式开启；未开启时不能写共享令牌文件。
- 共享保存失败时保留当前和本机凭据，不提交半完成状态。
- 关闭同步时先写禁用标记，再保存本机偏好。
- 凭据不得进入日志、诊断导出或错误消息。
- 测试模式不得连接 Habitica 或发送真实请求。

## 5. 测试

- `tests/connection.test.ts`
- `tests/connection-flow.test.ts`
- `tests/storage.test.ts`
- `tests/habitica.test.ts`
- `tests/plugin-test-mode.test.ts`
