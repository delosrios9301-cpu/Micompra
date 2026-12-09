import test from 'node:test';
import assert from 'node:assert/strict';
import { photoPreferences } from './photo-preferences.js';
import { visualChoices,visualReference } from './product-images.js';

test('suggests matching presentation first and groups other variants nearby', () => {
  const order=visualChoices('bolsa de papas congeladas para freír').map(x=>x.key);
  assert.equal(order[0],'frozen-fries');
  assert.ok(order.indexOf('potato-chips')<order.indexOf('toothpaste'));
  assert.equal(visualChoices('Ziplock')[0].key,'zip-bag');
  assert.equal(visualReference('https://invalid.example/image.png'),null);
});
test('choice survives reload and is isolated by account without altering name or other variants', () => {
  const cells=new Map();
  const storage={getItem:k=>cells.get(k),setItem:(k,v)=>cells.set(k,v)};
  const prefs=photoPreferences(storage);
  assert.deepEqual(prefs.set('user a','Pápas Crudas','raw-potato'),{saved:true,persistent:true});
  const fresh=photoPreferences(storage);
  assert.equal(fresh.get('user a','  PAPAS   CRUDAS  '),'raw-potato');
  assert.equal(fresh.get('user b','Papas crudas'),'');
  assert.equal(fresh.get('user a','Papas fritas'),'');
  assert.equal(fresh.set('user a','Papas crudas','__proto__').saved,false);
  assert.equal(fresh.get('user a','Papas crudas'),'raw-potato');
  assert.equal(fresh.set('user a','Papas crudas','').saved,true);
  assert.equal(photoPreferences(storage).get('user a','Papas crudas'),'');
});
test('unavailable storage does not block using an image, but reports session-only', () => {
  const prefs=photoPreferences({getItem(){throw Error()},setItem(){throw Error()}});
  assert.deepEqual(prefs.set('demo','Ziploc','zip-bag'),{saved:true,persistent:false});
  assert.equal(prefs.get('demo','Ziploc'),'zip-bag');
});
