# 发布手册（M11）

从零到发布一次版本的完整步骤。所有"待你提供"的东西集中在这里。

## 前置条件（一次性）

1. **GitHub 仓库**：把本项目推到一个 GitHub 仓库，然后全局替换两处占位符：
   - `src-tauri/tauri.conf.json` → `plugins.updater.endpoints` 里的 `salvaters/desktopPet`
   - （CI 自动用 `${{ github.repository }}`，无需改 workflow）
2. **签名密钥**（更新包签名，Minisign 格式）：
   ```bash
   npx tauri signer generate -w ~/.tauri/desktop-pet.key
   ```
   - 私钥 → GitHub 仓库 Secrets：`TAURI_SIGNING_PRIVATE_KEY`（密码另加 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）
   - 公钥（命令输出的 public key 那行）→ 填入 `tauri.conf.json` → `plugins.updater.pubkey`
   - **公钥编译进客户端，私钥只存 CI Secrets，绝不能进仓库**
3. （可选）**macOS 签名/公证**：需要 Apple Developer 账号。在 CI Secrets 配
   `APPLE_CERTIFICATE` 等 env 并在 build 步骤加公证脚本；未配置时产物为 adhoc 签名
   （本机可跑，分发时用户需右键打开绕过 Gatekeeper）
4. （可选）**Windows 代码签名证书**：缓解杀软误报（键盘钩子类应用尤其明显）

## 发布流程

```bash
# 1. 升版本
#    package.json + src-tauri/tauri.conf.json + src-tauri/Cargo.toml 三处 version
# 2. 打 tag 推送
git tag v0.2.0 && git push origin v0.2.0
# 3. CI 自动构建三平台 → draft release（含 dmg/setup.exe/latest.json）
# 4. 检查草稿 release → publish
```

## 更新链路（已实现）

- 客户端：设置页"检查更新" → `tauri-plugin-updater` 按 endpoints 顺序拉 `latest.json`
  （官方 GitHub → gh-proxy 镜像回退，签名验证保证镜像不可信也安全）→ 下载安装 → 重启
- 签名验证：公钥编译期内嵌；`latest.json` 缺 signature 的平台会被跳过（安全默认）

## 维护注意

- gh-proxy 类镜像域名会失效/更换，定期检查 endpoints 列表（改 `tauri.conf.json` 后需发新版本）
- `latest.json` 必须随 release 附件放在 release 根目录（endpoints 指向 `releases/latest/download/latest.json`）
- 本地验证打包产物：`npm run tauri build`（需要 TAURI_SIGNING_PRIVATE_KEY env，否则 updater 工件生成失败——这是刻意的安全默认）
