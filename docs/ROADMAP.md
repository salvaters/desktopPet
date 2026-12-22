# BongoCat 功能全量对齐路线图

目标：BongoCat v2.4.1 的全部用户可见功能 + 保留本项目独有能力。
技术路线保持 Tauri 2 + WebView 渲染（BongoCat 的原生重写路线不跟随，见分析报告）。

## 功能对齐清单

| # | BongoCat 功能 | 我们现状 | 阶段 |
|---|---|---|---|
| A | 悬浮窗 + Live2D 渲染 | ✅ 已有（motion 驱动） | — |
| B | 逐键输入→爪动画/键帽（键盘模式） | 部分（只有"正在打字"） | M6 |
| C | 鼠标点击→爪动画 | 部分（点击=TapBody） | M6 |
| D | BongoCat 格式模型支持（参数驱动 CatParam*） | ❌ | M6 |
| E | 模型商店：内置+zip 导入+切换+封面 | ❌ | **M5（本轮开工）** |
| F | 设置窗口（模型选择/缩放/透明度/开关） | ❌ | **M5（本轮开工）** |
| G | 配置持久化（原子写+版本+窗口位置记忆） | ❌ | **M5（本轮开工）** |
| H | 悬停隐藏 + hold-modifier 交互逃逸 | ❌ | M7 |
| I | mac 盖全屏（level 25）/ Win topmost 校验 | ❌ | M7 |
| J | 开机自启 | ❌ | M8（tauri-plugin-autostart） |
| K | 单实例（二次启动唤起设置） | ❌ | M8 |
| L | 键盘/鼠标音效（key-sounds） | ❌ | M9（内置实现） |
| M | 番茄钟（pomodoro） | ❌ | M9 |
| N | 输入法状态显示（input-source） | ❌ | M9 |
| O | i18n 中英 | ❌（界面文案硬编码中文） | M10 |
| P | 手柄输入（gamepad 模式） | ❌ | M10（gilrs） |
| Q | 自动更新（Minisign latest.json + 代理链） | ❌ | M11（需要发布仓库） |
| R | 打包签名 CI（dmg/NSIS） | ❌ | M11 |
| S | 插件系统（进程外 SDK + 签名 catalog） | ❌ | M12（最后；先做内置 trait 版） |
| T | 日志（有界保留） | 仅 println | M10（tauri-plugin-log） |

## 本项目独有（保留并继续强化）

- motion 驱动模型（Hiyori 类：动作/表情/物理/眼神跟随）——BongoCat 没有双驱动
- 前台应用感知（working 态）、空闲入睡、FPS 分档
- **零权限输入感知**（BongoCat 的 mac 端需要"输入监控"授权；我们轮询公开 API 零授权）

## 关键技术决策

1. **输入粒度**：逐键识别用轮询态（mac `CGEventSourceKeyState` 60Hz 扫 keycode / win `GetAsyncKeyState` 边沿），保持零权限。极速敲击可能丢边沿（对爪动画无感）；若未来要输入分析级精度再上 CGEventTap + 授权
2. **设置窗口**：同一 Vite 工程的 MPA 第二入口，Vue 3（用户技术栈），Rust 侧按需创建/唤起
3. **模型双驱动**：加载时检测 model3.json（有 Motions → motion 驱动；有 CatParam* / resources/left-keys → 参数驱动 + 键帽层）
4. **模型安全**：zip 导入做 GBK 文件名解码、zip-slip 防穿越、大小/数量上限（参照 BongoCat model-store 安全边界）
5. **插件**：M9 的三个功能先内置实现；M12 再评估是否需要进程外 SDK

## 里程碑

- **M5（✅ 2026-12-18 完成）**：配置持久化 + 模型商店 + 设置窗口（Vue 3）+ 动态模型加载 + BongoCat 模型验证通过
  - 关键坑：`convertFileSrc` 把整条路径编码成 asset URL 单一段，pixi-live2d-display 的相对路径解析推不出目录 → 纹理 403。
    解法：加载前把 model3.json 的 FileReferences 全部重写为绝对 URL（`absolutizeFileRefs`），settings JSON 必须自带 `url` 字段
  - 关键坑：8192×8192 模型纹理（解码 256MB）在 WKWebView 上 Texture loading error → 需在导入时自动降采样（M6）
- **M6（✅ 2026-12-18 完成）**：逐键输入（60Hz 轮询边沿，双平台统一 Web code 词汇）→ 参数驱动爪动画
  （CatParamLeftHandDown/RightHandDown，键盘物理分区映射左右手）+ 键帽贴图层
  （resources/{left,right}-keys/，精确→去左右后缀→别名三级候选）+ 导入时纹理自动降采样
  （>2048 → Lanczos3 缩到 2048，含单元测试）+ 导入移后台线程（spawn_blocking）
  - 实测验证：系统按键注入 → 键帽显示、爪参数写入、事件链路全部通过
