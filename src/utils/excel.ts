import * as XLSX from 'xlsx';
import type { ClassRankingItem, LessonRecord } from '../types/index.ts';

export const EXCEL_13_COLUMNS = [
  'Năm học',
  'Tên trường',
  'Học kỳ',
  'Tuần',
  'Lớp',
  'Ngày',
  'Tiết',
  'Môn học',
  'Học tập',
  'Kỉ luật',
  'Vệ sinh',
  'Chuyên cần',
  'Ghi chú',
] as const;

export function downloadExcelTemplate(schoolName: string, schoolYear: string) {
  const sampleRow = {
    'Năm học': schoolYear || '2025-2026',
    'Tên trường': schoolName || 'Trường THPT Nguyễn Du',
    'Học kỳ': 1,
    'Tuần': 12,
    'Lớp': '10/2A',
    'Ngày': new Date().toISOString().slice(0, 10),
    'Tiết': 1,
    'Môn học': 'Toán học',
    'Học tập': 2.8,
    'Kỉ luật': 3,
    'Vệ sinh': 2,
    'Chuyên cần': 2,
    'Ghi chú': 'Tiết học tích cực',
  };

  const ws = XLSX.utils.json_to_sheet([sampleRow], {
    header: [...EXCEL_13_COLUMNS],
  });
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 8 },
    { wch: 8 },
    { wch: 10 },
    { wch: 13 },
    { wch: 8 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 28 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SoDauBai');
  XLSX.writeFile(wb, `Mau_SoDauBai_13Cot_${schoolYear || '2025-2026'}.xlsx`);
}

function normalizeExcelDate(val: unknown): string {
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  const str = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  // Support DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return str;
}

export async function parseExcelFile(file: File): Promise<{
  missingHeaders: string[];
  rows: Array<Record<string, unknown>>;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    return { missingHeaders: [...EXCEL_13_COLUMNS], rows: [] };
  }
  const sheet = wb.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (rawMatrix.length === 0) {
    return { missingHeaders: [...EXCEL_13_COLUMNS], rows: [] };
  }

  const headerRow = (rawMatrix[0] as unknown[]).map((h) => String(h ?? '').trim());
  const missingHeaders = EXCEL_13_COLUMNS.filter((col) => !headerRow.includes(col));
  if (missingHeaders.length > 0) {
    return { missingHeaders, rows: [] };
  }

  const idx = (name: string) => headerRow.indexOf(name);
  const rows: Array<Record<string, unknown>> = [];

  for (let r = 1; r < rawMatrix.length; r++) {
    const line = rawMatrix[r] as unknown[];
    const hasAnyValue = line.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasAnyValue) continue;

    rows.push({
      rowIndex: r + 1,
      schoolYear: String(line[idx('Năm học')] ?? '').trim(),
      schoolName: String(line[idx('Tên trường')] ?? '').trim(),
      semester: line[idx('Học kỳ')],
      weekNumber: line[idx('Tuần')],
      className: String(line[idx('Lớp')] ?? '').trim(),
      date: normalizeExcelDate(line[idx('Ngày')]),
      period: line[idx('Tiết')],
      subjectName: String(line[idx('Môn học')] ?? '').trim(),
      studyScore: line[idx('Học tập')],
      disciplineScore: line[idx('Kỉ luật')],
      hygieneScore: line[idx('Vệ sinh')],
      attendanceScore: line[idx('Chuyên cần')],
      note: String(line[idx('Ghi chú')] ?? '').trim(),
    });
  }

  return { missingHeaders: [], rows };
}

export function exportLessonRecordsExcel(records: LessonRecord[], filename = 'SoDauBai_Export.xlsx') {
  const rows = records.map((r, i) => ({
    STT: i + 1,
    'Năm học': r.schoolYear,
    'Tên trường': r.schoolName,
    'Học kỳ': r.semester,
    'Tuần': r.weekNumber,
    'Lớp': r.className || '',
    'Ngày': r.date,
    'Tiết': r.period,
    'Môn học': r.subjectName || '',
    'Học tập': r.studyScore,
    'Kỉ luật': r.disciplineScore,
    'Vệ sinh': r.hygieneScore,
    'Chuyên cần': r.attendanceScore,
    'Tổng điểm': r.totalScore,
    'Xếp loại': r.classification,
    'Ghi chú': r.note,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SoDauBai');
  XLSX.writeFile(wb, filename);
}

export function exportReportExcel(
  title: string,
  schoolName: string,
  youthUnionName: string,
  timeframe: string,
  rankings: ClassRankingItem[],
  content: string
) {
  const wb = XLSX.utils.book_new();

  const rankSheetRows = rankings.map((r) => ({
    Hạng: r.rank,
    Lớp: r.className,
    Khối: r.grade,
    GVCN: r.homeroomTeacher,
    'Số tiết': r.totalLessons,
    'ĐTB Tổng': r.avgTotal,
    'Học tập': r.avgStudy,
    'Kỉ luật': r.avgDiscipline,
    'Vệ sinh': r.avgHygiene,
    'Chuyên cần': r.avgAttendance,
    'Tỷ lệ Tốt (%)': r.goodRate,
    'Tỷ lệ Khá (%)': r.fairRate,
    'Tỷ lệ Đạt (%)': r.passRate,
    'Tỷ lệ Chưa đạt (%)': r.poorRate,
  }));
  const wsRank = XLSX.utils.json_to_sheet(rankSheetRows);
  XLSX.utils.book_append_sheet(wb, wsRank, 'BangXepHang');

  const summaryRows = [
    [schoolName],
    [youthUnionName],
    [title],
    [`Thời gian / Phạm vi: ${timeframe}`],
    [''],
    ...content.split('\n').map((line) => [line]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'BaoCaoNhanXet');

  const safeName = title.replace(/[^a-zA-Z0-9\u00C0-\u1EF9]+/g, '_').slice(0, 40);
  XLSX.writeFile(wb, `${safeName || 'BaoCao_ThiDua'}.xlsx`);
}
