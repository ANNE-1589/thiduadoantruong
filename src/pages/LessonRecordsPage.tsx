import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ClassificationLabel } from '../components/ClassificationLabel.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import { useFeedback } from '../components/Toast.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  canAddLessonRecord,
  canImportExportExcel,
  canMutateLessonRecord,
} from '../lib/rbac.ts';
import {
  calculateTotalScore,
  classifyScore,
  DEFAULT_SCORING_RULES,
  validateComponentScores,
} from '../lib/scoring.ts';
import { getSemesterForWeek } from '../lib/weeks.ts';
import { api, type FilterParams } from '../services/api.ts';
import type {
  LessonRecord,
  SchoolClass,
  SchoolSettings,
  SchoolYear,
  Subject,
} from '../types/index.ts';
import { exportLessonRecordsExcel } from '../utils/excel.ts';

interface LessonRecordsPageProps {
  filter: FilterParams;
  onFilterChange: (next: FilterParams) => void;
  schoolYears: SchoolYear[];
  classes: SchoolClass[];
  subjects: Subject[];
  settings: SchoolSettings | null;
}

export const LessonRecordsPage: React.FC<LessonRecordsPageProps> = ({
  filter,
  onFilterChange,
  schoolYears,
  classes,
  subjects,
  settings,
}) => {
  const { user } = useAuth();
  const { showToast, confirm } = useFeedback();

  const [records, setRecords] = useState<LessonRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [viewRecord, setViewRecord] = useState<LessonRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<LessonRecord | null>(null);

  // Form state
  const [formClassId, setFormClassId] = useState<number>(0);
  const [formWeek, setFormWeek] = useState<number>(settings?.currentWeek || 12);
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [formPeriod, setFormPeriod] = useState<number>(1);
  const [formSubjectId, setFormSubjectId] = useState<number>(0);
  const [formStudy, setFormStudy] = useState<string>('2.8');
  const [formDiscipline, setFormDiscipline] = useState<string>('3');
  const [formHygiene, setFormHygiene] = useState<string>('2');
  const [formAttendance, setFormAttendance] = useState<string>('2');
  const [formNote, setFormNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const rules = settings?.scoringRules || DEFAULT_SCORING_RULES;

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getLessonRecords(filter);
      setRecords(res.records);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tải Sổ đầu bài.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filter, showToast]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const activeClasses = classes.filter((c) => c.status === 'active');
  const activeSubjects = subjects.filter((s) => s.status === 'active');

  const openAddModal = () => {
    if (!canAddLessonRecord(user)) return;
    setEditingRecord(null);
    const defaultClassId =
      user?.role === 'LPHT' && user.classId
        ? user.classId
        : activeClasses[0]?.id || 0;
    setFormClassId(defaultClassId);
    setFormWeek(filter.weekNumber || settings?.currentWeek || 12);
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormPeriod(1);
    setFormSubjectId(activeSubjects[0]?.id || 0);
    setFormStudy('2.8');
    setFormDiscipline('3');
    setFormHygiene('2');
    setFormAttendance('2');
    setFormNote('');
    setModalOpen(true);
  };

  const openEditModal = (rec: LessonRecord) => {
    if (!canMutateLessonRecord(user, rec.classId)) return;
    setEditingRecord(rec);
    setFormClassId(rec.classId);
    setFormWeek(rec.weekNumber);
    setFormDate(rec.date);
    setFormPeriod(rec.period);
    setFormSubjectId(rec.subjectId);
    setFormStudy(String(rec.studyScore));
    setFormDiscipline(String(rec.disciplineScore));
    setFormHygiene(String(rec.hygieneScore));
    setFormAttendance(String(rec.attendanceScore));
    setFormNote(rec.note);
    setModalOpen(true);
  };

  const handleDelete = async (rec: LessonRecord) => {
    if (!canMutateLessonRecord(user, rec.classId)) return;
    const ok = await confirm({
      title: 'Xác nhận xóa tiết Sổ đầu bài',
      message: `Bạn có chắc chắn muốn xóa tiết ${rec.period} môn ${rec.subjectName} ngày ${rec.date} của lớp ${rec.className}?`,
      confirmLabel: 'Xóa bản ghi',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteLessonRecord(rec.id);
      showToast('Đã xóa bản ghi Sổ đầu bài.', 'success');
      loadRecords();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa bản ghi.', 'error');
    }
  };

  const previewTotal = calculateTotalScore(
    Number(formStudy) || 0,
    Number(formDiscipline) || 0,
    Number(formHygiene) || 0,
    Number(formAttendance) || 0
  );
  const previewClass = classifyScore(previewTotal, rules);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const study = Number(formStudy);
    const discipline = Number(formDiscipline);
    const hygiene = Number(formHygiene);
    const attendance = Number(formAttendance);

    const scoreErr = validateComponentScores(study, discipline, hygiene, attendance, rules);
    if (scoreErr) {
      showToast(scoreErr, 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        schoolYear: filter.schoolYear || settings?.currentSchoolYear || '2025-2026',
        schoolName: settings?.schoolName || 'Trường THPT Nguyễn Du',
        semester: getSemesterForWeek(formWeek),
        weekNumber: formWeek,
        classId: user?.role === 'LPHT' ? user.classId : formClassId,
        date: formDate,
        period: formPeriod,
        subjectId: formSubjectId,
        studyScore: study,
        disciplineScore: discipline,
        hygieneScore: hygiene,
        attendanceScore: attendance,
        note: formNote,
      };

      if (editingRecord) {
        await api.updateLessonRecord(editingRecord.id, payload);
        showToast('Cập nhật Sổ đầu bài thành công.', 'success');
      } else {
        await api.createLessonRecord(payload);
        showToast('Thêm tiết Sổ đầu bài thành công.', 'success');
      }
      setModalOpen(false);
      loadRecords();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lưu dữ liệu thất bại.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const lphtClassName =
    user?.role === 'LPHT'
      ? classes.find((c) => c.id === user.classId)?.className || user.className || ''
      : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sổ đầu bài điện tử</h1>
          <p className="text-sm text-slate-500 mt-1">
            {!user
              ? 'Chế độ xem thông tin (chỉ đọc)'
              : user.role === 'LPHT'
              ? `Bạn được xem toàn trường và cập nhật Sổ đầu bài cho lớp ${lphtClassName}`
              : 'Quản lý chi tiết tiết học, tự động tính điểm tổng và xếp loại'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canImportExportExcel(user) && records.length > 0 && (
            <button
              type="button"
              onClick={() => exportLessonRecordsExcel(records)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Xuất Excel
            </button>
          )}
          {canAddLessonRecord(user) && (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {user?.role === 'LPHT' && lphtClassName
                ? `Thêm tiết (${lphtClassName})`
                : 'Thêm tiết học'}
            </button>
          )}
        </div>
      </div>

      <FilterBar
        filter={filter}
        onChange={onFilterChange}
        schoolYears={schoolYears}
        classes={classes}
        showClassFilter
        showDateRange
      />

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Tuần / Ngày</th>
                <th className="py-3 px-4">Lớp</th>
                <th className="py-3 px-4">Tiết</th>
                <th className="py-3 px-4">Môn học</th>
                <th className="py-3 px-4 text-right">HT (0-3)</th>
                <th className="py-3 px-4 text-right">KL (0-3)</th>
                <th className="py-3 px-4 text-right">VS (0-2)</th>
                <th className="py-3 px-4 text-right">CC (0-2)</th>
                <th className="py-3 px-4 text-right">Tổng điểm</th>
                <th className="py-3 px-4">Xếp loại</th>
                <th className="py-3 px-4">Ghi chú</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-500">
                    Đang tải dữ liệu Sổ đầu bài...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-500">
                    Chưa có tiết Sổ đầu bài nào phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                records.map((r) => {
                  const canEdit = canMutateLessonRecord(user, r.classId);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">Tuần {r.weekNumber}</div>
                        <div className="text-xs text-slate-500 font-mono-num">{r.date}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-blue-700 whitespace-nowrap">
                        {r.className}
                      </td>
                      <td className="py-3 px-4 font-mono-num">Tiết {r.period}</td>
                      <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{r.subjectName}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.studyScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.disciplineScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.hygieneScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.attendanceScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        {r.totalScore.toFixed(1)}
                      </td>
                      <td className="py-3 px-4">
                        <ClassificationLabel value={r.classification} />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[200px] truncate" title={r.note}>
                        {r.note || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(r)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Xóa
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewRecord(r)}
                            title={
                              user?.role === 'LPHT'
                                ? 'Bạn chỉ có quyền cập nhật Sổ đầu bài của lớp được phân công.'
                                : 'Xem chi tiết'
                            }
                            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-600 inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xem
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
            Đang tải dữ liệu Sổ đầu bài...
          </div>
        ) : records.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
            Chưa có tiết Sổ đầu bài nào phù hợp.
          </div>
        ) : (
          records.map((r) => {
            const canEdit = canMutateLessonRecord(user, r.classId);
            return (
              <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      Lớp {r.className} · Tiết {r.period} · {r.subjectName}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Tuần {r.weekNumber} · {r.date}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold font-mono-num text-blue-700">
                      {r.totalScore.toFixed(1)}
                    </div>
                    <ClassificationLabel value={r.classification} />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100 tabular-nums">
                  <div>HT: {r.studyScore}</div>
                  <div>KL: {r.disciplineScore}</div>
                  <div>VS: {r.hygieneScore}</div>
                  <div>CC: {r.attendanceScore}</div>
                </div>

                {r.note && <p className="text-xs text-slate-600">{r.note}</p>}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-red-200 text-xs font-medium text-red-700 flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewRecord(r)}
                      title={
                        user?.role === 'LPHT'
                          ? 'Bạn chỉ có quyền cập nhật Sổ đầu bài của lớp được phân công.'
                          : 'Xem chi tiết'
                      }
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Xem chi tiết
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 shadow-xl my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingRecord ? 'Cập nhật tiết Sổ đầu bài' : 'Thêm tiết Sổ đầu bài'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lớp</label>
                  <select
                    value={formClassId}
                    disabled={user?.role === 'LPHT'}
                    onChange={(e) => setFormClassId(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
                  >
                    {activeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.className}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Môn học</label>
                  <select
                    value={formSubjectId}
                    onChange={(e) => setFormSubjectId(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subjectName} ({s.subjectCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tuần (1–39) · HK {getSemesterForWeek(formWeek)}
                  </label>
                  <select
                    value={formWeek}
                    onChange={(e) => setFormWeek(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {Array.from({ length: 39 }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={w}>
                        Tuần {w} (HK {getSemesterForWeek(w)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Ngày</label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Tiết</label>
                    <select
                      value={formPeriod}
                      onChange={(e) => setFormPeriod(Number(e.target.value))}
                      className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 text-sm"
                    >
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>
                          Tiết {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Học tập (0–{rules.studyMax})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={rules.studyMax}
                    required
                    value={formStudy}
                    onChange={(e) => setFormStudy(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kỉ luật (0–{rules.disciplineMax})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={rules.disciplineMax}
                    required
                    value={formDiscipline}
                    onChange={(e) => setFormDiscipline(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Vệ sinh (0–{rules.hygieneMax})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={rules.hygieneMax}
                    required
                    value={formHygiene}
                    onChange={(e) => setFormHygiene(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Chuyên cần (0–{rules.attendanceMax})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={rules.attendanceMax}
                    required
                    value={formAttendance}
                    onChange={(e) => setFormAttendance(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
              </div>

              {/* Read-only automatic calculation preview */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-600">
                  Tổng điểm và Xếp loại được hệ thống tự động tính:
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold font-mono-num text-blue-700">
                    {previewTotal.toFixed(2)}
                  </span>
                  <ClassificationLabel value={previewClass} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Nhận xét chi tiết tiết học..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {submitting ? 'Đang lưu...' : editingRecord ? 'Lưu cập nhật' : 'Lưu tiết học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Read-only Detail Modal */}
      {viewRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Chi tiết tiết Sổ đầu bài</h3>
              <button
                type="button"
                onClick={() => setViewRecord(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Lớp · Khối</span>
                <span className="font-semibold text-slate-900">{viewRecord.className}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Thời gian</span>
                <span className="font-mono-num">
                  Tuần {viewRecord.weekNumber} · {viewRecord.date} · Tiết {viewRecord.period}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Môn học</span>
                <span className="font-medium">{viewRecord.subjectName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 tabular-nums">
                <div>Học tập: <strong>{viewRecord.studyScore}</strong>/3</div>
                <div>Kỉ luật: <strong>{viewRecord.disciplineScore}</strong>/3</div>
                <div>Vệ sinh: <strong>{viewRecord.hygieneScore}</strong>/2</div>
                <div>Chuyên cần: <strong>{viewRecord.attendanceScore}</strong>/2</div>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-500">Tổng điểm / Xếp loại</span>
                <div className="flex items-center gap-2">
                  <strong className="font-mono-num text-blue-700">{viewRecord.totalScore.toFixed(2)}</strong>
                  <ClassificationLabel value={viewRecord.classification} />
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500 block text-xs mb-1">Ghi chú</span>
                <p className="text-slate-800">{viewRecord.note || 'Không có ghi chú'}</p>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setViewRecord(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
