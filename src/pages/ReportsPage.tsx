import React, { useEffect, useState } from 'react';
import { Bot, FileSpreadsheet, FileText, Save, Trash2 } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { canManageReports } from '../lib/rbac.ts';
import { api } from '../services/api.ts';
import type { ClassRankingItem, ReportItem, SchoolSettings, SchoolYear } from '../types/index.ts';
import { exportReportExcel } from '../utils/excel.ts';
import { exportReportPdf } from '../utils/pdf.ts';

interface ReportsPageProps {
  schoolYears: SchoolYear[];
  settings: SchoolSettings | null;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ schoolYears, settings }) => {
  const { user } = useAuth();
  const { showToast, confirm } = useFeedback();
  const canEdit = canManageReports(user);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [scopeType, setScopeType] = useState<'week' | 'month' | 'semester' | 'grade' | 'school'>(
    'week'
  );
  const [schoolYear, setSchoolYear] = useState(
    settings?.currentSchoolYear || schoolYears[0]?.name || '2025-2026'
  );
  const [weekNumber, setWeekNumber] = useState(settings?.currentWeek || 12);
  const [semester, setSemester] = useState(1);
  const [grade, setGrade] = useState(12);
  const [month, setMonth] = useState('2025-11');

  const [draftTitle, setDraftTitle] = useState('Báo cáo tổng hợp thi đua Tuần 12');
  const [draftContent, setDraftContent] = useState('');
  const [draftRankings, setDraftRankings] = useState<ClassRankingItem[]>([]);
  const [isPublic, setIsPublic] = useState(true);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadReports = async () => {
    setLoading(true);
    try {
      const res = await api.getReports();
      setReports(res.reports);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const getScopeParams = () => {
    let scopeLabel = '';
    const filter: Record<string, unknown> = { schoolYear };
    if (scopeType === 'week') {
      scopeLabel = `Tuần ${weekNumber} (${schoolYear})`;
      filter.weekNumber = weekNumber;
    } else if (scopeType === 'month') {
      scopeLabel = `Tháng ${month}`;
      filter.startDate = `${month}-01`;
      filter.endDate = `${month}-31`;
    } else if (scopeType === 'semester') {
      scopeLabel = `Học kỳ ${semester} (${schoolYear})`;
      filter.semester = semester;
    } else if (scopeType === 'grade') {
      scopeLabel = `Khối ${grade} (${schoolYear})`;
      filter.grade = grade;
    } else {
      scopeLabel = `Toàn trường (${schoolYear})`;
    }
    return { scopeLabel, filter };
  };

  const handleGenerateAi = async () => {
    const { scopeLabel, filter } = getScopeParams();
    setGenerating(true);
    try {
      const [aiRes, dashRes] = await Promise.all([
        api.generateAiReport({ scopeType, scopeLabel, ...filter }),
        api.getDashboard(filter),
      ]);
      setDraftTitle(`Báo cáo tổng hợp thi đua — ${scopeLabel}`);
      setDraftContent(aiRes.content);
      setDraftRankings(dashRes.rankings);
      setIsAiGenerated(true);
      showToast('Đã tạo dự thảo báo cáo thi đua từ AI.', 'success');
    } catch (err) {
      // Even if AI fails, load real ranking stats so user can still write/export manual report!
      try {
        const dashRes = await api.getDashboard(filter);
        setDraftRankings(dashRes.rankings);
      } catch {
        // ignore
      }
      showToast(
        err instanceof Error
          ? err.message
          : 'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.',
        'error'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveReport = async () => {
    if (!draftTitle.trim() || !draftContent.trim()) {
      showToast('Vui lòng nhập tiêu đề và nội dung báo cáo.', 'error');
      return;
    }
    const { scopeLabel } = getScopeParams();
    setSaving(true);
    try {
      await api.createReport({
        title: draftTitle.trim(),
        scopeType,
        scopeValue: scopeLabel,
        schoolYear,
        content: draftContent,
        statsSnapshot: { rankings: draftRankings },
        isPublic,
        isAiGenerated,
      });
      showToast('Đã lưu báo cáo vào hệ thống.', 'success');
      loadReports();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu báo cáo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReport = async (rep: ReportItem) => {
    const ok = await confirm({
      title: 'Xóa báo cáo',
      message: `Bạn có chắc chắn muốn xóa báo cáo "${rep.title}"?`,
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    await api.deleteReport(rep.id);
    showToast('Đã xóa báo cáo.', 'success');
    loadReports();
  };

  const schoolName = settings?.schoolName || 'Trường THPT Nguyễn Du';
  const youthUnionName = settings?.youthUnionName || 'Đoàn trường THPT Nguyễn Du';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Báo cáo thi đua & AI Tạo Báo Cáo</h1>
        <p className="text-sm text-slate-500 mt-1">
          Soạn thảo, chỉnh sửa, lưu trữ và xuất báo cáo tổng hợp PDF / Excel
        </p>
      </div>

      {canEdit && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Tạo & chỉnh sửa báo cáo mới</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phạm vi báo cáo</label>
              <select
                value={scopeType}
                onChange={(e) =>
                  setScopeType(
                    e.target.value as 'week' | 'month' | 'semester' | 'grade' | 'school'
                  )
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="week">Theo Tuần</option>
                <option value="month">Theo Tháng</option>
                <option value="semester">Theo Học kỳ</option>
                <option value="grade">Theo Khối</option>
                <option value="school">Toàn trường</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Năm học</label>
              <select
                value={schoolYear}
                onChange={(e) => setSchoolYear(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {schoolYears.map((y) => (
                  <option key={y.id} value={y.name}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>

            {scopeType === 'week' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Chọn tuần</label>
                <select
                  value={weekNumber}
                  onChange={(e) => setWeekNumber(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {Array.from({ length: 39 }, (_, i) => i + 1).map((w) => (
                    <option key={w} value={w}>
                      Tuần {w}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scopeType === 'month' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Chọn tháng</label>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            )}

            {scopeType === 'semester' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Học kỳ</label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value={1}>Học kỳ I</option>
                  <option value={2}>Học kỳ II</option>
                </select>
              </div>
            )}

            {scopeType === 'grade' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Khối lớp</label>
                <select
                  value={grade}
                  onChange={(e) => setGrade(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value={12}>Khối 12</option>
                  <option value={11}>Khối 11</option>
                  <option value={10}>Khối 10</option>
                </select>
              </div>
            )}

            <div className="flex items-end">
              <button
                type="button"
                onClick={handleGenerateAi}
                disabled={generating}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Bot className="w-4 h-4" />
                {generating ? 'AI đang soạn...' : 'AI Tạo báo cáo 7 mục'}
              </button>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tiêu đề báo cáo</label>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nội dung báo cáo (Có thể chỉnh sửa trực tiếp trước khi lưu / xuất)
              </label>
              <textarea
                rows={10}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Nhấn 'AI Tạo báo cáo 7 mục' hoặc nhập nội dung nhận xét, đề xuất tại đây..."
                className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300"
                />
                Cho phép công khai (hiển thị ở chế độ xem thông tin)
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportReportExcel(
                      draftTitle,
                      schoolName,
                      youthUnionName,
                      getScopeParams().scopeLabel,
                      draftRankings,
                      draftContent
                    )
                  }
                  disabled={!draftContent.trim()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  Xuất Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportReportPdf({
                      schoolName,
                      youthUnionName,
                      title: draftTitle,
                      timeframe: getScopeParams().scopeLabel,
                      rankings: draftRankings,
                      content: draftContent,
                    })
                  }
                  disabled={!draftContent.trim()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4 text-red-700" />
                  Xuất PDF
                </button>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  disabled={saving || !draftContent.trim()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Đang lưu...' : 'Lưu báo cáo'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saved / Public Reports List */}
      <div className="space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          {user ? 'Danh sách báo cáo đã lưu' : 'Báo cáo thi đua công khai'}
        </h2>
        {loading ? (
          <div className="text-sm text-slate-500">Đang tải danh sách báo cáo...</div>
        ) : reports.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            Chưa có báo cáo nào được lưu.
          </div>
        ) : (
          reports.map((rep) => {
            const snapRankings =
              (rep.statsSnapshot?.rankings as ClassRankingItem[] | undefined) || [];
            return (
              <div key={rep.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{rep.title}</h3>
                    <div className="text-xs text-slate-500 mt-1">
                      Phạm vi: {rep.scopeValue} · Năm học {rep.schoolYear} ·{' '}
                      {new Date(rep.createdAt).toLocaleDateString('vi-VN')} ·{' '}
                      {rep.isPublic ? 'Công khai' : 'Nội bộ'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        exportReportExcel(
                          rep.title,
                          schoolName,
                          youthUnionName,
                          rep.scopeValue,
                          snapRankings,
                          rep.content
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                      Excel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportReportPdf({
                          schoolName,
                          youthUnionName,
                          title: rep.title,
                          timeframe: rep.scopeValue,
                          rankings: snapRankings,
                          content: rep.content,
                        })
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5 text-red-700" />
                      PDF
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(rep)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-sm text-slate-700 whitespace-pre-line leading-relaxed pt-3 border-t border-slate-100">
                  {rep.content}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
