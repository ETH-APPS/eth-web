import tailwindcss from '@tailwindcss/vite'
import { generalTermsSlug, policies, policyPath } from './app/constants/policyDocuments'

const legacyPolicyPath = `/${generalTermsSlug}`
const policyRedirects = Object.fromEntries(policies.map(({ slug }) => [
  slug === generalTermsSlug ? legacyPolicyPath : `${legacyPolicyPath}/${slug}`,
  { redirect: { to: policyPath(slug), statusCode: 301 } },
]))

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  extends: ['@eth/ui'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  telemetry: false,
  // Legacy URLs with known replacements. Unmapped URLs still return 404.
  routeRules: {
    ...(process.env.NUXT_NOINDEX === 'true'
      ? { '/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } } }
      : {}),
    ...policyRedirects,
    '/syarat-ketentuan': { redirect: { to: policyPath(generalTermsSlug), statusCode: 301 } },
    '/tentang': { redirect: { to: '/about-us', statusCode: 301 } },
    '/cara-order': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },
    '/layanan/jasa-beli-barang': { redirect: { to: '/sourcing', statusCode: 301 } },
    '/layanan/jasa-transfer': { redirect: { to: '/transfer-rmb', statusCode: 301 } },
    '/layanan/kargo-udara': { redirect: { to: '/air-freight', statusCode: 301 } },
    '/layanan/kargo-laut': { redirect: { to: '/sea-freight', statusCode: 301 } },
    '/layanan/kargo-luar-negeri': { redirect: { to: '/china-cargo', statusCode: 301 } },
    '/member': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },
    '/extension': { redirect: { to: '/cara-import-barang-dari-china', statusCode: 301 } },

    // Short article aliases point to the canonical slugs published by the API.
    '/artikel/cargo-manifest-adalah': { redirect: { to: '/artikel/mengenal-cargo-manifest-dalam-dunia-ekspor-impor', statusCode: 301 } },
    '/artikel/arti-shipped-dalam-pengiriman': { redirect: { to: '/artikel/arti-shipped-dalam-pengiriman-ekspor-dan-impor', statusCode: 301 } },
    '/artikel/airwaybill-adalah': { redirect: { to: '/artikel/apa-itu-airway-bill-berikut-pengertian-jenis-dan-fungsinya-dalam-logistik', statusCode: 301 } },
    '/artikel/nama-bagian-bagian-kapal': { redirect: { to: '/artikel/daftar-lengkap-nama-bagian-bagian-kapal-dan-fungsinya', statusCode: 301 } },
    '/artikel/stowage-plan-adalah': { redirect: { to: '/artikel/stowage-plan-pengertian-regulasi-dan-komponen-utama-di-dunia-logistik', statusCode: 301 } },
    '/artikel/packing-list-adalah': { redirect: { to: '/artikel/packing-list-pengertian-fungsi-dan-contohnya-dalam-dunia-logistik', statusCode: 301 } },
    '/artikel/apa-itu-waybill': { redirect: { to: '/artikel/apa-itu-waybill-berikut-pengertian-jenis-dan-fungsinya-dalam-logistik', statusCode: 301 } },
  },
  runtimeConfig: {
    apiBaseUrl: 'http://localhost:3001',
    duckingSigningSecret: '',
    public: {
      duckingRecaptchaSiteKey: '',
      siteUrl: '',
      glossaryEnabled: false,
    },
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'id',
      },
      meta: [
        {
          name: 'google-site-verification',
          content: 'OV9ityWKLYjK98FuuyIQEb8v0dK3qW2H090Dzteg48Y',
        },
      ],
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
