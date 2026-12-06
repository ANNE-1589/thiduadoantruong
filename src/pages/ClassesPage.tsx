import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Power, Trash2, X } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { canManageClasses } from '../lib/rbac.ts';
import { api } from '../services/api.ts';
import type { SchoolClass } from '../types/index.ts';

interface ClassesPageProps {
  classes: SchoolClass[];
  currentSchoolYear: string;
  onRefresh: () => void;
}

export const ClassesPage: React.FC<ClassesPageProps> = ({
  classes,
  currentSchoolYear,
  onRefresh,
}) => {
  const { user } = useAuth();
  const { showToast, confirm } = useFeedback();
  const canEdit = canManageClasses(user);

  const [lphtCandidates, setLphtCandidates] = useState<
    Array<{ id: number; fullName: string; classId: number | null; status: string }>
  >([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);

  const [className, setClassName] = useState('');
  const [grade, setGrade] = useState(12);
  const [homeroomTeacher, setHomeroomTeacher] = useState('');
  const [lphtUserId, setLphtUserId] = useState<string>('');
  const [studentCount, setStudentCount] = useState(42);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (canEdit) {
      api
        .getLphtCandidates()
        .then((res) => setLphtCandidates(res.lphts))
        .catch(() => {});
    }
  }, [canEdit]);

  const openAdd = () => {
    setEditing(null);
    setClassName('');
    setGrade(12);
    setHomeroomTeacher('');
    setLphtUserId('');
    setStudentCount(42);
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (cls: SchoolClass) => {
    setEditing(cls);
    setClassName(cls.className);
    setGrade(cls.grade);
    setHomeroomTeacher(cls.homeroomTeacher);
    setLphtUserId(cls.lphtUserId ? String(cls.lphtUserId) : '');
    setStudentCount(cls.studentCount);
    setStatus(cls.status);
    setModalOpen(true);
  };

  const handleToggleStatus = async (cls: SchoolClass) => {
    try {
      const nextStatus = cls.status === 'active' ? 'inactive' : 'active';
      await api.updateClass(cls.id, { status: nextStatus });
      showToast(
        nextStatus === 'active' ? `Đã kích hoạt lớp ${cls.className}.` : `Đã vô hiệu hóa lớp ${cls.className}.`,
        'success'
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái lớp.', 'error');
    }
  };

  const handleDelete = async (cls: SchoolClass) => {
    const ok = await confirm({
      title: `Xóa lớp ${cls.className}`,
      message:
        'Nếu lớp đã có dữ liệu Sổ đầu bài, hệ thống sẽ chuyển sang trạng thái Vô hiệu hóa để bảo toàn lịch sử.',
      confirmLabel: 'Xác nhận',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.deleteClass(cls.id);
      showToast(res.message || `Đã xóa lớp ${cls.className}.`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa lớp.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        className: className.trim(),
        grade,
        schoolYear: currentSchoolYear,
        homeroomTeacher: homeroomTeacher.trim(),
        lphtUserId: lphtUserId ? Number(lphtUserId) : null,
        studentCount,
        status,
      };
      if (editing) {
        await api.updateClass(editing.id, payload);
        showToast('Cập nhật thông tin lớp thành công.', 'success');
      } else {
        await api.createClass(payload);
        showToast('Thêm lớp mới thành công.', 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu thông tin lớp.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý lớp học</h1>
          <p className="text-sm text-slate-500 mt-1">
            {canEdit
              ? 'Quản lý danh sách lớp, giáo viên chủ nhiệm (GVCN), lớp phó học tập và sĩ số'
              : 'Danh sách các lớp và thông tin phụ trách (Chế độ chỉ xem)'}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Thêm lớp mới
          </button>
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Lớp</th>
                <th className="py-3 px-4">Khối</th>
                <th className="py-3 px-4">Giáo viên chủ nhiệm</th>
                <th className="py-3 px-4">Lớp phó học tập</th>
                <th className="py-3 px-4 text-right">Sĩ số</th>
                <th className="py-3 px-4">Trạng thái</th>
                {canEdit && <th className="py-3 px-4 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="py-10 text-center text-slate-500">
                    Chưa có lớp học nào.
                  </td>
                </tr>
              ) : (
                classes.map((cls) => (
                  <tr key={cls.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-blue-700">{cls.className}</td>
                    <td className="py-3 px-4">Khối {cls.grade}</td>
                    <td className="py-3 px-4 text-slate-800">{cls.homeroomTeacher}</td>
                    <td className="py-3 px-4 text-slate-700">{cls.lphtName || 'Chưa phân công'}</td>
                    <td className="py-3 px-4 text-right font-mono-num">{cls.studentCount}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          cls.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {cls.status === 'active' ? 'Đang hoạt động' : 'Vô hiệu hóa'}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(cls)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(cls)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                        >
                          <Power className="w-3.5 h-3.5" />
                          {cls.status === 'active' ? 'Tạm ngưng' : 'Kích hoạt'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(cls)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {classes.map((cls) => (
          <div key={cls.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-bold text-base text-blue-700">
                Lớp {cls.className} · Khối {cls.grade}
              </div>
              <span
                className={`text-xs font-semibold ${
                  cls.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {cls.status === 'active' ? 'Hoạt động' : 'Vô hiệu hóa'}
              </span>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <div>GVCN: <strong className="text-slate-800">{cls.homeroomTeacher}</strong></div>
              <div>LPHT: <strong className="text-slate-800">{cls.lphtName || 'Chưa phân công'}</strong> · Sĩ số: <strong className="font-mono-num">{cls.studentCount}</strong></div>
            </div>
            {canEdit && (
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openEdit(cls)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                >
                  Sửa
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(cls)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                >
                  {cls.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? `Cập nhật lớp ${editing.className}` : 'Thêm lớp mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tên lớp</label>
                  <input
                    type="text"
                    required
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Ví dụ: 10/2A, 10/2B"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Khối</label>
                  <select
                    value={grade}
                    onChange={(e) => setGrade(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value={12}>Khối 12</option>
                    <option value={11}>Khối 11</option>
                    <option value={10}>Khối 10</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Giáo viên chủ nhiệm (GVCN)
                </label>
                <input
                  type="text"
                  required
                  value={homeroomTeacher}
                  onChange={(e) => setHomeroomTeacher(e.target.value)}
                  placeholder="Họ tên giáo viên chủ nhiệm"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lớp phó học tập
                  </label>
                  <select
                    value={lphtUserId}
                    onChange={(e) => setLphtUserId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="">Chưa gán LPHT</option>
                    {lphtCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sĩ số</label>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    required
                    value={studentCount}
                    onChange={(e) => setStudentCount(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trạng thái</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="active">Đang hoạt động</option>
                  <option value="inactive">Vô hiệu hóa</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
