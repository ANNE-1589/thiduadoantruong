import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  lessonRecords,
  schoolSettings,
  subjects,
} from '../db/schema.ts';
import {
  computeClassRankings,
  computeSubjectAnalysis,
  computeWarnings,
  DEFAULT_RANKING_RULES,
  roundDisplay,
} from '../lib/scoring.ts';
import type {
  Classification,
  DashboardSummary,
  LessonRecord,
  SchoolClass,
  Subject,
} from '../types/index.ts';

export interface AnalyticsFilter {
  schoolYear?: string;
  semester?: number;
  grade?: number;
  weekNumber?: number;
  startDate?: string;
  endDate?: string;
  classId?: number;
}

export async function fetchFilteredData(filter: AnalyticsFilter) {
  const settingsRows = await db.select().from(schoolSettings).limit(1);
  const settings = settingsRows[0];
  const targetYear = filter.schoolYear || settings?.currentSchoolYear || '2025-2026';

  const allClassesRows = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolYear, targetYear));

  const allSubjectsRows = await db.select().from(subjects);

  const conditions = [eq(lessonRecords.schoolYear, targetYear)];
  if (filter.semester) conditions.push(eq(lessonRecords.semester, filter.semester));
  if (filter.weekNumber) conditions.push(eq(lessonRecords.weekNumber, filter.weekNumber));
  if (filter.classId) conditions.push(eq(lessonRecords.classId, filter.classId));
  if (filter.startDate) conditions.push(gte(lessonRecords.date, filter.startDate));
  if (filter.endDate) conditions.push(lte(lessonRecords.date, filter.endDate));

  const rawRecords = await db
    .select()
    .from(lessonRecords)
    .where(and(...conditions))
    .orderBy(desc(lessonRecords.date), desc(lessonRecords.period));

  const classMap = new Map(allClassesRows.map((c) => [c.id, c]));
  const subjectMap = new Map(allSubjectsRows.map((s) => [s.id, s]));

  const filteredClasses: SchoolClass[] = allClassesRows
    .filter((c) => (!filter.grade ? true : c.grade === filter.grade))
    .map((c) => ({
      id: c.id,
      className: c.className,
      grade: c.grade,
      schoolYear: c.schoolYear,
      homeroomTeacher: c.homeroomTeacher,
      lphtUserId: c.lphtUserId,
      studentCount: c.studentCount,
      status: c.status as 'active' | 'inactive',
    }));

  const allowedClassIds = new Set(filteredClasses.map((c) => c.id));

  const records: LessonRecord[] = rawRecords
    .filter((r) => allowedClassIds.has(r.classId))
    .map((r) => {
      const cls = classMap.get(r.classId);
      const subj = subjectMap.get(r.subjectId);
      return {
        id: r.id,
        schoolYear: r.schoolYear,
        schoolName: r.schoolName,
        semester: r.semester,
        weekNumber: r.weekNumber,
        classId: r.classId,
        className: cls?.className ?? '',
        grade: cls?.grade ?? 10,
        date: r.date,
        period: r.period,
        subjectId: r.subjectId,
        subjectCode: subj?.subjectCode ?? '',
        subjectName: subj?.subjectName ?? '',
        studyScore: r.studyScore,
        disciplineScore: r.disciplineScore,
        hygieneScore: r.hygieneScore,
        attendanceScore: r.attendanceScore,
        totalScore: r.totalScore,
        classification: r.classification as Classification,
        note: r.note,
        isDemo: r.isDemo,
        createdBy: r.createdBy,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });

  // For weekly trends & warnings, also fetch all records of the school year (respecting grade/class filter, ignoring single weekNumber)
  const yearConditions = [eq(lessonRecords.schoolYear, targetYear)];
  if (filter.semester) yearConditions.push(eq(lessonRecords.semester, filter.semester));
  if (filter.classId) yearConditions.push(eq(lessonRecords.classId, filter.classId));
  const yearRaw = await db
    .select()
    .from(lessonRecords)
    .where(and(...yearConditions));

  const yearRecords: LessonRecord[] = yearRaw
    .filter((r) => allowedClassIds.has(r.classId))
    .map((r) => {
      const cls = classMap.get(r.classId);
      const subj = subjectMap.get(r.subjectId);
      return {
        id: r.id,
        schoolYear: r.schoolYear,
        schoolName: r.schoolName,
        semester: r.semester,
        weekNumber: r.weekNumber,
        classId: r.classId,
        className: cls?.className ?? '',
        grade: cls?.grade ?? 10,
        date: r.date,
        period: r.period,
        subjectId: r.subjectId,
        subjectCode: subj?.subjectCode ?? '',
        subjectName: subj?.subjectName ?? '',
        studyScore: r.studyScore,
        disciplineScore: r.disciplineScore,
        hygieneScore: r.hygieneScore,
        attendanceScore: r.attendanceScore,
        totalScore: r.totalScore,
        classification: r.classification as Classification,
        note: r.note,
        isDemo: r.isDemo,
        createdBy: r.createdBy,
      };
    });

  const subjectsList: Subject[] = allSubjectsRows.map((s) => ({
    id: s.id,
    subjectCode: s.subjectCode,
    subjectName: s.subjectName,
    status: s.status as 'active' | 'inactive',
  }));

  return {
    settings,
    classes: filteredClasses,
    subjects: subjectsList,
    records,
    yearRecords,
  };
}

