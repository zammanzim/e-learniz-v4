import { createClient } from '@supabase/supabase-js';
import { ENV } from './env';

export const supabase = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_ANON_KEY, {
  db: {
    schema: 'v4',
  },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'elearniz_v4_auth',
  },
});

/**
 * Format password internal yang konsisten dengan Cloudflare Worker untuk siswa
 * yang mengaktifkan PIN / Password mandiri (mendukung PIN 4 digit maupun password panjang).
 */
export function formatProtectedStudentPassword(userId: number, rawSecret: string): string {
  return `elz4#${userId}#${rawSecret.trim()}`;
}

export function getStudentInternalEmail(userId: number): string {
  return `u_${userId}@student.elearniz.internal`;
}
