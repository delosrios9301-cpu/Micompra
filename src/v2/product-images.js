import { typeCutouts } from './product-cutouts.js';
import { extendedIconFor, iconReferences } from './extended-product-icons.js';

// Enrichment is visual only. Do not use an alias, category or typo match as a product ID.
const PHOTOS = Object.freeze({
  naranja: new URL('./assets/producto-naranja.webp', import.meta.url).href,
  tomate: new URL('./assets/producto-tomate.webp', import.meta.url).href,
  lechuga: new URL('./assets/producto-lechuga.webp', import.meta.url).href,
  leche: new URL('./assets/producto-leche.webp', import.meta.url).href,
  huevos: new URL('./assets/producto-huevos.webp', import.meta.url).href,
  arroz: new URL('./assets/producto-arroz.webp', import.meta.url).href,
  banano: new URL('./assets/producto-banano.webp', import.meta.url).href,
  jugo: new URL('./assets/producto-jugo.webp', import.meta.url).href,
  pan: new URL('./assets/producto-pan.webp', import.meta.url).href,
  jabon: new URL('./assets/producto-jabon.webp', import.meta.url).href,
  detergente: new URL('./assets/producto-detergente.webp', import.meta.url).href,
  bolsa: new URL('./assets/producto-bolsa.webp', import.meta.url).href
});

// Brand-neutral photorealistic references; never a claim about an exact SKU.
const TYPE_PHOTOS = Object.freeze({
  'fettuccine': new URL('./assets/producto-fettuccine.webp', import.meta.url).href,
  'toothpaste': new URL('./assets/producto-toothpaste.webp', import.meta.url).href,
  'tomato-paste': new URL('./assets/producto-tomato-paste.webp', import.meta.url).href,
  'spaghetti': new URL('./assets/producto-spaghetti.webp', import.meta.url).href,
  'pasta': new URL('./assets/producto-pasta.webp', import.meta.url).href,
  'oil': new URL('./assets/producto-oil.webp', import.meta.url).href,
  'zip-bag': new URL('./assets/producto-zip-bag.webp', import.meta.url).href,
  'carrot': new URL('./assets/producto-carrot.webp', import.meta.url).href,
  'frozen-fries': new URL('./assets/producto-frozen-fries.webp', import.meta.url).href,
  'potato-chips': new URL('./assets/producto-potato-chips.webp', import.meta.url).href,
  'raw-potato': new URL('./assets/producto-raw-potato.webp', import.meta.url).href,
  'cooked-fries': new URL('./assets/producto-cooked-fries.webp', import.meta.url).href,
  'apple': new URL('./assets/producto-apple.webp', import.meta.url).href,
  'mandarin': new URL('./assets/producto-mandarin.webp', import.meta.url).href,
  'onion': new URL('./assets/producto-onion.webp', import.meta.url).href,
  'plantain': new URL('./assets/producto-plantain.webp', import.meta.url).href,
  'cucumber': new URL('./assets/producto-cucumber.webp', import.meta.url).href,
  'bell-pepper': new URL('./assets/producto-bell-pepper.webp', import.meta.url).href,
  'chicken': new URL('./assets/producto-chicken.webp', import.meta.url).href,
  'salmon': new URL('./assets/producto-salmon.webp', import.meta.url).href,
  'cheese': new URL('./assets/producto-cheese.webp', import.meta.url).href,
  'yogurt': new URL('./assets/producto-yogurt.webp', import.meta.url).href,
  'tuna-can': new URL('./assets/producto-tuna-can.webp', import.meta.url).href,
  'lentils': new URL('./assets/producto-lentils.webp', import.meta.url).href,
  'toilet-paper': new URL('./assets/producto-toilet-paper.webp', import.meta.url).href,
  'toothbrush': new URL('./assets/producto-toothbrush.webp', import.meta.url).href,
  'dish-soap': new URL('./assets/producto-dish-soap.webp', import.meta.url).href,
  'lotion': new URL('./assets/producto-lotion.webp', import.meta.url).href,
  'dog-food': new URL('./assets/producto-dog-food.webp', import.meta.url).href,
  'crackers': new URL('./assets/producto-crackers.webp', import.meta.url).href,
  'butter': new URL('./assets/producto-butter.webp', import.meta.url).href,
  'seasoning': new URL('./assets/producto-seasoning.webp', import.meta.url).href,
  'bouillon-cube': new URL('./assets/producto-bouillon-cube.webp', import.meta.url).href,
  'margarine': new URL('./assets/producto-margarine.webp', import.meta.url).href,
  'soy-sauce': new URL('./assets/producto-soy-sauce.webp', import.meta.url).href,
  'oregano': new URL('./assets/producto-oregano.webp', import.meta.url).href,
  'avocado': new URL('./assets/producto-avocado.webp', import.meta.url).href,
  'mango': new URL('./assets/producto-mango.webp', import.meta.url).href,
  'pineapple': new URL('./assets/producto-pineapple.webp', import.meta.url).href,
  'strawberry': new URL('./assets/producto-strawberry.webp', import.meta.url).href,
  'broccoli': new URL('./assets/producto-broccoli.webp', import.meta.url).href,
  'garlic': new URL('./assets/producto-garlic.webp', import.meta.url).href,
  'sugar': new URL('./assets/producto-sugar.webp', import.meta.url).href,
  'salt': new URL('./assets/producto-salt.webp', import.meta.url).href,
  'black-beans': new URL('./assets/producto-black-beans.webp', import.meta.url).href,
  'oats': new URL('./assets/producto-oats.webp', import.meta.url).href,
  'ground-coffee': new URL('./assets/producto-ground-coffee.webp', import.meta.url).href,
  'ground-beef': new URL('./assets/producto-ground-beef.webp', import.meta.url).href,
});

