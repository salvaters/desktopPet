# Desktop Pet（Tauri 2 桌宠）

**官网：https://pet.salvater.cn/**（镜像：https://salvaters.github.io/desktopPet/）

跨平台（Windows / macOS）桌宠：Live2D 动画 + 全局键盘监听 + 前台应用（任务状态）感知。

## 技术栈

| 层 | 技术 |
|---|---|
| 壳 / 系统集成 | **Tauri 2**（Rust，macOS 透明窗口需 `macOSPrivateApi: true`） |
| 全局键盘/鼠标感知 | 系统状态查询轮询：macOS `CGEventSource*` / Windows `GetAsyncKeyState`（**双平台均无需任何授权**，60Hz 逐键边沿检测） |
| 前台应用检测 | macOS `NSWorkspace` / Windows `GetForegroundWindow`（均无需权限） |
| 动画渲染 | WebView（WKWebView / WebView2）内跑 `pixi.js` + `pixi-live2d-display` + Cubism Web SDK |
| 示例模型 | Live2D 官方 Hiyori（仅开发调试用，**商用需替换为有授权的模型**） |

## 架构

```
Rust (src-tauri)
  input.rs     全局键盘/鼠标感知（轮询）→ emit pet:key / pet:mouse / pet:mouse-btn
  activity.rs  前台应用轮询    → emit pet:app {name, bundleId}
  commands.rs  set_ignore_cursor_events / start_window_drag / 权限辅助命令
  main.rs      透明置顶窗口 + 托盘/菜单栏
        │ IPC 事件
前端 (src)
  state.ts  状态机 idle/typing/working/sleeping/dragging（FPS 分档 60/30/12）
  main.ts   Live2D 模型加载、命中检测、点击穿透、眼神跟随、动作触发
```

设计要点：
- **输入感知用轮询而非事件钩子**：rdev 的事件回调在新版 macOS 上有主线程断言
  崩溃 bug（HIToolbox API 限制），且事件钩子需要辅助功能授权。改用公开状态查询
  API（`CGEventSourceSecondsSinceLastEventType` / `GetAsyncKeyState`）以 ~30Hz 轮询，
  **双平台零授权**，打字/点击检测精度 ~33ms，对宠物反应动画完全够用。
- **所有交互统一走全局输入流**：鼠标坐标由 Rust 层归一化后推给前端做 hitTest，
  悬停在宠物身上才解除点击穿透（macOS 上 Electron 的 `forward:true` 在 Tauri 不可用）。
- **钩子回调只做节流 + emit**，复杂逻辑一律丢给渲染进程。
- 交互态 60 FPS / 工作态 30 / 睡眠 12，挂机不烧电池。

## 开发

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
- 透明窗口依赖 `macOSPrivateApi: true`（已配置），这是 Tauri 在 macOS 上
  透明窗口的硬性要求。
- 用户在密码框输入时（Secure Input）不影响状态查询轮询，宠物仍能感知打字。

### Windows 构建注意事项

- 代码无需管理员权限即可监听键盘。
- 无签名 exe + 全局键盘钩子容易被杀软误报，**正式分发必须代码签名**。
- 需要用户安装 WebView2（Win10/11 一般自带，安装器可自动装）。

## 打包

```bash
npm run tauri build   # 产物: dmg / nsis 安装包
```

正式发布前：
1. 修改 `src-tauri/tauri.conf.json` 的 `identifier` 与 `productName`
2. 替换 `src/icon-src.png` 后重新 `npx tauri icon`
3. macOS 签名 + 公证（需要 Apple Developer 账号）
4. Live2D：阅读《Cubism SDK Release License》（年营收 <1000 万日元免费），
   并替换官方示例模型为有商用授权的模型

## 路线图

- [x] M1 透明窗口 + Live2D 模型 + 拖拽 + 托盘 + 眼神跟随 + 点击穿透
- [x] M2 键盘监听 → 打字反应；前台应用 → working 态；空闲 → 睡眠
- [x] M6 逐键输入 → 爪动画/键帽（BongoCat 参数驱动）+ 导入时纹理自动降采样
- [x] M5 设置窗口（Vue 3，托盘"设置…"）+ 模型商店（zip 导入/切换/删除）+ 配置持久化（原子写 + 窗口位置记忆）+ BongoCat 格式模型支持
- [x] M8 开机自启 + 单实例（二次启动唤起设置窗口）
- [x] M12 内置插件系统（trait 扩展点 + 会话按键统计 + 久坐提醒，设置页可开关）
- [x] M11 自动更新链路 + 打包 CI 底座（待 GitHub 仓库与签名密钥，见 RELEASE.md）
- [x] M10 i18n 中英（托盘/设置/HUD）+ 手柄输入（gilrs）+ 结构化日志
- [x] M9 按键音效（合成音色+独立音频线程）+ 番茄钟（专注/休息循环+倒计时徽章）
- [x] M7 悬停隐藏 + hold-modifier 交互逃逸 + mac 全屏覆盖（level 25）+ win topmost 校验（win 真机待回归）
- [ ] M8 开机自启 + 单实例
- [ ] M12 插件系统

完整对齐清单见 `docs/ROADMAP.md`。

## 已知限制

- macOS 未验证"盖住全屏应用"（需要更高的 window level，后续用 `set_always_on_top` level 调整）
- 打字/点击检测是轮询级精度（~33ms），极端快速敲击可能漏一两次反应；
  若未来需要逐键识别（如 Bongo Cat 的分键动画），再评估事件钩子方案 + 授权流程
- Hiyori 模型只有 `Idle` / `TapBody` 两组动作，打字/工作态暂时复用 TapBody；
  接入带 `Typing` / `Sleep` 动作组的模型后，`state.ts` 无需改动，只需在 `main.ts` 的
  `playMotion` 里按状态映射动作组
- Windows 端代码为编译通过状态，尚未在真机回归
- CLI 里直接运行 `npm run tauri:dev` 时若应用秒退，是 GUI 进程被沙箱拦截
  连不上 WindowServer 所致，正常终端环境无此问题
