// ============================================================================
// Cloudflare Worker — E-Learniz v4 Edge API (Zero External Dependencies)
// Menangani:
//   1. POST /auth/student-open          -> Buka sesi JWT untuk siswa tanpa PIN (has_secret = false)
//   2. POST /auth/student-claim         -> Klaim pertama kali & pasang PIN/Password siswa
//   3. POST /auth/student-update-secret -> Pasang / ganti / lepas PIN oleh siswa sendiri (wajib JWT)
//   4. POST /admin/manage-user-auth     -> Reset PIN/Unlock siswa (class_admin/super_admin) & kelola auth staf
//   5. PUT  /r2/upload?path=v4/...      -> Upload streaming langsung ke R2 via native MEDIA_BUCKET binding
//   6. POST /r2/delete                  -> Hapus objek R2 via native MEDIA_BUCKET binding
//   7. POST /r2/list                    -> Daftar objek R2 di prefix v4/ untuk Studio Admin StorageManager
//   8. POST /presign                    -> Presign S3 fallback (opsional jika R2_ACCESS_KEY/R2_SECRET_KEY diset)
// ============================================================================

type WorkerEnv = Env & {
  SUPABASE_SERVICE_KEY?: string;
  R2_ACCESS_KEY?: string;
  R2_SECRET_KEY?: string;
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB per berkas

interface V4UserRow {
  id: number;
  auth_user_id: string | null;
  class_id: number | null;
  full_name: string;
  nickname: string;
  role: 'student' | 'teacher' | 'class_admin' | 'super_admin';
  is_claimed: boolean;
  has_secret: boolean;
  is_active: boolean;
}

const ALLOWED_V4_SUBFOLDERS = new Set([
  'announcements',
  'materials',
  'assignments',
  'avatars',
  'transfers',
]);

const FORBIDDEN_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'php', 'vbs', 'js', 'mjs', 'scr', 'msi', 'dll', 'com', 'hta', 'cpl', 'pif', 'reg', 'jar',
]);

const FORBIDDEN_MIMES = new Set([
  'application/x-msdownload',
  'application/x-executable',
  'application/x-sh',
  'application/x-bat',
  'text/javascript',
  'application/javascript',
  'application/x-httpd-php',
]);

const STAFF_ROLES = new Set(['teacher', 'class_admin', 'super_admin']);
const PRESIGN_EXPIRES_SECONDS = 120;

function isOriginAllowed(origin: string, env: WorkerEnv): boolean {
  if (!origin || origin === 'null') return true;
  const list = String(env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0 || list.includes('*') || list.includes(origin)) return true;

  let host = '';
  try {
    host = new URL(origin).hostname;
  } catch {
    return false;
  }
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.pages.dev') ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
  ) {
    return true;
  }

  return list.some((allowed) => {
    try {
      const h = new URL(allowed).hostname;
      return host === h || host.endsWith('.' + h);
    } catch {
      return false;
    }
  });
}

function corsHeaders(env: WorkerEnv, req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const ok = isOriginAllowed(origin, env);
  return {
    'Access-Control-Allow-Origin': ok ? origin || '*' : '',
    'Access-Control-Allow-Methods': 'POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data: unknown, status: number, env: WorkerEnv, req: Request): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(env, req) },
  });
}

// ────────────────────────────────────────────────────────────────────────────
// CRYPTO & SIGV4 HELPERS (Web Crypto API)
// ────────────────────────────────────────────────────────────────────────────

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(digest);
}

async function hmacBytes(keyBuf: BufferSource, text: string): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', keyBuf, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

async function signingKey(secret: string, dateStamp: string, region: string, service: string): Promise<Uint8Array<ArrayBuffer>> {
  const kDate = await hmacBytes(new TextEncoder().encode('AWS4' + secret), dateStamp);
  const kRegion = await hmacBytes(kDate, region);
  const kService = await hmacBytes(kRegion, service);
  return hmacBytes(kService, 'aws4_request');
}

