import { applyNewPurchase } from './purchase-integrity.js';
import {
  getAuth, onAuthStateChanged, setPersistence, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut as firebaseSignOut,
  deleteUser, sendPasswordResetEmail
} from 'firebase/auth';
import {
  doc, getDoc, getDocFromServer, getDocs, setDoc, deleteDoc, onSnapshot, serverTimestamp, runTransaction, collection, query, where, writeBatch
} from 'firebase/firestore';
import { app, db, memberAuth } from './firebase.js';
import { createEmptyWorkspace, normalizeWorkspace, mergeWorkspaces, normalizeSharedDraft, applySharedDraftOperation, createId } from './model.js';
import { createWorkspaceBackup, validateWorkspaceBackup, shouldRecoverBackupDraft } from './backup.js';
import { applySavedPurchaseChange } from './purchase-corrections.js';
import { MAX_RECEIPT_BYTES, MAX_RECEIPTS_PER_PURCHASE, validateReceiptFile, encodeReceiptParts, decodeReceiptParts, canAttachToPurchase, deterministicReceiptId, groupDistinctReceipts } from './receipts.js';

// Supabase is retained only as a one-time legacy data importer. All new reads/writes
// and authentication use Firebase. Remove the legacy importer after every account migrates.
const LEGACY_URL = import.meta.env.VITE_SUPABASE_URL;
const LEGACY_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const auth = getAuth(app);
const COLLECTION = 'userWorkspaces';
const PRIMARY_OWNER_EMAIL = 'delosrios9301@gmail.com';
const CLIENT_COMPAT_VERSION = '2.1.0-compat';
const CLIENT_DEVICE_KEY = 'mi-compra-client-device-id';

