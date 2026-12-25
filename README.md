<div align="center">
  <img src="icon-src.png" alt="DesktopPet 图标" width="120" />
  <h1>DesktopPet 桌宠</h1>
  <p><strong>住在你桌面上的 Live2D 小伙伴</strong><br/>打字它敲键盘，动鼠标它的手跟着走，内置 5 个热门模型 + 模型商店 61 个可下载</p>

  <p>
    <a href="https://pet.salvater.cn/"><img src="https://img.shields.io/badge/官网-pet.salvater.cn-F97316" alt="官网" /></a>
    <a href="https://github.com/salvaters/desktopPet/releases"><img src="https://img.shields.io/github/v/release/salvaters/desktopPet?label=下载&color=2563EB" alt="Release" /></a>
    <img src="https://img.shields.io/badge/平台-macOS%20%7C%20Windows-0F172A" alt="平台" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8D8" alt="Tauri 2" />
  </p>

  <p><a href="https://pet.salvater.cn/"><strong>👉 立即下载（官网）</strong></a> · <a href="https://github.com/salvaters/desktopPet/releases">GitHub Releases</a></p>

  <p>
    <img src="website/public/covers/m01.png" width="110" alt="模型：恐龙流萤" />
    <img src="website/public/covers/m02.png" width="110" alt="模型：动力小猫" />
    <img src="website/public/covers/m03.png" width="110" alt="模型：镜流" />
    <img src="website/public/covers/m04.png" width="110" alt="模型：流萤" />
    <img src="website/public/covers/m05.png" width="110" alt="模型：银狼" />
  </p>
  <p><sub>内置 5 个热门模型 · 模型商店另有 61 个可下载（zip 导入即用）· BongoCat / Live2D 双格式</sub></p>
</div>

---

## ✨ 特性

