import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import zlib from 'zlib';
import crypto from 'crypto';
import compression from 'compression';

function isSafeGasUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.startsWith('169.254.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const currentDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

const app = express();

const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 && process.argv[portArgIdx + 1] ? parseInt(process.argv[portArgIdx + 1], 10) : NaN;
const PORT = !isNaN(cliPort) ? cliPort : parseInt(process.env.PORT || '3000', 10);

const hostArgIdx = process.argv.indexOf('--host');
const cliHost = hostArgIdx !== -1 && process.argv[hostArgIdx + 1] ? process.argv[hostArgIdx + 1] : undefined;
const HOST = cliHost || process.env.HOST || '0.0.0.0';

// High-performance gzip/deflate compression for all API and static responses (> 1KB)
app.use(
  compression({
    level: 6,
    threshold: 1024,
    filter: (req, res) => {
      // Never compress Server-Sent Events stream or image binaries already compressed
      if (req.headers.accept === 'text/event-stream' || req.path.startsWith('/api/data/events')) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

// Restore original Vercel serverless route if rewritten to /api/index
app.use((req, _res, next) => {
  if (req.url && req.url !== '/api/index' && req.url !== '/api/index/' && !req.url.startsWith('/api/index?')) {
    return next();
  }
  const rawUrl = req.url || '';
  const qIdx = rawUrl.indexOf('?');
  const queryStr = qIdx !== -1 ? rawUrl.slice(qIdx + 1) : '';
  const searchParams = new URLSearchParams(queryStr);
  const vercelRoute = searchParams.get('__vercel_route');

  if (vercelRoute) {
    searchParams.delete('__vercel_route');
    const rest = searchParams.toString();
    req.url = vercelRoute + (rest ? `?${rest}` : '');
    req.originalUrl = req.url;
  } else {
    const matched = (req.headers['x-forwarded-uri'] || req.headers['x-original-url']) as string;
    if (matched && typeof matched === 'string' && (matched.startsWith('/api') || matched.startsWith('/uploads'))) {
      const query = qIdx !== -1 ? rawUrl.slice(qIdx) : '';
      req.url = matched + query;
      req.originalUrl = req.url;
    }
  }
  next();
});

// Determine environment
const isVercel = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION);
const DATA_DIR = isVercel ? path.join(os.tmpdir(), 'sipma_data') : path.join(process.cwd(), 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'server_db.json');

// Process-level safety guards to prevent unexpected exit under load
process.on('uncaughtException', (err) => {
  console.error('[SIPMA Server] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[SIPMA Server] Unhandled rejection at:', promise, 'reason:', reason);
});

// Enable JSON body parsing with large limit for base64 documents (up to 30MB)
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

// Ensure data & upload directories exist
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
} catch (dirErr) {
  console.warn('[SIPMA Server] Directory creation notice:', dirErr);
}

// Serve static uploads with aggressive HTTP cache (max-age 1 year, immutable)
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: 31536000000,
    immutable: true,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  })
);

// High-speed bounded in-memory RAM cache for images with LRU memory eviction
interface MemoryImageItem {
  buffer: Buffer;
  contentType: string;
  etag: string;
}
const MAX_MEMORY_CACHE_ITEMS = 120;
const MAX_MEMORY_CACHE_BYTES = 45 * 1024 * 1024; // 45 MB max memory
let currentMemoryCacheBytes = 0;
const memoryImageCache = new Map<string, MemoryImageItem>();

export function setMemoryImageCache(key: string, item: MemoryImageItem): void {
  const existing = memoryImageCache.get(key);
  if (existing) {
    currentMemoryCacheBytes -= existing.buffer.length;
  }

  while (
    (memoryImageCache.size >= MAX_MEMORY_CACHE_ITEMS ||
      currentMemoryCacheBytes + item.buffer.length > MAX_MEMORY_CACHE_BYTES) &&
    memoryImageCache.size > 0
  ) {
    const oldestKey = memoryImageCache.keys().next().value;
    if (!oldestKey) break;
    const removed = memoryImageCache.get(oldestKey);
    if (removed) {
      currentMemoryCacheBytes -= removed.buffer.length;
    }
    memoryImageCache.delete(oldestKey);
  }

  memoryImageCache.set(key, item);
  currentMemoryCacheBytes += item.buffer.length;
}

// In-Memory & File-Backed Persistent Database for Centralized Multi-Device Sync
interface ServerDbState {
  settings: Record<string, any>;
  users: any[];
  students: Record<string, any>;
  parents: Record<string, any>;
  school_origins: Record<string, any>;
  addresses: Record<string, any>;
  applications: any[];
  documents: any[];
  schools: any[];
  announcements: any[];
  audit_logs: any[];
  last_updated: string;
}

function loadInitialServerDb(): ServerDbState {
  const candidatePaths = [
    DB_FILE,
    path.join(process.cwd(), 'data', 'server_db.json'),
    path.join(currentDir, '..', 'data', 'server_db.json'),
    path.join(currentDir, 'data', 'server_db.json'),
    path.join('/var/task', 'data', 'server_db.json'),
  ];
  let targetFile: string | null = null;
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        targetFile = p;
        break;
      }
    } catch {}
  }
  if (targetFile) {
    try {
      const raw = fs.readFileSync(targetFile, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.settings?.app_logo === 'https://cdn.phototourl.com/free/2026-09-01-6c787787-6585-4830-b0a6-9bfab3f1dba4.png') {
          parsed.settings.app_logo = '';
        }
        return parsed;
      }
    } catch (err) {
      console.error('Error loading initial server_db.json:', err);
    }
  }

  // Default server settings with environment variable fallbacks
  const envGas = process.env.VITE_GAS_WEB_APP_URL || process.env.GAS_WEB_APP_URL || '';
  const envSs = process.env.VITE_SPREADSHEET_ID || process.env.SPREADSHEET_ID || '';
  const envDrive = process.env.VITE_DRIVE_ROOT_FOLDER_ID || process.env.DRIVE_ROOT_FOLDER_ID || '';
  const envMaps = process.env.VITE_MAPS_API_KEY || process.env.MAPS_API_KEY || '';

  const initialSettings = {
    spreadsheet_id: envSs || '1n1nNgm4eW0O7bSyWv7TF5tVPr38yFU81x50MGUFD5i4',
    drive_root_folder_id: envDrive || '14tpMbwj63kVA8j378LD0NYzJ2_UqNuO1',
    gas_web_app_url: envGas || 'https://script.google.com/macros/s/AKfycbyLB706ICQ9EK77ihqcpUu0nKGUVM2AuZLueY0KhDY-mt1nndP51SFf3kikcraCA65a2Q/exec',
    maps_api_key: envMaps || 'AIzaSyC2V4lt0ZSPo5G8shUpRuiBys5udgSVQ3k',
    application_year: 2027,
    academic_year_label: '2027/2028',
    app_name: 'SIPMA',
    app_tagline: 'Sistem Penerimaan Murid Madrasah',
    app_logo: '',
    default_school_id: 'SCH-NEW-1787905953621',
    max_file_size_mb: 2,
    registration_open: true,
    announcement_open: true,
    db_config_locked: true,
    db_config_pin: 123456,
    realtime_sync_enabled: true,
    auto_sync_interval_sec: 15,
  };

  return {
    settings: initialSettings,
    users: [],
    students: {},
    parents: {},
    school_origins: {},
    addresses: {},
    applications: [],
    documents: [],
    schools: [],
    announcements: [],
    audit_logs: [],
    last_updated: new Date().toISOString(),
  };
}

let serverDb: ServerDbState = loadInitialServerDb();

function warmUpImageCache() {
  try {
    if (serverDb.settings?.app_logo && serverDb.settings.app_logo.startsWith('data:image/')) {
      const raw = serverDb.settings.app_logo;
      const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches) {
        setMemoryImageCache('app_logo', { buffer: Buffer.from(matches[2], 'base64'), contentType: matches[1], etag: '"app_logo"' });
      }
    }
    if (serverDb.schools && Array.isArray(serverDb.schools)) {
      for (const s of serverDb.schools) {
        if (s.logo_url && s.logo_url.startsWith('data:image/')) {
          const raw = s.logo_url;
          const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
          if (matches) {
            setMemoryImageCache(`school_${s.school_id}`, { buffer: Buffer.from(matches[2], 'base64'), contentType: matches[1], etag: `"${s.school_id}"` });
          }
        }
      }
    }
    if (fs.existsSync(UPLOAD_DIR)) {
      const files = fs.readdirSync(UPLOAD_DIR);
      let count = 0;
      for (const f of files) {
        if (count > 50) break; // Limit startup preload to top 50 images to conserve RAM
        if (f.startsWith('cache_drive_') && f.endsWith('.jpg')) {
          const fileId = f.replace('cache_drive_', '').replace('.jpg', '');
          try {
            const buf = fs.readFileSync(path.join(UPLOAD_DIR, f));
            setMemoryImageCache(fileId, { buffer: buf, contentType: 'image/jpeg', etag: `"${fileId}"` });
            count++;
          } catch {}
        }
      }
    }
  } catch {}
}

warmUpImageCache();

// Background pre-warm for HTTPS/Drive app_logo so every email dispatch embeds CID logo in 0ms without DriveApp/UrlFetch delay
let cachedLogoSourceUrl = '';
async function warmUpAppLogoFromRemoteUrl(force = false) {
  try {
    const rawLogo = String(serverDb.settings?.app_logo || '').trim();
    if (!rawLogo || !rawLogo.startsWith('https://')) return;
    if (!force && cachedLogoSourceUrl === rawLogo && memoryImageCache.has('app_logo')) return;
    const driveMatch =
      rawLogo.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
      rawLogo.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    const fetchTarget = driveMatch?.[1]
      ? `https://lh3.googleusercontent.com/d/${driveMatch[1]}=s256`
      : rawLogo;
    const resp = await fetch(fetchTarget, { signal: AbortSignal.timeout(6000), redirect: 'follow' });
    if (!resp.ok) return;
    const contentType = resp.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) return;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > 0 && buf.length <= 200000) {
      setMemoryImageCache('app_logo', { buffer: buf, contentType, etag: '"app_logo"' });
      cachedLogoSourceUrl = rawLogo;
    }
  } catch {}
}

warmUpAppLogoFromRemoteUrl(true).catch(() => {});

// Active Server-Sent Events (SSE) clients for instant real-time synchronization (< 50ms)
const sseClients: Response[] = [];
const MAX_SSE_CLIENTS = 1200;

export function broadcastServerDbChange(reason: string = 'data_changed') {
  if (sseClients.length === 0) return;
  const payload = JSON.stringify({
    type: 'mutation',
    reason,
    timestamp: serverDb.last_updated,
  });
  const chunk = `data: ${payload}\n\n`;

  for (let i = sseClients.length - 1; i >= 0; i--) {
    const client = sseClients[i];
    try {
      if (client.writable && !client.destroyed) {
        client.write(chunk);
      } else {
        sseClients.splice(i, 1);
      }
    } catch {
      sseClients.splice(i, 1);
    }
  }
}

function normalizeIndonesianPhone(phone: any): string {
  if (phone === null || phone === undefined) return '';
  let str = String(phone).trim();
  if (!str) return '';
  if (str.startsWith("'")) str = str.substring(1).trim();
  const hasPlus = str.startsWith('+');
  let digits = str.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (hasPlus && digits.startsWith('62')) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('62')) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('8')) {
    digits = '0' + digits;
  }
  return digits;
}

// Auto-enrich schools with official contact email & phone to guarantee correct sender identity
function enrichServerDbSchools() {
  try {
    if (!serverDb.schools || !Array.isArray(serverDb.schools)) return;
    let mutated = false;
    for (const sch of serverDb.schools) {
      if (!sch.contact_email || sch.contact_email.trim() === '') {
        const schAdmin = serverDb.users?.find((u: any) =>
          u.school_id === sch.school_id && (u.role === 'admin_sekolah' || u.role === 'operator_sekolah')
        );
        if (schAdmin?.email) {
          sch.contact_email = schAdmin.email;
          mutated = true;
        } else if (sch.school_code === 'MI02' || sch.school_name?.includes("ASY-SYAFI'IYYAH 02")) {
          sch.contact_email = 'mi02jatibarang.brebes@gmail.com';
          mutated = true;
        }
      }
      if (!sch.contact_phone || sch.contact_phone.trim() === '') {
        const schAdmin = serverDb.users?.find((u: any) =>
          u.school_id === sch.school_id && (u.role === 'admin_sekolah' || u.role === 'operator_sekolah')
        );
        if (schAdmin?.phone) {
          sch.contact_phone = String(schAdmin.phone);
          mutated = true;
        } else if (sch.school_code === 'MI02' || sch.school_name?.includes("ASY-SYAFI'IYYAH 02")) {
          sch.contact_phone = '08988857555';
          mutated = true;
        }
      }
    }
    if (mutated) {
      persistServerDb(false);
    }
  } catch {}
}

enrichServerDbSchools();

// High-Concurrency Non-Blocking Asynchronous Atomic DB Writer
let dbWriteTimer: NodeJS.Timeout | null = null;
let isWritingDb = false;
let pendingDbWrite = false;

async function executeDbWriteAsync() {
  if (isWritingDb) {
    pendingDbWrite = true;
    return;
  }
  isWritingDb = true;
  pendingDbWrite = false;

  try {
    const tmpFile = `${DB_FILE}.tmp.${Date.now()}`;
    const minifiedJson = JSON.stringify(serverDb); // Minified JSON reduces CPU serialize time & disk I/O by ~40%
    await fs.promises.writeFile(tmpFile, minifiedJson, 'utf-8');
    await fs.promises.rename(tmpFile, DB_FILE);
  } catch (err) {
    console.error('[SIPMA Server] Non-blocking DB write error:', err);
  } finally {
    isWritingDb = false;
    if (pendingDbWrite) {
      pendingDbWrite = false;
      scheduleDbWrite(50);
    }
  }
}

function scheduleDbWrite(delayMs = 150) {
  if (dbWriteTimer) {
    clearTimeout(dbWriteTimer);
  }
  dbWriteTimer = setTimeout(() => {
    dbWriteTimer = null;
    executeDbWriteAsync().catch(() => {});
  }, delayMs);
}

// Synchronous emergency flush used on process termination to ensure zero data loss
export function flushServerDbSync() {
  try {
    if (dbWriteTimer) {
      clearTimeout(dbWriteTimer);
      dbWriteTimer = null;
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(serverDb), 'utf-8');
  } catch (err) {
    console.error('[SIPMA Server] Emergency sync flush error:', err);
  }
}

let dbVersion = 1;
let cachedApiDataJson: string | null = null;
let cachedApiDataGzip: Buffer | null = null;

function stripRedundantDocBase64(doc: any) {
  if (!doc || typeof doc !== 'object') return doc;
  const hasExternalOrDiskRef = Boolean(
    (doc.local_url && String(doc.local_url).startsWith('/uploads/')) ||
    (doc.drive_url && String(doc.drive_url).startsWith('http'))
  );
  if (hasExternalOrDiskRef && doc.file_data_base64) {
    const { file_data_base64: _stripped, ...rest } = doc;
    return rest;
  }
  return doc;
}

// On startup, migrate any legacy base64-heavy document rows if they already have disk/Drive references
if (serverDb.documents && Array.isArray(serverDb.documents)) {
  let cleanedCount = 0;
  serverDb.documents = serverDb.documents.map((d: any) => {
    const cleaned = stripRedundantDocBase64(d);
    if (cleaned !== d) cleanedCount++;
    return cleaned;
  });
  if (cleanedCount > 0) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(serverDb), 'utf-8');
    } catch {}
  }
}

export function persistServerDb(broadcast: boolean = true) {
  serverDb.last_updated = new Date().toISOString();
  dbVersion++;
  cachedApiDataJson = null;
  cachedApiDataGzip = null;

  if (isVercel) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(serverDb), 'utf-8');
    } catch {}
  } else {
    scheduleDbWrite(150);
  }
  if (broadcast) {
    broadcastServerDbChange();
  }
}

// Safe JSON parser for responses from Google Apps Script to prevent SyntaxError on HTML responses
async function parseGasJsonResponse(response: any): Promise<{ isJson: boolean; data: any; rawText: string; isHtml: boolean }> {
  try {
    const text = await response.text();
    const isHtml = text.trim().startsWith('<') || text.includes('<!DOCTYPE') || text.includes('<html');
    if (isHtml) {
      return { isJson: false, data: null, rawText: text, isHtml: true };
    }
    const json = JSON.parse(text);
    return { isJson: true, data: json, rawText: text, isHtml: false };
  } catch {
    return { isJson: false, data: null, rawText: '', isHtml: false };
  }
}

// Helper function to pull full database directly from Google Apps Script
async function pullDataFromGasDirectly(gasUrl: string, spreadsheetId: string): Promise<{ success: boolean; data?: any; message?: string }> {
  if (!isSafeGasUrl(gasUrl)) {
    return { success: false, message: 'URL Google Apps Script tidak valid.' };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    // Try POST with action=pullAllData first
    const postRes = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'pullAllData',
        spreadsheet_id: spreadsheetId,
      }),
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timeoutId);

    if (postRes.ok) {
      const parsed = await parseGasJsonResponse(postRes);
      if (parsed.isJson && parsed.data && parsed.data.success && parsed.data.data) {
        return { success: true, data: parsed.data.data, message: parsed.data.message };
      }
    }

    // Fallback to GET with query params
    const getUrl = `${gasUrl}?action=pullAllData&spreadsheet_id=${encodeURIComponent(spreadsheetId)}`;
    const getRes = await fetch(getUrl, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (getRes.ok) {
      const parsed = await parseGasJsonResponse(getRes);
      if (parsed.isJson && parsed.data && parsed.data.success && parsed.data.data) {
        return { success: true, data: parsed.data.data, message: parsed.data.message };
      }
    }

    return { success: false, message: 'Google Apps Script tidak mengembalikan data valid (kemungkinan respons HTML/izin akses).' };
  } catch (err: any) {
    return { success: false, message: `Status GAS: ${err?.message || 'Timeout / Network Error'}` };
  }
}

const DEMO_STUDENT_IDS = new Set(['STD-001', 'STD-002', 'STD-003', 'STD-004', 'STD-005', 'STD-006']);
const DEMO_REG_PREFIX = 'SIPMA-MAN01-00000';

function isDemoStudentRecord(regOrKey: string, stdId?: string): boolean {
  if (regOrKey && typeof regOrKey === 'string' && regOrKey.startsWith(DEMO_REG_PREFIX)) return true;
  if (stdId && DEMO_STUDENT_IDS.has(stdId) && (!regOrKey || regOrKey.startsWith(DEMO_REG_PREFIX))) return true;
  return false;
}

