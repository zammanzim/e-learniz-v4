import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Briefcase,
  Calculator,
  Code2,
  Cpu,
  Database,
  Dumbbell,
  FlaskConical,
  Globe,
  Landmark,
  Languages,
  MoonStar,
  Palette,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';

export const SUBJECT_ICON_MAP: Record<string, LucideIcon> = {
  'book-open': BookOpen,
  'code-2': Code2,
  terminal: Terminal,
  database: Database,
  cpu: Cpu,
  calculator: Calculator,
  languages: Languages,
  'moon-star': MoonStar,
  landmark: Landmark,
  'shield-check': ShieldCheck,
  dumbbell: Dumbbell,
  briefcase: Briefcase,
  palette: Palette,
  'flask-conical': FlaskConical,
  globe: Globe,
  sparkles: Sparkles,
};

export const SUBJECT_ICON_OPTIONS = Object.keys(SUBJECT_ICON_MAP);

export function getSubjectIcon(name?: string | null): LucideIcon {
  if (!name) return BookOpen;
  return SUBJECT_ICON_MAP[name] || BookOpen;
}
