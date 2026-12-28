<script setup lang="ts">
import DownloadSection from '../components/DownloadSection.vue'
import { DOWNLOADS } from '../data/site'
</script>

<template>
  <DownloadSection :downloads="DOWNLOADS" />
</template>
