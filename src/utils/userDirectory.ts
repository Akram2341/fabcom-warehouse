import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppUser, UserRole } from '../types/warehouse';
import { normalizeText, resolveEmailFromUsername } from './warehouseLogic';

const COLLECTION = 'app_users';

// Verbatim constraints mirrored from firebase-blueprint.json
export const CLOUD_USER_CONSTRAINTS = {
  idMaxLength: 64,
  idPattern: /^[a-z0-9_\-]+$/,
  usernameMaxLength: 80,
  passwordHashMinLength: 8,
  passwordHashMaxLength: 128,
  passwordHashPattern: /^[a-z0-9_]+$/,
  createdByMaxLength: 80,
  listLimit: 100,
} as const;

export function userDocIdFromUsername(rawUsername: string): string {
  const normalized = normalizeText(rawUsername)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, CLOUD_USER_CONSTRAINTS.idMaxLength);
  if (
    normalized === 'akram' ||
    normalized === 'akram_mazzal' ||
    normalized === 'akram_mzzal' ||
    normalized === 'akramakrnu_gmail_com'
  ) {
    return 'akram_mazzal';
  }
  return normalized || 'user';
}

function toIsoString(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function mapDocToAppUser(docId: string, data: Record<string, unknown>): AppUser | null {
  const username = typeof data.username === 'string' ? data.username.trim().toUpperCase() : '';
  const passwordHash = typeof data.passwordHash === 'string' ? data.passwordHash.trim() : '';
  if (!username || !passwordHash) return null;
  const role: UserRole = data.role === 'admin' ? 'admin' : 'user';
  return {
    id: docId,
    username,
    email: resolveEmailFromUsername(username),
    role,
    passwordHash,
    isPrimary: Boolean(data.isPrimary),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function fetchCloudUserByUsername(rawUsername: string): Promise<AppUser | null> {
  const docId = userDocIdFromUsername(rawUsername);
  if (!CLOUD_USER_CONSTRAINTS.idPattern.test(docId)) return null;
  const path = `${COLLECTION}/${docId}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION, docId));
    if (!snap.exists()) return null;
    return mapDocToAppUser(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeCloudUsers(
  onUpdate: (users: AppUser[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(collection(db, COLLECTION), limit(CLOUD_USER_CONSTRAINTS.listLimit));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AppUser[] = [];
      snapshot.forEach((docSnap) => {
        const mapped = mapDocToAppUser(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (mapped) list.push(mapped);
      });
      list.sort((a, b) => {
        if (Boolean(a.isPrimary) !== Boolean(b.isPrimary)) return a.isPrimary ? -1 : 1;
        return a.username.localeCompare(b.username);
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, COLLECTION);
      }
    }
  );
}

export function subscribeOwnCloudUser(
  rawUsername: string,
  onUpdate: (user: AppUser | null) => void,
  onError?: (error: unknown) => void
): () => void {
  const docId = userDocIdFromUsername(rawUsername);
  if (!CLOUD_USER_CONSTRAINTS.idPattern.test(docId)) {
    return () => {};
  }
  const path = `${COLLECTION}/${docId}`;
  return onSnapshot(
    doc(db, COLLECTION, docId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapDocToAppUser(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function saveCloudUser(params: {
  username: string;
  role: UserRole;
  passwordHash: string;
  createdBy: string;
  isPrimary?: boolean;
}): Promise<AppUser> {
  const cleanUsername = params.username.trim().toUpperCase().slice(0, CLOUD_USER_CONSTRAINTS.usernameMaxLength);
  const docId = userDocIdFromUsername(cleanUsername);
  const cleanHash = params.passwordHash.trim().toLowerCase().slice(0, CLOUD_USER_CONSTRAINTS.passwordHashMaxLength);
  const cleanCreator = (params.createdBy.trim().toUpperCase() || 'ADMIN').slice(
    0,
    CLOUD_USER_CONSTRAINTS.createdByMaxLength
  );

  if (!CLOUD_USER_CONSTRAINTS.idPattern.test(docId)) {
    throw new Error("Nom d'utilisateur invalide.");
  }
  if (
    cleanHash.length < CLOUD_USER_CONSTRAINTS.passwordHashMinLength ||
    !CLOUD_USER_CONSTRAINTS.passwordHashPattern.test(cleanHash)
  ) {
    throw new Error('Empreinte de mot de passe invalide.');
  }

  const path = `${COLLECTION}/${docId}`;
  const isPrimary = Boolean(params.isPrimary) && docId === 'akram_mazzal';

  try {
    await setDoc(doc(db, COLLECTION, docId), {
      id: docId,
      username: cleanUsername,
      role: params.role === 'admin' ? 'admin' : 'user',
      passwordHash: cleanHash,
      isPrimary,
      createdBy: cleanCreator,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: docId,
    username: cleanUsername,
    email: resolveEmailFromUsername(cleanUsername),
    role: params.role === 'admin' ? 'admin' : 'user',
    passwordHash: cleanHash,
    isPrimary,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteCloudUser(docId: string): Promise<void> {
  if (!CLOUD_USER_CONSTRAINTS.idPattern.test(docId)) {
    throw new Error('Identifiant utilisateur invalide.');
  }
  const path = `${COLLECTION}/${docId}`;
  try {
    await deleteDoc(doc(db, COLLECTION, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
