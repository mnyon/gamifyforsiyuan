# Connection：凭据与 Habitica 会话

## 1. 入口

- 凭据规则：`src/features/connection/domain/credentials.ts`
- 连接用例：`src/features/connection/application/manageConnection.ts`
- 本机存储：`LocalCredentialsRepository.ts`
- 共享文件：`SiYuanConnectionRepository.ts`
- 插件协调：`src/plugin/connectionFlow.ts`
- HTTP 会话：`src/adapters/habitica/HabiticaClient.ts`

## 2. 数据流

1. 设置面板先在本地校验 User ID 和 API Token，标出格式错误并聚焦第一处。通过后提交凭据和偏好。
2. `ConnectionFlow.saveConnection()` 根据同步开关选择本机或共享保存。
3. 连接时先校验格式，再读取 `/user`，创建或复用专用习惯。
4. 账号和习惯别名先写入进度，再保存凭据并建立 `HabiticaClient`。
5. 连接完成后预热角色目录，并执行奖励核对和队列刷新。

## 3. 状态

- 本机偏好：声音、最近使用的凭据。
- 共享连接：思源工作空间文件；只有用户主动开启同步时写入。
- 会话状态：`client`、`user`、`content`、`shops`、`habit`。
- 连接标志：`connecting`、`switchingMode`、`active`。

## 断线与恢复

- 启动时，思源进度就绪后再后台连接 Habitica。手动刷新同样先刷新思源进度。凭据和连通性只决定角色、商店、背包、技能和远端结算是否可用。咖啡屋、地图、笔记活动和协会进度依赖思源。
- 已抽取的账号委托可以离线领取、推进和完成，奖励归原账号。离线时可新抽取本地待办、续写或精简委托，完成后只写入思源进度。
- 已认证请求遇到网络故障或服务器错误时，清理当前会话展示。待发奖励保留，后台按退避时间尝试重连。凭据遭拒绝或与工作空间原账号不符时，停止后台尝试，等待更新凭据。
- 重连后先核对结果不确定的奖励，再处理待发队列。已发出的请求如果结果未知，缺少到账证据时继续暂停，等待人工核对。

## 4. 约束

- 同步必须显式开启；未开启时不能写共享令牌文件。
- 共享保存失败时保留当前和本机凭据，不提交半完成状态。
- 关闭同步时先写禁用标记，再保存本机偏好。
- 凭据不得进入日志、诊断导出或错误消息。
- 测试模式不得连接 Habitica 或发送真实请求。

## 5. 测试

运行 `npm run build` 后执行 `npm run verify:map`，其中包含虚构账户的表单校验和连接重试检查。

- `tests/connection.test.ts`
- `tests/connection-flow.test.ts`
- `tests/storage.test.ts`
- `tests/habitica.test.ts`
- `tests/plugin-test-mode.test.ts`
