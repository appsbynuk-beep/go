# GO Manager — Sistem Manajemen Group Order

Website Group Order lengkap. Ada **halaman GO publik** untuk member (lihat produk, order, upload bukti bayar, cek status) dan **dashboard admin** untuk mengelola order, pembayaran DP/pelunasan, member, produk, pengiriman, serta rekap keuangan dengan export Excel/CSV.

**Tanpa dependency.** Cukup Node.js 22.5 atau lebih baru, karena database memakai SQLite bawaan Node. Tidak perlu `npm install`.

---

## Menjalankan

```bash
cd go-manager
export ADMIN_USERNAME=admin              # opsional
export ADMIN_PASSWORD=passwordRahasia    # opsional (kalau kosong, dibuat acak & tampil di terminal)
npm start
```

- Halaman GO (untuk member): http://localhost:3000
- Dashboard admin: http://localhost:3000/admin

Mau coba dengan data contoh dulu? Jalankan `npm run demo` sekali sebelum `npm start` (hanya bisa di database yang masih kosong). Data contoh bisa dihapus dari dashboard.

Untuk tes otomatis (37 pengecekan, termasuk perhitungan keuangan), jalankan server di database kosong lalu:
```bash
BASE=http://localhost:3000 ADMIN_PASSWORD=passwordRahasia npm test
```

---

## Deploy ke Cloudflare (gratis, direkomendasikan)

Versi Cloudflare ada di folder `worker/` dan `wrangler.jsonc`:
- halaman web dilayani sebagai static assets,
- database, foto produk, dan bukti bayar disimpan di **Durable Object SQLite** (paket gratis: penyimpanan 5 GB),
- logika bisnisnya sama persis dengan versi Node (`core/logic.js`).

**Lewat dashboard (tanpa install apa pun):**
1. Upload isi folder ini ke repository GitHub (boleh private).
2. Cloudflare → **Workers & Pages → Create → Import a repository** → pilih repo → **Deploy** (setelan bawaan sudah benar: deploy command `npx wrangler deploy`).
3. Buka Worker **go-manager → Settings → Variables and Secrets → Add**: tipe **Secret**, nama `ADMIN_PASSWORD`, isi password admin yang kuat. (Opsional: `ADMIN_USERNAME`, default `admin`.)
4. Buka `https://go-manager.<akun-kamu>.workers.dev/admin`, login, isi Pengaturan. Selesai ♡

**Lewat terminal:** `npx wrangler login` → `npx wrangler deploy` → `npx wrangler secret put ADMIN_PASSWORD`.

Catatan:
- Akun admin dibuat saat login pertama dari secret di atas. Setelah itu ganti password dari Admin → Pengaturan (mengubah secret tidak mengubah password yang sudah ada).
- Domain sendiri: Worker → Settings → Domains & Routes → Add → Custom domain.
- Backup: Rekap & Keuangan → Export Excel secara berkala.
- Coba versi Cloudflare di komputer sendiri tanpa akun: `ADMIN_PASSWORD=rahasia123 npm run cf:local` → http://localhost:8787 (tambahkan `SEED_DEMO=1` untuk data contoh).

## Deploy online (server Node biasa)

Butuh hosting yang menjalankan Node.js **dan** punya penyimpanan permanen. Semua data (database + foto + bukti bayar) ada di satu folder `data/`.

| Layanan | Cara singkat |
|---|---|
| **Railway** | Deploy repo / folder ini (Dockerfile sudah ada) → tambah **Volume** di `/app/data` → isi variable `ADMIN_USERNAME`, `ADMIN_PASSWORD`. |
| **Render** | New Web Service → Docker → tambah **Persistent Disk** di `/app/data` → isi environment variable yang sama. |
| **VPS** | Install Node 22, jalankan `npm start` dengan pm2/systemd, pasang Nginx + HTTPS. |

| Variable | Fungsi | Default |
|---|---|---|
| `PORT` | Port server | `3000` |
| `DATA_DIR` | Folder database & upload | `./data` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Akun admin pertama | `admin` / acak |
| `COOKIE_SECURE` | Isi `1` kalau HTTPS tanpa reverse proxy | otomatis |
| `GO_TIMEZONE` | Zona waktu untuk deadline & rekap | `Asia/Jakarta` |

Backup: salin folder `data/` secara berkala.