export async function buildDashboardSummary(filter: AnalyticsFilter): Promise<DashboardSummary> {
  const { settings, classes: filteredClasses, records, yearRecords } =
    await fetchFilteredData(filter);

  const activeClasses = filteredClasses.filter((c) => c.status === 'active');
  const totalLessons = records.length;

  let sumTotal = 0;
  let sumStudy = 0;
  let sumDisc = 0;
  let sumHyg = 0;
  let sumAtt = 0;
  let goodCount = 0;
  let fairCount = 0;
  let passCount = 0;
  let poorCount = 0;

  for (const r of records) {
    sumTotal += r.totalScore;
    sumStudy += r.studyScore;
    sumDisc += r.disciplineScore;
    sumHyg += r.hygieneScore;
    sumAtt += r.attendanceScore;
    if (r.classification === 'Tốt') goodCount++;
    else if (r.classification === 'Khá') fairCount++;
    else if (r.classification === 'Đạt') passCount++;
    else poorCount++;
  }

  const rankingRules = settings?.rankingRules || DEFAULT_RANKING_RULES;
  const rankings = computeClassRankings(records, filteredClasses, rankingRules);

  // Weekly trend from yearRecords
  const byWeek = new Map<number, LessonRecord[]>();
  for (const r of yearRecords) {
    const arr = byWeek.get(r.weekNumber) || [];
    arr.push(r);
    byWeek.set(r.weekNumber, arr);
  }

  const weeklyTrend = Array.from(byWeek.keys())
    .sort((a, b) => a - b)
    .map((w) => {
      const list = byWeek.get(w)!;
      const n = list.length;
      const good = list.filter((x) => x.classification === 'Tốt').length;
      return {
        weekNumber: w,
        label: `Tuần ${w}`,
        avgTotal: roundDisplay(list.reduce((s, x) => s + x.totalScore, 0) / n, 2),
        avgStudy: roundDisplay(list.reduce((s, x) => s + x.studyScore, 0) / n, 2),
        avgDiscipline: roundDisplay(list.reduce((s, x) => s + x.disciplineScore, 0) / n, 2),
        avgHygiene: roundDisplay(list.reduce((s, x) => s + x.hygieneScore, 0) / n, 2),
        avgAttendance: roundDisplay(list.reduce((s, x) => s + x.attendanceScore, 0) / n, 2),
        totalLessons: n,
        goodRate: roundDisplay((good / n) * 100, 1),
      };
    });

  const warnings = computeWarnings(yearRecords, filteredClasses);

  return {
    totalClasses: activeClasses.length,
    totalLessons,
    avgTotal: totalLessons ? roundDisplay(sumTotal / totalLessons, 2) : 0,
    avgStudy: totalLessons ? roundDisplay(sumStudy / totalLessons, 2) : 0,
    avgDiscipline: totalLessons ? roundDisplay(sumDisc / totalLessons, 2) : 0,
    avgHygiene: totalLessons ? roundDisplay(sumHyg / totalLessons, 2) : 0,
    avgAttendance: totalLessons ? roundDisplay(sumAtt / totalLessons, 2) : 0,
    goodCount,
    fairCount,
    passCount,
    poorCount,
    goodRate: totalLessons ? roundDisplay((goodCount / totalLessons) * 100, 1) : 0,
    fairRate: totalLessons ? roundDisplay((fairCount / totalLessons) * 100, 1) : 0,
    passRate: totalLessons ? roundDisplay((passCount / totalLessons) * 100, 1) : 0,
    poorRate: totalLessons ? roundDisplay((poorCount / totalLessons) * 100, 1) : 0,
    rankings,
    weeklyTrend,
    warnings,
  };
}

export async function buildGroundedAiContext(filter: AnalyticsFilter) {
  const { settings, classes: filteredClasses, subjects: allSubjects, records, yearRecords } =
    await fetchFilteredData(filter);
  const summary = await buildDashboardSummary(filter);
  const subjectStats = computeSubjectAnalysis(records, allSubjects);

  // Low scoring lessons (totalScore < 7)
  const lowLessons = records
    .filter((r) => r.totalScore < 7)
    .slice(0, 15)
    .map((r) => ({
      className: r.className,
      date: r.date,
      week: r.weekNumber,
      period: r.period,
      subject: r.subjectName,
      totalScore: r.totalScore,
      classification: r.classification,
      note: r.note,
    }));

  return {
    schoolName: settings?.schoolName || 'Trường THPT',
    schoolYear: filter.schoolYear || settings?.currentSchoolYear || '2025-2026',
    activeFilters: filter,
    overview: {
      totalClasses: summary.totalClasses,
      totalLessons: summary.totalLessons,
      avgTotal: summary.avgTotal,
      avgStudy: summary.avgStudy,
      avgDiscipline: summary.avgDiscipline,
      avgHygiene: summary.avgHygiene,
      avgAttendance: summary.avgAttendance,
      goodRate: summary.goodRate,
      fairRate: summary.fairRate,
      passRate: summary.passRate,
      poorRate: summary.poorRate,
    },
    rankings: summary.rankings,
    weeklyTrend: summary.weeklyTrend,
    subjectStats,
    warnings: summary.warnings,
    lowScoringLessons: lowLessons,
    classesCount: filteredClasses.length,
    yearRecordsCount: yearRecords.length,
  };
}
