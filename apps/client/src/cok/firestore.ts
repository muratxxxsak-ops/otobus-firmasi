// Çok oyunculu oda deposu: Firebase Firestore (Son-Durak projesindeki hesap).
// Firebase web ayarları gizli değildir; erişimi Firestore kuralları korur.
import { initializeApp, type FirebaseApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, type User } from "firebase/auth";
import {
  collection, deleteDoc, doc, getDoc, getFirestore, onSnapshot, runTransaction, setDoc, type Firestore,
} from "firebase/firestore";
import type { Command, Istek, OdaDepo, OdaDurumu, Oyuncu } from "@otobus/sim-core";
import { coz, parcala, sikistir } from "./sikistir";

export const firebaseAyarlari = {
  apiKey: "AIzaSyA-bGQzWSpqB2rXzp60V-1cm_VgDouyOC4",
  authDomain: "son-durak-49c39.firebaseapp.com",
  projectId: "son-durak-49c39",
  storageBucket: "son-durak-49c39.firebasestorage.app",
  messagingSenderId: "1097238517651",
  appId: "1:1097238517651:web:a864abd59c51c1632bba66",
};

const KOK = "otobusOdalari";

let app: FirebaseApp | undefined;
let db: Firestore | undefined;
function baslat(): { app: FirebaseApp; db: Firestore } {
  app ??= initializeApp(firebaseAyarlari, "otobus");
  db ??= getFirestore(app);
  return { app, db };
}

/** Google ile giriş; zaten girişliyse hemen döner. iPhone'da açılır pencere engellenirse yönlendirmeyle girer. */
export async function girisYap(): Promise<{ uid: string; ad: string }> {
  const auth = getAuth(baslat().app);
  const mevcut = await new Promise<User | null>((r) => { const k = onAuthStateChanged(auth, (u) => { k(); r(u); }); });
  if (mevcut) return { uid: mevcut.uid, ad: mevcut.displayName ?? "Oyuncu" };
  await getRedirectResult(auth).catch(() => null);
  if (auth.currentUser) return { uid: auth.currentUser.uid, ad: auth.currentUser.displayName ?? "Oyuncu" };
  const saglayici = new GoogleAuthProvider();
  try {
    const s = await signInWithPopup(auth, saglayici);
    return { uid: s.user.uid, ad: s.user.displayName ?? "Oyuncu" };
  } catch (e) {
    const kod = (e as { code?: string }).code;
    if (kod === "auth/popup-blocked" || kod === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, saglayici);
    }
    throw e;
  }
}

export function firestoreDepo(kod: string): OdaDepo {
  const { db } = baslat();
  const oda = doc(db, KOK, kod);
  const kayitlar = collection(oda, "kayit");
  const istekler = collection(oda, "istekler");
  const oyuncular = collection(oda, "oyuncular");
  type Belge = OdaDurumu & { kayitParca?: number; kayitBicim?: string };

  async function kayitParcalari(dk: number, veri: string) {
    const { bicim, metin } = await sikistir(veri);
    return { bicim, parcalar: parcala(metin).map((v) => ({ v, dk })) };
  }

  return {
    async olustur(d, kayit) {
      const { bicim, parcalar } = await kayitParcalari(d.kayitDk, kayit);
      return runTransaction(db, async (tx) => {
        if ((await tx.get(oda)).exists()) return false;
        tx.set(oda, { ...d, kayitParca: parcalar.length, kayitBicim: bicim });
        parcalar.forEach((p, i) => tx.set(doc(kayitlar, `p${i}`), p));
        return true;
      });
    },
    async durumOku() {
      const s = await getDoc(oda);
      return s.exists() ? (s.data() as OdaDurumu) : null;
    },
    durumDinle(cb) {
      return onSnapshot(oda, (s) => { if (s.exists() && !s.metadata.hasPendingWrites) cb(s.data() as OdaDurumu); }, () => {});
    },
    async kayitOku() {
      for (let deneme = 0; deneme < 5; deneme++) {
        const b = (await getDoc(oda)).data() as Belge | undefined;
        if (!b?.kayitParca) return null;
        const p = await Promise.all(Array.from({ length: b.kayitParca }, (_, i) => getDoc(doc(kayitlar, `p${i}`))));
        const veriler = p.map((x) => x.data() as { v: string; dk: number } | undefined);
        if (veriler.every((x) => x && x.dk === b.kayitDk)) {
          return { dk: b.kayitDk, veri: await coz(b.kayitBicim ?? "yok", veriler.map((x) => x!.v).join("")) };
        }
        // Tam o sırada yeni kayıt yazılıyordu: tekrar oku
        await new Promise((r) => setTimeout(r, 300));
      }
      return null;
    },
    async kurucuYaz(ben, nabiz, d, kayit) {
      const yeni = kayit ? await kayitParcalari(kayit.dk, kayit.veri) : undefined;
      return runTransaction(db, async (tx) => {
        const s = await tx.get(oda);
        const b = s.data() as Belge | undefined;
        if (!b || b.kurucu !== ben || b.nabiz !== nabiz) return false;
        const ek: Partial<Belge> = { ...d };
        if (yeni) {
          ek.kayitParca = yeni.parcalar.length;
          ek.kayitBicim = yeni.bicim;
          yeni.parcalar.forEach((p, i) => tx.set(doc(kayitlar, `p${i}`), p));
        }
        tx.update(oda, ek);
        return true;
      });
    },
    async devral(eski, nabiz, yeni) {
      return runTransaction(db, async (tx) => {
        const b = (await tx.get(oda)).data() as Belge | undefined;
        if (!b || b.kurucu !== eski || b.nabiz !== nabiz) return false;
        tx.update(oda, { kurucu: yeni, nabiz: nabiz + 1 });
        return true;
      });
    },
    async istekGonder(i) {
      await setDoc(doc(istekler, i.id), { o: i.o, c: JSON.stringify(i.c) });
    },
    istekleriDinle(cb) {
      return onSnapshot(istekler, (s) => {
        cb(s.docs.map((x) => { const v = x.data() as { o: string; c: string }; return { id: x.id, o: v.o, c: JSON.parse(v.c) as Command } satisfies Istek; }));
      }, () => {});
    },
    async istekSil(ids) {
      await Promise.all(ids.map((id) => deleteDoc(doc(istekler, id))));
    },
    async oyuncuYaz(oid, o) {
      await setDoc(doc(oyuncular, oid), o);
    },
    oyunculariDinle(cb) {
      return onSnapshot(oyuncular, (s) => {
        const o: Record<string, Oyuncu> = {};
        for (const x of s.docs) o[x.id] = x.data() as Oyuncu;
        cb(o);
      }, () => {});
    },
  };
}

/** Oda kodu var mı (katılmadan önce hızlı kontrol). */
export async function odaVarMi(kod: string): Promise<boolean> {
  const { db } = baslat();
  return (await getDoc(doc(db, KOK, kod))).exists();
}

