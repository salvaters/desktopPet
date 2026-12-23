# 协作开发规范（CONTRIBUTING）

欢迎参与 DesktopPet。本文档是**本仓库实际约定的沉淀**，不是模板——每条规则都能在现有代码里找到范例。开始前请先通读 [README.md](README.md) 的架构部分。

## 环境准备

```bash
npm install
npm run tauri:dev        # 前端 vite(1420) + Rust 一起起
```

- Rust 工具链 + Tauri 2 系统依赖（见 [Tauri 官方前置要求](https://v2.tauri.app/start/prerequisites/)）
- macOS 开发机**不需要**辅助功能授权（输入感知走公开 API 轮询，这是项目红线之一，见下）
- Windows 端代码必须能通过交叉编译检查；真机回归暂未覆盖，改 Windows 路径需在 PR 里标注「未真机验证」

## 提交前必做

```bash
npm run build            # tsc --noEmit + vite build 必须全绿
cd src-tauri && cargo test && cargo clippy   # Rust 测试 + lint
```

- 前端：`tsconfig` 开了 `strict` + `noUnusedLocals/Parameters`，不要绕过（不许乱用 `as any`/`@ts-ignore`）
- Rust：解析/变换类逻辑写成**纯函数 + 单元测试**（范例：`chat.rs`、`quota.rs` 的 `#[cfg(test)]`）

## 提交信息

沿用 Conventional Commits，中文描述，scope 可选：

```
feat(website): Vue 3 官网落地页 + GitHub Pages 部署工作流
fix: macOS 应用正确 ad-hoc 签名（修复下载后提示「已损坏」）
refactor(frontend): 拆分 main.ts 为 6 个职责模块
ci: Windows 只打 NSIS(exe) 跳过 MSI
```

类型：`feat` / `fix` / `refactor` / `docs` / `chore` / `ci` / `test`。一个提交只做一件事；重构与行为修改**必须分开提交**。

## 分支与 PR

- `main` 始终保持可构建、可发布；功能开发切特性分支，PR 合入
- PR 描述写清：动机、方案、验证方式（跑了什么命令 / 真机点了哪些路径）
- `website/**` 的 push 会自动触发 GitHub Pages 部署，注意别把半成品推上 `main`

## 架构红线（改动前必读）

这些是有血泪教训的**硬约束**，不要无意破坏：

1. **输入感知只允许轮询公开 API**（`CGEventSource*` / `GetAsyncKeyState`）。禁止引入事件钩子库（rdev 在新版 macOS 有主线程断言崩溃，且要授权）。检测精度 ~33ms 是权衡后的选择，不追求更高。
2. **macOS 窗口层级操作必须派发到主线程**（`run_on_main_thread`）。后台线程触碰 NSWindow 的 level/collectionBehavior 会在 `_NSWMWindowCoordinator` 上 SIGTRAP（2026-12-22 崩溃实锤，范例：`overlay.rs`）。
3. **NSPanel 运行时改类只注册一次**（`OnceLock`），且子类必须 ivar-free。
4. **API Key 不出 Rust 侧**。前端永远拿不到凭证；新加 AI 类功能沿用 `chat.rs` 的配置解析顺序（环境变量 → `~/.claude/settings.json` env 块），应用自身不存 key。
5. **Rust 钩子/回调只做节流 + emit**，复杂逻辑放渲染进程。
6. **asset URL 必须重写**（`model.ts` 的 `absolutizeFileRefs`）：`convertFileSrc` 编码的 URL 不能让 Live2D 相对解析，否则 scope 403。改模型加载链路前先读懂这段注释。
7. **配置写盘必须原子写**（先写临时文件再 rename），窗口位置记忆等状态同理。

## 前端约定

- Vue 一律 **Composition API + `<script setup>` + TypeScript**（设置页 `src/settings/App.vue` 为范例）
- 新模块沿用 **`init*(deps)` 依赖注入模式**（`chat.ts`/`overlays.ts`/`model.ts`/`hud.ts`），保持单向依赖：`main → model → overlays → keymap`、`main → hud → chat`，**禁止成环**
- 全局配置只经 `config.ts` 的 `cfg`（live binding）读取、`setCfg` 整体替换，禁止字段级 mutation
- 所有用户可见文案必须 **i18n 双语**（zh-CN / en-US），判断方式统一 `cfg.language === 'en-US'`
- `import './pixi'` 必须是入口第一个导入（先挂 `window.PIXI` 再让 live2d 插件求值），调整 import 顺序时注意保持

## Rust 约定

- 错误一律 `Result<_, String>`，面向用户的中文错误消息，底层错误用 `{e}` 带出
- 平台代码用 `#[cfg(target_os = ...)]` 隔离，跨平台模块保持双端可编译
- 异步命令用 `#[tauri::command] async`；耗时操作不进主线程

## 添加新模型

1. 模型 zip 走设置页「模型 → 导入模型 zip」（BongoCat 格式，GBK 文件名已兼容，大纹理自动降采样）；zip 根目录的 `pet-model.json` 声明稳定 id（`{"formatVersion":1,"id":"...","name":"..."}`），缺失时回退为 `目录名-hash8` 旧规则
2. 在 `src/modelCalibration.ts` 补一行校准参数（mx/my 方向系数必测；气泡/兜底手图按需），key 必须与模型 id 完全一致
3. 内置模型涉及版权，只接受有授权来源的模型；官方示例模型不可商用

## 模型商店（模型分发）

模型不打进安装包（只保留 5 个热门内置），通过官网「模型商店」分发：

1. `python3 scripts/pack-models.py`：遍历 `src-tauri/models/` 为每个模型生成带 `pet-model.json` 的 zip（`dist-models/<hash8>.zip`）、封面 webp（`website/public/models/`）和商店注册表（`website/src/data/modelStore.ts`）
2. zip 上传到 GitHub Release（tag `models-v1`，`website/src/data/modelStore.ts` 的 `MODELS_RELEASE_TAG`），文件名即 `<hash8>.zip`
3. 官网（pet.salvater.cn）「模型商店」区块按 `modelStore.ts` 渲染下载卡片；部署见 `scripts/deploy-website-nas.sh`
4. 新增/下架模型：改 `src-tauri/models/` 后重跑打包脚本并同步上传 zip，`MODEL_CALIB` 的 key 与 zip 内 manifest id 必须一致

## 安全

- 禁止提交任何密钥、token、私钥（含 `.env`、证书私钥、cpolar authtoken 等）
- 用户数据（配置、模型、用量信息）不出本机；网络请求只允许用户明确配置的服务端点
- 发现安全问题请私下联系维护者，不要直接开公开 issue

## 发布

见 [RELEASE.md](RELEASE.md)：版本号三处同步（`package.json` / `tauri.conf.json` / `Cargo.toml` + `website` 的 `RELEASE_TAG`）、CI 打包、自动更新清单。