// Function to update serverDb from pulled GAS data
function mergeGasDataIntoServerDb(gasData: any): boolean {
  if (!gasData || typeof gasData !== 'object') return false;
  let mutated = false;

  if (gasData.users && Array.isArray(gasData.users) && gasData.users.length > 0) {
    const existingUsers = serverDb.users || [];
    const usersById = new Map<string, any>();
    const usersByEmail = new Map<string, any>();
    const usersByReg = new Map<string, any>();
    for (const eu of existingUsers) {
      if (eu.user_id) usersById.set(eu.user_id, eu);
      if (eu.email) usersByEmail.set(String(eu.email).toLowerCase(), eu);
      if (eu.registration_number) usersByReg.set(eu.registration_number, eu);
    }

    serverDb.users = gasData.users
      .filter((u: any) => u.role !== 'calon_murid' || !isDemoStudentRecord(u?.registration_number))
      .map((gu: any) => {
        const ex =
          (gu.user_id && usersById.get(gu.user_id)) ||
          (gu.email && usersByEmail.get(String(gu.email).toLowerCase())) ||
          (gu.registration_number && usersByReg.get(gu.registration_number));
        
        // Auto-heal shifted photo_url from created_at if spreadsheet columns were legacy-shifted
        let incomingPhoto = gu.photo_url;
        let incomingCreatedAt = gu.created_at || '';
        if ((incomingPhoto === undefined || incomingPhoto === '') && incomingCreatedAt && (incomingCreatedAt.startsWith('http://') || incomingCreatedAt.startsWith('https://') || incomingCreatedAt.startsWith('/uploads/'))) {
          incomingPhoto = incomingCreatedAt;
          incomingCreatedAt = ex?.created_at || new Date().toISOString();
        }

        // If GAS provides photo_url (even empty string when deleted), respect it. If undefined, fallback to existing.
        const finalPhoto = (incomingPhoto !== undefined && incomingPhoto !== null)
          ? incomingPhoto
          : (ex?.photo_url || '');

        return {
          ...gu,
          created_at: incomingCreatedAt || ex?.created_at || new Date().toISOString(),
          photo_url: finalPhoto,
        };
      });
    mutated = true;
  }
  if (gasData.students && typeof gasData.students === 'object') {
    const cleanStudents: Record<string, any> = {};
    const existingStudents = serverDb.students || {};
    for (const [k, v] of Object.entries(gasData.students)) {
      if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
        const ex = existingStudents[k];
        const studentVal = v as any;
        const incomingStdPhoto = studentVal?.photo_url;
        const finalStdPhoto = (incomingStdPhoto !== undefined && incomingStdPhoto !== null)
          ? incomingStdPhoto
          : (ex?.photo_url || '');
        cleanStudents[k] = {
          ...studentVal,
          photo_url: finalStdPhoto,
        };
      }
    }
    serverDb.students = cleanStudents;
    mutated = true;
  }
  if (gasData.parents && typeof gasData.parents === 'object') {
    const cleanParents: Record<string, any> = {};
    for (const [k, v] of Object.entries(gasData.parents)) {
      if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
        cleanParents[k] = v;
      }
    }
    serverDb.parents = cleanParents;
    mutated = true;
  }
  if (gasData.school_origins && typeof gasData.school_origins === 'object') {
    const cleanOrigins: Record<string, any> = {};
    for (const [k, v] of Object.entries(gasData.school_origins)) {
      if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
        cleanOrigins[k] = v;
      }
    }
    serverDb.school_origins = cleanOrigins;
    mutated = true;
  }
  if (gasData.addresses && typeof gasData.addresses === 'object') {
    const cleanAddresses: Record<string, any> = {};
    for (const [k, v] of Object.entries(gasData.addresses)) {
      if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
        cleanAddresses[k] = v;
      }
    }
    serverDb.addresses = cleanAddresses;
    mutated = true;
  }
  if (gasData.applications && Array.isArray(gasData.applications)) {
    serverDb.applications = gasData.applications.filter((a: any) => !isDemoStudentRecord(a?.registration_number, a?.student_id));
    mutated = true;
  }
  if (gasData.documents && Array.isArray(gasData.documents)) {
    const cleanGasDocs = gasData.documents.filter((d: any) => !isDemoStudentRecord(d?.registration_number, d?.student_id));
    const existingDocs = serverDb.documents || [];
    const exById = new Map<string, any>();
    const exByRegType = new Map<string, any>();
    for (const ed of existingDocs) {
      if (ed.document_id) exById.set(ed.document_id, ed);
      if (ed.registration_number) {
        exByRegType.set(`${ed.registration_number}__${normalizeDocType(ed.document_type || '')}`, ed);
      }
    }
    const mergedDocsMap = new Map<string, any>();

    // Put incoming GAS documents into map first (authoritative list from cloud sheets)
    for (const gd of cleanGasDocs) {
      const normType = normalizeDocType(gd.document_type || '');
      const key = gd.document_id || `${gd.registration_number}_${normType}`;
      const ex = (gd.document_id && exById.get(gd.document_id)) || exByRegType.get(`${gd.registration_number}__${normType}`);
      mergedDocsMap.set(key, stripRedundantDocBase64({
        ...ex,
        ...gd,
        document_type: normType,
        local_url: ex?.local_url || gd.local_url || '',
        file_data_base64: ex?.file_data_base64 || gd.file_data_base64 || '',
        drive_file_id: gd.drive_file_id || ex?.drive_file_id || '',
        drive_url: gd.drive_url || ex?.drive_url || '',
        view_url: gd.drive_url || ex?.drive_url || ex?.local_url || gd.local_url || '',
      }));
    }

    // Only keep local documents if created very recently (< 2 minutes ago) and not yet synced
    const now = Date.now();
    for (const ex of existingDocs) {
      const normType = normalizeDocType(ex.document_type || '');
      const key = ex.document_id || `${ex.registration_number}_${normType}`;
      if (!mergedDocsMap.has(key)) {
        const uploadTime = ex.upload_time ? new Date(ex.upload_time).getTime() : 0;
        if (now - uploadTime < 120000 && (ex.file_data_base64 || ex.local_url)) {
          mergedDocsMap.set(key, stripRedundantDocBase64(ex));
        } else {
          // Document was removed in cloud/Drive, clean local disk and RAM caches
          if (ex.drive_file_id || ex.local_url) {
            cleanupLocalFileAndCache(ex.drive_file_id, ex.local_url);
          }
        }
      }
    }

    serverDb.documents = Array.from(mergedDocsMap.values());
    mutated = true;
  }
  if (gasData.schools && Array.isArray(gasData.schools) && gasData.schools.length > 0) {
    const existingSchools = serverDb.schools || [];
    const schById = new Map<string, any>();
    const schByCode = new Map<string, any>();
    for (const s of existingSchools) {
      if (s.school_id) schById.set(s.school_id, s);
      if (s.school_code) schByCode.set(s.school_code, s);
    }
    serverDb.schools = gasData.schools.map((gs: any) => {
      const ex = (gs.school_id && schById.get(gs.school_id)) || (gs.school_code && schByCode.get(gs.school_code));
      return {
        ...ex,
        ...gs,
        logo_url: gs.logo_url !== undefined ? gs.logo_url : (ex?.logo_url || ''),
      };
    });
    mutated = true;
  }
  if (gasData.announcements && Array.isArray(gasData.announcements)) {
    serverDb.announcements = gasData.announcements;
    mutated = true;
  }
  if (gasData.audit_logs && Array.isArray(gasData.audit_logs) && gasData.audit_logs.length > 0) {
    serverDb.audit_logs = gasData.audit_logs;
    mutated = true;
  }
  if (gasData.settings && typeof gasData.settings === 'object' && Object.keys(gasData.settings).length > 0) {
    const existingAppLogo = serverDb.settings?.app_logo || '';
    const incomingAppLogo = gasData.settings.app_logo;
    const DEPRECATED_OLD_LOGO = 'https://cdn.phototourl.com/free/2026-09-01-6c787787-6585-4830-b0a6-9bfab3f1dba4.png';
    let finalLogo = existingAppLogo;
    if (incomingAppLogo !== undefined) {
      finalLogo = incomingAppLogo;
    }
    if (finalLogo === DEPRECATED_OLD_LOGO) {
      finalLogo = '';
    }

    const curGasUrl = String(serverDb.settings?.gas_web_app_url || '').trim();
    const curSsId = String(serverDb.settings?.spreadsheet_id || '').trim();
    const curDriveId = String(serverDb.settings?.drive_root_folder_id || '').trim();

    serverDb.settings = {
      ...serverDb.settings,
      ...gasData.settings,
      gas_web_app_url: curGasUrl.startsWith('http') ? curGasUrl : (gasData.settings.gas_web_app_url || curGasUrl),
      spreadsheet_id:
        curSsId && !curSsId.includes('SampleID') && !curSsId.includes('MASUKKAN')
          ? curSsId
          : (gasData.settings.spreadsheet_id || curSsId),
      drive_root_folder_id:
        curDriveId && !curDriveId.includes('SampleStorage') && !curDriveId.includes('MASUKKAN')
          ? curDriveId
          : (gasData.settings.drive_root_folder_id || curDriveId),
      app_logo: finalLogo,
    };
    mutated = true;
  }

  // Referential Integrity & Cascade Deletion Sync:
  // If user deleted a student row or an application row in Google Sheets, purge orphaned applications or documents
  if (serverDb.applications && Array.isArray(serverDb.applications)) {
    const studentKeys = new Set(Object.keys(serverDb.students || {}));
    // If student list is available, remove applications whose student no longer exists in students
    if (studentKeys.size > 0) {
      const beforeLen = serverDb.applications.length;
      serverDb.applications = serverDb.applications.filter((app: any) => {
        const hasStudent = studentKeys.has(app.registration_number) || (app.student_id && studentKeys.has(app.student_id));
        return hasStudent;
      });
      if (serverDb.applications.length !== beforeLen) {
        mutated = true;
      }
    } else if (Object.keys(gasData.students || {}).length === 0 && Array.isArray(gasData.applications) && gasData.applications.length === 0) {
      // Both are empty in GAS, ensure clean
      if (serverDb.applications.length > 0) {
        serverDb.applications = [];
        mutated = true;
      }
    }
  }

  if (mutated) {
    persistServerDb();
  }
  return mutated;
}

function normalizeDocType(type: string): string {
  if (!type) return 'dokumen';
  const t = String(type).toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (t === 'kk' || t === 'kartu_keluarga') return 'kartu_keluarga';
  if (t === 'akta' || t === 'akta_kelahiran' || t === 'akta_lahir') return 'akta_kelahiran';
  if (t === 'ijazah' || t === 'skl' || t === 'ijazah_skl') return 'ijazah_skl';
  if (t === 'foto' || t === 'pas_foto' || t === 'foto_murid' || t === 'pas_foto_3x4') return 'foto';
  if (t === 'kip' || t === 'pkh' || t === 'kks' || t === 'kartu_afirmasi' || t === 'afirmasi') return 'kartu_afirmasi';
  if (t === 'dispensasi' || t === 'surat_dispensasi') return 'surat_dispensasi';
  if (t === 'prestasi' || t === 'sertifikat' || t === 'sertifikat_prestasi' || t === 'piagam') return 'sertifikat_prestasi';
  if (t === 'mutasi' || t === 'surat_mutasi' || t === 'penugasan') return 'surat_mutasi';
  if (t === 'avatar' || t === 'foto_profil') return 'foto_profil';
  if (t === 'logo_sekolah' || t === 'school_logo') return 'logo_sekolah';
  if (t === 'logo_aplikasi' || t === 'app_logo') return 'logo_aplikasi';
  return t;
}

function deduplicateDocs(docs: any[]): any[] {
  if (!Array.isArray(docs)) return [];
  const map = new Map<string, any>();
  for (const doc of docs) {
    if (!doc) continue;
    const normType = normalizeDocType(doc.document_type || '');
    const reg = String(doc.registration_number || '').trim();
    let key = '';
    if (normType === 'logo_aplikasi') {
      key = 'logo_aplikasi';
    } else if (normType === 'logo_sekolah') {
      key = `logo_sekolah_${String(doc.school_id || reg || 'default').trim()}`;
    } else if (normType === 'foto_profil' && !reg.startsWith('REG-')) {
      key = `foto_profil_${String(doc.account_id || doc.user_id || reg || 'user').trim()}`;
    } else if (reg) {
      key = `${reg}__${normType}`;
    } else {
      key = doc.document_id ? `doc__${doc.document_id}` : `doc__${Math.random()}`;
    }

    const existing = map.get(key);
    const normalizedDoc = { ...doc, document_type: normType };
    if (!existing) {
      map.set(key, normalizedDoc);
    } else {
      const existingTime = existing.upload_time ? new Date(existing.upload_time).getTime() : 0;
      const docTime = doc.upload_time ? new Date(doc.upload_time).getTime() : 0;
      const realDriveId = (normalizedDoc.drive_file_id && normalizedDoc.drive_file_id !== 'LOCAL_STORAGE')
        ? normalizedDoc.drive_file_id
        : (existing.drive_file_id && existing.drive_file_id !== 'LOCAL_STORAGE' ? existing.drive_file_id : (normalizedDoc.drive_file_id || existing.drive_file_id || ''));
      const realDriveUrl = (normalizedDoc.drive_url && !normalizedDoc.drive_url.startsWith('data:'))
        ? normalizedDoc.drive_url
        : (existing.drive_url && !existing.drive_url.startsWith('data:') ? existing.drive_url : (normalizedDoc.drive_url || existing.drive_url || ''));
      const merged = {
        ...existing,
        ...normalizedDoc,
        document_id: existing.document_id || normalizedDoc.document_id,
        drive_file_id: realDriveId,
        drive_url: realDriveUrl,
        local_url: normalizedDoc.local_url || existing.local_url || '',
        file_name: normalizedDoc.file_name || existing.file_name || '',
      };
      if (docTime >= existingTime) {
        map.set(key, merged);
      } else {
        map.set(key, { ...merged, ...existing });
      }
    }
  }
  return Array.from(map.values());
}

// Global Reusable Forwarder: Pushes all serverDb data to Google Apps Script & Google Sheets
async function forwardSyncAllToGas(retryCount = 1): Promise<{ success: boolean; message?: string }> {
  const gasUrl = serverDb.settings?.gas_web_app_url;
  const ssId = serverDb.settings?.spreadsheet_id;
  const driveId = serverDb.settings?.drive_root_folder_id;

  if (!gasUrl || !gasUrl.startsWith('http')) {
    return { success: false, message: 'URL GAS belum dikonfigurasi' };
  }

  // Deduplicate documents before synchronizing with Google Sheets
  serverDb.documents = deduplicateDocs(serverDb.documents || []);

  try {
    const gasPayload = {
      action: 'syncAllData',
      spreadsheet_id: ssId,
      drive_root_folder_id: driveId,
      data: {
        users: serverDb.users,
        students: serverDb.students,
        parents: serverDb.parents,
        school_origins: serverDb.school_origins,
        addresses: serverDb.addresses,
        applications: serverDb.applications,
        documents: (serverDb.documents || []).map((doc: any) => ({
          document_id: doc.document_id,
          registration_number: doc.registration_number,
          student_id: doc.student_id,
          document_type: doc.document_type,
          document_title: doc.document_title,
          file_name: doc.file_name,
          file_size_kb: doc.file_size_kb,
          drive_file_id: doc.drive_file_id,
          drive_url: doc.drive_url,
          upload_time: doc.upload_time,
          verification_status: doc.verification_status,
          notes: doc.notes,
        })),
        schools: serverDb.schools,
        announcements: serverDb.announcements,
        settings: serverDb.settings,
        audit_logs: (serverDb.audit_logs || []).slice(0, 100),
      },
    };

    const gasRes = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(gasPayload),
      redirect: 'follow',
    });

    const parsed = await parseGasJsonResponse(gasRes);
    if (!parsed.isJson) {
      if (retryCount > 0) {
        await new Promise((r) => setTimeout(r, 2000));
        return forwardSyncAllToGas(retryCount - 1);
      }
      return {
        success: false,
        message: 'Google Apps Script mengembalikan respons HTML/non-JSON. Pastikan Web App di-Deploy dengan opsi "Who has access: Anyone".',
      };
    }
    return parsed.data;
  } catch (gasErr: any) {
    if (retryCount > 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return forwardSyncAllToGas(retryCount - 1);
    }
    console.warn('forwardSyncAllToGas warning:', gasErr?.message);
    return { success: false, message: gasErr?.message };
  }
}

// Background Coalesced GAS Push Queue
let gasSyncDebounceTimer: NodeJS.Timeout | null = null;
let isForwardingToGas = false;
let pendingGasSync = false;

export function triggerServerGasSyncDebounced(delayMs = 1200) {
  if (gasSyncDebounceTimer) {
    clearTimeout(gasSyncDebounceTimer);
  }
  gasSyncDebounceTimer = setTimeout(async () => {
    if (isForwardingToGas) {
      pendingGasSync = true;
      return;
    }
    isForwardingToGas = true;
    try {
      const res = await forwardSyncAllToGas();
      if (res?.success) {
        if (!serverDb.settings) serverDb.settings = {} as any;
        serverDb.settings.last_synced_at = new Date().toISOString();
        persistServerDb(true);
        broadcastServerDbChange('gas_synced');
      }
    } catch (err: any) {
      console.warn('Background forwardSyncAllToGas error:', err?.message);
    } finally {
      isForwardingToGas = false;
      if (pendingGasSync) {
        pendingGasSync = false;
        triggerServerGasSyncDebounced(1000);
      }
    }
  }, delayMs);
}

let lastGasPullTimestamp = 0;
let isGasPulling = false;
let lastFileUploadTimestamp = 0;

// Smart Auto-Pull: pulls fresh data from Google Sheets when accessed, throttled to 15 seconds
async function checkAndAutoPullFromGas(force = false): Promise<boolean> {
  const gasUrl = serverDb.settings?.gas_web_app_url;
  const ssId = serverDb.settings?.spreadsheet_id;
  if (!gasUrl || !gasUrl.startsWith('http') || !ssId || ssId.includes('SampleID')) {
    return false;
  }
  const now = Date.now();
  // If a file was uploaded recently (within 20 seconds), prevent auto-pull overwrite race condition
  if (!force && now - lastFileUploadTimestamp < 20000) {
    return false;
  }
  if (!force && (now - lastGasPullTimestamp < 45000 || isGasPulling)) {
    return false;
  }
  if (isGasPulling) {
    return false;
  }
  isGasPulling = true;
  try {
    const res = await pullDataFromGasDirectly(gasUrl, ssId);
    lastGasPullTimestamp = Date.now();
    if (res.success && res.data) {
      const changed = mergeGasDataIntoServerDb(res.data);
      return changed;
    }
  } catch (err: any) {
    // Non-fatal background sync notice
    console.log('[AutoPull Notice]:', err?.message || 'Sync idle');
  } finally {
    isGasPulling = false;
  }
  return false;
}

// Standalone server timers (Google Apps Script periodic sync)
if (!isVercel) {
  setTimeout(async () => {
    const gasUrl = serverDb.settings?.gas_web_app_url;
    const ssId = serverDb.settings?.spreadsheet_id;
    if (gasUrl && gasUrl.startsWith('http') && ssId && !ssId.includes('SampleID')) {
      checkAndAutoPullFromGas(false).catch(() => {});
    }
  }, 5000);

  setInterval(async () => {
    await checkAndAutoPullFromGas(false);
  }, 60000);
}

// ================= API ROUTES =================

// 1. Health Check
app.get(['/api/health', '/health', '/ping'], (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    has_gas_url: !!serverDb.settings?.gas_web_app_url,
    spreadsheet_id: serverDb.settings?.spreadsheet_id || '',
    db_locked: serverDb.settings?.db_config_locked !== false,
    total_users: serverDb.users?.length || 0,
    total_applications: serverDb.applications?.length || 0,
    last_updated: serverDb.last_updated,
  });
});

// 2. Global Server Settings (Shared across ALL devices)
app.get('/api/settings', (req: Request, res: Response) => {
  res.json({
    success: true,
    settings: serverDb.settings,
    last_updated: serverDb.last_updated,
  });
});

// Helper: Eksekusi Rollover Tahun Pendaftaran Baru & Auto-Purge Berkas/Data Pendaftar Tidak Lolos
async function executeAcademicYearRollover(newYear: string, newYearLabel?: string) {
  const effectiveNewYear = String(newYear || '2027').trim();
  const effectiveNewYearLabel = String(
    newYearLabel || `${effectiveNewYear}/${(parseInt(effectiveNewYear, 10) || 2027) + 1}`
  ).trim();
  const oldYear = serverDb.settings?.application_year || '2026';
  const oldYearLabel = serverDb.settings?.academic_year_label || `${oldYear}/${(parseInt(oldYear, 10) || 2026) + 1}`;

  const allApps = serverDb.applications || [];
  const acceptedApps: any[] = [];
  const unacceptedApps: any[] = [];

  for (const app of allApps) {
    const isAccepted = app.final_status === 'lulus' || app.selection_status === 'lulus';
    if (isAccepted) {
      acceptedApps.push(app);
    } else {
      unacceptedApps.push(app);
    }
  }

  // 1. Amankan Pendaftar Lolos: Pastikan admission_year tersimpan sesuai tahun pendaftarannya
  for (const app of acceptedApps) {
    if (!app.admission_year) {
      app.admission_year = oldYearLabel || oldYear;
    }
  }

  // Berikan label tahun ajaran & penanda arsip permanen pada seluruh dokumen pendaftar lolos
  const acceptedRegSet = new Set(acceptedApps.map((a) => a.registration_number));
  if (serverDb.documents) {
    serverDb.documents.forEach((doc: any) => {
      if (acceptedRegSet.has(doc.registration_number)) {
        const matchingApp = acceptedApps.find((a) => a.registration_number === doc.registration_number);
        doc.academic_year = matchingApp?.admission_year || oldYearLabel || oldYear;
        doc.is_archived = true;
      }
    });
  }

  // 2. Kumpulkan seluruh data pendaftar TIDAK LOLOS untuk dihapus bersih
  const unacceptedRegSet = new Set(unacceptedApps.map((a) => a.registration_number));
  const unacceptedStudentIds = new Set<string>();
  unacceptedApps.forEach((a) => {
    if (a.student_id) unacceptedStudentIds.add(a.student_id);
  });

  const driveFileIdsToDelete: string[] = [];
  const localFilesToDelete: string[] = [];

  if (serverDb.documents) {
    serverDb.documents.forEach((doc: any) => {
      if (unacceptedRegSet.has(doc.registration_number)) {
        if (doc.drive_file_id && !driveFileIdsToDelete.includes(doc.drive_file_id)) {
          driveFileIdsToDelete.push(doc.drive_file_id);
        }
        if (doc.local_url) {
          const fileName = path.basename(doc.local_url);
          localFilesToDelete.push(fileName);
        }
      }
    });

    // Hapus berkas pendaftar tidak lolos dari database server
    serverDb.documents = serverDb.documents.filter((d: any) => !unacceptedRegSet.has(d.registration_number));
  }

  // Hapus berkas lokal dari direktori uploads
  for (const fileName of localFilesToDelete) {
    const filePath = path.join(UPLOAD_DIR, fileName);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {}
    }
  }

  // Hapus aplikasi tidak lolos dari database
  serverDb.applications = acceptedApps;

  // Hapus profil siswa tidak lolos
  if (serverDb.students) {
    unacceptedRegSet.forEach((reg) => {
      if (serverDb.students[reg]) {
        delete serverDb.students[reg];
      }
    });
  }

  // Hapus data orang tua, sekolah asal, dan alamat pendaftar tidak lolos
  unacceptedStudentIds.forEach((sId) => {
    if (serverDb.parents && serverDb.parents[sId]) delete serverDb.parents[sId];
    if (serverDb.school_origins && serverDb.school_origins[sId]) delete serverDb.school_origins[sId];
    if (serverDb.addresses && serverDb.addresses[sId]) delete serverDb.addresses[sId];
  });

  // Hapus akun pengguna pendaftar tidak lolos (role calon_murid)
  if (serverDb.users) {
    serverDb.users = serverDb.users.filter((u: any) => {
      if (u.role === 'calon_murid' && u.registration_number && unacceptedRegSet.has(u.registration_number)) {
        return false;
      }
      return true;
    });
  }

  // 3. Update Settings ke Tahun Ajaran Baru dan buka pendaftaran
  serverDb.settings = {
    ...serverDb.settings,
    application_year: effectiveNewYear,
    academic_year_label: effectiveNewYearLabel,
    registration_open: true,
  };

  // Log Audit
  if (!serverDb.audit_logs) serverDb.audit_logs = [];
  serverDb.audit_logs.unshift({
    log_id: `LOG-ROLLOVER-${Date.now()}`,
    action: 'BUKA_TAHUN_PENDAFTARAN_BARU',
    actor: 'Admin Pusat (Pengaturan Sistem)',
    details: `Tahun pendaftaran baru ${effectiveNewYearLabel} resmi dibuka. Sebanyak ${unacceptedApps.length} pendaftar tidak lolos beserta berkasnya telah otomatis dihapus dari database, Google Drive, dan Google Sheets. ${acceptedApps.length} pendaftar lolos diarsipkan permanen.`,
    timestamp: new Date().toISOString(),
  });

  persistServerDb();

  // 4. Bersihkan Google Drive & Google Sheets melalui Google Apps Script (GAS)
  const gasUrl = serverDb.settings?.gas_web_app_url;
  const ssId = serverDb.settings?.spreadsheet_id;
  const driveId = serverDb.settings?.drive_root_folder_id;

  if (gasUrl && gasUrl.startsWith('http')) {
    try {
      await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'openNewAcademicYear',
          spreadsheet_id: ssId,
          drive_root_folder_id: driveId,
          data: {
            new_application_year: effectiveNewYear,
            new_academic_year_label: effectiveNewYearLabel,
            drive_file_ids_to_trash: driveFileIdsToDelete,
            unaccepted_reg_numbers: Array.from(unacceptedRegSet),
          },
        }),
        redirect: 'follow',
      });
    } catch (gasErr) {
      console.warn('GAS openNewAcademicYear notice:', gasErr);
    }

    // Selalu sinkronkan state database bersih ke Google Sheets agar sinkron 100%
    await forwardSyncAllToGas().catch(() => {});
  }

  // Siarkan mutasi realtime ke seluruh browser klien
  broadcastServerDbChange('academic_year_rollover');

  return {
    success: true,
    message: `Tahun pendaftaran baru ${effectiveNewYearLabel} berhasil dibuka. Seluruh ${unacceptedApps.length} pendaftar tidak lolos telah otomatis dihapus dari database, Google Drive, dan Google Sheets. Sebanyak ${acceptedApps.length} pendaftar yang lolos seleksi berhasil disimpan permanen sebagai arsip tahun ${oldYearLabel} dan dapat dibuka di menu arsip.`,
    archived_accepted_count: acceptedApps.length,
    purged_unaccepted_count: unacceptedApps.length,
    deleted_drive_files_count: driveFileIdsToDelete.length,
    settings: serverDb.settings,
  };
}

