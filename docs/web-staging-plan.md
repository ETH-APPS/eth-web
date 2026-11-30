# Rencana web staging dan penyatuan branch production

Dokumen ini merencanakan deployment `apps/web` untuk pengujian internal dan
transisi branch rilis. Status CMS/API dan instruksi VM yang sedang berlaku ada
di [deployment CMS](cms/02-deployment-plan.md) dan [runbook CMS production](../deploy/cms-production.md).

**Status 30 November 2026:** penyatuan sumber rilis production ke `main` dan
rilis exact SHA `642a60067b1f02569a1f9f784e81b202acea4f07` sudah berhasil.
Web staging telah dipulihkan pada exact SHA
`cf98975b8b3082be2caf6a175d624b6dedf7794d` setelah insiden alias Docker `web`
yang sempat membuat canonical production menunjuk staging. Service kini
`staging-web`, alias route tetap `web-staging`, tanpa alias `web` pada
`eth-web_default`. Canonical kedua domain, sitemap, `noindex` staging, dan health
web/CMS/API/database lulus. `main` dan runtime production tidak diubah.
Detail bukti ada di [ringkasan deployment](../deploy/README.md).
Fase A menyimpan riwayat bootstrap; checklist pemulihan di Fase B adalah status
terbaru.

## Kondisi sekarang dan target

| Aplikasi | Staging | Production sekarang | Target production |
| --- | --- | --- | --- |
| Website publik | `staging` → `staging.ethcargoindo.com` (pulih, image `cf98975b8b30`) | `main` → `ethcargoindo.com` dan `www` | `main` |
| CMS dan API | `staging` → `cms-staging.ethcargoindo.com` | `main` → `cms.ethcargoindo.com` | `main` |

Alur rilis adalah `dev` → `staging` → `main`. Satu branch `staging`
dapat memicu workflow berbeda untuk web dan CMS/API. Web staging dibutuhkan
untuk memeriksa routing, rendering server, metadata, dan integrasi artikel
terhadap API staging sebelum rilis publik.

`prod` pernah dipakai untuk mempromosikan artifact CMS/API, tetapi workflow
production sekarang memakai `main`. Branch lama itu masih ada untuk riwayat;
jangan memakainya untuk rilis baru. Project Compose, database, dan domain
production tetap memakai identitas runtime yang sama.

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
- [x] Aplikasi berjalan di project `eth-web-staging` dengan container
  `eth-web-staging-web-1`, image `eth-web-staging:7851900f69d3`, dan alias
  gateway `web-staging`. Job deployment berhasil; helper memverifikasi label
  exact SHA dan healthcheck. Operator mengonfirmasi container healthy.
- [x] Web staging masih memakai katalog artikel lokal. Origin dikonfigurasi
  sebagai `https://staging.ethcargoindo.com`; halaman utama dan artikel
  `airwaybill-adalah` merespons HTTP 200. Artikel dirender di HTML server
  dengan canonical staging. Secret Ducking tidak dipasang di Compose staging,
  sehingga endpoint produk mengembalikan 503 sebelum memanggil upstream.
- [x] Route Caddy `staging.ethcargoindo.com` → `web-staging:3000` terpasang
  sebelum catch-all. Backup berada di
  `/etc/eth-web/staging/Caddyfile.before-web-staging`. Kandidat dan file aktif
  lulus `caddy validate`; gateway di-reload dengan `SIGUSR1`. Gateway lokal
  merespons staging `/api/health` dengan HTTP 200 dan
  `X-Robots-Tag: noindex, nofollow`. Health website production, CMS staging,
  dan CMS production tetap HTTP 200 setelah reload.
- [x] Published application route `staging.ethcargoindo.com` pada Named Tunnel
  `ethcargo` dan CNAME ke `8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com`
  sudah dibuat. HTTPS publik `/api/health` merespons HTTP 200 dengan
  `X-Robots-Tag: noindex, nofollow`.
- [ ] Aktifkan Cloudflare Access untuk tim internal setelah izin akun tersedia.
  Operator menyetujui publikasi web staging sementara tanpa Access pada
  30 November; `noindex` tidak membatasi pengunjung.
- [x] Uji lokal staging lulus: `/api/health` dan Home HTTP 200; artikel
  `airwaybill-adalah` HTTP 200 dengan judul di HTML server, canonical ke
  hostname staging, dan header `noindex, nofollow`. Sitemap HTTP 200 memuat
  26 URL, semuanya memakai hostname staging termasuk artikel tersebut.
- [x] Setelah reload, health lokal apex, `www`, CMS staging, dan CMS
  production tetap HTTP 200. SHA, image, dan prosedur rollback bootstrap
  dicatat di bawah.
- [x] HTTPS publik staging lewat `curl` merespons HTTP 200 untuk health,
  Home, artikel `airwaybill-adalah`, dan sitemap. Keempat respons membawa
  `X-Robots-Tag: noindex, nofollow`. Health publik apex, `www` (redirect ke
  apex), CMS staging, dan CMS production juga HTTP 200 setelah route baru.
  Request Home memakai Python `urllib` mendapat 403; penyebabnya belum
  diperiksa, sementara `curl` mendapat 200.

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
Route Caddy dan hostname Cloudflare sudah aktif.

### Rollback bootstrap web staging

