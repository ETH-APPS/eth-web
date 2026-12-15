# Menjalankan project lokal

Panduan singkat untuk web, CMS, CRM, dan API. Jalankan command berikut dari
**root repository `eth-web`**, yaitu folder yang berisi `pnpm-workspace.yaml`
dan `turbo.json`.

## Menjalankan semua aplikasi

Project memakai pnpm `12.14.0`, sesuai `packageManager` di `package.json`.
Siapkan konfigurasi API dan database lokal mengikuti
[README API](../apps/api/README.md#database-lokal). CRM placeholder dapat
dijalankan sendiri tanpa API atau database.

Saat pertama setup atau setelah dependency berubah:

```bash
pnpm install --frozen-lockfile
```

Setelah instalasi selesai:

```bash
pnpm dev
```

Alurnya:

```text
pnpm dev dari root eth-web
  → Turbo menjalankan API, web, CMS, dan CRM bersama-sama
  → log diberi prefix api:dev, web:dev, cms:dev, crm:dev
  → perubahan code dipantau oleh aplikasi masing-masing
```

| Aplikasi | Alamat lokal default | Menjalankan sendiri dari root |
| --- | --- | --- |
| Web publik | `http://localhost:3000` | `pnpm dev:web` |
| API / Swagger | `http://localhost:3001/docs` | `pnpm dev:api` |
| CMS | `http://localhost:3002` | `pnpm dev:cms` |
| CRM placeholder | `http://localhost:3003` | `pnpm dev:crm` |

Port API mengikuti konfigurasi `PORT`; lihat alamat aktual pada log startup.
`@eth/ui` adalah package bersama, bukan aplikasi dengan server terpisah.

Jika terminal berada di `apps/api`, `pnpm dev` hanya menjalankan Nest API.
Karena Turbo tidak dijalankan, log tidak memiliki prefix `api:dev`. Kembali ke
root untuk menjalankan semua aplikasi; dari `apps/api` gunakan `cd ../..`.

## Membaca log

- `Scope ...`, `Progress ...`, dan `postinstall ... nuxt prepare` adalah output
  pemasangan/sinkronisasi dependency workspace.
- `Found 0 errors` berarti kompilasi API lulus. Tunggu `API ready` untuk
  memastikan server API sudah mulai menerima request.
- `Mapped {...} route` adalah informasi endpoint yang didaftarkan saat startup.
- JSON beberapa baris adalah format development existing (`pretty-json`).
  Format ini tidak berubah karena penambahan CRM.

Jika ingin JSON satu baris agar terminal lebih ringkas:

```bash
LOG_FORMAT=json pnpm dev
```

Detail konfigurasi dan redaksi data sensitif ada di [panduan logging](logging.md).

## Jika dependency lokal hilang

Contoh gejala: `Cannot find module ... nest.js`, `Cannot find package
'path-to-regexp'`, atau library TypeScript `lib.es2023.full.d.ts` tidak ditemukan.
Error ini perlu diperiksa sebagai masalah instalasi dependency; tidak otomatis
berarti source API atau TypeScript harus diubah.

1. Hentikan proses dev/watch dengan `Ctrl+C` pada terminal yang menjalankannya.
   Jika aplikasi dijalankan di beberapa terminal, hentikan masing-masing dahulu.
2. Dari root repository, pulihkan seluruh workspace sesuai lockfile:

   ```bash
   pnpm install --frozen-lockfile
   ```

3. Tunggu instalasi dan seluruh postinstall selesai, kemudian jalankan `pnpm dev`
   lagi dari root. Hindari menjalankan beberapa proses install bersamaan atau
   install saat dev/watch masih berjalan, karena file dependency dapat sementara
   hilang ketika sedang diganti.
4. Jika masih gagal, periksa output instalasi dan error terbaru sebelum mengubah
   dependency. Jangan menghapus lockfile atau menambah paket transitif hanya
   untuk menutupi instalasi yang belum lengkap.

## Catatan verifikasi — 2 Desember 2026

Dependency workspace dipulihkan dengan `pnpm install --frozen-lockfile` tanpa
mengubah source API, script `dev`, atau versi dependency di lockfile. Pengujian
`pnpm dev` dari root menghasilkan kompilasi API tanpa error dan `API ready`;
web `/`, CMS `/login`, CRM `/`, dan Swagger API `/docs` merespons HTTP 200.
Pengguna kemudian mengonfirmasi dev lokal berhasil berjalan kembali.

CI/CD CRM, hostname, retensi storage, dan urutan aktivasi VM dibahas terpisah di
[deployment CRM](deployment/crm.md). Keberhasilan lokal ini belum membuktikan CRM
sudah aktif di VM atau domain publik.
