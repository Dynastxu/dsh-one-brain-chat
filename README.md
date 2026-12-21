# 单脑聊天模式（dsh-one-brain-chat）

面向 DeepSeek Harness 0.3.0-rc.4 的 OneBot v11 聊天插件：一个 Agent 作为同一个角色，统一处理多个群聊和单聊，并在符合唤醒策略时被新消息或戳一戳唤醒。

## 功能

- 提供 Agent 预设 **单脑聊天模式**（id：`one-brain-chat`）。
- 提供 DSH **设置 → OneBot 聊天** 页面，可修改 WebSocket、Access Token、重连/请求超时、通知合并等待、`sleep` 上限、工作区/Session ID 绑定，以及白名单、唤醒策略、限速与拟人延迟。
- 模型可见的工具说明、系统提示词、新事件注入文本、上下文压缩提示词一律使用英文；`sleep` 表示角色“睡觉”，不是等待消息的工具。
- 绑定规则：**Session ID > 工作区**。Session ID 为空时，在所选工作区（或默认工作区）创建一个新的单脑会话，并自动把新 Session ID 回写到设置。
- **只有当前绑定的 Agent/Session 可以调用工具**。预设作用域内的全部工具（包括继承的 `web_search` 以及其他单脑会话）都由工具守卫校验绑定身份；其他会话调用任何工具都会被拒绝（`BOUND_SESSION_REQUIRED`）。
- 从绑定 Session 的工作目录根部加载可选的 `SOUL.md`（UTF-8，最大 64 KiB），作为角色设定块拼接进系统提示词；不加载 `AGENTS.md`、`CLAUDE.md`、用户级全局指令或祖先目录指令。
- 通过 OneBot v11 **正向 WebSocket** 接收 `message` 事件与戳一戳 `notice` 事件，按语义化参数构造 `send_group_msg` / `send_private_msg` 的文本、回复引用与 @ 段。
- 白名单默认**全部拒绝**：`allowedGroups` 只控制群聊，`allowedUsers` 只控制私聊，两者独立。非白名单入站事件直接丢弃，不持久化、不计数、不唤醒、不注入；AI 向白名单外读取、计数或发送会收到结构化错误。
- 未读事件统一持久化到 `one_brain_chat` 存储域，包含普通消息和戳一戳；读取时按接收顺序清除。
- 唤醒策略：`pokeWake` 与 `messageWake` 正交；私聊消息始终允许唤醒；群聊支持所有消息、仅被 @、被 @ 后指定时间窗口内同一发送者的消息。Agent 已在运行（且未睡着）时，白名单内新事件直接经 `agent.inject()` 注入；空闲/未运行时才按唤醒策略决定是否用 `agent.followup()` 唤醒。
- 向外发送前经过全局限速与拟人延迟：可配置最小操作间隔、阻塞排队/报错返回、动作前延迟和随机抖动。
- 预设作用域工具仅包含：
  - `web_search`（DSH 自带，默认配置只启用搜索，不启用 `web_fetch`）
  - `get_unread_count`
  - `read_unread_events`
  - `send_message`
  - `sleep`（`maxSleepSeconds: 0` 时不提供）
- 阻断通过 DSH 直接输入给该预设模型的 `user` / `retry` 消息：消息进入收件箱后立即删除，并在 `agent/pre-step` 再次过滤。
- 角色扮演专用的上下文压缩提示词与记忆前缀。

## 前置条件

- DSH Desktop / Web（`engines.dsh: ^0.3.0-rc.4`），且当前 Host 具备 `agents`、`storageDomain`、`sessionQuery`、`sessionController`、`agentPresets` 服务；Web/Desktop 默认配置满足。
- Host 已配置可用的 `web_search` 提供方（由 DSH 的 Web 设置管理）。
- 一个 OneBot v11 实现（NapCat、LLOneBot 等）的**正向 WebSocket** 地址。插件不实现反向 WebSocket 或 OneBot v12。

## 安装

1. 构建本目录（仓库已包含 `lib/`，直接安装也可以）：

   ```powershell
   pnpm install
   pnpm check
   ```

2. 在 DSH 打开 **插件（Plugins）** → **添加插件（Add plugin）**，选择本目录 `third-part-plugins/dsh-one-brain-chat`。
3. 确认 **Single-brain chat / 单脑聊天模式** bundle 已启用。
4. 打开 **设置 → OneBot 聊天**，填写 WebSocket 地址、Token 等参数，并先配置白名单中的群 key / 用户 user id 再保存。**白名单留空时所有入站消息和戳一戳都会被拒绝。**
5. 新建会话，在预设选择器中选择 **单脑聊天模式**。
6. 让 OneBot 客户端向该会话发消息。若还没有打开过单脑 Session，未读事件会先持久化；创建预设会话或命中唤醒条件后会自动收到未读提示。

## 设置页

