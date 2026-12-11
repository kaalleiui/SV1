# Breakdown Adegan: Pelari Maraton Berhenti 421 Kali

**Format**: Shorts 9:16, animasi stickman 3D (Three.js) · **Bahasa**: ID · **Narasi**: 99 kata, 3,0 kata/dtk, ±33 dtk · **Adegan**: 22 (rata-rata 4,5 kata, 1,5 dtk) · **Adegan terpanjang**: 2,7 dtk

Karakter utama sudah preset, jadi di dokumen ini hanya disebut "pelari itu" atau "pria ini". Tidak ada teks overlay, subtitle, timestamp, atau thought bubble di layar. Satu-satunya angka di frame adalah benda di dunia 3D (jam digital gerbang, papan kilometer, jam tangan). Durasi memakai estimasi 3,0 kata/dtk. Ganti dengan timing audio voiceover asli setelah jadi.

---

## 1. Aset yang dibuat (Three.js)

Satuan 1 unit = 1 meter. Sumbu: x ke kanan (pagar kanan), y ke atas, z searah lari. Titik 0 tiap adegan adalah posisi berdiri pelari itu, kecuali ditulis lain.

### Environment

| ID | Aset | Bentuk di Three.js | Ukuran | Adegan |
| --- | --- | --- | --- | --- |
| E1 | Jalan lomba | Plane aspal abu #5B5F66 + garis tepi putih, tile 40 m yang di-loop | 8 × 40 (x -4 sampai +4) | semua luar ruang |
| E2 | Trotoar dan barikade | Box membulat + barikade besi (instanced 30) di x ±4,2 | trotoar lebar 2, barikade tinggi 1,1 | 01-18 |
| E3 | Gerbang start/finish tiup | Dua tabung + busur setengah torus, bisa mengempis (scale Y 1 → 0,1) dan melipat | lebar 9, tinggi 5 | 04, 05, 13, 15 |
| E4 | Jam digital gerbang | Box + panel 7-segmen (CanvasTexture), merah emissive, menampilkan 07:00:00 | 3 × 0,9 di y 4,2 | 05, 13 |
| E5 | Garis start/finish + pita | Strip kotak-kotak hitam putih di jalan + pita merah (plane tipis) | 8 × 0,6 | 04, 13, 15, 18 |
| E6 | Kerucut penanda 100 m | Cone oranye + strip putih, instanced 60 dengan jarak visual 2 m (dipadatkan, memudar ke kabut) | tinggi 0,45 | 01, 02, 06-14 |
| E7 | Papan kilometer | Tiang + papan persegi, angka "7" besar (texture) | 0,8 × 0,8 di y 1,5 | 14 |
| E8 | Latar kota | Pohon bulat (instanced 24), gedung blok bertekstur jendela di x ≥ 10, 6 tiang lampu jalan (lampu emissive) | pohon 5, gedung 8-20 | semua luar ruang |
| E9 | Langit | Kubah gradasi + matahari/bulan + awan datar, 4 preset (P1-P4) dan animasi time-lapse | radius 200 | semua |
| E10 | Area finish malam | Meja panitia, 3 kursi lipat, tribun 3 tingkat kosong, tumpukan kardus, sampah gelas plastik (instanced 40), lampu sorot portable | meja 1,6 × 0,7 × 0,75 | 16-22 |
| E11 | Bus peserta | Box membulat + roda silinder, lampu belakang emissive | 8 × 2,5 × 3 | 16 |

### Props

