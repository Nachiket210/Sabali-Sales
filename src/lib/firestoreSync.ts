import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getApp, getApps, initializeApp } from 'firebase/app';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, apiFetch } from './firebase';
import type {
  AlertSettings,
  BootstrapResponse,
  ClientSummary,
  Lead,
  LeadAlert,
  TeamMember,
} from '../types/sabali';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function emailToKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission error on missing test doc still confirms connectivity
    return true;
  }
}

export async function listAccessibleClientIdsFromFirestore(
  userEmail: string,
  isPlatformAdmin: boolean,
): Promise<string[]> {
  if (!auth.currentUser) return [];
  if (isPlatformAdmin) {
    const path = 'clients';
    try {
      const snap = await getDocs(query(collection(db, path), limit(50)));
      return snap.docs.map((d) => d.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  } else {
    const key = emailToKey(userEmail);
    const path = `userWorkspaces/${key}`;
    try {
      const snap = await getDoc(doc(db, 'userWorkspaces', key));
      if (!snap.exists()) return [];
      const data = snap.data() as { clientIds?: unknown };
      return Array.isArray(data.clientIds)
        ? data.clientIds.filter((id): id is string => typeof id === 'string')
        : [];
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
}

export async function persistClientWorkspaceMeta(
  client: ClientSummary,
  ownerUid: string,
  isExisting = false,
): Promise<void> {
  if (!auth.currentUser) return;
  const now = new Date().toISOString();
  const path = `clients/${client.id}`;
  try {
    if (isExisting) {
      await setDoc(
        doc(db, 'clients', client.id),
        stripUndefined({
          id: client.id,
          name: client.name.slice(0, 120) || client.id,
          industry: (client.industry || '').slice(0, 120),
          baseCity: (client.baseCity || '').slice(0, 120),
          ownerUid,
          isDefault: Boolean(client.isDefault),
          leadCount: client.leadCount ?? 0,
          aiActive: Boolean(client.aiActive),
          whatsappVerified: Boolean(client.whatsappVerified),
          createdAt: client.createdAt || now,
          updatedAt: now,
        }),
        { merge: true },
      );
    } else {
      await setDoc(
        doc(db, 'clients', client.id),
        stripUndefined({
          id: client.id,
          name: client.name.slice(0, 120) || client.id,
          industry: (client.industry || '').slice(0, 120),
          baseCity: (client.baseCity || '').slice(0, 120),
          ownerUid,
          isDefault: Boolean(client.isDefault),
          leadCount: client.leadCount ?? 0,
          aiActive: Boolean(client.aiActive),
          whatsappVerified: Boolean(client.whatsappVerified),
          createdAt: client.createdAt || now,
          updatedAt: now,
        }),
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteClientFromFirestore(clientId: string): Promise<void> {
  if (!auth.currentUser || clientId === 'sabali') return;
  const path = `clients/${clientId}`;
  try {
    await deleteDoc(doc(db, 'clients', clientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

type SectionName =
  | 'businessProfile'
  | 'packages'
  | 'media'
  | 'aiPersonality'
  | 'calendarSettings'
  | 'followUpConfig'
  | 'whatsappPublic'
  | 'sheetSync'
  | 'alertSettings';

export async function persistClientSection(
  clientId: string,
  section: SectionName,
  value: unknown,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `clients/${clientId}/state/${section}`;
  const mapValue = Array.isArray(value)
    ? { items: stripUndefined(value) }
    : stripUndefined((value ?? {}) as Record<string, unknown>);
  try {
    await setDoc(doc(db, 'clients', clientId, 'state', section), {
      section,
      data: mapValue,
      updatedAt: new Date().toISOString(),
      updatedByUid: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistLeadToFirestore(clientId: string, lead: Lead): Promise<void> {
  if (!auth.currentUser) return;
  const path = `clients/${clientId}/leads/${lead.id}`;
  try {
    await setDoc(
      doc(db, 'clients', clientId, 'leads', lead.id),
      stripUndefined({
        ...lead,
        clientId,
        updatedAt: lead.updatedAt || new Date().toISOString(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLeadFromFirestore(clientId: string, leadId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `clients/${clientId}/leads/${leadId}`;
  try {
    await deleteDoc(doc(db, 'clients', clientId, 'leads', leadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function persistAlertToFirestore(clientId: string, alert: LeadAlert): Promise<void> {
  if (!auth.currentUser) return;
  const path = `clients/${clientId}/alerts/${alert.id}`;
  try {
    await setDoc(
      doc(db, 'clients', clientId, 'alerts', alert.id),
      stripUndefined({
        id: alert.id,
        clientId,
        leadId: alert.leadId,
        leadName: (alert.leadName || '').slice(0, 160),
        phone: (alert.phone || '').slice(0, 40),
        reason: (alert.reason || 'alert').slice(0, 120),
        summary: (alert.summary || '').slice(0, 300),
        resolved: Boolean(alert.resolved),
        resolvedBy: alert.resolvedBy ?? null,
        resolvedAt: alert.resolvedAt ?? null,
        createdAt: alert.createdAt || new Date().toISOString(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistMembersToFirestore(
  clientId: string,
  members: TeamMember[],
  isPlatformAdmin: boolean,
): Promise<void> {
  if (!auth.currentUser) return;
  const now = new Date().toISOString();
  const path = `clients/${clientId}/members`;
  try {
    const batch = writeBatch(db);
    for (const m of members) {
      const key = emailToKey(m.email);
      batch.set(
        doc(db, 'clients', clientId, 'members', key),
        stripUndefined({
          id: key,
          clientId,
          email: m.email.trim().toLowerCase(),
          name: (m.name || '').slice(0, 120),
          role: m.role === 'admin' ? 'admin' : 'sales',
          active: Boolean(m.active),
          createdAt: m.createdAt || now,
          updatedAt: now,
        }),
      );
    }
    await batch.commit();

    // Update userWorkspaces index when platform admin modifies membership
    if (isPlatformAdmin) {
      for (const m of members) {
        const key = emailToKey(m.email);
        const ref = doc(db, 'userWorkspaces', key);
        const existing = await getDoc(ref);
        const currentIds =
          existing.exists() && Array.isArray(existing.data()?.['clientIds'])
            ? (existing.data()['clientIds'] as string[])
            : [];
        const nextSet = new Set(currentIds);
        if (m.active) {
          nextSet.add(clientId);
        } else {
          nextSet.delete(clientId);
        }
        await setDoc(ref, {
          email: m.email.trim().toLowerCase(),
          clientIds: Array.from(nextSet).slice(0, 50),
          updatedAt: now,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistBootstrapSnapshotToFirestore(data: BootstrapResponse): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const clientId = data.client.id;
  try {
    if (data.currentUser.role === 'admin') {
      const existingDoc = await getDoc(doc(db, 'clients', clientId));
      await persistClientWorkspaceMeta(data.client, uid, existingDoc.exists());
      await persistMembersToFirestore(clientId, data.team, data.isPlatformAdmin);
      await persistClientSection(clientId, 'businessProfile', data.businessProfile);
      await persistClientSection(clientId, 'packages', data.packages);
      await persistClientSection(clientId, 'media', data.media);
      await persistClientSection(clientId, 'aiPersonality', data.aiPersonality);
      await persistClientSection(clientId, 'calendarSettings', data.calendarSettings);
      await persistClientSection(clientId, 'followUpConfig', data.followUpConfig);
      await persistClientSection(clientId, 'alertSettings', data.alertSettings);
    }
    await persistClientSection(clientId, 'sheetSync', data.sheetSync);

    // Sync leads (capped batch of 100 most recent for quota safety)
    const leadsSlice = data.leads.slice(0, 100);
    if (leadsSlice.length > 0) {
      const batch = writeBatch(db);
      for (const lead of leadsSlice) {
        batch.set(
          doc(db, 'clients', clientId, 'leads', lead.id),
          stripUndefined({
            ...lead,
            clientId,
            updatedAt: lead.updatedAt || new Date().toISOString(),
          }),
        );
      }
      await batch.commit();
    }
    const alertsSlice = data.alerts.slice(0, 50);
    if (alertsSlice.length > 0) {
      const batch = writeBatch(db);
      for (const alert of alertsSlice) {
        batch.set(
          doc(db, 'clients', clientId, 'alerts', alert.id),
          stripUndefined({
            id: alert.id,
            clientId,
            leadId: alert.leadId,
            leadName: (alert.leadName || '').slice(0, 160),
            phone: (alert.phone || '').slice(0, 40),
            reason: (alert.reason || 'alert').slice(0, 120),
            summary: (alert.summary || '').slice(0, 300),
            resolved: Boolean(alert.resolved),
            resolvedBy: alert.resolvedBy ?? null,
            resolvedAt: alert.resolvedAt ?? null,
            createdAt: alert.createdAt || new Date().toISOString(),
          }),
        );
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('Firestore background snapshot sync skipped:', err);
  }
}

export async function hydrateServerWorkspaceFromFirestore(clientId: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  try {
    const stateSnap = await getDocs(query(collection(db, 'clients', clientId, 'state'), limit(20)));
    if (stateSnap.empty) return false;

    const payload: Record<string, unknown> = {};
    for (const d of stateSnap.docs) {
      const entry = d.data() as { section?: string; data?: Record<string, unknown> };
      if (!entry.section || !entry.data) continue;
      if (entry.section === 'packages' || entry.section === 'media') {
        payload[entry.section] = Array.isArray(entry.data['items']) ? entry.data['items'] : [];
      } else {
        payload[entry.section] = entry.data;
      }
    }

    const [leadsSnap, alertsSnap, membersSnap] = await Promise.all([
      getDocs(query(collection(db, 'clients', clientId, 'leads'), limit(200))),
      getDocs(query(collection(db, 'clients', clientId, 'alerts'), limit(100))),
      getDocs(query(collection(db, 'clients', clientId, 'members'), limit(50))),
    ]);

    payload['leads'] = leadsSnap.docs.map((d) => d.data() as Lead);
    payload['alerts'] = alertsSnap.docs.map((d) => d.data() as LeadAlert);
    payload['team'] = membersSnap.docs.map((d) => d.data() as TeamMember);

    await apiFetch(
      '/api/sync/hydrate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { clientId },
    );
    return true;
  } catch (err) {
    console.warn('Could not hydrate server from Firestore:', err);
    return false;
  }
}

export async function saveAlertSettingsToFirestore(
  clientId: string,
  settings: AlertSettings,
): Promise<void> {
  await persistClientSection(clientId, 'alertSettings', settings);
}