- **M7（✅ 2026-12-18 完成）**：悬停隐藏（整窗矩形判定、绝对时间函数淡出 300ms、hide 即穿透）+
  hold-modifier 交互逃逸（按住配置的修饰键穿透关闭/隐藏暂停，默认左 Shift，设置页可换）+
  mac 全屏覆盖（NSStatusWindowLevel 25 + CanJoinAllSpaces|FullScreenAuxiliary，objc2 msg_send 直调 NSWindow）+
  Windows topmost 看护线程（每秒校验 Z 序，被全屏应用压过才重设 HWND_TOPMOST；**Windows 真机未回归**）
  - 实测：mac 上窗口可贴到菜单栏之上（level 25 生效证据）；鼠标悬停链路探针全绿，
    自动化指针注入与用户真实输入互相干扰，隐藏/恢复交由用户手动体验
- **M8（下一步）**：开机自启（tauri-plugin-autostart）+ 单实例（Win 命名互斥量 / mac LSMultipleInstancesProhibited）
- **M7**：hover-hide/hold-modifier + mac level 25 + win topmost 校验
- **M8（✅ 2026-12-18 完成）**：开机自启（tauri-plugin-autostart，设置页开关）+ 单实例
  （tauri-plugin-single-instance，二次启动唤起设置窗口；mac 打包后由 LaunchServices 兜底，M11 加 LSMultipleInstancesProhibited）
  - 实测：二次启动 → 第二进程退出 + 首实例窗口数 1→2 ✓
- **M9（✅ 2026-12-18 完成）**：按键音效 ✅（合成 click 内嵌 + 独立音频线程）+ 输入法状态徽章 ✅
  （mac TIS 走 run_on_main_thread 规避 dispatch 断言；**坑：extern 的 kTISPropertyLocalizedName 是
  CFStringRef 指针变量，必须解引用取值再传参**，否则 objc realizeClass SIGBUS——已记入修复注释；
  Windows 走前台线程 HKL 主语言映射，真机待回归）+ 番茄钟 ✅（独立线程状态机，专注/休息循环，
  每秒 emit，宠物窗口徽章倒计时，设置页启停/参数；dev 钩子 PET_DEV_AUTOPOMO="25:1"）
  - 实测：IME 徽章显示"微信输入法"✓、番茄钟"专注 23:58"倒计时 ✓、设置窗口 vue 渲染 ✓
- **M10（✅ 2026-12-18 完成）**：结构化日志 ✅（tauri-plugin-log → stdout+文件，前端 attachConsole 桥接 webview console）
  + i18n 中英 ✅（config.language；托盘菜单 set_menu 热重建；设置页全量字典；HUD 文案跟随）
  + 手柄输入 ✅（gilrs 0.11，十字键左右/东西按钮 → 左右爪合成键码走同一事件通道，gilrs 在 mac 正常初始化）
  - 实测：日志输出 ✓、gilrs mac 初始化 ✓、语言配置链路 ✓（托盘文案切换待用户目验）
- **M11（✅ 2026-12-18 底座完成）**：自动更新链路 ✅（tauri-plugin-updater + latest.json 静态清单 +
  GitHub 官方/gh-proxy 镜像多端点回退 + 签名公钥编译内嵌，设置页"检查更新"→下载安装→自动重启）
  + mac 单实例补强（本地 TCP 端口互斥 + "show" 唤起，免 Info.plist 依赖）+ 打包配置完善
  （createUpdaterArtifacts、NSIS per-user、min system version）
  + CI release.yml（三平台矩阵构建 → 组装 latest.json → 草稿 release）+ scripts/make-latest.mjs + RELEASE.md
  - **待用户提供**：GitHub 仓库（替换 OWNER/REPO 占位符）、签名密钥（npx tauri signer generate）、
    （可选）Apple Developer 账号与 Windows 代码签名证书——全部步骤在 RELEASE.md
  - **Windows/macOS 打包产物未实际跑过 CI**（需仓库就位后首跑验证）
- **M12（✅ 2026-12-18 完成）**：内置 trait 式插件系统（评估结论：BongoCat 进程外 SDK 对单人项目过重）
  - `plugin.rs`：PetPlugin trait（on_start/on_key/on_app_changed/on_tick）+ host 线程分发
    （按键边沿/前台应用/1s tick）+ 开关持久化 config.plugin_states + HUD 通知协议
    （`pet:plugin-hud` {textKey, durationMs}，文案前端 i18n）
  - 内置插件：typing-stats（会话按键统计，设置页实时显示）、hourly-reminder（久坐提醒 45min，
    PET_DEV_REMINDER_SECS 可覆盖）
  - 扩展新插件：实现 trait → 加入 host 的 plugins vec → plugin_metas() 加元数据 → 设置页自动出现开关
  - 实测：注册日志 ✓、久坐提醒 HUD ✓（PET_DEV_REMINDER_SECS=5）、按键统计事件流 ✓

---

## 全部里程碑完成（M1-M12，2026-12-18）

遗留事项（按优先级）：
1. Windows 真机回归（代码编译通过，从未在 Windows 上运行过）
2. 真实使用数天攒反馈（mac 已可日用）
3. 发布：GitHub 仓库 + 签名密钥（RELEASE.md 全流程），CI 首跑验证
4. HUD 久坐提醒文字被模型遮挡的布局微调
5. 键盘扫描 CPU 占用测量（60Hz × 256 键状态查询，理论可忽略，值得实测确认）
- **M11**：更新 + 打包签名 CI
- **M12**：插件系统评估/实现
