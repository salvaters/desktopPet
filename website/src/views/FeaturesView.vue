<script setup lang="ts">
import FeatureGrid from '../components/FeatureGrid.vue'
import { FEATURES } from '../data/site'
</script>

<template>
  <FeatureGrid :features="FEATURES" />
</template>
