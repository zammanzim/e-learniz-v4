export type UserRole = 'student' | 'teacher' | 'class_admin' | 'super_admin';

export type SchedulePeriodKind = 'lesson' | 'break' | 'activity' | 'dismissal';

export type AnnouncementCategory = 'info' | 'important' | 'event' | 'schedule';

export type AssignmentType = 'individual' | 'group' | 'practice' | 'project';

export type NoticeVariant = 'info' | 'warning' | 'urgent' | 'celebration';

export interface MediaAttachment {
  id: string;
  url: string;
  path: string;
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'pdf' | 'video' | 'audio' | 'file';
}

export interface ExternalLink {
  label: string;
  url: string;
}

export interface UserSocials {
  wa?: string;
  ig?: string;
  github?: string;
  web?: string;
}

export interface ClassRoom {
  id: number;
  slug: string;
  name: string;
  academic_year: string;
  homeroom_teacher: string;
  description: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: number;
  auth_user_id: string | null;
  class_id: number | null;
  username: string | null;
  full_name: string;
  nickname: string;
  absence_no: number | null;
  role: UserRole;
  is_claimed: boolean;
  has_secret: boolean;
  avatar_url: string;
  bio: string;
  quote: string;
  socials: UserSocials;
  org_role: string;
  total_points: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: number;
  class_id: number;
  slug: string;
  name: string;
  short_name: string;
  icon: string;
  color: string;
  teacher_name: string;
  teacher_whatsapp: string;
  display_order: number;
  is_locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScheduleDay {
  id: number;
  class_id: number;
  weekday: number; // 1 = Senin .. 7 = Minggu
  is_school_day: boolean;
  uniform: string;
  picket_names: string[];
  activity: string;
  notes: string;
  updated_at: string;
}

export interface SchedulePeriod {
  id: number;
  class_id: number;
  weekday: number;
  sort_order: number;
  time_start: string;
  time_end: string;
  kind: SchedulePeriodKind;
  subject_id: number | null;
  custom_label: string;
}

export interface Announcement {
  id: number;
  class_id: number | null;
  author_id: number | null;
  category: AnnouncementCategory;
  title: string;
  summary: string;
  content_html: string;
  attachments: MediaAttachment[];
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface Material {
  id: number;
  class_id: number;
  subject_id: number;
  author_id: number | null;
  chapter: string;
  title: string;
  summary: string;
  content_html: string;
  attachments: MediaAttachment[];
  external_links: ExternalLink[];
  is_pinned: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface Assignment {
  id: number;
  class_id: number;
  subject_id: number;
  material_id: number | null;
  author_id: number | null;
  task_type: AssignmentType;
  title: string;
  content_html: string;
  submission_note: string;
  attachments: MediaAttachment[];
  external_links: ExternalLink[];
  due_at: string | null;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface AssignmentProgress {
  user_id: number;
  assignment_id: number;
  is_done: boolean;
  completed_at: string | null;
  updated_at: string;
}

export interface SystemNotice {
  id: number;
  class_id: number | null;
  author_id: number | null;
  variant: NoticeVariant;
  title: string;
  message: string;
  action_url: string;
  action_text: string;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitorEntry {
  visitor_key: string;
  user_id: number | null;
  guest_id: string | null;
  display_name: string;
  avatar_url: string;
  role: string;
  class_id: number | null;
  last_page: string;
  is_visible: boolean;
  visited_at: string;
  device_type: string;
  platform: string;
  screen_resolution: string;
  user_agent: string;
}

export type ThemeMode = 'light' | 'dark' | 'auto';
export type AccentKey = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose' | 'cyan' | 'indigo';
export type FontKey = 'jakarta' | 'inter' | 'lexend' | 'mono';
export type DensityKey = 'comfortable' | 'compact';
export type AppLocale = 'id' | 'en';

export interface ThemePreferences {
  mode: ThemeMode;
  accent: AccentKey;
  font: FontKey;
  density: DensityKey;
  locale: AppLocale;
}