const groups = [
  ['naranja', 'produce', ['naranja', 'naranjas', 'naranja dulce', 'naranjas dulces', 'naranja valencia']],
  ['tomate', 'produce', ['tomate', 'tomates', 'tomate rojo', 'tomates rojos', 'tomate cherry', 'tomates cherry', 'tomate pera']],
  ['lechuga', 'produce', ['lechuga', 'lechugas', 'lechuga verde', 'lechugas verdes', 'lechuga romana', 'lechugas romanas']],
  ['leche', 'dairy', ['leche', 'leche entera', 'leche de vaca', 'leche descremada', 'leche semidescremada', 'leche deslactosada']],
  ['huevos', 'protein', ['huevo', 'huevos', 'huevo de gallina', 'huevos de gallina', 'huevos de granja']],
  ['arroz', 'pantry', ['arroz', 'arroz blanco', 'arroz grano largo', 'arroz de grano largo']],
  ['banano', 'produce', ['banano', 'bananos', 'banana', 'bananas', 'guineo', 'guineos']],
  ['jugo', 'drinks', ['jugo', 'jugos', 'zumo', 'zumos']],
  ['pan', 'bakery', ['pan', 'panes', 'pan blanco', 'pan de molde', 'pan de barra']],
  ['jabon', 'care', ['jabon', 'jabones', 'jabon en barra', 'jabon de tocador']],
  ['detergente', 'cleaning', ['detergente', 'detergentes', 'detergente para ropa']]
];

const exact = new Map(groups.flatMap(([key, category, names]) => names.map(name => [name, { key, category }])));
const single = [...exact].filter(([name]) => /^[a-z]{5,}$/u.test(name));

// Each vector is a compact cutout: no opaque white or colored background.
const cuts = {
  produce: '<path fill="#A8C681" d="M45 12c0 17-5 31-20 31-8 0-12-4-12-10 0-13 16-19 32-21Z"/><path stroke="#52613D" stroke-width="2.6" d="M12 45c8-11 16-17 29-27m-17 15 9 1m-5-5 1-7"/>',
  grocery: '<path fill="#F0E3CF" stroke="#856753" d="m15 12 19 1 14 15-20 19L9 28Z"/><circle cx="21" cy="21" r="3" stroke="#856753"/><path stroke="#856753" stroke-width="2" d="m18 29 10 10m-6-14 10 10m-6-14 10 10m-6-14 10 10"/>',
  dairy: '<path fill="#F2E6C9" d="m14 19 8-9h12l7 10v26H14Z"/><path fill="#C7DDEA" d="M14 25h27v11H14Z"/><path fill="none" stroke="#526976" d="M14 19h27m-19-9v9m12-9v9m-11 21h8"/>',
  protein: '<path fill="#D8916F" d="M13 35c0-9 8-22 15-22s15 13 15 22c0 8-6 12-15 12s-15-4-15-12Z"/><path fill="none" stroke="#FFF4E5" d="M20 32c0-3 2-7 4-9"/>',
  pantry: '<path fill="#DFBC7B" d="M15 12h26l-3 8 2 26H16l2-26Z"/><path fill="#F8ECD0" d="M19 27h18v10H19Z"/><path fill="none" stroke="#806B4F" d="M18 20h20m-14 12h8"/>',
  drinks: '<path fill="#C8DCE7" d="M23 10h10v9c0 3 7 5 7 10v17H16V29c0-5 7-7 7-10Z"/><path fill="#849CB6" d="M23 9h10v5H23Z"/><path fill="#8BA9B6" d="M16 31h24v8H16Z"/>',
  bakery: '<path fill="#DFAB6E" d="M10 31c0-11 11-17 19-17s18 6 18 17c0 8-7 13-18 13S10 39 10 31Z"/><path fill="none" stroke="#9F7040" d="m24 20-4 6m12-6-4 6m12-4-4 6"/>',
  chilled: '<path fill="#BACDDA" d="m10 21 18-9 18 9v17l-18 9-18-9Z"/><path fill="none" stroke="#4F758C" d="M28 12v35M10 21l36 17M46 21 10 38m18-18-4-3m4 3 4-3m-4 23-4 3m4-3 4 3"/>',
  cleaning: '<path fill="#9FC1AD" d="M21 22h14l6 10v15H15V32Z"/><path fill="#587D73" d="M18 12h22v5H24v6h-6Z"/><path fill="none" stroke="#53706B" d="M39 14h7m-3 6 4 2M20 34h16"/>',
  care: '<path fill="#CAB7CB" d="M20 18h16v26H20Z"/><path fill="#9C809D" d="M21 11h14v8H21Z"/><path fill="#EDDDEB" d="M20 27h16v7H20Z"/>',
  pets: '<path fill="#AE9770" d="M12 37c0-5 7-12 16-12s16 7 16 12c0 6-9 9-16 6-7 3-16 0-16-6Z"/><path fill="#AE9770" d="M12 21c-1-4 2-7 5-6 4 1 5 4 4 7-1 4-8 3-9-1Zm23 1c-1-3 0-6 4-7 3-1 6 2 5 6-1 4-8 5-9 1ZM22 16c0-4 2-7 6-7s6 3 6 7-3 6-6 6-6-2-6-6Z"/>'
};