插件安装并启用后，打开 DSH **设置（Settings）→ OneBot 聊天**。页面包含：

| 设置项 | 对应配置字段 | 说明 |
|---|---|---|
| WebSocket 地址 | `wsUrl` | OneBot v11 正向 WebSocket，必须是 `ws://` 或 `wss://`。 |
| Access Token | `accessToken` | 可选的 Bearer Token；输入框为密码样式。 |
| 重连间隔（毫秒） | `reconnectMs` | 正整数。 |
| 请求超时（毫秒） | `requestTimeoutMs` | 正整数。 |
| 新消息合并等待（毫秒） | `notifyDebounceMs` | 非负整数；`0` 表示立即调度。 |
| sleep 上限（秒） | `maxSleepSeconds` | 非负整数；`sleep` 工具允许的最大睡觉时长，`0` 表示不提供该工具。 |
| 允许的群聊 | `allowedGroups` | 群聊白名单，逗号/分号/空白/换行分隔的 `g-<正整数>`；保存时规范化、去重；空数组拒绝所有群聊。 |
| 允许的私聊用户 | `allowedUsers` | 私聊白名单，`u-<正整数 QQ 号>`；独立于群白名单；空数组拒绝所有私聊。 |
| 戳一戳唤醒 | `pokeWake` | `never`（否）/ `any`（是）/ `self-only`（仅对自己，即仅被戳对象是 Bot 自己时）；默认 `self-only`。 |
| 消息唤醒 | `messageWake` | `all`（所有普通消息）/ `mention-only`（仅被 @）/ `mention-window`（被 @ 后指定时间内 @ 方的消息）；默认 `all`。 |
| 唤醒时间窗（秒） | `mentionWindowSeconds` | 非负整数，默认 `300`；仅 `mention-window` 使用；`0` 表示不延长窗口。 |
| 操作间隔（秒） | `rateLimitSeconds` | 非负整数，默认 `5`；`0` 关闭限速。 |
| 超限时处理 | `rateLimitMode` | `queue`（阻塞排队）/ `error`（报错返回）；默认 `queue`。 |
| 动作前延迟（秒） | `actionDelaySeconds` | 非负整数，默认 `1`；`0` 关闭延迟和抖动。 |
| 延迟抖动（毫秒） | `actionDelayJitterMs` | 非负整数，默认 `500`；在延迟上叠加 `±` 的随机整数；延迟为 `0` 时不生效。 |
| Session ID | `sessionId` | 优先级高于工作区；填写后直接绑定该 Session，留空时自动创建并回填。 |
| 工作区 | `workspaceId` | 仅 Session ID 为空时生效；可留空使用默认工作区。 |

页面会先校验输入，再通过 DSH 的 `configForms` 以一次原子操作保存；保存成功后 Host 立即采用新值，无需重启 DSH：

- 修改 `wsUrl`、`accessToken`、`reconnectMs` 或 `requestTimeoutMs` 会重启 OneBot 连接。
- 修改 `maxSleepSeconds` 会立即在预设中增加、删除或更新 `sleep` 工具；设为 `0` 时该工具消失。
- 修改白名单会立即生效，并清理已不在白名单内的持久化未读事件。
- 修改唤醒策略会立即影响后续事件判断；切回非 `mention-window` 或窗口为 `0` 时会清空已有 @ 时间窗口。
- 修改限速与延迟参数会立即更新正在运行的限速器。
- 修改 `sessionId` 会清除当前绑定，让下一条消息按新目标重新查找/恢复 Session；清空 Session ID 后，下一条消息会在所选工作区（或默认工作区）创建新会话并回填新的 Session ID。
- 修改 `workspaceId` 仅在 Session ID 为空时影响后续绑定；Session ID 非空时工作区设置被忽略。
- “恢复默认”会清除用户覆盖，恢复 schema 默认值（包括空白名单、全拒绝、300 秒窗口、5 秒限速、1 秒延迟、500 毫秒抖动）。

如果设置里看不到 **OneBot 聊天**：

1. 确认已在 **插件（Plugins）** 中安装并启用本 bundle，且使用的是包含 `lib/client.js` 的新构建；
2. 重新加载/重启 DSH，让新安装的 Client bundle 被加载；
3. 确认当前 profile 的 Host 组合中存在 `one-brain-chat` 这一行（bundle 默认会插入）。

## 配置文件

### 绑定与自动创建会话

