<script setup lang="ts">
import FaqSection from '../components/FaqSection.vue'
import { FAQS } from '../data/site'
</script>

<template>
  <FaqSection :faqs="FAQS" />
</template>
