import { computePurchaseBreakdown, taxRateForNewItem, validTaxRate } from './itbms.js';
import { createId, normalizeWorkspace } from './model.js';

const key = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g,' ');
const aliases = new Map(Object.entries({unidades:'unidad',ud:'unidad',uds:'unidad',pieza:'unidad',piezas:'unidad',kilo:'kg',kilos:'kg',kilogramo:'kg',kilogramos:'kg',gr:'g',gramo:'g',gramos:'g',libra:'lb',libras:'lb',litro:'l',litros:'l',mililitro:'ml',mililitros:'ml'}));
export function normalizeStockUnit(unit){ const k=key(unit)||'unidad'; return aliases.get(k)||k; }
export function matchesStockProduct(row,target){ return row.productId && target.productId ? row.productId===target.productId : Boolean(key(target.name)) && key(row.name)===key(target.name); }
export function findCompatibleInventoryRow(rows,target,preferId=''){
  const matches=rows.filter(row=>matchesStockProduct(row,target) && normalizeStockUnit(row.unit)===normalizeStockUnit(target.unit) && (target.location===undefined || key(row.location)===key(target.location)) && (target.expiryDate===undefined || String(row.expiryDate||'')===String(target.expiryDate||'')));
  const preferred=matches.find(row=>row.id===preferId);
  if(preferred) return preferred;
  if(matches.length>1) throw new Error('Hay más de una existencia compatible para '+target.name+'. Revisa el inventario antes de sumar cantidades.');
  return matches[0]||null;
}
const roundStock = value => Math.round(value*100)/100;
export function addStock(ws,product,data,at,idFactory=createId){
  const unit=String(data.unit||'unidad').trim()||'unidad';
  const qty=Number(data.quantity), minimum=Number(data.minimum??1);
  if(!Number.isFinite(qty)||qty<0||!Number.isFinite(minimum)||minimum<0||!Number.isFinite(roundStock(qty))) throw new Error('Revisa la cantidad y el mínimo de inventario.');
  const stock=findCompatibleInventoryRow(ws.inventory,{productId:product.id,name:data.name,unit,location:data.location,expiryDate:data.expiryDate});
  if(stock){
    const current=Number(stock.quantity), total=roundStock(current+qty);
    if(!Number.isFinite(current)||current<0||!Number.isFinite(total)) throw new Error('La cantidad guardada de inventario no es válida.');
    stock.quantity=total; stock.updatedAt=at; return stock;
  }
  const row={id:idFactory('inv'),productId:product.id,name:data.name,category:data.category||product.category||'',unit,quantity:roundStock(qty),minimum,location:data.location||'',expiryDate:data.expiryDate||'',createdAt:at,updatedAt:at};
  ws.inventory.unshift(row); return row;
}
export function readDraftFlags(storage,id,memory){
  if(id&&memory.has(id)) return {...memory.get(id)};
  if(id) try {const o=JSON.parse(storage?.getItem(id)||'null'); if(typeof o?.paid==='boolean'&&typeof o?.addInventory==='boolean') return {paid:o.paid,addInventory:o.addInventory};} catch{}
  return {paid:true,addInventory:true};
}
export function writeDraftFlags(storage,id,flags,memory){
  if(!id) return; const value={paid:flags.paid===true,addInventory:flags.addInventory===true}; memory.set(id,value); try {storage?.setItem(id,JSON.stringify(value));} catch{}
}
export function forgetDraftFlags(storage,id,memory){ if(id){memory.delete(id);try{storage?.removeItem(id);}catch{}} }
export function applyNewPurchase(original,request,at=new Date().toISOString(),idFactory=createId){
  const ws=normalizeWorkspace(structuredClone(original));
  const {rows,storeId,date,paid,addInventory}=request;
  if(!Array.isArray(rows)||!rows.length) throw new Error('Añade al menos un producto a la compra.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Revisa la fecha de la compra.');
  const store=ws.stores.find(row=>row.id===storeId&&row.active!==false);
  if(storeId&&!store) throw new Error('El establecimiento ya no está disponible. Selecciona otro.');
  const items=rows.map(row=>{
    const name=String(row.name||'').trim(), quantity=Number(row.quantity), unitPrice=Number(row.unitPrice), discount=Number(row.discount??0);
    if(!name||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitPrice)||unitPrice<0||!Number.isFinite(discount)||discount<0||discount-quantity*unitPrice>1e-8) throw new Error('Revisa el producto, cantidad, precio y descuento.');
    return {id:idFactory('pit'),name,quantity,unit:String(row.unit||'unidad').trim()||'unidad',unitPrice,discount,taxRate:validTaxRate(row.taxRate)?Number(row.taxRate):taxRateForNewItem({name},ws.products),taxIncluded:row.taxIncluded===true};
  });
  const {subtotal,itbms,total}=computePurchaseBreakdown(items);
  const purchase={id:idFactory('buy'),date,storeId,storeName:store?.name||'Compra sin establecimiento',items,subtotal,itbms,total,paid:paid===true,inventoryLinked:addInventory===true,createdAt:at,updatedAt:at};
  ws.purchases.unshift(purchase);
  if(purchase.inventoryLinked) for(const item of items){
    let product=ws.products.find(row=>key(row.name)===key(item.name));
    if(!product){ product={id:idFactory('prd'),name:item.name,category:'',unit:item.unit,active:true,taxRate:taxRateForNewItem({name:item.name},[]),createdAt:at,updatedAt:at}; ws.products.unshift(product); }
    const stock=addStock(ws,product,{...item,expiryDate:''},at,idFactory);
    item.inventoryId=stock.id;
    ws.movements.unshift({id:idFactory('mov'),inventoryId:stock.id,productName:stock.name,type:'entrada',quantity:item.quantity,reason:'Compra '+purchase.id,createdAt:at,updatedAt:at});
  }
  ws.activity.unshift({id:idFactory('act'),module:'Comprar',action:'Compra confirmada',description:purchase.storeName+' · '+total.toFixed(2),createdAt:at,updatedAt:at});
  ws.activity=ws.activity.slice(0,1000);
  return normalizeWorkspace(ws);
}
