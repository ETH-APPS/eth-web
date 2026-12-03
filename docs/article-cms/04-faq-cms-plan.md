# Rencana CMS FAQ per artikel

**Disusun 3 Desember 2026. Status: CMS diimplementasikan dan diuji lokal di `dev`; belum dirilis.**
API FAQ sudah tersedia pada source lokal `dev`. Pemeriksaan kode terhadap
[rencana API](03-faq-api-plan.md) sesuai untuk melanjutkan perencanaan CMS:
nullable FAQ, omission-preserve, sanitasi link, error nested, serta lifecycle
draft/revisi/jadwal sudah terhubung. Pelaksana API melaporkan 112 tes dari 7 suite
lulus secara berurutan; penulisan dokumen ini tidak menjalankan ulang suite
atau membuktikan fitur sudah dirilis.

Sesudah CMS, lanjutkan
[rencana web](05-faq-web-plan.md); penerimaan masing-masing tahap tetap terpisah.

## Bacaan dan aturan wajib agent pelaksana

Sebelum mengedit, baca seluruh daftar dokumen pada bagian **Instruksi wajib
untuk agent pelaksana** di [rencana API](03-faq-api-plan.md), sampai selesai,
beserta dokumen ini. Daftar itu mencakup AGENTS.md, indeks docs, development,
backend/logging guidelines, README aplikasi, rencana artikel/CMS, arsitektur
frontend, responsive guidelines, deployment, dan konteks SEO.

