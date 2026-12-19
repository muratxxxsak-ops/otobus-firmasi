// Dünya kaydı Firestore'a sıkıştırılıp parçalanarak yazılır (belge sınırı 1 MB).
const PARCA = 900_000;

function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function baytlar(s: string): Uint8Array {
  const b = atob(s);
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

export async function sikistir(veri: string): Promise<{ bicim: string; metin: string }> {
  if (typeof CompressionStream === "undefined") return { bicim: "yok", metin: veri };
  const akis = new Blob([veri]).stream().pipeThrough(new CompressionStream("gzip"));
  return { bicim: "gzip", metin: base64(new Uint8Array(await new Response(akis).arrayBuffer())) };
}

export async function coz(bicim: string, metin: string): Promise<string> {
  if (bicim === "yok") return metin;
  const akis = new Blob([baytlar(metin)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(akis).text();
}

export function parcala(metin: string): string[] {
  const p: string[] = [];
  for (let i = 0; i < metin.length; i += PARCA) p.push(metin.slice(i, i + PARCA));
  return p.length ? p : [""];
}
