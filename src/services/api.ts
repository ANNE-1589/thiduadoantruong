import type {
  DashboardSummary,
  LessonRecord,
  ReportItem,
  SchoolClass,
  SchoolSettings,
  SchoolWeek,
  SchoolYear,
  Subject,
  SubjectAnalysisItem,
  UserProfile,
} from '../types/index.ts';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'SmartClassbookAI',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const msg =
      typeof json.error === 'string'
        ? json.error
        : `Lỗi kết nối (${res.status}). Vui lòng thử lại.`;
    throw new ApiError(msg, res.status, json);
  }

  return json as T;
}

export interface FilterParams {
  schoolYear?: string;
  semester?: number;
  grade?: number;
  weekNumber?: number;
  startDate?: string;
  endDate?: string;
  classId?: number;
}

function toQuery(params: FilterParams): string {
  const sp = new URLSearchParams();
  if (params.schoolYear) sp.set('schoolYear', params.schoolYear);
  if (params.semester) sp.set('semester', String(params.semester));
  if (params.grade) sp.set('grade', String(params.grade));
  if (params.weekNumber) sp.set('weekNumber', String(params.weekNumber));
  if (params.startDate) sp.set('startDate', params.startDate);
  if (params.endDate) sp.set('endDate', params.endDate);
  if (params.classId) sp.set('classId', String(params.classId));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const api = {
  // Auth
  me: () => request<{ user: UserProfile | null }>('/api/auth/me'),
  login: (identifier: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  loginGoogle: (idToken: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  logout: () => request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) =>
    request<{ success: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    }),
  stopImpersonate: () =>
    request<{ token: string; user: UserProfile }>('/api/auth/stop-impersonate', {
      method: 'POST',
    }),

  // Meta & Dashboard
  getMeta: () =>
    request<{
      settings: SchoolSettings;
      schoolYears: SchoolYear[];
      weeks: SchoolWeek[];
    }>('/api/meta'),
  getDashboard: (filter: FilterParams) =>
    request<DashboardSummary>(`/api/dashboard${toQuery(filter)}`),
  getSubjectAnalysis: (filter: FilterParams) =>
    request<{ subjects: SubjectAnalysisItem[]; records: LessonRecord[] }>(
      `/api/subject-analysis${toQuery(filter)}`
    ),

  // Lesson records
  getLessonRecords: (filter: FilterParams) =>
    request<{ records: LessonRecord[] }>(`/api/lesson-records${toQuery(filter)}`),
  createLessonRecord: (payload: Record<string, unknown>) =>
    request<{ record: LessonRecord }>('/api/lesson-records', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLessonRecord: (id: number, payload: Record<string, unknown>) =>
    request<{ record: LessonRecord }>(`/api/lesson-records/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteLessonRecord: (id: number) =>
    request<{ success: boolean }>(`/api/lesson-records/${id}`, {
      method: 'DELETE',
    }),

  // Excel import
  checkExcelImport: (rows: Array<Record<string, unknown>>) =>
    request<{
      errors: string[];
      validRows: Array<Record<string, unknown>>;
      duplicates: Array<Record<string, unknown>>;
    }>('/api/lesson-records/import/check', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }),
  commitExcelImport: (
    insertRows: Array<Record<string, unknown>>,
    updateRows: Array<Record<string, unknown>>
  ) =>
    request<{ insertedCount: number; updatedCount: number }>(
      '/api/lesson-records/import/commit',
      {
        method: 'POST',
        body: JSON.stringify({ insertRows, updateRows }),
      }
    ),

  // Classes
  getClasses: (schoolYear?: string) =>
    request<{ classes: SchoolClass[] }>(
      `/api/classes${schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : ''}`
    ),
  createClass: (payload: Record<string, unknown>) =>
    request<{ schoolClass: SchoolClass }>('/api/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateClass: (id: number, payload: Record<string, unknown>) =>
    request<{ schoolClass: SchoolClass }>(`/api/classes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteClass: (id: number) =>
    request<{ success?: boolean; softDeleted?: boolean; message?: string }>(
      `/api/classes/${id}`,
      { method: 'DELETE' }
    ),
  getLphtCandidates: () =>
    request<{
      lphts: Array<{ id: number; fullName: string; classId: number | null; status: string }>;
    }>('/api/lpht-candidates'),

  // Subjects
  getSubjects: () => request<{ subjects: Subject[] }>('/api/subjects'),
  createSubject: (payload: Record<string, unknown>) =>
    request<{ subject: Subject }>('/api/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSubject: (id: number, payload: Record<string, unknown>) =>
    request<{ subject: Subject }>(`/api/subjects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSubject: (id: number) =>
    request<{ success?: boolean; softDeleted?: boolean; message?: string }>(
      `/api/subjects/${id}`,
      { method: 'DELETE' }
    ),

  // Users (ADMIN)
  getUsers: () => request<{ users: UserProfile[] }>('/api/users'),
  createUser: (payload: Record<string, unknown>) =>
    request<{ user: UserProfile }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (id: number, payload: Record<string, unknown>) =>
    request<{ user: UserProfile }>(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  resetUserPassword: (id: number, newPassword: string) =>
    request<{ success: boolean; message: string }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  impersonateUser: (id: number) =>
    request<{ token: string; user: UserProfile }>(`/api/users/${id}/impersonate`, {
      method: 'POST',
    }),

  // Settings & Admin
  updateSettings: (payload: Record<string, unknown>) =>
    request<{ settings: SchoolSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  createSchoolYear: (payload: Record<string, unknown>) =>
    request<{ schoolYear: SchoolYear }>('/api/school-years', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  clearDemoData: () =>
    request<{ success: boolean; message: string }>('/api/admin/demo-data', {
      method: 'DELETE',
    }),

  // Reports
  getReports: () => request<{ reports: ReportItem[] }>('/api/reports'),
  createReport: (payload: Record<string, unknown>) =>
    request<{ report: ReportItem }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteReport: (id: number) =>
    request<{ success: boolean }>(`/api/reports/${id}`, { method: 'DELETE' }),

  // Gemini AI
  getSmartInsight: (filter: FilterParams) =>
    request<{ insight: string }>('/api/ai/insight', {
      method: 'POST',
      body: JSON.stringify(filter),
    }),
  askAiAssistant: (question: string, filter: FilterParams) =>
    request<{ answer: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ question, ...filter }),
    }),
  generateAiReport: (payload: Record<string, unknown>) =>
    request<{ content: string; statsSnapshot: Record<string, unknown> }>('/api/ai/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