const categoryArt = new Map(Object.entries(cuts).map(([key, cut]) => [
  key,
  'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">' + cut + '</svg>')
]));

const explicitCategories = new Map([
  ['fruta', 'produce'], ['frutas', 'produce'], ['vegetales', 'produce'], ['verduras', 'produce'], ['hortalizas', 'produce'], ['frutas y verduras', 'produce'],
  ['lacteo', 'dairy'], ['lacteos', 'dairy'], ['leche y lacteos', 'dairy'], ['carnes', 'protein'], ['carnes y pescados', 'protein'], ['pollo y huevos', 'protein'],
  ['despensa', 'pantry'], ['abarrotes', 'pantry'], ['granos', 'pantry'], ['conservas', 'pantry'], ['salsas y condimentos', 'pantry'],
  ['bebida', 'drinks'], ['bebidas', 'drinks'], ['jugos', 'drinks'], ['panaderia', 'bakery'], ['reposteria', 'bakery'],
  ['congelados', 'chilled'], ['limpieza', 'cleaning'], ['aseo del hogar', 'cleaning'],
  ['higiene', 'care'], ['cuidado personal', 'care'], ['mascotas', 'pets']
]);

// Rules start at a product type, never a middle ingredient or arbitrary substring.
const heads = [
  ['pets', /^(?:croquetas(?: de| para)?|(?:alimento|comida) para (?:perro|gato|mascota)s?)(?:\b|$)/u],
  ['care', /^(?:pasta dental|crema dental|champu|shampoo|acondicionador|desodorante|protector solar|enjuague bucal|jabon de manos|jabon corporal|cepillo de dientes)(?:\b|$)/u],
  ['cleaning', /^(?:jabon(?: liquido)?|detergentes?|lavaplatos|suavizantes?|cloro|lejia|desinfectantes?|limpiadores?|esponjas?|bolsas de basura)(?:\b|$)/u],
  ['drinks', /^(?:jugos?|zumos?|nectar|bebidas?|gaseosas?|refrescos?|agua|sodas?|te(?: helado)?|cerveza|vino)(?:\b|$)/u],
  ['pantry', /^(?:salsas?|pasta de tomate|pure de tomate|tomates? en lata|atun en lata|conservas?|mermeladas?|aderezos?|vinagre|aceite|harina|arroz|pastas?|cereales?|avena|sal|azucar|lentejas?|frijoles?|porotos?|garbanzos?)(?:\b|$)/u],
  ['dairy', /^(?:leche|yogures?|yogurtes?|yogurts?|quesos?|mantequilla|crema de leche)(?:\b|$)/u],
  ['protein', /^(?:huevos?|carne|pollo|pescado|filete|cerdo|res|pavo|pescados?|atun|salmon|camaron|camarones|tofu)(?:\b|$)/u],
  ['bakery', /^(?:pan(?:es)?|baguettes?|tortillas?|galletas?|croissants?|bollos?|panecillos?)(?:\b|$)/u],
  ['produce', /^(?:naranjas?|tomates?|lechugas?|manzanas?|peras?|pinas?|guineos?|bananas?|platanos?|cebollas?|papas?|zanahorias?|verduras|frutas|pepinos?|aguacates?|pimentones?|brocoli|ajos?|yucas?|limones?|mandarinas?|mangos?)(?:\b|$)/u]
];

