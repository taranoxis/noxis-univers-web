const name = 'noxis-playlists-local-audio';
let opening;

function connect() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('Local media storage is unavailable.'));
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('tracks', {keyPath:'id'});
        request.result.createObjectStore('audio');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { opening = null; throw error; });
  }
  return opening;
}

async function transaction(stores, mode, action) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let request;
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error || new Error('Local operation cancelled.'));
    try { request = action(tx); }
    catch (error) {
      try { tx.abort(); } catch {}
      reject(error);
    }
  });
}

export const readLibrary = () => transaction('tracks', 'readonly', tx => tx.objectStore('tracks').getAll());
export const readAudio = id => transaction('audio', 'readonly', tx => tx.objectStore('audio').get(id));
export function saveLocalTrack(track, file) {
  return transaction(['tracks','audio'], 'readwrite', tx => {
    tx.objectStore('tracks').add(track);
    tx.objectStore('audio').add(file, track.id);
  });
}
export function removeLocalTrack(id) {
  return transaction(['tracks','audio'], 'readwrite', tx => {
    tx.objectStore('tracks').delete(id);
    tx.objectStore('audio').delete(id);
  });
}
