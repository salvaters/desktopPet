<script setup lang="ts">
import HeroSection from '../components/HeroSection.vue'
import FeatureGrid from '../components/FeatureGrid.vue'
import ModelShowcase from '../components/ModelShowcase.vue'
import DownloadSection from '../components/DownloadSection.vue'
import FaqSection from '../components/FaqSection.vue'
import { DOWNLOADS, FAQS, FEATURES, MODELS } from '../data/site'
</script>

<template>
  <HeroSection />
  <FeatureGrid :features="FEATURES" />
  <ModelShowcase :models="MODELS" />
  <DownloadSection :downloads="DOWNLOADS" />
  <FaqSection :faqs="FAQS" />
</template>
