# ETH Cargo

Repository website publik, CMS, API, dan fondasi CRM. Panduan teknis lengkap ada
di [peta dokumentasi](docs/README.md).

## Pekerjaan sekarang — 14 Desember 2026

**Refactor deployment v2 sudah direview lokal; siapkan commit sebelum pemasangan VM.**
Rancangan dan kontrak pekerjaan ada di
[rencana penyederhanaan deployment](docs/deployment-restructure-plan.md).
Kode dikerjakan agent pelaksana melalui prompt terpisah, lalu direview ulang
oleh pendamping. Pengguna kemudian meminta pendamping menyelesaikan commit
lokal karena agent pelaksana terkena limit. Belum ada pemasangan v2 di VM.
Prompt siap salin ada di [handoff agent](docs/deployment-restructure-handoff.md).

Isi paket: kelompok folder yang jelas, satu helper utama rilis stack, satu
template Compose aplikasi untuk kedua environment, gabungan Compose tunnel
HTTP/2 dan CRM sebagai langkah rilis wajib. Kontrak volume/data, isolasi
environment, artifact, migration, health dan rollback tetap dipertahankan.
CI baru, aturan merge GitHub, topologi/nama network, retensi image dan optimasi
build dikerjakan sebagai paket terpisah; daftarnya tetap tercatat di rencana.

Urutan kerja:

1. Implementasi dan review ulang lokal selesai; dua temuan awal sudah diperbaiki.
2. Buat commit lokal lengkap, lalu verifikasi isi commit sebelum push.
3. Pasang launcher/sudoers kompatibel pada sesi VM terpisah sebelum promosi
   workflow melalui PR `dev` → `staging` → `main` oleh pengguna.
4. Periksa hasil rilis bertahap, lalu belajar satu topik per giliran dari
   struktur yang sudah diterima. Tes fixture belum membuktikan runtime VM.

| Bagian | Rancangan | Kode | VM / bukti |
| --- | --- | --- | --- |
| Struktur deployment baru | Diterima pada lingkup review lokal | Implementasi dan tes fixture selesai; lihat [review ulang](docs/audit/deployment-v2-rereview-2026-12-14.md) | Belum dipasang |
| Backup lokal dan antrean existing | Diterima | Commit ca986495… | Terpasang; manual lolos checksum; timer enabled 10:19:30 WIB, pemicu otomatis pertama 11:00 WIB belum dibuktikan |
| Backup off-VM | Menunggu pengelola bucket | Belum | Privasi/restore production belum dibuktikan |

Kondisi yang belum diperiksa tetap terbuka. Kualitas deployment, keamanan dan
kesiapan pemulihan keseluruhan belum disimpulkan. Bukti bertanggal dan catatan
pemahaman tersimpan di [README audit](docs/audit/README.md); panduan mekanisme
existing di [peta deployment](docs/deployment-map.md). Checklist dan keberhasilan
tes lokal tidak sama dengan bukti pemasangan atau runtime terbaru.

Konteks dari pengguna, 11 Desember 2026:

- Pengguna memiliki akses VM dan dapat menjalankan perintah pemeriksaan.
- Provider kurs RMB sengaja hanya digunakan di production karena kuota API.
  Kurs staging kedaluwarsa tidak menjadi pekerjaan perbaikan sekarang.
- Satu fitur ada di staging, belum production, menunggu pembahasan Senin.
  Nama fitur dan SHA akan dicatat saat diperiksa bersama.
- Akses staging akan diperiksa pada tahap keamanan.

## Peta sederhana

Bayangkan sebuah kantor: web adalah loket pengunjung, CMS meja editor, API
petugas yang memeriksa dan memproses permintaan, database lemari arsip, dan
object storage gudang gambar. CRM disiapkan sebagai ruang kerja operasional;
saat ini masih fondasi placeholder.

```text
Pengunjung → Cloudflare/Tunnel → web atau CMS → API → PostgreSQL
                                             └──→ storage / provider
                              → CRM (placeholder)
```

Ini peta dari source/dokumentasi; identitas image dan konfigurasi aktif perlu
dicocokkan dengan VM.

| Bagian | Lokasi | Teknologi / fungsi |
| --- | --- | --- |
| Web | `apps/web` | Nuxt; halaman publik, artikel, kalkulator |
| CMS | `apps/cms` | Nuxt; pengelolaan konten melalui API |
| API | `apps/api` | NestJS + Prisma; aturan bisnis, PostgreSQL, provider |
| CRM | `apps/crm` | Nuxt; fondasi dashboard |
| UI bersama | `packages/ui` | Komponen dan fondasi visual bersama |

## Development dan rilis

Workspace memakai pnpm `12.14.0` dan Turborepo. Ikuti
[panduan development](docs/development.md) untuk konfigurasi database,
environment, instalasi, dan menjalankan aplikasi.

```text
dev → PR dan review pengguna → staging → PR dan review pengguna → main
```

Push ke `dev` tidak merilis VM. Push ke branch rilis memicu workflow deployment.
CMS/API production dirancang memakai artifact staging, sedangkan web production
dibangun dari source main. Source yang sama belum membuktikan image runtime
sama. Detail ada di [alur rilis](docs/deployment/release-flow.md).

## Bacaan berikutnya

- [Rencana penyederhanaan deployment dan daftar revisi](docs/deployment-restructure-plan.md)
- [Inventaris repository, CI/CD dan VM — 13 Desember 2026](docs/audit/inventory-2026-12-13.md)
- [Peta deployment dari PR ke container](docs/deployment-map.md)
- [Audit bertahap dan catatan belajar](docs/audit/README.md)
- [Indeks dokumentasi dan fitur](docs/README.md)
- [Deployment dan catatan operasional](deploy/README.md)
- [Aturan repository](AGENTS.md)

Dokumen menyimpan bukti bertanggal. Checklist lama dan workflow hijau belum
menjamin keadaan VM sekarang; kesimpulan audit perlu sumber dan waktu.
