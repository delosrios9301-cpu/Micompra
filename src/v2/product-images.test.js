import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productImageFor } from './product-images.js';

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