function getClientDeviceId() {
  try {
    let id = localStorage.getItem(CLIENT_DEVICE_KEY);
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() || ('device_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2));
      localStorage.setItem(CLIENT_DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'session_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2);
  }
}

function timestampToIso(value) {
  if (value?.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return value ? String(value) : '';
}

export function createWorkspaceStore({ onChange = () => {}, onStatus = () => {}, onDraftChange = () => {}, onDraftError = () => {} } = {}) {
  let workspace = createEmptyWorkspace();
  let user = null;
  let status = 'Conectando con Firebase';
  let configured = true;
  let unsubscribeWorkspace = null;
  let unsubscribeAuth = null;
  let timer = null;
  let syncing = false;
  let dirty = false;
  let localRevision = 0;
  let syncFailures = 0;
  let purchaseMutationBusy = false;
  let disposed = false;
  const retryOnReconnect = () => { if (user && !disposed) { if (dirty) { syncFailures = 0; scheduleSync(); } if (pendingDraftOps.length) { draftFailures = 0; scheduleDraftSync(); } } };
  let unsubscribeAccess = null;
  let unsubscribeRevoked = null;
  let pendingCredentials = null;
  let authBusy = false;
  let initialized = false;
  let workspaceId = null;
  let workspaceOwnerUid = null;
  let sharedDraft = normalizeSharedDraft();
  let pendingDraftOps = [];
  let draftTimer = null;
  let draftSyncing = false;
  let draftFailures = 0;

  const setStatus = value => { status = value; onStatus(status); };
  const notify = () => onChange(workspace, user);
  const workspaceRef = uid => doc(db, COLLECTION, uid);
  const pendingDraftKey = () => 'mi-compra-pending-draft-ops:' + workspaceId + ':' + (user?.uid || '');
  const notifyDraft = () => onDraftChange(normalizeSharedDraft(sharedDraft));
  function persistPendingDraft() {
    if (!workspaceId || !user) return;
    try {
      if (pendingDraftOps.length) localStorage.setItem(pendingDraftKey(), JSON.stringify(pendingDraftOps));
      else localStorage.removeItem(pendingDraftKey());
    } catch (error) {
      console.warn('El navegador no pudo conservar los cambios pendientes:', error);
    }
  }
  function restorePendingDraft() {
    try {
      const loaded = JSON.parse(localStorage.getItem(pendingDraftKey()) || '[]');
      pendingDraftOps = Array.isArray(loaded) ? loaded.filter(op => op && typeof op.type === 'string').slice(0, 1000) : [];
    } catch { pendingDraftOps = []; }
  }
  function scheduleDraftSync() {
    if (!user || !workspaceId || !pendingDraftOps.length || disposed) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => { void syncDraft(); }, draftFailures ? Math.min(30000, 1000 * 2 ** Math.min(draftFailures, 5)) : 400);
  }
  function queueDraftOperation(data) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para guardar tu compra en la nube.');
    const op = { ...data, at: new Date().toISOString() };
    sharedDraft = applySharedDraftOperation(sharedDraft, op, true);
    // Reducir escrituras mientras se teclea, sin alterar operaciones en vuelo.
    const last = pendingDraftOps[pendingDraftOps.length - 1];
    if (!draftSyncing && op.type === 'patch' && last?.type === 'patch' && last.draftId === op.draftId && last.itemId === op.itemId && Object.keys(last.changes).join(',') === Object.keys(op.changes).join(',')) {
      pendingDraftOps[pendingDraftOps.length - 1] = op;
    } else {
      pendingDraftOps.push(op);
    }
    persistPendingDraft();
    if (op.type !== 'patch') notifyDraft();
    scheduleDraftSync();
  }
  async function syncDraft() {
    if (!user || !workspaceId || !pendingDraftOps.length || disposed) return;
    if (draftSyncing) return;
    draftSyncing = true;
    const batch = pendingDraftOps.slice();
    try {
      const ref = workspaceRef(workspaceId);
      const saved = await runTransaction(db, async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists()) throw new Error('El espacio compartido no está disponible.');
        let next = normalizeSharedDraft(snapshot.data()?.activePurchaseDraft);
        for (const op of batch) next = applySharedDraftOperation(next, op, true);
        tx.set(ref, { activePurchaseDraft: next, updatedAt: serverTimestamp() }, { merge: true });
        return next;
      });
      pendingDraftOps.splice(0, batch.length);
      persistPendingDraft();
      sharedDraft = pendingDraftOps.reduce((draft, op) => applySharedDraftOperation(draft, op), saved);
      draftFailures = 0;
      notifyDraft();
      if (pendingDraftOps.length) scheduleDraftSync();
    } catch (error) {
      draftFailures += 1;
      console.error('No se pudo guardar el borrador compartido:', error);
      setStatus('Precios pendientes de sincronización: ' + (error.message || 'reintentando'));
      onDraftError(error.message || 'No se pudo sincronizar la compra.');
      if (navigator.onLine && draftFailures < 3) scheduleDraftSync();
      // Las operaciones se conservan localmente; no se sobrescribe la versión remota.
    } finally {
      draftSyncing = false;
    }
  }
  async function flushDraft() {
    clearTimeout(draftTimer);
    let attempts = 0;
    while (pendingDraftOps.length && attempts++ < 30) {
      if (draftSyncing) { await new Promise(resolve => setTimeout(resolve, 250)); continue; }
      await syncDraft();
      if (pendingDraftOps.length) await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (pendingDraftOps.length) throw new Error('Los precios todavía no están sincronizados. Conéctate y vuelve a intentar; tus datos pendientes siguen guardados en este dispositivo.');
  }
  async function confirmSharedPurchase(request, expectedDraftId, expectedItems) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para confirmar la compra.');
    const scope = { uid: user.uid, workspaceId };
    await flushDraft();
    if (user?.uid !== scope.uid || workspaceId !== scope.workspaceId) throw new Error('La sesión cambió. Vuelve a abrir la compra.');
    if (dirty || syncing) throw new Error('Espera a que terminen de sincronizar tus otros cambios y vuelve a confirmar.');
    const ref = workspaceRef(scope.workspaceId);
    const startRevision = localRevision;
    const now = new Date().toISOString();
    const result = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('El espacio de compras no está disponible.');
      const actual = normalizeSharedDraft(snap.data()?.activePurchaseDraft);
      // Firestore puede devolver las claves de cada objeto en un orden distinto.
      const comparable = items => (items || []).map(item => [item.id, String(item.name || ''), Number(item.quantity), String(item.unit || ''), Number(item.unitPrice), Number(item.discount || 0), Number(item.taxRate || 0), item.taxIncluded === true]);
      if (!actual.id || actual.id !== expectedDraftId || JSON.stringify(comparable(actual.items)) !== JSON.stringify(comparable(expectedItems))) {
        throw new Error('La compra se modificó en otro dispositivo. Actualiza los precios antes de confirmar; no se ha perdido nada.');
      }
      const remoteWorkspace = normalizeWorkspace(snap.data()?.workspace);
      const merged = applyNewPurchase(remoteWorkspace, { ...request, rows: actual.items }, now);
      const emptied = { id: '', items: [], updatedAt: now };
      tx.set(ref, { workspace: merged, activePurchaseDraft: emptied, schemaVersion: 2, updatedAt: serverTimestamp() }, { merge: true });
      return { merged, emptied };
    });
    if (user?.uid !== scope.uid || workspaceId !== scope.workspaceId) {
      throw new Error('La sesión cambió. Verifica si la compra quedó en el historial al volver a tu cuenta.');
    }
    if (localRevision === startRevision) {
      workspace = normalizeWorkspace(result.merged);
      dirty = false;
    } else {
      workspace = mergeWorkspaces(workspace, result.merged);
      dirty = true;
      scheduleSync();
    }
    sharedDraft = result.emptied;
    notify();
    notifyDraft();
    return result.merged;
  }
  async function changeSavedPurchase(request) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para corregir una compra.');
    if (purchaseMutationBusy) throw new Error('Hay otra corrección de compra en curso. Espera a que termine.');
    if (dirty || syncing) throw new Error('Hay datos pendientes de sincronizar. Espera a que termine el guardado y vuelve a intentarlo.');
    if (request?.kind === 'delete' && workspaceOwnerUid !== user.uid) {
      throw new Error('Solo el propietario puede eliminar compras confirmadas.');
    }
    purchaseMutationBusy = true;
    const startRevision = localRevision;
    const actingUser = { uid: user.uid, email: user.email || '', isOwner: workspaceOwnerUid === user.uid };
    try {
      const result = await runTransaction(db, async transaction => {
        const ref = workspaceRef(workspaceId);
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists() || !snapshot.data()?.workspace) throw new Error('El espacio de compras no está disponible.');
        if (snapshot.data().ownerUid !== workspaceOwnerUid) {
          throw new Error('Los permisos del espacio cambiaron. Vuelve a iniciar sesión.');
        }
        if (request.kind === 'delete' && snapshot.data().ownerUid !== user.uid) {
          throw new Error('Solo el propietario puede eliminar compras confirmadas.');
        }
        // Se parte siempre del estado fresco en Firebase y se rechazan versiones
        // modificadas por otro dispositivo desde que se abrió el historial.
        const changed = applySavedPurchaseChange(snapshot.data().workspace, request, actingUser);
        transaction.set(ref, {
          workspace: changed.workspace,
          schemaVersion: 2,
          updatedAt: serverTimestamp()
        }, { merge: true });
        return changed;
      });
      if (localRevision === startRevision && !dirty) {
        workspace = normalizeWorkspace(result.workspace);
        dirty = false;
      } else {
        // Nunca perder cambios locales iniciados mientras se ejecuta la transacción.
        workspace = mergeWorkspaces(workspace, result.workspace);
        dirty = true;
        scheduleSync();
      }
      notify();
      setStatus(dirty ? 'Guardando cambios recientes' : 'Sincronizado con Firebase');
      return result;
    } finally {
      purchaseMutationBusy = false;
    }
  }

  function replaceSharedDraft(items) {
    queueDraftOperation({ type: 'replace', expectedId: sharedDraft.id, expectedUpdatedAt: sharedDraft.updatedAt, id: createId('draft'), items: items.map(item => ({ ...item })) });
  }
  function addSharedDraftLine(item) {
    if (!sharedDraft.id) {
      replaceSharedDraft([item]);
      return;
    }
    queueDraftOperation({ type: 'add', draftId: sharedDraft.id, item: { ...item } });
  }
  function patchSharedDraftLine(itemId, changes) { queueDraftOperation({ type: 'patch', draftId: sharedDraft.id, itemId, changes }); }
  function removeSharedDraftLine(itemId) { queueDraftOperation({ type: 'remove', draftId: sharedDraft.id, itemId }); }

  async function migrateLegacyWorkspace(firebaseUser, credentials) {
    if (!LEGACY_URL || !LEGACY_KEY || !credentials?.email || !credentials?.password) return false;
    let legacyClient = null;
    const target = workspaceRef(firebaseUser.uid);
    const existing = await getDoc(target);
    if (existing.exists() && existing.data()?.workspace) return false;

    try {
      const { createClient } = await import('@supabase/supabase-js');
      legacyClient = createClient(LEGACY_URL, LEGACY_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const { data: authData, error: authError } = await legacyClient.auth.signInWithPassword({
        email: credentials.email, password: credentials.password
      });
      if (authError || !authData?.user) return false;
      const { data, error } = await legacyClient.from('personal_workspace')
        .select('data').eq('user_id', authData.user.id).maybeSingle();
      if (error) throw error;
      const oldRoot = data?.data && typeof data.data === 'object' ? data.data : {};
      const oldWorkspace = oldRoot.miCompraV2;
      if (!oldWorkspace || typeof oldWorkspace !== 'object') return false;
      await setDoc(target, {
        uid: firebaseUser.uid,
        ownerUid: firebaseUser.uid,
        email: firebaseUser.email || credentials.email,
        workspace: normalizeWorkspace(oldWorkspace),
        schemaVersion: 2,
        migratedFrom: 'supabase',
        migratedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return true;
    } catch (error) {
      console.warn('Legacy workspace migration:', error?.message || error);
      return false;
    } finally {
      await legacyClient?.auth.signOut().catch(() => {});
    }
  }

  function stopWorkspaceListener() {
    if (unsubscribeWorkspace) unsubscribeWorkspace();
    unsubscribeWorkspace = null;
    unsubscribeAccess?.(); unsubscribeAccess = null;
    unsubscribeRevoked?.(); unsubscribeRevoked = null;
  }

  async function registerCompatibleDevice() {
    if (!user || !workspaceId) return;
    const deviceId = getClientDeviceId();
    const ref = doc(db, COLLECTION, workspaceId, 'clientDevices', deviceId);
    const existing = await getDoc(ref);
    const now = serverTimestamp();
    await setDoc(ref, {
      uid: user.uid,
      appVersion: CLIENT_COMPAT_VERSION,
      userAgent: String(globalThis.navigator?.userAgent || 'dispositivo no identificado').slice(0, 240),
      firstSeenAt: existing.exists() ? existing.data()?.firstSeenAt || now : now,
      lastSeenAt: now
    }, { merge: true });
  }

  async function activateUser(nextUser) {
    const nextId = nextUser?.uid || null;
    if ((user?.uid || null) === nextId && initialized) return;
    stopWorkspaceListener();
    clearTimeout(draftTimer);
    pendingDraftOps = [];
    sharedDraft = normalizeSharedDraft();
    user = nextUser || null;
    notifyDraft();
    workspace = createEmptyWorkspace();
    workspaceOwnerUid = null;
    notify();

    if (!user) {
      workspaceId = null;
      initialized = true;
      setStatus('Inicia sesión para cargar tus datos en la nube');
      return;
    }

    setStatus('Cargando tus datos desde Firebase');
    try {
      const revokedSnap = await getDoc(doc(db, 'revokedUsers', user.uid));
      if (revokedSnap.exists()) {
        await firebaseSignOut(auth).catch(() => {});
        user = null;
        workspaceId = null;
        initialized = true;
        setStatus('Acceso revocado por el propietario.');
        notify();
        return;
      }
      const accessRef = doc(db, 'workspaceAccess', user.uid);
      const accessSnap = await getDoc(accessRef);
      const access = accessSnap.exists() ? accessSnap.data() : {};
      const isPrimaryOwner = (user.email || '').trim().toLowerCase() === PRIMARY_OWNER_EMAIL;
      if (!accessSnap.exists() && !isPrimaryOwner) {
        user = null;
        workspaceId = null;
        workspaceOwnerUid = null;
        initialized = true;
        setStatus('Esta cuenta no tiene invitación. Solicita al propietario que te dé acceso.');
        notify();
        await firebaseSignOut(auth).catch(() => {});
        return;
      }
      workspaceId = access.workspaceId || user.uid;
      restorePendingDraft();

      const ref = workspaceRef(workspaceId);
      const existingWorkspace = await getDoc(ref);

      if (!accessSnap.exists()) {
        if (!existingWorkspace.exists() || !existingWorkspace.data()?.workspace) {
          await setDoc(ref, {
            uid: workspaceId,
            ownerUid: user.uid,
            email: user.email || '',
            workspace: createEmptyWorkspace(),
            schemaVersion: 2,
            updatedAt: serverTimestamp()
          }, { merge: true });
        }
        await setDoc(accessRef, {
          workspaceId,
          ownerUid: user.uid,
          email: user.email || '',
          role: 'owner',
          createdAt: serverTimestamp()
        });
        workspaceOwnerUid = user.uid;
      } else if ((user.email || '').trim().toLowerCase() === PRIMARY_OWNER_EMAIL) {
        // La cuenta principal recupera la propiedad del espacio existente sin
        // crear otro espacio ni tocar los datos compartidos.
        await setDoc(accessRef, {
          workspaceId,
          ownerUid: user.uid,
          email: user.email || PRIMARY_OWNER_EMAIL,
          role: 'owner',
          updatedAt: serverTimestamp()
        }, { merge: true });
        await setDoc(ref, {
          uid: workspaceId,
          ownerUid: user.uid,
          email: user.email || PRIMARY_OWNER_EMAIL,
          schemaVersion: 2,
          updatedAt: serverTimestamp()
        }, { merge: true });
        workspaceOwnerUid = user.uid;
      } else {
        workspaceOwnerUid = existingWorkspace.exists()
          ? (existingWorkspace.data()?.ownerUid || null)
          : null;
      }
    } catch (error) {
      console.error('Workspace membership:', error);
      initialized = true;
      setStatus('Conexión pendiente: verifica los permisos de acceso.');
      return;
    }

    // Registrar después de resolver workspaceId y crear/confirmar la membresía.
    // El fallo de telemetría nunca bloquea el acceso ni modifica los datos compartidos.
    try {
      await registerCompatibleDevice();
    } catch (error) {
      console.warn('Registro de dispositivo compatible:', error?.message || error);
    }

    const accessRef = doc(db, 'workspaceAccess', user.uid);
    const revokedRef = doc(db, 'revokedUsers', user.uid);
    const terminateAccess = async reason => {
      if (!user || user.uid !== nextId) return;
      clearTimeout(timer); dirty = false; workspace = createEmptyWorkspace(); workspaceId = null; workspaceOwnerUid = null; initialized = false;
      notify(); setStatus(reason);
      await firebaseSignOut(auth).catch(() => {});
    };
    unsubscribeRevoked = onSnapshot(revokedRef, snapshot => {
      if (snapshot.exists()) void terminateAccess('El propietario revocó tu acceso. La sesión se cerró.');
    }, error => console.warn('Revocation listener:', error?.message || error));
    unsubscribeAccess = onSnapshot(accessRef, snapshot => {
      if (!snapshot.exists()) void terminateAccess('Tu autorización fue retirada. La sesión se cerró.');
    }, error => console.warn('Membership listener:', error?.message || error));

    const ref = workspaceRef(workspaceId);
    await new Promise(resolve => {
      let firstSnapshot = true;
      unsubscribeWorkspace = onSnapshot(ref, async snapshot => {
        if (snapshot.exists() && snapshot.data()?.workspace) {
          workspaceOwnerUid = snapshot.data()?.ownerUid || null;
          const incoming = normalizeWorkspace(snapshot.data().workspace);
          sharedDraft = pendingDraftOps.reduce((draft, op) => applySharedDraftOperation(draft, op), normalizeSharedDraft(snapshot.data()?.activePurchaseDraft));
          notifyDraft();
          if (pendingDraftOps.length) scheduleDraftSync();
          workspace = dirty ? mergeWorkspaces(workspace, incoming) : incoming;
          if (dirty) scheduleSync();
        } else if (firstSnapshot) {
          workspace = createEmptyWorkspace();
          sharedDraft = normalizeSharedDraft();
          notifyDraft();
          try {
            await setDoc(ref, {
              uid: workspaceId,
              ownerUid: user.uid,
              email: user.email || '',
              workspace,
              schemaVersion: 2,
              updatedAt: serverTimestamp()
            }, { merge: true });
            workspaceOwnerUid = user.uid;
          } catch (error) {
            setStatus('No se pudo crear tu espacio en Firebase');
            console.error(error);
          }
        }
        firstSnapshot = false;
        initialized = true;
        notify();
        setStatus(navigator.onLine ? 'Sincronizado con Firebase' : 'Esperando conexión');
        resolve();
      }, error => {
        console.error('Firebase workspace listener:', error);
        initialized = true;
        setStatus('Error de acceso a Firebase: revisa las reglas de Firestore');
        resolve();
      });
    });
  }
  async function initialize() {
    disposed = false;
    window.addEventListener('online', retryOnReconnect);
    // En PC (navegación privada, cookies restringidas, IndexedDB bloqueado)
    // usar una alternativa en lugar de impedir el inicio de sesión.
    let authStorageReady = false;
    for (const persistence of [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence]) {
      try {
        await setPersistence(auth, persistence);
        authStorageReady = true;
        break;
      } catch (error) {
        console.warn('Almacenamiento de sesión no disponible, probando alternativa:', error?.code || error?.message);
      }
    }
    if (!authStorageReady) throw new Error('El navegador bloquea todos los mecanismos de sesión. Revisa la configuración de privacidad.');
    try { await setPersistence(memberAuth, inMemoryPersistence); }
    catch (error) { console.warn('No se pudo configurar la sesión auxiliar:', error?.message || error); }
    await new Promise(resolve => {
      let first = true;
      unsubscribeAuth = onAuthStateChanged(auth, async nextUser => {
        if (authBusy) return;
        await activateUser(nextUser);
        if (first) { first = false; resolve(); }
      }, error => {
        console.error('Firebase Auth:', error);
        setStatus('No se pudo comprobar la sesión de Firebase');
        if (first) { first = false; resolve(); }
      });
    });
    return { workspace, user, configured };
  }

  function scheduleSync() {
    if (!user || !dirty) return;
    clearTimeout(timer);
    const delay = syncFailures ? Math.min(30000, 1000 * 2 ** Math.min(syncFailures, 5)) : 450;
    timer = setTimeout(() => { void syncNow(); }, delay);
  }

  async function syncNow() {
    if (!user) return;
    if (syncing) { scheduleSync(); return; }
    syncing = true;
    const revisionAtStart = localRevision;
    setStatus('Guardando en Firebase');
    try {
      const ref = workspaceRef(workspaceId || user.uid);
      const localSnapshot = normalizeWorkspace(workspace);
      const merged = await runTransaction(db, async transaction => {
        const latest = await transaction.get(ref);
        const remote = latest.exists() ? normalizeWorkspace(latest.data()?.workspace) : createEmptyWorkspace();
        const safeMerge = mergeWorkspaces(localSnapshot, remote);
        transaction.set(ref, {
          uid: workspaceId || user.uid,
          email: user.email || '',
          workspace: safeMerge,
          schemaVersion: 2,
          updatedAt: serverTimestamp()
        }, { merge: true });
        return safeMerge;
      });
      syncFailures = 0;
      if (localRevision === revisionAtStart) {
        workspace = normalizeWorkspace(merged);
        dirty = false;
        setStatus('Sincronizado con Firebase');
      } else {
        workspace = mergeWorkspaces(workspace, merged);
        dirty = true;
        scheduleSync();
        setStatus('Guardando cambios recientes');
      }
      notify();
    } catch (error) {
      dirty = true;
      syncFailures += 1;
      setStatus(navigator.onLine ? 'Cambios pendientes: reintentando guardar' : 'Sin conexión: cambios pendientes');
      console.error('Mi Compra Firebase sync:', error?.message || error);
      scheduleSync();
    } finally {
      syncing = false;
    }
  }

  async function signIn(email, password) {
    authBusy = true;
    pendingCredentials = { email, password };
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      await migrateLegacyWorkspace(credential.user, pendingCredentials);
      await activateUser(credential.user);
      return credential.user;
    } finally {
      pendingCredentials = null;
      authBusy = false;
    }
  }

  async function createAccessUser(email) {
    const activeUser = auth.currentUser || user;
    if (!activeUser) {
      throw new Error('No se detectó una sesión activa. Vuelve a cargar la aplicación e inténtalo nuevamente.');
    }

    // Resuelve el espacio desde la membresía persistida; workspaceId puede no estar
    // listo todavía cuando el usuario abre directamente el panel de invitaciones.
    const accessSnap = await getDoc(doc(db, 'workspaceAccess', activeUser.uid));
    const access = accessSnap.exists() ? accessSnap.data() : {};
    const targetWorkspaceId = access.workspaceId || workspaceId || activeUser.uid;
    if (!targetWorkspaceId) {
      throw new Error('No se pudo identificar el espacio de trabajo de esta sesión.');
    }

    const workspaceSnap = await getDoc(workspaceRef(targetWorkspaceId));
    const workspaceData = workspaceSnap.exists() ? workspaceSnap.data() : {};
    const isOwner = workspaceData.ownerUid === activeUser.uid;
    if (!isOwner) {
      throw new Error('La cuenta activa no figura como propietaria de este espacio. No necesitas cambiar de sesión: hay que corregir la asignación de propietario en los permisos del espacio.');
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) throw new Error('Escribe el correo electrónico de la persona que recibirá la invitación.');

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@$%*-_';
    const randomBytes = new Uint8Array(48);
    if (!globalThis.crypto?.getRandomValues) throw new Error('No se pudo generar una clave segura para preparar la invitación.');
    globalThis.crypto.getRandomValues(randomBytes);
    const bootstrapPassword = Array.from(randomBytes, byte => alphabet[byte % alphabet.length]).join('') + 'aA1!';

    let credential = null;
    let accessCreated = false;
    try {
      // Si el propietario revocó antes a esta persona, reutiliza su UID de Firebase
      // Auth. No se intenta crear una segunda cuenta para el mismo correo.
      const revokedQuery = query(collection(db, 'revokedUsers'), where('workspaceId', '==', targetWorkspaceId));
      const revokedSnapshot = await getDocs(revokedQuery);
      const previousRevocation = revokedSnapshot.docs.find(row =>
        String(row.data()?.email || '').trim().toLowerCase() === normalizedEmail
      );

      auth.languageCode = 'es';
      if (previousRevocation) {
        const restoredUid = previousRevocation.id;
        await sendPasswordResetEmail(auth, normalizedEmail, {
          url: 'https://mi-compra-d9717.web.app/'
        });
        await setDoc(doc(db, 'workspaceAccess', restoredUid), {
          workspaceId: targetWorkspaceId, ownerUid: activeUser.uid, email: normalizedEmail,
          role: 'member', reactivatedAt: serverTimestamp(), createdAt: previousRevocation.data()?.createdAt || serverTimestamp()
        });
        await deleteDoc(previousRevocation.ref);
        return { uid: restoredUid, email: normalizedEmail, reactivated: true };
      }

      credential = await createUserWithEmailAndPassword(memberAuth, normalizedEmail, bootstrapPassword);
      const memberAccessRef = doc(db, 'workspaceAccess', credential.user.uid);
      await setDoc(memberAccessRef, {
        workspaceId: targetWorkspaceId, ownerUid: activeUser.uid, email: normalizedEmail, role: 'member', createdAt: serverTimestamp()
      });
      accessCreated = true;
      await sendPasswordResetEmail(auth, normalizedEmail, {
        url: 'https://mi-compra-d9717.web.app/'
      });
      return { uid: credential.user.uid, email: normalizedEmail, reactivated: false };
    } catch (error) {
      if (credential?.user) {
        if (accessCreated) {
          await deleteDoc(doc(db, 'workspaceAccess', credential.user.uid)).catch(() => {});
        }
        await deleteUser(credential.user).catch(() => {});
      }
      if (error?.code === 'auth/email-already-in-use') {
        throw new Error('Ese correo ya tiene una cuenta activa. Si fue revocada anteriormente, verifica que siga registrada en la lista de accesos revocados del espacio.');
      }
      if (error?.code === 'auth/unauthorized-continue-uri' || error?.code === 'auth/invalid-continue-uri') {
        throw new Error('Firebase no tiene autorizado el enlace de regreso a Mi Compra para enviar la invitación.');
      }
      if (error?.code === 'permission-denied' || error?.code === 'firestore/permission-denied') {
        throw new Error('Firebase bloqueó la asignación de acceso. Hay que publicar las reglas de Firestore antes de invitar usuarios.');
      }
      throw error;
    } finally {
      await firebaseSignOut(memberAuth).catch(() => {});
    }
  }


  function stableJson(value) {
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
    return JSON.stringify(value);
  }

  async function migrateWorkspaceToRecords(onProgress = () => {}) {
    if (!user || workspaceOwnerUid !== user.uid) throw new Error('Solo la cuenta propietaria puede ejecutar la migración.');
    if (syncing) throw new Error('Espera a que termine la sincronización actual e inténtalo de nuevo.');
    if (dirty) {
      clearTimeout(timer);
      await syncNow();
      if (dirty) throw new Error('Hay cambios pendientes que todavía no se han confirmado en Firebase. No se inició la migración.');
    }

    const targetWorkspaceId = workspaceId || user.uid;
    const sourceRef = workspaceRef(targetWorkspaceId);
    const sourceSnapshot = await getDoc(sourceRef);
    if (!sourceSnapshot.exists() || !sourceSnapshot.data()?.workspace) throw new Error('No se encontró el espacio original en Firebase.');
    const originalWorkspace = sourceSnapshot.data().workspace;
    const groups = ['products', 'stores', 'lists', 'purchases', 'inventory', 'movements', 'expenses', 'budgets', 'activity'];
    const records = [];
    for (const group of groups) {
      const rows = Array.isArray(originalWorkspace[group]) ? originalWorkspace[group] : [];
      const used = new Set();
      rows.forEach((row, index) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Se encontró un registro inválido en ' + group + '. No se modificó el origen.');
        const rawId = String(row.id || '').trim();
        const baseId = rawId || ('legacy_' + index);
        let recordId = baseId;
        if (used.has(recordId)) recordId = baseId + '__duplicate_' + index;
        used.add(recordId);
        records.push({
          key: group + '__' + encodeURIComponent(recordId),
          type: group,
          recordId,
          data: rawId ? row : { ...row, id: recordId }
        });
      });
    }
    records.push({ key: '__profile', type: 'profile', recordId: 'profile', data: originalWorkspace.profile || {} });
    records.push({ key: '__deletedRecords', type: 'deletedRecords', recordId: 'deletedRecords', data: originalWorkspace.deletedRecords || {} });

    const recordsRef = collection(db, COLLECTION, targetWorkspaceId, 'records');
    const batchSize = 350;
    const expectedKeys = new Set(records.map(record => record.key));
    const priorCopy = await getDocs(recordsRef);
    const obsoleteDocs = priorCopy.docs.filter(item => !expectedKeys.has(item.id) && !item.data()?.migrationObsolete);
    for (let offset = 0; offset < obsoleteDocs.length; offset += batchSize) {
      const batch = writeBatch(db);
      obsoleteDocs.slice(offset, offset + batchSize).forEach(item => {
        batch.set(item.ref, { ...item.data(), migrationObsolete: true, obsoleteAt: new Date().toISOString() });
      });
      await batch.commit();
    }
    for (let offset = 0; offset < records.length; offset += batchSize) {
      const batch = writeBatch(db);
      const part = records.slice(offset, offset + batchSize);
      for (const record of part) {
        batch.set(doc(recordsRef, record.key), {
          type: record.type,
          recordId: record.recordId,
          data: record.data,
          sourceSchemaVersion: 2,
          migratedFrom: 'workspace-map-v2'
        });
      }
      await batch.commit();
      onProgress({ completed: Math.min(offset + part.length, records.length), total: records.length });
    }

    const copied = await getDocs(recordsRef);
    const activeCopied = copied.docs.filter(item => !item.data()?.migrationObsolete);
    if (activeCopied.length !== records.length) {
      throw new Error('La verificación detectó diferencias: se esperaban ' + records.length + ' registros activos y se encontraron ' + activeCopied.length + '. El origen permanece intacto; puedes volver a ejecutar la copia.');
    }
    const copiedById = new Map(activeCopied.map(item => [item.id, item.data()]));
    for (const record of records) {
      const target = copiedById.get(record.key);
      if (!target || target.type !== record.type || target.recordId !== record.recordId || stableJson(target.data) !== stableJson(record.data)) {
        throw new Error('La verificación de integridad falló en ' + record.type + ' (' + record.recordId + '). El origen permanece intacto; puedes volver a ejecutar la copia.');
      }
    }

    // Commit the verification marker only if the legacy source is unchanged at
    // transaction commit time. Firestore retries this read/write transaction if
    // an older client writes to the legacy document concurrently.
    const verifiedAt = new Date().toISOString();
    const migrationRef = doc(db, COLLECTION, targetWorkspaceId, 'migrations', 'workspace-map-v2');
    const countsByType = groups.reduce((result, group) => {
      result[group] = records.filter(record => record.type === group).length;
      return result;
    }, { profile: 1, deletedRecords: 1 });
    await runTransaction(db, async transaction => {
      const current = await transaction.get(sourceRef);
      const currentWorkspace = current.exists() ? current.data()?.workspace : null;
      if (!currentWorkspace || stableJson(currentWorkspace) !== stableJson(originalWorkspace)) {
        throw new Error('El espacio original cambió durante la migración. La copia no se marcó como verificada; vuelve a ejecutarla.');
      }
      transaction.set(migrationRef, {
        migrationId: 'workspace-map-v2',
        status: 'copied_and_verified',
        sourceSchemaVersion: 2,
        targetSchemaVersion: 3,
        recordCount: records.length,
        countsByType,
        verifiedAt,
        verifiedBy: user.uid,
        sourceUpdatedAt: timestampToIso(current.data()?.updatedAt),
        note: 'Instantánea verificada transaccionalmente. El documento original continúa siendo la fuente activa; cualquier escritura legacy posterior requiere una nueva copia antes de activar records.'
      });
    });
    return { recordCount: records.length, verifiedAt, status: 'copied_and_verified' };
  }

  async function listClientDevices() {
    if (!user || workspaceOwnerUid !== user.uid) throw new Error('Solo el propietario puede consultar los dispositivos.');
    const devicesQuery = query(collection(db, COLLECTION, workspaceId || user.uid, 'clientDevices'));
    const snapshot = await getDocs(devicesQuery);
    return snapshot.docs.map(row => {
      const data = row.data();
      return {
        deviceId: row.id,
        uid: data.uid || '',
        appVersion: data.appVersion || 'versión no identificada',
        userAgent: data.userAgent || 'Dispositivo no identificado',
        firstSeenAt: timestampToIso(data.firstSeenAt),
        lastSeenAt: timestampToIso(data.lastSeenAt)
      };
    }).sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
  }

  async function listAccessUsers() {
    if (!user || workspaceOwnerUid !== user.uid) throw new Error('Solo el propietario puede consultar los usuarios autorizados.');
    const accessQuery = query(collection(db, 'workspaceAccess'), where('workspaceId', '==', workspaceId || user.uid));
    const snapshot = await getDocs(accessQuery);
    return snapshot.docs.map(row => ({ uid: row.id, ...row.data() }))
      .filter(row => row.uid !== user.uid)
      .sort((a, b) => String(a.email || '').localeCompare(String(b.email || '')));
  }

  async function revokeAccessUser(uid) {
    if (!user || workspaceOwnerUid !== user.uid) throw new Error('Solo el propietario puede revocar accesos.');
    if (!uid || uid === user.uid) throw new Error('No puedes revocar la cuenta propietaria.');
    const memberRef = doc(db, 'workspaceAccess', uid);
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists() || memberSnap.data()?.workspaceId !== (workspaceId || user.uid)) {
      throw new Error('El usuario no pertenece a este espacio.');
    }
    await setDoc(doc(db, 'revokedUsers', uid), {
      uid, workspaceId: workspaceId || user.uid, email: memberSnap.data()?.email || '',
      revokedBy: user.uid, revokedAt: serverTimestamp()
    });
    await deleteDoc(memberRef);
    return { uid, email: memberSnap.data()?.email || '' };
  }

  async function signOut() {
    clearTimeout(timer);
    syncFailures = 0;
    await firebaseSignOut(auth);
    workspaceId = null;
    workspaceOwnerUid = null;
    await activateUser(null);
  }

  async function resetPassword(email) {
    await sendPasswordResetEmail(auth, email);
  }

  async function resetWorkspace() {
    if (!user) throw new Error('Inicia sesión para borrar los datos guardados en la nube.');
    if (workspaceOwnerUid !== user.uid) throw new Error('Solo la cuenta propietaria puede restablecer y borrar los datos compartidos.');
    clearTimeout(timer);
    const ref = workspaceRef(workspaceId || user.uid);
    const now = new Date().toISOString();
    const cleared = await runTransaction(db, async transaction => {
      const latest = await transaction.get(ref);
      const remote = normalizeWorkspace(latest.data()?.workspace || createEmptyWorkspace());
      const empty = createEmptyWorkspace();
      empty.deletedRecords = { ...remote.deletedRecords };
      const groups = ['products', 'stores', 'lists', 'purchases', 'inventory', 'movements', 'expenses', 'budgets', 'activity'];
      for (const group of groups) for (const row of remote[group]) empty.deletedRecords[group + ':' + row.id] = { deletedAt: now };
      for (const list of remote.lists) for (const item of list.items || []) empty.deletedRecords['listItems:' + list.id + ':' + item.id] = { deletedAt: now };
      const result = mergeWorkspaces(empty, remote);
      transaction.set(ref, { uid: workspaceId || user.uid, ownerUid: workspaceOwnerUid, email: user.email || '', workspace: result, activePurchaseDraft: { id: '', items: [], updatedAt: now }, schemaVersion: 2, updatedAt: serverTimestamp() }, { merge: true });
      return result;
    });
    workspace = normalizeWorkspace(cleared);
    sharedDraft = normalizeSharedDraft();
    pendingDraftOps = [];
    persistPendingDraft();
    notifyDraft();
    dirty = false; localRevision += 1;
    notify();
    setStatus('Sincronizado con Firebase');
  }

  function receiptCollection() {
    if (!user || !workspaceId) throw new Error('Debes iniciar sesión para acceder a los comprobantes.');
    return collection(db, COLLECTION, workspaceId, 'receiptFiles');
  }

  async function listPurchaseReceipts(purchaseId) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para ver los comprobantes.');
    if (!purchaseId) return [];
    const results = await getDocs(query(receiptCollection(), where('purchaseId', '==', purchaseId)));
    return results.docs.map(snapshot => ({
      id: snapshot.id,
      name: snapshot.data().name,
      mimeType: snapshot.data().mimeType,
      size: snapshot.data().size,
      uploadedByEmail: snapshot.data().uploadedByEmail || '',
      sha256: snapshot.data().sha256 || '',
      uploadedAt: snapshot.data().uploadedAt || '',
      purchaseId: snapshot.data().purchaseId
    })).sort((left, right) => String(right.uploadedAt).localeCompare(String(left.uploadedAt)));
  }

  async function attachPurchaseReceipt(purchaseId, file) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para adjuntar una factura.');
    if (!file || typeof file.arrayBuffer !== 'function') throw new Error('Selecciona una foto o un archivo válido.');
    // Límite local ANTES de leer archivos grandes del dispositivo.
    if (file.size > MAX_RECEIPT_BYTES) throw new Error('El archivo supera 3 MB. Comprime el PDF o la foto antes de adjuntarlo.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const verified = validateReceiptFile(file.name, bytes);
    const purchaseSnapshot = await getDocFromServer(workspaceRef(workspaceId));
    if (!purchaseSnapshot.exists() || !canAttachToPurchase(purchaseSnapshot.data()?.workspace, purchaseId)) {
      throw new Error('La compra ya no está finalizada o fue eliminada desde otro dispositivo.');
    }
    const digest = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)))
      .map(n => n.toString(16).padStart(2, '0')).join('');
    const existing = await listPurchaseReceipts(purchaseId);
    // Bloquear copias idénticas aunque tengan distinto nombre.
    if (existing.some(row => row.sha256 === digest)) {
      throw new Error('Esta factura ya está adjunta a la compra. No se creó otra copia.');
    }
    if (groupDistinctReceipts(existing).unique.length >= MAX_RECEIPTS_PER_PURCHASE) {
      throw new Error('La compra ya tiene 5 comprobantes diferentes. No se sobrescribió ninguno.');
    }
    const parts = encodeReceiptParts(bytes);
    const receiptId = await deterministicReceiptId(purchaseId, digest);
    const receiptRef = doc(receiptCollection(), receiptId);
    // Protección interdispositivo: el nombre del documento depende del archivo
    // y de la compra, nunca de un ID aleatorio. El servidor deniega updates.
    const alreadyStored = await getDocFromServer(receiptRef);
    if (alreadyStored.exists()) {
      throw new Error('Esta factura ya está adjunta a la compra. No se creó otra copia.');
    }
    const createdAt = new Date().toISOString();
    const batch = writeBatch(db);
    batch.set(receiptRef, {
      purchaseId,
      name: verified.name,
      mimeType: verified.mimeType,
      size: verified.size,
      partCount: parts.length,
      sha256: digest,
      uploadedByUid: user.uid,
      uploadedByEmail: user.email || '',
      uploadedAt: createdAt
    });
    parts.forEach((part, index) => {
      batch.set(doc(receiptRef, 'parts', String(index).padStart(3, '0')), {
        data: part, index, uploadedByUid: user.uid
      });
    });
    // Metadatos y TODOS los fragmentos en una única escritura atómica:
    // o queda la factura completa, o no se guarda nada.
    try {
      await batch.commit();
    } catch (error) {
      // La misma factura pudo haberse subido simultáneamente desde otro
      // teléfono/PC entre la consulta y el commit: entonces Firestore rechaza
      // el overwrite; informar duplicado en vez de un error de permisos.
      if (error?.code === 'permission-denied' || error?.code === 'already-exists') {
        try {
          const concurrent = await getDocFromServer(receiptRef);
          if (concurrent.exists() && concurrent.data()?.purchaseId === purchaseId && concurrent.data()?.sha256 === digest) {
            throw new Error('Esta factura ya está adjunta a la compra desde otro dispositivo. No se creó otra copia.');
          }
        } catch (lookupError) {
          if (lookupError.message?.includes('No se creó otra copia')) throw lookupError;
        }
      }
      throw error;
    }
    return { id: receiptId, name: verified.name, size: verified.size, mimeType: verified.mimeType };
  }

  async function loadPurchaseReceipt(receiptId, purchaseId) {
    if (!user || !workspaceId) throw new Error('Inicia sesión para abrir un comprobante.');
    if (!receiptId || !purchaseId) throw new Error('Comprobante no identificado.');
    const receiptRef = doc(receiptCollection(), receiptId);
    const receipt = await getDocFromServer(receiptRef);
    if (!receipt.exists() || receipt.data()?.purchaseId !== purchaseId) {
      throw new Error('No se encontró ese comprobante en la compra solicitada.');
    }
    const metadata = receipt.data();
    const chunks = await getDocs(collection(receiptRef, 'parts'));
    const parts = chunks.docs.sort((a, b) => a.id.localeCompare(b.id));
    if (parts.length !== metadata.partCount ||
        parts.some((row, index) => row.id !== String(index).padStart(3, '0') || row.data().index !== index)) {
      throw new Error('El comprobante está incompleto. No se descargará un archivo dañado.');
    }
    const bytes = decodeReceiptParts(parts.map(row => row.data().data));
    if (bytes.byteLength !== metadata.size) throw new Error('El tamaño de la factura no coincide con el original.');
    const actualHash = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)))
      .map(n => n.toString(16).padStart(2, '0')).join('');
    if (actualHash !== metadata.sha256) throw new Error('La comprobación de integridad del archivo falló.');
    return { bytes, name: metadata.name, mimeType: metadata.mimeType };
  }

  async function deletePurchaseReceipt(receiptId, purchaseId) {
    if (!user || !workspaceId || workspaceOwnerUid !== user.uid) {
      throw new Error('Solo el propietario puede retirar comprobantes de una compra.');
    }
    const receiptRef = doc(receiptCollection(), receiptId);
    const metadata = await getDocFromServer(receiptRef);
    if (!metadata.exists() || metadata.data().purchaseId !== purchaseId) {
      throw new Error('La factura ya no está disponible.');
    }
    const rows = await getDocs(collection(receiptRef, 'parts'));
    const batch = writeBatch(db);
    for (const row of rows.docs) batch.delete(row.ref);
    batch.delete(receiptRef);
    await batch.commit();
  }

  async function exportBackup() {
    if (!user || !workspaceId) throw new Error('Inicia sesión para descargar una copia.');
    if (dirty || syncing || pendingDraftOps.length || draftSyncing) {
      throw new Error('Hay cambios aún por sincronizar. Espera a que se guarden antes de descargar el respaldo.');
    }
    // Solo lectura de la última versión confirmada en el servidor.
    const snapshot = await getDocFromServer(workspaceRef(workspaceId));
    if (!snapshot.exists() || !snapshot.data()?.workspace) {
      throw new Error('No se encontró el espacio compartido en Firebase.');
    }
    return createWorkspaceBackup({
      workspace: snapshot.data().workspace,
      activePurchaseDraft: snapshot.data().activePurchaseDraft,
      workspaceId
    });
  }

  async function restoreBackup(backup) {
    if (!user) throw new Error('Inicia sesión para restaurar una copia de seguridad.');
    if (workspaceOwnerUid !== user.uid) throw new Error('Solo la cuenta propietaria puede restaurar copias de seguridad.');
    validateWorkspaceBackup(backup, workspaceId);
    if (dirty || syncing || pendingDraftOps.length || draftSyncing) {
      throw new Error('Hay cambios pendientes. Espera a sincronizar antes de restaurar.');
    }
    const restored = normalizeWorkspace(backup.workspace);
    const restoreEventId = createId('act_restore');
    const result = await runTransaction(db, async transaction => {
      const ref = workspaceRef(workspaceId);
      const latest = await transaction.get(ref);
      if (!latest.exists() || latest.data()?.ownerUid !== user.uid) {
        throw new Error('No se pudo confirmar la propiedad del espacio compartido.');
      }
      const remote = normalizeWorkspace(latest.data()?.workspace);
      const merged = mergeWorkspaces(restored, remote);
      merged.activity.unshift({
        id: restoreEventId,
        module: 'Configuración',
        action: 'Respaldo restaurado',
        description: 'El propietario combinó un respaldo con los datos actuales.',
        createdAt: new Date().toISOString()
      });
      const recovered = normalizeWorkspace(merged);
      const remoteDraft = normalizeSharedDraft(latest.data()?.activePurchaseDraft);
      const recoverDraft = shouldRecoverBackupDraft(backup.activePurchaseDraft, remoteDraft);
      const changes = {
        workspace: recovered,
        schemaVersion: 2,
        updatedAt: serverTimestamp()
      };
      // Jamás reemplazar una compra activa ni resucitar una compra cerrada.
      if (recoverDraft) changes.activePurchaseDraft = normalizeSharedDraft(backup.activePurchaseDraft);
      transaction.set(ref, changes, { merge: true });
      return { workspace: recovered, draft: recoverDraft ? changes.activePurchaseDraft : remoteDraft, draftRecovered: recoverDraft };
    });
    if (!dirty) {
      workspace = result.workspace;
      notify();
      setStatus('Sincronizado con Firebase');
    } else {
      // Si hubo una edición local mientras corría la transacción, conservarla.
      workspace = mergeWorkspaces(workspace, result.workspace);
      scheduleSync();
    }
    if (!pendingDraftOps.length) {
      sharedDraft = result.draft;
      notifyDraft();
    }
    return result;
  }

  function save(next) {
    if (!user) {
      setStatus('Inicia sesión: los datos solo se guardan en la nube');
      return;
    }
    const previous = normalizeWorkspace(workspace);
    const incoming = normalizeWorkspace(next);
    const now = new Date().toISOString();
    const collections = ['products', 'stores', 'lists', 'purchases', 'inventory', 'movements', 'expenses', 'budgets', 'activity'];
    incoming.deletedRecords = { ...previous.deletedRecords, ...incoming.deletedRecords };
    for (const collectionName of collections) {
      const nextIds = new Set(incoming[collectionName].map(row => row.id));
      for (const row of previous[collectionName]) if (!nextIds.has(row.id)) incoming.deletedRecords[collectionName + ':' + row.id] = { deletedAt: now };
    }
    for (const oldList of previous.lists) {
      const newList = incoming.lists.find(row => row.id === oldList.id);
      const nextItemIds = new Set((newList?.items || []).map(row => row.id));
      for (const item of oldList.items || []) if (!nextItemIds.has(item.id)) incoming.deletedRecords['listItems:' + oldList.id + ':' + item.id] = { deletedAt: now };
    }
    workspace = normalizeWorkspace(incoming);
    syncFailures = 0;
    dirty = true;
    localRevision += 1;
    notify();
    scheduleSync();
  }

  function dispose() {
    disposed = true;
    window.removeEventListener('online', retryOnReconnect);
    clearTimeout(timer);
    clearTimeout(draftTimer);
    stopWorkspaceListener();
    unsubscribeAuth?.();
  }

  return {
    initialize, save, signIn, signOut, resetPassword, resetWorkspace, exportBackup, restoreBackup, createAccessUser, listAccessUsers, listClientDevices, migrateWorkspaceToRecords, revokeAccessUser, dispose,
    listPurchaseReceipts, attachPurchaseReceipt, loadPurchaseReceipt, deletePurchaseReceipt,
    getSharedDraft: () => normalizeSharedDraft(sharedDraft), replaceSharedDraft, addSharedDraftLine, patchSharedDraftLine, removeSharedDraftLine, confirmSharedPurchase, flushDraft, changeSavedPurchase,
    isWorkspaceOwner: () => Boolean(user && workspaceOwnerUid === user.uid),
    getState: () => workspace,
    getUser: () => user,
    getStatus: () => status,
    isConfigured: configured
  };
}