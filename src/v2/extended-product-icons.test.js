import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {imageLibrary,imageLibrarySections,productVisualFor,visualChoices} from './product-images.js';
import {createCatalogAssistant} from './catalog-assistant.js';
import {iconReferences} from './extended-product-icons.js';

test('expanded catalog has unique searchable references in thirteen sections',()=>{
 const all=imageLibrary();
 assert.ok(all.length>=125);
 assert.equal(all.length,new Set(all.map(x=>x.key)).size);
 assert.equal(all.length,new Set(all.map(x=>x.src)).size);
 assert.equal(imageLibrarySections().length,13);
 assert.equal(iconReferences.length,65);
 assert.ok(imageLibrary('baterías alcalinas','household').some(r=>r.key==='pila'));
 assert.ok(imageLibrary('desarmador','hardware').some(r=>r.key==='destornillador'));
 assert.ok(imageLibrary('melocotón','produce').some(r=>r.key==='durazno'));
});
test('local photos win, then named illustrations, then an honest general fallback',()=>{
 const photos=[['aguacate','avocado'],['mango maduro','mango'],['Pina','pineapple'],['Fresas','strawberry'],['Brocoli','broccoli'],['Ajo','garlic'],['Azúcar morena','sugar'],['Sal yodada','salt'],['Porotos negros','black-beans'],['Avena en hojuelas','oats'],['Café molido','ground-coffee'],['Carne molida de res','ground-beef']];
 for(const [name,key] of photos){
  const lookup=productVisualFor(name);
  assert.equal(lookup.key,key,name);
  const bytes=readFileSync(new URL(lookup.src));
  assert.ok(bytes[20]&0x10);
  assert.ok(bytes.length<4096);
 }
 for(const [name,key,category] of [
  ['Uvas verdes 500 g','uva','produce'],['durazno','durazno','produce'],['Arvejas frescas','arveja','produce'],
  ['2 camarones','camaron','protein'],['Pilas AAA','pila','household'],['Lápices','lapiz','stationery'],['Rasuradora','rasuradora','care']
 ]){
  const v=productVisualFor(name);
  assert.deepEqual([v.key,v.category],[key,category],name);
  assert.match(v.src,/^data:image\/svg\+xml,/);
  assert.equal(visualChoices(name)[0].key,key);
 }
 assert.notEqual(productVisualFor('jugo de fresa').key,'strawberry');
 assert.notEqual(productVisualFor('harina de avena').key,'oats');
 assert.notEqual(productVisualFor('café instantáneo').key,'ground-coffee');
 assert.notEqual(productVisualFor('maquina para waffles').key,'waffle');
 assert.equal(productVisualFor('98 ZZC').kind,'generic');
 const a=createCatalogAssistant();
 assert.equal(a.analyze('Pilas AA').aisle,'household');
 assert.equal(a.analyze('Libreta').aisle,'stationery');
 assert.equal(a.analyze('Destornillador').aisle,'hardware');
});
