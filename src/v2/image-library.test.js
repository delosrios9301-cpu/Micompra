import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {imageLibrary,imageLibrarySections,productVisualFor,visualReference} from './product-images.js';

test('the visible gallery lets you search type, synonym and category without submitting an item',()=>{
 const all=imageLibrary();
 assert.equal(new Set(all.map(x=>x.key)).size,all.length);
 assert.ok(all.length>=45);
 assert.ok(imageLibrarySections().some(([key])=>key==='pets'));
 assert.equal(imageLibrary('ziplock')[0].key,'zip-bag');
 assert.equal(imageLibrary('SÁLMON','protein')[0].key,'salmon');
 assert.equal(imageLibrary('SÁLMON','care').length,0);
 assert.ok(imageLibrary('papas congeladas').some(item=>item.key==='frozen-fries'));
 assert.ok(imageLibrary('croquetas').some(item=>item.key==='dog-food'));
 assert.ok(imageLibrary('papel de baño').some(item=>item.key==='toilet-paper'));
 assert.equal(imageLibrary('no existe en absoluto').length,0);
});

test('new cuts are local and the automatic selector uses the same visual library',()=>{
 const sample=[
  ['Pechuga de pollo','chicken'],['Filete de salmón','salmon'],['Queso amarillo','cheese'],['Yogurt griego','yogurt'],
  ['Atún en agua','tuna-can'],['Lentejas','lentils'],['Papel higiénico','toilet-paper'],
  ['Cepillo de dientes','toothbrush'],['Jabón líquido para platos','dish-soap'],['Crema corporal','lotion'],
  ['Comida para perro','dog-food'],['Galletas de soda','crackers']
 ];
 const urls=new Set();
 for(const [name,key] of sample) {
  const visual=productVisualFor(name);
  assert.equal(visual.key,key,name);
  assert.equal(visual.src,visualReference(key).src);
  const data=readFileSync(new URL(visual.src));
  assert.equal(data.subarray(8,16).toString(),'WEBPVP8X');
  assert.ok(data[20]&0x10);
  assert.ok(data.length<4096);
  urls.add(visual.src);
 }
 assert.equal(urls.size,sample.length);
 assert.notEqual(productVisualFor('Atún fresco').key,'tuna-can');
 assert.notEqual(productVisualFor('cepillo de pelo').key,'toothbrush');
 assert.notEqual(productVisualFor('lavavajillas eléctrico').key,'dish-soap');
 assert.notEqual(productVisualFor('jugo de queso').key,'cheese');
});