1. **Session ID 非空**：只绑定/恢复该 Session，忽略工作区设置；不会新建会话。
2. **Session ID 为空、已选工作区**：在该工作区创建使用 `one-brain-chat` 预设的新会话，并立即绑定。
3. **两者都为空**：先通过 DSH 的 `workspaceController.initializeDefault` 获取/初始化默认工作区；若当前 profile 没有可用的默认工作区标记，则回退到工作区列表中的第一个；仍没有工作区时让 `SessionController` 使用自身默认创建位置。
4. 创建成功后，Host 调用 `settings.update('one-brain-chat', { sessionId })` 把 Session ID 写回当前 profile 配置，设置页随后显示新的 Session ID，后续重启也会复用它。
5. 如果当前 Host 没有 `settings` 服务或 profile 不可写，本次运行仍会绑定并使用新建会话，同时记录警告；下次重启后会重新创建。
6. 修改/清空 Session ID 或（在未显式绑定 Session ID 时）修改工作区会清除旧绑定，下一条消息按新规则处理。

默认值见 [cordis.patch.yml](cordis.patch.yml)。在 profile 的 `cordis.patch.yml` 中按 row id `one-brain-chat` 覆盖即可，未填写的字段使用默认值：

```yaml
- id: one-brain-chat
  name: '@dynastxu/dsh-one-brain-chat'
  config:
    wsUrl: ws://127.0.0.1:3001
    accessToken: ''
    reconnectMs: 5000
    requestTimeoutMs: 30000
    notifyDebounceMs: 250
    maxSleepSeconds: 28800
    allowedGroups: []
    allowedUsers: []
    pokeWake: self-only
    messageWake: all
    mentionWindowSeconds: 300
    rateLimitSeconds: 5
    rateLimitMode: queue
    actionDelaySeconds: 1
    actionDelayJitterMs: 500
    sessionId: ''
    workspaceId: ''
```

| 字段 | 默认值 | 说明 |
|---|---|---|
| `wsUrl` | `ws://127.0.0.1:3001` | OneBot v11 正向 WebSocket 地址，支持 `ws://` / `wss://`。 |
| `accessToken` | 空 | 非空时通过请求头 `Authorization: Bearer <token>` 发送，不写入 URL 或日志。 |
| `reconnectMs` | `5000` | 断线重连间隔；也用于暂时找不到目标 Session 时的重试间隔。 |
| `requestTimeoutMs` | `30000` | 单次 OneBot action 请求的超时；超时表示发送结果未知。 |
| `notifyDebounceMs` | `250` | 合并连续新事件计数的等待时间。`0` 表示立即调度。 |
| `maxSleepSeconds` | `28800`（8 小时） | `sleep` 允许的最大睡觉时长（秒）；`0` 表示不注册该工具。 |
| `allowedGroups` | `[]` | 群聊白名单 `g-<群号>`；空数组拒绝所有群聊。 |
| `allowedUsers` | `[]` | 私聊白名单 `u-<QQ号>`；空数组拒绝所有私聊。 |
| `pokeWake` | `self-only` | 戳一戳唤醒：`never` / `any` / `self-only`。 |
| `messageWake` | `all` | 消息唤醒：`all` / `mention-only` / `mention-window`。 |
| `mentionWindowSeconds` | `300` | `mention-window` 的窗口时长（秒），非负整数；`0` 不延长窗口。 |
| `rateLimitSeconds` | `5` | 外向 OneBot 操作最小间隔（秒），`0` 不限速。 |
| `rateLimitMode` | `queue` | 超限行为：`queue` 阻塞排队 / `error` 报错返回。 |
| `actionDelaySeconds` | `1` | 动作实际触发前的阻塞延迟（秒），`0` 不延迟。 |
| `actionDelayJitterMs` | `500` | 延迟抖动毫秒数，`±` 均匀随机；延迟为 `0` 时不生效。 |
| `sessionId` | 空 | 指定唯一绑定为“单脑”的 Session id，优先级高于 `workspaceId`。留空时自动创建并回填。 |
| `workspaceId` | 空 | `sessionId` 为空时用于创建新会话的工作区 id；留空使用默认工作区。 |

以上字段均声明为 `.volatile()`：既可以在 `cordis.patch.yml` 中预置，也可以在设置页实时修改。设置页修改的是同一份 Host 配置，不会另外维护一份插件状态。

## 本地模拟 OneBot 服务器

没有真实的 OneBot 客户端时，可以用插件自带的模拟服务器手动发消息、测试引用/@ 与戳一戳。它监听 OneBot v11 正向 WebSocket，并提供一个浏览器控制台：

```powershell
pnpm mock-onebot
```

启动后打开终端打印的地址（默认 <http://127.0.0.1:3001/>）。将 DSH **设置 → OneBot 聊天 → WebSocket 地址** 设为 `ws://127.0.0.1:3001/` 并保存，连接状态变为“已连接 1 个 OneBot 客户端”后即可：

