export function usePageMeta(title: string, description: string, path: string, software = false) {
  const config = useRuntimeConfig()
  const absolute = (value: string) => new URL(config.app.baseURL + value.replace(/^\//, ''), config.public.siteUrl).href
  const canonical = config.public.siteUrl ? absolute(path) : undefined
  useSeoMeta({
    title, description, ogTitle: title + ' · PDFStudio', ogDescription: description,
    ogType: 'website', ogSiteName: 'PDFStudio', ogUrl: canonical,
    ogImage: canonical ? absolute('/social.png') : undefined,
    twitterCard: 'summary_large_image',
  })
  if (canonical) useHead({ link: [{ rel: 'canonical', href: canonical }] })
  if (software && canonical) {
    useHead({ script: [{ type: 'application/ld+json', innerHTML: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'WebApplication', name: title, description,
      url: canonical, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web browser',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    }).replace(/</g, '\\u003c') }] })
  }
}
