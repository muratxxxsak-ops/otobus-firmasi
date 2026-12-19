# Otobüs Firması

İki kardeşin iPhone'dan birlikte oynayacağı, kuş bakışı otobüs firması simülasyonu.
Tasarım belgesi ve yapım planı: proje içindeki "Otobüs firması oyunu: tasarım belgesi ve yapım planı".

## Yapı

| Paket | İçerik |
| --- | --- |
| `packages/data` | 81 il, 21 yurt dışı şehri, otobüs kataloğu, bütün denge sayıları (`balance.ts`) |
| `apps/client` | Telefon arayüzü (Svelte + Vite). `npm run dev -w @otobus/client` |
| `packages/sim-core` | Ekrandan bağımsız oyun kuralları: zaman, takvim, sefer, talep, bilet, fiyat kuralları, para defteri, değişmez kurallar |

## Çalıştırma

```
npm install
npm run check   # tip denetimi + bütün testler
```

## Aşama durumu

- [x] Aşama 0: iskelet, testler, şehir verisi, denge ayar dosyası
- [ ] Aşama 1: OpenStreetMap yol grafiği (harita görüntüsü OpenFreeMap ile geldi; simülasyon mesafesi şimdilik kuş uçuşu x 1,3)
- [x] Aşama 2: simülasyon çekirdeği (ilk sürüm)
- [x] Aşama 3: telefonda ilk oynanabilir sürüm (tek oyunculu, basit harita; iPhone ekranında uçtan uca test)
