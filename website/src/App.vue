<script setup lang="ts">
import SiteHeader from './components/SiteHeader.vue'
import HeroSection from './components/HeroSection.vue'
import FeatureGrid from './components/FeatureGrid.vue'
import ModelShowcase from './components/ModelShowcase.vue'
import ModelStoreSection from './components/ModelStoreSection.vue'
import DownloadSection from './components/DownloadSection.vue'
import FaqSection from './components/FaqSection.vue'
import SiteFooter from './components/SiteFooter.vue'
import { DOWNLOADS, FAQS, FEATURES, MODELS } from './data/site'
</script>

<template>
  <SiteHeader />
  <main>
    <HeroSection />
    <FeatureGrid :features="FEATURES" />
    <ModelShowcase :models="MODELS" />
    <ModelStoreSection />
    <DownloadSection :downloads="DOWNLOADS" />
    <FaqSection :faqs="FAQS" />
  </main>
  <SiteFooter />
</template>