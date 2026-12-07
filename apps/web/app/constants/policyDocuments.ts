export const policyDirectoryPath = '/legalities'
export const generalTermsSlug = 'terms-and-conditions'

export const policyNavigation = [
  {
    label: 'Umum',
    items: [
      { slug: generalTermsSlug, title: 'Syarat & Ketentuan' },
      { slug: 'privacy-policy', title: 'Kebijakan Privasi' },
    ],
  },
  {
    label: 'Pengiriman Kargo',
    items: [
      { slug: 'fcl-policy', title: 'Ketentuan Kargo Laut (FCL)' },
      { slug: 'lcl-policy', title: 'Ketentuan Kargo Laut (LCL)' },
      { slug: 'air-cargo-policy', title: 'Ketentuan Kargo Udara' },
    ],
  },
  {
    label: 'Sourcing & Pembayaran',
    items: [
      { slug: 'sourcing-policy', title: 'Ketentuan Sourcing' },
      { slug: 'transfer-rmb-policy', title: 'Ketentuan Transfer RMB' },
    ],
  },
] as const

type Policy = (typeof policyNavigation)[number]['items'][number]

export const policies = policyNavigation.flatMap<Policy>(group => group.items)

export function policyPath(slug: string) {
  return `${policyDirectoryPath}/${slug}`
}

interface PolicyContent {
  description: string
  updatedAt: string
  updatedAtIso: string
  intro: string
  sections: readonly {
    title: string
    items: readonly (string | { label: string, text: string })[]
  }[]
}

