import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Eye, Laptop, MonitorSmartphone, Smartphone, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibTimeOnly } from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { Modal } from '@/components/ui/Modal';
import { Avatar, Button } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastContext';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';
import type { VisitorEntry } from '@/types/database';

const GUEST_ID_STORAGE_KEY = 'elearniz_v4_guest_uuid';

function getOrCreateGuestId(): string {
  let gid = localStorage.getItem(GUEST_ID_STORAGE_KEY);
  if (!gid) {
    gid = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(GUEST_ID_STORAGE_KEY, gid);
  }
  return gid;
}

function detectDeviceInfo() {
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const deviceType = isMobile ? 'Mobile' : 'Desktop';
  let platform = 'Browser';
  if (/Windows/i.test(ua)) platform = 'Windows';
  else if (/Android/i.test(ua)) platform = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) platform = 'iOS';
  else if (/Mac OS/i.test(ua)) platform = 'macOS';
  else if (/Linux/i.test(ua)) platform = 'Linux';
  const screenRes = `${window.screen.width}×${window.screen.height}`;
  return { deviceType, platform, screenRes, ua };
}

interface VisitorContextValue {
  visitors: VisitorEntry[];
  onlineKeys: Set<string>;
  openVisitorModal: () => void;
  refreshVisitors: () => Promise<void>;
}

const VisitorContext = createContext<VisitorContextValue | null>(null);

