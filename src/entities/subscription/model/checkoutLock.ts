import { checkoutKey } from './checkoutContext';

// Longer than the 30s checkout timeout plus client IP lookup. Expiry only
// releases the owner. The request ID stays reserved until the order is resolved.
const LEASE_MS = 60_000;

type Lease = { owner: string; expiresAt: number; web: boolean };
type Guard = (change: () => boolean) => Promise<boolean>;

function transaction(
    key: string,
    run: (store: IDBObjectStore, lease: Lease | undefined) => boolean,
): Promise<boolean> {
    return new Promise((resolve, reject) => {
        const db = indexedDB.open('inctagram:payment:v4', 1);

        db.onupgradeneeded = () => db.result.createObjectStore('claims');
        db.onerror = () => reject(db.error);
        db.onsuccess = () => {
            const connection = db.result;

            try {
                const tx = connection.transaction('claims', 'readwrite');
                const store = tx.objectStore('claims');
                const get = store.get(key);
                let result = false;

                get.onsuccess = () => {
                    const lease: Lease | undefined = get.result;

                    result = run(store, lease);
                };
                tx.oncomplete = () => resolve(result);
                tx.onabort = () => reject(tx.error);
            } catch (error) {
                reject(error);
            } finally {
                connection.close();
            }
        };
    });
}

function active(lease: Lease | undefined): boolean {
    return !!lease && lease.expiresAt > Date.now();
}

export async function checkoutBusy(userId: string): Promise<boolean> {
    const key = checkoutKey(userId);

    if (navigator.locks) {
        const { held } = await navigator.locks.query();

        if (held?.some(lock => lock.name === key)) return true;
        if (!globalThis.indexedDB) return false;
    }

    return transaction(
        key,
        (_, lease) => active(lease) && !(navigator.locks && lease?.web),
    );
}

export async function withCheckoutLock(
    userId: string,
    work: (guard: Guard) => Promise<boolean>,
): Promise<boolean> {
    const key = checkoutKey(userId);

    if (navigator.locks) {
        return navigator.locks.request(key, { ifAvailable: true }, lock =>
            lock ? runWithLease(key, work, true) : false,
        );
    }

    return runWithLease(key, work, false);
}

// Tabs sharing storage can have different Web Locks support. Coordinate those
// tabs in the same store, keeping the native lock for the entire operation.
async function runWithLease(
    key: string,
    work: (guard: Guard) => Promise<boolean>,
    web: boolean,
): Promise<boolean> {
    if (web && !globalThis.indexedDB) return work(async change => change());
    const owner = crypto.randomUUID();
    // Only the claim and guarded writes need transactions, never the network wait.
    const acquired = await transaction(key, (store, lease) => {
        // Acquiring this Web Lock proves a previous native holder has gone.
        if (active(lease) && !(web && lease?.web)) return false;
        store.put({ owner, web, expiresAt: Date.now() + LEASE_MS }, key);

        return true;
    });

    if (!acquired) return false;
    try {
        return await work(change =>
            transaction(
                key,
                (_, lease) =>
                    lease?.owner === owner && (web || active(lease)) && change(),
            ),
        );
    } finally {
        await transaction(key, (store, lease) => {
            if (lease?.owner === owner) store.delete(key);

            return true;
        });
    }
}
