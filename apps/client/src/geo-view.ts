/** Basit eşdikdörtgen izdüşüm: Türkiye ve çevresi. Aşama 1'de gerçek harita (MapLibre) ile değişecek. */
export interface View { lon0: number; lat0: number; olcek: number; w: number; h: number }

export function fitView(w: number, h: number): View {
  const lonMin = 18, lonMax = 52, latMin = 34.5, latMax = 46.5;
  const kx = Math.cos((40 * Math.PI) / 180);
  const olcek = Math.min(w / ((lonMax - lonMin) * kx), h / (latMax - latMin)) * 0.98;
  return { lon0: (lonMin + lonMax) / 2, lat0: (latMin + latMax) / 2, olcek, w, h };
}

export function project(v: View, lat: number, lon: number): [number, number] {
  const kx = Math.cos((40 * Math.PI) / 180);
  return [v.w / 2 + (lon - v.lon0) * kx * v.olcek, v.h / 2 - (lat - v.lat0) * v.olcek];
}
