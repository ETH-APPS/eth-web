# Peta dokumentasi ETH Cargo

**Indeks diperbarui 19 Desember 2026.** Mulai dari [README utama](../README.md)
untuk gambaran sederhana dan [README audit](audit/README.md) untuk urutan audit
sambil belajar. Catatan deployment diringkas di [deploy/README.md](../deploy/README.md).
Dokumen fase dan audit menyimpan keputusan/riwayat; snapshot lama tidak otomatis
menggambarkan kondisi VM sekarang.

Pengembangan rutin dilakukan langsung di `dev`. Promosi ke `staging` dan `main`
melalui PR `dev` → `staging` → `main`, dengan review, approval, dan merge oleh
pengguna di GitHub. Tidak ada push langsung oleh agent ke kedua branch rilis.

## Status dan alur baca

Scope audit deployment/backup ditutup dengan bukti 19 Desember 2026. Mulai dari
[peta visual PR → container](deployment-map.md), lalu buka runbook sesuai
komponen. [Laporan akhir](audit/closure-2026-12-19.md) memisahkan penerimaan,
batas bukti dan backlog; dokumen fase/audit lama tetap catatan pada waktunya.

## Mulai dari mana?

| Kebutuhan | Baca |
| --- | --- |
| Status penutupan audit dan backlog berikutnya | [Laporan akhir 19 Desember 2026](audit/closure-2026-12-19.md) |
| Belajar mekanisme deployment yang diterima | [Peta visual PR, CI, VM, recovery dan backup](deployment-map.md); [rencana struktur](deployment-restructure-plan.md) menyimpan kontrak dan riwayat refactor |
| Audit bertahap dan belajar memahami project | [README audit dan catatan pemahaman](audit/README.md) |
| Memahami alarm backup di luar VM | [Handoff monitoring Healthchecks](deployment/database-backup-monitoring-handoff.md) dan [kontrak pengirim](deployment/database-backup-offsite.md#monitoring-healthchecks); dipasang dan diaktifkan operator, heartbeat backup nyata diterima pada 16 Desember |
| Hasil inventaris repository, GitHub dan VM bertanggal | [Snapshot 13 Desember 2026](audit/inventory-2026-12-13.md) |
| Pemeriksaan PR, build, test dan health tiap aplikasi | [Peta pemeriksaan CI 14 Desember 2026](audit/ci-checks-2026-12-14.md); lihat juga diagram CI pada README tiap aplikasi |
| Menjalankan semua aplikasi lokal / memperbaiki dependency | [Panduan development lokal](development.md) |
| Kondisi layanan, alur branch, dan deployment | [Peta deployment dari PR ke container](deployment-map.md), lalu [ringkasan deployment](../deploy/README.md) dan [web staging dan alur branch](web-staging-plan.md) |
| Mengubah backend/API | [AGENTS.md](../AGENTS.md), [backend guidelines](backend-guidelines.md), [API README](../apps/api/README.md) |
| Mengubah web publik/UI | [AGENTS.md](../AGENTS.md), [arsitektur frontend](frontend-architecture.md), [responsive guidelines](responsive-guidelines.md) |
| Mengubah CMS | [CMS README](../apps/cms/README.md), [fase CMS](cms/00-phases.md) |
| Mengembangkan fondasi CRM / CI/CD | [CRM README](../apps/crm/README.md), [deployment CRM](deployment/crm.md) |
| Mengintegrasikan artikel web dengan API | [fase artikel](article-cms/00-phases.md), [rencana frontend artikel](article-cms/02-frontend-plan.md) |
| Membuat glosarium keyword dengan artikel opsional | [overview glosarium](glossary/00-overview.md), lalu plan [API](glossary/01-api-plan.md), [CMS](glossary/02-cms-plan.md), dan [web](glossary/03-web-plan.md) |
| Mengimplementasikan kurs estimasi RMB di API, CMS, dan web | [Keputusan kurs RMB](rmb-exchange-rate-plan.md), lalu [plan teknis per project](rmb-rate/00-implementation-plan.md) |

## Aturan dan aplikasi

| File | Fungsi |
| --- | --- |
| [docs/README.md](README.md) | Indeks seluruh dokumen Markdown repository dan titik awal handoff. |
| [AGENTS.md](../AGENTS.md) | Instruksi wajib agent untuk perubahan repository. |
| [development.md](development.md) | Command dev dari root, port aplikasi, arti log, dan pemulihan dependency lokal. |
| [cargo-shipping-rates.md](cargo-shipping-rates.md) | Pengaturan tiga mode harga pengiriman kalkulator kargo dari CMS. |
| [CONTEXT.md](../CONTEXT.md) | Istilah dan model domain cargo shipment serta kurs estimasi Transfer RMB. |
| [backend-guidelines.md](backend-guidelines.md) | Konvensi NestJS, validasi, pengujian API, dan verifikasi. |
| [frontend-architecture.md](frontend-architecture.md) | Struktur dan keputusan arsitektur frontend Nuxt. |
| [responsive-guidelines.md](responsive-guidelines.md) | Breakpoint, desktop lock, dan matriks verifikasi UI. |
| [logging.md](logging.md) | Aturan dan konfigurasi logging backend. |
| [apps/api/README.md](../apps/api/README.md) | Menjalankan API, database lokal, auth, artikel, dan endpoint lain. |
| [apps/cms/README.md](../apps/cms/README.md) | Menjalankan CMS lokal dan lokasi halaman/komponen UI. |
| [apps/crm/README.md](../apps/crm/README.md) | Fondasi CRM, placeholder Segera hadir, port 3003, dan arah integrasi backend bersama. |
| [apps/web/README.md](../apps/web/README.md) | Integrasi artikel API, glosarium, kurs RMB, tarif kargo, diagram CI dan command pnpm dari root. |
| [apps/web/app/content/README.md](../apps/web/app/content/README.md) | Katalog artikel lokal lama sebagai sumber migrasi; pembaca publik menggunakan API sesuai README web. |

## Artikel dan CMS

| File | Fungsi |
| --- | --- |
| [article-cms/00-phases.md](article-cms/00-phases.md) | Urutan fase artikel berbasis database dan checklist. |
| [article-cms/01-api-plan.md](article-cms/01-api-plan.md) | Kontrak API artikel, media, kategori, tag, banner, dan public read. |
| [article-cms/02-frontend-plan.md](article-cms/02-frontend-plan.md) | Rencana mengalihkan pembaca web dari katalog lokal ke API. |
| [article-cms/03-faq-api-plan.md](article-cms/03-faq-api-plan.md) | Rencana, verifikasi API lokal, dan handoff FAQ per artikel. CMS/web dan deployment menyusul. |
| [article-cms/04-faq-cms-plan.md](article-cms/04-faq-cms-plan.md) | Form/editor FAQ CMS, hasil verifikasi lokal, dan handoff ke web pada fase tersebut. |
| [article-cms/05-faq-web-plan.md](article-cms/05-faq-web-plan.md) | Implementasi dan verifikasi lokal FAQ publik, SSR, aksesibilitas, responsive, dan regresi layanan. |
| [article-cms/09-import-guide-cms-plan.md](article-cms/09-import-guide-cms-plan.md) | Implementasi dan verifikasi lokal API → CMS → web untuk panduan impor tanpa perubahan URL atau kewajiban cover. |
| [cms/00-phases.md](cms/00-phases.md) | Fase UI, sesi, create, dan rilis dashboard CMS; beberapa catatan branch lama bersifat riwayat. |
| [cms/01-frontend-plan.md](cms/01-frontend-plan.md) | Struktur halaman CMS, integrasi form, HTTP, dan sesi. |
| [cms/02-deployment-plan.md](cms/02-deployment-plan.md) | Checklist serta catatan rinci bootstrap CMS/API/database. Baca status terbaru di bagian atas. |
| [cms/06-dashboard-api-handoff.md](cms/06-dashboard-api-handoff.md) | Kontrak dashboard lintas penulis, definisi hitungan/perubahan terbaru, akses kolaboratif artikel, dan handoff consumer CMS. |

## Glosarium

Keyword dapat disimpan tanpa artikel pada source saat penutupan audit;
`GlossaryEntry.articleId` nullable dan migration opsional tercatat pada ledger.
Dokumen fase di bawah menyimpan kebutuhan serta hasil tes pada tahap masing-masing.
Penerimaan deployment dasar bukan pengujian ulang seluruh interaksi glosarium
production; lihat [batas bukti](audit/closure-2026-12-19.md).

| File | Fungsi |
| --- | --- |
| [glossary/00-overview.md](glossary/00-overview.md) | Keputusan produk, urutan lintas project, dan format laporan handoff agent. |
| [glossary/01-api-plan.md](glossary/01-api-plan.md) | Kontrak migration nullable, null/object, validasi, kompatibilitas rilis dan riwayat tes API. |
| [glossary/02-cms-plan.md](glossary/02-cms-plan.md) | Kontrak keyword tanpa artikel, pasang/lepas tujuan, sesi/BFF dan riwayat verifikasi CMS. |
| [glossary/03-web-plan.md](glossary/03-web-plan.md) | Render keyword sebagai teks atau link, filter huruf/pencarian, SSR/SEO, responsive, dan sitemap. |

## Kurs estimasi RMB

API dan CMS sudah direview. Web telah diimplementasikan dan diuji lokal,
termasuk [smoke CMS → NestJS/PostgreSQL → web](rmb-rate/03-web-plan.md#10-hasil-verifikasi-lokal).
Catatan fase tersebut terpisah dari bukti deployment terbaru. Konteks provider
production dan kuota staging ada di [ringkasan operasional](../deploy/README.md#kurs-rmb-dan-pekerjaan-operasional-terbuka).

| File | Fungsi |
| --- | --- |
| [rmb-exchange-rate-plan.md](rmb-exchange-rate-plan.md) | Keputusan bisnis dan bacaan konteks wajib. |
| [rmb-rate/00-implementation-plan.md](rmb-rate/00-implementation-plan.md) | Titik awal pengerjaan, urutan API → CMS → web, handoff, skenario terpadu, dan rilis. |
| [rmb-rate/01-api-plan.md](rmb-rate/01-api-plan.md) | Model/migration, kontrak JSON, auth, provider, scheduler, budget/retry, dan pengujian API. |
| [rmb-rate/02-cms-plan.md](rmb-rate/02-cms-plan.md) | BFF bersesi, form margin, query/mutation, preview, konflik versi, dan pemeriksaan CMS. |
| [rmb-rate/03-web-plan.md](rmb-rate/03-web-plan.md) | SSR/BFF, context snapshot, kalkulasi decimal, perubahan komponen ketiga halaman, dan pemeriksaan web. |

## Deployment dan operasional

Lihat [indeks teknis deployment](deployment/README.md) untuk entry stack v2,
kompatibilitas v1, prosedur bootstrap dan bukti penerimaan dasar staging/production.

| File | Fungsi |
| --- | --- |
| [deploy/README.md](../deploy/README.md) | **Sumber utama kondisi deployment**, alur approval PR, routing, lokasi VM, dan hasil verifikasi. |
| [deploy/history.md](deployment/history.md) | Arsip insiden, SHA, dan bukti deployment lama yang dipindahkan dari ringkasan utama. |
| [deploy/direct-tunnel-cutover-plan.md](deployment/direct-tunnel-cutover-plan.md) | Hasil cutover tanpa Caddy, tujuh route aktif, SHA rilis, noindex aplikasi, verifikasi, dan cleanup VM. |
| [Alur rilis dan bootstrap](deployment/release-flow.md) | Launcher exact SHA, transisi v1/v2, workflow CMS/API → web → CRM, dan pemulihan instalasi. |
| [deploy/storage-lifecycle.md](deployment/storage-lifecycle.md) | Retensi image/source, proteksi promosi dan rollback, dry-run, serta pemeriksaan kapasitas VM. |
| [Backup terenkripsi lokal dan Spaces](deployment/database-backup-offsite.md) | Runbook aktif: jadwal 6 jam, retensi 7 hari, backup nyata pertama terverifikasi dan restore dasar ke Mac PG18.4 lolos; pemulihan PG17/aplikasi masih terbuka. |
| [deploy/database-backup.md](deployment/database-backup.md) | Riwayat paket lokal per jam, digantikan paket terenkripsi. Baca runbook aktif di atas untuk status terbaru. |
| [deploy/crm.md](deployment/crm.md) | CI, deploy/promosi CRM, serta routing Named Tunnel langsung ke CRM staging/production. |
| [deploy/cms-production.md](deployment/cms-production.md) | Runbook detail helper, env, promosi artifact, backup, dan penerimaan CMS production; bagian lama ditandai sebagai riwayat. |
| [web-staging-plan.md](web-staging-plan.md) | Konfigurasi web staging aktif, aturan branch/PR, helper deployment, dan hasil verifikasi alias serta canonical. |
| [alur-akses-website.md](alur-akses-website.md) | Jalur Cloudflare HTTPS → Named Tunnel → aplikasi, service URL, noindex, dan riwayat jaringan VM. |
| [ducking-product-flow.md](ducking-product-flow.md) | Alur request produk Ducking di Home, kontrak internal, secret, dan pengujian. |

## Cargo shipment

| File | Fungsi |
| --- | --- |
| [cargo-shipment-overall-flow.md](cargo-shipment-overall-flow.md) | Alur bisnis dan aturan cargo shipment. |
| [cargo-shipment-backend-roadmap.md](cargo-shipment-backend-roadmap.md) | Tahapan implementasi backend pengajuan, invoice, tracking, dan pengiriman. |

## SEO

| File | Fungsi |
| --- | --- |
| [seo/progress.md](seo/progress.md) | Ringkasan progres SEO dan syarat sebelum mengklaim fitur live. |
| [seo/next-plan.md](seo/next-plan.md) | Rencana lanjutan SEO, canonical, sitemap, dan verifikasi. |
| [seo/metadata-checklist.md](seo/metadata-checklist.md) | Checklist metadata per halaman. |
| [seo/metadata-handoff.md](seo/metadata-handoff.md) | Pemetaan kebutuhan metadata ke route dan handoff implementasi. |
| [seo/audit-history.md](seo/audit-history.md) | Bukti audit SEO per area. |
| [seo/archive/2026-11-audit-notes.md](seo/archive/2026-11-audit-notes.md) | Catatan audit lengkap November 2026; arsip, bukan status live. |

## Cara membaca status

Tanggal pembaruan indeks bukan tanggal verifikasi setiap dokumen. Label seperti
“belum dirilis”, checkpoint, dan checklist di dokumen fitur adalah catatan tahap
tersebut; cocokkan dengan source, run GitHub, dan VM sebelum menyimpulkan status
sekarang. Inventaris awal dan batas buktinya ada di [README audit](audit/README.md).
Keberhasilan pipeline belum membuktikan identitas image runtime, penerimaan
konten/sesi/UI, atau kesiapan pemulihan data.

<details>
<summary>Checkpoint indeks sebelum penutupan audit</summary>

**Status backup, 15 Desember 09:47:04 WIB:** backup production terenkripsi
lokal dan Spaces aktif; backup nyata pertama lolos readback/hash/ownership dan
anonymous origin/CDN 403/403. Restore dasar ke Mac PG18.4 selesai 10:26:45 WIB;
metadata berikutnya menunjukkan 21 tabel dan 16 catatan migration. Journal
berikutnya membuktikan job remote jadwal 12 WIB sukses 12:10:25 WIB setelah
dua retry lock. Expiry 7 hari nyata serta pemulihan PG17/aplikasi masih perlu
dibuktikan. [Runbook dan bukti terbaru](deployment/database-backup-offsite.md).

**Checkpoint deployment, 14 Desember 14:31:50 WIB:** refactor deployment v2 sudah
direview, launcher/sudoers dipasang dan pemeriksaan dasar mekanisme staging
selesai. Promosi main dibahas sesudah meninjau cakupan diff; uji seluruh fitur,
audit keamanan dan backup off-VM masih terpisah. Kode dikerjakan agent pelaksana;
pendamping menangani Markdown/review dan, atas permintaan pengguna setelah
agent terkena limit, menyelesaikan commit paket. Target dan batas tiap tahap ada di
[rencana penyederhanaan deployment](deployment-restructure-plan.md).

</details>
