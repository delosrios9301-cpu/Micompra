import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseReferencePhotoIndex,searchReferencePhotos,asFoodPhotoHits,loadReferencePhotoIndex } from './reference-photo-index.js';
import { createOnlinePhotos } from './online-product-images.js';
const data=JSON.parse(readFileSync(new URL('../../public/assets/referencias-productos-202612.json',import.meta.url)));
const one=['7460111102186','Leche entera','Rica','1 L','front_es',7,'Autor de prueba','panama','food'];
test('the separately loadable licensed index has 3232 distinct reference photos',()=>{
 const rows=parseReferencePhotoIndex(data);
 assert.equal(rows.length,3232);
 assert.equal(new Set(rows.map(r=>r.id)).size,3232);
 assert.equal(new Set(rows.map(r=>r.src)).size,3232);
 assert.equal(searchReferencePhotos(rows,'','food').length,2304);
 assert.equal(searchReferencePhotos(rows,'','beauty').length,672);
 assert.equal(searchReferencePhotos(rows,'','petfood').length,256);
 assert.equal(rows.filter(r=>r.country==='panama').length,80);
 const found=searchReferencePhotos(rows,rows[0].code);
 assert.ok(found.some(r=>r.id===rows[0].id));
 assert.ok(rows.every(r=>r.src.startsWith('https://images.open')&&r.link.startsWith('https://world.open')));
});
test('filters on the device by normalized product, brand and barcode; unsafe rows cannot introduce a URL',()=>{
 const rows=parseReferencePhotoIndex({schema:1,products:[one,[...one.slice(0,4),'https://invalid.tld/',...one.slice(5)],[...one.slice(0,8),'constructor']]});
 assert.equal(rows.length,1);
 assert.equal(searchReferencePhotos(rows,'leché rica').length,1);
 assert.equal(searchReferencePhotos(rows,'7460111102186').length,1);
 assert.equal(searchReferencePhotos(rows,'rica','beauty').length,0);
 assert.equal(asFoodPhotoHits(rows,'Leche entera Rica 1L')[0].code,one[0]);
});
test('loading uses a fixed resource and an exact indexed photo needs no third-party search',async()=>{
 const requests=[];
 const rows=await loadReferencePhotoIndex(async(...args)=>{requests.push(args);return {ok:true,json:async()=>({schema:1,products:[one]})};});
 assert.equal(requests.length,1);
 assert.equal(requests[0][0],'/assets/referencias-productos-202612.json');
 const photos=createOnlinePhotos({indexedLookup:async name=>asFoodPhotoHits(rows,name),fetcher:async()=>{throw Error('Should not send this name out');}});
 photos.setEnabled('demo',true);
 assert.equal(await photos.search('demo','Leche entera Rica 1 L',()=>true),'found');
 assert.equal(photos.get('demo','Leche entera Rica 1 L').code,one[0]);
});