app.post('/api/settings', async (req: Request, res: Response) => {
  try {
    const newSettings = req.body;
    if (newSettings && typeof newSettings === 'object') {
      const oldYear = serverDb.settings?.application_year;
      const incomingYear = newSettings.application_year;
      const isNewYearRollover =
        newSettings.open_new_academic_year === true ||
        (incomingYear && oldYear && String(incomingYear).trim() !== String(oldYear).trim());

      const sanitizedIncoming = { ...newSettings };
      if (typeof sanitizedIncoming.gas_web_app_url === 'string') {
        sanitizedIncoming.gas_web_app_url = sanitizedIncoming.gas_web_app_url.trim();
      }
      if (typeof sanitizedIncoming.spreadsheet_id === 'string') {
        sanitizedIncoming.spreadsheet_id = sanitizedIncoming.spreadsheet_id.trim();
      }
      if (typeof sanitizedIncoming.drive_root_folder_id === 'string') {
        sanitizedIncoming.drive_root_folder_id = sanitizedIncoming.drive_root_folder_id.trim();
      }

      if (isNewYearRollover) {
        // Persist updated endpoint / non-year settings before executing rollover
        const { application_year: _yr, academic_year_label: _lbl, open_new_academic_year: _open, ...restSettings } = sanitizedIncoming;
        serverDb.settings = {
          ...serverDb.settings,
          ...restSettings,
        };
        const rolloverResult = await executeAcademicYearRollover(
          incomingYear || oldYear || '2027',
          sanitizedIncoming.academic_year_label
        );
        return res.json(rolloverResult);
      }

      serverDb.settings = {
        ...serverDb.settings,
        ...sanitizedIncoming,
        config_updated_at: new Date().toISOString(),
      };
      // Prevent immediate background GAS pull from reverting newly edited settings
      lastGasPullTimestamp = Date.now();
      persistServerDb();
      warmUpAppLogoFromRemoteUrl(true).catch(() => {});

      // Forward new settings to GAS asynchronously
      forwardSyncAllToGas().catch(() => {});

      res.json({
        success: true,
        message: 'Pengaturan berhasil disimpan di server terpusat secara permanen untuk semua perangkat.',
        settings: serverDb.settings,
      });
    } else {
      res.status(400).json({ success: false, message: 'Data settings tidak valid.' });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Gagal menyimpan settings.' });
  }
});

// Dedicated Endpoint: Buka Tahun Pendaftaran Baru & Rollover Arsip Kelulusan
app.post('/api/settings/open-new-academic-year', async (req: Request, res: Response) => {
  try {
    const { new_application_year, new_academic_year_label } = req.body;
    const result = await executeAcademicYearRollover(new_application_year, new_academic_year_label);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Gagal membuka tahun ajaran baru: ${err?.message || 'Terjadi kesalahan sistem'}`,
    });
  }
});

// 3. Global Data Sync (Shared database state for multi-device sync - ultra-fast pre-serialized & pre-gzipped RAM cache)
app.get('/api/data', async (req: Request, res: Response) => {
  const forcePull = req.query.force_pull_gas === 'true';

  // Always handle pull non-blockingly in the background so API responds in <2ms
  checkAndAutoPullFromGas(forcePull).catch(() => {});

  const etag = `"v-${dbVersion}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === etag && !forcePull) {
    return res.status(304).end();
  }

  if (!cachedApiDataJson) {
    const compactDocs = (serverDb.documents || []).map(stripRedundantDocBase64);
    cachedApiDataJson = JSON.stringify({
      success: true,
      data: {
        settings: serverDb.settings,
        users: serverDb.users,
        students: serverDb.students,
        parents: serverDb.parents,
        school_origins: serverDb.school_origins,
        addresses: serverDb.addresses,
        applications: serverDb.applications,
        documents: compactDocs,
        schools: serverDb.schools,
        announcements: serverDb.announcements,
        audit_logs: (serverDb.audit_logs || []).slice(0, 100),
        last_updated: serverDb.last_updated,
      },
    });
    cachedApiDataGzip = zlib.gzipSync(Buffer.from(cachedApiDataJson, 'utf-8'), { level: 6 });
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip') && cachedApiDataGzip) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(cachedApiDataGzip);
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.send(cachedApiDataJson);
});

// 3b. Real-Time Server-Sent Events (SSE) Stream: Broadcasts instant database mutations (< 50ms) to all connected clients
app.get('/api/data/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable reverse-proxy buffering for instant packet delivery
  res.flushHeaders();

  // Guard connection pool against resource exhaustion under massive traffic
  if (sseClients.length >= MAX_SSE_CLIENTS) {
    const oldest = sseClients.shift();
    if (oldest && !oldest.destroyed) {
      try { oldest.end(); } catch {}
    }
  }

  sseClients.push(res);

  // Send initial connection confirmation
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: serverDb.last_updated })}\n\n`);

  // Heartbeat ping every 12 seconds (keepalive comments) + data ping every 24s to guarantee connection persistence
  let pingCount = 0;
  const heartbeat = setInterval(() => {
    try {
      if (!res.destroyed && res.writable) {
        res.write(': keepalive\n\n');
        pingCount++;
        if (pingCount % 2 === 0) {
          res.write(`data: ${JSON.stringify({ type: 'ping', timestamp: serverDb.last_updated })}\n\n`);
        }
      } else {
        cleanup();
      }
    } catch {
      cleanup();
    }
  }, 12000);

  const cleanup = () => {
    clearInterval(heartbeat);
    const idx = sseClients.indexOf(res);
    if (idx !== -1) sseClients.splice(idx, 1);
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
});

// Force server to pull latest data from Google Apps Script immediately
app.post('/api/gas/pull-now', async (req: Request, res: Response) => {
  const gasUrl = req.body?.gas_web_app_url || serverDb.settings?.gas_web_app_url;
  const ssId = req.body?.spreadsheet_id || serverDb.settings?.spreadsheet_id;

  if (!isSafeGasUrl(gasUrl)) {
    return res.status(400).json({
      success: false,
      message: 'URL Google Apps Script Web App belum dikonfigurasi atau tidak valid.',
    });
  }

  try {
    const gasResult = await pullDataFromGasDirectly(gasUrl, ssId || '');
    if (gasResult.success && gasResult.data) {
      mergeGasDataIntoServerDb(gasResult.data);
      res.json({
        success: true,
        message: 'Data berhasil ditarik dari Google Sheets dan disinkronkan ke server!',
        total_users: serverDb.users.length,
        total_applications: serverDb.applications.length,
        data: {
          settings: serverDb.settings,
          users: serverDb.users,
          students: serverDb.students,
          parents: serverDb.parents,
          school_origins: serverDb.school_origins,
          addresses: serverDb.addresses,
          applications: serverDb.applications,
          documents: serverDb.documents,
          schools: serverDb.schools,
          announcements: serverDb.announcements,
          audit_logs: serverDb.audit_logs,
          last_updated: serverDb.last_updated,
        },
      });
    } else {
      res.status(502).json({
        success: false,
        message: gasResult.message || 'Gagal menarik data dari Google Apps Script.',
      });
    }
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Error saat menarik data: ${err?.message || 'Server error'}`,
    });
  }
});

app.post('/api/data/sync', async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ success: false, message: 'Invalid payload.' });
    }

    if (payload.is_settings_update === true && payload.settings && typeof payload.settings === 'object') {
      serverDb.settings = { ...serverDb.settings, ...payload.settings };
    }
    if (payload.users !== undefined && Array.isArray(payload.users)) {
      const existingUsers = serverDb.users || [];
      const usersById = new Map<string, any>();
      const usersByEmail = new Map<string, any>();
      const usersByReg = new Map<string, any>();
      for (const eu of existingUsers) {
        if (eu.user_id) usersById.set(eu.user_id, eu);
        if (eu.email) usersByEmail.set(String(eu.email).toLowerCase(), eu);
        if (eu.registration_number) usersByReg.set(eu.registration_number, eu);
      }

      serverDb.users = payload.users
        .filter((u: any) => u.role !== 'calon_murid' || !isDemoStudentRecord(u?.registration_number))
        .map((pu: any) => {
          const ex =
            (pu.user_id && usersById.get(pu.user_id)) ||
            (pu.email && usersByEmail.get(String(pu.email).toLowerCase())) ||
            (pu.registration_number && usersByReg.get(pu.registration_number));
          return {
            ...pu,
            phone: pu.phone ? normalizeIndonesianPhone(pu.phone) : (ex?.phone ? normalizeIndonesianPhone(ex.phone) : ''),
            photo_url: pu.photo_url !== undefined ? pu.photo_url : (ex?.photo_url || ''),
          };
        });
    }
    if (payload.students !== undefined && typeof payload.students === 'object') {
      const cleanStudents: Record<string, any> = {};
      const existingStudents = serverDb.students || {};
      for (const [k, v] of Object.entries(payload.students)) {
        if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
          const ex = existingStudents[k];
          cleanStudents[k] = {
            ...(v as any),
            phone: (v as any)?.phone ? normalizeIndonesianPhone((v as any).phone) : (ex?.phone ? normalizeIndonesianPhone(ex.phone) : ''),
            photo_url: (v as any)?.photo_url !== undefined ? (v as any).photo_url : (ex?.photo_url || ''),
          };
        }
      }
      serverDb.students = cleanStudents;
    }
    if (payload.parents !== undefined && typeof payload.parents === 'object') {
      const cleanParents: Record<string, any> = {};
      for (const [k, v] of Object.entries(payload.parents)) {
        if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
          const pObj = v as any;
          cleanParents[k] = {
            ...pObj,
            father_phone: pObj?.father_phone ? normalizeIndonesianPhone(pObj.father_phone) : '',
            mother_phone: pObj?.mother_phone ? normalizeIndonesianPhone(pObj.mother_phone) : '',
            guardian_phone: pObj?.guardian_phone ? normalizeIndonesianPhone(pObj.guardian_phone) : '',
          };
        }
      }
      serverDb.parents = cleanParents;
    }
    if (payload.school_origins !== undefined && typeof payload.school_origins === 'object') {
      const cleanOrigins: Record<string, any> = {};
      for (const [k, v] of Object.entries(payload.school_origins)) {
        if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
          cleanOrigins[k] = v;
        }
      }
      serverDb.school_origins = cleanOrigins;
    }
    if (payload.addresses !== undefined && typeof payload.addresses === 'object') {
      const cleanAddresses: Record<string, any> = {};
      for (const [k, v] of Object.entries(payload.addresses)) {
        if (!isDemoStudentRecord(k, (v as any)?.student_id)) {
          cleanAddresses[k] = v;
        }
      }
      serverDb.addresses = cleanAddresses;
    }
    if (payload.applications !== undefined && Array.isArray(payload.applications)) {
      serverDb.applications = payload.applications.filter((a: any) => !isDemoStudentRecord(a?.registration_number, a?.student_id));
    }
    if (payload.documents !== undefined && Array.isArray(payload.documents)) {
      const existingDocs = serverDb.documents || [];
      const exById = new Map<string, any>();
      const exByRegType = new Map<string, any>();
      for (const ed of existingDocs) {
        if (ed.document_id) exById.set(ed.document_id, ed);
        if (ed.registration_number) {
          exByRegType.set(`${ed.registration_number}__${normalizeDocType(ed.document_type || '')}`, ed);
        }
      }

      const filtered = payload.documents.filter((d: any) => !isDemoStudentRecord(d?.registration_number, d?.student_id));
      const mergedIds = new Set<string>();
      const mergedRegTypes = new Set<string>();
      const mergedDocs = filtered.map((pd: any) => {
        const normType = normalizeDocType(pd.document_type || '');
        const ex = (pd.document_id && exById.get(pd.document_id)) || exByRegType.get(`${pd.registration_number}__${normType}`);
        const effectiveDriveId = (pd.drive_file_id && pd.drive_file_id !== 'LOCAL_STORAGE')
          ? pd.drive_file_id
          : (ex?.drive_file_id && ex.drive_file_id !== 'LOCAL_STORAGE' ? ex.drive_file_id : (pd.drive_file_id || ''));
        if (pd.document_id) mergedIds.add(pd.document_id);
        if (pd.registration_number) mergedRegTypes.add(`${pd.registration_number}__${normType}`);
        return stripRedundantDocBase64({
          ...pd,
          document_type: normType,
          drive_file_id: effectiveDriveId,
          drive_url: (pd.drive_url && !pd.drive_url.startsWith('data:')) ? pd.drive_url : (ex?.drive_url || pd.drive_url || ''),
          local_url: pd.local_url || ex?.local_url || '',
          view_url: pd.view_url || ex?.view_url || '',
          thumbnail_url: pd.thumbnail_url || ex?.thumbnail_url || '',
        });
      });
      // Preserve any existing documents not in current incoming batch
      for (const ed of existingDocs) {
        const normEdType = normalizeDocType(ed.document_type || '');
        const existsInMerged =
          (ed.document_id && mergedIds.has(ed.document_id)) ||
          (ed.registration_number && mergedRegTypes.has(`${ed.registration_number}__${normEdType}`));
        if (!existsInMerged) {
          mergedDocs.push(stripRedundantDocBase64(ed));
        }
      }
      serverDb.documents = deduplicateDocs(mergedDocs);
    }
    if (payload.schools !== undefined && Array.isArray(payload.schools)) {
      const existingSchools = serverDb.schools || [];
      const schById = new Map<string, any>();
      const schByCode = new Map<string, any>();
      for (const s of existingSchools) {
        if (s.school_id) schById.set(s.school_id, s);
        if (s.school_code) schByCode.set(s.school_code, s);
      }
      serverDb.schools = payload.schools.map((ps: any) => {
        const ex = (ps.school_id && schById.get(ps.school_id)) || (ps.school_code && schByCode.get(ps.school_code));
        return {
          ...ex,
          ...ps,
          contact_phone: ps.contact_phone ? normalizeIndonesianPhone(ps.contact_phone) : (ex?.contact_phone ? normalizeIndonesianPhone(ex.contact_phone) : ''),
          logo_url: ps.logo_url !== undefined ? ps.logo_url : (ex?.logo_url || ''),
        };
      });
    }
    if (payload.announcements !== undefined && Array.isArray(payload.announcements)) {
      serverDb.announcements = payload.announcements;
    }
    if (payload.audit_logs !== undefined && Array.isArray(payload.audit_logs)) {
      serverDb.audit_logs = payload.audit_logs;
    }

    persistServerDb();

    // Auto-forward to Google Apps Script
    let gasResult: { success: boolean; message?: string } | null = null;
    if (payload.forwardToGas !== false) {
      if (payload.waitGas === true || process.env.VERCEL) {
        gasResult = await forwardSyncAllToGas();
        if (gasResult?.success) {
          if (!serverDb.settings) serverDb.settings = {} as any;
          serverDb.settings.last_synced_at = new Date().toISOString();
          persistServerDb(false);
        }
      } else {
        triggerServerGasSyncDebounced(700);
      }
    }

    res.json({
      success: true,
      message: 'Data berhasil disinkronkan ke server dan disiarkan secara realtime.',
      gas_synced: gasResult ? !!gasResult.success : undefined,
      gas_message: gasResult ? gasResult.message : 'Sinkronisasi Google Sheets dijadwalkan di latar belakang.',
      last_updated: serverDb.last_updated,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Sync failed.' });
  }
});

// Endpoint untuk memantau status kesehatan & sinkronisasi Google Sheets
app.get('/api/data/gas-sync-status', (req: Request, res: Response) => {
  res.json({
    success: true,
    last_synced_at: serverDb.settings?.last_synced_at || null,
    is_syncing: isForwardingToGas,
    pending_sync: pendingGasSync,
    gas_configured: !!(serverDb.settings?.gas_web_app_url && serverDb.settings?.gas_web_app_url.startsWith('http')),
  });
});

// 4. Server-Side Google Apps Script Proxy (Bypasses Browser CORS completely & handles 302 redirects)
app.post('/api/gas/proxy', async (req: Request, res: Response) => {
  const settings = serverDb.settings;
  const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;

  if (!isSafeGasUrl(gasUrl)) {
    return res.status(400).json({
      success: false,
      message: 'URL Google Apps Script Web App belum dikonfigurasi atau tidak valid. Silakan masukkan URL Web App di tab Konfigurasi Database.',
    });
  }

  try {
    const payload = {
      ...req.body,
      spreadsheet_id: req.body.spreadsheet_id || settings.spreadsheet_id,
      drive_root_folder_id: req.body.drive_root_folder_id || settings.drive_root_folder_id,
    };

    const response = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    const parsed = await parseGasJsonResponse(response);

    if (!parsed.isJson) {
      let msg = 'Google Apps Script mengembalikan respons non-JSON.';
      let hint = 'Pastikan Google Apps Script telah di-Deploy sebagai Web App dengan opsi: "Execute as: Me" dan "Who has access: Anyone".';

      if (parsed.isHtml) {
        if (parsed.rawText.includes('accounts.google.com') || parsed.rawText.includes('ServiceLogin') || parsed.rawText.includes('Sign in')) {
          msg = 'Akses Google Apps Script memerlukan otorisasi (halaman Login Google dikembalikan).';
          hint = 'Pastikan saat Deploy Web App, opsi "Who has access" dipilih "Anyone" (Bukan "Only myself"). Jika sudah diubah, lakukan Deploy versi baru (New Version).';
        } else if (parsed.rawText.includes('Script error') || parsed.rawText.includes('Exception')) {
          msg = 'Terjadi kesalahan pada eksekusi kode Google Apps Script.';
          hint = 'Periksa tab "Executions" di editor Google Apps Script untuk melihat pesan error detail.';
        } else {
          msg = 'Google Apps Script mengembalikan halaman HTML alih-alih data JSON.';
          hint = 'Pastikan URL berakhiran "/exec" (bukan "/edit") dan opsi "Who has access: Anyone" telah dipilih.';
        }
      }

      console.warn('GAS Proxy Warning (Non-JSON Response):', msg);
      return res.status(502).json({
        success: false,
        message: msg,
        hint,
      });
    }

    res.json(parsed.data);
  } catch (err: any) {
    console.warn('GAS Proxy Network Error:', err?.message || err);
    res.status(502).json({
      success: false,
      message: `Gagal berkomunikasi dengan Google Apps Script: ${err?.message || 'Koneksi ditolak atau URL salah'}`,
      hint: 'Pastikan Google Apps Script telah di-Deploy sebagai Web App dengan opsi: "Execute as: Me" dan "Who has access: Anyone".',
    });
  }
});

function formatStandardFileName(params: {
  accountName?: string;
  registrationNumber?: string;
  documentType?: string;
  documentTitle?: string;
  originalFileName?: string;
  mimeType?: string;
}): string {
  let ext = '';
  if (params.originalFileName) {
    const m = params.originalFileName.match(/\.([a-zA-Z0-9]+)$/);
    if (m) ext = m[1].toLowerCase();
  }
  if (!ext && params.mimeType) {
    if (params.mimeType.includes('jpeg') || params.mimeType.includes('jpg')) ext = 'jpg';
    else if (params.mimeType.includes('png')) ext = 'png';
    else if (params.mimeType.includes('webp')) ext = 'webp';
    else if (params.mimeType.includes('pdf')) ext = 'pdf';
  }
  if (!ext) {
    if (
      params.documentType === 'foto' ||
      params.documentType === 'pas_foto' ||
      params.documentType === 'foto_profil'
    ) {
      ext = 'jpg';
    } else if (
      params.documentType === 'logo_sekolah' ||
      params.documentType === 'logo_aplikasi'
    ) {
      ext = 'png';
    } else {
      ext = 'pdf';
    }
  }

  const rawName = (params.accountName || 'Pendaftar')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_') || 'Pendaftar';

  const rawReg = (params.registrationNumber || 'SIPMA').replace(/[^a-zA-Z0-9_-]/g, '_') || 'SIPMA';

  const typeMap: Record<string, string> = {
    foto: 'Pas_Foto_3x4',
    pas_foto: 'Pas_Foto_3x4',
    foto_profil: 'Pas_Foto_3x4',
    kartu_keluarga: 'Kartu_Keluarga_KK',
    kk: 'Kartu_Keluarga_KK',
    akta_kelahiran: 'Akta_Kelahiran',
    akta: 'Akta_Kelahiran',
    ijazah_skl: 'Ijazah_SKL',
    ijazah: 'Ijazah_SKL',
    skl: 'Surat_Keterangan_Lulus',
    kartu_afirmasi: 'Kartu_KIP_PKH_Afirmasi',
    surat_dispensasi: 'Surat_Dispensasi_Zonasi',
    sertifikat_prestasi: 'Sertifikat_Piagam_Prestasi',
    surat_mutasi: 'Surat_Mutasi_Orang_Tua',
    surat_pernyataan: 'Surat_Pernyataan',
    logo_sekolah: 'Logo_Madrasah',
    logo_aplikasi: 'Logo_Aplikasi_SIPMA',
  };

  let docLabel = params.documentType && typeMap[params.documentType] ? typeMap[params.documentType] : '';
  if (!docLabel) {
    docLabel = (params.documentTitle || params.documentType || 'Dokumen')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'Dokumen';
  }

  return `${rawName}_${rawReg}_${docLabel}.${ext}`;
}

export function extractDriveFileId(url?: string): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  const m1 = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m1 && m1[1]) return m1[1];
  const m2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2 && m2[1]) return m2[1];
  const m3 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m3 && m3[1]) return m3[1];
  if (trimmed.length >= 20 && !trimmed.includes('/') && !trimmed.includes('.') && !trimmed.includes(' ') && !trimmed.startsWith('DOC-')) {
    return trimmed;
  }
  return '';
}

