export interface CmsNavigationItem {
  label: string
  to: string
  icon: 'dashboard' | 'article' | 'banner' | 'category' | 'glossary' | 'media' | 'exchange' | 'cuboid' | 'settings'
}

export interface CmsNavigationGroup {
  label: string
  items: CmsNavigationItem[]
}

export const cmsNavigation: CmsNavigationGroup[] = [
  {
    label: 'Utama',
    items: [
      { label: 'Ringkasan', to: '/dashboard', icon: 'dashboard' },
      { label: 'Kurs', to: '/kurs', icon: 'exchange' },
      { label: 'Tarif kargo', to: '/tarif-kargo', icon: 'cuboid' },
    ],
  },
  {
    label: 'Konten',
    items: [
      { label: 'Artikel', to: '/articles', icon: 'article' },
      { label: 'Halaman panduan', to: '/halaman-panduan', icon: 'glossary' },
      { label: 'Banner', to: '/articles/banners', icon: 'banner' },
      { label: 'Kategori & Tag', to: '/articles/categories', icon: 'category' },
      { label: 'Glosarium', to: '/glossary', icon: 'glossary' },
      { label: 'Media', to: '/media', icon: 'media' },
    ],
  },
  {
    label: 'Sistem',
    items: [{ label: 'Pengaturan', to: '/settings', icon: 'settings' }],
  },
]