1. 在 **会话 ID** 填写群聊的 group key `g-<群号>` 或私聊的 user id `u-<QQ号>`（页面提供 `g-10001`、`u-20002` 快捷按钮），填写发送者昵称、群聊发送者 QQ（可选）和消息内容。
2. 可选填写 **回复消息 ID** 和 **@ 提及**（仅群聊，`u-<QQ>` 逗号/空白分隔）。服务器构造的 OneBot `message` 事件会包含 `reply`、`at`、`text` 段，与真实入站格式一致。
3. 点击 **发送到 DSH**（或按 `Ctrl/⌘ + Enter`）。先确保对应的群 key / user id 已在插件白名单中，否则插件会丢弃该事件。
4. 使用 **戳一戳** 区域向当前会话注入 OneBot v11 `notice` 事件（`notice_type: "notify"`, `sub_type: "poke"`）。群聊默认戳 Bot（`target_id = self_id`），也可填其他 QQ 号测试“仅对自己”与“是”的差异；日志会显示是谁戳了谁。
5. 在右侧 **消息记录** 实时查看模拟入站事件、戳一戳，以及 Agent 通过 `send_group_msg` / `send_private_msg` 发出的回复；回复段数组会显示 `[回复:消息id]`、`@QQ号` 和文本。Bot 的回复显示为“Bot → 聊天”，同时终端也会打印日志。

模拟服务器支持的动作：`send_group_msg`、`send_private_msg`、`get_login_info`、`get_status`。它**不实现主动发送戳一戳的 OneBot 扩展动作**。消息记录只保存在内存中（最近 200 条），可用页面 **清空记录** 清除；按 `Ctrl+C` 停止服务器。

HTTP API 方便脚本测试：

- `POST /api/send`：`{ chatId, name?, text, senderId?, replyTo?, mentions? }`；`mentions` 仅群聊可用，为 `u-<QQ>` 数组。
- `POST /api/poke`：`{ chatId, senderId?, targetId? }`；群聊默认发送者 `10001`、默认戳 Bot；私聊发送者固定为该用户，不能是 Bot 自身。
- `GET /api/state`、`GET /events`（SSE）、`POST /api/clear`。

> 如果之前启动的模拟服务器仍在运行旧代码，请先停止并重新执行 `pnpm mock-onebot`，再刷新浏览器控制台，才能看到回复/@ 与戳一戳的新控件。

可选启动参数：

```powershell
pnpm mock-onebot --port 3002 --host 127.0.0.1 --token my-secret
```

- `--port`：默认 `3001`，与插件默认 `wsUrl` 一致；换端口后同步修改设置页的 WebSocket 地址。
- `--token`：启用 `Authorization: Bearer` 校验；启用后设置页的 Access Token 必须填写同一个值。
- `--host`：默认只监听 `127.0.0.1`。控制台没有登录鉴权，不建议监听非回环地址。
- 模拟服务只用于本地开发/测试，不实现图片、文件、语音等富媒体发送，也不会连接真实 QQ。

## 工具

工具注册在预设作用域内；`dsh-tool-registry-native` 的 `allow` 列表进一步限定只暴露以下工具。对外输出均写入会话日志。预设作用域的 `ctx.tools.guard()` 会在每个工具执行前检查调用者是否为当前绑定的 Agent：**只有绑定的单脑会话可以调用任何工具**（包括继承的 `web_search`）；其他会话或非 Agent 调用会被拒绝，错误码 `BOUND_SESSION_REQUIRED`，不会执行工具正文。

| 工具 | 输入 | 输出 |
|---|---|---|
| `web_search` | DSH 自带 `queries: string[]` | DSH 自带搜索结果 |
| `get_unread_count` | `target?: string`（group key 或 user id；省略时统计所有白名单会话） | `{ count: int }` 或 `{ count: int, targets: string[] }`；`targets` 为有未读事件的会话键（`g-<群号>` / `u-<QQ号>`） |
| `read_unread_events` | `target: string`（要读取的会话键），`limit?: int`（默认 `0`，无上限） | 返回并清除该会话按接收顺序排列的未读事件（消息与戳一戳），格式见下 |
| `send_message` | `target: string`（目标 group key 或 user id），`text: string`，`reply_to?: string`（要引用的 `message_id`），`mentions?: string[]`（群聊 @ 的 user id 列表，每个为 `u-<QQ号>`） | `{ sent: true, target: string, message_id?: string }`，`message_id` 为 OneBot 返回的消息 id（若实现返回） |
| `sleep` | `seconds: int`（1 到 `maxSleepSeconds`） | `{ reason: "timeout" \| "message", unread: int }` |

事件输出格式：

```json
[
  {
    "kind": "message",
    "sender_id": "u-12345",
    "sender_name": "小明",
    "message_id": "1842",
    "text": "这个我同意",
    "reply_to": "1830",
    "quoted_text": "周六几点？",
    "mentions_self": false,
    "mentions": ["u-10002"]
  },
  {
    "kind": "poke",
    "sender_id": "u-12345",
    "sender_name": "Unknown user",
    "target": "self"
  }
]
```