| ID | Aset | Bentuk di Three.js | Ukuran | Adegan |
| --- | --- | --- | --- | --- |
| P1 | Bungkus nasi padang tertutup | Rounded box kertas coklat + lipatan segitiga + karet (torus) | 0,2 × 0,12 × 0,16 | 07, 20, 21 |
| P2 | Bungkus terbuka + isi | Kertas terbuka; nasi (setengah sphere #F6F1E4), rendang (3 kubus membulat coklat tua), daun singkong (plane melengkung), sambal hijau (blob), telur balado (ellipsoid merah) | nasi radius 0,08 | 08, 22 |
| P3 | Bungkus kosong dan remasan | Kertas penyok bernoda sambal, instanced 400 untuk gundukan | 0,15 per buah | 09, 10, 17, 22 |
| P4 | Mobil bak pengantar | Rounded box kabin + bak terbuka berisi kardus bungkus, lampu hazard emissive, papan tally (goresan garis, tanpa huruf) di sisi bak | 4,5 × 1,8 × 1,7 | 07, 08, 12, 14, 22 |
| P5 | Jam tangan pelari | Silinder pipih + panel digital (stopwatch 05:00 dan 39:18) | radius 0,03 | 09, 17 |
| P6 | Megaphone | Kerucut terpotong + gagang | panjang 0,3 | 11, 12 |
| P7 | Nomor dada | Plane 0,22 × 0,16 dengan angka besar sederhana, menempel di dada | - | semua pelari |
| P8 | Medali, pita, keranjang medali | Torus pipih emas + pita biru; keranjang membulat (penuh di 13, kosong di 19) | medali radius 0,05 | 13, 19 |
| P9 | Tas P3K | Rounded box putih dengan palang merah | 0,35 × 0,25 | 03 |
| P10 | Botol dan gelas minum | Silinder, instanced | tinggi 0,2 | 05, 13 |
| P11 | Sapu dan serokan | Batang + kepala sapu (silinder pipih) | panjang 1,2 | 18 |
| P12 | Ponsel, bendera kecil penonton | Box tipis; plane bendera dengan warna blok | - | 01-14 |
| P13 | Kardus konsumsi panitia | Box coklat dengan tutup, berisi 1 bungkus tersisa | 0,4 | 20 |
| P14 | Kucing | Capsule + kepala sphere kecil, ekor 2 segmen | 0,3 | 17, 18 |
| P15 | Senter satpam | Silinder kecil + kerucut cahaya samar | 0,2 | 18 |

### Clothing (preset kostum)

| ID | Preset | Isi | Adegan |
| --- | --- | --- | --- |
| C1-A | Pelari ini, bersih | Singlet kuning-oranye #FFC21A, celana lari pendek hitam, sepatu lari putih-oranye, headband putih, nomor dada (P7), jam tangan (P5) | 01-05 |
| C1-B | Pelari ini, berkeringat | C1-A + bercak keringat gelap di dada dan punggung (decal 25%), headband basah | 06-14 |
| C1-C | Pelari ini, kotor | C1-B + bercak sambal merah dan hijau di singlet, headband miring, nomor dada kusut | 17-22 |
| C2 | Pelari lain (10 variasi) | Singlet warna acak (biru, merah, hijau, ungu, putih, abu, pink, cyan, hitam, merah-oranye), celana pendek bervariasi, nomor dada | 01, 04-07, 13, 14 |
| C3 | Panitia lapangan (6) dan meja (3) | Rompi oranye neon, topi putih, celana panjang gelap, tali ID; panitia meja: kemeja putih di balik rompi | 04, 05, 11-13, 15, 16, 19, 20, 22 |
| C4 | Petugas P3K | Rompi putih dengan palang merah, celana gelap | 03 |
| C5 | Kru mobil bak (2-3) | Kaos hitam, celemek coklat, topi (warna berbeda tiap pergantian) | 07, 08, 10, 14, 22 |
| C6 | Penonton (8 variasi) | Kaos warna-warni, topi, beberapa memegang ponsel, bendera, atau payung; malam: jaket | 01-16 |
| C7 | Tukang bersih dan satpam malam | Seragam hijau + sapu; seragam coklat + senter | 18, 22 |

### Lighting preset dan langit

Pindah antar preset memakai transisi 0,3-0,5 dtk pada warna dan intensitas, bukan lompat.

- **P1 Pagi (06:00)**: key directional hangat #FFE2B8, intensitas ±2,0, elevasi 25° dari kiri-depan. Hemisphere langit #CFE3FF / tanah #D8CDB8 ±0,55. Langit gradasi peach-biru, kabut tipis.
- **P2 Siang (13:00)**: key putih #FFF6E5, intensitas ±2,4, elevasi 70°, bayangan pendek. Hemisphere ±0,5. Langit biru bersih.
- **P3 Senja (18:00)**: key oranye #FF9A55, intensitas ±2,2, elevasi 8°, bayangan panjang. Hemisphere hangat ±0,4. Langit oranye ke ungu.
- **P4 Malam (21:00)**: key bulan #8FA8E8, intensitas ±0,6 dari atas. Hemisphere biru tua minimal 0,35. Lampu jalan sodium #FFB45A (point light jarak 12, intensitas ±1,6, maksimal 6 aktif sekaligus) dan lampu sorot portable di area finish. Kabut tipis rendah.
- **Aturan semua preset**: ambient minimal 0,35 agar tidak ada siluet hitam, bayangan lembut (PCFSoft radius 3, shadow map 2048, bias -0,0005), tingkat toon tergelap minimal 45% dari warna dasar, emissive terang untuk lampu dan jam.

## 2. Aturan kamera dan anti-clipping

- FOV vertikal 50° (shot Wide 65°), rasio 9:16, near plane 0,05. Lebar frame ±0,52 × jarak (50°) dan ±0,72 × jarak (65°).
- Koordinat kamera di kartu relatif terhadap pelari itu di (0, 0, 0) dan sudah dicek: jarak ke kepala siapa pun ≥ 0,9, ke prop ≥ 0,7, ke kendaraan atau dinding ≥ 0,5. Di kode, clamp setiap frame: kalau terlanggar, dorong kamera mundur sepanjang arah tatap.
- Jalan di-loop tanpa celah. Langit penuh dan kabut mulai di jarak 120, jadi tidak ada void atau tepi dunia yang terlihat.
- Wajah harus terbaca: kamera berada dalam 60° dari arah hadap karakter, kecuali shot over-the-shoulder dan shot jauh.
- Properti (bungkus, megaphone, sapu, kapur) adalah child dari tulang tangan dan tidak lepas. Saat makan: bungkus di tangan kiri setinggi dada, tangan kanan berhenti 0,02 di depan mulut dan tidak menembus wajah.
- Extras: jarak antar badan ≥ 0,6, tiap orang punya jalur sendiri yang tidak berpotongan, reaksi berombak dengan jeda 0-0,6 dtk, kecepatan dan fase gerak diacak ±15%.

## 3. Kartu adegan

### Adegan 01 · HOOK · ±1,3 dtk · 4 kata

**Narasi:** "Pelari ini harus berhenti"

- **Shot**: pelari itu berlari kencang di tengah jalan menuju kamera, lalu mengerem mendadak di sebuah kerucut, debu mengepul. Singlet kuningnya menonjol di antara pelari lain.
- **Kamera** (Medium wide, FOV 50°): mulai (-2,2, 1,3, 4,0), akhir (-2,2, 1,3, 4,6), tatap (0, 1,1, -1,0). Dolly mundur pelan. Pelari itu datang dari z -4 ke 0, jarak ke kamera 4,6 saat berhenti.
- **Lighting**: P1 pagi, key hangat dari kiri-depan, langit gradasi peach-biru.
- **Extras**: 10 pelari lain melintas searah dengan kecepatan berbeda di lajur x -3,2 sampai -1,2 dan +1,2 sampai +3,2 (jarak antar badan ≥ 0,6), 12 penonton di pagar bertepuk dan merekam dengan ponsel.
- **Aset**: E1, E2, E6, E8, E9, C1-A, C2, C6, P12.

### Adegan 02 · HOOK · ±2,0 dtk · 6 kata

**Narasi:** "421 kali dalam satu lomba maraton,"

- **Shot**: **A (1,0 dtk)**: dari belakang pelari itu, jalan lurus ke horizon penuh kerucut oranye yang mengecil di kabut. **B (1,0 dtk)**: cut ke udara, deretan kerucut membentuk garis ratusan titik, pelari itu titik kuning kecil di ujung depan.
- **Kamera**: A (Medium wide): (0,8, 1,2, -2,5) → (0,8, 1,3, -1,6), tatap (0, 1,0, 40), dolly maju. Jarak ke kepala 2,65 lalu 1,8. B (FOV 65°, Wide): cut ke (3, 14, -8) → (3, 16, -3), tatap (0, 0, 40), crane naik.
- **Lighting**: P1, matahari rendah dari kiri membuat bayangan kerucut memanjang, kabut jauh mulai z 60.
- **Extras**: penonton di pagar melambai, barisan pelari lain mengecil di kejauhan.
- **Aset**: E1, E6, E8, E9, C1-A, C2, C6.

### Adegan 03 · HOOK · ±1,3 dtk · 4 kata

**Narasi:** "dan bukan karena cedera."

- **Shot**: pelari itu melompat-lompat di tempat dan mengangkat lutut tinggi sambil tersenyum, tanda dia sehat. Petugas P3K mengintip kakinya lalu menggeleng bingung.
- **Kamera** (Medium close): mulai (0,5, 1,5, 1,5), akhir (0,3, 1,5, 1,2), tatap (0, 1,3, 0), push-in pelan. Jarak ke kepala 1,58 lalu 1,24. Petugas P3K di (1,0, 0, 0,2), jarak kamera ke kepalanya 1,2 di akhir.
- **Lighting**: P1, key kiri-depan, hemisphere 0,55 agar wajah tidak gelap.
- **Extras**: petugas P3K membungkuk memeriksa betis (jarak badan ≥ 0,6 dari pelari itu), lalu menggeleng. Dua pelari lain lewat di latar sambil menoleh, penonton bertepuk.
- **Aset**: C1-A, C4, P9, C2, C6, P12.

### Adegan 04 · KONTEKS · ±1,3 dtk · 4 kata

**Narasi:** "Jadi, di sebuah maraton,"

- **Shot**: garis start dengan gerbang tiup besar, puluhan pelari berdesakan bersiap. Pelari itu ada di baris paling depan, kuning di antara warna lain.
- **Kamera** (FOV 65°, Wide, high angle dari belakang): mulai (0, 4,5, -10), akhir (0, 3,0, -8), tatap (0, 1,5, 4). Crane turun pelan. Pelari terdekat berjarak ≥ 2 dari kamera.
- **Lighting**: P1, gerbang kontra cahaya dengan rim hangat, langit gradasi.
- **Extras**: 40 pelari memanaskan badan (lompat kecil, peregangan paha, tepuk tangan), starter melambaikan bendera, 14 penonton melambai bendera kecil. Posisi pelari z -6,5 sampai -0,8 dengan jarak antar badan ≥ 0,6.
- **Aset**: E1-E5, E8, E9, C1-A, C2, C3, C6, P7, P12.

### Adegan 05 · KONTEKS · ±2,0 dtk · 6 kata

**Narasi:** "panitia memberi batas waktu tujuh jam."

- **Shot**: jam digital besar di gerbang menyala merah 07:00:00. Panitia di bawah gerbang mengacungkan tujuh jari ke arah kamera.
- **Kamera** (Medium): mulai (1,0, 1,6, -4,0), akhir (1,0, 1,6, -4,8), tatap (0, 3,6, 0) lalu turun ke panitia di (0,8, 0, -0,6). Tilt up lalu tilt down sambil dolly mundur 0,8. Jarak ke panitia 3,4.
- **Lighting**: P1, gerbang backlit dengan rim, panel jam emissive merah, ambient 0,4 supaya panitia tidak jadi siluet.
- **Extras**: pelari mengencangkan tali sepatu, menekan jam tangan, satu menepuk-nepuk pipi; panitia lain mengatur barisan dengan tangan.
- **Aset**: E3, E4, C3, C2, C1-A, P10.

### Adegan 06 · ESKALASI · PIVOT · ±1,3 dtk · 4 kata

**Narasi:** "Tapi tiap seratus meter,"

- **Shot**: patah visual. Kamera setinggi tanah, kerucut oranye di depan, sepatu pelari itu mengerem dan menggeser debu tepat di samping kerucut. Tilt naik menunjukkan wajahnya tersenyum lebar.
- **Kamera** (low angle): mulai (1,4, 0,35, 1,6), akhir (1,2, 0,9, 1,5), tatap (0, 0,3, 0) lalu (0, 1,3, 0). Jarak ke kerucut (0,5, 0,22, 0,3) 1,6 lalu ke kepala 2,0.
- **Lighting**: patah dari P1 ke P2 (matahari naik, putih keras, bayangan pendek), bayangan sepatu jelas.
- **Extras**: pelari lain melewatinya di latar sambil menoleh heran, satu penonton menunjuk dan tertawa.
- **Aset**: E1, E6, C1-A, C2, C6.

### Adegan 07 · ESKALASI · ±1,0 dtk · 3 kata

**Narasi:** "pria ini berhenti"

- **Shot**: pelari itu berdiri dengan tangan di pinggang, napas terengah. Mobil bak berhenti pelan di belakangnya dengan lampu hazard menyala, kru turun membawa bungkus.
- **Kamera** (Medium): mulai (3,0, 1,3, 0), akhir (2,2, 1,3, 0,3), tatap (0, 1,2, -0,5). Dolly-in dari sisi kanan. Jarak ke kepala 3,0 lalu 2,2, mobil bak di (0, 0, -5,5) berjarak ≥ 5.
- **Lighting**: P2, key dari atas, fill 0,5, hazard emissive kuning berkedip.
- **Extras**: dua kru berapron turun dari mobil bak dan berjalan di jalur terpisah, satu membawa bungkus; pelari lain lewat; 6 penonton di pagar memegang botol minum.
- **Aset**: C1-B, P4, P1, C5, C2, C6, P10.

### Adegan 08 · ESKALASI · ±2,0 dtk · 6 kata

**Narasi:** "dan makan satu porsi nasi padang!"

- **Shot**: kru menyerahkan bungkus, pelari itu membukanya: nasi, rendang, daun singkong, sambal hijau terlihat dengan uap naik. Dia menyuap dengan tangan kanan, cepat dan lahap.
- **Kamera** (Medium close): mulai (0,8, 1,55, 1,3), akhir (0,6, 1,5, 1,1), tatap (0, 1,25, 0,3), push-in. Jarak ke kepala 1,5 lalu 1,25, ke bungkus 1,3 lalu 1,04.
- **Lighting**: P2, key hangat dari kiri-atas agar warna makanan terlihat, fill 0,5, uap berupa partikel putih tipis.
- **Extras**: kru menggambar satu goresan tally di papan sisi mobil bak, penonton bersorak dan merekam ponsel, pelari lain lewat sambil menoleh.
- **Aset**: C1-B, P2, P4, C5, C6, P12.

### Adegan 09 · ESKALASI · ±1,3 dtk · 4 kata

**Narasi:** "Lima menit per porsi,"

- **Shot**: close jam tangan di pergelangan, stopwatch berjalan cepat 00:00 → 05:00 (time-lapse), sementara bungkus di bawahnya tinggal kertas lecek. Kamera mundur menunjukkan pelari itu menyeka mulut.
- **Kamera** (Close insert): mulai (0,5, 1,15, 1,1), akhir (0,7, 1,35, 1,6), tatap (0,3, 1,0, 0,3). Jarak ke jam tangan 0,84, ke kepala 1,28 lalu 1,76.
- **Lighting**: P2, panel jam emissive hijau, bayangan lembut.
- **Extras**: kru berdiri di samping menunjuk jam tangannya sendiri, satu penonton menghitung dengan jari.
- **Aset**: P5, P3, C1-B, C5, C6.

### Adegan 10 · ESKALASI · ±2,7 dtk · 8 kata

**Narasi:** "jadi totalnya dia berhenti lebih dari 35 jam."

- **Shot**: time-lapse. Pelari itu terus makan di titik berhenti yang sama sementara matahari melintas langit 1,5 siklus (siang, malam, siang, senja). Tumpukan bungkus kosong di sampingnya tumbuh jadi gundukan setinggi 1,2 m.
- **Kamera** (Wide, orbit): berputar 40° pada radius 7 di sekitar (0, 1, 0), dari (7, 2,5, 0) ke (4,5, 2,5, -5,4), tatap (0, 1,0, 0). Jarak ke gundukan ≥ 5.
- **Lighting**: P2 → P3 → P4 → P1 → P2 → P3 dalam 2,7 dtk (azimuth dan warna key beranimasi, ambient ≥ 0,35, lampu jalan menyala saat P4).
- **Extras**: kru bergantian (topi berbeda) dengan jalur terpisah ≥ 0,8, penonton datang dan pergi (fade 0,2 dtk), bendera panitia berganti.
- **Aset**: P3, P4, E9, E8, C1-B, C5, C6.

### Adegan 11 · ESKALASI · ±1,0 dtk · 3 kata

**Narasi:** "Panitia menyuruhnya menyerah,"

- **Shot**: panitia berompi oranye memegang megaphone, menyilangkan tangan di depan dada (tanda berhenti) dan menunjuk jam. Pelari itu terlihat dari belakang bahu.
- **Kamera** (Medium, over-the-shoulder): mulai (-0,7, 1,55, -1,4), akhir (-0,5, 1,5, -1,2), tatap (0,2, 1,5, 1,3). Jarak ke kepala pelari itu 1,57, ke kepala panitia (0,1, 1,6, 1,3) 2,8.
- **Lighting**: P2 terik, rim matahari di bahu panitia, wajah panitia terang oleh fill.
- **Extras**: 2 panitia lain bersedekap di belakang, satu memeriksa jam tangan, penonton diam menonton.
- **Aset**: C1-B, C3, P6, C6.

### Adegan 12 · ESKALASI · PIVOT · ±1,3 dtk · 4 kata

**Narasi:** "tapi dia tetap lanjut."

- **Shot**: pelari itu mengacungkan jempol dan tersenyum, lalu berlari lagi menuju kerucut berikutnya. Panitia menurunkan megaphone dan menepuk dahi.
- **Kamera** (Medium, tracking sisi): mulai (3,0, 1,2, -1,0), akhir (3,0, 1,2, 2,9), mengikuti kecepatan lari 3 m/s, tatap titik 0,5 di depan pelari itu. Jarak lateral 3,0. Patah visual: dari over-the-shoulder statis ke tracking samping.
- **Lighting**: P2 siang, rim matahari di singlet.
- **Extras**: panitia menepuk dahi, satu menggeleng sambil tertawa, penonton bertepuk, mobil bak mengikuti pelan 6 m di belakang.
- **Aset**: C1-B, C3, P6, P4, C6.

### Adegan 13 · ESKALASI · ±1,0 dtk · 3 kata

**Narasi:** "Pas jam ketujuh,"

- **Shot**: cut ke jam digital gerbang finish, angka 07:00:00 berkedip merah. Tiga pelari yang sudah finis dikalungi medali dan minum air, panitia melihat jam.
- **Kamera** (Medium, low angle): mulai (1,2, 1,8, -5,0), akhir (1,0, 1,9, -4,2), tatap (0, 4,0, 0), dolly-in. Jarak ke jam 6, ke pelari finis (-1,2, 0, -1,0) ≥ 4.
- **Lighting**: P2, LED merah emissive, ambient 0,4 supaya orang di bawah gerbang tidak jadi siluet.
- **Extras**: tiga pelari finis meminum air dan mengangkat medali, panitia bertepuk dan melirik jam, 10 penonton bersorak.
- **Aset**: E3, E4, E5, P8, P10, C2, C3, C6.

### Adegan 14 · ESKALASI · ±1,7 dtk · 5 kata

**Narasi:** "dia baru sampai kilometer 7."

- **Shot**: pelari itu melewati papan kilometer bertanda 7 di pinggir jalan, napas terengah, tangan menopang pinggang, lalu berhenti di kerucut berikutnya.
- **Kamera** (Medium wide, tracking mundur): mulai (-1,6, 1,3, 3,0), akhir (-1,6, 1,3, 5,5), tatap pelari itu. Pelari berlari dari z -5 ke 0, jarak ke kepala 8,2 lalu 5,7. Papan kilometer di (3,5, 1,5, 0) terlihat di kanan frame.
- **Lighting**: P2 terik, bayangan pendek, kabut tipis kekuningan di horizon.
- **Extras**: tinggal 3 penonton (satu duduk di trotoar membawa payung), satu pelari lain lewat sambil berjalan santai, mobil bak mengikuti pelan.
- **Aset**: E7, E6, C1-B, P4, C5, C6.

### Adegan 15 · TWIST · PIVOT · ±1,3 dtk · 4 kata

**Narasi:** "Akibatnya, garis finish dibongkar"

- **Shot**: gerbang tiup mengempis dan melipat ke tanah, pita finish digulung, barikade ditarik.
- **Kamera** (FOV 65°, Wide, crane turun): mulai (0, 7, -12), akhir (0, 4, -9), tatap (0, 2, 0). Jarak ke gerbang ≥ 9. Patah visual: sudut tinggi dan warna senja.
- **Lighting**: patah dari P2 ke P3 (key oranye rendah #FF9A55, langit oranye-ungu, ambient hangat 0,4).
- **Extras**: 8 panitia: 2 menarik tali gerbang, 2 menggulung kabel, 2 menumpuk kursi, 2 memuat tiang ke truk kecil, jalur terpisah ≥ 0,8. Gerbang mengempis pelan (scale Y 1 → 0,1 dalam 1 dtk).
- **Aset**: E3, E5, E2, C3.

### Adegan 16 · TWIST · ±1,3 dtk · 4 kata

**Narasi:** "dan semua orang pulang."

- **Shot**: panitia dan penonton berjalan menjauh, bus peserta berangkat, lampu jalan menyala satu per satu, garis finish tinggal garis cat.
- **Kamera** (Wide): mulai (0, 1,5, -6), akhir (0, 1,5, -4,5), tatap (0, 1,4, 10), dolly-in pelan. Tidak ada orang dalam radius 3 dari kamera.
- **Lighting**: P3 ke P4 (senja ke malam), 6 lampu jalan menyala bergantian dengan jeda 0,15 dtk, bulan mulai terlihat.
- **Extras**: kelompok kecil (3-4 orang) berjalan menjauh ke dua arah, ibu menggandeng anak, penjual minuman mendorong gerobak, bus berangkat pelan, satu petugas menutup pagar.
- **Aset**: E11, E8, E9, E2, C3, C6.

### Adegan 17 · PAYOFF · ±1,3 dtk · 4 kata

**Narasi:** "Hampir 40 jam kemudian,"

- **Shot**: **A (0,7 dtk)**: insert jam tangan menampilkan 39:18 (digit biru-hijau). **B (0,6 dtk)**: pelari itu berjalan gontai di jalan malam, singlet bernoda sambal, tersenyum lelah.
- **Kamera**: A (Close insert): (0,5, 1,15, 1,1), tatap (0,3, 1,0, 0,3), jarak ke jam 0,84. B (Medium close): cut ke (0,9, 1,5, 1,6), tatap (0, 1,4, 0), jarak ke kepala 1,85.
- **Lighting**: P4. Lampu jalan sodium #FFB45A dari kiri-atas (point light jarak 12, ±1,6), rim bulan biru #8FA8E8, hemisphere ≥ 0,35, wajah terang oleh lampu.
- **Extras**: satu motor lewat jauh di belakang (≥ 3 m), seekor kucing menyeberang. Tidak ada orang lain.
- **Aset**: P5, C1-C, P3, P14, E8.

### Adegan 18 · PAYOFF · ±2,3 dtk · 7 kata

**Narasi:** "dia sampai di finish yang sudah kosong."

- **Shot**: pelari itu kecil di ujung jalan berjalan menuju garis finish yang tinggal garis cat. Tiang kosong, pita tergeletak, tribun kosong, gelas plastik berserakan. Dia melangkah masuk ke kolam cahaya lampu sorot.
- **Kamera** (FOV 65°, Wide): titik 0 = garis finish. Mulai (0, 1,0, 3,0), akhir (0, 1,2, 5,0), tatap (0, 1,3, -4), dolly mundur 2 m. Pelari itu berjalan dari z -18 ke -1, jarak ke kepala 21 lalu 6.
- **Lighting**: P4. Satu lampu sorot portable (spot sodium, sudut 40°) membentuk kolam cahaya di finish, ambient ≥ 0,35, kabut tipis rendah.
- **Extras**: tukang bersih menyapu gelas plastik ke tumpukan di kiri, satpam duduk mengantuk di kursi lipat di kanan dengan senter, kucing lewat. Tidak ada penonton.
- **Aset**: E5, E10, P11, P14, P15, C7, C1-C.

### Adegan 19 · PAYOFF · ±1,0 dtk · 3 kata

**Narasi:** "Medali sudah habis,"

- **Shot**: meja panitia. Keranjang medali kosong, hanya pita tersisa. Satu panitia mengangkat keranjang terbalik dan mengguncangnya (kosong), meringis.
- **Kamera** (Medium): mulai (1,4, 1,6, -1,8), akhir (1,0, 1,4, -1,2), tatap (0, 1,0, 0). Meja di (0, 0,75, 0), panitia di (0, 0, 0,9) di belakang meja. Jarak ke kepala panitia 3,0 lalu 2,3, ke meja 1,7.
- **Lighting**: P4. Lampu portable di atas meja sebagai key (spot 50°), rim bulan biru, wajah panitia tidak siluet.
- **Extras**: dua panitia lain mengemas kardus, satu tertidur di kursi lipat, satu menguap.
- **Aset**: P8, E10, C3.

### Adegan 20 · PAYOFF · ±1,7 dtk · 5 kata

**Narasi:** "jadi panitia cuma bisa ngasih"

- **Shot**: panitia menoleh ke kardus konsumsi di bawah meja, membuka tutupnya, mengambil satu bungkus tersisa, lalu menyodorkannya pelan ke arah pelari itu.
- **Kamera** (Medium, two-shot samping): mulai (3,0, 1,4, 0), akhir (2,4, 1,4, 0), tatap (0,2, 1,3, 0). Panitia di (-0,6, 0, 0), pelari itu di (0,8, 0, 0). Jarak ke kepala pelari itu 2,2 lalu 1,6.
- **Lighting**: P4, key portable dari atas-kiri, kolam cahaya hangat di tangan panitia.
- **Extras**: dua panitia lain berhenti mengemas dan menonton, satu bertepuk pelan.
- **Aset**: P13, P1, E10, C3, C1-C.

### Adegan 21 · PAYOFF · ±1,0 dtk · 3 kata

**Narasi:** "sebungkus nasi padang"

- **Shot**: insert bungkus coklat berikat karet di tangan panitia di bawah lampu, uap tipis naik. Bentuknya sama dengan bungkus di adegan 07-08 (pengulangan sebagai tali).
- **Kamera** (Close insert): mulai (0,5, 1,3, 1,0), akhir (0,45, 1,3, 0,95), tatap (0, 1,15, 0,3). Jarak ke bungkus 0,88 lalu 0,81.
- **Lighting**: P4. Key hangat kecil 2700K dari atas-kiri, rim biru dari belakang kanan, partikel uap.
- **Extras**: tidak ada, hanya tangan panitia.
- **Aset**: P1, E10.

### Adegan 22 · PAYOFF · ±1,7 dtk · 5 kata

**Narasi:** "yang jadi  porsi ke 422"

- **Shot**: pelari itu membuka bungkus dan menyuap dengan senyum puas. Kamera menarik mundur memperlihatkan gundukan 421 bungkus kosong di belakangnya dan mobil bak, kru menambahkan satu goresan tally terakhir di papan. Tahan 0,3 dtk lalu cut, tanpa fade atau outro.
- **Kamera** (Medium close → Wide): mulai (0,9, 1,5, 1,3), akhir (3,5, 2,2, 5,5), tatap (0, 1,3, 0) lalu (0, 1,0, -3,0). Dolly mundur + crane naik. Jarak ke kepala 1,6 lalu 6,6. Gundukan di z -2 sampai -5 (lebar 3, tinggi 1,2), jarak ≥ 6.
- **Lighting**: P4. Lampu sorot sebagai key, gundukan menerima spill hangat, rim bulan biru, frame akhir tidak boleh hitam (ambient 0,35).
- **Extras**: tiga panitia bertepuk pelan di belakang meja, tukang bersih berhenti menyapu dan menggeleng, kru menggambar goresan tally.
- **Aset**: P2, P3, P4, E10, C1-C, C3, C5, C7.

---

## 4. Verifikasi ritme

| Cek | Hasil | Status |
| --- | --- | --- |
| Total adegan | 22 | ✔ |
| Rata-rata | 4,5 kata, 1,5 dtk per adegan | ✔ |
| Adegan terpanjang | 2,7 dtk (adegan 10, time-lapse) | ✔ (batas 4 dtk) |
| Pivot dengan patah visual | adegan 06, 12, 15 | ✔ |
| Perubahan visual sebelum dtk ke-3 | cut 01 → 02 (1,3 dtk), sub-visual 02A → 02B (2,3 dtk) | ✔ |
| Adegan terakhir | 1,7 dtk, lalu cut | ✔ |
| Teks di layar | tidak ada (hanya benda di dunia 3D) | ✔ |

## 5. Catatan skrip

- Kalimat terakhir "yang jadi  porsi ke 422" punya spasi ganda dan tidak ada tanda baca penutup. Disalin persis. TTS bisa membaca "ke 422" aneh, mungkin lebih aman "ke-422".
- Narasi tidak menyebut dari mana nasi padang tiap 100 m berasal. Breakdown ini memakai mobil bak kru sebagai asumsi visual. Kalau tidak mau, ganti dengan warung di tiap titik.
- "421 kali" benar (42.195 m / 100 m = 421,95). "35 jam" adalah 421 × 5 menit = 35,1 jam. "Kilometer 7 di jam ketujuh" dan "hampir 40 jam" (≈39,3 jam, jam tangan 39:18) memakai asumsi lari 6 menit/km. Semuanya hitungan, bukan data lomba nyata.
- Cerita ini fiksi, jadi tidak ada klaim nama lomba atau tahun.

## 6. Checklist sebelum render

1. Visual pertama langsung menampilkan pelari itu mengerem di tengah arus pelari lain.
2. Ada ≥ 2 perubahan visual sebelum detik ke-3.
3. Tidak ada adegan > 4 dtk atau yang diam.
4. Tidak ada teks overlay, subtitle, timestamp, atau thought bubble.
5. Kamera lolos clamp jarak (kepala ≥ 0,9, prop ≥ 0,7, kendaraan ≥ 0,5).
6. Tidak ada frame hitam atau siluet, ambient ≥ 0,35 di semua preset.
7. Adegan pivot (06, 12, 15) terasa berbeda dari adegan sebelumnya.
8. Video berhenti tepat di punch tanpa outro.
