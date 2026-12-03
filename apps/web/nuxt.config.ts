import tailwindcss from '@tailwindcss/vite'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  extends: ['@eth/ui'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  telemetry: false,
  // Legacy marketing URLs with known replacements. Unmapped URLs still return 404.
  routeRules: {
    '/syarat-ketentuan': { redirect: { to: '/terms-and-conditions', statusCode: 301 } },
    '/tentang': { redirect: { to: '/about-us', statusCode: 301 } },
    '/cara-order': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },
    '/layanan/jasa-beli-barang': { redirect: { to: '/sourcing', statusCode: 301 } },
    '/layanan/jasa-transfer': { redirect: { to: '/transfer-rmb', statusCode: 301 } },
    '/layanan/kargo-udara': { redirect: { to: '/air-freight', statusCode: 301 } },
    '/layanan/kargo-laut': { redirect: { to: '/sea-freight', statusCode: 301 } },
    '/layanan/kargo-luar-negeri': { redirect: { to: '/china-cargo', statusCode: 301 } },
    '/member': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },
    '/extension': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },
  },
  runtimeConfig: {
    apiBaseUrl: 'http://localhost:3001',
    duckingSigningSecret: '',
    public: {
      siteUrl: '',
    },
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'id',
      },
      link: [
        {
          rel: 'icon',
          type: 'image/png',
          sizes: '64x64',
          href: '/favicon-eth.png',
        },
      ],
    },
  },
  css: ['~/assets/css/main.css'],
  hooks: {
    'build:manifest'(manifest) {
      // Let <img> loading rules control downloads instead of prefetching every image.
      for (const resource of Object.values(manifest)) {
        if (resource.resourceType === 'image' || resource.file.endsWith('.avif')) {
          resource.prefetch = false
        }
      }
    },
  },
  vite: {
    plugins: [tailwindcss()]
  }
})