| | |
|---|---|
| 🎭 **模型商店** | 安装包内置 5 个热门模型（安装包从 275MB 瘦到 73MB）；[模型商店](https://pet.salvater.cn/#store) 另有 61 个可下载，zip 导入即用、校准参数随 id 自动匹配 |
| ⌨️ **逐键互动** | 你打字它就在键盘上敲，对应键帽弹出，不同模型各自的手型与键帽贴图 |
| 🖱️ **鼠标手跟随** | 鼠标移到哪，它的手就滑到哪；左右键按下也有对应动作 |
| 💬 **AI 对话 + 用量徽章** | 复用 Claude Code 凭证直接开聊；HUD 实时显示 5 小时窗口与月度用量 |
| 🪟 **桌面级交互** | 透明置顶、点击穿透、悬停隐藏、自由拖拽，双平台一致体验 |
| 🕘 **上下班作息** | 设置上下班时间与工作日，到点提醒、提前提醒，还能提前下班 |
| 💬 **微信消息提醒** | 读取系统通知中心里的微信消息，在宠物旁弹出气泡提示 |
| 🍅 **番茄钟与音效** | 内置番茄钟倒计时、按键音效、久坐提醒与按键统计等小工具 |

## 📦 安装

到 **[官网下载页](https://pet.salvater.cn/)** 或 [GitHub Releases](https://github.com/salvaters/desktopPet/releases) 获取对应平台的安装包。

- **macOS**：提示「无法验证开发者」→ 在「应用程序」里右键 DesktopPet → 打开；提示「已损坏」→ 终端执行 `xattr -cr /Applications/DesktopPet.app`
- **Windows**：SmartScreen 提示 →「更多信息」→「仍要运行」（未购买代码签名证书的常见提示）

## 🛠 技术栈

| 层 | 技术 |
|---|---|
| 壳 / 系统集成 | **Tauri 2**（Rust，macOS 透明窗口需 `macOSPrivateApi: true`） |
| 全局键盘/鼠标感知 | 系统状态查询轮询：macOS `CGEventSource*` / Windows `GetAsyncKeyState`（**双平台均无需任何授权**，60Hz 逐键边沿检测） |
| 前台应用检测 | macOS `NSWorkspace` / Windows `GetForegroundWindow`（均无需权限） |
| 动画渲染 | WebView（WKWebView / WebView2）内跑 `pixi.js` + `pixi-live2d-display` + Cubism Web SDK |
| AI 对话 | Anthropic Messages API（reqwest + rustls，凭证复用 Claude Code 配置，应用不存 key） |
| 官网 | Vue 3 落地页（GitHub Pages + 飞牛 NAS OpenResty 双部署） |

## 🏗 架构

```
Rust (src-tauri)
  input.rs       全局键盘/鼠标感知（轮询）→ emit pet:key / pet:mouse / pet:mouse-btn
  activity.rs    前台应用轮询    → emit pet:app {name, bundleId}
  chat.rs        AI 对话（Messages API，凭证解析与请求均不出 Rust 侧）
  quota.rs       AI 用量查询（5h 窗口 + 月度总量）
  commands.rs    set_ignore_cursor_events / start_window_drag / 权限辅助命令
  overlay.rs     macOS 全屏覆盖（NSPanel 运行时改类 + 看护线程）/ Win topmost 校验
  main.rs        透明置顶窗口 + 托盘/菜单栏
        │ IPC 事件
前端 (src)
  state.ts       状态机 idle/typing/working/sleeping/dragging（FPS 分档 60/30/12）
  main.ts        输入处理 / ticker / 布局适配 / 事件桥接
  model.ts       Live2D 模型加载（路径重写防 asset scope 403）
  overlays.ts    键帽覆盖层 + 合成气泡（BongoCat 参数驱动）
  hud.ts         HUD 徽章 + 对话面板 + 作息 + AI 用量
```

设计要点：

- **输入感知用轮询而非事件钩子**：rdev 的事件回调在新版 macOS 上有主线程断言崩溃 bug（HIToolbox API 限制），且事件钩子需要辅助功能授权。改用公开状态查询 API（`CGEventSourceSecondsSinceLastEventType` / `GetAsyncKeyState`）以 ~30Hz 轮询，**双平台零授权**，打字/点击检测精度 ~33ms，对宠物反应动画完全够用。
- **所有交互统一走全局输入流**：鼠标坐标由 Rust 层归一化后推给前端做 hitTest，悬停在宠物身上才解除点击穿透（macOS 上 Electron 的 `forward:true` 在 Tauri 不可用）。
- **钩子回调只做节流 + emit**，复杂逻辑一律丢给渲染进程。
- 交互态 60 FPS / 工作态 30 / 睡眠 12，挂机不烧电池。

## 💻 开发

参与贡献请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)（环境准备、提交规范、架构红线）。

```bash
npm install
npx vite --port 1420 &        # 或 npm run dev
./src-tauri/target/debug/desktop-pet   # 直接跑二进制（需要 WindowServer 权限，
                                       # 从终端正常启动即可）
# 或一步到位：
npm run tauri:dev
```

### macOS 说明

- **无需辅助功能授权**——输入感知用公开 API 轮询，没有 TCC 授权环节。
- 透明窗口依赖 `macOSPrivateApi: true`（已配置），这是 Tauri 在 macOS 上透明窗口的硬性要求。
- 用户在密码框输入时（Secure Input）不影响状态查询轮询，宠物仍能感知打字。

### Windows 构建注意事项

- 代码无需管理员权限即可监听键盘。
- 无签名 exe + 全局键盘钩子容易被杀软误报，**正式分发必须代码签名**。
- 需要用户安装 WebView2（Win10/11 一般自带，安装器可自动装）。

## 📦 打包

```bash
npm run tauri build   # 产物: dmg / nsis 安装包
```

正式发布前：

1. 修改 `src-tauri/tauri.conf.json` 的 `identifier` 与 `productName`
2. 替换 `icon-src.png` 后重新 `npx tauri icon`
3. macOS 签名 + 公证（需要 Apple Developer 账号）
4. Live2D：阅读《Cubism SDK Release License》（年营收 <1000 万日元免费），并替换官方示例模型为有商用授权的模型

## 🗺 路线图

- [x] M1 透明窗口 + Live2D 模型 + 拖拽 + 托盘 + 眼神跟随 + 点击穿透
- [x] M2 键盘监听 → 打字反应；前台应用 → working 态；空闲 → 睡眠
- [x] M6 逐键输入 → 爪动画/键帽（BongoCat 参数驱动）+ 导入时纹理自动降采样
- [x] M5 设置窗口（Vue 3，托盘"设置…"）+ 模型商店（zip 导入/切换/删除）+ 配置持久化（原子写 + 窗口位置记忆）+ BongoCat 格式模型支持
- [x] M8 开机自启 + 单实例（二次启动唤起设置窗口）
- [x] M12 内置插件系统（trait 扩展点 + 会话按键统计 + 久坐提醒，设置页可开关）
- [x] M11 自动更新链路 + 打包 CI 底座（见 RELEASE.md）
- [x] M10 i18n 中英（托盘/设置/HUD）+ 手柄输入（gilrs）+ 结构化日志
- [x] M9 按键音效（合成音色+独立音频线程）+ 番茄钟（专注/休息循环+倒计时徽章）
- [x] M7 悬停隐藏 + hold-modifier 交互逃逸 + macOS 全屏覆盖（NSPanel 运行时改类方案）+ win topmost 校验
- [x] AI 对话面板 + Kimi 用量徽章（复用 Claude Code 凭证）
- [ ] Windows 真机回归
- [ ] 代码签名（macOS 公证 / Windows 证书）

完整对齐清单见 `docs/ROADMAP.md`。

## ⚠️ 已知限制

- 打字/点击检测是轮询级精度（~33ms），极端快速敲击可能漏一两次反应
- Hiyori 模型只有 `Idle` / `TapBody` 两组动作，打字/工作态暂时复用 TapBody；接入带 `Typing` / `Sleep` 动作组的模型后，`state.ts` 无需改动，只需按状态映射动作组
- Windows 端代码为编译通过状态，尚未在真机回归
- CLI 里直接运行 `npm run tauri:dev` 时若应用秒退，是 GUI 进程被沙箱拦截连不上 WindowServer 所致，正常终端环境无此问题

## 📄 许可

- 代码：暂未指定开源协议（保留所有权利，待补充 LICENSE）
- Live2D 模型：官方 Hiyori 仅开发调试用，**商用需替换为有授权的模型**；社区模型版权归原作者所有
