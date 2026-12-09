import { visualReference } from './product-images.js';

const prefix = 'mi-compra-photo-picks:v1:';
const limit = 350;
export function photoPreferenceKey(name) {
  if (typeof name !== 'string' || name.length > 150) return '';
  return name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/gu,' ');
}

// Exact normalized name only: a photo choice must never rename or merge products,
// nor escape the account namespace in a shared browser.
export function photoPreferences(storage) {
  const memory = new Map();
  function read(user) {
    if (!memory.has(user)) {
      let result = [];
      try {
        const raw=JSON.parse(storage?.getItem(prefix+encodeURIComponent(user)) ?? '[]');
        if (Array.isArray(raw)) result=raw.slice(-limit).filter(entry=>Array.isArray(entry) && entry.length===2
          && photoPreferenceKey(entry[0])===entry[0] && entry[0] && visualReference(entry[1]));
      } catch { /* unavailable or stale cache */ }
      memory.set(user,new Map(result));
    }
    return memory.get(user);
  }
  return {
    get(user,name) { return user ? read(user).get(photoPreferenceKey(name)) || '' : ''; },
    set(user,name,asset) {
      const key=photoPreferenceKey(name);
      if (!user || !key || (asset!=='' && !visualReference(asset))) return {saved:false,persistent:false};
      const records=read(user);
      records.delete(key);
      if (asset) records.set(key,asset);
      if (records.size>limit) records.delete(records.keys().next().value);
      try {
        if (storage) {
          storage.setItem(prefix+encodeURIComponent(user),JSON.stringify([...records]));
          return {saved:true,persistent:true};
        }
      } catch { /* session memory still works */ }
      return {saved:true,persistent:false};
    }
  };
}
