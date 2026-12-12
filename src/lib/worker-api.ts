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

async function compressImageIfNeeded(
  file: File,
  maxBytes = 1024 * 1024,
  maxDim = 1920,
): Promise<File> {
  const type = (file.type || '').toLowerCase();
  if (!type.startsWith('image/') || type === 'image/gif' || type === 'image/svg+xml') {
    return file;
  }

  if (file.size <= maxBytes) {
    try {
      const bmp = await createImageBitmap(file);
      const ok = bmp.width <= maxDim && bmp.height <= maxDim;
      bmp.close();
      if (ok) return file;
    } catch {
      // Lanjut kompresi canvas bila createImageBitmap tidak tersedia
    }
  }

  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(el);
      };
      el.onerror = (err) => {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      };
      el.src = objectUrl;
    });
  } catch {
    return file;
  }

  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  if (!origW || !origH) return file;

  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  const targetType = type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  if (targetType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  const toBlob = (q: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, targetType, q));

  let quality = 0.85;
  let blob = await toBlob(quality);
  while (blob && blob.size > maxBytes && quality > 0.45) {
    quality -= 0.12;
    blob = await toBlob(quality);
  }

  if (!blob || blob.size >= file.size) return file;

  const nextExt = targetType === 'image/webp' ? '.webp' : '.jpg';
  const nextName = file.name.includes('.')
    ? file.name.replace(/\.[^.]+$/, nextExt)
    : `${file.name}${nextExt}`;

  return new File([blob], nextName, {
    type: targetType,
    lastModified: Date.now(),
  });
}

export async function uploadFileToR2(opts: {
  subfolder: 'announcements' | 'materials' | 'assignments' | 'avatars' | 'transfers';
  scopeId: number;
  file: File;
}): Promise<MediaAttachment> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
  }

  const uploadFile = await compressImageIfNeeded(opts.file).catch(() => opts.file);
  const safeName = sanitizeFilename(uploadFile.name);
  const rand = Math.random().toString(36).slice(2, 8);
  const objectPath = `v4/${opts.subfolder}/${opts.scopeId}/${Date.now()}_${rand}_${safeName}`;
  const contentType = uploadFile.type || opts.file.type || 'application/octet-stream';

  let putRes: Response;
  try {
    putRes = await fetch(
      `${ENV.WORKER_BASE_URL}/r2/upload?path=${encodeURIComponent(objectPath)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': contentType,
        },
        body: uploadFile,
      },
    );
  } catch {
    throw new Error(
      'Tidak dapat menghubungi Edge Worker E-Learniz v4. Pastikan koneksi internet aktif dan worker sudah dideploy.',
    );
  }

  const payload = (await putRes.json().catch(() => ({}))) as {
    error?: string;
    path?: string;
    publicUrl?: string;
    size?: number;
  };

  if (!putRes.ok || !payload.publicUrl) {
    throw new Error(
      payload.error || `Gagal mengunggah berkas ke Cloudflare R2 (HTTP ${putRes.status}).`,
    );
  }

  return {
    id: `${Date.now()}_${rand}`,
    url: payload.publicUrl,
    path: payload.path || objectPath,
    name: opts.file.name,
    mime: contentType,
    size: payload.size ?? uploadFile.size,
    kind: detectMediaKind(contentType, uploadFile.name),
  };
}

export async function deleteFileFromR2(path: string): Promise<void> {
  if (!path.startsWith('v4/')) return;
  await callWorker<{ ok: boolean }>('/r2/delete', { path }, true);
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
