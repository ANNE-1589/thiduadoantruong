import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LineChart as LineChartIcon,
  LogIn,
  LogOut,
  Menu,
  School,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { ChangePasswordModal, LoginModal } from './components/AuthModals.tsx';
import { FeedbackProvider } from './components/Toast.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { getRoleLabel, isSectionVisibleForUser, type NavSectionKey } from './lib/rbac.ts';
import { AiAssistantPage } from './pages/AiAssistantPage.tsx';
import { AnalysisPage } from './pages/AnalysisPage.tsx';
import { ClassesPage } from './pages/ClassesPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ExcelPage } from './pages/ExcelPage.tsx';
import { LessonRecordsPage } from './pages/LessonRecordsPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { SubjectsPage } from './pages/SubjectsPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { api, type FilterParams } from './services/api.ts';
import type { SchoolClass, SchoolSettings, SchoolYear, Subject } from './types/index.ts';

interface MenuItem {
  key: NavSectionKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MENU_ITEMS: MenuItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'lesson_records', label: 'Sổ đầu bài', icon: BookOpen },
  { key: 'classes', label: 'Quản lý lớp', icon: School },
  { key: 'subjects', label: 'Quản lý môn học', icon: GraduationCap },
  { key: 'analysis_class', label: 'Phân tích lớp', icon: BarChart3 },
  { key: 'analysis_subject', label: 'Phân tích môn học', icon: BookOpen },
  { key: 'analysis_trend', label: 'Xu hướng', icon: LineChartIcon },
  { key: 'rankings', label: 'Xếp hạng thi đua', icon: Award },
  { key: 'warnings', label: 'Cảnh báo', icon: AlertTriangle },
  { key: 'ai_assistant', label: 'AI Assistant', icon: Bot },
  { key: 'reports', label: 'Báo cáo', icon: FileText },
  { key: 'excel', label: 'Import / Export Excel', icon: FileSpreadsheet },
  { key: 'users', label: 'Quản lý người dùng', icon: Users },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const AppShell: React.FC = () => {
  const { user, logout, stopImpersonate } = useAuth();

  const [activeSection, setActiveSection] = useState<NavSectionKey>('dashboard');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filter, setFilter] = useState<FilterParams>({});
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [metaRes, subjRes] = await Promise.all([api.getMeta(), api.getSubjects()]);
      setSettings(metaRes.settings);
      setSchoolYears(metaRes.schoolYears);
      setSubjects(subjRes.subjects);

      const activeYear =
        metaRes.settings?.currentSchoolYear || metaRes.schoolYears[0]?.name || '2025-2026';
      setFilter((prev) => (prev.schoolYear ? prev : { schoolYear: activeYear }));

      const clsRes = await api.getClasses(activeYear);
      setClasses(clsRes.classes);
    } catch (err) {
      console.error('Failed to load initial metadata:', err);
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const refreshClasses = useCallback(async () => {
    try {
      const clsRes = await api.getClasses(filter.schoolYear || settings?.currentSchoolYear);
      setClasses(clsRes.classes);
    } catch {
      // ignore
    }
  }, [filter.schoolYear, settings?.currentSchoolYear]);

  const refreshSubjects = useCallback(async () => {
    try {
      const res = await api.getSubjects();
      setSubjects(res.subjects);
    } catch {
      // ignore
    }
  }, []);

  // Ensure active section stays permitted when user logs out or switches role
  useEffect(() => {
    if (!isSectionVisibleForUser(activeSection, user)) {
      setActiveSection('dashboard');
    }
  }, [user, activeSection]);

  const visibleMenu = MENU_ITEMS.filter((item) => isSectionVisibleForUser(item.key, user));

  const lphtAssignedClassName =
    user?.role === 'LPHT'
      ? classes.find((c) => c.id === user.classId)?.className || user.className || null
      : null;

  const handleNavSelect = (key: NavSectionKey) => {
    setActiveSection(key);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100"
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleNavSelect('dashboard')}
            className="text-left min-w-0"
          >
            <span className="font-display font-extrabold text-base lg:text-lg tracking-tight text-slate-900 whitespace-nowrap block">
              SMART CLASSBOOK AI
            </span>
            <span className="hidden xl:block text-[11px] text-slate-500 truncate">
              Biến dữ liệu Sổ đầu bài thành thông tin thi đua thông minh
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!user ? (
            <>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                <Eye className="w-4 h-4 text-blue-700" />
                Chế độ xem thông tin
              </span>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                ĐĂNG NHẬP
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden md:block text-right leading-tight">
                <div className="text-xs font-semibold text-slate-900">{user.fullName}</div>
                <div className="text-[11px] text-slate-500">
                  {getRoleLabel(user.role)}
                  {user.role === 'LPHT' && lphtAssignedClassName
                    ? ` · Lớp ${lphtAssignedClassName}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChangePassOpen(true)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                title="Đổi mật khẩu"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Đổi mật khẩu</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                title="Đăng xuất"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 flex min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 p-3 justify-between">
          <nav className="space-y-1">
            {visibleMenu.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.key;
              const displayLabel =
                !user && item.key === 'lesson_records'
                  ? 'Sổ đầu bài – xem'
                  : !user && item.key === 'classes'
                  ? 'Thông tin lớp'
                  : !user && item.key === 'subjects'
                  ? 'Môn học'
                  : !user && item.key === 'reports'
                  ? 'Báo cáo công khai'
                  : item.label;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavSelect(item.key)}
                  className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors text-left ${
                    active
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                  <span className="truncate">{displayLabel}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-4 mt-4 border-t border-slate-200 px-3 text-xs text-slate-500 space-y-1">
            <div className="font-semibold text-slate-700 truncate">
              {settings?.schoolName || 'Trường THPT Nguyễn Du'}
            </div>
            <div>Năm học: {settings?.currentSchoolYear || '2025-2026'}</div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl mx-auto w-full">
          {user?.impersonatedBy && (
            <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-amber-900">
                Đang truy cập dưới quyền tài khoản: <strong>{user.fullName}</strong> (
                {getRoleLabel(user.role)}
                {user.role === 'LPHT' && lphtAssignedClassName ? ` · Lớp ${lphtAssignedClassName}` : ''}
                ) · Tài khoản Admin gốc: <strong>{user.impersonatedBy.fullName}</strong>
              </div>
              <button
                type="button"
                onClick={() => stopImpersonate()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold whitespace-nowrap self-start sm:self-auto"
              >
                Quay lại tài khoản Admin
              </button>
            </div>
          )}

          {!user && (
            <div className="mb-5 sm:hidden flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Eye className="w-4 h-4 text-blue-700" />
                Chế độ xem thông tin (Chỉ đọc)
              </span>
            </div>
          )}

          {user && (
            <div className="mb-4 md:hidden p-3 rounded-xl bg-white border border-slate-200 text-xs flex items-center justify-between">
              <div>
                <span className="font-semibold text-slate-900">{user.fullName}</span>
                <span className="text-slate-500">
                  {' '}
                  · {getRoleLabel(user.role)}
                  {user.role === 'LPHT' && lphtAssignedClassName
                    ? ` (${lphtAssignedClassName})`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardPage
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
              onNavigateClass={(cid) => {
                setSelectedClassId(cid);
                setActiveSection('analysis_class');
              }}
            />
          )}

          {activeSection === 'lesson_records' && (
            <LessonRecordsPage
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
              subjects={subjects}
              settings={settings}
            />
          )}

          {activeSection === 'classes' && (
            <ClassesPage
              classes={classes}
              currentSchoolYear={filter.schoolYear || settings?.currentSchoolYear || '2025-2026'}
              onRefresh={refreshClasses}
            />
          )}

          {activeSection === 'subjects' && (
            <SubjectsPage subjects={subjects} onRefresh={refreshSubjects} />
          )}

          {activeSection === 'analysis_class' && (
            <AnalysisPage
              mode="class"
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
              selectedClassId={selectedClassId}
              onSelectClassId={setSelectedClassId}
            />
          )}

          {activeSection === 'analysis_subject' && (
            <AnalysisPage
              mode="subject"
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
            />
          )}

          {activeSection === 'analysis_trend' && (
            <AnalysisPage
              mode="trend"
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
            />
          )}

          {activeSection === 'rankings' && (
            <AnalysisPage
              mode="rankings"
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
            />
          )}

          {activeSection === 'warnings' && (
            <AnalysisPage
              mode="warnings"
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
              classes={classes}
            />
          )}

          {activeSection === 'ai_assistant' && (
            <AiAssistantPage
              filter={filter}
              onFilterChange={setFilter}
              schoolYears={schoolYears}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsPage schoolYears={schoolYears} settings={settings} />
          )}

          {activeSection === 'excel' && (
            <ExcelPage settings={settings} onImportDone={loadMetadata} />
          )}

          {activeSection === 'users' && (
            <UsersPage classes={classes} onRefreshClasses={refreshClasses} />
          )}

          {activeSection === 'settings' && (
            <SettingsPage
              settings={settings}
              schoolYears={schoolYears}
              onRefreshMeta={loadMetadata}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 h-16 pb-safe">
        <button
          type="button"
          onClick={() => handleNavSelect('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'dashboard' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span>Tổng quan</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavSelect('lesson_records')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'lesson_records' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>Sổ đầu bài</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavSelect('rankings')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'rankings' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Award className="w-5 h-5" />
          <span>Xếp hạng</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500"
        >
          <Menu className="w-5 h-5" />
          <span>Danh mục</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Menu Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative bg-white w-72 max-w-[85vw] h-full p-4 flex flex-col justify-between overflow-y-auto shadow-xl">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
                <span className="font-display font-bold text-base text-slate-900">
                  SMART CLASSBOOK AI
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {visibleMenu.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNavSelect(item.key)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 text-left ${
                        active
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-200 text-xs text-slate-500">
              {settings?.schoolName || 'Trường THPT Nguyễn Du'}
            </div>
          </div>
        </div>
      )}

      {/* Auth Modals */}
      <LoginModal open={loginModalOpen} onClose={() => setLoginModalOpen(false)} />
      <ChangePasswordModal
        open={changePassOpen || Boolean(user?.mustChangePassword && !user?.impersonatedBy)}
        forced={Boolean(user?.mustChangePassword && !user?.impersonatedBy)}
        onClose={() => setChangePassOpen(false)}
      />
    </div>
  );
};

export default function App() {
  return (
    <FeedbackProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </FeedbackProvider>
  );
}
