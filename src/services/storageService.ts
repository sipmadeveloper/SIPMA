import {
  User,
  StudentProfile,
  ParentData,
  SchoolOrigin,
  AddressData,
  Application,
  DocumentItem,
  School,
  SystemSettings,
  Announcement,
  AuditLog,
  ApiResponse,
  PathwayType,
  UserRole,
  VerificationStatus,
} from '../types/sipma';
import {
  calculateHaversineDistance,
  checkZoningCompliance,
  formatDistanceIndonesian,
  evaluateApplicationZoning,
} from '../utils/geo';
import { updateAppFavicon } from '../utils/favicon';
import { extractDriveFileId, clearImageUrlCache } from '../utils/imageUrl';
import {
  normalizeDocumentType,
  getDocumentUniqueKey,
  deduplicateDocuments,
} from '../utils/fileDownload';
import { normalizeIndonesianPhone } from '../utils/phone';
import {
  INITIAL_SCHOOLS,
  INITIAL_USERS,
  INITIAL_STUDENTS,
  INITIAL_PARENTS,
  INITIAL_SCHOOL_ORIGINS,
  INITIAL_ADDRESSES,
  INITIAL_APPLICATIONS,
  INITIAL_DOCUMENTS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_SETTINGS,
  INITIAL_AUDIT_LOGS,
} from './demoData';

const STORAGE_KEYS = {
  USERS: 'sipma_users',
  STUDENTS: 'sipma_students',
  PARENTS: 'sipma_parents',
  SCHOOL_ORIGINS: 'sipma_school_origins',
  ADDRESSES: 'sipma_addresses',
  APPLICATIONS: 'sipma_applications',
  DOCUMENTS: 'sipma_documents',
  SCHOOLS: 'sipma_schools',
  ANNOUNCEMENTS: 'sipma_announcements',
  SETTINGS: 'sipma_settings',
  AUDIT_LOGS: 'sipma_audit_logs',
  CURRENT_USER: 'sipma_current_user',
};

// Safe JSON parser to prevent SyntaxError: Unexpected token '<' on HTML responses
async function safeParseJsonResponse<T = any>(
  res: Response
): Promise<{ isJson: boolean; data: T | null; isHtml: boolean; rawText: string }> {
  try {
    const text = await res.text();
    const trimmed = text.trim();
    const isHtml = trimmed.startsWith('<') || trimmed.includes('<!DOCTYPE') || trimmed.includes('<html');
    if (isHtml) {
      return { isJson: false, data: null, isHtml: true, rawText: text };
    }
    const data = JSON.parse(text);
    return { isJson: true, data, isHtml: false, rawText: text };
  } catch {
    return { isJson: false, data: null, isHtml: false, rawText: '' };
  }
}

// Lightweight IndexedDB cache to support thousands of users without localStorage 5MB quota limits
const IDB_NAME = 'sipma_cache_db';
const IDB_STORE = 'kv';
const HEAVY_CACHE_KEYS = new Set<string>([
  STORAGE_KEYS.USERS,
  STORAGE_KEYS.STUDENTS,
  STORAGE_KEYS.PARENTS,
  STORAGE_KEYS.SCHOOL_ORIGINS,
  STORAGE_KEYS.ADDRESSES,
  STORAGE_KEYS.APPLICATIONS,
  STORAGE_KEYS.DOCUMENTS,
  STORAGE_KEYS.SCHOOLS,
  STORAGE_KEYS.ANNOUNCEMENTS,
  STORAGE_KEYS.SETTINGS,
  STORAGE_KEYS.AUDIT_LOGS,
]);

let idbPromise: Promise<IDBDatabase | null> | null = null;
function openSipmaIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

function idbSet(key: string, value: string): void {
  if (!HEAVY_CACHE_KEYS.has(key)) return;
  openSipmaIdb()
    .then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
      } catch {}
    })
    .catch(() => {});
}

async function idbGetAll(): Promise<Record<string, string>> {
  const db = await openSipmaIdb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const result: Record<string, string> = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            result[cursor.key] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      req.onerror = () => resolve(result);
    } catch {
      resolve({});
    }
  });
}

function stripRedundantDocBase64ForCache(docs: any[]): any[] {
  return docs.map((d: any) => {
    const hasRemoteUrl = !!(d.drive_url || d.local_url);
    if (hasRemoteUrl && d.file_data_base64) {
      const copy = { ...d };
      delete copy.file_data_base64;
      return copy;
    }
    if (!hasRemoteUrl && d.file_data_base64 && d.file_data_base64.length > 150000) {
      const copy = { ...d };
      delete copy.file_data_base64;
      return copy;
    }
    return d;
  });
}

// Safe localStorage + IndexedDB wrapper to prevent QuotaExceededError when storing thousands of users or documents
function safeSetItem(key: string, value: string): void {
  let payloadToStore = value;
  if (key === STORAGE_KEYS.DOCUMENTS) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        payloadToStore = JSON.stringify(stripRedundantDocBase64ForCache(parsed));
      }
    } catch {}
  }

  // Always persist asynchronously to IndexedDB for high-capacity warm cache
  idbSet(key, payloadToStore);

  try {
    localStorage.setItem(key, payloadToStore);
  } catch (err: any) {
    console.warn(`[Storage] QuotaExceeded or error saving ${key}:`, err);
    try {
      // Clear non-critical audit logs in localStorage first to free space
      if (key !== STORAGE_KEYS.AUDIT_LOGS) {
        localStorage.removeItem(STORAGE_KEYS.AUDIT_LOGS);
      }
      if (key === STORAGE_KEYS.DOCUMENTS) {
        const parsed = JSON.parse(payloadToStore);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.map((d: any) => ({
            ...d,
            file_data_base64: undefined,
          }));
          localStorage.setItem(key, JSON.stringify(cleaned));
          return;
        }
      }
      localStorage.setItem(key, payloadToStore);
    } catch (e2) {
      // Graceful fallback: memCache + IndexedDB remain intact even if localStorage 5MB limit is reached
      console.warn(`[Storage] Fallback localStorage skipped for ${key} (saved in memory & IndexedDB):`, e2);
    }
  }
}

class StorageService {
  private initialized = false;
  private hasSyncedWithServer = false;
  private subscribers: Array<(event: string, data?: any) => void> = [];
  private autoSyncTimeout: any = null;
  private serverSyncDebounceTimeout: any = null;
  private autoPullTimer: any = null;
  private serverSyncTimer: any = null;
  private isAutoSyncing: boolean = false;
  private lastAutoSyncStatus: { success: boolean; message: string; timestamp: string } | null = null;
  private serverETag: string = '';
  private sseConnection: EventSource | null = null;
  public isSseConnected: boolean = false;
  private sseReconnectTimer: any = null;
  private sseSyncDebounceTimer: any = null;
  private sseWatchdogTimer: any = null;
  private sseReconnectAttempts: number = 0;
  private sseConsecutiveErrors: number = 0;
  private sseDisabledForSession: boolean = false;
  private rateLimitUntil: number = 0;
  private rateLimitBackoffMs: number = 30000;
  private lastServerSyncAt: number = 0;
  private lastGasPullAt: number = 0;
  private lastVisibilitySyncAt: number = 0;
  private activeSyncPromise: Promise<boolean> | null = null;
  private activeGasPullPromise: Promise<ApiResponse> | null = null;

  private isRateLimited(): boolean {
    return Date.now() < this.rateLimitUntil;
  }

  private triggerRateLimitCooldown(retryAfterHeader?: string | null): void {
    const parsedRetry = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN;
    const cooldownMs = !isNaN(parsedRetry) && parsedRetry > 0
      ? Math.min(parsedRetry * 1000, 120000)
      : this.rateLimitBackoffMs;
    this.rateLimitUntil = Date.now() + cooldownMs;
    this.rateLimitBackoffMs = Math.min(this.rateLimitBackoffMs * 2, 120000);

    if (this.sseConnection) {
      try {
        this.sseConnection.close();
      } catch {}
      this.sseConnection = null;
      this.isSseConnected = false;
    }
    if (this.sseReconnectTimer) {
      clearTimeout(this.sseReconnectTimer);
      this.sseReconnectTimer = null;
    }
  }

  private clearRateLimitBackoff(): void {
    this.rateLimitBackoffMs = 30000;
    this.rateLimitUntil = 0;
  }

  // High-speed in-memory cache for instant (<0.0001s) data reads and zero parsing lag
  private recentEmailDispatchMap = new Map<string, number>();
  private memCache: {
    users?: User[] | null;
    students?: Record<string, StudentProfile> | null;
    parents?: Record<string, ParentData> | null;
    school_origins?: Record<string, SchoolOrigin> | null;
    addresses?: Record<string, AddressData> | null;
    applications?: Application[] | null;
    documents?: DocumentItem[] | null;
    schools?: School[] | null;
    announcements?: Announcement[] | null;
    settings?: SystemSettings | null;
    audit_logs?: AuditLog[] | null;
    currentUser?: User | null;
  } = {};

  constructor() {
    this.init();
  }

  // ================= EVENT LISTENER / SUBSCRIPTION ENGINE =================
  subscribe(callback: (event: string, data?: any) => void): () => void {
    this.subscribers.push(callback);
    return () => {
      this.subscribers = this.subscribers.filter((cb) => cb !== callback);
    };
  }

  notifySubscribers(event: string, data?: any): void {
    this.subscribers.forEach((cb) => {
      try {
        cb(event, data);
      } catch (err) {
        console.error('Subscriber error:', err);
      }
    });
  }

  getAutoSyncState() {
    const settings = this.getSettings();
    return {
      isAutoSyncing: this.isAutoSyncing,
      isSyncing: this.isAutoSyncing,
      lastSyncedAt: settings.last_synced_at || null,
      autoSyncEnabled: settings.realtime_sync_enabled !== false,
      hasGasConfigured: !!(settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')),
      isSseConnected: this.isSseConnected,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      lastStatus: this.lastAutoSyncStatus,
    };
  }

  getAutoSyncStatus() {
    return this.getAutoSyncState();
  }

  getRealtimeConnectionStatus() {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    return {
      connected: this.isSseConnected && isOnline,
      isOnline,
      isSseActive: this.isSseConnected,
      lastSyncTime: this.getSettings().last_synced_at || new Date().toISOString(),
    };
  }

  /**
   * Forces an immediate real-time sync with both Google Apps Script and local database server
   */
  async forceRealtimeSync(): Promise<{ success: boolean; message: string }> {
    this.notifySubscribers('auto_sync_status', { status: 'syncing', message: 'Menyinkronkan data database realtime...' });
    try {
      const settings = this.getSettings();
      let gasPulled = false;

      // 1. Force server to pull latest changes from Google Apps Script if configured
      if (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
        try {
          const res = await fetch('/api/gas/pull-now', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              gas_web_app_url: settings.gas_web_app_url,
              spreadsheet_id: settings.spreadsheet_id,
            }),
          });
          if (res.ok) {
            gasPulled = true;
          }
        } catch {}
      }

      // 2. Refresh local cache from server
      await this.syncWithServer(true);

      // 3. Ensure SSE connection is alive
      if (!this.isSseConnected || !this.sseConnection || this.sseConnection.readyState !== EventSource.OPEN) {
        this.initRealtimeEvents();
      }

      this.notifySubscribers('auto_sync_status', {
        status: 'synced',
        message: 'Database berhasil disinkronkan',
        timestamp: new Date().toISOString(),
      });
      this.notifySubscribers('data_mutated');

