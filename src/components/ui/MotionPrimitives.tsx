import React from 'react';
import { motion } from 'motion/react';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.85,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.9,
};

export const SPRING_POP = {
  type: 'spring' as const,
  stiffness: 560,
  damping: 22,
};

/**
 * Transisi halus saat berpindah halaman / view.
 */
export function PageTransition({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Container untuk daftar kartu yang muncul berurutan halus (stagger).
 */
export function StaggerList({
  children,
  className = '',
  delay = 0.025,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: delay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
  layout = false,
}: {
  children: React.ReactNode;
  className?: string;
  layout?: boolean;
}) {
  return (
    <motion.div
      layout={layout ? 'position' : false}
      variants={{
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.24, ease: EASE_OUT_EXPO },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Kapsul indikator tab yang meluncur mulus menggunakan Framer shared layoutId.
 */
export function SlidingTabPill({
  layoutId,
  className = 'bg-bg-surface border border-border-line shadow-2xs',
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={SPRING_SNAPPY}
      className={`absolute inset-0 rounded-lg pointer-events-none ${className}`}
    />
  );
}
