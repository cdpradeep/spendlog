/* Spendlog: on-device storage.
   Everything lives in this browser's IndexedDB. If IndexedDB is unavailable the
   app keeps working from memory for the session and says so in Settings.
   Amounts are integers in minor units (paise / cents). */

const DB_NAME = 'spendlog';
const DB_VERSION = 1;

let db = null;
let persistent = false;
const mem = { expenses: new Map(), meta: new Map() };

const wrap = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const finished = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });

export async function openDb() {
  if (db) return { persistent: true };
  try {
    if (!('indexedDB' in globalThis) || !globalThis.indexedDB) throw new Error('IndexedDB unavailable');
    db = await new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('expenses')) {
          d.createObjectStore('expenses', { keyPath: 'id' }).createIndex('ts', 'ts');
        }
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Database is blocked'));
    });
    db.onversionchange = () => {
      db.close();
      db = null;
    };
    persistent = true;
  } catch {
    db = null;
    persistent = false;
  }
  return { persistent };
}

async function handle() {
  if (!db && persistent) await openDb();
  return db;
}

export const isPersistent = () => persistent;

/* ---------- Expenses --------------------------------------------------- */

export async function allExpenses() {
  const d = await handle();
  if (!d) return [...mem.expenses.values()];
  return wrap(d.transaction('expenses').objectStore('expenses').getAll());
}

export async function putExpense(e) {
  return putExpenses([e]);
}

export async function putExpenses(list) {
  const d = await handle();
  if (!d) {
    list.forEach((e) => mem.expenses.set(e.id, e));
    return;
  }
  const tx = d.transaction('expenses', 'readwrite');
  const s = tx.objectStore('expenses');
  list.forEach((e) => s.put(e));
  await finished(tx);
}

export async function deleteExpense(id) {
  const d = await handle();
  if (!d) {
    mem.expenses.delete(id);
    return;
  }
  const tx = d.transaction('expenses', 'readwrite');
  tx.objectStore('expenses').delete(id);
  await finished(tx);
}

/* ---------- Settings and small bits of state ---------------------------- */

export async function getMeta(key, fallback = null) {
  const d = await handle();
  if (!d) return mem.meta.has(key) ? mem.meta.get(key) : fallback;
  const row = await wrap(d.transaction('meta').objectStore('meta').get(key));
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  const d = await handle();
  if (!d) {
    mem.meta.set(key, value);
    return;
  }
  const tx = d.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await finished(tx);
}

/* ---------- Erase ----------------------------------------------------- */

export async function eraseEverything() {
  mem.expenses.clear();
  mem.meta.clear();
  const d = await handle();
  if (!d) return;
  const tx = d.transaction(['expenses', 'meta'], 'readwrite');
  tx.objectStore('expenses').clear();
  tx.objectStore('meta').clear();
  await finished(tx);
}

/* ---------- Storage durability ---------------------------------------- */

export async function requestPersist() {
  try {
    if (!navigator.storage?.persist) return false;
    if (navigator.storage.persisted && (await navigator.storage.persisted())) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function storageIsPersisted() {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  } catch {
    return false;
  }
}
