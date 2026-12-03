# ETH Cargo CMS

Dashboard internal berbasis Nuxt. Layout dashboard, UI login, dan form create
artikel sudah tersedia. Login, session HttpOnly, refresh token, logout, dan
penjagaan route sudah terhubung ke API. Data kategori/tag/banner, upload media,
editor Tiptap, dan penerbitan artikel dikerjakan pada fase berikutnya.

## Menjalankan lokal

Dari root repository:

```bash
pnpm dev:cms
```

CMS tersedia di `http://localhost:3002`. Aplikasi lain dapat dijalankan sendiri:

```bash
pnpm dev:web
pnpm dev:api
```

`pnpm dev` menjalankan seluruh package yang memiliki script `dev`.

Salin `.env.example` menjadi `.env`, lalu isi:

- `NUXT_API_BASE_URL`: URL privat API NestJS, lokalnya `http://localhost:3001`.
- `NUXT_CMS_ORIGIN`: origin CMS persis, lokalnya `http://localhost:3002`.
- `NUXT_APP_SECRET`: secret session yang berbeda per environment, minimal 32
  karakter di staging/production. Buat nilai tetap untuk lokal dengan
  `openssl rand -base64 32` dan simpan hasilnya di `apps/cms/.env`. Nuxt dapat
  membuat secret otomatis saat development jika nilainya belum diisi.

Browser hanya memanggil `/api` pada origin CMS. Access dan refresh token disimpan
di bagian secure session server, bukan localStorage atau state Vue. Cookie bernama
`eth-cms-session`, host-only, HttpOnly, SameSite Lax, dan Secure pada HTTPS.

### Sesi saat idle dan deployment

Access token API berlaku 15 menit; refresh token dan cookie CMS berlaku 30 hari.
Tidak ada batas idle 15 menit. Request terproteksi melakukan refresh ketika
access token mendekati kedaluwarsa, termasuk saat menyimpan setelah lama mengedit.
Refresh token dirotasi sekali pakai dan hash-nya tersimpan di PostgreSQL.

Error refresh sementara (timeout, koneksi putus, atau 5xx) diteruskan ke form
tanpa menghapus cookie. Pengguna dapat mencoba menyimpan kembali setelah API pulih.
Respons refresh 401/403 atau hilangnya `CMS_ACCESS` tetap menghapus sesi.
Server CMS membagikan hasil rotasi selama 15 detik kepada request/tab yang masih
membawa cookie lama; masa token dihitung dari hasil refresh pertama.

Deployment mengganti API lebih dulu, lalu CMS; request selama pergantian API
bisa gagal sementara. Recreate container tidak dengan sendirinya menghapus
sesi: `NUXT_APP_SECRET` harus tetap sama dan database/volume PostgreSQL dipertahankan.
Mengganti secret CMS akan membuat cookie existing tidak dapat dibaca.
Cache hasil refresh berada di satu proses CMS, sehingga tidak mengoordinasikan
replica atau bertahan setelah restart. Jika API sudah merotasi token tetapi
respons/cookie baru hilang, login ulang masih mungkin diperlukan; pemulihan kasus
tersebut memerlukan koordinasi sesi yang persisten.

Uji regresi menjalankan build CMS melalui HTTP dengan API simulasi terisolasi,
tanpa mengakses database atau Spaces. Termasuk token akses kedaluwarsa, simpan
draft, request bersamaan/terlambat, gangguan API, izin, logout, serta restart CMS:

```bash
pnpm --filter cms build
pnpm --filter cms test:auth
pnpm --filter cms typecheck
```

### Diagnosis `502 API unavailable`

Jika login atau daftar artikel mengembalikan 502, cek port API dan log `api:dev`.
Warning `NUXT_APP_SECRET` berkaitan dengan sesi CMS. API yang gagal startup
menyebabkan koneksi CMS ke port 3001 ditolak.

```bash
curl --fail --silent --show-error http://localhost:3001/health
curl --fail --silent --show-error http://localhost:3002/api/health
```

