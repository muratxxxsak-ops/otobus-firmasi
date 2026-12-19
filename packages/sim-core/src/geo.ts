import { balance } from "@otobus/data";

const R_KM = 6371;

export interface LatLon { lat: number; lon: number }

/** İki nokta arası kuş uçuşu mesafe (km). */
export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
}

/**
 * Karayolu mesafesi. GEÇİCİ: Aşama 1'de OpenStreetMap yol grafiği gelene kadar kuş uçuşu x katsayı kullanılır.
 * Bu fonksiyonun imzası değişmeyecek; sadece içi yol grafiğine bağlanacak.
 */
export function roadKm(a: LatLon, b: LatLon): number {
  return haversineKm(a, b) * balance.karayoluKatsayisi;
}
