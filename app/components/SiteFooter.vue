<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
</script>

<template>
  <footer class="site-footer">
    <div class="wrap footer-inner">
      <SiteLogo />
      <span class="footer-note"><ShieldCheck :size="16" /> Made for work that stays on your device.</span>
      <nav aria-label="Footer navigation"><NuxtLink to="/about">About</NuxtLink><NuxtLink to="/privacy">Privacy</NuxtLink><NuxtLink to="/help">Help</NuxtLink></nav>
    </div>
  </footer>
</template>