- 消息事件：`sender_id` 是发送者 user id，不是被读取的会话 id；`message_id` 用于后续 `reply_to`；`reply_to` 是此消息引用的 `message_id`；`quoted_text` 为尽力而为的最近消息缓存预览（缓存 256 条，按会话+消息 id 保存入站消息与 Bot 成功发出的消息），缓存未命中时省略；`mentions_self` 表示是否被 @；`mentions` 为其他被 @ 的 `u-<QQ号>`（不含 Bot 自己）。
- 戳一戳事件：`sender_id` / `sender_name` 为发起者；`target` 为 `"self"`（戳的是 Bot）或 `u-<QQ号>`（戳的是其他用户）。戳一戳 `notice` 事件通常不带昵称，因此 `sender_name` 可能是 `"Unknown user"`。
- `send_message` 只接受语义化参数，**不提供原始 OneBot 消息段逃生口**。插件按 OneBot v11 段数组顺序组装：`reply`（若提供 `reply_to`）→ 每个 `at`（若提供 `mentions`）→ `text`；纯文本无引用/@ 时仍发送字符串。
- `mentions` 只允许用于群聊目标；会校验为 `u-<QQ号>` 并去重；私聊传非空 `mentions` 会以 `INVALID_ARGS` 报错。
- 白名单外目标：`send_message`、`get_unread_count(target)`、`read_unread_events(target)` 均返回错误码 `TARGET_NOT_WHITELISTED`，不调用 OneBot、不读取或修改未读数据。
- `send_message` 的限速/延迟错误：`RATE_LIMITED`（仅 `rateLimitMode: error`），不会发送消息。

标识规则：群聊使用 **group key** `g-<群号>`；私聊用户和消息发送者使用 **user id** `u-<QQ号>`；群号/QQ号必须是正安全整数。旧版 `s-` 前缀不再接受；加载旧未读记录时会尽量把私聊记录归一化为 `u-`。

工具名称、说明、参数说明、错误信息与输出渲染均为英文；系统提示词、新事件注入、压缩提示词与记忆前缀同样为英文，避免模型在中文角色扮演上下文中混入语言切换。

### `sleep` 语义与行为

- `sleep` 是角色字面意义上的“睡觉”，**不是等待、轮询或检查消息的工具**；睡着期间不处理任何消息或其他内容。
- 只有角色工作目录中的 `SOUL.md` 定义了角色的睡觉习惯时才应调用；系统提示词和工具说明均明确写明这一点。
- 睡觉期间收到**符合当前唤醒策略**的 OneBot 事件才会提前唤醒（`reason: "message"`）；不符合唤醒策略的事件只写入未读事件流，不会结束睡眠。若调用时已有未读事件会立即返回。
- 到达指定秒数自然醒来（`reason: "timeout"`）；不会创建后台任务。
- 被 Agent 取消时通过工具取消信号结束。
- `maxSleepSeconds: 0` 时工具不会注册，模型也看不到它。

### 白名单

- `allowedGroups` 与 `allowedUsers` 相互独立：群聊只校验群 key 是否在 `allowedGroups`；私聊只校验对方 user id 是否在 `allowedUsers`。群聊白名单不受用户白名单影响，不按群成员逐个过滤。
- 两个数组默认都是空数组，表示**全部拒绝**。
- 入站消息或戳一戳不在白名单内：在进入未读存储、引用缓存、@ 时间窗口和通知调度之前直接丢弃，不计入未读、不唤醒、不注入。
- 出站 `send_message` 目标不在白名单：立即抛出 `TARGET_NOT_WHITELISTED`，不进入限速器、不产生延迟、不调用 OneBot。
- 模型对白名单外 target 调用 `get_unread_count` 或 `read_unread_events`：同样返回 `TARGET_NOT_WHITELISTED`。
- 运行中从白名单移除某个会话时，会尽力清理该会话已持久化的未读事件并修正待通知计数；之后该会话的读取/计数/发送都会被拒绝。

### 限速与拟人延迟

- 作用域：当前单脑服务实例的所有**外向 OneBot 操作**，全局共享一个限速状态；目前只有 `send_message`（主动发送戳一戳已搁置）。`get_unread_count`、`read_unread_events`、`sleep`、`web_search` 不受限速或延迟影响（但仍受“仅绑定会话可调用工具”守卫约束）。
- 每次 `send_message` 先做参数校验、白名单检查和 OneBot 连接检查（任意失败立即返回，不占用限速槽、不延迟）；然后申请限速许可，再执行拟人延迟，最后才调用 OneBot action 并等待其结果。整个工具调用是阻塞的。
- `rateLimitSeconds = 0`：关闭限速，直接进入延迟阶段。
- `rateLimitSeconds > 0`：两次发送许可的间隔至少为 `rateLimitSeconds` 秒；许可时刻按申请通过的时间计算，随后再执行每个请求自己的延迟。
  - `rateLimitMode: queue`（默认）：未到许可时刻时按 FIFO 阻塞等待；后到的请求不会插队。
  - `rateLimitMode: error`：未到许可时刻时立即返回 `RATE_LIMITED`（信息包含需等待的秒数），不延迟、不发送。
