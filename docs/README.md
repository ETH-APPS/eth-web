# Peta dokumentasi ETH Cargo

**Diperbarui 6 Desember 2026.** Mulai dari dokumen ini untuk mencari konteks.
Status deployment paling baru diringkas di [deploy/README.md](../deploy/README.md).
Dokumen fase dan audit menyimpan keputusan/riwayat; snapshot lama tidak otomatis
menggambarkan kondisi VM sekarang.

Pengembangan rutin dilakukan langsung di `dev`. Promosi ke `staging` dan `main`
melalui PR `dev` → `staging` → `main`, dengan review, approval, dan merge oleh
pengguna di GitHub. Tidak ada push langsung oleh agent ke kedua branch rilis.

## Mulai dari mana?

| Kebutuhan | Baca |
| --- | --- |
| Menjalankan semua aplikasi lokal / memperbaiki dependency | [Panduan development lokal](development.md) |
| Kondisi layanan, alur branch, dan deployment | [Ringkasan deployment](../deploy/README.md), lalu [web staging dan alur branch](web-staging-plan.md) |
| Mengubah backend/API | [AGENTS.md](../AGENTS.md), [backend guidelines](backend-guidelines.md), [API README](../apps/api/README.md) |
| Mengubah web publik/UI | [AGENTS.md](../AGENTS.md), [arsitektur frontend](frontend-architecture.md), [responsive guidelines](responsive-guidelines.md) |
| Mengubah CMS | [CMS README](../apps/cms/README.md), [fase CMS](cms/00-phases.md) |
| Mengembangkan fondasi CRM / CI/CD | [CRM README](../apps/crm/README.md), [deployment CRM](../deploy/crm.md) |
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
| [apps/web/README.md](../apps/web/README.md) | README aplikasi web; saat ini masih template Nuxt, perlu diperbarui. |
| [apps/web/app/content/README.md](../apps/web/app/content/README.md) | Sumber artikel lokal yang masih dipakai website. |

## Artikel dan CMS

| File | Fungsi |
| --- | --- |
| [article-cms/00-phases.md](article-cms/00-phases.md) | Urutan fase artikel berbasis database dan checklist. |
| [article-cms/01-api-plan.md](article-cms/01-api-plan.md) | Kontrak API artikel, media, kategori, tag, banner, dan public read. |
| [article-cms/02-frontend-plan.md](article-cms/02-frontend-plan.md) | Rencana mengalihkan pembaca web dari katalog lokal ke API. |
| [article-cms/03-faq-api-plan.md](article-cms/03-faq-api-plan.md) | Rencana, verifikasi API lokal, dan handoff FAQ per artikel. CMS/web dan deployment menyusul. |
| [article-cms/04-faq-cms-plan.md](article-cms/04-faq-cms-plan.md) | Form/editor FAQ CMS, hasil verifikasi lokal, dan handoff ke web. Belum dirilis. |
| [article-cms/05-faq-web-plan.md](article-cms/05-faq-web-plan.md) | Implementasi dan verifikasi lokal render FAQ publik, SSR, aksesibilitas, responsive, dan regresi layanan. Belum dirilis. |
| [article-cms/09-import-guide-cms-plan.md](article-cms/09-import-guide-cms-plan.md) | Implementasi dan verifikasi lokal API → CMS → web untuk panduan impor tanpa perubahan URL atau kewajiban cover. Belum dirilis. |
| [cms/00-phases.md](cms/00-phases.md) | Fase UI, sesi, create, dan rilis dashboard CMS; beberapa catatan branch lama bersifat riwayat. |
| [cms/01-frontend-plan.md](cms/01-frontend-plan.md) | Struktur halaman CMS, integrasi form, HTTP, dan sesi. |
| [cms/02-deployment-plan.md](cms/02-deployment-plan.md) | Checklist serta catatan rinci bootstrap CMS/API/database. Baca status terbaru di bagian atas. |

## Glosarium

**Revisi kebutuhan 8 Desember 2026: keyword boleh disimpan tanpa artikel.**
API/CMS versi artikel wajib sudah diimplementasikan dan direview lokal.
Penyesuaian articleId nullable, simpan/lepas artikel di CMS, serta render teks
tanpa tautan di web masih rencana dan belum diuji. Revisi ini hanya dokumentasi;
tidak mengubah aplikasi/database atau memverifikasi deployment. Riwayat handoff
lama dipertahankan terpisah dari kontrak target baru. Setiap tahap memberi
laporan perubahan dan hasil tes sebelum dilanjutkan.

