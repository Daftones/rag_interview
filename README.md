# Interview Lab — RAG Technical Interview

Prototype penelitian dan aplikasi latihan wawancara Junior Software Developer (Python/OOP, SQL, Web). Python 3.11 atau 3.12 direkomendasikan. Jalankan dari folder proyek. Tidak perlu API key untuk evaluasi retrieval; internet diperlukan untuk pengumpulan dokumentasi dan unduhan embedding model pertama kali.

## 1. Instalasi Windows (CMD)

```bat
py -3.11 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Jika Python 3.11 tidak ada, cek `py -0p` dan gunakan versi 3.12 yang tersedia. Pada PowerShell gunakan `.\.venv\Scripts\Activate.ps1` atau gunakan CMD. CPU bisa digunakan; model embedding dan PyTorch memerlukan ruang penyimpanan serta waktu unduh. Jika instalasi PyTorch bermasalah, gunakan instruksi resmi https://pytorch.org/get-started/locally/ sesuai perangkat.

## 2. Korpus

```bat
python collect.py
```

Manifest `data/sources.tsv` memuat 40 halaman dokumentasi resmi (14 Python, 13 PostgreSQL, 13 MDN) dan tiga query asli berbahasa Indonesia per halaman. `data/corpus.jsonl` berisi hasil pengunduhan teks, URL, hash, waktu pengumpulan, dan catatan lisensi. Teks korpus belum dibundel. Jika URL gagal, periksa `data/collection_report.json`, benahi koneksi atau URL yang setara, lalu jalankan ulang. `--refresh` memperbarui seluruh snapshot; jangan gunakan di tengah perbandingan. Simpan snapshot dan manifest sebagai bahan reproduksi. Dokumentasi Python 3.13 dan PostgreSQL 17 dipilih agar versi utama tetap; MDN tidak dikunci ke commit sehingga hash snapshot penting. Hormati lisensi dan atribusi masing-masing sumber.

## 3. Review label evaluasi (disarankan)

```bat
python prepare_labels.py
```

File `data/review_labels.jsonl` berisi 40 validation dan 80 test queries dengan seed 42. Setiap query awal memiliki satu dokumen target. Baca halaman sumber dan tandai semua dokumen relevan yang ditemukan dalam korpus; edit `relevant_doc_ids`. Pastikan pertanyaan memang dapat dijawab dari dokumen, hindari duplikat/parafrasa terlalu dekat antar split. Untuk penelitian formal, tambahkan anotasi evidence span, label relevansi dari penilai independen, dan query lintas topik. Simpan test set tanpa dipakai untuk memilih parameter. Ini qrels pilot, bukan benchmark tervalidasi ahli; Recall@K dengan satu label sama dengan Hit Rate@K. Query dan label tidak dimasukkan ke indeks. Halaman yang sama boleh menjadi sumber untuk beberapa query; split dilakukan pada query, bukan dokumen.

## 4. Eksperimen retrieval

```bat
python evaluate.py --labels data/review_labels.jsonl --device cpu
```

Jika belum review label, `python evaluate.py --device cpu` menjalankan pilot langsung. 3 retrieval × 3 chunking = 9 konfigurasi pada K=5. Pilihan lain:

```bat
python evaluate.py --methods bm25 dense --device cpu
python evaluate.py --k 3 5 10 --device cpu
```

Perintah terakhir mengganti hasil eksperimen sebelumnya. Salin folder `artifacts` sebelum menjalankan pengaturan baru. Jangan memilih metode berdasarkan hasil test dari beberapa run. Untuk eksperimen formal, tetapkan grid sejak awal. Default ukuran 256 token, overlap 32 fixed/recursive, semantic tanpa overlap, threshold cosine 0.80; recursive overlap dapat lebih kecil agar ukuran chunk tidak melebihi batas. Semantic menggunakan cosine unit teks bersebelahan dan bukan metode clustering global. Tokenizer E5 dipakai pada semua metode; dense menggunakan prefix `query:` dan `passage:` serta normalisasi. BM25 Okapi menggunakan k1=1.5 dan b=0.75, tanpa stemming/terjemahan. Hybrid memakai RRF konstanta 60 dan kandidat 50 per metode (atau K jika lebih besar). Exact dense cosine dengan NumPy dipilih karena korpus kecil; FAISS tidak diperlukan.

Evaluasi retrieval berjalan tanpa filter topik agar seluruh korpus menjadi kandidat. Aplikasi membatasi pencarian berdasarkan topik yang dipilih user; ini perbedaan yang disengaja. Untuk mengklaim performa aplikasi secara menyeluruh, evaluasi filter topik dan alur percakapan secara terpisah. Karena korpus Inggris dan query Indonesia, hasil mengukur tugas lintas bahasa, sehingga BM25 bisa dirugikan. Sebagai eksperimen tambahan, buat versi query bahasa Inggris yang ditinjau manusia dan jalankan perbandingan terpisah.

Relevansi pilot diukur pada dokumen sumber, dengan ranking chunk: hanya satu kredit per dokumen relevan dalam top K chunk. Precision = dokumen relevan unik / K; recall = dokumen relevan unik yang ditemukan / jumlah dokumen relevan; MRR = reciprocal rank hasil relevan pertama; nDCG biner dengan penalti duplikasi. Ini bukan precision/recall evidence-level. Latency mencakup encoding query dan pencarian, tidak mencakup indexing, download atau generasi LLM. Perbandingan waktu diukur setelah warm-up; hardware, versi library, dan parameter dicatat.

`artifacts/validation_results.csv`: seluruh konfigurasi, urut berdasarkan Recall, MRR, nDCG, K dan tie-break tetap. `test_results.csv`: hasil holdout pemenang dan baseline BM25+fixed bila tersedia. `per_query_results.csv`: ranking dokumen/chunk dan metrik per query. `chunk_statistics.csv`: ukuran chunk dan waktu indexing. `best_config.json`: konfigurasi terpilih dan hash data/index. `chunks_*.jsonl`, `vectors_*.npy`: indeks yang dipakai aplikasi. Tidak ada angka hasil eksperimen fiktif.

## 5. Aplikasi chatbot

Frontend memakai Tailwind CSS dengan stylesheet produksi yang sudah dibundel di `web/tailwind.css`. Untuk membangun ulang stylesheet setelah mengubah kelas UI, jalankan `npm install` lalu `npm run build:css` dari folder proyek. Proses build tidak diperlukan untuk menjalankan aplikasi jika stylesheet hasil build sudah tersedia.

```bat
copy .env.example .env
notepad .env
```

Isi API key OpenAI dan model yang tersedia pada akun API Anda. API key dari https://platform.openai.com/api-keys (billing API terpisah dari ChatGPT). Jangan memasukkan key di frontend atau commit. Default `gpt-4o-mini` dapat diganti.

```bat
python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Buka http://127.0.0.1:8000. Dokumentasi API di http://127.0.0.1:8000/docs. Pilih topik, level, jumlah pertanyaan. Aplikasi membaca konfigurasi terpilih otomatis, memeriksa hash snapshot dan index, lalu menggunakannya untuk retrieval. Pertanyaan dihasilkan dari konteks; evaluasi menggunakan konteks pertanyaan yang sama. Feedback menyertakan referensi, rubrik (40 konsep, 30 kelengkapan, 20 contoh, 10 kejelasan), kekuatan jawaban, dan area pengembangan. Ringkasan performa hanya menggunakan hasil evaluasi yang tersedia; skor adalah estimasi latihan oleh LLM, bukan ukuran kompetensi tervalidasi. Antarmuka mendukung jeda/lanjutkan, mengakhiri dan memulai ulang sesi, serta meninjau jawaban pada ringkasan. Sesi bersifat sementara di memori (2 jam, maksimal 200), tanpa akun; riwayat UI juga hanya tersedia selama halaman tetap terbuka. Restart menghapus sesi sebelumnya. Aplikasi hanya ditujukan untuk prototipe lokal; jangan expose ke internet tanpa auth, rate limit, privacy review, dan pengamanan tambahan. API mengirim jawaban dan konteks ke penyedia LLM; jangan memasukkan informasi pribadi.

