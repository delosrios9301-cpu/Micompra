import iconData from './openmoji-products.json' with { type:'json' };

function normalizeIconName(value) {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').trim().replace(/\s+/gu,' ');
}
// Bundle only the selected local images, never interpret product names as paths or SVG.
export const iconReferences=iconData.map(row=>Object.freeze({
  key:row.key,category:row.category,family:row.category,label:row.label,
  terms:row.aliases.join(' '),src:'data:image/svg+xml,'+encodeURIComponent(row.svg),
  attribution:'OpenMoji'
}));
const byAlias=new Map();
for(const [index,row] of iconData.entries()) for(const alias of row.aliases) {
  const key=normalizeIconName(alias);
  if (byAlias.has(key)) throw Error('Duplicate icon alias: '+key);
  byAlias.set(key,iconReferences[index]);
}
const freshVariation=/\s+(?:fresc[ao]s?|madu[r]?as?|maduros?|crudas?|crudos?|organicos?|organicas?)$/u;
export function extendedIconFor(normalized) {
  if(typeof normalized!=='string' || !normalized || normalized.length>120) return null;
  const name=normalizeIconName(normalized);
  const exact=byAlias.get(name);
  if(exact)return exact;
  const plausible=byAlias.get(name.replace(freshVariation,''));
  return plausible?.category==='produce' ? plausible : null;
}