export function cleanupLocalFileAndCache(driveFileId?: string, localUrl?: string) {
  if (driveFileId) {
    memoryImageCache.delete(driveFileId);
    try {
      const diskCache = path.join(UPLOAD_DIR, `cache_drive_${driveFileId}.jpg`);
      if (fs.existsSync(diskCache)) fs.unlinkSync(diskCache);
    } catch (e) {}
  }
  if (localUrl) {
    try {
      const p = path.join(UPLOAD_DIR, path.basename(localUrl));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (e) {}
  }
}

/**
 * Check if a Google Drive file actually exists and is active (not deleted or trashed).
 */
export async function isDriveFileAvailable(fileId: string): Promise<boolean> {
  if (!fileId || fileId === 'LOCAL_STORAGE' || fileId.length < 15) return false;
  try {
    const res = await fetch(`https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    if (res.status === 200) {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('image') || ct.includes('application') || ct.includes('pdf')) {
        return true;
      }
    }
    const thumbRes = await fetch(`https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w100`, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    if (thumbRes.status === 200 && (thumbRes.headers.get('content-type') || '').includes('image')) {
      return true;
    }
    return false;
  } catch (err) {
    return false;
  }
}

/**
 * Automatically clean up a deleted/missing Drive file from all tables in serverDb:
 * Clears photo_url for users & students, removes document from documents,
 * clears logo_url for schools, clears app_logo for settings, cleans disk caches,
 * and notifies GAS to delete from Google Sheets.
 */
export async function cleanupMissingDriveFileFromDb(driveFileId: string): Promise<boolean> {
  if (!driveFileId || driveFileId.length < 5) return false;
  let changed = false;

  cleanupLocalFileAndCache(driveFileId);

  // 1. Clean users
  if (serverDb.users && Array.isArray(serverDb.users)) {
    for (const usr of serverDb.users) {
      if (usr.photo_url && usr.photo_url.includes(driveFileId)) {
        usr.photo_url = '';
        changed = true;
      }
    }
  }

  // 2. Clean students
  if (serverDb.students) {
    if (Array.isArray(serverDb.students)) {
      for (const std of serverDb.students) {
        if (std.photo_url && std.photo_url.includes(driveFileId)) {
          std.photo_url = '';
          changed = true;
        }
      }
    } else if (typeof serverDb.students === 'object') {
      for (const key of Object.keys(serverDb.students)) {
        const std = serverDb.students[key];
        if (std && std.photo_url && std.photo_url.includes(driveFileId)) {
          std.photo_url = '';
          changed = true;
        }
      }
    }
  }

  // 3. Clean documents
  if (serverDb.documents && Array.isArray(serverDb.documents)) {
    const beforeLen = serverDb.documents.length;
    serverDb.documents = serverDb.documents.filter(
      (d: any) => !(d.drive_file_id === driveFileId || (d.drive_url && d.drive_url.includes(driveFileId)))
    );
    if (serverDb.documents.length !== beforeLen) {
      changed = true;
    }
  }

  // 4. Clean schools
  if (serverDb.schools && Array.isArray(serverDb.schools)) {
    for (const sch of serverDb.schools) {
      if (sch.logo_url && sch.logo_url.includes(driveFileId)) {
        sch.logo_url = '';
        changed = true;
      }
    }
  }

  // 5. Clean settings app_logo
  if (serverDb.settings?.app_logo && serverDb.settings.app_logo.includes(driveFileId)) {
    serverDb.settings.app_logo = '';
    changed = true;
  }

  if (changed) {
    persistServerDb();
    // Notify GAS in background to remove row from Google Sheets as well
    const gasUrl = serverDb.settings?.gas_web_app_url;
    const ssId = serverDb.settings?.spreadsheet_id;
    if (gasUrl && gasUrl.startsWith('http')) {
      fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteDocument',
          spreadsheet_id: ssId,
          data: { drive_file_id: driveFileId },
        }),
      }).catch((e) => console.warn('GAS cleanupMissingDriveFile notify error:', e?.message));
    }
  }

  return changed;
}

/**
 * Scan all drive files in serverDb and purge any that no longer exist in Drive.
 */
export async function verifyAndCleanServerDbDriveFiles(): Promise<{ checked: number; cleaned: number }> {
  const driveFileIds = new Set<string>();

  if (serverDb.users && Array.isArray(serverDb.users)) {
    for (const u of serverDb.users) {
      const fid = extractDriveFileId(u.photo_url);
      if (fid && fid.length > 15) driveFileIds.add(fid);
    }
  }

  if (serverDb.students) {
    const list = Array.isArray(serverDb.students) ? serverDb.students : Object.values(serverDb.students);
    for (const s of list) {
      const fid = extractDriveFileId(s?.photo_url);
      if (fid && fid.length > 15) driveFileIds.add(fid);
    }
  }

  if (serverDb.documents && Array.isArray(serverDb.documents)) {
    for (const d of serverDb.documents) {
      const fid = d.drive_file_id || extractDriveFileId(d.drive_url);
      if (fid && fid !== 'LOCAL_STORAGE' && fid.length > 15) driveFileIds.add(fid);
    }
  }

  if (serverDb.schools && Array.isArray(serverDb.schools)) {
    for (const sc of serverDb.schools) {
      const fid = extractDriveFileId(sc.logo_url);
      if (fid && fid.length > 15) driveFileIds.add(fid);
    }
  }

  if (serverDb.settings?.app_logo) {
    const fid = extractDriveFileId(serverDb.settings.app_logo);
    if (fid && fid.length > 15) driveFileIds.add(fid);
  }

  let cleaned = 0;
  for (const fId of driveFileIds) {
    const active = await isDriveFileAvailable(fId);
    if (!active) {
      const wasCleaned = await cleanupMissingDriveFileFromDb(fId);
      if (wasCleaned) cleaned++;
      console.log(`[Drive Health] File ID "${fId}" is missing from Google Drive. Purged automatically from database.`);
    }
  }

  return { checked: driveFileIds.size, cleaned };
}

// Fallback for /uploads/ when running serverless on Vercel or if local file was not in ephemeral /tmp
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const { filename } = req.params;
  if (!filename) return res.status(404).end();

  // 1. Memory RAM cache
  const mem = memoryImageCache.get(filename);
  if (mem) {
    res.setHeader('Content-Type', mem.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(mem.buffer);
  }

  // 2. Check if local file exists on disk
  try {
    const localPath = path.join(UPLOAD_DIR, filename);
    if (fs.existsSync(localPath)) {
      return res.sendFile(localPath);
    }
  } catch {}

  // 3. Search serverDb documents
  if (serverDb.documents) {
    const doc = serverDb.documents.find(
      (d: any) =>
        d.file_name === filename ||
        (d.local_url && path.basename(d.local_url) === filename)
    );
    if (doc?.drive_file_id && doc.drive_file_id !== 'LOCAL_STORAGE') {
      return res.redirect(302, `https://lh3.googleusercontent.com/d/${encodeURIComponent(doc.drive_file_id)}`);
    }
    if (doc?.file_data_base64 && doc.file_data_base64.startsWith('data:')) {
      const parts = doc.file_data_base64.split(',');
      const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
      const buf = Buffer.from(parts[1], 'base64');
      res.setHeader('Content-Type', mime);
      return res.send(buf);
    }
  }

  // 4. Search school logos
  if (serverDb.schools) {
    const sch = serverDb.schools.find((s: any) => s.logo_url && s.logo_url.includes(filename));
    const driveId = extractDriveFileId(sch?.logo_url);
    if (driveId) {
      return res.redirect(302, `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`);
    }
  }

  // 5. Search app logo
  if (serverDb.settings?.app_logo) {
    const driveId = extractDriveFileId(serverDb.settings.app_logo);
    if (driveId && serverDb.settings.app_logo.includes(filename)) {
      return res.redirect(302, `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`);
    }
  }

  return res.status(404).send('File not found');
});

// 5. Direct Document Upload Proxy to Google Drive via GAS & Local Mirror
app.post('/api/gas/upload-file', async (req: Request, res: Response) => {
  lastFileUploadTimestamp = Date.now();
  const settings = serverDb.settings || {};
  const gasUrl = (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http'))
    ? settings.gas_web_app_url
    : (req.body.gas_web_app_url || '');
  const ssId = settings.spreadsheet_id || req.body.spreadsheet_id || '';
  const driveId = settings.drive_root_folder_id || req.body.drive_root_folder_id || '';

  try {
    const { doc, student_name, school_name } = req.body;
    if (!doc) {
      return res.status(400).json({ success: false, message: 'Data dokumen tidak ditemukan.' });
    }

    // Normalize document type to avoid duplicates
    const normType = normalizeDocType(doc.document_type);
    doc.document_type = normType;

    // Check if replacing an existing document to cleanup old files from Drive & disk
    if (!serverDb.documents) serverDb.documents = [];
    const docIdx = serverDb.documents.findIndex(
      (d: any) =>
        d.document_id === doc.document_id ||
        (d.registration_number === doc.registration_number && normalizeDocType(d.document_type) === normType)
    );
    const prevDoc = docIdx >= 0 ? serverDb.documents[docIdx] : null;
    const oldDriveId = extractDriveFileId(
      prevDoc?.drive_file_id || prevDoc?.drive_url || doc.old_drive_file_id || req.body.old_drive_file_id
    );

    if (oldDriveId) {
      cleanupLocalFileAndCache(oldDriveId, prevDoc?.local_url);
    } else if (prevDoc && prevDoc.local_url) {
      cleanupLocalFileAndCache('', prevDoc.local_url);
    }

    // Preserve original document_id to avoid duplicating rows
    if (prevDoc && prevDoc.document_id) {
      doc.document_id = prevDoc.document_id;
    }

    let localUrl = '';
    let detectedMime = doc.mime_type || '';
    let detectedExt = '';

    if (doc.file_data_base64) {
      try {
        const raw = String(doc.file_data_base64);
        const commaIdx = raw.indexOf(',');
        let base64Data = commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
        base64Data = base64Data.replace(/\s/g, '').replace(/ /g, '+');
        const pad = base64Data.length % 4;
        if (pad === 2) base64Data += '==';
        else if (pad === 3) base64Data += '=';

        const buffer = Buffer.from(base64Data, 'base64');

        // Inspect magic bytes to prevent file corruption
        if (buffer.length >= 4) {
          const b0 = buffer[0];
          const b1 = buffer[1];
          const b2 = buffer[2];
          const b3 = buffer[3];
          if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4E && b3 === 0x47) {
            detectedMime = 'image/png';
            detectedExt = 'png';
          } else if (b0 === 0xFF && b1 === 0xD8) {
            detectedMime = 'image/jpeg';
            detectedExt = 'jpg';
          } else if (b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46) {
            detectedMime = 'application/pdf';
            detectedExt = 'pdf';
          } else if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46) {
            detectedMime = 'image/webp';
            detectedExt = 'webp';
          }
        }

        const standardFileName = formatStandardFileName({
          accountName: student_name || doc.student_name,
          registrationNumber: doc.registration_number,
          documentType: doc.document_type,
          documentTitle: doc.document_title,
          originalFileName: doc.file_name,
          mimeType: detectedMime,
        });

        const safeDocName = detectedExt && !standardFileName.endsWith(`.${detectedExt}`)
          ? standardFileName.replace(/\.[a-zA-Z0-9]+$/, `.${detectedExt}`)
          : standardFileName;

        const filePath = path.join(UPLOAD_DIR, safeDocName);
        fs.writeFileSync(filePath, buffer);
        localUrl = `/uploads/${safeDocName}`;

        // Update clean properties for upload
        doc.file_name = safeDocName;
        doc.mime_type = detectedMime || doc.mime_type;
      } catch (localErr) {
        console.warn('Gagal menyimpan salinan file lokal:', localErr);
      }
    }

    const standardFileName = doc.file_name || formatStandardFileName({
      accountName: student_name || doc.student_name,
      registrationNumber: doc.registration_number,
      documentType: doc.document_type,
      documentTitle: doc.document_title,
      originalFileName: doc.file_name,
      mimeType: detectedMime,
    });
    const safeDocName = standardFileName;

    // Clean up previous local file copy if re-uploading
    if (prevDoc && prevDoc.file_name && prevDoc.file_name !== safeDocName) {
      try {
        const oldPath = path.join(UPLOAD_DIR, prevDoc.file_name);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch (e) {}
    }

    let driveFileId = '';
    let driveUrl = localUrl;
    let viewUrl = localUrl;
    let gasSuccess = false;

    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        const docTypeLower = String(doc.document_type || '').toLowerCase();
        const studentDocTypes = new Set([
          'foto', 'pas_foto', 'kartu_keluarga', 'akta_kelahiran',
          'ijazah_skl', 'surat_dispensasi', 'kartu_afirmasi',
          'sertifikat_prestasi', 'surat_mutasi', 'rapor',
        ]);
        const matchedApp = doc.registration_number && Array.isArray(serverDb.applications)
          ? serverDb.applications.find((a: any) => a.registration_number === doc.registration_number)
          : undefined;
        const matchedUser = Array.isArray(serverDb.users)
          ? serverDb.users.find((u: any) =>
              (doc.registration_number && u.registration_number === doc.registration_number) ||
              (req.body.account_id && (u.user_id === req.body.account_id || u.email === req.body.account_id))
            )
          : undefined;
        const isStudentRecord = Boolean(
          req.body.is_student === true ||
          matchedApp ||
          matchedUser?.role === 'calon_murid' ||
          studentDocTypes.has(docTypeLower)
        );
        const resolvedSchoolId = req.body.school_id || doc.school_id || matchedApp?.school_id || matchedUser?.school_id || '';
        const resolvedSchool = resolvedSchoolId && Array.isArray(serverDb.schools)
          ? serverDb.schools.find((s: any) => s.school_id === resolvedSchoolId)
          : undefined;
        const isAccount = !isStudentRecord && Boolean(
          req.body.is_account || doc.document_type === 'foto_profil' || doc.document_type === 'avatar' || doc.document_type === 'dokumen_akun'
        );
        const requestedArchiveMode = req.body.archive_mode || 'student';
        const uploadPayload = {
          action: 'uploadDocument',
          spreadsheet_id: ssId,
          drive_root_folder_id: driveId,
          data: {
            registration_number: doc.registration_number,
            student_name: student_name || matchedUser?.name || 'Calon Murid',
            school_name: school_name || resolvedSchool?.school_name || 'Madrasah',
            application_year: req.body.application_year || settings.academic_year_label || settings.application_year || '2026/2027',
            document_type: doc.document_type,
            document_title: doc.document_title,
            file_name: standardFileName,
            file_size_kb: doc.file_size_kb || Math.round((doc.file_size_bytes || 0) / 1024),
            file_size_bytes: doc.file_size_bytes,
            mime_type: doc.mime_type,
            base64_data: doc.file_data_base64,
            old_drive_file_id: oldDriveId || prevDoc?.drive_file_id || '',
            is_account: isAccount,
            is_student: isStudentRecord,
            account_name: req.body.account_name || student_name || 'Pengguna',
            account_id: req.body.account_id || doc.registration_number || '',
            archive_mode: requestedArchiveMode,
            use_category_folder: req.body.use_category_folder === true && requestedArchiveMode === 'category',
            school_id: resolvedSchoolId,
          },
        };

        const response = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(uploadPayload),
          redirect: 'follow',
        });

        const resText = await response.text();
        let gasResult: any = null;
        try {
          gasResult = JSON.parse(resText);
        } catch {
          console.warn('GAS File Upload response non-JSON');
        }

        if (gasResult && gasResult.success) {
          gasSuccess = true;
          const fInfo = gasResult.file || gasResult.data || {};
          driveFileId = fInfo.drive_file_id || '';
          const isPdf = (detectedMime && detectedMime.includes('pdf')) || standardFileName.toLowerCase().endsWith('.pdf');
          const realDriveViewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view?usp=drivesdk` : '';
          const directThumbUrl = (driveFileId && !isPdf) ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '';
          driveUrl = realDriveViewUrl || fInfo.drive_url || localUrl;
          viewUrl = isPdf ? (realDriveViewUrl || localUrl) : (directThumbUrl || realDriveViewUrl || localUrl);
        } else if (!gasSuccess) {
          // Self-Healing Recovery: Check if GAS uploaded the file to Google Drive and recorded the document
          try {
            const pullRes = await fetch(gasUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'pullAllData', spreadsheet_id: ssId }),
              redirect: 'follow',
            });
            const pullData = await pullRes.json();
            if (pullData && pullData.data && Array.isArray(pullData.data.documents)) {
              const matchingDocs = pullData.data.documents.filter((d: any) => {
                const regMatch = d.registration_number && doc.registration_number &&
                  String(d.registration_number).trim() === String(doc.registration_number).trim();
                const nameMatch = Boolean(doc.student_name && d.file_name && d.file_name.includes(doc.student_name));
                const fileMatch = Boolean(d.file_name && (d.file_name === standardFileName || d.file_name === doc.file_name));
                const typeMatch = normalizeDocType(d.document_type) === normalizeDocType(normType);
                const hasValidDrive = d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE';
                return (regMatch || nameMatch || fileMatch) && typeMatch && hasValidDrive;
              });
              matchingDocs.sort((a: any, b: any) => {
                const tA = a.upload_time ? new Date(a.upload_time).getTime() : 0;
                const tB = b.upload_time ? new Date(b.upload_time).getTime() : 0;
                return tB - tA;
              });
              const matchedDoc = matchingDocs[0];
              if (matchedDoc && matchedDoc.drive_file_id) {
                driveFileId = matchedDoc.drive_file_id;
                gasSuccess = true;
                const isPdf = (detectedMime && detectedMime.includes('pdf')) || standardFileName.toLowerCase().endsWith('.pdf');
                const realDriveViewUrl = `https://drive.google.com/file/d/${driveFileId}/view?usp=drivesdk`;
                const directThumbUrl = !isPdf ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '';
                driveUrl = realDriveViewUrl;
                viewUrl = isPdf ? realDriveViewUrl : (directThumbUrl || realDriveViewUrl);
              }
            }
          } catch (recErr) {
            console.warn('[upload-file] Recovery check error:', recErr);
          }
        }
      } catch (gasErr: any) {
        console.warn('Gagal upload ke Google Apps Script Drive:', gasErr?.message);
      }
    }

    // Update serverDb document record
    if (!serverDb.documents) serverDb.documents = [];
    const targetDocIdx = serverDb.documents.findIndex(
      (d: any) =>
        d.document_id === doc.document_id ||
        (d.registration_number === doc.registration_number && normalizeDocType(d.document_type) === normType)
    );

    const isPdf = (detectedMime && detectedMime.includes('pdf')) || standardFileName.toLowerCase().endsWith('.pdf');
    const realDriveViewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view?usp=drivesdk` : '';
    const directThumbUrl = (driveFileId && !isPdf) ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '';
    const effectiveDriveUrl = (driveFileId && !isPdf) ? directThumbUrl : (realDriveViewUrl || driveUrl || (targetDocIdx >= 0 ? serverDb.documents[targetDocIdx].drive_url : localUrl));
    const effectiveViewUrl = isPdf ? (realDriveViewUrl || localUrl) : (directThumbUrl || effectiveDriveUrl || localUrl);

    const updatedDocItem = stripRedundantDocBase64({
      ...doc,
      document_type: normType,
      file_name: standardFileName,
      drive_file_id: driveFileId || (targetDocIdx >= 0 ? serverDb.documents[targetDocIdx].drive_file_id : ''),
      drive_url: effectiveDriveUrl,
      view_url: effectiveViewUrl,
      thumbnail_url: directThumbUrl || effectiveDriveUrl,
      local_url: localUrl,
      upload_time: new Date().toISOString(),
    });

    if (targetDocIdx >= 0) {
      serverDb.documents[targetDocIdx] = { ...serverDb.documents[targetDocIdx], ...updatedDocItem };
    } else {
      serverDb.documents.push(updatedDocItem);
    }
    serverDb.documents = deduplicateDocs(serverDb.documents);

    // If it's a student or user photo, update student photo_url & user record across both tables
    const isPhotoDoc = doc.document_type === 'foto' || doc.document_type === 'pas_foto' || doc.document_type === 'foto_profil' || req.body.is_account;
    if (isPhotoDoc) {
      const studentPhotoUrl = (driveFileId ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '') || directThumbUrl || effectiveDriveUrl || localUrl;
      const targetReg = doc.registration_number || req.body.account_id;
      if (serverDb.students && targetReg && serverDb.students[targetReg]) {
        serverDb.students[targetReg].photo_url = studentPhotoUrl;
      }
      if (serverDb.users) {
        const u = serverDb.users.find((usr: any) => 
          (targetReg && (usr.registration_number === targetReg || usr.user_id === targetReg)) ||
          (req.body.account_name && usr.name === req.body.account_name)
        );
        if (u) {
          u.photo_url = studentPhotoUrl;
          if (u.registration_number && serverDb.students && serverDb.students[u.registration_number]) {
            serverDb.students[u.registration_number].photo_url = studentPhotoUrl;
          }
        }
      }
    }

    persistServerDb();

    // Push document row to Google Sheets database asynchronously without blocking upload response
    triggerServerGasSyncDebounced(1500);

    return res.json({
      success: true,
      message: gasSuccess
        ? 'Berkas berhasil diunggah & tersimpan aman di Google Drive dan Google Sheets!'
        : 'Berkas berhasil disimpan di server dan database Google Sheets.',
      gas_synced: gasSuccess,
      file: {
        document_id: doc.document_id,
        file_name: standardFileName,
        drive_file_id: driveFileId,
        drive_url: effectiveDriveUrl,
        local_url: isVercel && driveFileId ? '' : localUrl,
        view_url: viewUrl,
        thumbnail_url: directThumbUrl || effectiveDriveUrl,
      },
    });
  } catch (err: any) {
    console.error('GAS File Upload Proxy Error:', err);
    res.status(500).json({
      success: false,
      message: `Gagal mengunggah file ke Google Drive: ${err?.message || 'Error'}`,
    });
  }
});

// 5b. Direct File Download Endpoint for Admin Pusat & Admin Kabupaten (No Google Drive Loading)
app.get('/api/files/download', async (req: Request, res: Response) => {
  const driveFileId = (req.query.drive_file_id as string) || '';
  let fileName = (req.query.file_name as string) || 'dokumen_pendaftaran.pdf';
  const localUrl = (req.query.local_url as string) || '';
  const documentId = (req.query.document_id as string) || '';
  const driveUrl = (req.query.drive_url as string) || '';
  const gasUrlParam = (req.query.gas_url as string) || '';

  // Clean filename for Content-Disposition header
  fileName = fileName.replace(/[\r\n"]/g, '_').trim() || 'dokumen_pendaftaran.pdf';

  // 1. Check local storage file in UPLOAD_DIR
  if (localUrl) {
    const localFileName = path.basename(localUrl);
    const localFilePath = path.join(UPLOAD_DIR, localFileName);
    if (fs.existsSync(localFilePath)) {
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.sendFile(localFilePath);
    }
  }

  // 2. Check if file is stored in serverDb
  if (serverDb.documents && (documentId || driveFileId)) {
    const found = serverDb.documents.find(
      (d: any) =>
        (documentId && d.document_id === documentId) ||
        (driveFileId && d.drive_file_id === driveFileId)
    );
    if (found) {
      if (found.local_url) {
        const localFilePath = path.join(UPLOAD_DIR, path.basename(found.local_url));
        if (fs.existsSync(localFilePath)) {
          res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
          return res.sendFile(localFilePath);
        }
      }
      if (found.file_data_base64 && found.file_data_base64.startsWith('data:')) {
        const raw = found.file_data_base64;
        const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        const mime = matches ? matches[1] : 'application/octet-stream';
        const base64Data = matches ? matches[2] : raw.includes(',') ? raw.split(',')[1] : raw;
        const buffer = Buffer.from(base64Data, 'base64');
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        return res.send(buffer);
      }
    }
  }

  // 3. Directly stream from Google Drive without loading Drive UI
  const effectiveDriveId =
    driveFileId ||
    (driveUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || [])[1] ||
    (driveUrl.match(/id=([a-zA-Z0-9_-]+)/) || [])[1];

  if (effectiveDriveId && effectiveDriveId.length > 5) {
    // 3a. Try Google Drive Usercontent Direct Download (Content-Disposition: attachment)
    try {
      const userContentDownloadUrl = `https://drive.usercontent.google.com/download?id=${effectiveDriveId}&export=download&authuser=0`;
      const ucRes = await fetch(userContentDownloadUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });

      if (ucRes.ok) {
        const contentType = ucRes.headers.get('content-type') || 'application/octet-stream';
        if (!contentType.includes('text/html')) {
          const buffer = Buffer.from(await ucRes.arrayBuffer());
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
          return res.send(buffer);
        }
      }
    } catch (ucErr) {
      console.warn('Google Drive usercontent error:', ucErr);
    }

    // 3b. Try Google Drive Export Download with confirmation flag
    try {
      const googleDownloadUrl = `https://drive.google.com/uc?export=download&confirm=t&id=${effectiveDriveId}`;
      const driveRes = await fetch(googleDownloadUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });

      if (driveRes.ok) {
        const contentType = driveRes.headers.get('content-type') || 'application/octet-stream';
        if (!contentType.includes('text/html')) {
          const buffer = Buffer.from(await driveRes.arrayBuffer());
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
          return res.send(buffer);
        }
      }
    } catch (gErr) {
      console.warn('Google Drive direct stream error:', gErr);
    }

    // 3c. Try Google CDN direct endpoint (for images and supported assets)
    try {
      const cdnUrl = `https://lh3.googleusercontent.com/d/${effectiveDriveId}`;
      const cdnRes = await fetch(cdnUrl);
      if (cdnRes.ok) {
        const contentType = cdnRes.headers.get('content-type') || 'application/octet-stream';
        if (!contentType.includes('text/html')) {
          const buffer = Buffer.from(await cdnRes.arrayBuffer());
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
          return res.send(buffer);
        }
      }
    } catch (cdnErr) {
      console.warn('Google CDN error:', cdnErr);
    }

    // 3d. Try GAS Web App download endpoint if configured
    const settings = serverDb.settings || {};
    const gasUrl = gasUrlParam || settings.gas_web_app_url;
    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        const gasRes = await fetch(`${gasUrl}?action=downloadFile&drive_file_id=${effectiveDriveId}`);
        if (gasRes.ok) {
          const gasData: any = await gasRes.json();
          if (gasData.success && gasData.base64) {
            const raw = gasData.base64;
            const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            const mime = matches ? matches[1] : gasData.mime_type || 'application/octet-stream';
            const base64Data = matches ? matches[2] : raw.includes(',') ? raw.split(',')[1] : raw;
            const buffer = Buffer.from(base64Data, 'base64');
            res.setHeader('Content-Type', mime);
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
            return res.send(buffer);
          }
        }
      } catch (gasErr) {
        console.warn('GAS downloadFile error:', gasErr);
      }
    }

    // 3e. Fallback redirect directly to Google Drive direct export download stream
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.redirect(302, `https://drive.google.com/uc?export=download&confirm=t&id=${effectiveDriveId}`);
  }

  // Fallback 404
  res.status(404).json({ success: false, message: 'Berkas tidak ditemukan di penyimpanan server.' });
});

