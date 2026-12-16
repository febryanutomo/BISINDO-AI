# BISINDO AI

Aplikasi web pengenal alfabet BISINDO lewat webcam (dalam pengembangan).

## Menjalankan (VS Code, terminal)

Windows (PowerShell):

    py -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe app.py

macOS / Linux:

    python3 -m venv .venv
    .venv/bin/python -m pip install -r requirements.txt
    .venv/bin/python app.py

Buka http://127.0.0.1:5000 di Google Chrome. Hentikan server dengan Ctrl+C.

## Status
- [x] Kerangka Flask, layout, dan landing page
- [x] Terjemah: kamera dan deteksi tangan (butuh internet untuk memuat MediaPipe)
- [x] Susun Kata: mode uji dengan ketik manual, riwayat disimpan di browser
- [x] Belajar: A-Z, pencarian, navigasi (gambar referensi sementara, sumber dan izin belum dipastikan)
- [x] Tentang
- [x] Model statis percobaan (24 huruf diam): notebook 02 (latih) dan 03 (ekspor), dipasang di Terjemah
- [ ] Model dinamis (J dan R), alat rekam /record, kelas 'bukan huruf'

## Menambah foto referensi (halaman Belajar)
1. Taruh satu foto per huruf di `static/images/letters/`, bernama `A.jpg` sampai `Z.jpg`
   (boleh juga .jpeg, .png, .webp).
2. Tulis sumber foto pada `imageSource` di `static/data/letters.json`.
3. Penjelasan gerakan diisi pada `description` di file yang sama.
4. Muat ulang halaman.

Hanya pakai foto BISINDO (bukan ASL) yang sumber dan lisensinya jelas.

## Memasang model AI (halaman Terjemah)
1. Jalankan notebook `notebooks/02_...` lalu `03_ekspor_model_web.ipynb` di Colab.
2. Unduh `model_statis_web.json` dari Drive, ganti nama menjadi `model.json`.
3. Taruh di `static/models/static_model/model.json`, lalu muat ulang halaman Terjemah.
Tanpa berkas itu, halaman menampilkan "Model AI belum dimuat" dan tidak menampilkan huruf.