const amount = '\\d+(?:[.,]\\d+)?';
const unit = '(?:kg|g|gr|lb|oz|ml|l|lt|litros?|libras?|kilos?|kilogramos?|gramos?|unidad(?:es)?|uds?\\.?)';
const leading = new RegExp('^' + amount + '(?:\\s*' + unit + '\\s+(?:de\\s+)?|\\s+)(?=\\p{L})', 'u');
const trailing = new RegExp('[, ]+' + amount + '\\s*' + unit + '$', 'u');

function normalize(value) {
  if (typeof value !== 'string' || value.length > 200) return '';
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[-\u2010-\u2015]+/gu, ' ').trim().replace(/\s+/gu, ' ');
}

function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  if (a.length === b.length) {
    const mismatch = [...a].map((letter, i) => letter === b[i] ? -1 : i).filter(i => i !== -1);
    return mismatch.length === 1 || (mismatch.length === 2 && mismatch[1] === mismatch[0] + 1 &&
      a[mismatch[0]] === b[mismatch[1]] && a[mismatch[1]] === b[mismatch[0]]);
  }
  const [longer, shorter] = a.length > b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < shorter.length && longer[i] === shorter[i]) i++;
  return longer.slice(i + 1) === shorter.slice(i);
}

function fuzzySingle(name) {
  if (!/^[a-z]{5,}$/u.test(name)) return null;
  // Common conflicting whole words one edit away from a catalog entry.
  if (['fleche', 'lecho', 'leches', 'tomas', 'hueco', 'huecos', 'nuevo', 'nuevos', 'juego', 'juegos'].includes(name)) return null;
  const candidates = new Map();
  for (const [alias, entry] of single) if (oneEdit(name, alias)) candidates.set(entry.key, entry);
  return candidates.size === 1 ? candidates.values().next().value : null;
}

function categoryFor(name, category) {
  if (/^(?:congelado|congelada)s?\b|\scongelad[oa]s?(?:\b|$)/u.test(name)) return 'chilled';
  if (/^(?:chips?|harina|vinagre|conservas?)\s+de\s+(?:platano|manzana|mandarina|cebolla|pepino|pimiento)s?\b|^(?:manzanas?|mandarinas?|cebollas?|platanos?|pepinos?|pimientos?)\s+.*\b(?:chips?|deshidratad[oa]s?|polvo|en lata)\b/u.test(name)) return 'pantry';
  if (/^mantequilla\s+de\s+(?:mani|cacahuate|almendra|avellana|coco|nuez|semilla)\b/u.test(name)) return 'pantry';
  return heads.find(([, head]) => head.test(name))?.[0] ?? explicitCategories.get(normalize(category)) ?? 'grocery';
}


function candidates(name) {
  const normalized = normalize(name);
  return { normalized, bare: normalized.replace(leading, '').replace(trailing, '') };
}

// Existing API: only explicit product aliases are images. Call productVisualFor
// for the enhanced resolution (including clearly labelled approximations).
export function productImageFor(name) {
  const { normalized, bare } = candidates(name);
  const photo = exact.get(normalized) ?? exact.get(bare);
  return photo ? PHOTOS[photo.key] : null;
}

