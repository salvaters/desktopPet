<script setup lang="ts">
import ModelShowcase from '../components/ModelShowcase.vue'
import { MODELS } from '../data/site'
</script>

<template>
  <ModelShowcase :models="MODELS" />
</template>
