export const TOTAL_WEEKS = 39;
export const SEMESTER_1_MAX_WEEK = 19;

export function getSemesterForWeek(weekNumber: number): 1 | 2 {
  return weekNumber <= SEMESTER_1_MAX_WEEK ? 1 : 2;
}

export function getWeeksBySemester(semester?: number): number[] {
  const all = Array.from({ length: TOTAL_WEEKS }, (_, i) => i + 1);
  if (semester === 1) return all.filter((w) => w <= SEMESTER_1_MAX_WEEK);
  if (semester === 2) return all.filter((w) => w > SEMESTER_1_MAX_WEEK);
  return all;
}

export function generate39Weeks(schoolYearId: number, startDateStr: string) {
  const baseDate = new Date(startDateStr || '2025-09-08');
  const rows: Array<{
    schoolYearId: number;
    weekNumber: number;
    semester: number;
    startDate: string;
    endDate: string;
    label: string;
  }> = [];

  for (let w = 1; w <= TOTAL_WEEKS; w++) {
    const start = new Date(baseDate);
    start.setDate(baseDate.getDate() + (w - 1) * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 5);

    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    rows.push({
      schoolYearId,
      weekNumber: w,
      semester: getSemesterForWeek(w),
      startDate: fmt(start),
      endDate: fmt(end),
      label: `Tuần ${w} (HK ${getSemesterForWeek(w)})`,
    });
  }
  return rows;
}
