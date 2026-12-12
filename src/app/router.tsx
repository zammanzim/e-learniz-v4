import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './layouts/AppShell';
import { VisitorProvider } from '@/features/visitors/VisitorContext';

const HomePage = lazy(() =>
  import('@/features/home/HomePage').then((m) => ({ default: m.HomePage })),
);
const AssignmentsPage = lazy(() =>
  import('@/features/assignments/AssignmentsPage').then((m) => ({
    default: m.AssignmentsPage,
  })),
);
const MaterialsPage = lazy(() =>
  import('@/features/materials/MaterialsPage').then((m) => ({
    default: m.MaterialsPage,
  })),
);
const SubjectsCatalogPage = lazy(() =>
  import('@/features/subjects/SubjectsCatalogPage').then((m) => ({
    default: m.SubjectsCatalogPage,
  })),
);
const SubjectDetailPage = lazy(() =>
  import('@/features/subjects/SubjectDetailPage').then((m) => ({
    default: m.SubjectDetailPage,
  })),
);
const PersonalizationPage = lazy(() =>
  import('@/features/personalization/PersonalizationPage').then((m) => ({
    default: m.PersonalizationPage,
  })),
);
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const AccountPage = lazy(() =>
  import('@/features/auth/AccountPage').then((m) => ({ default: m.AccountPage })),
);

const AdminShell = lazy(() =>
  import('./layouts/AdminShell').then((m) => ({ default: m.AdminShell })),
);
const AdminOverview = lazy(() =>
  import('@/features/admin/AdminOverview').then((m) => ({
    default: m.AdminOverview,
  })),
);
const ContentManager = lazy(() =>
  import('@/features/admin/ContentManager').then((m) => ({
    default: m.ContentManager,
  })),
);
const TaskMatrix = lazy(() =>
  import('@/features/admin/TaskMatrix').then((m) => ({ default: m.TaskMatrix })),
);
const UsersManager = lazy(() =>
  import('@/features/admin/UsersManager').then((m) => ({
    default: m.UsersManager,
  })),
);
const ScheduleEditor = lazy(() =>
  import('@/features/admin/ScheduleEditor').then((m) => ({
    default: m.ScheduleEditor,
  })),
);
const SubjectsManager = lazy(() =>
  import('@/features/admin/SubjectsManager').then((m) => ({
    default: m.SubjectsManager,
  })),
);
const NoticesManager = lazy(() =>
  import('@/features/admin/NoticesManager').then((m) => ({
    default: m.NoticesManager,
  })),
);
const StorageManager = lazy(() =>
  import('@/features/admin/StorageManager').then((m) => ({
    default: m.StorageManager,
  })),
);
const ClassesManager = lazy(() =>
  import('@/features/admin/ClassesManager').then((m) => ({
    default: m.ClassesManager,
  })),
);

function RouteFallback() {
  return (
    <div className="py-16 flex items-center justify-center">
      <div className="h-6 w-6 rounded-full border-2 border-accent border-t-transparent animate-spin" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <VisitorProvider>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/tugas" element={<AssignmentsPage />} />
            <Route path="/materi" element={<MaterialsPage />} />
            <Route path="/mapel" element={<SubjectsCatalogPage />} />
            <Route path="/mapel/:slug" element={<SubjectDetailPage />} />
            <Route path="/tampilan" element={<PersonalizationPage />} />
            <Route path="/tema" element={<Navigate to="/tampilan" replace />} />
            <Route path="/akun" element={<AccountPage />} />

            <Route path="/admin" element={<AdminShell />}>
              <Route index element={<AdminOverview />} />
              <Route path="content" element={<ContentManager />} />
              <Route path="matrix" element={<TaskMatrix />} />
              <Route path="users" element={<UsersManager />} />
              <Route path="schedule" element={<ScheduleEditor />} />
              <Route path="subjects" element={<SubjectsManager />} />
              <Route path="notices" element={<NoticesManager />} />
              <Route path="storage" element={<StorageManager />} />
              <Route path="classes" element={<ClassesManager />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </VisitorProvider>
  );
}
