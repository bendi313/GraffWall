// Petit accès à IndexedDB : le stockage du navigateur, qui survit au
// rechargement de la page.

const NOM_BASE = "graffwall";
const MAGASINS = ["graffs", "joueurs", "divers"] as const;
export type Magasin = (typeof MAGASINS)[number];

let base: Promise<IDBDatabase> | undefined;

function ouvrir(): Promise<IDBDatabase> {
  base ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NOM_BASE, 1);
    req.onupgradeneeded = () => {
      for (const m of MAGASINS) if (!req.result.objectStoreNames.contains(m)) req.result.createObjectStore(m);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return base;
}

function requete<T>(magasin: Magasin, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return ouvrir().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = action(db.transaction(magasin, mode).objectStore(magasin));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const stockage = {
  lire: <T>(magasin: Magasin, cle: string) => requete<T | undefined>(magasin, "readonly", (s) => s.get(cle)),
  tout: <T>(magasin: Magasin) => requete<T[]>(magasin, "readonly", (s) => s.getAll()),
  ecrire: (magasin: Magasin, cle: string, valeur: unknown) => requete<unknown>(magasin, "readwrite", (s) => s.put(valeur, cle)),
  effacer: (magasin: Magasin, cle: string) => requete<unknown>(magasin, "readwrite", (s) => s.delete(cle)),
  vider: (magasin: Magasin) => requete<unknown>(magasin, "readwrite", (s) => s.clear()),
};
