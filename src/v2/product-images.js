// Reference photos cut from Mi Compra's own generated design sheet.
// Keep the aliases exact and visual-only: matching must never merge records,
// change an item's name or use it as an outbound search or URL.
const entries = [
  [new URL('./assets/producto-naranja.webp', import.meta.url).href,
    ['naranja', 'naranjas', 'naranja dulce', 'naranjas dulces']],
  [new URL('./assets/producto-tomate.webp', import.meta.url).href,
    ['tomate', 'tomates', 'tomate rojo', 'tomates rojos', 'tomate cherry', 'tomates cherry']],
  [new URL('./assets/producto-lechuga.webp', import.meta.url).href,
    ['lechuga', 'lechugas', 'lechuga verde', 'lechugas verdes', 'lechuga romana', 'lechugas romanas']],
  [new URL('./assets/producto-leche.webp', import.meta.url).href,
    ['leche', 'leche de vaca', 'leche entera', 'leche semidescremada', 'leche descremada', 'leche deslactosada']],
  [new URL('./assets/producto-huevos.webp', import.meta.url).href,
    ['huevo', 'huevos', 'huevo de gallina', 'huevos de gallina', 'huevo de granja', 'huevos de granja']],
  [new URL('./assets/producto-arroz.webp', import.meta.url).href,
    ['arroz', 'arroz blanco', 'arroz grano largo', 'arroz de grano largo']]
];

const imageByAlias = new Map(entries.flatMap(([url, aliases]) =>
  aliases.map(alias => [alias, url])
));

// Common explicit packaging quantities, not free-form substring matches.
// Examples: "2 tomates", "500 g de tomate", "tomate 500 g".
const quantity = String.raw`\d+(?:[.,]\d+)?`;
const unit = '(?:kg|g|gr|lb|oz|ml|l|lt|litros?|libras?|kilos?|kilogramos?|gramos?|unidad(?:es)?|uds?\\.?)';
const initialQuantity = new RegExp('^' + quantity + '(?:\\s*' + unit + '\\s+(?:de\\s+)?|\\s+)(?=\\p{L})', 'u');
const finalQuantity = new RegExp('\\s+' + quantity + '\\s*' + unit + '$', 'u');

export function productImageFor(name) {
  if (typeof name !== 'string' || name.length > 150) return null;
  const normalized = name.toLocaleLowerCase('es')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .trim().replace(/\s+/gu, ' ');
  return imageByAlias.get(normalized) ??
    imageByAlias.get(normalized.replace(initialQuantity, '').replace(finalQuantity, '')) ??
    null;
}
