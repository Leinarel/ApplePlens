# Kebijakan Keamanan

## Model keamanan

- Tidak ada server aplikasi. Aturan akses ditegakkan di database lewat Row Level Security (RLS) Supabase, bukan di browser. Browser tidak bisa melewati aturan itu, walaupun kodenya diubah.
- Browser hanya memegang kunci publik (anon). Kunci service_role tidak boleh ada di kode klien. Fungsi hapus akun berjalan di database dan hanya bisa dipanggil oleh pengguna yang sedang masuk.
- Setiap baris dibatasi. Hanya pemilik yang bisa mengubah papan, pin, isi papan, riwayat pencarian, dan notifikasinya. Pin dari akun privat hanya bisa dibaca pemiliknya.
- Nama pengguna dikunci setelah akun dibuat (trigger di database), sehingga alamat login sintetis tidak bisa dibajak dengan mengganti nama pengguna.

## Validasi masukan

- Setiap masukan divalidasi dua kali: di browser untuk umpan balik cepat, dan di database lewat CHECK constraint. Yang dicek mencakup panjang teks, format nama pengguna, kategori, rasio gambar, dan tautan http atau https.
- Isi berkas diperiksa dari tanda byte awalnya (magic bytes), bukan dari nama atau tipe MIME yang dikirim browser. Foto ditolak jika isinya bukan JPG, PNG, WEBP, atau GIF. Banner video ditolak jika isinya bukan MP4, MOV, atau WEBM.
- Nama berkas di penyimpanan dibentuk oleh aplikasi dari id pengguna dan id acak, bukan dari nama berkas yang diunggah.
- Pencarian hanya menerima huruf, angka, spasi, garis bawah, dan tanda hubung. Tanda khusus filter ditolak sebelum mencapai database.

## Perlindungan XSS dan injeksi

- Semua data pengguna ditampilkan lewat textContent, bukan innerHTML. Tidak ada HTML dari masukan pengguna yang dirender.
- Tautan dari pengguna diperiksa dengan safeHref sebelum dipakai. Hanya skema http dan https yang diizinkan.
- Content-Security-Policy di index.html membatasi skrip hanya dari domain yang sama, memblokir objek, base URI, dan form ke luar, serta membatasi media jarak jauh ke Supabase dan host video banner.
- Nilai filter REST dikirim lewat URLSearchParams, sehingga karakter khusus tidak mengubah struktur permintaan.

## Hal yang perlu diketahui

- Sesi Supabase disimpan di localStorage agar tetap masuk setelah halaman dimuat ulang. Akun tersimpan untuk fitur berganti akun juga menyimpan sesi di perangkat. Risikonya: skrip yang berhasil disisipkan bisa membaca sesi itu. Karena itu CSP dan aturan render aman wajib dijaga.
- Kolom profil (nama, nama pengguna, bio, serta tautan foto dan banner) tetap bisa dibaca lewat API publik, seperti di kebanyakan layanan. Aplikasi menyembunyikan konten akun privat, tetapi siapa pun yang memakai kunci publik secara langsung masih bisa membaca kolom profil. Jangan menaruh data rahasia di profil.
- Mengganti kata sandi belum mencabut sesi di perangkat lain. Atur masa berlaku sesi di pengaturan Supabase Auth sesuai kebutuhan.
- Pembatas laju login memakai pengaturan bawaan Supabase Auth.
- Batas ukuran berkas di browser hanya tampilan. Batas yang berlaku tetap batas bucket dan paket Supabase.

## Melaporkan kerentanan

Jika menemukan celah keamanan, jangan membukanya di issue publik. Kirim laporan secara privat kepada pemilik repositori, dengan langkah untuk mengulang masalahnya.
