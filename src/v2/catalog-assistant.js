import { productVisualFor } from './product-images.js';

const aisleByType = Object.freeze({
  produce:'produce', dairy:'cool', protein:'cool', chilled:'cool', pantry:'pantry', bakery:'pantry',
  cleaning:'cleaning', drinks:'drinks', care:'care', pets:'pets', household:'household', stationery:'stationery', hardware:'hardware'
});
const labelByAisle = Object.freeze({
  produce:'Frutas y verduras',cool:'Refrigerados',pantry:'Despensa',cleaning:'Limpieza',
  drinks:'Bebidas',care:'Higiene',pets:'Mascotas',household:'Hogar',stationery:'Papelería',hardware:'Ferretería',other:'Sin categoría'
});
const declaredAisles = [
  ['produce', /\b(?:frutas?|verduras?|vegetales?|hortalizas?)\b/u],
  ['cool', /\b(?:refrigerados?|congelados?|lacteos?|carnes?|proteinas?)\b/u],
  ['pantry', /\b(?:despensa|abarrotes|granos?|panaderia|conservas?)\b/u],
  ['cleaning', /\b(?:limpieza|aseo del hogar)\b/u],
  ['drinks', /\b(?:bebidas?|jugos?)\b/u],
  ['care', /\b(?:higiene|cuidado personal)\b/u],
  ['pets', /\b(?:mascotas?|alimento animal)\b/u],
  ['household', /\b(?:hogar|accesorios del hogar)\b/u],
  ['stationery', /\b(?:papeleria|utiles escolares)\b/u],
  ['hardware', /\b(?:ferreteria|herramientas?)\b/u]
];

export function createCatalogAssistant(schedule = callback => {
  if (typeof globalThis.requestIdleCallback === 'function') return globalThis.requestIdleCallback(callback,{timeout:250});
  return globalThis.setTimeout(() => callback(),0);
}) {
  const cache = new Map();
  let revision = 0;
  function analyze(name, category='') {
    const key = JSON.stringify([name,category]);
    if (cache.has(key)) return cache.get(key);
    const visual = Object.freeze(productVisualFor(name,category));
    const declared = typeof category==='string' ? category.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase() : '';
    // Keep an explicitly assigned, recognized aisle. No writes to products or tax data.
    const aisle=declaredAisles.find(([,matches])=>matches.test(declared))?.[0] ?? aisleByType[visual.category] ?? 'other';
    const info=Object.freeze({visual,aisle,label:labelByAisle[aisle]});
    if (cache.size>=800) cache.delete(cache.keys().next().value);
    cache.set(key,info);
    return info;
  }
  function prepare(rows) {
    const pass=++revision;
    const list=Array.isArray(rows)?rows:[];
    // Analyze in small slices and warm only a bounded number of entries.
    const max=Math.min(list.length,240);
    let next=0;
    function slice() {
      if (pass!==revision) return;
      const end=Math.min(max,next+24);
      for(;next<end;next++) {
        const row=list[next];
        if (row && row.active!==false) analyze(row.name,row.category || '');
      }
      if(next<max) schedule(slice);
    }
    if (max) schedule(slice);
  }
  return {analyze,prepare};
}
