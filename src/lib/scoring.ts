import type {
  ClassRankingItem,
  Classification,
  LessonRecord,
  RankingCriteriaRule,
  SchoolClass,
  ScoringConfig,
  SmartWarning,
  Subject,
  SubjectAnalysisItem,
} from '../types/index.ts';

export const DEFAULT_SCORING_RULES: ScoringConfig = {
  studyMax: 3,
  disciplineMax: 3,
  hygieneMax: 2,
  attendanceMax: 2,
  goodMin: 9,
  fairMin: 7,
  passMin: 5,
};

export const DEFAULT_RANKING_RULES: RankingCriteriaRule[] = [
  { key: 'avgTotal', label: 'Điểm trung bình tổng', direction: 'desc', enabled: true },
  { key: 'goodRate', label: 'Tỷ lệ tiết Tốt (%)', direction: 'desc', enabled: true },
  { key: 'avgDiscipline', label: 'Điểm Kỉ luật trung bình', direction: 'desc', enabled: true },
  { key: 'avgStudy', label: 'Điểm Học tập trung bình', direction: 'desc', enabled: true },
  { key: 'poorRate', label: 'Tỷ lệ Chưa đạt (%)', direction: 'asc', enabled: true },
];

/**
 * Exact sum without rounding before classification.
 * Uses fixed decimal arithmetic to avoid IEEE-754 float artifacts (e.g. 2.1 + 2.2 = 4.300000000000001).
 */
export function calculateTotalScore(
  studyScore: number,
  disciplineScore: number,
  hygieneScore: number,
  attendanceScore: number
): number {
  const sum =
    Math.round((studyScore + disciplineScore + hygieneScore + attendanceScore) * 10000) /
    10000;
  return sum;
}

/**
 * Classify strictly without rounding before threshold check:
 * >= 9 -> Tốt
 * 7 <= total < 9 -> Khá
 * 5 <= total < 7 -> Đạt
 * < 5 -> Chưa đạt
 */
export function classifyScore(
  totalScore: number,
  rules: ScoringConfig = DEFAULT_SCORING_RULES
): Classification {
  if (totalScore >= rules.goodMin) return 'Tốt';
  if (totalScore >= rules.fairMin) return 'Khá';
  if (totalScore >= rules.passMin) return 'Đạt';
  return 'Chưa đạt';
}

export function validateComponentScores(
  study: number,
  discipline: number,
  hygiene: number,
  attendance: number,
  rules: ScoringConfig = DEFAULT_SCORING_RULES
): string | null {
  if (!Number.isFinite(study) || study < 0 || study > rules.studyMax) {
    return `Điểm Học tập phải nằm trong khoảng 0–${rules.studyMax}.`;
  }
  if (!Number.isFinite(discipline) || discipline < 0 || discipline > rules.disciplineMax) {
    return `Điểm Kỉ luật phải nằm trong khoảng 0–${rules.disciplineMax}.`;
  }
  if (!Number.isFinite(hygiene) || hygiene < 0 || hygiene > rules.hygieneMax) {
    return `Điểm Vệ sinh phải nằm trong khoảng 0–${rules.hygieneMax}.`;
  }
  if (!Number.isFinite(attendance) || attendance < 0 || attendance > rules.attendanceMax) {
    return `Điểm Chuyên cần phải nằm trong khoảng 0–${rules.attendanceMax}.`;
  }
  return null;
}

