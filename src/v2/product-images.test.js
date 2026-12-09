import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productImageFor, productVisualFor } from './product-images.js';

test('recognizes common products, spelling, plurals and explicit variants', () => {
  for (const [original, variant] of [
    ['naranja', '  NÁRANJAS  '],
    ['tomate', ' TOMATE   CHERRY '],
    ['lechuga', 'lechuga romana'],
    ['leche', 'leche entera'],
    ['huevos', 'huevo de gallina'],
    ['arroz', 'arroz de grano largo']
  ]) {
    const image = productImageFor(original);
    assert.ok(image, original);
    assert.equal(productImageFor(variant), image, variant);
  }
});

test('accepts quantities only when the remaining name is a known whole alias', () => {
  const image = productImageFor('tomate');
  for (const value of ['2 tomates', '500g de tomates', 'tomate 500 g', '1,5 kg de tomate', 'tomate cherry 0.5kg']) {
    assert.equal(productImageFor(value), image, value);
  }
  assert.equal(productImageFor('500 ml de jugo de naranja'), null);
});

test('false positives, arbitrary paths and unknown products receive a generic fallback', () => {
  for (const value of [
    'naran', 'jugo de naranja', 'salsa de tomate', 'jabón aroma naranja', 'lechuga y tomate',
    'leche de almendras', 'arroz integral', 'huevo de codorniz', 'tomate en lata', 'tomate tropical',
    'https://ejemplo.com/naranja', '../naranja', '<img src=x>', 'constructor', '__proto__', 23, null, ''
  ]) {
    assert.equal(productImageFor(value), null, String(value));
  }
});

test('references six distinct local WebPs small enough to inline in the app bundle', () => {
  const names = ['naranja', 'tomate', 'lechuga', 'leche', 'huevos', 'arroz'];
  const urls = names.map(productImageFor);
  assert.equal(new Set(urls).size, names.length);
  for (const [i, url] of urls.entries()) {
    const path = new URL(url);
    assert.equal(path.protocol, 'file:');
    assert.ok(path.pathname.endsWith('/assets/producto-' + names[i] + '.webp'));
    const bytes = readFileSync(path);
    assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
    assert.ok(bytes.length < 4096);
  }
});

test('the visual resolver distinguishes known foods, plausible typos and unsupported names', () => {
  for (const [input, expected, kind] of [
    ['NÁRANJAS 500g', 'naranja', 'photo'],
    ['narnaja', 'naranja', 'approximate'],
    ['tomtes', 'tomate', 'approximate'],
    ['lechgua', 'lechuga', 'approximate'],
    ['guineos', 'banano', 'photo'],
    ['pan de molde', 'pan', 'photo'],
    ['jabón en barra', 'jabon', 'photo'],
    ['detergente para ropa', 'detergente', 'photo'],
    ['artículo personalizado', 'grocery', 'generic'],
    ['huecos', 'grocery', 'generic'],
    ['nuevos', 'grocery', 'generic'],
    ['/assets/lechuga.webp', 'grocery', 'generic'],
    ['', 'grocery', 'generic']
  ]) {
    const result = productVisualFor(input);
    assert.equal(result.key, expected, input);
    assert.equal(result.kind, kind, input);
    assert.match(result.src, kind === 'generic' ? /^data:image\/svg/ : /^file:/);
  }
});

test('compound names favor the actual product type rather than a pictured ingredient', () => {
  const citrusDrink = productVisualFor('500 ml de jugo de naranja', 'Frutas');
  assert.equal(citrusDrink.key, 'jugo');
  assert.equal(citrusDrink.category, 'drinks');
  assert.equal(citrusDrink.kind, 'approximate');
  assert.notEqual(citrusDrink.src, productImageFor('naranja'));
  const sauce = productVisualFor('salsa de tomate', 'Frutas y verduras');
  assert.deepEqual([sauce.kind, sauce.category], ['approximate', 'pantry']);
  assert.notEqual(sauce.src, productImageFor('tomate'));
  assert.equal(productVisualFor('jabón aroma naranja').key, 'jabon');
  assert.equal(productVisualFor('lechuga y tomate').key, 'produce');
  assert.equal(productVisualFor('tomate congelado').key, 'chilled');
});

test('unsupported names show a transparent category cue or the generic bag, never an empty image', () => {
  for (const category of ['Frutas y verduras', 'Lácteos', 'Bebidas', 'Cuidado personal', 'Mascotas']) {
    const result = productVisualFor('Marca X', category);
    assert.equal(result.kind, 'approximate');
    assert.match(result.src, /^data:image\/svg\+xml,/);
    const svg = decodeURIComponent(result.src.split(',')[1]);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 56 56" fill="none"/);
    assert.doesNotMatch(svg, /<rect|background|<script|href=|Marca X/);
  }
  const empty = productVisualFor(undefined);
  assert.equal(empty.kind, 'generic');
  assert.equal(empty.key, 'grocery');
  assert.match(empty.src, /^data:image\/svg/);
});

