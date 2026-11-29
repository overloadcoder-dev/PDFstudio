<script setup lang="ts">
import { Menu, X, SquarePen } from '@lucide/vue'
const menu = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => { menu.value = false })
</script>

<template>
  <header class="site-header">
    <div class="wrap header-inner">
      <SiteLogo />
      <nav aria-label="Main navigation" class="site-nav" :class="{ 'is-open': menu }">
        <NuxtLink to="/#tools" :class="{ 'nav-current': route.path === '/' }">All tools</NuxtLink>
        <NuxtLink to="/editor">Editor</NuxtLink>
        <NuxtLink to="/privacy">Privacy</NuxtLink>
      </nav>
      <div class="header-actions">
        <ThemeToggle />
        <NuxtLink to="/editor" class="btn btn-sm btn-primary header-editor"><SquarePen :size="15" /> Open editor</NuxtLink>
        <button class="icon-btn mobile-menu" type="button" aria-label="Toggle navigation" :aria-expanded="menu" @click="menu = !menu">
          <X v-if="menu" :size="20" /><Menu v-else :size="20" />
        </button>
      </div>
    </div>
  </header>
</template>
