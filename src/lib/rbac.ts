import type { UserProfile, UserRole } from '../types/index.ts';

export type NavSectionKey =
  | 'dashboard'
  | 'lesson_records'
  | 'classes'
  | 'subjects'
  | 'analysis_class'
  | 'analysis_subject'
  | 'analysis_trend'
  | 'rankings'
  | 'warnings'
  | 'ai_assistant'
  | 'reports'
  | 'excel'
  | 'users'
  | 'settings';

export function canManageUsers(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN';
}

export function canManageSettings(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN';
}

export function canManageClasses(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'CAN_BO_DOAN';
}

export function canManageSubjects(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'CAN_BO_DOAN';
}

export function canImportExportExcel(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'CAN_BO_DOAN';
}

export function canUseAI(user: UserProfile | null): boolean {
  return user !== null;
}

export function canManageReports(user: UserProfile | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'CAN_BO_DOAN';
}

export function canAddLessonRecord(user: UserProfile | null, targetClassId?: number): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'CAN_BO_DOAN') return true;
  if (user.role === 'LPHT') {
    if (!user.classId) return false;
    if (targetClassId === undefined) return true;
    return user.classId === targetClassId;
  }
  return false;
}

export function canMutateLessonRecord(user: UserProfile | null, recordClassId: number): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'CAN_BO_DOAN') return true;
  if (user.role === 'LPHT') {
    return Boolean(user.classId && user.classId === recordClassId);
  }
  return false;
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Quản trị viên (ADMIN)';
    case 'CAN_BO_DOAN':
      return 'Cán bộ Đoàn';
    case 'LPHT':
      return 'Lớp phó học tập';
  }
}

export function isSectionVisibleForUser(
  section: NavSectionKey,
  user: UserProfile | null
): boolean {
  // Guest (Chưa đăng nhập - Chế độ xem thông tin)
  if (!user) {
    return [
      'dashboard',
      'lesson_records',
      'classes',
      'subjects',
      'analysis_class',
      'analysis_subject',
      'analysis_trend',
      'rankings',
      'reports',
    ].includes(section);
  }

  if (user.role === 'ADMIN') return true;

  if (user.role === 'CAN_BO_DOAN') {
    return section !== 'users' && section !== 'settings';
  }

  // LPHT
  if (user.role === 'LPHT') {
    return !['users', 'settings', 'excel'].includes(section);
  }

  return false;
}