### Mengaktifkan pelacakan resi otomatis (opsional)
1. Daftar akun di **rajaongkir.com** (Komerce), lalu salin API key **Shipping Cost**.
2. Buka **Admin → Pengaturan**, tempel di kolom *API key pelacakan resi*, lalu simpan.
3. Saat mengisi pengiriman, pilih kurir dari daftar (JNE, J&T Express, SiCepat, AnterAja, POS Indonesia, Ninja Xpress, Lion Parcel, TIKI, ID Express, SAP, Wahana, REX, Sentral Cargo).

Riwayat paket diambil langsung dari kurir dan disimpan sementara selama 20 menit supaya kuota API hemat. Tanpa API key, halaman Cek Resi tetap menampilkan update dari admin dan tautan ke cekresi.com. API key tidak pernah ditampilkan ke member.

---

## Fitur

**Halaman GO publik (member, tanpa login)**
- Nama GO, banner, deskripsi, dan 3 langkah cara order.
- Daftar produk dengan harga, variasi, deadline (hitung mundur), sisa kuota, estimasi tiba, status, dan tombol **Order Now**.
- Form order: beberapa produk sekaligus, pilih variasi, atur jumlah, total otomatis, plus link/bukti order dan catatan (opsional). Ada halaman periksa sebelum kirim.
- Setelah order: **Order ID otomatis**, tombol Copy, info pembayaran, dan tombol kabari admin via WhatsApp.
- **Cek pesanan** dengan Order ID + 4 digit terakhir nomor WA: lihat status, sisa tagihan, riwayat bayar, resi, dan timeline.
- **Upload bukti bayar** (DP / pelunasan) dari halaman cek pesanan. Masuk sebagai "menunggu konfirmasi".
- **Cek resi:** member memasukkan nomor resi untuk melihat status paket, estimasi tiba, dan riwayat dari kurir (nama penerima disamarkan).

**Dashboard admin (wajib login)**
- **Dashboard:** total order, member, produk, transaksi, pemasukan, belum lunas, pengeluaran, profit bersih (+ estimasi), status order, status pembayaran, pembayaran yang perlu dikonfirmasi, order terbaru, dan deadline terdekat.
- **Order:** cari dan filter (status, pembayaran, produk, tanggal) dengan pagination. Detail order berisi ubah status, catat pembayaran, update pengiriman, riwayat, dan WA member. Order bisa dibuat, diedit (total dihitung ulang), dan dihapus dengan konfirmasi.
- **Pembayaran:** konfirmasi atau tolak bukti dari member, catat DP/pelunasan (tombol cepat 50% / sisa), metode, tanggal, dan bukti. Sisa tagihan dihitung otomatis dan pembayaran tidak bisa melebihi tagihan.
- **Member:** database otomatis dari setiap order, total order/transaksi/dibayar/sisa, riwayat pembelian & pembayaran, alamat, dan catatan.
- **Produk:** foto, harga jual, modal per item, variasi (boleh beda harga), kuota, deadline, estimasi tiba, status Open/Closed/Sold out, dan catatan.
- **Pengiriman:** kurir, nomor resi, status kirim, estimasi tiba, dan catatan update yang terlihat oleh member. Ada tombol **Lacak resi** di detail order dan halaman Pengiriman. Kalau kurir menyatakan paket sudah diterima, bisa ditandai "Diterima" dengan sekali klik.
- **Rekap & Keuangan:** filter semua waktu / per bulan / rentang tanggal + per produk. Tersedia ringkasan bulanan, semua order, per produk (termasuk per variasi), per member, pembayaran, lunas vs belum, dan pengeluaran (modal, ongkir internasional, ongkir domestik, biaya tambahan). **Export Excel** (semua sheet) atau **CSV**.
- **Pengaturan:** nama GO, tagline, deskripsi, banner, WA admin, info pembayaran, S&K, prefix Order ID, dan ganti username/password.
- **Tampilan scrapbook kawaii bertema burgundy:** aksen soft blue, pink, dan kuning, kertas grid, washi tape, kartu produk gaya polaroid, sticky notes di dashboard, serta logo & maskot fox/bunny Kittysun GO.
- **Logo & QRIS:** logo sebaris (header, hero, login) dan gambar QRIS bisa diganti di Admin → Pengaturan. QRIS tampil ke member di halaman sukses order & saat upload bukti bayar (bisa diperbesar & disimpan).
- **Animasi lucu:** hero muncul bertahap, maskot melayang, bintang berkelip, kartu muncul saat di-scroll, angka dashboard menghitung naik, confetti saat order terkirim, lonceng bergoyang saat ada notifikasi. Otomatis mati bila perangkat memakai pengaturan "kurangi gerakan".
- **Promo & Konten** (menu baru):
  - **Voucher diskon:** persen (dengan batas maksimal) atau nominal, minimal belanja, kuota, periode berlaku, opsi 1x per member, aktif/nonaktif. Member memasukkan kode di form order; potongan dihitung ulang di server dan masuk ke total, nota, dan rekap ("Diskon voucher"). Voucher yang sudah terpakai tidak bisa dihapus (cukup dinonaktifkan) supaya rekap tetap benar. Admin juga bisa mengisi kode voucher saat membuat/mengedit order.
  - **Testimoni:** hanya member dengan order berstatus Arrived/Completed yang bisa mengirim (rating, cerita, foto opsional) lewat Cek Pesanan, 1 testimoni per order. Masuk sebagai "Menunggu"; admin memilih Tampilkan / Sembunyikan / Hapus. Di halaman GO hanya tampil nama depan.
  - **Pengumuman + hitung mundur:** banner info di halaman GO. Kalau tanggal hitung mundur dikosongkan, otomatis menghitung ke deadline produk open terdekat.
  - **FAQ & template pesan:** atur daftar tanya-jawab (tampil di halaman GO, menu FAQ di footer) dan template WA pengingat tagihan.