const generalTerms: PolicyContent = {
  description: 'Syarat dan ketentuan layanan ETH Cargo: pengiriman kargo, sourcing produk, transfer RMB, dan batas tanggung jawab.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Selamat datang di situs web ETH Cargo. Dengan mengakses situs ini atau menggunakan layanan pengiriman kargo China–Indonesia, sourcing produk, maupun transfer RMB yang kami sediakan, Anda dianggap telah membaca, memahami, dan menyetujui Syarat & Ketentuan berikut.',
  sections: [
    {
      title: 'Ruang Lingkup Layanan',
      items: [
        'ETH Cargo menyediakan layanan logistik dan pengadaan B2B lintas negara yang mencakup pengiriman Kargo Laut (FCL/LCL), Kargo Udara, Sourcing Produk & Supplier, serta Jasa Transfer RMB.',
        'Seluruh pelaksanaan layanan tunduk pada Syarat & Ketentuan umum ini serta ketentuan spesifik masing-masing layanan yang tercantum pada halaman kebijakan terkait.',
      ],
    },
    {
      title: 'Informasi Situs, Estimasi Tarif, dan Kurs Referensi',
      items: [
        'Fitur kalkulator kargo, kalkulator transfer RMB, maupun tampilan katalog produk pada situs web disediakan sebagai alat bantu simulasi dan estimasi awal.',
        'Nilai kurs RMB yang ditampilkan merupakan kurs referensi yang diperbarui secara berkala (tidak real-time). Tarif pengiriman aktual, nilai kurs transaksi yang berlaku, serta ketersediaan layanan wajib dikonfirmasi terlebih dahulu bersama tim Marketing ETH Cargo sebelum transaksi diproses.',
        'Estimasi waktu pengiriman bersifat indikatif dan dapat dipengaruhi oleh jadwal pelayaran/penerbangan, proses kepabeanan, cuaca, maupun kondisi operasional di negara asal maupun tujuan.',
      ],
    },
    {
      title: 'Ketentuan Komoditas, Legalitas, dan Lartas',
      items: [
        'Pengguna dan klien wajib memberikan informasi yang akurat dan lengkap mengenai jenis barang, spesifikasi, kuantitas, berat, dimensi (koli), serta nilai barang sebelum pengiriman atau pengadaan dilakukan.',
        'ETH Cargo berhak menolak memproses barang yang tergolong terlarang, berbahaya tanpa izin resmi, atau melanggar peraturan perundang-undangan yang berlaku di China maupun Indonesia.',
        'Untuk komoditas tertentu yang masuk kategori Larangan dan/atau Pembatasan (Lartas) maupun memerlukan perizinan khusus, kelayakan pengiriman dan dokumen pendukungnya wajib dikonsultasikan dan disetujui terlebih dahulu bersama tim Marketing sebelum barang dikirim ke gudang asal.',
      ],
    },
    {
      title: 'Prosedur Konfirmasi, Pembayaran, dan Jam Operasional',
      items: [
        'Setiap permintaan pengiriman, sourcing, maupun transfer RMB diproses berdasarkan instruksi tertulis yang telah dikonfirmasi antara klien dan tim Marketing ETH Cargo.',
        'Pemrosesan administrasi dan transaksi pembayaran (termasuk layanan transfer RMB pada hari yang sama) dilakukan secara terkelola sesuai jam operasional ETH Cargo dan setelah dana serta kelengkapan data penerima terverifikasi.',
        'Klien bertanggung jawab memastikan kebenaran data rekening/akun penerima, alamat gudang, dan rincian muatan yang diserahkan kepada tim kami.',
      ],
    },
    {
      title: 'Pembatasan Tanggung Jawab',
      items: [
        'ETH Cargo menjalankan penanganan operasional secara profesional sesuai standar prosedur yang berlaku, namun tidak bertanggung jawab atas kerugian tidak langsung maupun keterlambatan yang disebabkan oleh keadaan kahar (force majeure), kebijakan otoritas kepabeanan/pemerintah, ketidaksesuaian informasi barang dari pengirim/supplier, atau kerusakan akibat kemasan awal (packaging) yang tidak memadai dari pihak supplier.',
        'Ketentuan detail mengenai klaim, asuransi muatan, batas tanggung jawab, dan penyelesaian selisih mengacu pada masing-masing ketentuan layanan (Kargo Laut FCL, Kargo Laut LCL, Kargo Udara, Sourcing, dan Transfer RMB).',
      ],
    },
    {
      title: 'Perubahan Kebijakan & Kontak',
      items: [
        'ETH Cargo berhak memperbarui atau menyesuaikan isi Syarat & Ketentuan ini sewaktu-waktu sesuai kebutuhan operasional dan regulasi yang berlaku, dengan tanggal pembaruan yang tercantum di bagian atas halaman.',
        'Apabila terdapat pertanyaan mengenai Syarat & Ketentuan ini, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const privacyPolicy: PolicyContent = {
  description: 'Ketahui informasi yang dikumpulkan ETH Cargo, cara kami menggunakan dan melindunginya, serta cara meminta perubahan data.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'ETH Cargo menghargai privasi setiap pengguna dan klien bisnis yang mengakses situs web maupun menggunakan layanan kami. Kebijakan Privasi ini menjelaskan bagaimana informasi dikumpulkan, digunakan, dan dijaga selama Anda berinteraksi dengan layanan pengiriman kargo, sourcing, dan transfer RMB ETH Cargo.',
  sections: [
    {
      title: 'Informasi yang Kami Kumpulkan',
      items: [
        {
          label: 'Data Kontak & Identitas',
          text: 'Nama, nama perusahaan/usaha, nomor telepon/WhatsApp, dan alamat email yang Anda berikan saat menghubungi tim kami, meminta estimasi tarif, atau berdiskusi melalui kanal resmi (termasuk komunikasi dengan tim Marketing).',
        },
        {
          label: 'Informasi Pengiriman & Pengadaan',
          text: 'Detail jenis barang, dimensi/berat/jumlah box (koli), alamat tujuan pengiriman, tautan atau referensi produk sourcing, serta instruksi atau rincian pembayaran/transfer RMB yang Anda sampaikan untuk keperluan layanan.',
        },
        {
          label: 'Data Teknis Penggunaan Situs',
          text: 'Informasi dasar saat mengakses situs (seperti alamat IP, jenis peramban/perangkat, halaman yang dikunjungi, dan data analitik umum) untuk menjaga performa, keamanan, dan pengalaman penggunaan situs.',
        },
      ],
    },
    {
      title: 'Bagaimana Kami Menggunakan Informasi',
      items: [
        'Menyediakan informasi layanan, simulasi/estimasi awal, penawaran, serta koordinasi pengiriman kargo laut (FCL/LCL), kargo udara, sourcing, dan transfer RMB.',
        'Memproses dan menindaklanjuti permintaan, pertanyaan, maupun keluhan yang disampaikan melalui form, WhatsApp, atau email resmi.',
        'Menjaga kelancaran operasional, pencatatan administrasi internal, serta kepatuhan terhadap ketentuan hukum dan regulasi yang berlaku.',
        'Meningkatkan kualitas konten, struktur navigasi, dan kejelasan informasi pada situs web ETH Cargo.',
      ],
    },
    {
      title: 'Penyimpanan, Keamanan, dan Berbagi Data',
      items: [
        'Kami menerapkan langkah pengamanan yang wajar secara teknis maupun operasional untuk melindungi informasi dari akses, perubahan, atau pengungkapan tanpa izin.',
        'Informasi hanya dibagikan kepada pihak internal atau mitra operasional/logistik terkait sejauh diperlukan untuk menjalankan layanan yang Anda minta atau memenuhi kewajiban hukum.',
        'ETH Cargo tidak memperjualbelikan data pribadi atau informasi bisnis klien kepada pihak ketiga untuk kepentingan komersial di luar layanan.',
      ],
    },
    {
      title: 'Hak Pengguna & Permintaan Perubahan Data',
      items: [
        'Anda dapat menghubungi tim kami untuk memperbarui data kontak atau menanyakan informasi terkait data yang Anda sampaikan dalam proses komunikasi layanan.',
        'Untuk keperluan administratif atau kewajiban regulasi tertentu, sebagian catatan transaksi atau korespondensi dapat tetap disimpan sesuai ketentuan yang berlaku.',
      ],
    },
    {
      title: 'Pembaruan Kebijakan & Kontak',
      items: [
        'Kebijakan Privasi ini dapat diperbarui sewaktu-waktu seiring penyesuaian layanan atau ketentuan berlaku, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Jika Anda memiliki pertanyaan mengenai Kebijakan Privasi atau penggunaan data terkait layanan ETH Cargo, silakan hubungi tim kami melalui Marketing atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const fclPolicy: PolicyContent = {
  description: 'Ketentuan pengiriman Kargo Laut FCL China–Indonesia melalui ETH Cargo, termasuk tarif, dokumen, pengemasan, dan pengajuan klaim.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Ketentuan Kargo Laut (FCL) (Full Container Load) ini mengatur pelaksanaan layanan pengiriman barang dengan penggunaan satu kontainer penuh rute China–Indonesia melalui ETH Cargo, sebagai bagian yang tidak terpisahkan dari Syarat & Ketentuan umum ETH Cargo.',
  sections: [
    {
      title: 'Cakupan Layanan FCL',
      items: [
        'Layanan FCL diperuntukkan bagi pengiriman komersial/B2B yang menggunakan kapasitas kontainer penuh (seperti 20ft, 40ft, atau 40ft HC sesuai ketersediaan dan kebutuhan muatan) dengan skema penanganan terkoordinasi hingga tujuan sesuai kesepakatan.',
        'Rincian ukuran kontainer, pelabuhan/gudang asal maupun tujuan, serta cakupan layanan (All-In Door-to-Door atau skema lain yang disepakati) wajib dikonfirmasi secara tertulis bersama tim Marketing sebelum pemesanan kontainer dijalankan.',
      ],
    },
    {
      title: 'Penawaran Tarif, Jadwal, dan Estimasi Waktu',
      items: [
        'Estimasi biaya maupun tarif FCL yang diberikan bersifat penawaran/estimasi awal dan dapat dipengaruhi oleh fluktuasi biaya pelayaran, ukuran kontainer, jenis komoditas, lokasi pengiriman, serta ketentuan yang berlaku saat pemesanan.',
        'Estimasi waktu tempuh (transit time) pelayaran bersifat indikatif dan tidak mengikat secara mutlak karena bergantung pada jadwal kapal (vessel schedule), antrean pelabuhan, proses kepabeanan/pemeriksaan otoritas terkait, kondisi cuaca, dan faktor operasional lainnya.',
      ],
    },
    {
      title: 'Ketentuan Komoditas, Legalitas, dan Lartas',
      items: [
        'Klien wajib menyampaikan informasi yang benar, lengkap, dan akurat mengenai jenis barang, HS/spesifikasi umum, jumlah box/koli, berat, dan nilai barang sebelum proses pemuatan (stuffing) atau pengiriman dilakukan.',
        'Barang terlarang, barang berbahaya tanpa izin resmi, atau komoditas yang melanggar peraturan perundang-undangan di China maupun Indonesia dilarang dikirimkan.',
        'Untuk komoditas yang masuk kategori Larangan dan/atau Pembatasan (Lartas) maupun memerlukan perizinan/persyaratan khusus, klien wajib berkonsultasi terlebih dahulu dengan tim Marketing sebelum barang dikirim ke gudang atau pelabuhan asal. ETH Cargo berhak menolak atau menghentikan pemrosesan apabila barang tidak memenuhi ketentuan atau informasi yang diberikan tidak sesuai fakta.',
      ],
    },
    {
      title: 'Pengemasan (Packaging), Pemuatan (Stuffing), dan Berat Muatan',
      items: [
        'Klien atau supplier bertanggung jawab memastikan barang dikemas dengan aman, layak untuk perjalanan laut jarak jauh, dan terlindungi dari guncangan, tekanan, maupun kelembapan selama pelayaran.',
        'Distribusi penataan barang di dalam kontainer serta batas berat muatan (payload) harus mengikuti standar keselamatan pelayaran dan regulasi yang berlaku. Kerusakan atau selisih akibat pengemasan yang tidak memadai dari pihak pengirim/supplier bukan menjadi tanggung jawab ETH Cargo.',
      ],
    },
    {
      title: 'Pembayaran, Dokumen, dan Alur Konfirmasi',
      items: [
        'Pemesanan slot/kontainer dan jadwal keberangkatan baru diproses setelah rincian kesepakatan, nilai transaksi, dan ketentuan pembayaran dikonfirmasi serta dipenuhi sesuai instruksi tim Marketing ETH Cargo.',
        'Klien wajib menyiapkan dan menyerahkan data/dokumen pendukung yang diperlukan secara tepat waktu agar proses administrasi dan pengiriman tidak terhambat.',
      ],
    },
    {
      title: 'Batasan Tanggung Jawab, Klaim, dan Keadaan Kahar',
      items: [
        'ETH Cargo tidak bertanggung jawab atas keterlambatan, penahanan, atau biaya tambahan yang timbul akibat pemeriksaan/kebijakan otoritas kepabeanan atau instansi berwenang, force majeure (bencana alam, perang, pemogokan, kebijakan pemerintah, gangguan jalur pelayaran), maupun ketidakakuratan data/dokumen yang diberikan klien atau supplier.',
        'Prosedur pengajuan klaim maupun pertanggungan risiko (termasuk ketentuan asuransi muatan bila disepakati) mengacu pada kesepakatan tertulis serta ketentuan operasional yang berlaku.',
      ],
    },
    {
      title: 'Perubahan Ketentuan & Kontak',
      items: [
        'ETH Cargo dapat memperbarui Ketentuan Kargo Laut (FCL) ini sewaktu-waktu sesuai penyesuaian layanan dan regulasi, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Untuk permintaan penawaran FCL, pengecekan komoditas, atau klarifikasi ketentuan, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const lclPolicy: PolicyContent = {
  description: 'Ketentuan pengiriman Kargo Laut LCL China–Indonesia melalui ETH Cargo, termasuk pengukuran muatan, tarif, pengemasan, dan pengajuan klaim.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Ketentuan Kargo Laut (LCL) (Less than Container Load) ini mengatur pelaksanaan layanan pengiriman barang dengan sistem muatan gabungan dalam satu kontainer rute China–Indonesia melalui ETH Cargo, sebagai bagian yang tidak terpisahkan dari Syarat & Ketentuan umum ETH Cargo.',
  sections: [
    {
      title: 'Cakupan Layanan LCL',
      items: [
        'Layanan LCL diperuntukkan bagi pengiriman komersial/B2B dengan volume atau berat yang belum memerlukan satu kontainer penuh, di mana barang digabungkan dengan muatan lain dalam kontainer konsolidasi sesuai ketentuan operasional yang berlaku.',
        'Rincian jenis barang, dimensi/berat/jumlah box (koli), gudang asal maupun tujuan, serta skema penanganan (All-In Door-to-Door atau ketentuan lain yang disepakati) wajib dikonfirmasi secara tertulis bersama tim Marketing sebelum barang dikirim ke gudang asal.',
      ],
    },
    {
      title: 'Penentuan Tarif, Pengukuran, dan Estimasi Waktu',
      items: [
        'Estimasi biaya maupun tarif LCL yang diberikan bersifat indikatif dan mengacu pada pengukuran volume (cubic meter/CBM), berat, jenis komoditas, serta ketentuan yang berlaku saat pemesanan dan dikonfirmasi bersama tim Marketing.',
        'Apabila terdapat perbedaan hasil pengukuran aktual (dimensi, berat, atau jumlah box/koli) di gudang asal/tujuan dengan data yang disampaikan sebelumnya, penyesuaian biaya mengacu pada hasil pengukuran aktual dan kesepakatan dengan tim Marketing.',
        'Estimasi waktu tempuh (transit time) pengiriman laut LCL bersifat perkiraan dan tidak mengikat secara mutlak karena dipengaruhi proses konsolidasi muatan, jadwal pelayaran, proses kepabeanan/pemeriksaan otoritas terkait, kondisi cuaca, dan faktor operasional lainnya.',
      ],
    },
    {
      title: 'Ketentuan Komoditas, Legalitas, dan Lartas',
      items: [
        'Klien wajib memberikan informasi yang benar, lengkap, dan akurat mengenai jenis barang, fungsi/spesifikasi umum, jumlah box/koli, berat, dan nilai barang sebelum pengiriman dilakukan.',
        'Barang terlarang, barang berbahaya tanpa izin resmi, atau komoditas yang melanggar peraturan perundang-undangan di China maupun Indonesia dilarang dikirimkan melalui layanan LCL.',
        'Untuk komoditas tertentu yang masuk kategori Larangan dan/atau Pembatasan (Lartas) maupun memerlukan perizinan/persyaratan khusus, klien wajib berkonsultasi terlebih dahulu dengan tim Marketing sebelum barang dikirim ke gudang asal. ETH Cargo berhak menolak atau menghentikan pemrosesan apabila barang tidak memenuhi ketentuan atau informasi yang disampaikan tidak sesuai fakta.',
      ],
    },
    {
      title: 'Pengemasan (Packaging) & Pelabelan Barang',
      items: [
        'Karena barang dikirim bersama muatan klien lain dalam sistem konsolidasi, klien atau supplier wajib memastikan barang dikemas dengan kuat, rapi, dan aman untuk menahan tumpukan maupun pergerakan selama proses muat-bongkar dan pelayaran.',
        'Setiap box/koli sebaiknya memiliki pengemasan luar yang layak serta penandaan/identitas pengiriman yang jelas sesuai instruksi tim Marketing. Kerusakan atau penyok akibat kemasan awal yang rapuh/tidak memadai dari pihak pengirim/supplier bukan menjadi tanggung jawab ETH Cargo.',
      ],
    },
    {
      title: 'Pembayaran, Konfirmasi, dan Jam Operasional',
      items: [
        'Pemrosesan pengiriman dan penagihan mengikuti ketentuan yang telah dikonfirmasi bersama tim Marketing ETH Cargo.',
        'Klien bertanggung jawab memastikan keakuratan data penerima, alamat pengiriman tujuan, serta kelengkapan informasi muatan yang diserahkan kepada tim kami.',
      ],
    },
    {
      title: 'Batasan Tanggung Jawab, Klaim, dan Keadaan Kahar',
      items: [
        'ETH Cargo tidak bertanggung jawab atas keterlambatan, penahanan, atau biaya tambahan akibat pemeriksaan/kebijakan otoritas kepabeanan atau instansi berwenang, force majeure (bencana alam, perang, pemogokan, kebijakan pemerintah, gangguan jalur pelayaran), maupun ketidakakuratan data/dokumen yang diberikan klien atau supplier.',
        'Prosedur pengajuan klaim maupun pertanggungan risiko (termasuk ketentuan asuransi muatan bila disepakati) mengacu pada kesepakatan tertulis serta ketentuan operasional yang berlaku.',
      ],
    },
    {
      title: 'Perubahan Ketentuan & Kontak',
      items: [
        'ETH Cargo dapat memperbarui Ketentuan Kargo Laut (LCL) ini sewaktu-waktu sesuai penyesuaian layanan dan regulasi, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Untuk permintaan estimasi LCL, pengecekan komoditas, atau klarifikasi ketentuan, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const airCargoPolicy: PolicyContent = {
  description: 'Ketentuan pengiriman Kargo Udara China–Indonesia melalui ETH Cargo, termasuk tarif, berat volumetrik, pengemasan, dan pengajuan klaim.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Ketentuan Kargo Udara ini mengatur pelaksanaan layanan pengiriman barang melalui jalur udara rute China–Indonesia melalui ETH Cargo, sebagai bagian yang tidak terpisahkan dari Syarat & Ketentuan umum ETH Cargo.',
  sections: [
    {
      title: 'Cakupan Layanan Kargo Udara',
      items: [
        'Layanan Kargo Udara ditujukan untuk pengiriman komersial/B2B yang membutuhkan penanganan jalur udara, seperti sampel produk, barang prioritas, atau pengadaan dengan jadwal yang lebih ketat sesuai ketersediaan rute dan layanan.',
        'Rincian jenis barang, berat, dimensi/koli, gudang/bandara asal maupun tujuan, serta skema penanganan (All-In Door-to-Door atau ketentuan lain yang disepakati) wajib dikonfirmasi secara tertulis bersama tim Marketing sebelum barang dikirim ke gudang asal.',
      ],
    },
    {
      title: 'Penentuan Tarif, Berat Volumetrik, dan Estimasi Waktu',
      items: [
        'Estimasi biaya maupun tarif Kargo Udara bersifat indikatif dan dihitung berdasarkan ketentuan berat aktual atau berat volumetrik (mana yang lebih tinggi sesuai aturan perhitungan yang berlaku), jenis komoditas, serta tarif yang berlaku saat pemesanan dan dikonfirmasi bersama tim Marketing.',
        'Apabila terdapat perbedaan hasil pengukuran aktual (dimensi, berat, atau jumlah koli) di gudang asal/tujuan dengan data yang disampaikan sebelumnya, penyesuaian biaya mengacu pada hasil pengukuran aktual dan kesepakatan dengan tim Marketing.',
        'Estimasi waktu pengiriman udara bersifat perkiraan dan tidak mengikat secara mutlak karena bergantung pada ketersediaan flight, proses konsolidasi/keberangkatan, pemeriksaan keamanan penerbangan, proses kepabeanan/instansi terkait, kondisi cuaca, dan faktor operasional lainnya.',
      ],
    },
    {
      title: 'Ketentuan Komoditas, Legalitas, Lartas, dan Keamanan Udara',
      items: [
        'Klien wajib memberikan informasi yang benar, lengkap, dan akurat mengenai jenis barang, fungsi/spesifikasi umum, komposisi/material (termasuk apakah mengandung baterai, cairan, bubuk, magnet, atau zat tertentu), jumlah koli, berat, dan nilai barang sebelum pengiriman dilakukan.',
        'Barang terlarang, barang berbahaya (dangerous goods) tanpa izin atau prosedur resmi yang sesuai standar penerbangan, atau komoditas yang melanggar peraturan perundang-undangan di China maupun Indonesia dilarang dikirimkan.',
        'Untuk komoditas yang masuk kategori Larangan dan/atau Pembatasan (Lartas) maupun memerlukan perizinan/persyaratan khusus, klien wajib berkonsultasi terlebih dahulu dengan tim Marketing sebelum barang dikirim ke gudang asal. ETH Cargo berhak menolak, menahan sementara, atau menghentikan pemrosesan apabila barang tidak memenuhi ketentuan atau informasi yang disampaikan tidak sesuai fakta.',
      ],
    },
    {
      title: 'Pengemasan (Packaging) & Pelabelan Barang',
      items: [
        'Klien atau supplier bertanggung jawab memastikan barang dikemas dengan kuat, aman, dan terlindungi dari benturan, tekanan, maupun perubahan suhu selama penanganan kargo udara.',
        'Setiap koli sebaiknya memiliki kemasan luar yang layak serta penandaan/identitas pengiriman yang jelas sesuai instruksi tim Marketing. Kerusakan atau kebocoran akibat kemasan awal yang tidak memadai dari pihak pengirim/supplier bukan menjadi tanggung jawab ETH Cargo.',
      ],
    },
    {
      title: 'Pembayaran, Konfirmasi, dan Jam Operasional',
      items: [
        'Pemrosesan pengiriman dan penagihan mengikuti ketentuan yang telah dikonfirmasi bersama tim Marketing ETH Cargo.',
        'Klien bertanggung jawab memastikan keakuratan data penerima, alamat pengiriman tujuan, serta kelengkapan informasi muatan yang diserahkan kepada tim kami.',
      ],
    },
    {
      title: 'Batasan Tanggung Jawab, Klaim, dan Keadaan Kahar',
      items: [
        'ETH Cargo tidak bertanggung jawab atas keterlambatan, penahanan, penolakan flight, atau biaya tambahan akibat pemeriksaan/kebijakan otoritas kepabeanan atau instansi berwenang, force majeure (bencana alam, perang, pemogokan, kebijakan pemerintah, gangguan jadwal penerbangan), maupun ketidakakuratan data/dokumen yang diberikan klien atau supplier.',
        'Prosedur pengajuan klaim maupun pertanggungan risiko (termasuk ketentuan asuransi muatan bila disepakati) mengacu pada kesepakatan tertulis serta ketentuan operasional yang berlaku.',
      ],
    },
    {
      title: 'Perubahan Ketentuan & Kontak',
      items: [
        'ETH Cargo dapat memperbarui Ketentuan Kargo Udara ini sewaktu-waktu sesuai penyesuaian layanan dan regulasi, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Untuk permintaan estimasi Kargo Udara, pengecekan komoditas, atau klarifikasi ketentuan, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const sourcingPolicy: PolicyContent = {
  description: 'Ketentuan layanan sourcing ETH Cargo untuk pencarian produk dan supplier di China, termasuk referensi harga, pemesanan, dan pemeriksaan barang.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Ketentuan Sourcing ini mengatur pelaksanaan layanan pencarian produk, penelusuran supplier, dan pendampingan pengadaan barang dari China melalui ETH Cargo, sebagai bagian yang tidak terpisahkan dari Syarat & Ketentuan umum ETH Cargo.',
  sections: [
    {
      title: 'Ruang Lingkup Layanan Sourcing',
      items: [
        'Layanan Sourcing mencakup bantuan penelusuran referensi produk dan supplier dari marketplace China (seperti 1688, Taobao, Tmall, Alibaba, AliExpress) maupun jaringan penyedia di China sesuai spesifikasi yang diajukan klien.',
        'ETH Cargo berperan sebagai mitra fasilitator pengadaan dan koordinasi transaksi/pengiriman, bukan sebagai produsen atau pemilik merek atas produk yang dipesan.',
        'Cakupan permintaan (mulai dari pencarian supplier, konfirmasi spesifikasi/varian, negosiasi awal, hingga penggabungan dengan layanan Transfer RMB dan pengiriman kargo) wajib disepakati terlebih dahulu bersama tim Marketing ETH Cargo.',
      ],
    },
    {
      title: 'Informasi Referensi Katalog, Harga, dan Kurs',
      items: [
        'Tampilan pencarian produk maupun informasi harga yang diakses melalui fitur pencarian pada situs web merupakan data referensi awal dari marketplace terkait dan dapat berubah sewaktu-waktu mengikuti kebijakan penjual/supplier, stok, kuantitas pembelian (MOQ), maupun biaya pengiriman domestik di China.',
        'Konversi kurs RMB, biaya layanan pengadaan, serta total estimasi biaya pengiriman ke Indonesia wajib dikonfirmasi secara tertulis bersama tim Marketing sebelum pembayaran atau pemesanan diproses.',
      ],
    },
    {
      title: 'Ketentuan Komoditas, Legalitas, dan Lartas',
      items: [
        'Klien atau supplier bertanggung jawab memastikan barang dikemas dengan kuat, aman, dan terlindungi dari benturan, tekanan, maupun perubahan suhu selama penanganan kargo udara.',
        'Setiap koli sebaiknya memiliki kemasan luar yang layak serta penandaan/identitas pengiriman yang jelas sesuai instruksi tim Marketing. Kerusakan atau kebocoran akibat kemasan awal yang tidak memadai dari pihak pengirim/supplier bukan menjadi tanggung jawab ETH Cargo.',
      ],
    },
    {
      title: 'Konfirmasi Pesanan, Pembayaran, dan Perubahan',
      items: [
        'Pemesanan kepada supplier baru dijalankan setelah rincian item (varian, ukuran, warna, kuantitas, dan kemasan), total biaya, serta pembayaran dikonfirmasi dan diselesaikan oleh klien sesuai instruksi tim Marketing ETH Cargo.',
        'Setelah pesanan dikonfirmasi dan diteruskan ke supplier, perubahan spesifikasi, pembatalan, atau pengembalian dana (refund) tunduk sepenuhnya pada kebijakan masing-masing supplier atau marketplace terkait dan tidak dapat dijamin secara sepihak oleh ETH Cargo.',
      ],
    },
    {
      title: 'Pemeriksaan Barang, Kualitas, dan Batasan Tanggung Jawab',
      items: [
        'Pengecekan yang dilakukan di gudang asal bersifat pemeriksaan fisik luar secara umum (seperti kecocokan jumlah box/koli atau kondisi kemasan luar sesuai kesepakatan), bukan uji fungsi teknis mendalam atau sertifikasi laboratorium produk.',
        'Kualitas internal barang, kesesuaian fungsi teknis, garansi pabrikan, maupun cacat produksi bawaan dari supplier merupakan tanggung jawab pihak supplier/produsen asal. Klien disarankan meminta sampel atau spesifikasi tertulis yang rinci sebelum melakukan pemesanan dalam jumlah besar.',
        'ETH Cargo tidak bertanggung jawab atas keterlambatan produksi dari pihak supplier, perubahan stok mendadak, atau kerugian akibat informasi spesifikasi awal yang kurang lengkap dari klien.',
      ],
    },
    {
      title: 'Perubahan Ketentuan & Kontak',
      items: [
        'ETH Cargo dapat memperbarui Ketentuan Sourcing ini sewaktu-waktu sesuai penyesuaian layanan dan regulasi yang berlaku, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Untuk mengajukan kebutuhan sourcing, mengecek kelayakan komoditas, atau berkonsultasi mengenai supplier China, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const transferRmbPolicy: PolicyContent = {
  description: 'Ketentuan layanan Transfer RMB ETH Cargo, termasuk kurs referensi, verifikasi penerima, jam operasional, dan pengembalian dana.',
  updatedAt: '24 SEP 2026',
  updatedAtIso: '2026-09-24',
  intro: 'Ketentuan Transfer RMB ini mengatur pelaksanaan layanan penyaluran pembayaran mata uang Renminbi (RMB/CNY) ke rekening bank atau akun pembayaran tujuan di China melalui ETH Cargo, sebagai bagian yang tidak terpisahkan dari Syarat & Ketentuan umum ETH Cargo.',
  sections: [
    {
      title: 'Ruang Lingkup Layanan Transfer RMB',
      items: [
        'Layanan Transfer RMB diperuntukkan bagi pembayaran transaksi perdagangan/pengadaan barang bisnis yang sah kepada supplier, pabrik, atau mitra usaha di China (baik melalui transfer rekening bank China maupun kanal pembayaran resmi yang didukung sesuai ketersediaan operasional).',
        'Klien dapat menggunakan layanan Transfer RMB bersamaan dengan layanan pengiriman kargo maupun secara terpisah sesuai kesepakatan dengan tim Marketing ETH Cargo.',
      ],
    },
    {
      title: 'Kurs Referensi, Penetapan Nilai Tukar, dan Biaya',
      items: [
        'Nilai kurs RMB yang tercantum pada situs web maupun fitur kalkulator merupakan kurs referensi yang diperbarui secara berkala (tidak real-time) dan hanya bersifat simulasi awal.',
        'Nilai kurs transaksi yang mengikat serta rincian biaya administrasi (jika ada) wajib dikonfirmasi secara tertulis bersama tim Marketing ETH Cargo sebelum klien melakukan transfer dana Rupiah (IDR).',
        'Nilai tukar yang dikonfirmasi memiliki batas waktu berlaku sesuai informasi dari tim Marketing; apabila transfer dana Rupiah melewati batas waktu tersebut, kurs dapat disesuaikan kembali mengikuti nilai tukar yang berlaku saat dana diterima.',
      ],
    },
    {
      title: 'Prosedur Pengajuan, Verifikasi Data Penerima, dan Jam Operasional',
      items: [
        'Untuk mengajukan transfer RMB, klien wajib menyampaikan data penerima secara lengkap dan akurat, meliputi nama penerima, nomor rekening/akun tujuan, nama bank/platform penerima, nominal RMB, serta keterangan tujuan pembayaran atau referensi invoice/order.',
        'Pemrosesan transfer RMB dilakukan pada hari yang sama sesuai jam operasional ETH Cargo setelah dana Rupiah dari klien masuk penuh (terverifikasi) dan seluruh data penerima dinyatakan lengkap. Permintaan atau pelunasan yang diterima di luar jam operasional atau pada hari libur operasional/perbankan terkait akan diproses pada hari kerja berikutnya.',
        'Klien bertanggung jawab penuh atas kebenaran data rekening atau akun penerima yang diserahkan. ETH Cargo tidak bertanggung jawab atas salah kirim atau keterlambatan penerimaan akibat kesalahan input data nomor rekening, nama penerima, maupun akun tujuan dari pihak klien.',
      ],
    },
    {
      title: 'Kepatuhan Transaksi & Hak Penolakan',
      items: [
        'Klien menyatakan dan menjamin bahwa dana yang ditransfer berasal dari sumber yang sah dan ditujukan untuk transaksi komersial/pembelian barang yang tidak melanggar hukum maupun regulasi keuangan di Indonesia maupun China.',
        'ETH Cargo berhak meminta informasi atau dokumen pendukung transaksi (seperti invoice, rincian pesanan, atau bukti percakapan dengan supplier) guna keperluan verifikasi kepatuhan internal.',
        'ETH Cargo berhak menunda, menahan sementara, atau menolak memproses transaksi apabila ditemukan indikasi pelanggaran hukum, data penerima yang tidak valid, atau ketidaksesuaian dengan kebijakan operasional perusahaan.',
      ],
    },
    {
      title: 'Pembatalan, Pengembalian Dana (Refund), dan Kendala Akun Penerima',
      items: [
        'Transaksi transfer RMB yang telah diproses dan diteruskan ke rekening atau akun penerima tidak dapat dibatalkan maupun ditarik kembali secara sepihak oleh ETH Cargo.',
        'Apabila dana gagal diteruskan atau dikembalikan oleh sistem perbankan/platform penerima akibat pembatasan limit akun penerima, akun dibekukan, atau data penerima tidak aktif, penanganan serta penyesuaian pengembalian dana (jika berlaku) mengikuti hasil verifikasi dan kebijakan penyelesaian dari tim Marketing ETH Cargo.',
      ],
    },
    {
      title: 'Batasan Tanggung Jawab & Keadaan Kahar',
      items: [
        'ETH Cargo menjalankan penyaluran dana secara terkelola sesuai instruksi yang telah dikonfirmasi, namun tidak bertanggung jawab atas perselisihan komersial antara klien dan supplier (seperti ketidaksesuaian spesifikasi barang, keterlambatan produksi, atau wanprestasi supplier), maupun gangguan sistem perbankan/platform pembayaran pihak ketiga dan keadaan kahar (force majeure).',
      ],
    },
    {
      title: 'Perubahan Ketentuan & Kontak',
      items: [
        'ETH Cargo dapat memperbarui Ketentuan Transfer RMB ini sewaktu-waktu sesuai penyesuaian layanan, kebijakan perbankan/platform pembayaran, dan regulasi yang berlaku, dengan tanggal pembaruan tercantum di bagian atas halaman.',
        'Untuk konfirmasi kurs berlaku, pengecekan metode penerima, atau pengajuan transaksi Transfer RMB, silakan hubungi tim Marketing ETH Cargo atau kirim email ke ethcargo@hotmail.com.',
      ],
    },
  ],
}

const policyContent = new Map([
  [generalTermsSlug, generalTerms],
  ['privacy-policy', privacyPolicy],
  ['fcl-policy', fclPolicy],
  ['lcl-policy', lclPolicy],
  ['air-cargo-policy', airCargoPolicy],
  ['sourcing-policy', sourcingPolicy],
  ['transfer-rmb-policy', transferRmbPolicy],
])

export function getPolicyContent(slug: string) {
  return policyContent.get(slug)
}