// A design cue, not an ID match. No typed text, image URL or identifier is
// transmitted, persisted, or interpreted as a path.
// Prioritize the meaning of the whole product (not its flavor or ingredient).
// Accept brand prefixes for distinctive types; never do this for bare "pasta".
const types = [
  ['sugar','pantry', /^(?:azucar(?:es)?(?:\s+(?:blanca|granulada|refinada|de cana|morena))?)$/u],
  ['salt','pantry', /^(?:sal(?:\s+(?:fina|gruesa|yodada|marina|de mesa|sin yodo))?)$/u],
  ['black-beans','pantry', /^(?:(?:frijol(?:es)?|porotos?)\s+negros?|judias?\s+negras?)(?:\s+sec[oa]s?)?$/u],
  ['oats','pantry', /^avena(?:\s+(?:en hojuelas|en copos|integral|laminada|tradicional|instantanea))?$/u],
  ['ground-beef','protein', /^(?:carne\s+molida(?:\s+de\s+res)?|carne\s+picada\s+de\s+res|res\s+molida)(?:\s+(?:magra|fresca))?$/u],
  ['ground-coffee','pantry', /^cafe(?:s)?\s+(?:molido|tostado)(?!\s+(?:con leche|listo|frio))(?:\b|$)/u],

  ['butter','dairy', /^mantequillas?(?:\s+(?!de\s+(?:mani|cacahuate|almendra|avellana|coco|nuez|semilla|karite)\b)(?!vegetal\b)[\p{L} .0-9]+)?$/u],
  ['margarine','dairy', /^(?:margarinas?|mantequilla vegetal)\b/u],
  ['seasoning','pantry', /^(?:sazonador(?:es)?$|(?:sazonador(?:es)?|sazon|condimentos?)\s+(?:complet[oa]s?|multiusos?|todo uso|para todo uso)|adobo\s+(?:completo|en polvo|seco))\b/u],
  ['bouillon-cube','pantry', /^(?:cubitos?$|(?:(?:maggi|magg?y|magui)\s+)?(?:(?:cubitos?|cubos?|pastillas?)\s+(?:(?:de\s+)?(?:caldo|consome|pollo|carne|res|verduras?|maggi|magg?y|magui|knorr))|(?:caldos?|consomes?)\s+en\s+(?:cubitos?|cubos?|pastillas?))\b)/u],
  ['soy-sauce','pantry', /^salsas?\s+(?:de\s+)?(?:soja|soya|soja\s+oscura|sillao)\b/u],
  ['oregano','pantry', /^oregano(?:s)?(?:\s+(?:seco|molido|en hojas|deshidratado))?$/u],

  ['toilet-paper','care', /^(?:papel(?:es)?\s+higienicos?|rollos?\s+de\s+papel\s+higienico)\b/u],
  ['toothbrush','care', /^(?:cepillos?\s+dental(?:es)?|cepillos?\s+(?:de|para)\s+(?:los\s+)?dientes)\b/u],
  ['dish-soap','cleaning', /^(?:(?:lavaplatos|lavavajillas)(?!\s+(?:electric[oa]|industrial|automatic[oa])\b)|(?:jabon|detergente)\s+(?:liquido\s+)?(?:de|para)\s+(?:los\s+)?(?:platos|trastes|vajilla|fregar))\b/u],
  ['lotion','care', /^(?:lociones?\s+(?:corporal(?:es)?|hidratantes?)|cremas?\s+(?:corporal(?:es)?|de manos|hidratantes?))\b/u],
  ['dog-food','pets', /^(?:alimento|comida|croquetas?)\s+(?:de|para)\s+(?:los\s+)?(?:perros?|cachorros?)\b/u],
  ['tuna-can','pantry', /^(?:atun(?:es)?\s+(?:en lata|en (?:agua|aceite)|en conserva)|latas?\s+de\s+atun)\b/u],
  ['chicken','protein', /^(?:pechugas?\s+(?:de\s+)?pollo(?:\s+(?:crudas?|sin piel|sin hueso|organicas?|frescas?))?|pollo\s+en filetes?)$/u],
  ['salmon','protein', /^(?:(?:filetes?\s+(?:de\s+)?)?salmon(?:\s+(?:fresco|crudo|atlantico|en filetes))?)$/u],
  ['cheese','dairy', /^quesos?(?!\s+(?:crema|untable|en polvo|procesado)\b)\b/u],
  ['yogurt','dairy', /^(?:yogur(?:t|th)?(?:es|s)?|yogures)(?!\s+(?:liquido|bebible)\b)\b/u],
  ['lentils','pantry', /^lentejas?(?!\s+(?:en lata|cocidas?|preparadas?)\b)\b/u],
  ['crackers','bakery', /^(?:crackers?|galletas?\s+(?:de soda|saladas?|de agua))\b/u],

  ['toothpaste', 'care', /\b(?:dentifricos?|toothpastes?|(?:past[as]+|cremas?|geles?)\s+(?:(?:de|para)\s+(?:(?:los|lavar(?:se)? los)\s+)?dient(?:es?|s)|dent[aá]l(?:es)?|dentl)|dental\s+(?:pasta|crema))\b/u],
  ['tomato-paste', 'pantry', /\b(?:pastas?|pures?|concentrados?)\s+(?:de\s+)?tomat(?:es?)\b/u],
  ['fettuccine', 'pantry', /\b(?:f[ei]t{1,2}[uo](?:c{1,2}h?|ch)in[ei]s?|tallarines?\s+planos?)\b/u],
  ['spaghetti', 'pantry', /\b(?:s?pagu?etis?|espague?tis?|spagh?ett?is?)\b/u],
  ['pasta', 'pantry', /^(?:pasta(?:s)?(?:\s+(?:seca|corta|larga|integral|alimenticia|de trigo|de s[eé]mola)\b.*)?$|macarron(?:es)?\b|fideos?\b|penne\b|fusilli\b|coditos?\b|lasa[nñ]as?\b|linguine\b|pasta\s+(?:barilla|doria|roma|la moderna)\b)/u],
  ['oil', 'pantry', /^aceites?(?:\s+(?:de\s+)?(?:oliva|girasol|soja|soya|canola|maiz|vegetal|coco)\b.*|\s+extra virgen\b.*)?$/u],
  ['shampoo', 'care', /^(?:champu(?:s|es)?|shamp[oo]+|champoo|acondicionador)(?:\b|$)/u],
  ['bleach', 'cleaning', /^(?:cloro|lejia|blanqueador)(?:\b|$)/u],
  ['coffee', 'pantry', /^(?:cafe(?:s)?)(?!\s+(?:con leche|listo|frio))(?:\b|$)/u],
  ['flour', 'pantry', /^harinas?(?:\b|$)/u]
];
// Fresh produce is separate from drinks, snacks, sauces and seasoning.
const freshHeads = [
  ['avocado', /^(?:aguacates?|paltas?)(?:\b|$)/u],
  ['mango', /^mangos?(?:\b|$)/u],
  ['pineapple', /^(?:pinas?|anan(?:a|as))(?:\b|$)/u],
  ['strawberry', /^(?:fresas?|frutillas?)(?:\b|$)/u],
  ['broccoli', /^brocoli(?:s)?(?:\b|$)/u],
  ['garlic', /^ajos?(?:\b|$)/u],

  ['apple', /^manzanas?(?:\b|$)/u],
  ['mandarin', /^(?:mandarinas?|mandarinn?a?s?|clementinas?|tangerinas?)(?:\b|$)/u],
  ['onion', /^cebollas?(?:\b|$)/u],
  ['plantain', /^(?:platanos?|platains?|plantains?)(?:\b|$)/u],
  ['cucumber', /^pepinos?(?:\b|$)/u],
  ['bell-pepper', /^(?:piment[oó]nes?|pimenton|pimientos?|aji dulce|ajies dulces)(?:\b|$)/u]
];