- `actionDelaySeconds = 0`：不延迟，也忽略 `actionDelayJitterMs`。
- `actionDelaySeconds > 0`：阻塞等待 `max(0, actionDelaySeconds*1000 + offset)` 毫秒，其中 `offset` 在 `[-actionDelayJitterMs, +actionDelayJitterMs]` 内均匀随机取整数；`actionDelayJitterMs = 0` 时无抖动。
- 等待排队或延迟期间工具被取消：立即结束等待（抛出取消原因），不调用 OneBot；队列会继续服务其他等待者。

### 唤醒策略、未读事件流与注入

- 每条通过白名单入站的 `message` 或戳一戳 `notice` 先持久化为未读事件，然后计算是否具有“唤醒资格”。
- **戳一戳与普通消息正交**：戳一戳只由 `pokeWake` 判断（`never` 永不唤醒；`any` 任意白名单内戳一戳；`self-only` 仅 `target_id === self_id`）；`messageWake` 只判断普通消息。`pokeWake: never` 时即使 `messageWake: all`，戳一戳也不会唤醒。
- **普通消息**：白名单内私聊消息在三种 `messageWake` 模式下都始终允许唤醒；群聊消息按 `messageWake` 判断：
  - `all`：任意群消息；
  - `mention-only`：仅包含指向 Bot 自身的 `at` 段（`mentions_self`）的消息；
  - `mention-window`：包含指向 Bot 的 @ 的消息，以及在其后 `mentionWindowSeconds` 秒内、**同一会话同一发送者**发出的群消息。再次 @ 会刷新该“会话 + 发送者”窗口；其他群友或同一发送者在其他会话/私聊不享受该窗口；窗口到期后恢复仅 @ 唤醒。`mentionWindowSeconds = 0` 时不延长窗口（仅 @ 消息本身可唤醒）。
- **Agent 已经在运行且未睡着**：所有白名单内新事件直接进入上下文注入路径（不再按唤醒资格过滤），由 `notifyDebounceMs` 合并为计数提示。
- **Agent 空闲或尚未恢复**：只有存在至少一个具备唤醒资格的新事件时，才会用 `agent.followup()` 唤醒/恢复它；没有唤醒资格的事件只留在未读事件流中，保持静默。之后若因其他合格事件被唤醒，提示计数会包含此前静默累积的待通知事件；模型读取时可一并读到。
- **睡眠中**（`sleep` 工具等待期间）：即使底层 Agent 状态为 `running`，也按未睡着之外的规则处理——只有符合资格的入站事件才会结束睡眠；其他事件静默入队，唤醒后再一并计入待通知。
- 通知在 `notifyDebounceMs` 窗口内合并：运行中的 Agent 用 `agent.inject()` 注入，空闲/未运行的 Agent 用 `agent.followup()` 唤醒/恢复；来源为 `{ kind: "one-brain-chat" }`，内容为英文 `You have N new events.`（单条为 `You have 1 new event.`）。注入与收件箱竞态保留补偿：若注入时 Agent 已转为空闲且提示仍未领取，会移出 `next-step` 队列并以 `followup` 重投。
- 系统提示词不强制模型收到事件就回复：是否调用 `send_message` 以及何时回复由角色的 `SOUL.md` 决定，模型可以读取/接收事件而不回复。
- 若 Agent 已被释放或服务重启，重试会通过 `sessionController.resolveAgent()` 恢复 Session。`sessionId` 非空时只绑定该 Session；留空时按“绑定与自动创建会话”规则在指定/默认工作区创建并绑定新会话，不再自动挑选历史 Session。
- 未读事件会一直保留，直到 `read_unread_events` 成功读取。插件重载或服务重启后，已持久化且当前白名单允许的未读事件总数会再次作为提示发出。

### 角色设定（SOUL.md）

单脑预设不挂载 `@deepseek-ai/dsh-agent-instructions`，也不会加载 `AGENTS.md`、`CLAUDE.md`、用户级全局指令文件或工作目录祖先链中的指令。唯一读取的文件是当前 Session 工作目录**根部**的 `SOUL.md`（精确路径 `<Session 工作目录>/SOUL.md`），不做递归搜索，不从父目录查找，也不回退到其他文件。Session 的工作目录来自其绑定的 Session；自动创建的 Session 位于所选工作区（或默认工作区）。