Pemeriksaan pertama mencakup koneksi PostgreSQL. Pemeriksaan kedua mengecek
respons server CMS. Keduanya juga dipakai dalam
[deployment CMS](../../docs/cms/02-deployment-plan.md#health-check-cms-dan-api).

## Lokasi kerja UI

- `app/layouts/auth.vue`: shell login.
- `app/layouts/dashboard.vue`: shell dashboard dan sidebar.
- `app/pages/login.vue`: UI login.
- `app/pages/articles/create.vue`: UI create artikel.
- `app/composables/useAuth.ts`: satu pintu aksi login, verifikasi sesi, dan logout.
- `app/services/api`: request Axios per domain; tidak menyimpan state UI atau cache.
- `app/composables`: hooks Vue Query, session, dan state yang dipakai halaman.
- `app/plugins/api.ts`: instance Axios browser dengan base URL `/api`.
- `app/plugins/vue-query.ts`: konfigurasi TanStack Vue Query.
- `app/middleware/auth.global.ts`: guard seluruh route dashboard.
- `server/api/auth`: endpoint server Nuxt untuk login, user aktif, dan logout.
- `server/utils/auth.ts`: secure session serta rotasi refresh token.
- `app/pages/**`: halaman placeholder lain sesuai route.
- `app/components/CmsNavigation.vue`: navigasi dari satu data source.
- `app/constants/navigation.ts`: label dan route navigasi.
- `app/assets/css/main.css`: style khusus CMS dan import fondasi `@eth/ui`.
- `../../packages/ui`: token warna dan font bersama web/CMS.

## Status UI create artikel

`/articles/create` menyediakan input judul, slug otomatis yang dapat dikoreksi,
ringkasan, pratinjau sampul lokal, teks alternatif, isi artikel, poin utama,
pengelompokan dari API, dan pratinjau artikel. Kategori/tag baru langsung disimpan
melalui API; banner existing dapat dipilih atau banner baru dibuat bersama
gambarnya. Isi artikel memakai Tiptap terbatas pada paragraf, H2, H3, bold,
italic, line break, dan gambar dengan alt text.
Form bisa menyimpan draft. Tombol terbitkan
memvalidasi form, mengunggah cover/body, mengganti gambar lokal dengan media ID,
menerbitkan artikel, lalu memverifikasi hasil melalui public read API. Upload yang
sudah berhasil disimpan selama halaman tetap terbuka agar retry tidak mengulang
file yang sama.

Untuk artikel baru (termasuk draft baru), pilih **Jadwalkan** pada **Waktu terbit**,
isi tanggal dan jam dalam **WIB**, lalu klik **Jadwalkan artikel**. Upload dan
validasi dilakukan saat itu juga. Daftar CMS menampilkan label **Terjadwal**
dan jam tayang. Sebelum tayang, jadwal dapat dibatalkan dengan menghapus artikel
terjadwal; pengubahan jam dan penjadwalan revisi artikel live tidak termasuk versi ini.
Editor tidak perlu tetap membuka CMS agar artikel tayang.
Halaman dashboard dan manajemen lain masih placeholder. Sidebar dan header
berasal dari `app/layouts/dashboard.vue` untuk seluruh halaman dashboard.

Menu **Media** (`/media`) menampilkan cover, gambar isi artikel, dan ilustrasi
banner yang tercatat di `MediaAsset`. Galeri menyediakan pratinjau, filter jenis,
dan pagination. Upload JPEG, PNG, atau WebP (maksimal 5 MB) untuk cover dan isi
artikel bisa dilakukan dari Media; ilustrasi tetap diunggah dari menu Banner.
Klik kartu untuk membuka pratinjau besar dan melihat ID aset.
**Hapus permanen** menghapus aset dari database dan objek aktif di Spaces setelah
konfirmasi. Aset yang masih dipakai oleh artikel (termasuk yang terjadwal), draft,
atau banner tidak bisa dihapus. Aset yang sebelumnya diarsipkan masih bisa dibuka
melalui **Lihat arsip**, lalu dihapus atau dipulihkan. File Spaces tanpa catatan
database tidak muncul di galeri. Pemilihan aset dari editor dan koleksi belum tersedia.

Tidak ada pembersihan otomatis. Jika publikasi dibatalkan setelah upload, aset
bisa dihapus satu per satu dari Media. Penghapusan tidak membersihkan cache CDN
atau versi historis bucket. Periksa pemakaian URL di luar CMS sebelum menghapus.

Provision user dilakukan di API/database, bukan dari CMS. User harus memiliki
permission `CMS_ACCESS`. Nilai secret tidak boleh masuk repository atau log.
