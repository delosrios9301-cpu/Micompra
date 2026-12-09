export function syncWarning(status) {
  const text = String(status || '');
  if (/sin conexión|esperando conexión/i.test(text)) return 'Sin conexión';
  if (/pendientes|reintentando/i.test(text)) return 'Cambios pendientes';
  if (/error|no se pudo|permisos|revocado|no tiene invitación/i.test(text)) return 'Revisa la sincronización';
  return '';
}

const APK_MANIFEST = 'https://mi-compra-d9717.web.app/updates/android/latest.json';
const APP_ID = 'com.micompra.panama';
const APK_PATH = /^\/delosrios9301-cpu\/Micompra\/releases\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.apk$/i;
const codeOf = input => {
  const value = String(input ?? '');
  const code = /^[1-9]\d{0,9}$/.test(value) ? Number(value) : 0;
  return code > 0 && code <= 2100000000 ? code : 0;
};
export function evaluateAndroidUpdate(installed, manifest) {
  const versionCode = codeOf(installed?.build);
  const latestCode = codeOf(manifest?.versionCode);
  if (installed?.id !== APP_ID || !versionCode || manifest?.appId !== APP_ID || !latestCode ||
      !/^\d+(?:\.\d+){1,3}(?:[-+]?[A-Za-z0-9.-]+)?$/.test(manifest?.versionName) ||
      !/^[a-f\d]{64}$/i.test(manifest?.sha256) || typeof manifest?.apkUrl !== 'string') return { state:'unavailable' };
  let url;
  try { url = new URL(manifest.apkUrl); } catch { return { state:'unavailable' }; }
  if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash || !APK_PATH.test(url.pathname)) return { state:'unavailable' };
  if (latestCode <= versionCode) return { state:'current', installedVersion: String(installed.version || '') };
  return {state:'available', versionName:manifest.versionName, apkUrl:url.href, installedVersion:String(installed.version || '')};
}

export async function readAndroidUpdate(installed, fetcher = globalThis.fetch) {
  if (installed?.id !== APP_ID || !codeOf(installed?.build)) return {state:'unavailable'};
  // A diagnostic must never block app startup or report "current" when offline
  // or when there is not yet an official Android distribution manifest.
  try {
    const response = await fetcher(APK_MANIFEST, {cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5500)});
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return {state:'unavailable'};
    return evaluateAndroidUpdate(installed, await response.json());
  } catch { return {state:'unavailable'}; }
}