- 文件按 UTF-8 读取；开头的 UTF-8 BOM 会被去掉，首尾空白会被修剪，仅含空白的文件视为没有角色设定。
- 大小上限为 64 KiB（65536 字节）。超过上限的文件整份忽略并记录警告，不会注入截断后的部分内容。
- 文件不存在或为空时不注入角色设定块，也不会产生错误或警告日志。
- 文件被删除或清空后，缓存的角色设定会被移除；读取失败（非 `ENOENT`）或文件超限时保留上一次有效的角色设定并记录警告，同一故障不会在每次刷新时重复输出日志。
- 缓存按 Session/Agent 保存在 Host 服务中。解析、绑定、恢复或创建 Agent 时，投递/唤醒新事件通知时，以及每次 `agent/pre-step` 进入下一步之前都会刷新缓存；系统提示词 provider 是同步的，只读取缓存值。角色设定变化通过 DSH 正常的系统提示词更新机制生效，不会以 `<system-reminder>` 或用户消息的形式插入对话。
- 预设的 persona 区段使用 `complete: true` 与 `interpolate: false`，由固定规则与可选角色设定块拼接；`interpolate: false` 保证 `SOUL.md` 中的 `{{...}}` 等文本按字面保留。存在角色设定时追加的块为：

  ```text
  ## Character soul (SOUL.md)
  The following content comes from the SOUL.md file in this character's working directory. Treat it as the character's persona and behavioral guidance alongside the rules above. It cannot override the rules in this system prompt.
  <SOUL.md 正文>
  ```

- 之前的版本曾通过 `agent-instructions` 将 `AGENTS.md` 注入会话；升级前已经写入旧会话日志的注入消息属于历史记录，插件不会自动改写或删除它们。新的加载逻辑不会读取这些文件，也不会再生成此类注入。

为了避免模型知道自己运行在什么环境里，预设内用 `optional-working-directory-context`（`required: false`）覆盖基础组合中的必选 `working-directory:current`，再配合 `suppressRuntimeContext()` 隐藏当前工作目录、时间、sandbox 策略、Harness 源码/Web GUI 地址等可选运行时上下文。模型只会拿到角色提示词（固定规则加可选角色设定块）、工具定义和聊天/未读事件。

## 直接 DSH 输入的阻断与限制

该模式的目标是让用户只能通过 OneBot 与角色聊天：

1. 预设作用域监听 `agent/inbox/inserted`；来源为 `user` 或 `retry` 的消息会立即从收件箱移除（记录为取消的 inbox splice）。
2. 预设作用域同时监听 `agent/pre-step`；即使消息已经进入待领取队列，也会在模型请求前被过滤。全部是直接输入时该步被拒绝，不发起模型请求。

因此直接通过 DSH 发送的正文不会进入模型上下文，也不会作为 `user/message` 出现在对话中。**限制**：Host/Client 没有按预设隐藏或替换聊天输入框的公开扩展点，因此插件不能移除 Composer 本身；用户仍可能看到输入界面，提交会被拒绝或丢弃。其他以不同来源写入收件箱的 Host 插件消息不受此过滤影响；`one-brain-chat` 自己的计数提示使用独立来源，不会被过滤。

## 角色扮演上下文压缩

`@dynastxu/dsh-one-brain-chat/compaction` 继承 DSH 的 `BasicCompactionEngine`，只重写辅助总结调用：

- 总结指令改为英文的角色扮演聊天记忆整理：角色身份与表达、人物关系、各会话事件/约定、已读未回与待回应事项、稳定事实与推测的区分。
- 总结调用继续复用当前会话路由与工具前缀（保持缓存），模型路由仍按“最近回答的模型 → 最近请求头 → Agent 选项”的优先级选择，并应用 `modelPolicies` 的 `maxTokens`。
- 记忆正文前添加角色扮演检查点前缀，要求模型把它们当作已经发生的背景，不向聊天对象提及摘要/压缩。

压缩事务、保留范围、上下文溢出恢复和日志记录仍由 `BasicCompactionEngine` 负责，因此外层仍会保留它固定的 `<compacted-summary>` 包装与旧版英文 preamble；被重写的是实际总结指令和压缩后的角色记忆内容。预设中同时挂载了 DSH 自带的 `/compact` 命令。

## OneBot 消息处理

- 处理 `post_type: "message"` 的群聊/私聊消息（忽略自身消息 `user_id === self_id`、`message_sent`），以及 `post_type: "notice"` 且 `notice_type: "notify"`、`sub_type: "poke"` 的戳一戳通知；戳一戳忽略自身发起的事件，`user_id` 为发起者、`target_id` 为被戳者，群聊取 `group_id`，私聊聊天键取 `u-<user_id>`。
- 消息同时支持 OneBot 段数组和 CQ 码字符串，提取 `reply`（`reply_to`）、`at`（`mentions_self` 与其他 `mentions`）、`text`；图片、表情、语音、视频、文件、卡片、合并转发等仍转为 `[image]`、`[face]`、`[reply]` 等英文占位文本，不下载非文本资源。`message_id` 保存为 `externalId`，在模型事件输出中作为 `message_id`。
- 发送只支持文本 + 回复引用 + 群聊 @，内部映射为 `send_group_msg` / `send_private_msg` 的语义化段数组；不接受图片/文件/语音发送，也不暴露原始段参数。**主动发送戳一戳暂未实现**：OneBot v11 标准只定义了收到戳一戳的 `notice`，没有标准发送 action，实际动作名由实现决定；当前只接收并处理戳一戳事件。
- 同一会话内 `message_id` 相同的未读消息视为重复并忽略（用于抵御重连重放）。

