import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyWorkspace } from './model.js';
import { applySavedPurchaseChange } from './purchase-corrections.js';
import { addStock, applyNewPurchase, readDraftFlags, writeDraftFlags, forgetDraftFlags } from './purchase-integrity.js';
const old='2026-11-10T10:00:00.000Z', at='2026-12-09T10:00:00.000Z';
const fixture = () => ({...createEmptyWorkspace(),products:[{id:'p1',name:'Arroz',unit:'kg'}],stores:[{id:'s1',name:'Tienda'}],inventory:[{id:'i1',productId:'p1',name:'Arroz',unit:'kg',quantity:2,location:'Despensa',minimum:1,expiryDate:'',createdAt:old}]});
const request = (unit,quantity=3,flags={})=>({rows:[{id:'d1',name:'Arroz',unit,quantity,unitPrice:1,taxRate:0}],storeId:'s1',date:'2026-12-09',paid:true,addInventory:true,...flags});
const ids = () => {let next=0;return type=>type+'-'+ ++next;};
test('compra en unidades conserva existencias anteriores en kg',()=>{
  const before=fixture(), out=applyNewPurchase(before,request('unidad'),at,ids());
  assert.deepEqual(out.inventory.find(row=>row.id==='i1'),before.inventory[0]);
  const added=out.inventory.find(row=>row.unit==='unidad');
  assert.equal(added.quantity,3);assert.equal(added.productId,'p1');
  assert.equal(out.products.length,1);assert.equal(out.movements.length,1);assert.equal(out.purchases[0].items[0].inventoryId,added.id);
  assert.equal(before.purchases.length,0);assert.equal(before.movements.length,0);
});
test('confirmación aplica cantidades al estado remoto reciente sin alterar unidad ni ubicación',()=>{
  const latest=fixture();latest.inventory[0].quantity=8;
  const out=applyNewPurchase(latest,request('kilos',1),at,ids());
  assert.equal(out.inventory.length,1);
  assert.deepEqual(out.inventory[0],{...latest.inventory[0],quantity:9,updatedAt:at});
});
test('decisiones negativas sobreviven reconstrucción, no registran pagos o stock inesperados',()=>{
  const backing=new Map(), storage={getItem:k=>backing.get(k),setItem:(k,v)=>backing.set(k,v),removeItem:k=>backing.delete(k)};
  const mem=new Map();const flags={paid:false,addInventory:false};
  writeDraftFlags(storage,'usuario:draft1',flags,mem);
  assert.deepEqual(readDraftFlags(storage,'usuario:draft1',new Map()),flags);
  assert.deepEqual(readDraftFlags(storage,'usuario:draft2',mem),{paid:true,addInventory:true});
  const base=fixture(),out=applyNewPurchase(base,request('kg',1,readDraftFlags(storage,'usuario:draft1',mem)),at,ids());
  assert.equal(out.purchases[0].paid,false);assert.equal(out.purchases[0].inventoryLinked,false);
  assert.deepEqual(out.inventory,base.inventory);assert.equal(out.movements.length,0);
  forgetDraftFlags(storage,'usuario:draft1',mem);assert.equal(backing.size,0);
  writeDraftFlags(null,'solo-memoria',flags,mem);
  assert.deepEqual(readDraftFlags(null,'solo-memoria',mem),flags);
});
test('entrada manual mantiene ubicaciones, lotes y medidas incompatibles',()=>{
  const ws=fixture();
  const data={name:'Arroz',unit:'kilo',quantity:1,location:'Otra ubicación',expiryDate:'2027-01-01'};
  const row=addStock(ws,ws.products[0],data,at,ids());
  assert.equal(ws.inventory.length,2);assert.equal(row.quantity,1);assert.equal(ws.inventory.find(row=>row.id==='i1').quantity,2);
});
test('corregir precio conserva historial incoherente, corregir cantidad se detiene sin efectos',()=>{
  const ws=fixture();
  const line={id:'line1',name:'Arroz',unit:'unidad',quantity:1,unitPrice:1,discount:0,taxRate:0,inventoryId:'i1'};
  ws.purchases.push({id:'b1',storeId:'s1',storeName:'Tienda',date:'2026-11-10',inventoryLinked:true,paid:true,items:[line],total:1,createdAt:old,updatedAt:old});
  ws.movements.push({id:'m1',inventoryId:'i1',productName:'Arroz',type:'entrada',quantity:1,reason:'Compra b1',createdAt:old});
  const actor={uid:'u',email:'miembro@example.com',isOwner:true};
  const request={id:'b1',kind:'edit',expectedUpdatedAt:old,changes:{date:'2026-11-10',storeId:'s1',paid:true,items:[{...line,unitPrice:2}]}};
  const out=applySavedPurchaseChange(ws,request,actor,at);
  assert.equal(out.purchase.total,2);assert.deepEqual(out.workspace.inventory,ws.inventory);assert.deepEqual(out.workspace.movements,ws.movements);
  assert.throws(()=>applySavedPurchaseChange(ws,{...request,changes:{...request.changes,items:[{...line,quantity:2}]}},actor,at),/unidad de inventario distinta/);
  assert.equal(ws.movements.length,1);assert.equal(ws.activity.length,0);
});
