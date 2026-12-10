import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {imageLibrary,productVisualFor,visualChoices} from './product-images.js';

test('common dairy and seasoning names receive distinct local cutouts without any category',()=>{
 const names={
  butter:['Mantequilla','Mantequilla con sal','Mantequilla sin sal 200 g'],
  seasoning:['Sazonador completo','Sazón completa','Condimento completo'],
  'bouillon-cube':['Cubito Magüi','Cubitos Maggi','Maggi cubito de pollo','Caldo en cubos','Cubito de consomé','Cubitos de caldo 100 g'],
  margarine:['Margarina','Mantequilla vegetal'],
  'soy-sauce':['Salsa de soya','Salsa soja'],
  oregano:['Orégano','Orégano en hojas']
 };
 const images=new Set();
 for(const [key,variants] of Object.entries(names)) for(const name of variants){
  const visual=productVisualFor(name);
  assert.equal(visual.key,key,name);
  assert.equal(visualChoices(name)[0].key,key,name);
  const bytes=readFileSync(new URL(visual.src));
  assert.ok(bytes[20]&0x10);
  assert.ok(bytes.length<4096);
  images.add(visual.src);
 }
 assert.equal(images.size,6);
 assert.notEqual(productVisualFor('Maggi').key,'bouillon-cube');
 assert.notEqual(productVisualFor('Salsa Maggi').key,'bouillon-cube');
 assert.notEqual(productVisualFor('Cubos de hielo').key,'bouillon-cube');
 assert.notEqual(productVisualFor('Caldo líquido de pollo').key,'bouillon-cube');
 assert.notEqual(productVisualFor('Mantequilla de maní').key,'butter');
 assert.equal(productVisualFor('Mantequilla de maní').category,'pantry');
 assert.ok(imageLibrary('magüi').some(x=>x.key==='bouillon-cube'));
});
