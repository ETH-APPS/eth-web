# Handoff API dashboard CMS dan kolaborasi artikel

Implementasi ada di source `dev`; belum dideploy. Dokumen ini menjadi kontrak
untuk agent CMS yang mengonsumsi dashboard. UI dashboard dan BFF dashboard CMS
belum diubah pada pekerjaan backend ini. OpenAPI tersedia di `/docs-json`.

## Keputusan produk

- Semua anggota yang login dengan permission `CMS_ACCESS` dapat melihat,
  mengedit, menerbitkan, dan menghapus semua artikel/draft. Login saja tanpa
  permission tersebut tidak memberikan akses. Web publik tetap hanya membaca
  artikel dengan `publishedAt <= sekarang`.
- Dashboard mencakup semua penulis dalam environment yang sama. Tidak ada
  angka pertumbuhan `+2`, periode perbandingan, atau persentase tren.
- Recent Activity menampilkan perubahan konten terbaru berdasarkan kondisi
  resource saat dibaca, tanpa tabel audit atau riwayat permanen.
- Tidak ada migration, dependency baru, perubahan profil akun, atau pemberian
  `CMS_ACCESS` otomatis. Pekerjaan lokal CRM/remittance tetap di luar scope.

## Endpoint baru

Semua endpoint di bawah memerlukan Bearer access token ETH Cargo dengan
`CMS_ACCESS`. Respons memakai envelope `{ request_id, data }`, HTTP 200, dan
`Cache-Control: no-store`. Nilai query tidak valid/field asing menghasilkan
400 `VALIDATION_ERROR`; tanpa token 401, tanpa permission 403. Error tidak boleh
diubah menjadi dashboard dengan angka nol.

| Method dan path NestJS | Query | Isi `data` |
| --- | --- | --- |
| `GET /cms/dashboard` | `recentArticlesLimit=5`, `categoriesLimit=5`, `tagsLimit=7`, `changesLimit=5`; masing-masing integer 1–20 | Satu snapshot ringkasan dan preview seluruh panel |
| `GET /cms/dashboard/articles` | `page=1` (1–1.000.000), `limit=12` (1–100) | `{ items, pagination }`, kartu artikel/draft baru lintas penulis |
| `GET /cms/dashboard/changes` | `page=1`, `limit=12`, batas sama | `{ mode: "LATEST_STATE", items, pagination }` |

Semua query bersifat opsional. Tidak ada query `author`, filter rentang waktu,
pencarian, atau sort pada endpoint dashboard. Untuk manajemen artikel dengan
pencarian/filter, gunakan `GET /cms/articles` existing.

Contoh bentuk respons ringkasan tanpa konten artikel:

```json
{
  "request_id": "example-request-id",
  "data": {
    "asOf": "2027-01-02T05:00:00.000Z",
    "scope": "ALL_AUTHORS",
    "totals": { "articles": 0, "banners": 0, "categories": 0, "tags": 0 },
    "articleStatuses": { "published": 0, "scheduled": 0, "drafts": 0, "revisionDrafts": 0 },
    "recentArticles": {
      "items": [],
      "pagination": { "page": 1, "limit": 5, "total": 0, "totalPages": 0 }
    },
    "categories": { "items": [], "total": 0, "remaining": 0 },
    "tags": { "items": [], "total": 0, "remaining": 0 },
    "recentChanges": {
      "mode": "LATEST_STATE",
      "items": [],
      "pagination": { "page": 1, "limit": 5, "total": 0, "totalPages": 0 }
    }
  }
}
```

## Arti angka dan kartu

`totals.articles = published + scheduled + drafts`. `drafts` hanya draft
artikel baru (`articleId: null`). Draft revisi adalah salinan kerja artikel
existing, tidak menjadi artikel tambahan; jumlahnya tersedia terpisah di
`articleStatuses.revisionDrafts`. Karena itu total dashboard bisa berbeda dari
jumlah kartu `GET /cms/articles`, yang tetap menampilkan kartu revisi terpisah
untuk workflow editor existing.

`totals.banners` menghitung record banner reusable, bukan jumlah artikel yang
memakainya, gambar galeri, atau pengaturan CTA sidebar global. Kategori dan tag
menghitung semua record, termasuk yang belum dipakai.

Semua data dalam satu respons dibaca di transaksi `RepeatableRead` dan memakai
satu waktu `asOf`. Antar-request tidak ada snapshot pagination permanen:
penambahan/penghapusan konten dapat menggeser halaman berikutnya.

Kartu `recentArticles.items` dan `/articles.items` memiliki kontrak yang sama:

