import { addStock, readDraftFlags, writeDraftFlags, forgetDraftFlags } from './purchase-integrity.js';
import './styles.css';
import './estanteria.css';
import './prisma.css';
import { Capacitor } from '@capacitor/core';
import { syncWarning, readAndroidUpdate } from './user-notices.js';
import { productVisualFor, visualReference, visualChoices, imageLibrary, imageLibrarySections } from './product-images.js';
import { photoPreferences } from './photo-preferences.js';
import { createCatalogAssistant } from './catalog-assistant.js';
import { createOnlinePhotos, photoLicense } from './online-product-images.js';
import { loadReferencePhotoIndex, searchReferencePhotos, asFoodPhotoHits, indexLicense, indexPhotosLicense } from './reference-photo-index.js';
import { comparePaidPrices } from './price-comparison.js';
import { createWorkspaceStore } from './store.js';
import { validateWorkspaceBackup, backupSummary } from './backup.js';
import { MAX_RECEIPT_BYTES, MAX_RECEIPTS_PER_PURCHASE, receiptCategory, groupDistinctReceipts } from './receipts.js';
import { computePurchaseBreakdown, purchaseLineBreakdown, suggestPanamaItbms, taxRateForNewItem, validTaxRate } from './itbms.js';
import {
  createEmptyWorkspace, createId, normalizeWorkspace, mergeWorkspaces, computePurchaseTotal,
  monthKey, monthSpending, inventoryAlerts, currentBudget, formatMoney, csvEscape
} from './model.js';

const root = document.querySelector('#app');
const photoPicks = photoPreferences(draftFlagStorage());
const catalogAssistant = createCatalogAssistant();
const onlineProductPhotos = createOnlinePhotos({storage:draftFlagStorage(),indexedLookup:async name=>asFoodPhotoHits(await loadReferencePhotoIndex(),name)});
function photoUser() { return store.getUser()?.uid || (!store.isConfigured ? 'local' : ''); }
const androidApk = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
let apkUpdate = { state: 'idle' };
let apkCheckActive = false;
let lastApkCheck = 0;

function apkNotice() {
  return apkUpdate.state === 'available' ? '<div class="apk-notice" role="status"><span>' +
    icon('bell', 17) + '<strong>Actualización disponible</strong> · ' + safe(apkUpdate.versionName) +
    '</span><button class="btn btn-primary btn-small" data-action="apk-download">Descargar APK</button></div>' : '';
}
function apkSettings() {
  if (!androidApk) return '';
  const labels = { idle: 'Puedes comprobar si hay una versión nueva.', checking: 'Comprobando…', unavailable: 'No se pudo verificar la versión disponible.', current: 'Ya tienes la última versión.', available: 'Hay una nueva versión disponible.' };
  return '<section class="surface-panel apk-settings"><h3>Actualizaciones de Android</h3><p role="status">' + labels[apkUpdate.state] + '</p><button class="btn btn-secondary pill" data-action="apk-check" ' +
    (apkCheckActive ? 'disabled' : '') + '>Buscar actualización</button></section>';
}
function refreshApkNotice() {
  const area = document.querySelector('[data-apk-notice]');
  if (area) area.innerHTML = apkNotice();
  const settings = document.querySelector('[data-apk-settings]');
  if (settings) settings.innerHTML = apkSettings();
}
async function checkApk(force = false) {
  if (!androidApk || apkCheckActive || (!force && Date.now() - lastApkCheck < 5 * 60_000)) return;
  apkCheckActive = true;
  lastApkCheck = Date.now();
  if (apkUpdate.state !== 'available') apkUpdate = { state: 'checking' };
  refreshApkNotice();
  try {
    const { App } = await import('@capacitor/app');
    const result = await readAndroidUpdate(await App.getInfo());
    apkUpdate = result;
  } catch { apkUpdate = { state: 'unavailable' }; }
  finally { apkCheckActive = false; refreshApkNotice(); }
}
let workspace = createEmptyWorkspace();
let currentView = 'inicio';
let prismaDeck = 0;
let prismaEffects = true;
try { prismaEffects = localStorage.getItem('mi-compra-prisma-effects') !== 'off'; } catch {}

let selectedListId = null;
let modalName = null;
let modalData = {};
let authMode = 'signin';
let authReady = false;
let purchaseDraft = [];
let purchaseSaving = false;
let expandPurchaseForm = false;
let expandedBag = new Set();
let selectedPurchaseStoreId = '';
let selectedPurchaseDate = '';
const draftFlagMemory = new Map();
function draftFlagStorage() { try { return globalThis.localStorage; } catch { return null; } }
function purchaseDraftFlagKey() {
  const id = store.getSharedDraft().id, uid = store.getUser()?.uid;
  return id && uid ? 'mi-compra-confirm-flags:v1:' + uid + ':' + id : '';
}
function readPurchaseDraftFlags() { return readDraftFlags(draftFlagStorage(), purchaseDraftFlagKey(), draftFlagMemory); }
let savedPurchaseBusy = false;
let purchaseReceiptState = { purchaseId: null, loading: false, items: [], error: '' };
let purchaseReceiptBusy = false;
let purchaseReceiptOpeningId = '';
let backupBusy = false;
function renderUnlessDraftEditing() {
  // No recrear los campos del diálogo mientras se escribe una corrección.
  // Si otro dispositivo cambia la compra, la transacción detecta el conflicto.
  if (modalName === 'saved-purchase' && modalData.mode === 'edit') return;
  if (!document.activeElement?.closest?.('[data-draft-price], [data-draft-qty], form[data-form="purchase-line"], form[data-form="catalog-list"]')) render();
}

let toastTimer = null;
let searchValue = '';
let aisleFilter = 'all';
let galleryCategory = '';
let galleryLimit = 24;
let indexedPhotos=null, indexedPhotosBusy=false, indexedPhotosError=false, indexedKind='';
let planningFilter = 'all';
let inventoryFilter = 'all';
let activityModule = '';
let activityDate = '';
const openSettings = new Set();
let accessUsers = [];
let accessUsersLoading = false;
let clientDevices = [];
let clientDevicesLoading = false;

const icons = {
  prism: '<path d="m12 2 10 10-10 10L2 12zM12 2l3 10-3 10-3-10z"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  cart: '<circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 3h2l2.4 12.2a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L22 8H5"/>',
  box: '<path d="m12 3 9 5v8l-9 5-9-5V8z"/><path d="m3 8 9 5 9-5M12 13v8M7.5 5.5l9 5"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8h18M16 14h5M6 3h12"/><circle cx="16" cy="14" r=".7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  store: '<path d="M3 10h18l-1.5-6h-15zM5 10v10h14V10M9 20v-6h6v6"/><path d="M3 10a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 6-7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4L7.7 15a8 8 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8H14l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 1.8z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  leaf: '<path d="M20 4c-8 0-14 3-14 10a6 6 0 0 0 6 6c7 0 10-6 8-16z"/><path d="M4 21c3-5 6-8 12-11"/>',
  bell: '<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 20h16"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>'
};