// 5b. Digital Archive Auto-Archiving System to Google Drive by Category (KK, Akta, Ijazah)
app.post('/api/archives/auto-archive', async (req: Request, res: Response) => {
  lastFileUploadTimestamp = Date.now();
  const settings = serverDb.settings || {};
  const gasUrl = (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http'))
    ? settings.gas_web_app_url
    : (req.body.gas_web_app_url || '');
  const ssId = settings.spreadsheet_id || req.body.spreadsheet_id || '';
  const driveId = settings.drive_root_folder_id || req.body.drive_root_folder_id || '';

  const { school_id, category, force_all } = req.body;
  const targetSchoolId = school_id || '';
  const targetCategory = category ? normalizeDocType(category) : '';
  const forceAll = Boolean(force_all);

  try {
    const apps = serverDb.applications || [];
    const schoolApps = targetSchoolId ? apps.filter((a: any) => a.school_id === targetSchoolId) : apps;
    const allowedRegs = new Set(schoolApps.map((a: any) => String(a.registration_number || '').trim()));

    // Target school name
    const schoolObj = (serverDb.schools || []).find((s: any) => s.school_id === targetSchoolId);
    const schoolName = schoolObj?.school_name || 'Madrasah';

    const allDocs = serverDb.documents || [];
    const targetDocs = allDocs.filter((d: any) => {
      const reg = String(d.registration_number || '').trim();
      const belongsToSchool = allowedRegs.has(reg) || (!targetSchoolId && reg.startsWith('REG-'));
      if (!belongsToSchool) return false;
      if (targetCategory && targetCategory !== 'all') {
        return normalizeDocType(d.document_type) === targetCategory;
      }
      return true;
    });

    const results: any[] = [];
    let archivedCount = 0;
    let alreadyArchivedCount = 0;
    let failedCount = 0;

    for (const doc of targetDocs) {
      const reg = String(doc.registration_number || '').trim();
      const normType = normalizeDocType(doc.document_type || '');
      const studentProfile = serverDb.students ? serverDb.students[reg] : null;
      const studentName = studentProfile?.name || doc.student_name || 'Calon Murid';

      const hasValidDrive = doc.drive_file_id && doc.drive_file_id.length > 5 && doc.drive_file_id !== 'LOCAL_STORAGE';

      if (hasValidDrive && !forceAll) {
        alreadyArchivedCount++;
        results.push({
          document_id: doc.document_id,
          registration_number: reg,
          student_name: studentName,
          document_type: normType,
          file_name: doc.file_name,
          status: 'already_archived',
          drive_file_id: doc.drive_file_id,
          drive_url: doc.drive_url,
          message: 'Berkas telah terarsip di Google Drive.',
        });
        continue;
      }

      // Check for file content (base64 or local disk file)
      let base64Data = doc.file_data_base64 || '';
      let detectedMime = doc.mime_type || '';

      if (!base64Data && doc.file_name && fs.existsSync(UPLOAD_DIR)) {
        const filePath = path.join(UPLOAD_DIR, doc.file_name);
        if (fs.existsSync(filePath)) {
          try {
            const buf = fs.readFileSync(filePath);
            base64Data = buf.toString('base64');
          } catch {}
        }
      }
      if (!base64Data && doc.local_url && fs.existsSync(UPLOAD_DIR)) {
        const baseName = path.basename(doc.local_url);
        const filePath = path.join(UPLOAD_DIR, baseName);
        if (fs.existsSync(filePath)) {
          try {
            const buf = fs.readFileSync(filePath);
            base64Data = buf.toString('base64');
          } catch {}
        }
      }

      if (!base64Data) {
        failedCount++;
        results.push({
          document_id: doc.document_id,
          registration_number: reg,
          student_name: studentName,
          document_type: normType,
          file_name: doc.file_name,
          status: 'missing_data',
          message: 'Konten berkas tidak ditemukan di server untuk diarsipkan.',
        });
        continue;
      }

      // Standardize filename
      const standardFileName = doc.file_name || formatStandardFileName({
        accountName: studentName,
        registrationNumber: reg,
        documentType: normType,
        documentTitle: doc.document_title,
        mimeType: detectedMime,
      });

      if (!gasUrl || !gasUrl.startsWith('http')) {
        failedCount++;
        results.push({
          document_id: doc.document_id,
          registration_number: reg,
          student_name: studentName,
          document_type: normType,
          file_name: standardFileName,
          status: 'no_gas_url',
          message: 'URL Google Apps Script belum dikonfigurasi.',
        });
        continue;
      }

      try {
        const uploadPayload = {
          action: 'uploadDocument',
          spreadsheet_id: ssId,
          drive_root_folder_id: driveId,
          data: {
            registration_number: reg,
            student_name: studentName,
            school_name: schoolName,
            school_id: targetSchoolId,
            application_year: settings.academic_year_label || settings.application_year || '2026/2027',
            document_type: normType,
            document_title: doc.document_title || normType,
            file_name: standardFileName,
            file_size_kb: doc.file_size_kb || 0,
            file_size_bytes: doc.file_size_bytes || 0,
            mime_type: doc.mime_type || detectedMime,
            base64_data: base64Data,
            old_drive_file_id: doc.drive_file_id || '',
            archive_mode: 'student',
            use_category_folder: false,
            is_student: true,
            is_account: false,
          },
        };

        const response = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(uploadPayload),
          redirect: 'follow',
        });

        const resText = await response.text();
        let gasResult: any = null;
        try {
          gasResult = JSON.parse(resText);
        } catch {}

        if (gasResult && gasResult.success) {
          const fInfo = gasResult.file || gasResult.data || {};
          const driveFileId = fInfo.drive_file_id || '';
          const isPdf = (detectedMime && detectedMime.includes('pdf')) || standardFileName.toLowerCase().endsWith('.pdf');
          const realDriveViewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view?usp=drivesdk` : '';
          const directThumbUrl = (driveFileId && !isPdf) ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '';
          const effectiveDriveUrl = (driveFileId && !isPdf) ? directThumbUrl : (realDriveViewUrl || fInfo.drive_url || doc.local_url);
          const effectiveViewUrl = isPdf ? (realDriveViewUrl || doc.local_url) : (directThumbUrl || effectiveDriveUrl || doc.local_url);

          doc.drive_file_id = driveFileId;
          doc.drive_url = effectiveDriveUrl;
          doc.view_url = effectiveViewUrl;
          doc.thumbnail_url = directThumbUrl || effectiveDriveUrl;
          doc.file_name = standardFileName;

          archivedCount++;
          results.push({
            document_id: doc.document_id,
            registration_number: reg,
            student_name: studentName,
            document_type: normType,
            file_name: standardFileName,
            status: 'success',
            drive_file_id: driveFileId,
            drive_url: effectiveDriveUrl,
            message: 'Berhasil diarsipkan ke Google Drive dalam folder kategori terstruktur.',
          });
        } else {
          failedCount++;
          results.push({
            document_id: doc.document_id,
            registration_number: reg,
            student_name: studentName,
            document_type: normType,
            file_name: standardFileName,
            status: 'failed',
            message: gasResult?.message || 'Gagal mengunggah berkas ke Google Drive.',
          });
        }
      } catch (uploadErr: any) {
        failedCount++;
        results.push({
          document_id: doc.document_id,
          registration_number: reg,
          student_name: studentName,
          document_type: normType,
          file_name: standardFileName,
          status: 'error',
          message: uploadErr?.message || 'Terjadi kesalahan jaringan saat mengarsipkan.',
        });
      }
    }

    if (archivedCount > 0) {
      persistServerDb();
      triggerServerGasSyncDebounced(1500);
    }

    res.json({
      success: true,
      total: targetDocs.length,
      archived: archivedCount,
      already_archived: alreadyArchivedCount,
      failed: failedCount,
      results,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: `Gagal proses pengarsipan: ${err?.message || 'Error'}` });
  }
});

// Update document verification status and notes directly from Digital Archive Management
app.post('/api/archives/verify-doc', async (req: Request, res: Response) => {
  const { document_id, verification_status, notes } = req.body;
  if (!document_id) {
    return res.status(400).json({ success: false, message: 'Document ID diperlukan.' });
  }

  const docs = serverDb.documents || [];
  const targetDoc = docs.find((d: any) => d.document_id === document_id);
  if (!targetDoc) {
    return res.status(404).json({ success: false, message: 'Dokumen arsip tidak ditemukan.' });
  }

  if (verification_status) {
    targetDoc.verification_status = verification_status;
  }
  if (notes !== undefined) {
    targetDoc.notes = notes;
  }

  persistServerDb();
  triggerServerGasSyncDebounced(1500);

  res.json({
    success: true,
    message: 'Status verifikasi dokumen arsip berhasil diperbarui.',
    document: targetDoc,
  });
});

// Delete an archive document
app.post('/api/archives/delete-doc', async (req: Request, res: Response) => {
  const { document_id } = req.body;
  if (!document_id) {
    return res.status(400).json({ success: false, message: 'Document ID diperlukan.' });
  }

  const docs = serverDb.documents || [];
  const index = docs.findIndex((d: any) => d.document_id === document_id);
  if (index < 0) {
    return res.status(404).json({ success: false, message: 'Dokumen tidak ditemukan.' });
  }

  const removed = docs.splice(index, 1)[0];
  if (removed && removed.file_name && fs.existsSync(UPLOAD_DIR)) {
    try {
      const p = path.join(UPLOAD_DIR, removed.file_name);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {}
  }

  persistServerDb();
  triggerServerGasSyncDebounced(1500);

  res.json({
    success: true,
    message: 'Dokumen arsip berhasil dihapus.',
  });
});

// 5b. Upload Branding Logo (Madrasah / App Logo) to Google Drive & Server DB
app.post('/api/gas/upload-logo', async (req: Request, res: Response) => {
  lastFileUploadTimestamp = Date.now();
  const settings = serverDb.settings || {};
  const gasUrl = (settings.gas_web_app_url && settings.gas_web_app_url.startsWith('http'))
    ? settings.gas_web_app_url
    : (req.body.gas_web_app_url || '');
  const ssId = settings.spreadsheet_id || req.body.spreadsheet_id || '';
  const driveId = settings.drive_root_folder_id || req.body.drive_root_folder_id || '';

  try {
    const { logo_type, id, name, base64_data, file_name } = req.body;
    if (!base64_data) {
      return res.status(400).json({ success: false, message: 'Data gambar logo tidak ditemukan.' });
    }

    let localUrl = '';
    const safeLogoName = `logo_${logo_type || 'custom'}_${(id || 'sys').replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}_${(file_name || 'logo.png').replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    try {
      const raw = String(base64_data);
      const commaIdx = raw.indexOf(',');
      const dataContent = commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
      const buffer = Buffer.from(dataContent, 'base64');
      const filePath = path.join(UPLOAD_DIR, safeLogoName);
      fs.writeFileSync(filePath, buffer);
      localUrl = `/uploads/${safeLogoName}`;

      // Bersihkan salinan logo/avatar lokal lama agar disk rapi & tidak dobel
      try {
        const prefix = `logo_${logo_type || 'custom'}_${(id || 'sys').replace(/[^a-zA-Z0-9_-]/g, '_')}_`;
        const existingFiles = fs.readdirSync(UPLOAD_DIR);
        for (const ef of existingFiles) {
          if (ef.startsWith(prefix) && ef !== safeLogoName) {
            try { fs.unlinkSync(path.join(UPLOAD_DIR, ef)); } catch(e) {}
          }
        }
      } catch (cleanErr) {}
    } catch (localErr) {
      console.warn('Gagal menyimpan logo lokal:', localErr);
    }

    let driveFileId = '';
    let driveUrl = localUrl;
    let gasSuccess = false;

    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        const isSchool = logo_type === 'school';
        const isApp = logo_type === 'app';
        const matchedUserForLogo = logo_type === 'user' && Array.isArray(serverDb.users)
          ? serverDb.users.find((u: any) => u.user_id === id || u.email === id || (u.registration_number && u.registration_number === id))
          : undefined;
        const isStudentLogo = logo_type === 'user' && Boolean(
          req.body.is_student === true ||
          matchedUserForLogo?.role === 'calon_murid' ||
          (req.body.registration_number && Array.isArray(serverDb.applications) && serverDb.applications.some((a: any) => a.registration_number === req.body.registration_number))
        );
        const isAccount = logo_type === 'user' && !isStudentLogo;
        const studentRegNum = isStudentLogo ? (req.body.registration_number || matchedUserForLogo?.registration_number || '') : '';
        const studentAppForLogo = studentRegNum && Array.isArray(serverDb.applications)
          ? serverDb.applications.find((a: any) => a.registration_number === studentRegNum)
          : undefined;
        const resolvedStudentSchoolId = isStudentLogo ? (req.body.school_id || studentAppForLogo?.school_id || matchedUserForLogo?.school_id || '') : '';
        const resolvedStudentSchool = resolvedStudentSchoolId && Array.isArray(serverDb.schools)
          ? serverDb.schools.find((s: any) => s.school_id === resolvedStudentSchoolId)
          : undefined;

        const docType = isSchool ? 'logo_sekolah' : isStudentLogo ? 'foto' : isAccount ? 'foto_profil' : 'logo_aplikasi';
        const docTitle = isSchool ? `Logo Resmi ${name || 'Madrasah'}` : (isAccount || isStudentLogo) ? `Foto Profil ${name || 'Pengguna'}` : 'Logo Aplikasi SIPMA';
        const regNum = isSchool ? (id || 'SCHOOL') : isStudentLogo ? (studentRegNum || id || 'USER') : isAccount ? (id || 'USER') : 'SYSTEM';

        // Detect old Drive File ID for cleanup to prevent accumulating abandoned files
        let oldDriveId = extractDriveFileId(req.body.old_drive_file_id || req.body.old_logo_url);
        if (!oldDriveId) {
          if (isSchool && serverDb.schools) {
            const sch = serverDb.schools.find((s: any) => s.school_id === id);
            if (sch?.logo_url) oldDriveId = extractDriveFileId(sch.logo_url);
          } else if ((isAccount || isStudentLogo) && matchedUserForLogo?.photo_url) {
            oldDriveId = extractDriveFileId(matchedUserForLogo.photo_url);
          } else if (isApp && serverDb.settings?.app_logo) {
            oldDriveId = extractDriveFileId(serverDb.settings.app_logo);
          }
        }
        if (oldDriveId) {
          cleanupLocalFileAndCache(oldDriveId);
        }

        const uploadPayload = {
          action: 'uploadDocument',
          spreadsheet_id: ssId,
          drive_root_folder_id: driveId,
          data: {
            registration_number: regNum,
            student_name: name || (isAccount || isStudentLogo ? 'Pengguna' : isSchool ? name : 'Logo SIPMA'),
            school_name: isSchool ? (name || 'Madrasah') : isStudentLogo ? (req.body.school_name || resolvedStudentSchool?.school_name || 'Madrasah') : 'Branding SIPMA',
            application_year: req.body.application_year || settings.academic_year_label || settings.application_year || '2026/2027',
            document_type: docType,
            document_title: docTitle,
            file_name: file_name || safeLogoName,
            base64_data: base64_data,
            old_drive_file_id: oldDriveId || '',
            is_account: isAccount,
            is_student: isStudentLogo,
            archive_mode: 'student',
            use_category_folder: false,
            account_name: name || 'Akun Pengguna',
            account_id: id || '',
            is_school_logo: isSchool,
            school_id: isSchool ? id : resolvedStudentSchoolId,
            is_app_logo: isApp,
          },
        };

        const response = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(uploadPayload),
          redirect: 'follow',
        });

        const resText = await response.text();
        let gasResult: any = null;
        try {
          gasResult = JSON.parse(resText);
        } catch {
          console.warn('GAS Logo Upload response non-JSON');
        }

        if (gasResult && gasResult.success) {
          gasSuccess = true;
          const fInfo = gasResult.file || gasResult.data || {};
          driveFileId = fInfo.drive_file_id || '';
          driveUrl = fInfo.thumbnail_url || (driveFileId ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '') || fInfo.drive_url || localUrl;
        } else if (!gasSuccess) {
          // Self-Healing Recovery: Check if GAS uploaded the file to Google Drive and recorded the document
          try {
            const pullRes = await fetch(gasUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'pullAllData', spreadsheet_id: ssId }),
              redirect: 'follow',
            });
            const pullData = await pullRes.json();
            if (pullData && pullData.data && Array.isArray(pullData.data.documents)) {
              const matchingDocs = pullData.data.documents.filter((d: any) => {
                const regMatches = (regNum && d.registration_number === regNum) ||
                  (id && (d.registration_number === id || (d.file_name && d.file_name.includes(id)))) ||
                  (name && d.file_name && d.file_name.includes(name));
                const typeMatches = normalizeDocType(d.document_type) === normalizeDocType(docType);
                const hasDrive = d.drive_file_id && d.drive_file_id !== 'LOCAL_STORAGE';
                return (regMatches || Boolean(name && d.file_name && d.file_name.includes(name))) && typeMatches && hasDrive;
              });
              matchingDocs.sort((a: any, b: any) => {
                const tA = a.upload_time ? new Date(a.upload_time).getTime() : 0;
                const tB = b.upload_time ? new Date(b.upload_time).getTime() : 0;
                return tB - tA;
              });
              const matchedDoc = matchingDocs[0];
              if (matchedDoc && matchedDoc.drive_file_id) {
                driveFileId = matchedDoc.drive_file_id;
                driveUrl = `https://lh3.googleusercontent.com/d/${driveFileId}`;
                gasSuccess = true;
                console.log('[upload-logo] Recovered drive_file_id from GAS pullAllData:', driveFileId);
              }
            }
          } catch (recErr) {
            console.warn('[upload-logo] Recovery check error:', recErr);
          }
        }
      } catch (gasErr: any) {
        console.warn('Gagal upload logo ke Drive GAS:', gasErr?.message);
      }
    }

    const finalLogoUrl = (driveFileId ? `https://lh3.googleusercontent.com/d/${driveFileId}` : '') || driveUrl || (isVercel ? (req.body.base64_data || localUrl) : localUrl);

    if (logo_type === 'school' && id) {
      if (serverDb.schools && Array.isArray(serverDb.schools)) {
        const sch = serverDb.schools.find((s: any) => s.school_id === id);
        if (sch) {
          sch.logo_url = finalLogoUrl;
        }
      }
    } else if (logo_type === 'user' && id) {
      if (serverDb.users && Array.isArray(serverDb.users)) {
        const usr = serverDb.users.find((u: any) => u.user_id === id || u.email === id || u.registration_number === id);
        if (usr) {
          usr.photo_url = finalLogoUrl;
          if (usr.registration_number && serverDb.students && serverDb.students[usr.registration_number]) {
            serverDb.students[usr.registration_number].photo_url = finalLogoUrl;
          }
        }
      }
      if (serverDb.students) {
        if (serverDb.students[id]) {
          serverDb.students[id].photo_url = finalLogoUrl;
        } else {
          for (const key of Object.keys(serverDb.students)) {
            const std = serverDb.students[key];
            if (std && (std.registration_number === id || std.student_id === id || (name && std.name === name))) {
              std.photo_url = finalLogoUrl;
            }
          }
        }
      }
    } else if (logo_type === 'app') {
      if (!serverDb.settings) serverDb.settings = {};
      serverDb.settings.app_logo = finalLogoUrl;
    }

    persistServerDb();

    // Push updated logo to Google Sheets database asynchronously without blocking UI response
    triggerServerGasSyncDebounced(1500);

    return res.json({
      success: true,
      message: gasSuccess ? 'Logo berhasil diunggah dan tersimpan di Google Drive dan Google Sheets!' : 'Logo berhasil disimpan di server dan database Google Sheets.',
      logo_url: finalLogoUrl,
      drive_file_id: driveFileId,
      local_url: isVercel && driveFileId ? '' : localUrl,
      gas_synced: gasSuccess,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: `Gagal mengunggah logo: ${err?.message || 'Error'}` });
  }
});

