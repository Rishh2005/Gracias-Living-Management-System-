import fs from 'node:fs';
import path from 'node:path';
import type { AppStatePayload, AuditLogEntry, BranchId, RoleId } from '../src/types.ts';
import { createSeedState } from './seed.ts';

const CWD_DATA_DIR = path.resolve(process.cwd(), 'data');
const MODULE_DATA_DIR = path.resolve(import.meta.dirname, '..', 'data');
const DATA_DIR = fs.existsSync(CWD_DATA_DIR) ? CWD_DATA_DIR : MODULE_DATA_DIR;
const DB_FILE = path.join(DATA_DIR, 'gracias-db.json');

type SseListener = (event: { type: string; payload: unknown; timestamp: string }) => void;

class GraciasStore {
  private state: AppStatePayload;
  private listeners: Set<SseListener> = new Set();
  private doctorLinks: Map<string, { residentId: string; expiresAt: string; createdBy: string }> = new Map();

  constructor() {
    this.state = this.load();
  }

  private load(): AppStatePayload {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as AppStatePayload;
        if (parsed && Array.isArray(parsed.branches) && Array.isArray(parsed.rateCards)) {
          return parsed;
        }
      }
    } catch {
      // Fall back to fresh seed on corrupted file
    }
    const seeded = createSeedState();
    this.persist(seeded);
    return seeded;
  }

  private persist(nextState: AppStatePayload): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(nextState, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch {
      // Ignore write failures in read-only sandboxes; keep state in memory
    }
  }

  getState(): AppStatePayload {
    return {
      ...this.state,
      serverTime: new Date().toISOString(),
    };
  }

  subscribe(listener: SseListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(type: string, payload: unknown): void {
    const event = { type, payload, timestamp: new Date().toISOString() };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken SSE stream
      }
    }
  }

  addAudit(entry: {
    actorRole: RoleId;
    actorName: string;
    branchId: BranchId | 'all';
    action: string;
    entity: string;
    detail: string;
  }): AuditLogEntry {
    const audit: AuditLogEntry = {
      id: `al-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.state.auditLogs.unshift(audit);
    if (this.state.auditLogs.length > 200) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 200);
    }
    return audit;
  }

  mutate(mutator: (state: AppStatePayload) => void, eventType = 'state.updated'): AppStatePayload {
    mutator(this.state);
    this.state.serverTime = new Date().toISOString();
    this.persist(this.state);
    this.emit(eventType, { updatedAt: this.state.serverTime });
    return this.getState();
  }

  createDoctorLink(residentId: string, createdBy: string, ttlHours = 72) {
    const token = `gl_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
    this.doctorLinks.set(token, { residentId, expiresAt, createdBy });
    return { token, expiresAt };
  }

  resolveDoctorLink(token: string) {
    const entry = this.doctorLinks.get(token);
    if (!entry) return null;
    if (new Date(entry.expiresAt).getTime() < Date.now()) {
      this.doctorLinks.delete(token);
      return null;
    }
    return entry;
  }

  resetDemo(): AppStatePayload {
    this.state = createSeedState();
    this.persist(this.state);
    this.emit('state.reset', { updatedAt: this.state.serverTime });
    return this.getState();
  }
}

export const store = new GraciasStore();
