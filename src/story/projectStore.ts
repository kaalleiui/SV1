import {
  buildCeritaGymEp1Project,
  buildGymPresetProject,
  buildPenicillinBuiltinProject,
  getCharacterPreset,
} from './assetCatalog';
import { buildCeritaGymEp2Project } from './ceritaGymEp2Data';
import { buildCeritaGymEp3Project } from './ceritaGymEp3Data';
import { buildCeritaKotaEp1Project } from './ceritaKotaEp1Data';
import { buildSchoolNilaiNolProject } from './schoolNilaiNolData';
import { buildMarathon421Project } from './marathon421Data';
import { buildSuperpowerTime4380Project } from './superpowerTime4380Data';
import { buildBankRobberyQueueProject } from './bankRobberyQueueData';
import { buildBoxingTimeFreezeProject } from './boxingTimeFreezeData';
import { buildDentistClinicProject } from './dentistClinicData';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  loadAppPreferences,
  loadDirectorOverrides,
  loadSettingsCheckpoint,
} from './directorStore';
import { AudioSourceSpec, ShortProject } from './studioTypes';

const DB_NAME = 'shorts_studio_db';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const AUDIO_STORE_NAME = 'audioBlobs';
const LEGACY_MIGRATED_KEY = 'shorts_studio_migrated_v1';

interface BuiltinTemplateSpec {
  id: string;
  version: number;
  legacyFlagKey?: string;
  remakeFullOnUpgrade?: boolean;
  build: () => ShortProject;
}

const BUILTIN_TEMPLATES: BuiltinTemplateSpec[] = [
  {
    id: 'penicillin-1928',
    version: 2,
    legacyFlagKey: 'shorts_studio_fast_cuts_v2',
    build: buildPenicillinBuiltinProject,
  },
  {
    id: 'gym-workout-preset',
    version: 2,
    legacyFlagKey: 'shorts_studio_gym_preset_v1',
    build: buildGymPresetProject,
  },
  {
    id: 'cerita-gym-ep-1',
    version: 5,
    legacyFlagKey: 'shorts_studio_ep1_gym_remake_v5',
    remakeFullOnUpgrade: true,
    build: buildCeritaGymEp1Project,
  },
  {
    id: 'cerita-gym-ep-2',
    version: 3,
    legacyFlagKey: 'shorts_studio_ep2_gym_remake_v3',
    remakeFullOnUpgrade: true,
    build: buildCeritaGymEp2Project,
  },
  {
    id: 'cerita-gym-ep-3',
    version: 3,
    remakeFullOnUpgrade: true,
    build: buildCeritaGymEp3Project,
  },
  {
    id: 'cerita-kota-ep-1',
    version: 7,
    remakeFullOnUpgrade: true,
    build: buildCeritaKotaEp1Project,
  },
  {
    id: 'school-nilai-nol',
    version: 2,
    remakeFullOnUpgrade: true,
    build: buildSchoolNilaiNolProject,
  },
  {
    id: 'marathon-421',
    version: 1,
    remakeFullOnUpgrade: true,
    build: buildMarathon421Project,
  },
  {
    id: 'superpower-time-4380',
    version: 2,
    remakeFullOnUpgrade: true,
    build: buildSuperpowerTime4380Project,
  },
  {
    id: 'bank-robbery-queue',
    version: 1,
    remakeFullOnUpgrade: true,
    build: buildBankRobberyQueueProject,
  },
  {
    id: 'boxing-time-freeze',
    version: 1,
    remakeFullOnUpgrade: true,
    build: buildBoxingTimeFreezeProject,
  },
  {
    id: 'dentist-clinic-scared',
    version: 2,
    remakeFullOnUpgrade: true,
    build: buildDentistClinicProject,
  },
];

type StoredAudioSource =
  | { kind: 'url'; url: string }
  | { kind: 'idb_ref'; blobId: string }
  | { kind: 'blob'; blob: Blob };

