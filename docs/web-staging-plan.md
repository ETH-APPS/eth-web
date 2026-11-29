# Rencana web staging dan penyatuan branch production

Dokumen ini merencanakan deployment `apps/web` untuk pengujian internal dan
transisi branch rilis. Status CMS/API dan instruksi VM yang sedang berlaku ada
di [deployment CMS](cms/02-deployment-plan.md) dan [runbook CMS production](../deploy/cms-production.md).

## Kondisi sekarang dan target

| Aplikasi | Staging | Production sekarang | Target production |
| --- | --- | --- | --- |
| Website publik | `staging` → `staging.ethcargoindo.com` (rencana) | `main` → `ethcargoindo.com` dan `www` | `main` |
| CMS dan API | `staging` → `cms-staging.ethcargoindo.com` | `prod` → `cms.ethcargoindo.com` | `main` setelah cutover |

Alur yang diusulkan adalah `dev` → `staging` → `main`. Satu branch `staging`
dapat memicu workflow berbeda untuk web dan CMS/API. Web staging dibutuhkan
untuk memeriksa routing, rendering server, metadata, dan integrasi artikel
terhadap API staging sebelum rilis publik.

`prod` dibuat untuk mempromosikan artifact CMS/API dari staging saat website
publik masih deploy dari `main`. Kedua branch sekarang menjalankan tugas yang
berbeda. Setelah workflow dan helper CMS/API pindah ke `main`, branch `prod`
tidak lagi diperlukan sebagai sumber rilis. Nama project Compose, database,
domain, dan konfigurasi production tetap menggunakan identitas runtime saat ini.

## Fase A — Bootstrap web staging

- [x] Workflow web staging sudah disiapkan di repository dengan filter `apps/web/**`,
  `packages/ui/**`, dependency workspace, dan file deployment web staging.
  Pemicu manual tersedia untuk bootstrap; workflow CMS staging tetap ada.
- [x] Helper, Compose, dan sudoers web staging sudah disiapkan di repository.
  Helper menerima exact SHA melalui stdin, build image dari worktree bersih,
  dan menjaga container web production/gateway/tunnel. Bash, sudoers, serta
  validasi Compose lulus secara lokal.
- [x] Helper, Compose, dan sudoers terpasang di VM dari commit `7851900`.
  Worktree source berisi SHA lengkap `7851900f69d3a6d719b063c397d8382a05715828`.
  Operator mengonfirmasi file cocok byte per byte, `bash -n`, `visudo -cf`,
  Compose `config --quiet`, dan izin runner lulus. Branch `staging` sudah
  di-fast-forward ke SHA tersebut dan job web staging dimulai.
- [ ] Jalankan aplikasi di VM khusus staging dengan project dan identitas
  container terpisah serta alias gateway `web-staging`.
  Pastikan build berlabel exact SHA dan healthcheck `/api/health` sehat.
- [ ] Boot versi web yang masih menggunakan katalog lokal. Gunakan origin
  `https://staging.ethcargoindo.com`. Untuk bagian produk Ducking, gunakan
  fixture atau nonaktifkan panggilan berbayar di staging sampai akses uji siap.
- [ ] Setelah container sehat, siapkan route Caddy eksplisit ke `web-staging:3000`
  sebelum catch-all. Pertahankan blok CMS di Caddy aktif, validasi kandidat,
  dan reload gateway secara terkontrol. Siapkan hostname/CNAME tunnel dan
  pembatasan akses internal. Pasang `X-Robots-Tag: noindex, nofollow` pada
  respons staging. Jika hak akses Cloudflare belum tersedia, lanjutkan uji dari
  gateway lokal sampai proteksi hostname siap.
- [ ] Verifikasi health, Home, artikel yang ada, SSR, canonical, dan sitemap
  staging. Periksa ulang health apex/`www` dan kedua CMS. Catat SHA, image,
  hasil uji, dan cara rollback container/route staging di dokumentasi.