export function VisitorProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { activeClass, profile, guestName, canManageActiveClassContent } = useAuth();
  const { toast } = useToast();

  const [visitors, setVisitors] = useState<VisitorEntry[]>([]);
  const [onlineKeys, setOnlineKeys] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const activeClassId = activeClass?.id ?? null;
  const myPresenceKey = useMemo(() => {
    if (profile) return `u:${profile.id}`;
    return `g:${getOrCreateGuestId()}`;
  }, [profile]);

  const refreshVisitors = useCallback(async () => {
    if (!activeClassId) return;
    const { data } = await supabase
      .from('visitors')
      .select('*')
      .eq('class_id', activeClassId)
      .eq('is_visible', true)
      .order('visited_at', { ascending: false })
      .limit(80);
    if (data) setVisitors(data as VisitorEntry[]);
  }, [activeClassId]);

  // Catat kunjungan setiap pindah halaman / ganti kelas / ganti akun
  useEffect(() => {
    if (!activeClassId) return;
    const { deviceType, platform, screenRes, ua } = detectDeviceInfo();
    const guestId = getOrCreateGuestId();

    void supabase
      .rpc('log_visitor', {
        p_class_id: activeClassId,
        p_guest_id: guestId,
        p_guest_name: guestName || null,
        p_last_page: location.pathname,
        p_device_type: deviceType,
        p_platform: platform,
        p_screen_resolution: screenRes,
        p_user_agent: ua,
      })
      .then(() => {
        void refreshVisitors();
      });
  }, [activeClassId, location.pathname, profile?.id, guestName, refreshVisitors]);

  // Realtime Presence + Postgres Changes
  useEffect(() => {
    if (!activeClassId) return;
    void refreshVisitors();

    const channel = supabase.channel(`v4-classroom-${activeClassId}`, {
      config: { presence: { key: myPresenceKey } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineKeys(new Set(Object.keys(state)));
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'v4',
          table: 'visitors',
          filter: `class_id=eq.${activeClassId}`,
        },
        () => {
          void refreshVisitors();
        },
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            key: myPresenceKey,
            page: location.pathname,
            at: new Date().toISOString(),
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeClassId, myPresenceKey, refreshVisitors, location.pathname]);

  // Shortcut Ctrl+Q buka modal pengunjung (parity dengan v3)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setModalOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function handleClearVisitors() {
    if (!activeClassId) return;
    setClearing(true);
    try {
      const { error } = await supabase.rpc('clear_visitors', { p_class_id: activeClassId });
      if (error) throw error;
      await refreshVisitors();
      toast('Daftar pengunjung kelas berhasil dibersihkan.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal membersihkan daftar pengunjung.', 'error');
    } finally {
      setClearing(false);
    }
  }

  const openVisitorModal = useCallback(() => setModalOpen(true), []);

  return (
    <VisitorContext.Provider
      value={{ visitors, onlineKeys, openVisitorModal, refreshVisitors }}
    >
      {children}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Pengunjung Kelas (${visitors.length})`}
        subtitle={`${activeClass?.name || ''} • ${onlineKeys.size} sedang online`}
        size="md"
        footer={
          canManageActiveClassContent ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleClearVisitors()}
              disabled={clearing || visitors.length === 0}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {clearing ? 'Membersihkan...' : 'Reset Pengunjung'}
            </Button>
          ) : undefined
        }
      >
        {visitors.length === 0 ? (
          <div className="py-10 text-center text-xs text-fg-muted">
            Belum ada catatan pengunjung di kelas ini.
          </div>
        ) : (
          <div className="space-y-2">
            {visitors.map((v) => {
              const isOnline = onlineKeys.has(v.visitor_key);
              const expanded = expandedKey === v.visitor_key;
              return (
                <div
                  key={v.visitor_key}
                  onClick={() =>
                    setExpandedKey(expanded ? null : v.visitor_key)
                  }
                  className="rounded-xl border border-border-line bg-bg-canvas/60 hover:bg-bg-subtle px-3.5 py-2.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative">
                        <Avatar name={v.display_name} src={v.avatar_url} size="sm" />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-bg-surface ${
                            isOnline ? 'bg-emerald-500' : 'bg-zinc-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-fg-primary truncate">
                            {v.display_name}
                          </span>
                          {v.role !== 'student' && v.role !== 'guest' && (
                            <span className="rounded bg-accent-soft text-accent px-1.5 py-0.2 text-[10px] font-semibold uppercase">
                              {v.role.replace('_', ' ')}
                            </span>
                          )}
                          {v.role === 'guest' && (
                            <span className="rounded bg-bg-subtle text-fg-muted px-1.5 py-0.2 text-[10px]">
                              Tamu
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-fg-muted truncate">
                          Halaman: <span className="font-mono">{v.last_page || '/'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] font-medium text-fg-secondary">
                        {formatWibTimeOnly(v.visited_at)}
                      </div>
                      <div className="text-[10px] text-fg-muted inline-flex items-center gap-1">
                        {v.device_type === 'Mobile' ? (
                          <Smartphone className="h-3 w-3" />
                        ) : (
                          <Laptop className="h-3 w-3" />
                        )}
                        <span>{v.platform || v.device_type || 'Web'}</span>
                      </div>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <div className="mt-2.5 pt-2 border-t border-border-line text-[11px] text-fg-muted space-y-1">
                          <div className="flex items-center gap-1.5">
                            <MonitorSmartphone className="h-3.5 w-3.5 text-accent" />
                            <span>
                              {v.device_type || '-'} • {v.platform || '-'} • Layar {v.screen_resolution || '-'}
                            </span>
                          </div>
                          {v.user_agent && (
                            <div className="font-mono text-[10px] break-all opacity-75">
                              {v.user_agent}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </VisitorContext.Provider>
  );
}

export function useVisitors() {
  const ctx = useContext(VisitorContext);
  if (!ctx) throw new Error('useVisitors wajib dipakai di dalam VisitorProvider');
  return ctx;
}

export function VisitorHeaderPill() {
  const { visitors, onlineKeys, openVisitorModal } = useVisitors();
  return (
    <button
      type="button"
      onClick={openVisitorModal}
      title="Lihat Pengunjung Kelas (Ctrl+Q)"
      className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-surface hover:bg-bg-subtle px-2.5 py-1.5 text-xs font-medium text-fg-secondary transition-colors cursor-pointer"
    >
      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
      <Eye className="h-3.5 w-3.5 text-fg-muted hidden sm:block" />
      <span>{visitors.length}</span>
      {onlineKeys.size > 0 && (
        <span className="hidden md:inline text-[11px] text-fg-muted">
          ({onlineKeys.size} online)
        </span>
      )}
    </button>
  );
}
