<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
const { dark, toggleTheme } = usePreferences()
</script>

<template>
  <button type="button" class="icon-btn theme-button" :aria-label="dark ? 'Use light theme' : 'Use dark theme'" :title="dark ? 'Use light theme' : 'Use dark theme'" @click="toggleTheme">
    <Sun v-if="dark" :size="18" />
    <Moon v-else :size="18" />
  </button>
</template>
