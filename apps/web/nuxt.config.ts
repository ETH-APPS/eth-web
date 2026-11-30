import tailwindcss from '@tailwindcss/vite'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  extends: ['@eth/ui'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  telemetry: false,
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
