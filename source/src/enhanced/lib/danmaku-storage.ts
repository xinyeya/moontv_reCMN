import type { AnimeOption } from './danmaku.client';

export type PlayerComment = {
  text: string;
  time: number;
  mode: number;
  color: string;
};
const TTL = 3 * 24 * 60 * 60 * 1000;

// Plus uses IndexedDB for large comment lists. Keep keys tied to the actual
// endpoint so changing the selected source never returns another source's data.
async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('maoying-danmaku-v1', 1);
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      reject(new Error('弹幕缓存暂不可用'));
    }, 1000);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('comments');
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (settled) request.result.close();
      else {
        settled = true;
        resolve(request.result);
      }
    };
    request.onerror = () => {
      clearTimeout(timeout);
      settled = true;
      reject(request.error);
    };
  });
}

export async function readComments(
  key: string
): Promise<PlayerComment[] | null> {
  try {
    const db = await database();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('comments');
      const request = tx.objectStore('comments').get(key);
      request.onsuccess = () => {
        const entry = request.result;
        resolve(
          entry && Date.now() - entry.timestamp < TTL ? entry.comments : null
        );
      };
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    return null;
  }
}

export async function writeComments(
  key: string,
  comments: PlayerComment[]
): Promise<void> {
  try {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('comments', 'readwrite');
      const store = tx.objectStore('comments');
      store.put({ comments, timestamp: Date.now() }, key);
      const entries: { key: IDBValidKey; timestamp: number }[] = [];
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (item) {
          if (Date.now() - item.value.timestamp >= TTL) item.delete();
          else entries.push({ key: item.key, timestamp: item.value.timestamp });
          item.continue();
        } else {
          entries.sort((a, b) => b.timestamp - a.timestamp);
          entries.slice(20).forEach((entry) => store.delete(entry.key));
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    /* Private mode/storage limits must not interrupt playback. */
  }
}

type Selection = {
  anime: AnimeOption;
  episodeNumber: number;
  timestamp: number;
};
export function rememberSelection(
  title: string,
  episodeIndex: number,
  anime: AnimeOption,
  episodeNumber: number
) {
  try {
    const memories = JSON.parse(
      localStorage.getItem('maoying-danmaku-selections') || '{}'
    );
    memories[JSON.stringify([title, episodeIndex])] = {
      anime,
      episodeNumber,
      timestamp: Date.now(),
    };
    const entries = Object.entries(memories) as [string, Selection][];
    entries.sort((a, b) => b[1].timestamp - a[1].timestamp);
    localStorage.setItem(
      'maoying-danmaku-selections',
      JSON.stringify(Object.fromEntries(entries.slice(0, 20)))
    );
  } catch {
    /* Optional preference. */
  }
}

export function recallSelection(
  title: string,
  episodeIndex: number
): Selection | null {
  try {
    const entry = JSON.parse(
      localStorage.getItem('maoying-danmaku-selections') || '{}'
    )[JSON.stringify([title, episodeIndex])];
    return entry &&
      Date.now() - entry.timestamp < TTL &&
      entry.anime?.episodes?.[entry.episodeNumber - 1]
      ? entry
      : null;
  } catch {
    return null;
  }
}
