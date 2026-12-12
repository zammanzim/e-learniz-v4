import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bell, ExternalLink, PartyPopper } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { DailyCard } from '@/features/daily-card/DailyCard';
import { AnnouncementsSection } from '@/features/announcements/AnnouncementsSection';
import { HomeGreetingHero } from './HomeGreetingHero';
import type { SystemNotice } from '@/types/database';

export function HomePage() {
  const { activeClass } = useAuth();
  const classId = activeClass?.id ?? null;

  const { data: notices = [] } = useQuery({
    queryKey: ['system-notices-active', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const nowIso = new Date().toISOString();
      const { data } = await supabase
        .from('system_notices')
        .select('*')
        .eq('is_active', true)
        .or(`class_id.eq.${classId},class_id.is.null`)
        .order('created_at', { ascending: false });

      return ((data || []) as SystemNotice[]).filter(
        (n) => !n.expires_at || n.expires_at > nowIso,
      );
    },
  });

  return (
    <div className="space-y-5">
      {/* Banner System Notice (jika ada yang aktif) */}
      {notices.length > 0 && (
        <div className="space-y-2">
          {notices.map((notice) => {
            const styles = {
              info: 'border-blue-500/25 bg-blue-500/8 text-blue-700 dark:text-blue-300',
              warning: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300',
              urgent: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
              celebration:
                'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
            }[notice.variant];

            const Icon =
              notice.variant === 'urgent' || notice.variant === 'warning'
                ? AlertTriangle
                : notice.variant === 'celebration'
                  ? PartyPopper
                  : Bell;

            return (
              <div
                key={notice.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${styles}`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm">
                    <span className="font-bold">{notice.title}</span>
                    {notice.message && <span className="ml-1.5 opacity-90">{notice.message}</span>}
                  </div>
                </div>

                {notice.action_url && (
                  <a
                    href={notice.action_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-black/10 dark:bg-white/10 px-2.5 py-1 text-xs font-semibold hover:opacity-90"
                  >
                    <span>{notice.action_text || 'Buka'}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Atmospheric Time-of-Day Greeting Hero */}
      <HomeGreetingHero />

      {/* Main 2-Column Clean SaaS Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7">
          <DailyCard />
        </div>
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <AnnouncementsSection />
        </div>
      </div>
    </div>
  );
}