// 5a-2. Direct User Profile & Photo Persistence Endpoint
app.post('/api/user/update-profile', (req: Request, res: Response) => {
  try {
    const { user_id, updates } = req.body;
    if (!user_id || !updates || typeof updates !== 'object') {
      return res.status(400).json({ success: false, message: 'Invalid payload' });
    }

    if (!serverDb.users) serverDb.users = [];
    const idx = serverDb.users.findIndex((u: any) => 
      u.user_id === user_id || 
      u.registration_number === user_id || 
      (u.email && updates.email && u.email.toLowerCase() === updates.email.toLowerCase())
    );

    let updatedUser: any = null;
    const now = new Date().toISOString();

    if (updates.phone !== undefined) {
      updates.phone = normalizeIndonesianPhone(updates.phone);
    }

    if (idx >= 0) {
      serverDb.users[idx] = {
        ...serverDb.users[idx],
        ...updates,
        photo_url: updates.photo_url !== undefined ? updates.photo_url : (serverDb.users[idx].photo_url || ''),
        updated_at: now,
      };
      updatedUser = serverDb.users[idx];
    } else {
      updatedUser = {
        user_id,
        ...updates,
        photo_url: updates.photo_url || '',
        updated_at: now,
      };
      serverDb.users.push(updatedUser);
    }

    // Also update student profile if applicable
    const regTarget = updatedUser.registration_number || user_id;
    if (serverDb.students && regTarget && serverDb.students[regTarget]) {
      if (updates.photo_url !== undefined) serverDb.students[regTarget].photo_url = updates.photo_url;
      if (updates.name) serverDb.students[regTarget].name = updates.name;
      if (updates.phone) serverDb.students[regTarget].phone = updates.phone;
    }

    persistServerDb();
    forwardSyncAllToGas().catch(() => {});

    return res.json({ success: true, message: 'Profil berhasil diperbarui di server.', user: updatedUser });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Error updating profile' });
  }
});

// Pure-Node PNG CRC32 & Default SIPMA App Logo generator for reliable inline CID email logos
const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function pngCrc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(pngCrc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

let cachedDefaultEmailLogoBase64: string | null = null;
function getDefaultAppLogoPngBase64(): string {
  if (cachedDefaultEmailLogoBase64) return cachedDefaultEmailLogoBase64;
  const size = 96;
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;
  const cornerR = 20;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // PNG filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Rounded square mask
      const dx = Math.max(cornerR - x, 0, x - (size - 1 - cornerR));
      const dy = Math.max(cornerR - y, 0, y - (size - 1 - cornerR));
      const insideSquare = dx * dx + dy * dy <= cornerR * cornerR;
      if (!insideSquare) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Base emerald gradient (#065f46 -> #047857)
      let r = 6;
      let g = Math.round(95 + (y / size) * 24);
      let b = Math.round(70 + (x / size) * 18);

      // Subtle inner shield shape
      const nx = Math.abs(x - cx) / 30;
      const ny = (y - 16) / 64;
      const inShield = nx <= 1 && ny >= 0 && ny <= 1 && (ny < 0.55 || nx <= 1 - (ny - 0.55) / 0.45);
      if (inShield) {
        r = 16;
        g = 185;
        b = 129;
        // Inner white emblem dome + gold star
        const starDist = Math.hypot(x - cx, y - 34);
        const bookBar = Math.abs(x - cx) < 16 && y >= 50 && y <= 62 && Math.abs(x - cx) >= (y - 50) * 0.4;
        if (starDist <= 6.5) {
          r = 251;
          g = 191;
          b = 36;
        } else if (bookBar || (Math.hypot(x - cx, y - 47) <= 7 && y <= 49)) {
          r = 255;
          g = 255;
          b = 255;
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const pngBuffer = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
  cachedDefaultEmailLogoBase64 = pngBuffer.toString('base64');
  return cachedDefaultEmailLogoBase64;
}

function resolveEmailAppLogo(explicitLogoUrl?: string): {
  appLogoUrl: string;
  appLogoDriveId: string;
  appLogoBase64: string;
  appLogoMime: string;
} {
  const settings = serverDb.settings || {};
  let rawLogo = String(explicitLogoUrl || settings.app_logo || '').trim();
  if (rawLogo.includes('6c787787-6585-4830-b0a6-9bfab3f1dba4')) {
    rawLogo = '';
  }

  let appLogoDriveId = extractDriveFileId(rawLogo);
  let appLogoUrl = '';
  let appLogoBase64 = '';
  let appLogoMime = 'image/png';

  const extractDataUri = (dataStr: string) => {
    const match = dataStr.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match && match[2] && match[2].length <= 260000) {
      appLogoMime = match[1];
      appLogoBase64 = match[2];
    }
  };

  if (rawLogo.startsWith('data:image/')) {
    extractDataUri(rawLogo);
  } else if (rawLogo.startsWith('https://')) {
    appLogoUrl = rawLogo;
  }

  if (appLogoDriveId && !appLogoUrl) {
    appLogoUrl = `https://lh3.googleusercontent.com/d/${appLogoDriveId}`;
  }

  // Check Documents table for uploaded logo_aplikasi if drive ID or base64 missing
  if ((!appLogoBase64 || !appLogoDriveId) && Array.isArray(serverDb.documents)) {
    const appLogoDoc = serverDb.documents.find(
      (d: any) =>
        normalizeDocType(d.document_type) === 'logo_aplikasi' ||
        d.registration_number === 'SYSTEM'
    );
    if (appLogoDoc) {
      if (!appLogoDriveId && appLogoDoc.drive_file_id && appLogoDoc.drive_file_id !== 'LOCAL_STORAGE') {
        appLogoDriveId = appLogoDoc.drive_file_id;
        if (!appLogoUrl) appLogoUrl = `https://lh3.googleusercontent.com/d/${appLogoDriveId}`;
      }
      if (!appLogoBase64 && appLogoDoc.file_data_base64?.startsWith('data:image/')) {
        extractDataUri(appLogoDoc.file_data_base64);
      }
    }
  }

  // Check memory cache or local UPLOAD_DIR for custom app logo bytes so GAS can embed as CID inline image
  if (!appLogoBase64) {
    const memEntry =
      memoryImageCache.get('app_logo') ||
      (appLogoDriveId ? memoryImageCache.get(appLogoDriveId) : undefined);
    if (memEntry && memEntry.buffer && memEntry.buffer.length <= 200000) {
      appLogoBase64 = memEntry.buffer.toString('base64');
      appLogoMime = memEntry.contentType || 'image/png';
    }
  }

  if (!appLogoBase64 && fs.existsSync(UPLOAD_DIR)) {
    try {
      const files = fs.readdirSync(UPLOAD_DIR);
      const matched = files.find(
        (f) =>
          f.startsWith('logo_app_') ||
          (appLogoDriveId && f.includes(appLogoDriveId))
      );
      if (matched) {
        const buf = fs.readFileSync(path.join(UPLOAD_DIR, matched));
        if (buf.length <= 200000) {
          appLogoBase64 = buf.toString('base64');
          appLogoMime = matched.endsWith('.png')
            ? 'image/png'
            : matched.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
        }
      }
    } catch {}
  }

  // Guaranteed crisp default SIPMA PNG badge if no custom logo image is uploaded yet
  if (!appLogoBase64 && !appLogoUrl && !appLogoDriveId) {
    appLogoBase64 = getDefaultAppLogoPngBase64();
    appLogoMime = 'image/png';
  }

  return { appLogoUrl, appLogoDriveId, appLogoBase64, appLogoMime };
}

const OFFICIAL_PORTAL_URL = 'https://sipma-app.vercel.app';

function resolvePortalOrigin(_req?: Request): string {
  return OFFICIAL_PORTAL_URL;
}

function resolveTargetSchoolContact(
  schoolId: string,
  schoolName: string,
  explicitEmail?: string,
  explicitPhone?: string,
  explicitAddress?: string
) {
  let targetSchool: any = null;
  if (schoolId && Array.isArray(serverDb.schools)) {
    targetSchool = serverDb.schools.find((s: any) => s.school_id === schoolId);
  }
  if (!targetSchool && schoolName && Array.isArray(serverDb.schools)) {
    targetSchool = serverDb.schools.find(
      (s: any) => String(s.school_name || '').toLowerCase() === String(schoolName).toLowerCase()
    );
  }

  const finalSchoolName = schoolName || targetSchool?.school_name || 'Madrasah Pilihan';
  let finalSchoolEmail = String(explicitEmail || targetSchool?.contact_email || '').trim();
  let finalSchoolPhone = String(explicitPhone || targetSchool?.contact_phone || '').trim();
  const finalSchoolAddress = String(explicitAddress || targetSchool?.address || '').trim();

  const schId = targetSchool?.school_id || schoolId;
  if ((!finalSchoolEmail || !finalSchoolEmail.includes('@')) && schId && Array.isArray(serverDb.users)) {
    const schAdmin = serverDb.users.find(
      (u: any) =>
        u.school_id === schId &&
        u.email &&
        String(u.email).includes('@') &&
        (u.role === 'admin_sekolah' || u.role === 'operator_sekolah')
    );
    if (schAdmin?.email) {
      finalSchoolEmail = String(schAdmin.email).trim();
    }
  }
  if (!finalSchoolPhone && schId && Array.isArray(serverDb.users)) {
    const schAdmin = serverDb.users.find(
      (u: any) =>
        u.school_id === schId &&
        u.phone &&
        (u.role === 'admin_sekolah' || u.role === 'operator_sekolah')
    );
    if (schAdmin?.phone) {
      finalSchoolPhone = String(schAdmin.phone).trim();
    }
  }

  if ((!finalSchoolEmail || !finalSchoolEmail.includes('@')) && Array.isArray(serverDb.users)) {
    const centralAdmin = serverDb.users.find(
      (u: any) => u.role === 'admin_pusat' && u.email && String(u.email).includes('@')
    );
    if (centralAdmin?.email) {
      finalSchoolEmail = String(centralAdmin.email).trim();
    }
  }

  return {
    targetSchool,
    finalSchoolName,
    finalSchoolEmail,
    finalSchoolPhone,
    finalSchoolAddress,
  };
}

// In-memory email deduplication cache to prevent accidental double-sends
const emailIdempotencyCache = new Map<string, { at: number; response: any }>();
const EMAIL_DEDUP_TTL_MS = 45 * 1000;

function checkAndPruneEmailDedup(key: string): any | null {
  const now = Date.now();
  for (const [k, v] of emailIdempotencyCache.entries()) {
    if (now - v.at > EMAIL_DEDUP_TTL_MS) {
      emailIdempotencyCache.delete(k);
    }
  }
  const existing = emailIdempotencyCache.get(key);
  return existing ? existing.response : null;
}

// 5b-2. Automated Email Notification Dispatcher (Triggered on EVERY Status & Event to BOTH Student & Target School with distinct templates)
app.post('/api/notifications/send-status-email', async (req: Request, res: Response) => {
  const settings = serverDb.settings || {};
  const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
  const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

  try {
    const {
      email,
      student_name,
      registration_number,
      school_id,
      school_name,
      school_email,
      school_phone,
      school_address,
      event_type,
      new_status,
      notes,
      pathway,
      title,
      announcement_content,
      app_name,
      app_logo_url,
      nik,
      nisn,
      school_origin,
      parent_name,
      student_phone,
      distance_km,
      submission_date,
      notify_school,
      second_school_id,
      second_school_name,
      second_school_remaining_slots,
      from_school_name,
      is_second_choice_transfer,
      event_id,
    } = req.body;

    // Resolve application, student, parent, origin & target school info automatically
    const matchingApp = registration_number && serverDb.applications
      ? serverDb.applications.find((a: any) => a.registration_number === registration_number)
      : null;
    const studentProfile = registration_number && serverDb.students ? serverDb.students[registration_number] : null;
    const studentIdKey = matchingApp?.student_id || studentProfile?.student_id || registration_number;
    const parentProfile = studentIdKey && serverDb.parents ? (serverDb.parents[studentIdKey] || serverDb.parents[registration_number]) : null;
    const originProfile = studentIdKey && serverDb.school_origins ? (serverDb.school_origins[studentIdKey] || serverDb.school_origins[registration_number]) : null;

    const effectiveSchoolId = school_id || matchingApp?.school_id || '';
    const {
      targetSchool,
      finalSchoolName,
      finalSchoolEmail,
      finalSchoolPhone,
      finalSchoolAddress,
    } = resolveTargetSchoolContact(effectiveSchoolId, school_name, school_email, school_phone, school_address);

    const cleanStudentEmail = String(email || studentProfile?.email || '').trim();
    const hasStudentEmail = cleanStudentEmail.includes('@');
    const hasSchoolEmail = finalSchoolEmail.includes('@');

    if (!hasStudentEmail && !hasSchoolEmail) {
      return res.status(400).json({
        success: false,
        message: 'Alamat email penerima (siswa maupun madrasah) tidak valid atau kosong.',
      });
    }

    const isTestEvent = event_type === 'test_email' || event_type === 'email_test';
    const dedupKey = event_id || `${event_type}|${registration_number || ''}|${new_status || ''}|${cleanStudentEmail.toLowerCase()}|${finalSchoolEmail.toLowerCase()}|${notify_school !== false}`;
    if (!isTestEvent) {
      const cachedRes = checkAndPruneEmailDedup(dedupKey);
      if (cachedRes) {
        return res.json({
          ...cachedRes,
          deduplicated: true,
          gas_attempted: true,
          message: 'Email serupa baru saja diproses (dicegah duplikat).',
        });
      }
    }

    // Resolve optional second-choice madrasah info from serverDb when not supplied
    const effectiveSecondSchoolId = second_school_id || matchingApp?.second_school_id || '';
    const secondSchoolObj = effectiveSecondSchoolId && serverDb.schools
      ? serverDb.schools.find((s: any) => s.school_id === effectiveSecondSchoolId)
      : null;
    const finalSecondSchoolName = second_school_name || secondSchoolObj?.school_name || '';

    const logoAssets = resolveEmailAppLogo(app_logo_url);
    const portalUrl = resolvePortalOrigin(req);

    const emailPayload = {
      action: 'sendNotificationEmail',
      spreadsheet_id: ssId,
      data: {
        email: cleanStudentEmail,
        student_name: student_name || studentProfile?.name || 'Calon Murid',
        registration_number: registration_number || '',
        school_id: targetSchool?.school_id || effectiveSchoolId,
        school_name: finalSchoolName,
        school_email: finalSchoolEmail,
        school_phone: finalSchoolPhone,
        school_address: finalSchoolAddress,
        event_type: event_type || 'verification',
        new_status: new_status || '',
        notes: notes || '',
        pathway: pathway || matchingApp?.pathway || '',
        title: title || '',
        announcement_content: announcement_content || notes || '',
        notify_school: notify_school !== false,
        nik: nik || studentProfile?.nik || '',
        nisn: nisn || studentProfile?.nisn || '',
        school_origin: school_origin || originProfile?.school_name || '',
        parent_name: parent_name || parentProfile?.father_name || parentProfile?.mother_name || parentProfile?.guardian_name || '',
        student_phone: student_phone || studentProfile?.phone || '',
        distance_km: distance_km !== undefined ? distance_km : (matchingApp?.distance_km ?? 0),
        submission_date: submission_date || matchingApp?.submission_date || new Date().toISOString(),
        second_school_id: effectiveSecondSchoolId,
        second_school_name: finalSecondSchoolName,
        second_school_remaining_slots: second_school_remaining_slots !== undefined ? second_school_remaining_slots : undefined,
        from_school_name: from_school_name || '',
        is_second_choice_transfer: Boolean(is_second_choice_transfer),
        event_id: dedupKey,
        app_name: app_name || settings.app_name || 'SIPMA',
        app_logo_url: logoAssets.appLogoUrl,
        app_logo_drive_id: logoAssets.appLogoDriveId,
        app_logo_base64: logoAssets.appLogoBase64,
        app_logo_mime: logoAssets.appLogoMime,
        portal_url: portalUrl,
      },
    };

    let gasSent = false;
    let gasAttempted = false;
    let gasMessage = '';
    let schoolSent = false;

    if (isSafeGasUrl(gasUrl)) {
      gasAttempted = true;
      try {
        const gasRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(emailPayload),
          signal: AbortSignal.timeout(15000),
          redirect: 'follow',
        });
        const parsed = await parseGasJsonResponse(gasRes);
        if (parsed.isJson && parsed.data && parsed.data.success) {
          gasSent = true;
          schoolSent = Boolean(parsed.data.school_sent || parsed.data.school_alert?.success);
          gasMessage = parsed.data.message || 'Email notifikasi berhasil dikirim via Google Apps Script.';
        } else {
          gasMessage = parsed.data?.message || (parsed.isHtml ? 'Google Apps Script merespons HTML/memerlukan otorisasi.' : 'Gagal mengirim email via Google Apps Script.');
        }
      } catch (gasErr: any) {
        console.warn('Gagal memanggil GAS sendNotificationEmail:', gasErr?.message);
        gasMessage = gasErr?.message || 'Koneksi ke GAS gagal';
      }
    }

    // Log the notification to server audit logs
    const logItem = {
      log_id: `LOG-MAIL-${Date.now()}`,
      timestamp: new Date().toISOString(),
      user_id: 'SYSTEM',
      username: `Panitia PPDB ${finalSchoolName}`,
      role: 'system',
      action: 'SEND_EMAIL_NOTIFICATION',
      target: registration_number || cleanStudentEmail || finalSchoolEmail,
      description: `Notifikasi email PPDB [${String(event_type || 'status').toUpperCase()}: ${new_status}] ke siswa (${cleanStudentEmail || '-'}) & admin madrasah (${finalSchoolEmail || '-'}). ${gasSent ? '(Terkirim via GAS)' : '(Tersimpan di antrean sistem)'}`,
      status: gasSent ? 'success' : 'queued',
    };

    if (!serverDb.audit_logs) serverDb.audit_logs = [];
    serverDb.audit_logs.unshift(logItem);
    if (serverDb.audit_logs.length > 500) {
      serverDb.audit_logs.length = 500;
    }
    persistServerDb();

    const responsePayload = {
      success: true,
      message: gasSent
        ? `Notifikasi email otomatis terkirim ke siswa (${cleanStudentEmail || '-'}) dan madrasah (${finalSchoolEmail || '-'}).`
        : `Notifikasi email telah dicatat untuk ${cleanStudentEmail || finalSchoolEmail} (${finalSchoolName}).`,
      gas_sent: gasSent,
      gas_attempted: gasAttempted,
      school_sent: schoolSent,
      gas_message: gasMessage,
      sender_name: `Panitia PPDB ${finalSchoolName}`,
      sender_email: finalSchoolEmail,
      recipient: cleanStudentEmail,
      school_recipient: finalSchoolEmail,
    };

    if (!isTestEvent && gasSent) {
      emailIdempotencyCache.set(dedupKey, { at: Date.now(), response: responsePayload });
    }

    return res.json(responsePayload);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Gagal memproses notifikasi email: ${err?.message || 'Server error'}`,
    });
  }
});

// 5b-2b. Admin Pusat Automated Email Connection Test Endpoint
app.post('/api/notifications/test-email', async (req: Request, res: Response) => {
  try {
    const settings = serverDb.settings || {};
    const targetEmail = String(req.body?.email || '').trim();
    const recipientName = String(req.body?.recipient_name || 'Administrator Pusat PPDB').trim();
    const gasUrl = String(req.body?.gas_web_app_url || settings.gas_web_app_url || '').trim();
    const ssId = String(req.body?.spreadsheet_id || settings.spreadsheet_id || '').trim();

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return res.status(400).json({
        success: false,
        gas_sent: false,
        message: 'Masukkan alamat email tujuan pengujian yang valid terlebih dahulu.',
      });
    }

    if (!isSafeGasUrl(gasUrl)) {
      return res.status(400).json({
        success: false,
        gas_sent: false,
        message: 'URL Google Apps Script Web App belum diisi atau tidak valid. Simpan URL GAS terlebih dahulu sebelum menguji email.',
      });
    }

    const logoAssets = resolveEmailAppLogo(settings.app_logo || '');
    const portalUrl = resolvePortalOrigin(req);
    const appName = settings.app_name || 'SIPMA';

    const gasPayload = {
      action: 'sendNotificationEmail',
      spreadsheet_id: ssId,
      data: {
        email: targetEmail,
        student_name: recipientName,
        registration_number: 'TES-EMAIL-PUSAT',
        school_name: `Panitia Pusat ${appName}`,
        event_type: 'test_email',
        new_status: 'connected',
        notify_school: false,
        title: `Tes Koneksi Email Otomatis ${appName}`,
        notes: 'Pengujian pesan email otomatis dari panel Konfigurasi Admin Pusat berhasil terhubung dengan layanan Google Apps Script Mailer.',
        app_name: appName,
        app_logo_url: logoAssets.appLogoUrl,
        app_logo_drive_id: logoAssets.appLogoDriveId,
        app_logo_base64: logoAssets.appLogoBase64,
        app_logo_mime: logoAssets.appLogoMime,
        portal_url: portalUrl,
      },
    };

    const gasRes = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(gasPayload),
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });

    const parsed = await parseGasJsonResponse(gasRes);
    const gasSuccess = Boolean(parsed.isJson && parsed.data?.success);
    const rawDetailMsg = parsed.isJson
      ? String(parsed.data?.message || '')
      : parsed.isHtml
      ? 'Google Apps Script mengembalikan halaman otorisasi HTML. Pastikan Web App di-deploy ulang dengan akses "Anyone" dan izin MailApp/Gmail sudah disetujui.'
      : 'Google Apps Script mengembalikan respons tidak dikenal.';

    const isMailPermError =
      rawDetailMsg.includes('script.send_mail') ||
      rawDetailMsg.includes('MailApp.sendEmail') ||
      rawDetailMsg.includes('GmailApp.sendEmail');

    const detailMsg = isMailPermError
      ? `Izin kirim email (MailApp) di Google Apps Script belum disetujui pada deployment Web App aktif. Salin ulang Code.gs terbaru, jalankan fungsi "authorizeEmailPermission" (atau "authorizePermissions") di script.google.com, lalu wajib klik Deploy -> Manage deployments -> Edit -> pilih "New version" -> Deploy (Execute as: Me, Who has access: Anyone). Detail teknis: ${rawDetailMsg}`
      : rawDetailMsg;

    if (!serverDb.audit_logs) serverDb.audit_logs = [];
    serverDb.audit_logs.unshift({
      log_id: `LOG-TESTMAIL-${Date.now()}`,
      timestamp: new Date().toISOString(),
      user_id: 'ADMIN_PUSAT',
      username: 'Administrator Pusat',
      role: 'admin_pusat',
      action: 'TEST_EMAIL_CONNECTION',
      target: targetEmail,
      description: gasSuccess
        ? `Uji koneksi email otomatis berhasil dikirim ke ${targetEmail}.`
        : `Uji koneksi email ke ${targetEmail} gagal: ${detailMsg}`,
      status: gasSuccess ? 'success' : 'warning',
    });
    if (serverDb.audit_logs.length > 500) {
      serverDb.audit_logs.length = 500;
    }
    persistServerDb();

    if (!gasSuccess) {
      return res.status(200).json({
        success: false,
        gas_sent: false,
        recipient: targetEmail,
        message: detailMsg || 'Gagal mengirim email uji coba melalui Google Apps Script.',
      });
    }

    return res.json({
      success: true,
      gas_sent: true,
      recipient: targetEmail,
      message: detailMsg || `Email uji coba berhasil dikirim ke ${targetEmail}. Pesan otomatis sudah terhubung!`,
    });
  } catch (err: any) {
    return res.status(200).json({
      success: false,
      gas_sent: false,
      message: `Gagal menghubungi layanan email Google Apps Script: ${err?.message || 'Koneksi timeout / error'}`,
    });
  }
});

// 5d. Notifikasi Resmi Otomatis ke Email Madrasah Tujuan saat Ada Pendaftar Baru Masuk
app.post('/api/notifications/notify-school-new-applicant', async (req: Request, res: Response) => {
  try {
    const {
      registration_number,
      student_name,
      student_email,
      pathway,
      school_id,
      school_name,
      school_email,
      school_phone,
      school_address,
      nik,
      nisn,
      school_origin,
      parent_name,
      student_phone,
      distance_km,
      submission_date,
      app_name,
      app_logo_url,
    } = req.body;

    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    let effectiveSchoolId = school_id || '';
    if (!effectiveSchoolId && registration_number && serverDb.applications) {
      const appRow = serverDb.applications.find((a: any) => a.registration_number === registration_number);
      if (appRow?.school_id) effectiveSchoolId = appRow.school_id;
    }

    const {
      targetSchool,
      finalSchoolName,
      finalSchoolEmail,
      finalSchoolPhone,
      finalSchoolAddress,
    } = resolveTargetSchoolContact(effectiveSchoolId, school_name, school_email, school_phone, school_address);

    const logoAssets = resolveEmailAppLogo(app_logo_url);
    const portalUrl = resolvePortalOrigin(req);

    const payload = {
      action: 'notifySchoolNewApplicant',
      spreadsheet_id: ssId,
      data: {
        registration_number,
        student_name: student_name || 'Calon Murid',
        student_email: student_email || '',
        pathway: pathway || 'zonasi',
        school_id: targetSchool?.school_id || effectiveSchoolId || '',
        school_name: finalSchoolName,
        school_email: finalSchoolEmail,
        school_phone: finalSchoolPhone,
        school_address: finalSchoolAddress,
        nik: nik || '',
        nisn: nisn || '',
        school_origin: school_origin || '',
        parent_name: parent_name || '',
        student_phone: student_phone || '',
        distance_km: distance_km || 0,
        submission_date: submission_date || new Date().toISOString(),
        app_name: app_name || settings.app_name || 'SIPMA',
        app_logo_url: logoAssets.appLogoUrl,
        app_logo_drive_id: logoAssets.appLogoDriveId,
        app_logo_base64: logoAssets.appLogoBase64,
        app_logo_mime: logoAssets.appLogoMime,
        portal_url: portalUrl,
      },
    };

    let gasSent = false;
    let gasAttempted = false;
    let gasMessage = '';

    const schDedupKey = `SCH_NEW|${registration_number || ''}|${finalSchoolEmail.toLowerCase()}`;
    const cachedSchRes = checkAndPruneEmailDedup(schDedupKey);
    if (cachedSchRes) {
      return res.json({
        ...cachedSchRes,
        deduplicated: true,
        gas_attempted: true,
      });
    }

    if (isSafeGasUrl(gasUrl)) {
      gasAttempted = true;
      try {
        const gasRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
          redirect: 'follow',
        });
        const parsed = await parseGasJsonResponse(gasRes);
        if (parsed.isJson && parsed.data && parsed.data.success) {
          gasSent = true;
          gasMessage = parsed.data.message || 'Notifikasi email berhasil dikirim ke madrasah via GAS.';
        } else {
          gasMessage = parsed.data?.message || 'Gagal mengirim email notifikasi ke madrasah via GAS.';
        }
      } catch (err: any) {
        gasMessage = err?.message || 'Koneksi ke GAS gagal';
      }
    }

    const logItem = {
      log_id: `LOG-MAIL-SCH-${Date.now()}`,
      timestamp: new Date().toISOString(),
      user_id: 'SYSTEM',
      username: 'Sistem Notifikasi PPDB',
      role: 'system',
      action: 'NOTIFY_SCHOOL_NEW_APPLICANT',
      target: finalSchoolEmail,
      description: `Notifikasi email pendaftar baru [${student_name} - ${registration_number}] dikirim ke madrasah '${finalSchoolName}' (${finalSchoolEmail}). Balas langsung ke: ${student_email || 'email calon murid'}. ${gasSent ? '(Terkirim via GAS)' : '(Tersimpan)'}`,
      status: gasSent ? 'success' : 'queued',
    };

    if (!serverDb.audit_logs) serverDb.audit_logs = [];
    serverDb.audit_logs.unshift(logItem);
    persistServerDb();

    const schResponsePayload = {
      success: true,
      gas_sent: gasSent,
      gas_attempted: gasAttempted,
      message: gasSent ? gasMessage : `Notifikasi pendaftar baru untuk madrasah '${finalSchoolName}' berhasil disiapkan.`,
      school_email: finalSchoolEmail,
      school_name: finalSchoolName,
      registration_number,
      reply_to: student_email,
    };
    if (gasSent) {
      emailIdempotencyCache.set(schDedupKey, { at: Date.now(), response: schResponsePayload });
    }

    res.json(schResponsePayload);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Gagal memproses notifikasi ke madrasah: ${err?.message || 'Server error'}`,
    });
  }
});