type StoredShortProject = Omit<ShortProject, 'audioSource'> & {
  audioSource: StoredAudioSource;
};

interface StoredAudioBlobRecord {
  id: string;
  blob: Blob;
}

// Tracks Blob instances already persisted in `audioBlobs` so 350ms debounced autosaves
// skip re-writing multi-megabyte WAV/MP3 data when only project metadata/overrides change.
const persistedBlobs = new WeakSet<Blob>();

function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function idbGetAllProjects(db: IDBDatabase): Promise<StoredShortProject[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredShortProject[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Failed to read projects'));
  });
}

function idbGetProjectRaw(
  db: IDBDatabase,
  id: string,
): Promise<StoredShortProject | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredShortProject | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to read project'));
  });
}

function idbGetAllAudioBlobs(db: IDBDatabase): Promise<Map<string, Blob>> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
    const req = tx.objectStore(AUDIO_STORE_NAME).getAll();
    req.onsuccess = () => {
      const map = new Map<string, Blob>();
      const rows = (req.result as StoredAudioBlobRecord[]) ?? [];
      for (const row of rows) {
        if (row?.id && row.blob instanceof Blob) {
          persistedBlobs.add(row.blob);
          map.set(row.id, row.blob);
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio blobs'));
  });
}

function idbGetAudioBlob(db: IDBDatabase, id: string): Promise<Blob | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
    const req = tx.objectStore(AUDIO_STORE_NAME).get(id);
    req.onsuccess = () => {
      const row = req.result as StoredAudioBlobRecord | undefined;
      if (row?.blob instanceof Blob) {
        persistedBlobs.add(row.blob);
        resolve(row.blob);
      } else {
        resolve(undefined);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio blob'));
  });
}

function idbPutProject(db: IDBDatabase, project: ShortProject): Promise<void> {
  return new Promise((resolve, reject) => {
    const needsBlobWrite =
      project.audioSource.kind === 'blob' && !persistedBlobs.has(project.audioSource.blob);
    const stores = needsBlobWrite ? [STORE_NAME, AUDIO_STORE_NAME] : [STORE_NAME];
    const tx = db.transaction(stores, 'readwrite');

    const storedRecord: StoredShortProject = {
      ...project,
      audioSource:
        project.audioSource.kind === 'blob'
          ? { kind: 'idb_ref', blobId: project.id }
          : project.audioSource,
    };
    tx.objectStore(STORE_NAME).put(storedRecord);

    if (needsBlobWrite && project.audioSource.kind === 'blob') {
      tx.objectStore(AUDIO_STORE_NAME).put({
        id: project.id,
        blob: project.audioSource.blob,
      } satisfies StoredAudioBlobRecord);
    }

    tx.oncomplete = () => {
      if (needsBlobWrite && project.audioSource.kind === 'blob') {
        persistedBlobs.add(project.audioSource.blob);
      }
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save project'));
  });
}

function idbDeleteProject(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, AUDIO_STORE_NAME], 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.objectStore(AUDIO_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project'));
  });
}

function hydrateStoredProject(
  raw: StoredShortProject,
  blobMap: Map<string, Blob>,
): { project: ShortProject; migratedInlineBlob: boolean } {
  let audioSource: AudioSourceSpec;
  let migratedInlineBlob = false;

  if (raw.audioSource?.kind === 'idb_ref') {
    const blob = blobMap.get(raw.audioSource.blobId);
    audioSource = blob
      ? { kind: 'blob', blob }
      : { kind: 'url', url: '/assets/aistudio/1201_e831fe21.MP3' };
  } else if (raw.audioSource?.kind === 'blob' && raw.audioSource.blob instanceof Blob) {
    // Seamless v1 -> v2 upgrade: move inline blob out into `audioBlobs`
    audioSource = { kind: 'blob', blob: raw.audioSource.blob };
    migratedInlineBlob = true;
  } else if (raw.audioSource?.kind === 'url') {
    audioSource = { kind: 'url', url: raw.audioSource.url };
  } else {
    audioSource = { kind: 'url', url: '/assets/aistudio/1201_e831fe21.MP3' };
  }

  return {
    project: {
      ...(raw as Omit<StoredShortProject, 'audioSource'>),
      audioSource,
    },
    migratedInlineBlob,
  };
}