function icon(name, size = 20) {
  return '<svg class="icon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || icons.grid) + '</svg>';
}
function safe(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function productCategoryForVisual(name, category = '') {
  if (category || !name) return category;
  const normalized = normalizeText(name);
  return workspace.products.find(row => normalizeText(row.name) === normalized)?.category || '';
}
function localProductVisual(name, category) {
  return catalogAssistant.analyze(name,productCategoryForVisual(name,category)).visual;
}
function currentProductVisual(name, category) {
  const local=localProductVisual(name,category);
  return visualReference(photoPicks.get(photoUser(),name)) ?? onlineProductPhotos.get(photoUser(),name) ?? local;
}
function productThumb(name, category = '', className = '') {
  const visual = currentProductVisual(name, category);
  const online=visual.kind==='online';
  return '<span class="product-thumb ' + className + '" data-photo-kind="' + visual.kind + '" data-product-photo-name="' + safe(name) + '" aria-hidden="true"' +
    (online ? ' title="Foto de referencia: Open Food Facts · CC BY-SA"' : '') + '><img src="' + safe(visual.src) + '" alt="" width="44" height="44" loading="lazy" decoding="async"' +
    (online?' referrerpolicy="no-referrer" data-photo-fallback="' + safe(localProductVisual(name,category).src) + '"':'') + '></span>';
}
let photoNotice='';
function onlinePhotoPanel() {
  const allow=onlineProductPhotos.isEnabled(photoUser());
  return '<aside class="surface-panel mc-online-info"><div><strong>Imágenes de Internet</strong><p>Al guardar un alimento, Mi Compra puede buscar su foto. Envía solo el nombre a <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer">Open Food Facts</a>, no tus listas, precios ni recibos. Las fotos se muestran como referencia (<a href="' + photoLicense + '" target="_blank" rel="noopener noreferrer">CC BY-SA</a>).</p></div><button class="btn btn-secondary btn-small" data-action="toggle-online-photos" aria-pressed="' + allow + '">' + (allow?'Desactivar búsqueda':'Activar búsqueda') + '</button></aside>';
}
function refreshMatchingThumbs(name,category) {
  for(const thumb of root.querySelectorAll('[data-product-photo-name]')) {
    if(thumb.dataset.productPhotoName !== name || thumb.closest('[data-photo-preview]'))continue;
    const img=thumb.querySelector('img');
    const visual=currentProductVisual(name,category);
    if(!img||visual.kind!=='online')continue;
    img.dataset.photoFallback=localProductVisual(name,category).src;
    img.referrerPolicy='no-referrer';
    img.src=visual.src;
    thumb.dataset.photoKind='online';
    thumb.title='Foto de referencia: Open Food Facts · CC BY-SA';
  }
}
async function findPhotoInBackground(name,category='',announce=false,stillSaved=()=>true) {
  const user=photoUser();
  if(!user || !onlineProductPhotos.isEnabled(user)) return;
  const local=localProductVisual(name,category);
  if(['care','pets','cleaning','household','stationery','hardware'].includes(local.category) || (local.category==='produce' && ['apple','mandarin','onion','plantain','cucumber','bell-pepper','carrot','raw-potato','avocado','mango','pineapple','strawberry','broccoli','garlic','naranja','banano','tomate','lechuga'].includes(local.key))) return;
  const originalModal=modalName;
  const valid=()=>photoUser()===user && !photoPicks.get(user,name) && stillSaved();
  const status=await (announce
    ? onlineProductPhotos.search(user,name,valid)
    : onlineProductPhotos.enqueue(user,name,valid));
  if(photoUser()!==user || !onlineProductPhotos.isEnabled(user)) return;
  if(announce && originalModal==='product-picture' && modalName==='product-picture' && modalData.name===name) {
    photoNotice=({found:'Foto encontrada en Open Food Facts.',busy:'Espera unos segundos antes de volver a buscar.',unavailable:'No se pudo consultar Internet. Se conserva la imagen local.',skipped:'Se conserva tu elección o la imagen local. Usa un nombre más específico si quieres buscar en línea.'})[status] ?? 'No hubo una coincidencia clara. Se conserva la imagen local.';
    render();
  } else if(status==='found' && valid()) refreshMatchingThumbs(name,category);
}
const aisles = [
  { id: 'produce', title: 'Frutas y verduras', image: 'Lechuga' },
  { id: 'cool', title: 'Refrigerados', image: 'Huevos' },
  { id: 'pantry', title: 'Despensa', image: 'Pan artesanal' },
  { id: 'cleaning', title: 'Limpieza', image: 'Detergente líquido' },
  { id: 'drinks', title: 'Bebidas', image: 'Jugo' },
  { id: 'care', title: 'Higiene', image: 'Pasta de dientes' },
  { id: 'pets', title: 'Mascotas', image: 'Alimento para perro' },
  { id: 'household', title: 'Hogar', image: 'Bombillo' },
  { id: 'stationery', title: 'Papelería', image: 'Cuaderno' },
  { id: 'hardware', title: 'Ferretería', image: 'Martillo' },
  { id: 'other', title: 'Otros', image: '' }
];
function aisleFor(row) {
  return catalogAssistant.analyze(row.name,row.category || '').aisle;
}
function sceneThumb(name, className) {
  return '<img class="cut ' + className + '" src="' + safe(productVisualFor(name).src) + '" alt="" width="190" height="190" decoding="async">';
}
function photoPreviewField() {
  return '<span class="product-photo-preview" data-photo-preview hidden aria-live="polite"></span>';
}
function today() { const date = new Date(); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); }
function money(value) { return formatMoney(value, workspace.profile.currency || 'USD'); }
function dateLabel(value) {
  const parsed = new Date((value || today()) + 'T12:00:00');
  return Number.isNaN(parsed.getTime()) ? 'Sin fecha' : parsed.toLocaleDateString('es-PA', { day: 'numeric', month: 'short', year: 'numeric' });
}
function monthLabel(key = monthKey()) {
  const parts = key.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, 1).toLocaleDateString('es-PA', { month: 'long', year: 'numeric' });
}
function initials(value) {
  return String(value || 'MC').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'MC';
}
function normalizeText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function itemProgress(list) {
  const total = (list.items || []).length;
  const done = (list.items || []).filter(item => item.checked).length;
  return { total, done, percent: total ? Math.round(done / total * 100) : 0 };
}
function logActivity(module, action, description) {
  workspace.activity.unshift({
    id: createId('act'), module, action, description,
    createdAt: new Date().toISOString()
  });
  workspace.activity = workspace.activity.slice(0, 1000);
}
function persist(message) {
  workspace = normalizeWorkspace(workspace);
  store.save(workspace);
  render();
  if (message) showToast(message + ' Verifica el indicador para confirmar la sincronización.', 'info');
}
function showToast(message, type = 'success') {
  const host = document.querySelector('#toast-region');
  if (!host) return;
  host.innerHTML = '<div class="toast toast-' + type + '">' + (type === 'success' ? icon('check', 16) : icon('bell', 16)) + '<span>' + safe(message) + '</span></div>';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (host) host.innerHTML = ''; }, 3200);
}
function emptyState(title, detail, action, label) {
  return '<div class="empty-state"><span class="empty-state-icon">' + icon('box', 25) + '</span><h3>' + safe(title) + '</h3><p>' + safe(detail) + '</p>' +
    (action ? '<button class="btn btn-primary" data-action="' + action + '">' + icon('plus', 16) + safe(label || 'Crear') + '</button>' : '') + '</div>';
}
function sectionHeading(eyebrow, title, description, action, label) {
  return '<div class="page-heading"><div><span class="eyebrow">' + safe(eyebrow) + '</span><h1>' + safe(title) + '</h1><p>' + safe(description) + '</p></div>' +
    (action ? '<button class="btn btn-primary" data-action="' + action + '">' + icon('plus', 16) + safe(label || 'Nuevo') + '</button>' : '') + '</div>';
}
function mobileNav() {
  const items = [
    ['inicio', 'Capas', 'prism'],
    ['planificar', 'Lista', 'calendar'],
    ['comprar', 'Bolsa', 'cart'],
    ['mas', 'Mi hogar', 'home']
  ];
  const activeNav = ['inicio','planificar','comprar'].includes(currentView) ? currentView : 'mas';
  return '<nav class="mobile-nav b-bottom" aria-label="Navegación principal">' + items.map(([id, label, glyph]) =>
    '<button class="nav-link ' + (activeNav === id ? 'active' : '') + '" data-action="navigate" data-view="' + id + '" aria-current="' + (activeNav === id ? 'page' : 'false') + '">' +
    icon(glyph, 18) + '<span>' + label + '</span>' + (id === 'comprar' && purchaseDraft.length ? '<b class="b-nav-count" aria-label="' + purchaseDraft.length + ' productos en la bolsa">' + purchaseDraft.length + '</b>' : '') + '</button>').join('') + '</nav>';
}
function statusLabel() {
  const message = syncWarning(store.getStatus());
  return '<span class="quiet-sync" role="status"' + (message ? '' : ' hidden') + '>' +
    (message ? icon('bell', 16) + '<span>' + safe(message) + '</span>' : '') + '</span>';
}
function renderDashboard() {
  const active = workspace.lists.find(row => row.status !== 'completed');
  const alerts = inventoryAlerts(workspace.inventory);
  const low = new Set([...alerts.low, ...alerts.empty].map(row => row.id)).size;
  const count = purchaseDraft.length;
  const layers = [
    { name:'Tu bolsa', kicker:'REGISTRO DE COMPRA', info:count ? count + (count === 1 ? ' producto' : ' productos') : 'Tu bolsa está vacía', image:purchaseDraft[0]?.name || 'Mantequilla', view:'comprar', cta:'Abrir la bolsa' },
    { name:'Tu lista', kicker:'PLAN DE COMPRA', info:active ? active.name + ' · ' + itemProgress(active).total + ' en la lista' : 'Prepara tu próxima compra', image:'Brócoli', view:'planificar', cta:'Abrir tus listas' },
    { name:'En casa', kicker:'DESPENSA', info:low ? low + ' por reponer' : workspace.inventory.length + ' en inventario', image:'Aguacate', view:'inventario', cta:'Abrir inventario' }
  ];
  const selected = layers[prismaDeck];
  const back = layers[(prismaDeck + 2) % 3], mid = layers[(prismaDeck + 1) % 3];
  const button = (layer,kind,offset) => '<button type="button" class="prisma-layer ' + kind +
    '" data-action="prisma-select" data-index="' + ((prismaDeck + offset) % 3) + '" aria-label="Mostrar capa: ' + safe(layer.name) +
    '"><span>' + safe(layer.kicker) + '</span><strong>' + safe(layer.name) + '</strong></button>';
  return '<section class="prisma-hub" aria-label="Capas de Mi Compra"><div class="prisma-kicker">' + icon('prism', 17) + ' CRISTAL INTERACTIVO</div>' +
    '<h1>Prisma<span>.</span></h1><p>Organiza tu compra en capas.</p>' +
    '<div class="prisma-deck">' + button(back,'prisma-back',2) + button(mid,'prisma-mid',1) +
    '<article class="prisma-layer prisma-front"><i class="prisma-reflection" aria-hidden="true"></i><div class="prisma-copy"><span>' + safe(selected.kicker) +
    '</span><h2>' + safe(selected.name) + '</h2><p>' + safe(selected.info) +
    '</p><button class="btn btn-secondary btn-small prisma-open" data-action="navigate" data-view="' + selected.view + '" aria-label="' + safe(selected.cta) + '">' +
    icon('arrow',18) + '</button></div>' + sceneThumb(selected.image,'prisma-photo') + '</article></div>' +
    '<div class="prisma-indicator" aria-label="Cambiar capa">' + layers.map((x,i) => '<button data-action="prisma-select" data-index="' + i + '" aria-pressed="' + (i===prismaDeck) + '" aria-label="Capa: ' + safe(x.name) + '"><i></i></button>').join('') +
    '<span>Toca una capa para verla</span></div>' +
    '<div class="prisma-quick"><button data-action="prisma-prices">' + icon('chart',21) + '<b>Comparar</b><small>Precios pagados</small></button><button data-action="prisma-restock">' + icon('box',21) + '<b>Reponer</b><small>' + (low ? low + ' faltantes' : 'Revisar inventario') + '</small></button></div>' +
    '<button class="btn btn-secondary prisma-catalog" data-action="open-aisle" data-aisle="all">' + icon('grid',16) + ' Explorar el catálogo ' + icon('arrow',16) + '</button></section>' +
    renderPriceComparison();
}
function renderPlanning() {
  const list = workspace.lists.find(row => row.id === selectedListId);
  if (list) {
    const progress = itemProgress(list);
    const items = list.items.map(item => '<div class="list-item-row ' + (item.checked ? 'is-checked' : '') + '"><button class="check-circle ' + (item.checked ? 'checked' : '') + '" data-action="toggle-list-item" data-id="' + item.id + '" aria-label="Marcar producto">' + (item.checked ? icon('check', 14) : '') + '</button>' + productThumb(item.name, item.category) + '<div class="list-item-main"><strong>' + safe(item.name) + '</strong><small>' + safe(item.quantity) + ' ' + safe(item.unit || 'unidad') + (item.estimatedPrice ? ' · Estimado ' + money(item.quantity * item.estimatedPrice) : '') + '</small></div><span class="priority-dot priority-' + (item.priority || 'normal') + '"></span><button class="icon-button danger-ghost" data-action="remove-list-item" data-id="' + item.id + '" aria-label="Eliminar producto">' + icon('close', 15) + '</button></div>').join('');
    return '<div class="backline"><button class="back-button" data-action="back-lists">← Todas las listas</button><span class="status-chip ' + (list.status === 'completed' ? 'chip-done' : 'chip-open') + '">' + (list.status === 'completed' ? 'Completada' : 'En progreso') + '</span></div>' +
      '<div class="list-detail-heading"><div><span class="eyebrow">DETALLE DE LISTA</span><h1>' + safe(list.name) + '</h1><p>' + (list.plannedDate ? 'Compra prevista para ' + dateLabel(list.plannedDate) : 'Sin fecha definida') + (list.storeName ? ' · ' + safe(list.storeName) : '') + '</p></div><div class="list-progress-circle" style="--progress:' + progress.percent + '%"><strong>' + progress.percent + '%</strong></div></div>' +
      '<div class="surface-panel list-add-panel"><form data-form="list-item" class="inline-add-form"><label class="field grow"><span>Producto que necesitas</span><input name="name" placeholder="Ej. Naranja, tomate, lechuga" required maxlength="100">' + photoPreviewField() + '</label><label class="field qty-field"><span>Cantidad</span><input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><label class="field unit-field"><span>Unidad</span><input name="unit" value="unidad" maxlength="24"></label><button class="btn btn-primary add-inline-btn" type="submit">' + icon('plus', 16) + 'Añadir</button></form></div>' +
      '<section class="surface-panel list-items-panel"><div class="panel-heading"><div><span class="eyebrow">PRODUCTOS</span><h3>' + progress.done + ' de ' + progress.total + ' completados</h3></div><span class="subtle-text">' + (list.budget ? 'Presupuesto ' + money(list.budget) : 'Sin presupuesto') + '</span></div>' +
      (items || '<div class="panel-empty"><span>' + icon('cart', 22) + '</span><strong>Empieza añadiendo productos</strong><small>Tu lista se irá organizando a medida que avances.</small></div>') +
      '<div class="list-footer-actions"><button class="btn btn-secondary" data-action="duplicate-list">' + icon('grid', 15) + 'Duplicar</button><button class="btn btn-secondary" data-action="make-purchase">' + icon('cart', 15) + 'Preparar compra</button>' +
      (list.status === 'completed' ? '<button class="btn btn-primary" data-action="reopen-list">Reabrir lista</button>' : '<button class="btn btn-primary" data-action="complete-list">' + icon('check', 15) + 'Completar lista</button>') + '</div></section>';
  }
  const rows = workspace.lists.filter(row => planningFilter === 'all' || (planningFilter === 'completed' ? row.status === 'completed' : row.status !== 'completed')).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).map(row => {
    const p = itemProgress(row);
    return '<article class="entity-card list-card" data-list-swipe="' + row.id + '">' +
      '<div class="list-swipe-reveal list-swipe-reveal-left"><span>' + icon('trash-2', 16) + 'Eliminar</span></div>' +
      '<div class="list-swipe-reveal list-swipe-reveal-right"><span>' + icon('trash-2', 16) + 'Eliminar</span></div>' +
      '<div class="list-card-front"><button class="entity-card-main" data-action="open-list" data-id="' + row.id + '"><span class="entity-symbol symbol-green">' + icon('calendar', 20) + '</span><span class="entity-copy"><strong>' + safe(row.name) + '</strong><small>' + dateLabel(row.plannedDate || row.createdAt?.slice(0, 10)) + ' · ' + p.total + ' productos</small><span class="entity-progress"><i style="width:' + p.percent + '%"></i></span></span><span class="entity-side"><strong>' + p.percent + '%</strong><small>' + p.done + '/' + p.total + '</small></span></button><span class="status-chip ' + (row.status === 'completed' ? 'chip-done' : 'chip-open') + ' list-status">' + (row.status === 'completed' ? 'Terminada' : 'Pendiente') + '</span></div></article>';
  }).join('');
  return sectionHeading('ORGANIZA ANTES DE SALIR', 'Planificar', 'Convierte tus necesidades en listas claras y prepara cada compra con anticipación.', 'new-list', 'Nueva lista') +
    '<div class="filter-pills" role="group" aria-label="Filtrar listas"><button type="button" class="filter-pill ' + (planningFilter === 'all' ? 'active' : '') + '" data-action="filter-lists" data-filter="all" aria-pressed="' + (planningFilter === 'all') + '">Todas las listas · ' + workspace.lists.length + '</button><button type="button" class="filter-pill ' + (planningFilter === 'open' ? 'active' : '') + '" data-action="filter-lists" data-filter="open" aria-pressed="' + (planningFilter === 'open') + '">Pendientes · ' + workspace.lists.filter(row => row.status !== 'completed').length + '</button><button type="button" class="filter-pill ' + (planningFilter === 'completed' ? 'active' : '') + '" data-action="filter-lists" data-filter="completed" aria-pressed="' + (planningFilter === 'completed') + '">Completadas · ' + workspace.lists.filter(row => row.status === 'completed').length + '</button></div>' +
    (rows || (workspace.lists.length ? '<div class="panel-empty">No hay listas en este filtro.</div>' : emptyState('Todavía no tienes listas', 'Crea tu primera lista y empieza a organizar lo que necesitas para el hogar.', 'new-list', 'Crear primera lista')));
}
function storeOptions(selected = '') {
  return '<option value="">Sin establecimiento</option>' + workspace.stores.filter(row => row.active !== false).map(row => '<option value="' + row.id + '" ' + (selected === row.id ? 'selected' : '') + '>' + safe(row.name) + '</option>').join('');
}
function itbmsOptions(selected = 0, allowAutomatic = false) {
  return (allowAutomatic ? '<option value="auto" ' + (selected === 'auto' ? 'selected' : '') + '>Según producto (automático)</option>' : '') +
    [0, 7, 10, 15].map(rate => '<option value="' + rate + '" ' + (String(selected) === String(rate) ? 'selected' : '') + '>' +
    (rate === 0 ? 'Exento · 0%' : rate + '% ITBMS') + '</option>').join('');
}
function taxForDraftName(name) { return taxRateForNewItem({ name }, workspace.products); }
function purchaseTaxSummary(items) {
  const breakdown = computePurchaseBreakdown(items);
  return '<div class="tax-summary-line"><span>Subtotal sin ITBMS</span><strong>' + money(breakdown.subtotal) +
    '</strong></div><div class="tax-summary-line"><span>ITBMS</span><strong>' + money(breakdown.itbms) + '</strong></div>';
}
function renderShopping() {
  const draftFlags = readPurchaseDraftFlags();
  const storeSelect = '<select name="storeId">' + storeOptions(selectedPurchaseStoreId) + '</select>';
  const draftRows = purchaseDraft.map((item, index) => '<article class="draft-line b-bag-item shade' + (index % 4) + '" data-draft-id="' + safe(item.id) + '">' +
    productThumb(item.name, item.category) + '<strong class="b-bag-name">' + safe(item.name) + '</strong><small>' + safe(item.unit) + '</small><strong class="draft-line-total" data-line-total="' + index + '">' + money(purchaseLineBreakdown(item).total) + '</strong><details class="b-bag-edit" data-edit-key="' + safe(item.id) + '" ' + (expandedBag.has(item.id) ? 'open' : '') + '><summary>Editar</summary><div class="draft-product-copy">' +
    '<div class="draft-quantity-control"><span>Cantidad</span><button type="button" class="draft-qty-button" data-action="draft-qty-minus" data-index="' + index + '" aria-label="Restar una unidad">−</button><input type="number" min="0.01" step="0.01" inputmode="decimal" aria-label="Cantidad de ' + safe(item.name) + '" data-draft-qty="' + index + '" value="' + item.quantity + '"><button type="button" class="draft-qty-button" data-action="draft-qty-plus" data-index="' + index + '" aria-label="Sumar una unidad">+</button></div>' +
    '<label class="draft-price-field"><span>Precio unitario</span><input type="number" min="0" step="0.01" inputmode="decimal" aria-label="Precio unitario de ' + safe(item.name) + '" data-draft-price="' + index + '" value="' + (Number(item.unitPrice) > 0 ? Number(item.unitPrice) : '') + '"></label><label class="draft-tax-field"><span>ITBMS</span><select data-draft-tax="' + index + '" aria-label="ITBMS de ' + safe(item.name) + '">' + itbmsOptions(item.taxRate ?? 0) + '</select></label>' +
    '<label class="draft-tax-included"><input type="checkbox" data-draft-tax-included="' + index + '" ' + (item.taxIncluded ? 'checked' : '') + '>Precio incluye ITBMS</label><button class="btn btn-secondary btn-small" type="button" data-action="choose-product-picture" data-source="bag" data-id="' + safe(item.id) + '">Cambiar imagen</button></div></details>' +
    '<button class="icon-button danger-ghost b-bag-remove" data-action="remove-draft-line" data-index="' + index + '" aria-label="Quitar ' + safe(item.name) + '">' + icon('close', 15) + '</button></article>').join('');
  const draftTotal = computePurchaseTotal(purchaseDraft);
  return sectionHeading('REGISTRO DE COMPRA', 'Bolsa', purchaseDraft.length + ' productos · Introduce los importes de tu recibo.', null, '') +
    '<div class="b-basket"><div class="form-grid b-bag-meta"><label class="field"><span>Establecimiento</span>' + storeSelect + '</label><label class="field"><span>Fecha de compra</span><input id="purchase-date" type="date" value="' + (selectedPurchaseDate || today()) + '"></label></div>' +
    '<div class="draft-list"><div class="b-board">' + draftRows + '</div>' + (draftRows ? '' : '<p class="draft-empty">Todavía no has añadido productos a la bolsa.</p>') + '</div>' +
    '<details class="b-add details-card" ' + (!purchaseDraft.length || expandPurchaseForm ? 'open' : '') + '><summary>Añadir producto por nombre</summary><section class="surface-panel purchase-builder"><div class="panel-heading"><div><span class="eyebrow">NUEVA OPERACIÓN</span><h3>Detalle de compra</h3></div><span class="step-chip">01 · Registro</span></div>' +
    '<form data-form="purchase-line" class="purchase-line-form"><div class="form-grid purchase-fields"><label class="field span-two"><span>Producto</span><input name="name" list="purchase-catalog-names" placeholder="Ej. Naranja, tomate, lechuga" maxlength="100" required>' + photoPreviewField() + '<datalist id="purchase-catalog-names">' + workspace.products.filter(row => row.active !== false).map(row => '<option value="' + safe(row.name) + '"></option>').join('') + '</datalist></label><label class="field"><span>Cantidad</span><input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><label class="field"><span>Unidad</span><input name="unit" value="unidad" maxlength="24"></label><label class="field"><span>Precio unitario</span><input name="unitPrice" type="number" min="0" step="0.01" placeholder="0.00" required></label><label class="field"><span>Descuento total</span><input name="discount" type="number" min="0" step="0.01" value="0"></label><label class="field"><span>ITBMS</span><select name="taxRate">' + itbmsOptions('auto', true) + '</select></label><label class="check-option tax-form-option"><input name="taxIncluded" type="checkbox"><span>Precio ya incluye impuesto</span></label></div><p class="tax-hint">Automático propone 0% en alimentos y 7% en artículos gravados. Verifica la tasa en el recibo.</p><button class="btn btn-secondary btn-wide" type="submit">' + icon('plus', 16) + 'Añadir producto a la compra</button></form>' +
    '</section></details>' +
    '<div class="purchase-summary"><div id="purchase-draft-breakdown">' + purchaseTaxSummary(purchaseDraft) + '</div><div><span>Total de la compra con ITBMS</span><strong id="purchase-draft-total">' + money(draftTotal) + '</strong></div><label class="check-option"><input id="purchase-paid" type="checkbox" ' + (draftFlags.paid ? 'checked' : '') + (!purchaseDraft.length || purchaseSaving ? ' disabled' : '') + '><span>Compra pagada</span></label><label class="check-option"><input id="purchase-to-inventory" type="checkbox" ' + (draftFlags.addInventory ? 'checked' : '') + (!purchaseDraft.length || purchaseSaving ? ' disabled' : '') + '><span>Sumar productos al inventario</span></label><button class="btn btn-primary btn-wide" data-action="prisma-review" ' + (!purchaseDraft.length || purchaseSaving ? 'disabled' : '') + '>' + (purchaseSaving ? 'Guardando compra…' : 'Revisar y guardar') + ' ' + icon('arrow', 16) + '</button></div>' +
    (purchaseDraft.length ? '<div class="purchase-mobile-summary"><div><small>Total con ITBMS</small><strong class="purchase-mobile-total" id="purchase-mobile-total">' + money(draftTotal) + '</strong></div><button type="button" class="btn btn-primary" data-action="review-purchase">Revisar bolsa</button></div>' : '') +
    '<button class="btn btn-secondary pill" data-action="navigate" data-view="historial">Ver historial de compras</button></div>';
}
function renderInventory() {
  const alerts = inventoryAlerts(workspace.inventory);
  const focusIds = inventoryFilter === 'low' ? new Set([...alerts.low,...alerts.empty].map(x=>x.id))
    : inventoryFilter === 'expiry' ? new Set([...alerts.expiring,...alerts.expired].map(x=>x.id)) : null;
  const filtered = workspace.inventory.filter(row => (!focusIds || focusIds.has(row.id)) && normalizeText(row.name + ' ' + (row.category || '') + ' ' + (row.location || '')).includes(normalizeText(searchValue)));
  const rows = filtered.map((row, index) => {
    const qty = Number(row.quantity) || 0;
    const minimum = Number(row.minimum) || 0;
    const status = row.expiryDate && row.expiryDate < today() ? 'Vencido' : qty <= 0 ? 'Agotado' : qty <= minimum ? 'Stock bajo' : 'Disponible';
    const klass = status === 'Disponible' ? 'chip-done' : status === 'Stock bajo' ? 'chip-warn' : 'chip-danger';
    return '<article class="inventory-row b-product shade' + (index % 4) + '">' + productThumb(row.name, row.category) + '<div class="entity-copy"><strong>' + safe(row.name) + '</strong><small>' + safe(row.category || 'Sin categoría') + ' · ' + safe(row.location || 'Sin ubicación') + (row.expiryDate ? ' · Vence ' + dateLabel(row.expiryDate) : '') + '</small><span class="status-chip ' + klass + '">' + status + '</span></div><div class="stock-count"><strong>' + qty + '</strong><small>' + safe(row.unit || 'unidad') + '</small></div><div class="stock-actions"><button class="stock-btn" data-action="stock-in" data-id="' + row.id + '" aria-label="Agregar una unidad">+</button><button class="stock-btn" data-action="stock-out" data-id="' + row.id + '" aria-label="Consumir una unidad">−</button><button class="icon-button" data-action="adjust-inventory" data-id="' + row.id + '" aria-label="Ajustar inventario">' + icon('settings', 16) + '</button></div></article>';
  }).join('');
  return sectionHeading('MI COMPRA / TU CASA', 'En casa', 'Conoce qué tienes, dónde está y cuándo necesitas reponerlo.', 'new-inventory', 'Añadir producto') +
    '<div class="inventory-kpis"><div><span>Total de productos</span><strong>' + workspace.inventory.length + '</strong></div><div><span>Stock bajo</span><strong>' + (alerts.low.length + alerts.empty.length) + '</strong></div><div><span>Vencidos</span><strong>' + alerts.expired.length + '</strong></div><div><span>Por vencer</span><strong>' + alerts.expiring.length + '</strong></div></div>' +
    '<section class="surface-panel inventory-panel"><div class="panel-heading"><div><span class="eyebrow">CONTROL DE EXISTENCIAS</span><h3>Productos en casa</h3></div><label class="search-field">' + icon('search', 16) + '<input id="inventory-search" type="search" value="' + safe(searchValue) + '" placeholder="Buscar producto"></label></div>' +
    '<div class="filter-pills" role="group" aria-label="Filtrar inventario">' + [['all','Todos'],['low','Reponer'],['expiry','Por vencer / vencidos']].map(([value,label]) => '<button type="button" class="filter-pill ' + (inventoryFilter === value ? 'active' : '') + '" aria-pressed="' + (inventoryFilter === value) + '" data-action="filter-inventory" data-filter="' + value + '">' + label + '</button>').join('') + '</div>' +
    (rows ? '<div class="b-shelf b-stock-shelf">' + rows + '</div>' : (workspace.inventory.length ? '<p class="panel-empty">No hay productos para este filtro.</p>' : '') || emptyState('Inventario vacío', 'Añade productos y registra entradas o consumos para conocer tus existencias.', 'new-inventory', 'Añadir primer producto')) + '</section>' +
    '<p class="data-note">Cada entrada, consumo o ajuste queda registrado en los movimientos de inventario.</p>';
}
const DEFAULT_FINANCE_CATEGORIES = ['Hogar', 'Servicios', 'Transporte', 'Salud', 'Educación', 'Otros'];
function financeCategoryNames() {
  const names = [...DEFAULT_FINANCE_CATEGORIES, ...workspace.financeCategories.map(row => row.name), ...workspace.expenses.map(row => row.category).filter(Boolean)];
  return [...new Map(names.map(name => [String(name).trim().toLocaleLowerCase('es'), String(name).trim()])).values()].filter(Boolean);
}
function financeCategoryOptions() {
  return financeCategoryNames().map(name => '<option value="' + safe(name) + '">' + safe(name) + '</option>').join('');
}
function renderFinance() {
  const month = monthKey();
  const spend = monthSpending(workspace, month);
  const budget = currentBudget(workspace, month);
  const percent = budget ? Math.round(spend.total / budget * 100) : 0;
  const expenses = workspace.expenses.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map(row =>
    '<div class="expense-row"><span class="expense-symbol">' + icon('wallet', 17) + '</span><div class="entity-copy"><strong>' + safe(row.title) + '</strong><small>' + safe(row.category || 'Otros') + ' · ' + dateLabel(row.date) + (row.paid ? ' · Pagado' : ' · Pendiente') + '</small></div><strong>' + money(row.amount) + '</strong><button class="icon-button danger-ghost" data-action="delete-expense" data-id="' + row.id + '" aria-label="Eliminar gasto">' + icon('close', 15) + '</button></div>'
  ).join('');
  return sectionHeading('PRESUPUESTO DEL HOGAR', 'Finanzas', 'Separa lo que gastas en compras de los demás gastos del hogar.', 'new-expense', 'Registrar gasto') +
    '<div class="finance-summary-grid"><article class="finance-highlight"><span>Gasto total del mes</span><strong>' + money(spend.total) + '</strong><small>' + safe(monthLabel(month)) + ' · ' + spend.purchaseCount + ' compras</small><div class="finance-progress"><i style="width:' + (budget ? Math.min(100, percent) : 0) + '%"></i></div><small>' + (budget ? percent + '% del presupuesto utilizado' : 'Configura tu presupuesto para comenzar') + '</small></article>' +
    '<article class="finance-number"><span>Presupuesto mensual</span><strong>' + (budget ? money(budget) : 'Sin configurar') + '</strong><small>' + safe(monthLabel(month)) + '</small><button class="text-action" data-action="edit-budget">Editar presupuesto ' + icon('arrow', 14) + '</button></article>' +
    '<article class="finance-number"><span>Disponible</span><strong class="' + (budget && spend.total > budget ? 'negative-value' : '') + '">' + (budget ? money(budget - spend.total) : '—') + '</strong><small>Presupuesto menos gasto registrado</small></article></div>' +
    '<div class="mc-money-split"><div>' + icon('cart', 20) + '<span>Compras</span><strong>' + money(spend.purchases) + '</strong></div><div>' + icon('wallet', 20) + '<span>Otros gastos</span><strong>' + money(spend.expenses) + '</strong></div></div><section class="surface-panel finance-table"><div class="panel-heading"><div><span class="eyebrow">OTROS GASTOS</span><h3>Gastos adicionales</h3></div></div>' +
    (expenses || '<div class="panel-empty"><span>' + icon('wallet', 22) + '</span><strong>No hay gastos adicionales</strong><small>Las compras se contabilizan desde el módulo Comprar; registra aquí otros gastos del hogar.</small></div>') + '</section>' +
    '<div class="finance-note">' + icon('shield', 17) + '<span>Las compras se contabilizan una sola vez. Los gastos adicionales se registran por separado para evitar duplicar importes.</span></div>';
}
function shopBadge() {
  return '<span class="mc-shop-mark" aria-hidden="true">' + icon('store', 25) + '</span>';
}
function renderHistory() {
  return sectionHeading('TUS TICKETS Y COMPROBANTES', 'Historial', 'Encuentra lo que compraste, cuánto pagaste y dónde quedó el comprobante.', null, '') + purchaseAlbum();
}
function purchaseAlbum() {
  const matches = workspace.purchases.filter(row =>
    normalizeText([row.storeName, row.date, ...(row.items || []).map(item => item.name)].join(' ')).includes(normalizeText(searchValue)));
  const history = matches.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map(item =>
    '<article class="purchase-history-row">' + shopBadge() + '<div class="entity-copy"><strong>' + safe(item.storeName || 'Compra sin establecimiento') + '</strong><small>' + dateLabel(item.date) + ' · ' + item.items.length + ' productos · ' + (item.paid ? 'Pagada' : 'Pendiente de pago') + '</small></div><strong class="purchase-total">' + money(item.total) + '</strong><button class="btn btn-secondary btn-small purchase-open-button" data-action="open-saved-purchase" data-id="' + safe(item.id) + '" type="button" aria-label="Abrir la compra de ' + safe(item.storeName || 'sin establecimiento') + '">Ver y editar</button></article>'
  ).join('');
  return '<section class="surface-panel history-panel"><div class="panel-heading"><div><span class="eyebrow">COMPRAS GUARDADAS</span><h3>Álbum de compras</h3></div><span class="period-chip">' + matches.length + ' registros</span></div><label class="search-field mc-search">' + icon('search', 18) + '<input id="history-search" type="search" value="' + safe(searchValue) + '" placeholder="Buscar por tienda o producto" aria-label="Buscar compras por tienda o producto"></label><div class="b-album">' +
    (history || (workspace.purchases.length ? '<p class="panel-empty">No hay compras con esa búsqueda.</p>' : '<div class="panel-empty"><strong>Aún no tienes compras guardadas</strong><small>Las compras confirmadas aparecerán aquí.</small></div>') ) + '</div></section>';
}
function renderActivity() {
  const filter = normalizeText(searchValue);
  const modules = [...new Set(workspace.activity.map(row=>row.module).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  const records = workspace.activity.filter(row => (!activityModule || row.module === activityModule) &&
    (!activityDate || String(row.createdAt || '').slice(0,7) === activityDate) && normalizeText(row.module + ' ' + row.action + ' ' + row.description).includes(filter))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  let lastDay;
  const rows = records.map(row => {
    const time = new Date(row.createdAt);
    const date = Number.isFinite(time.getTime()) ? time.toLocaleDateString('es-PA', {dateStyle:'long'}) : 'Sin fecha';
    const day = date === lastDay ? '' : '<h4 class="mc-day">' + safe(date) + '</h4>';
    lastDay = date;
    const glyph = ({Compras:'cart',Finanzas:'wallet',Inventario:'box',Establecimientos:'store',Listas:'calendar'})[row.module] || 'clock';
    return day + '<div class="mc-event"><span class="mc-event-mark">' + icon(glyph, 20) + '</span><div><strong>' + safe(row.action || row.module) + '</strong><p>' + safe(row.description) + '</p><small>' + safe(row.module || 'General') + '</small></div><time>' + (Number.isFinite(time.getTime()) ? time.toLocaleTimeString('es-PA', {timeStyle:'short'}) : '') + '</time></div>';
  }).join('');
  return sectionHeading('REGISTRO DE CAMBIOS', 'Actividad', 'Consulta los movimientos del hogar sin mezclarlos con tus comprobantes.', null, '') +
    '<section class="surface-panel timeline-panel"><div class="panel-heading"><div><span class="eyebrow">MOVIMIENTOS</span><h3>Línea de tiempo</h3></div><span class="period-chip">' + records.length + ' registros</span></div><label class="search-field mc-search">' + icon('search', 18) + '<input id="activity-search" type="search" value="' + safe(searchValue) + '" placeholder="Buscar movimiento" aria-label="Buscar en Actividad"></label>' +
    '<div class="form-grid mc-filters"><label class="field"><span>Módulo</span><select id="activity-module"><option value="">Todos los módulos</option>' + modules.map(m => '<option value="' + safe(m) + '" ' + (m === activityModule ? 'selected' : '') + '>' + safe(m) + '</option>').join('') + '</select></label><label class="field"><span>Mes</span><input type="month" id="activity-date" value="' + safe(activityDate) + '"></label></div>' +
    (rows || '<p class="panel-empty">' + (workspace.activity.length ? 'No hay movimientos con esos filtros.' : 'Todavía no hay movimientos registrados.') + '</p>') + '</section>';
}
function renderMore() {
  const links = [
    { id: 'inventario', title: 'En casa', text: 'Existencias y faltantes.', icon: 'home' },
    { id: 'planificar', title: 'Mis listas', text: 'Prepara lo que te hace falta.', icon: 'calendar' },
    { id: 'finanzas', title: 'Finanzas', text: 'Presupuesto y gastos.', icon: 'wallet' },
    { id: 'historial', title: 'Historial de compras', text: 'Tickets, compras y comprobantes.', icon: 'cart' },
    { id: 'actividad', title: 'Actividad', text: 'Movimientos y cambios del hogar.', icon: 'clock' },
    { id: 'catalogo', title: 'Catálogo de productos', text: 'Organiza productos, categorías y unidades.', icon: 'grid' },
    { id: 'imagenes', title: 'Imágenes de productos', text: 'Explora las referencias que usa el asistente.', icon: 'image' },
    { id: 'establecimientos', title: 'Establecimientos', text: 'Administra los lugares donde compras.', icon: 'store' },
    { id: 'reportes', title: 'Reportes', text: 'Descarga resúmenes y respaldos.', icon: 'chart' },
    { id: 'configuracion', title: 'Configuración', text: 'Cuenta, moneda y preferencias.', icon: 'settings' }
  ];
  return sectionHeading('HERRAMIENTAS DE MI COMPRA', 'Mi hogar', 'Tus listas, gastos y herramientas del hogar.', null, '') +
    '<div class="b-brief"><button class="btn btn-secondary pill" data-action="open-auth">Mi cuenta</button></div><div data-apk-settings>' + apkSettings() + '</div>' +
    '<div class="tools-grid">' + links.map(row => '<button class="tool-card" data-action="navigate" data-view="' + row.id + '"><span class="tool-icon">' + icon(row.icon, 22) + '</span><strong>' + row.title + '</strong><small>' + row.text + '</small><span class="tool-arrow">' + icon('arrow', 16) + '</span></button>').join('') + '</div>';
}
async function openReferenceCatalog() {
  currentView='fotos-envasados'; indexedKind=''; searchValue=''; galleryLimit=20;
  indexedPhotosError=false;
  if(!indexedPhotos&&!indexedPhotosBusy) {
    indexedPhotosBusy=true; render(); window.scrollTo(0,0);
    try {indexedPhotos=await loadReferencePhotoIndex();}
    catch {indexedPhotosError=true;}
    finally {indexedPhotosBusy=false;if(currentView==='fotos-envasados')render();}
  } else {render();window.scrollTo(0,0);}
}
function renderReferenceCatalog() {
  const title=sectionHeading('ENVASES Y MARCAS','Fotos de productos','Consulta como referencia. Estas fotos no indican que un producto esté disponible en tu supermercado.',null,'');
  const attribution='<p class="mc-image-credit">Datos derivados del <a href="https://huggingface.co/datasets/openfoodfacts/product-database" target="_blank" rel="noopener noreferrer">catálogo de Open Food Facts y sus proyectos</a> · <a href="' + indexLicense + '" target="_blank" rel="noopener noreferrer">ODbL</a>. Fotos de los colaboradores · <a href="' + indexPhotosLicense + '" target="_blank" rel="noopener noreferrer">CC BY-SA</a>.</p>';
  const back='<button class="btn btn-secondary btn-small mc-gallery-shortcut" data-action="navigate" data-view="imagenes">Volver a imágenes locales</button>';
  if(indexedPhotosBusy||!indexedPhotos)return title+back+'<section class="surface-panel inventory-panel" role="status"><p>' + (indexedPhotosError?'No se pudo abrir el catálogo. Tus referencias locales siguen disponibles.':'Abriendo catálogo…') + '</p>' + (indexedPhotosError?'<button class="btn btn-secondary btn-small" data-action="open-reference-catalog">Reintentar</button>':'') + '</section>';
  const matches=searchReferencePhotos(indexedPhotos,searchValue,indexedKind);
  const rows=matches.slice(0,galleryLimit);
  return title+back+'<section class="surface-panel inventory-panel mc-image-library"><div class="panel-heading"><div><span class="eyebrow">CATÁLOGO DE FOTOS</span><h3>' + indexedPhotos.length.toLocaleString('es-PA') + ' referencias</h3></div><span class="period-chip">' + matches.length + ' resultados</span></div><div class="mc-image-filters"><label class="search-field mc-search">' + icon('search',18) + '<input type="search" id="indexed-photo-search" placeholder="Producto, marca o código" aria-label="Buscar fotos de productos" value="' + safe(searchValue) + '"></label><label class="field"><span>Tipo de producto</span><select id="indexed-photo-kind">' +
  [['','Todos'],['food','Alimentos'],['beauty','Higiene y cuidado'],['petfood','Alimento para mascotas']].map(([value,label])=>'<option value="'+value+'"'+(value===indexedKind?' selected':'')+'>'+label+'</option>').join('')+'</select></label></div>' +
  (rows.length?'<div class="mc-image-gallery mc-packaged-gallery">'+rows.map(row=>'<article><img src="' + safe(row.src) + '" referrerpolicy="no-referrer" width="64" height="64" loading="lazy" decoding="async" alt="" data-photo-fallback="' + safe(productVisualFor(row.name).src) + '"><strong>' + safe(row.name) + '</strong><small>' + safe([row.brand,row.quantity].filter(Boolean).join(' · ')) + '</small><a href="' + safe(row.link) + '" title="' + safe(row.creator) + '" target="_blank" rel="noopener noreferrer">' + safe(row.provider) + '</a></article>').join('')+'</div>':'<p class="panel-empty">No se encontraron fotos con esos filtros.</p>')+
  (rows.length<matches.length?'<button class="btn btn-secondary btn-small mc-gallery-more" data-action="expand-image-gallery">Ver más fotos</button>':'')+attribution+'</section>';
}
function renderImageLibrary() {
  const images=imageLibrary(searchValue,galleryCategory);
  const visible=images.slice(0,galleryLimit);
  return sectionHeading('REFERENCIAS DE ESTANTERÍA', 'Imágenes de productos', 'Son las imágenes que usa Mi Compra para reconocer productos. Son de referencia, no de una marca específica.', null, '') + onlinePhotoPanel() +
    '<button class="btn btn-primary mc-gallery-shortcut" data-action="open-reference-catalog">' + icon('image',17) + ' Explorar fotos de envases</button>' +
    '<section class="surface-panel inventory-panel mc-image-library"><div class="panel-heading"><div><span class="eyebrow">BIBLIOTECA AUTOMÁTICA</span><h3>' + images.length + ' imágenes</h3></div><button class="btn btn-secondary btn-small" data-action="navigate" data-view="catalogo">Ir al catálogo</button></div><div class="mc-image-filters"><label class="search-field mc-search">' + icon('search',18) + '<input type="search" id="gallery-search" placeholder="Ej. salmón o papel" aria-label="Buscar imágenes de productos" value="' + safe(searchValue) + '"></label><label class="field"><span>Tipo de producto</span><select id="gallery-category"><option value="">Todos los tipos</option>' +
    imageLibrarySections().map(([key,label])=>'<option value="' + safe(key) + '"' + (key===galleryCategory?' selected':'') + '>' + safe(label) + '</option>').join('') + '</select></label></div>' +
    (images.length ? '<div class="mc-image-gallery">' + visible.map(row=>'<article><img src="' + safe(row.src) + '" alt="" width="64" height="64" loading="lazy" decoding="async"><strong>' + safe(row.label.charAt(0).toUpperCase() + row.label.slice(1)) + '</strong><small>' + safe(row.section) + '</small></article>').join('') + '</div>' : '<p class="panel-empty">No hay una referencia con esa búsqueda. Prueba con otro nombre o tipo.</p>') +
    (visible.length<images.length?'<button class="btn btn-secondary btn-small mc-gallery-more" data-action="expand-image-gallery">Ver más imágenes</button>':'') +
    '<p class="mc-image-credit">Ilustraciones de respaldo: <a href="https://openmoji.org/" target="_blank" rel="noopener noreferrer">OpenMoji</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>.</p></section>';
}
function renderCatalog() {
  const products = workspace.products.filter(row => row.active !== false);
  const visible = products.filter(row => (aisleFilter === 'all' || aisleFor(row) === aisleFilter) && normalizeText(row.name + ' ' + (row.category || catalogAssistant.analyze(row.name,'').label)).includes(normalizeText(searchValue)));
  const rows = visible.map((row, i) =>
    '<article class="catalog-row b-product shade' + (i % 4) + '">' + productThumb(row.name, row.category) + '<div class="entity-copy"><strong>' + safe(row.name) + '</strong><small>' + safe(row.category || catalogAssistant.analyze(row.name,'').label) + ' · ' + safe(row.unit || 'unidad') + ' · ITBMS ' + (validTaxRate(row.taxRate) ? row.taxRate + '%' : 'sin clasificar') + '</small></div>' +
    '<button class="btn btn-primary pill" data-action="catalog-list" data-id="' + safe(row.id) + '">+ A mi lista</button><div class="b-catalog-tools"><button class="btn btn-secondary btn-small" data-action="choose-product-picture" data-source="catalog" data-id="' + safe(row.id) + '" aria-label="Cambiar imagen de ' + safe(row.name) + '">' + icon('image', 16) + '</button><button class="btn btn-secondary btn-small" data-action="edit-product-tax" data-id="' + safe(row.id) + '">ITBMS</button><button class="icon-button danger-ghost" data-action="deactivate-product" data-id="' + safe(row.id) + '" aria-label="Desactivar ' + safe(row.name) + '">' + icon('close', 16) + '</button></div></article>'
  ).join('');
  const buttons = [{ id: 'all', title: 'Todos' }, ...aisles];
  return sectionHeading('MI COMPRA / EXPLORAR', 'Pasillos', 'Elige un pasillo, encuentra tus productos y añádelos a tu lista.', 'new-product', 'Nuevo producto') +
    '<button class="btn btn-secondary btn-small mc-gallery-shortcut" data-action="navigate" data-view="imagenes">' + icon('image',17) + ' Imágenes de productos</button>' +
    '<div class="b-filters" role="group" aria-label="Pasillos">' + buttons.map(item => '<button type="button" class="pill ' + (aisleFilter === item.id ? 'selected' : '') + '" data-action="filter-aisle" data-aisle="' + item.id + '" aria-pressed="' + (aisleFilter === item.id) + '">' + item.title + '</button>').join('') + '</div>' +
    '<section class="surface-panel inventory-panel"><div class="panel-heading"><div><span class="eyebrow">PRODUCTOS ACTIVOS</span><h3>' + visible.length + ' productos</h3></div><label class="search-field">' + icon('search', 16) + '<input aria-label="Buscar en el catálogo" id="catalog-search" type="search" value="' + safe(searchValue) + '" placeholder="Buscar"></label></div>' +
    (rows ? '<div class="b-shelf">' + rows + '</div>' : products.length ? '<p class="panel-empty">No hay productos en este pasillo con ese filtro.</p>' : emptyState('Catálogo vacío', 'Añade tus productos para reutilizarlos en listas y compras.', 'new-product', 'Crear producto')) + '</section>';
}
function renderStores() {
  const seenAt = new Map();
  for (const purchase of workspace.purchases) {
    if (purchase.storeId && purchase.date > (seenAt.get(purchase.storeId) || '')) seenAt.set(purchase.storeId, purchase.date);
  }
  const rows = workspace.stores.map(row => {
    const archived = row.active === false;
    const prior = seenAt.get(row.id);
    return '<article class="mc-store-row">' + shopBadge() +
      '<div class="entity-copy"><strong>' + safe(row.name) + '</strong><small>' + safe(row.location || 'Sin ubicación adicional') +
      (prior ? ' · Última compra: ' + safe(dateLabel(prior)) : '') + '</small><span class="status-chip ' + (archived ? 'chip-open' : 'chip-done') + '">' + (archived ? 'Archivado' : 'Activo') + '</span></div>' +
      '<button class="btn btn-secondary btn-small" data-action="delete-store" data-archive="' + String(!archived) + '" data-id="' +
      safe(row.id) + '">' + (archived ? 'Reactivar' : 'Archivar') + '</button></article>';
  }).join('');
  return sectionHeading('LUGARES DE COMPRA', 'Establecimientos', 'Guarda los lugares donde sueles realizar tus compras.', 'new-store', 'Añadir establecimiento') +
    '<section class="surface-panel inventory-panel"><div class="panel-heading"><div><span class="eyebrow">TUS ESTABLECIMIENTOS</span><h3>' + workspace.stores.length + ' registrados</h3></div></div>' +
    (rows || emptyState('Sin establecimientos', 'Registra tiendas o comercios para asociarlos a tus compras.', 'new-store', 'Añadir primero')) + '</section>';
}
let comparisonCache;
function renderPriceComparison() {
  if (comparisonCache?.purchases !== workspace.purchases || comparisonCache?.stores !== workspace.stores) {
    comparisonCache = { purchases: workspace.purchases, stores: workspace.stores, result: comparePaidPrices(workspace.purchases, workspace.stores) };
  }
  const { rows, comparable, basket } = comparisonCache.result;
  const header = '<div class="panel-heading"><div><span class="eyebrow">TUS COMPRAS REGISTRADAS</span><h3>Comparar precios</h3></div>' +
    (basket.length ? '<span class="period-chip">' + basket.length + ' en la canasta</span>' : '') + '</div>';
  const max = Math.max(0.01, ...rows.map(r => r.total || 0));
  const legends = rows.map(row => {
    const range = row.from === row.to ? dateLabel(row.to) : dateLabel(row.from) + ' – ' + dateLabel(row.to);
    const px = row.total === null ? 0 : Math.min(100, row.total / max * 100);
    return '<div class="compare-v3-row"><i aria-hidden="true" class="compare-v3-ring" style="--fill:' + px.toFixed(2) +
      '%"></i><div><strong>' + safe(row.name) + '</strong><small>' + (basket.length ? basket.length + ' producto(s) · ' : row.coverage + ' de ' + comparable.length + ' · ') +
      safe(range) + '</small></div><b>' + (row.total === null ? 'Datos parciales' : money(row.total)) + '</b></div>';
  });
  const details = comparable.length ? '<details class="compare-premium-details"><summary>Ver detalle de precios</summary>' +
    comparable.map(p => '<div class="compare-v3-detail"><strong>' + safe(p.name) + ' · ' + safe(p.unit) + '</strong><ul>' +
      rows.map(row => { const o = p.observations.get(row.id); return '<li>' + safe(row.name) + ': ' +
        (o ? money(o.price) + ' · ' + safe(dateLabel(o.date)) : 'sin precio comparable') + '</li>'; }).join('') +
      '</ul></div>').join('') + '</details>' : '';
  return '<section class="surface-panel compare-v3" id="prisma-precios" tabindex="-1">' + header +
    (legends.length ? legends.slice(0, 4).join('') + (legends.length > 4 ? '<details><summary>Ver otros establecimientos</summary>' + legends.slice(4).join('') + '</details>' : '') +
      '<p class="panel-footnote">' + (basket.length ? 'Precio pagado por una unidad registrada de cada producto equivalente, con descuentos e ITBMS. El anillo compara el total con el mayor de la misma canasta.' :
        'Aún no hay una canasta completa en común. No se declara una tienda más económica.') + '</p>' + details
      : '<p class="panel-footnote">Compara productos con la misma presentación y unidad cuando tengan compras pagadas con precio verificable en dos tiendas.</p>') +
    '<p class="panel-footnote">Datos históricos de tus compras, no precios en vivo.</p></section>';
}
function renderReports() {
  const month = monthKey();
  const stats = monthSpending(workspace, month);
  return sectionHeading('TUS DATOS, SIEMPRE DISPONIBLES', 'Reportes', 'Consulta y exporta la información de tu espacio en formatos reutilizables.', null, '') +
    '<div class="report-overview"><article><span>Compras registradas</span><strong>' + workspace.purchases.length + '</strong></article><article><span>Productos en inventario</span><strong>' + workspace.inventory.length + '</strong></article><article><span>Gasto este mes</span><strong>' + money(stats.total) + '</strong></article><article><span>Listas creadas</span><strong>' + workspace.lists.length + '</strong></article></div>' +
    '<div class="report-grid"><article class="report-card"><span class="report-icon">' + icon('download', 21) + '</span><h3>Exportar compras</h3><p>Descarga el historial de compras y el detalle de sus productos en CSV.</p><button class="btn btn-secondary" data-action="export-purchases">Descargar CSV</button></article>' +
    '<article class="report-card"><span class="report-icon">' + icon('box', 21) + '</span><h3>Exportar inventario</h3><p>Guarda tus existencias, mínimos, ubicaciones y vencimientos.</p><button class="btn btn-secondary" data-action="export-inventory">Descargar CSV</button></article>' +
    '<article class="report-card"><span class="report-icon">' + icon('wallet', 21) + '</span><h3>Exportar finanzas</h3><p>Descarga tus gastos adicionales y presupuestos mensuales.</p><button class="btn btn-secondary" data-action="export-finance">Descargar CSV</button></article>' +
    '<article class="report-card report-backup"><span class="report-icon">' + icon('shield', 21) + '</span><h3>Respaldo de compras y listas</h3><p>Descarga tus datos en JSON. Las fotos, PDF y Excel adjuntos se descargan por separado desde cada compra.</p><button class="btn btn-primary" data-action="download-backup">Descargar respaldo</button></article></div>';
}

async function refreshAccessUsers() {
  if (!store.isWorkspaceOwner()) { accessUsers = []; return; }
  accessUsersLoading = true;
  render();
  try {
    accessUsers = await store.listAccessUsers();
  } catch (error) {
    showToast(error.message || 'No se pudo cargar la lista de usuarios.', 'info');
  } finally {
    accessUsersLoading = false;
    render();
  }
}
async function refreshClientDevices() {
  if (!store.isWorkspaceOwner()) { clientDevices = []; return; }
  clientDevicesLoading = true;
  render();
  try {
    clientDevices = await store.listClientDevices();
  } catch (error) {
    showToast(error.message || 'No se pudo consultar la compatibilidad de los dispositivos.', 'info');
  } finally {
    clientDevicesLoading = false;
    render();
  }
}
function renderSettings() {
  const user = store.getUser();
  const isOwner = store.isWorkspaceOwner();
  const accessLabel = isOwner ? 'Propietario' : (user ? 'Miembro' : 'Acceso limitado');
  const group = (label, subtitle, glyph, body, kind = '') => '<details class="mc-setting ' + kind + '" data-setting="' + glyph + '"' + (openSettings.has(glyph) ? ' open' : '') + '><summary><span class="mc-event-mark">' + icon(glyph, 20) + '</span><div><strong>' + label + '</strong><small>' + subtitle + '</small></div>' + icon('chevron', 16) + '</summary><div class="mc-setting-body">' + body + '</div></details>';
  return sectionHeading('PREFERENCIAS Y SEGURIDAD', 'Configuración', 'Administra tu cuenta, la moneda y la protección de tus datos.', null, '') +
    '<div class="mc-settings"><section class="surface-panel settings-card prisma-settings"><div><span class="eyebrow">APARIENCIA</span><h3>Prisma</h3><p>Los reflejos se pueden desactivar sin cambiar el diseño.</p></div><button type="button" class="btn btn-secondary" role="switch" aria-checked="' + prismaEffects + '" aria-label="Efectos visuales de Prisma" data-action="prisma-effects">' + (prismaEffects ? 'Efectos activos' : 'Efectos desactivados') + '</button></section><section class="surface-panel settings-card mc-account"><div class="panel-heading"><div><span class="eyebrow">CUENTA</span><h3>Acceso y sincronización</h3></div><span class="status-chip ' + (user ? 'chip-done' : 'chip-open') + '">' + (user ? 'Conectada' : 'Sin cuenta') + '</span></div>' +
    '<div class="account-summary"><span class="account-avatar">' + initials(user?.email) + '</span><div><strong>' + safe(user?.email || 'Modo local') + '</strong><small>' + (user ? 'Tus datos se sincronizan con esta cuenta.' : 'Inicia sesión para sincronizar entre dispositivos.') + '</small></div></div>' +
    '<button class="btn btn-secondary" data-action="open-auth">' + (user ? 'Administrar cuenta' : 'Iniciar sesión') + '</button></section>' +
    group('Usuarios y dispositivos','Accesos y equipos','shield','<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">ADMINISTRACIÓN</span><h3>Gestión de usuarios y accesos</h3></div><span class="status-chip ' + (isOwner ? 'chip-done' : 'chip-open') + '">' + accessLabel + '</span></div><p class="settings-description">Administra quién puede ingresar a Mi Compra y compartir la información autorizada. Cada persona utiliza su propia cuenta y contraseña.</p>' + (!isOwner ? '<p class="settings-description">Solo la cuenta propietaria puede enviar invitaciones a nuevos usuarios.</p>' : '') + '<div class="settings-actions"><button class="btn btn-primary" data-action="new-access-user" ' + (!isOwner ? 'disabled' : '') + '>Invitar usuario por correo</button><button class="btn btn-secondary" data-action="refresh-access-users" ' + (!isOwner ? 'disabled' : '') + '>Actualizar lista</button></div>' +
     (isOwner ? '<div class="access-user-list"><h4>Usuarios con acceso</h4>' + (accessUsersLoading ? '<p class="settings-description">Cargando usuarios…</p>' : accessUsers.length ? accessUsers.map(member => '<div class="access-user-row"><div class="account-avatar">' + initials(member.email) + '</div><div class="access-user-info"><strong>' + safe(member.email || 'Correo no disponible') + '</strong><small>Acceso activo · ' + safe(member.role || 'Miembro') + '</small></div><button class="btn btn-danger btn-small" data-action="revoke-access-user" data-id="' + safe(member.uid) + '">Revocar</button></div>').join('') : '<p class="settings-description">Todavía no hay otros usuarios autorizados en este espacio.</p>') + '</div>' : '<p class="settings-description">La lista de usuarios solo está disponible para el propietario.</p>') +
     (isOwner ? '<div class="access-user-list"><h4>Compatibilidad de dispositivos</h4><p class="settings-description">Solo aparecen equipos que ya abrieron esta versión preparada para la migración. Los dispositivos antiguos no aparecerán hasta que se actualicen y vuelvan a iniciar sesión.</p><div class="settings-actions"><button class="btn btn-secondary" data-action="refresh-client-devices">Actualizar dispositivos</button></div>' +
       (clientDevicesLoading ? '<p class="settings-description">Consultando dispositivos…</p>' : clientDevices.length ? clientDevices.map(device => '<div class="access-user-row"><div class="account-avatar">↗</div><div class="access-user-info"><strong>' + safe(device.userAgent.slice(0, 85)) + '</strong><small>' + safe(device.appVersion) + ' · ' + safe(device.uid.slice(0, 10)) + ' · Última conexión: ' + safe(device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString('es-PA') : 'sin fecha') + '</small></div></div>').join('') : '<p class="settings-description">Todavía no hay dispositivos registrados con esta versión.</p>') + '</div>' : '') + '</section>') +
    group('Preferencias de compra','Moneda y categorías de gastos','settings','<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">FINANZAS</span><h3>Categorías de gastos</h3></div></div><p class="settings-description">Crea categorías personalizadas para organizar tus gastos. Las categorías estarán disponibles al registrar un gasto en Finanzas y se sincronizarán entre dispositivos.</p><div class="settings-actions"><button class="btn btn-primary" data-action="new-finance-category">' + icon('plus', 15) + 'Nueva categoría</button></div><p class="settings-description">' + financeCategoryNames().map(name => safe(name)).join(' · ') + '</p></section>' +
    '<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">PREFERENCIAS</span><h3>Moneda de visualización</h3></div></div><form data-form="currency" class="settings-form"><label class="field"><span>Moneda</span><select name="currency"><option value="USD" ' + (workspace.profile.currency === 'USD' ? 'selected' : '') + '>Dólar estadounidense (USD)</option><option value="PAB" ' + (workspace.profile.currency === 'PAB' ? 'selected' : '') + '>Balboa panameño (PAB)</option></select></label><button class="btn btn-primary" type="submit">Guardar preferencia</button></form></section>') +
    group('Respaldo y recuperación','Descarga o restaura una copia','download', '<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">TUS DATOS</span><h3>Tus datos</h3></div></div><p class="settings-description">El respaldo guarda los datos de la app. Descarga las facturas adjuntas por separado desde Historial. La recuperación conserva tus registros y no sustituye una compra activa.</p><div class="settings-actions"><button class="btn btn-secondary" data-action="download-backup">Descargar copia</button>' + (isOwner ? '<label class="btn btn-secondary file-button">Restaurar copia<input id="restore-file" type="file" accept="application/json,.json" hidden></label>' : '') + '</div></section>') +
    (isOwner ? group('Opciones avanzadas','Migración y restablecimiento','filter', '<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">MIGRACIÓN SEGURA</span><h3>Copiar datos a la nueva estructura</h3></div><span class="status-chip chip-open">Sin borrar originales</span></div><p class="settings-description">Copia productos, establecimientos, listas y artículos, compras, inventario, movimientos, gastos, presupuestos, actividad, perfil y registros de eliminación. Después comprueba cada registro. Esta etapa no cambia la lectura ni la escritura de la aplicación.</p><div class="settings-actions"><button class="btn btn-primary" data-action="run-workspace-migration">Iniciar copia y verificación</button></div><p class="settings-description">Puedes volver a ejecutarla: utiliza identificadores estables y actualiza la copia sin crear duplicados. El documento original se conserva.</p></section>' +
    '<section class="surface-panel settings-card"><div class="panel-heading"><div><span class="eyebrow">RESTABLECIMIENTO</span><h3>Restablecer aplicación</h3></div><span class="status-chip chip-open">Acción irreversible</span></div><p class="settings-description">Borra todos los datos de Mi Compra: listas, catálogo, establecimientos, compras, inventario, movimientos, gastos, presupuestos e historial. El borrado también se sincroniza con la nube y los demás dispositivos.</p><div class="settings-actions"><button class="btn btn-danger" data-action="open-reset">Restablecer y borrar todos los datos</button></div><p class="settings-description">Tu cuenta y contraseña seguirán activas. Se eliminará únicamente la información guardada dentro de la aplicación.</p></section>', 'mc-advanced') : '') +
    onlinePhotoPanel() + '<p class="mc-version">Mi Compra · Prisma</p></div>';
}
function viewContent() {
  switch (currentView) {
    case 'inicio': return renderDashboard();
    case 'planificar': return renderPlanning();
    case 'comprar': return renderShopping();
    case 'inventario': return renderInventory();
    case 'finanzas': return renderFinance();
    case 'historial': return renderHistory();
    case 'actividad': return renderActivity();
    case 'mas': return renderMore();
    case 'catalogo': return renderCatalog();
    case 'imagenes': return renderImageLibrary();
    case 'fotos-envasados': return renderReferenceCatalog();
    case 'establecimientos': return renderStores();
    case 'reportes': return renderReports();
    case 'configuracion': return renderSettings();
    default: currentView = 'inicio'; return renderDashboard();
  }
}
function modalHtml() {
  if (!modalName) return '';
  const close = '<button class="icon-button modal-close" type="button" data-action="close-modal" aria-label="Cerrar">' + icon('close', 19) + '</button>';
  if (modalName === 'prisma-purchase') {
    const name = workspace.stores.find(row => row.id === selectedPurchaseStoreId)?.name || 'Sin establecimiento';
    const ok = purchaseDraft.length && !purchaseSaving;
    return '<div class="modal-backdrop prisma-confirm-backdrop" data-action="close-modal"><section class="modal-card prisma-confirm" role="dialog" aria-modal="true" aria-label="Confirmar compra" data-modal-card><div class="modal-heading"><div><span class="eyebrow">REVISIÓN FINAL</span><h2>Confirmar compra</h2></div>' + close +
      '</div><p class="modal-description">Verifica el establecimiento y el total antes de guardar.</p><dl class="prisma-review"><div><dt>Establecimiento</dt><dd>' + safe(name) +
      '</dd></div><div><dt>Productos</dt><dd>' + purchaseDraft.length + '</dd></div><div><dt>Total con ITBMS</dt><dd>' + money(computePurchaseTotal(purchaseDraft)) +
      '</dd></div></dl><div class="prisma-review-actions"><button class="btn btn-secondary" data-action="close-modal">Volver a la bolsa</button><button class="btn btn-primary" data-action="confirm-purchase" ' + (ok ? '' : 'disabled') + '>Confirmar y guardar</button></div></section></div>';
  }
  if (modalName === 'product-picture') {
    const {name,category} = modalData;
    const automatic = productVisualFor(name,category);
    const selected = photoPicks.get(photoUser(),name);
    const online = onlineProductPhotos.get(photoUser(),name);
    const choices = visualChoices(name,category);
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card mc-photo-picker" role="dialog" aria-modal="true" aria-label="Imagen del producto" data-modal-card><div class="modal-heading"><div><span class="eyebrow">IMAGEN DEL PRODUCTO</span><h2>' + safe(name) + '</h2></div>' + close + '</div>' +
      '<p class="modal-description">La app elige por ti. Si prefieres otra imagen, elige una referencia. Se recordará en este navegador, sin cambiar el producto ni el precio.</p><div class="mc-photo-current"><img src="' + safe(automatic.src) + '" alt="" width="44" height="44"><div><strong>Automática</strong><small>' + (automatic.kind==='generic' ? 'Sin coincidencia clara' : 'Sugerida por nombre y presentación') + '</small></div><button type="button" class="btn btn-secondary btn-small" data-action="save-product-picture" data-key="">Usar automática</button></div>' +
      (onlineProductPhotos.isEnabled(photoUser()) ? '<div class="mc-online-result">' + (online ? '<img src="' + safe(online.src) + '" alt="" width="45" height="45" referrerpolicy="no-referrer" data-photo-fallback="' + safe(automatic.src) + '"><div><strong>' + safe(online.title) + '</strong><small>Foto: ' + safe(online.creator) + ' · <a href="' + safe(online.source) + '" target="_blank" rel="noopener noreferrer">Open Food Facts</a> · <a href="' + photoLicense + '" target="_blank" rel="noopener noreferrer">CC BY-SA</a></small></div><button type="button" class="btn btn-secondary btn-small" data-action="forget-online-picture">Quitar foto</button>' : '<button type="button" class="btn btn-secondary btn-small" data-action="search-online-picture">Buscar en Internet</button>') + '</div><p class="mc-photo-status" role="status">' + safe(photoNotice) + '</p>' : '') +
      '<label class="search-field mc-search">' + icon('search', 18) + '<input id="image-reference-search" type="search" placeholder="Buscar otra imagen" aria-label="Buscar otra imagen"></label><p class="mc-photo-none" hidden>No se encontró otra imagen. Puedes seguir usando la automática.</p><div class="mc-photo-grid">' + choices.map(row =>
      '<button type="button" class="mc-photo-option" data-action="save-product-picture" data-key="' + safe(row.key) + '" data-image-search="' + safe(normalizeText(row.label + ' ' + row.terms)) + '" aria-pressed="' + (row.key===selected) + '"><img src="' + safe(row.src) + '" alt="" width="48" height="48" loading="lazy"><span>' + safe(row.label) + '</span></button>').join('') + '</div></section></div>';
  }
  if (modalName === 'auth') {
    const user = store.getUser();
    if (user) return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-label="Cuenta" data-modal-card><div class="modal-heading"><div><span class="eyebrow">TU ESPACIO PERSONAL</span><h2>Cuenta conectada</h2></div>' + close + '</div><div class="account-summary account-summary-modal"><span class="account-avatar">' + initials(user.email) + '</span><div><strong>' + safe(user.email) + '</strong><small>Sincronización entre tus dispositivos activada.</small></div></div><button class="btn btn-danger btn-wide" data-action="sign-out">Cerrar sesión</button></section></div>';
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card auth-modal" role="dialog" aria-modal="true" aria-label="Acceso a Mi Compra" data-modal-card><div class="modal-heading"><div><span class="eyebrow">ACCESO AUTORIZADO</span><h2>Bienvenido de nuevo</h2><p>Inicia sesión con el correo que el propietario autorizó para este espacio.</p></div>' + close + '</div><form data-form="auth"><label class="field"><span>Correo electrónico</span><input name="email" type="email" required autocomplete="email" placeholder="tu@correo.com"></label><label class="field"><span>Contraseña</span><input name="password" type="password" required autocomplete="current-password" placeholder="Tu contraseña"></label><button class="btn btn-primary btn-wide" type="submit">Iniciar sesión ' + icon('arrow', 15) + '</button></form><div class="auth-links"><button data-action="forgot-password">¿Olvidaste tu contraseña?</button></div><p class="auth-note">El acceso solo se habilita mediante invitación del propietario.</p></section></div>';
  }
  if (modalName === 'access-user') {
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-label="Invitar usuario" data-modal-card><div class="modal-heading"><div><span class="eyebrow">GESTIÓN DE ACCESOS</span><h2>Enviar invitación</h2><p>La persona recibirá un correo para crear su propia contraseña y acceder al espacio compartido.</p></div>' + close + '</div><form data-form="access-user"><label class="field"><span>Correo electrónico</span><input name="email" type="email" required autocomplete="email" placeholder="correo@ejemplo.com"></label><p class="settings-description">No necesitas crear ni compartir una contraseña. El enlace llegará directamente a su correo.</p><button class="btn btn-primary btn-wide" type="submit">Enviar invitación por correo</button></form></section></div>';
  }
  if (modalName === 'reset-workspace') {
    if (!store.isWorkspaceOwner()) { modalName = null; return ''; }
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-label="Confirmar restablecimiento" data-modal-card><div class="modal-heading"><div><span class="eyebrow">BORRADO DEFINITIVO</span><h2>¿Restablecer Mi Compra?</h2><p>Se eliminarán los datos de esta cuenta en la nube y en este dispositivo. Esta acción no se puede deshacer.</p></div>' + close + '</div><div class="modal-description"><strong>Se borrarán:</strong> listas, productos, establecimientos, compras, inventario, movimientos, gastos, presupuestos y actividad.</div><p class="modal-description">Para confirmar, escribe <strong>RESTABLECER</strong> en el campo siguiente. Tu cuenta no será eliminada.</p><form data-form="reset-workspace"><label class="field"><span>Confirmación</span><input name="confirmation" required autocomplete="off" placeholder="Escribe RESTABLECER"></label><button class="btn btn-danger btn-wide" type="submit">Sí, borrar todos los datos</button></form></section></div>';
  }
  if (modalName === 'password-reset') {
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" data-modal-card><div class="modal-heading"><div><span class="eyebrow">RECUPERACIÓN DE ACCESO</span><h2>Restablecer contraseña</h2><p>Te enviaremos un enlace a tu correo.</p></div>' + close + '</div><form data-form="password-reset"><label class="field"><span>Correo electrónico</span><input name="email" type="email" required placeholder="tu@correo.com"></label><button class="btn btn-primary btn-wide" type="submit">Enviar enlace</button></form></section></div>';
  }
  if (modalName === 'catalog-list') {
    const product = workspace.products.find(row => row.id === modalData.id && row.active !== false);
    if (!product) return '';
    const lists = workspace.lists.filter(list => list.status !== 'completed');
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" data-modal-card><div class="modal-heading"><div><span class="eyebrow">DE LA ESTANTERÍA A TU LISTA</span><h2>Añadir a mi lista</h2><p>' + safe(product.name) + '</p></div>' + close + '</div>' +
      (lists.length ? '<form data-form="catalog-list"><label class="field"><span>Lista</span><select name="listId" required>' + lists.map(list => '<option value="' + safe(list.id) + '">' + safe(list.name) + '</option>').join('') + '</select></label><label class="field"><span>Cantidad · ' + safe(product.unit || 'unidad') + '</span><input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><button class="btn btn-primary btn-wide" type="submit">Añadir a la lista</button></form>' : '<p>No tienes una lista abierta. Crea una para añadir productos.</p><button class="btn btn-primary" data-action="new-list">Crear lista</button>') + '</section></div>';
  }
  if (modalName === 'saved-purchase') {
    const purchase = workspace.purchases.find(row => row.id === modalData.id);
    if (!purchase) {
      return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" data-modal-card><div class="modal-heading"><h2>Compra no disponible</h2>' + close + '</div><p>La compra se eliminó desde otro dispositivo.</p></section></div>';
    }
    const editing = modalData.mode === 'edit';
    let inner = '';
    if (!editing) {
      const lines = (purchase.items || []).map(item =>
        '<div class="saved-purchase-view-row"><div class="saved-product-media">' + productThumb(item.name, item.category) + '<div><strong>' + safe(item.name) + '</strong><small>' +
        safe(item.quantity) + ' ' + safe(item.unit || 'unidad') + ' × ' + money(item.unitPrice) + ' · ITBMS ' + (item.taxRate === undefined ? 'no desglosado' : (item.taxRate + '%')) + (item.taxIncluded ? ' incluido' : '') +
        (Number(item.discount) ? ' · descuento ' + money(item.discount) : '') + '</small></div></div><strong>' +
        money(purchaseLineBreakdown(item).total) + '</strong></div>'
      ).join('');
      const receipts = purchaseReceiptState.purchaseId === purchase.id ? purchaseReceiptState : { loading: true, items: [], error: '' };
      const receiptGroups = groupDistinctReceipts(receipts.items);
      const visibleReceipts = receipts.showDuplicates ? receipts.items : receiptGroups.unique;
      const receiptItems = visibleReceipts.map(entry =>
        '<div class="purchase-receipt-row"><span class="receipt-file-icon">' +
        (entry.mimeType === 'application/pdf' ? icon('download', 17) : entry.mimeType.startsWith('image/') ? icon('camera', 17) : icon('grid', 17)) +
        '</span><div class="purchase-receipt-label"><strong>' + safe(entry.name) + '</strong><small>' +
        (receiptGroups.duplicates.some(copy => copy.id === entry.id) ? 'Copia repetida · ' : '') +
        receiptCategory(entry.mimeType) + ' · ' + Math.max(1, Math.round(entry.size / 1024)) + ' KB · ' +
        safe(entry.uploadedByEmail || 'Usuario autorizado') + '</small></div>' +
        '<button class="btn btn-secondary btn-small" type="button" data-action="open-purchase-receipt" data-id="' + safe(entry.id) + '"' +
        (purchaseReceiptOpeningId === entry.id ? ' disabled' : '') + '>' + (purchaseReceiptOpeningId === entry.id ? 'Abriendo…' : 'Abrir') + '</button>' +
        (store.isWorkspaceOwner() ? '<button class="icon-button danger-ghost" type="button" data-action="delete-purchase-receipt" data-id="' +
          safe(entry.id) + '" aria-label="Retirar comprobante ' + safe(entry.name) + '">' + icon('close', 15) + '</button>' : '') +
        '</div>'
      ).join('');
      const canUploadReceipt = !purchaseReceiptBusy && !receipts.loading && receiptGroups.unique.length < MAX_RECEIPTS_PER_PURCHASE;
      const receiptPanel = '<section class="purchase-receipts"><div class="panel-heading"><div><span class="eyebrow">DOCUMENTACIÓN DE LA COMPRA</span><h3>Facturas y comprobantes</h3></div><span class="status-chip chip-open">' +
        receiptGroups.unique.length + ' / ' + MAX_RECEIPTS_PER_PURCHASE + '</span></div>' +
        (receipts.loading ? '<p class="saved-purchase-note">Consultando comprobantes seguros…</p>' :
         receipts.error ? '<p class="saved-purchase-note">' + safe(receipts.error) + '</p>' :
         (receiptGroups.unique.length ? '' : '<p class="saved-purchase-note">Todavía no hay facturas adjuntas a esta compra.</p>')) +
        '<div class="purchase-receipt-list">' + (receipts.loading || receipts.error ? '' : receiptItems) + '</div>' +
        (receiptGroups.duplicates.length ? '<div class="saved-purchase-note">Hay ' + receiptGroups.duplicates.length + ' copia(s) repetida(s) guardadas anteriormente. Se muestran agrupadas, sin borrar archivos. <button class="text-action" data-action="toggle-duplicate-receipts" type="button">' +
          (receipts.showDuplicates ? 'Ocultar copias repetidas' : 'Ver copias repetidas') + '</button></div>' : '') +
        '<div class="purchase-receipt-buttons">' +
        '<label class="btn btn-secondary file-button ' + (!canUploadReceipt ? 'receipt-upload-disabled' : '') + '">' + icon('camera', 15) +
        'Tomar foto<input type="file" id="purchase-receipt-camera" accept="image/*" capture="environment" hidden ' +
        (!canUploadReceipt ? 'disabled' : '') + '></label>' +
        '<label class="btn btn-secondary file-button ' + (!canUploadReceipt ? 'receipt-upload-disabled' : '') + '">' + icon('plus', 15) +
        'Adjuntar archivos<input type="file" id="purchase-receipt-file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf,.xls,.xlsx,.csv" hidden ' +
        (!canUploadReceipt ? 'disabled' : '') + '></label>' +
        '<button class="btn btn-secondary btn-small" type="button" data-action="refresh-purchase-receipts" ' +
        (purchaseReceiptBusy ? 'disabled' : '') + '>Actualizar</button></div>' +
        '<p class="saved-purchase-note">Hasta 5 archivos diferentes por compra, máximo 3 MB cada uno. Puedes seleccionar varios PDF a la vez; los archivos idénticos no se duplican. Compartidos de forma privada, sin cambiar el total.</p></section>';
      inner = '<div class="saved-purchase-summary"><div><span>Establecimiento</span><strong>' + safe(purchase.storeName || 'Sin establecimiento') + '</strong></div><div><span>Fecha</span><strong>' + safe(purchase.date || 'Sin fecha') + '</strong></div><div><span>Estado</span><strong>' + (purchase.paid ? 'Pagada' : 'Pendiente de pago') + '</strong></div></div>' +
        '<div class="saved-purchase-list">' + lines + '</div>' + (purchase.items.some(row => row.taxRate !== undefined) ? purchaseTaxSummary(purchase.items) : '<p class="saved-purchase-note">Compra anterior: sin desglose fiscal registrado. Se conserva su total original.</p>') +
        '<div class="saved-purchase-grand"><span>Total registrado</span><strong>' + money(purchase.total) + '</strong></div>' +
        '<div class="saved-purchase-note">Puedes corregir esta compra sin crear una nueva ni alterar la compra que tengas en curso. Los cambios quedarán registrados en Actividad.</div>' + receiptPanel +
        '<div class="saved-purchase-actions"><button class="btn btn-primary" type="button" data-action="edit-saved-purchase">' + icon('grid', 16) + 'Modificar compra</button>' +
        (store.isWorkspaceOwner() ? '<button class="btn btn-danger" type="button" data-action="delete-saved-purchase">Eliminar compra</button>' : '') + '</div>';
    } else {
      const edited = modalData.editForm;
      if (!edited) return '';
      const savedStore = edited.storeId && !workspace.stores.some(row => row.id === edited.storeId && row.active !== false)
        ? '<option value="' + safe(edited.storeId) + '" selected>' + safe(purchase.storeName || 'Establecimiento anterior') + ' (archivado)</option>' : '';
      const lines = edited.items.map((item, index) =>
        '<div class="saved-purchase-edit-row">' +
        '<input type="hidden" name="savedItemId" value="' + safe(item.id) + '">' +
        '<label class="field saved-field-name"><span>Producto ' + (index + 1) + '</span><input name="savedItemName" required maxlength="100" value="' + safe(item.name) + '" placeholder="Nombre del producto"></label>' +
        '<label class="field"><span>Cantidad</span><input name="savedItemQty" type="number" min="0.01" step="0.01" required value="' + safe(item.quantity) + '"></label>' +
        '<label class="field"><span>Unidad</span><input name="savedItemUnit" maxlength="24" required value="' + safe(item.unit || 'unidad') + '"></label>' +
        '<label class="field"><span>Precio unitario</span><input name="savedItemPrice" type="number" min="0" step="0.01" required value="' + safe(item.unitPrice) + '"></label>' +
        '<label class="field"><span>Descuento</span><input name="savedItemDiscount" type="number" min="0" step="0.01" required value="' + safe(item.discount || 0) + '"></label><label class="field"><span>ITBMS</span><select name="savedItemTax">' + itbmsOptions(item.taxRate ?? 0) + '</select></label><label class="check-option saved-tax-included"><input type="checkbox" name="savedItemTaxIncluded" ' + (item.taxIncluded ? 'checked' : '') + '><span>Precio incluye ITBMS</span></label>' +
        '<div class="saved-item-actions"><strong data-saved-line-total="' + index + '">' + money(purchaseLineBreakdown(item).total) + '</strong><button class="icon-button danger-ghost" type="button" data-action="remove-saved-purchase-item" data-index="' + index + '" aria-label="Quitar producto ' + (index + 1) + '">' + icon('close', 17) + '</button></div></div>'
      ).join('');
      inner = '<form data-form="edit-saved-purchase" class="saved-purchase-form"><div class="saved-purchase-fields"><label class="field"><span>Establecimiento</span><select name="purchaseStoreId">' + storeOptions(edited.storeId) + savedStore + '</select></label>' +
        '<label class="field"><span>Fecha de compra</span><input type="date" name="purchaseDate" value="' + safe(edited.date) + '" required></label></div>' +
        '<label class="check-option saved-paid"><input type="checkbox" name="purchasePaid" ' + (edited.paid ? 'checked' : '') + '><span>Compra pagada</span></label>' +
        '<div class="saved-purchase-list saved-purchase-editor">' + lines + '</div>' +
        '<button type="button" class="btn btn-secondary" data-action="add-saved-purchase-item">' + icon('plus', 16) + 'Agregar producto</button>' +
        '<div class="saved-purchase-tax-summary" id="saved-purchase-tax-summary">' + purchaseTaxSummary(edited.items) + '</div><div class="saved-purchase-grand"><span>Total corregido</span><strong id="saved-purchase-total">' + money(computePurchaseTotal(edited.items)) + '</strong></div>' +
        '<p class="saved-purchase-note">' + (purchase.inventoryLinked || workspace.movements.some(row => row.reason === 'Compra ' + purchase.id) ?
          'Se ajustarán las existencias vinculadas a esta compra. Los movimientos anteriores quedarán registrados; si faltan existencias para descontar, se solicitará revisar el inventario.' :
          'Esta compra no sumó productos al inventario; su corrección modificará el historial y las finanzas, sin agregar existencias.') + '</p>' +
        '<div class="saved-purchase-actions saved-purchase-edit-actions"><button type="submit" class="btn btn-primary" ' + (savedPurchaseBusy || !edited.items.length ? 'disabled' : '') + '>' + (savedPurchaseBusy ? 'Guardando…' : 'Guardar y actualizar compra') + '</button><button type="button" class="btn btn-secondary" data-action="cancel-edit-saved-purchase">Cancelar edición</button></div></form>';
    }
    return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card saved-purchase-modal" role="dialog" aria-modal="true" aria-label="' + (editing ? 'Modificar compra guardada' : 'Detalle de compra guardada') + '" data-modal-card><div class="modal-heading"><div><span class="eyebrow">COMPRA GUARDADA</span><h2>' + (editing ? 'Modificar compra' : 'Detalle de compra') + '</h2></div>' + close + '</div>' + inner + '</section></div>';
  }
  let title = '';
  let body = '';
  if (modalName === 'new-list') {
    title = 'Nueva lista de compras';
    body = '<form data-form="create-list"><label class="field"><span>Nombre de la lista</span><input name="name" required maxlength="80" placeholder="Ej. Compra quincenal"></label><div class="form-grid"><label class="field"><span>Fecha prevista</span><input name="plannedDate" type="date" value="' + today() + '"></label><label class="field"><span>Presupuesto estimado</span><input name="budget" type="number" min="0" step="0.01" placeholder="0.00"></label></div><label class="field"><span>Establecimiento (opcional)</span><select name="storeId">' + storeOptions() + '</select></label><label class="field"><span>Notas</span><textarea name="notes" rows="2" placeholder="Detalles de esta compra"></textarea></label><button class="btn btn-primary btn-wide" type="submit">Crear lista ' + icon('arrow', 15) + '</button></form>';
  } else if (modalName === 'new-product') {
    title = 'Añadir producto al catálogo';
    body = '<form data-form="create-product"><label class="field"><span>Nombre del producto</span><input name="name" required maxlength="100" placeholder="Ej. Arroz integral"></label>' + photoPreviewField() + '<div class="form-grid"><label class="field"><span>Categoría</span><input name="category" maxlength="50" placeholder="Alimentos"></label><label class="field"><span>Unidad habitual</span><input name="unit" maxlength="24" value="unidad"></label><label class="field"><span>ITBMS</span><select name="taxRate">' + itbmsOptions('auto', true) + '</select></label></div><p class="modal-description">La tasa automática es una sugerencia según el tipo de producto. Puedes cambiarla.</p><button class="btn btn-primary btn-wide" type="submit">Guardar producto</button></form>';
  } else if (modalName === 'edit-product-tax') {
    const product = workspace.products.find(row => row.id === modalData.id);
    if (!product) return '';
    title = 'ITBMS del producto';
    body = '<form data-form="update-product-tax"><input type="hidden" name="id" value="' + safe(product.id) + '"><p class="modal-description">' + safe(product.name) + '</p><label class="field"><span>Tasa para futuras compras</span><select name="taxRate" required>' + itbmsOptions(validTaxRate(product.taxRate) ? product.taxRate : taxForDraftName(product.name)) + '</select></label><p class="modal-description">Esta configuración no modifica compras anteriores. Confirma la clasificación con el recibo.</p><button class="btn btn-primary btn-wide" type="submit">Guardar ITBMS</button></form>';
  } else if (modalName === 'new-store') {
    title = 'Nuevo establecimiento';
    body = '<form data-form="create-store"><label class="field"><span>Nombre</span><input name="name" required maxlength="80" placeholder="Nombre del comercio"></label><label class="field"><span>Ubicación o sucursal (opcional)</span><input name="location" maxlength="100" placeholder="Zona o sucursal"></label><button class="btn btn-primary btn-wide" type="submit">Guardar establecimiento</button></form>';
  } else if (modalName === 'new-inventory') {
    title = 'Añadir al inventario';
    body = '<form data-form="create-inventory"><label class="field"><span>Producto</span><input name="name" required maxlength="100" placeholder="Ej. Detergente"></label>' + photoPreviewField() + '<div class="form-grid"><label class="field"><span>Categoría</span><input name="category" maxlength="50" placeholder="Limpieza"></label><label class="field"><span>Unidad</span><input name="unit" maxlength="24" value="unidad"></label><label class="field"><span>Existencia inicial</span><input name="quantity" type="number" min="0" step="0.01" value="0" required></label><label class="field"><span>Mínimo de existencias</span><input name="minimum" type="number" min="0" step="0.01" value="1"></label></div><div class="form-grid"><label class="field"><span>Ubicación</span><input name="location" maxlength="60" placeholder="Despensa, baño..."></label><label class="field"><span>Fecha de vencimiento</span><input name="expiryDate" type="date"></label></div><button class="btn btn-primary btn-wide" type="submit">Guardar en inventario</button></form>';
  } else if (modalName === 'edit-budget') {
    title = 'Presupuesto mensual';
    body = '<form data-form="update-budget"><p class="modal-description">Define cuánto deseas destinar a tus compras y gastos durante ' + safe(monthLabel()) + '.</p><label class="field"><span>Presupuesto del mes</span><input name="amount" type="number" min="0" step="0.01" value="' + currentBudget(workspace) + '" required></label><button class="btn btn-primary btn-wide" type="submit">Guardar presupuesto</button></form>';
  } else if (modalName === 'new-finance-category') {
    title = 'Nueva categoría de finanzas';
    body = '<form data-form="create-finance-category"><label class="field"><span>Nombre de la categoría</span><input name="name" required maxlength="50" placeholder="Ej. Mascotas" autocomplete="off"></label><button class="btn btn-primary btn-wide" type="submit">Guardar categoría</button></form>';
  } else if (modalName === 'new-expense') {
    title = 'Registrar gasto adicional';
    body = '<form data-form="create-expense"><label class="field"><span>Descripción</span><input name="title" required maxlength="90" placeholder="Ej. Gas doméstico"></label><div class="form-grid"><label class="field"><span>Importe</span><input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00"></label><label class="field"><span>Fecha</span><input name="date" type="date" value="' + today() + '"></label></div><label class="field"><span>Categoría</span><select name="category">' + financeCategoryOptions() + '</select></label><label class="check-option"><input name="paid" type="checkbox" checked><span>Gasto pagado</span></label><label class="field"><span>Notas (opcional)</span><textarea name="notes" rows="2"></textarea></label><button class="btn btn-primary btn-wide" type="submit">Guardar gasto</button></form>';
  } else if (modalName === 'adjust-inventory') {
    const row = workspace.inventory.find(item => item.id === modalData.id);
    title = 'Ajustar existencias';
    body = row ? '<p class="modal-description">Producto: <strong>' + safe(row.name) + '</strong> · Existencia actual: <strong>' + safe(row.quantity) + ' ' + safe(row.unit) + '</strong></p><form data-form="inventory-adjust"><input type="hidden" name="id" value="' + row.id + '"><div class="form-grid"><label class="field"><span>Movimiento</span><select name="direction"><option value="in">Entrada</option><option value="out">Consumo o salida</option><option value="set">Ajuste exacto</option></select></label><label class="field"><span>Cantidad</span><input name="quantity" type="number" min="0.01" step="0.01" required value="1"></label></div><label class="field"><span>Motivo</span><input name="reason" maxlength="90" placeholder="Compra, consumo, corrección..."></label><button class="btn btn-primary btn-wide" type="submit">Aplicar movimiento</button></form>' : '<p>Producto no encontrado.</p>';
  }
  return '<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-label="' + safe(title) + '" data-modal-card><div class="modal-heading"><div><span class="eyebrow">MI COMPRA 2.0</span><h2>' + safe(title) + '</h2></div>' + close + '</div>' + body + '</section></div>';
}

function authScreen() {
  return '<main class="auth-gate"><section class="auth-card"><div class="auth-brand"><span class="brand-mark">' + icon('leaf', 25) + '</span><span class="brand-name">mi<span>compra</span></span></div><p class="eyebrow">ACCESO SEGURO</p><h1>Bienvenido de nuevo</h1><p class="auth-gate-copy">Inicia sesión para acceder a tus listas, compras, inventario y finanzas. El acceso requiere invitación del propietario.</p><form data-form="auth"><label class="field"><span>Correo electrónico</span><input name="email" type="email" required autocomplete="email" placeholder="tu@correo.com"></label><label class="field"><span>Contraseña</span><input name="password" type="password" required autocomplete="current-password" placeholder="Tu contraseña"></label><button class="btn btn-primary btn-wide" type="submit">Iniciar sesión ' + icon('arrow', 15) + '</button></form><div class="auth-links"><button data-action="forgot-password">¿Olvidaste tu contraseña?</button></div><p class="auth-note">Acceso exclusivo para usuarios autorizados por el propietario. La sesión se mantendrá activa hasta que cierres sesión.</p><p class="auth-note">Prisma · 2.4.0</p><div data-apk-notice>' + apkNotice() + '</div></section><div id="modal-root">' + modalHtml() + '</div><div id="toast-region" aria-live="polite"></div></main>';
}

function render() {
  if (!root) return;
  document.body.classList.add('estanteria-app', 'prisma-app');
  document.body.classList.toggle('prisma-still', !prismaEffects);
  if (!authReady) {
    root.innerHTML = '<main class="auth-gate"><section class="auth-card auth-loading"><span class="brand-name">mi<span>compra</span></span><p>Comprobando tu sesión segura…</p></section></main>';
    return;
  }
  if (store.isConfigured && !store.getUser()) {
    root.innerHTML = authScreen();
    return;
  }
  const page = viewContent();
  root.innerHTML = '<div class="app-shell estanteria-app' + (currentView === 'comprar' && purchaseDraft.length ? ' has-purchase-summary' : '') + '"><main class="main-workspace"><header class="b-nav"><button class="b-mark" data-action="navigate" data-view="inicio">' + icon('prism',22) + '<span>Mi Compra<small>PRISMA</small></span></button><div class="topbar-actions">' +
    statusLabel() + '<button class="pill b-account" data-action="open-auth" aria-label="Mi cuenta">' + initials(store.getUser()?.email) + '</button><button class="pill b-menu" data-action="navigate" data-view="mas">Mi hogar ' + icon('menu', 15) + '</button></div></header><div class="page-container b-main" data-view="' + safe(currentView) + '">' +
    '<div data-apk-notice>' + apkNotice() + '</div>' + page + '<footer class="app-footer"><span>Mi Compra 2.4.0 · Prisma</span></footer></div></main>' + mobileNav() + '<div id="modal-root">' + modalHtml() + '</div><div id="toast-region" aria-live="polite"></div></div>';

}
function openModal(name, data = {}) { modalName = name; modalData = data; render(); }
function closeModal() { modalName = null; modalData = {}; render(); }
function findOrCreateProduct(name, unit, category = '', target = workspace) {
  const normalized = normalizeText(name);
  let product = target.products.find(row => normalizeText(row.name) === normalized);
  if (!product) {
    product = { id: createId('prd'), name: String(name).trim(), category, unit: unit || 'unidad', taxRate: taxRateForNewItem({ name, category }, []), active: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    target.products.unshift(product);
  }
  return product;
}
function saveExpense(data) {
  workspace.expenses.unshift({
    id: createId('exp'), title: data.title, category: data.category || 'Otros',
    amount: Number(data.amount), date: data.date || today(), paid: Boolean(data.paid),
    notes: data.notes || '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  });
  logActivity('Finanzas', 'Gasto registrado', 'Registraste ' + data.title + ' por ' + money(data.amount));
}
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  // Windows/Chrome/Edge: no revocar la URL mientras el navegador
  // todavía está preparando la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function exportCsv(name, rows) {
  if (!rows.length) { showToast('No hay datos para exportar.', 'info'); return; }
  const csv = rows.map(row => row.map(csvEscape).join(',')).join('\r\n');
  downloadFile(name, '\uFEFF' + csv, 'text/csv;charset=utf-8');
  showToast('Archivo CSV preparado.');
}
function exportPurchases() {
  const rows = [['Fecha', 'Establecimiento', 'Producto', 'Cantidad', 'Unidad', 'Precio unitario', 'Descuento', 'ITBMS %', 'Precio incluye ITBMS', 'Base imponible/exenta', 'ITBMS de línea', 'Total de línea', 'Total de compra', 'Pagada']];
  workspace.purchases.forEach(purchase => purchase.items.forEach(item => rows.push([
    purchase.date, purchase.storeName, item.name, item.quantity, item.unit, item.unitPrice, item.discount,
    item.taxRate === undefined ? 'No desglosado' : item.taxRate, item.taxIncluded ? 'Sí' : 'No',
    purchaseLineBreakdown(item).base, purchaseLineBreakdown(item).tax, purchaseLineBreakdown(item).total, purchase.total, purchase.paid ? 'Sí' : 'No'
  ])));
  exportCsv('mi-compra-compras.csv', rows);
}
function exportInventory() {
  exportCsv('mi-compra-inventario.csv', [
    ['Producto', 'Categoría', 'Existencia', 'Unidad', 'Mínimo', 'Ubicación', 'Vencimiento'],
    ...workspace.inventory.map(row => [row.name, row.category, row.quantity, row.unit, row.minimum, row.location, row.expiryDate])
  ]);
}
function exportFinance() {
  exportCsv('mi-compra-finanzas.csv', [
    ['Tipo', 'Fecha', 'Descripción', 'Categoría', 'Importe', 'Estado'],
    ...workspace.purchases.map(row => ['Compra', row.date, row.storeName, 'Compra', row.total, row.paid ? 'Pagada' : 'Pendiente']),
    ...workspace.expenses.map(row => ['Gasto adicional', row.date, row.title, row.category, row.amount, row.paid ? 'Pagado' : 'Pendiente']),
    ...workspace.budgets.map(row => ['Presupuesto', row.month, 'Presupuesto mensual', '', row.amount, 'Configurado'])
  ]);
}
async function backupWorkspace() {
  if (backupBusy) return;
  backupBusy = true;
  try {
    const backup = await store.exportBackup();
    downloadFile('mi-compra-2-respaldo-' + today() + '.json', JSON.stringify(backup, null, 2), 'application/json;charset=utf-8');
    showToast('Respaldo completo de Firebase descargado. Consérvalo en un lugar seguro.');
  } catch (error) {
    showToast('No se pudo preparar el respaldo: ' + (error.message || 'error de conexión'), 'info');
  } finally {
    backupBusy = false;
  }
}
function readSavedPurchaseEditForm(form) {
  const data = new FormData(form);
  const ids = data.getAll('savedItemId');
  const names = data.getAll('savedItemName');
  const quantities = data.getAll('savedItemQty');
  const units = data.getAll('savedItemUnit');
  const prices = data.getAll('savedItemPrice');
  const discounts = data.getAll('savedItemDiscount');
  const taxes = data.getAll('savedItemTax');
  const taxesIncluded = [...form.querySelectorAll('[name="savedItemTaxIncluded"]')].map(input => input.checked);
  return {
    storeId: String(data.get('purchaseStoreId') || ''),
    date: String(data.get('purchaseDate') || ''),
    paid: data.has('purchasePaid'),
    items: ids.map((id, index) => ({
      id: String(id), name: String(names[index] || ''),
      quantity: String(quantities[index] || ''),
      unit: String(units[index] || 'unidad'),
      unitPrice: String(prices[index] || '0'), discount: String(discounts[index] || '0'), taxRate: Number(taxes[index] || 0), taxIncluded: taxesIncluded[index] === true
    }))
  };
}
function captureSavedPurchaseEditForm() {
  const form = document.querySelector('form[data-form="edit-saved-purchase"]');
  if (form && modalName === 'saved-purchase' && modalData.mode === 'edit') {
    modalData.editForm = readSavedPurchaseEditForm(form);
  }
}
function updateSavedPurchaseEditTotals(form) {
  const current = readSavedPurchaseEditForm(form);
  const total = form.querySelector('#saved-purchase-total');
  if (total) total.textContent = money(computePurchaseTotal(current.items));
  const taxSummary = form.querySelector('#saved-purchase-tax-summary');
  if (taxSummary) taxSummary.innerHTML = purchaseTaxSummary(current.items);
  current.items.forEach((item, index) => {
    const element = form.querySelector('[data-saved-line-total="' + index + '"]');
    if (element) element.textContent = money(purchaseLineBreakdown(item).total);
  });
}
function loadSavedPurchaseReceipts(purchaseId) {
  if (!purchaseId) return;
  const showDuplicates = purchaseReceiptState.purchaseId === purchaseId && Boolean(purchaseReceiptState.showDuplicates);
  purchaseReceiptState = { purchaseId, loading: true, items: [], error: '', showDuplicates };
  if (modalName === 'saved-purchase' && modalData.mode === 'view') render();
  store.listPurchaseReceipts(purchaseId).then(items => {
    if (purchaseReceiptState.purchaseId !== purchaseId) return;
    purchaseReceiptState = { purchaseId, loading: false, items, error: '', showDuplicates: purchaseReceiptState.showDuplicates };
    if (modalName === 'saved-purchase' && modalData.id === purchaseId && modalData.mode === 'view') render();
  }).catch(error => {
    if (purchaseReceiptState.purchaseId !== purchaseId) return;
    purchaseReceiptState = { purchaseId, loading: false, items: [], error: 'No se pudieron consultar las facturas: ' + (error.message || 'verifica la conexión'), showDuplicates: purchaseReceiptState.showDuplicates };
    if (modalName === 'saved-purchase' && modalData.id === purchaseId && modalData.mode === 'view') render();
  });
}
async function compressPurchaseReceiptPhoto(file) {
  if (!file.type.startsWith('image/') || file.size <= MAX_RECEIPT_BYTES) return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('El navegador no pudo procesar la fotografía.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .78));
    if (!blob) throw new Error('El navegador no pudo convertir la fotografía.');
    const newName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], newName, { type: 'image/jpeg' });
  } catch (error) {
    throw new Error('La foto es demasiado grande y no se pudo comprimir. Usa JPG de hasta 3 MB. ' + (error.message || ''));
  } finally {
    bitmap?.close?.();
  }
}
async function attachReceiptFromInput(input) {
  const files = Array.from(input.files || []);
  const purchaseId = modalData.id;
  input.value = '';
  if (!files.length || purchaseReceiptBusy || modalName !== 'saved-purchase' || modalData.mode !== 'view') return;
  purchaseReceiptBusy = true;
  render();
  let uploaded = 0;
  let alreadyPresent = 0;
  const problems = [];
  try {
    for (const file of files) {
      try {
        const processed = await compressPurchaseReceiptPhoto(file);
        await store.attachPurchaseReceipt(purchaseId, processed);
        uploaded += 1;
      } catch (error) {
        if (/ya está adjunta|misma factura|otra copia/i.test(error.message || '')) alreadyPresent += 1;
        else problems.push(file.name + ': ' + (error.message || 'error desconocido'));
      }
    }
    if (uploaded || alreadyPresent) {
      showToast(uploaded + ' archivo(s) adjuntado(s). ' + (alreadyPresent ? alreadyPresent + ' repetido(s) omitido(s). ' : '') +
        (problems.length ? problems.length + ' sin guardar.' : ''));
    } else if (problems.length) {
      showToast('No se guardó ningún archivo. ' + problems[0], 'info');
    }
    loadSavedPurchaseReceipts(purchaseId);
  } finally {
    purchaseReceiptBusy = false;
    if (modalName === 'saved-purchase' && modalData.id === purchaseId && modalData.mode === 'view') render();
  }
}
function downloadReceiptFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
function draftLineAt(element) {
  const itemId = element.closest('[data-draft-id]')?.dataset.draftId;
  return itemId ? purchaseDraft.find(item => item.id === itemId) : null;
}
function handleAction(action, target) {
  const id = target.dataset.id;
  if (action === 'open-saved-purchase') {
    const saved = workspace.purchases.find(row => row.id === id);
    if (!saved) { showToast('Esa compra ya no está disponible.', 'info'); return; }
    modalName = 'saved-purchase';
    modalData = { id: saved.id, mode: 'view' };
    purchaseReceiptState = { purchaseId: saved.id, loading: true, items: [], error: '', showDuplicates: false };
    render();
    loadSavedPurchaseReceipts(saved.id);
  }
  else if (action === 'toggle-duplicate-receipts') {
    purchaseReceiptState.showDuplicates = !purchaseReceiptState.showDuplicates;
    render();
  }
  else if (action === 'refresh-purchase-receipts') {
    if (modalName === 'saved-purchase' && modalData.id) loadSavedPurchaseReceipts(modalData.id);
  }
  else if (action === 'open-purchase-receipt') {
    const receipt = purchaseReceiptState.items.find(entry => entry.id === id);
    if (!receipt || purchaseReceiptOpeningId) return;
    const purchaseId = modalData.id;
    const previewable = receipt.mimeType.startsWith('image/') || receipt.mimeType === 'application/pdf';
    const windowRef = previewable ? window.open('about:blank', '_blank') : null;
    if (windowRef) windowRef.opener = null;
    purchaseReceiptOpeningId = id;
    render();
    store.loadPurchaseReceipt(id, purchaseId).then(result => {
      const blob = new Blob([result.bytes], { type: result.mimeType });
      if (windowRef && !windowRef.closed) {
        const url = URL.createObjectURL(blob);
        windowRef.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 120000);
      } else {
        downloadReceiptFile(blob, result.name);
      }
    }).catch(error => {
      if (windowRef && !windowRef.closed) windowRef.close();
      showToast('No se pudo abrir la factura: ' + (error.message || 'error de conexión'), 'info');
    }).finally(() => {
      purchaseReceiptOpeningId = '';
      if (modalName === 'saved-purchase' && modalData.id === purchaseId && modalData.mode === 'view') render();
    });
  }
  else if (action === 'delete-purchase-receipt') {
    if (purchaseReceiptBusy || !store.isWorkspaceOwner()) return;
    const entry = purchaseReceiptState.items.find(row => row.id === id);
    if (!entry || !window.confirm('¿Retirar el comprobante «' + entry.name + '» de esta compra? La compra y sus importes no cambiarán.')) return;
    const purchaseId = modalData.id;
    purchaseReceiptBusy = true;
    render();
    store.deletePurchaseReceipt(entry.id, purchaseId).then(() => {
      showToast('Comprobante retirado. La compra se conserva sin cambios.');
      loadSavedPurchaseReceipts(purchaseId);
    }).catch(error => showToast(error.message || 'No se pudo retirar el comprobante.', 'info'))
      .finally(() => { purchaseReceiptBusy = false; if (modalName === 'saved-purchase' && modalData.id === purchaseId && modalData.mode === 'view') render(); });
  }
  else if (action === 'edit-saved-purchase') {
    const saved = workspace.purchases.find(row => row.id === modalData.id);
    if (!saved || modalName !== 'saved-purchase') return;
    modalData.mode = 'edit';
    modalData.expectedUpdatedAt = saved.updatedAt || saved.createdAt || '';
    modalData.editForm = {
      date: saved.date || today(), storeId: saved.storeId || '', paid: Boolean(saved.paid),
      items: (saved.items || []).map(item => ({ ...item, id: item.id || createId('pit') }))
    };
    render();
  }
  else if (action === 'cancel-edit-saved-purchase') {
    modalData.mode = 'view';
    delete modalData.editForm;
    render();
  }
  else if (action === 'add-saved-purchase-item' || action === 'remove-saved-purchase-item') {
    if (modalName !== 'saved-purchase' || modalData.mode !== 'edit' || savedPurchaseBusy) return;
    captureSavedPurchaseEditForm();
    if (action === 'add-saved-purchase-item') {
      modalData.editForm.items.push({ id: createId('pit'), name: '', quantity: 1, unit: 'unidad', unitPrice: 0, discount: 0, taxRate: 0, taxIncluded: false });
    } else {
      modalData.editForm.items.splice(Number(target.dataset.index), 1);
    }
    render();
    if (action === 'add-saved-purchase-item') document.querySelector('.saved-purchase-edit-row:last-child [name="savedItemName"]')?.focus();
  }
  else if (action === 'delete-saved-purchase') {
    if (savedPurchaseBusy) return;
    if (!store.isWorkspaceOwner()) { showToast('Solo el propietario puede eliminar compras guardadas.', 'info'); return; }
    const saved = workspace.purchases.find(row => row.id === modalData.id);
    if (!saved) return;
    if (!window.confirm('¿Eliminar definitivamente la compra de ' + saved.storeName + ' del ' + saved.date + ' por ' + money(saved.total) + '?\n\nSe descontarán las existencias que procedan y quedará constancia en Actividad. Esta acción no elimina otras compras.')) return;
    savedPurchaseBusy = true;
    store.changeSavedPurchase({ kind: 'delete', id: saved.id, expectedUpdatedAt: saved.updatedAt || saved.createdAt || '' })
      .then(() => { savedPurchaseBusy = false; closeModal(); showToast('Compra eliminada en Firebase, con historial de auditoría.'); })
      .catch(error => { savedPurchaseBusy = false; showToast(error.message || 'No se pudo eliminar la compra.', 'info'); });
  }
  else if (action === 'navigate') {
    currentView = target.dataset.view || 'inicio'; selectedListId = null; searchValue = '';
    if (currentView === 'catalogo') aisleFilter = 'all';
    if (currentView === 'imagenes') {galleryCategory='';galleryLimit=24;}
    render(); window.scrollTo(0, 0);
    if (currentView === 'configuracion') void refreshAccessUsers();
  }
  else if (action === 'open-aisle' || action === 'filter-aisle') {
    const key = target.dataset.aisle;
    if (key !== 'all' && !aisles.some(row => row.id === key)) return;
    aisleFilter = key; currentView = 'catalogo';
    if (action === 'open-aisle') searchValue = '';
    render();
    if (action === 'open-aisle') window.scrollTo(0, 0);
  }
  else if (action === 'prisma-select') {
    const i = Number(target.dataset.index);
    if (Number.isInteger(i) && i >= 0 && i < 3) { prismaDeck = i; render(); document.querySelector('.prisma-indicator button[aria-pressed="true"]')?.focus({preventScroll:true}); }
  }
  else if (action === 'prisma-prices') {
    const prices = document.getElementById('prisma-precios');
    prices?.scrollIntoView({block:'start'});
    prices?.focus({preventScroll:true});
  }
  else if (action === 'prisma-restock') { inventoryFilter = 'low'; currentView = 'inventario'; render(); window.scrollTo(0,0); }
  else if (action === 'prisma-effects') {
    prismaEffects = !prismaEffects;
    try { localStorage.setItem('mi-compra-prisma-effects', prismaEffects ? 'on' : 'off'); } catch {}
    document.body.classList.toggle('prisma-still', !prismaEffects);
    target.setAttribute('aria-checked', String(prismaEffects));
    target.textContent = prismaEffects ? 'Efectos activos' : 'Efectos desactivados';
  }
  else if (action === 'catalog-list') openModal('catalog-list', { id });
  else if (action === 'apk-check') { void checkApk(true); }
  else if (action === 'apk-download' && apkUpdate.state === 'available') {
    const url = apkUpdate.apkUrl;
    void import('@capacitor/browser').then(({ Browser }) => Browser.open({ url })).catch(() => showToast('No se pudo abrir la descarga. Vuelve a intentarlo.', 'info'));
  }
  else if (action === 'open-auth') openModal('auth');
  else if (action === 'close-modal') closeModal();
  else if (action === 'open-reset') openModal('reset-workspace');
  else if (action === 'refresh-access-users') { void refreshAccessUsers(); }
  else if (action === 'refresh-client-devices') { void refreshClientDevices(); }
  else if (action === 'run-workspace-migration') {
    if (!store.isWorkspaceOwner()) { showToast('Solo el propietario puede ejecutar la migración.', 'info'); return; }
    if (!window.confirm('Se copiarán los datos actuales a la nueva estructura y se verificará cada registro. No se borrará ni sustituirá el espacio original. ¿Deseas continuar?')) return;
    target.disabled = true;
    showToast('Preparando la copia segura de tus datos…');
    store.migrateWorkspaceToRecords(progress => {
      showToast('Copiando registros: ' + progress.completed + ' de ' + progress.total + '.');
    }).then(result => {
      showToast('Copia verificada: ' + result.recordCount + ' registros. Los datos originales siguen intactos.');
    }).catch(error => {
      console.error('Migración de Mi Compra:', error);
      showToast(error.message || 'No se pudo completar la copia. Los datos originales siguen intactos.', 'info');
    }).finally(() => { target.disabled = false; });
  }
  else if (action === 'revoke-access-user') {
    if (!store.isWorkspaceOwner()) { showToast('Solo el propietario puede revocar accesos.', 'info'); return; }
    const member = accessUsers.find(row => row.uid === id);
    if (!member || !window.confirm('¿Revocar el acceso de ' + (member.email || 'este usuario') + '? Ya no podrá entrar a este espacio ni ver sus datos.')) return;
    store.revokeAccessUser(id).then(result => { accessUsers = accessUsers.filter(row => row.uid !== id); render(); showToast('Acceso revocado para ' + result.email + '.'); }).catch(error => showToast(error.message || 'No se pudo revocar el acceso.', 'info'));
  }
  else if (action === 'new-access-user') {
    if (!store.isWorkspaceOwner()) showToast('Solo la cuenta propietaria puede enviar invitaciones.', 'info');
    else openModal('access-user');
  }
  else if (action === 'new-list') openModal('new-list');
  else if (action === 'new-product') openModal('new-product');
  else if (action === 'new-store') openModal('new-store');
  else if (action === 'new-inventory') openModal('new-inventory');
  else if (action === 'new-expense') openModal('new-expense');
  else if (action === 'new-finance-category') openModal('new-finance-category');
  else if (action === 'edit-budget') openModal('edit-budget');
  else if (action === 'adjust-inventory') openModal('adjust-inventory', { id });
  else if (action === 'open-list') { selectedListId = id; currentView = 'planificar'; render(); }
  else if (action === 'back-lists') { selectedListId = null; render(); }
  else if (action === 'delete-list') {
    const list = workspace.lists.find(row => row.id === id);
    if (!list) return;
    if (!window.confirm('¿Eliminar la lista «' + list.name + '» y todos sus productos? Esta acción no se puede deshacer.')) return;
    workspace.lists = workspace.lists.filter(row => row.id !== id);
    if (selectedListId === id) selectedListId = null;
    logActivity('Planificar', 'Lista eliminada', list.name);
    persist('Lista eliminada.');
  }
  else if (action === 'toggle-list-item') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    const item = list?.items.find(row => row.id === id);
    if (item) { item.checked = !item.checked; item.updatedAt = new Date().toISOString(); list.updatedAt = new Date().toISOString(); logActivity('Planificar', item.checked ? 'Producto completado' : 'Producto reabierto', item.name + ' · ' + list.name); persist(item.checked ? 'Producto marcado como comprado.' : 'Producto reabierto.'); }
  } else if (action === 'remove-list-item') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    if (list) { list.items = list.items.filter(row => row.id !== id); list.updatedAt = new Date().toISOString(); logActivity('Planificar', 'Producto eliminado', 'Quitaste un producto de ' + list.name); persist('Producto eliminado de la lista.'); }
  } else if (action === 'complete-list' || action === 'reopen-list') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    if (list) { list.status = action === 'complete-list' ? 'completed' : 'open'; list.updatedAt = new Date().toISOString(); logActivity('Planificar', action === 'complete-list' ? 'Lista completada' : 'Lista reabierta', list.name); persist(action === 'complete-list' ? 'Lista completada.' : 'Lista reabierta.'); }
  } else if (action === 'duplicate-list') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    if (list) {
      const copy = { ...list, id: createId('lst'), name: list.name + ' (copia)', status: 'open', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), items: list.items.map(row => ({ ...row, id: createId('itm'), checked: false })) };
      workspace.lists.unshift(copy); selectedListId = copy.id; logActivity('Planificar', 'Lista duplicada', copy.name); persist('Lista duplicada.'); 
    }
  } else if (action === 'make-purchase') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    if (list) {
      if (purchaseDraft.length && !window.confirm('Ya existe una compra en curso con precios registrados. ¿Reemplazar ese borrador por esta lista? Los precios del borrador anterior se perderán. Pulsa Cancelar para conservarlo.')) return;
      const prepared = list.items.map(item => ({ id: createId('dit'), name: item.name, quantity: Number(item.quantity) || 1, unit: item.unit || 'unidad', unitPrice: Number(item.estimatedPrice) || 0, discount: 0, taxRate: taxForDraftName(item.name), taxIncluded: false }));
      try { store.replaceSharedDraft(prepared); }
      catch (error) { showToast(error.message, 'info'); return; }
      currentView = 'comprar';
      render();
      showToast('Lista preparada. Revisa y completa los precios reales.');
    }
  } else if (action === 'draft-qty-plus' || action === 'draft-qty-minus') {
    const item = draftLineAt(target);
    if (item) {
      const quantity = Math.max(0.01, Math.round((Number(item.quantity || 1) + (action === 'draft-qty-plus' ? 1 : -1)) * 100) / 100);
      try { store.patchSharedDraftLine(item.id, { quantity }); render(); }
      catch (error) { showToast(error.message, 'info'); }
    }
  } else if (action === 'remove-draft-line') {
    if (!window.confirm('¿Quitar este producto de la compra en curso?')) return;
    const item = draftLineAt(target);
    if (item) {
      try { store.removeSharedDraftLine(item.id); render(); }
      catch (error) { showToast(error.message, 'info'); }
    }
  } else if (action === 'review-purchase') {
    const summary = document.querySelector('.purchase-summary');
    summary?.scrollIntoView({ block: 'center', behavior: 'instant' });
    document.getElementById('purchase-paid')?.focus({ preventScroll: true });
  } else if (action === 'prisma-review') {
    if (purchaseDraft.length && !purchaseSaving) openModal('prisma-purchase');
  } else if (action === 'confirm-purchase' && modalName === 'prisma-purchase') {
    modalName = null; modalData = {}; confirmPurchase();
  }
  else if (action === 'stock-in' || action === 'stock-out') {
    const row = workspace.inventory.find(item => item.id === id);
    if (row) {
      const delta = action === 'stock-in' ? 1 : -1;
      const next = Number(row.quantity || 0) + delta;
      if (next < 0) { showToast('No puedes dejar existencias negativas.', 'info'); return; }
      row.quantity = next; row.updatedAt = new Date().toISOString();
      workspace.movements.unshift({ id: createId('mov'), inventoryId: row.id, productName: row.name, type: delta > 0 ? 'entrada' : 'consumo', quantity: 1, reason: delta > 0 ? 'Entrada manual' : 'Consumo doméstico', createdAt: new Date().toISOString() });
      logActivity('Inventario', delta > 0 ? 'Entrada registrada' : 'Consumo registrado', row.name + ' · ' + (delta > 0 ? '+1' : '-1') + ' ' + row.unit);
      persist(delta > 0 ? 'Existencia actualizada.' : 'Consumo registrado.');
    }
  } else if (action === 'delete-expense') {
    const row = workspace.expenses.find(item => item.id === id);
    if (row && window.confirm('¿Eliminar el gasto "' + row.title + '"? Esta acción se registrará en el historial.')) {
      workspace.expenses = workspace.expenses.filter(item => item.id !== id);
      logActivity('Finanzas', 'Gasto eliminado', row.title + ' · ' + money(row.amount));
      persist('Gasto eliminado.');
    }
  } else if (action === 'open-reference-catalog') {
    void openReferenceCatalog();
  } else if (action === 'expand-image-gallery') {
    galleryLimit+=currentView==='fotos-envasados'?20:24;render();
    document.querySelector('[data-action="expand-image-gallery"]')?.focus({preventScroll:true});
  } else if (action === 'toggle-online-photos') {
    const user=photoUser();
    if(!user)return;
    onlineProductPhotos.setEnabled(user,!onlineProductPhotos.isEnabled(user));
    render();
    showToast(onlineProductPhotos.isEnabled(user)?'Búsqueda de imágenes activada en este navegador.':'Búsqueda desactivada; se usarán las referencias locales.');
  } else if (action === 'search-online-picture') {
    if(modalName!=='product-picture')return;
    photoNotice='Buscando...'; target.disabled=true;
    const statusNode=target.closest('.mc-photo-picker')?.querySelector('.mc-photo-status');
    if(statusNode)statusNode.textContent=photoNotice;
    const {name,category}=modalData;
    void findPhotoInBackground(name,category,true).finally(()=>{
      if(target.isConnected&&target.disabled){
        target.disabled=false;
        if(photoNotice==='Buscando...'&&statusNode) statusNode.textContent='Se conserva la referencia local.';
      }
    });
  } else if (action === 'forget-online-picture') {
    if(modalName!=='product-picture')return;
    onlineProductPhotos.forget(photoUser(),modalData.name);photoNotice='Se restauró la referencia local.';render();
  } else if (action === 'choose-product-picture') {
    const rows = target.dataset.source === 'bag' ? purchaseDraft : workspace.products;
    const row = rows.find(item => item.id === target.dataset.id);
    photoNotice='';
    if (row?.name) openModal('product-picture',{name:row.name,category:productCategoryForVisual(row.name,row.category)});
  } else if (action === 'save-product-picture') {
    if (modalName !== 'product-picture') return;
    const choice = target.dataset.key;
    const result = photoPicks.set(photoUser(),modalData.name,choice);
    if (!result.saved) return;
    closeModal();
    showToast(!result.persistent ? 'Imagen cambiada para esta sesión.' : (choice ? 'Imagen guardada en este navegador.' : 'Restaurada la imagen automática.'));
  } else if (action === 'edit-product-tax') {
    openModal('edit-product-tax', { id });
  } else if (action === 'deactivate-product') {
    const row = workspace.products.find(item => item.id === id);
    if (row) {
      row.active = false; row.updatedAt = new Date().toISOString();
      logActivity('Catálogo', 'Producto desactivado', row.name);
      persist('Producto retirado del catálogo. El historial se conserva.');
    }
  } else if (action === 'delete-store') {
    const row = workspace.stores.find(item => item.id === id);
    if (row && target.dataset.archive === 'false') {
      row.active = true; row.updatedAt = new Date().toISOString();
      logActivity('Establecimientos', 'Establecimiento reactivado', row.name);
      persist('Establecimiento reactivado.');
    } else if (row && window.confirm('¿Archivar "' + row.name + '"? Sus compras y recibos históricos se conservan.')) {
      row.active = false; row.updatedAt = new Date().toISOString();
      logActivity('Establecimientos', 'Establecimiento archivado', row.name);
      persist('Establecimiento archivado.');
    }
  } else if (action === 'export-purchases') exportPurchases();
  else if (action === 'export-inventory') exportInventory();
  else if (action === 'export-finance') exportFinance();
  else if (action === 'download-backup') backupWorkspace();
  else if (action === 'forgot-password') openModal('password-reset');
  else if (action === 'sign-out') {
    onlineProductPhotos.cancelPending(photoUser());
    store.signOut().then(() => { closeModal(); showToast('Sesión cerrada. Tus datos sincronizados siguen en Firebase.'); }).catch(error => showToast(error.message, 'info'));
  }
}
function confirmPurchase() {
  if (purchaseSaving) return;
  if (!purchaseDraft.length) { showToast('Añade al menos un producto a la compra.', 'info'); return; }
  const draftSnapshot = store.getSharedDraft();
  const draftItems = purchaseDraft.map(item => ({ ...item }));
  const storeId = document.querySelector('.b-bag-meta [name="storeId"]')?.value ?? selectedPurchaseStoreId;
  const date = document.querySelector('#purchase-date')?.value || selectedPurchaseDate || today();
  const flagKey = purchaseDraftFlagKey();
  const flags = readPurchaseDraftFlags();
  const paid = document.getElementById('purchase-paid')?.checked ?? flags.paid;
  const addInventory = document.getElementById('purchase-to-inventory')?.checked ?? flags.addInventory;
  purchaseSaving = true;
  render();
  store.confirmSharedPurchase({ storeId, date, paid, addInventory }, draftSnapshot.id, draftItems).then(merged => {
    workspace = normalizeWorkspace(merged);
    forgetDraftFlags(draftFlagStorage(), flagKey, draftFlagMemory);
    purchaseSaving = false;
    selectedPurchaseStoreId = '';
    selectedPurchaseDate = '';
    render();
    showToast('Compra guardada.');
  }).catch(error => {
    workspace = normalizeWorkspace(store.getState());
    purchaseSaving = false;
    render();
    showToast(error.message || 'No se guardó la compra. Los precios permanecen en el borrador.', 'info');
  });
}
function handleSubmit(event) {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const action = form.dataset.form;
  if (action === 'edit-saved-purchase') {
    if (savedPurchaseBusy || modalName !== 'saved-purchase' || modalData.mode !== 'edit') return;
    const changes = readSavedPurchaseEditForm(form);
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    savedPurchaseBusy = true;
    store.changeSavedPurchase({
      kind: 'edit', id: modalData.id,
      expectedUpdatedAt: modalData.expectedUpdatedAt,
      changes
    }).then(() => {
      savedPurchaseBusy = false;
      closeModal();
      showToast('Compra corregida y sincronizada. Inventario, finanzas y auditoría actualizados.');
    }).catch(error => {
      savedPurchaseBusy = false;
      if (button) button.disabled = false;
      showToast(error.message || 'No se pudo guardar la corrección.', 'info');
    });
  } else if (action === 'auth') {
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    const promise = store.signIn(data.email, data.password);
    promise.then(result => {
      currentView = 'inicio';
      selectedListId = null;
      closeModal();
      showToast('Sesión iniciada. Tus datos se están sincronizando.');
    }).catch(error => {
      if (button) button.disabled = false;
      showToast(error.message || 'No se pudo completar el acceso.', 'info');
    });
  } else if (action === 'access-user') {
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    store.createAccessUser(data.email).then(result => {
      closeModal();
      showToast('Invitación enviada a ' + result.email + '. La persona podrá crear su contraseña desde el correo.');
      void refreshAccessUsers();
    }).catch(error => {
      if (button) button.disabled = false;
      showToast(error.message || 'No se pudo crear el usuario.', 'info');
    });
  } else if (action === 'reset-workspace') {
    if (!store.isWorkspaceOwner()) { showToast('Solo el propietario puede borrar los datos compartidos.', 'info'); return; }
    if (String(data.confirmation || '').trim() !== 'RESTABLECER') {
      showToast('Escribe RESTABLECER exactamente para confirmar.', 'info');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    store.resetWorkspace().then(() => {
      selectedListId = null;
      purchaseDraft = [];
      searchValue = '';
      currentView = 'inicio';
      closeModal();
      showToast('Aplicación restablecida. Todos los datos fueron borrados.');
    }).catch(error => {
      if (button) button.disabled = false;
      showToast('No se pudo completar el borrado: ' + (error.message || 'error de sincronización'), 'info');
    });
  } else if (action === 'password-reset') {
    store.resetPassword(data.email).then(() => { closeModal(); showToast('Enlace de recuperación enviado.'); }).catch(error => showToast(error.message, 'info'));
  } else if (action === 'create-list') {
    const selectedStore = workspace.stores.find(row => row.id === data.storeId);
    const list = {
      id: createId('lst'), name: data.name.trim(), plannedDate: data.plannedDate || '',
      budget: Math.max(0, Number(data.budget) || 0), storeId: data.storeId || '',
      storeName: selectedStore?.name || '', notes: data.notes || '', status: 'open', items: [],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    workspace.lists.unshift(list); selectedListId = list.id; currentView = 'planificar';
    logActivity('Planificar', 'Lista creada', list.name); closeModal(); persist('Lista creada. Añade los productos que necesitas.');
  } else if (action === 'catalog-list') {
    const list = workspace.lists.find(row => row.id === data.listId && row.status !== 'completed');
    const product = workspace.products.find(row => row.id === modalData.id && row.active !== false);
    const qty = Number(data.quantity);
    if (!list || !product || !Number.isFinite(qty) || qty <= 0) { showToast('No se pudo añadir. Revisa la lista y la cantidad.', 'info'); return; }
    const unit = product.unit || 'unidad';
    const duplicate = list.items.some(row => !row.checked && (row.productId === product.id || normalizeText(row.name) === normalizeText(product.name)) && normalizeText(row.unit || 'unidad') === normalizeText(unit));
    if (duplicate) { showToast('Este producto ya está pendiente en esa lista.', 'info'); return; }
    const stamp = new Date().toISOString();
    list.items.push({ id: createId('itm'), productId: product.id, name: product.name, quantity: qty, unit, estimatedPrice: 0, priority: 'normal', checked: false, createdAt: stamp, updatedAt: stamp });
    list.updatedAt = stamp;
    logActivity('Planificar', 'Producto añadido', product.name + ' · ' + list.name);
    closeModal(); persist('Producto añadido a la lista.');
  } else if (action === 'list-item') {
    const list = workspace.lists.find(row => row.id === selectedListId);
    if (!list) return;
    const product = findOrCreateProduct(data.name, data.unit);
    list.items.push({
      id: createId('itm'), productId: product.id, name: data.name.trim(),
      quantity: Math.max(0.01, Number(data.quantity) || 1), unit: data.unit || 'unidad',
      estimatedPrice: 0, priority: 'normal', checked: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    });
    list.updatedAt = new Date().toISOString();
    logActivity('Planificar', 'Producto añadido', data.name + ' · ' + list.name);
    persist('Producto añadido a la lista.');
    void findPhotoInBackground(data.name.trim(),'',false,()=>workspace.lists.some(row=>row.id===list.id&&row.items.some(item=>item.productId===product.id&&item.name===data.name.trim())));
  } else if (action === 'create-product') {
    const exists = workspace.products.find(row => normalizeText(row.name) === normalizeText(data.name));
    if (exists) { showToast('Ese producto ya existe en el catálogo.', 'info'); return; }
    const chosenTax = data.taxRate === 'auto' ? taxRateForNewItem({ name: data.name, category: data.category }, []) : Number(data.taxRate);
    if (!validTaxRate(chosenTax)) { showToast('Selecciona una tasa válida de ITBMS.', 'info'); return; }
    const photoProductId=createId('prd');
    workspace.products.unshift({ id: photoProductId, name: data.name.trim(), category: data.category || '', unit: data.unit || 'unidad', taxRate: chosenTax, active: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    logActivity('Catálogo', 'Producto creado', data.name);
    closeModal(); persist('Producto añadido al catálogo.');
    void findPhotoInBackground(data.name.trim(),data.category,false,()=>workspace.products.some(row=>row.id===photoProductId&&row.active!==false&&row.name===data.name.trim()));
  } else if (action === 'update-product-tax') {
    const product = workspace.products.find(row => row.id === data.id);
    if (!product || !validTaxRate(data.taxRate)) { showToast('Producto o tasa de ITBMS inválidos.', 'info'); return; }
    product.taxRate = Number(data.taxRate);
    product.updatedAt = new Date().toISOString();
    logActivity('Catálogo', 'ITBMS actualizado', product.name + ' · ' + product.taxRate + '%');
    closeModal(); persist('ITBMS guardado para futuras compras.');
  } else if (action === 'create-store') {
    if (workspace.stores.some(row => normalizeText(row.name) === normalizeText(data.name))) { showToast('Ese establecimiento ya está registrado.', 'info'); return; }
    workspace.stores.unshift({ id: createId('str'), name: data.name.trim(), location: data.location || '', active: true, createdAt: new Date().toISOString() });
    logActivity('Establecimientos', 'Establecimiento creado', data.name);
    closeModal(); persist('Establecimiento guardado.');
  } else if (action === 'create-inventory') {
    try {
      const next = normalizeWorkspace(structuredClone(workspace));
      const at = new Date().toISOString();
      const product = findOrCreateProduct(data.name, data.unit, data.category || '', next);
      const row = addStock(next, product, { ...data, name: data.name.trim(), location: data.location || '', expiryDate: data.expiryDate || '' }, at);
      if (data.minimum !== '' && data.minimum != null) row.minimum = Number(data.minimum);
      if (Number(data.quantity) > 0) next.movements.unshift({ id: createId('mov'), inventoryId: row.id, productName: row.name, type: 'entrada', quantity: Number(data.quantity), reason: 'Existencia inicial', createdAt: at });
      workspace = next;
      logActivity('Inventario', 'Producto registrado', row.name + ' · ' + row.quantity + ' ' + row.unit);
      closeModal(); persist('Producto añadido al inventario.');
      void findPhotoInBackground(data.name.trim(),data.category,false,()=>workspace.inventory.some(item=>item.id===row.id&&item.name===data.name.trim()));
    } catch (error) { showToast(error.message, 'info'); }
  } else if (action === 'inventory-adjust') {
    const row = workspace.inventory.find(item => item.id === data.id);
    const quantity = Number(data.quantity);
    if (!row || !Number.isFinite(quantity) || quantity <= 0) { showToast('Revisa la cantidad indicada.', 'info'); return; }
    const direction = data.direction;
    let next = direction === 'in' ? Number(row.quantity) + quantity : direction === 'out' ? Number(row.quantity) - quantity : quantity;
    if (next < 0) { showToast('El movimiento supera las existencias disponibles.', 'info'); return; }
    const delta = next - Number(row.quantity);
    row.quantity = Math.round(next * 100) / 100; row.updatedAt = new Date().toISOString();
    workspace.movements.unshift({ id: createId('mov'), inventoryId: row.id, productName: row.name, type: delta >= 0 ? 'entrada' : 'salida', quantity: Math.abs(delta), reason: data.reason || 'Ajuste manual', createdAt: new Date().toISOString() });
    logActivity('Inventario', 'Existencias ajustadas', row.name + ' · ' + row.quantity + ' ' + row.unit);
    closeModal(); persist('Movimiento de inventario aplicado.');
  } else if (action === 'update-budget') {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount < 0) { showToast('Indica un presupuesto válido.', 'info'); return; }
    const month = monthKey();
    const existing = workspace.budgets.find(row => row.month === month);
    if (existing) { existing.amount = amount; existing.updatedAt = new Date().toISOString(); }
    else workspace.budgets.unshift({ id: month, month, amount, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    logActivity('Finanzas', 'Presupuesto actualizado', money(amount) + ' · ' + monthLabel(month));
    closeModal(); persist('Presupuesto mensual guardado.');
  } else if (action === 'create-finance-category') {
    const name = String(data.name || '').trim().replace(/\s+/g, ' ');
    if (!name || name.length > 50) { showToast('Escribe un nombre válido de hasta 50 caracteres.', 'info'); return; }
    if (financeCategoryNames().some(existing => existing.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) { showToast('Esa categoría ya existe.', 'info'); return; }
    workspace.financeCategories.push({ id: createId('fcat'), name, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    logActivity('Finanzas', 'Categoría creada', name);
    closeModal(); persist('Categoría guardada.');
  } else if (action === 'create-expense') {
    if (!Number.isFinite(Number(data.amount)) || Number(data.amount) <= 0) { showToast('El importe debe ser mayor que cero.', 'info'); return; }
    saveExpense({ ...data, paid: form.querySelector('[name="paid"]').checked });
    closeModal(); persist('Gasto guardado.');
  } else if (action === 'purchase-line') {
    const quantity = Number(data.quantity), unitPrice = Number(data.unitPrice), discount = Number(data.discount) || 0;
    if (!data.name.trim() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || discount < 0 || discount > quantity * unitPrice) {
      showToast('Revisa el producto, cantidad, precio y descuento.', 'info'); return;
    }
    const photoDraftId=createId('dit');
    try {
      const taxRate = data.taxRate === 'auto' ? taxForDraftName(data.name) : Number(data.taxRate);
      if (!validTaxRate(taxRate)) { showToast('Selecciona un ITBMS válido.', 'info'); return; }
      store.addSharedDraftLine({ id: photoDraftId, name: data.name.trim(), quantity, unit: data.unit || 'unidad', unitPrice, discount, taxRate, taxIncluded: form.querySelector('[name="taxIncluded"]')?.checked === true });
      render();
    } catch (error) { showToast(error.message, 'info'); return; }
    showToast('Producto añadido a la compra.');
    void findPhotoInBackground(data.name.trim(),'',false,()=>purchaseDraft.some(row=>row.id===photoDraftId&&row.name===data.name.trim())||workspace.purchases.some(p=>p.items.some(row=>row.id===photoDraftId&&row.name===data.name.trim())));
  } else if (action === 'currency') {
    workspace.profile.currency = data.currency;
    logActivity('Configuración', 'Moneda actualizada', 'Moneda: ' + data.currency);
    persist('Preferencia de moneda guardada.');
  }
}
const store = createWorkspaceStore({
  onChange: next => {
    workspace = normalizeWorkspace(next);
    catalogAssistant.prepare(workspace.products);
    renderUnlessDraftEditing();
  },
  onDraftChange: next => {
    purchaseDraft = next.items.map(item => ({ ...item }));
    renderUnlessDraftEditing();
  },
  onDraftError: message => showToast(message, 'info'),
  onStatus: () => {
    const current = document.querySelector('.b-nav .quiet-sync');
    if (current) current.outerHTML = statusLabel();
  }
});

let listSwipeStart = null;
let suppressListSwipeClick = false;
function resetListSwipeVisual(swipe) {
  if (!swipe?.card) return;
  swipe.card.classList.remove('is-swiping');
  const front = swipe.card.querySelector('.list-card-front');
  if (front) front.style.transform = '';
  swipe.card.querySelectorAll('.list-swipe-reveal').forEach(node => { node.style.opacity = ''; });
}
root.addEventListener('touchstart', event => {
  const card = event.target.closest('[data-list-swipe]');
  if (!card || event.touches.length !== 1) { listSwipeStart = null; return; }
  const touch = event.touches[0];
  listSwipeStart = {
    id: card.dataset.listSwipe,
    x: touch.clientX,
    y: touch.clientY,
    card,
    horizontal: false
  };
  card.classList.add('is-swiping');
}, { passive: true });
root.addEventListener('touchmove', event => {
  if (!listSwipeStart || event.touches.length !== 1) return;
  const touch = event.touches[0];
  const dx = touch.clientX - listSwipeStart.x;
  const dy = touch.clientY - listSwipeStart.y;
  if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy) * 1.1) return;
  listSwipeStart.horizontal = true;
  const offset = Math.max(-150, Math.min(150, dx));
  const front = listSwipeStart.card.querySelector('.list-card-front');
  if (front) front.style.transform = 'translate3d(' + offset + 'px,0,0)';
  const side = dx > 0 ? '.list-swipe-reveal-left' : '.list-swipe-reveal-right';
  listSwipeStart.card.querySelectorAll('.list-swipe-reveal').forEach(node => {
    node.style.opacity = node.matches(side) ? String(Math.min(1, Math.abs(dx) / 48)) : '0';
  });
}, { passive: true });
root.addEventListener('touchend', event => {
  if (!listSwipeStart || !event.changedTouches.length) return;
  const swipe = listSwipeStart;
  const end = event.changedTouches[0];
  const dx = end.clientX - swipe.x;
  const dy = end.clientY - swipe.y;
  listSwipeStart = null;
  resetListSwipeVisual(swipe);
  if (swipe.horizontal && Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.15) {
    suppressListSwipeClick = true;
    window.setTimeout(() => { suppressListSwipeClick = false; }, 450);
    handleAction('delete-list', { dataset: { id: swipe.id } });
  }
}, { passive: true });
root.addEventListener('touchcancel', () => {
  resetListSwipeVisual(listSwipeStart);
  listSwipeStart = null;
}, { passive: true });

root.addEventListener('click', event => {
  const filterButton = event.target.closest('[data-action="filter-lists"]');
  if (filterButton) { planningFilter = filterButton.dataset.filter || 'all'; render(); return; }
  if (suppressListSwipeClick && event.target.closest('[data-list-swipe]')) {
    suppressListSwipeClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  if (target.dataset.action === 'filter-inventory') {
    inventoryFilter = target.dataset.filter;
    render();
    return;
  }
  if (target.dataset.action === 'close-modal' && target.classList.contains('modal-backdrop') && event.target.closest('[data-modal-card]')) return;
  handleAction(target.dataset.action, target);
});
root.addEventListener('click', event => {
  const summary = event.target.closest('summary');
  const details = summary?.parentElement;
  if (details?.matches('.mc-setting')) {
    const key = details.dataset.setting;
    if (details.open) openSettings.delete(key); else openSettings.add(key);
  }
  if (details?.matches('.b-add')) expandPurchaseForm = !details.open;
  if (details?.matches('.b-bag-edit')) {
    const key = details.dataset.editKey;
    if (details.open) expandedBag.delete(key); else expandedBag.add(key);
  }
});
root.addEventListener('error', event=>{
  const img=event.target;
  if(!img?.matches?.('img[data-photo-fallback]'))return;
  const fallback=img.dataset.photoFallback;
  delete img.dataset.photoFallback;
  img.src=fallback;
  const thumb=img.closest('.product-thumb');
  if(thumb){thumb.dataset.photoKind='approximate';thumb.removeAttribute('title');}
},true);
root.addEventListener('submit', handleSubmit);
root.addEventListener('input', event => {
  if (event.target.id === 'image-reference-search') {
    const query=normalizeText(event.target.value);
    const dialog=event.target.closest('.mc-photo-picker');
    let shown=0;
    for(const option of dialog.querySelectorAll('[data-image-search]')) {
      option.hidden=!option.dataset.imageSearch.includes(query);
      if (!option.hidden) shown++;
    }
    dialog.querySelector('.mc-photo-none').hidden=shown>0;
    return;
  }
  if (event.target.matches('input[name="name"], input[name="category"]')) {
    const form = event.target.closest('form');
    const preview = form?.querySelector('[data-photo-preview]');
    if (preview) {
      const name = form.querySelector('input[name="name"]')?.value.trim();
      const category = productCategoryForVisual(name, form.querySelector('input[name="category"]')?.value);
      preview.hidden = !name;
      const imageKind = name ? currentProductVisual(name, category).kind : '';
      const predicted = name && catalogAssistant.analyze(name,category);
      preview.innerHTML = name ? productThumb(name, category) + '<small>' + ({ photo: 'Imagen automática de referencia', approximate: 'Imagen de referencia · producto similar', generic: 'Imagen genérica · producto sin identificar', chosen: 'Tu imagen guardada', online: 'Foto de Open Food Facts · referencia' }[imageKind]) + (!category && predicted.aisle!=='other' ? ' · ' + safe(predicted.label) : '') + '</small>' : '';
    }
  }
  if (event.target.closest('form[data-form="edit-saved-purchase"]')) {
    updateSavedPurchaseEditTotals(event.target.closest('form'));
    return;
  }
  if (event.target.matches('[name="name"]') && event.target.closest('form[data-form="purchase-line"]')) {
    const hint = document.querySelector('.tax-hint');
    if (hint) {
      const categoryRate = suggestPanamaItbms(event.target.value, workspace.products.find(row => normalizeText(row.name) === normalizeText(event.target.value))?.category);
      const rate = taxForDraftName(event.target.value);
      hint.textContent = categoryRate === null && !workspace.products.some(row => normalizeText(row.name) === normalizeText(event.target.value) && validTaxRate(row.taxRate))
        ? 'Tasa general sugerida: 7%. Verifica si este producto está exento o tiene una tarifa especial.'
        : 'ITBMS sugerido para este producto: ' + rate + '%. Puedes cambiarlo antes de agregar.';
    }
    return;
  }
  if (event.target.matches('[data-draft-price], [data-draft-qty]')) {
    const isPrice = event.target.matches('[data-draft-price]');
    const item = draftLineAt(event.target);
    if (item) {
      if (isPrice) item.unitPrice = Math.max(0, Number(event.target.value) || 0);
      else item.quantity = Math.max(0.01, Number(event.target.value) || 0.01);
      try { store.patchSharedDraftLine(item.id, isPrice ? { unitPrice: item.unitPrice } : { quantity: item.quantity }); }
      catch (error) { showToast(error.message, 'info'); }
      const lineTotal = event.target.closest('[data-draft-id]')?.querySelector('[data-line-total]');
      if (lineTotal) lineTotal.textContent = money(purchaseLineBreakdown(item).total);
      const total = document.getElementById('purchase-draft-total');
      if (total) total.textContent = money(computePurchaseTotal(purchaseDraft));
      const mobileTotal = document.getElementById('purchase-mobile-total');
      if (mobileTotal) mobileTotal.textContent = money(computePurchaseTotal(purchaseDraft));
      const breakdown = document.getElementById('purchase-draft-breakdown');
      if (breakdown) breakdown.innerHTML = purchaseTaxSummary(purchaseDraft);
    }
    return;
  }
  const id = event.target.id;
  if (['inventory-search', 'catalog-search', 'activity-search', 'history-search', 'gallery-search', 'indexed-photo-search'].includes(id)) {
    const position = event.target.selectionStart;
    searchValue = event.target.value;
    if(id==='gallery-search')galleryLimit=24;
    if(id==='indexed-photo-search')galleryLimit=20;
    const active = id;
    render();
    const replacement = document.getElementById(active);
    if (replacement) { replacement.focus(); replacement.setSelectionRange(position, position); }
  }
});
root.addEventListener('change', event => {
  if(event.target.id==='indexed-photo-kind'){indexedKind=event.target.value;galleryLimit=20;render();document.getElementById('indexed-photo-kind')?.focus();return;}
  if (event.target.id === 'gallery-category') { galleryCategory = event.target.value; galleryLimit=24; render(); document.getElementById('gallery-category')?.focus(); return; }
  if (event.target.id === 'purchase-paid' || event.target.id === 'purchase-to-inventory') {
    const field = event.target.id === 'purchase-paid' ? 'paid' : 'addInventory';
    writeDraftFlags(draftFlagStorage(), purchaseDraftFlagKey(), { ...readPurchaseDraftFlags(), [field]: event.target.checked }, draftFlagMemory);
    return;
  }
  if (event.target.id === 'activity-module') { activityModule = event.target.value; render(); return; }
  if (event.target.id === 'activity-date') { activityDate = event.target.value; render(); return; }
  if (event.target.matches('.b-bag-meta [name="storeId"]')) {
    selectedPurchaseStoreId = event.target.value;
    return;
  }
  if (event.target.id === 'purchase-date') {
    selectedPurchaseDate = event.target.value;
    return;
  }
  if (event.target.matches('[data-draft-tax], [data-draft-tax-included]')) {
    const isRate = event.target.hasAttribute('data-draft-tax');
    const item = draftLineAt(event.target);
    if (item) {
      const changes = isRate
        ? { taxRate: Number(event.target.value) }
        : { taxIncluded: event.target.checked };
      if (isRate && !validTaxRate(changes.taxRate)) { showToast('Tasa de ITBMS inválida.', 'info'); return; }
      try { store.patchSharedDraftLine(item.id, changes); }
      catch (error) { showToast(error.message, 'info'); }
      render();
    }
    return;
  }
  if (event.target.id === 'purchase-receipt-file' || event.target.id === 'purchase-receipt-camera') {
    void attachReceiptFromInput(event.target);
    return;
  }
  if (event.target.matches('[data-draft-price], [data-draft-qty]')) { renderUnlessDraftEditing(); return; }
  if (event.target.id === 'restore-file' && event.target.files?.[0]) {
    const file = event.target.files[0];
    const input = event.target;
    if (file.size > 20 * 1024 * 1024) {
      showToast('El respaldo supera 20 MB. Revisa que sea un archivo válido.', 'info');
      input.value = '';
      return;
    }
    (async () => {
      try {
        if (!store.isWorkspaceOwner()) throw new Error('Solo la cuenta propietaria puede restaurar copias de seguridad.');
        const parsed = JSON.parse(await file.text());
        validateWorkspaceBackup(parsed);
        const summary = backupSummary(parsed);
        const message = 'Se incorporarán los registros de esta copia al espacio actual:\n' +
          summary.products + ' productos, ' + summary.lists + ' listas, ' + summary.purchases + ' compras y ' + summary.draftItems + ' productos en borrador.\n\n' +
          'No se borrarán las compras actuales. Si hay borradores nuevos, tampoco se sustituirán.\n\n¿Deseas continuar?';
        if (!window.confirm(message)) return;
        // Copia de rescate del estado remoto antes de realizar cualquier escritura.
        const before = await store.exportBackup();
        downloadFile('mi-compra-antes-de-restaurar-' + today() + '.json', JSON.stringify(before, null, 2), 'application/json;charset=utf-8');
        const result = await store.restoreBackup(parsed);
        showToast(result.draftRecovered ? 'Datos restaurados. También se recuperó el borrador pendiente.' : 'Datos restaurados sin reemplazar la compra compartida actual.');
      } catch (error) {
        showToast('No se pudo restaurar: ' + (error.message || 'error desconocido'), 'info');
      } finally {
        input.value = '';
      }
    })();
  }
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && modalName) closeModal();
});
root.addEventListener('focusout', event => {
  if (event.target.matches('[data-draft-price], [data-draft-qty]')) setTimeout(renderUnlessDraftEditing, 0);
});
window.addEventListener('beforeunload', () => store.dispose());

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register(new URL(import.meta.env.BASE_URL + 'sw.js', location.href), { updateViaCache: 'none' }).catch(error => console.warn('PWA service worker:', error)));
if (androidApk) {
  void checkApk(true);
  void import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) void checkApk();
  })).catch(() => {});
}
render();
store.initialize().then(result => {
  workspace = normalizeWorkspace(result.workspace);
  catalogAssistant.prepare(workspace.products);
  authReady = true;
  render();
}).catch(error => {
  console.error(error);
  authReady = true;
  render();
  showToast('No se pudo comprobar la sesión. Intenta iniciar sesión de nuevo.', 'info');
});