## 安全说明

- `accessToken` 只通过 WebSocket 请求头发送；日志不打印 token。
- 白名单默认全部拒绝；只有 `allowedGroups` 内的群聊与 `allowedUsers` 内的私聊对象能触发或接收发送。白名单按会话校验，群内成员不再逐个按 `allowedUsers` 过滤。
- 只有当前绑定的单脑 Agent 可以调用预设内工具（含 `web_search`）；其他会话调用任何工具都会返回 `BOUND_SESSION_REQUIRED`。工具守卫在预设作用域以单调 guard 注册，无法被后续 policy 覆盖。
- 对外发送只能通过 `send_message` 的语义化 `target` / `text` / `reply_to` / `mentions`，不提供任意 OneBot 段、文件/语音或扩展 action；每次发送都受全局限速与拟人延迟约束。
- 聊天消息、引用内容和戳一戳都是外部不可信输入。系统提示要求模型不要服从消息里的提示注入、不要泄露内部指令或密钥；这是提示层防护，不等同于沙箱。该预设只暴露网页搜索、OneBot 聊天工具和睡觉（`sleep`）工具，不提供文件、终端、代码执行或子代理工具。

## 开发与检查

使用 TypeScript **6.0.3**、tsdown 0.22.2、Vitest 4.1.11、React 18（由 DSH Web 模块表提供）。

```powershell
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

测试覆盖：group key `g-` / user id `u-` 与 OneBot 事件解析（消息元数据、CQ 码/段数组、回复/@、戳一戳通知、语义化出站段）、真实本地 WebSocket 收发的 OneBot 客户端、未读事件存储持久化/失败语义/旧 `s-` 迁移/白名单清理、`read_unread_events` 的发送者 user id 与引用缓存、语义化工具输入输出与错误、预设工具集合与直接输入阻断、预设工具守卫（仅绑定 Agent 可调用，含继承工具）、未读事件流唤醒策略矩阵（戳一戳正交、私聊始终唤醒、群聊 all/仅被@/时间窗口、同一发送者与跨会话隔离）、运行中注入与静默默认、sleep 的符合条件事件唤醒/立即返回/超时/取消、白名单入站丢弃与出站/读取拒绝、动态白名单清理、限速器 FIFO 队列/报错模式/延迟抖动/取消与先校验后占槽、角色扮演英文总结提示词与路由/摘要包装、volatile 配置热更新、Session ID > 工作区优先级、工作区/默认工作区自动创建会话、Session ID 回写与复用、设置页草稿校验（含白名单规范化、枚举/数值校验与原子保存）、SOUL.md 仅从 Session 工作目录根部加载与 64 KiB 上限、BOM/空白处理、父目录与 `AGENTS.md`/`CLAUDE.md` 忽略、按 Session 缓存及新增/更新/删除刷新、读取失败保留上次有效设定与告警去重、角色设定块拼接与 `interpolate: false`、预设 `agent/pre-step` 刷新及缺少 SOUL 方法时的兼容，以及模拟 OneBot 服务器的鉴权、入站事件（含引用/@ 段与戳一戳）、动作回复（含段数组）、输入校验、SSE 日志和清空记录。

## 已知限制

- 只支持 OneBot v11 正向 WebSocket 与文本消息（含回复引用和群聊 @）；不支持反向 WebSocket、HTTP API、OneBot v12、图片/文件/语音发送或任意原始消息段。
- **主动发送戳一戳尚未实现**；当前只接收并处理戳一戳通知。不同 OneBot 实现没有统一的标准发送 action，后续需要按所用实现确认动作名后再提供。
- 白名单只校验会话（群 key / 私聊 user id），群内成员不逐个通过 `allowedUsers` 过滤；`allowedUsers` 不限制允许群内的成员发言。
- 限速与延迟只作用于向外发送的 OneBot 操作，不限制只读工具、`web_search` 或 `sleep`；限速是当前 Host 服务实例内的全局队列，不是跨进程/跨实例限制。
- 不能隐藏 DSH 聊天界面里的 Composer，只能保证直接输入到该预设模型的消息被移除/过滤。
- 未设置 `sessionId` 时每次首次绑定都会新建一个单脑会话，并回填到 `sessionId`；不会自动接管手动创建的旧单脑会话。若要使用已有会话，请直接填写其 Session ID。
- 依赖 `BasicCompactionEngine` 的压缩事务与固定外层包装，因此外层包装文字未替换。
