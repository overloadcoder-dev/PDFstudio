const themeKey = 'pdfstudio-theme'
const recentKey = 'pdfstudio-recent'

export function usePreferences() {
  const dark = useState('theme-dark', () => false)
  const recent = useState<string[]>('recent-tools', () => [])
  onMounted(() => {
    dark.value = document.documentElement.dataset.theme === 'dark'
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(recentKey) || '[]')
      if (Array.isArray(saved)) recent.value = saved.filter((id): id is string => typeof id === 'string').slice(0, 5)
    } catch { /* Preferences are optional. */ }
  })
  function toggleTheme() {
    dark.value = !dark.value
    const value = dark.value ? 'dark' : 'light'
    document.documentElement.dataset.theme = value
    try { localStorage.setItem(themeKey, value) } catch { /* Session preference still works. */ }
  }
  function remember(id: string) {
    if (!import.meta.client) return
    recent.value = [id, ...recent.value.filter(item => item !== id)].slice(0, 5)
    try { localStorage.setItem(recentKey, JSON.stringify(recent.value)) } catch { /* Preferences are optional. */ }
  }
  function clear() {
    localStorage.removeItem(themeKey)
    localStorage.removeItem(recentKey)
    recent.value = []
    dark.value = matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  }
  return { dark, recent, toggleTheme, remember, clear }
}
