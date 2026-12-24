// Anonslar parça parça kurulur. Her parçanın önceden seslendirilmiş bir kaydı var
// (public/anons/<k>.mp3, tools/anons ile üretilir); iPhone'un sesli okuması çalışmasa da anons duyulur.
// y: ekranda/yedek sesli okumada kullanılan yazı, s: seslendirilen söyleyiş (sayılar yazıyla).

export interface Parca { k: string; y: string; s?: string; secmeli?: boolean }

export function anahtar(metin: string): string {
  const tr: Record<string, string> = { ç: "c", Ç: "c", ğ: "g", Ğ: "g", ı: "i", I: "i", İ: "i", ö: "o", Ö: "o", ş: "s", Ş: "s", ü: "u", Ü: "u", â: "a", Â: "a", î: "i", û: "u" };
  return metin.replace(/[çÇğĞıIİöÖşŞüÜâÂîû]/g, (h) => tr[h]!).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const BIR = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const ON = ["", "on", "yirmi", "otuz", "kırk", "elli"];
export function sayiYazi(n: number): string {
  if (n === 0) return "sıfır";
  return [ON[Math.floor(n / 10)], BIR[n % 10]].filter(Boolean).join(" ");
}

const sabit = (y: string): Parca => ({ k: anahtar(y), y });
const peronlu = (n: number, ek: string): Parca => ({ k: `peron-${n}-${anahtar(ek)}`, y: `${n} numaralı ${ek}`, s: `${sayiYazi(n)} numaralı ${ek}` });

export const P = {
  sayin: () => sabit("Sayın yolcularımız,"),
  degerli: () => sabit("Değerli yolcularımız,"),
  /** Firma adı: hazır kaydı yalnız bot firmalarında var, oyuncunun firmasında atlanır. */
  firma: (ad: string): Parca => ({ k: `firma-${anahtar(ad)}`, y: `${ad} firmasının`, secmeli: true }),
  saat: (dk: number): Parca[] => {
    const g = ((Math.round(dk) % 1440) + 1440) % 1440;
    const sa = Math.floor(g / 60), d = g % 60;
    const yazi = `saat ${String(sa).padStart(2, "0")}.${String(d).padStart(2, "0")}`;
    const p: Parca[] = [{ k: `saat-${sa}`, y: yazi, s: `saat ${sayiYazi(sa)}` }];
    if (d) p.push({ k: `dakika-${d}`, y: "", s: d < 10 ? `sıfır ${sayiYazi(d)}` : sayiYazi(d) });
    return p;
  },
  seferi: (sehir: string): Parca => ({ k: `seferi-${anahtar(sehir)}`, y: `${sehir} seferi,` }),
  yolculari: (sehir: string): Parca => ({ k: `yolculari-${anahtar(sehir)}`, y: `${sehir} yolcularımızın` }),
  seferineHos: (sehir: string): Parca => ({ k: `hosgeldiniz-${anahtar(sehir)}`, y: `${sehir} seferine hoş geldiniz.` }),
  otogarinaVardik: (sehir: string): Parca => ({ k: `vardik-${anahtar(sehir)}`, y: `${sehir} otogarına vardık.` }),
  perondanKalkacak: (n: number) => peronlu(n, "perondan kalkacaktır."),
  peronaGelmeleri: (n: number) => peronlu(n, "perona gelmeleri rica olunur."),
  perondanHareket: (n: number) => peronlu(n, "perondan hareket etmek üzeredir."),
  peronaYanasti: (n: number) => peronlu(n, "perona yanaşmıştır."),
  sonCagri: () => sabit("Son çağrı."),
  kemer: () => sabit("Kemerlerinizi takmayı unutmayınız. İyi yolculuklar dileriz."),
  mola: () => sabit("Sayın yolcularımız, otobüsümüz kısa bir mola verecektir. Lütfen mola süresine dikkat ediniz."),
  sonaErdi: () => sabit("Yolculuğumuz sona erdi, bizi tercih ettiğiniz için teşekkür ederiz."),
  inecek: () => sabit("İnecek yolcularımız lütfen eşyalarını unutmasın."),
};

export const ANONS = {
  kalkis: (firma: string, saatDk: number, nereye: string, peron: number): Parca[] => [
    P.sayin(), P.firma(firma), ...P.saat(saatDk), P.seferi(nereye), P.perondanKalkacak(peron), P.yolculari(nereye), P.peronaGelmeleri(peron),
  ],
  sonCagri: (firma: string, nereye: string, peron: number): Parca[] => [P.sonCagri(), P.firma(firma), P.seferi(nereye), P.perondanHareket(peron)],
  yanasti: (firma: string, nereden: string, peron: number): Parca[] => [P.firma(firma), P.seferi(nereden), P.peronaYanasti(peron)],
  hosgeldiniz: (nereye: string): Parca[] => [P.degerli(), P.seferineHos(nereye), P.kemer()],
  mola: (): Parca[] => [P.mola()],
  vardik: (sehir: string, son: boolean): Parca[] => [P.otogarinaVardik(sehir), son ? P.sonaErdi() : P.inecek()],
};

/** Seslendirilecek bütün parçalar (kayıt üretimi için). */
export function tumParcalar(sehirler: string[], firmalar: string[], peronSayisi = 32): Parca[] {
  const hepsi: Parca[] = [P.sayin(), P.degerli(), P.sonCagri(), P.kemer(), P.mola(), P.sonaErdi(), P.inecek()];
  for (const f of firmalar) hepsi.push(P.firma(f));
  for (let dk = 0; dk < 1440; dk += 60) hepsi.push(P.saat(dk)[0]!);
  for (let d = 1; d < 60; d++) hepsi.push(P.saat(d)[1]!);
  for (const c of sehirler) hepsi.push(P.seferi(c), P.yolculari(c), P.seferineHos(c), P.otogarinaVardik(c));
  for (let n = 1; n <= peronSayisi; n++) hepsi.push(P.perondanKalkacak(n), P.peronaGelmeleri(n), P.perondanHareket(n), P.peronaYanasti(n));
  const gorulen = new Map<string, Parca>();
  for (const p of hepsi) gorulen.set(p.k, p);
  return [...gorulen.values()];
}
