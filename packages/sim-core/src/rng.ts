/**
 * Tohumlu rastgele sayı üreteci (mulberry32). Durum tek bir 32 bit sayıdır ve dünya kaydının içinde saklanır,
 * böylece aynı tohum + aynı komutlar her zaman aynı oyunu üretir.
 */
export interface RngState { s: number }

export function createRng(seed: number): RngState {
  return { s: seed >>> 0 };
}

/** [0, 1) aralığında sayı. */
export function next(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function range(r: RngState, min: number, max: number): number {
  return min + (max - min) * next(r);
}

/** [min, max] tamsayı. */
export function int(r: RngState, min: number, max: number): number {
  return Math.floor(range(r, min, max + 1));
}

export function chance(r: RngState, p: number): boolean {
  return next(r) < p;
}

/** Poisson dağılımı (küçük ortalamalar için Knuth, büyükler için normal yaklaşım). */
export function poisson(r: RngState, mean: number): number {
  if (mean <= 0) return 0;
  if (mean > 30) {
    const u1 = Math.max(next(r), 1e-12);
    const u2 = next(r);
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * z));
  }
  const L = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= next(r);
  } while (p > L);
  return k - 1;
}

/** n denemede p olasılıklı başarı sayısı. */
export function binomial(r: RngState, n: number, p: number): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (next(r) < p) k++;
  return k;
}