- **Pengingat tagihan:** dari Pembayaran atau Dashboard → daftar member yang belum lunas, tombol **Kirim** membuka WhatsApp dengan pesan berisi sisa tagihan + link cek pesanan, lalu otomatis tercatat "sudah diingatkan". Ada tombol salin pesan dan filter "Belum diingatkan".
- **Nota / invoice:** member bisa membuka nota di halaman sukses order & Cek Pesanan; admin dari detail order. Bisa dicetak atau disimpan sebagai PDF (lewat dialog print browser).
- **Notifikasi** order & pembayaran baru (lonceng + toast, cek otomatis setiap 20 detik).

**Otomatis**
- Total order = subtotal produk − diskon voucher + ongkir ke member + biaya tambahan.
- Status bayar Lunas / Sebagian / Belum bayar dari pembayaran terkonfirmasi. Order otomatis menjadi **Paid** saat lunas.
- Pengiriman "Dikirim" otomatis mengubah order menjadi **Shipped**, dan "Diterima" menjadi **Arrived**.
- Produk Open otomatis tampil Closed setelah deadline dan Sold out saat kuota habis. Kuota dicek di server agar tidak oversell.
- **Profit bersih** = pemasukan − (modal produk + ongkir internasional + ongkir domestik + biaya tambahan + lainnya). **Estimasi profit** = total transaksi − total pengeluaran. Order Cancelled tidak dihitung.
- Modal dihitung dari "modal per item" × qty terjual. Catat juga pembayaran ke seller sebagai pengeluaran "Modal produk" **hanya** jika tidak mengisi modal per item, supaya tidak terhitung dua kali.

**Keamanan**
- Password di-hash (scrypt). Sesi memakai cookie HttpOnly + SameSite, ada proteksi CSRF, dan batas percobaan login.
- Member tidak bisa mengakses API/admin. Bukti bayar & bukti order hanya bisa dibuka admin.
- Upload dicek dari isi file (JPG/PNG/WEBP, maks 5 MB), nama file diacak, dan ada header keamanan + Content-Security-Policy.
- Produk/member yang sudah punya order tidak bisa dihapus, supaya rekap tetap benar.

---

## Struktur

```
go-manager/
├── core/
│   ├── logic.js        # SEMUA aturan bisnis & perhitungan (order, bayar, rekap)
│   └── demo-data.js    # data contoh (npm run demo)
├── server/
│   ├── server.js       # HTTP server, login admin, upload, file privat
│   ├── store-sqlite.js # penyimpanan SQLite (transaksi atomik)
│   └── multipart.js    # parser upload
├── public/
│   ├── index.html      # halaman GO publik
│   ├── admin.html      # dashboard admin
│   ├── css/            # app.css, public.css, admin.css
│   └── js/             # ui.js, public.js, admin.js, xlsx.js (export Excel)
├── scripts/            # seed-demo.js, test-api.js
└── Dockerfile
```
