<script setup lang="ts">
import { convertFileSrc } from '@tauri-apps/api/core'
import type { ModelInfo } from '../types'
import type { Messages } from './i18n'
import type { ModelGroup } from './useModelGroups'

// 纯展示组件：模型分组卡片（封面 / 名称徽章 / 模式下拉 / 启用删除按钮）
const props = defineProps<{
  g: ModelGroup
  activeId: string | undefined
  selectedId: string
  t: Messages
}>()

const emit = defineEmits<{
  select: [id: string]
  activate: [id: string]
  remove: [id: string]
}>()

function coverSrc(m: ModelInfo): string | null {
  if (!m.cover) return null
  return convertFileSrc(m.cover)
}

function variantItems(g: ModelGroup): { label: string; value: string }[] {
  return g.variants.map((v) => ({
    label: `${v.mode || v.m.name}${v.m.active ? `（${props.t.inUse}）` : ''}`,
    value: v.m.id,
  }))
}

function activeVariant(g: ModelGroup) {
  return g.variants.find((v) => v.m.active)
}
function coverModel(g: ModelGroup): ModelInfo {
  return (activeVariant(g) ?? g.variants[0]).m
}
function selectedVariantOf(g: ModelGroup) {
  return g.variants.find((v) => v.m.id === props.selectedId)
}
</script>

<template>
  <li :class="{ active: !!activeVariant(g) }">
    <img v-if="coverSrc(coverModel(g))" :src="coverSrc(coverModel(g))!" class="cover" alt="" />
    <div v-else class="cover placeholder">🐱</div>
    <div class="meta">
      <div class="name">
        {{ g.base }}
        <UBadge v-if="activeVariant(g)" color="primary" size="sm">{{ t.inUse }}</UBadge>
        <UBadge
          v-if="g.variants.some((v) => v.m.parameterDriven)"
          color="neutral"
          variant="subtle"
          size="sm"
        >
          {{ t.paramDriven }}
        </UBadge>
      </div>
      <div v-if="g.variants.length > 1" class="variants">
        <USelect
          :model-value="selectedId"
          :items="variantItems(g)"
          size="sm"
          class="w-44"
          @update:model-value="emit('select', String($event))"
        />
        <UButton
          v-if="selectedVariantOf(g)?.m.kind === 'installed'"
          color="error"
          variant="soft"
          size="xs"
          @click="emit('remove', selectedId)"
        >
          {{ t.remove }}
        </UButton>
      </div>
      <div class="id">{{ coverModel(g).id }}</div>
    </div>
    <div class="actions">
      <UButton v-if="activeId !== selectedId" size="sm" @click="emit('activate', selectedId)">
        {{ t.use }}
      </UButton>
      <UButton
        v-if="g.variants.length === 1 && g.variants[0].m.kind === 'installed'"
        color="error"
        variant="soft"
        size="sm"
        @click="emit('remove', g.variants[0].m.id)"
      >
        {{ t.remove }}
      </UButton>
    </div>
  </li>
</template>

<style scoped>
li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #f7f8fa;
  border: 1px solid #e8e9ed;
  border-radius: 10px;
}
li.active {
  border-color: #4c8bf5;
  background: #f0f5ff;
}
.cover {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 8px;
  background: #ececf0;
  flex: none;
}
.cover.placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}
.meta {
  flex: 1;
  min-width: 0;
}
.name {
  font-size: 14px;
  display: flex;
  gap: 8px;
  align-items: center;
  color: #1f2023;
}
.id {
  font-size: 12px;
  color: #9a9ba2;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.variants {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