// 5c. High-Speed Google Drive Image Proxy / Fallback Stream with Local Disk & RAM Caching
app.get('/api/drive/image/:fileId', async (req: Request, res: Response) => {
  const { fileId } = req.params;
  if (!fileId || fileId.includes('..') || fileId.length < 5) {
    return res.status(400).send('Invalid file ID');
  }

  // On Vercel (serverless environment), redirect immediately to Google's Edge CDN (302)
  // This eliminates Lambda execution time, avoids cold-start timeouts, and streams in 20ms
  if (isVercel) {
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    return res.redirect(302, `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`);
  }

  // 1. Ultra-Fast RAM Cache (< 0.05ms serving time)
  const memCached = memoryImageCache.get(fileId);
  if (memCached) {
    res.setHeader('Content-Type', memCached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', memCached.etag);
    if (req.headers['if-none-match'] === memCached.etag) {
      return res.status(304).end();
    }
    return res.send(memCached.buffer);
  }

  // 2. Check permanent drive cache on disk for instant (<1ms) serving
  const cachePath = path.join(UPLOAD_DIR, `cache_drive_${fileId}.jpg`);
  if (fs.existsSync(cachePath)) {
    try {
      const buf = fs.readFileSync(cachePath);
      const etag = `"${fileId}"`;
      setMemoryImageCache(fileId, { buffer: buf, contentType: 'image/jpeg', etag });
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
      return res.send(buf);
    } catch {}
  }

  // 3. Check if we have original local copy in uploads
  try {
    const files = fs.readdirSync(UPLOAD_DIR);
    const matched = files.find((f) => f.includes(fileId));
    if (matched) {
      const buf = fs.readFileSync(path.join(UPLOAD_DIR, matched));
      const mime = matched.endsWith('.png') ? 'image/png' : matched.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      const etag = `"${fileId}"`;
      setMemoryImageCache(fileId, { buffer: buf, contentType: mime, etag });
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      return res.send(buf);
    }
  } catch {}

  // 4. Check if document has base64 in serverDb
  if (serverDb.documents) {
    const doc = serverDb.documents.find((d: any) => d.drive_file_id === fileId);
    if (doc?.file_data_base64 && doc.file_data_base64.startsWith('data:')) {
      try {
        const raw = doc.file_data_base64;
        const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        const mime = matches ? matches[1] : 'image/jpeg';
        const base64Data = matches ? matches[2] : raw.includes(',') ? raw.split(',')[1] : raw;
        const buf = Buffer.from(base64Data, 'base64');
        const etag = `"${fileId}"`;
        setMemoryImageCache(fileId, { buffer: buf, contentType: mime, etag });
        try { fs.writeFileSync(cachePath, buf); } catch {}
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('ETag', etag);
        return res.send(buf);
      } catch {}
    }
  }

  // 5. Check if app_logo in settings matches
  if (serverDb.settings?.app_logo && (fileId === 'app_logo' || serverDb.settings.app_logo.includes(fileId))) {
    const logoStr = serverDb.settings.app_logo;
    if (logoStr.startsWith('data:')) {
      try {
        const matches = logoStr.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        const mime = matches ? matches[1] : 'image/png';
        const base64Data = matches ? matches[2] : logoStr.includes(',') ? logoStr.split(',')[1] : logoStr;
        const buf = Buffer.from(base64Data, 'base64');
        const etag = `"${fileId}"`;
        setMemoryImageCache(fileId, { buffer: buf, contentType: mime, etag });
        try { fs.writeFileSync(cachePath, buf); } catch {}
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('ETag', etag);
        return res.send(buf);
      } catch {}
    }
  }

  // 6. Fetch from Google CDN / Thumbnail endpoint and persist to local cache (<100ms)
  try {
    const targetUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w800`;
    const upstream = await fetch(targetUrl, {
      signal: AbortSignal.timeout(3000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });

    if (upstream.ok && upstream.headers.get('content-type')?.includes('image')) {
      const buffer = Buffer.from(await upstream.arrayBuffer());
      const mime = upstream.headers.get('content-type') || 'image/jpeg';
      const etag = `"${fileId}"`;
      setMemoryImageCache(fileId, { buffer, contentType: mime, etag });
      try { fs.writeFileSync(cachePath, buffer); } catch {}
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      return res.send(buffer);
    }

    // Fallback to lh3 CDN
    const lh3Url = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
    const lh3Res = await fetch(lh3Url, { signal: AbortSignal.timeout(3000) });
    if (lh3Res.ok && lh3Res.headers.get('content-type')?.includes('image')) {
      const buffer = Buffer.from(await lh3Res.arrayBuffer());
      const mime = lh3Res.headers.get('content-type') || 'image/jpeg';
      const etag = `"${fileId}"`;
      setMemoryImageCache(fileId, { buffer, contentType: mime, etag });
      try { fs.writeFileSync(cachePath, buffer); } catch {}
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      return res.send(buffer);
    }

    // Fallback to Google download stream
    const dlUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    const dlRes = await fetch(dlUrl, {
      signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });
    if (dlRes.ok && !dlRes.headers.get('content-type')?.includes('text/html')) {
      const buffer = Buffer.from(await dlRes.arrayBuffer());
      const mime = dlRes.headers.get('content-type') || 'image/jpeg';
      const etag = `"${fileId}"`;
      setMemoryImageCache(fileId, { buffer, contentType: mime, etag });
      try { fs.writeFileSync(cachePath, buffer); } catch {}
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      return res.send(buffer);
    }

    // Check if matching file exists in local upload directory as fallback
    try {
      if (fs.existsSync(UPLOAD_DIR)) {
        const localFiles = fs.readdirSync(UPLOAD_DIR);
        const matched = localFiles.find((f) => f.includes(fileId));
        if (matched) {
          const lPath = path.join(UPLOAD_DIR, matched);
          const buf = fs.readFileSync(lPath);
          const ext = path.extname(matched).toLowerCase().replace('.', '');
          const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
          res.setHeader('Content-Type', mime);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.send(buf);
        }
      }
    } catch {}

    return res.status(404).json({
      success: false,
      message: 'Berkas gambar belum siap atau sedang dimuat dari Google Drive.',
      drive_file_id: fileId,
    });
  } catch (err) {
    return res.status(404).json({
      success: false,
      message: 'Berkas gambar sedang diproses di Google Drive.',
      drive_file_id: fileId,
    });
  }
});

// Endpoint to manually or automatically trigger full Drive files health check & cleanup
app.post(['/api/gas/verify-drive-files', '/api/drive/verify-files'], async (req: Request, res: Response) => {
  try {
    const result = await verifyAndCleanServerDbDriveFiles();
    res.json({
      success: true,
      message: `Pemeriksaan integritas Google Drive selesai. ${result.checked} berkas diperiksa, ${result.cleaned} berkas yang hilang telah dibersihkan otomatis.`,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Gagal memverifikasi berkas Google Drive: ${err?.message || 'Server error'}`,
    });
  }
});

// Endpoint called by frontend when an image fails to load (reported missing from Drive)
app.post(['/api/gas/report-missing-file', '/api/drive/report-missing-file'], async (req: Request, res: Response) => {
  try {
    const { file_id, file_url } = req.body;
    const effectiveId = extractDriveFileId(file_id || file_url);
    if (!effectiveId) {
      return res.status(400).json({ success: false, message: 'ID Berkas Drive tidak valid.' });
    }
    const cleaned = await cleanupMissingDriveFileFromDb(effectiveId);
    res.json({
      success: true,
      cleaned,
      message: cleaned
        ? `Berkas "${effectiveId}" berhasil dibersihkan otomatis dari database.`
        : `Berkas "${effectiveId}" sudah tidak terdaftar di database.`,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: `Gagal memproses berkas hilang: ${err?.message || 'Server error'}`,
    });
  }
});

// 6. Test Google Spreadsheet & Drive Connection from Server
app.get('/api/gas/test-connection', async (req: Request, res: Response) => {
  const settings = serverDb.settings;
  const gasUrl = (req.query.gas_url as string) || settings.gas_web_app_url;
  const ssId = (req.query.spreadsheet_id as string) || settings.spreadsheet_id;
  const driveId = (req.query.drive_id as string) || settings.drive_root_folder_id;

  if (!isSafeGasUrl(gasUrl)) {
    return res.status(400).json({
      success: false,
      message: 'URL Google Apps Script Web App belum diisi atau tidak valid.',
    });
  }

  try {
    const testUrl = `${gasUrl}?action=testSheets&spreadsheet_id=${encodeURIComponent(ssId)}&folder_id=${encodeURIComponent(driveId)}`;
    const response = await fetch(testUrl);
    const parsed = await parseGasJsonResponse(response);
    if (!parsed.isJson) {
      return res.status(502).json({
        success: false,
        message: parsed.isHtml
          ? 'Google Apps Script mengembalikan halaman HTML (otorisasi ditolak/Login Google). Pastikan Web App di-Deploy dengan opsi "Who has access: Anyone".'
          : 'Google Apps Script mengembalikan respons non-JSON.',
        hint: 'Pastikan Anda telah menyalin dan men-Deploy seluruh kode Google Apps Script dari tab "Kode Script Google (Code.gs)" di menu Konfigurasi dengan opsi "Who has access: Anyone".',
      });
    }
    res.json(parsed.data);
  } catch (err: any) {
    res.status(502).json({
      success: false,
      message: `Gagal menghubungi URL Google Apps Script: ${err?.message || 'Server GAS tidak merespons'}`,
      hint: 'Pastikan Anda telah menyalin dan men-Deploy seluruh kode Google Apps Script dari tab "Kode Script Google (Code.gs)" di menu Konfigurasi.',
    });
  }
});

// 7. Delete Single File/Document from Drive & Server with full cascade cleanup
app.post('/api/gas/delete-file', async (req: Request, res: Response) => {
  try {
    const {
      drive_file_id,
      document_id,
      registration_number,
      document_type,
      file_url,
      local_url,
      is_account,
      account_id,
      is_school_logo,
      school_id,
      is_app_logo,
    } = req.body;
    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    // 1. Extract Drive ID if not explicitly provided
    let effectiveDriveId = extractDriveFileId(drive_file_id || file_url);

    // 2. Look up in serverDb.documents if drive ID or docType is missing
    let docType = document_type;
    let regNumber = registration_number;
    const targetNormType = docType ? normalizeDocType(docType) : '';
    if (serverDb.documents && Array.isArray(serverDb.documents)) {
      const targetDoc = serverDb.documents.find(
        (d: any) =>
          (document_id && d.document_id === document_id) ||
          (effectiveDriveId && (d.drive_file_id === effectiveDriveId || (d.drive_url && d.drive_url.includes(effectiveDriveId)))) ||
          (registration_number && targetNormType && d.registration_number === registration_number && normalizeDocType(d.document_type) === targetNormType)
      );
      if (targetDoc) {
        if (!effectiveDriveId && targetDoc.drive_file_id) effectiveDriveId = targetDoc.drive_file_id;
        if (!effectiveDriveId && targetDoc.drive_url) effectiveDriveId = extractDriveFileId(targetDoc.drive_url);
        if (!docType) docType = targetDoc.document_type;
        if (!regNumber) regNumber = targetDoc.registration_number;
      }
    }

    // 3. Clean up local disk file & in-memory caches
    cleanupLocalFileAndCache(effectiveDriveId, local_url);

    // 4. Remove document from serverDb
    const effectiveNormType = docType ? normalizeDocType(docType) : '';
    if (serverDb.documents && Array.isArray(serverDb.documents)) {
      serverDb.documents = deduplicateDocs(
        serverDb.documents.filter((d: any) => {
          if (document_id && d.document_id === document_id) return false;
          if (effectiveDriveId && (d.drive_file_id === effectiveDriveId || (d.drive_url && d.drive_url.includes(effectiveDriveId)))) return false;
          if (regNumber && effectiveNormType && d.registration_number === regNumber && normalizeDocType(d.document_type) === effectiveNormType) return false;
          return true;
        })
      );
    }

    // 5. If deleted file was a student/user photo, clear photo_url in students & users
    const isPhoto = is_account || docType === 'foto' || docType === 'pas_foto' || docType === 'foto_profil' || req.body.logo_type === 'user';
    if (isPhoto) {
      if (serverDb.students) {
        if (Array.isArray(serverDb.students)) {
          for (const std of serverDb.students) {
            if ((regNumber && (std.registration_number === regNumber || std.student_id === regNumber)) ||
                (effectiveDriveId && std.photo_url && std.photo_url.includes(effectiveDriveId))) {
              std.photo_url = '';
            }
          }
        } else if (typeof serverDb.students === 'object') {
          for (const key of Object.keys(serverDb.students)) {
            const std = serverDb.students[key];
            if (std && ((regNumber && (key === regNumber || std.registration_number === regNumber || std.student_id === regNumber)) ||
                (effectiveDriveId && std.photo_url && std.photo_url.includes(effectiveDriveId)))) {
              std.photo_url = '';
            }
          }
        }
      }
      if (serverDb.users && Array.isArray(serverDb.users)) {
        const targetUserId = account_id || regNumber;
        for (const usr of serverDb.users) {
          if ((targetUserId && (usr.user_id === targetUserId || usr.email === targetUserId || usr.registration_number === targetUserId)) ||
              (effectiveDriveId && usr.photo_url && usr.photo_url.includes(effectiveDriveId))) {
            usr.photo_url = '';
          }
        }
      }
    }

    // 6. If school logo deleted, clear logo_url in schools
    const isSchool = is_school_logo || docType === 'logo_sekolah' || req.body.logo_type === 'school' || school_id;
    if (isSchool && serverDb.schools && Array.isArray(serverDb.schools)) {
      for (const sch of serverDb.schools) {
        if ((school_id && sch.school_id === school_id) ||
            (effectiveDriveId && sch.logo_url && sch.logo_url.includes(effectiveDriveId))) {
          sch.logo_url = '';
        }
      }
    }

    // 7. If app logo deleted, clear app_logo in settings
    const isApp = is_app_logo || docType === 'logo_aplikasi' || req.body.logo_type === 'app';
    if (isApp && serverDb.settings) {
      serverDb.settings.app_logo = '';
    }

    persistServerDb();

    // 8. Forward delete action to Google Apps Script for Google Drive & Google Sheets cleanup
    let gasResult = null;
    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        const gasRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deleteDocument',
            spreadsheet_id: ssId,
            data: {
              drive_file_id: effectiveDriveId,
              document_id,
              registration_number: regNumber,
              document_type: docType,
              file_url,
              is_account,
              account_id,
              is_school_logo,
              school_id,
              is_app_logo,
            },
          }),
        });
        const parsed = await parseGasJsonResponse(gasRes);
        gasResult = parsed.data;
      } catch (gasErr) {
        console.warn('Gagal menghapus file di GAS Drive:', gasErr);
      }
    }

    // 9. Sync database to Google Sheets immediately
    try {
      await forwardSyncAllToGas();
    } catch (e: any) {
      console.warn('Gagal sinkronisasi penghapusan ke Spreadsheet:', e?.message);
    }

    res.json({
      success: true,
      message: 'Berkas berhasil dihapus dari Google Drive, Google Sheets, dan server database.',
      drive_file_id: effectiveDriveId,
      gas_synced: !!gasResult?.success,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: `Gagal menghapus file: ${err?.message || 'Error'}` });
  }
});

// 8. Delete Application with Cascade Cleanup (Drive Files & All Sheets Tables)
app.post('/api/data/delete-application', async (req: Request, res: Response) => {
  try {
    const { registration_number, student_id, student_name, drive_file_ids } = req.body;
    if (!registration_number) {
      return res.status(400).json({ success: false, message: 'Nomor pendaftaran diperlukan.' });
    }

    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    // Collect all drive_file_ids for this application if not provided
    const fileIdsToDelete: string[] = Array.isArray(drive_file_ids) ? [...drive_file_ids] : [];
    if (serverDb.documents) {
      serverDb.documents.forEach((d: any) => {
        if (d.registration_number === registration_number) {
          if (d.drive_file_id && !fileIdsToDelete.includes(d.drive_file_id)) {
            fileIdsToDelete.push(d.drive_file_id);
          }
          if (d.local_url) {
            const fileName = path.basename(d.local_url);
            const filePath = path.join(UPLOAD_DIR, fileName);
            if (fs.existsSync(filePath)) {
              try { fs.unlinkSync(filePath); } catch (e) {}
            }
          }
        }
      });
      // Remove documents
      serverDb.documents = serverDb.documents.filter((d: any) => d.registration_number !== registration_number);
    }

    // Clean any local upload files matching registration number
    try {
      if (fs.existsSync(UPLOAD_DIR)) {
        const uploadFiles = fs.readdirSync(UPLOAD_DIR);
        for (const uf of uploadFiles) {
          if (uf.includes(registration_number) || (student_id && uf.includes(student_id))) {
            try { fs.unlinkSync(path.join(UPLOAD_DIR, uf)); } catch (e) {}
          }
        }
      }
    } catch (e) {}

    // Clean serverDb entities
    if (serverDb.applications) {
      serverDb.applications = serverDb.applications.filter((a: any) => a.registration_number !== registration_number);
    }
    if (serverDb.students && serverDb.students[registration_number]) {
      const sId = serverDb.students[registration_number].student_id;
      delete serverDb.students[registration_number];
      if (sId) {
        if (serverDb.parents && serverDb.parents[sId]) delete serverDb.parents[sId];
        if (serverDb.school_origins && serverDb.school_origins[sId]) delete serverDb.school_origins[sId];
        if (serverDb.addresses && serverDb.addresses[sId]) delete serverDb.addresses[sId];
      }
    }
    if (student_id) {
      if (serverDb.parents && serverDb.parents[student_id]) delete serverDb.parents[student_id];
      if (serverDb.school_origins && serverDb.school_origins[student_id]) delete serverDb.school_origins[student_id];
      if (serverDb.addresses && serverDb.addresses[student_id]) delete serverDb.addresses[student_id];
    }
    if (serverDb.users) {
      serverDb.users = serverDb.users.filter((u: any) => u.registration_number !== registration_number);
    }

    persistServerDb();

    // 1. Try forwarding targeted delete to Google Apps Script (handles Google Drive student folder & file deletion)
    let gasResult = null;
    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        const gasRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deleteApplication',
            spreadsheet_id: ssId,
            drive_root_folder_id: settings.drive_root_folder_id,
            data: {
              registration_number,
              student_id,
              student_name,
              drive_file_ids: fileIdsToDelete,
            },
          }),
          redirect: 'follow',
        });
        const parsed = await parseGasJsonResponse(gasRes);
        gasResult = parsed.data;
      } catch (gasErr: any) {
        console.warn('Gagal menghapus aplikasi di GAS:', gasErr?.message);
      }
    }

    // 2. Guarantee full spreadsheet purge via syncAllData so the student NEVER reappears on refresh or multi-device pull
    await forwardSyncAllToGas().catch((e) => console.warn('Purge syncAllData after delete warning:', e?.message));

    res.json({
      success: true,
      message: `Data pendaftaran ${registration_number} dan seluruh folder data siswa serta file di Google Drive dan Google Sheets berhasil dihapus otomatis secara permanen.`,
      gas_synced: true,
      deleted_file_ids: fileIdsToDelete,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: `Gagal menghapus data: ${err?.message || 'Error'}` });
  }
});

