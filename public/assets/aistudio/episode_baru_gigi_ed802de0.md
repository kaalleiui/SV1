Berikut revisi lengkap untuk skrip **Pasien & Dokter Gigi** dengan format karakter sesuai permintaan (karakter memakai...), bebas teks/UI, serta komposisi dan *camera movement* yang sederhana (mudah dieksekusi di Three.js seperti *static shot*, *cut*, dan *slow zoom/pan*), namun tetap efektif menjaga *comedic timing*:

## **1\. Asset Creation (Three.js) — Bebas Teks & Floating UI**

### **Environment & Arsitektur**

* **Ruang Praktik Dokter Gigi:** Dinding polos warna putih hangat/biru pastel, lantai mengilap (MeshStandardMaterial, *roughness* rendah), jendela buram (*frosted glass*), dan meja kabinet medis minimalis tanpa tulisan/label.  
* **Dental Unit / Kursi Pasien:** Kursi pasien kulit sintetis biru muda lengkap dengan sandaran tangan, baki instrumen (*instrument tray*), dan lampu sorot pemeriksaan di atasnya.  
* **Kursi Dokter:** Kursi putar beroda di samping kursi pasien.

### **Props & Interactive Assets (Tanpa Tulisan)**

* **Alat Suntik Medis (*Dental Syringe*):** Silinder logam tipis mengilap dengan ujung jarum halus.  
* **Nampan Instrumen & Kaca Mulut:** Baki *stainless steel* kecil di samping kursi pasien.  
* **Kotak Tisu & Lembaran Tisu:** Kotak persegi polos di meja kabinet dengan beberapa helai *plane geometry* putih tipis untuk dipegang karakter.

## **2\. Daftar Karakter & Outfit**

> 1. **Pasien**  
   * Karakter memakai kaus lengan pendek polos (atau kemeja kasual lengan digulung setengah), celana panjang chino/jeans kasual, sepatu kets santai, serta kain penutup dada pasien (*dental bib*) warna biru muda polos di leher.  
> 2. **Dokter Gigi**  
   * Karakter memakai jas praktik medis (*lab coat*) lengan panjang warna putih polos di atas kemeja gelap, celana bahan gelap, kacamata berbingkai tipis, sarung tangan lateks warna biru muda, serta masker medis yang diturunkan ke dagu.

## **3\. Daftar Animasi Utama**

* **Pasien:**  
  * *Reclined Relaxed:* Duduk bersandar santai di kursi pemeriksaan, tangan terlipat di perut.  
  * *Sit Up & Walk:* Bangun dari kursi, berjalan ke kabinet mengambil tisu, lalu berdiri di samping dokter.  
  * *Comforting Pat:* Menyerahkan tisu dan menepuk-nepuk lembut pundak dokter sambil memperagakan gerakan tarik napas pelan.  
  * *Casual Wave & Exit:* Melambaikan tangan santai sambil tersenyum tipis dan berjalan keluar ruangan.  
* **Dokter Gigi:**  
  * *Pick Up & Tremble:* Mengangkat alat suntik; pergelangan tangan langsung bergetar cepat (*procedural shake*) hingga alat suntik beradu dengan baki.  
  * *Slump & Cry:* Merosot lemas di kursi beroda, menutup wajah dengan satu tangan, bahu terguncang menangis ketakutan.  
  * *Wipe Tears & Ask:* Mengusap mata dengan tisu, menarik napas dalam, lalu menatap pasien dengan mata sembab sambil menunjuk alat suntik.  
  * *Frozen Shock (Punchline):* Membeku diam dengan mulut sedikit terbuka dan mata melongo menatap pasien pergi.

## **4\. Scene Breakdown (Simple Camera & Comedic Timing)**

Fokus pada **Hard Cut** antar *framing* dan pergerakan kamera dasar (*Static*, *Slow Push-In*, *Pan* pendek) agar mudah di-keyframe di Three.js tanpa mengorbankan momen komedi:

| Scene / Beat | Potongan Naskah / Voiceover | Blocking & Detail Aksi Karakter | Komposisi Shot & Camera Movement |
| :---- | :---- | :---- | :---- |
| **1A** | *"Pasien ini datang mau cabut gigi,"* | Pasien duduk bersandar tenang di kursi pemeriksaan dengan kain pelindung di dada, menatap lurus ke depan dengan santai. | **Medium Shot (Static)** fokus pada pasien yang duduk rileks di kursi. |
| **1B** | *"...tapi yang gemetaran dan nangis ketakutan malah dokternya sendiri\!"* | Dokter duduk membungkuk di kursi beroda sambil menutup wajah dan menangis terisak ketakutan. | **Hard Cut** ke **Medium Close-Up (Static)** pada dokter. *Cut* mendadak menciptakan kontras komedi langsung. |
| **2A** | *"Awalnya si pasien duduk santai sambil nunggu diperiksa."* | Pasien bersandar nyaman menggoyang-goyangkan kaki pelan, sementara di latar belakang dokter mulai bersiap mengambil alat. | **Medium Wide Two-Shot (Static)** memperlihatkan posisi pasien di kursi dan dokter di sampingnya dalam satu bingkai. |
| **2B** | *"Tapi pas dokter giginya pegang jarum suntik, tangannya langsung gemetar hebat..."* | Dokter mengangkat alat suntik logam dari baki; tangannya langsung bergetar hebat tanpa kendali. | **Cut** ke **Close-Up (Static)** pada tangan dokter yang gemetar memegang jarum suntik. |
| **2C** | *"...sampai hampir pingsan."* | Dokter menjatuhkan alat suntik kembali ke baki, memegangi keningnya, dan merosot lemas di kursi beroda seperti hampir pingsan. | **Cut** ke **Medium Close-Up** pada dokter dengan **Slow Zoom In** pelan untuk menegaskan kepanikannya. |
| **3A** | *"Bukannya dirawat, si pasien malah turun dari kursi,"* | Pasien mengangkat kepala dengan wajah heran, lalu turun dari kursi pemeriksaan dengan gerakan santai. | **Medium Two-Shot (Static)** memperlihatkan pasien bangkit dari kursi sementara dokter masih menunduk lemas. |
| **3B** | *"...ngambilin tisu, dan ngelus pundak dokternya..."* | Pasien mengambil sehelai tisu dari meja kabinet di dekatnya, lalu berdiri di samping kursi dokter sambil mengelus lembut pundak dokter. | **Slow Pan** pendek mengikuti pasien mengambil tisu hingga berdiri di samping dokter. |
| **3C** | *"...sambil bilang, 'Sabar Dok, tarik napas pelan-pelan.'"* | Pasien membungkuk sedikit sejajar dokter, memperagakan gerakan menarik napas perlahan sementara dokter mengusap air matanya dengan tisu. | **Medium Two-Shot (Static)** dari sudut samping-depan, membingkai ekspresi sabar pasien dan dokter yang sesenggukan. |
| **4A** | *"Pas dokternya mulai tenang dan nanya, 'Jadi kita cabut sekarang?'"* | Dokter menghela napas lega, menegakkan badan dengan mata masih sembab, lalu menatap pasien penuh harap sambil menunjuk alat suntik. | **Cut** ke **Medium Close-Up (Static)** pada dokter yang kembali tegak dan bertanya. |
| **4B** | *"si pasien cuma jawab, 'Nggak usah, Dok. Dokter istirahat aja...'"* | Pasien menggelengkan kepala pelan sambil tersenyum tipis dan menepuk ringan pundak dokter sekali lagi. | **Cut** ke **Medium Close-Up (Static)** pada pasien yang menjawab santai (*shot-reverse-shot* klasik). |
| **4C** | *"'...biar saya cabut sendiri di rumah.'"* | Pasien melambaikan tangan santai dan berbalik berjalan menuju pintu keluar. Kamera diam menyorot dokter yang mematung melongo sambil memegang tisu. | **Medium Wide Two-Shot (Static)** lalu **Slow Push-In** halus ke wajah dokter yang membeku syok saat pasien berjalan keluar di latar belakang (*punchline*). |