function encodeKey(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Format password internal yang sama persis antara Frontend & Worker ketika
 * siswa memilih memasang PIN/Password sendiri (agar PIN 4 digit tetap lolos
 * syarat panjang password minimal 6 karakter milik Supabase Auth).
 */
function formatProtectedStudentPassword(userId: number, rawSecret: string): string {
  return `elz4#${userId}#${rawSecret.trim()}`;
}

/**
 * Password internal deterministik rahasia milik server untuk akun siswa
 * yang memilih mode TANPA PIN (has_secret = false). Tidak pernah diketahui browser.
 */
async function deriveOpenStudentPassword(serviceKey: string, userId: number): Promise<string> {
  const mac = await hmacBytes(new TextEncoder().encode(serviceKey), `elearniz-v4-open-student:${userId}`);
  return `elz4open#${userId}#${toHex(mac).slice(0, 32)}`;
}

function studentInternalEmail(userId: number): string {
  return `u_${userId}@student.elearniz.internal`;
}

async function presignS3Url(opts: {
  method: 'PUT' | 'DELETE' | 'GET';
  endpoint: string;
  bucket: string;
  key?: string;
  extraQuery?: Record<string, string>;
  accessKey: string;
  secretKey: string;
  region: string;
  expiresIn: number;
}): Promise<string> {
  const ep = new URL(opts.endpoint);
  const host = ep.host;
  const canonicalUri = opts.key ? `/${opts.bucket}/${encodeKey(opts.key)}` : `/${opts.bucket}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${opts.region}/s3/aws4_request`;

  const params = new URLSearchParams({
    ...(opts.extraQuery || {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${opts.accessKey}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(opts.expiresIn),
    'X-Amz-SignedHeaders': 'host',
  });

  const sortedQuery = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const payloadHash = 'UNSIGNED-PAYLOAD';
  const canonicalRequest = [opts.method, canonicalUri, sortedQuery, canonicalHeaders, 'host', payloadHash].join('\n');
  const hashedCanonical = await sha256Hex(canonicalRequest);
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, hashedCanonical].join('\n');
  const sKey = await signingKey(opts.secretKey, dateStamp, opts.region, 's3');
  const sigBytes = await hmacBytes(sKey, stringToSign);
  const sig = toHex(sigBytes);

  return `${opts.endpoint.replace(/\/$/, '')}${canonicalUri}?${sortedQuery}&X-Amz-Signature=${sig}`;
}

// ────────────────────────────────────────────────────────────────────────────
// SUPABASE ADMIN REST & AUTH HELPERS
// ────────────────────────────────────────────────────────────────────────────

function supaServiceHeaders(env: WorkerEnv, schema = 'v4'): Record<string, string> {
  return {
    apikey: env.SUPABASE_SERVICE_KEY || '',
    Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY || ''}`,
    'Content-Type': 'application/json',
    'Accept-Profile': schema,
    'Content-Profile': schema,
  };
}

async function getCallerAuthUserId(env: WorkerEnv, req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || auth.length < 20) return null;
  try {
    const base = env.SUPABASE_URL.replace(/\/$/, '');
    const res = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data?.id || null;
  } catch {
    return null;
  }
}

async function fetchV4UserByFilter(
  env: WorkerEnv,
  queryFilter: string,
  callerAuthHeader?: string,
): Promise<V4UserRow | null> {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers: Record<string, string> = env.SUPABASE_SERVICE_KEY
    ? supaServiceHeaders(env, 'v4')
    : {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: callerAuthHeader || `Bearer ${env.SUPABASE_ANON_KEY}`,
        'Accept-Profile': 'v4',
      };
  const res = await fetch(
    `${base}/rest/v1/users?${queryFilter}&select=id,auth_user_id,class_id,full_name,nickname,role,is_claimed,has_secret,is_active&limit=1`,
    { headers },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as V4UserRow[];
  return rows[0] || null;
}

async function getAuthenticatedCaller(
  env: WorkerEnv,
  req: Request,
): Promise<{ authUserId: string; caller: V4UserRow } | null> {
  const authHeader = req.headers.get('Authorization') || '';
  const authUserId = await getCallerAuthUserId(env, req);
  if (!authUserId) return null;
  const caller = await fetchV4UserByFilter(env, `auth_user_id=eq.${authUserId}`, authHeader);
  if (!caller || !caller.is_active) return null;
  return { authUserId, caller };
}

async function patchV4User(env: WorkerEnv, userId: number, patch: Record<string, unknown>): Promise<boolean> {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(`${base}/rest/v1/users?id=eq.${userId}`, {
    method: 'PATCH',
    headers: { ...supaServiceHeaders(env, 'v4'), Prefer: 'return=minimal' },
    body: JSON.stringify(patch),
  });
  return res.ok;
}

/**
 * Pastikan baris siswa di v4.users memiliki akun auth.users yang sesuai,
 * dan set password-nya ke targetPassword. Mengembalikan auth_user_id.
 */
async function ensureStudentAuthAccount(
  env: WorkerEnv,
  student: V4UserRow,
  targetPassword: string,
): Promise<{ authUserId: string; email: string }> {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const email = studentInternalEmail(student.id);
  const serviceKey = env.SUPABASE_SERVICE_KEY || '';
  const adminHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  if (student.auth_user_id) {
    const upd = await fetch(`${base}/auth/v1/admin/users/${student.auth_user_id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        email,
        password: targetPassword,
        email_confirm: true,
        app_metadata: { v4_user_id: student.id, role: 'student' },
      }),
    });
    if (upd.ok) {
      return { authUserId: student.auth_user_id, email };
    }
  }

  // Buat akun auth baru untuk siswa ini
  const createRes = await fetch(`${base}/auth/v1/admin/users`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email,
      password: targetPassword,
      email_confirm: true,
      user_metadata: { full_name: student.full_name, nickname: student.nickname },
      app_metadata: { v4_user_id: student.id, role: 'student' },
    }),
  });

  if (createRes.ok) {
    const created = (await createRes.json()) as { id: string };
    await patchV4User(env, student.id, { auth_user_id: created.id });
    return { authUserId: created.id, email };
  }

  // Jika email sudah ada di auth.users namun belum terhubung ke v4.users.auth_user_id, cari lewat list users
  const listRes = await fetch(`${base}/auth/v1/admin/users?page=1&per_page=1000`, { headers: adminHeaders });
  if (listRes.ok) {
    const payload = (await listRes.json()) as { users?: Array<{ id: string; email?: string }> };
    const found = payload.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) {
      await fetch(`${base}/auth/v1/admin/users/${found.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ password: targetPassword, email_confirm: true }),
      });
      await patchV4User(env, student.id, { auth_user_id: found.id });
      return { authUserId: found.id, email };
    }
  }

  throw new Error('Gagal menyiapkan akun autentikasi siswa di server.');
}

async function signInWithEmailPassword(env: WorkerEnv, email: string, password: string) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error('Gagal menerbitkan sesi login.');
  }
  return (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    token_type: string;
  };
}

// ────────────────────────────────────────────────────────────────────────────
// VALIDASI PATH MEDIA R2 v4
// Format wajib: v4/<subfolder>/<class_or_user_id>/<namafile>
// ────────────────────────────────────────────────────────────────────────────

function validateV4MediaPath(
  path: string,
  caller: V4UserRow,
): { ok: boolean; reason?: string } {
  if (!path || path.length > 512 || path.startsWith('/') || path.includes('..') || path.includes('\\')) {
    return { ok: false, reason: 'Format path tidak valid.' };
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(path)) {
    return { ok: false, reason: 'Nama berkas mengandung karakter tidak valid.' };
  }

  const parts = path.split('/');
  if (parts.length < 4 || parts[0] !== 'v4') {
    return { ok: false, reason: 'Path harus berada di dalam namespace v4/<kategori>/<id>/<berkas>.' };
  }

  const subfolder = parts[1];
  const scopeId = Number(parts[2]);
  if (!ALLOWED_V4_SUBFOLDERS.has(subfolder) || !Number.isFinite(scopeId)) {
    return { ok: false, reason: 'Subfolder atau ID cakupan tidak diizinkan.' };
  }

  if (caller.role === 'super_admin') return { ok: true };

  if (subfolder === 'avatars') {
    if (scopeId === caller.id) return { ok: true };
    if (caller.role === 'class_admin') return { ok: true };
    return { ok: false, reason: 'Hanya boleh mengubah foto profil milik sendiri.' };
  }

  if (subfolder === 'transfers') {
    if (caller.class_id === scopeId) return { ok: true };
    return { ok: false, reason: 'Hanya anggota kelas terkait yang boleh mengunggah ke ruang kelas ini.' };
  }

  // announcements, materials, assignments -> wajib staff di kelas tsb
  if (STAFF_ROLES.has(caller.role) && caller.class_id === scopeId) {
    return { ok: true };
  }

  return { ok: false, reason: 'Hanya guru atau pengurus kelas yang diizinkan mengunggah lampiran konten.' };
}

// ────────────────────────────────────────────────────────────────────────────
// ROUTE HANDLERS
// ────────────────────────────────────────────────────────────────────────────

async function handleStudentOpen(req: Request, env: WorkerEnv): Promise<Response> {
  const serviceKey = env.SUPABASE_SERVICE_KEY;
  if (!serviceKey) {
    return json({ error: 'Konfigurasi SUPABASE_SERVICE_KEY di Worker belum lengkap.' }, 500, env, req);
  }
  const body = (await req.json().catch(() => null)) as { userId?: number; skipSecret?: boolean } | null;
  const userId = Number(body?.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return json({ error: 'ID siswa tidak valid.' }, 400, env, req);
  }

  const student = await fetchV4UserByFilter(env, `id=eq.${userId}`);
  if (!student || !student.is_active) {
    return json({ error: 'Data siswa tidak ditemukan atau tidak aktif.' }, 404, env, req);
  }
  if (student.role !== 'student') {
    return json({ error: 'Akun staf wajib masuk melalui form Guru / Admin menggunakan password.' }, 403, env, req);
  }
  if (student.has_secret) {
    return json({ error: 'Akun ini dilindungi PIN/Password. Silakan masukkan PIN/Password kamu.' }, 403, env, req);
  }

  const internalPw = await deriveOpenStudentPassword(serviceKey, student.id);
  const email = studentInternalEmail(student.id);

  // Fast-path: jika akun auth sudah terdaftar & claimed tanpa PIN, langsung terbitkan token tanpa PUT admin ulang
  if (student.auth_user_id && student.is_claimed) {
    try {
      const session = await signInWithEmailPassword(env, email, internalPw);
      return json({ session }, 200, env, req);
    } catch {
      // Fallback ke ensureStudentAuthAccount jika password belum tersinkron
    }
  }

  await ensureStudentAuthAccount(env, student, internalPw);

  if (body?.skipSecret && !student.is_claimed) {
    await patchV4User(env, student.id, { is_claimed: true, has_secret: false });
  }

  const session = await signInWithEmailPassword(env, email, internalPw);
  return json({ session }, 200, env, req);
}

async function handleStudentClaim(req: Request, env: WorkerEnv): Promise<Response> {
  if (!env.SUPABASE_SERVICE_KEY) {
    return json({ error: 'Konfigurasi SUPABASE_SERVICE_KEY di Worker belum lengkap.' }, 500, env, req);
  }
  const body = (await req.json().catch(() => null)) as { userId?: number; secret?: string } | null;
  const userId = Number(body?.userId);
  const rawSecret = String(body?.secret || '').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return json({ error: 'ID siswa tidak valid.' }, 400, env, req);
  }
  if (rawSecret.length < 4 || rawSecret.length > 64) {
    return json({ error: 'PIN / Password minimal 4 karakter.' }, 400, env, req);
  }

  const student = await fetchV4UserByFilter(env, `id=eq.${userId}`);
  if (!student || !student.is_active || student.role !== 'student') {
    return json({ error: 'Data siswa tidak valid.' }, 404, env, req);
  }
  if (student.has_secret) {
    return json({ error: 'Akun ini sudah memiliki PIN/Password. Hubungi pengurus kelas jika lupa.' }, 409, env, req);
  }

  const formattedPw = formatProtectedStudentPassword(student.id, rawSecret);
  const { email } = await ensureStudentAuthAccount(env, student, formattedPw);
  await patchV4User(env, student.id, { is_claimed: true, has_secret: true });

  const session = await signInWithEmailPassword(env, email, formattedPw);
  return json({ session }, 200, env, req);
}

async function handleStudentUpdateSecret(req: Request, env: WorkerEnv): Promise<Response> {
  const serviceKey = env.SUPABASE_SERVICE_KEY;
  if (!serviceKey) {
    return json({ error: 'Konfigurasi SUPABASE_SERVICE_KEY di Worker belum lengkap.' }, 500, env, req);
  }
  const callerAuthId = await getCallerAuthUserId(env, req);
  if (!callerAuthId) {
    return json({ error: 'Sesi login tidak valid. Silakan masuk ulang.' }, 401, env, req);
  }

  const caller = await fetchV4UserByFilter(env, `auth_user_id=eq.${callerAuthId}`);
  if (!caller || caller.role !== 'student') {
    return json({ error: 'Endpoint ini khusus untuk akun siswa.' }, 403, env, req);
  }

  const body = (await req.json().catch(() => null)) as { mode?: 'set' | 'remove'; newSecret?: string } | null;
  if (body?.mode === 'remove') {
    const openPw = await deriveOpenStudentPassword(serviceKey, caller.id);
    const { email } = await ensureStudentAuthAccount(env, caller, openPw);
    await patchV4User(env, caller.id, { is_claimed: true, has_secret: false });
    const session = await signInWithEmailPassword(env, email, openPw);
    return json({ session, has_secret: false }, 200, env, req);
  }

  const newSecret = String(body?.newSecret || '').trim();
  if (newSecret.length < 4 || newSecret.length > 64) {
    return json({ error: 'PIN / Password baru minimal 4 karakter.' }, 400, env, req);
  }

  const formattedPw = formatProtectedStudentPassword(caller.id, newSecret);
  const { email } = await ensureStudentAuthAccount(env, caller, formattedPw);
  await patchV4User(env, caller.id, { is_claimed: true, has_secret: true });
  const session = await signInWithEmailPassword(env, email, formattedPw);
  return json({ session, has_secret: true }, 200, env, req);
}

async function handleAdminManageUserAuth(req: Request, env: WorkerEnv): Promise<Response> {
  const serviceKey = env.SUPABASE_SERVICE_KEY;
  if (!serviceKey) {
    return json({ error: 'Konfigurasi SUPABASE_SERVICE_KEY di Worker belum lengkap.' }, 500, env, req);
  }
  const callerAuthId = await getCallerAuthUserId(env, req);
  if (!callerAuthId) {
    return json({ error: 'Belum login sebagai admin.' }, 401, env, req);
  }

  const caller = await fetchV4UserByFilter(env, `auth_user_id=eq.${callerAuthId}`);
  if (!caller || (caller.role !== 'super_admin' && caller.role !== 'class_admin')) {
    return json({ error: 'Hanya class_admin atau super_admin yang memiliki akses.' }, 403, env, req);
  }

  const body = (await req.json().catch(() => null)) as {
    action?: 'reset_student_secret' | 'provision_staff';
    targetUserId?: number;
    email?: string;
    password?: string;
  } | null;

  if (body?.action === 'reset_student_secret') {
    const targetId = Number(body.targetUserId);
    const target = await fetchV4UserByFilter(env, `id=eq.${targetId}`);
    if (!target || target.role !== 'student') {
      return json({ error: 'Siswa tidak ditemukan.' }, 404, env, req);
    }
    if (caller.role === 'class_admin' && caller.class_id !== target.class_id) {
      return json({ error: 'Tidak bisa mereset siswa dari kelas lain.' }, 403, env, req);
    }

    const openPw = await deriveOpenStudentPassword(serviceKey, target.id);
    await ensureStudentAuthAccount(env, target, openPw);
    await patchV4User(env, target.id, { is_claimed: false, has_secret: false });
    return json({ ok: true }, 200, env, req);
  }

  if (body?.action === 'provision_staff') {
    if (caller.role !== 'super_admin') {
      return json({ error: 'Hanya super_admin yang dapat mengelola kredensial login staf/guru.' }, 403, env, req);
    }
    const targetId = Number(body.targetUserId);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    if (!targetId || !email.includes('@') || password.length < 6) {
      return json({ error: 'Email staf valid & password minimal 6 karakter wajib diisi.' }, 400, env, req);
    }

    const target = await fetchV4UserByFilter(env, `id=eq.${targetId}`);
    if (!target || target.role === 'student') {
      return json({ error: 'Baris profil staf tidak ditemukan.' }, 404, env, req);
    }

    const base = env.SUPABASE_URL.replace(/\/$/, '');
    const adminHeaders = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    };

    if (target.auth_user_id) {
      const upd = await fetch(`${base}/auth/v1/admin/users/${target.auth_user_id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ email, password, email_confirm: true }),
      });
      if (!upd.ok) return json({ error: 'Gagal memperbarui kredensial staf.' }, 500, env, req);
      await patchV4User(env, target.id, { is_claimed: true, has_secret: true });
      return json({ ok: true, authUserId: target.auth_user_id }, 200, env, req);
    }

    const crt = await fetch(`${base}/auth/v1/admin/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: target.full_name, nickname: target.nickname },
        app_metadata: { v4_user_id: target.id, role: target.role },
      }),
    });
    if (!crt.ok) return json({ error: 'Gagal membuat akun login staf (cek apakah email sudah dipakai).' }, 400, env, req);
    const created = (await crt.json()) as { id: string };
    await patchV4User(env, target.id, { auth_user_id: created.id, is_claimed: true, has_secret: true });
    return json({ ok: true, authUserId: created.id }, 200, env, req);
  }

  return json({ error: 'Aksi admin tidak dikenal.' }, 400, env, req);
}

async function handleR2Upload(req: Request, env: WorkerEnv): Promise<Response> {
  if (!env.MEDIA_BUCKET) {
    return json({ error: 'Binding R2 MEDIA_BUCKET di Worker belum dikonfigurasi.' }, 500, env, req);
  }

  const auth = await getAuthenticatedCaller(env, req);
  if (!auth) {
    return json({ error: 'Wajib login terlebih dahulu.' }, 401, env, req);
  }

  const url = new URL(req.url);
  const path = String(url.searchParams.get('path') || '').replace(/^\/+/, '');
  const check = validateV4MediaPath(path, auth.caller);
  if (!check.ok) {
    return json({ error: check.reason || 'Path tidak diizinkan.' }, 403, env, req);
  }

  const contentType = (req.headers.get('Content-Type') || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const ext = (path.split('.').pop() || '').toLowerCase();
  if (FORBIDDEN_EXTENSIONS.has(ext) || FORBIDDEN_MIMES.has(contentType)) {
    return json({ error: `Berkas .${ext} ditolak demi keamanan sistem.` }, 400, env, req);
  }

  const contentLength = Number(req.headers.get('Content-Length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    return json({ error: 'Ukuran berkas melebihi batas maksimal 25 MB.' }, 413, env, req);
  }

  if (!req.body) {
    return json({ error: 'Isi berkas kosong.' }, 400, env, req);
  }

  const uploaded = await env.MEDIA_BUCKET.put(path, req.body, {
    httpMetadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: {
      uploadedBy: String(auth.caller.id),
    },
  });

  if (uploaded && uploaded.size > MAX_UPLOAD_BYTES) {
    await env.MEDIA_BUCKET.delete(path);
    return json({ error: 'Ukuran berkas melebihi batas maksimal 25 MB.' }, 413, env, req);
  }

  const publicUrl = `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/${encodeKey(path)}`;
  return json(
    {
      ok: true,
      path,
      publicUrl,
      size: uploaded?.size ?? contentLength,
      etag: uploaded?.httpEtag ?? '',
    },
    200,
    env,
    req,
  );
}

async function handleR2Delete(req: Request, env: WorkerEnv): Promise<Response> {
  if (!env.MEDIA_BUCKET) {
    return json({ error: 'Binding R2 MEDIA_BUCKET di Worker belum dikonfigurasi.' }, 500, env, req);
  }

  const auth = await getAuthenticatedCaller(env, req);
  if (!auth) {
    return json({ error: 'Wajib login terlebih dahulu.' }, 401, env, req);
  }

  const body = (await req.json().catch(() => null)) as { path?: string } | null;
  const path = String(body?.path || '').replace(/^\/+/, '');
  const check = validateV4MediaPath(path, auth.caller);
  if (!check.ok) {
    return json({ error: check.reason || 'Path tidak diizinkan.' }, 403, env, req);
  }

  await env.MEDIA_BUCKET.delete(path);
  return json({ ok: true, path }, 200, env, req);
}

async function handlePresign(req: Request, env: WorkerEnv): Promise<Response> {
  if (!env.R2_ENDPOINT || !env.R2_BUCKET || !env.R2_ACCESS_KEY || !env.R2_SECRET_KEY) {
    return json(
      { error: 'Endpoint /presign membutuhkan secret S3 R2. Gunakan /r2/upload dan /r2/delete.' },
      501,
      env,
      req,
    );
  }

  const auth = await getAuthenticatedCaller(env, req);
  if (!auth) {
    return json({ error: 'Wajib login terlebih dahulu.' }, 401, env, req);
  }

  const body = (await req.json().catch(() => null)) as {
    op?: 'put' | 'delete';
    path?: string;
    contentType?: string;
  } | null;

  const op = body?.op === 'delete' ? 'delete' : 'put';
  const path = String(body?.path || '').replace(/^\/+/, '');
  const check = validateV4MediaPath(path, auth.caller);
  if (!check.ok) {
    return json({ error: check.reason || 'Path tidak diizinkan.' }, 403, env, req);
  }

  const region = env.R2_REGION || 'auto';
  if (op === 'put') {
    const contentType = String(body?.contentType || 'application/octet-stream').toLowerCase();
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (FORBIDDEN_EXTENSIONS.has(ext) || FORBIDDEN_MIMES.has(contentType)) {
      return json({ error: `Berkas .${ext} ditolak demi keamanan sistem.` }, 400, env, req);
    }

    const signed = await presignS3Url({
      method: 'PUT',
      endpoint: env.R2_ENDPOINT,
      bucket: env.R2_BUCKET,
      key: path,
      accessKey: env.R2_ACCESS_KEY,
      secretKey: env.R2_SECRET_KEY,
      region,
      expiresIn: PRESIGN_EXPIRES_SECONDS,
    });
    const publicUrl = `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/${encodeKey(path)}`;
    return json({ url: signed, method: 'PUT', publicUrl, path, expiresIn: PRESIGN_EXPIRES_SECONDS }, 200, env, req);
  }

  const signed = await presignS3Url({
    method: 'DELETE',
    endpoint: env.R2_ENDPOINT,
    bucket: env.R2_BUCKET,
    key: path,
    accessKey: env.R2_ACCESS_KEY,
    secretKey: env.R2_SECRET_KEY,
    region,
    expiresIn: PRESIGN_EXPIRES_SECONDS,
  });
  return json({ url: signed, method: 'DELETE', path, expiresIn: PRESIGN_EXPIRES_SECONDS }, 200, env, req);
}

async function handleR2List(req: Request, env: WorkerEnv): Promise<Response> {
  const auth = await getAuthenticatedCaller(env, req);
  if (!auth) return json({ error: 'Wajib login sebagai admin.' }, 401, env, req);

  const caller = auth.caller;
  if (caller.role !== 'super_admin' && caller.role !== 'class_admin') {
    return json({ error: 'Hanya admin yang dapat melihat daftar storage R2.' }, 403, env, req);
  }

  const body = (await req.json().catch(() => null)) as { prefix?: string } | null;
  let prefix = String(body?.prefix || 'v4/').replace(/^\/+/, '');
  if (!prefix.startsWith('v4/')) prefix = 'v4/';

  const pubBase = env.PUBLIC_BASE_URL.replace(/\/$/, '');
  const items: Array<{ key: string; size: number; lastModified: string; publicUrl: string }> = [];

  if (env.MEDIA_BUCKET) {
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
      const listed = await env.MEDIA_BUCKET.list({ prefix, limit: 500, cursor });
      for (const obj of listed.objects) {
        if (caller.role === 'class_admin') {
          const parts = obj.key.split('/');
          const subfolder = parts[1];
          const scopeId = Number(parts[2]);
          if (subfolder !== 'avatars' && scopeId !== caller.class_id) continue;
        }
        items.push({
          key: obj.key,
          size: obj.size,
          lastModified: obj.uploaded.toISOString(),
          publicUrl: `${pubBase}/${encodeKey(obj.key)}`,
        });
      }
      if (!listed.truncated) break;
      cursor = listed.cursor;
    }
    return json({ items }, 200, env, req);
  }

  if (!env.R2_ENDPOINT || !env.R2_BUCKET || !env.R2_ACCESS_KEY || !env.R2_SECRET_KEY) {
    return json({ error: 'Konfigurasi R2 di Worker belum lengkap.' }, 500, env, req);
  }

  const listUrl = await presignS3Url({
    method: 'GET',
    endpoint: env.R2_ENDPOINT,
    bucket: env.R2_BUCKET,
    extraQuery: { 'list-type': '2', prefix, 'max-keys': '500' },
    accessKey: env.R2_ACCESS_KEY,
    secretKey: env.R2_SECRET_KEY,
    region: env.R2_REGION || 'auto',
    expiresIn: 60,
  });

  const r2Res = await fetch(listUrl);
  if (!r2Res.ok) {
    return json({ error: `Gagal membaca daftar objek R2 (HTTP ${r2Res.status}).` }, 502, env, req);
  }

  const xml = await r2Res.text();
  const blockRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(xml)) !== null) {
    const block = match[1];
    const key = block.match(/<Key>([\s\S]*?)<\/Key>/)?.[1] || '';
    const size = Number(block.match(/<Size>(\d+)<\/Size>/)?.[1] || '0');
    const lastModified = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/)?.[1] || '';
    if (key) {
      if (caller.role === 'class_admin') {
        const parts = key.split('/');
        const subfolder = parts[1];
        const scopeId = Number(parts[2]);
        if (subfolder !== 'avatars' && scopeId !== caller.class_id) continue;
      }
      items.push({
        key,
        size,
        lastModified,
        publicUrl: `${pubBase}/${encodeKey(key)}`,
      });
    }
  }

  return json({ items }, 200, env, req);
}

export default {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env, req) });
    }

    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      return json({ error: 'Konfigurasi Supabase di Worker belum lengkap.' }, 500, env, req);
    }

    const pathname = new URL(req.url).pathname;
    try {
      if (req.method === 'PUT' && pathname === '/r2/upload') {
        return await handleR2Upload(req, env);
      }

      if (req.method !== 'POST') {
        return json({ error: 'Metode HTTP tidak didukung untuk endpoint ini.' }, 405, env, req);
      }

      if (pathname === '/r2/delete') return await handleR2Delete(req, env);
      if (pathname === '/r2/list') return await handleR2List(req, env);
      if (pathname === '/presign') return await handlePresign(req, env);

      if (pathname === '/auth/student-open') return await handleStudentOpen(req, env);
      if (pathname === '/auth/student-claim') return await handleStudentClaim(req, env);
      if (pathname === '/auth/student-update-secret') return await handleStudentUpdateSecret(req, env);
      if (pathname === '/admin/manage-user-auth') return await handleAdminManageUserAuth(req, env);

      return json({ error: `Endpoint ${pathname} tidak ditemukan.` }, 404, env, req);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan internal pada Worker.';
      console.error(JSON.stringify({ message: 'worker_error', method: req.method, path: pathname, error: msg }));
      return json({ error: msg }, 500, env, req);
    }
  },
} satisfies ExportedHandler<WorkerEnv>;
