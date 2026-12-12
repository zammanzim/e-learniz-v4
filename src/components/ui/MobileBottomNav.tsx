import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

export interface MobileNavTab {
  key: string;
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  end?: boolean;
}

interface MobileBottomNavProps {
  tabs: MobileNavTab[];
}

const COMPACT_SX = 0.8;
const COMPACT_SY = 0.82;
const COMPACT_TY = 4;

/**
 * Floating Command Pill Bottom Nav (100% GPU-composited 60-120fps, adaptasi osistarpanone):
 * - Scroll ke bawah -> menyusut halus via scale3d + label fade + ikon auto-center (0 reflow, 0 re-render!)
 * - Gliding Pill elastis (translate3d + stretch animation)
 * - Hold-Scrub 60fps: tahan & geser jari melintasi tab + 2D Edge Rubber-Band!
 */
export function MobileBottomNav({ tabs }: MobileBottomNavProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const dockRef = React.useRef<HTMLDivElement>(null);
  const gliderRef = React.useRef<HTMLDivElement>(null);
  const gliderBodyRef = React.useRef<HTMLSpanElement>(null);
  const compactRef = React.useRef(false);

  const glideStateRef = React.useRef({
    ready: false,
    scrubbing: false,
    left: 0,
    width: 0,
    key: '',
    glideTimer: 0,
  });

  const setCompactDom = React.useCallback((next: boolean) => {
    if (compactRef.current === next) return;
    compactRef.current = next;
    const dock = dockRef.current;
    if (!dock) return;
    if (!dock.classList.contains('is-edge-tug')) {
      dock.style.transformOrigin = '';
    }
    dock.classList.toggle('is-compact', next);
  }, []);

  const cleanPath =
    location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');

  const activeKey = React.useMemo(() => {
    const exact = tabs.find((t) => (t.end ? cleanPath === t.to : cleanPath === t.to || cleanPath.startsWith(`${t.to}/`)));
    return exact ? exact.key : '';
  }, [tabs, cleanPath]);

  const syncGlider = React.useCallback(
    (animate: boolean) => {
      const dock = dockRef.current;
      const glider = gliderRef.current;
      const body = gliderBodyRef.current;
      const st = glideStateRef.current;
      if (!dock || !glider || !body || st.scrubbing) return;

      const targetEl = activeKey
        ? dock.querySelector<HTMLElement>(`[data-cmd-key="${activeKey}"]`)
        : null;

      if (!targetEl || targetEl.offsetWidth <= 0) {
        glider.style.opacity = '0';
        return;
      }

      const destLeft = targetEl.offsetLeft;
      const destWidth = targetEl.offsetWidth;
      const moved = st.ready && Math.abs(destLeft - st.left) > 2;

      dock.classList.add('glider-ready');

      if (!animate) {
        glider.classList.add('is-scrubbing');
      }

      if (Math.abs(destWidth - st.width) > 0.5) {
        glider.style.width = `${destWidth}px`;
      }
      glider.style.transform = `translate3d(${destLeft}px, 0, 0)`;
      glider.style.opacity = '1';

      if (!animate) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!glideStateRef.current.scrubbing) {
              glider.classList.remove('is-scrubbing');
            }
          });
        });
      } else if (moved) {
        glider.classList.remove('is-gliding');
        requestAnimationFrame(() => {
          if (!glideStateRef.current.scrubbing) {
            glider.classList.add('is-gliding');
          }
        });
        window.clearTimeout(st.glideTimer);
        st.glideTimer = window.setTimeout(() => {
          glider.classList.remove('is-gliding');
        }, 380);
      }

      st.ready = true;
      st.left = destLeft;
      st.width = destWidth;
      st.key = activeKey;
    },
    [activeKey],
  );

  React.useLayoutEffect(() => {
    syncGlider(glideStateRef.current.ready);
  }, [syncGlider, tabs]);

  React.useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => syncGlider(false), 80);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [syncGlider]);

  // Pindah halaman -> kembali expanded
  React.useEffect(() => {
    setCompactDom(false);
  }, [cleanPath, setCompactDom]);

  // Scroll morph super ringan (0 layout reads, 0 React re-render)
  React.useEffect(() => {
    let lastWinY = Math.max(0, window.scrollY || 0);
    let winAccum = 0;
    let winDir = 0;
    let rafId = 0;

    const onWindowScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const curY = Math.max(0, window.scrollY || 0);
        if (curY <= 24) {
          setCompactDom(false);
          lastWinY = curY;
          winAccum = 0;
          winDir = 0;
          return;
        }
        const dy = curY - lastWinY;
        if (Math.abs(dy) < 0.5) return;
        const dir = dy > 0 ? 1 : -1;
        winAccum = dir === winDir ? winAccum + Math.abs(dy) : Math.abs(dy);
        winDir = dir;
        lastWinY = curY;

        if (!glideStateRef.current.scrubbing) {
          if (dir === 1 && curY > 56 && winAccum >= 20) {
            setCompactDom(true);
          } else if (dir === -1 && winAccum >= 22) {
            setCompactDom(false);
          }
        }
      });
    };

    window.addEventListener('scroll', onWindowScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onWindowScroll);
    };
  }, [setCompactDom]);

  // Hold-Scrub 60fps + 2D Edge Rubber-Band (0 DOM reads di dalam rAF!)
  React.useEffect(() => {
    const dockEl = dockRef.current;
    if (!dockEl) return;

    const st = glideStateRef.current;
    let activePointerId: number | null = null;
    let holdTimer = 0;
    let rafId = 0;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let latestX = 0;
    let latestY = 0;
    let latestVx = 0;
    let lastTime = 0;
    let lastFrameTs = 0;
    let smoothRelX = 0;
    let smoothRelY = 0;
    let smoothVx = 0;
    let currentCenter = 0;
    let currentY = 0;

    let cachedRectLeft = 0;
    let cachedRectTop = 0;
    let cachedScaleX = 1;
    let cachedScaleY = 1;
    let cachedDockWidth = 0;
    let cachedDockHeight = 56;
    let baseGliderWidth = 60;
    let gliderHeight = 44;
    let baseDockSx = 1;
    let baseDockSy = 1;
    let baseDockTy = 0;

    interface SlotGeo {
      el: HTMLElement;
      key: string;
      to: string;
      left: number;
      width: number;
      center: number;
    }

    let cachedSlots: SlotGeo[] = [];
    let focusedSlot: SlotGeo | null = null;
    let suppressClickUntil = 0;

    const rubber = (dist: number, max: number) =>
      max * Math.tanh(dist / Math.max(1, max * 2.35));

    const resetEdgeTug = () => {
      dockEl.classList.remove('is-edge-tug');
      dockEl.style.transform = '';
    };

    const snapshotGeometry = () => {
      const gliderEl = gliderRef.current;
      const isCmp = compactRef.current;
      baseDockSx = isCmp ? COMPACT_SX : 1;
      baseDockSy = isCmp ? COMPACT_SY : 1;
      baseDockTy = isCmp ? COMPACT_TY : 0;

      const rect = dockEl.getBoundingClientRect();
      const layoutW = dockEl.offsetWidth || rect.width || 1;
      const layoutH = dockEl.offsetHeight || rect.height || 1;

      cachedScaleX = rect.width > 0 ? layoutW / rect.width : 1;
      cachedScaleY = rect.height > 0 ? layoutH / rect.height : 1;
      cachedRectLeft = rect.left + (dockEl.clientLeft || 0) / cachedScaleX;
      cachedRectTop = rect.top + (dockEl.clientTop || 0) / cachedScaleY;
      cachedDockWidth = dockEl.clientWidth || layoutW;
      cachedDockHeight = dockEl.clientHeight || layoutH;

      cachedSlots = Array.from(dockEl.querySelectorAll<HTMLElement>('[data-cmd-key]')).map(
        (el) => {
          const left = el.offsetLeft;
          const width = el.offsetWidth;
          return {
            el,
            key: el.dataset.cmdKey || '',
            to: el.dataset.cmdTo || '',
            left,
            width,
            center: left + width * 0.5,
          };
        },
      );

      const gTop = gliderEl?.offsetTop || 5;
      gliderHeight = gliderEl?.offsetHeight || Math.max(30, cachedDockHeight - gTop * 2);
      baseGliderWidth = st.width || cachedSlots[0]?.width || 60;
      if (gliderEl && baseGliderWidth > 0) {
        gliderEl.style.width = `${baseGliderWidth}px`;
      }
    };

    const flushFrame = (ts: number) => {
      rafId = 0;
      const gliderEl = gliderRef.current;
      const gliderBodyEl = gliderBodyRef.current;
      if (!st.scrubbing || !gliderEl || !gliderBodyEl || !cachedSlots.length) return;

      const now = ts || performance.now();
      const dt = lastFrameTs ? Math.min(42, Math.max(5, now - lastFrameTs)) : 16.67;
      lastFrameTs = now;

      const targetRelX = (latestX - cachedRectLeft) * cachedScaleX;
      const targetRelY = (latestY - cachedRectTop) * cachedScaleY;
      const alpha = 1 - Math.pow(1 - 0.42, dt / 16.67);
      const prevSmoothX = smoothRelX;
      smoothRelX += (targetRelX - smoothRelX) * alpha;
      smoothRelY += (targetRelY - smoothRelY) * alpha;
      smoothVx = (smoothRelX - prevSmoothX) / dt;
      latestVx *= 0.84;

      let nearest = cachedSlots[0];
      let bestDist = Math.abs(smoothRelX - nearest.center);
      for (let i = 1; i < cachedSlots.length; i++) {
        const d = Math.abs(smoothRelX - cachedSlots[i].center);
        if (d < bestDist) {
          bestDist = d;
          nearest = cachedSlots[i];
        }
      }

      if (!focusedSlot) {
        nearest.el.classList.add('scrub-focus');
        focusedSlot = nearest;
      } else if (nearest !== focusedSlot) {
        const curDist = Math.abs(smoothRelX - focusedSlot.center);
        if (curDist - bestDist > 4) {
          focusedSlot.el.classList.remove('scrub-focus');
          nearest.el.classList.add('scrub-focus');
          focusedSlot = nearest;
        }
      }

      const firstSlot = cachedSlots[0];
      const lastSlot = cachedSlots[cachedSlots.length - 1];
      let refW = nearest.width || baseGliderWidth;
      for (let i = 0; i < cachedSlots.length - 1; i++) {
        const a = cachedSlots[i];
        const b = cachedSlots[i + 1];
        if (smoothRelX >= a.center && smoothRelX <= b.center) {
          const span = Math.max(1, b.center - a.center);
          const t = (smoothRelX - a.center) / span;
          refW = a.width * (1 - t) + b.width * t;
          break;
        }
      }

      let baseCenterX = smoothRelX;
      let edgeSquishX = 0;
      let edgeSquishY = 0;
      let tugX = 0;
      let tugY = 0;
      let tugStretchX = 0;
      let tugStretchY = 0;
      let gliderY = 0;
      let originX = 'center';
      let originY = 'bottom';

      if (firstSlot && lastSlot) {
        const overLeft = firstSlot.center - smoothRelX;
        const overRight = smoothRelX - lastSlot.center;
        if (overLeft > 0) {
          edgeSquishX = Math.min(0.2, Math.tanh(overLeft / 60) * 0.2);
          const effW = refW * (1 - edgeSquishX);
          const wallGap = Math.max(2, firstSlot.left - 1);
          baseCenterX = firstSlot.center - rubber(overLeft, wallGap + (refW - effW) * 0.5);
          tugX = -rubber(overLeft, 9);
          tugStretchX = Math.min(0.03, Math.tanh(overLeft / 90) * 0.03);
          originX = 'right';
        } else if (overRight > 0) {
          edgeSquishX = Math.min(0.2, Math.tanh(overRight / 60) * 0.2);
          const effW = refW * (1 - edgeSquishX);
          const rightWallGap = Math.max(
            2,
            cachedDockWidth - (lastSlot.left + lastSlot.width) - 1,
          );
          baseCenterX = lastSlot.center + rubber(overRight, rightWallGap + (refW - effW) * 0.5);
          tugX = rubber(overRight, 9);
          tugStretchX = Math.min(0.03, Math.tanh(overRight / 90) * 0.03);
          originX = 'left';
        }
      }

      const overUp = cachedDockHeight * 0.25 - smoothRelY;
      const overDown = smoothRelY - cachedDockHeight * 0.85;
      if (overUp > 0) {
        edgeSquishY = Math.min(0.14, Math.tanh(overUp / 65) * 0.14);
        gliderY = -rubber(overUp, 4.5);
        tugY = -rubber(overUp, 11);
        tugStretchY = Math.min(0.065, Math.tanh(overUp / 85) * 0.065);
        originY = 'bottom';
      } else if (overDown > 0) {
        edgeSquishY = Math.min(0.08, Math.tanh(overDown / 65) * 0.08);
        gliderY = rubber(overDown, 2.5);
        tugY = rubber(overDown, 3.5);
        tugStretchY = Math.min(0.025, Math.tanh(overDown / 85) * 0.025);
        originY = 'top';
      }

      if (Math.abs(tugX) > 0.05 || Math.abs(tugY) > 0.05) {
        const dockSx = baseDockSx * (1 + tugStretchX - tugStretchY * 0.38);
        const dockSy = baseDockSy * (1 - tugStretchX * 0.48 + tugStretchY);
        const finalTy = baseDockTy + tugY;
        dockEl.classList.add('is-edge-tug');
        dockEl.style.transformOrigin = `${originX} ${originY}`;
        dockEl.style.transform = `translate3d(${tugX.toFixed(2)}px, ${finalTy.toFixed(2)}px, 0) scale3d(${dockSx.toFixed(4)}, ${dockSy.toFixed(4)}, 1)`;
      } else if (dockEl.classList.contains('is-edge-tug')) {
        resetEdgeTug();
      }

      const velStretch =
        Math.min(0.12, Math.abs(smoothVx + latestVx * 0.35) * 0.068) * (1 - edgeSquishX * 3);
      const targetW =
        refW * (1 - edgeSquishX) * (1 + edgeSquishY * 0.42) * (1 + velStretch);
      const targetH =
        gliderHeight *
        (1 + edgeSquishX * 0.5) *
        (1 - edgeSquishY * 0.72) *
        (1 - velStretch * 0.34);

      const sx = baseGliderWidth > 0 ? targetW / baseGliderWidth : 1;
      const sy = gliderHeight > 0 ? targetH / gliderHeight : 1;
      const tx = baseCenterX - baseGliderWidth * 0.5;

      currentCenter = baseCenterX;
      currentY = gliderY;

      gliderEl.style.opacity = '1';
      gliderEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${gliderY.toFixed(2)}px, 0)`;
      gliderBodyEl.style.transform = `scale3d(${(sx * 1.03).toFixed(3)}, ${(sy * 1.03).toFixed(3)}, 1)`;

      if (
        Math.abs(targetRelX - smoothRelX) > 0.3 ||
        Math.abs(targetRelY - smoothRelY) > 0.3 ||
        Math.abs(smoothVx) > 0.015
      ) {
        rafId = requestAnimationFrame(flushFrame);
      }
    };

    const scheduleFrame = () => {
      if (!rafId) rafId = requestAnimationFrame(flushFrame);
    };

    const enterScrub = (clientX: number, clientY: number) => {
      if (st.scrubbing) return;
      if (!cachedSlots.length) snapshotGeometry();
      const gliderEl = gliderRef.current;
      if (!gliderEl || !cachedSlots.length) return;

      st.scrubbing = true;
      latestX = clientX;
      latestY = clientY;
      latestVx = 0;
      smoothVx = 0;
      currentY = 0;
      lastFrameTs = 0;
      window.clearTimeout(st.glideTimer);

      const fingerRelX = (clientX - cachedRectLeft) * cachedScaleX;
      smoothRelX =
        st.ready && st.width > 0
          ? (st.left + st.width * 0.5) * 0.52 + fingerRelX * 0.48
          : fingerRelX;
      smoothRelY = cachedDockHeight * 0.5;

      dockEl.classList.add('is-scrub-mode', 'glider-ready');
      gliderEl.classList.remove('is-gliding');
      gliderEl.classList.add('is-scrubbing');

      if (activePointerId !== null) {
        try {
          dockEl.setPointerCapture(activePointerId);
        } catch {
          // Abaikan
        }
      }
      scheduleFrame();
    };

    const finishInteraction = (e: PointerEvent, cancelled: boolean) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      window.clearTimeout(holdTimer);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }

      const pid = activePointerId;
      activePointerId = null;
      if (!st.scrubbing) return;

      st.scrubbing = false;
      suppressClickUntil = performance.now() + 340;

      try {
        if (dockEl.hasPointerCapture(pid)) dockEl.releasePointerCapture(pid);
      } catch {
        // Abaikan
      }

      focusedSlot?.el.classList.remove('scrub-focus');
      dockEl.classList.remove('is-scrub-mode');
      resetEdgeTug();

      const chosen = !cancelled ? focusedSlot : null;
      focusedSlot = null;

      const gliderEl = gliderRef.current;
      const gliderBodyEl = gliderBodyRef.current;
      if (!gliderEl || !gliderBodyEl) return;

      if (!chosen) {
        gliderEl.classList.remove('is-scrubbing');
        gliderBodyEl.style.transform = '';
        syncGlider(true);
        return;
      }

      const startSettleLeft = currentCenter - chosen.width * 0.5;
      gliderEl.style.width = `${chosen.width}px`;
      gliderEl.style.transform = `translate3d(${startSettleLeft.toFixed(1)}px, ${currentY.toFixed(1)}px, 0)`;
      gliderEl.style.opacity = '1';

      requestAnimationFrame(() => {
        gliderEl.classList.remove('is-scrubbing');
        gliderBodyEl.style.transform = '';
        gliderEl.style.transform = `translate3d(${chosen.left}px, 0, 0)`;
      });

      st.left = chosen.left;
      st.width = chosen.width;
      st.key = chosen.key;
      st.ready = true;

      if (chosen.key === activeKey) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (chosen.to) {
        navigate(chosen.to);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      latestX = e.clientX;
      latestY = e.clientY;
      latestVx = 0;
      lastTime = performance.now();
      focusedSlot = null;
      dockEl.style.transformOrigin = '';
      snapshotGeometry();

      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => {
        if (activePointerId !== null) enterScrub(latestX, latestY);
      }, 115);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastTime);
      latestVx = ((e.clientX - lastX) * cachedScaleX) / dt;
      lastX = e.clientX;
      latestX = e.clientX;
      latestY = e.clientY;
      lastTime = now;

      if (
        !st.scrubbing &&
        (Math.abs(e.clientX - startX) > 6 || Math.abs(e.clientY - startY) > 7)
      ) {
        window.clearTimeout(holdTimer);
        enterScrub(e.clientX, e.clientY);
        return;
      }
      if (st.scrubbing) scheduleFrame();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onPointerUp = (e: PointerEvent) => finishInteraction(e, false);
    const onPointerCancel = (e: PointerEvent) => finishInteraction(e, true);

    dockEl.addEventListener('pointerdown', onPointerDown);
    dockEl.addEventListener('pointermove', onPointerMove, { passive: true });
    dockEl.addEventListener('pointerup', onPointerUp, { passive: true });
    dockEl.addEventListener('pointercancel', onPointerCancel, { passive: true });
    dockEl.addEventListener('click', onClickCapture, true);

    return () => {
      window.clearTimeout(holdTimer);
      if (rafId) cancelAnimationFrame(rafId);
      dockEl.removeEventListener('pointerdown', onPointerDown);
      dockEl.removeEventListener('pointermove', onPointerMove);
      dockEl.removeEventListener('pointerup', onPointerUp);
      dockEl.removeEventListener('pointercancel', onPointerCancel);
      dockEl.removeEventListener('click', onClickCapture, true);
    };
  }, [activeKey, navigate, syncGlider]);

  return (
    <nav aria-label="Navigasi bawah cepat" className="elz-cmd-wrap lg:hidden">
      <div ref={dockRef} className="elz-cmd-dock">
        <div ref={gliderRef} className="elz-cmd-glider" aria-hidden="true">
          <span ref={gliderBodyRef} className="elz-cmd-glider-body" />
        </div>

        {tabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key;
          return (
            <Link
              key={item.key}
              to={item.to}
              data-cmd-key={item.key}
              data-cmd-to={item.to}
              aria-current={isActive ? 'page' : undefined}
              className={`elz-cmd-tab ${isActive ? 'active' : ''}`}
              onClick={(e) => {
                if (isActive) {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
            >
              <Icon className="elz-cmd-ico" />
              <span className="elz-cmd-lbl">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1 right-2.5 z-10 min-w-[16px] rounded-full bg-accent text-accent-fg px-1 py-0.2 text-center text-[9px] font-bold leading-tight shadow-2xs">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
