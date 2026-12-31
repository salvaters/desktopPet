/** 检查更新：版本号读取 + updater 检查/下载/安装流程 */
import { onMounted, ref, type Ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { check } from '@tauri-apps/plugin-updater'
import { getVersion } from '@tauri-apps/api/app'
import type { Messages } from './i18n'

export function useUpdateCheck(t: Ref<Messages>) {
  const appVersion = ref('')
  const updateStatus = ref('')
  const checking = ref(false)

  async function checkUpdate() {
    if (import.meta.env.DEV) {
      updateStatus.value = t.value.updateDev
      return
    }
    checking.value = true
    updateStatus.value = ''
    try {
      const upd = await check()
      if (!upd) {
        updateStatus.value = t.value.updateNone
      } else {
        updateStatus.value = t.value.updateFound(upd.version)
        if (window.confirm(t.value.updateConfirm(upd.version))) {
          updateStatus.value = t.value.updateDownloading
          await upd.downloadAndInstall()
          await invoke('restart_app')
        }
      }
    } catch (e) {
      updateStatus.value = `${t.value.updateFail}${e}`
    } finally {
      checking.value = false
    }
  }

  onMounted(() => {
    void getVersion()
      .then((v) => (appVersion.value = v))
      .catch(() => {})
  })

  return { appVersion, updateStatus, checking, checkUpdate }
}
