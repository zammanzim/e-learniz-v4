import { ENV } from './env';
import { supabase } from './supabase';
import type { MediaAttachment } from '@/types/database';

interface WorkerSessionPayload {
  session: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    token_type: string;
  };
  has_secret?: boolean;
}

async function callWorker<T>(
  path: string,
  body: Record<string, unknown>,
  withAuth = false,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (withAuth) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${ENV.WORKER_BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      'Tidak dapat menghubungi Edge Worker E-Learniz v4. Pastikan koneksi internet aktif dan worker sudah dideploy.',
    );
  }

  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Permintaan gagal (HTTP ${res.status}).`);
  }

  return payload;
}

export async function openUnprotectedStudentSession(userId: number, skipSecret = false) {
  const data = await callWorker<WorkerSessionPayload>('/auth/student-open', {
    userId,
    skipSecret,
  });
  const { error } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw new Error(error.message);
}

export async function claimStudentWithSecret(userId: number, secret: string) {
  const data = await callWorker<WorkerSessionPayload>('/auth/student-claim', {
    userId,
    secret,
  });
  const { error } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw new Error(error.message);
}

export async function updateOwnStudentSecret(mode: 'set' | 'remove', newSecret?: string) {
  const data = await callWorker<WorkerSessionPayload>(
    '/auth/student-update-secret',
    { mode, newSecret },
    true,
  );
  const { error } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw new Error(error.message);
  return data.has_secret ?? mode === 'set';
}

export async function adminResetStudentSecret(targetUserId: number) {
  return callWorker<{ ok: boolean }>(
    '/admin/manage-user-auth',
    { action: 'reset_student_secret', targetUserId },
    true,
  );
}

export async function adminProvisionStaffAuth(
  targetUserId: number,
  email: string,
  password: string,
) {
  return callWorker<{ ok: boolean; authUserId: string }>(
    '/admin/manage-user-auth',
    { action: 'provision_staff', targetUserId, email, password },
    true,
  );
}

export function detectMediaKind(mime: string, filename: string): MediaAttachment['kind'] {
  const lowerMime = mime.toLowerCase();
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (lowerMime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif'].includes(ext)) {
    return 'image';
  }
  if (lowerMime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (lowerMime.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) {
    return 'video';
  }
  if (lowerMime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
    return 'audio';
  }
  return 'file';
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'berkas';
}

export async function uploadFileToR2(opts: {
  subfolder: 'announcements' | 'materials' | 'assignments' | 'avatars' | 'transfers';
  scopeId: number;
  file: File;
}): Promise<MediaAttachment> {
  const safeName = sanitizeFilename(opts.file.name);
  const rand = Math.random().toString(36).slice(2, 8);
  const objectPath = `v4/${opts.subfolder}/${opts.scopeId}/${Date.now()}_${rand}_${safeName}`;
  const contentType = opts.file.type || 'application/octet-stream';

  const presigned = await callWorker<{
    url: string;
    publicUrl: string;
    path: string;
  }>(
    '/presign',
    { op: 'put', path: objectPath, contentType },
    true,
  );

  const putRes = await fetch(presigned.url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: opts.file,
  });

  if (!putRes.ok) {
    throw new Error(`Gagal mengunggah berkas ke Cloudflare R2 (HTTP ${putRes.status}).`);
  }

  return {
    id: `${Date.now()}_${rand}`,
    url: presigned.publicUrl,
    path: presigned.path,
    name: opts.file.name,
    mime: contentType,
    size: opts.file.size,
    kind: detectMediaKind(contentType, opts.file.name),
  };
}

export async function deleteFileFromR2(path: string): Promise<void> {
  if (!path.startsWith('v4/')) return;
  const presigned = await callWorker<{ url: string }>(
    '/presign',
    { op: 'delete', path },
    true,
  );
  const delRes = await fetch(presigned.url, { method: 'DELETE' });
  if (!delRes.ok && delRes.status !== 404) {
    throw new Error(`Gagal menghapus objek R2 (HTTP ${delRes.status}).`);
  }
}

export interface R2StoredObject {
  key: string;
  size: number;
  lastModified: string;
  publicUrl: string;
}

export async function listR2Objects(prefix = 'v4/'): Promise<R2StoredObject[]> {
  const data = await callWorker<{ items: R2StoredObject[] }>('/r2/list', { prefix }, true);
  return data.items || [];
}
