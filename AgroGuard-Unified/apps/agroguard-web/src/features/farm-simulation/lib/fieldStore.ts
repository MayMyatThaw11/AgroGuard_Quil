import { itemKey, type QueuedItem, type SendOutcome } from './fieldQueue.ts';

export interface Entry {
  scope: string;
  key: string;
  item: QueuedItem;
  issue?: string;
}

let opening: Promise<IDBDatabase> | undefined;

function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('agriquill.fieldQueue.v2', 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('entries')) {
          const store = request.result.createObjectStore('entries', { keyPath: ['scope', 'key'] });
          store.createIndex('scope', 'scope');
        }
        request.result.createObjectStore('unassigned', { keyPath: 'digest' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        db.onclose = () => {
          opening = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close other farm tabs and retry.'));
    }).catch((err) => {
      opening = undefined;
      throw err;
    });
  }
  return opening;
}

export async function archiveLegacyQueue() {
  const raw = localStorage.getItem('agriquill.fieldQueue.v1');
  if (!raw) return false;
  const items: unknown = JSON.parse(raw);
  if (!Array.isArray(items)) throw new Error('Unreadable legacy queue');
  if (!items.length) return false;
  const rows = await Promise.all(
    items.map(async (item) => {
      const payload = JSON.stringify(item);
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
      return { digest, item };
    })
  );
  const db = await database();
  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction('unassigned', 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve(true);
    tx.onabort = () => reject(tx.error ?? new Error('Legacy archive failed'));
    try {
      const store = tx.objectStore('unassigned');
      for (const row of rows) store.put(row);
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}

async function edit(
  scope: string,
  key: string,
  change: (current: Entry | undefined, store: IDBObjectStore) => Entry | undefined
) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('entries', 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Device storage unavailable'));
    const store = tx.objectStore('entries');
    const request = store.get([scope, key]);
    request.onsuccess = () => {
      try {
        const next = change(request.result, store);
        if (next === request.result) return;
        if (next) store.put(next);
        else store.delete([scope, key]);
      } catch (err) {
        tx.abort();
        reject(err);
      }
    };
  });
}

export async function entries(scope: string): Promise<Entry[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('entries');
    const request = tx.objectStore('entries').index('scope').getAll(scope);
    tx.oncomplete = () =>
      resolve(
        (request.result as Entry[]).sort(
          (a, b) =>
            Number(a.item.kind === 'photo') - Number(b.item.kind === 'photo') ||
            a.item.queuedAt.localeCompare(b.item.queuedAt)
        )
      );
    tx.onabort = () => reject(tx.error);
  });
}

export async function earlierDrafts(account: string, scope: string): Promise<number> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('entries');
    const request = tx.objectStore('entries').getAllKeys();
    tx.oncomplete = () =>
      resolve(
        request.result.filter((key) => {
          if (!Array.isArray(key) || key[0] === scope || typeof key[0] !== 'string') return false;
          return key[0].startsWith('[' + JSON.stringify(account) + ',');
        }).length
      );
    tx.onabort = () => reject(tx.error);
  });
}

export function persist(scope: string, item: QueuedItem) {
  const key = item.kind === 'reading' ? item.id : itemKey(item);
  return edit(scope, key, (current) => {
    if (current && item.kind === 'reading') throw new Error('Reading ID already stored');
    if (current?.issue && item.kind === 'decision') throw new Error('Review the existing decision first');
    return { scope, key, item };
  });
}

export function clearReviewedDecision(row: Entry) {
  return edit(row.scope, row.key, (current) => {
    if (current?.issue && current.item.kind === 'decision' && row.item.kind === 'decision' &&
        current.item.id === row.item.id && current.item.body.proposal_id === row.item.body.proposal_id &&
        current.item.body.decision === row.item.body.decision && current.issue === row.issue) {
      return undefined;
    }
    return current;
  });
}

export async function isCurrent(entry: Entry) {
  const db = await database();
  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction('entries');
    const request = tx.objectStore('entries').get([entry.scope, entry.key]);
    tx.oncomplete = () => {
      const current = request.result as Entry | undefined;
      resolve(
        Boolean(current && !current.issue && current.item.id === entry.item.id && current.item.kind === entry.item.kind)
      );
    };
    tx.onabort = () => reject(tx.error);
  });
}

export function settle(current: Entry | undefined, sent: Entry, outcome: SendOutcome): Entry | undefined {
  if (!current || current.issue || current.item.id !== sent.item.id || current.item.kind !== sent.item.kind)
    return current;
  if (outcome.result === 'retry') return current;
  if (outcome.result === 'conflict') {
    return { ...current, item: outcome.remaining ?? current.item, issue: outcome.message };
  }
  const item = current.item;
  if (item.kind === 'reading' && item.body.photo_base64 && outcome.photoPending) {
    return { ...current, item: { ...item, kind: 'photo' } };
  }
  return undefined;
}

export function acknowledge(sent: Entry, outcome: SendOutcome) {
  return edit(sent.scope, sent.key, (current, store) => {
    const next = settle(current, sent, outcome);
    if (
      next !== current &&
      outcome.result === 'conflict' &&
      outcome.photoPending &&
      sent.item.kind === 'reading' &&
      sent.item.body.photo_base64
    ) {
      store.put({ scope: sent.scope, key: 'photo:' + sent.item.id, item: { ...sent.item, kind: 'photo' } });
    }
    return next;
  });
}

export function correctReading(entry: Entry, values: Record<string, number>, id: string) {
  return edit(entry.scope, entry.key, (current, store) => {
    if (!current?.issue || current.item.kind !== 'reading' || current.item.id !== entry.item.id) {
      throw new Error('This draft has changed');
    }
    const original = current.item.body.values;
    if (
      !Object.keys(original).length ||
      Object.keys(values).length !== Object.keys(original).length ||
      Object.keys(original).some((key) => !Number.isFinite(values[key]))
    )
      throw new Error('Invalid correction');
    const item = { ...current.item, id, queuedAt: new Date().toISOString(), body: { ...current.item.body, values } };
    store.add({ scope: current.scope, key: id, item });
    return undefined;
  });
}