```ts
type DashboardArticle = {
  id: string
  kind: 'ARTICLE' | 'DRAFT'
  status: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT'
  title: string | null
  slug: string | null
  metaDescription: string | null
  cover: ArticleMedia | null // bentuk media existing: id/kind/url/mimeType/sizeBytes/width/height
  coverImageAlt: string
  category: { id: string; name: string; slug: string } | null
  author: { id: string; name: string } // penulis asli, bukan editor terakhir
  publishedAt: string | null
  updatedAt: string
  hasRevisionDraft: boolean
  canEdit: boolean
  canDelete: boolean
  publicPath: string | null
}
```

Urutan `updatedAt DESC, id DESC, kind DESC`. Kartu tidak memuat `bodyHtml`, FAQ,
payload draft, email, atau token. Draft baru boleh belum lengkap: tampilkan
placeholder bila judul/cover/kategori belum ada. ID media/kategori draft yang
rusak atau sudah tidak ada menghasilkan `null`, tanpa menggagalkan dashboard.
Gunakan `kind:id` sebagai key UI. `updatedAt` artikel berarti perubahan konten;
perubahan kategori/tag/banner/jadwal saja tetap mengikuti tanggal konten lama.
Perubahan draft revisi terlihat di panel perubahan, tanpa mengganti isi publik
atau tanggal kartu artikel asal.

`canEdit`/`canDelete` bernilai `true` bagi anggota CMS: keduanya menyatakan izin,
bukan jaminan operasi akan berhasil. Hapus artikel yang direferensikan glosarium
masih ditolak 409 `ARTICLE_USED_BY_GLOSSARY`; konflik versi/revisi tetap berlaku.

Panel kategori berisi `{ id, name, slug, articleCount }`, diurutkan
`articleCount DESC, name ASC, id ASC`. Hitungan memakai definisi artikel logis
di atas. Draft tanpa kategori tetap masuk total artikel, tetapi tidak masuk
hitungan kategori. Tag berisi `{ id, name, slug }`, diurutkan `name ASC, id ASC`.
Kedua panel menyediakan `total` dan `remaining` untuk label seperti “+3 more”.
Warna kategori/icon merupakan presentasi CMS, bukan field API baru.

## Recent Activity sebagai perubahan kondisi terbaru

Gunakan `data.recentChanges`; label UI yang lebih tepat adalah **Perubahan
terbaru**. Setiap resource existing muncul maksimal sekali:

```ts
type DashboardChange = {
  id: string // `${resourceType}:${resourceId}`; bukan ID event audit
  resourceId: string
  resourceType: 'ARTICLE' | 'DRAFT' | 'BANNER' | 'CATEGORY' | 'TAG'
  changeType: 'CREATED' | 'UPDATED' | 'PUBLISHED' | 'SAVED'
  title: string | null
  occurredAt: string
  canEdit: boolean
}
```

Urutan `occurredAt DESC, resourceId DESC, resourceType DESC`. Waktu adalah ISO
UTC, format “2 jam lalu” dilakukan frontend. Semantik sumber:

- Artikel: waktu publikasi yang sudah tercapai bila sama/lebih baru dari
  `updatedAt` menghasilkan `PUBLISHED`; selain itu waktu konten terbaru
  menghasilkan `UPDATED` atau `CREATED`. Jadwal masa depan tidak ditampilkan
  sebagai aksi publikasi yang sudah terjadi.
- Draft baru/revisi: `updatedAt`, jenis `SAVED`.
- Banner: `updatedAt`, jenis `UPDATED` atau `CREATED` menurut timestamp existing.
- Kategori/tag: hanya `createdAt` tersedia, sehingga jenisnya `CREATED`.
  Rename tidak dapat ditampilkan sebagai kejadian baru tanpa riwayat tambahan.

Resource terhapus dan draft yang sudah dipublish hilang dari feed. Tidak ada
nama editor terakhir atau klaim “siapa melakukan aksi”; field penulis artikel
bukan bukti pelaku edit. Feed bukan audit trail dan tidak menjamin seluruh aksi
terekam.

## Perubahan kontrak artikel untuk kerja tim

Path dan bentuk payload mutasi existing tetap. Pembatasan kepemilikan dilepas
untuk seluruh route artikel/draft yang dilindungi `CMS_ACCESS`:

- `GET /cms/articles` menampilkan semua penulis; query `author=<slug>` sekarang
  benar-benar memfilter penulis yang diminta. Pencarian/filter/pagination/stats
  tetap memakai aturan existing, termasuk kartu draft revisi terpisah.
- `GET /cms/articles/:id`, `PUT`, `DELETE`, serta semua route draft menerima
  resource penulis lain. Resource tidak ditemukan tetap 404. List/detail privat
  mengirim `private, no-store`.
- Respons draft (create, save, detail, summary, dan mulai revisi) menambahkan
  `authorId` asli. Kartu draft juga menyertakannya dan tetap memiliki `author`
  existing. Publish tetap mengembalikan artikel dengan `author.id`, bukan
  field `authorId` baru pada detail artikel.