function freshType(label) {
  if (/\b(?:chips?|harina|jugo|nectar|vinagre|polvo|deshidratad[oa]s?|congelad[oa]s?|salsas?|conservas?|en lata|rallad[oa]s?|frit[oa]s?|hornead[oa]s?)\b/u.test(label)) return null;
  if (/^platano\s+(?:banana|banano|guineo)s?\b/u.test(label)) return ['banano','produce'];
  const withoutPackage = label.replace(/^(?:bolsas?|paquetes?|bandejas?|mallas?)\s+de\s+/u,'');
  const match = freshHeads.find(([, rule]) => rule.test(withoutPackage));
  return match ? [match[0], 'produce'] : null;
}

// Distinguish form and packaging before the broad category; keep the typed name unchanged.
function concreteType(label) {
  if (/^(?:bols(?:a|ita)s?\s+(?:de\s+)?(?:zip\s*(?:l[oa]ck?|top)|(?:con\s+)?cierre(?:\s+(?:zip|hermetico))?|(?:resellables?|reutilizables?|hermeticas?))\b|zip\s*l[oa]ck?\b)/u.test(label)
    && !/\b(?:recipientes?|contenedores?|envases?|rollos?|maquinas?)\b/u.test(label)) return ['zip-bag', 'pantry'];

  if (/^(?:zanahor(?:ia|ya)s?|zanorias?|zanahoria\s+mini)(?:\b|$)/u.test(label)
    && !/\b(?:congelad[ao]s?|latas?|crema|rallada|ralladas|jugo)\b/u.test(label)) return ['carrot', 'produce'];

  // Strip only explicit packaging language from the beginning, never e.g. "salsa para".
  const potato = label.replace(/^(?:(?:bolsas?|paquetes?)\s+(?:de\s+)?)/u, '');
  if (/^(?:(?:chips?|crisps?)\s+(?:de\s+)?(?:papa|patata)s?|(?:papitas|papas|patatas)\s+(?:(?:fritas?\s+)?(?:chips?|de paquete|de snack|onduladas?|en hojuelas?|en laminas?))|papitas\s+fritas)\b/u.test(potato)) return ['potato-chips','pantry'];
  if (/^french fries\b/u.test(potato)) {
    return /\b(?:frozen|congelad[ao]s?|para freir)\b/u.test(potato) ? ['frozen-fries','chilled'] : ['cooked-fries','pantry'];
  }
  if (/^(?:papas?|patatas?)\s+fritas?\s+(?:cocidas?|caseras?|servidas?|preparadas?)\b/u.test(potato)) return ['cooked-fries','pantry'];
  if (/^(?:papas?|patatas?)\b/u.test(potato) && /\b(?:congelad[ao]s?|precocidas?|para freir|(?:ya\s+)?picadas?|en bastones?|cortadas?|fritas?)\b/u.test(potato)
    && !/\b(?:hervidas?|horneadas?|guisadas?)\b/u.test(potato)) return ['frozen-fries','chilled'];
  if (/^(?:papas?|patatas?)(?:\s+(?:crudas?|blancas?|amarillas?|rojas?))?$/u.test(potato)) return ['raw-potato','produce'];
  return null;
}