### Persiapan VM dan batas bootstrap

| File repository | Lokasi VM | Owner dan mode |
| --- | --- | --- |
| `deploy/deploy-web-staging.sh` | `/usr/local/sbin/deploy-eth-web-staging` | `root:root 0755` |
| `deploy/web-staging.compose.yaml` | `/etc/eth-web/staging/web.compose.yaml` | `root:root 0644` |
| `deploy/github-runner-web-staging.sudoers` | `/etc/sudoers.d/github-runner-deploy-eth-web-staging` | `root:root 0440` |

Operator memeriksa source exact SHA, backup jika ada file lama, lalu memvalidasi
`bash -n`, `visudo -cf`, dan `docker compose config --quiet` terhadap file aktif.
Workflow sudah dipromosikan ke branch `staging` setelah langkah VM ini. Staging
web mengisi `NUXT_PUBLIC_SITE_URL=https://staging.ethcargoindo.com` tanpa
secret Ducking; endpoint produk mengembalikan 503 hingga konfigurasi uji siap.
Route Caddy dan Cloudflare disiapkan sesudah container web staging healthy.

## Fase B — Satukan sumber rilis production ke `main`

- [ ] Sinkronkan riwayat `main`, `staging`, dan `prod` melalui kandidat review.
  Pada snapshot rencana, `main` punya commit registrasi workflow `9c53e1a` yang
  belum ada di `prod`, sementara `prod` punya riwayat rilis CMS. Gabungkan
  riwayat di kandidat, uji kandidat di staging, lalu promosikan SHA yang diuji
  ke `main` dengan fast-forward. Hindari force-push atau merge/squash yang
  menghasilkan SHA baru setelah kandidat diverifikasi.
- [ ] Siapkan transisi workflow CMS production dan helper root-owned sebagai
  satu cutover terkoordinasi. Workflow, guard ref, fetch, dan validasi SHA helper
  semuanya memakai `main`. Jeda promosi saat helper dan workflow diganti.
  Pertahankan syarat SHA ada di riwayat `staging`,
  image yang sama sedang sehat di staging, backup sebelum migration, dan verifikasi
  health/rollback. Sinkronkan file VM dengan kandidat sesuai runbook.
- [ ] Review trigger workflow web dan CMS production sebelum promosi pertama,
  termasuk perubahan shared UI dan dependency. Buat serta verifikasi artifact
  CMS di staging untuk exact SHA setiap kali job CMS production akan dipicu.
  Deploy web-only memakai jalur web. Bila keduanya perlu deploy pada rilis yang
  sama, jalankan secara berurutan supaya lock web/CMS tidak berbenturan.
- [ ] Lindungi `main` sebagai branch rilis dan pastikan workflow lama `prod`
  berhenti menerima promosi baru. Verifikasi satu rilis terkontrol dari `main`
  pada web dan CMS; simpan SHA sebelumnya, artifact, dan langkah rollback.
  Pertahankan `prod` selama masa transisi. Arsipkan/hapus branch secara terpisah
  setelah referensi workflow, helper, dan prosedur rollback selesai diperiksa.

## Fase C — Hubungkan artikel web ke API

- [ ] Sambungkan server web staging ke API staging lewat jaringan privat. Saat
  cutover nanti, web production memakai API production lewat jalur privatnya
  sendiri. Pertahankan hostname API yang sudah dipakai layanan sebelumnya.
- [ ] Ikuti [rencana integrasi artikel](article-cms/02-frontend-plan.md) untuk
  migrasi tujuh artikel, slug/tanggal lama, SSR, metadata, canonical, dan sitemap.
  Uji publish CMS staging sampai artikel muncul di web staging tanpa rebuild.
- [ ] Setelah penerimaan CMS production dan migrasi konten selesai, rilis
  integrasi publik melalui jalur production yang sudah diverifikasi. Cek URL
  lama, artikel baru, sitemap, dan health, lalu catat hasil serta SHA rilis.
