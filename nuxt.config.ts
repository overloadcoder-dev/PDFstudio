import tailwindcss from '@tailwindcss/vite'
import { tools } from './app/data/tools'

const baseURL = process.env.NUXT_APP_BASE_URL || '/'
const siteURL = process.env.NUXT_PUBLIC_SITE_URL || ''
const routes = ['/', '/editor', '/about', '/privacy', '/help', ...tools.map(tool => '/' + tool.id)]
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'"

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt'],
  telemetry: false,
  experimental: { defaults: { nuxtLink: { prefetch: false } } },
  css: ['@fontsource-variable/dm-sans', '~/assets/main.css', '~/assets/workspace.css', '~/assets/tools.css'],
  app: {
    baseURL,
    head: {
      htmlAttrs: { lang: 'en' },
      titleTemplate: '%s · PDFStudio',
      link: [
        { rel: 'icon', href: baseURL + 'icon.svg', type: 'image/svg+xml' },
        { rel: 'manifest', href: baseURL + 'manifest.webmanifest' },
      ],
      meta: [
        ...(process.env.NODE_ENV === 'production' ? [{ 'http-equiv': 'Content-Security-Policy', content: csp }] : []),
        { name: 'theme-color', content: '#f8f9fc' },
        { name: 'referrer', content: 'no-referrer' },
        { name: 'color-scheme', content: 'light dark' },
      ],
      script: [{
        key: 'theme-init',
        innerHTML: "try{var t=localStorage.getItem('pdfstudio-theme');document.documentElement.dataset.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{}",
      }],
    },
  },
  runtimeConfig: { public: { siteUrl: siteURL } },
  typescript: { strict: true },
  // Nuxt and the Tailwind plugin can resolve different Vite patch versions.
  vite: { plugins: [tailwindcss()], worker: { format: 'es' } },
  nitro: {
    preset: 'github-pages',
    prerender: { routes, crawlLinks: false, failOnError: true },
    publicAssets: [
      ...['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(dir => ({
        dir: 'node_modules/pdfjs-dist/' + dir, baseURL: '/pdf-assets/' + dir,
      })),
    ],
  },
  hooks: {
    'nitro:build:public-assets': async (nitro) => {
      const { writeFile } = await import('node:fs/promises')
      const { join } = await import('node:path')
      const destination = nitro.options.output.publicDir
      const sitemapURL = siteURL ? new URL(baseURL + 'sitemap.xml', siteURL).href : ''
      const escapeXml = (value: string) => value.replace(/[<>&"']/g, character => ({
        '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
      })[character]!)
      await Promise.all([
        writeFile(join(destination, 'robots.txt'), 'User-agent: *\nAllow: /\n' + (sitemapURL ? 'Sitemap: ' + sitemapURL + '\n' : '')),
        writeFile(join(destination, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          (siteURL ? routes.filter(route => route !== '/editor').map(route => '<url><loc>' + escapeXml(new URL(baseURL + route.slice(1), siteURL).href) + '</loc></url>').join('') : '') + '</urlset>\n'),
      ])
    },
  },
})