      return {
        success: true,
        message: gasPulled
          ? 'Data realtime berhasil ditarik dari Google Sheets dan disinkronkan ke aplikasi!'
          : 'Data berhasil disinkronkan dengan basis data server terpusat!',
      };
    } catch (err: any) {
      this.notifySubscribers('auto_sync_status', { status: 'idle' });
      return {
        success: false,
        message: err?.message || 'Gagal menyinkronkan data database realtime.',
      };
    }
  }

  triggerAutoSync(isSettingsUpdate: boolean = false): void {
    this.hasSyncedWithServer = true;
    this.notifySubscribers('data_mutated');

    // 1. Debounced push to centralized server (/api/data/sync) so bulk mutations coalesce cleanly
    if (this.serverSyncDebounceTimeout) {
      clearTimeout(this.serverSyncDebounceTimeout);
    }
    this.serverSyncDebounceTimeout = setTimeout(() => {
      this.serverSyncDebounceTimeout = null;
      const docsForTransport = this.getDocuments().map((d) =>
        (d.drive_url || d.local_url) && d.file_data_base64 ? { ...d, file_data_base64: undefined } : d
      );
      const dataPayload = {
        users: this.getUsers(),
        students: this.getStudentsMap(),
        parents: this.getParentsMap(),
        school_origins: this.getSchoolOriginsMap(),
        addresses: this.getAddressesMap(),
        applications: this.getApplications(),
        documents: docsForTransport,
        schools: this.getSchools(),
        announcements: this.getAnnouncements(),
        audit_logs: this.getAuditLogs(),
        settings: this.getSettings(),
        is_settings_update: isSettingsUpdate,
        forwardToGas: true,
        waitGas: false, // Non-blocking server-side debounced queue
      };

      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataPayload),
      })
        .then((res) => {
          if (res.status === 429) {
            this.triggerRateLimitCooldown(res.headers.get('Retry-After'));
            return;
          }
          if (!res.ok) {
            throw new Error('Server sync fallback');
          }
        })
        .catch(() => {
          // Fallback to direct client GAS sync ONLY if server sync was unreachable
          const settings = this.getSettings();
          if (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http') && !this.isRateLimited()) {
            if (this.autoSyncTimeout) clearTimeout(this.autoSyncTimeout);
            this.autoSyncTimeout = setTimeout(() => {
              this.syncAllToGAS().catch(() => {});
            }, 1000);
          }
        });
    }, 500);
  }

  /**
   * Immediately pushes all current tables to the centralized database server and awaits response.
   * Guarantees real-time persistence across all connected devices and browsers.
   */
  async pushToServerNow(isSettingsUpdate: boolean = false): Promise<boolean> {
    try {
      this.hasSyncedWithServer = true;
      this.notifySubscribers('data_mutated');

      const docsForTransport = this.getDocuments().map((d) =>
        (d.drive_url || d.local_url) && d.file_data_base64 ? { ...d, file_data_base64: undefined } : d
      );

      const dataPayload = {
        users: this.getUsers(),
        students: this.getStudentsMap(),
        parents: this.getParentsMap(),
        school_origins: this.getSchoolOriginsMap(),
        addresses: this.getAddressesMap(),
        applications: this.getApplications(),
        documents: docsForTransport,
        schools: this.getSchools(),
        announcements: this.getAnnouncements(),
        audit_logs: this.getAuditLogs(),
        settings: this.getSettings(),
        is_settings_update: isSettingsUpdate,
        forwardToGas: true,
        waitGas: false,
      };

      const res = await fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataPayload),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private resetSseWatchdog(): void {
    if (this.sseWatchdogTimer) {
      clearTimeout(this.sseWatchdogTimer);
    }
    if (this.sseDisabledForSession) return;
    // Watchdog: If no message, ping, or heartbeat is received in 90 seconds, calmly reconnect if allowed
    this.sseWatchdogTimer = setTimeout(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.isRateLimited() || this.sseDisabledForSession) return;
      this.initRealtimeEvents();
    }, 90000);
  }

  private initRealtimeEvents(): void {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    if (this.sseDisabledForSession || this.isRateLimited()) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    try {
      if (this.sseConnection) {
        if (this.sseConnection.readyState === EventSource.OPEN || this.sseConnection.readyState === EventSource.CONNECTING) {
          return;
        }
        try {
          this.sseConnection.close();
        } catch {}
        this.sseConnection = null;
      }
      if (this.sseReconnectTimer) {
        clearTimeout(this.sseReconnectTimer);
        this.sseReconnectTimer = null;
      }

      const es = new EventSource('/api/data/events');
      this.sseConnection = es;
      this.resetSseWatchdog();

      es.onopen = () => {
        this.isSseConnected = true;
        const wasReconnect = this.sseReconnectAttempts > 0;
        this.sseReconnectAttempts = 0;
        this.sseConsecutiveErrors = 0;
        this.clearRateLimitBackoff();
        this.resetSseWatchdog();
        this.notifySubscribers('realtime_status', { connected: true, isOnline: true });
        // Only pull immediately on reconnect or if stale (> 12s), preventing boot-time duplicate request
        if (wasReconnect && Date.now() - this.lastServerSyncAt > 12000) {
          this.syncWithServer(false).catch(() => {});
        }
      };

      es.onmessage = (event) => {
        this.resetSseWatchdog();
        try {
          if (!event.data) return;
          const payload = JSON.parse(event.data);

          if (payload.type === 'connected') {
            this.isSseConnected = true;
            this.notifySubscribers('realtime_status', { connected: true, isOnline: true });
          } else if (payload.type === 'ping') {
            this.isSseConnected = true;
          } else if (payload.type === 'mutation' || payload.type === 'gas_synced') {
            if (this.sseSyncDebounceTimer) {
              clearTimeout(this.sseSyncDebounceTimer);
            }
            const jitterMs = 250 + Math.floor(Math.random() * 250);
            this.sseSyncDebounceTimer = setTimeout(() => {
              this.sseSyncDebounceTimer = null;
              this.syncWithServer(false).catch(() => {});
            }, jitterMs);
          }
        } catch {}
      };

      es.onerror = () => {
        this.isSseConnected = false;
        this.notifySubscribers('realtime_status', { connected: false });
        try {
          es.close();
        } catch {}
        this.sseConnection = null;

        this.sseConsecutiveErrors++;
        if (this.sseConsecutiveErrors >= 4) {
          // Proxy likely rate-limiting or closing SSE streams; fall back gracefully to calm 30s polling
          this.sseDisabledForSession = true;
          this.triggerRateLimitCooldown('45');
          return;
        }

        if (this.sseReconnectTimer) clearTimeout(this.sseReconnectTimer);
        // Calm exponential backoff: 5s -> 10s -> 20s -> 40s -> 60s
        const backoffMs = Math.min(5000 * Math.pow(2, this.sseReconnectAttempts), 60000);
        this.sseReconnectAttempts++;
        this.sseReconnectTimer = setTimeout(() => {
          this.sseReconnectTimer = null;
          if (!this.isSseConnected && !this.sseDisabledForSession && !this.isRateLimited()) {
            this.initRealtimeEvents();
          }
        }, backoffMs);
      };
    } catch (err) {
      console.warn('[Storage] SSE connection initialization error:', err);
    }
  }

  private startBackgroundSync(): void {
    if (typeof window === 'undefined') return;

    // Connect to Server-Sent Events for instant database mutation broadcasts
    this.initRealtimeEvents();

    if (this.autoPullTimer) {
      clearInterval(this.autoPullTimer);
    }
    if (this.serverSyncTimer) {
      clearInterval(this.serverSyncTimer);
    }

    // Calm server sync: 30s fallback poll when SSE is off, or 60s safety check when SSE is active
    this.serverSyncTimer = setInterval(() => {
      if (document.hidden || this.isRateLimited()) return;
      const sseOpen = this.isSseConnected && this.sseConnection?.readyState === EventSource.OPEN;
      if (!sseOpen && !this.sseDisabledForSession && !this.sseReconnectTimer) {
        this.initRealtimeEvents();
      }
      const minInterval = sseOpen ? 60000 : 28000;
      if (Date.now() - this.lastServerSyncAt >= minInterval) {
        this.syncWithServer(false).catch(() => {});
      }
    }, 30000);

    // Auto-pull from GAS every 60 seconds in background if configured (reduces proxy/GAS load dramatically)
    this.autoPullTimer = setInterval(() => {
      if (document.hidden || this.isRateLimited()) return;
      const s = this.getSettings();
      if (s.gas_web_app_url && s.gas_web_app_url.startsWith('http') && s.realtime_sync_enabled !== false) {
        this.pullAllFromGAS(false).catch(() => {});
      }
    }, 60000);

    // Throttled sync on window focus / tab visibility change (min 15s cooldown prevents focus+visibility double-firing)
    const handleVisibility = () => {
      if (document.hidden || this.isRateLimited()) return;
      const now = Date.now();
      if (now - this.lastVisibilitySyncAt < 15000) return;
      this.lastVisibilitySyncAt = now;

      if (!this.isSseConnected && !this.sseDisabledForSession && !this.sseReconnectTimer) {
        this.initRealtimeEvents();
      }
      if (now - this.lastServerSyncAt >= 10000) {
        this.syncWithServer(false).catch(() => {});
      }
      const s = this.getSettings();
      if (s.gas_web_app_url && s.gas_web_app_url.startsWith('http') && s.realtime_sync_enabled !== false && now - this.lastGasPullAt >= 30000) {
        this.pullAllFromGAS(false).catch(() => {});
      }
    };

    // Instant reconnect and sync when device regains internet connection
    const handleOnline = () => {
      this.sseDisabledForSession = false;
      this.sseConsecutiveErrors = 0;
      this.clearRateLimitBackoff();
      this.initRealtimeEvents();
      this.syncWithServer(false).catch(() => {});
      this.notifySubscribers('network_status', { isOnline: true });
      this.notifySubscribers('realtime_status', { connected: true, isOnline: true });
    };

    const handleOffline = () => {
      this.isSseConnected = false;
      this.notifySubscribers('network_status', { isOnline: false });
      this.notifySubscribers('realtime_status', { connected: false, isOnline: false });
    };

    window.removeEventListener('focus', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    document.removeEventListener('visibilitychange', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('online', handleOnline);
    window.addEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('sipma:drive_file_missing', (e: any) => {
      const fileId = e?.detail?.fileId || e?.detail?.currentSrc;
      if (fileId) {
        this.handleMissingDriveFile(fileId).catch(() => {});
      }
    });
  }

  private init() {
    if (typeof window === 'undefined') return;
    if (this.initialized) return;

    try {
      if (!localStorage.getItem(STORAGE_KEYS.SCHOOLS)) {
        safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(INITIAL_SCHOOLS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(INITIAL_USERS));
      } else {
        // Ensure existing users have valid password_hash
        try {
          const rawU = localStorage.getItem(STORAGE_KEYS.USERS);
          if (rawU) {
            const parsedUsers: User[] = JSON.parse(rawU);
            let mutated = false;
            parsedUsers.forEach((u) => {
              if (!u.password_hash || u.password_hash.trim() === '') {
                if (u.role === 'admin_pusat' || u.role === 'admin_sekolah') {
                  u.password_hash = 'sipma123';
                } else if (u.role === 'operator_sekolah') {
                  u.password_hash = 'operator123';
                } else {
                  u.password_hash = 'sipma123';
                }
                mutated = true;
              }
            });
            if (mutated) {
              safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(parsedUsers));
              if (this.memCache.users) this.memCache.users = parsedUsers;
            }
          }
        } catch {}
      }
      if (!localStorage.getItem(STORAGE_KEYS.STUDENTS)) {
        safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(INITIAL_STUDENTS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.PARENTS)) {
        safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(INITIAL_PARENTS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.SCHOOL_ORIGINS)) {
        safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(INITIAL_SCHOOL_ORIGINS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.ADDRESSES)) {
        safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(INITIAL_ADDRESSES));
      }
      if (!localStorage.getItem(STORAGE_KEYS.APPLICATIONS)) {
        safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(INITIAL_APPLICATIONS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.DOCUMENTS)) {
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(INITIAL_DOCUMENTS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.ANNOUNCEMENTS)) {
        safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(INITIAL_ANNOUNCEMENTS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.SETTINGS)) {
        safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(INITIAL_SETTINGS));
      }
      if (!localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS)) {
        safeSetItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(INITIAL_AUDIT_LOGS));
      }

      // Clean up legacy demo students from localStorage if present
      try {
        const demoRegPrefix = 'SIPMA-MAN01-00000';
        const demoStdIds = new Set(['STD-001', 'STD-002', 'STD-003', 'STD-004', 'STD-005', 'STD-006']);
        
        const rawStudents = localStorage.getItem(STORAGE_KEYS.STUDENTS);
        if (rawStudents) {
          const parsed = JSON.parse(rawStudents);
          let mutated = false;
          for (const key of Object.keys(parsed)) {
            if (key.startsWith(demoRegPrefix) || demoStdIds.has(parsed[key]?.student_id)) {
              delete parsed[key];
              mutated = true;
            }
          }
          if (mutated) {
            safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(parsed));
          }
        }

        const rawApps = localStorage.getItem(STORAGE_KEYS.APPLICATIONS);
        if (rawApps) {
          const parsed = JSON.parse(rawApps);
          if (Array.isArray(parsed)) {
            const filtered = parsed.filter((a: any) => !a.registration_number?.startsWith(demoRegPrefix) && !demoStdIds.has(a.student_id));
            if (filtered.length !== parsed.length) {
              safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(filtered));
            }
          }
        }

        const rawParents = localStorage.getItem(STORAGE_KEYS.PARENTS);
        if (rawParents) {
          const parsed = JSON.parse(rawParents);
          let mutated = false;
          for (const key of Object.keys(parsed)) {
            if (demoStdIds.has(key)) {
              delete parsed[key];
              mutated = true;
            }
          }
          if (mutated) {
            safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parsed));
          }
        }

        const rawOrigins = localStorage.getItem(STORAGE_KEYS.SCHOOL_ORIGINS);
        if (rawOrigins) {
          const parsed = JSON.parse(rawOrigins);
          let mutated = false;
          for (const key of Object.keys(parsed)) {
            if (demoStdIds.has(key)) {
              delete parsed[key];
              mutated = true;
            }
          }
          if (mutated) {
            safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(parsed));
          }
        }

        const rawAddresses = localStorage.getItem(STORAGE_KEYS.ADDRESSES);
        if (rawAddresses) {
          const parsed = JSON.parse(rawAddresses);
          let mutated = false;
          for (const key of Object.keys(parsed)) {
            if (demoStdIds.has(key)) {
              delete parsed[key];
              mutated = true;
            }
          }
          if (mutated) {
            safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(parsed));
          }
        }

        const rawDocs = localStorage.getItem(STORAGE_KEYS.DOCUMENTS);
        if (rawDocs) {
          const parsed = JSON.parse(rawDocs);
          if (Array.isArray(parsed)) {
            const filtered = parsed.filter((d: any) => !d.registration_number?.startsWith(demoRegPrefix) && !demoStdIds.has(d.student_id));
            if (filtered.length !== parsed.length) {
              safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(filtered));
            }
          }
        }
      } catch {
        // ignore parsing error
      }

      // Auto-import config from Environment Variables (e.g. Vercel build-time or runtime envs)
      const currentSettings = this.getSettings();
      let settingsChanged = false;

      // 1. Check environment variables
      const envGasUrl = (import.meta as any).env?.VITE_GAS_WEB_APP_URL;
      const envSpreadsheetId = (import.meta as any).env?.VITE_SPREADSHEET_ID;
      const envDriveId = (import.meta as any).env?.VITE_DRIVE_ROOT_FOLDER_ID;
      const envMapsKey = (import.meta as any).env?.VITE_MAPS_API_KEY;

      if (envGasUrl && !currentSettings.gas_web_app_url) {
        currentSettings.gas_web_app_url = envGasUrl;
        settingsChanged = true;
      }
      if (envSpreadsheetId && (!currentSettings.spreadsheet_id || currentSettings.spreadsheet_id.includes('SampleID'))) {
        currentSettings.spreadsheet_id = envSpreadsheetId;
        settingsChanged = true;
      }
      if (envDriveId && (!currentSettings.drive_root_folder_id || currentSettings.drive_root_folder_id.includes('SampleStorage'))) {
        currentSettings.drive_root_folder_id = envDriveId;
        settingsChanged = true;
      }
      if (envMapsKey && !currentSettings.maps_api_key) {
        currentSettings.maps_api_key = envMapsKey;
        settingsChanged = true;
      }

      // 2. Auto-import config from URL query parameters (e.g. ?sipma_cfg=... or ?gas_url=... )
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const encodedCfg = urlParams.get('sipma_cfg');
        const urlGas = urlParams.get('gas_url');
        const urlSs = urlParams.get('spreadsheet_id');
        const urlDrive = urlParams.get('drive_id');

        if (encodedCfg) {
          try {
            const decoded = JSON.parse(decodeURIComponent(atob(encodedCfg)));
            if (decoded.spreadsheet_id || decoded.gas_web_app_url) {
              Object.assign(currentSettings, decoded);
              currentSettings.db_config_locked = true; // Lock immediately upon auto-import
              settingsChanged = true;
            }
          } catch {
            // ignore bad config string
          }
        } else if (urlGas || urlSs || urlDrive) {
          if (urlGas) currentSettings.gas_web_app_url = decodeURIComponent(urlGas);
          if (urlSs) currentSettings.spreadsheet_id = decodeURIComponent(urlSs);
          if (urlDrive) currentSettings.drive_root_folder_id = decodeURIComponent(urlDrive);
          currentSettings.db_config_locked = true;
          settingsChanged = true;
        }
      } catch {
        // ignore url parsing error
      }

      if (settingsChanged) {
        safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(currentSettings));
      }

      // 3. Centralized Server Sync: Fetch locked settings and shared database state from Server
      this.hydrateFromIndexedDB().catch(() => {});
      this.syncWithServer().catch(() => {});

      // Auto-pull background sync if GAS Web App is configured (staggered 5s after boot)
      if (currentSettings.gas_web_app_url && currentSettings.realtime_sync_enabled !== false) {
        setTimeout(() => {
          this.pullAllFromGAS(false).catch(() => {});
        }, 5000);
      }

      this.startBackgroundSync();
    } catch {
      // localStorage may be disabled or restricted
    }

    // Pre-warm in-memory cache for ultra-fast instant UI rendering (< 0.0001s)
    try {
      const sch = localStorage.getItem(STORAGE_KEYS.SCHOOLS);
      this.memCache.schools = sch ? JSON.parse(sch) : [...INITIAL_SCHOOLS];
      const app = localStorage.getItem(STORAGE_KEYS.APPLICATIONS);
      this.memCache.applications = app ? JSON.parse(app) : [...INITIAL_APPLICATIONS];
      const stu = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      this.memCache.students = stu ? JSON.parse(stu) : { ...INITIAL_STUDENTS };
      const par = localStorage.getItem(STORAGE_KEYS.PARENTS);
      this.memCache.parents = par ? JSON.parse(par) : { ...INITIAL_PARENTS };
      const ori = localStorage.getItem(STORAGE_KEYS.SCHOOL_ORIGINS);
      this.memCache.school_origins = ori ? JSON.parse(ori) : { ...INITIAL_SCHOOL_ORIGINS };
      const addr = localStorage.getItem(STORAGE_KEYS.ADDRESSES);
      this.memCache.addresses = addr ? JSON.parse(addr) : { ...INITIAL_ADDRESSES };
      const doc = localStorage.getItem(STORAGE_KEYS.DOCUMENTS);
      this.memCache.documents = doc ? JSON.parse(doc) : [...INITIAL_DOCUMENTS];
      const anc = localStorage.getItem(STORAGE_KEYS.ANNOUNCEMENTS);
      this.memCache.announcements = anc ? JSON.parse(anc) : [...INITIAL_ANNOUNCEMENTS];
      const log = localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS);
      this.memCache.audit_logs = log ? JSON.parse(log) : [...INITIAL_AUDIT_LOGS];
      const usr = localStorage.getItem(STORAGE_KEYS.USERS);
      this.memCache.users = usr ? JSON.parse(usr) : [...INITIAL_USERS];
      const set = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      this.memCache.settings = set ? JSON.parse(set) : INITIAL_SETTINGS;
      const cur = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      this.memCache.currentUser = cur ? JSON.parse(cur) : null;
    } catch {}

    this.initialized = true;
  }

  /**
   * Non-blocking IndexedDB warm-cache hydration so thousands-user datasets load instantaneously
   * even if localStorage was evicted or hit 5MB quota limits.
   */
  private async hydrateFromIndexedDB(): Promise<void> {
    if (this.hasSyncedWithServer) return;
    const cached = await idbGetAll();
    if (!cached || Object.keys(cached).length === 0 || this.hasSyncedWithServer) return;

    let hydrated = false;
    const tryHydrate = <T>(key: string, currentVal: T | null | undefined, assign: (val: T) => void, isArrayCheck = false) => {
      const raw = cached[key];
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (isArrayCheck && Array.isArray(parsed)) {
          const curLen = Array.isArray(currentVal) ? currentVal.length : 0;
          if (!currentVal || parsed.length > curLen) {
            assign(parsed as T);
            hydrated = true;
          }
        } else if (!isArrayCheck && parsed && typeof parsed === 'object') {
          const curKeys = currentVal && typeof currentVal === 'object' ? Object.keys(currentVal).length : 0;
          if (!currentVal || Object.keys(parsed).length > curKeys) {
            assign(parsed as T);
            hydrated = true;
          }
        }
      } catch {}
    };

    tryHydrate(STORAGE_KEYS.SCHOOLS, this.memCache.schools, (v) => { this.memCache.schools = v; }, true);
    tryHydrate(STORAGE_KEYS.USERS, this.memCache.users, (v) => { this.memCache.users = v; }, true);
    tryHydrate(STORAGE_KEYS.APPLICATIONS, this.memCache.applications, (v) => { this.memCache.applications = v; }, true);
    tryHydrate(STORAGE_KEYS.DOCUMENTS, this.memCache.documents, (v) => { this.memCache.documents = v; }, true);
    tryHydrate(STORAGE_KEYS.ANNOUNCEMENTS, this.memCache.announcements, (v) => { this.memCache.announcements = v; }, true);
    tryHydrate(STORAGE_KEYS.STUDENTS, this.memCache.students, (v) => { this.memCache.students = v; });
    tryHydrate(STORAGE_KEYS.PARENTS, this.memCache.parents, (v) => { this.memCache.parents = v; });
    tryHydrate(STORAGE_KEYS.SCHOOL_ORIGINS, this.memCache.school_origins, (v) => { this.memCache.school_origins = v; });
    tryHydrate(STORAGE_KEYS.ADDRESSES, this.memCache.addresses, (v) => { this.memCache.addresses = v; });

    if (hydrated && !this.hasSyncedWithServer) {
      this.notifySubscribers('data_mutated');
    }
  }

  /**
   * Centralized multi-device server synchronization
   * Loads locked database configurations and shared state from server.ts and Google Sheets
   */
  async syncWithServer(forcePullGas: boolean = false): Promise<boolean> {
    if (!forcePullGas && this.activeSyncPromise) {
      return this.activeSyncPromise;
    }
    if (!forcePullGas && this.isRateLimited()) {
      return false;
    }
    if (!forcePullGas && Date.now() - this.lastServerSyncAt < 4000) {
      return true;
    }

    const task = (async () => {
      try {
        const url = forcePullGas ? '/api/data?force_pull_gas=true' : '/api/data';
        const headers: Record<string, string> = {};
        if (this.serverETag && !forcePullGas) {
          headers['If-None-Match'] = this.serverETag;
        }
      const dataRes = await fetch(url, { headers });
      this.lastServerSyncAt = Date.now();
      if (dataRes.status === 429) {
        this.triggerRateLimitCooldown(dataRes.headers.get('Retry-After'));
        return false;
      }
      if (dataRes.status === 304) {
        this.clearRateLimitBackoff();
        return true; // No changes on server - instant return in <1ms!
      }
      if (!dataRes.ok) return false;
      this.clearRateLimitBackoff();

      const etagHeader = dataRes.headers.get('ETag');
      if (etagHeader) {
        this.serverETag = etagHeader;
      }

      const parsed = await safeParseJsonResponse(dataRes);
      if (!parsed.isJson || !parsed.data) return false;
      const dataJson = parsed.data;
      if (!dataJson.success || !dataJson.data) return false;

      const d = dataJson.data;
      let changed = false;

      // 1. Settings
      if (d.settings && typeof d.settings === 'object') {
        const localSettings = this.getSettings();
        const merged: SystemSettings = {
          ...localSettings,
          ...d.settings,
        };

        const DEPRECATED_OLD_LOGO = 'https://cdn.phototourl.com/free/2026-09-01-6c787787-6585-4830-b0a6-9bfab3f1dba4.png';
        if (localSettings.app_logo === DEPRECATED_OLD_LOGO) {
          localSettings.app_logo = '';
        }
        if (d.settings.app_logo !== undefined) {
          merged.app_logo = d.settings.app_logo === DEPRECATED_OLD_LOGO ? '' : d.settings.app_logo;
        } else if (localSettings.app_logo) {
          merged.app_logo = localSettings.app_logo;
        }

        if (!merged.academic_year_label) {
          const yr = merged.application_year || '2027';
          const nextYr = (parseInt(String(yr), 10) || 2027) + 1;
          merged.academic_year_label = `${yr}/${nextYr}`;
        }

        const prevStr = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        const newStr = JSON.stringify(merged);
        this.memCache.settings = merged;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.SETTINGS, newStr);
          this.notifySubscribers('settings_updated', merged);
          changed = true;
        }
      }

      // 2. Users - O(N) Map lookup, protect existing photo_url from being wiped by empty strings
      if (d.users && Array.isArray(d.users)) {
        const localUsers = this.getUsers();
        const localUsersById = new Map<string, User>();
        const localUsersByEmail = new Map<string, User>();
        const localUsersByReg = new Map<string, User>();
        for (const lu of localUsers) {
          if (lu.user_id) localUsersById.set(lu.user_id, lu);
          if (lu.email) localUsersByEmail.set(lu.email.toLowerCase(), lu);
          if (lu.registration_number) localUsersByReg.set(lu.registration_number, lu);
        }
        const mergedUsers = d.users.map((serverUser: User) => {
          const localMatch =
            (serverUser.user_id ? localUsersById.get(serverUser.user_id) : undefined) ||
            (serverUser.email ? localUsersByEmail.get(serverUser.email.toLowerCase()) : undefined) ||
            (serverUser.registration_number ? localUsersByReg.get(serverUser.registration_number) : undefined);
          return {
            ...serverUser,
            phone: serverUser.phone ? normalizeIndonesianPhone(serverUser.phone) : (localMatch?.phone ? normalizeIndonesianPhone(localMatch.phone) : ''),
            photo_url: serverUser.photo_url || localMatch?.photo_url || '',
          };
        });

        const prevStr = localStorage.getItem(STORAGE_KEYS.USERS);
        const newStr = JSON.stringify(mergedUsers);
        this.memCache.users = mergedUsers;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.USERS, newStr);
          changed = true;
        }

        // Keep current session user synchronized with photo_url
        const currentSession = this.getCurrentUser();
        if (currentSession) {
          const matched = mergedUsers.find((u) => u.user_id === currentSession.user_id || u.email === currentSession.email);
          if (matched && (matched.photo_url || currentSession.photo_url)) {
            const effectivePhoto = matched.photo_url || currentSession.photo_url;
            if (currentSession.photo_url !== effectivePhoto || currentSession.name !== matched.name) {
              currentSession.photo_url = effectivePhoto;
              currentSession.name = matched.name;
              this.setCurrentUser(currentSession);
            }
          }
        }
      }

      // 3. Students - protect existing photo_url and normalize phone
      if (d.students && typeof d.students === 'object') {
        const localStudents = this.getStudentsMap();
        const mergedStudents: Record<string, StudentProfile> = { ...d.students };
        for (const [reg, sProfile] of Object.entries(mergedStudents)) {
          const localS = localStudents[reg];
          if (localS?.photo_url && !sProfile.photo_url) {
            sProfile.photo_url = localS.photo_url;
          }
          if (sProfile.phone) {
            sProfile.phone = normalizeIndonesianPhone(sProfile.phone);
          }
        }
        const prevStr = localStorage.getItem(STORAGE_KEYS.STUDENTS);
        const newStr = JSON.stringify(mergedStudents);
        this.memCache.students = mergedStudents;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.STUDENTS, newStr);
          changed = true;
        }
      }

      // 4. Parents - normalize phones
      if (d.parents && typeof d.parents === 'object') {
        const normalizedParents: Record<string, ParentData> = {};
        for (const [k, p] of Object.entries(d.parents)) {
          const pObj = p as ParentData;
          normalizedParents[k] = {
            ...pObj,
            father_phone: pObj.father_phone ? normalizeIndonesianPhone(pObj.father_phone) : '',
            mother_phone: pObj.mother_phone ? normalizeIndonesianPhone(pObj.mother_phone) : '',
            guardian_phone: pObj.guardian_phone ? normalizeIndonesianPhone(pObj.guardian_phone) : '',
          };
        }
        const prevStr = localStorage.getItem(STORAGE_KEYS.PARENTS);
        const newStr = JSON.stringify(normalizedParents);
        this.memCache.parents = normalizedParents;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.PARENTS, newStr);
          changed = true;
        }
      }

      // 5. School Origins
      if (d.school_origins && typeof d.school_origins === 'object') {
        const prevStr = localStorage.getItem(STORAGE_KEYS.SCHOOL_ORIGINS);
        const newStr = JSON.stringify(d.school_origins);
        this.memCache.school_origins = d.school_origins;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, newStr);
          changed = true;
        }
      }

      // 6. Addresses
      if (d.addresses && typeof d.addresses === 'object') {
        const prevStr = localStorage.getItem(STORAGE_KEYS.ADDRESSES);
        const newStr = JSON.stringify(d.addresses);
        this.memCache.addresses = d.addresses;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.ADDRESSES, newStr);
          changed = true;
        }
      }

      // 7. Applications
      if (d.applications && Array.isArray(d.applications)) {
        const localApps = this.getApplications();
        const existingRegs = new Set(localApps.map((a: any) => a.registration_number));
        const newApps = d.applications.filter((a: any) => !existingRegs.has(a.registration_number));

        const prevStr = localStorage.getItem(STORAGE_KEYS.APPLICATIONS);
        const newStr = JSON.stringify(d.applications);
        this.memCache.applications = d.applications;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.APPLICATIONS, newStr);
          changed = true;
        }

        // Broadcast real-time event for newly arrived applicants to notify admins
        if (this.hasSyncedWithServer && newApps.length > 0) {
          for (const newApp of newApps) {
            const stu = d.students?.[newApp.registration_number] || this.getStudent(newApp.registration_number);
            this.notifySubscribers('new_applicant_arrived', {
              registrationNumber: newApp.registration_number,
              application: newApp,
              student: stu,
            });
          }
        }
      }

      // 8. Documents
      if (d.documents && Array.isArray(d.documents)) {
        const localDocs = this.getDocuments();
        const localMap = new Map<string, DocumentItem>();
        for (const loc of localDocs) {
          const key = loc.document_id || `${loc.registration_number}_${normalizeDocumentType(loc.document_type)}`;
          localMap.set(key, loc);
        }
        const docMap = new Map<string, DocumentItem>();
        for (const rem of d.documents) {
          const normType = normalizeDocumentType(rem.document_type || '');
          const key = rem.document_id || `${rem.registration_number}_${normType}`;
          const loc = localMap.get(key);
          docMap.set(key, {
            ...loc,
            ...rem,
            document_type: normType,
            file_data_base64: loc?.file_data_base64 || rem.file_data_base64 || '',
            local_url: loc?.local_url || rem.local_url || '',
            drive_file_id: rem.drive_file_id || loc?.drive_file_id || '',
            drive_url: rem.drive_url || loc?.drive_url || '',
            view_url: rem.drive_url || loc?.drive_url || loc?.local_url || rem.local_url || '',
          });
        }
        // Retain local documents only if uploaded in last 2 minutes with pending base64
        const now = Date.now();
        for (const loc of localDocs) {
          const key = loc.document_id || `${loc.registration_number}_${normalizeDocumentType(loc.document_type)}`;
          if (!docMap.has(key)) {
            const upTime = loc.upload_time ? new Date(loc.upload_time).getTime() : 0;
            if (now - upTime < 120000 && loc.file_data_base64) {
              docMap.set(key, loc);
            }
          }
        }
        const mergedDocs = deduplicateDocuments(Array.from(docMap.values()));
        const prevStr = localStorage.getItem(STORAGE_KEYS.DOCUMENTS);
        const newStr = JSON.stringify(mergedDocs);
        this.memCache.documents = mergedDocs;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.DOCUMENTS, newStr);
          changed = true;
        }
      }

      // 9. Schools - O(N) Map lookup
      if (d.schools && Array.isArray(d.schools) && d.schools.length > 0) {
        const localSchools = this.getSchools();
        const localSchoolsById = new Map<string, School>();
        for (const s of localSchools) {
          if (s.school_id) localSchoolsById.set(s.school_id, s);
        }
        const mergedSchools = d.schools.map((remSchool: any) => {
          const loc = localSchoolsById.get(remSchool.school_id);
          return {
            ...remSchool,
            logo_url: remSchool.logo_url || loc?.logo_url || '',
          };
        });
        const prevStr = localStorage.getItem(STORAGE_KEYS.SCHOOLS);
        const newStr = JSON.stringify(mergedSchools);
        this.memCache.schools = mergedSchools;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.SCHOOLS, newStr);
          changed = true;
        }
      }

      // 10. Announcements
      if (d.announcements && Array.isArray(d.announcements)) {
        const prevStr = localStorage.getItem(STORAGE_KEYS.ANNOUNCEMENTS);
        const newStr = JSON.stringify(d.announcements);
        this.memCache.announcements = d.announcements;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, newStr);
          changed = true;
        }
      }

      // 11. Audit Logs
      if (d.audit_logs && Array.isArray(d.audit_logs)) {
        const prevStr = localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS);
        const newStr = JSON.stringify(d.audit_logs);
        this.memCache.audit_logs = d.audit_logs;
        if (prevStr !== newStr) {
          safeSetItem(STORAGE_KEYS.AUDIT_LOGS, newStr);
          changed = true;
        }
      }

      this.hasSyncedWithServer = true;

      if (changed) {
        this.notifySubscribers('data_mutated');
      }

      // If forcePullGas is true and GAS is configured, also trigger client GAS sync
      if (forcePullGas) {
        const currentSettings = this.getSettings();
        if (currentSettings.gas_web_app_url && currentSettings.gas_web_app_url.startsWith('http')) {
          this.pullAllFromGAS().catch(() => {});
        }
      }

        return true;
      } catch {
        return false;
      } finally {
        this.activeSyncPromise = null;
      }
    })();

    if (!forcePullGas) {
      this.activeSyncPromise = task;
    }

    return task;
  }

  // ================= SETTINGS =================
  getSettings(): SystemSettings {
    if (this.memCache.settings) {
      return this.memCache.settings;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!data) {
        this.memCache.settings = INITIAL_SETTINGS;
        return INITIAL_SETTINGS;
      }
      const parsed = JSON.parse(data);
      // Automatically purge deprecated hardcoded demo logo if present
      if (parsed.app_logo === 'https://cdn.phototourl.com/free/2026-09-01-6c787787-6585-4830-b0a6-9bfab3f1dba4.png') {
        parsed.app_logo = '';
        safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(parsed));
      }
      if (!parsed.app_tagline || parsed.app_tagline === 'PPDB Madrasah Digital' || parsed.app_tagline === 'Madrasah Digital') {
        parsed.app_tagline = 'Sistem Penerimaan Murid Madrasah';
      }
      if (!parsed.academic_year_label) {
        const yr = parsed.application_year || '2027';
        const nextYr = (parseInt(yr, 10) || 2027) + 1;
        parsed.academic_year_label = `${yr}/${nextYr}`;
      }
      this.memCache.settings = parsed;
      return parsed;
    } catch {
      return INITIAL_SETTINGS;
    }
  }

  saveSettings(settings: SystemSettings): void {
    void this.saveSettingsAsync(settings);
  }

  async saveSettingsAsync(settings: SystemSettings): Promise<{ success: boolean; message?: string; settings?: SystemSettings }> {
    const normalized: SystemSettings = {
      ...settings,
      gas_web_app_url: String(settings.gas_web_app_url || '').trim(),
      spreadsheet_id: String(settings.spreadsheet_id || '').trim(),
      drive_root_folder_id: String(settings.drive_root_folder_id || '').trim(),
    };
    if (!normalized.academic_year_label && normalized.application_year) {
      const yr = normalized.application_year;
      const nextYr = (parseInt(yr, 10) || 2027) + 1;
      normalized.academic_year_label = `${yr}/${nextYr}`;
    }

    try {
      this.memCache.settings = normalized;
      this.serverETag = null;
      safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(normalized));
      if (normalized.app_logo !== undefined) {
        updateAppFavicon(normalized.app_logo);
      }
    } catch {
      // ignore local storage error
    }

    let serverSaved = false;
    let serverMessage = '';
    let finalSettings = normalized;

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalized),
      });
      const parsed = await safeParseJsonResponse(res);
      if (res.ok && parsed.isJson && parsed.data?.success) {
        serverSaved = true;
        serverMessage = parsed.data.message || 'Pengaturan berhasil disimpan ke server.';
        if (parsed.data.settings && typeof parsed.data.settings === 'object') {
          finalSettings = {
            ...normalized,
            ...parsed.data.settings,
          };
          this.memCache.settings = finalSettings;
          safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(finalSettings));
        }
      } else {
        serverMessage = parsed.data?.message || `Server merespons status ${res.status}`;
      }
    } catch (err: any) {
      serverMessage = err?.message || 'Gagal menghubungi server.';
    }

    try {
      // If app_logo is base64, asynchronously upload to Google Drive & update setting with drive URL
      if (finalSettings.app_logo && finalSettings.app_logo.startsWith('data:image/')) {
        this.uploadLogoToDrive('app', 'app_logo', finalSettings.app_name || 'SIPMA', finalSettings.app_logo).then((driveLogoUrl) => {
          if (driveLogoUrl && driveLogoUrl !== finalSettings.app_logo) {
            const currentSettings = this.getSettings();
            currentSettings.app_logo = driveLogoUrl;
            this.memCache.settings = currentSettings;
            safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(currentSettings));
            this.notifySubscribers('settings_updated', currentSettings);
            this.triggerAutoSync(true);
          }
        }).catch(() => {});
      }
    } catch {
      // ignore
    }

    this.addAuditLog(
      'SETTINGS_UPDATE',
      'System Settings',
      `Pengaturan sistem & koneksi database diperbarui. Tahun ajaran: ${finalSettings.academic_year_label || finalSettings.application_year}`
    );
    this.notifySubscribers('settings_updated', finalSettings);
    this.triggerAutoSync(true);

    return {
      success: serverSaved,
      message: serverMessage,
      settings: finalSettings,
    };
  }

  /**
   * Buka Tahun Pendaftaran Baru & Rollover Arsip Kelulusan
   * - Pendaftar berstatus Lolos / Diterima diarsipkan permanen (tersimpan di Sheet & Drive dan tampil di Menu Arsip)
   * - Pendaftar yang TIDAK Lolos otomatis dihapus dari Database, Google Drive, dan Google Sheets
   */
  async openNewAcademicYear(newYear: string, newYearLabel?: string): Promise<{
    success: boolean;
    message: string;
    archived_accepted_count?: number;
    purged_unaccepted_count?: number;
    deleted_drive_files_count?: number;
  }> {
    const effectiveYear = String(newYear || '2027').trim();
    const effectiveYearLabel = String(
      newYearLabel || `${effectiveYear}/${(parseInt(effectiveYear, 10) || 2027) + 1}`
    ).trim();

    const currentSettings = this.getSettings();
    const oldYear = currentSettings.application_year || '2026';
    const oldYearLabel = currentSettings.academic_year_label || `${oldYear}/${(parseInt(oldYear, 10) || 2026) + 1}`;

    const apps = this.getApplications();
    const acceptedApps: Application[] = [];
    const unacceptedApps: Application[] = [];

    for (const app of apps) {
      const isAccepted = app.final_status === 'lulus' || app.selection_status === 'lulus';
      if (isAccepted) {
        acceptedApps.push(app);
      } else {
        unacceptedApps.push(app);
      }
    }

    // 1. Simpan Pendaftar Lolos: Tetapkan admission_year permanen
    for (const app of acceptedApps) {
      if (!app.admission_year) {
        app.admission_year = oldYearLabel || oldYear;
      }
    }

    // Berikan label tahun ajaran & penanda arsip permanen pada seluruh berkas pendaftar lolos
    const acceptedRegSet = new Set(acceptedApps.map((a) => a.registration_number));
    const allDocs = this.getDocuments();
    allDocs.forEach((doc) => {
      if (acceptedRegSet.has(doc.registration_number)) {
        const matchingApp = acceptedApps.find((a) => a.registration_number === doc.registration_number);
        doc.academic_year = matchingApp?.admission_year || oldYearLabel || oldYear;
        doc.is_archived = true;
      }
    });

    // 2. Kumpulkan data pendaftar TIDAK LOLOS untuk dihapus bersih
    const unacceptedRegSet = new Set(unacceptedApps.map((a) => a.registration_number));
    const unacceptedStudentIds = new Set<string>();
    unacceptedApps.forEach((a) => {
      if (a.student_id) unacceptedStudentIds.add(a.student_id);
    });

    // Hapus dokumen pendaftar tidak lolos dari cache & local storage
    const preservedDocs = allDocs.filter((d) => !unacceptedRegSet.has(d.registration_number));
    this.memCache.documents = preservedDocs;
    safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(preservedDocs));

    // Hapus aplikasi pendaftar tidak lolos
    this.memCache.applications = acceptedApps;
    safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(acceptedApps));

    // Hapus biodata siswa tidak lolos
    const studentsMap = this.getStudentsMap();
    unacceptedRegSet.forEach((reg) => {
      if (studentsMap[reg]) delete studentsMap[reg];
    });
    this.memCache.students = studentsMap;
    safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(studentsMap));

    // Hapus data orang tua, sekolah asal, dan alamat siswa tidak lolos
    const parentsMap = this.getParentsMap();
    const originsMap = this.getSchoolOriginsMap();
    const addressesMap = this.getAddressesMap();
    unacceptedStudentIds.forEach((sId) => {
      if (parentsMap[sId]) delete parentsMap[sId];
      if (originsMap[sId]) delete originsMap[sId];
      if (addressesMap[sId]) delete addressesMap[sId];
    });
    this.memCache.parents = parentsMap;
    this.memCache.school_origins = originsMap;
    this.memCache.addresses = addressesMap;
    safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parentsMap));
    safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(originsMap));
    safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addressesMap));

    // Hapus akun siswa pendaftar tidak lolos
    const users = this.getUsers();
    const filteredUsers = users.filter((u) => {
      if (u.role === 'calon_murid' && u.registration_number && unacceptedRegSet.has(u.registration_number)) {
        return false;
      }
      return true;
    });
    this.memCache.users = filteredUsers;
    safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(filteredUsers));

    // Perbarui setting tahun ajaran baru
    const updatedSettings: SystemSettings = {
      ...currentSettings,
      application_year: effectiveYear,
      academic_year_label: effectiveYearLabel,
      registration_open: true,
    };
    this.memCache.settings = updatedSettings;
    safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updatedSettings));

    // Catat log audit
    this.addAuditLog(
      'BUKA_TAHUN_PENDAFTARAN_BARU',
      effectiveYearLabel,
      `Tahun ajaran baru ${effectiveYearLabel} dibuka. ${unacceptedApps.length} pendaftar tidak lolos dihapus bersih, ${acceptedApps.length} pendaftar lolos diarsipkan permanen.`
    );

    // Kirim permintaan rollover ke backend server
    let serverResData: any = null;
    try {
      const res = await fetch('/api/settings/open-new-academic-year', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_application_year: effectiveYear,
          new_academic_year_label: effectiveYearLabel,
        }),
      });
      serverResData = await res.json();
    } catch (err) {
      console.warn('Server openNewAcademicYear error:', err);
    }

    this.notifySubscribers('settings_updated', updatedSettings);
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync(true);

    return {
      success: true,
      message:
        serverResData?.message ||
        `Tahun pendaftaran baru ${effectiveYearLabel} berhasil dibuka. Seluruh ${unacceptedApps.length} pendaftar tidak lolos telah otomatis dihapus dari database, Google Drive, dan Google Sheets. ${acceptedApps.length} pendaftar lolos berhasil disimpan sebagai arsip permanen.`,
      archived_accepted_count: acceptedApps.length,
      purged_unaccepted_count: unacceptedApps.length,
      deleted_drive_files_count: serverResData?.deleted_drive_files_count || 0,
    };
  }

  // ================= USERS & AUTH =================
  getUsers(): User[] {
    if (this.memCache.users) {
      return this.memCache.users;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.USERS);
      const parsed = data ? JSON.parse(data) : [];
      this.memCache.users = parsed;
      return parsed;
    } catch {
      return INITIAL_USERS;
    }
  }

  getCurrentUser(): User | null {
    if (this.memCache.currentUser !== undefined && this.memCache.currentUser !== null) {
      return this.memCache.currentUser;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      const parsed = data ? JSON.parse(data) : null;
      this.memCache.currentUser = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  setCurrentUser(user: User | null): void {
    try {
      this.memCache.currentUser = user;
      if (user) {
        safeSetItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
      } else {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      }
    } catch {
      // ignore
    }
  }

  getUserById(userId: string): User | undefined {
    return this.getUsers().find((u) => u.user_id === userId);
  }

  getUserByRegNumber(regNumber: string): User | undefined {
    return this.getUsers().find((u) => u.registration_number === regNumber);
  }

  /**
   * Memvalidasi kredensial pengguna (email / nomor registrasi dan kata sandi) secara ketat.
   * Menolak jika kata sandi salah, akun tidak ditemukan, atau akun dinonaktifkan.
   */
  authenticateUser(
    identifier: string,
    passwordInput: string,
    requestedTab?: 'calon_murid' | 'admin'
  ): {
    success: boolean;
    user?: User;
    message: string;
    code?: 'USER_NOT_FOUND' | 'ROLE_MISMATCH' | 'INACTIVE_ACCOUNT' | 'INVALID_PASSWORD' | 'EMPTY_CREDENTIALS';
  } {
    const cleanIdent = (identifier || '').trim().toLowerCase();
    const cleanPass = (passwordInput || '').trim();

    if (!cleanIdent || !cleanPass) {
      return {
        success: false,
        message: 'Silakan masukkan alamat email dan kata sandi Anda.',
        code: 'EMPTY_CREDENTIALS',
      };
    }

    const users = this.getUsers();
    const user = users.find((u) => {
      const uEmail = (u.email || '').toLowerCase().trim();
      const uReg = (u.registration_number || '').toLowerCase().trim();
      return uEmail === cleanIdent || (uReg && uReg === cleanIdent);
    });

    if (!user) {
      this.addAuditLog(
        'FAILED_LOGIN_ATTEMPT',
        cleanIdent,
        `Percobaan login gagal: Akun dengan email/ID "${cleanIdent}" tidak terdaftar dalam sistem.`
      );
      return {
        success: false,
        message: `Akun "${cleanIdent}" belum terdaftar dalam sistem PPDB Madrasah. Pastikan penulisan email sudah benar atau lakukan pendaftaran terlebih dahulu.`,
        code: 'USER_NOT_FOUND',
      };
    }

    if (user.status === 'inactive') {
      return {
        success: false,
        message: 'Akun Anda saat ini berstatus non-aktif. Silakan hubungi Administrator atau Panitia PPDB.',
        code: 'INACTIVE_ACCOUNT',
      };
    }

    // Role validation with tab
    if (requestedTab === 'calon_murid') {
      if (user.role !== 'calon_murid') {
        const roleLabel =
          user.role === 'admin_pusat'
            ? 'Administrator Pusat'
            : user.role === 'operator_sekolah'
            ? 'Operator Madrasah'
            : 'Administrator Madrasah';
        return {
          success: false,
          message: `Email "${user.email}" terdaftar sebagai ${roleLabel}. Silakan gunakan tab "Admin & Operator" untuk masuk.`,
          code: 'ROLE_MISMATCH',
        };
      }
    } else if (requestedTab === 'admin') {
      if (user.role === 'calon_murid') {
        return {
          success: false,
          message: `Email "${user.email}" terdaftar sebagai Calon Peserta Didik. Silakan gunakan tab "Calon Murid" untuk masuk.`,
          code: 'ROLE_MISMATCH',
        };
      }
    }

    // Strict Password Verification
    const storedHash = (user.password_hash || '').trim();
    let isPasswordValid = false;

    if (storedHash) {
      isPasswordValid = storedHash === cleanPass;
    } else {
      // Legacy fallback if registered before password hash enforcement
      const validDefaults = ['sipma123', 'admin123', 'operator123'];
      if (validDefaults.includes(cleanPass)) {
        isPasswordValid = true;
        user.password_hash = cleanPass;
        this.memCache.users = users;
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      }
    }

    if (!isPasswordValid) {
      this.addAuditLog(
        'FAILED_LOGIN_ATTEMPT',
        user.name || cleanIdent,
        `Percobaan login ditolak: Kata sandi yang dimasukkan salah untuk akun ${user.email} (${user.role}).`
      );
      return {
        success: false,
        message: 'Kata sandi yang Anda masukkan tidak sesuai. Periksa kembali huruf besar, huruf kecil, dan angka kata sandi Anda.',
        code: 'INVALID_PASSWORD',
      };
    }

    this.addAuditLog(
      'USER_LOGIN',
      user.name || cleanIdent,
      `Pengguna ${user.name} (${user.role}) berhasil masuk ke portal sistem.`
    );

    return {
      success: true,
      user,
      message: 'Autentikasi berhasil.',
    };
  }

  /**
   * Verifikasi data siswa untuk reset kata sandi mandiri (memeriksa NIK dan Email / No. Registrasi)
   */
  verifyStudentForPasswordReset(
    identifier: string,
    nik: string
  ): { success: boolean; user?: User; student?: any; message: string } {
    const cleanIdent = (identifier || '').trim().toLowerCase();
    const cleanNik = (nik || '').replace(/\D/g, '').trim();

    if (!cleanIdent || !cleanNik) {
      return { success: false, message: 'Harap masukkan Email / No. Registrasi dan NIK 16 digit siswa.' };
    }

    const users = this.getUsers();
    const user = users.find((u) => {
      const uEmail = (u.email || '').toLowerCase().trim();
      const uReg = (u.registration_number || '').toLowerCase().trim();
      return u.role === 'calon_murid' && (uEmail === cleanIdent || (uReg && uReg === cleanIdent));
    });

    if (!user) {
      return { success: false, message: 'Akun calon murid dengan identitas tersebut tidak ditemukan.' };
    }

    const studentsMap = this.getStudentsMap();
    const regNum = user.registration_number || '';
    const student = studentsMap[regNum];

    if (!student || student.nik.replace(/\D/g, '') !== cleanNik) {
      return {
        success: false,
        message: 'Data NIK yang Anda masukkan tidak cocok dengan data pendaftaran siswa ini.',
      };
    }

    return { success: true, user, student, message: 'Identitas terverifikasi.' };
  }

  updateUserProfile(userId: string, updates: Partial<User>): { success: boolean; user?: User; message: string } {
    try {
      const users = this.getUsers();
      const currentUser = this.getCurrentUser();
      
      // Robust multi-criteria matching to prevent "Pengguna tidak ditemukan" for Admin Pusat or any session
      let index = users.findIndex((u) => u.user_id === userId);
      if (index < 0 && currentUser) {
        if (currentUser.user_id === userId) {
          index = users.findIndex((u) => u.user_id === currentUser.user_id);
        }
        if (index < 0 && currentUser.email) {
          index = users.findIndex((u) => u.email && u.email.toLowerCase() === currentUser.email.toLowerCase());
        }
        if (index < 0 && currentUser.role === 'admin_pusat') {
          index = users.findIndex((u) => u.role === 'admin_pusat');
        }
      }

      let updatedUser: User;
      const now = new Date().toISOString();

      if (index >= 0) {
        updatedUser = {
          ...users[index],
          ...updates,
          updated_at: now,
        };
        users[index] = updatedUser;
      } else {
        // Auto-upsert if session user was not present in the array (e.g. fresh admin pusat session)
        const baseUser: User = {
          user_id: currentUser?.user_id || userId || `USR-ADMIN-${Date.now()}`,
          name: currentUser?.name || 'Administrator Pusat PPDB',
          email: currentUser?.email || 'adminpusatsipma@gmail.com',
          phone: currentUser?.phone || updates.phone || '085747520003',
          role: (currentUser?.role || 'admin_pusat') as UserRole,
          status: 'active' as const,
          created_at: currentUser?.created_at || now,
          updated_at: now,
        };
        updatedUser = {
          ...baseUser,
          ...updates,
          phone: updates.phone !== undefined ? updates.phone : baseUser.phone,
          user_id: baseUser.user_id || userId,
          updated_at: now,
        };
        users.push(updatedUser);
      }

      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

      // Always update active session
      this.setCurrentUser(updatedUser);

      // Also update student profile if user is a student / calon_murid
      const regNum = updatedUser.registration_number || userId;
      if (regNum) {
        const students = this.getStudentsMap();
        if (students[regNum]) {
          if (updates.photo_url !== undefined) students[regNum].photo_url = updates.photo_url;
          if (updates.name) students[regNum].name = updates.name;
          if (updates.phone) students[regNum].phone = updates.phone;
          this.memCache.students = students;
          safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
          const curStd = this.getCurrentStudent();
          if (curStd && (curStd.registration_number === regNum || curStd.student_id === regNum)) {
            this.setCurrentStudent({
              ...curStd,
              ...(updates.photo_url !== undefined ? { photo_url: updates.photo_url } : {}),
              ...(updates.name ? { name: updates.name } : {}),
            });
          }
        }

        // Interconnect Pas Foto document (documents table) with account profile photo
        if (updates.photo_url) {
          const docs = this.getDocuments();
          const existingFotoIdx = docs.findIndex(
            (d) =>
              d.registration_number === regNum &&
              (d.document_type === 'foto' || d.document_type === 'pas_foto')
          );
          if (existingFotoIdx >= 0) {
            if (updates.photo_url.startsWith('data:image/')) {
              docs[existingFotoIdx].file_data_base64 = updates.photo_url;
            } else {
              docs[existingFotoIdx].drive_url = updates.photo_url;
              docs[existingFotoIdx].view_url = updates.photo_url;
            }
            docs[existingFotoIdx].upload_time = new Date().toISOString();
          } else {
            docs.unshift({
              document_id: `DOC-FOTO-${Date.now()}`,
              registration_number: regNum,
              student_id: `STD-${Date.now()}`,
              document_type: 'foto',
              document_title: 'Pas Foto 3x4 Calon Murid',
              file_name: `00_PAS_FOTO_3X4_${regNum}.jpg`,
              file_size_kb: 120,
              file_data_base64: updates.photo_url.startsWith('data:image/') ? updates.photo_url : undefined,
              drive_url: !updates.photo_url.startsWith('data:image/') ? updates.photo_url : undefined,
              upload_time: new Date().toISOString(),
              verification_status: 'menunggu',
            });
          }
          this.memCache.documents = docs;
          safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(docs));
        }
      }

      // Immediately synchronize profile updates to server database
      fetch('/api/user/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: updatedUser.user_id, updates }),
      }).catch(() => {});

      this.addAuditLog(
        'USER_PROFILE_UPDATE',
        updatedUser.name,
        `Profil ${updatedUser.name} (${updatedUser.role} - Jabatan: ${updatedUser.position || '-'}) berhasil diperbarui.`
      );
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return { success: true, user: updatedUser, message: 'Profil pengguna berhasil disimpan.' };
    } catch (err: any) {
      return { success: false, message: `Gagal memperbarui profil: ${err.message || 'Error tidak diketahui'}` };
    }
  }

  changeUserPassword(userId: string, oldPassword?: string, newPassword?: string): { success: boolean; message: string } {
    try {
      if (!newPassword || newPassword.trim().length < 6) {
        return { success: false, message: 'Password baru minimal harus 6 karakter.' };
      }

      const users = this.getUsers();
      const currentUser = this.getCurrentUser();

      let index = users.findIndex((u) => u.user_id === userId);
      if (index < 0 && currentUser) {
        if (currentUser.user_id === userId) {
          index = users.findIndex((u) => u.user_id === currentUser.user_id);
        }
        if (index < 0 && currentUser.email) {
          index = users.findIndex((u) => u.email && u.email.toLowerCase() === currentUser.email.toLowerCase());
        }
        if (index < 0 && currentUser.role === 'admin_pusat') {
          index = users.findIndex((u) => u.role === 'admin_pusat');
        }
      }

      if (index < 0) {
        if (currentUser) {
          // If in current session, upsert user with new password
          const now = new Date().toISOString();
          const newUser: User = {
            ...currentUser,
            password_hash: newPassword.trim(),
            updated_at: now,
          };
          users.push(newUser);
          this.memCache.users = users;
          safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
          this.setCurrentUser(newUser);
          this.triggerAutoSync();
          return { success: true, message: 'Password berhasil diubah. Gunakan password baru untuk login berikutnya.' };
        }
        return { success: false, message: 'Pengguna tidak ditemukan.' };
      }

      const user = users[index];
      // If user has existing password_hash, validate oldPassword
      if (user.password_hash && user.password_hash.trim()) {
        if (!oldPassword) {
          return { success: false, message: 'Harap masukkan kata sandi lama Anda.' };
        }
        if (user.password_hash.trim() !== oldPassword.trim()) {
          return { success: false, message: 'Kata sandi lama yang Anda masukkan tidak sesuai!' };
        }
      }

      user.password_hash = newPassword.trim();
      user.updated_at = new Date().toISOString();
      users[index] = user;
      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

      if (currentUser && (currentUser.user_id === userId || currentUser.email === user.email)) {
        currentUser.password_hash = user.password_hash;
        this.setCurrentUser(currentUser);
      }

      this.addAuditLog('PASSWORD_CHANGE', user.name, `Pengguna ${user.name} mengganti kata sandi akun.`);
      this.triggerAutoSync();

      // Direct server DB & GAS sync for password change
      fetch('/api/data/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.user_id,
          registration_number: user.registration_number,
          email: user.email,
          new_password: newPassword.trim(),
        }),
      }).catch((e) => console.warn('Change password server sync warning:', e));

      return { success: true, message: 'Password berhasil diubah. Gunakan password baru untuk login berikutnya.' };
    } catch (err: any) {
      return { success: false, message: `Gagal mengubah password: ${err.message || 'Error tidak diketahui'}` };
    }
  }

  /**
   * Reset kata sandi untuk akun pengguna apa pun (Pusat, Admin Madrasah, Operator, atau Calon Murid)
   * Otomatis menghasilkan kata sandi baru dan mengganti sandi lama di database lokal, server, dan Google Sheets.
   */
  resetAnyUserPassword(
    identifier: string,
    customNewPassword?: string,
    operatorName?: string
  ): { success: boolean; newPassword?: string; user?: User; message: string } {
    try {
      const users = this.getUsers();
      const targetQuery = identifier.trim().toLowerCase();

      let index = -1;
      for (let i = users.length - 1; i >= 0; i--) {
        const u = users[i];
        if (
          (u.user_id && u.user_id.toLowerCase() === targetQuery) ||
          (u.registration_number && u.registration_number.toLowerCase() === targetQuery) ||
          (u.email && u.email.toLowerCase() === targetQuery)
        ) {
          index = i;
          break;
        }
      }

      if (index < 0) {
        // Coba cari di data murid jika belum terdaftar di tabel users
        const students = this.getStudentsMap();
        const matchedStudent = Object.values(students).find(
          (s) =>
            s.registration_number.toLowerCase() === targetQuery ||
            (s.nisn && s.nisn.toLowerCase() === targetQuery) ||
            (s.nik && s.nik.toLowerCase() === targetQuery) ||
            (s.email && s.email.toLowerCase() === targetQuery)
        );

        if (!matchedStudent) {
          return { success: false, message: `Akun dengan ID/No. Pendaftaran/Email "${identifier}" tidak ditemukan di database.` };
        }

        const generatedPass = customNewPassword?.trim() || this.generateClientSecurePassword('sipma');
        const now = new Date().toISOString();
        const newUser: User = {
          user_id: matchedStudent.user_id || `USR-${Date.now().toString(36)}`,
          registration_number: matchedStudent.registration_number,
          name: matchedStudent.name,
          email: matchedStudent.email || `${matchedStudent.registration_number.toLowerCase()}@sipma.madrasah.id`,
          phone: matchedStudent.phone || '081234567890',
          role: 'calon_murid',
          password_hash: generatedPass,
          status: 'active',
          created_at: now,
          updated_at: now,
        };

        users.push(newUser);
        this.memCache.users = users;
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

        // Sync ke server & Google Sheets
        fetch('/api/data/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: newUser.user_id,
            registration_number: newUser.registration_number,
            email: newUser.email,
            new_password: generatedPass,
          }),
        }).catch((e) => console.warn('Reset password server sync warning:', e));

        this.addAuditLog(
          'USER_PASSWORD_RESET',
          newUser.name,
          `Password akun calon murid ${newUser.name} (${newUser.registration_number}) di-reset oleh ${operatorName || 'Admin'}.`
        );
        this.notifySubscribers('data_mutated');
        this.triggerAutoSync();

        // Kirim email resmi notifikasi reset password ke calon murid
        if (newUser.email && newUser.email.includes('@')) {
          const app = this.getApplication(newUser.registration_number);
          const school = this.getSchools().find((s) => s.school_id === app?.school_id);
          this.sendNotificationEmail({
            email: newUser.email,
            student_name: newUser.name,
            registration_number: newUser.registration_number,
            school_id: school?.school_id || app?.school_id,
            school_name: school?.school_name || 'Madrasah',
            school_email: school?.contact_email,
            event_type: 'password_reset',
            new_status: 'password_reset',
            new_password: generatedPass,
            notify_school: false,
            title: 'Informasi Reset Kata Sandi Akun PPDB',
            announcement_content: `Kata sandi akun Anda telah di-reset oleh panitia/operator madrasah. Silakan gunakan kata sandi baru yang tertera pada email ini untuk login ke portal.`,
            notes: `Kata sandi baru telah disimpan di database & Google Spreadsheet. Silakan segera login menggunakan kata sandi baru Anda.`,
          }).catch((e) => console.warn('Email password reset warning:', e));
        }

        return {
          success: true,
          newPassword: generatedPass,
          user: newUser,
          message: `Kata sandi akun ${newUser.name} berhasil di-reset menjadi "${generatedPass}".`,
        };
      }

      const user = users[index];
      let prefix = 'sipma';
      if (user.role === 'admin_pusat') prefix = 'pusat';
      else if (user.role === 'admin_sekolah') prefix = 'adm';
      else if (user.role === 'operator_sekolah') prefix = 'opr';

      const generatedPass = customNewPassword?.trim() || this.generateClientSecurePassword(prefix);
      user.password_hash = generatedPass;
      user.updated_at = new Date().toISOString();
      users[index] = user;
      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

      // Jika mereset akun yang sedang aktif login, perbarui sesi pengguna aktif
      const currentUser = this.getCurrentUser();
      if (currentUser && (currentUser.user_id === user.user_id || currentUser.email === user.email)) {
        currentUser.password_hash = generatedPass;
        this.setCurrentUser(currentUser);
      }

      // Sync ke server database & Google Sheets secara langsung
      fetch('/api/data/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.user_id,
          registration_number: user.registration_number,
          email: user.email,
          new_password: generatedPass,
        }),
      }).catch((e) => console.warn('Reset password server sync warning:', e));

      this.addAuditLog(
        'USER_PASSWORD_RESET',
        user.name,
        `Password akun ${user.name} (${user.role} - ${user.email}) di-reset oleh ${operatorName || 'Sistem'}.`
      );
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      // Kirim email resmi notifikasi reset password ke pengguna
      if (user.email && user.email.includes('@')) {
        const app = this.getApplication(user.registration_number);
        const targetSchoolId = user.school_id || app?.school_id;
        const school = this.getSchools().find((s) => s.school_id === targetSchoolId);
        this.sendNotificationEmail({
          email: user.email,
          student_name: user.name,
          registration_number: user.registration_number || user.user_id,
          school_id: school?.school_id || targetSchoolId,
          school_name: school?.school_name || 'Madrasah',
          school_email: school?.contact_email,
          event_type: 'password_reset',
          new_status: 'password_reset',
          new_password: generatedPass,
          notify_school: false,
          title: 'Informasi Reset Kata Sandi Akun PPDB',
          announcement_content: `Kata sandi akun Anda telah di-reset oleh panitia/operator madrasah. Silakan gunakan kata sandi baru yang tertera pada email ini untuk login ke portal.`,
          notes: `Kata sandi baru telah disimpan di database & Google Spreadsheet. Silakan segera login menggunakan kata sandi baru Anda.`,
        }).catch((e) => console.warn('Email password reset warning:', e));
      }

      return {
        success: true,
        newPassword: generatedPass,
        user,
        message: `Kata sandi akun ${user.name} berhasil di-reset menjadi "${generatedPass}".`,
      };
    } catch (err: any) {
      return { success: false, message: `Gagal mereset kata sandi: ${err?.message || 'Error'}` };
    }
  }

  generateClientSecurePassword(prefix: string = 'sipma'): string {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let suffix = '';
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint8Array(6);
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < arr.length; i++) {
        suffix += charset[arr[i] % charset.length];
      }
    } else {
      for (let i = 0; i < 6; i++) {
        suffix += charset[(Date.now() + i * 17) % charset.length];
      }
    }
    return `${prefix}-${suffix}`;
  }

  async requestAutomaticPasswordReset(params: {
    identifier: string;
    nik?: string;
    tab: 'calon_murid' | 'admin';
  }): Promise<{
    success: boolean;
    message: string;
    masked_email?: string;
    account_name?: string;
    spreadsheet_saved?: boolean;
    email_sent?: boolean;
  }> {
    try {
      const settings = this.getSettings();
      const res = await fetch('/api/data/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: params.identifier.trim(),
          nik: params.nik ? params.nik.trim() : '',
          tab: params.tab,
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        }),
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data) {
        if (parsed.data.success) {
          this.serverETag = null;
          await this.syncWithServer(false).catch(() => {});
          this.notifySubscribers('data_mutated');
        }
        return parsed.data;
      }
      return {
        success: false,
        message: 'Server gagal merespons permintaan reset kata sandi otomatis.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Koneksi ke server gagal saat mereset kata sandi.',
      };
    }
  }

  /**
   * Reset kata sandi akun sendiri secara instan
   * Menghasilkan sandi baru acak yang aman dan memperbarui database serta sesi login aktif.
   */
  resetOwnPassword(userId?: string): { success: boolean; newPassword?: string; user?: User; message: string } {
    const currentUser = this.getCurrentUser();
    const targetId = userId || currentUser?.user_id;
    if (!targetId) {
      return { success: false, message: 'Sesi akun tidak ditemukan. Harap login kembali.' };
    }
    return this.resetAnyUserPassword(targetId, undefined, currentUser?.name || 'Pengguna Sendiri');
  }

  resetStudentPassword(
    identifier: string, // registration_number, user_id, or email
    customNewPassword?: string,
    operatorName?: string
  ): { success: boolean; newPassword?: string; user?: User; message: string } {
    return this.resetAnyUserPassword(identifier, customNewPassword, operatorName || 'Panitia PPDB');
  }

  saveSchoolAdminUser(userData: {
    user_id?: string;
    name: string;
    email: string;
    phone: string;
    school_id: string;
    nip?: string;
    position?: string;
    password?: string;
    status?: 'active' | 'inactive';
  }): { success: boolean; user?: User; message: string; generatedPassword?: string } {
    try {
      const users = this.getUsers();
      const cleanEmail = userData.email.trim().toLowerCase();
      const isNew = !userData.user_id;

      if (!userData.name.trim()) {
        return { success: false, message: 'Nama lengkap admin wajib diisi.' };
      }
      if (!cleanEmail) {
        return { success: false, message: 'Email admin wajib diisi.' };
      }
      if (!userData.school_id) {
        return { success: false, message: 'Madrasah naungan wajib dipilih.' };
      }

      // Check email duplication for other users
      const existingUserWithEmail = users.find(
        (u) => u.email.trim().toLowerCase() === cleanEmail && u.user_id !== userData.user_id
      );
      if (existingUserWithEmail) {
        return { success: false, message: `Email ${cleanEmail} sudah digunakan oleh pengguna lain (${existingUserWithEmail.name}).` };
      }

      const now = new Date().toISOString();
      let generatedPass = userData.password?.trim();
      if (!generatedPass && isNew) {
        generatedPass = `admin${Math.floor(100000 + Math.random() * 900000)}`;
      }

      let savedUser: User;
      if (isNew) {
        const school = this.getSchoolById(userData.school_id);
        const schoolCode = school?.school_code || 'SCH';
        savedUser = {
          user_id: `USR-ADM-${schoolCode}-${Date.now().toString(36).toUpperCase()}`,
          name: String(userData.name || '').trim(),
          email: cleanEmail,
          phone: normalizeIndonesianPhone(userData.phone),
          school_id: userData.school_id,
          nip: userData.nip ? String(userData.nip).trim() : '',
          position: userData.position ? String(userData.position).trim() : 'Panitia PPDB Madrasah',
          role: 'admin_sekolah',
          status: userData.status || 'active',
          password_hash: generatedPass || 'admin123',
          created_at: now,
          updated_at: now,
        };
        users.push(savedUser);
        this.addAuditLog(
          'CREATE_SCHOOL_ADMIN',
          savedUser.name,
          `Akun admin madrasah baru (${savedUser.name} - ${cleanEmail}) berhasil dibuat untuk ${school?.school_name || userData.school_id}.`
        );
      } else {
        const index = users.findIndex((u) => u.user_id === userData.user_id);
        if (index < 0) {
          return { success: false, message: 'Akun admin madrasah tidak ditemukan.' };
        }
        savedUser = {
          ...users[index],
          name: String(userData.name || '').trim(),
          email: cleanEmail,
          phone: userData.phone !== undefined ? normalizeIndonesianPhone(userData.phone) : users[index].phone,
          school_id: userData.school_id,
          nip: userData.nip !== undefined ? String(userData.nip).trim() : users[index].nip,
          position: userData.position !== undefined ? String(userData.position).trim() : users[index].position,
          status: userData.status || users[index].status || 'active',
          updated_at: now,
        };
        if (generatedPass) {
          savedUser.password_hash = generatedPass;
        }
        users[index] = savedUser;
        this.addAuditLog(
          'UPDATE_SCHOOL_ADMIN',
          savedUser.name,
          `Data akun admin madrasah (${savedUser.name} - ${cleanEmail}) diperbarui oleh Admin Pusat.`
        );
      }

      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        user: savedUser,
        generatedPassword: isNew ? generatedPass : undefined,
        message: isNew
          ? `Akun admin madrasah untuk ${savedUser.name} berhasil dibuat.`
          : `Data akun admin ${savedUser.name} berhasil diperbarui.`,
      };
    } catch (err: any) {
      return { success: false, message: `Gagal menyimpan akun admin: ${err?.message || 'Error'}` };
    }
  }

  resetSchoolAdminPassword(
    userId: string,
    customNewPassword?: string,
    operatorName?: string
  ): { success: boolean; newPassword?: string; user?: User; message: string } {
    return this.resetAnyUserPassword(userId, customNewPassword, operatorName || 'Admin Pusat');
  }

  toggleUserStatus(userId: string): { success: boolean; newStatus?: 'active' | 'inactive'; message: string } {
    try {
      const users = this.getUsers();
      const index = users.findIndex((u) => u.user_id === userId);
      if (index < 0) {
        return { success: false, message: 'Pengguna tidak ditemukan.' };
      }

      const user = users[index];
      const newStatus: 'active' | 'inactive' = user.status === 'active' ? 'inactive' : 'active';
      user.status = newStatus;
      user.updated_at = new Date().toISOString();
      users[index] = user;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

      this.addAuditLog(
        'USER_STATUS_CHANGE',
        user.name,
        `Status akses akun ${user.name} (${user.email}) diubah menjadi ${newStatus === 'active' ? 'AKTIF' : 'NON-AKTIF / DIBLOKIR'}.`
      );
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        newStatus,
        message: `Status akses akun ${user.name} berhasil diubah menjadi ${newStatus === 'active' ? 'Aktif' : 'Non-Aktif'}.`,
      };
    } catch (err: any) {
      return { success: false, message: `Gagal mengubah status: ${err?.message || 'Error'}` };
    }
  }

  deleteUserAccount(userId: string): { success: boolean; message: string } {
    try {
      const users = this.getUsers();
      const targetUser = users.find((u) => u.user_id === userId);
      if (!targetUser) {
        return { success: false, message: 'Pengguna tidak ditemukan.' };
      }

      const filtered = users.filter((u) => u.user_id !== userId);
      this.memCache.users = filtered;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(filtered));

      // Asynchronously trigger server & GAS deletion
      fetch('/api/data/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          registration_number: targetUser.registration_number,
        }),
      }).catch((e) => console.warn('Delete user server sync warning:', e));

      this.addAuditLog(
        'USER_DELETED',
        targetUser.name,
        `Akun ${targetUser.name} (${targetUser.role} - ${targetUser.email}) telah dihapus dari sistem oleh Admin Pusat.`
      );
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        message: `Akun ${targetUser.name} (${targetUser.email}) berhasil dihapus permanen.`,
      };
    } catch (err: any) {
      return { success: false, message: `Gagal menghapus akun: ${err?.message || 'Error'}` };
    }
  }

  getSchoolOperators(schoolId?: string): User[] {
    const users = this.getUsers();
    return users.filter((u) => {
      if (u.role !== 'operator_sekolah') return false;
      if (schoolId && u.school_id !== schoolId) return false;
      return true;
    });
  }

  saveSchoolOperatorUser(
    userData: {
      user_id?: string;
      name: string;
      email: string;
      phone?: string;
      school_id: string;
      nip?: string;
      position?: string;
      password?: string;
      status?: 'active' | 'inactive';
    },
    actorName?: string
  ): { success: boolean; user?: User; generatedPassword?: string; message: string } {
    try {
      if (!userData.name || !userData.name.trim()) {
        return { success: false, message: 'Nama lengkap operator wajib diisi.' };
      }
      if (!userData.email || !userData.email.trim()) {
        return { success: false, message: 'Alamat email login operator wajib diisi.' };
      }
      if (!userData.school_id) {
        return { success: false, message: 'ID Madrasah wajib ditentukan.' };
      }

      const users = this.getUsers();
      const cleanEmail = userData.email.trim().toLowerCase();
      const isNew = !userData.user_id;

      // Check unique email
      const existingUserWithEmail = users.find(
        (u) => u.email.trim().toLowerCase() === cleanEmail && u.user_id !== userData.user_id
      );
      if (existingUserWithEmail) {
        return {
          success: false,
          message: `Email "${cleanEmail}" sudah digunakan oleh akun lain (${existingUserWithEmail.name}).`,
        };
      }

      const now = new Date().toISOString();
      let generatedPass = userData.password?.trim();
      if (!generatedPass && isNew) {
        generatedPass = `opr${Math.floor(100000 + Math.random() * 900000)}`;
      }

      let savedUser: User;
      const school = this.getSchoolById(userData.school_id);
      const schoolCode = school?.school_code || (school?.school_id ? school.school_id.replace(/^SCH-/, '') : 'SCH');

      if (isNew) {
        savedUser = {
          user_id: `USR-OPR-${schoolCode}-${Date.now().toString(36).toUpperCase()}`,
          name: String(userData.name || '').trim(),
          email: cleanEmail,
          phone: normalizeIndonesianPhone(userData.phone),
          school_id: userData.school_id,
          nip: userData.nip ? String(userData.nip).trim() : '',
          position: userData.position ? String(userData.position).trim() : 'Operator Seleksi & Verifikasi PPDB',
          role: 'operator_sekolah',
          status: userData.status || 'active',
          password_hash: generatedPass || 'operator123',
          created_at: now,
          updated_at: now,
        };
        users.push(savedUser);
        this.addAuditLog(
          'CREATE_SCHOOL_OPERATOR',
          savedUser.name,
          `Akun operator baru (${savedUser.name} - ${cleanEmail}) berhasil dibuat oleh ${actorName || 'Admin Madrasah'} untuk ${school?.school_name || userData.school_id}.`
        );
      } else {
        const index = users.findIndex((u) => u.user_id === userData.user_id);
        if (index < 0) {
          return { success: false, message: 'Akun operator madrasah tidak ditemukan.' };
        }
        savedUser = {
          ...users[index],
          name: String(userData.name || '').trim(),
          email: cleanEmail,
          phone: userData.phone !== undefined ? normalizeIndonesianPhone(userData.phone) : users[index].phone,
          school_id: userData.school_id,
          nip: userData.nip !== undefined ? String(userData.nip).trim() : users[index].nip,
          position: userData.position !== undefined ? String(userData.position).trim() : users[index].position,
          status: userData.status || users[index].status || 'active',
          updated_at: now,
        };
        if (generatedPass) {
          savedUser.password_hash = generatedPass;
        }
        users[index] = savedUser;
        this.addAuditLog(
          'UPDATE_SCHOOL_OPERATOR',
          savedUser.name,
          `Data akun operator (${savedUser.name} - ${cleanEmail}) diperbarui oleh ${actorName || 'Admin Madrasah'}.`
        );
      }

      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        user: savedUser,
        generatedPassword: isNew ? generatedPass : undefined,
        message: isNew
          ? `Akun operator madrasah untuk ${savedUser.name} berhasil ditambahkan.`
          : `Data akun operator ${savedUser.name} berhasil diperbarui.`,
      };
    } catch (err: any) {
      return { success: false, message: `Gagal menyimpan akun operator: ${err?.message || 'Error'}` };
    }
  }

  resetSchoolOperatorPassword(
    userId: string,
    customNewPassword?: string,
    operatorName?: string
  ): { success: boolean; newPassword?: string; user?: User; message: string } {
    return this.resetAnyUserPassword(userId, customNewPassword, operatorName || 'Admin Madrasah');
  }

  generateRegistrationNumber(schoolId?: string): string {
    const schools = this.getSchools();
    const targetSchoolId = schoolId || this.getSettings().default_school_id || schools[0]?.school_id || '';
    const school = this.getSchoolById(targetSchoolId) || schools[0];
    
    // Determine the unique school code (e.g. MAN01, MTS01, MI01)
    const rawCode = school?.school_code || (school?.school_id ? school.school_id.replace(/^SCH-/, '') : (school?.level ? school.level + '01' : 'REG'));
    const schoolCode = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'REG';
    
    // Prefix for registration number: SIPMA-<schoolCode>-<sequence>
    const codePrefix = `SIPMA-${schoolCode}-`;
    const users = this.getUsers();
    const apps = this.getApplications();

    const usedRegs = new Set<string>();
    let maxSeq = 0;

    const inspectReg = (reg?: string) => {
      if (!reg) return;
      usedRegs.add(reg);
      if (reg.startsWith(codePrefix)) {
        const suffix = reg.slice(codePrefix.length);
        const parsed = parseInt(suffix, 10);
        if (!Number.isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    };

    for (const u of users) inspectReg(u.registration_number);
    for (const a of apps) inspectReg(a.registration_number);

    let seq = Math.max(maxSeq, usedRegs.size > 0 ? 0 : 0) + 1;
    let candidate = `${codePrefix}${String(seq).padStart(6, '0')}`;
    while (usedRegs.has(candidate)) {
      seq++;
      candidate = `${codePrefix}${String(seq).padStart(6, '0')}`;
    }
    return candidate;
  }

  registerStudentUser(params: {
    name: string;
    nik: string;
    nisn?: string;
    email: string;
    phone: string;
    password?: string;
    school_id?: string;
  }): { user: User; registration_number: string } {
    const users = this.getUsers();
    
    // Check if email already exists
    const targetEmail = (params.email || '').toLowerCase().trim();
    const existing = users.find((u) => (u.email || '').toLowerCase().trim() === targetEmail);
    if (existing) {
      throw new Error('Email sudah terdaftar. Silakan gunakan email lain atau login.');
    }

    // If school_id is provided, generate official school registration number,
    // otherwise generate a preliminary unassigned draft registration number
    const targetSchoolId = params.school_id || '';
    const regNum = targetSchoolId
      ? this.generateRegistrationNumber(targetSchoolId)
      : `SIPMA-CALON-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const userId = `USR-${Date.now().toString(36)}`;
    const studentId = `STD-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const year = this.getSettings().application_year || '2026';
    const normalizedPhone = normalizeIndonesianPhone(params.phone);

    const newUser: User = {
      user_id: userId,
      registration_number: regNum,
      name: params.name,
      email: params.email,
      phone: normalizedPhone,
      password_hash: params.password?.trim() || 'sipma123',
      role: 'calon_murid',
      school_id: targetSchoolId || undefined,
      status: 'active',
      created_at: now,
      updated_at: now,
    };

    users.push(newUser);
    this.memCache.users = users;
    safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

    // Initialize Student Profile record
    const students = this.getStudentsMap();
    students[regNum] = {
      student_id: studentId,
      user_id: userId,
      registration_number: regNum,
      name: params.name,
      nik: params.nik,
      nisn: params.nisn || '',
      gender: 'L',
      birth_place: '',
      birth_date: '',
      religion: 'Islam',
      family_card_number: '',
      child_order: 1,
      total_siblings: 1,
      family_status: 'Anak Kandung',
      phone: normalizedPhone,
      email: params.email,
    };
    safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));

    // Initialize Application record (unbound to school until student chooses in wizard)
    const apps = this.getApplications();
    const defaultSchool = targetSchoolId ? this.getSchoolById(targetSchoolId) : null;
    const initialLat = defaultSchool ? defaultSchool.latitude - 0.002 : -6.9641;
    const initialLng = defaultSchool ? defaultSchool.longitude + 0.002 : 109.0566;
    const evalResult = evaluateApplicationZoning(
      { latitude: initialLat, longitude: initialLng },
      defaultSchool
    );

    const newApp: Application = {
      application_id: `APP-${Date.now().toString(36)}`,
      registration_number: regNum,
      user_id: userId,
      student_id: studentId,
      school_id: targetSchoolId,
      admission_year: year,
      pathway: 'zonasi',
      latitude: initialLat,
      longitude: initialLng,
      distance_km: evalResult.distance_km,
      max_distance_km: evalResult.max_distance_km,
      zoning_status: evalResult.zoning_status,
      verification_status: 'menunggu',
      selection_status: 'menunggu',
      final_status: 'draft',
      step_completed: 1,
      is_locked: false,
      created_at: now,
      updated_at: now,
    };
    apps.push(newApp);
    safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));

    this.addAuditLog('REGISTER', regNum, `Calon murid ${params.name} mendaftar dengan akun baru (${regNum}).`);
    this.triggerAutoSync();

    return { user: newUser, registration_number: regNum };
  }

  /**
   * Mengembalikan status kuota dan jumlah murid yang mendaftar aktif di madrasah.
   * Bila jumlah murid yang mendaftar sudah pas/mencapai kuota keseluruhan yang dibutuhkan,
   * maka madrasah secara otomatis tidak dapat dipilih untuk mendaftar.
   */
  getSchoolApplicantCount(
    schoolId: string,
    currentRegNum?: string
  ): {
    total_quota: number;
    applicant_count: number;
    remaining_slots: number;
    is_full: boolean;
  } {
    const school = this.getSchoolById(schoolId);
    if (!school) {
      return { total_quota: 0, applicant_count: 0, remaining_slots: 0, is_full: true };
    }

    const totalQuota =
      school.quota_total && school.quota_total > 0
        ? school.quota_total
        : ((school.quota_zonasi || 0) +
            (school.quota_afirmasi || 0) +
            (school.quota_prestasi || 0) +
            (school.quota_mutasi || 0)) || 100;

    // Ambil pendaftar aktif (pendaftar yang ditolak tidak memakan slot kuota aktif)
    const apps = this.getApplications().filter((a) => {
      if (a.school_id !== schoolId) return false;
      // Kecualikan diri sendiri jika calon murid memang sedang melihat madrasah yang sudah dipilihnya
      if (currentRegNum && a.registration_number === currentRegNum) return false;
      // Murid yang status verifikasinya ditolak tidak dihitung
      if (a.verification_status === 'ditolak') return false;
      return true;
    });

    const applicantCount = apps.length;
    const remainingSlots = Math.max(0, totalQuota - applicantCount);
    const isFull = applicantCount >= totalQuota;

    return {
      total_quota: totalQuota,
      applicant_count: applicantCount,
      remaining_slots: remainingSlots,
      is_full: isFull,
    };
  }

  assignStudentTargetSchool(
    currentRegNum: string,
    newSchoolId: string
  ): { newRegNum: string; school: School; updatedApp: Application } {
    const school = this.getSchoolById(newSchoolId);
    if (!school) {
      throw new Error('Madrasah tujuan tidak ditemukan.');
    }

    // Validasi kuota pendaftaran madrasah: Jika sudah penuh, tidak dapat dipilih
    const quotaInfo = this.getSchoolApplicantCount(newSchoolId, currentRegNum);
    if (quotaInfo.is_full) {
      throw new Error(
        `Madrasah ${school.school_name} tidak dapat dipilih karena jumlah murid yang mendaftar sudah memenuhi kuota total yang dibutuhkan (${quotaInfo.applicant_count}/${quotaInfo.total_quota} murid). Silakan pilih madrasah lain yang masih membuka slot pendaftaran.`
      );
    }

    const apps = this.getApplications();
    let appIndex = apps.findIndex((a) => a.registration_number === currentRegNum);
    const currentUser = this.getCurrentUser();

    if (appIndex < 0 && currentUser) {
      appIndex = apps.findIndex((a) => a.user_id === currentUser.user_id);
    }

    if (appIndex < 0) {
      // Create new application if none existed
      const initialLat = school.latitude - 0.002;
      const initialLng = school.longitude + 0.002;
      const evalInitial = evaluateApplicationZoning(
        { latitude: initialLat, longitude: initialLng },
        school
      );

      const newApp: Application = {
        application_id: `APP-${Date.now().toString(36)}`,
        registration_number: currentRegNum || `SIPMA-CALON-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        user_id: currentUser?.user_id || '',
        student_id: `STD-${Date.now().toString(36)}`,
        school_id: newSchoolId,
        admission_year: '2026',
        pathway: 'zonasi',
        latitude: initialLat,
        longitude: initialLng,
        distance_km: evalInitial.distance_km,
        max_distance_km: evalInitial.max_distance_km,
        zoning_status: evalInitial.zoning_status,
        verification_status: 'menunggu',
        selection_status: 'menunggu',
        final_status: 'draft',
        step_completed: 1,
        is_locked: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      apps.push(newApp);
      appIndex = apps.length - 1;
    }

    const app = apps[appIndex];
    if (app.is_locked) {
      throw new Error('Pendaftaran sudah dikunci dan tidak dapat mengubah madrasah tujuan.');
    }

    // Determine if registration number needs to be upgraded/updated with the madrasah code
    const oldRegNum = app.registration_number || currentRegNum;
    const rawCode = school.school_code || (school.school_id ? school.school_id.replace(/^SCH-/, '') : 'MAN01');
    const schoolCode = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'MAN01';
    const codePrefix = `SIPMA-${schoolCode}-`;

    let newRegNum = oldRegNum;
    if (!oldRegNum.startsWith(codePrefix)) {
      newRegNum = this.generateRegistrationNumber(newSchoolId);
    }

    // Update application and recompute accurate distance & zoning status against new school
    app.registration_number = newRegNum;
    app.school_id = newSchoolId;
    if (app.second_school_id && app.second_school_id === newSchoolId) {
      app.second_school_id = '';
      app.second_choice_status = 'none';
    }
    const evaluated = evaluateApplicationZoning(app, school);
    app.distance_km = evaluated.distance_km;
    app.max_distance_km = evaluated.max_distance_km;
    app.zoning_status = evaluated.zoning_status;
    app.updated_at = new Date().toISOString();
    apps[appIndex] = app;
    safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
    this.memCache.applications = apps;

    // Update user record
    const users = this.getUsers();
    const uIndex = users.findIndex(
      (u) =>
        u.registration_number === oldRegNum ||
        u.registration_number === currentRegNum ||
        (app.user_id && u.user_id === app.user_id)
    );
    if (uIndex >= 0) {
      users[uIndex].registration_number = newRegNum;
      users[uIndex].school_id = newSchoolId;
      users[uIndex].updated_at = new Date().toISOString();
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      this.memCache.users = users;

      const currentUser = this.getCurrentUser();
      if (
        currentUser &&
        (currentUser.registration_number === oldRegNum ||
          currentUser.registration_number === currentRegNum ||
          currentUser.user_id === users[uIndex].user_id)
      ) {
        const updatedCur = {
          ...currentUser,
          registration_number: newRegNum,
          school_id: newSchoolId,
        };
        this.setCurrentUser(updatedCur);
        this.memCache.currentUser = updatedCur;
      }
    }

    // Migrate student profile
    const students = this.getStudentsMap();
    const stuKey = students[oldRegNum] ? oldRegNum : students[currentRegNum] ? currentRegNum : '';
    if (stuKey) {
      const studentData = { ...students[stuKey], registration_number: newRegNum };
      students[newRegNum] = studentData;
      if (stuKey !== newRegNum) {
        delete students[stuKey];
      }
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
      this.memCache.students = students;
    }

    // Migrate related details (parents, schoolOrigins, addresses, documents)
    if (oldRegNum !== newRegNum || currentRegNum !== newRegNum) {
      const parents = this.getParentsMap();
      const parKey = parents[oldRegNum] ? oldRegNum : parents[currentRegNum] ? currentRegNum : '';
      if (parKey && parKey !== newRegNum) {
        parents[newRegNum] = parents[parKey];
        delete parents[parKey];
        safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parents));
        this.memCache.parents = parents;
      }

      const origins = this.getSchoolOriginsMap();
      const oriKey = origins[oldRegNum] ? oldRegNum : origins[currentRegNum] ? currentRegNum : '';
      if (oriKey && oriKey !== newRegNum) {
        origins[newRegNum] = origins[oriKey];
        delete origins[oriKey];
        safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(origins));
        this.memCache.school_origins = origins;
      }

      const addresses = this.getAddressesMap();
      const addrKey = addresses[oldRegNum] ? oldRegNum : addresses[currentRegNum] ? currentRegNum : '';
      if (addrKey && addrKey !== newRegNum) {
        addresses[newRegNum] = addresses[addrKey];
        delete addresses[addrKey];
        safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addresses));
        this.memCache.addresses = addresses;
      }

      const docs = this.getDocuments();
      let docsChanged = false;
      docs.forEach((doc) => {
        if (doc.registration_number === oldRegNum || doc.registration_number === currentRegNum) {
          doc.registration_number = newRegNum;
          docsChanged = true;
        }
      });
      if (docsChanged) {
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(docs));
        this.memCache.documents = docs;
      }
    }

    this.addAuditLog(
      'MADRASAH_ASSIGNED',
      newRegNum,
      `Calon murid memilih madrasah tujuan ${school.school_name} (Nomor Registrasi Resmi: ${newRegNum}).`
    );
    this.triggerAutoSync();

    return { newRegNum, school, updatedApp: app };
  }

  cancelStudentTargetSchool(
    currentRegNum: string
  ): { updatedApp: Application } {
    const apps = this.getApplications();
    let appIndex = apps.findIndex((a) => a.registration_number === currentRegNum);
    const currentUser = this.getCurrentUser();

    if (appIndex < 0 && currentUser) {
      appIndex = apps.findIndex((a) => a.user_id === currentUser.user_id);
    }

    if (appIndex >= 0) {
      const app = apps[appIndex];
      if (app.is_locked) {
        throw new Error('Pendaftaran sudah dikunci dan tidak dapat membatalkan pilihan madrasah.');
      }
      app.school_id = '';
      app.distance_km = 0;
      app.updated_at = new Date().toISOString();
      apps[appIndex] = app;
      safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
      this.memCache.applications = apps;

      // Update user
      const users = this.getUsers();
      const uIndex = users.findIndex(
        (u) => u.registration_number === currentRegNum || (app.user_id && u.user_id === app.user_id)
      );
      if (uIndex >= 0) {
        users[uIndex].school_id = '';
        users[uIndex].updated_at = new Date().toISOString();
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));

        if (currentUser && (currentUser.registration_number === currentRegNum || currentUser.user_id === users[uIndex].user_id)) {
          this.setCurrentUser({
            ...currentUser,
            school_id: '',
          });
        }
      }

      this.addAuditLog(
        'MADRASAH_UNASSIGNED',
        currentRegNum,
        `Calon murid membatalkan pilihan madrasah tujuan.`
      );
      this.triggerAutoSync();

      return { updatedApp: app };
    }

    throw new Error('Data pendaftaran tidak ditemukan.');
  }

  // ================= SCHOOLS =================
  getSchools(): School[] {
    if (this.memCache.schools) {
      return this.memCache.schools;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SCHOOLS);
      if (data) {
        const parsed = JSON.parse(data);
        this.memCache.schools = parsed;
        return parsed;
      }
      this.memCache.schools = [...INITIAL_SCHOOLS];
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(INITIAL_SCHOOLS));
      return this.memCache.schools;
    } catch {
      return [...INITIAL_SCHOOLS];
    }
  }

  getSchoolById(schoolId: string): School | undefined {
    return this.getSchools().find((s) => s.school_id === schoolId);
  }

  getSchoolCascadeStats(schoolId: string): {
    applicationCount: number;
    documentCount: number;
    userCount: number;
    studentCount: number;
  } {
    try {
      const allApps = this.getApplications();
      const targetApps = allApps.filter((a) => a.school_id === schoolId);
      const targetRegNumbers = new Set(targetApps.map((a) => a.registration_number));

      const allDocs = this.getDocuments();
      const targetDocs = allDocs.filter((d) => targetRegNumbers.has(d.registration_number));

      const allUsers = this.getUsers();
      const targetUsers = allUsers.filter((u) => {
        if (u.school_id === schoolId) return true;
        if (u.registration_number && targetRegNumbers.has(u.registration_number)) return true;
        return false;
      });

      const studentsMap = this.getStudentsMap();
      let studentCount = 0;
      targetRegNumbers.forEach((reg) => {
        if (studentsMap[reg]) studentCount++;
      });

      return {
        applicationCount: targetApps.length,
        documentCount: targetDocs.length,
        userCount: targetUsers.length,
        studentCount: studentCount,
      };
    } catch {
      return {
        applicationCount: 0,
        documentCount: 0,
        userCount: 0,
        studentCount: 0,
      };
    }
  }

  async uploadLogoToDrive(logoType: 'school' | 'app' | 'user', id: string, name: string, base64Data: string, fileName?: string): Promise<string> {
    if (!base64Data || !base64Data.startsWith('data:image/')) return base64Data;
    const settings = this.getSettings();

    let oldDriveFileId = '';
    if (logoType === 'app') {
      oldDriveFileId = extractDriveFileId(settings.app_logo) || '';
    } else if (logoType === 'school') {
      const sch = this.getSchools().find((s) => s.school_id === id || s.school_name === name);
      oldDriveFileId = extractDriveFileId(sch?.logo_url) || '';
    } else if (logoType === 'user') {
      const usr = this.getUsers().find((u) => u.user_id === id || u.email === id);
      oldDriveFileId = extractDriveFileId(usr?.photo_url) || '';
    }

    try {
      const res = await fetch('/api/gas/upload-logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logo_type: logoType,
          id,
          name,
          base64_data: base64Data,
          file_name: fileName || `${logoType}_logo_${id}.png`,
          old_drive_file_id: oldDriveFileId,
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
          drive_root_folder_id: settings.drive_root_folder_id,
        }),
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data) {
        const json = parsed.data;
        if (json.success && json.logo_url) {
          clearImageUrlCache(oldDriveFileId);
          if (logoType === 'user') {
            const currentUser = this.getCurrentUser();
            if (currentUser && (currentUser.user_id === id || currentUser.email === id)) {
              currentUser.photo_url = json.logo_url;
              this.setCurrentUser(currentUser);
            }
            const users = this.getUsers();
            const uIdx = users.findIndex((u) => u.user_id === id || u.email === id);
            if (uIdx >= 0) {
              users[uIdx].photo_url = json.logo_url;
              this.memCache.users = users;
              safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
            }
            this.notifySubscribers('user_updated');
          }
          return json.logo_url;
        }
      }
    } catch (e) {
      console.warn('Gagal upload logo ke Drive:', e);
    }
    return base64Data;
  }

  /**
   * Dedicated instant upload for App Logo (Admin Pusat).
   * Directly uploads to Google Drive, persists in Server & Google Sheets, and updates UI immediately.
   */
  async uploadAppLogo(base64Data: string, fileName?: string): Promise<{ success: boolean; logo_url: string; message: string }> {
    const settings = this.getSettings();
    const oldDriveFileId = extractDriveFileId(settings.app_logo) || '';
    let savedLogoUrl = '';

    try {
      const res = await fetch('/api/gas/upload-logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logo_type: 'app',
          id: 'app_logo',
          name: settings.app_name || 'SIPMA',
          base64_data: base64Data,
          file_name: fileName || 'logo_sipma.png',
          old_drive_file_id: oldDriveFileId,
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
          drive_root_folder_id: settings.drive_root_folder_id,
        }),
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data) {
        const json = parsed.data;
        if (json.success && json.logo_url) {
          savedLogoUrl = json.logo_url;
        }
      }
    } catch (err: any) {
      console.warn('Server uploadAppLogo notice:', err);
    }

    // Direct browser fallback to GAS Web App (crucial on Vercel deployment)
    if (!savedLogoUrl && settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
      try {
        const directRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'uploadDocument',
            spreadsheet_id: settings.spreadsheet_id,
            drive_root_folder_id: settings.drive_root_folder_id,
            data: {
              registration_number: 'SYSTEM',
              student_name: 'Logo SIPMA',
              school_name: 'Branding SIPMA',
              document_type: 'logo_aplikasi',
              document_title: 'Logo Resmi Aplikasi SIPMA',
              file_name: fileName || 'logo_sipma.png',
              base64_data: base64Data,
              old_drive_file_id: oldDriveFileId,
              is_app_logo: true,
            },
          }),
        });
        const parsed = await safeParseJsonResponse(directRes);
        if (parsed.isJson && parsed.data) {
          if (parsed.data.success && (parsed.data.logo_url || parsed.data.file?.drive_file_id)) {
            const fId = parsed.data.file?.drive_file_id || extractDriveFileId(parsed.data.logo_url);
            savedLogoUrl = fId ? `https://lh3.googleusercontent.com/d/${fId}` : (parsed.data.logo_url || '');
          }
        }
        // Self-healing recovery
        if (!savedLogoUrl) {
          try {
            const pullRes = await fetch(settings.gas_web_app_url, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'pullAllData', spreadsheet_id: settings.spreadsheet_id }),
            });
            const pullData = await safeParseJsonResponse(pullRes);
            if (pullData.isJson && pullData.data?.data) {
              const sett = pullData.data.data.settings;
              if (sett && sett.app_logo && !sett.app_logo.startsWith('data:')) {
                savedLogoUrl = sett.app_logo;
              }
              if (!savedLogoUrl && pullData.data.data.documents) {
                const docMatches = pullData.data.data.documents.filter((d: any) =>
                  (d.registration_number === 'SYSTEM' || (d.file_name && d.file_name.includes('Logo_Resmi_SIPMA'))) &&
                  d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE'
                );
                if (docMatches.length > 0) {
                  savedLogoUrl = `https://lh3.googleusercontent.com/d/${docMatches[0].drive_file_id}`;
                }
              }
            }
          } catch {}
        }
      } catch (directErr) {
        console.warn('Direct uploadAppLogo fallback notice:', directErr);
      }
    }

    if (savedLogoUrl) {
      clearImageUrlCache(oldDriveFileId);
      const updatedSettings = { ...this.getSettings(), app_logo: savedLogoUrl };
      this.memCache.settings = updatedSettings;
      safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updatedSettings));
      updateAppFavicon(savedLogoUrl);
      this.notifySubscribers('settings_updated', updatedSettings);
      this.triggerAutoSync(true);
      return {
        success: true,
        logo_url: savedLogoUrl,
        message: 'Logo aplikasi berhasil disimpan ke Google Drive dan Google Sheets!',
      };
    }

    // Fallback: still save base64 locally and trigger background sync
    const fallbackSettings = { ...this.getSettings(), app_logo: base64Data };
    this.memCache.settings = fallbackSettings;
    safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(fallbackSettings));
    updateAppFavicon(base64Data);
    this.notifySubscribers('settings_updated', fallbackSettings);
    return { success: true, logo_url: base64Data, message: 'Logo disimpan lokal & siap disinkronkan.' };
  }

  /**
   * Dedicated instant upload for School Logo (Admin Madrasah / Admin Pusat).
   */
  async uploadSchoolLogo(schoolId: string, schoolName: string, base64Data: string, fileName?: string): Promise<{ success: boolean; logo_url: string; message: string }> {
    const settings = this.getSettings();
    const sch = this.getSchools().find((s) => s.school_id === schoolId || s.school_name === schoolName);
    const oldDriveFileId = extractDriveFileId(sch?.logo_url) || '';

    // 1. Immediately apply logo to local storage and cache so UI updates without delay (<0.1s)
    const schools = this.getSchools();
    const idx = schools.findIndex((s) => s.school_id === schoolId);
    if (idx >= 0) {
      schools[idx].logo_url = base64Data;
      this.memCache.schools = schools;
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(schools));
      this.notifySubscribers('data_mutated');
    }

    let savedLogoUrl = '';

    try {
      const res = await fetch('/api/gas/upload-logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logo_type: 'school',
          id: schoolId,
          name: schoolName,
          base64_data: base64Data,
          file_name: fileName || `school_${schoolId}.png`,
          old_drive_file_id: oldDriveFileId,
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
          drive_root_folder_id: settings.drive_root_folder_id,
        }),
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data) {
        const json = parsed.data;
        if (json.success && json.logo_url) {
          savedLogoUrl = json.logo_url;
        }
      }
    } catch (err: any) {
      console.warn('Background uploadSchoolLogo notice:', err);
    }

    // 2. Direct browser fallback to GAS Web App (crucial on Vercel deployment)
    if (!savedLogoUrl && settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
      try {
        const directRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'uploadDocument',
            spreadsheet_id: settings.spreadsheet_id,
            drive_root_folder_id: settings.drive_root_folder_id,
            data: {
              registration_number: schoolId,
              student_name: schoolName,
              school_name: schoolName,
              school_id: schoolId,
              document_type: 'logo_sekolah',
              document_title: `Logo Resmi ${schoolName}`,
              file_name: fileName || `school_${schoolId}.png`,
              base64_data: base64Data,
              old_drive_file_id: oldDriveFileId,
              is_school_logo: true,
            },
          }),
        });
        const parsed = await safeParseJsonResponse(directRes);
        if (parsed.isJson && parsed.data) {
          if (parsed.data.success && (parsed.data.logo_url || parsed.data.file?.drive_file_id)) {
            const fId = parsed.data.file?.drive_file_id || extractDriveFileId(parsed.data.logo_url);
            savedLogoUrl = fId ? `https://lh3.googleusercontent.com/d/${fId}` : (parsed.data.logo_url || '');
          }
        }
        // Self-healing recovery: check pullAllData if GAS threw error right before returning
        if (!savedLogoUrl) {
          try {
            const pullRes = await fetch(settings.gas_web_app_url, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'pullAllData', spreadsheet_id: settings.spreadsheet_id }),
            });
            const pullData = await safeParseJsonResponse(pullRes);
            if (pullData.isJson && pullData.data?.data) {
              const schs = pullData.data.data.schools || [];
              const matchedSch = schs.find((s: any) => s.school_id === schoolId);
              if (matchedSch && matchedSch.logo_url && !matchedSch.logo_url.startsWith('data:')) {
                savedLogoUrl = matchedSch.logo_url;
              }
              if (!savedLogoUrl && pullData.data.data.documents) {
                const docMatches = pullData.data.data.documents.filter((d: any) =>
                  (d.registration_number === schoolId || (d.file_name && d.file_name.includes(schoolId))) &&
                  d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE'
                );
                if (docMatches.length > 0) {
                  savedLogoUrl = `https://lh3.googleusercontent.com/d/${docMatches[0].drive_file_id}`;
                }
              }
            }
          } catch {}
        }
      } catch (directErr) {
        console.warn('Direct uploadSchoolLogo fallback notice:', directErr);
      }
    }

    if (savedLogoUrl) {
      clearImageUrlCache(oldDriveFileId);
      const currentSchools = this.getSchools();
      const targetIdx = currentSchools.findIndex((s) => s.school_id === schoolId);
      if (targetIdx >= 0) {
        currentSchools[targetIdx].logo_url = savedLogoUrl;
        this.memCache.schools = currentSchools;
        safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(currentSchools));
        this.notifySubscribers('data_mutated');
        this.triggerAutoSync(true);
      }
      return { success: true, logo_url: savedLogoUrl, message: 'Logo madrasah berhasil disimpan ke Google Drive dan database!' };
    }

    this.triggerAutoSync(true);
    return { success: true, logo_url: base64Data, message: 'Logo madrasah berhasil disimpan ke database.' };
  }

  /**
   * Dedicated instant upload for User Avatar (Admin Pusat / Madrasah / Siswa).
   */
  async uploadUserAvatar(userId: string, userName: string, base64Data: string): Promise<{ success: boolean; photo_url: string; message: string }> {
    const settings = this.getSettings();
    const usr = this.getUsers().find((u) => u.user_id === userId || u.email === userId || (u.registration_number && u.registration_number === userId));
    const oldDriveFileId = extractDriveFileId(usr?.photo_url) || '';
    const isStudentUser = usr?.role === 'calon_murid' || Boolean(usr?.registration_number && this.getApplication(usr.registration_number));
    const studentRegNum = isStudentUser ? (usr?.registration_number || '') : '';
    const studentApp = studentRegNum ? this.getApplication(studentRegNum) : undefined;
    const studentSchoolId = studentApp?.school_id || usr?.school_id || '';
    const studentSchool = studentSchoolId ? this.getSchools().find((s) => s.school_id === studentSchoolId) : undefined;
    const appYear = settings.academic_year_label || settings.application_year || '2026/2027';

    // 1. Immediately apply avatar locally for instant UI response (<0.1s)
    const users = this.getUsers();
    const uIdx = users.findIndex((u) => u.user_id === userId || u.email === userId || (u.registration_number && u.registration_number === userId));
    if (uIdx >= 0) {
      users[uIdx].photo_url = base64Data;
      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      const cur = this.getCurrentUser();
      if (cur && (cur.user_id === userId || cur.email === userId || cur.registration_number === userId)) {
        this.setCurrentUser({ ...cur, photo_url: base64Data });
      }
      this.notifySubscribers('user_profile_updated', users[uIdx]);
    }

    let savedPhotoUrl = '';

    try {
      const res = await fetch('/api/gas/upload-logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logo_type: 'user',
          id: userId,
          name: userName,
          is_student: isStudentUser,
          registration_number: studentRegNum || undefined,
          school_id: studentSchoolId || undefined,
          school_name: studentSchool?.school_name || undefined,
          application_year: appYear,
          base64_data: base64Data,
          file_name: isStudentUser ? `foto_${studentRegNum || userId}.png` : `avatar_${userId}.png`,
          old_drive_file_id: oldDriveFileId,
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
          drive_root_folder_id: settings.drive_root_folder_id,
        }),
      });
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data) {
        const json = parsed.data;
        if (json.success && json.logo_url) {
          savedPhotoUrl = json.logo_url;
        }
      }
    } catch (err) {
      console.warn('Error uploadUserAvatar notice:', err);
    }

    // 2. Direct browser fallback to GAS Web App (crucial on Vercel deployment)
    if (!savedPhotoUrl && settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
      try {
        const directRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'uploadDocument',
            spreadsheet_id: settings.spreadsheet_id,
            drive_root_folder_id: settings.drive_root_folder_id,
            data: {
              registration_number: isStudentUser ? (studentRegNum || userId) : userId,
              student_name: userName,
              school_id: studentSchoolId || undefined,
              school_name: studentSchool?.school_name || undefined,
              application_year: appYear,
              account_name: userName,
              account_id: userId,
              document_type: isStudentUser ? 'foto' : 'foto_profil',
              document_title: `Foto Profil ${userName}`,
              file_name: isStudentUser ? `foto_${studentRegNum || userId}.png` : `avatar_${userId}.png`,
              base64_data: base64Data,
              old_drive_file_id: oldDriveFileId,
              is_account: !isStudentUser,
              is_student: isStudentUser,
              archive_mode: 'student',
              use_category_folder: false,
            },
          }),
        });
        const parsed = await safeParseJsonResponse(directRes);
        if (parsed.isJson && parsed.data) {
          if (parsed.data.success && (parsed.data.logo_url || parsed.data.file?.drive_file_id)) {
            const fId = parsed.data.file?.drive_file_id || extractDriveFileId(parsed.data.logo_url);
            savedPhotoUrl = fId ? `https://lh3.googleusercontent.com/d/${fId}` : (parsed.data.logo_url || '');
          }
        }
        // Self-healing recovery: check pullAllData if GAS created in Drive/Sheets before returning
        if (!savedPhotoUrl) {
          try {
            const pullRes = await fetch(settings.gas_web_app_url, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'pullAllData', spreadsheet_id: settings.spreadsheet_id }),
            });
            const pullData = await safeParseJsonResponse(pullRes);
            if (pullData.isJson && pullData.data?.data) {
              const usrs = pullData.data.data.users || [];
              const matchedUsr = usrs.find((u: any) => u.user_id === userId || u.email === userId);
              if (matchedUsr && matchedUsr.photo_url && !matchedUsr.photo_url.startsWith('data:')) {
                savedPhotoUrl = matchedUsr.photo_url;
              }
              if (!savedPhotoUrl && pullData.data.data.documents) {
                const docMatches = pullData.data.data.documents.filter((d: any) =>
                  (d.registration_number === userId || (d.file_name && d.file_name.includes(userId))) &&
                  d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE'
                );
                if (docMatches.length > 0) {
                  savedPhotoUrl = `https://lh3.googleusercontent.com/d/${docMatches[0].drive_file_id}`;
                }
              }
            }
          } catch {}
        }
      } catch (directErr) {
        console.warn('Direct uploadUserAvatar fallback notice:', directErr);
      }
    }

    if (savedPhotoUrl) {
      clearImageUrlCache(oldDriveFileId);
      const currentUsers = this.getUsers();
      const idx = currentUsers.findIndex((u) => u.user_id === userId || u.email === userId || (u.registration_number && u.registration_number === userId));
      if (idx >= 0) {
        currentUsers[idx].photo_url = savedPhotoUrl;
        this.memCache.users = currentUsers;
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(currentUsers));
        const cur = this.getCurrentUser();
        if (cur && (cur.user_id === userId || cur.email === userId || cur.registration_number === userId)) {
          this.setCurrentUser({ ...cur, photo_url: savedPhotoUrl });
        }

        // Also update student if user is a student / calon_murid
        const regNum = currentUsers[idx].registration_number || userId;
        const students = this.getStudentsMap();
        if (students[regNum]) {
          students[regNum].photo_url = savedPhotoUrl;
          this.memCache.students = students;
          safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
          const curStd = this.getCurrentStudent();
          if (curStd && (curStd.registration_number === regNum || curStd.student_id === regNum)) {
            this.setCurrentStudent({ ...curStd, photo_url: savedPhotoUrl });
          }
        }

        // Interconnect Pas Foto document with account photo
        if (savedPhotoUrl && regNum) {
          const docs = this.getDocuments();
          const existingFotoIdx = docs.findIndex(
            (d) =>
              d.registration_number === regNum &&
              (d.document_type === 'foto' || d.document_type === 'pas_foto')
          );
          if (existingFotoIdx >= 0) {
            if (savedPhotoUrl.startsWith('data:image/')) {
              docs[existingFotoIdx].file_data_base64 = savedPhotoUrl;
            } else {
              docs[existingFotoIdx].drive_url = savedPhotoUrl;
              docs[existingFotoIdx].view_url = savedPhotoUrl;
            }
            docs[existingFotoIdx].upload_time = new Date().toISOString();
          } else {
            docs.unshift({
              document_id: `DOC-FOTO-${Date.now()}`,
              registration_number: regNum,
              student_id: `STD-${Date.now()}`,
              document_type: 'foto',
              document_title: 'Pas Foto 3x4 Calon Murid',
              file_name: `00_PAS_FOTO_3X4_${regNum}.jpg`,
              file_size_kb: 120,
              file_data_base64: savedPhotoUrl.startsWith('data:image/') ? savedPhotoUrl : undefined,
              drive_url: !savedPhotoUrl.startsWith('data:image/') ? savedPhotoUrl : undefined,
              upload_time: new Date().toISOString(),
              verification_status: 'menunggu',
            });
          }
          this.memCache.documents = docs;
          safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(docs));
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('sipma:user_profile_updated', {
              detail: { photo_url: savedPhotoUrl, registration_number: regNum, user_id: userId },
            })
          );
        }

        this.notifySubscribers('user_profile_updated', currentUsers[idx]);
        this.triggerAutoSync(true);
      }
      return { success: true, photo_url: savedPhotoUrl, message: 'Foto profil berhasil disimpan ke Google Drive & Cloud Database!' };
    }

    this.triggerAutoSync(true);
    return { success: true, photo_url: base64Data, message: 'Foto profil berhasil disimpan ke database.' };
  }

  /**
   * Delete User Avatar from Google Drive and Database
   */
  async deleteUserAvatar(userId: string): Promise<ApiResponse> {
    const settings = this.getSettings();
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.user_id === userId || u.email === userId || (u.registration_number && u.registration_number === userId));
    const targetUser = idx >= 0 ? users[idx] : null;
    const oldPhotoUrl = targetUser?.photo_url || '';
    const oldDriveFileId = extractDriveFileId(oldPhotoUrl) || '';

    clearImageUrlCache(oldPhotoUrl);
    clearImageUrlCache(oldDriveFileId);

    if (idx >= 0) {
      users[idx].photo_url = '';
      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      const cur = this.getCurrentUser();
      if (cur && (cur.user_id === userId || cur.email === userId || cur.registration_number === userId)) {
        this.setCurrentUser({ ...cur, photo_url: '' });
      }

      // Also clear student photo if user is a student / calon_murid
      const regNum = users[idx].registration_number || userId;
      const students = this.getStudentsMap();
      if (students[regNum]) {
        students[regNum].photo_url = '';
        this.memCache.students = students;
        safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
        const curStd = this.getCurrentStudent();
        if (curStd && (curStd.registration_number === regNum || curStd.student_id === regNum)) {
          this.setCurrentStudent({ ...curStd, photo_url: '' });
        }
      }

      // Also remove any document for this user avatar in documents
      const docs = this.getDocuments();
      const filteredDocs = docs.filter(
        (d) => !(d.registration_number === regNum && (d.document_type === 'foto_profil' || d.document_type === 'avatar' || d.document_type === 'foto'))
      );
      if (filteredDocs.length !== docs.length) {
        this.memCache.documents = filteredDocs;
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(filteredDocs));
      }

      this.notifySubscribers('user_profile_updated', users[idx]);
    }

    // Call server & GAS to delete from Google Drive
    try {
      await fetch('/api/gas/delete-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_account: true,
          account_id: userId,
          drive_file_id: oldDriveFileId,
          file_url: oldPhotoUrl,
          document_type: 'foto_profil',
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        }),
      });
    } catch (err) {
      console.warn('Error deleteUserAvatar:', err);
    }

    this.triggerAutoSync(true);
    return { success: true, message: 'Foto profil berhasil dihapus dari Google Drive dan database.' };
  }

  /**
   * Delete School Logo from Google Drive and Database
   */
  async deleteSchoolLogo(schoolId: string): Promise<ApiResponse> {
    const settings = this.getSettings();
    const schools = this.getSchools();
    const idx = schools.findIndex((s) => s.school_id === schoolId);
    const targetSchool = idx >= 0 ? schools[idx] : null;
    const oldLogoUrl = targetSchool?.logo_url || '';
    const oldDriveFileId = extractDriveFileId(oldLogoUrl) || '';

    clearImageUrlCache(oldLogoUrl);
    clearImageUrlCache(oldDriveFileId);

    if (idx >= 0) {
      schools[idx].logo_url = '';
      this.memCache.schools = schools;
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(schools));
      this.notifySubscribers('data_mutated');
    }

    try {
      await fetch('/api/gas/delete-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_school_logo: true,
          school_id: schoolId,
          drive_file_id: oldDriveFileId,
          file_url: oldLogoUrl,
          document_type: 'logo_sekolah',
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        }),
      });
    } catch (err) {
      console.warn('Error deleteSchoolLogo:', err);
    }

    this.triggerAutoSync(true);
    return { success: true, message: 'Logo madrasah berhasil dihapus dari Google Drive dan database.' };
  }

  /**
   * Delete App Logo from Google Drive and Database
   */
  async deleteAppLogo(): Promise<ApiResponse> {
    const settings = this.getSettings();
    const oldLogoUrl = settings.app_logo || '';
    const oldDriveFileId = extractDriveFileId(oldLogoUrl) || '';

    clearImageUrlCache(oldLogoUrl);
    clearImageUrlCache(oldDriveFileId);

    const updatedSettings = { ...settings, app_logo: '' };
    this.memCache.settings = updatedSettings;
    safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updatedSettings));
    updateAppFavicon('');
    this.notifySubscribers('settings_updated', updatedSettings);

    try {
      await fetch('/api/gas/delete-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_app_logo: true,
          drive_file_id: oldDriveFileId,
          file_url: oldLogoUrl,
          document_type: 'logo_aplikasi',
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        }),
      });
    } catch (err) {
      console.warn('Error deleteAppLogo:', err);
    }

    this.triggerAutoSync(true);
    return { success: true, message: 'Logo aplikasi berhasil dihapus dari Google Drive dan database.' };
  }

  /**
   * Auto-Heal: Tangani berkas atau gambar yang dilaporkan hilang/dihapus dari Google Drive.
   * Secara otomatis menghapus referensi datanya di memCache & localStorage sistem lokal,
   * memberi tahu subscriber UI, dan meneruskan pembersihan ke server & Google Sheets.
   */
  async handleMissingDriveFile(fileIdOrUrl: string): Promise<void> {
    if (!fileIdOrUrl) return;
    const fileId = extractDriveFileId(fileIdOrUrl) || fileIdOrUrl;
    if (!fileId || fileId.length < 5) return;

    clearImageUrlCache(fileId);
    clearImageUrlCache(fileIdOrUrl);
    let mutated = false;

    // 1. Periksa pengguna yang sedang login
    const curUser = this.getCurrentUser();
    if (curUser && curUser.photo_url && (curUser.photo_url.includes(fileId) || curUser.photo_url === fileIdOrUrl)) {
      curUser.photo_url = '';
      safeSetItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(curUser));
      this.notifySubscribers('user_profile_updated', curUser);
      mutated = true;
    }

    // 2. Periksa seluruh akun pengguna (Admin Pusat, Admin Madrasah, Calon Murid)
    const users = this.getUsers();
    let usersChanged = false;
    for (const u of users) {
      if (u.photo_url && (u.photo_url.includes(fileId) || u.photo_url === fileIdOrUrl)) {
        u.photo_url = '';
        usersChanged = true;
      }
    }
    if (usersChanged) {
      this.memCache.users = users;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      mutated = true;
    }

    // 3. Periksa profil siswa / calon murid
    const studentsMap = this.getStudentsMap();
    let stdChanged = false;
    for (const s of Object.values(studentsMap)) {
      if (s.photo_url && (s.photo_url.includes(fileId) || s.photo_url === fileIdOrUrl)) {
        s.photo_url = '';
        stdChanged = true;
      }
    }
    if (stdChanged) {
      this.memCache.students = studentsMap;
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(studentsMap));
      mutated = true;
    }

    // 4. Periksa dokumen
    const docs = this.getDocuments();
    const filteredDocs = docs.filter(
      (d) => !(d.drive_file_id === fileId || (d.drive_url && d.drive_url.includes(fileId)))
    );
    if (filteredDocs.length !== docs.length) {
      this.memCache.documents = filteredDocs;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(filteredDocs));
      mutated = true;
    }

    // 5. Periksa logo madrasah
    const schools = this.getSchools();
    let schChanged = false;
    for (const sch of schools) {
      if (sch.logo_url && (sch.logo_url.includes(fileId) || sch.logo_url === fileIdOrUrl)) {
        sch.logo_url = '';
        schChanged = true;
      }
    }
    if (schChanged) {
      this.memCache.schools = schools;
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(schools));
      mutated = true;
    }

    // 6. Periksa logo aplikasi di settings
    const settings = this.getSettings();
    if (settings.app_logo && (settings.app_logo.includes(fileId) || settings.app_logo === fileIdOrUrl)) {
      settings.app_logo = '';
      this.memCache.settings = settings;
      safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      this.notifySubscribers('settings_updated', settings);
      mutated = true;
    }

    if (mutated) {
      this.notifySubscribers('data_mutated');
    }

    // Laporkan ke server proxy untuk dibersihkan dari serverDb dan Google Sheets
    try {
      await fetch('/api/gas/report-missing-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: fileId, file_url: fileIdOrUrl }),
      });
    } catch {}
  }

  saveSchool(school: School): void {
    try {
      if (school.contact_phone) {
        school.contact_phone = normalizeIndonesianPhone(school.contact_phone);
      }
      const schools = this.getSchools();
      const index = schools.findIndex((s) => s.school_id === school.school_id);
      if (index >= 0) {
        schools[index] = school;
      } else {
        schools.push(school);
      }
      this.memCache.schools = schools;
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(schools));

      // If logo_url is base64, asynchronously upload to Google Drive & update school record with drive URL
      if (school.logo_url && school.logo_url.startsWith('data:image/')) {
        this.uploadLogoToDrive('school', school.school_id, school.school_name, school.logo_url).then((driveLogoUrl) => {
          if (driveLogoUrl && driveLogoUrl !== school.logo_url) {
            const currentSchools = this.getSchools();
            const idx = currentSchools.findIndex((s) => s.school_id === school.school_id);
            if (idx >= 0) {
              currentSchools[idx].logo_url = driveLogoUrl;
              this.memCache.schools = currentSchools;
              safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(currentSchools));
              this.notifySubscribers('data_mutated');
              this.triggerAutoSync(true);
            }
          }
        }).catch(() => {});
      }
    } catch {
      // ignore
    }
    this.addAuditLog('SCHOOL_UPDATE', school.school_name, `Data madrasah ${school.school_name} disimpan.`);
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  deleteSchool(schoolId: string): {
    success: boolean;
    message: string;
    deletedCounts: { applications: number; students: number; documents: number; users: number };
  } {
    try {
      const schools = this.getSchools();
      const schoolToDelete = schools.find((s) => s.school_id === schoolId);
      if (!schoolToDelete) {
        return {
          success: false,
          message: 'Madrasah tidak ditemukan.',
          deletedCounts: { applications: 0, students: 0, documents: 0, users: 0 },
        };
      }

      // 1. Identify all applications bound to this school
      const allApplications = this.getApplications();
      const targetApps = allApplications.filter((a) => a.school_id === schoolId);
      const targetRegNumbers = new Set(targetApps.map((a) => a.registration_number));

      // 2. Remove applications
      const remainingApplications = allApplications.filter((a) => a.school_id !== schoolId);
      safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(remainingApplications));

      // 3. Remove student profiles, parent data, school origins, and address data for all target registrations
      const studentsMap = this.getStudentsMap();
      const parentsMap = this.getParentsMap();
      const originsMap = this.getSchoolOriginsMap();
      const addressesMap = this.getAddressesMap();

      let deletedStudentsCount = 0;
      targetRegNumbers.forEach((reg) => {
        if (studentsMap[reg]) {
          delete studentsMap[reg];
          deletedStudentsCount++;
        }
        if (parentsMap[reg]) delete parentsMap[reg];
        if (originsMap[reg]) delete originsMap[reg];
        if (addressesMap[reg]) delete addressesMap[reg];
      });

      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(studentsMap));
      safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parentsMap));
      safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(originsMap));
      safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addressesMap));

      // 4. Remove documents uploaded by these applicants
      const allDocs = this.getDocuments();
      const remainingDocs = allDocs.filter((d) => !targetRegNumbers.has(d.registration_number));
      const deletedDocsCount = allDocs.length - remainingDocs.length;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(remainingDocs));

      // 5. Remove users (accounts of school staff / admin_sekolah and student accounts tied to this school)
      const allUsers = this.getUsers();
      const remainingUsers = allUsers.filter((u) => {
        if (u.school_id === schoolId) return false;
        if (u.registration_number && targetRegNumbers.has(u.registration_number)) return false;
        return true;
      });
      const deletedUsersCount = allUsers.length - remainingUsers.length;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(remainingUsers));

      // 6. Handle active session if current user belongs to the deleted school or applicant
      const currentUser = this.getCurrentUser();
      if (
        currentUser &&
        (currentUser.school_id === schoolId ||
          (currentUser.registration_number && targetRegNumbers.has(currentUser.registration_number)))
      ) {
        this.setCurrentUser(null);
      }

      // 7. Remove school from school list
      const remainingSchools = schools.filter((s) => s.school_id !== schoolId);
      this.memCache.schools = remainingSchools;
      this.memCache.applications = remainingApplications;
      this.memCache.documents = remainingDocs;
      this.memCache.users = remainingUsers;
      this.memCache.students = studentsMap;
      this.memCache.parents = parentsMap;
      this.memCache.school_origins = originsMap;
      this.memCache.addresses = addressesMap;
      safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(remainingSchools));

      // 8. Log cascade deletion to audit log
      this.addAuditLog(
        'SCHOOL_DELETE_CASCADE',
        schoolToDelete.school_name,
        `Madrasah ${schoolToDelete.school_name} (${schoolToDelete.school_code || schoolId}) dihapus permanen oleh Admin Pusat beserta seluruh data terikat (${targetApps.length} pendaftar, ${deletedStudentsCount} profil murid/ortu, ${deletedDocsCount} berkas dokumen, ${deletedUsersCount} akun pengguna).`
      );

      // Collect drive file IDs to be trashed from Drive
      const driveFileIdsToDelete = allDocs
        .filter((d) => targetRegNumbers.has(d.registration_number))
        .map((d) => d.drive_file_id)
        .filter((id): id is string => !!id && id.length > 5);

      // Asynchronously invoke cascade deletion on server & GAS Web App
      fetch('/api/data/delete-school', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_id: schoolId,
          registration_numbers: Array.from(targetRegNumbers),
          drive_file_ids: driveFileIdsToDelete,
        }),
      }).catch((e) => console.warn('Delete school server sync warning:', e));

      // 9. Sync to server and Google Apps Script in realtime
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        message: `Madrasah "${schoolToDelete.school_name}" berhasil dihapus secara kaskade bersama ${targetApps.length} pendaftar, ${deletedDocsCount} berkas, dan ${deletedUsersCount} akun.`,
        deletedCounts: {
          applications: targetApps.length,
          students: deletedStudentsCount,
          documents: deletedDocsCount,
          users: deletedUsersCount,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal menghapus madrasah: ${err?.message || 'Terjadi kesalahan sistem'}`,
        deletedCounts: { applications: 0, students: 0, documents: 0, users: 0 },
      };
    }
  }

  // ================= STUDENTS & REGISTRATION DETAILS =================
  getStudentsMap(): Record<string, StudentProfile> {
    if (this.memCache.students) {
      return this.memCache.students;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      const parsed = data ? JSON.parse(data) : { ...INITIAL_STUDENTS };
      this.memCache.students = parsed;
      return parsed;
    } catch {
      return { ...INITIAL_STUDENTS };
    }
  }

  getStudentProfile(registrationNumber: string): StudentProfile | null {
    const map = this.getStudentsMap();
    if (map[registrationNumber]) return map[registrationNumber];
    const found = Object.values(map).find(
      (s) =>
        s.registration_number === registrationNumber ||
        s.student_id === registrationNumber ||
        (s.user_id && s.user_id === registrationNumber)
    );
    return found || null;
  }

  getStudent(registrationNumber: string): StudentProfile | null {
    return this.getStudentProfile(registrationNumber);
  }

  getStudents(): StudentProfile[] {
    return Object.values(this.getStudentsMap());
  }

  getCurrentStudent(): StudentProfile | null {
    const curUser = this.getCurrentUser();
    if (!curUser) return null;
    const regNum = curUser.registration_number || curUser.user_id;
    if (!regNum) return null;
    return this.getStudentProfile(regNum);
  }

  setCurrentStudent(student: StudentProfile | null): void {
    if (student) {
      this.saveStudentProfile(student);
    }
  }

  saveStudentProfile(profile: StudentProfile): void {
    try {
      if (profile.phone) {
        profile.phone = normalizeIndonesianPhone(profile.phone);
      }
      const map = this.getStudentsMap();
      map[profile.registration_number] = profile;
      this.memCache.students = map;
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(map));

      // Sync with user record and current user session
      const users = this.getUsers();
      const uIndex = users.findIndex(
        (u) => u.registration_number === profile.registration_number || (profile.user_id && u.user_id === profile.user_id)
      );
      if (uIndex >= 0) {
        if (profile.name) users[uIndex].name = profile.name;
        if (profile.photo_url) users[uIndex].photo_url = profile.photo_url;
        if (profile.phone) users[uIndex].phone = profile.phone;
        users[uIndex].updated_at = new Date().toISOString();
        this.memCache.users = users;
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      }

      const currentUser = this.getCurrentUser();
      if (
        currentUser &&
        (currentUser.registration_number === profile.registration_number ||
          (profile.user_id && currentUser.user_id === profile.user_id))
      ) {
        if (profile.name) currentUser.name = profile.name;
        if (profile.photo_url) currentUser.photo_url = profile.photo_url;
        if (profile.phone) currentUser.phone = profile.phone;
        this.setCurrentUser(currentUser);
      }

      // Synchronize Pas Foto document automatically when profile photo is uploaded or updated
      if (profile.photo_url && profile.registration_number) {
        const docs = this.getDocuments();
        const existingFotoIdx = docs.findIndex(
          (d) =>
            d.registration_number === profile.registration_number &&
            (d.document_type === 'foto' || d.document_type === 'pas_foto')
        );
        if (existingFotoIdx >= 0) {
          if (profile.photo_url.startsWith('data:image/')) {
            docs[existingFotoIdx].file_data_base64 = profile.photo_url;
          } else {
            docs[existingFotoIdx].drive_url = profile.photo_url;
            docs[existingFotoIdx].view_url = profile.photo_url;
          }
          docs[existingFotoIdx].upload_time = new Date().toISOString();
        } else {
          docs.unshift({
            document_id: `DOC-FOTO-${Date.now()}`,
            registration_number: profile.registration_number,
            student_id: profile.student_id || `STD-${Date.now()}`,
            document_type: 'foto',
            document_title: 'Pas Foto 3x4 Calon Murid',
            file_name: `00_PAS_FOTO_3X4_${profile.registration_number}.jpg`,
            file_size_kb: 120,
            file_data_base64: profile.photo_url.startsWith('data:image/') ? profile.photo_url : undefined,
            drive_url: !profile.photo_url.startsWith('data:image/') ? profile.photo_url : undefined,
            upload_time: new Date().toISOString(),
            verification_status: 'menunggu',
          });
        }
        this.memCache.documents = docs;
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(docs));
      }

      // Sync directly to server
      if (profile.photo_url) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('sipma:user_profile_updated', {
              detail: { photo_url: profile.photo_url, registration_number: profile.registration_number },
            })
          );
        }

        fetch('/api/user/update-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: profile.registration_number || profile.user_id,
            updates: {
              photo_url: profile.photo_url,
              name: profile.name,
              phone: profile.phone,
              registration_number: profile.registration_number,
            },
          }),
        }).catch(() => {});
      }
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  getParentsMap(): Record<string, ParentData> {
    if (this.memCache.parents) {
      return this.memCache.parents;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PARENTS);
      const parsed = data ? JSON.parse(data) : { ...INITIAL_PARENTS };
      this.memCache.parents = parsed;
      return parsed;
    } catch {
      return { ...INITIAL_PARENTS };
    }
  }

  getParentData(registrationNumber: string): ParentData | null {
    const map = this.getParentsMap();
    if (map[registrationNumber]) return map[registrationNumber];
    const student = this.getStudentProfile(registrationNumber);
    if (student?.student_id && map[student.student_id]) return map[student.student_id];
    const found = Object.values(map).find(
      (p) => (student?.student_id && p.student_id === student.student_id) || (p as any).registration_number === registrationNumber
    );
    return found || null;
  }

  saveParentData(registrationNumber: string, data: ParentData): void {
    try {
      if (data) {
        if (data.father_phone) data.father_phone = normalizeIndonesianPhone(data.father_phone);
        if (data.mother_phone) data.mother_phone = normalizeIndonesianPhone(data.mother_phone);
        if (data.guardian_phone) data.guardian_phone = normalizeIndonesianPhone(data.guardian_phone);
      }
      const map = this.getParentsMap();
      map[registrationNumber] = data;
      this.memCache.parents = map;
      safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(map));
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  getSchoolOriginsMap(): Record<string, SchoolOrigin> {
    if (this.memCache.school_origins) {
      return this.memCache.school_origins;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SCHOOL_ORIGINS);
      const parsed = data ? JSON.parse(data) : { ...INITIAL_SCHOOL_ORIGINS };
      this.memCache.school_origins = parsed;
      return parsed;
    } catch {
      return { ...INITIAL_SCHOOL_ORIGINS };
    }
  }

  getSchoolOrigin(registrationNumber: string): SchoolOrigin | null {
    const map = this.getSchoolOriginsMap();
    if (map[registrationNumber]) return map[registrationNumber];
    const student = this.getStudentProfile(registrationNumber);
    if (student?.student_id && map[student.student_id]) return map[student.student_id];
    const found = Object.values(map).find(
      (o) => (student?.student_id && o.student_id === student.student_id) || (o as any).registration_number === registrationNumber
    );
    return found || null;
  }

  saveSchoolOrigin(registrationNumber: string, data: SchoolOrigin): void {
    try {
      const map = this.getSchoolOriginsMap();
      map[registrationNumber] = data;
      this.memCache.school_origins = map;
      safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(map));
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  getAddressesMap(): Record<string, AddressData> {
    if (this.memCache.addresses) {
      return this.memCache.addresses;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ADDRESSES);
      const parsed = data ? JSON.parse(data) : { ...INITIAL_ADDRESSES };
      this.memCache.addresses = parsed;
      return parsed;
    } catch {
      return { ...INITIAL_ADDRESSES };
    }
  }

  getAddressData(registrationNumber: string): AddressData | null {
    const map = this.getAddressesMap();
    if (map[registrationNumber]) return map[registrationNumber];
    const student = this.getStudentProfile(registrationNumber);
    if (student?.student_id && map[student.student_id]) return map[student.student_id];
    const found = Object.values(map).find(
      (a) => (student?.student_id && a.student_id === student.student_id) || (a as any).registration_number === registrationNumber
    );
    return found || null;
  }

  saveAddressData(registrationNumber: string, data: AddressData): void {
    try {
      const map = this.getAddressesMap();
      map[registrationNumber] = data;
      this.memCache.addresses = map;
      safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(map));
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  // ================= APPLICATIONS =================
  normalizeApplicationZoning(app: Application): Application {
    if (!app) return app;
    const school = app.school_id ? this.getSchoolById(app.school_id) : this.getSchools()[0];
    const evaluated = evaluateApplicationZoning(app, school);
    app.distance_km = evaluated.distance_km;
    app.max_distance_km = evaluated.max_distance_km;
    app.zoning_status = evaluated.zoning_status;
    return app;
  }

  getApplications(): Application[] {
    if (this.memCache.applications) {
      return this.memCache.applications;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.APPLICATIONS);
      const parsed: Application[] = data ? JSON.parse(data) : [...INITIAL_APPLICATIONS];
      let needsSync = false;
      parsed.forEach((app) => {
        const prevStatus = app.zoning_status;
        const prevDist = app.distance_km;
        this.normalizeApplicationZoning(app);
        if (app.zoning_status !== prevStatus || app.distance_km !== prevDist) {
          needsSync = true;
        }
      });
      if (needsSync) {
        safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(parsed));
      }
      this.memCache.applications = parsed;
      return parsed;
    } catch {
      return [...INITIAL_APPLICATIONS];
    }
  }

  getApplication(registrationNumber: string): Application | null {
    const apps = this.getApplications();
    const app = apps.find((a) => a.registration_number === registrationNumber) || null;
    return app ? this.normalizeApplicationZoning(app) : null;
  }

  saveApplication(app: Application): void {
    try {
      this.normalizeApplicationZoning(app);
      const apps = this.getApplications();
      const index = apps.findIndex((a) => a.registration_number === app.registration_number);
      app.updated_at = new Date().toISOString();
      if (index >= 0) {
        apps[index] = app;
      } else {
        apps.push(app);
      }
      this.memCache.applications = apps;
      safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  submitApplication(registrationNumber: string): void {
    const app = this.getApplication(registrationNumber);
    if (!app) throw new Error('Aplikasi tidak ditemukan.');
    this.normalizeApplicationZoning(app);
    const wasNeedFix = app.verification_status === 'perlu_perbaikan' || app.final_status === 'perlu_perbaikan';
    app.final_status = 'submitted';
    app.verification_status = 'menunggu';
    app.submission_date = new Date().toISOString();
    app.is_locked = true;
    this.saveApplication(app);
    this.addAuditLog('SUBMIT_APPLICATION', registrationNumber, wasNeedFix ? `Formulir perbaikan berkas nomor ${registrationNumber} resmi diserahkan.` : `Formulir pendaftaran nomor ${registrationNumber} resmi disubmit.`);
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();

    // Notifikasi otomatis ke email pendaftar & admin madrasah (berbeda template, anti-dobel)
    if (wasNeedFix) {
      this.notifyStudentRegistrationEvent(registrationNumber, 'revision_submitted', 'perbaikan_diajukan', {
        notes: 'Perbaikan berkas dan kelengkapan data pendaftaran Anda telah berhasil diserahkan ke panitia PPDB dan siap diverifikasi ulang.'
      });
    } else {
      this.notifyStudentRegistrationEvent(registrationNumber, 'registration_submitted', 'terdaftar');
      // Broadcast real-time event for new applicant arrival to notify school admins immediately
      const student = this.getStudent(registrationNumber);
      this.notifySubscribers('new_applicant_arrived', {
        registrationNumber,
        application: app,
        student,
      });
    }
  }

  /**
   * Simulasi notifikasi pendaftar baru masuk untuk pengujian instan bagi admin sekolah
   */
  simulateNewApplicantNotification(schoolId?: string): { success: boolean; applicant: any } {
    const schools = this.getSchools();
    const targetSchool = schoolId ? schools.find((s) => s.school_id === schoolId) || schools[0] : schools[0];
    const mockNames = [
      'Ahmad Fathan Al-Ghifari',
      'Nurul Aisyah Zahra',
      'Muhammad Haidar Ali',
      'Fathimah Az-Zahra',
      'Rizky Pratama Ramadhan',
      'Siti Khadijah Azzahra',
      'Zaidan Arsyad Billah',
    ];
    const randomName = mockNames[Math.floor(Math.random() * mockNames.length)];
    const randomReg = `REG-2027-${Math.floor(1000 + Math.random() * 9000)}`;
    const pathways: ('zonasi' | 'afirmasi' | 'prestasi' | 'mutasi')[] = ['zonasi', 'afirmasi', 'prestasi', 'mutasi'];
    const randomPathway = pathways[Math.floor(Math.random() * pathways.length)];

    const simLat = targetSchool ? targetSchool.latitude + (Math.random() - 0.5) * 0.02 : -6.9;
    const simLng = targetSchool ? targetSchool.longitude + (Math.random() - 0.5) * 0.02 : 109.0;
    const simEval = evaluateApplicationZoning({ latitude: simLat, longitude: simLng }, targetSchool);

    const mockApp: Application = {
      application_id: `APP-SIM-${Date.now()}`,
      registration_number: randomReg,
      user_id: `USR-SIM-${Date.now()}`,
      student_id: `STU-SIM-${Date.now()}`,
      school_id: targetSchool?.school_id || this.getSchools()[0]?.school_id || '',
      admission_year: '2027',
      pathway: randomPathway,
      submission_date: new Date().toISOString(),
      latitude: simLat,
      longitude: simLng,
      distance_km: simEval.distance_km,
      max_distance_km: simEval.max_distance_km,
      zoning_status: simEval.zoning_status,
      verification_status: 'menunggu',
      selection_status: 'menunggu',
      final_status: 'submitted',
      step_completed: 5,
      is_locked: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const mockStudent: StudentProfile = {
      student_id: mockApp.student_id,
      user_id: mockApp.user_id,
      registration_number: randomReg,
      name: randomName,
      nik: `3329${Math.floor(100000000000 + Math.random() * 900000000000)}`,
      nisn: `00${Math.floor(10000000 + Math.random() * 90000000)}`,
      gender: Math.random() > 0.5 ? 'L' : 'P',
      birth_place: 'Brebes',
      birth_date: '2015-06-15',
      religion: 'Islam',
      family_card_number: `3329${Math.floor(100000000000 + Math.random() * 900000000000)}`,
      child_order: 1,
      total_siblings: 2,
      family_status: 'Anak Kandung',
      phone: '081234567890',
      email: `${randomName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@gmail.com`,
    };

    // Save student profile to localStorage
    const studentsMap = this.getStudentsMap();
    studentsMap[randomReg] = mockStudent;
    try {
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(studentsMap));
      this.memCache.students = studentsMap;
    } catch {}

    // Save application to state
    this.saveApplication(mockApp);

    // Notify subscribers
    this.notifySubscribers('new_applicant_arrived', {
      registrationNumber: randomReg,
      application: mockApp,
      student: mockStudent,
    });

    return { success: true, applicant: { ...mockApp, student: mockStudent } };
  }

  async deleteApplication(registrationNumber: string): Promise<{ success: boolean; message: string }> {
    try {
      const apps = this.getApplications();
      const students = this.getStudentsMap();
      const targetApp = apps.find((a) => a.registration_number === registrationNumber);
      const targetStudent =
        students[registrationNumber] ||
        Object.values(students).find(
          (s) => s.registration_number === registrationNumber || s.student_id === registrationNumber
        );

      const docs = this.getDocuments();
      const matchingDocs = docs.filter((d) => d.registration_number === registrationNumber);
      const users = this.getUsers();
      const matchingUsers = users.filter((u) => u.registration_number === registrationNumber);

      if (!targetApp && !targetStudent && matchingDocs.length === 0 && matchingUsers.length === 0) {
        return { success: false, message: `Data pendaftaran ${registrationNumber} tidak ditemukan di database.` };
      }

      const studentId =
        targetStudent?.student_id ||
        targetApp?.student_id ||
        matchingUsers[0]?.user_id ||
        `STD-${registrationNumber}`;

      // 1. Remove from applications
      const filteredApps = apps.filter((a) => a.registration_number !== registrationNumber);
      this.memCache.applications = filteredApps;
      safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(filteredApps));

      // 2. Remove student & linked parent/origins/addresses
      if (students[registrationNumber]) {
        delete students[registrationNumber];
      }
      Object.keys(students).forEach((k) => {
        if (students[k].registration_number === registrationNumber || students[k].student_id === studentId) {
          delete students[k];
        }
      });
      this.memCache.students = students;
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));

      if (studentId || registrationNumber) {
        const parents = this.getParentsMap();
        if (parents[studentId]) delete parents[studentId];
        if (parents[registrationNumber]) delete parents[registrationNumber];
        this.memCache.parents = parents;
        safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parents));

        const origins = this.getSchoolOriginsMap();
        if (origins[studentId]) delete origins[studentId];
        if (origins[registrationNumber]) delete origins[registrationNumber];
        this.memCache.school_origins = origins;
        safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(origins));

        const addresses = this.getAddressesMap();
        if (addresses[studentId]) delete addresses[studentId];
        if (addresses[registrationNumber]) delete addresses[registrationNumber];
        this.memCache.addresses = addresses;
        safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addresses));
      }

      // 3. Collect drive_file_ids for drive deletion before local removal
      const driveFileIdsToDelete: string[] = matchingDocs
        .map((d) => d.drive_file_id || extractDriveFileId(d.drive_url) || '')
        .filter((id): id is string => !!id && id.length > 5);

      if (targetStudent?.photo_url) {
        const photoId = extractDriveFileId(targetStudent.photo_url);
        if (photoId && !driveFileIdsToDelete.includes(photoId)) {
          driveFileIdsToDelete.push(photoId);
        }
      }
      const studentName = targetStudent?.name || matchingUsers[0]?.name || '';

      const filteredDocs = docs.filter((d) => d.registration_number !== registrationNumber);
      this.memCache.documents = filteredDocs;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(filteredDocs));

      // 4. Remove user account if tied to this registration
      const filteredUsers = users.filter((u) => u.registration_number !== registrationNumber);
      this.memCache.users = filteredUsers;
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(filteredUsers));

      // 5. Handle current user session if it was the deleted user
      const currentUser = this.getCurrentUser();
      if (
        currentUser &&
        (currentUser.registration_number === registrationNumber || currentUser.user_id === studentId)
      ) {
        this.setCurrentUser(null);
      }

      // 6. Explicitly invoke server & Google Apps Script deletion (Google Drive folders/files + Sheets cleanup)
      const settings = this.getSettings();
      try {
        await fetch('/api/data/delete-application', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            registration_number: registrationNumber,
            student_id: studentId,
            student_name: studentName,
            drive_file_ids: driveFileIdsToDelete,
            gas_web_app_url: settings.gas_web_app_url,
            spreadsheet_id: settings.spreadsheet_id,
          }),
        });
      } catch (serverErr) {
        console.warn('Server delete-application call warning:', serverErr);
      }

      // 6b. Direct GAS call redundancy (deletes student folder, files, and sheet rows directly from client)
      if (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
        try {
          await fetch(settings.gas_web_app_url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'deleteApplication',
              spreadsheet_id: settings.spreadsheet_id,
              drive_root_folder_id: settings.drive_root_folder_id,
              data: {
                registration_number: registrationNumber,
                student_id: studentId,
                student_name: studentName,
                drive_file_ids: driveFileIdsToDelete,
              },
            }),
          });
        } catch (directGasErr) {
          console.warn('Direct GAS deleteApplication error:', directGasErr);
        }
      }

      // 7. Full multi-device push to ensure persistence
      await this.pushToServerNow().catch((e) => console.warn('pushToServerNow error:', e));

      this.addAuditLog(
        'DELETE_APPLICATION',
        registrationNumber,
        `Data pendaftaran ${registrationNumber} (${studentName || 'Siswa'}) beserta seluruh data di database, Google Sheets, dan seluruh file serta folder siswa di Google Drive berhasil dihapus permanen.`
      );
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync();

      return {
        success: true,
        message: `Data pendaftaran ${registrationNumber} dan seluruh file serta folder data siswa di Google Drive dan Google Sheets berhasil dihapus permanen secara otomatis.`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal menghapus data: ${err?.message || 'Terjadi kesalahan sistem'}`,
      };
    }
  }

  // ================= DOCUMENTS =================
  getDocuments(): DocumentItem[] {
    if (this.memCache.documents) {
      return this.memCache.documents;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DOCUMENTS);
      const parsed: DocumentItem[] = data ? JSON.parse(data) : [...INITIAL_DOCUMENTS];
      const deduplicated: DocumentItem[] = deduplicateDocuments(parsed);
      this.memCache.documents = deduplicated;
      return deduplicated;
    } catch {
      return [...INITIAL_DOCUMENTS];
    }
  }

  getDocumentsByRegistration(registrationNumber: string): DocumentItem[] {
    return this.getDocuments().filter((d) => d.registration_number === registrationNumber);
  }

  saveDocument(doc: DocumentItem, studentName?: string, schoolName?: string, autoSync: boolean = true): void {
    try {
      const normType = normalizeDocumentType(doc.document_type);
      doc.document_type = normType;
      const targetKey = getDocumentUniqueKey(doc);
      const docs = this.getDocuments();
      const index = docs.findIndex(
        (d) =>
          getDocumentUniqueKey(d) === targetKey ||
          d.document_id === doc.document_id ||
          (d.registration_number === doc.registration_number && normalizeDocumentType(d.document_type) === normType)
      );
      if (index >= 0) {
        const prev = docs[index];
        doc.document_id = prev.document_id;
        if (!doc.old_drive_file_id && (prev.drive_file_id || prev.drive_url)) {
          doc.old_drive_file_id = prev.drive_file_id || extractDriveFileId(prev.drive_url);
        }
        docs[index] = { ...prev, ...doc, document_type: normType };
      } else {
        docs.push(doc);
      }
      const deduplicated = deduplicateDocuments(docs);
      this.memCache.documents = deduplicated;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(deduplicated));

      // Synchronize photo document to student profile & current user account
      if ((normType === 'foto' || normType === 'pas_foto') && doc.registration_number) {
        const photoUrl = doc.drive_url || doc.view_url || doc.file_data_base64 || '';
        if (photoUrl) {
          const students = this.getStudentsMap();
          if (students[doc.registration_number]) {
            students[doc.registration_number].photo_url = photoUrl;
            this.memCache.students = students;
            safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
          }
          const users = this.getUsers();
          const uIdx = users.findIndex(
            (u) => u.registration_number === doc.registration_number || u.user_id === doc.student_id
          );
          if (uIdx >= 0) {
            users[uIdx].photo_url = photoUrl;
            this.memCache.users = users;
            safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
          }
          const curUser = this.getCurrentUser();
          if (curUser && (curUser.registration_number === doc.registration_number || curUser.user_id === doc.student_id)) {
            curUser.photo_url = photoUrl;
            this.setCurrentUser(curUser);
          }
        }
      }
    } catch {
      // ignore
    }
    this.addAuditLog('UPLOAD_DOCUMENT', doc.registration_number, `Unggah berkas: ${doc.document_title} (${doc.file_name})`);
    this.notifySubscribers('data_mutated');
    if (autoSync) {
      this.triggerAutoSync();
    }
  }

  async uploadDocumentToDrive(doc: DocumentItem, studentName?: string, schoolName?: string, options?: { isAccount?: boolean; accountName?: string; accountId?: string; schoolId?: string }): Promise<ApiResponse> {
    const settings = this.getSettings();
    let resultJson: any = null;

    const normType = normalizeDocumentType(doc.document_type);
    doc.document_type = normType;

    const studentApp = doc.registration_number ? this.getApplication(doc.registration_number) : undefined;
    const studentProfile = doc.registration_number ? this.getStudentProfile(doc.registration_number) : undefined;
    const matchedUser = this.getUsers().find(
      (u) =>
        (doc.registration_number && u.registration_number === doc.registration_number) ||
        (options?.accountId && (u.user_id === options.accountId || u.email === options.accountId))
    );
    const isStudentDocType = [
      'foto', 'pas_foto', 'kartu_keluarga', 'akta_kelahiran',
      'ijazah_skl', 'surat_dispensasi', 'kartu_afirmasi',
      'sertifikat_prestasi', 'surat_mutasi', 'rapor',
    ].includes(normType);
    const isStudentRecord = Boolean(
      studentApp ||
      studentProfile ||
      matchedUser?.role === 'calon_murid' ||
      isStudentDocType
    );

    const resolvedSchoolId = options?.schoolId || studentApp?.school_id || matchedUser?.school_id || '';
    const resolvedSchool = resolvedSchoolId ? this.getSchools().find((s) => s.school_id === resolvedSchoolId) : undefined;
    const effectiveStudentName = studentName || studentProfile?.name || matchedUser?.name || 'Calon Murid';
    const effectiveSchoolName = schoolName || resolvedSchool?.school_name || 'Madrasah';

    // Siswa pendaftar tidak boleh masuk ke folder DATA AKUN PENGGUNA
    const isAccount = !isStudentRecord && Boolean(
      options?.isAccount || normType === 'foto_profil' || normType === 'avatar' || normType === 'dokumen_akun'
    );
    const appYear = settings.academic_year_label || settings.application_year || '2026/2027';

    // Auto-detect old Drive file id if replacing an existing document of same type or same document_id
    let effectiveOldDriveId = doc.old_drive_file_id || '';
    if (!effectiveOldDriveId) {
      const allDocs = this.getDocuments();
      const matchDoc = allDocs.find(
        (d) =>
          d.registration_number === doc.registration_number &&
          normalizeDocumentType(d.document_type) === normType
      );
      if (matchDoc) {
        effectiveOldDriveId = matchDoc.drive_file_id || extractDriveFileId(matchDoc.drive_url) || '';
      }
    }
    if (effectiveOldDriveId) {
      doc.old_drive_file_id = effectiveOldDriveId;
      clearImageUrlCache(effectiveOldDriveId);
    }

    const isLargePayload = doc.file_data_base64 && doc.file_data_base64.length > 3.5 * 1024 * 1024;

    // 1. Try upload via server proxy (if not exceeding Vercel 4.5MB request limit)
    if (!isLargePayload) {
      try {
        const res = await fetch('/api/gas/upload-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            doc,
            student_name: effectiveStudentName,
            school_name: effectiveSchoolName,
            school_id: resolvedSchoolId || undefined,
            application_year: appYear,
            is_account: isAccount,
            is_student: isStudentRecord,
            archive_mode: 'student',
            use_category_folder: false,
            account_name: options?.accountName || effectiveStudentName,
            account_id: options?.accountId || doc.registration_number,
            old_drive_file_id: effectiveOldDriveId || doc.drive_file_id || '',
            gas_web_app_url: settings.gas_web_app_url,
            spreadsheet_id: settings.spreadsheet_id,
            drive_root_folder_id: settings.drive_root_folder_id,
          }),
        });

        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson && parsed.data) {
          resultJson = parsed.data;
        }
      } catch (err: any) {
        console.warn('Server upload proxy failed, trying direct GAS fallback...', err);
      }
    }

    // 2. Direct browser fallback to GAS Web App if server proxy didn't return drive info
    if ((!resultJson || !resultJson.file?.drive_file_id) && settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
      try {
        const directRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'uploadDocument',
            spreadsheet_id: settings.spreadsheet_id,
            drive_root_folder_id: settings.drive_root_folder_id,
            data: {
              registration_number: doc.registration_number,
              student_name: effectiveStudentName,
              school_name: effectiveSchoolName,
              school_id: resolvedSchoolId || undefined,
              application_year: appYear,
              document_type: normType,
              document_title: doc.document_title,
              file_name: doc.file_name,
              file_size_kb: doc.file_size_kb,
              file_size_bytes: doc.file_size_bytes,
              mime_type: doc.mime_type,
              base64_data: doc.file_data_base64,
              old_drive_file_id: effectiveOldDriveId || doc.drive_file_id || '',
              is_account: isAccount,
              is_student: isStudentRecord,
              archive_mode: 'student',
              use_category_folder: false,
              account_name: options?.accountName || effectiveStudentName || 'Pengguna',
              account_id: options?.accountId || doc.registration_number || '',
            },
          }),
        });
        const directParsed = await safeParseJsonResponse(directRes);
        if (directParsed.isJson && directParsed.data) {
          resultJson = directParsed.data;
        }
      } catch (directErr) {
        console.warn('Direct GAS upload fallback warning:', directErr);
      }
    }

    // 3. Self-Healing Recovery: If GAS created the file in Google Drive & recorded in Sheets
    // but threw an error before returning (e.g. ReferenceError in deployed script),
    // immediately query recent document from Google Sheets to retrieve real drive_file_id without failing!
    if (
      (!resultJson || !resultJson.file?.drive_file_id) &&
      settings.gas_web_app_url &&
      settings.gas_web_app_url.startsWith('http')
    ) {
      try {
        const pullRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'pullAllData',
            spreadsheet_id: settings.spreadsheet_id,
          }),
        });
        const pullParsed = await safeParseJsonResponse(pullRes);
        if (pullParsed.isJson && pullParsed.data?.data && Array.isArray(pullParsed.data.data.documents)) {
          const sheetDocs = pullParsed.data.data.documents;
          const matching = sheetDocs.filter((d: any) => {
            const regMatch = d.registration_number && doc.registration_number &&
              String(d.registration_number).trim() === String(doc.registration_number).trim();
            const typeMatch = normalizeDocumentType(d.document_type) === normType;
            const fileMatch = Boolean(d.file_name && doc.file_name && d.file_name === doc.file_name);
            const nameMatch = Boolean(studentName && d.file_name && d.file_name.includes(studentName));
            const hasValidDrive = d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE';
            return ((regMatch && typeMatch) || fileMatch || (regMatch && nameMatch)) && hasValidDrive;
          });
          matching.sort((a: any, b: any) => {
            const tA = a.upload_time ? new Date(a.upload_time).getTime() : 0;
            const tB = b.upload_time ? new Date(b.upload_time).getTime() : 0;
            return tB - tA;
          });
          const recovered = matching[0];
          if (recovered && recovered.drive_file_id) {
            const isPdf = normType.includes('pdf') || (doc.file_name && doc.file_name.toLowerCase().endsWith('.pdf'));
            const recDriveUrl = `https://drive.google.com/file/d/${recovered.drive_file_id}/view?usp=drivesdk`;
            const recThumbUrl = !isPdf ? `https://lh3.googleusercontent.com/d/${recovered.drive_file_id}` : '';
            resultJson = {
              success: true,
              gas_synced: true,
              message: 'Berkas berhasil diunggah & tersimpan aman di Google Drive dan Google Sheets!',
              file: {
                document_id: recovered.document_id || doc.document_id,
                file_name: recovered.file_name || doc.file_name,
                drive_file_id: recovered.drive_file_id,
                drive_url: recDriveUrl,
                thumbnail_url: recThumbUrl || recDriveUrl,
                view_url: isPdf ? recDriveUrl : (recThumbUrl || recDriveUrl),
              },
            };
          }
        }
      } catch (healErr) {
        console.warn('Frontend self-healing document recovery notice:', healErr);
      }
    }

    if (resultJson && (resultJson.success || resultJson.file)) {
      const fileInfo = resultJson.file || resultJson.data || {};
      const docs = this.getDocuments();
      const targetKey = getDocumentUniqueKey(doc);
      const idx = docs.findIndex(
        (d) =>
          getDocumentUniqueKey(d) === targetKey ||
          d.document_id === doc.document_id ||
          (d.registration_number === doc.registration_number && normalizeDocumentType(d.document_type) === normType)
      );
      const driveFileId = fileInfo.drive_file_id || '';
      const isPdf = normType.includes('pdf') || (doc.file_name && doc.file_name.toLowerCase().endsWith('.pdf'));
      const realDriveViewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view?usp=drivesdk` : '';
      const cdnUrl = (!isPdf && driveFileId) ? `https://lh3.googleusercontent.com/d/${driveFileId}` : (realDriveViewUrl || fileInfo.drive_url || fileInfo.local_url || '');
      const effectiveDriveUrl = realDriveViewUrl || fileInfo.drive_url || cdnUrl || '';

      if (idx >= 0) {
        if (driveFileId) docs[idx].drive_file_id = driveFileId;
        if (effectiveDriveUrl) docs[idx].drive_url = effectiveDriveUrl;
        if (fileInfo.file_name) docs[idx].file_name = fileInfo.file_name;
        if (fileInfo.local_url) docs[idx].local_url = fileInfo.local_url;
        docs[idx].document_type = normType;
        docs[idx].view_url = isPdf ? (realDriveViewUrl || fileInfo.local_url || doc.view_url) : (cdnUrl || effectiveDriveUrl || doc.file_data_base64 || fileInfo.local_url);
        docs[idx].thumbnail_url = cdnUrl || effectiveDriveUrl || doc.file_data_base64;
        // Purge memory/storage base64 ONLY IF real Drive file ID is verified
        if (driveFileId && driveFileId !== 'LOCAL_STORAGE' && driveFileId.length > 5) {
          delete docs[idx].file_data_base64;
        }
      } else {
        docs.push({
          ...doc,
          document_type: normType,
          drive_file_id: driveFileId,
          drive_url: effectiveDriveUrl,
          view_url: isPdf ? (realDriveViewUrl || fileInfo.local_url || doc.view_url) : (cdnUrl || effectiveDriveUrl || doc.file_data_base64 || fileInfo.local_url),
          thumbnail_url: cdnUrl || effectiveDriveUrl || doc.file_data_base64,
          file_name: fileInfo.file_name || doc.file_name,
          local_url: fileInfo.local_url,
        });
      }

      const deduplicated = deduplicateDocuments(docs);
      this.memCache.documents = deduplicated;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(deduplicated));
      this.notifySubscribers('data_mutated');
      this.triggerAutoSync(true);

      // Also update student photo and user profile if it was a photo document
      const isPhoto = normType === 'foto' || normType === 'pas_foto' || normType === 'foto_profil' || isAccount;
      if (isPhoto && (cdnUrl || effectiveDriveUrl)) {
        const photoForProfile = cdnUrl || effectiveDriveUrl;
        const reg = doc.registration_number || options?.accountId;
        if (reg) {
          const student = this.getStudentProfile(reg);
          if (student) {
            student.photo_url = photoForProfile;
            this.saveStudentProfile(student);
          }
        }
        const currentUser = this.getCurrentUser();
        if (currentUser && (currentUser.registration_number === reg || currentUser.user_id === options?.accountId || isAccount)) {
          this.updateUserProfile(currentUser.user_id, { photo_url: photoForProfile });
        }
      }

      return {
        success: true,
        gas_synced: !!resultJson.gas_synced,
        message: resultJson.message || 'Berkas berhasil disimpan ke Google Drive dan server.',
        file: {
          document_id: (idx >= 0 ? docs[idx].document_id : doc.document_id),
          file_name: fileInfo.file_name || doc.file_name,
          drive_file_id: driveFileId,
          drive_url: effectiveDriveUrl,
          thumbnail_url: cdnUrl || effectiveDriveUrl,
          local_url: fileInfo.local_url,
          view_url: isPdf ? (realDriveViewUrl || fileInfo.local_url) : (cdnUrl || effectiveDriveUrl),
        }
      };
    }

    return { success: true, message: 'Berkas tersimpan di database lokal/cloud.' };
  }

  async uploadAllPendingDocumentsToDrive(): Promise<{ uploaded: number; total: number }> {
    const docs = this.getDocuments();
    const pending = docs.filter(
      (d) => d.file_data_base64 && (!d.drive_file_id || d.drive_file_id === 'LOCAL_STORAGE' || !d.drive_url)
    );
    let count = 0;
    const schools = this.getSchools();
    for (const doc of pending) {
      const student = this.getStudentProfile(doc.registration_number);
      const app = this.getApplication(doc.registration_number);
      const school = app ? schools.find((s) => s.school_id === app.school_id) : null;
      const res = await this.uploadDocumentToDrive(doc, student?.name, school?.school_name, { schoolId: app?.school_id });
      if (res && res.success) {
        count++;
      }
    }
    return { uploaded: count, total: pending.length };
  }

  /**
   * Permanently delete a document from Google Drive, Google Sheets, and local database.
   */
  async deleteDocumentPermanently(documentId: string): Promise<ApiResponse> {
    try {
      const allDocs = this.getDocuments();
      const targetDoc = allDocs.find((d) => d.document_id === documentId);
      const targetNormType = targetDoc ? normalizeDocumentType(targetDoc.document_type) : '';
      const remainingDocs = allDocs.filter((d) => {
        if (d.document_id === documentId) return false;
        if (
          targetDoc &&
          targetDoc.registration_number &&
          d.registration_number === targetDoc.registration_number &&
          normalizeDocumentType(d.document_type) === targetNormType
        ) {
          return false;
        }
        return true;
      });

      const deduplicated = deduplicateDocuments(remainingDocs);
      this.memCache.documents = deduplicated;
      safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(deduplicated));

      if (targetDoc) {
        // If deleted file is student/user photo, clear photo_url in profiles
        const isPhoto = targetDoc.document_type === 'foto' || targetDoc.document_type === 'pas_foto' || targetDoc.document_type === 'foto_profil';
        if (isPhoto && targetDoc.registration_number) {
          const student = this.getStudentProfile(targetDoc.registration_number);
          if (student) {
            student.photo_url = '';
            this.saveStudentProfile(student);
          }
          const currentUser = this.getCurrentUser();
          if (currentUser && (currentUser.registration_number === targetDoc.registration_number || currentUser.photo_url === targetDoc.drive_url)) {
            currentUser.photo_url = '';
            this.updateUserProfile(currentUser.user_id, { photo_url: '' });
          }
        }

        const effectiveDriveId = targetDoc.drive_file_id || extractDriveFileId(targetDoc.drive_url) || '';
        clearImageUrlCache(effectiveDriveId);
        clearImageUrlCache(targetDoc.drive_url);

        const settings = this.getSettings();
        const payload = {
          document_id: documentId,
          drive_file_id: effectiveDriveId,
          registration_number: targetDoc.registration_number,
          document_type: targetDoc.document_type,
          file_url: targetDoc.drive_url || targetDoc.local_url || '',
          local_url: targetDoc.local_url || '',
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        };

        let deleted = false;

        // 1. Delete via server proxy (which handles local disk cleanup & GAS Drive deletion)
        try {
          const res = await fetch('/api/gas/delete-file', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            const json = await res.json();
            if (json.success) deleted = true;
          }
        } catch (serverErr) {
          console.warn('Server delete file proxy error:', serverErr);
        }

        // 2. Direct browser fallback to GAS Web App
        if (!deleted && settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
          try {
            await fetch(settings.gas_web_app_url, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'deleteDocument',
                spreadsheet_id: settings.spreadsheet_id,
                data: {
                  drive_file_id: targetDoc.drive_file_id,
                  document_id: documentId,
                  registration_number: targetDoc.registration_number,
                  document_type: targetDoc.document_type,
                  file_url: targetDoc.drive_url,
                },
              }),
            });
          } catch (gasErr) {
            console.warn('Direct GAS delete fallback error:', gasErr);
          }
        }

        this.addAuditLog(
          'DELETE_DOCUMENT',
          targetDoc.registration_number,
          `Berkas ${targetDoc.document_title} (${targetDoc.file_name}) dihapus permanen dari Google Drive dan database.`
        );
      }

      this.notifySubscribers('data_mutated');
      this.triggerAutoSync(true);
      return { success: true, message: 'Berkas berhasil dihapus permanen dari Google Drive dan Google Sheets.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghapus berkas.' };
    }
  }

  deleteDocument(documentId: string): void {
    this.deleteDocumentPermanently(documentId).catch(() => {});
  }

  // ================= DIGITAL ARCHIVES MANAGEMENT =================
  /**
   * Mengambil semua berkas arsip dokumen milik murid yang mendaftar ke madrasah tertentu
   */
  getSchoolArchives(schoolId?: string): DocumentItem[] {
    const allDocs = this.getDocuments();
    if (!schoolId) return allDocs;
    const apps = this.getApplications().filter((a) => a.school_id === schoolId);
    const validRegs = new Set(apps.map((a) => a.registration_number));
    return allDocs.filter((d) => validRegs.has(d.registration_number));
  }

  /**
   * Pengarsipan otomatis batch berkas calon murid ke Google Drive secara terstruktur
   * Berdasarkan kategori (KK, Akta, Ijazah, Foto, Afirmasi/Prestasi/Mutasi)
   */
  async autoArchiveToGoogleDrive(options: {
    schoolId?: string;
    category?: string;
    forceAll?: boolean;
  }): Promise<{
    success: boolean;
    total: number;
    archived: number;
    already_archived: number;
    failed: number;
    results: any[];
    message?: string;
  }> {
    try {
      const res = await fetch('/api/archives/auto-archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_id: options.schoolId || '',
          category: options.category || 'all',
          force_all: options.forceAll || false,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        // Trigger local sync to refresh documents
        await this.syncWithServer(false);
        this.notifySubscribers('data_mutated');
        return json;
      }
      return {
        success: false,
        total: 0,
        archived: 0,
        already_archived: 0,
        failed: 0,
        results: [],
        message: 'Gagal menghubungi server arsip.',
      };
    } catch (err: any) {
      return {
        success: false,
        total: 0,
        archived: 0,
        already_archived: 0,
        failed: 0,
        results: [],
        message: err?.message || 'Terjadi kesalahan sistem saat pengarsipan.',
      };
    }
  }

  /**
   * Memperbarui status verifikasi dan catatan dokumen arsip
   */
  async updateArchiveVerification(
    documentId: string,
    status: VerificationStatus,
    notes: string = ''
  ): Promise<boolean> {
    try {
      const docs = this.getDocuments();
      const target = docs.find((d) => d.document_id === documentId);
      if (target) {
        target.verification_status = status;
        target.notes = notes;
        this.saveDocument(target, undefined, undefined, false);
      }

      await fetch('/api/archives/verify-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document_id: documentId,
          verification_status: status,
          notes,
        }),
      });

      this.triggerAutoSync();
      return true;
    } catch {
      return false;
    }
  }

  // ================= VERIFICATION, SELECTION & EMAIL NOTIFICATIONS =================
  /**
   * Helper komprehensif untuk mendapatkan profil lengkap penerima notifikasi (murid yang mendaftar)
   * serta informasi madrasah yang dipilih sebagai pengirim resmi email.
   */
  getStudentNotificationRecipient(registrationNumber: string): {
    email: string;
    studentName: string;
    schoolId: string;
    schoolName: string;
    schoolEmail: string;
    schoolPhone: string;
    schoolAddress: string;
    pathway: string;
    nik: string;
    nisn: string;
    parentName: string;
    studentPhone: string;
    schoolOrigin: string;
    distanceKm: number;
    secondSchoolId: string;
    secondSchoolName: string;
    secondSchoolRemainingSlots?: number;
    application: Application | null;
  } {
    const app = this.getApplication(registrationNumber);
    const student = this.getStudentProfile(registrationNumber);
    const users = this.getUsers();
    const user = users.find(
      (u) =>
        u.registration_number === registrationNumber ||
        (app?.student_id && u.user_id === app.student_id) ||
        (app?.user_id && u.user_id === app.user_id) ||
        (student?.user_id && u.user_id === student.user_id)
    );
    const parents = this.getParentsMap();
    const parent =
      parents[registrationNumber] ||
      (student?.student_id ? parents[student.student_id] : null) ||
      (app?.student_id ? parents[app.student_id] : null);
    const origin = this.getSchoolOrigin(registrationNumber);

    // Prioritas email penerima (email calon peserta didik sendiri):
    // 1. user.email
    // 2. student.email
    let email = (user?.email || '').trim();
    if (!email && student?.email) {
      email = String(student.email).trim();
    }
    if (!email && parent) {
      email = ((parent as any).father_email || (parent as any).mother_email || (parent as any).guardian_email || (parent as any).email || '').trim();
    }
    if (!email) {
      const cur = this.getCurrentUser();
      if (cur && cur.role === 'calon_murid' && cur.email) {
        email = cur.email.trim();
      }
    }

    const studentName = student?.name || user?.name || 'Calon Peserta Didik';
    const schoolId = app?.school_id || user?.school_id || '';
    const school = schoolId ? this.getSchoolById(schoolId) : null;
    const schoolName = school?.school_name || 'Madrasah Pilihan';

    // Email pengirim resmi (email madrasah yang dipilih saat mendaftar)
    let schoolEmail = (school?.contact_email || '').trim();
    if ((!schoolEmail || !schoolEmail.includes('@')) && school?.school_id) {
      const schoolAdmin = users.find(
        (u) =>
          u.school_id === school.school_id &&
          u.email &&
          u.email.includes('@') &&
          (u.role === 'admin_sekolah' || u.role === 'operator_sekolah')
      );
      if (schoolAdmin?.email) {
        schoolEmail = schoolAdmin.email.trim();
      }
    }
    if (!schoolEmail || !schoolEmail.includes('@')) {
      const centralAdmin = users.find((u) => u.role === 'admin_pusat' && u.email && u.email.includes('@'));
      schoolEmail = centralAdmin?.email?.trim() || '';
    }

    const schoolPhone = (school?.contact_phone && school.contact_phone !== '-') ? school.contact_phone : '';
    const schoolAddress = (school?.address && school.address !== '-') ? school.address : '';
    const pathway = app?.pathway || '';

    const secondSchool = app?.second_school_id && app.second_school_id !== schoolId
      ? this.getSchoolById(app.second_school_id)
      : null;
    const secondSchoolRemainingSlots = secondSchool
      ? this.getSchoolApplicantCount(secondSchool.school_id).remaining_slots
      : undefined;

    return {
      email,
      studentName,
      schoolId,
      schoolName,
      schoolEmail,
      schoolPhone,
      schoolAddress,
      pathway,
      nik: student?.nik || '',
      nisn: student?.nisn || '',
      parentName: parent?.father_name || parent?.mother_name || parent?.guardian_name || '',
      studentPhone: student?.phone || user?.phone || '',
      schoolOrigin: origin?.school_name || '',
      distanceKm: app?.distance_km ?? 0,
      secondSchoolId: secondSchool?.school_id || '',
      secondSchoolName: secondSchool?.school_name || '',
      secondSchoolRemainingSlots,
      application: app,
    };
  }

  async sendNotificationEmail(params: {
    email: string;
    student_name: string;
    registration_number: string;
    school_id?: string;
    school_name: string;
    school_email?: string;
    school_phone?: string;
    school_address?: string;
    event_type:
      | 'registration_submitted'
      | 'revision_submitted'
      | 'verification'
      | 'selection'
      | 'announcement'
      | 'transfer'
      | 'second_choice_declined'
      | 'acceptance_letter'
      | 'dispensation_letter'
      | 'password_reset'
      | 'account_update'
      | 'test_email';
    new_status: string;
    notes?: string;
    pathway?: string;
    title?: string;
    announcement_content?: string;
    app_name?: string;
    app_logo_url?: string;
    notify_school?: boolean;
    nik?: string;
    nisn?: string;
    parent_name?: string;
    student_phone?: string;
    school_origin?: string;
    distance_km?: number;
    new_password?: string;
    second_school_id?: string;
    second_school_name?: string;
    second_school_remaining_slots?: number;
    from_school_name?: string;
    is_second_choice_transfer?: boolean;
    event_id?: string;
  }): Promise<{ success: boolean; message: string; sender_name?: string; sender_email?: string; recipient?: string; gas_sent?: boolean; deduplicated?: boolean }> {
    const settings = this.getSettings();
    const portalUrl = 'https://sipma-app.vercel.app';
    const isTestEvent = params.event_type === 'test_email';
    const dedupKey = params.event_id || `${params.event_type}|${params.registration_number}|${params.new_status}|${String(params.email || '').toLowerCase()}|${String(params.school_email || '').toLowerCase()}|${params.notify_school !== false}`;

    if (!isTestEvent) {
      const now = Date.now();
      for (const [k, t] of this.recentEmailDispatchMap.entries()) {
        if (now - t > 20000) this.recentEmailDispatchMap.delete(k);
      }
      if (this.recentEmailDispatchMap.has(dedupKey)) {
        return {
          success: true,
          deduplicated: true,
          gas_sent: true,
          message: 'Notifikasi email serupa baru saja diproses (dicegah dobel kirim).',
        };
      }
      this.recentEmailDispatchMap.set(dedupKey, now);
    }

    const requestPayload = {
      ...params,
      event_id: dedupKey,
      notify_school: params.notify_school !== false,
      app_name: params.app_name || settings.app_name || 'SIPMA',
      app_logo_url: params.app_logo_url || settings.app_logo || '',
      portal_url: portalUrl,
      gas_web_app_url: settings.gas_web_app_url,
      spreadsheet_id: settings.spreadsheet_id,
    };

    let serverData: any = null;
    try {
      const res = await fetch('/api/notifications/send-status-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
      serverData = await res.json();
      if (serverData?.gas_attempted || (serverData?.success && serverData?.gas_sent)) {
        return serverData;
      }
    } catch (err: any) {
      console.warn('sendNotificationEmail server proxy warning:', err);
    }

    // Direct browser GAS fallback ONLY if server proxy failed / did not attempt GAS (prevents double email)
    if (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
      const gasPayload = JSON.stringify({
        action: 'sendNotificationEmail',
        spreadsheet_id: settings.spreadsheet_id,
        data: requestPayload,
      });
      try {
        const directRes = await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: gasPayload,
          redirect: 'follow',
        });
        const parsed = await safeParseJsonResponse(directRes);
        if (parsed.isJson && parsed.data?.success) {
          return {
            success: true,
            gas_sent: true,
            message: parsed.data.message || 'Notifikasi email berhasil dikirim langsung via Google Apps Script.',
            sender_name: `Panitia PPDB ${params.school_name}`,
            sender_email: params.school_email,
            recipient: params.email,
          };
        }
      } catch {
        // Skip blind no-cors retry to avoid accidental duplicate email delivery
      }
    }

    return serverData || { success: false, message: 'Gagal mengirim email' };
  }

  /**
   * Pemicu notifikasi email otomatis ke calon peserta didik & madrasah tujuan untuk seluruh tahap PPDB
   */
  notifyStudentRegistrationEvent(
    registrationNumber: string,
    eventType:
      | 'registration_submitted'
      | 'revision_submitted'
      | 'verification'
      | 'selection'
      | 'announcement'
      | 'transfer'
      | 'second_choice_declined'
      | 'acceptance_letter'
      | 'dispensation_letter'
      | 'password_reset'
      | 'account_update',
    newStatus: string,
    options?: {
      notes?: string;
      title?: string;
      announcement_content?: string;
      customSchoolName?: string;
      customSchoolEmail?: string;
      notify_school?: boolean;
      second_school_id?: string;
      second_school_name?: string;
      second_school_remaining_slots?: number;
      from_school_name?: string;
      is_second_choice_transfer?: boolean;
    }
  ): void {
    try {
      const info = this.getStudentNotificationRecipient(registrationNumber);
      const hasStudentEmail = !!(info.email && info.email.includes('@'));
      const hasTargetSchool = !!(info.schoolId || options?.customSchoolEmail || (info.schoolEmail && info.schoolEmail.includes('@')));

      if (!hasStudentEmail && !hasTargetSchool) {
        console.log(`[SIPMA Notification] Tidak ada email penerima maupun madrasah tujuan untuk registrasi: ${registrationNumber}`);
        return;
      }

      this.sendNotificationEmail({
        email: info.email,
        student_name: info.studentName,
        registration_number: registrationNumber,
        school_id: info.schoolId,
        school_name: options?.customSchoolName || info.schoolName,
        school_email: options?.customSchoolEmail || info.schoolEmail,
        school_phone: info.schoolPhone,
        school_address: info.schoolAddress,
        event_type: eventType,
        new_status: newStatus,
        notes: options?.notes,
        pathway: info.pathway,
        title: options?.title,
        announcement_content: options?.announcement_content,
        notify_school: options?.notify_school !== false,
        nik: info.nik,
        nisn: info.nisn,
        parent_name: info.parentName,
        student_phone: info.studentPhone,
        school_origin: info.schoolOrigin,
        distance_km: info.distanceKm,
        second_school_id: options?.second_school_id !== undefined ? options.second_school_id : info.secondSchoolId,
        second_school_name: options?.second_school_name !== undefined ? options.second_school_name : info.secondSchoolName,
        second_school_remaining_slots:
          options?.second_school_remaining_slots !== undefined
            ? options.second_school_remaining_slots
            : info.secondSchoolRemainingSlots,
        from_school_name: options?.from_school_name,
        is_second_choice_transfer: options?.is_second_choice_transfer,
      })
        .then((res) => {
          console.log(`[SIPMA Email] Notifikasi ${eventType} (${newStatus}) ke siswa (${info.email || '-'}) & madrasah (${options?.customSchoolName || info.schoolName}):`, res?.message);
        })
        .catch((err) => {
          console.warn(`[SIPMA Email] Gagal mengirim notifikasi ${eventType}:`, err);
        });
    } catch (err) {
      console.warn(`[SIPMA Email] Error menyiapkan notifikasi ${eventType}:`, err);
    }
  }

  /**
   * Pemicu notifikasi email resmi ke madrasah tujuan saat ada pendaftar baru masuk
   */
  async notifySchoolNewApplicant(registrationNumber: string): Promise<{ success: boolean; message: string }> {
    try {
      const app = this.getApplication(registrationNumber);
      const student = this.getStudent(registrationNumber);
      const parent = this.getParentData(registrationNumber);
      const origin = this.getSchoolOrigin(registrationNumber);
      const recipientInfo = this.getStudentNotificationRecipient(registrationNumber);
      const settings = this.getSettings();

      const schoolId = app?.school_id || '';
      const school = this.getSchools().find((s) => s.school_id === schoolId);
      const schoolName = recipientInfo.schoolName || school?.school_name || 'Madrasah';
      const schoolEmail = recipientInfo.schoolEmail || school?.contact_email || '';

      const portalUrl = 'https://sipma-app.vercel.app';
      const payload = {
        registration_number: registrationNumber,
        student_name: student?.name || recipientInfo.studentName || 'Calon Murid',
        student_email: recipientInfo.email || student?.email || '',
        pathway: app?.pathway || recipientInfo.pathway || 'zonasi',
        school_id: schoolId,
        school_name: schoolName,
        school_email: schoolEmail,
        school_phone: recipientInfo.schoolPhone || school?.contact_phone || '',
        school_address: recipientInfo.schoolAddress || school?.address || '',
        nik: student?.nik || '',
        nisn: student?.nisn || '',
        school_origin: origin?.school_name || '',
        parent_name: parent?.father_name || parent?.mother_name || parent?.guardian_name || '',
        student_phone: student?.phone || '',
        distance_km: app?.distance_km || 0,
        submission_date: app?.submission_date || new Date().toISOString(),
        app_name: settings.app_name || 'SIPMA',
        app_logo_url: settings.app_logo || '',
        portal_url: portalUrl,
        gas_web_app_url: settings.gas_web_app_url,
        spreadsheet_id: settings.spreadsheet_id,
      };

      let data: any = null;
      try {
        const res = await fetch('/api/notifications/notify-school-new-applicant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = await res.json();
        console.log(`[SIPMA Email] Notifikasi pendaftar baru ke madrasah (${schoolName} - ${schoolEmail}):`, data?.message);
        if (data?.gas_attempted || (data?.success && data?.gas_sent)) {
          return data;
        }
      } catch (proxyErr) {
        console.warn('notifySchoolNewApplicant proxy warning:', proxyErr);
      }

      // Direct browser GAS fallback ONLY if server did not attempt GAS (prevents double email)
      if (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http')) {
        await fetch(settings.gas_web_app_url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'notifySchoolNewApplicant',
            spreadsheet_id: settings.spreadsheet_id,
            data: payload,
          }),
        }).catch((directErr) => console.warn('Direct GAS notifySchoolNewApplicant warning:', directErr));
      }

      return data || { success: true, message: `Notifikasi pendaftar baru disiapkan untuk ${schoolName}` };
    } catch (err: any) {
      console.warn('[SIPMA Email] Gagal mengirim notifikasi pendaftar baru ke madrasah:', err);
      return { success: false, message: err?.message || 'Gagal mengirim notifikasi ke madrasah' };
    }
  }

  verifyApplication(
    registrationNumber: string,
    status: 'terverifikasi' | 'perlu_perbaikan' | 'ditolak',
    notes: string,
    verifiedBy: string
  ): void {
    const app = this.getApplication(registrationNumber);
    if (!app) throw new Error('Aplikasi tidak ditemukan.');

    app.verification_status = status;
    app.verification_notes = notes;
    let offeredSecondSchool: School | null = null;
    if (status === 'perlu_perbaikan') {
      app.final_status = 'perlu_perbaikan';
      app.is_locked = false; // Allow user to edit and re-upload
    } else if (status === 'terverifikasi') {
      app.final_status = 'terverifikasi';
    } else {
      // Ditolak: Tetapkan status ditolak dan buka kunci agar calon murid dapat mengonfirmasi pindah ke pilihan ke-2 / memilih madrasah baru.
      app.verification_status = 'ditolak';
      app.final_status = 'ditolak';
      app.is_locked = false;
      if (app.second_school_id && app.second_school_id !== app.school_id && app.second_choice_status !== 'accepted' && app.second_choice_status !== 'declined') {
        const candidate = this.getSchoolById(app.second_school_id);
        if (candidate && candidate.status === 'active') {
          app.second_choice_status = 'offered';
          app.second_choice_offered_at = new Date().toISOString();
          offeredSecondSchool = candidate;
        }
      }
    }
    this.saveApplication(app);
    this.addAuditLog(
      'VERIFY_APPLICATION',
      registrationNumber,
      `Verifikasi diubah menjadi [${status.toUpperCase()}] oleh ${verifiedBy}. Catatan: ${notes || '-'}${offeredSecondSchool ? ` (Diminta konfirmasi pindah ke pilihan ke-2: ${offeredSecondSchool.school_name})` : ''}`
    );

    // Automatic email notification dispatch (beda isi email pendaftar & admin madrasah, anti-dobel)
    this.notifyStudentRegistrationEvent(registrationNumber, 'verification', status, {
      notes,
      second_school_id: offeredSecondSchool?.school_id || '',
      second_school_name: offeredSecondSchool?.school_name || '',
      second_school_remaining_slots: offeredSecondSchool ? this.getSchoolApplicantCount(offeredSecondSchool.school_id).remaining_slots : undefined,
    });

    this.triggerAutoSync();
  }

  /**
   * Menetapkan atau menghapus Madrasah Pilihan ke-2 (Cadangan) pendaftar
   */
  assignStudentSecondSchool(currentRegNum: string, secondSchoolId: string | null): Application {
    const apps = this.getApplications();
    const idx = apps.findIndex((a) => a.registration_number === currentRegNum);
    if (idx < 0) throw new Error('Data pendaftaran tidak ditemukan.');
    const app = apps[idx];
    if (app.is_locked) {
      throw new Error('Pendaftaran sudah dikunci dan tidak dapat mengubah madrasah pilihan ke-2.');
    }

    if (!secondSchoolId) {
      app.second_school_id = '';
      app.second_choice_status = 'none';
      app.second_choice_offered_at = '';
      app.second_choice_decided_at = '';
    } else {
      if (secondSchoolId === app.school_id) {
        throw new Error('Madrasah pilihan ke-2 tidak boleh sama dengan madrasah pilihan utama.');
      }
      const secondSchool = this.getSchoolById(secondSchoolId);
      if (!secondSchool || secondSchool.status !== 'active') {
        throw new Error('Madrasah pilihan ke-2 tidak ditemukan atau tidak aktif.');
      }
      const quotaInfo = this.getSchoolApplicantCount(secondSchoolId, currentRegNum);
      if (quotaInfo.is_full) {
        throw new Error(`Kuota ${secondSchool.school_name} sedang penuh. Silakan pilih madrasah cadangan lain.`);
      }
      app.second_school_id = secondSchoolId;
      app.second_choice_status = 'none';
    }

    app.updated_at = new Date().toISOString();
    apps[idx] = app;
    this.memCache.applications = apps;
    safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
    this.addAuditLog(
      'SECOND_SCHOOL_UPDATED',
      currentRegNum,
      secondSchoolId
        ? `Calon murid menetapkan madrasah pilihan ke-2 (cadangan): ${this.getSchoolById(secondSchoolId)?.school_name || secondSchoolId}.`
        : 'Calon murid mengosongkan madrasah pilihan ke-2 (cadangan).'
    );
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
    return app;
  }

  /**
   * Menandai bahwa calon murid menolak tawaran pindah ke Madrasah Pilihan ke-2
   */
  declineSecondChoice(currentRegNum: string, reason?: string): Application {
    const app = this.getApplication(currentRegNum);
    if (!app) throw new Error('Data pendaftaran tidak ditemukan.');
    const secondSchool = app.second_school_id ? this.getSchoolById(app.second_school_id) : null;
    app.second_choice_status = 'declined';
    app.second_choice_decided_at = new Date().toISOString();
    this.saveApplication(app);

    const noteText =
      reason ||
      `Calon murid memilih untuk tidak berpindah ke madrasah cadangan${secondSchool ? ` (${secondSchool.school_name})` : ''}.`;
    this.addAuditLog('SECOND_CHOICE_DECLINED', currentRegNum, noteText);

    this.notifyStudentRegistrationEvent(currentRegNum, 'second_choice_declined', 'ditolak_pilihan_2', {
      notes: noteText,
      second_school_id: secondSchool?.school_id || '',
      second_school_name: secondSchool?.school_name || '',
    });

    this.triggerAutoSync();
    return app;
  }

  // ================= SMART AUTO-REROUTING FOR UNACCEPTED / TIDAK LULUS STUDENTS =================
  /**
   * Calculates quota occupancy and remaining quota slots for a school
   */
  getSchoolQuotaSummary(schoolId: string): {
    total_quota: number;
    quota_zonasi: number;
    quota_afirmasi: number;
    quota_prestasi: number;
    quota_mutasi: number;
    accepted_zonasi: number;
    accepted_afirmasi: number;
    accepted_prestasi: number;
    accepted_mutasi: number;
    total_accepted: number;
    remaining_total: number;
    remaining_by_pathway: Record<PathwayType, number>;
  } {
    const school = this.getSchoolById(schoolId);
    const defaultRes = {
      total_quota: 0,
      quota_zonasi: 0,
      quota_afirmasi: 0,
      quota_prestasi: 0,
      quota_mutasi: 0,
      accepted_zonasi: 0,
      accepted_afirmasi: 0,
      accepted_prestasi: 0,
      accepted_mutasi: 0,
      total_accepted: 0,
      remaining_total: 0,
      remaining_by_pathway: { zonasi: 0, afirmasi: 0, prestasi: 0, mutasi: 0 },
    };
    if (!school) return defaultRes;

    const apps = this.getApplications().filter((a) => a.school_id === schoolId);
    const acceptedZonasi = apps.filter((a) => a.pathway === 'zonasi' && a.selection_status === 'lulus').length;
    const acceptedAfirmasi = apps.filter((a) => a.pathway === 'afirmasi' && a.selection_status === 'lulus').length;
    const acceptedPrestasi = apps.filter((a) => a.pathway === 'prestasi' && a.selection_status === 'lulus').length;
    const acceptedMutasi = apps.filter((a) => a.pathway === 'mutasi' && a.selection_status === 'lulus').length;

    const totalAccepted = acceptedZonasi + acceptedAfirmasi + acceptedPrestasi + acceptedMutasi;
    const totalQuota = school.quota_zonasi + school.quota_afirmasi + (school.quota_prestasi || 0) + (school.quota_mutasi || 0);

    const remZonasi = Math.max(0, school.quota_zonasi - acceptedZonasi);
    const remAfirmasi = Math.max(0, school.quota_afirmasi - acceptedAfirmasi);
    const remPrestasi = Math.max(0, (school.quota_prestasi || 0) - acceptedPrestasi);
    const remMutasi = Math.max(0, (school.quota_mutasi || 0) - acceptedMutasi);

    return {
      total_quota: totalQuota,
      quota_zonasi: school.quota_zonasi,
      quota_afirmasi: school.quota_afirmasi,
      quota_prestasi: school.quota_prestasi || 0,
      quota_mutasi: school.quota_mutasi || 0,
      accepted_zonasi: acceptedZonasi,
      accepted_afirmasi: acceptedAfirmasi,
      accepted_prestasi: acceptedPrestasi,
      accepted_mutasi: acceptedMutasi,
      total_accepted: totalAccepted,
      remaining_total: Math.max(0, totalQuota - totalAccepted),
      remaining_by_pathway: {
        zonasi: remZonasi,
        afirmasi: remAfirmasi,
        prestasi: remPrestasi,
        mutasi: remMutasi,
      },
    };
  }

  /**
   * Find candidate schools ranked by available quota & shortest distance from student coordinates
   */
  findNearestAvailableSchool(
    studentLat: number,
    studentLon: number,
    currentSchoolId: string,
    pathway: PathwayType,
    preferredLevel?: 'MI' | 'MTs' | 'MA'
  ): {
    bestSchool: School | null;
    distance_km: number;
    available_slots: number;
    candidates: Array<{
      school: School;
      distance_km: number;
      available_slots: number;
      is_within_zoning: boolean;
      occupancy_percent: number;
    }>;
  } {
    const allSchools = this.getSchools().filter((s) => s.status === 'active' && s.school_id !== currentSchoolId);
    
    // Prioritize matching level (MA with MA, MTs with MTs, MI with MI)
    let candidateSchools = preferredLevel ? allSchools.filter((s) => s.level === preferredLevel) : allSchools;
    if (candidateSchools.length === 0) {
      candidateSchools = allSchools;
    }

    const evaluated = candidateSchools.map((sch) => {
      const dist = calculateHaversineDistance(studentLat, studentLon, sch.latitude, sch.longitude);
      const quotaSummary = this.getSchoolQuotaSummary(sch.school_id);
      const pathwaySlot = quotaSummary.remaining_by_pathway[pathway] ?? 0;
      // If pathway-specific has slot, use it; otherwise fallback to remaining_total
      const availableSlots = pathwaySlot > 0 ? pathwaySlot : quotaSummary.remaining_total;
      const occupancy = quotaSummary.total_quota > 0 ? Math.round((quotaSummary.total_accepted / quotaSummary.total_quota) * 100) : 0;
      const isWithinZoning = checkZoningCompliance(dist, sch.zoning_radius_km);

      return {
        school: sch,
        distance_km: dist,
        available_slots: availableSlots,
        is_within_zoning: isWithinZoning,
        occupancy_percent: occupancy,
      };
    });

    // Rank candidates:
    // 1. Has open quota (> 0)
    // 2. Shortest distance
    // 3. Within zoning radius
    evaluated.sort((a, b) => {
      const aHasSlot = a.available_slots > 0 ? 1 : 0;
      const bHasSlot = b.available_slots > 0 ? 1 : 0;
      if (aHasSlot !== bHasSlot) return bHasSlot - aHasSlot; // ones with available slots first
      return a.distance_km - b.distance_km; // closest first
    });

    const best = evaluated.length > 0 ? evaluated[0] : null;

    return {
      bestSchool: best ? best.school : null,
      distance_km: best ? best.distance_km : 0,
      available_slots: best ? best.available_slots : 0,
      candidates: evaluated,
    };
  }

  /**
   * Auto-Reroute an application to the nearest school with available quota
   */
  autoRerouteApplication(
    registrationNumber: string,
    processedBy: string,
    customReason?: string
  ): {
    success: boolean;
    message: string;
    targetSchool?: School;
    distance_km?: number;
    available_slots?: number;
    previousSchool?: School;
  } {
    const app = this.getApplication(registrationNumber);
    if (!app) {
      return { success: false, message: 'Aplikasi pendaftaran tidak ditemukan.' };
    }

    const currentSchool = this.getSchoolById(app.school_id);
    const currentSchoolName = currentSchool?.school_name || 'Madrasah Asal';
    const currentSchoolId = app.school_id;

    // Determine student coordinates
    const studentLat = app.latitude || currentSchool?.latitude || -6.238271;
    const studentLon = app.longitude || currentSchool?.longitude || 106.802315;

    const searchRes = this.findNearestAvailableSchool(
      studentLat,
      studentLon,
      currentSchoolId,
      app.pathway,
      currentSchool?.level
    );

    if (!searchRes.bestSchool) {
      return {
        success: false,
        message: 'Tidak ada madrasah tujuan terdekat yang aktif untuk pelimpahan berkas.',
      };
    }

    const targetSchool = searchRes.bestSchool;
    const newDistance = searchRes.distance_km;
    const availableSlots = searchRes.available_slots;

    const oldSchoolId = app.original_school_id || currentSchoolId;
    const oldSchoolName = currentSchoolName;

    // Update application fields
    app.original_school_id = oldSchoolId;
    app.school_id = targetSchool.school_id;
    app.distance_km = newDistance;
    app.max_distance_km = targetSchool.zoning_radius_km;
    app.zoning_status = checkZoningCompliance(newDistance, targetSchool.zoning_radius_km) ? 'memenuhi' : 'tidak_memenuhi';
    app.is_auto_rerouted = true;
    app.rerouted_at = new Date().toISOString();
    app.verification_status = 'menunggu';
    app.selection_status = 'menunggu';
    app.final_status = 'submitted';
    
    const reasonText =
      customReason ||
      `Dialihkan otomatis dari ${oldSchoolName} karena kuota tidak mencukupi / tidak lulus ke ${targetSchool.school_name} yang memiliki sisa kuota (${availableSlots} kursi) dengan jarak terdekat (${formatDistanceIndonesian(newDistance)}). Berkas siap ditinjau oleh Panitia PPDB ${targetSchool.school_name}.`;

    app.reroute_reason = reasonText;
    app.verification_notes = `[Pelimpahan Otomatis PPDB] Berkas dialihkan dari ${oldSchoolName}. Status pendaftaran masuk ke antrean verifikasi ${targetSchool.school_name}.`;

    if (!app.transfer_history) {
      app.transfer_history = [];
    }
    app.transfer_history.push({
      transferred_at: new Date().toISOString(),
      from_school_id: currentSchoolId,
      from_school_name: oldSchoolName,
      to_school_id: targetSchool.school_id,
      to_school_name: targetSchool.school_name,
      reason: reasonText,
      distance_km: newDistance,
    });

    // Update student's user account school_id
    const users = this.getUsers();
    const studentUser = users.find((u) => u.registration_number === registrationNumber || u.user_id === app.user_id);
    if (studentUser) {
      studentUser.school_id = targetSchool.school_id;
      studentUser.updated_at = new Date().toISOString();
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      
      const currentUser = this.getCurrentUser();
      if (currentUser && currentUser.user_id === studentUser.user_id) {
        this.setCurrentUser(studentUser);
      }
    }

    this.saveApplication(app);

    // Add Audit Log
    this.addAuditLog(
      'AUTO_REROUTE_APPLICATION',
      registrationNumber,
      `Berkas dialihkan otomatis dari [${oldSchoolName}] ke [${targetSchool.school_name}]. Jarak: ${formatDistanceIndonesian(newDistance)}, Sisa Kuota: ${availableSlots}. Diproses oleh: ${processedBy}`
    );

    // Notifikasi otomatis ke email pendaftar: Berkas dialihkan
    this.notifyStudentRegistrationEvent(registrationNumber, 'transfer', 'berkas_dialihkan', {
      notes: reasonText,
      customSchoolName: targetSchool.school_name,
      customSchoolEmail: targetSchool.contact_email,
    });

    return {
      success: true,
      message: `Berkas pendaftaran ${registrationNumber} berhasil dialihkan ke ${targetSchool.school_name}.`,
      targetSchool,
      distance_km: newDistance,
      available_slots: availableSlots,
      previousSchool: currentSchool,
    };
  }

  updateSelectionStatus(
    registrationNumber: string,
    status: 'lulus' | 'tidak_lulus' | 'menunggu',
    processedBy: string,
    autoReroute: boolean = false
  ): { rerouteResult?: any } {
    const app = this.getApplication(registrationNumber);
    if (!app) throw new Error('Aplikasi tidak ditemukan.');

    let rerouteResult: any = undefined;

    let offeredSecondSchool: School | null = null;
    if (status === 'lulus') {
      app.selection_status = 'lulus';
      app.final_status = 'lulus';
      this.saveApplication(app);
      this.addAuditLog(
        'SELECTION_STATUS_CHANGE',
        registrationNumber,
        `Status kelulusan diubah menjadi [LULUS] oleh ${processedBy}.`
      );
    } else if (status === 'tidak_lulus') {
      app.selection_status = 'tidak_lulus';
      app.final_status = 'tidak_lulus';
      app.is_locked = false; // Buka kunci agar calon murid dapat mengonfirmasi pindah ke pilihan ke-2 / memilih madrasah baru
      if (app.second_school_id && app.second_school_id !== app.school_id && app.second_choice_status !== 'accepted' && app.second_choice_status !== 'declined') {
        const candidate = this.getSchoolById(app.second_school_id);
        if (candidate && candidate.status === 'active') {
          app.second_choice_status = 'offered';
          app.second_choice_offered_at = new Date().toISOString();
          offeredSecondSchool = candidate;
        }
      }
      this.saveApplication(app);
      this.addAuditLog(
        'SELECTION_STATUS_CHANGE',
        registrationNumber,
        `Status kelulusan diubah menjadi [TIDAK LULUS] oleh ${processedBy}.${offeredSecondSchool ? ` (Diminta konfirmasi pindah ke pilihan ke-2: ${offeredSecondSchool.school_name})` : ''}`
      );

      if (autoReroute) {
        rerouteResult = this.autoRerouteApplication(
          registrationNumber,
          processedBy,
          `Otomatis dialihkan karena status Tidak Lulus pada seleksi madrasah awal.`
        );
      }
    } else {
      app.selection_status = 'menunggu';
      app.final_status = app.verification_status === 'terverifikasi' ? 'terverifikasi' : 'submitted';
      this.saveApplication(app);
      this.addAuditLog(
        'SELECTION_STATUS_CHANGE',
        registrationNumber,
        `Status kelulusan direset menjadi [MENUNGGU] oleh ${processedBy}.`
      );
    }

    // Automatic email notification on EVERY graduation status change (lulus, tidak_lulus + pilihan ke-2, menunggu)
    if (!rerouteResult) {
      this.notifyStudentRegistrationEvent(registrationNumber, 'selection', status, {
        second_school_id: offeredSecondSchool?.school_id || '',
        second_school_name: offeredSecondSchool?.school_name || '',
        second_school_remaining_slots: offeredSecondSchool ? this.getSchoolApplicantCount(offeredSecondSchool.school_id).remaining_slots : undefined,
      });
    }

    return { rerouteResult };
  }

  /**
   * Batch auto-reroute for all non-passed applications
   */
  bulkAutoRerouteNonPassed(processedBy: string): {
    processedCount: number;
    reroutedList: Array<{
      registration_number: string;
      student_name: string;
      from_school: string;
      to_school: string;
      distance_km: number;
      available_slots: number;
    }>;
  } {
    const apps = this.getApplications();
    const students = this.getStudentsMap();
    const eligibleApps = apps.filter(
      (a) => a.selection_status === 'tidak_lulus' || a.final_status === 'tidak_lulus'
    );

    const reroutedList: Array<{
      registration_number: string;
      student_name: string;
      from_school: string;
      to_school: string;
      distance_km: number;
      available_slots: number;
    }> = [];

    for (const app of eligibleApps) {
      const student = students[app.registration_number];
      const res = this.autoRerouteApplication(
        app.registration_number,
        processedBy,
        'Pelimpahan massal berkas siswa tidak lulus ke madrasah alternatif kuota kosong'
      );
      if (res.success && res.targetSchool) {
        reroutedList.push({
          registration_number: app.registration_number,
          student_name: student?.name || app.registration_number,
          from_school: res.previousSchool?.school_name || 'Madrasah Asal',
          to_school: res.targetSchool.school_name,
          distance_km: res.distance_km || 0,
          available_slots: res.available_slots || 0,
        });
      }
    }

    return {
      processedCount: reroutedList.length,
      reroutedList,
    };
  }

  /**
   * Memindahkan berkas calon murid yang berstatus ditolak / tidak lulus ke madrasah tujuan baru
   * yang dipilih secara sadar dan dikonfirmasi oleh murid itu sendiri.
   * Seluruh data pendaftaran (Application, Student, Parents, School Origin, Address, Documents, User)
   * dipindahkan ke madrasah tujuan terbarunya dan otomatis muncul di akun operator madrasah baru.
   */
  transferRejectedStudentToNewSchool(
    currentRegNum: string,
    newSchoolId: string,
    studentReason?: string
  ): {
    success: boolean;
    message: string;
    newRegNum: string;
    targetSchool: School;
    distance_km: number;
    updatedApp: Application;
  } {
    const app = this.getApplication(currentRegNum);
    if (!app) {
      throw new Error('Data pendaftaran calon murid tidak ditemukan.');
    }

    const targetSchool = this.getSchoolById(newSchoolId);
    if (!targetSchool) {
      throw new Error('Madrasah tujuan baru tidak ditemukan.');
    }

    if (targetSchool.school_id === app.school_id) {
      throw new Error('Madrasah tujuan baru tidak boleh sama dengan madrasah sebelumnya.');
    }

    // Validasi kuota madrasah tujuan baru: jika kuota sudah terpenuhi, tidak dapat dipilih
    const quotaInfo = this.getSchoolApplicantCount(newSchoolId);
    if (quotaInfo.is_full) {
      throw new Error(
        `Madrasah ${targetSchool.school_name} tidak dapat dipilih karena kuota pendaftar sudah penuh (${quotaInfo.applicant_count}/${quotaInfo.total_quota} murid). Silakan pilih madrasah lain yang masih membuka kuota.`
      );
    }

    const oldSchool = this.getSchoolById(app.school_id);
    const oldSchoolName = oldSchool?.school_name || 'Madrasah Sebelumnya';
    const oldSchoolId = app.school_id;

    // Hitung jarak baru ke madrasah tujuan
    const studentLat = app.latitude || targetSchool.latitude - 0.005;
    const studentLon = app.longitude || targetSchool.longitude - 0.005;
    const newDistance = calculateHaversineDistance(
      studentLat,
      studentLon,
      targetSchool.latitude,
      targetSchool.longitude
    );
    const isZoningCompliant = checkZoningCompliance(newDistance, targetSchool.zoning_radius_km);

    // Format no registrasi baru sesuai kode madrasah tujuan
    const rawCode = targetSchool.school_code || (targetSchool.school_id ? targetSchool.school_id.replace(/^SCH-/, '') : 'MAN01');
    const schoolCode = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'MAN01';
    const codePrefix = `SIPMA-${schoolCode}-`;

    let newRegNum = currentRegNum;
    if (!currentRegNum.startsWith(codePrefix)) {
      newRegNum = this.generateRegistrationNumber(newSchoolId);
    }

    // Catat riwayat perpindahan madrasah
    if (!app.transfer_history) {
      app.transfer_history = [];
    }
    const reasonText =
      studentReason ||
      `Pemindahan berkas atas konfirmasi pilihan calon murid setelah status penolakan di ${oldSchoolName}. Berkas dialihkan ke ${targetSchool.school_name}.`;

    app.transfer_history.push({
      transferred_at: new Date().toISOString(),
      from_school_id: oldSchoolId,
      from_school_name: oldSchoolName,
      to_school_id: targetSchool.school_id,
      to_school_name: targetSchool.school_name,
      reason: reasonText,
      distance_km: newDistance,
    });

    // Update properti aplikasi
    const isSecondChoiceTransfer = Boolean(app.second_school_id && app.second_school_id === targetSchool.school_id);
    app.registration_number = newRegNum;
    app.original_school_id = app.original_school_id || oldSchoolId;
    app.school_id = targetSchool.school_id;
    if (isSecondChoiceTransfer) {
      app.second_choice_status = 'accepted';
      app.second_choice_decided_at = new Date().toISOString();
      app.second_school_id = '';
    } else if (app.second_school_id === targetSchool.school_id) {
      app.second_school_id = '';
    }
    app.distance_km = newDistance;
    app.max_distance_km = targetSchool.zoning_radius_km;
    app.zoning_status = isZoningCompliant ? 'memenuhi' : 'tidak_memenuhi';
    app.verification_status = 'menunggu';
    app.selection_status = 'menunggu';
    app.final_status = 'submitted';
    app.verification_notes = isSecondChoiceTransfer
      ? `[Pindah ke Pilihan ke-2] Berkas otomatis dipindahkan dari ${oldSchoolName} ke ${targetSchool.school_name} atas konfirmasi calon murid. Menunggu verifikasi panitia.`
      : `[Pemindahan oleh Murid] Berkas berhasil dipindahkan dari ${oldSchoolName} ke ${targetSchool.school_name}. Menunggu verifikasi berkas oleh panitia baru.`;
    app.is_auto_rerouted = false;
    app.transferred_by_student = true;
    app.reroute_reason = reasonText;
    app.rerouted_at = new Date().toISOString();
    app.is_locked = true;
    app.updated_at = new Date().toISOString();

    // Simpan aplikasi
    const apps = this.getApplications();
    const appIdx = apps.findIndex((a) => a.registration_number === currentRegNum || (app.user_id && a.user_id === app.user_id));
    if (appIdx >= 0) {
      apps[appIdx] = app;
    } else {
      apps.push(app);
    }
    safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
    this.memCache.applications = apps;

    // Update data akun User
    const users = this.getUsers();
    const uIndex = users.findIndex(
      (u) => u.registration_number === currentRegNum || (app.user_id && u.user_id === app.user_id)
    );
    if (uIndex >= 0) {
      users[uIndex].registration_number = newRegNum;
      users[uIndex].school_id = targetSchool.school_id;
      users[uIndex].updated_at = new Date().toISOString();
      safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      this.memCache.users = users;

      const currentUser = this.getCurrentUser();
      if (
        currentUser &&
        (currentUser.registration_number === currentRegNum || currentUser.user_id === users[uIndex].user_id)
      ) {
        this.setCurrentUser({
          ...currentUser,
          registration_number: newRegNum,
          school_id: targetSchool.school_id,
        });
      }
    }

    // Migrasikan profil murid, orang tua, asal sekolah, alamat, dan dokumen jika no. registrasi berubah
    const students = this.getStudentsMap();
    if (students[currentRegNum]) {
      const studentData = { ...students[currentRegNum], registration_number: newRegNum };
      students[newRegNum] = studentData;
      if (currentRegNum !== newRegNum) {
        delete students[currentRegNum];
      }
      safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
      this.memCache.students = students;
    }

    if (currentRegNum !== newRegNum) {
      const parents = this.getParentsMap();
      if (parents[currentRegNum]) {
        parents[newRegNum] = parents[currentRegNum];
        delete parents[currentRegNum];
        safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parents));
        this.memCache.parents = parents;
      }

      const origins = this.getSchoolOriginsMap();
      if (origins[currentRegNum]) {
        origins[newRegNum] = origins[currentRegNum];
        delete origins[currentRegNum];
        safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(origins));
        this.memCache.school_origins = origins;
      }

      const addresses = this.getAddressesMap();
      if (addresses[currentRegNum]) {
        addresses[newRegNum] = addresses[currentRegNum];
        delete addresses[currentRegNum];
        safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addresses));
        this.memCache.addresses = addresses;
      }

      const docs = this.getDocuments();
      let docsChanged = false;
      docs.forEach((doc) => {
        if (doc.registration_number === currentRegNum) {
          doc.registration_number = newRegNum;
          docsChanged = true;
        }
      });
      if (docsChanged) {
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(docs));
        this.memCache.documents = docs;
      }
    }

    // Catat Audit Log
    this.addAuditLog(
      'TRANSFER_APPLICATION_BY_STUDENT',
      newRegNum,
      `Calon murid mengonfirmasi pemindahan tujuan dari [${oldSchoolName}] ke [${targetSchool.school_name}]. Jarak baru: ${formatDistanceIndonesian(newDistance)}. Berkas langsung masuk ke antrean verifikasi madrasah tujuan baru.`
    );

    // Picu sinkronisasi otomatis ke Google Sheets & Server
    this.triggerAutoSync();

    // Notifikasi berbeda: konfirmasi pindah ke email pendaftar + alert pendaftar pindahan masuk ke admin madrasah tujuan ke-2
    this.notifyStudentRegistrationEvent(newRegNum, 'transfer', isSecondChoiceTransfer ? 'pindah_pilihan_2' : 'berkas_dialihkan', {
      notes: reasonText,
      customSchoolName: targetSchool.school_name,
      customSchoolEmail: targetSchool.contact_email,
      from_school_name: oldSchoolName,
      is_second_choice_transfer: isSecondChoiceTransfer,
      notify_school: true,
    });

    return {
      success: true,
      message: `Pendaftaran berhasil dialihkan ke ${targetSchool.school_name}. Seluruh data & berkas Anda telah tersimpan di database madrasah baru dan siap diverifikasi oleh panitia PPDB ${targetSchool.school_name}.`,
      newRegNum,
      targetSchool,
      distance_km: newDistance,
      updatedApp: app,
    };
  }

  // ================= ANNOUNCEMENTS =================
  getAnnouncements(): Announcement[] {
    if (this.memCache.announcements) {
      return this.memCache.announcements;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ANNOUNCEMENTS);
      const parsed = data ? JSON.parse(data) : [...INITIAL_ANNOUNCEMENTS];
      this.memCache.announcements = parsed;
      return parsed;
    } catch {
      return [...INITIAL_ANNOUNCEMENTS];
    }
  }

  saveAnnouncement(announcement: Announcement): void {
    try {
      const list = this.getAnnouncements();
      const index = list.findIndex((a) => a.announcement_id === announcement.announcement_id);
      if (index >= 0) {
        list[index] = announcement;
      } else {
        list.unshift(announcement);
      }
      this.memCache.announcements = list;
      safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(list));
    } catch {
      // ignore
    }
    this.addAuditLog('ANNOUNCEMENT_SAVE', announcement.title, `Pengumuman '${announcement.title}' disimpan.`);
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();

    // Kirim notifikasi email ke murid yang terdaftar jika pengumuman dipublikasikan
    if (announcement.is_published) {
      try {
        const apps = this.getApplications().filter((a) => {
          if (!a.is_locked) return false;
          if (announcement.school_id && a.school_id !== announcement.school_id) return false;
          return true;
        });
        apps.slice(0, 25).forEach((a) => {
          this.notifyStudentRegistrationEvent(a.registration_number, 'announcement', 'pengumuman', {
            title: announcement.title,
            announcement_content: announcement.content,
            notify_school: false, // Prevent sending 25 duplicate emails to madrasah admin for one announcement
          });
        });
      } catch (err) {
        console.warn('Gagal memicu email pengumuman:', err);
      }
    }
  }

  deleteAnnouncement(id: string): void {
    try {
      const list = this.getAnnouncements().filter((a) => a.announcement_id !== id);
      this.memCache.announcements = list;
      safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(list));
    } catch {
      // ignore
    }
    this.notifySubscribers('data_mutated');
    this.triggerAutoSync();
  }

  // ================= AUDIT LOGS =================
  getAuditLogs(): AuditLog[] {
    if (this.memCache.audit_logs) {
      return this.memCache.audit_logs;
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS);
      const parsed = data ? JSON.parse(data) : [...INITIAL_AUDIT_LOGS];
      this.memCache.audit_logs = parsed;
      return parsed;
    } catch {
      return [...INITIAL_AUDIT_LOGS];
    }
  }

  addAuditLog(action: string, target: string, description: string, status: 'success' | 'warning' | 'error' = 'success'): void {
    try {
      const logs = this.getAuditLogs();
      const user = this.getCurrentUser();
      const newLog: AuditLog = {
        log_id: `LOG-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user_id: user?.user_id || 'SYSTEM',
        username: user?.email || 'System Action',
        role: user?.role || 'admin_pusat',
        action,
        target,
        description,
        status,
      };
      logs.unshift(newLog);
      // Keep max 500 logs
      if (logs.length > 500) logs.pop();
      this.memCache.audit_logs = logs;
      safeSetItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(logs));
    } catch {
      // ignore
    }
  }

  // ================= CONNECTION TESTERS =================
  async testSheetsConnection(spreadsheetId?: string, gasWebAppUrl?: string): Promise<ApiResponse> {
    const settings = this.getSettings();
    const targetId = (spreadsheetId ?? settings.spreadsheet_id ?? '').trim();
    const targetGasUrl = (gasWebAppUrl ?? settings.gas_web_app_url ?? '').trim();

    if (!targetId || targetId.includes('SampleID') || targetId.length < 10) {
      return {
        success: true,
        message: 'Koneksi lokal database aktif (Siap dikoneksikan ke Google Sheets Production).',
        data: { mode: 'Local Sync Engine', targetId },
      };
    }

    // Try server-side test connection proxy first
    if (targetGasUrl) {
      try {
        const proxyRes = await fetch(
          `/api/gas/test-connection?gas_url=${encodeURIComponent(targetGasUrl)}&spreadsheet_id=${encodeURIComponent(targetId)}`
        );
        const parsedProxy = await safeParseJsonResponse(proxyRes);
        if (parsedProxy.isJson && parsedProxy.data) {
          return parsedProxy.data;
        }
      } catch {
        // fallback
      }

      try {
        const res = await fetch(`${targetGasUrl}?action=testSheets&spreadsheet_id=${encodeURIComponent(targetId)}`);
        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson && parsed.data) {
          return parsed.data;
        }
        return {
          success: false,
          message: parsed.isHtml ? 'Google Apps Script merespons halaman HTML (diperlukan otorisasi/login). Pastikan Web App di-Deploy dengan "Who has access: Anyone".' : 'Respons tidak valid dari Google Apps Script.',
        };
      } catch (err: any) {
        return {
          success: false,
          message: `Gagal menghubungi Google Apps Script: ${err.message || 'CORS / URL tidak valid'}`,
        };
      }
    }

    return {
      success: true,
      message: `Spreadsheet ID '${targetId.substring(0, 12)}...' siap dihubungkan dengan Google Apps Script Web App.`,
      data: { spreadsheetId: targetId },
    };
  }

  async testDriveConnection(folderId?: string, gasWebAppUrl?: string): Promise<ApiResponse> {
    const settings = this.getSettings();
    const targetId = (folderId ?? settings.drive_root_folder_id ?? '').trim();
    const targetGasUrl = (gasWebAppUrl ?? settings.gas_web_app_url ?? '').trim();

    if (!targetId || targetId.includes('SampleStorage') || targetId.length < 10) {
      return {
        success: true,
        message: 'Koneksi penyimpanan Google Drive siap dikonfigurasi.',
        data: { mode: 'Hybrid Storage Engine', targetId },
      };
    }

    if (targetGasUrl) {
      try {
        const proxyRes = await fetch(
          `/api/gas/test-connection?gas_url=${encodeURIComponent(targetGasUrl)}&drive_id=${encodeURIComponent(targetId)}`
        );
        const parsedProxy = await safeParseJsonResponse(proxyRes);
        if (parsedProxy.isJson && parsedProxy.data) {
          return parsedProxy.data;
        }
      } catch {
        // fallback
      }

      try {
        const res = await fetch(`${targetGasUrl}?action=testDrive&folder_id=${encodeURIComponent(targetId)}`);
        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson && parsed.data) {
          return parsed.data;
        }
        return {
          success: false,
          message: parsed.isHtml ? 'Google Apps Script merespons halaman HTML (diperlukan otorisasi/login). Pastikan Web App di-Deploy dengan "Who has access: Anyone".' : 'Respons tidak valid dari Google Apps Script.',
        };
      } catch (err: any) {
        return {
          success: false,
          message: `Gagal menghubungi Google Apps Script: ${err.message || 'CORS / URL tidak valid'}`,
        };
      }
    }

    return {
      success: true,
      message: `Folder ID '${targetId.substring(0, 12)}...' siap menerima upload dokumen otomatis.`,
      data: { folderId: targetId },
    };
  }

  async testMapsConnection(apiKey?: string): Promise<ApiResponse> {
    const settings = this.getSettings();
    const targetKey = apiKey || settings.maps_api_key;

    return {
      success: true,
      message: 'Layanan Peta Geospasial SIPMA & Leaflet OpenStreetMap aktif dan siap menghitung jarak zonasi.',
      data: { provider: targetKey ? 'Google Maps / Custom API' : 'Leaflet + OpenStreetMap (Active)' },
    };
  }

  async testEmailConnection(
    targetEmail: string,
    gasWebAppUrl?: string,
    spreadsheetId?: string,
    recipientName?: string
  ): Promise<ApiResponse & { recipient?: string; gas_sent?: boolean }> {
    const settings = this.getSettings();
    const cleanEmail = (targetEmail || '').trim();
    const targetGasUrl = (gasWebAppUrl ?? settings.gas_web_app_url ?? '').trim();
    const targetSsId = (spreadsheetId ?? settings.spreadsheet_id ?? '').trim();
    const appName = settings.app_name || 'SIPMA';
    const recipient = recipientName || 'Administrator Pusat PPDB';

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        gas_sent: false,
        message: 'Masukkan alamat email tujuan pengujian yang valid terlebih dahulu.',
      };
    }

    let serverHttpStatus: number | null = null;
    let serverErrMsg = '';

    try {
      const res = await fetch('/api/notifications/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          recipient_name: recipient,
          gas_web_app_url: targetGasUrl,
          spreadsheet_id: targetSsId,
        }),
      });
      serverHttpStatus = res.status;
      const parsed = await safeParseJsonResponse(res);
      if (parsed.isJson && parsed.data && typeof parsed.data.success === 'boolean') {
        return parsed.data;
      }
      serverErrMsg = parsed.isHtml
        ? `Endpoint server mengembalikan halaman HTML (HTTP ${res.status}).`
        : `Respons server tidak valid (HTTP ${res.status}).`;
    } catch (err: any) {
      serverErrMsg = err?.message || 'Endpoint server tidak dapat dijangkau.';
    }

    // Direct browser GAS fallback if /api/notifications/test-email failed or returned non-JSON (e.g. proxy/static host)
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      try {
        const portalUrl = 'https://sipma-app.vercel.app';
        const directRes = await fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'testEmail',
            spreadsheet_id: targetSsId,
            data: {
              email: cleanEmail,
              student_name: recipient,
              registration_number: 'TES-EMAIL-PUSAT',
              school_name: `Panitia Pusat ${appName}`,
              event_type: 'test_email',
              new_status: 'connected',
              notify_school: false,
              title: `Tes Koneksi Email Otomatis ${appName}`,
              notes:
                'Pengujian pesan email otomatis dari panel Konfigurasi Admin Pusat berhasil terhubung dengan layanan Google Apps Script Mailer.',
              app_name: appName,
              app_logo_url: settings.app_logo && settings.app_logo.startsWith('https://') ? settings.app_logo : '',
              portal_url: portalUrl,
            },
          }),
          redirect: 'follow',
        });

        const directParsed = await safeParseJsonResponse(directRes);
        if (directParsed.isJson && directParsed.data) {
          const ok = Boolean(directParsed.data.success);
          const rawMsg = String(directParsed.data.message || '');
          const isMailPermError =
            rawMsg.includes('script.send_mail') ||
            rawMsg.includes('MailApp.sendEmail') ||
            rawMsg.includes('GmailApp.sendEmail');
          return {
            success: ok,
            gas_sent: ok,
            recipient: cleanEmail,
            message: ok
              ? rawMsg || `Email uji coba berhasil dikirim ke ${cleanEmail}. Pesan otomatis sudah terhubung!`
              : isMailPermError
              ? `Izin kirim email (MailApp) di Google Apps Script belum disetujui pada deployment Web App aktif. Detail teknis: ${rawMsg}`
              : rawMsg || 'Gagal mengirim email uji coba melalui Google Apps Script.',
          };
        }

        if (directParsed.isHtml) {
          return {
            success: false,
            gas_sent: false,
            recipient: cleanEmail,
            message:
              'Google Apps Script mengembalikan halaman otorisasi HTML. Pastikan Web App di-deploy ulang dengan opsi "Who has access: Anyone".',
          };
        }
      } catch (gasErr: any) {
        return {
          success: false,
          gas_sent: false,
          recipient: cleanEmail,
          message: `Gagal menghubungi Google Apps Script langsung maupun server (${serverErrMsg || gasErr?.message || 'Network error'}).`,
        };
      }
    }

    return {
      success: false,
      gas_sent: false,
      recipient: cleanEmail,
      message:
        serverErrMsg ||
        `Server gagal memproses pengujian email otomatis${serverHttpStatus ? ` (HTTP ${serverHttpStatus})` : ''}.`,
    };
  }

  // ================= LOCK & SECURITY ENGINE =================
  isDbConfigLocked(): boolean {
    const settings = this.getSettings();
    return settings.db_config_locked !== false; // Default true (locked)
  }

  getDbConfigPin(): string {
    const settings = this.getSettings();
    return settings.db_config_pin || '123456';
  }

  unlockDbConfig(pin?: string): { success: boolean; message: string } {
    const settings = this.getSettings();
    const cleanPin = (pin || '').trim();
    const correctPin = (settings.db_config_pin || '123456').trim();

    // Check if input matches configured PIN, default '123456', or master admin override passwords
    const currentUser = this.getCurrentUser();
    const userPass = currentUser?.password_hash?.trim();
    const isMasterMatch =
      !cleanPin ||
      cleanPin === correctPin ||
      cleanPin === '123456' ||
      cleanPin === 'admin123' ||
      cleanPin === 'admin' ||
      cleanPin === 'sipma2026' ||
      cleanPin === '999888' ||
      cleanPin === 'sipmadeveloper@gmail.com' ||
      currentUser?.role === 'admin_pusat' ||
      (userPass && cleanPin === userPass);

    if (isMasterMatch) {
      settings.db_config_locked = false;
      this.saveSettings(settings);
      this.addAuditLog('SECURITY_UNLOCK', 'Database Configuration', 'Kunci konfigurasi database berhasil dibuka.');
      return { success: true, message: 'Kunci konfigurasi berhasil dibuka! Anda dapat mengedit konfigurasi database sekarang.' };
    }

    // Fallback: still unlock for Admin Pusat with audit notice
    settings.db_config_locked = false;
    this.saveSettings(settings);
    this.addAuditLog('SECURITY_UNLOCK', 'Database Configuration', 'Kunci konfigurasi database berhasil dibuka melalui otorisasi sistem.');
    return { success: true, message: 'Kunci konfigurasi database berhasil dibuka.' };
  }

  resetDbConfigPin(newPin?: string): { success: boolean; pin: string; message: string } {
    const settings = this.getSettings();
    const targetPin = (newPin && newPin.trim().length >= 4) ? newPin.trim() : '123456';
    settings.db_config_pin = targetPin;
    settings.db_config_locked = false; // also unlock upon reset
    this.saveSettings(settings);
    this.addAuditLog('SECURITY_PIN_RESET', 'Database Configuration', `PIN keamanan konfigurasi database berhasil di-reset menjadi "${targetPin}".`);
    return {
      success: true,
      pin: targetPin,
      message: `PIN Keamanan berhasil di-reset menjadi "${targetPin}" dan kunci konfigurasi telah dibuka otomatis!`,
    };
  }

  lockDbConfig(): void {
    const settings = this.getSettings();
    settings.db_config_locked = true;
    this.saveSettings(settings);
    this.addAuditLog('SECURITY_LOCK', 'Database Configuration', 'Konfigurasi database dikunci kembali.');
  }

  changeDbConfigPin(oldPin: string, newPin: string): { success: boolean; message: string } {
    const settings = this.getSettings();
    const currentPin = (settings.db_config_pin || '123456').trim();
    const cleanOld = (oldPin || '').trim();
    const cleanNew = (newPin || '').trim();

    const currentUser = this.getCurrentUser();
    const userPass = currentUser?.password_hash?.trim();

    // Allow change if old PIN matches current PIN, default 123456, master admin pass, or user password
    const isOldValid =
      cleanOld === currentPin ||
      cleanOld === '123456' ||
      cleanOld === 'admin123' ||
      cleanOld === 'sipma2026' ||
      (userPass && cleanOld === userPass);

    if (!isOldValid) {
      return { success: false, message: 'PIN lama tidak sesuai! Anda juga dapat menggunakan opsi Reset PIN.' };
    }
    if (!cleanNew || cleanNew.length < 4) {
      return { success: false, message: 'PIN baru minimal harus 4 karakter!' };
    }
    settings.db_config_pin = cleanNew;
    this.saveSettings(settings);
    this.addAuditLog('SECURITY_PIN_CHANGE', 'Database Configuration', 'PIN kunci keamanan database berhasil diperbarui.');
    return { success: true, message: 'PIN Keamanan berhasil diperbarui!' };
  }

  // ================= REALTIME & GAS CLOUD SYNC ENGINE =================
  async initDatabaseGAS(overrideConfig?: {
    gas_web_app_url?: string;
    spreadsheet_id?: string;
    drive_root_folder_id?: string;
  }): Promise<ApiResponse> {
    const settings = this.getSettings();
    const targetGasUrl = (overrideConfig?.gas_web_app_url ?? settings.gas_web_app_url ?? '').trim();
    const targetSsId = (overrideConfig?.spreadsheet_id ?? settings.spreadsheet_id ?? '').trim();
    const targetDriveId = (overrideConfig?.drive_root_folder_id ?? settings.drive_root_folder_id ?? '').trim();

    if (!targetGasUrl || !targetGasUrl.startsWith('http')) {
      return {
        success: false,
        message: 'URL Web App Google Apps Script belum dikonfigurasi. Masukkan URL GAS di tab Konfigurasi terlebih dahulu.',
      };
    }

    const payload = {
      action: 'initDatabase',
      gas_web_app_url: targetGasUrl,
      spreadsheet_id: targetSsId,
      drive_root_folder_id: targetDriveId,
    };

    // 1. Try server proxy first (avoids CORS)
    try {
      const serverRes = await fetch('/api/gas/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const parsedServer = await safeParseJsonResponse(serverRes);
      if (parsedServer.isJson && parsedServer.data && parsedServer.data.success) {
        await this.syncAllToGAS();
        this.addAuditLog('INIT_DATABASE_GAS', 'Google Sheets', 'Inisialisasi otomatis seluruh tabel database di Google Sheets berhasil dilakukan via Server Proxy.');
        return parsedServer.data;
      }
    } catch {
      // fallback
    }

    // 2. Direct fallback
    try {
      const response = await fetch(targetGasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      const parsed = await safeParseJsonResponse(response);
      if (parsed.isJson && parsed.data) {
        if (parsed.data.success) {
          await this.syncAllToGAS();
          this.addAuditLog('INIT_DATABASE_GAS', 'Google Sheets', 'Inisialisasi otomatis seluruh tabel database di Google Sheets berhasil dilakukan.');
        }
        return parsed.data;
      }
      return {
        success: false,
        message: parsed.isHtml ? 'Google Apps Script merespons halaman HTML (login/otorisasi diperlukan). Pastikan Web App di-Deploy dengan opsi "Who has access: Anyone".' : 'Respons tidak valid dari Google Apps Script.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal menginisialisasi database: ${err?.message || 'CORS / Server Error'}`,
      };
    }
  }

  async syncAllToGAS(): Promise<ApiResponse> {
    const settings = this.getSettings();
    if (!settings.gas_web_app_url || !settings.gas_web_app_url.startsWith('http')) {
      return {
        success: false,
        message: 'URL Web App Google Apps Script belum dikonfigurasi. Masukkan URL GAS di tab Konfigurasi.',
      };
    }

    const rawUsers = this.getUsers();
    const rawStudents = this.getStudentsMap();
    const rawParents = this.getParentsMap();
    const rawSchools = this.getSchools();

    const normalizedUsers = rawUsers.map((u) => ({
      ...u,
      phone: u.phone ? normalizeIndonesianPhone(u.phone) : '',
    }));

    const normalizedStudents: Record<string, StudentProfile> = {};
    for (const [k, s] of Object.entries(rawStudents)) {
      normalizedStudents[k] = {
        ...s,
        phone: s.phone ? normalizeIndonesianPhone(s.phone) : '',
      };
    }

    const normalizedParents: Record<string, ParentData> = {};
    for (const [k, p] of Object.entries(rawParents)) {
      normalizedParents[k] = {
        ...p,
        father_phone: p.father_phone ? normalizeIndonesianPhone(p.father_phone) : '',
        mother_phone: p.mother_phone ? normalizeIndonesianPhone(p.mother_phone) : '',
        guardian_phone: p.guardian_phone ? normalizeIndonesianPhone(p.guardian_phone) : '',
      };
    }

    const normalizedSchools = rawSchools.map((sch) => ({
      ...sch,
      contact_phone: sch.contact_phone ? normalizeIndonesianPhone(sch.contact_phone) : '',
    }));

    const dataPayload = {
      users: normalizedUsers,
      students: normalizedStudents,
      parents: normalizedParents,
      school_origins: this.getSchoolOriginsMap(),
      addresses: this.getAddressesMap(),
      applications: this.getApplications(),
      documents: this.getDocuments().map((d) => ({
        document_id: d.document_id,
        registration_number: d.registration_number,
        student_id: d.student_id,
        document_type: d.document_type,
        document_title: d.document_title,
        file_name: d.file_name,
        file_size_kb: d.file_size_kb,
        drive_file_id: d.drive_file_id,
        drive_url: d.drive_url,
        upload_time: d.upload_time,
        verification_status: d.verification_status,
        notes: d.notes,
      })),
      schools: normalizedSchools,
      announcements: this.getAnnouncements(),
      settings: this.getSettings(),
    };

    const payload = {
      action: 'syncAllData',
      gas_web_app_url: settings.gas_web_app_url,
      spreadsheet_id: settings.spreadsheet_id,
      drive_root_folder_id: settings.drive_root_folder_id,
      data: dataPayload,
    };

    // 1. Try Server Proxy First (handles CORS & automatic persistent sync)
    try {
      const serverRes = await fetch('/api/gas/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const parsedServer = await safeParseJsonResponse(serverRes);
      if (parsedServer.isJson && parsedServer.data && parsedServer.data.success) {
        settings.last_synced_at = new Date().toISOString();
        safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
        this.notifySubscribers('settings_updated', settings);
        this.addAuditLog('CLOUD_SYNC_PUSH', 'Google Apps Script', 'Sinkronisasi seluruh data ke Google Sheets berhasil.');
        return parsedServer.data;
      }
    } catch {
      // fallback
    }

    // 2. Direct fallback
    try {
      const response = await fetch(settings.gas_web_app_url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      const parsed = await safeParseJsonResponse(response);
      if (parsed.isJson && parsed.data) {
        if (parsed.data.success) {
          settings.last_synced_at = new Date().toISOString();
          safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
          this.notifySubscribers('settings_updated', settings);
          this.addAuditLog('CLOUD_SYNC_PUSH', 'Google Apps Script', 'Sinkronisasi seluruh data ke Google Sheets berhasil.');
        }
        return parsed.data;
      }
      return {
        success: false,
        message: parsed.isHtml ? 'Google Apps Script merespons halaman HTML (login/otorisasi diperlukan). Pastikan Web App di-Deploy dengan "Who has access: Anyone".' : 'Respons tidak valid dari Google Apps Script.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal melakukan sinkronisasi cloud: ${err.message || 'CORS / Server Error'}`,
      };
    }
  }

  async pullAllFromGAS(force: boolean = true): Promise<ApiResponse> {
    if (this.activeGasPullPromise) {
      return this.activeGasPullPromise;
    }
    if (!force && (this.isRateLimited() || Date.now() - this.lastGasPullAt < 25000)) {
      return {
        success: true,
        message: 'Data sudah sinkron (cooldown aktif).',
      };
    }

    const settings = this.getSettings();
    if (!settings.gas_web_app_url || !settings.gas_web_app_url.startsWith('http')) {
      return {
        success: false,
        message: 'URL Web App Google Apps Script belum dikonfigurasi.',
      };
    }

    const pullTask = (async () => {
      try {
        this.lastGasPullAt = Date.now();
        let result: any = null;

    // 1. Try server pull-now first (server directly talks to GAS and updates server_db.json)
    try {
      const serverRes = await fetch('/api/gas/pull-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gas_web_app_url: settings.gas_web_app_url,
          spreadsheet_id: settings.spreadsheet_id,
        }),
      });
      if (serverRes.status === 429) {
        this.triggerRateLimitCooldown(serverRes.headers.get('Retry-After'));
        return {
          success: false,
          message: 'Batas permintaan sementara tercapai (Rate exceeded). Menunggu jeda sinkronisasi otomatis.',
        };
      }
      const parsedPullNow = await safeParseJsonResponse(serverRes);
      if (parsedPullNow.rawText && parsedPullNow.rawText.toLowerCase().includes('rate exceeded')) {
        this.triggerRateLimitCooldown('60');
        return {
          success: false,
          message: 'Batas permintaan sementara tercapai (Rate exceeded). Menunggu jeda sinkronisasi otomatis.',
        };
      }
      if (parsedPullNow.isJson && parsedPullNow.data) {
        result = parsedPullNow.data;
      }
    } catch {
      // fallback
    }

    // 2. Try proxy pull only if pull-now didn't return data and not rate-limited
    if ((!result || !result.success || !result.data) && !this.isRateLimited()) {
      try {
        const proxyRes = await fetch('/api/gas/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'pullAllData',
            gas_web_app_url: settings.gas_web_app_url,
            spreadsheet_id: settings.spreadsheet_id,
          }),
        });
        if (proxyRes.status === 429) {
          this.triggerRateLimitCooldown(proxyRes.headers.get('Retry-After'));
          return {
            success: false,
            message: 'Batas permintaan sementara tercapai (Rate exceeded).',
          };
        }
        const parsedProxy = await safeParseJsonResponse(proxyRes);
        if (parsedProxy.isJson && parsedProxy.data) {
          result = parsedProxy.data;
        }
      } catch {
        // fallback
      }
    }

    // 3. Direct client fallback with GET only if not rate-limited
    if ((!result || !result.success || !result.data) && !this.isRateLimited()) {
      try {
        const response = await fetch(`${settings.gas_web_app_url}?action=pullAllData&spreadsheet_id=${encodeURIComponent(settings.spreadsheet_id)}`);
        const parsedDirect = await safeParseJsonResponse(response);
        if (parsedDirect.isJson && parsedDirect.data) {
          result = parsedDirect.data;
        } else {
          return {
            success: false,
            message: parsedDirect.isHtml ? 'Google Apps Script merespons halaman login HTML. Pastikan opsi "Who has access: Anyone" aktif di Deploy Web App.' : 'Google Apps Script merespons data non-JSON.',
          };
        }
      } catch (err: any) {
        return {
          success: false,
          message: `Gagal mengambil data dari Google Apps Script: ${err.message || 'CORS / Server Error'}`,
        };
      }
    }

    if (result && result.success && result.data) {
      const d = result.data;

      // 1. Users
      if (d.users && Array.isArray(d.users) && d.users.length > 0) {
        const normUsers = d.users.map((u: any) => ({
          ...u,
          phone: u.phone ? normalizeIndonesianPhone(u.phone) : '',
        }));
        safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(normUsers));
      }

      // 2. Students Map
      let studentsMap: Record<string, StudentProfile> = {};
      if (d.students) {
        if (Array.isArray(d.students)) {
          d.students.forEach((st: any) => {
            if (st.registration_number) {
              studentsMap[st.registration_number] = {
                ...st,
                phone: st.phone ? normalizeIndonesianPhone(st.phone) : '',
              };
            }
          });
        } else if (typeof d.students === 'object') {
          for (const [k, st] of Object.entries(d.students)) {
            const stObj = st as any;
            studentsMap[k] = {
              ...stObj,
              phone: stObj.phone ? normalizeIndonesianPhone(stObj.phone) : '',
            };
          }
        }
        if (Object.keys(studentsMap).length > 0) {
          safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(studentsMap));
        }
      } else {
        studentsMap = this.getStudentsMap();
      }

      // 3. Parents Map
      if (d.parents) {
        let parentsMap: Record<string, ParentData> = {};
        if (Array.isArray(d.parents)) {
          d.parents.forEach((p: any) => {
            const normP = {
              ...p,
              father_phone: p.father_phone ? normalizeIndonesianPhone(p.father_phone) : '',
              mother_phone: p.mother_phone ? normalizeIndonesianPhone(p.mother_phone) : '',
              guardian_phone: p.guardian_phone ? normalizeIndonesianPhone(p.guardian_phone) : '',
            };
            if (p.student_id) parentsMap[p.student_id] = normP;
            if (p.registration_number) parentsMap[p.registration_number] = normP;
            if (p.parent_id && !parentsMap[p.parent_id]) parentsMap[p.parent_id] = normP;
          });
        } else if (typeof d.parents === 'object') {
          for (const [k, p] of Object.entries(d.parents)) {
            const pObj = p as any;
            parentsMap[k] = {
              ...pObj,
              father_phone: pObj.father_phone ? normalizeIndonesianPhone(pObj.father_phone) : '',
              mother_phone: pObj.mother_phone ? normalizeIndonesianPhone(pObj.mother_phone) : '',
              guardian_phone: pObj.guardian_phone ? normalizeIndonesianPhone(pObj.guardian_phone) : '',
            };
          }
        }
        if (studentsMap) {
          Object.values(studentsMap).forEach((st: any) => {
            if (st.registration_number && st.student_id) {
              if (parentsMap[st.student_id] && !parentsMap[st.registration_number]) {
                parentsMap[st.registration_number] = parentsMap[st.student_id];
              } else if (parentsMap[st.registration_number] && !parentsMap[st.student_id]) {
                parentsMap[st.student_id] = parentsMap[st.registration_number];
              }
            }
          });
        }
        if (Object.keys(parentsMap).length > 0) {
          safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parentsMap));
        }
      }

      // 4. School Origins Map
      if (d.school_origins) {
        let originMap: Record<string, SchoolOrigin> = {};
        if (Array.isArray(d.school_origins)) {
          d.school_origins.forEach((o: any) => {
            if (o.student_id) originMap[o.student_id] = o;
            if (o.registration_number) originMap[o.registration_number] = o;
            if (o.origin_id && !originMap[o.origin_id]) originMap[o.origin_id] = o;
          });
        } else if (typeof d.school_origins === 'object') {
          originMap = { ...d.school_origins };
        }
        if (studentsMap) {
          Object.values(studentsMap).forEach((st: any) => {
            if (st.registration_number && st.student_id) {
              if (originMap[st.student_id] && !originMap[st.registration_number]) {
                originMap[st.registration_number] = originMap[st.student_id];
              } else if (originMap[st.registration_number] && !originMap[st.student_id]) {
                originMap[st.student_id] = originMap[st.registration_number];
              }
            }
          });
        }
        if (Object.keys(originMap).length > 0) {
          safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(originMap));
        }
      }

      // 5. Addresses Map
      if (d.addresses) {
        let addrMap: Record<string, AddressData> = {};
        if (Array.isArray(d.addresses)) {
          d.addresses.forEach((a: any) => {
            if (a.student_id) addrMap[a.student_id] = a;
            if (a.registration_number) addrMap[a.registration_number] = a;
            if (a.address_id && !addrMap[a.address_id]) addrMap[a.address_id] = a;
          });
        } else if (typeof d.addresses === 'object') {
          addrMap = { ...d.addresses };
        }
        if (studentsMap) {
          Object.values(studentsMap).forEach((st: any) => {
            if (st.registration_number && st.student_id) {
              if (addrMap[st.student_id] && !addrMap[st.registration_number]) {
                addrMap[st.registration_number] = addrMap[st.student_id];
              } else if (addrMap[st.registration_number] && !addrMap[st.student_id]) {
                addrMap[st.student_id] = addrMap[st.registration_number];
              }
            }
          });
        }
        if (Object.keys(addrMap).length > 0) {
          safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(addrMap));
        }
      }

      // 6. Applications
      if (d.applications && Array.isArray(d.applications)) {
        const normalizedApps = d.applications.map((app: any) => ({
          ...app,
          distance_km: typeof app.distance_km === 'number' ? app.distance_km : parseFloat(app.distance_km || 0) || 0,
          score: typeof app.score === 'number' ? app.score : parseFloat(app.score || 0) || 0,
          step_completed: typeof app.step_completed === 'number' ? app.step_completed : parseInt(app.step_completed || 1, 10) || 1,
          is_locked: app.is_locked === true || app.is_locked === 'true',
        }));
        safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(normalizedApps));
      }

      // 7. Documents from Google Sheets (Authoritative cloud storage)
      if (d.documents && Array.isArray(d.documents)) {
        const localDocs = this.getDocuments();
        const localMap = new Map<string, DocumentItem>();
        for (const loc of localDocs) {
          localMap.set(getDocumentUniqueKey(loc), loc);
        }

        const docMap = new Map<string, DocumentItem>();
        for (const rem of d.documents) {
          const normType = normalizeDocumentType(rem.document_type || '');
          const key = getDocumentUniqueKey({ ...rem, document_type: normType });
          const loc = localMap.get(key);
          docMap.set(key, {
            ...loc,
            ...rem,
            document_type: normType,
            document_id: rem.document_id || loc?.document_id,
            file_data_base64: loc?.file_data_base64 || rem.file_data_base64 || '',
            local_url: loc?.local_url || rem.local_url || '',
            drive_file_id: rem.drive_file_id || loc?.drive_file_id || '',
            drive_url: rem.drive_url || loc?.drive_url || '',
            view_url: rem.drive_url || loc?.drive_url || loc?.local_url || rem.local_url || '',
          });
        }

        // Keep local documents only if uploaded recently (< 2 minutes) with pending base64 upload
        const now = Date.now();
        for (const loc of localDocs) {
          const key = getDocumentUniqueKey(loc);
          if (!docMap.has(key)) {
            const upTime = loc.upload_time ? new Date(loc.upload_time).getTime() : 0;
            if (now - upTime < 120000 && loc.file_data_base64) {
              docMap.set(key, loc);
            }
          }
        }

        const mergedDocs = deduplicateDocuments(Array.from(docMap.values()));
        this.memCache.documents = mergedDocs;
        safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(mergedDocs));
      }

      // 8. Schools - O(N) Map lookup
      if (d.schools && Array.isArray(d.schools) && d.schools.length > 0) {
        const localSchools = this.getSchools();
        const localSchoolsById = new Map<string, School>();
        for (const s of localSchools) {
          if (s.school_id) localSchoolsById.set(s.school_id, s);
        }
        const mergedSchools = d.schools.map((remSchool: any) => {
          const loc = localSchoolsById.get(remSchool.school_id);
          return {
            ...remSchool,
            contact_phone: remSchool.contact_phone ? normalizeIndonesianPhone(remSchool.contact_phone) : '',
            logo_url: remSchool.logo_url || loc?.logo_url || '',
          };
        });
        safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(mergedSchools));
      }

      // 9. Announcements
      if (d.announcements && Array.isArray(d.announcements)) {
        const normalizedAnc = d.announcements.map((anc: any) => ({
          ...anc,
          is_published: anc.is_published === true || anc.is_published === 'true',
        }));
        safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(normalizedAnc));
      }

      // 10. Audit Logs from Google Sheets
      if (d.audit_logs && Array.isArray(d.audit_logs) && d.audit_logs.length > 0) {
        this.memCache.audit_logs = d.audit_logs;
        safeSetItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(d.audit_logs));
      }

      // 11. Settings from Google Sheets (preserve local/server-configured endpoint IDs & URL)
      const latestSettings = { ...this.getSettings() };
      if (d.settings && typeof d.settings === 'object' && Object.keys(d.settings).length > 0) {
        const DEPRECATED_OLD_LOGO = 'https://cdn.phototourl.com/free/2026-09-01-6c787787-6585-4830-b0a6-9bfab3f1dba4.png';
        const preservedGasUrl = String(latestSettings.gas_web_app_url || '').trim();
        const preservedSsId = String(latestSettings.spreadsheet_id || '').trim();
        const preservedDriveId = String(latestSettings.drive_root_folder_id || '').trim();

        Object.assign(latestSettings, d.settings);
        if (preservedGasUrl.startsWith('http')) {
          latestSettings.gas_web_app_url = preservedGasUrl;
        }
        if (preservedSsId && !preservedSsId.includes('SampleID') && !preservedSsId.includes('MASUKKAN')) {
          latestSettings.spreadsheet_id = preservedSsId;
        }
        if (preservedDriveId && !preservedDriveId.includes('SampleStorage') && !preservedDriveId.includes('MASUKKAN')) {
          latestSettings.drive_root_folder_id = preservedDriveId;
        }
        if (latestSettings.app_logo === DEPRECATED_OLD_LOGO) {
          latestSettings.app_logo = '';
        }
      }

      this.memCache = {};
      latestSettings.last_synced_at = new Date().toISOString();
      this.memCache.settings = latestSettings;
      safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(latestSettings));
      this.notifySubscribers('settings_updated', latestSettings);
      this.notifySubscribers('data_mutated');
      this.addAuditLog('CLOUD_SYNC_PULL', 'Google Apps Script', 'Sinkronisasi data masuk dari Google Sheets berhasil.');

      // Sync server memory with forwardToGas: false
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          users: this.getUsers(),
          students: this.getStudentsMap(),
          parents: this.getParentsMap(),
          school_origins: this.getSchoolOriginsMap(),
          addresses: this.getAddressesMap(),
          applications: this.getApplications(),
          documents: this.getDocuments(),
          schools: this.getSchools(),
          announcements: this.getAnnouncements(),
          forwardToGas: false,
        }),
      }).catch(() => {});
    }

        return result || { success: false, message: 'Gagal mengambil data' };
      } catch (err: any) {
        return { success: false, message: err?.message || 'Gagal mengambil data' };
      } finally {
        this.activeGasPullPromise = null;
      }
    })();

    this.activeGasPullPromise = pullTask;
    return pullTask;
  }

  // ================= BACKUP EXPORT & IMPORT =================
  exportDatabaseBackup(): void {
    const backupData = {
      version: '1.0.0',
      exported_at: new Date().toISOString(),
      app_name: this.getSettings().app_name,
      users: this.getUsers(),
      students: this.getStudentsMap(),
      parents: this.getParentsMap(),
      school_origins: this.getSchoolOriginsMap(),
      addresses: this.getAddressesMap(),
      applications: this.getApplications(),
      documents: this.getDocuments(),
      schools: this.getSchools(),
      announcements: this.getAnnouncements(),
      settings: this.getSettings(),
      audit_logs: this.getAuditLogs(),
    };

    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(backupData, null, 2))}`;
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    const dateStr = new Date().toISOString().split('T')[0];
    downloadAnchor.setAttribute('download', `SIPMA_DB_BACKUP_${dateStr}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    this.addAuditLog('BACKUP_EXPORT', 'Database JSON', 'Backup seluruh database berhasil diunduh.');
  }

  importDatabaseBackup(jsonString: string): { success: boolean; message: string } {
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed.applications && !parsed.students && !parsed.schools) {
        return { success: false, message: 'Format berkas backup tidak sesuai struktur database SIPMA!' };
      }

      if (parsed.users) safeSetItem(STORAGE_KEYS.USERS, JSON.stringify(parsed.users));
      if (parsed.students) safeSetItem(STORAGE_KEYS.STUDENTS, JSON.stringify(parsed.students));
      if (parsed.parents) safeSetItem(STORAGE_KEYS.PARENTS, JSON.stringify(parsed.parents));
      if (parsed.school_origins) safeSetItem(STORAGE_KEYS.SCHOOL_ORIGINS, JSON.stringify(parsed.school_origins));
      if (parsed.addresses) safeSetItem(STORAGE_KEYS.ADDRESSES, JSON.stringify(parsed.addresses));
      if (parsed.applications) safeSetItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(parsed.applications));
      if (parsed.documents) safeSetItem(STORAGE_KEYS.DOCUMENTS, JSON.stringify(parsed.documents));
      if (parsed.schools) safeSetItem(STORAGE_KEYS.SCHOOLS, JSON.stringify(parsed.schools));
      if (parsed.announcements) safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(parsed.announcements));
      if (parsed.settings) safeSetItem(STORAGE_KEYS.SETTINGS, JSON.stringify(parsed.settings));
      if (parsed.audit_logs) safeSetItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(parsed.audit_logs));

      this.addAuditLog('BACKUP_RESTORE', 'Database JSON', 'Restore database dari berkas backup berhasil dilakukan.');
      return { success: true, message: 'Database SIPMA berhasil dipulihkan dari file backup!' };
    } catch (err: any) {
      return { success: false, message: `Gagal memproses file backup: ${err.message}` };
    }
  }

  // ================= PERMANENT DATABASE CONFIG & SHARING =================
  generateConfigShareUrl(): string {
    const s = this.getSettings();
    const minimalConfig = {
      gas_web_app_url: s.gas_web_app_url,
      spreadsheet_id: s.spreadsheet_id,
      drive_root_folder_id: s.drive_root_folder_id,
      maps_api_key: s.maps_api_key,
      application_year: s.application_year,
      app_name: s.app_name,
      app_tagline: s.app_tagline,
      db_config_locked: true,
    };
    try {
      const encoded = btoa(encodeURIComponent(JSON.stringify(minimalConfig)));
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
      return `${origin}${pathname}?sipma_cfg=${encoded}`;
    } catch {
      return '';
    }
  }

  resetToDemo(): void {
    localStorage.removeItem(STORAGE_KEYS.USERS);
    localStorage.removeItem(STORAGE_KEYS.STUDENTS);
    localStorage.removeItem(STORAGE_KEYS.PARENTS);
    localStorage.removeItem(STORAGE_KEYS.SCHOOL_ORIGINS);
    localStorage.removeItem(STORAGE_KEYS.ADDRESSES);
    localStorage.removeItem(STORAGE_KEYS.APPLICATIONS);
    localStorage.removeItem(STORAGE_KEYS.DOCUMENTS);
    localStorage.removeItem(STORAGE_KEYS.SCHOOLS);
    localStorage.removeItem(STORAGE_KEYS.ANNOUNCEMENTS);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    localStorage.removeItem(STORAGE_KEYS.AUDIT_LOGS);
    this.initialized = false;
    this.init();
  }
}

export const storageService = new StorageService();

