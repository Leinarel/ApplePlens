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
- Profil sendiri dengan foto atau video untuk foto profil dan banner, bio, serta visibilitas privat.
- Profil publik: pin pengguna lain, atau pemberitahuan jika akun disembunyikan.
- Kotak masuk: notifikasi suka dan simpan, serta pengingat pencarian.
- Cari: banner video inspirasi tepat di bawah kolom cari, sebelum kategori ide.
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
       maxUploadMb: 0,

6. Unggah seluruh folder ke hosting statis (Netlify, Vercel, Cloudflare Pages, atau GitHub Pages). Tidak perlu server.

Hanya kunci publik (anon) yang boleh masuk ke browser. Kunci service_role tidak boleh dipasang di kode klien mana pun.

## Ukuran dan jenis media

Untuk menghapus batas ukuran yang dikonfigurasi Pint, isi `maxUploadMb` dengan `0` di `js/config.js` dan jalankan SQL ini di Supabase SQL Editor:

    alter table public.users
      add column if not exists avatar_kind text check (avatar_kind in ('image', 'video'));

    update storage.buckets
    set file_size_limit = null,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
    where id = 'profil-media';

    update storage.buckets
    set file_size_limit = null,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    where id = 'pin-media';

Foto dan video profil maupun banner mendukung JPG, PNG, WEBP, GIF, MP4, MOV, dan WEBM. Batas maksimum paket Supabase dan kuota penyimpanan tetap berlaku; `NULL` menghapus batas bucket buatan aplikasi, bukan batas layanan Supabase. Mode demo lokal tetap dibatasi 25 MB per berkas karena data disimpan di browser.

## Pengujian

    npm test

Pengujian mencakup aturan media dan pengecekan isi berkas, batas ukuran, privasi akun privat, pembuatan permintaan REST dan pesan galat database, alur masuk dan sesi, unggah banner ke Storage, serta alur pin, suka, simpan, dan notifikasi di mode demo.

## Catatan

- Lupa kata sandi belum tersedia, karena akun memakai nama pengguna dan bukan email. Reset dilakukan manual lewat dashboard Supabase.
- Mengganti kata sandi belum mencabut sesi di perangkat lain.
- Nama pengguna tidak bisa diubah setelah akun dibuat, karena dipakai sebagai dasar alamat login.

## Lisensi

MIT. Lihat LICENSE.md.
