#!/usr/bin/env node
/**
 * 组装 Tauri updater 的 latest.json。
 * 输入：artifacts/<label>/ 下的 updater 工件（CI 下载的 build 矩阵产物）
 * 输出：<repo>/latest.json
 *
 * 依赖 env：GITHUB_REPOSITORY（owner/repo）、VERSION（tag，如 v0.1.0）
 * 产物命名约定（tauri build --target 生成后由 CI collect 步骤重命名）：
 *   mac:   DesktopPet_<matrix.label>.app.tar.gz + .sig（如 DesktopPet_macos-aarch64.app.tar.gz）
 *   win:   DesktopPet_<ver>_x64-setup.exe        + .sig
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const repo = process.env.GITHUB_REPOSITORY
const version = (process.env.VERSION ?? '').replace(/^v/, '')
if (!repo || !version) {
  console.error('需要 env GITHUB_REPOSITORY 和 VERSION')
  process.exit(1)
}

const baseURL = `https://github.com/${repo}/releases/download/${process.env.VERSION}`

// 平台键（tauri updater 约定）→ 目标三元组 → 文件名匹配规则
const PLATFORMS = [
  {
    key: 'darwin-aarch64',
    match: /aarch64.*\.app\.tar\.gz$/,
    label: 'macos-aarch64',
  },
  {
    key: 'darwin-x86_64',
    match: /x86_64.*\.app\.tar\.gz$/,
    label: 'macos-x86_64',
  },
  {
    key: 'windows-x86_64',
    match: /x64-setup\.exe$/,
    label: 'windows-x86_64',
  },
]

const platforms = {}
for (const p of PLATFORMS) {
  const dir = join('artifacts', `updater-${p.label}`)
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    console.warn(`!! 缺少 ${dir}，跳过 ${p.key}`)
    continue
  }
  const artifact = entries.find((f) => p.match.test(f))
  if (!artifact) {
    console.warn(`!! ${dir} 中没有匹配 ${p.match} 的工件，跳过 ${p.key}`)
    continue
  }
  const sigFile = artifact + '.sig'
  let signature = ''
  try {
    signature = readFileSync(join(dir, sigFile), 'utf8').trim()
  } catch {
    console.warn(`!! 缺少签名文件 ${sigFile}（未配置 TAURI_SIGNING_PRIVATE_KEY？）`)
    continue // 无签名 → 客户端会拒绝，宁缺毋滥
  }
  platforms[p.key] = { signature, url: `${baseURL}/${encodeURIComponent(artifact)}` }
}

if (Object.keys(platforms).length === 0) {
  // 未配置签名密钥时没有可用的更新工件：仍写一个空的 latest.json（不阻塞发布）
  console.warn('没有任何带签名的更新工件，latest.json 将不包含任何平台')
}

const latest = {
  version,
  notes: `DesktopPet ${version}`,
  pub_date: new Date().toISOString(),
  platforms,
}

writeFileSync('latest.json', JSON.stringify(latest, null, 2))
console.log('latest.json:')
console.log(readFileSync('latest.json', 'utf8'))