export function roundDisplay(val: number, decimals = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function computeClassRankings(
  records: LessonRecord[],
  classes: SchoolClass[],
  rankingRules: RankingCriteriaRule[] = DEFAULT_RANKING_RULES
): ClassRankingItem[] {
  const activeClasses = classes.filter((c) => c.status === 'active');
  const byClass = new Map<number, LessonRecord[]>();

  for (const cls of activeClasses) {
    byClass.set(cls.id, []);
  }
  for (const r of records) {
    const list = byClass.get(r.classId);
    if (list) {
      list.push(r);
    }
  }

  const items: ClassRankingItem[] = activeClasses.map((cls) => {
    const list = byClass.get(cls.id) || [];
    const totalLessons = list.length;

    if (totalLessons === 0) {
      return {
        rank: 0,
        classId: cls.id,
        className: cls.className,
        grade: cls.grade,
        homeroomTeacher: cls.homeroomTeacher,
        totalLessons: 0,
        avgTotal: 0,
        avgStudy: 0,
        avgDiscipline: 0,
        avgHygiene: 0,
        avgAttendance: 0,
        goodCount: 0,
        fairCount: 0,
        passCount: 0,
        poorCount: 0,
        goodRate: 0,
        fairRate: 0,
        passRate: 0,
        poorRate: 0,
        trendDelta: 0,
        trendDirection: 'stable',
      };
    }

    let sumTotal = 0;
    let sumStudy = 0;
    let sumDiscipline = 0;
    let sumHygiene = 0;
    let sumAttendance = 0;
    let goodCount = 0;
    let fairCount = 0;
    let passCount = 0;
    let poorCount = 0;

    const weekScores = new Map<number, number[]>();

    for (const r of list) {
      sumTotal += r.totalScore;
      sumStudy += r.studyScore;
      sumDiscipline += r.disciplineScore;
      sumHygiene += r.hygieneScore;
      sumAttendance += r.attendanceScore;
      if (r.classification === 'Tốt') goodCount++;
      else if (r.classification === 'Khá') fairCount++;
      else if (r.classification === 'Đạt') passCount++;
      else poorCount++;

      const ws = weekScores.get(r.weekNumber) || [];
      ws.push(r.totalScore);
      weekScores.set(r.weekNumber, ws);
    }

    const sortedWeeks = Array.from(weekScores.keys()).sort((a, b) => a - b);
    let trendDelta = 0;
    if (sortedWeeks.length >= 2) {
      const lastW = weekScores.get(sortedWeeks[sortedWeeks.length - 1])!;
      const prevW = weekScores.get(sortedWeeks[sortedWeeks.length - 2])!;
      const lastAvg = lastW.reduce((a, b) => a + b, 0) / lastW.length;
      const prevAvg = prevW.reduce((a, b) => a + b, 0) / prevW.length;
      trendDelta = roundDisplay(lastAvg - prevAvg, 2);
    }

    return {
      rank: 0,
      classId: cls.id,
      className: cls.className,
      grade: cls.grade,
      homeroomTeacher: cls.homeroomTeacher,
      totalLessons,
      avgTotal: roundDisplay(sumTotal / totalLessons, 2),
      avgStudy: roundDisplay(sumStudy / totalLessons, 2),
      avgDiscipline: roundDisplay(sumDiscipline / totalLessons, 2),
      avgHygiene: roundDisplay(sumHygiene / totalLessons, 2),
      avgAttendance: roundDisplay(sumAttendance / totalLessons, 2),
      goodCount,
      fairCount,
      passCount,
      poorCount,
      goodRate: roundDisplay((goodCount / totalLessons) * 100, 1),
      fairRate: roundDisplay((fairCount / totalLessons) * 100, 1),
      passRate: roundDisplay((passCount / totalLessons) * 100, 1),
      poorRate: roundDisplay((poorCount / totalLessons) * 100, 1),
      trendDelta,
      trendDirection:
        trendDelta > 0.1 ? 'up' : trendDelta < -0.1 ? 'down' : 'stable',
    };
  });

  const enabledRules = rankingRules.filter((r) => r.enabled);
  const effectiveRules = enabledRules.length > 0 ? enabledRules : DEFAULT_RANKING_RULES;

  items.sort((a, b) => {
    // Classes with lessons always rank above classes with 0 lessons
    if (a.totalLessons === 0 && b.totalLessons > 0) return 1;
    if (b.totalLessons === 0 && a.totalLessons > 0) return -1;
    if (a.totalLessons === 0 && b.totalLessons === 0) {
      return a.className.localeCompare(b.className);
    }

    for (const rule of effectiveRules) {
      const valA = a[rule.key];
      const valB = b[rule.key];
      if (valA !== valB) {
        return rule.direction === 'desc' ? valB - valA : valA - valB;
      }
    }
    return a.className.localeCompare(b.className);
  });

  return items.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function computeSubjectAnalysis(
  records: LessonRecord[],
  subjects: Subject[]
): SubjectAnalysisItem[] {
  const bySubject = new Map<number, LessonRecord[]>();
  for (const s of subjects) {
    bySubject.set(s.id, []);
  }
  for (const r of records) {
    const arr = bySubject.get(r.subjectId);
    if (arr) arr.push(r);
  }

  return subjects
    .map((s) => {
      const list = bySubject.get(s.id) || [];
      const totalLessons = list.length;
      if (totalLessons === 0) {
        return {
          subjectId: s.id,
          subjectCode: s.subjectCode,
          subjectName: s.subjectName,
          totalLessons: 0,
          avgTotal: 0,
          avgStudy: 0,
          avgDiscipline: 0,
          avgHygiene: 0,
          avgAttendance: 0,
          goodRate: 0,
          fairRate: 0,
          passRate: 0,
          poorRate: 0,
        };
      }
      const sum = list.reduce(
        (acc, r) => {
          acc.total += r.totalScore;
          acc.study += r.studyScore;
          acc.discipline += r.disciplineScore;
          acc.hygiene += r.hygieneScore;
          acc.attendance += r.attendanceScore;
          if (r.classification === 'Tốt') acc.good++;
          else if (r.classification === 'Khá') acc.fair++;
          else if (r.classification === 'Đạt') acc.pass++;
          else acc.poor++;
          return acc;
        },
        { total: 0, study: 0, discipline: 0, hygiene: 0, attendance: 0, good: 0, fair: 0, pass: 0, poor: 0 }
      );
      return {
        subjectId: s.id,
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        totalLessons,
        avgTotal: roundDisplay(sum.total / totalLessons, 2),
        avgStudy: roundDisplay(sum.study / totalLessons, 2),
        avgDiscipline: roundDisplay(sum.discipline / totalLessons, 2),
        avgHygiene: roundDisplay(sum.hygiene / totalLessons, 2),
        avgAttendance: roundDisplay(sum.attendance / totalLessons, 2),
        goodRate: roundDisplay((sum.good / totalLessons) * 100, 1),
        fairRate: roundDisplay((sum.fair / totalLessons) * 100, 1),
        passRate: roundDisplay((sum.pass / totalLessons) * 100, 1),
        poorRate: roundDisplay((sum.poor / totalLessons) * 100, 1),
      };
    })
    .filter((item) => item.totalLessons > 0)
    .sort((a, b) => b.avgTotal - a.avgTotal);
}

export function computeWarnings(
  records: LessonRecord[],
  classes: SchoolClass[]
): SmartWarning[] {
  const warnings: SmartWarning[] = [];
  const activeClasses = classes.filter((c) => c.status === 'active');

  for (const cls of activeClasses) {
    const classRecords = records.filter((r) => r.classId === cls.id);
    if (classRecords.length === 0) continue;

    // Group by week
    const byWeek = new Map<number, LessonRecord[]>();
    for (const r of classRecords) {
      const arr = byWeek.get(r.weekNumber) || [];
      arr.push(r);
      byWeek.set(r.weekNumber, arr);
    }
    const sortedWeeks = Array.from(byWeek.keys()).sort((a, b) => a - b);

    const weekMetrics = sortedWeeks.map((w) => {
      const list = byWeek.get(w)!;
      const n = list.length;
      return {
        week: w,
        avgTotal: list.reduce((s, r) => s + r.totalScore, 0) / n,
        avgDiscipline: list.reduce((s, r) => s + r.disciplineScore, 0) / n,
        avgStudy: list.reduce((s, r) => s + r.studyScore, 0) / n,
        goodRate: (list.filter((r) => r.classification === 'Tốt').length / n) * 100,
        poorCount: list.filter((r) => r.classification === 'Chưa đạt').length,
      };
    });

    // 1. Consecutive point drops
    if (weekMetrics.length >= 3) {
      const n = weekMetrics.length;
      const w1 = weekMetrics[n - 3];
      const w2 = weekMetrics[n - 2];
      const w3 = weekMetrics[n - 1];
      if (w3.avgTotal < w2.avgTotal && w2.avgTotal < w1.avgTotal) {
        warnings.push({
          id: `trend-${cls.id}`,
          classId: cls.id,
          className: cls.className,
          grade: cls.grade,
          issue: 'Điểm trung bình giảm liên tục qua 3 tuần',
          timeframe: `Tuần ${w1.week} → Tuần ${w3.week}`,
          severity: w1.avgTotal - w3.avgTotal >= 0.8 ? 'high' : 'medium',
          metricDetail: `${roundDisplay(w1.avgTotal)} → ${roundDisplay(w2.avgTotal)} → ${roundDisplay(w3.avgTotal)} điểm`,
          category: 'trend',
        });
      }
    }

    // 2. High count of Chưa đạt
    const totalPoor = classRecords.filter((r) => r.classification === 'Chưa đạt').length;
    const poorRate = (totalPoor / classRecords.length) * 100;
    if (totalPoor >= 2 || poorRate >= 15) {
      warnings.push({
        id: `poor-${cls.id}`,
        classId: cls.id,
        className: cls.className,
        grade: cls.grade,
        issue: 'Nhiều tiết xếp loại Chưa đạt',
        timeframe: `${sortedWeeks.length > 0 ? `Tuần ${sortedWeeks[0]}–${sortedWeeks[sortedWeeks.length - 1]}` : 'Gần đây'}`,
        severity: totalPoor >= 3 || poorRate >= 25 ? 'high' : 'medium',
        metricDetail: `${totalPoor}/${classRecords.length} tiết Chưa đạt (${roundDisplay(poorRate, 1)}%)`,
        category: 'poor_rate',
      });
    }

    // 3. Discipline drop or low discipline
    if (weekMetrics.length >= 2) {
      const prev = weekMetrics[weekMetrics.length - 2];
      const curr = weekMetrics[weekMetrics.length - 1];
      if (prev.avgDiscipline - curr.avgDiscipline >= 0.35 || curr.avgDiscipline < 2.2) {
        warnings.push({
          id: `disc-${cls.id}`,
          classId: cls.id,
          className: cls.className,
          grade: cls.grade,
          issue: 'Điểm Kỉ luật giảm hoặc ở mức thấp',
          timeframe: `Tuần ${curr.week}`,
          severity: curr.avgDiscipline < 2.0 ? 'high' : 'medium',
          metricDetail: `Kỉ luật TB tuần ${curr.week}: ${roundDisplay(curr.avgDiscipline)}/3.0 (tuần trước ${roundDisplay(prev.avgDiscipline)})`,
          category: 'discipline',
        });
      }

      // 4. Study score drop
      if (prev.avgStudy - curr.avgStudy >= 0.35 || curr.avgStudy < 2.2) {
        warnings.push({
          id: `study-${cls.id}`,
          classId: cls.id,
          className: cls.className,
          grade: cls.grade,
          issue: 'Điểm Học tập giảm hoặc cần cải thiện',
          timeframe: `Tuần ${curr.week}`,
          severity: curr.avgStudy < 2.0 ? 'high' : 'medium',
          metricDetail: `Học tập TB tuần ${curr.week}: ${roundDisplay(curr.avgStudy)}/3.0 (tuần trước ${roundDisplay(prev.avgStudy)})`,
          category: 'study',
        });
      }

      // 5. Tốt rate drop
      if (prev.goodRate - curr.goodRate >= 20) {
        warnings.push({
          id: `good-${cls.id}`,
          classId: cls.id,
          className: cls.className,
          grade: cls.grade,
          issue: 'Tỷ lệ tiết Tốt giảm mạnh',
          timeframe: `Tuần ${prev.week} → Tuần ${curr.week}`,
          severity: 'medium',
          metricDetail: `Tỷ lệ Tốt giảm từ ${roundDisplay(prev.goodRate, 1)}% xuống ${roundDisplay(curr.goodRate, 1)}%`,
          category: 'good_rate',
        });
      }
    }
  }

  const severityOrder = { high: 0, medium: 1, low: 2 };
  return warnings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}