## 6. Evaluasi generation opsional

```bat
python generation_eval.py --limit 15
```

Membandingkan RAG pemenang dan tanpa RAG pada subset test yang tetap, menggunakan model yang sama. Memanggil API berbayar dua kali per query. `generation_human_eval.csv` memuat pasangan jawaban dengan urutan acak, isi skor 0–4 untuk correctness, relevance, completeness (0 gagal; 1 buruk; 2 sebagian; 3 baik dengan kekurangan kecil; 4 baik tanpa kekurangan penting). Penilai bisa melihat apakah jawaban mencantumkan sumber sehingga blinding tidak sempurna. `generation_raw.json` berisi mapping variant serta konteks untuk audit faithfulness manual. Nilai faithfulness hanya untuk jawaban RAG: tandai klaim faktual yang didukung konteks, bagi dengan jumlah klaim faktual; gunakan penilai manusia. Tidak ada skor RAGAS otomatis dalam versi ini. Uji juga feedback pada jawaban benar/sebagian/salah dan pertanyaan lanjutan secara terpisah untuk evaluasi aplikasi.

## 7. Test lokal

```bat
python -m pytest -q
```

Unit test menguji 9 kombinasi dengan tokenizer/encoder tiruan, perhitungan metrik, label, ekstraksi contoh HTML dan alur API dengan LLM tiruan. Test ini bukan hasil eksperimen model asli. Jalankan `python collect.py` dan `python evaluate.py` untuk hasil aktual, lalu validasi integrasi API dengan key sendiri. 

## Referensi
- Python tutorial: https://docs.python.org/3.13/tutorial/
- PostgreSQL 17 tutorial: https://www.postgresql.org/docs/17/tutorial.html
- MDN JavaScript: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide
- Multilingual E5 Small: https://huggingface.co/intfloat/multilingual-e5-small
- Responses API: https://developers.openai.com/api/docs/guides/text