Rollback bootstrap awal pernah direncanakan memakai snapshot
`/etc/eth-web/staging/Caddyfile.before-web-staging` dan service lama `web`.
Prosedur itu **sudah tidak berlaku** setelah pemulihan alias. Jangan mengganti
Caddyfile aktif dengan snapshot bootstrap atau menghidupkan service lama.
Rollback image berikutnya harus memakai service `staging-web` pada Compose
baru, seperti dijelaskan pada bagian pemulihan di bawah. Tidak ada rollback
route atau reload gateway pada perbaikan alias ini.

## Fase B — Satukan sumber rilis production ke `main`

- [x] Riwayat `main`, `staging`, dan `prod` disatukan melalui kandidat; exact SHA
  `642a60067b1f02569a1f9f784e81b202acea4f07` diuji di staging lalu
  dipromosikan ke `main` tanpa mengganti SHA.
- [x] Workflow dan helper CMS production dipindah ke `main`. Helper root-owned
  di VM dicocokkan dengan source kandidat sebelum rilis. Rilis menggunakan
  artifact staging, backup sebelum migration, dan health/manifest production.
- [x] Workflow web dan CMS production pada `main` selesai sukses; image web,
  API, dan CMS bertag `642a60067b1f` healthy. Antrean bersama
  `production-release` mencegah kedua job berjalan bersamaan.
- [ ] Pastikan proteksi branch `main` sesuai kebijakan tim; belum ada bukti
  konfigurasi proteksi pada handoff ini. Branch `prod` belum dihapus dan hanya
  disimpan sebagai riwayat, bukan pemicu rilis.

### Pemulihan tabrakan alias — selesai 30 November 2026

- [x] Review draft di `codex/main-cutover`; kandidat branch
  `fix/web-staging-alias` mengganti service menjadi `staging-web` dan
  mempertahankan alias route Caddy `web-staging`. Helper memakai service baru
  pada deploy, cleanup, serta rollback, menolak container legacy running/stopped,
  dan memeriksa alias runtime pada `eth-web_default`.
- [x] Validasi lokal: Bash dan Compose lulus; 12 skenario helper sandbox lulus,
  termasuk penolakan file VM yang tidak cocok exact SHA, legacy terputus,
  bootstrap gagal, rollback, alias berbahaya, dan alias route hilang. Compose
  nyata di network lokal terisolasi healthy dengan alias `staging-web` dan
  `web-staging`, tanpa `web`.
- [x] Pasangan helper/Compose root-owned dipasang dari exact SHA
  `cf98975b8b3082be2caf6a175d624b6dedf7794d` sebelum promosi `staging`;
  isi byte, owner/mode `0755`/`0644`, Bash, dan Compose lulus di VM. Backup
  dibuat di `/var/backups/eth-web-staging-before-alias-fix-cf98975-<UTC>.tar`.
- [x] ID/label dan network container legacy diperiksa ulang: project
  `eth-web-staging`, service `web`, nol koneksi network. Hanya container
  `9bdee3035e6b` dihapus, tanpa reconnect atau perubahan resource production.
- [x] `staging` di-fast-forward ke exact SHA kandidat setelah persiapan VM.
  [Workflow web staging](https://github.com/ETH-APPS/eth-web/actions/runs/46351350470)
  `completed/success` terkonfirmasi lewat GitHub API. `main` tetap
  `642a60067b1f02569a1f9f784e81b202acea4f07`, tanpa rilis production.
- [x] Container `eth-web-staging-staging-web-1` (`51aa8cd73bd9`) healthy,
  image `eth-web-staging:cf98975b8b30`, revision exact SHA kandidat. Alias pada
  `eth-web_default` persis nama container, `staging-web`, dan `web-staging`;
  tidak ada `web`. Container staging lama tidak tersisa.
- [x] HTTPS staging health, Home, artikel SSR, dan sitemap 200 dengan
  `X-Robots-Tag: noindex, nofollow`. Canonical Home dan artikel memakai
  `https://staging.ethcargoindo.com`; sitemap 26 URL semuanya memakai origin
  staging, termasuk `airwaybill-adalah`.
- [x] HTTPS production health/Home/artikel/sitemap lulus, canonical Home dan
  artikel memakai `https://ethcargoindo.com`; sitemap 26 URL semuanya memakai
  origin production. `www` health redirect ke apex dengan hasil `status=ok`.
- [x] Health CMS publik kedua environment 200/`status=ok`; readiness API
  masing-masing container 200/`data.status=ok` termasuk query database
  `SELECT 1`. CMS/API/PostgreSQL kedua environment, web production, dan gateway
  tetap healthy; Named Tunnel tetap running. Semua ID sama dengan baseline.
- [x] SHA, hasil verifikasi, state network akhir, ID container pembanding,
  dan batas rollback dicatat di [deploy/README.md](../deploy/README.md).
  Perbaikan disinkronkan ke `dev` untuk pekerjaan UI berikutnya; perubahan
  dokumentasi sesudah SHA rilis tidak memicu deploy.

Urutan operasi dan batas rollback ada di
[runbook pemulihan alias](../deploy/README.md#pemulihan-alias-web-staging--selesai).
Deploy pertama tidak mengadopsi container legacy: setelah container lama dihapus,
service baru di-bootstrap dan kegagalannya hanya membersihkan service baru.
Rollback berikutnya memakai image lama dengan service `staging-web` pada Compose
baru. Jangan memulihkan Compose yang mendefinisikan service `web`.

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
