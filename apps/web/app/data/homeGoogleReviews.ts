export type TestimonialPhoto = { src: string; width: number; height: number }

// Cuplikan ulasan Google Maps pilihan tim SEO, sesuai urutan yang diberikan.
// Foto lampiran asli dari tiap ulasan Google Maps, disimpan di public/images/testimonials.
export const homeGoogleReviews = [
  {
    reviewerName: 'Ryan Anugrah Liory',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a-/ALV-UjUAlgw8oKNF8esg6qiZWp36bm2aBLcJ3deP_nhpOrE-xntNvF2P0Q=w36-h36-p-rp-mo-br100',
    excerpt: 'pertama kali Sourcing barang dari China ke Indonesia tapi ngerasa aman, karena pengalamanku pake jasa Forwarder ini semuanya Jelas, Transparan…',
    stars: 5,
    photo: { src: '/images/testimonials/9nHQCVrBVWst2UYX6.webp', width: 900, height: 900 },
    reviewUrl: 'https://maps.app.goo.gl/9nHQCVrBVWst2UYX6',
  },
  {
    reviewerName: 'will dzh',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a/ACg8ocIj3JAQ7M1jNCcXQk7CMbIB9PSh75mSBe-wgZ_yBcuG53gTaw=w36-h36-p-rp-mo-br100',
    excerpt: 'Cocok banget buat pelaku UMKM yang baru mulai merintis usaha impor karena di ETH Cargo tidak ada minimum pengiriman yang memberatkan.',
    stars: 5,
    photo: { src: '/images/testimonials/fL3Ujwm3UfWahbg66.webp', width: 664, height: 1438 },
    reviewUrl: 'https://maps.app.goo.gl/fL3Ujwm3UfWahbg66',
  },
  {
    reviewerName: 'Bintang Latief Saputra',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a/ACg8ocL3zVHjPsV_cZqjPoHMogHgUvlNRH7h_UmkXzYwTXW39fnmgw=w36-h36-p-rp-mo-br100',
    excerpt: 'Perusahaan kami memercayakan ETH Cargo sebagai mitra forwarder China Indonesia untuk pengadaan komponen dan material rutin.',
    stars: 5,
    photo: { src: '/images/testimonials/Ku6vaQRbXGXvhGpK8.webp', width: 900, height: 900 },
    reviewUrl: 'https://maps.app.goo.gl/Ku6vaQRbXGXvhGpK8',
  },
  {
    reviewerName: 'Chacha Anindya',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a/ACg8ocKZWNOsXfxv_1ITnG1jaUurKka5tSqusmXmLzcs_7sNkOslww=w36-h36-p-rp-mo-br100',
    excerpt: 'Proses bongkar muat sampai pengantaran ke toko saya di Jakarta Barat cepat dan rapi.',
    stars: 5,
    photo: { src: '/images/testimonials/n8MhihifpG78eSu9A.webp', width: 900, height: 900 },
    reviewUrl: 'https://maps.app.goo.gl/n8MhihifpG78eSu9A',
  },
  {
    reviewerName: 'wahyu fitria',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a-/ALV-UjVSKkY8Ll8zawFwVqNrqwN98S_dQ4wll8VbxQoyAMwq2hr-SO7a=w36-h36-p-rp-mo-br100',
    excerpt: 'Sebelum barang dikirim, dibantu hitung estimasi biaya dan dikasih saran jalur pengiriman yang paling pas sama budget.',
    stars: 5,
    photo: { src: '/images/testimonials/rAeC1oKoDJRQueGv8.webp', width: 739, height: 1600 },
    reviewUrl: 'https://maps.app.goo.gl/rAeC1oKoDJRQueGv8',
  },
  {
    reviewerName: 'Gatri Susilo Anindi',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a-/ALV-UjXaNuj85kTzCO-4N4FpJEunrOu0maZrjiubVkmWtkcMJxdZcfioQg=w36-h36-p-rp-mo-br100',
    excerpt: 'Kemarin butuh cepat sampel produk dari supplier sebelum ambil partai besar, untung pakai cargo air china di sini.',
    stars: 5,
    photo: { src: '/images/testimonials/Z9cT29A6PG8y8EL97.webp', width: 900, height: 1600 },
    reviewUrl: 'https://maps.app.goo.gl/Z9cT29A6PG8y8EL97',
  },
  {
    reviewerName: 'Nadia Aulia',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a-/ALV-UjUYyl6PbqK6ZZurSNDJgvkk5DXI5TdVE5vV2fZFVVsjn1RdmoR6=w36-h36-p-rp-mo-br100',
    excerpt: 'Admin responsif, pengiriman tepat waktu, dan barang selalu utuh. Menurut saya ini forwarder china indonesia terbaik buat pebisnis online.',
    stars: 5,
    photo: { src: '/images/testimonials/eFcepRPYjGstumaH9.webp', width: 867, height: 1156 },
    reviewUrl: 'https://maps.app.goo.gl/eFcepRPYjGstumaH9',
  },
  {
    reviewerName: 'Lisa Anggraeni',
    reviewerPhotoUrl: 'https://lh3.googleusercontent.com/a/ACg8ocI83w0hXUsC9tIhbHeTgJx6UmDtUpRpA5CRHk7u2WAsfjjJxQ=w36-h36-p-rp-mo-br100',
    excerpt: 'Pakai ETH Cargo untuk jasa forwarder China Indonesia. Admin membantu, proses mudah, dan pengiriman cukup lancar.',
    stars: 5,
    photo: { src: '/images/testimonials/6ygsbYU9D8LohAXC6.webp', width: 739, height: 1600 },
    reviewUrl: 'https://maps.app.goo.gl/6ygsbYU9D8LohAXC6',
  },
] as const