import { policies, policyDirectoryPath, policyPath } from '../../app/constants/policyDocuments'

// Optional protocol hints, ignored by Google. Priority expresses relative importance,
// independently of the estimated editorial update frequency (not live form results).
export const indexablePages = [
  { path: '/', changefreq: 'monthly', priority: 1.0 },
  { path: '/china-cargo', changefreq: 'monthly', priority: 0.8 },
  { path: '/sea-freight', changefreq: 'monthly', priority: 0.8 },
  { path: '/air-freight', changefreq: 'monthly', priority: 0.8 },
  { path: '/transfer-rmb', changefreq: 'monthly', priority: 0.8 },
  { path: '/sourcing', changefreq: 'monthly', priority: 0.8 },
  { path: '/calculator', changefreq: 'monthly', priority: 0.7 },
  { path: '/calculator-transfer-rmb', changefreq: 'monthly', priority: 0.7 },
  { path: '/live-tracking', changefreq: 'monthly', priority: 0.6 },
  { path: '/about-us', changefreq: 'yearly', priority: 0.5 },
  { path: '/faq/pertanyaan-umum', changefreq: 'monthly', priority: 0.6 },
  { path: '/faq/jasa-cargo-china', changefreq: 'monthly', priority: 0.6 },
  { path: '/faq/jasa-transfer-rmb', changefreq: 'monthly', priority: 0.6 },
  { path: '/faq/jasa-sourcing-china', changefreq: 'monthly', priority: 0.6 },
  { path: '/promo', changefreq: 'weekly', priority: 0.7 },
  { path: '/cara-import-barang-dari-china', changefreq: 'monthly', priority: 0.8 },
  { path: '/artikel', changefreq: 'weekly', priority: 0.7 },
] as const

export const indexableLegalities = [policyDirectoryPath, ...policies.map(({ slug }) => policyPath(slug))]
  .map(path => ({ path, changefreq: 'yearly', priority: 0.3 } as const))

export const indexableRoutes = [...indexablePages, ...indexableLegalities].map(page => page.path)
