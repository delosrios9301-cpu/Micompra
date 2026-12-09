import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePaidPrices } from './price-comparison.js';
const stores=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}];
const prod=(name='Tomate',unit='lb',unitPrice=2,extra={})=>({name,unit,quantity:2,unitPrice,taxRate:0,...extra});
const buy=(id,storeId,items,date='2026-09-05',paid=true)=>({id,storeId,items,date,paid});
test('usa importe pagado con descuento e ITBMS y no hace pasar lb por kg',()=>{
  const r=comparePaidPrices([buy('1','a',[prod('Tomate','lb',2,{discount:1,taxRate:7}),prod('Arroz','kg')]),
    buy('2','b',[prod(),prod('Arroz','unidad')])],stores);
  assert.equal(r.basket.length,1);
  assert.equal(r.rows[0].id,'a');
  assert.equal(r.rows[0].total,1.61);
  assert.equal(r.rows[1].total,2);
});
test('si los historiales no cubren la misma canasta, no compara totales',()=>{
  const r=comparePaidPrices([buy('1','a',[prod('Tomate')]),buy('2','b',[prod('Tomate'),prod('Arroz')]),
    buy('3','c',[prod('Arroz')])],stores);
  assert.equal(r.basket.length,0);assert.ok(r.rows.every(x=>x.total===null));
});
test('descarta compras impagas, tiendas archivadas y líneas con impuestos no comprobables',()=>{
  const purchases=[buy('1','a',[prod()]),buy('2','b',[prod()],undefined,false),buy('3','b',[prod('Tomate','lb',2,{taxRate:undefined})]),buy('4','c',[prod()])];
  const r=comparePaidPrices(purchases,[...stores.slice(0,2),{...stores[2],active:false}]);
  assert.deepEqual(r.comparable,[]);
});
test('usa el comprobante más reciente y no agrupa por foto',()=>{
  const r=comparePaidPrices([buy('x','a',[prod('Tomate','lb',1)],'2026-01-01'),buy('y','a',[prod('Tomate','lb',5),prod('Tomate cherry')],'2026-03-01'),
    buy('z','b',[prod('Tomate','lb',3)],'2026-03-02')],stores);
  assert.equal(r.comparable.length,1);
  assert.equal(r.rows[1].total,5);
  assert.equal(r.rows[1].from,'2026-03-01');
});