| File | Fungsi |
| --- | --- |
| [glossary/00-overview.md](glossary/00-overview.md) | Keputusan produk, urutan lintas project, dan format laporan handoff agent. |
| [glossary/01-api-plan.md](glossary/01-api-plan.md) | Rencana migration nullable, kontrak null/object, validasi, kompatibilitas rilis, serta riwayat tes API versi artikel wajib. |
| [glossary/02-cms-plan.md](glossary/02-cms-plan.md) | Rencana simpan keyword tanpa artikel, pasang/lepas tujuan, sesi/BFF, serta riwayat verifikasi CMS sebelumnya. |
| [glossary/03-web-plan.md](glossary/03-web-plan.md) | Render keyword sebagai teks atau link, filter huruf/pencarian, SSR/SEO, responsive, dan sitemap. |

## Kurs estimasi RMB

API dan CMS sudah direview. Web telah diimplementasikan dan diuji lokal,
termasuk [smoke CMS → NestJS/PostgreSQL → web](rmb-rate/03-web-plan.md#10-hasil-verifikasi-lokal).
Review FE, integrasi provider nyata, dan rilis masih terpisah.

| File | Fungsi |
| --- | --- |
| [rmb-exchange-rate-plan.md](rmb-exchange-rate-plan.md) | Keputusan bisnis dan bacaan konteks wajib. |
| [rmb-rate/00-implementation-plan.md](rmb-rate/00-implementation-plan.md) | Titik awal pengerjaan, urutan API → CMS → web, handoff, skenario terpadu, dan rilis. |
| [rmb-rate/01-api-plan.md](rmb-rate/01-api-plan.md) | Model/migration, kontrak JSON, auth, provider, scheduler, budget/retry, dan pengujian API. |
| [rmb-rate/02-cms-plan.md](rmb-rate/02-cms-plan.md) | BFF bersesi, form margin, query/mutation, preview, konflik versi, dan pemeriksaan CMS. |
| [rmb-rate/03-web-plan.md](rmb-rate/03-web-plan.md) | SSR/BFF, context snapshot, kalkulasi decimal, perubahan komponen ketiga halaman, dan pemeriksaan web. |

## Deployment dan operasional

| File | Fungsi |
| --- | --- |
| [deploy/README.md](../deploy/README.md) | **Sumber utama kondisi deployment**, alur approval PR, routing, lokasi VM, dan hasil verifikasi. |
| [deploy/history.md](../deploy/history.md) | Arsip insiden, SHA, dan bukti deployment lama yang dipindahkan dari ringkasan utama. |
| [deploy/direct-tunnel-cutover-plan.md](../deploy/direct-tunnel-cutover-plan.md) | Hasil cutover tanpa Caddy, tujuh route aktif, SHA rilis, noindex aplikasi, verifikasi, dan cleanup VM. |
| [deploy/release-flow.md](../deploy/release-flow.md) | Launcher stabil, sinkronisasi payload/Compose exact SHA, workflow CMS → web, dan bootstrap VM satu kali. |
| [deploy/storage-lifecycle.md](../deploy/storage-lifecycle.md) | Retensi image/source, proteksi promosi dan rollback, dry-run, serta pemeriksaan kapasitas VM. |
| [deploy/database-backup.md](../deploy/database-backup.md) | Paket backup PostgreSQL lokal per jam, retensi, lock, pemasangan tanpa aktivasi dan batas verifikasi; belum aktif di VM. |
| [deploy/crm.md](../deploy/crm.md) | CI, deploy/promosi CRM, serta routing Named Tunnel langsung ke CRM staging/production. |
| [deploy/cms-production.md](../deploy/cms-production.md) | Runbook detail helper, env, promosi artifact, backup, dan penerimaan CMS production; bagian lama ditandai sebagai riwayat. |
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

Launcher sudah dipasang di VM dan operator mengonfirmasi rilis terpadu
`dev` → `staging` → `main` semalam berhasil. Source rilis, bukti bootstrap, dan
snapshot runtime lama dibedakan pada ringkasan deployment; keberhasilan pipeline
tidak otomatis menutup seluruh checklist konten, sesi, atau responsive UI.
Dokumen operasional utama menggunakan uraian kondisi saat ini; dokumen fase CMS,
artikel, dan audit lama tetap menyimpan catatan historis pengembangan.
