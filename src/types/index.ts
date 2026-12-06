export type UserRole = 'ADMIN' | 'CAN_BO_DOAN' | 'LPHT';

export type Classification = 'Tốt' | 'Khá' | 'Đạt' | 'Chưa đạt';

export interface RankingCriteriaRule {
  key: 'avgTotal' | 'goodRate' | 'avgDiscipline' | 'avgStudy' | 'poorRate';
  label: string;
  direction: 'desc' | 'asc';
  enabled: boolean;
}

export interface ScoringConfig {
  studyMax: number;
  disciplineMax: number;
  hygieneMax: number;
  attendanceMax: number;
  goodMin: number;
  fairMin: number;
  passMin: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  username: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  classId: number | null;
  className?: string | null;
  status: 'active' | 'locked';
  mustChangePassword: boolean;
  impersonatedBy?: { id: number; fullName: string } | null;
  createdAt?: string;
}

export interface SchoolClass {
  id: number;
  className: string;
  grade: number;
  schoolYear: string;
  homeroomTeacher: string;
  lphtUserId: number | null;
  lphtName?: string | null;
  studentCount: number;
  status: 'active' | 'inactive';
}

export interface Subject {
  id: number;
  subjectCode: string;
  subjectName: string;
  status: 'active' | 'inactive';
}

export interface SchoolYear {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'inactive';
  isDefault: boolean;
}

export interface SchoolWeek {
  id: number;
  schoolYearId: number;
  weekNumber: number;
  semester: number;
  startDate: string;
  endDate: string;
  label: string;
}

export interface LessonRecord {
  id: number;
  schoolYear: string;
  schoolName: string;
  semester: number;
  weekNumber: number;
  classId: number;
  className?: string;
  grade?: number;
  date: string;
  period: number;
  subjectId: number;
  subjectCode?: string;
  subjectName?: string;
  studyScore: number;
  disciplineScore: number;
  hygieneScore: number;
  attendanceScore: number;
  totalScore: number;
  classification: Classification;
  note: string;
  isDemo?: boolean;
  createdBy: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SchoolSettings {
  id: number;
  schoolName: string;
  youthUnionName: string;
  currentSchoolYear: string;
  currentWeek: number;
  rankingRules: RankingCriteriaRule[];
  scoringRules: ScoringConfig;
}

export interface ClassRankingItem {
  rank: number;
  classId: number;
  className: string;
  grade: number;
  homeroomTeacher: string;
  totalLessons: number;
  avgTotal: number;
  avgStudy: number;
  avgDiscipline: number;
  avgHygiene: number;
  avgAttendance: number;
  goodCount: number;
  fairCount: number;
  passCount: number;
  poorCount: number;
  goodRate: number;
  fairRate: number;
  passRate: number;
  poorRate: number;
  trendDelta: number; // change vs previous week
  trendDirection: 'up' | 'down' | 'stable';
}

export interface SubjectAnalysisItem {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  totalLessons: number;
  avgTotal: number;
  avgStudy: number;
  avgDiscipline: number;
  avgHygiene: number;
  avgAttendance: number;
  goodRate: number;
  fairRate: number;
  passRate: number;
  poorRate: number;
}

export interface SmartWarning {
  id: string;
  classId: number;
  className: string;
  grade: number;
  issue: string;
  timeframe: string;
  severity: 'high' | 'medium' | 'low';
  metricDetail: string;
  category: 'trend' | 'poor_rate' | 'discipline' | 'study' | 'good_rate';
}

export interface ReportItem {
  id: number;
  title: string;
  scopeType: 'week' | 'month' | 'semester' | 'grade' | 'school';
  scopeValue: string;
  schoolYear: string;
  content: string;
  statsSnapshot: Record<string, unknown> | null;
  isPublic: boolean;
  isAiGenerated: boolean;
  createdBy: number | null;
  createdAt: string;
}

export interface DashboardSummary {
  totalClasses: number;
  totalLessons: number;
  avgTotal: number;
  avgStudy: number;
  avgDiscipline: number;
  avgHygiene: number;
  avgAttendance: number;
  goodCount: number;
  fairCount: number;
  passCount: number;
  poorCount: number;
  goodRate: number;
  fairRate: number;
  passRate: number;
  poorRate: number;
  rankings: ClassRankingItem[];
  weeklyTrend: Array<{
    weekNumber: number;
    label: string;
    avgTotal: number;
    avgStudy: number;
    avgDiscipline: number;
    avgHygiene: number;
    avgAttendance: number;
    totalLessons: number;
    goodRate: number;
  }>;
  warnings: SmartWarning[];
}

export interface ExcelValidatedRow {
  rowIndex: number;
  schoolYear: string;
  schoolName: string;
  semester: number;
  weekNumber: number;
  classId: number;
  className: string;
  date: string;
  period: number;
  subjectId: number;
  subjectName: string;
  studyScore: number;
  disciplineScore: number;
  hygieneScore: number;
  attendanceScore: number;
  totalScore: number;
  classification: Classification;
  note: string;
  duplicateRecordId?: number;
  existingSummary?: {
    totalScore: number;
    classification: string;
    note: string;
  };
}
