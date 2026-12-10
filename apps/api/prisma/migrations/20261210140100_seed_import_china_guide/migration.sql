-- Snapshot of the live guide on 2026-12-10. This is not an Article.
-- Reapplying this seed must never overwrite an editor's published or draft data.
BEGIN;

INSERT INTO "ArticleTag" ("id", "name", "normalizedName", "slug")
SELECT seed.id, seed.name, seed.normalized_name, seed.slug
FROM (VALUES
    ('b36eb897-5679-4ded-9aea-435683ec8850'::uuid, 'FCL Cargo', 'fcl cargo', 'fcl-cargo'),
    ('53a00659-3580-41c5-be12-fbbe7059f608'::uuid, 'Sea Freight', 'sea freight', 'sea-freight')
) AS seed(id, name, normalized_name, slug)
WHERE NOT EXISTS (SELECT 1 FROM "EditorialPage" WHERE "key" = 'IMPORT_CHINA_GUIDE')
ON CONFLICT DO NOTHING;

INSERT INTO "EditorialPage" ("key", "published", "version", "revision", "publishedAt", "updatedAt")
SELECT 'IMPORT_CHINA_GUIDE',
$guide${
  "eyebrow": "Dokumentasi Impor",
  "title": "Cara Import Barang dari China ke Indonesia untuk Bisnis",
  "intro": "Pelajari tahapan mudah dan transparan proses pengiriman kargo All-In Door-to-Door bersama ETH Cargo. Mulai dari pemilihan supplier, pengiriman gudang transit China, pengurusan bea cukai, hingga barang tiba di alamat Anda di Indonesia.",
  "keyPoints": [
    "Cara import barang dari China terdiri dari menentukan produk, memilih supplier, menyepakati harga, mengirim ke gudang transit, memilih kargo udara atau laut, lalu mengurus dokumen impor sampai barang tiba.",
    "Kargo udara dihitung berdasarkan berat (kg), sedangkan kargo laut berdasarkan volume (CBM = P × L × T dalam cm / 1.000.000). Estimasi waktu dapat berubah sesuai jadwal dan proses pengiriman.",
    "Barang larangan atau pembatasan (lartas) perlu dicek izin dan ketentuan resminya sebelum dipesan, bukan setelah barang dikirim.",
    "Biaya impor mencakup harga barang, ongkir lokal China, biaya transfer, ongkos kirim, serta pajak dan bea yang perlu diverifikasi ke sumber resmi.",
    "Layanan forwarder dapat membantu mengurus pembelian, pembayaran RMB, pengiriman, dan dokumen dalam satu pintu."
  ],
  "faq": {
    "title": "FAQ",
    "subtitle": "Panduan Import China",
    "description": "Jawaban ringkas tentang cara memulai impor, dokumen, layanan All-In, estimasi pengiriman, dan keamanan kargo bersama ETH Cargo.",
    "items": [
      {
        "question": "Bagaimana cara memulai proses impor barang dari China melalui ETH Cargo?",
        "answerHtml": "<p>Sangat mudah! Anda cukup berkonsultasi mengenai produk yang ingin diimpor, mengirimkan link produk atau detail supplier dari China, lalu tim kami akan membantu proses pengadaan, perhitungan estimasi tarif, hingga pengiriman barang langsung ke alamat Anda di Indonesia</p>"
      },
      {
        "question": "Dokumen apa saja yang saya butuhkan untuk mulai mengimpor?",
        "answerHtml": "<p>Untuk layanan All-In Door-to-Door ETH Cargo, Anda tidak memerlukan izin impor yang rumit. Cukup sediakan informasi detail barang (nama produk, foto/link, dimensi, dan jumlah) serta alamat tujuan pengiriman di Indonesia.</p>"
      },
      {
        "question": "Apa keunggulan sistem pengiriman All-In Door-to-Door dibandingkan layanan reguler?",
        "answerHtml": "<p>Sistem All-In berarti seluruh biaya pengiriman internasional, penanganan bea cukai (customs clearance), pajak impor, hingga ongkos kirim lokal ke alamat Anda sudah termasuk dalam satu harga transparan. Anda tidak perlu mengurus birokrasi kepabeanan yang rumit.</p>"
      },
      {
        "question": "Berapa lama estimasi waktu pengiriman dari China ke Indonesia?",
        "answerHtml": "<p>Waktu transit bervariasi tergantung moda transportasi yang Anda pilih. Pengiriman via Kargo Laut (Sea Freight) memakan waktu sekitar 28–35 hari, sedangkan pengiriman via Kargo Udara (Air Freight) jauh lebih cepat yaitu sekitar 7–12 hari.</p>"
      },
      {
        "question": "Apakah barang saya dijamin aman selama proses pengiriman?",
        "answerHtml": "<p>Ya, setiap kargo ditangani secara profesional oleh tim berpengalaman dengan standar pengemasan (repacking) yang aman, serta dilengkapi opsi perlindungan asuransi pengiriman untuk memberikan ketenangan bagi bisnis Anda.</p>"
      }
    ]
  },
  "seoTitle": "Cara Import Barang dari China: Langkah Lengkap | ETH Cargo",
  "seoDescription": "Langkah impor barang dari China ke Indonesia: pilih supplier, kode marking, kirim ke gudang, kargo, hingga dokumen impor. Baca panduannya.",
  "seoKeywords": [
    "cara import barang dari china"
  ],
  "structuredTitle": "Panduan Lengkap Cara Import Barang dari China",
  "structuredDescription": "Panduan lengkap proses impor, pemilihan metode pengiriman, dokumen, dan pemantauan kargo bersama ETH Cargo."
}$guide$::jsonb || jsonb_build_object(
    'bodyHtml', $body$<p> Banyak bisnis tertarik mengimpor dari China karena pilihan produk dan pemasoknya sangat luas, tetapi begitu masuk, pertanyaan praktis langsung bermunculan. Bagaimana cara memilih supplier? Bagaimana membayarnya jika tidak punya rekening di China? Barang dikirim lewat udara atau laut? Dokumen apa yang harus ada? Dan berapa total biayanya? </p>
<p> Panduan ini membahas seluruh alurnya dari sudut pandang bisnis: mulai dari persiapan, tujuh langkah proses, pertimbangan biaya udara dan laut, komponen biaya, kesalahan yang sering terjadi, sampai cara memilih forwarder. Anda bisa membacanya berurutan atau langsung melompat ke bagian yang dibutuhkan. </p>
<h2 id="persiapan-impor">Apa yang Perlu Disiapkan Sebelum Import dari China?</h2>
<p>Sebelum memesan, siapkan tiga hal berikut ini:</p>
<ol><li>Kejelasan produk yang akan diimpor.</li><li>Anggaran total, bukan hanya harga barang dari supplier.</li><li>Kepastian bahwa barang tersebut boleh diimpor.</li></ol>
<p>Sebagian barang termasuk larangan atau pembatasan (lartas) yang memerlukan izin khusus dan aturannya bisa berubah.</p>
<h3 id="barang-boleh-diimpor">Pastikan Barang Boleh Diimpor</h3>
<p> Lartas adalah barang yang dilarang atau dibatasi masuk ke Indonesia dan memerlukan izin tertentu. Kategori yang biasa perlu perhatian ekstra antara lain kosmetik, makanan, obat, dan elektronik yang membutuhkan izin. Karena ketentuannya dapat berubah, cek ke sumber resmi seperti Bea Cukai dan Kementerian Perdagangan, lalu konsultasikan dengan tim forwarder sebelum barang dipesan. Pembahasan lengkapnya ada di artikel tentang barang lartas. </p>
<h3 id="data-pesanan">Siapkan Data Dasar Pesanan</h3>
<p> Catat jenis barang, perkiraan jumlah, berat, tanggal tiba, dan alamat tujuan di Indonesia. Data ini membantu forwarder mengarahkan moda kirim yang masuk akal dan menghindari kejutan di tengah proses. Bila bisnis Anda berbadan usaha (PT/CV), siapkan juga informasi perusahaan karena dokumen impor selalu terkait dengan identitas pihak yang mengimpor. </p>
<h3 id="peran-tiap-pihak">Pahami Peran Tiap Pihak</h3>
<p>Dalam satu pengiriman biasanya ada:</p>
<ul><li>Supplier di China.</li><li>Penyedia jasa pembayaran, jika Anda tidak punya rekening RMB.</li><li>Gudang transit.</li><li>Perusahaan angkutan.</li><li>Pengurus dokumen impor di Indonesia.</li></ul>
<p> Forwarder biasanya membantu mengoordinasikan sebagian atau seluruh peran ini. Namun, konfirmasi bagian pekerjaan dan biaya yang termasuk dalam layanannya agar tidak ada tanggung jawab yang terlewat. </p>
<h2 id="langkah-impor">7 Langkah Cara Import Barang dari China</h2>
<p> Secara umum, impor dari China berjalan dalam tujuh langkah berurutan: tentukan produk, cari supplier, negosiasi harga, bayar, kirim ke gudang transit, pilih moda kargo, lalu urus dokumen dan terima barang di Indonesia. Melewatkan satu langkah biasanya menimbulkan biaya atau keterlambatan di langkah berikutnya. </p>
<h3 id="tentukan-produk" data-toc-label="Tentukan Produk dan Cek Ketentuannya">1. Tentukan Produk dan Cek Ketentuannya</h3>
<p> Tentukan jenis barang secara spesifik, lalu cari klasifikasinya dalam HS Code. Kode ini dipakai untuk menentukan aturan impor dan bea masuk yang berlaku, sehingga kesalahan klasifikasi bisa berdampak pada biaya maupun proses di kepabeanan. Jika barang Anda masuk kategori yang dibatasi, konsultasikan ke tim ETH Cargo sebelum pesanan dibuat. Pastikan juga produk tidak melanggar merek dagang atau hak kekayaan intelektual pihak lain. </p>
<h3 id="nilai-supplier" data-toc-label="Cari dan Nilai Supplier">2. Cari dan Nilai Supplier</h3>
<p> Supplier bisa ditemukan di platform perdagangan China seperti 1688, Alibaba, atau Taobao, atau melalui pameran dagang dan rekomendasi rekan bisnis. Jangan memilih hanya dari harga terendah; bandingkan kualitas penawaran, pastikan alamat dan ukuran toko, minta foto atau video barang, dan pesan sampel sebelum membeli dalam jumlah besar. </p>
<p> Waspadai tanda bahaya yang umum, misalnya supplier yang menolak memberi detail produk, mendesak Anda untuk segera membayar, atau meminta pembayaran ke rekening yang tidak sesuai identitas nama usahanya. Perhatikan juga biaya di luar harga barang, terutama biaya kirim dan retur, agar transaksi lebih aman. </p>
<h3 id="sepakat-supplier" data-toc-label="Sepakati Harga, MOQ, dan Syarat dengan Supplier">3. Sepakati Harga, MOQ, dan Syarat dengan Supplier</h3>
<p> Catat dengan jelas harga satuan, jumlah minimum order (MOQ), waktu produksi, spesifikasi barang, dan aturan pengemasan. Kesepakatan tertulis, misalnya lewat chat atau pesanan di platform, menjadi pegangan bila ada selisih di kemudian hari. </p>
<p> Tanyakan juga siapa yang menyerahkan barang. Istilah dagang (Incoterms) seperti EXW atau FOB menentukan siapa yang menanggung biaya dan risiko di tiap tahap, dari pabrik sampai pelabuhan. Minta supplier menyiapkan commercial invoice dan packing list yang sesuai isi barang, karena keduanya dibutuhkan saat pengurusan dokumen. </p>
<h3 id="bayar-supplier" data-toc-label="Bayar Supplier dalam RMB">4. Bayar Supplier dalam RMB</h3>
<p> Supplier China umumnya meminta pembayaran dalam RMB (yuan). Bagi bisnis yang tidak punya rekening di China, jasa transfer RMB menjadi jalan keluar. Anda mengirim dana rupiah, lalu penyedia jasa meneruskan dana ke rekening supplier. Ada dua hal yang perlu diperhatikan. Pertama, kurs memengaruhi total biaya, jadi tanyakan kurs yang berlaku ke tim sebelum membayar. Kedua, tanggung jawab penyedia jasa berhenti saat dana masuk ke rekening penerima, sehingga risiko sengketa pembelian tetap perlu diantisipasi sejak awal. </p>
<p>Pembayaran hanya dilakukan ke rekening yang tertera di invoice resmi penyedia jasa. Detail alurnya ada di panduan bayar supplier China tanpa rekening RMB.</p>
<h3 id="gudang-china" data-toc-label="Kirim Barang ke Gudang Transit di China">5. Kirim Barang ke Gudang Transit di China</h3>
<p> Minta supplier mengirim barang ke gudang transit, misalnya gudang ETH Cargo di Guangzhou. Setiap paket wajib diberi kode marking agar barang dikenali dan tidak tertukar dengan milik pelanggan lain. Format kode unik harus sesuai instruksi dari forwarder, jadi pastikan Anda memberikan format yang benar kepada supplier. </p>
<p> Di gudang, barang diterima dan dicek kuantitas serta kondisi luarnya. Perlu dipahami bahwa pengecekan ini tidak sama dengan pengujian kualitas atau fungsi produk. Jika barang dari banyak supplier perlu digabung, gudang transit memungkinkan konsolidasi sebelum dikirim ke Indonesia. </p>
<h3 id="pilih-moda" data-toc-label="Pilih Moda: Udara atau Laut">6. Pilih Moda: Udara atau Laut</h3>
<p> Pilihan moda memengaruhi biaya, waktu tiba, dan cara penghitungan tagihan. Barang mendesak dan berukuran kecil biasanya lebih cocok lewat udara, sedangkan barang besar atau dalam jumlah banyak lebih ekonomis lewat laut. Perbandingannya dibahas di bagian berikutnya. Untuk gambaran tarif terbaru, konsultasikan dengan tim ETH Cargo. </p>
<h3 id="dokumen-dan-terima" data-toc-label="Urus Dokumen Impor dan Terima Barang">7. Urus Dokumen Impor dan Terima Barang</h3>
<p> Dokumen yang umumnya terlibat adalah commercial invoice, packing list, dokumen pengangkutan (bill of lading untuk laut atau airway bill untuk udara), dan PIB (Pemberitahuan Impor Barang) yang diajukan ke Bea Cukai. Forwarder dapat membantu mengurus dokumen impor sesuai nama perusahaannya, tetapi cakupan layanan tersebut sebaiknya dikonfirmasi per pengiriman. </p>
<p> Setelah dokumen selesai, barang tiba di gudang di Jakarta dan diantar ke alamat tujuan. Untuk kargo air door-to-door, pengiriman bisa dilanjutkan melalui ekspedisi pilihan pelanggan. Alamat, dokumen, pajak, dan biaya lain sebaiknya dicek kembali ke sumber resmi. Ringkasannya ada di dokumen impor dan HS Code. </p>
<h2 id="pilih-kargo">Kargo Udara atau Kargo Laut: Mana yang Cocok?</h2>
<p> Kargo udara cocok untuk barang yang dibutuhkan cepat atau berukuran kecil, sedangkan kargo laut lebih sesuai untuk volume besar yang tidak mendesak. Pilihan terbaik bergantung pada urgensi, ukuran barang, dan anggaran Anda. Keduanya sama-sama bisa dipakai bergantian sesuai kebutuhan tiap pesanan. </p>
<table><thead><tr><th scope="col">Keterangan</th><th scope="col">Kargo Udara</th><th scope="col">Kargo Laut</th></tr></thead><tbody><tr><th scope="row">Dasar hitung</th><td>Berat (kg) × tarif per kg</td><td>CBM × tarif per CBM</td></tr><tr><th scope="row">Estimasi Guangzhou–Jakarta</th><td>7–12 hari kerja</td><td>35–55 hari kerja</td></tr><tr><th scope="row">Cocok untuk</th><td>Barang mendesak atau volume kecil</td><td>Volume besar, tidak mendesak</td></tr><tr><th scope="row">Kode marking</th><td>Format udara (AIR)</td><td>Format laut (SEA)</td></tr></tbody></table>
<p>Estimasi di atas dapat berubah mengikuti kebijakan pemerintah dan kondisi pengiriman. Untuk tarif terbaru, hubungi tim marketing ETH Cargo karena tarif tidak tetap.</p>
<h3 id="kargo-laut" data-toc-label="Kargo Laut untuk Volume Besar">Kargo Laut: Untuk Volume Besar dan Tidak Mendesak</h3>
<p> Kargo laut dihitung berdasarkan volume dalam CBM, sehingga efisien untuk barang yang banyak atau besar dan tidak harus tiba cepat. Bila banyak paket atau pesanan Anda cukup panjang, jalur ini sering menjadi pilihan masuk akal. Lihat layanan kargo laut China ke Jakarta untuk ketentuan lengkapnya. </p>
<h3 id="kargo-udara" data-toc-label="Kargo Udara untuk Barang Mendesak">Kargo Udara: Untuk Barang Mendesak atau Volume Kecil</h3>
<p> Kargo udara dihitung berdasarkan berat dan lebih cepat tiba. Jalur ini cocok untuk sampel, barang pengecekan yang mendesak, atau stok yang hampir habis. Jika volume barang besar tetapi ringan, berat volumetrik dapat dipakai sebagai dasar tagihan bila nilainya lebih besar dari berat aktual. Lihat layanan kargo udara China ke Jakarta untuk ketentuan lengkapnya. </p>
<h2 id="biaya-impor">Komponen Biaya Import dari China yang Perlu Dihitung</h2>
<p> Biaya impor tidak hanya angka kirim. Komponen utamanya adalah harga barang, ongkir lokal di China, biaya transfer atau fee jasa, ongkos kirim udara atau laut, serta pajak dan bea yang perlu diverifikasi ke sumber resmi. Menghitung semuanya sejak awal mencegah selisih antara anggaran dan tagihan akhir. Komponen yang umumnya muncul: </p>
<ol><li>Harga barang dari supplier, dalam kurs lalu dikonversi ke rupiah.</li><li>Ongkir lokal China, yaitu biaya kirim dari supplier ke gudang transit.</li><li>Biaya transfer atau fee jasa, bila memakai jasa transfer RMB atau jasa beli.</li><li>Ongkos kirim internasional, dihitung per kg (udara) atau per CBM (laut).</li><li>Pajak dan bea masuk, yang besarannya bergantung pada kategori barang dan ketentuan yang berlaku. Jangan berasumsi nilainya; verifikasi ke sumber resmi atau tim forwarder.</li><li>Biaya tambahan, misalnya sewa gudang jika barang menginap melewati batas waktu, atau packing kayu untuk elektronik atau barang pecah belah.</li></ol>
<h3 id="hitung-cbm">Cara Menghitung Volume (CBM)</h3>
<p> CBM diperoleh dari panjang × lebar × tinggi (dalam cm) dibagi 1.000.000. Sebagai contoh ilustrasi: satu karton berukuran 50 × 40 × 30 cm memiliki volume 60.000 cm³, atau 0,06 CBM. Jika Anda mengirim 20 karton yang sama, total volumenya 1,2 CBM. Angka ini kemudian dikalikan tarif per CBM yang berlaku saat pengiriman. </p>
<p> Ukuran kemasan sangat memengaruhi tagihan, jadi minta supplier mencantumkan dimensi per karton di packing list. Langkah perhitungan yang lebih rinci ada di cara hitung CBM. Kalkulator di situs tersedia untuk membantu estimasi, bukan harga final. </p>
<h2 id="kesalahan-impor">Kesalahan Umum Saat Import dari China</h2>
<p> Kesalahan yang paling sering terjadi adalah tidak mengecek status barang sebelum memesan, memilih supplier hanya dari harga, lupa memberi kode marking, dan hanya menghitung ongkos kirim tanpa komponen biaya lain. Semuanya bisa dicegah dengan persiapan di awal. </p>
<ul><li>Tidak mengecek barang lebih dulu. Barang bisa tertahan atau ditolak jika ternyata memerlukan izin khusus.</li><li>Memilih supplier tanpa verifikasi. Harga murah tidak berarti aman; risiko supplier bermasalah tidak dijamin oleh forwarder.</li><li>Kode marking tidak terpasang. Paket tanpa kode sulit dikenali di gudang dan bisa memperlambat proses.</li><li>Dimensi kemasan tidak dicatat. Tagihan laut bergantung pada volume, jadi kemasan yang besar namun ringan menambah biaya.</li><li>Anggaran hanya mencakup harga barang. Ongkir lokal, kurs, pajak, dan biaya tambahan sering terlupa.</li><li>Membayar ke rekening yang tidak resmi. Pastikan pembayaran hanya ke rekening di invoice resmi dan kepada pihak yang mengatasnamakan penyedia jasa.</li></ul>
<h2 id="jasa-forwarder">Kapan Sebaiknya Memakai Jasa Forwarder?</h2>
<p> Forwarder sebaiknya dipertimbangkan bila bisnis Anda mengimpor secara rutin, tidak punya rekening RMB, belum berpengalaman dengan dokumen impor, atau ingin satu pihak yang mengoordinasikan pengiriman dari gudang China sampai alamat tujuan. Untuk impor sesekali dalam jumlah sangat kecil, proses mandiri mungkin masih memungkinkan. </p>
<p> Saat memilih forwarder, bandingkan hal-hal yang bisa diverifikasi: kejelasan rumus biaya, syarat dan batas tanggung jawab yang tertulis, ketersediaan gudang transit di China, serta kejelasan cakupan layanan dokumen. Tanyakan juga apakah harga yang ditawarkan sudah mencakup pajak dan bea, karena di situlah sering muncul perbedaan antara perkiraan dan tagihan akhir. </p>
<h2 id="impor-satu-pintu">Impor dari China Lebih Terkendali dengan Satu Pintu di ETH Cargo</h2>
<p>Cara import barang dari China sebenarnya bisa dipetakan menjadi langkah yang jelas, asalkan setiap tahap ada yang mengurus.</p>
<p> ETH Cargo adalah forwarder China–Indonesia yang menerima barang di gudang Guangzhou, mengurus pengiriman udara atau laut beserta dokumen impornya, dan mengirimkannya ke Jakarta. Bila diperlukan, kami juga membantu pembelian barang dan pembayaran supplier dalam RMB. </p>
<p>Konsultasi gratis kebutuhan impor bisnis Anda dengan tim CS ETH Cargo sekarang juga!</p>
<p>Tarif, estimasi waktu, dan ketentuan dapat berubah. Verifikasi ke tim ETH Cargo dan sumber resmi sebelum mengambil keputusan.</p>$body$,
    'tagIds', (
        SELECT coalesce(jsonb_agg(tag."id" ORDER BY array_position(ARRAY['fcl-cargo','sea-freight'], tag."slug")), '[]'::jsonb)
        FROM "ArticleTag" tag WHERE tag."slug" IN ('fcl-cargo', 'sea-freight')
    )
), 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
ON CONFLICT ("key") DO NOTHING;

COMMIT;
