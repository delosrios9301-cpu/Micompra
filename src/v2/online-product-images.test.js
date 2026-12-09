import test from 'node:test';
import assert from 'node:assert/strict';
import {bestOnlinePhoto,createOnlinePhotos,onlineProductQuery} from './online-product-images.js';

const sample={code:'7460111102186',product_name:'Leche entera',brands:['xx:Rica'],quantity:'1L',image_front_small_url:'https://images.openfoodfacts.org/images/products/746/011/110/2186/front_es.4.200.jpg'};
test('online enrichment requires precise matching and ignores other package sizes, brand ties and untrusted images',()=>{
 const other={...sample,code:'7460111102193',brands:['xx:OTRA'],image_front_small_url:sample.image_front_small_url.replace('2186','2193')};
 assert.equal(bestOnlinePhoto('Leche entera Rica 1 L',[other,sample]).code,sample.code);
 assert.equal(bestOnlinePhoto('Leche entera Rica 500 ml',[sample]),null);
 assert.equal(bestOnlinePhoto('Leche entera deslactosada Rica 1 L',[sample]),null);
 assert.equal(bestOnlinePhoto('Leche entera',[other,sample]),null);
 assert.equal(bestOnlinePhoto('Leche entera',[{...sample,image_front_small_url:'https://evil.example/front.jpg'}]),null);
 assert.equal(bestOnlinePhoto('Leche entera',[{...sample,code:'7460111102193'}]),null);
 assert.equal(onlineProductQuery('Correo a persona@example.net'),'');
});
test('opt in is scoped by account, sends only the product query, caches success and can be disabled',async()=>{
 const saved=new Map();
 const storage={setItem:(key,value)=>saved.set(key,value),getItem:key=>saved.get(key)};
 const requests=[];
 const fetcher=async (...args)=>{requests.push(args); return {ok:true,json:async()=>({hits:[sample]})};};
 const photos=createOnlinePhotos({storage,fetcher});
 const active=()=>true;
 assert.equal(await photos.search('a','Leche entera Rica 1000 ml',active),'skipped');
 assert.equal(requests.length,0);
 photos.setEnabled('a',true);
 assert.equal(await photos.search('a','Leche entera Rica 1000 ml',active),'found');
 assert.equal(requests.length,1);
 assert.equal(requests[0][0],'https://search.openfoodfacts.org/search');
 assert.equal(requests[0][1].credentials,'omit');
 assert.equal(JSON.parse(requests[0][1].body).q,'"leche entera rica" OR "leche entera" OR "entera rica"');
 const reopened=createOnlinePhotos({storage,fetcher});
 assert.equal(reopened.get('a','Leche entera Rica 1000 ml').code,sample.code);
 assert.equal(reopened.get('b','Leche entera Rica 1000 ml'),null);
 assert.equal(await reopened.search('a','Leche entera Rica 1000 ml',active),'found');
 reopened.setEnabled('a',false);
 assert.equal(reopened.get('a','Leche entera Rica 1000 ml'),null);
 assert.equal(requests.length,1);
});
