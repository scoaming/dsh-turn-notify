# dsh-turn-notify

DeepSeek Harness（DSH）插件：回复结束、或有会话在等你批准/回答/确认计划时，在**屏幕右下角弹出置顶卡片**——DSH 窗口最小化、被别的程序盖住、甚至开着 Windows 专注助手（免打扰）都照常显示。

窗口内的重复提示已经去掉，只剩屏幕角落那一张原生卡。

## 功能

| 场景 | 卡片 |
| --- | --- |
| 回复结束 | 蓝色「会话完成」 |
| 工具调用等你批准 | 橙色「需要你批准」 |
| 提问等你回答 | 橙色「需要你回答」 |
| 计划等你确认 | 橙色「计划待确认」 |

- 卡片是独立的顶层窗口：置顶、无边框、不占任务栏、不抢焦点；
- 点卡片本体把 DSH 窗口还原并切到前台；点「知道了」或 × 只关卡片；
- 完成卡 45 秒自动消失，等待处理的卡 120 秒；最多同时 3 张，超出的丢最早的；
- 窗口不在前台期间给窗口标题加 `●` 标记，回到窗口即清除；
- 设置 → 通用 → **回答完成通知**：两个测试按钮（完成卡 / 等待卡），可当场验证链路。

## 安装

```bash
dsh plugin --profile desktop add github:scoaming/dsh-turn-notify
```

装完要两步才能生效：

1. **重启 DSH**（宿主侧路由与 PowerShell 弹窗脚本需要重启才会加载）；
2. 打开 设置 → 插件（或侧边栏「插件」面板），在已安装列表里找到「回答完成通知」，点**启用**。

启用后用设置行里的「发送测试通知」验证：屏幕右下角应该立刻出现一张蓝色卡片。

本地目录方式（自己改代码时用）：

```bash
dsh plugin --profile desktop add link:C:/path/to/dsh-turn-notify
```

## 平台

- 原生卡片依赖 Windows PowerShell 5.1 + .NET WinForms，**目前仅 Windows 生效**；
- macOS / Linux 上插件可以加载，但不会弹原生卡（可以后续补平台实现，欢迎 PR）。

## 工作原理

1. 渲染层 `client.js` 在 `shell.overlay` 里盯着会话状态：回合结束、或 `useSessionPendingInteraction` 里出现待处理交互；
2. 窗口不在前台时 `POST /turn-notify/popup`；
3. 宿主 `index.js` 用 `webServer.register` 提供该路由（另有 `GET /turn-notify/health` 自检）；
4. 路由 spawn `popup.ps1 -Payload <base64>`，脚本用 WinForms 画一个 `WS_EX_TOPMOST | WS_EX_TOOLWINDOW` 的无边框窗口，标题/正文/按钮全部自绘；
5. 点击卡片时脚本 `ShowWindow` + `SetForegroundWindow` 把 DSH 拉回前台。

细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## 目录

```
index.js            宿主侧：HTTP 路由 + spawn 弹窗进程
client.js           渲染层：状态监听 + 设置行
popup.ps1           WinForms 置顶卡片（纯 ASCII，文案走 base64 payload）
cordis.patch.yml    插件挂载行
locale/             界面文案（zh / en）
docs/DETAIL.md      设计与实现说明
```

## 开发

没有构建步骤，仓库里的 JS 就是运行时加载的代码。改 `client.js` 后 `Ctrl+R` 刷新页面即可；改 `index.js` / `popup.ps1` 需重启 DSH。

## License

[MIT](LICENSE)
