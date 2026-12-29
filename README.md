# Pint

Pint adalah aplikasi inspirasi visual bergaya Pinterest dengan tampilan hitam dan putih. Versi ini sederhana: cukup HTML, CSS, dan JavaScript di browser, dengan SQL untuk Supabase sebagai backend (akun, database, dan penyimpanan). Tidak ada server Node.

## Fitur

- Daftar dan masuk dengan nama pengguna dan kata sandi, memakai Supabase Auth.
- Beranda "Untuk Anda" dengan tata letak mosaik, filter kategori, dan urutan yang menyesuaikan suka, simpan, dan pencarian Anda.
- Cari pin dengan riwayat pencarian dan baris "Ide-ide buat Anda".
- Buat pin dari galeri (JPG, PNG, WEBP, atau GIF) dengan judul, deskripsi, kategori, tautan, dan papan tujuan.
- Halaman pin dengan menu "•••": suka, simpan ke papan, bagikan, unduh gambar, lihat profil pembuat, dan hapus pin sendiri.
- Papan dan kolase (maksimal 9 pin per kolase).
- Disimpan: tab Pin, Papan, dan Kolase, dengan kolom pencarian.
- Profil sendiri dengan banner foto atau video, foto profil dari galeri, bio, dan visibilitas privat.
- Profil publik: pin pengguna lain, atau pemberitahuan jika akun disembunyikan.
- Kotak masuk: notifikasi suka dan simpan, serta pengingat pencarian.
- Cari: banner video inspirasi di bawah hasil dan ide-ide yang disarankan.
- Akun Anda: beralih dan menambahkan akun di perangkat, edit profil, visibilitas, tema (ikuti sistem, terang, gelap), notifikasi, ekspor data (JSON), hapus akun, ganti kata sandi, dan halaman bantuan.
- Animasi saat scroll, dan menghormati pengaturan "kurangi gerakan" di perangkat.

## Struktur

    index.html                 halaman utama (satu halaman aplikasi)
    css/app.css                seluruh gaya, tema terang dan gelap
    js/main.js                 router dan alur awal
    js/api.js                  pemilih mode: Supabase, atau demo di browser
    js/backend-supabase.js     akun, basis data, dan penyimpanan lewat REST Supabase
    js/config.js               URL dan kunci publik Supabase, serta batas unggah
    js/ui.js, js/widgets.js    utilitas tampilan dan komponen bersama
    js/shared/api.js           router API untuk demo dan Supabase
    js/shared/                 aturan, logika bisnis, kriptografi, dan penyimpanan demo
    js/views/                  layar aplikasi dan formulir
    sql/schema.sql             tabel, RLS, bucket penyimpanan, dan fungsi Supabase
    tests/core.test.js         pengujian otomatis
    package.json               skrip npm start dan npm test

## Mode demo (tanpa Supabase)

Mode demo menyimpan data di browser (IndexedDB). Cocok untuk mencoba tampilan dan alurnya.

    npm start

Lalu buka http://localhost:8080. Mode demo aktif selama js/config.js belum diisi. Batas unggah di mode demo 25 MB.

## Menghubungkan Supabase

1. Buat proyek baru di supabase.com.
2. Buka Authentication, lalu Providers, lalu Email, dan matikan "Confirm email". Akun Pint memakai alamat sintetis (nama-pengguna@pint.local), jadi tidak ada email konfirmasi yang bisa dikirim.
3. Buka SQL Editor, tempel seluruh isi sql/schema.sql, lalu jalankan.
4. Buka Project Settings, lalu API. Salin Project URL dan anon public key.
5. Isi js/config.js:

       supabaseUrl: "https://xxxx.supabase.co",
       supabaseAnonKey: "kunci-anon-publik-anda",

6. Unggah seluruh folder ke hosting statis (Netlify, Vercel, Cloudflare Pages, atau GitHub Pages). Tidak perlu server.

Hanya kunci publik (anon) yang boleh masuk ke browser. Kunci service_role tidak boleh dipasang di kode klien mana pun.

## Batas unggah

Batas default 80 GB per berkas, diatur di dua tempat dan harus sama: maxUploadMb di js/config.js (81920) dan file_size_limit di sql/schema.sql (85899345920 byte).

Untuk tanpa batas dari aplikasi, isi maxUploadMb dengan 0 di js/config.js, lalu jalankan di SQL Editor:

    update storage.buckets set file_size_limit = null where id in ('pin-media', 'profil-media');

Batas nyata tetap mengikuti paket Supabase Anda, karena Supabase membatasi ukuran berkas per paket. Cek angka terbarunya di dokumentasi Supabase Storage.

Foto dan video diunggah langsung dari browser ke Supabase Storage dengan indikator progres, sehingga berkas besar tidak dimuat seluruhnya ke memori. Video banner sebaiknya MP4 (H.264) agar bisa diputar di semua browser.

## Pengujian

    npm test

Pengujian mencakup aturan media dan pengecekan isi berkas, batas ukuran, privasi akun privat, pembuatan permintaan REST dan pesan galat database, alur masuk dan sesi, unggah banner ke Storage, serta alur pin, suka, simpan, dan notifikasi di mode demo.

## Catatan

- Lupa kata sandi belum tersedia, karena akun memakai nama pengguna dan bukan email. Reset dilakukan manual lewat dashboard Supabase.
- Mengganti kata sandi belum mencabut sesi di perangkat lain.
- Nama pengguna tidak bisa diubah setelah akun dibuat, karena dipakai sebagai dasar alamat login.

## Lisensi

MIT. Lihat LICENSE.md.
