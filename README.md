# Otobüs Firması

İki kardeşin iPhone'dan birlikte oynayacağı, kuş bakışı otobüs firması simülasyonu.
Tasarım belgesi ve yapım planı: proje içindeki "Otobüs firması oyunu: tasarım belgesi ve yapım planı".

## Yapı

| Paket | İçerik |
| --- | --- |
| `packages/data` | 81 il, 175 ilçe, 58 yurt dışı şehri (`tools/durak-bul.mjs` ile OSM konum ve otogarları), otobüs kataloğu, bütün denge sayıları (`balance.ts`) |
| `apps/client` | Telefon arayüzü (Svelte + Vite). `npm run dev -w @otobus/client` |
| `packages/sim-core` | Ekrandan bağımsız oyun kuralları: zaman, takvim, sefer, talep, bilet, fiyat kuralları, para defteri, değişmez kurallar |

## Çalıştırma

```
npm install
npm run check   # tip denetimi + bütün testler
```

## Aşama durumu

- [x] Aşama 0: iskelet, testler, şehir verisi, denge ayar dosyası
- [x] Aşama 1: Gerçek yol ağı (OpenStreetMap ana yolları, otogardan otogara rota; mesafeler gerçeğe ±%5; üretim: `tools/yol-agi.mjs` sonra `tools/yol-sadele.mjs`)
- [x] Aşama 2: simülasyon çekirdeği (ilk sürüm)
- [x] Aşama 3: telefonda ilk oynanabilir sürüm (tek oyunculu, basit harita; iPhone ekranında uçtan uca test)
- [x] Aşama 4: ekonomi derinliği (personel, bakım, eklentiler, ikram, yakıt haber bandı, puan ve yorum, gişe tahmini)
- [x] Aşama 5: yol olayları (radar, polis, kaza ve sigorta, yol kapanması, arıza, hava, mola, yolcu olayları, karar kartları)
- [x] Ek: gidiş-dönüş sefer, tekrarlı hat, şubesiz şehirde internet ve acente satışı
- [x] Aşama 6: botlar ve rekabet (28 bota kadar, kolay/orta/zor, fiyat savaşı, personel transferi, sıralama)
- [x] Aşama 7: görevler ve ödüller (günlük, hat, personel, başarım, bölge koleksiyonları ve unvanlar; ödül üst sınırı günlük biletin %15'i)
- [x] Aşama 8: çok oyunculu (oda kodu, iki telefon, Firestore ile eşitleme, kurucu çıkınca devralma, ikisi de isterse duraklatma)
- [x] Aşama 9: borsa (saatlik fiyat, %1 komisyon, temettü), banka kredisi ve faiz, firma satın alma (%51), iflas, şube satışı ve kapatma, kardeşler arası teklifler
- [x] Aşama 10: yurt dışı seferleri (ülke izni, sınır kapısında bekleme, bayram yoğunluğu, sınırda kimlik kontrolü mini oyunu, evrak memuru, Bakü-Kazakistan Hazar feribotu)
- [x] Aşama 11: otogar sahnesi (4 boy otogar, peronlar, yanaşan/kalkan otobüsler, bekleyen yolcular, kalkış tablosu), haritada en yakın zoomda peronlar, sesler ve anonslar, otobüs takibi, 102 şehir kartı ve albüm, firma kimliği (renk, logo, slogan), reklam, sadakat kartı, sponsor giydirmesi
- [x] Aşama 12: denge (denge simülasyonu: `npx vitest run --config tools/denge/vitest.config.ts`; usta otomatik oyuncu 81 otobüse ~11 günde ulaşır, acemi batar), ilk açılış rehberi, ses ve animasyon ayarları, hata düzeltmeleri
