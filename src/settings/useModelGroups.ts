/**
 * 模型分组：同一角色的不同模式（标准/键盘/手柄…）聚合为一张卡片。
 * 同时管理多模式卡片里下拉框的选中项（仅选择，不直接激活）。
 */
import { computed, ref, type Ref } from 'vue'
import type { ModelInfo } from '../types'

export interface ModelVariant {
  m: ModelInfo
  mode: string // 名称中「 · 」之后的模式部分；无模式时为空串
}

export interface ModelGroup {
  base: string
  variants: ModelVariant[]
}

export function useModelGroups(models: Ref<ModelInfo[]>, inUseLabel: () => string) {
  const modelGroups = computed<ModelGroup[]>(() => {
    // 名称形如「角色 · 模式-8位哈希」，分组时剥掉哈希后缀
    const HASH_RE = /-[0-9a-f]{8}$/i
    const groups: ModelGroup[] = []
    const byBase = new Map<string, ModelVariant[]>()
    for (const m of models.value) {
      const i = m.name.lastIndexOf(' · ')
      const base = (i > 0 ? m.name.slice(0, i) : m.name).replace(HASH_RE, '')
      const mode = i > 0 ? m.name.slice(i + 3).replace(HASH_RE, '') : ''
      let variants = byBase.get(base)
      if (!variants) {
        variants = []
        byBase.set(base, variants)
        groups.push({ base, variants })
      }
      variants.push({ m, mode })
    }
    return groups
  })

  const selectedVariant = ref<Record<string, string>>({})

  function groupActive(g: ModelGroup): ModelVariant | undefined {
    return g.variants.find((v) => v.m.active)
  }
  function groupCover(g: ModelGroup): ModelInfo {
    return (groupActive(g) ?? g.variants[0]).m
  }
  function selOf(g: ModelGroup): string {
    const sid = selectedVariant.value[g.base]
    return g.variants.some((v) => v.m.id === sid) ? sid : groupCover(g).id
  }
  function variantOf(g: ModelGroup, id: string): ModelVariant | undefined {
    return g.variants.find((v) => v.m.id === id)
  }
  function variantItems(g: ModelGroup): { label: string; value: string }[] {
    return g.variants.map((v) => ({
      label: `${v.mode || v.m.name}${v.m.active ? `（${inUseLabel()}）` : ''}`,
      value: v.m.id,
    }))
  }

  return {
    modelGroups,
    selectedVariant,
    groupActive,
    groupCover,
    selOf,
    variantOf,
    variantItems,
  }
}
