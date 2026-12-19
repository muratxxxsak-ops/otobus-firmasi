/** Basit eşdikdörtgen izdüşüm, yakınlaştırma ve kaydırma destekli. Aşama 1'de gerçek harita (MapLibre) ile değişecek. */
export interface View { lon0: number; lat0: number; olcek: number; w: number; h: number }

const KX = Math.cos((39 * Math.PI) / 180);
export const MIN_OLCEK_ORANI = 0.5;
export const MAX_OLCEK_ORANI = 12;

/** Türkiye ekranı dolduracak şekilde ilk görünüm. */
export function fitView(w: number, h: number): View {
  const lonMin = 25.6, lonMax = 44.9, latMin = 35.7, latMax = 42.2;
  const olcek = Math.min(w / ((lonMax - lonMin) * KX), h / (latMax - latMin)) * 0.96;
  return { lon0: (lonMin + lonMax) / 2, lat0: (latMin + latMax) / 2, olcek, w, h };
}

export function project(v: View, lat: number, lon: number): [number, number] {
  return [v.w / 2 + (lon - v.lon0) * KX * v.olcek, v.h / 2 - (lat - v.lat0) * v.olcek];
}

export function unproject(v: View, x: number, y: number): [number, number] {
  return [v.lat0 - (y - v.h / 2) / v.olcek, v.lon0 + (x - v.w / 2) / (KX * v.olcek)];
}

/** Ekrandaki (x, y) noktası yerinde kalacak şekilde k kat yakınlaştırır; ölçek temel ölçeğin sınırları içinde tutulur. */
export function zoomAt(v: View, x: number, y: number, k: number, temelOlcek: number): View {
  const yeni = Math.min(temelOlcek * MAX_OLCEK_ORANI, Math.max(temelOlcek * MIN_OLCEK_ORANI, v.olcek * k));
  const [lat, lon] = unproject(v, x, y);
  const z = { ...v, olcek: yeni };
  const [nx, ny] = project(z, lat, lon);
  return pan(z, x - nx, y - ny);
}

export function pan(v: View, dx: number, dy: number): View {
  return { ...v, lon0: v.lon0 - dx / (KX * v.olcek), lat0: v.lat0 + dy / v.olcek };
}
