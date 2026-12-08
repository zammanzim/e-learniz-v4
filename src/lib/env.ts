export const ENV = {
  SUPABASE_URL:
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
    'https://vttmwtlqzbbiaromohrp.supabase.co',
  SUPABASE_ANON_KEY:
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ0dG13dGxxemJiaWFyb21vaHJwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyNjg4NTMsImV4cCI6MjA4MDg0NDg1M30.16SwOEqD5ZNAgk1oWhLrL41Eqw4kkeAKTyHxkSqmpiY',
  WORKER_BASE_URL: (
    (import.meta.env.VITE_WORKER_BASE_URL as string | undefined) ||
    'https://elearniz-v4-worker.nizzcuy.workers.dev'
  ).replace(/\/$/, ''),
  R2_PUBLIC_BASE: (
    (import.meta.env.VITE_R2_PUBLIC_BASE as string | undefined) ||
    'https://media-v3.e-learniz.my.id'
  ).replace(/\/$/, ''),
  DEFAULT_CLASS_SLUG:
    (import.meta.env.VITE_DEFAULT_CLASS_SLUG as string | undefined) || 'xirpl2',
  TIMEZONE: 'Asia/Jakarta',
} as const;

export const STAFF_EMAIL_ALIASES: Record<string, string> = {
  nizam: 'mizammm@e-learniz.my.id',
};

export function resolveStaffEmail(input: string): string {
  const clean = input.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return STAFF_EMAIL_ALIASES[clean] || `${clean}@e-learniz.my.id`;
}
