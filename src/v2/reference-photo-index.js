const providerConfig = Object.freeze({
  food:Object.freeze({name:'Open Food Facts',image:'https://images.openfoodfacts.org',site:'https://world.openfoodfacts.org'}),
  beauty:Object.freeze({name:'Open Beauty Facts',image:'https://images.openbeautyfacts.org',site:'https://world.openbeautyfacts.org'}),
  petfood:Object.freeze({name:'Open Pet Food Facts',image:'https://images.openpetfoodfacts.org',site:'https://world.openpetfoodfacts.org'})
});
const path = 'assets/referencias-productos-202612.json';
export const indexLicense = 'https://opendatacommons.org/licenses/odbl/1-0/';
export const indexPhotosLicense = 'https://creativecommons.org/licenses/by-sa/3.0/';

function normalized(value) {
  return String(value ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\d]+/gu,' ').trim().replace(/\s+/gu,' ');
}
function folder(code){
 return code.length>=13?[code.slice(0,3),code.slice(3,6),code.slice(6,9),code.slice(9)].join('/'):code;
}
export function parseReferencePhotoIndex(data) {
 const records=[];
 const keys=new Set();
 if(data?.schema!==1||!Array.isArray(data.products)||data.products.length>5000)throw new Error('Índice de fotos inválido');
 for(const row of data.products){
  if(!Array.isArray(row)||row.length!==9)continue;
  const [code,name,brand,quantity,front,revision,creator,country,type]=row;
  if(!Object.hasOwn(providerConfig,type) || typeof code!=='string' || !/^\d{8,14}$/u.test(code)
     || typeof front!=='string' || !/^front_[a-z]{2,8}$/u.test(front) || !Number.isSafeInteger(revision)||revision<=0
     || [name,brand,quantity,creator,country].some(str=>typeof str!=='string'||str.length>130) || !name.trim())continue;
  const id=type+':'+code;
  if(keys.has(id))continue;
  keys.add(id);
  const provider=providerConfig[type];
  records.push(Object.freeze({id,code,name,brand,quantity,country,type,provider:provider.name,
    src:provider.image+'/images/products/'+folder(code)+'/'+front+'.'+revision+'.200.jpg',
    link:provider.site+'/product/'+code,creator:creator||'Colaboradores de '+provider.name,
    terms:normalized([name,brand,quantity,country,code].join(' '))}));
 }
 return records;
}
export function searchReferencePhotos(records,query='',kind='') {
 const tokens=normalized(query).split(' ').filter(Boolean);
 return records.filter(row=>(!kind||row.type===kind)&&tokens.every(token=>row.terms.includes(token)));
}
let loaded;
export async function loadReferencePhotoIndex(fetcher=globalThis.fetch) {
 if(loaded)return loaded;
 loaded=(async()=>{
  const response=await fetcher((import.meta.env?.BASE_URL ?? '/')+path,{credentials:'omit'});
  if(!response.ok)throw new Error('No se pudo abrir el índice de fotos.');
  const rows=parseReferencePhotoIndex(await response.json());
  if(!rows.length)throw new Error('No hay fotos disponibles en el índice.');
  return Object.freeze(rows);
 })().catch(err=>{loaded=null;throw err;});
 return loaded;
}
export function asFoodPhotoHits(records,name) {
 // A cheap candidate selection; bestOnlinePhoto still checks brand and size.
 const tokenSource=String(name??'').replace(/\d+(?:[.,]\d+)?\s*(?:kg|g|gr|ml|cl|l|lb|oz)(?=\s|$)/giu,' ');
 const tokens=normalized(tokenSource).split(' ').filter(t=>t.length>=2 && !/^\d+$/u.test(t));
 const input=searchReferencePhotos(records,tokens.join(' '),'food');
 return input.slice(0,11).map(row=>({code:row.code,product_name_es:row.name,brands:row.brand,quantity:row.quantity,image_front_small_url:row.src,creator:row.creator}));
}