test('all 12 local cutouts include WebP alpha and stay small enough for app-bundle inline', () => {
  const names = ['naranja', 'tomate', 'lechuga', 'banano', 'arroz', 'huevos', 'leche',
    'jugo', 'pan', 'jabon', 'detergente', 'bolsa'];
  const assets = names.map(key => readFileSync(new URL('./assets/producto-' + key + '.webp', import.meta.url)));
  for (const bytes of assets) {
    assert.equal(bytes.subarray(8, 16).toString(), 'WEBPVP8X');
    assert.notEqual(bytes[20] & 0x10, 0, 'alpha flag required for visible background transparency');
    assert.ok(bytes.length < 4096);
  }
  assert.ok(assets.reduce((total, bytes) => total + bytes.length, 0) < 44_000);
});

test('packaged pasta, tomato paste and toothpaste use distinct offline references', () => {
  const variants = {
    fettuccine: ['Pasta, fetuccini', 'Fettuccine Barilla 500g', '2 paquetes de fetuchini', 'FETUCCÍNI', 'Tallarines planos'],
    spaghetti: ['Espaguetis', 'Pasta spaghetti 500 g'],
    toothpaste: ['Pasta de dientes', 'Colgate pasta de dientes 90g', 'Pasta para los dientes', 'pasta dentl', 'Dentífrico', 'crema dental con menta'],
    'tomato-paste': ['Pasta de tomate', 'La marca · puré de tomate 250 g'],
    pasta: ['Pasta', 'pastas', 'Pasta integral', 'coditos 500g', 'Pasta Barilla'],
    oil: ['Aceite de oliva extra virgen'], flour: ['Harina de trigo'], coffee: ['Café molido'], bleach: ['Cloro'], shampoo: ['Shampoo para niños']
  };
  const seen = new Set();
  for (const [key, inputs] of Object.entries(variants)) {
    for (const name of inputs) {
      const result = productVisualFor(name);
      assert.equal(result.key, key, name);
      assert.equal(result.kind, 'approximate', name);
      if (['fettuccine', 'toothpaste', 'tomato-paste', 'spaghetti', 'pasta', 'oil'].includes(key)) {
        assert.match(result.src, /^file:/u);
        const bytes = readFileSync(new URL(result.src));
        assert.equal(bytes.subarray(8, 16).toString(), 'WEBPVP8X');
        assert.notEqual(bytes[20] & 0x10, 0);
        assert.ok(bytes.length < 4096);
      } else {
        assert.match(result.src, /^data:image\/svg\+xml,/u);
      }
    }
    seen.add(productVisualFor(inputs[0]).src);
  }
  assert.equal(seen.size, Object.keys(variants).length);
  assert.notEqual(productVisualFor('pasta para soldadura').key, 'pasta');
  assert.notEqual(productVisualFor('https://example.org/pasta-de-dientes').key, 'toothpaste');
  assert.notEqual(productVisualFor('pasta de dientes sabor fettuccine').key, 'fettuccine');
});

test('distinguishes resealable bags, fresh carrots and four potato preparations', () => {
  const examples = {
    'zip-bag': ['Ziploc', 'Ziplock 20 unidades', 'Bolsa Zip Lock', 'bolsitas resellables', 'bolsas con cierre hermético'],
    carrot: ['Zanahoria', 'ZANAHORIAS 1 kg', '2 zanorias', 'zanahoria mini'],
    'frozen-fries': ['Papa frita', 'French fries congeladas', 'Papas congeladas para freír', 'Bolsa de papas ya picadas', 'Papas en bastones congeladas 500 g'],
    'potato-chips': ['Papas fritas chips','Chips de papa','papitas fritas', 'Papas onduladas'],
    'raw-potato': ['Papa', '2 papas', 'Papa amarilla'],
    'cooked-fries': ['Papas fritas caseras', 'Papas fritas cocidas'],
  };
  const photos = [];
  for (const [type, names] of Object.entries(examples)) {
    for (const name of names) {
      const visual = productVisualFor(name);
      assert.equal(visual.key, type, name);
      const bytes = readFileSync(new URL(visual.src));
      assert.equal(bytes.subarray(8,16).toString(), 'WEBPVP8X');
      assert.ok(bytes[20] & 0x10);
      assert.ok(bytes.length < 4096);
    }
    photos.push(productVisualFor(names[0]).src);
  }
  assert.equal(new Set(photos).size, photos.length);
  assert.equal(productVisualFor('jugo de zanahoria').key,'jugo');
  assert.notEqual(productVisualFor('recipiente Ziploc').key,'zip-bag');
  assert.notEqual(productVisualFor('bolsa de basura').key,'zip-bag');
  assert.notEqual(productVisualFor('zanahoria rallada').key,'carrot');
  assert.notEqual(productVisualFor('salsa para papas fritas').key,'frozen-fries');
});