function matchedType(name) {
  // A standalone short quantity is already removed. Ignore punctuation near words,
  // but don't interpret a URL, file path or markup as a product description.
  if (/[<>/\\]/u.test(name)) return null;
  const label = name.replace(/[^a-z0-9 ]+/gu, ' ').trim().replace(/\s+/gu, ' ');
  if (/\b(?:pintura|masilla|electrodos?|soldadura|zapatos?)\b/u.test(label)) return null;
  return concreteType(label) ?? freshType(label) ?? types.find(([, , rule]) => rule.test(label)) ?? null;
}

function likelyCutout(name) {
  if (/^(?:jugos?|zumos?|nectar)(?:\s|$)/u.test(name)) return 'jugo';
  if (/^jabon(?:es)?(?:\s+(?:para manos|de manos|corporal|de tocador|en barra|aroma|neutro|liquido)(?:\s|$)|$)/u.test(name)) return 'jabon';
  if (/^detergentes?(?:\s|$)/u.test(name)) return 'detergente';
  if (/^(?:pan (?:integral|artesanal|de masa madre)|baguettes?|panecillos?)(?:\s|$)/u.test(name)) return 'pan';
  return null;
}

export function productVisualFor(name, category = '') {
  const { normalized, bare } = candidates(name);
  const photo = exact.get(normalized) ?? exact.get(bare);
  if (photo) return { kind: 'photo', key: photo.key, category: photo.category, src: PHOTOS[photo.key] };
  const type = matchedType(bare);
  if (type) return { kind: 'approximate', key: type[0], category: type[1], src: TYPE_PHOTOS[type[0]] ?? typeCutouts[type[0]] ?? PHOTOS[type[0]] };
  const icon = extendedIconFor(bare);
  if(icon) return {kind:'approximate',key:icon.key,category:icon.category,src:icon.src};
  const inferred = fuzzySingle(bare);
  if (inferred) {
    return { kind: 'approximate', key: inferred.key, category: inferred.category, src: PHOTOS[inferred.key] };
  }
  const inferredCategory = categoryFor(bare, category);
  const key = likelyCutout(bare);
  if (key) {
    return { kind: 'approximate', key, category: inferredCategory, src: PHOTOS[key] };
  }
  if (inferredCategory !== 'grocery') {
    return { kind: 'approximate', key: inferredCategory, category: inferredCategory, src: categoryArt.get(inferredCategory) };
  }
  return { kind: 'generic', key: 'grocery', category: 'grocery', src: categoryArt.get('grocery') };
}

