import test from 'node:test';
import assert from 'node:assert/strict';
import { syncWarning, evaluateAndroidUpdate, readAndroidUpdate } from './user-notices.js';
const p = {id:'com.micompra.panama',build:'23',version:'2.3.1'};
const m = {appId:p.id,versionCode:24,versionName:'2.3.2',sha256:'a'.repeat(64),apkUrl:'https://github.com/delosrios9301-cpu/Micompra/releases/download/v2.3.2/Mi-Compra-2.3.2.apk'};

test('sincronización normal no genera un anuncio; un problema no expone nombres técnicos',()=>{
 for (const s of ['Sincronizado con Firebase','Guardando en Firebase','Cargando tus datos desde Firebase','Conectando con Firebase']) assert.equal(syncWarning(s),'');
 assert.equal(syncWarning('Sin conexión: cambios pendientes'),'Sin conexión');
 assert.equal(syncWarning('Cambios pendientes: reintentando guardar'),'Cambios pendientes');
 assert.equal(syncWarning('Error de acceso a Firebase: revisa las reglas de Firestore'),'Revisa la sincronización');
});

test('aviso de APK compara versionCode y no presupone que el código visible de la app es la última versión',()=>{
 assert.equal(evaluateAndroidUpdate(p,m).state,'available');
 assert.equal(evaluateAndroidUpdate(p,{...m,versionCode:23}).state,'current');
 assert.equal(evaluateAndroidUpdate(p,{...m,versionCode:21}).state,'current');
 for (const x of [{...m,apkUrl:'https://example.com/evil.apk'},{...m,apkUrl:m.apkUrl+'?alt=a'},{...m,appId:'com.other'},{...m,versionCode:'24beta'},{...m,sha256:''}]) assert.equal(evaluateAndroidUpdate(p,x).state,'unavailable');
});

test('sin internet o sin feed APK publicado, no anuncia ni ofrece una descarga',async()=>{
 const fake = async () => new Response('<html>página</html>',{headers:{'Content-Type':'text/html'}});
 assert.equal((await readAndroidUpdate(p,fake)).state,'unavailable');
 assert.equal((await readAndroidUpdate(p,async()=>{throw Error('sin internet');})).state,'unavailable');
 assert.equal((await readAndroidUpdate(p,async()=>Response.json(m))).state,'available');
});
