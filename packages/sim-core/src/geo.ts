import { rota, type Durak } from "./yol.js";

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

/** Karayolu mesafesi (km): gerçek yol ağı üzerinden otogardan otogara. */
export function roadKm(a: Durak, b: Durak): number {
  return rota(a, b).km;
}