// Manual choices are references from the built-in image catalog only.
const referenceOptions = [
  ...iconReferences,
  ...groups.map(([key,category,aliases]) => ({key,category,family:key,label:aliases[0],terms:aliases.join(' '),src:PHOTOS[key]})),
  ...[
    ['fettuccine','pantry','pasta','Fetuccini','tallarines planos'],
    ['spaghetti','pantry','pasta','Espagueti','spaghetti fideos'],
    ['pasta','pantry','pasta','Pasta corta','penne coditos'],
    ['toothpaste','care','care','Pasta de dientes','crema dental dentífrico'],
    ['tomato-paste','pantry','preserve','Pasta de tomate','puré concentrado'],
    ['oil','pantry','oil','Aceite','oliva vegetal'],
    ['zip-bag','pantry','container','Bolsa con cierre','ziplock ziploc resellable'],
    ['carrot','produce','produce','Zanahoria','zanahorias'],
    ['frozen-fries','chilled','potato','Papas congeladas para freír','papas fritas bastones bolsa'],
    ['potato-chips','pantry','potato','Chips de papa','papitas onduladas'],
    ['raw-potato','produce','potato','Papa cruda','patata amarilla'],
    ['cooked-fries','pantry','potato','Papas fritas cocidas','papas servidas french fries'],
    ['apple','produce','produce','Manzana','manzanas manzana roja manzana verde gala'],
    ['mandarin','produce','produce','Mandarina','mandarinas clementina tangerina'],
    ['onion','produce','produce','Cebolla','cebolla blanca cebolla morada'],
    ['plantain','produce','produce','Plátano de cocinar','plátano verde plátano maduro'],
    ['cucumber','produce','produce','Pepino','pepinos'],
    ['bell-pepper','produce','produce','Pimentón','pimiento ají dulce'],
    ['chicken','protein','meat','Pechuga de pollo','pollo sin piel filete ave'],
    ['salmon','protein','fish','Salmón fresco','pescado filete salmón'],
    ['cheese','dairy','dairy','Queso','quesos lácteos'],
    ['yogurt','dairy','dairy','Yogur','yogurt yogures natural griego'],
    ['tuna-can','pantry','preserve','Atún en lata','conserva latas atún aceite agua'],
    ['lentils','pantry','legumes','Lentejas','legumbres granos secos'],
    ['toilet-paper','care','care','Papel higiénico','rollos papel de baño'],
    ['toothbrush','care','care','Cepillo de dientes','higiene dental cepillo para dientes'],
    ['dish-soap','cleaning','cleaning','Lavaplatos líquido','detergente jabón para platos lavavajillas'],
    ['lotion','care','care','Loción corporal','loción hidratante crema corporal manos'],
    ['dog-food','pets','pets','Alimento para perro','croquetas cachorro mascota comida'],
    ['crackers','bakery','bakery','Galletas de soda','cracker galletas saladas de agua'],
    ['butter','dairy','spread','Mantequilla','mantequilla con sal sin sal de leche'],
    ['seasoning','pantry','seasoning','Sazonador completo','sazón condimento adobo completo todo uso'],
    ['bouillon-cube','pantry','seasoning','Cubito de caldo','cubo consomé caldo cubito maggi magüi knorr'],
    ['margarine','dairy','spread','Margarina','mantequilla vegetal untable'],
    ['soy-sauce','pantry','sauce','Salsa de soya','salsa soja sillao'],
    ['oregano','pantry','seasoning','Orégano seco','especias orégano en hojas molido'],
    ['avocado','produce','produce','Aguacate','aguacates palta'],
    ['mango','produce','produce','Mango','mangos mango maduro'],
    ['pineapple','produce','produce','Piña','piñas ananá'],
    ['strawberry','produce','produce','Fresas','fresa frutilla'],
    ['broccoli','produce','produce','Brócoli','brocoli fresco'],
    ['garlic','produce','produce','Ajo','ajos cabeza de ajo'],
    ['sugar','pantry','dry','Azúcar','azucar granulada refinada de caña morena'],
    ['salt','pantry','seasoning','Sal','sal fina gruesa marina yodada'],
    ['black-beans','pantry','legumes','Frijoles negros','porotos negros judías negras'],
    ['oats','pantry','dry','Avena','avena en hojuelas copos laminada tradicional'],
    ['ground-beef','protein','meat','Carne molida de res','carne picada res molida'],
    ['ground-coffee','pantry','coffee','Café molido','cafe tostado café molido'],
    ['flour','pantry','flour','Harina','trigo pan'],
    ['coffee','pantry','coffee','Café','café molido'],
    ['shampoo','care','care','Champú','shampoo pelo'],
    ['bleach','cleaning','cleaning','Cloro','lejía blanqueador']
  ].map(([key,category,family,label,terms]) => ({key,category,family,label,terms,src:TYPE_PHOTOS[key] ?? typeCutouts[key]}))
];
const referenceByKey = new Map(referenceOptions.map(row => [row.key,row]));

export function visualReference(key) {
  const row = referenceByKey.get(key);
  return row ? {...row,kind:'chosen'} : null;
}

export function visualChoices(name, category = '') {
  const auto=productVisualFor(name,category);
  const family=referenceByKey.get(auto.key)?.family;
  const tokens=candidates(name).bare.match(/[a-z]{4,}/gu) ?? [];
  const score=row => (row.key===auto.key ? 100 : 0) + (family && row.family===family ? 35 : 0)
    + (row.category===auto.category ? 8 : 0)
    + tokens.reduce((n,token)=>n+((normalize(row.label+' '+row.terms).split(' ')).some(word=>word===token) ? 4 : 0),0);
  return referenceOptions.slice().sort((a,b)=>score(b)-score(a) || a.label.localeCompare(b.label,'es')).map(row=>({...row}));
}

const referenceSections = Object.freeze({
  produce:'Frutas y verduras', protein:'Carnes y pescados', dairy:'Lácteos',
  chilled:'Congelados', pantry:'Despensa', drinks:'Bebidas', bakery:'Panadería y galletas',
  cleaning:'Limpieza', care:'Higiene', pets:'Mascotas', household:'Hogar',stationery:'Papelería',hardware:'Ferretería'
});
export function imageLibrary(query='',category='') {
  const words=normalize(query).split(' ').filter(Boolean);
  return referenceOptions.filter(row => (!category || row.category===category) &&
    words.every(word=>normalize(row.label+' '+row.terms).includes(word)))
    .sort((a,b)=>a.label.localeCompare(b.label,'es')).map(row=>({...row,section:referenceSections[row.category]}));
}
export function imageLibrarySections() {
  const types=new Set(referenceOptions.map(row=>row.category));
  return Object.entries(referenceSections).filter(([key])=>types.has(key));
}