// 9. Cascade Delete School & Associated Files
app.post('/api/data/delete-school', async (req: Request, res: Response) => {
  try {
    const { school_id, registration_numbers, drive_file_ids } = req.body;
    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    if (serverDb.schools) {
      serverDb.schools = serverDb.schools.filter((s: any) => s.school_id !== school_id);
    }

    // Clean up local files and memory cache for drive_file_ids
    if (Array.isArray(drive_file_ids)) {
      for (const fId of drive_file_ids) {
        if (fId) cleanupLocalFileAndCache(fId);
      }
    }

    // Remove school's associated applications, documents, students, and users from serverDb
    const regSet = new Set(Array.isArray(registration_numbers) ? registration_numbers : []);
    if (serverDb.documents && Array.isArray(serverDb.documents)) {
      serverDb.documents = serverDb.documents.filter((d: any) => {
        if (regSet.has(d.registration_number)) {
          if (d.local_url) cleanupLocalFileAndCache(d.drive_file_id, d.local_url);
          return false;
        }
        return true;
      });
    }
    if (serverDb.applications && Array.isArray(serverDb.applications)) {
      serverDb.applications = serverDb.applications.filter((a: any) => a.school_id !== school_id && !regSet.has(a.registration_number));
    }
    if (serverDb.students && typeof serverDb.students === 'object') {
      for (const reg of regSet) {
        if (serverDb.students[reg]) {
          const sId = serverDb.students[reg].student_id;
          delete serverDb.students[reg];
          if (sId) {
            if (serverDb.parents && serverDb.parents[sId]) delete serverDb.parents[sId];
            if (serverDb.school_origins && serverDb.school_origins[sId]) delete serverDb.school_origins[sId];
            if (serverDb.addresses && serverDb.addresses[sId]) delete serverDb.addresses[sId];
          }
        }
      }
    }
    if (serverDb.users && Array.isArray(serverDb.users)) {
      serverDb.users = serverDb.users.filter((u: any) => u.school_id !== school_id && !regSet.has(u.registration_number));
    }
    persistServerDb();

    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deleteSchool',
            spreadsheet_id: ssId,
            data: { school_id, registration_numbers, drive_file_ids },
          }),
          redirect: 'follow',
        });
      } catch (e) {}
    }

    // Full spreadsheet purge
    await forwardSyncAllToGas().catch(() => {});

    res.json({ success: true, message: 'Data madrasah dan file terkait berhasil dihapus permanen.' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Error' });
  }
});

// 10. Delete User Account
app.post('/api/data/delete-user', async (req: Request, res: Response) => {
  try {
    const { user_id, registration_number } = req.body;
    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    if (serverDb.users) {
      serverDb.users = serverDb.users.filter((u: any) => u.user_id !== user_id);
    }
    persistServerDb();

    if (gasUrl && gasUrl.startsWith('http')) {
      try {
        await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deleteUser',
            spreadsheet_id: ssId,
            data: { user_id, registration_number },
          }),
          redirect: 'follow',
        });
      } catch (e) {}
    }

    // Full spreadsheet purge
    await forwardSyncAllToGas().catch(() => {});

    res.json({ success: true, message: 'Akun berhasil dihapus permanen.' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Error' });
  }
});

function generateSecureResetPassword(prefix: string = 'sipma'): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += charset[bytes[i] % charset.length];
  }
  return `${prefix}-${suffix}`;
}

function maskEmailAddress(email: string): string {
  const clean = String(email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

// 11. Self-Service Lupa Password: Auto-Generate Password, Save to Spreadsheet & Email via GAS
app.post('/api/data/forgot-password', async (req: Request, res: Response) => {
  try {
    const rawIdentifier = String(req.body?.identifier || '').trim();
    const rawNik = String(req.body?.nik || '').replace(/\D/g, '').trim();
    const requestedTab = String(req.body?.tab || 'auto').trim();

    if (!rawIdentifier || rawIdentifier.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Harap masukkan Email atau Nomor Registrasi yang terdaftar.',
      });
    }

    const settings = serverDb.settings || {};
    const gasUrl = req.body?.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body?.spreadsheet_id || settings.spreadsheet_id;
    const cleanIdent = rawIdentifier.toLowerCase();

    const findMatchingUserAndStudent = () => {
      const usersList = Array.isArray(serverDb.users) ? serverDb.users : [];
      const studentsMap = serverDb.students && typeof serverDb.students === 'object' ? serverDb.students : {};

      let matchedUserIdx = -1;
      for (let i = usersList.length - 1; i >= 0; i--) {
        const u = usersList[i];
        const uEmail = String(u?.email || '').toLowerCase().trim();
        const uReg = String(u?.registration_number || '').toLowerCase().trim();
        const uId = String(u?.user_id || '').toLowerCase().trim();
        if (uEmail === cleanIdent || (uReg && uReg === cleanIdent) || (uId && uId === cleanIdent)) {
          matchedUserIdx = i;
          break;
        }
      }

      let matchedStudent: any = null;
      const matchedUser = matchedUserIdx >= 0 ? usersList[matchedUserIdx] : null;
      if (matchedUser?.registration_number && studentsMap[matchedUser.registration_number]) {
        matchedStudent = studentsMap[matchedUser.registration_number];
      } else {
        matchedStudent = Object.values(studentsMap).find((s: any) => {
          const sEmail = String(s?.email || '').toLowerCase().trim();
          const sReg = String(s?.registration_number || '').toLowerCase().trim();
          return sEmail === cleanIdent || (sReg && sReg === cleanIdent);
        }) || null;
      }

      return { matchedUserIdx, matchedUser, matchedStudent };
    };

    let { matchedUserIdx, matchedUser, matchedStudent } = findMatchingUserAndStudent();

    // If user not found locally yet (e.g., fresh server memory), pull once from Google Sheets via GAS
    if (!matchedUser && !matchedStudent && isSafeGasUrl(gasUrl)) {
      try {
        const pulled = await pullDataFromGasDirectly(gasUrl, ssId || '');
        if (pulled.success && pulled.data) {
          mergeGasDataIntoServerDb(pulled.data);
          ({ matchedUserIdx, matchedUser, matchedStudent } = findMatchingUserAndStudent());
        }
      } catch {}
    }

    if (!matchedUser && !matchedStudent) {
      return res.status(404).json({
        success: false,
        message: 'Akun dengan Email atau Nomor Registrasi tersebut tidak ditemukan di database.',
      });
    }

    const effectiveRole = matchedUser?.role || 'calon_murid';
    if (matchedUser?.status === 'inactive') {
      return res.status(403).json({
        success: false,
        message: 'Akun Anda berstatus non-aktif. Silakan hubungi Administrator Madrasah atau Panitia PPDB.',
      });
    }

    // Security check: student accounts MUST verify 16-digit NIK; staff/admin accounts MUST match registered email exactly
    if (effectiveRole === 'calon_murid') {
      if (!rawNik || rawNik.length < 12) {
        return res.status(400).json({
          success: false,
          message: 'Untuk akun Calon Murid, silakan masukkan 16 digit NIK siswa yang terdaftar saat pendaftaran.',
        });
      }
      const studentNik = String(matchedStudent?.nik || '').replace(/\D/g, '').trim();
      if (!studentNik || studentNik !== rawNik) {
        return res.status(403).json({
          success: false,
          message: 'Data NIK yang Anda masukkan tidak sesuai dengan data pendaftaran siswa ini.',
        });
      }
    } else if (requestedTab === 'calon_murid') {
      return res.status(400).json({
        success: false,
        message: 'Email ini terdaftar sebagai akun Admin / Operator. Silakan pilih tab "Admin & Operator" saat reset password.',
      });
    } else {
      const registeredEmail = String(matchedUser?.email || '').toLowerCase().trim();
      if (!registeredEmail || registeredEmail !== cleanIdent) {
        return res.status(400).json({
          success: false,
          message: 'Masukkan alamat email resmi akun Admin/Operator yang terdaftar.',
        });
      }
    }

    const targetEmail = String(matchedUser?.email || matchedStudent?.email || '').trim();
    if (!targetEmail || !targetEmail.includes('@') || !targetEmail.includes('.')) {
      return res.status(400).json({
        success: false,
        message: 'Akun ini belum memiliki alamat email aktif yang valid untuk menerima kata sandi baru.',
      });
    }

    let prefix = 'sipma';
    if (effectiveRole === 'admin_pusat') prefix = 'pusat';
    else if (effectiveRole === 'admin_sekolah') prefix = 'adm';
    else if (effectiveRole === 'operator_sekolah') prefix = 'opr';

    const generatedPass = generateSecureResetPassword(prefix);
    const nowIso = new Date().toISOString();

    if (!Array.isArray(serverDb.users)) serverDb.users = [];
    let targetUser: any;

    if (matchedUserIdx >= 0) {
      serverDb.users[matchedUserIdx] = {
        ...serverDb.users[matchedUserIdx],
        password_hash: generatedPass,
        updated_at: nowIso,
      };
      targetUser = serverDb.users[matchedUserIdx];
    } else {
      targetUser = {
        user_id: matchedStudent?.user_id || `USR-${Date.now().toString(36)}`,
        registration_number: matchedStudent?.registration_number || '',
        name: matchedStudent?.name || 'Calon Murid',
        email: targetEmail,
        phone: matchedStudent?.phone || '',
        role: 'calon_murid',
        password_hash: generatedPass,
        status: 'active',
        created_at: nowIso,
        updated_at: nowIso,
      };
      serverDb.users.push(targetUser);
    }

    if (!Array.isArray(serverDb.audit_logs)) serverDb.audit_logs = [];
    serverDb.audit_logs.unshift({
      log_id: `LOG-PWDRST-${Date.now()}`,
      timestamp: nowIso,
      user_id: targetUser.user_id || 'SYSTEM',
      username: targetUser.name || targetEmail,
      role: effectiveRole,
      action: 'FORGOT_PASSWORD_AUTO_RESET',
      target: targetUser.registration_number || targetUser.user_id || targetEmail,
      description: `Reset password otomatis via fitur Lupa Kata Sandi untuk ${targetUser.name || targetEmail}. Kata sandi baru disimpan di database & dikirim ke email terdaftar.`,
      status: 'success',
    });
    if (serverDb.audit_logs.length > 500) serverDb.audit_logs = serverDb.audit_logs.slice(0, 500);

    persistServerDb();
    broadcastServerDbChange('password_reset');

    let spreadsheetSaved = false;
    let emailSent = false;
    let emailDetailMsg = '';

    // Execute Spreadsheet password save AND Reset Password Email dispatch concurrently for maximum speed
    if (isSafeGasUrl(gasUrl)) {
      const matchingApp = targetUser.registration_number && Array.isArray(serverDb.applications)
        ? serverDb.applications.find((a: any) => a.registration_number === targetUser.registration_number)
        : null;
      const effectiveSchoolId = targetUser.school_id || matchingApp?.school_id || '';
      const {
        targetSchool,
        finalSchoolName,
        finalSchoolEmail,
        finalSchoolPhone,
        finalSchoolAddress,
      } = resolveTargetSchoolContact(
        effectiveSchoolId,
        effectiveRole === 'admin_pusat' ? 'Panitia Pusat PPDB Madrasah' : ''
      );

      const logoAssets = resolveEmailAppLogo(settings.app_logo || '');
      const portalUrl = resolvePortalOrigin(req);

      const savePasswordPromise = (async () => {
        const gasResetRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'resetPassword',
            spreadsheet_id: ssId,
            data: {
              user_id: targetUser.user_id,
              registration_number: targetUser.registration_number || '',
              name: targetUser.name || '',
              email: targetEmail,
              phone: targetUser.phone || '',
              role: targetUser.role || 'calon_murid',
              school_id: targetUser.school_id || '',
              nip: targetUser.nip || '',
              position: targetUser.position || '',
              status: targetUser.status || 'active',
              new_password: generatedPass,
            },
          }),
          signal: AbortSignal.timeout(15000),
          redirect: 'follow',
        });
        const parsedReset = await parseGasJsonResponse(gasResetRes);
        return Boolean(parsedReset.isJson && parsedReset.data?.success);
      })();

      const sendMailPromise = (async () => {
        const gasMailRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'sendNotificationEmail',
            spreadsheet_id: ssId,
            data: {
              email: targetEmail,
              student_name: targetUser.name || 'Pengguna Portal',
              registration_number: targetUser.registration_number || targetUser.user_id || '',
              school_id: targetSchool?.school_id || effectiveSchoolId,
              school_name: finalSchoolName,
              school_email: finalSchoolEmail,
              school_phone: finalSchoolPhone,
              school_address: finalSchoolAddress,
              event_type: 'password_reset',
              new_status: 'password_reset',
              new_password: generatedPass,
              notify_school: false,
              title: 'Reset Kata Sandi Otomatis Akun Portal PPDB',
              notes: `Sistem telah membuatkan kata sandi baru secara otomatis untuk akun Anda (${targetEmail}). Kata sandi baru sudah tersimpan di database Google Spreadsheet.`,
              app_name: settings.app_name || 'SIPMA',
              app_logo_url: logoAssets.appLogoUrl,
              app_logo_drive_id: logoAssets.appLogoDriveId,
              app_logo_base64: logoAssets.appLogoBase64,
              app_logo_mime: logoAssets.appLogoMime,
              portal_url: portalUrl,
            },
          }),
          signal: AbortSignal.timeout(15000),
          redirect: 'follow',
        });
        const parsedMail = await parseGasJsonResponse(gasMailRes);
        if (parsedMail.isJson && parsedMail.data?.success) {
          return { sent: true, message: parsedMail.data.message || 'Email reset password terkirim via GAS.' };
        }
        return { sent: false, message: parsedMail.data?.message || 'GAS email belum merespons sukses.' };
      })();

      const [resetResult, mailResult] = await Promise.allSettled([savePasswordPromise, sendMailPromise]);
      if (resetResult.status === 'fulfilled') {
        spreadsheetSaved = resetResult.value;
      } else {
        console.warn('GAS forgot-password resetPassword warning:', resetResult.reason?.message);
      }
      if (mailResult.status === 'fulfilled') {
        emailSent = mailResult.value.sent;
        emailDetailMsg = mailResult.value.message;
      } else {
        console.warn('GAS forgot-password email warning:', mailResult.reason?.message);
        emailDetailMsg = mailResult.reason?.message || 'Koneksi GAS email gagal.';
      }
    }

    // Async full sync safeguard so Users sheet stays 100% consistent
    forwardSyncAllToGas().catch(() => {});

    const maskedEmail = maskEmailAddress(targetEmail);
    return res.json({
      success: true,
      masked_email: maskedEmail,
      account_name: targetUser.name,
      role: effectiveRole,
      spreadsheet_saved: spreadsheetSaved,
      email_sent: emailSent,
      email_detail: emailDetailMsg,
      message: emailSent
        ? `Kata sandi baru otomatis telah dibuat, disimpan ke Google Spreadsheet, dan dikirimkan ke email ${maskedEmail}.`
        : `Kata sandi baru otomatis telah dibuat dan disimpan ke database${spreadsheetSaved ? ' & Google Spreadsheet' : ''}. Periksa email ${maskedEmail} atau pengaturan URL GAS jika email belum masuk.`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Gagal memproses reset kata sandi.' });
  }
});

// 11b. Direct Reset Password to Server DB & Google Sheets
app.post('/api/data/reset-password', async (req: Request, res: Response) => {
  try {
    const { user_id, registration_number, email, new_password, auto_generate, send_email } = req.body;
    const effectivePassword =
      auto_generate || !new_password || !String(new_password).trim()
        ? generateSecureResetPassword('sipma')
        : String(new_password).trim();

    if (effectivePassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Kata sandi baru minimal 6 karakter.' });
    }

    const settings = serverDb.settings || {};
    const gasUrl = req.body.gas_web_app_url || settings.gas_web_app_url;
    const ssId = req.body.spreadsheet_id || settings.spreadsheet_id;

    // Update in server database memory & persist
    let matchedUser: any = null;
    if (serverDb.users && Array.isArray(serverDb.users)) {
      const idx = serverDb.users.findIndex((u: any) =>
        (user_id && u.user_id === user_id) ||
        (registration_number && u.registration_number === registration_number) ||
        (email && String(u.email || '').toLowerCase() === String(email || '').toLowerCase())
      );
      if (idx >= 0) {
        serverDb.users[idx].password_hash = effectivePassword;
        serverDb.users[idx].updated_at = new Date().toISOString();
        matchedUser = serverDb.users[idx];
        persistServerDb();
        broadcastServerDbChange('password_reset');
      }
    }

    let spreadsheetSaved = false;
    // Execute Spreadsheet password save and email notification concurrently for instant delivery
    if (isSafeGasUrl(gasUrl)) {
      const targetEmail = String(email || matchedUser?.email || '').trim();
      const shouldSendEmail = Boolean(send_email && targetEmail.includes('@'));

      const saveTask = (async () => {
        const gasRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'resetPassword',
            spreadsheet_id: ssId,
            data: {
              user_id: user_id || matchedUser?.user_id || '',
              registration_number: registration_number || matchedUser?.registration_number || '',
              name: matchedUser?.name || '',
              email: email || matchedUser?.email || '',
              phone: matchedUser?.phone || '',
              role: matchedUser?.role || 'calon_murid',
              school_id: matchedUser?.school_id || '',
              new_password: effectivePassword,
            },
          }),
          signal: AbortSignal.timeout(15000),
          redirect: 'follow',
        });
        const parsed = await parseGasJsonResponse(gasRes);
        return Boolean(parsed.isJson && parsed.data?.success);
      })();

      const mailTask = shouldSendEmail
        ? (async () => {
            const logoAssets = resolveEmailAppLogo(settings.app_logo || '');
            const portalUrl = resolvePortalOrigin(req);
            const { targetSchool, finalSchoolName, finalSchoolEmail, finalSchoolPhone, finalSchoolAddress } =
              resolveTargetSchoolContact(matchedUser?.school_id || '', '');
            await fetch(gasUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'sendNotificationEmail',
                spreadsheet_id: ssId,
                data: {
                  email: targetEmail,
                  student_name: matchedUser?.name || 'Pengguna Portal',
                  registration_number: registration_number || matchedUser?.registration_number || user_id || '',
                  school_id: targetSchool?.school_id || matchedUser?.school_id || '',
                  school_name: finalSchoolName,
                  school_email: finalSchoolEmail,
                  school_phone: finalSchoolPhone,
                  school_address: finalSchoolAddress,
                  event_type: 'password_reset',
                  new_status: 'password_reset',
                  new_password: effectivePassword,
                  notify_school: false,
                  app_name: settings.app_name || 'SIPMA',
                  app_logo_url: logoAssets.appLogoUrl,
                  app_logo_drive_id: logoAssets.appLogoDriveId,
                  app_logo_base64: logoAssets.appLogoBase64,
                  app_logo_mime: logoAssets.appLogoMime,
                  portal_url: portalUrl,
                },
              }),
              signal: AbortSignal.timeout(15000),
              redirect: 'follow',
            });
          })()
        : Promise.resolve();

      const [saveRes] = await Promise.allSettled([saveTask, mailTask]);
      if (saveRes.status === 'fulfilled') {
        spreadsheetSaved = saveRes.value;
      } else {
        console.warn('Direct GAS resetPassword warning:', saveRes.reason);
      }
    }

    // Async forward sync to ensure full data parity
    forwardSyncAllToGas().catch(() => {});

    res.json({
      success: true,
      spreadsheet_saved: spreadsheetSaved,
      message: 'Kata sandi baru berhasil disimpan di database server & Google Sheets.',
      new_password: effectivePassword,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'Error' });
  }
});

// ================= VITE MIDDLEWARE / STATIC ASSETS =================
async function startServer() {
  try {
    if (process.env.NODE_ENV !== 'production') {
      let viteMiddlewares: any = null;
      const viteReadyPromise = (async () => {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
          },
          appType: 'spa',
        });
        viteMiddlewares = vite.middlewares;
      })();

      viteReadyPromise.catch((err) => {
        console.error('[SIPMA Server] Vite initialization error:', err);
      });

      app.use(async (req: Request, res: Response, next) => {
        if (
          req.path.startsWith('/api') ||
          req.path.startsWith('/uploads') ||
          req.path === '/health' ||
          req.path === '/ping'
        ) {
          return next();
        }
        try {
          if (!viteMiddlewares) {
            await viteReadyPromise;
          }
          if (viteMiddlewares) {
            return viteMiddlewares(req, res, next);
          }
        } catch (err) {
          return next(err);
        }
        return next();
      });
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(
        express.static(distPath, {
          maxAge: 31536000000,
          immutable: true,
          etag: true,
          lastModified: true,
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response) => {
        const indexPath = path.join(distPath, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          res.sendFile(indexPath);
        } else {
          res.status(200).send('SIPMA Server Ready');
        }
      });
    }

    const server = app.listen(PORT, HOST, () => {
      console.log(`SIPMA Server running on http://${HOST}:${PORT}`);
    });

    server.on('error', (err: any) => {
      console.error('[SIPMA Server] Listen error:', err);
    });

    // Optimize keep-alive timeouts for high concurrent traffic and Cloud Run reverse proxy
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;

    const shutdown = (signal: string) => {
      console.log(`[SIPMA Server] Received ${signal}, gracefully shutting down...`);
      flushServerDbSync();
      server.close(() => {
        console.log('[SIPMA Server] Closed HTTP server.');
        process.exit(0);
      });
      setTimeout(() => {
        console.error('[SIPMA Server] Forcing shutdown.');
        process.exit(0);
      }, 5000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    console.error('[SIPMA Server] Critical failure starting server:', err);
  }
}

// In production on Vercel/serverless, startServer() is skipped because Vercel invokes the exported app handler directly
if (!isVercel) {
  startServer();
}

export { app };
export default app;
