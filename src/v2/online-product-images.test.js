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

function testClock() {
 let t=0,id=0;
 const timers=new Map();
 return {
  now:()=>t,
  setTimer:(fn,ms)=>{timers.set(++id,{fn,when:t+ms});return id;},
  clearTimer:id=>timers.delete(id),
  async advance(ms) {
   const until=t+ms;
   while (true) {
    const next=[...timers].filter(([,v])=>v.when<=until).sort((a,b)=>a[1].when-b[1].when)[0];
    if(!next)break;
    t=next[1].when;
    timers.delete(next[0]); next[1].fn();
    for(let i=0;i<12;i++)await Promise.resolve();
   }
   t=until;
  }
 };
}
test('two rapid saves stay local first, then both online searches run once in order',async()=>{
 const clock=testClock(), calls=[];
 const photos=createOnlinePhotos({...clock,fetcher:async (_,args)=>{calls.push(JSON.parse(args.body).q);return {ok:true,json:async()=>({hits:[sample]})};}});
 photos.setEnabled('demo',true);
 const first=photos.enqueue('demo','Pasta de trigo 500 g',()=>true);
 await clock.advance(250);
 await first;
 const second=photos.enqueue('demo','Leche entera Rica 1 L',()=>true);
 const dupe=photos.enqueue('demo','  Leche entera RICA 1 L ',()=>true);
 assert.equal(second,dupe);
 assert.equal(photos.get('demo','Leche entera Rica 1 L'),null);
 assert.equal(calls.length,1);
 await clock.advance(8250);
 assert.equal(await second,'found');
 assert.equal(photos.get('demo','Leche entera Rica 1 L').code,sample.code);
 assert.equal(calls.length,2);
});
test('waiting work is canceled on opt-out, sign-out or an ineligible saved row; backoff is shared',async()=>{
 const clock=testClock(),calls=[];
 const photos=createOnlinePhotos({...clock,fetcher:async (_,args)=>{
  calls.push(JSON.parse(args.body).q);
  return calls.length===1?{ok:false,status:429}:{ok:true,json:async()=>({hits:[sample]})};
 }});
 photos.setEnabled('demo',true);
 const a=photos.enqueue('demo','Pasta de trigo',()=>true);
 await clock.advance(0);
 assert.equal(await a,'unavailable');
 let stillExists=true;
 const stale=photos.enqueue('demo','Nata entera',()=>stillExists);
 const canceled=photos.enqueue('demo','Queso fresco',()=>true);
 photos.cancelPending('demo');
 assert.equal(await stale,'skipped');
 assert.equal(await canceled,'skipped');
 const renamed=photos.enqueue('demo','Nata entera',()=>stillExists);
 const kept=photos.enqueue('demo','Leche entera Rica 1 L',()=>true);
 stillExists=false;
 await clock.advance(59_999);
 assert.equal(calls.length,1);
 await clock.advance(1);
 assert.equal(await renamed,'skipped');
 assert.equal(await kept,'found');
 const off=photos.enqueue('demo','Pan integral 500 g',()=>true);
 photos.setEnabled('demo',false);
 assert.equal(await off,'skipped');
 await clock.advance(60_000);
 assert.equal(calls.length,2);
});
test('discard an in-flight answer if the selected image changes before it arrives',async()=>{
 const clock=testClock();
 let finish;
 const response=new Promise(r=>{finish=r});
 const photos=createOnlinePhotos({...clock,fetcher:()=>response});
 const activeUser='a';
 photos.setEnabled(activeUser,true);
 let allow=true;
 const lookup=photos.enqueue(activeUser,'Leche entera Rica 1 L',()=>allow);
 await clock.advance(0);
 allow=false;
 finish({ok:true,json:async()=>({hits:[sample]})});
 assert.equal(await lookup,'skipped');
 assert.equal(photos.get(activeUser,'Leche entera Rica 1 L'),null);
});
