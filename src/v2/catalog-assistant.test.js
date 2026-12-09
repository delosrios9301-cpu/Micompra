import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCatalogAssistant } from './catalog-assistant.js';
import { visualChoices } from './product-images.js';

test('identifies common produce without a category and returns separate small transparent cutouts',()=>{
 const a=createCatalogAssistant();
 const inputs={
  apple:['Manzana','Manzanas verdes 1 kg','Malla de manzanas Gala'],
  mandarin:['Mandarina','500 g de mandarinas','Clementinas'],
  onion:['Cebolla','Cebolla morada','Bolsa de cebollas'],
  plantain:['Plátano','Plátano verde','2 plátanos maduros'],
  cucumber:['Pepino','Pepinos'], 'bell-pepper':['Pimentón','Pimientos rojos','ají dulce']
 };
 const refs=new Set();
 for(const [key,names] of Object.entries(inputs)) {
  for(const name of names) {
    const result=a.analyze(name);
    assert.equal(result.visual.key,key,name);
    assert.equal(result.aisle,'produce',name);
    assert.equal(result.label,'Frutas y verduras',name);
    const binary=readFileSync(new URL(result.visual.src));
    assert.equal(binary.subarray(8,16).toString(),'WEBPVP8X');
    assert.ok(binary[20]&0x10);
    assert.ok(binary.length<4096);
    assert.equal(visualChoices(name)[0].key,key);
  }
  refs.add(a.analyze(names[0]).visual.src);
 }
 assert.equal(refs.size,6);
 assert.equal(a.analyze('Guineo').visual.key,'banano');
 assert.equal(a.analyze('Jugo de manzana').aisle,'drinks');
 assert.equal(a.analyze('Cebolla en polvo').aisle,'pantry');
 assert.equal(a.analyze('Chips de plátano').aisle,'pantry');
 assert.notEqual(a.analyze('Cebolla en polvo').visual.key,'onion');
 assert.equal(a.analyze('Cebolla congelada').aisle,'cool');
 assert.equal(a.analyze('Crema dental').aisle,'care');
 assert.equal(a.analyze('Artículo 333').aisle,'other');
});

test('prepares entries in idle batches without touching stored names or categories',()=>{
 const queue=[];
 const a=createCatalogAssistant(f=>queue.push(f));
 const row=Object.freeze({name:'Manzana',category:'',active:true});
 const batch=Object.freeze(Array(49).fill(row));
 a.prepare(batch);
 assert.equal(queue.length,1);
 queue.shift()();
 assert.equal(queue.length,1);
 queue.shift()();
 assert.equal(queue.length,1);
 queue.shift()();
 assert.equal(queue.length,0);
 assert.deepEqual(row,{name:'Manzana',category:'',active:true});
 assert.equal(a.analyze(row.name,row.category),a.analyze('Manzana',''));
 assert.equal(a.analyze('Cebolla','Refrigerados').aisle,'cool');
});