- Artikel baru langsung memakai penulis akun pembuat. Artikel baru dari draft
  memakai penulis pembuat draft, meskipun dipublish rekan. Edit/revisi tidak
  mengganti `Article.authorId`; draft revisi mengikuti penulis artikel asal.
  Atribusi editor terakhir belum tersedia.
- Media cover/body terdaftar dapat dipakai lintas anggota. Validasi jenis media,
  referensi, URL/HTML, sanitasi, dan larangan hapus media yang dipakai tetap
  berjalan. Upload tetap mencatat akun pengunggah.
- Satu artikel tetap memiliki paling banyak satu draft revisi aktif; kedua
  editor menerima draft sama. Simpan/publish tetap mengirim `version`; nilai
  basi ditolak 409 `ARTICLE_DRAFT_VERSION_CONFLICT`. Bila artikel asal berubah,
  publish ditolak `ARTICLE_REVISION_CONFLICT` tanpa menghapus draft.

CMS existing mendapat perbaikan kecil pada verifikasi hasil publish langsung:
bandingkan dengan penulis pada respons artikel, bukan akun editor yang sedang
login. Jangan menambahkan filter akun login lagi di consumer dashboard/list
atau menimpa identitas penulis di payload. Jangan menghapus form pada konflik;
editor perlu meninjau perubahan rekan.

## Tugas agent CMS berikutnya

1. Tambahkan BFF GET `/api/cms/dashboard`, `/articles`, dan `/changes` dengan
   path upstream tetap ke NestJS, secure session dan pola `cmsAccessToken()`
   existing. Token tetap di server; seluruh respons privat `no-store`.
2. Tambahkan service Axios dan composable Vue Query. Render empat kartu total,
   recent articles, kategori/tag, dan perubahan terbaru. Tidak membuat angka
   dummy atau tren. Tangani loading, error/retry, dan empty state terpisah.
3. Gunakan `publicPath` hanya jika tidak null. Untuk edit: `DRAFT` menuju
   `/articles/:id/edit?draft=1`; `SCHEDULED` menuju
   `/articles/:id/edit?cms=1`; `PUBLISHED` menuju
   `/articles/:id/edit?revision=1`. Editor existing membaca detail/version
   sebelum mutasi; kartu dashboard tidak membawa versi draft.
4. Quick Actions memakai create artikel, banner, kategori/tag existing.
   Tombol View All artikel boleh menuju daftar manajemen `/articles`; bentuk
   daftar dashboard yang tidak menghitung revisi dua kali tersedia dari endpoint
   `/cms/dashboard/articles`. View All kategori/tag memakai route/API taksonomi
   existing; feed perubahan dapat memakai endpoint `/changes` berpagination.
5. Invalidate query dashboard setelah mutasi artikel/draft, banner, kategori,
   dan tag. Refetch diperlukan untuk melihat jadwal yang sudah tercapai;
   backend tidak mengirim push atau polling otomatis.
6. Ikuti pedoman UI/responsive repository; screenshot brief bukan alasan
   mengubah layout web publik. Uji anggota A menulis, anggota B membuka,
   menyimpan/publish/hapus, dan konflik dua tab.

## Verifikasi dan rilis

Suite utama: `test/cms-dashboard.e2e-spec.ts`, `article-management.e2e-spec.ts`,
`cms-articles.e2e-spec.ts`, `public-articles.e2e-spec.ts`, dan
`openapi-errors.e2e-spec.ts`. Tes memakai PostgreSQL disposable `_test`, fake
storage untuk upload, dan akun sintetis; jangan pakai database operasional.
Lakukan lint, typecheck, build API serta tes terkait sebelum handoff.

Hasil verifikasi lokal 2 Januari 2027: **514 tes integrasi API pada 26 suite
lulus**, termasuk 15 kasus dashboard serta kolaborasi lintas anggota, media
bersama, konflik versi, dan aturan glosarium. Lint, typecheck, build API,
typecheck/build CMS, dan `git diff --check` lulus. Regresi HTTP CMS: 47 lulus,
1 kasus browser opsional dilewati; smoke Chrome editor artikel dijalankan
terpisah dan lulus pada 320, 390, 768, 1023, 1024, 1280, 1440 px serta 1280×540.
Snapshot dialog link berada di `/tmp/eth-cms-dashboard-browser-artifacts`.
Perbaikan checkbox Noreferrer/Noopener yang dapat diatur juga teruji bersama
16 kombinasi rel, termasuk semua checkbox dilepas; dukungan API disimpan di
HTML tanpa migration. Tidak ada tes UI dashboard karena consumernya belum dibuat.

Tidak ada migration atau backfill. Rilis API lebih dahulu, baru consumer CMS.
API lama saat rollback akan menolak resource rekan dengan 404 dan belum
menyediakan dashboard. Tidak ada bukti kompatibilitas artifact runtime
production pada tes lokal. Promosi tetap melalui PR `dev` → `staging` → `main`
dengan review/approval/merge pengguna; pekerjaan ini tidak melakukan deployment.