Kontrak aktif bersumber dari [README API — FAQ](../../apps/api/README.md#faq-per-artikel),
DTO implementasi, dan `/docs-json`. Baca [README CMS](../../apps/cms/README.md),
[frontend CMS](../cms/01-frontend-plan.md), serta
[responsive guidelines](../responsive-guidelines.md). Checklist/snapshot
historis tidak otomatis menggambarkan kondisi aplikasi terbaru.

- Periksa AGENTS.md turunan, branch, `git status`, `git diff`, dan
  `git diff --cached`. Kerjakan rutin di `dev`; pertahankan perubahan API dan
  pekerjaan lain yang belum di-commit. Jangan stage/commit pekerjaan agent lain.
- Cakupan implementasi adalah CMS, tes terkait, dan dokumentasinya. Perubahan
  kontrak backend harus dibahas bila ditemukan gap konkret; jika menyentuh API,
  ikuti backend guidelines serta verifikasi yang diwajibkannya.
- Gunakan dependency existing. Tidak membuat endpoint FAQ, mengubah auth,
  menambah autosave, atau merombak editor body/layout dashboard.
- Tidak menjalankan migration/deployment staging/production. Promosi melalui
  PR `dev` → `staging` → `main`, dengan review/approval/merge oleh pengguna.

## Baseline CMS dan lokasi integrasi

| Lokasi | Tanggung jawab / kondisi existing |
| --- | --- |
| [CmsArticleForm.vue](../../apps/cms/app/components/CmsArticleForm.vue) | Satu form create/edit/draft; state, validasi, snapshot draft, preview, dan save/publish. Belum memuat FAQ. |
| [CmsArticleEditor.vue](../../apps/cms/app/components/CmsArticleEditor.vue) | Editor body Tiptap dengan gambar, heading, tabel, alignment, dan link. FAQ membutuhkan subset lebih kecil. |
| [useCreateArticle.ts](../../apps/cms/app/composables/useCreateArticle.ts) | Upload, payload create/update, publish draft, error, serta public-read verification. |
| [Service artikel](../../apps/cms/app/services/api/articles.ts) | HTTP Axios, termasuk fungsi revision draft yang sudah ada. |
| [Shared types](../../apps/cms/shared/types/article.ts) | Kontrak client/server CMS; belum mendeklarasikan FAQ. |
| [Tipe input lokal](../../apps/cms/app/types/article.ts) | State publikasi form, berbeda dari record draft API. |
| [Halaman edit](../../apps/cms/app/pages/articles/[slug]/edit.vue) | Membaca detail publik untuk live; draft melalui endpoint CMS dengan query `draft=1`. |
| [BFF CMS](../../apps/cms/server/api/cms) | Meneruskan JSON artikel/draft melalui sesi server. |
| [Tes sesi](../../apps/cms/test/auth-session.test.mjs) | HTTP hasil build CMS dengan API simulasi, tanpa database/Spaces production. |

CMS memakai `ssr: false`, Axios, TanStack Vue Query, dan secure session
`nuxt-auth-utils`. Jangan memindahkan server state ke Pinia atau mengimpor source
backend ke frontend. Kartu daftar tidak menyediakan FAQ; buka detail/draft dulu.

## Kontrak FAQ

```ts
type ArticleFaq = {
  subtitle: string
  description: string
  items: { question: string; answerHtml: string }[]
}

type DraftArticleFaq = {
  subtitle?: string
  description?: string
  items?: { question?: string; answerHtml?: string }[]
}
```

- Respons mutasi/detail: `faq: ArticleFaq | null`. Respons draft:
  `payload.faq?: DraftArticleFaq | null`.
- Create/update artikel dan save draft menerima FAQ. Publish draft hanya
  menerima `version` dan opsional `scheduledAt`; FAQ dibaca dari draft tersimpan.
- Form yang sudah mengetahui state FAQ mengirim objek bila aktif, `null` bila
  nonaktif. Jangan menghilangkan null lewat conditional spread/serializer.
- Omission pada PUT mempertahankan state existing. Ini dipakai hanya untuk
  state legacy yang memang belum diketahui, bukan perintah menghapus FAQ.
- Field draft di dalam objek boleh absen/kosong, tetapi tidak boleh null.
  Null hanya untuk seluruh section. Jangan kirim `uiKey`, nomor tampilan,
  state accordion, atau metadata editor yang ditolak sebagai unknown field.

## UI form yang direncanakan

Tambahkan panel **FAQ Artikel** di kolom konten utama, sesudah editor isi.
Ikuti card, label, input, warna, dan spacing CMS existing. Sidebar publikasi,
taxonomy/banner, key points, dan SEO mempertahankan desain serta behavior.

- Kontrol **Tampilkan FAQ**: default nonaktif pada artikel baru, aktif bila
  initial article/draft mempunyai objek FAQ.
- Saat aktif, tampilkan **Subjudul FAQ** (180 karakter), **Deskripsi FAQ**
  (1.000 karakter), dan pertanyaan berurutan. Label `FAQ` di web bukan field baru.
- Tiap kartu berisi pertanyaan (300 karakter), editor jawaban, nomor, **Naik**,
  **Turun**, dan **Hapus**. **Tambah pertanyaan** dibatasi maksimal 20; aksi
  naik/turun pada batas array dinonaktifkan. Drag-and-drop belum diperlukan.
- Gunakan `uiKey` stabil khusus browser, bukan indeks array sebagai key editor.
  Nomor tampilan mengikuti urutan; reorder menjaga jawaban, selection, dan focus.
- Hapus item kosong langsung; item berisi memakai konfirmasi ringkas.
  Toggle nonaktif tidak langsung memanggil API. Pertahankan isian sementara
  selama form terbuka agar toggle aktif kembali tidak menghilangkan kerja.
  Saat disimpan nonaktif, payload tetap `faq: null`.
- FAQ aktif dengan nol item boleh menjadi draft, tetapi tidak boleh dipublish.
  Aktivasi pertama boleh menyiapkan satu item kosong untuk mulai menulis.
- Gabungkan edit/toggle/reorder dengan peringatan meninggalkan halaman. Reset
  status save yang dapat menonaktifkan tombol ketika FAQ diedit lagi;
  inisialisasi/refetch tidak boleh menimpa perubahan pengguna.

Screenshot FAQ publik bukan desain form CMS. Gunakan pola CMS existing dan
laporkan keterbatasan Figma; jangan mengklaim pixel-accurate tanpa referensi.

## Editor jawaban dan preview aman

Gunakan Tiptap terpasang melalui komponen lokal ringkas, misalnya
`CmsArticleFaqAnswerEditor.vue`. Jangan mengubah editor body menjadi framework
serbaguna untuk kebutuhan ini.

- Toolbar: bold, italic, bullet/numbered list, tambah/edit/hapus link, undo/redo.
  Paragraf dan line break tersedia.
- Matikan heading, gambar, tabel, blockquote, code, horizontal rule,
  strike/underline, serta alignment/style. Output transport hanya memakai
  `p`, `strong`, `em`, `br`, `a`, `ul`, `ol`, `li`.
- Dialog link mengikuti interaksi editor body: pertahankan selection dan
  teks pilihan, dukung edit/hapus; klik di editor tidak menavigasi halaman.
- URL sesuai API: HTTP(S) absolut dengan hostname atau path berawalan satu `/`;
  tolak whitespace, kontrol, backslash, protocol-relative, serta scheme berbahaya.
  Parsing/entity decoding tidak boleh meloloskan URL berbahaya. Backend tetap
  menjadi validator terakhir.
- Tangani paste/drop tanpa upload file atau media di luar schema. Informasikan
  jika format paste disederhanakan. FAQ tidak memakai alur upload/MediaAsset.
- Hancurkan instance editor pada remove/unmount; reorder tidak membuat emit
  loop atau memindahkan jawaban ke pertanyaan lain.

**Draft belum tepercaya.** Jangan menyalin `v-html` preview body untuk HTML FAQ
mentah. Render preview dari node/mark editor yang dibatasi: teks menjadi Vue
text node dan link diperiksa sebelum membuat anchor. Renderer lokal atas JSON
editor terbatas cukup; tidak perlu dependency sanitizer baru. Preview bukan
bukti HTML sudah disetujui API.

Ketika memuat HTML draft di luar schema, jangan menulis balik hasil parse yang
sudah terpotong secara otomatis. Pertahankan nilai asal sampai pengguna
memperbaikinya, beri pesan, dan tampilkan fallback teks ter-escape jika tidak
dapat ditampilkan aman. Tidak boleh ada eksekusi kode atau pemuatan resource
dari raw FAQ. Jangan memperluas scope menjadi refactor preview body existing.

### Batas input dan panjang respons

`answerHtml` input maksimal 10.000 karakter termasuk markup. Respons yang
valid bisa lebih panjang setelah API menambah atribut link. Jangan menolak atau
memotong response berdasarkan batas input tersebut.

Serializer transport FAQ dapat menghilangkan atribut turunan `target`/`rel`
dari link sebelum mengukur/mengirim input; API memasangnya kembali. Pertahankan
teks, href, urutan, dan formatting. Hitung HTML yang benar-benar dikirim, bukan
plain text atau panjang HTML respons.

Uji load → save → reopen dengan banyak link mendekati batas. Jika normalisasi
editor lain masih menghasilkan input di atas batas, pertahankan konten dan beri
error untuk diperbaiki, tanpa truncate, membuang link, atau menaikkan limit API.

## Inisialisasi dan lifecycle

| Kondisi | Perilaku yang direncanakan |
| --- | --- |
| Create baru | Nonaktif mengirim null; aktif mengirim objek FAQ. |
| Edit live | Muat detail FAQ; PUT artikel menyimpan perubahan bersama field lainnya. |
| Draft baru/terisi | Muat FAQ partial; save memeriksa batas maksimum, bukan kelengkapan publish. |
| Draft revisi | Gunakan snapshot `payload.faq`; simpan belum mengubah live, publish melalui draft existing. |
| Draft legacy baru tanpa key | Tanpa FAQ; boleh mengirim null karena bukan revisi artikel live. |
| Revisi legacy tanpa key | FAQ belum diketahui; jangan mengubah absence menjadi null otomatis. |
| Jadwal artikel baru | Simpan/publish FAQ seperti biasa dengan scheduledAt existing; public 404 sebelum tayang benar. |
| Artikel terjadwal di daftar | Pertahankan keterbatasan UI existing: belum ada edit/reschedule, fitur FAQ tidak membukanya. |

Untuk revisi legacy, bedakan key absen dengan null eksplisit. Bila slug tersedia,
baca detail artikel asal melalui service existing untuk menampilkan FAQ live;
guard revisi API tetap menentukan apakah draft boleh dipublish. Jika gagal,
tampilkan state belum termuat dan pertahankan omission saat save draft. Tahan
publish sampai state dapat ditinjau atau pengguna secara eksplisit menetapkan
pengganti FAQ. Jangan mengirim null akibat fallback loading/error atau menambah
endpoint untuk menutupi state ini.

Perbarui seluruh jalur berikut, bukan hanya publish artikel baru:

1. Tipe response/input shared dan state publikasi lokal.
2. Initial state, kedua cabang `draftPayloadSnapshot()`, serta payload direct
   create/update pada `useCreateArticle()`.
3. Save draft → publish memakai version hasil save terakhir; jika save gagal,
   jangan publish versi lama. Tidak menambah alur autosave/revision baru.
4. Service/BFF meneruskan objek/null apa adanya; audit mapping yang benar-benar
   ada, tanpa endpoint FAQ baru.
5. Respons mutasi memuat FAQ tersanitasi; invalidate detail/draft/list relevan
   supaya reopen tidak memakai FAQ lama. Verifikasi slug/judul/penulis/body
   existing saja belum membuktikan FAQ yang baru sudah tersimpan.

Pada hasil publish ambigu karena jaringan, cocokkan FAQ yang dimaksud dengan
hasil tersanitasi bila dapat dipastikan. Jika tidak, tampilkan belum
terverifikasi dan arahkan pemeriksaan/reload, tanpa retry mutation otomatis.
Untuk jadwal, gunakan respons mutasi/daftar CMS, bukan public detail sebelum tayang.

## Validasi, error, dan proxy

Pisahkan validasi draft (tipe/batas maksimum) dari publish (lengkap, minimal satu
item, teks jawaban bermakna). FAQ nonaktif tidak memunculkan error kelengkapan
isian yang tersembunyi. Backend error tetap ditampilkan.

Petakan `faq`, `faq.subtitle`, `faq.description`, `faq.items`, dan
`faq.items.<index>.question` / `answerHtml`. Error path yang tidak dikenali
tetap muncul sebagai ringkasan section.

- Snapshot urutan `uiKey` saat request dikirim. Indeks error server mengacu ke
  snapshot itu. Bekukan edit/reorder/toggle FAQ selama save/publish, lalu map
  error ke item yang benar.
- Field error memakai `aria-describedby`, focus ke error pertama, serta membuka
  kartu yang salah bila kartu dapat ditutup.
- Konflik version/revision meminta load state terbaru; pertahankan form untuk
  ditinjau/disalin, tanpa overwrite/retry otomatis.
- Gangguan sementara API/refresh mempertahankan FAQ dan upload existing.
  Refresh 401/403 mengikuti penjagaan sesi yang sudah ada.
- Bedakan JSON request 413 dengan upload 413. Pesan existing yang selalu
  menyebut gambar 5 MB tidak sesuai untuk body + FAQ. Batas backend tetap
  4 MiB; periksa perilaku BFF aktual, jangan menganggap limiter multipart
  membuktikan JSON limiter CMS sudah ada.
- Pertahankan HttpOnly session, same-origin/CSRF, token privat, no-store,
  serta envelope error upstream. Jangan log payload FAQ atau token.

## Responsive dan verifikasi

Ikuti mobile-first, kontrol minimal 44×44px, label/focus, toolbar wrap,
`min-w-0`, dan wrapping URL panjang. Tablet menjembatani mobile/desktop.
Ambil baseline create/edit/draft 390px dan 1440px sebelum mengedit. Tambahan
tinggi halaman hanya berasal dari panel FAQ; panel existing tidak didesain ulang.

Uji **320, 390, 768, 1023, 1024, 1280, 1440px** dan laptop pendek. Periksa
horizontal overflow, dialog link, reorder, error panjang, preview, tombol
floating publish, dan keyboard/focus. Screenshot wajib 390px/1440px. Bila Figma
tersedia, periksa kedua endpoint; bila tidak, ikuti pola existing dan laporkan
keterbatasan. Perubahan shared UI mewajibkan verifikasi seluruh consumer/web.

## Urutan implementasi dan pengujian

- [ ] Baca seluruh konteks wajib dan periksa perubahan lokal.
- [x] Tambah tipe response/draft/input, termasuk omission dan null.
- [x] Tambah panel/state, stable key, reorder, serta editor FAQ ringkas.
- [x] Hubungkan create/update/save draft/publish version terbaru dan invalidation.
- [x] Tangani legacy draft, transport HTML, preview aman, serta error nested.
- [x] Periksa sesi/proxy, penolakan publish karena validasi, dan JSON 413.
- [ ] Jalankan skenario di bawah dan matriks responsive.
- [x] Perbarui README CMS dengan penggunaan FAQ dan bukti verifikasi sebenarnya.

| Skenario | Bukti penerimaan |
| --- | --- |
| Create/edit | Null/aktif benar; beberapa FAQ berbeda per artikel, reorder/hapus item/section bertahan setelah reopen. Field lain tetap benar. |
| Draft/revisi | Save incomplete lalu reopen; HTML unsupported tidak dieksekusi/hilang otomatis; publish gagal tidak menghapus draft. Revisi belum mengubah live, absence legacy tidak menjadi null. |
| Jadwal | FAQ tersimpan, public 404 tidak dianggap error sebelum tayang, tidak membuka edit/reschedule baru. |
| Editor | Buat/edit/hapus link, selection, lists, undo/redo, paste, URL panjang; remove/reorder tidak menukar jawaban. |
| Batas | 20/21 item, pertanyaan 300/301, pengantar 180/181 dan 1.000/1.001, input HTML 10.000/10.001, response >10.000, JSON total >4 MiB. |
| Error/jaringan | Indeks error tepat; konflik versi/revisi, 401/403, 502/timeout, JSON/upload 413; retry tidak menggandakan publish/upload. |
| Preview | Script/event, unsafe href, style, image/iframe pada raw draft tidak mengeksekusi kode atau memuat resource di preview FAQ. |
| Regresi | Body editor, media, SEO, taxonomy/banner, sesi/refresh/logout, dan daftar artikel tetap berfungsi. |

Utamakan pengujian form/browser dan HTTP proxy dengan API simulasi terisolasi;
gunakan backend lokal/test untuk round-trip bila diperlukan. Pakai tooling
browser/test yang tersedia. Jika runner browser otomatis belum ada, catat uji
browser yang benar-benar dijalankan; jangan memasang framework baru tanpa
membahas kebutuhan. Tes helper saja tidak membuktikan wiring form/editor.

Command existing dari root:

```sh
pnpm --filter cms typecheck
pnpm --filter cms build
pnpm --filter cms test:auth
git diff --check
```

`test:auth` memakai hasil build. Tes FAQ baru harus mempunyai command yang
benar-benar tersedia/didokumentasikan. Build/type-check web dan verifikasi
consumer diperlukan jika source shared/web berubah. Jangan menguji di production.

## Handoff CMS ke web

Verifikasi 3 Desember 2026 memakai CMS hasil build, Chrome headless, dan API
simulasi lokal. Browser membuktikan create dengan upload sampul fake, edit dan
reopen, reorder yang mempertahankan jawaban, error server yang memfokuskan item
sesuai urutan request, remove section, simpan raw draft tanpa pemuatan resource,
omission saat detail legacy tidak tersedia, publish versi draft terbaru, serta
jadwal dengan public 404 sebelum tayang. Tautan bisa ditambah, diedit, dan
dihapus; path protocol-relative ditolak. HTML respons fixture dengan banyak
tautan melebihi 10.000 karakter, tetapi bisa dibuka dan disimpan kembali karena
atribut link turunan tidak dikirim ulang.

`pnpm --filter cms test:auth` lulus 15 tes, termasuk forward object/null/omission,
error nested dan 413 JSON tanpa request upstream. Build, typecheck dan diff check
juga lulus. Baseline diambil dari build sebelum perubahan untuk create/edit/draft
390 dan 1440 px; screenshot FAQ dan baseline ada di `/tmp/cms-faq-artifacts/`.
Matriks form/link/preview: 320, 390, 768, 1023, 1024, 1280, 1440 px dan 1280×540.
Tidak ada Figma khusus form yang diberikan. Tidak menjalankan CMS terhadap DB
nyata; matriks setiap nilai batas field, kegagalan jaringan saat submit FAQ,
serta regresi browser lintas perangkat tidak diuji secara menyeluruh.

Contoh fixture nonproduction untuk consumer detail:

```json
{"faq":null}
```

```json
{"faq":{"subtitle":"Panduan pengiriman","description":"Pertanyaan umum pelanggan.","items":[{"question":"Berapa lama?","answerHtml":"<p>Baca <a href=\"/panduan\" target=\"_blank\" rel=\"noopener noreferrer\">panduan</a>.</p>"}]}}
```

Web hanya mengonsumsi `data.faq` dari `GET /articles/:slug`, bukan payload
draft. Jangan render section jika null dan jangan memakai batas 10.000 karakter
input untuk memotong output. Pertahankan urutan item dan link hasil API serta
perilaku 404 sebelum jadwal. Tampilan website tetap tugas terpisah di
[rencana web](05-faq-web-plan.md).

Serahkan contoh artikel null/aktif, public-read lokal, payload draft, error
nested, batas input versus output, dan bukti create/edit/draft/revisi/jadwal.
Fixture memakai data nonproduction; jangan menyertakan secret/cookie/token.

**CMS selesai** ketika editor menyimpan/menerbitkan FAQ melalui browser, data
bertahan saat reopen/reorder/retry, preview aman, dan verifikasi fungsional/
responsive selesai. FAQ tersimpan di API belum berarti tampil di website;
ikuti rencana web untuk tahap tersebut.