function sortProjects(items: ShortProject[]): ShortProject[] {
  return [...items].sort((a, b) => {
    if (a.id === 'boxing-time-freeze') return -1;
    if (b.id === 'boxing-time-freeze') return 1;
    if (a.id === 'superpower-time-4380') return -1;
    if (b.id === 'superpower-time-4380') return 1;
    if (a.id === 'marathon-421') return -1;
    if (b.id === 'marathon-421') return 1;
    if (a.id === 'school-nilai-nol') return -1;
    if (b.id === 'school-nilai-nol') return 1;
    if (a.id === 'penicillin-1928') return -1;
    if (b.id === 'penicillin-1928') return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function hasLegacyMigrationFlag(flagKey?: string): boolean {
  if (!flagKey) return false;
  try {
    return Boolean(window.localStorage.getItem(flagKey));
  } catch {
    return false;
  }
}

export async function initAndListProjects(): Promise<ShortProject[]> {
  const db = await openStudioDb();
  try {
    const [rawRows, blobMap] = await Promise.all([
      idbGetAllProjects(db),
      idbGetAllAudioBlobs(db),
    ]);

    const all: ShortProject[] = [];
    const dirtyIds = new Set<string>();

    for (const raw of rawRows) {
      const { project, migratedInlineBlob } = hydrateStoredProject(raw, blobMap);
      all.push(project);
      if (migratedInlineBlob) {
        dirtyIds.add(project.id);
      }
    }

    // Seed any missing built-in templates declaratively
    for (const tpl of BUILTIN_TEMPLATES) {
      const existingIdx = all.findIndex((p) => p.id === tpl.id);
      if (existingIdx < 0) {
        const seeded = tpl.build();
        seeded.templateVersion = tpl.version;
        if (tpl.id === 'penicillin-1928') {
          try {
            if (!window.localStorage.getItem(LEGACY_MIGRATED_KEY)) {
              const cp = loadSettingsCheckpoint();
              if (cp) {
                seeded.directorOverrides = cp.overrides;
                seeded.appPreferences = cp.preferences;
                seeded.updatedAt = cp.savedAt;
              } else {
                seeded.directorOverrides = loadDirectorOverrides();
                seeded.appPreferences = loadAppPreferences();
              }
              window.localStorage.setItem(LEGACY_MIGRATED_KEY, '1');
            }
          } catch {
            // Ignore localStorage unavailability
          }
        }
        await idbPutProject(db, seeded);
        all.push(seeded);
        continue;
      }

      const existing = all[existingIdx];
      const currentVersion =
        existing.templateVersion ??
        (hasLegacyMigrationFlag(tpl.legacyFlagKey) ? tpl.version : 1);

      if (currentVersion < tpl.version) {
        const fresh = tpl.build();
        const upgraded: ShortProject = tpl.remakeFullOnUpgrade
          ? {
              ...existing,
              title: fresh.title,
              topic: fresh.topic,
              palette: fresh.palette,
              signTitle: fresh.signTitle,
              signSubtitle: fresh.signSubtitle,
              propIds: fresh.propIds,
              character: fresh.character,
              rigVersion: fresh.rigVersion,
              bgmTrackId: fresh.bgmTrackId,
              bgmVolume: fresh.bgmVolume,
              sfxVolume: fresh.sfxVolume,
              durationSec: fresh.durationSec,
              audioSource: fresh.audioSource,
              scenes: fresh.scenes,
              wordTimings: fresh.wordTimings,
              directorOverrides:
                tpl.id === 'school-nilai-nol'
                  ? existing.directorOverrides
                  : fresh.directorOverrides,
              noOnScreenText: fresh.noOnScreenText,
              appPreferences:
                tpl.id === 'superpower-time-4380'
                  ? fresh.appPreferences
                  : existing.appPreferences,
              thumbnailDataUrl: undefined,
              updatedAt: fresh.updatedAt,
              templateVersion: tpl.version,
            }
          : {
              ...existing,
              scenes: fresh.scenes,
              wordTimings: fresh.wordTimings,
              bgmTrackId: existing.bgmTrackId ?? fresh.bgmTrackId,
              bgmVolume: existing.bgmVolume ?? fresh.bgmVolume,
              sfxVolume: existing.sfxVolume ?? fresh.sfxVolume,
              templateVersion: tpl.version,
            };
        all[existingIdx] = upgraded;
        dirtyIds.add(upgraded.id);
      } else if (existing.templateVersion === undefined) {
        all[existingIdx] = { ...existing, templateVersion: currentVersion };
        dirtyIds.add(existing.id);
      }
    }

    // Normalize legacy gym_coach outfit + missing BGM metadata
    const coachPreset = getCharacterPreset('gym_coach');
    for (let i = 0; i < all.length; i += 1) {
      let p = all[i];
      if (p.character?.id === 'gym_coach' && p.character.outfitStyle !== 'gym_tank') {
        p = { ...p, character: { ...coachPreset } };
        all[i] = p;
        dirtyIds.add(p.id);
      }
      if (!p.bgmTrackId) {
        if (p.id === 'cerita-gym-ep-1') {
          const freshEp1 = buildCeritaGymEp1Project();
          p = {
            ...p,
            bgmTrackId: freshEp1.bgmTrackId,
            bgmVolume: freshEp1.bgmVolume,
            sfxVolume: freshEp1.sfxVolume,
          };
          all[i] = p;
          dirtyIds.add(p.id);
        } else if (p.id === 'gym-workout-preset') {
          p = { ...p, bgmTrackId: 'bgm_gym_hype', bgmVolume: 0.25, sfxVolume: 0.72 };
          all[i] = p;
          dirtyIds.add(p.id);
        } else if (p.id === 'penicillin-1928') {
          p = { ...p, bgmTrackId: 'bgm_warm_story', bgmVolume: 0.16, sfxVolume: 0.55 };
          all[i] = p;
          dirtyIds.add(p.id);
        }
      }
      if (dirtyIds.has(p.id)) {
        await idbPutProject(db, p);
      }
    }

    return sortProjects(all);
  } finally {
    db.close();
  }
}

export async function getProject(id: string): Promise<ShortProject | undefined> {
  const db = await openStudioDb();
  try {
    const raw = await idbGetProjectRaw(db, id);
    if (!raw) return undefined;
    const blobMap = new Map<string, Blob>();
    if (raw.audioSource?.kind === 'idb_ref') {
      const blob = await idbGetAudioBlob(db, raw.audioSource.blobId);
      if (blob) blobMap.set(raw.audioSource.blobId, blob);
    }
    const { project } = hydrateStoredProject(raw, blobMap);
    return project;
  } finally {
    db.close();
  }
}

export async function saveProject(project: ShortProject): Promise<ShortProject> {
  const updated: ShortProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const db = await openStudioDb();
  try {
    await idbPutProject(db, updated);
    return updated;
  } finally {
    db.close();
  }
}

export async function duplicateProject(id: string): Promise<ShortProject | null> {
  const orig = await getProject(id);
  if (!orig) return null;

  const now = new Date().toISOString();
  const clonedAudio: AudioSourceSpec =
    orig.audioSource.kind === 'blob'
      ? {
          kind: 'blob',
          blob: new Blob([orig.audioSource.blob], { type: orig.audioSource.blob.type }),
        }
      : { ...orig.audioSource };

  const copy: ShortProject = {
    ...orig,
    id: `short-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${orig.title} (Copy)`,
    isBuiltIn: false,
    createdAt: now,
    updatedAt: now,
    audioSource: clonedAudio,
    directorOverrides: JSON.parse(JSON.stringify(orig.directorOverrides)),
    appPreferences: { ...orig.appPreferences },
    scenes: orig.scenes.map((s) => ({ ...s })),
    wordTimings: orig.wordTimings.map((w) => ({ ...w })),
  };
  return saveProject(copy);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openStudioDb();
  try {
    await idbDeleteProject(db, id);
  } finally {
    db.close();
  }
}

export async function resetPenicillinProject(): Promise<ShortProject> {
  const fresh = buildPenicillinBuiltinProject();
  fresh.templateVersion = 2;
  fresh.directorOverrides = createEmptyOverrides();
  fresh.appPreferences = { ...DEFAULT_APP_PREFERENCES };
  fresh.updatedAt = new Date().toISOString();
  return saveProject(fresh);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      } else {
        reject(new Error('Failed to encode audio blob'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function serializeProjectBundle(project: ShortProject): Promise<string> {
  let audioPayload: Record<string, unknown>;
  if (project.audioSource.kind === 'blob') {
    const b64 = await blobToBase64(project.audioSource.blob);
    audioPayload = {
      kind: 'base64',
      mimeType: project.audioSource.blob.type || 'audio/wav',
      data: b64,
    };
  } else {
    audioPayload = project.audioSource;
  }

  return JSON.stringify(
    {
      format: 'shorts-studio-project-v1',
      exportedAt: new Date().toISOString(),
      project: {
        ...project,
        audioSource: audioPayload,
      },
    },
    null,
    2,
  );
}

export function parseImportedProjectBundle(rawJson: string): ShortProject | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawProj =
      parsed.format === 'shorts-studio-project-v1' && parsed.project && typeof parsed.project === 'object'
        ? (parsed.project as Record<string, unknown>)
        : 'scenes' in parsed && 'title' in parsed
          ? parsed
          : null;

    if (!rawProj) return null;

    const rawAudio = rawProj.audioSource as Record<string, unknown> | undefined;
    let audioSource: ShortProject['audioSource'] = {
      kind: 'url',
      url: '/assets/aistudio/1201_e831fe21.MP3',
    };
    if (rawAudio && rawAudio.kind === 'base64' && typeof rawAudio.data === 'string') {
      audioSource = {
        kind: 'blob',
        blob: base64ToBlob(
          rawAudio.data,
          typeof rawAudio.mimeType === 'string' ? rawAudio.mimeType : 'audio/wav',
        ),
      };
    } else if (rawAudio && rawAudio.kind === 'url' && typeof rawAudio.url === 'string') {
      audioSource = { kind: 'url', url: rawAudio.url };
    }

    const now = new Date().toISOString();
    const base = buildPenicillinBuiltinProject();
    const incomingId = typeof rawProj.id === 'string' ? rawProj.id : '';
    const newId =
      !incomingId || BUILTIN_TEMPLATES.some((t) => t.id === incomingId)
        ? `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : incomingId;

    return {
      ...base,
      ...(rawProj as Partial<ShortProject>),
      id: newId,
      folder: typeof rawProj.folder === 'string' && rawProj.folder.trim() ? rawProj.folder.trim() : undefined,
      isBuiltIn: false,
      createdAt: typeof rawProj.createdAt === 'string' ? rawProj.createdAt : now,
      updatedAt: now,
      audioSource,
      directorOverrides:
        (rawProj.directorOverrides as ShortProject['directorOverrides']) ?? createEmptyOverrides(),
      appPreferences:
        (rawProj.appPreferences as ShortProject['appPreferences']) ?? { ...DEFAULT_APP_PREFERENCES },
    };
  } catch {
    return null;
  }
}
