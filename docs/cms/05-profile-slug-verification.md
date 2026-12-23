# Verifikasi profil, avatar, dan redirect slug — 23 Desember 2026

Verifikasi lokal yang sebelumnya tertahan sudah selesai. Source aplikasi yang
diuji adalah commit `7c784d0d490ab23331aee4d1332fac5d8bc5702b` pada branch `dev`.
Tidak ada perbaikan kode aplikasi yang diperlukan. Perubahan tambahan hanya
memperluas dua skrip tes integrasi/browser dan memperbarui dokumentasi ini.
Pekerjaan deployment yang sudah lokal dipertahankan; tidak ada merge, push,
akses VM, atau perubahan database development/staging/production dalam sesi tes.

## Hasil pemeriksaan

| Pemeriksaan | Hasil |
| --- | --- |
| API lint, build, type-check termasuk tes | Lulus |
| API spec existing | 14 lulus, 0 gagal |
| Seluruh HTTP/integrasi API | 279 lulus pada 13 file, 0 gagal/skip; termasuk 57 kasus profil/slug |
| CMS typecheck dan build | Lulus |
| Seluruh HTTP CMS | 37 lulus, 0 gagal; 1 kasus browser tarif existing dilewati karena `CHROME_BIN` kosong |
| CMS Chrome profil/slug/avatar header | Lulus; semua kasus serta matriks viewport berjalan |
| Web typecheck dan build | Lulus |
| Web artikel/redirect SSR | 2 lulus, 0 gagal/skip |
| Web Chrome navigasi artikel dan alias penulis SPA | 1 lulus, 0 gagal/skip |
| CMS → NestJS/PostgreSQL → web SSR | Lulus, memakai storage fake |
| `git diff --check` | Lulus |

Node 24.18.1 dan pnpm 12.14.0 mengikuti workspace. PostgreSQL 17 baru memakai
tmpfs serta port acak loopback, dengan database `eth_profile_slug_final_test`
dan credential sintetis. Seluruh 20 migration berhasil diterapkan dari nol.
Dotenv aplikasi tidak dimuat untuk operasi database; scheduler/provider nyata
tidak diaktifkan. Tes memakai API/storage simulasi pada batas eksternal.
Container fixture run ini dan fixture lama yang tertinggal sudah dihapus
setelah identitas/labelnya diperiksa. Database proyek tidak disentuh.

Run pertama penambahan tes SPA mendapati fixture memakai filter `topic=logistik`
tetapi artikel sintetis belum mempunyai tag tersebut. Tag fixture dilengkapi,
lalu tes browser lulus. Tidak mengubah filter atau routing aplikasi untuk
menyesuaikan tes. Dua kegagalan email fixture pada sesi sebelumnya juga tidak
muncul lagi; seluruh 57 kasus profil/slug lulus sekarang.

## Perilaku yang dibuktikan

- PATCH profil menyimpan slug, data akun, dan avatar secara atomik; konflik
  current/previous slug menolak penyimpanan dan membersihkan file baru.
- Dua akun mengklaim slug yang sama bersamaan: tepat satu 200 dan satu 409.
  Slug lama tetap dicadangkan dan tidak dapat dipakai ulang, termasuk oleh pemilik.
- Setelah dua kali rename lewat BFF CMS dan API/database nyata, alias pertama
  serta alias perantara langsung menuju slug terbaru: satu 301, lalu profil 200.
  Canonical menunjuk URL terbaru. Tidak perlu rebuild web setelah rename.
- Redirect `/search` mempertahankan `q` dan `topic`; profil tidak ditemukan
  tetap 404 dan kegagalan resolver menghasilkan 502.
- Navigasi alias melalui router di browser tetap di SPA, dengan query dan hash
  dipertahankan. Pencarian pada URL kanonis menampilkan artikel yang sesuai.
- Record `Article`, termasuk revision dan tanggal, tetap identik sesudah rename.
- CMS mempertahankan isian saat validasi/konflik/gangguan jaringan, serta
  menampilkan foto header, fallback inisial, dan pembaruan foto sesudah save/delete.

Chrome CMS memeriksa lebar 320, 390, 768, 1023, 1024, 1280, 1440 px dan layar
1280×540: tidak ada overflow, target kontrol minimal 44 px, keyboard dan navigasi
responsive lulus. Web memeriksa matriks 320–1440 px beserta layar pendek untuk
regresi artikel/author. Tidak ada perubahan visual aplikasi pada pekerjaan tes ini.

## Cara mengulang

Setelah build API, CMS, dan web, serta migration pada database fixture baru:

```sh
pnpm --filter api lint
pnpm --filter api build
pnpm --filter api exec tsc --noEmit -p tsconfig.json
pnpm --filter api test
pnpm --filter api test:e2e
pnpm --filter cms typecheck
pnpm --filter cms build
CHROME_BIN= pnpm --filter cms test:http
CHROME_BIN=/path/to/chrome node apps/cms/test/profile-browser.mjs
pnpm --filter web typecheck
pnpm --filter web build
pnpm --filter web test:articles:ssr
CHROME_BIN=/path/to/chrome pnpm --filter web test:articles:browser
```

Command API database memerlukan `DATABASE_URL` fixture `*_test`,
`DOTENV_CONFIG_PATH=/dev/null`, `API_TEST_ENV_FILE=/dev/null`, serta
`JWT_ACCESS_SECRET` sintetis. Jangan memakai dotenv/kredensial aplikasi.
Smoke terpadu memakai database fixture baru dengan nol akun; sesudah seluruh
API suite membersihkan data, fixture yang sama dapat dipakai jika guard lolos:

```sh
DOTENV_CONFIG_PATH=/dev/null DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:PORT/FIXTURE_test JWT_ACCESS_SECRET=SYNTHETIC_TEST_SECRET_AT_LEAST_32_CHARS node apps/cms/test/profile-integration.mjs --with-web
```

Log lokal: `/tmp/eth-slug-final-{api,api-specs,web-ssr,web-browser,cms-http,cms-browser,integrated}.log`.
Screenshot CMS 390/1440: `/tmp/eth-slug-final-cms-artifacts/`.

## Batas bukti dan tahap staging

Ini kelulusan tes lokal, bukan hasil CI GitHub atau penerimaan staging. Bucket
nyata, lintas-browser, serta kompatibilitas rollback dengan artifact production
yang sedang berjalan belum diuji pada sesi ini. Warning deprecation `pg`
existing muncul pada sebagian suite; tidak ada kegagalan assertion.

Lanjutkan review diff dan CI PR sebelum pengguna merge ke staging. Env staging
yang dikonfirmasi operator adalah `SPACES_AVATAR_PREFIX=avatars/staging` pada
`/etc/eth-cms/staging/api.env`; output tidak membuktikan env efektif container baru.
Sesudah deployment, ikuti [smoke staging](../deployment/cms-production.md#persiapan-env-avatar-sebelum-merge-staging)
untuk memverifikasi prefix runtime, login, upload, hapus foto, dan URL penulis.
