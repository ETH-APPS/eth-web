# Plan teknis apps/cms — pengaturan margin RMB

Status: **diimplementasikan, diverifikasi lokal dengan backend fake, dan sudah
direview; siap menjadi dasar tahap web**. Kontrak [01-api-plan](01-api-plan.md#4-kontrak-http-yang-harus-dipakai-semua-project)
tidak diubah. Web dan deployment belum dikerjakan.

**Pembaruan UI 4 Desember 2026:** permintaan toast global CMS menggantikan
keputusan lama tanpa notifikasi sukses di bawah. Save margin sekarang memberi
toast setelah respons PATCH sukses; input dan detail error tetap dipertahankan.
Penempatan di tengah atas dengan latar putih dan border primary mengikuti
[notifikasi CMS](../../apps/cms/README.md#notifikasi-cms).

## 1. Bacaan dan pola existing

Baca [AGENTS](../../AGENTS.md), [CMS README](../../apps/cms/README.md),
[pola frontend CMS](../cms/01-frontend-plan.md),
[fase CMS](../cms/00-phases.md), [responsive](../responsive-guidelines.md),
dan keputusan bisnis pada [rencana utama](../rmb-exchange-rate-plan.md).

Periksa file existing (path relatif `apps/cms/`):

- `app/pages/kurs.vue`: halaman khusus kurs; `/settings` tetap pengaturan umum.
- `app/constants/navigation.ts`: menu **Kurs** di bagian Utama, terpisah dari Pengaturan.
- `server/utils/auth.ts`: gunakan `cmsAccessToken(event)`; jangan menyalin
  refresh-token/session logic ke fitur baru.
- `server/utils/api.ts`: `backendApi`, `assertSameOrigin`, `upstreamError`.
- `server/api/cms/banners.get.ts`: contoh authenticated GET eksplisit.
- `server/api/cms/article-drafts/[id].put.ts`: contoh mutation origin/session.
- `app/composables/useArticleTaxonomy.ts`, `app/services/api/articles.ts`:
  pola Axios, Vue Query, dan envelope.
- `shared/types/api.ts`: ApiEnvelope dan pembungkus detail error existing.
- `test/auth-session.test.mjs`: pola fake backend dan pemeriksaan BFF/session.

## 2. Peta file target

| File relatif apps/cms | Tanggung jawab |
| --- | --- |
| `shared/types/rmb-rate.ts` | Tipe CmsRmbRateSettings dan UpdateRmbRatePayload mengikuti API |
| `server/api/cms/rmb-rate.get.ts` | GET bersesi → backend `/cms/rmb-rate` |
| `server/api/cms/rmb-rate.patch.ts` | Origin + sesi + JSON → PATCH endpoint tetap |
| `app/services/api/rmbRate.ts` | `getRmbRateSettings`, `updateRmbRateSettings`, unwrap response satu kali |
| `app/composables/useRmbRateSettings.ts` | Query/mutation, status, error, konflik versi |
| `app/pages/kurs.vue` | Header Kurs dan panel Pengaturan Kurs RMB |
| `app/components/CmsRmbRateSettingsForm.vue` | Form margin, preview, pesan, tombol simpan |
| `test/rmb-rate-settings.test.mjs` | BFF/auth/proxy dengan backend fake |
| `test/rmb-rate-fixture.mjs` | Fake API loopback dan launcher build CMS untuk kedua suite |
| `test/rmb-rate-browser.mjs` | Smoke Chrome, alur antar-tab, matriks viewport dan screenshot |
| `package.json`, `README.md` | Tambah script test `test:rmb-rate`, lokasi fitur dan perilakunya |

Tidak membuat generic proxy PATCH untuk seluruh resource CMS. Static route
`rmb-rate.get.ts` harus menang atas dynamic `[resource].get.ts`; uji agar tidak
mendapat 404 allowlist. Jangan memperluas izin resource lain.

## 3. BFF dan session

GET dan PATCH memakai `setHeader(event, 'cache-control', 'no-store')`.
Token hanya didapat server dari `cmsAccessToken`, diteruskan sebagai Bearer ke
URL backend tetap `/cms/rmb-rate`. Browser hanya mengakses `/api/cms/rmb-rate`.
Tidak meneruskan URL provider/header provider dari query atau body browser.

PATCH berurutan:

1. `assertSameOrigin(event)`; tolak origin asing sebelum memproses mutation.
2. Pastikan JSON; batasi body kecil (misalnya 1 KiB menggunakan pembacaan raw
   terbatas seperti pola existing). Tolak 415/413 sebelum mengirim backend.
   Tidak perlu memakai helper article JSON 4 MiB untuk payload dua field ini.
3. `cmsAccessToken(event)`; gunakan refresh/access checking existing.
4. Baca JSON object dengan kontrak `marginRupiah`, `expectedVersion` dan
   teruskan body ke endpoint tetap. Jangan menyaring field unknown diam-diam:
   payload dengan extra field harus ditolak ValidationPipe backend, atau BFF
   dapat menolaknya dengan field error yang setara sebelum forwarding.
5. `backendApi(event).patch('/cms/rmb-rate', input, { headers: Bearer })`.
   Kembalikan `response.data` dan status backend, tanpa wrapping kedua kali.
6. `upstreamError(error)` untuk menjaga status dan detail error.

Jangan mengulangi PATCH otomatis, termasuk setelah network error yang hasil
penyimpanannya tidak diketahui. Operator dapat memuat ulang kondisi tersimpan
sebelum mencoba kembali; jangan memberi notifikasi sukses tanpa response server.

## 4. Query, mutation, dan state form

Query key tetap `['rmb-rate', 'settings']`. Gunakan Vue Query dan `$api` existing,
`retry: false`; tidak perlu Pinia/global state tambahan.

State lokal form:

```ts
marginInput: string
loadedMarginVersion: number | null
isDirty: boolean
fieldError: string
submitMessage: string
```

- Setelah query pertama sukses, isi input dari `marginRupiah` dan version.
- Jangan mereset input dirty hanya karena background query selesai.
- Input margin integer rupiah min 0, step 1; nol valid. Client menolak kosong,
  negatif, desimal, NaN, dan di luar batas Int backend. Jangan memakai `'' → 0`.
- Preview = source.sellRate + margin input yang valid, **bukan** effectiveRate
  existing ditambah margin sekali lagi. Gunakan scaled integer/BigInt untuk
  preview presisi, atau parsing decimal yang tidak menambah dependency baru.
- Payload simpan `{ marginRupiah: Number(validInput), expectedVersion: loadedMarginVersion }`.
  Number aman di sini karena batas Int sudah diperiksa.
- Disable tombol saat pending, invalid, belum loaded, atau tidak ada perubahan.
- Saat sukses: set query data dari response PATCH, sinkronkan input/version,
  hapus dirty tanpa notifikasi sukses; invalidasi query settings untuk konfirmasi.
- 400: tampilkan field error margin; 409 `RMB_MARGIN_VERSION_CONFLICT`:
  tampilkan pesan perubahan staf lain, pertahankan input, minta muat ulang
  versi sebelum simpan lagi. Jangan retry dengan version baru tanpa ditinjau.
- 401/403: gunakan alur sesi/izin existing. Semua user CMS_ACCESS boleh edit;
  tidak memeriksa admin role, author profile, atau user pembuat pengaturan.

## 5. UI minimum dan label

Gunakan shell dashboard existing. Satu panel cukup; tidak membuat halaman
pengaturan umum lain. Render:

| Bagian | Sumber data/perilaku |
| --- | --- |
| Sumber acuan | BCA · CNH · TT Counter · Jual |
| Kurs bank | source.sellRate, dua desimal; `—` jika belum tersedia |
| Margin per ¥1 (Rp) | Input staf; helper menjelaskan tambahan per yuan |
| Kurs estimasi | Preview kurs bank + input margin; label Preview sebelum simpan |
| Waktu sumber | sourceFetchedAt ditampilkan WIB; bukan marginUpdatedAt |
| Margin terakhir diubah | marginUpdatedAt; jangan memberi label pembaruan bank |
| Status | AVAILABLE / UNAVAILABLE / EXPIRED dengan copy Indonesia |
| Jadwal | Senin–Jumat 09.00, 11.00, 14.00 WIB, read-only |

Jika source null, input margin tetap bisa disimpan, preview menampilkan `—`.
Jika expired, tampilkan kurs sumber terakhir dengan penanda kedaluwarsa dan
jelaskan kalkulator publik tidak tersedia. Preview bukan harga transaksi final.
Tidak ada tombol fetch provider, edit kurs bank, edit biaya admin, atau edit
jadwal. Simpan margin tidak menambah hit API.co.id.

Pertahankan label/focus/keyboard dan target 44×44. `min-w-0`, wrapping label,
angka besar, pesan error panjang dan layout stacked mobile perlu diperiksa.
Tidak ada referensi Figma baru yang diberikan; gunakan komponen/token existing
dan catat keterbatasan verifikasi desain tersebut.

## 6. Pengujian dan checks

Extend pola fake backend pada auth-session test tanpa menjalankan provider nyata.
Tambahkan test BFF minimal:

- Tanpa sesi 401; izin dicabut 403; origin asing PATCH 403.
- GET/PATCH diteruskan ke path tetap dengan token server, payload/status/envelope
  benar, tidak ada token/key dalam response atau endpoint session.
- Static GET `/api/cms/rmb-rate` tidak ditangani generic allowlist artikel.
- Extra field, non-JSON, body terlalu besar, backend 400/409/503, network 502.
- PATCH satu kali walaupun upstream gagal; tidak ada retry mutation tersembunyi.

Browser smoke memakai backend fake/API fixture:

1. Muat settings dengan 90; ubah 100; preview naik 10 rupiah per yuan.
2. Save → sukses server → reload tetap 100; public API ikut berubah tanpa
   menambah request provider. Biaya admin tetap 50.
3. Nilai nol valid; negatif/desimal/kosong ditolak; input dipertahankan saat error.
4. Dua browser/version lama → konflik 409, tidak overwrite diam-diam.
5. Source null/expired tetap bisa save; state loading/error/reload dapat dipakai.

Tambahkan script yang direncanakan `test:rmb-rate` untuk file test baru, lalu:

```sh
pnpm --filter cms test:auth
pnpm --filter cms test:rmb-rate
pnpm --filter cms typecheck
pnpm --filter cms build
git diff --check
```

Uji viewport 320/390/768/1023/1024/1280/1440 dan laptop pendek, horizontal
overflow, keyboard dan focus. Capture 390/1440 sebagai bukti. Jika shared UI
diubah, verifikasi consumer web sesuai guidelines; prefer komponen existing.

## 7. Handoff

- [x] Catat file implementasi, command dan hasil aktual.
- [x] Buktikan save/reload/preview/conflict serta public read setelah margin berubah (backend fake).
- [x] Buktikan tidak ada request provider dari CMS atau browser dalam fixture.
- [x] Catat viewport/overflow dan batas verifikasi desain/provider.
- [x] Review CMS sebelum melanjutkan ke web; belum dirilis.

Review ulang mengonfirmasi 17/17 tes auth, 6/6 tes RMB, type-check, build dan
smoke Chrome/matriks viewport lulus. Tidak ditemukan blocker untuk tahap web.
Browser masih memakai fake; smoke terpadu Nest/PostgreSQL dijabarkan pada
[tahap E plan web](03-web-plan.md#tahap-e--smoke-integrasi-api-cms-dan-web-lokal).

### Bukti lokal

- `pnpm --filter cms test:auth`: 17 lulus; `pnpm --filter cms test:rmb-rate`:
  6 lulus. Type-check, production build, dan `git diff --check` lulus.
- Browser Chrome headless: login staf tanpa profil penulis → Pengaturan → margin
  90 → input 100, preview `Rp2.931,15` → `Rp2.941,15` → PATCH dengan versi 1 →
  sukses hanya setelah server merespons → reload tetap 100. Public GET fixture
  berubah dari `2931.15` ke `2941.15`, admin `50.00`, usia sumber tidak berubah.
  Browser hanya memanggil origin CMS; fake API hanya menerima route lokal yang
  diharapkan. Tidak ada request live ke API.co.id.
- Nol, kosong/negatif/desimal/NaN/di luar Int, respons 400/503, pending, gagal
  initial GET lalu reload, sesi habis lalu kembali ke login, serta sumber null
  dan expired lulus. Dua tab membuktikan background refetch dapat memperbarui
  margin tersimpan tanpa menimpa input; PATCH versi lama mendapat 409. Muat ulang
  memperbarui versi sambil mempertahankan input; simpan ulang harus eksplisit.
- Chrome: 320×800, 390×844, 768×900, 1023×900, 1024×900, 1280×900,
  1440×900, dan 1280×540. Tidak ada overflow horizontal pada halaman/panel,
  termasuk dengan margin maksimum. Drawer di bawah 1024 px, sidebar mulai
  1024 px; Tab input → Simpan, indikator fokus, serta target kontrol form
  ≥44×44 px lulus. Screenshot `settings-390.png` dan `settings-1440.png`
  di `/tmp/cms-rmb-rate-artifacts/`.
- Tidak ada frame Figma khusus fitur untuk perbandingan pixel, pengujian
  lintas-browser, deployment, atau aktivasi provider. Alur browser dan public
  read di atas memakai fake; persistensi PostgreSQL dan provider spy pada NestJS
  dibuktikan terpisah dalam suite API sebelumnya, bukan di browser smoke ini.
