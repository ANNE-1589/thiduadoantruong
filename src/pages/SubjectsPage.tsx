import React, { useState } from 'react';
import { Pencil, Plus, Power, Trash2, X } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { canManageSubjects } from '../lib/rbac.ts';
import { api } from '../services/api.ts';
import type { Subject } from '../types/index.ts';

interface SubjectsPageProps {
  subjects: Subject[];
  onRefresh: () => void;
}

export const SubjectsPage: React.FC<SubjectsPageProps> = ({ subjects, onRefresh }) => {
  const { user } = useAuth();
  const { showToast, confirm } = useFeedback();
  const canEdit = canManageSubjects(user);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [submitting, setSubmitting] = useState(false);

  const openAdd = () => {
    setEditing(null);
    setSubjectCode('');
    setSubjectName('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (s: Subject) => {
    setEditing(s);
    setSubjectCode(s.subjectCode);
    setSubjectName(s.subjectName);
    setStatus(s.status);
    setModalOpen(true);
  };

  const handleToggle = async (s: Subject) => {
    try {
      const nextStatus = s.status === 'active' ? 'inactive' : 'active';
      await api.updateSubject(s.id, { status: nextStatus });
      showToast(
        nextStatus === 'active'
          ? `Đã kích hoạt môn ${s.subjectName}.`
          : `Đã vô hiệu hóa môn ${s.subjectName}.`,
        'success'
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái môn học.', 'error');
    }
  };

  const handleDelete = async (s: Subject) => {
    const ok = await confirm({
      title: `Xóa môn ${s.subjectName}`,
      message:
        'Nếu môn học đã được sử dụng trong Sổ đầu bài, hệ thống sẽ vô hiệu hóa thay vì xóa để bảo toàn lịch sử.',
      confirmLabel: 'Xác nhận',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.deleteSubject(s.id);
      showToast(res.message || `Đã xóa môn ${s.subjectName}.`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa môn học.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        subjectCode: subjectCode.trim().toUpperCase(),
        subjectName: subjectName.trim(),
        status,
      };
      if (editing) {
        await api.updateSubject(editing.id, payload);
        showToast('Cập nhật môn học thành công.', 'success');
      } else {
        await api.createSubject(payload);
        showToast('Thêm môn học mới thành công.', 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu môn học.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý môn học</h1>
          <p className="text-sm text-slate-500 mt-1">
            {canEdit
              ? 'Danh mục môn học được đồng bộ trực tiếp vào biểu mẫu Sổ đầu bài'
              : 'Danh mục môn học chính khóa (Chế độ chỉ xem)'}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Thêm môn học
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">STT</th>
                <th className="py-3 px-4">Mã môn</th>
                <th className="py-3 px-4">Tên môn học</th>
                <th className="py-3 px-4">Trạng thái</th>
                {canEdit && <th className="py-3 px-4 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subjects.map((s, idx) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num text-slate-500">{idx + 1}</td>
                  <td className="py-3 px-4 font-mono-num font-semibold text-blue-700">
                    {s.subjectCode}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900">{s.subjectName}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-semibold ${
                        s.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {s.status === 'active' ? 'Đang kích hoạt' : 'Vô hiệu hóa'}
                    </span>
                  </td>
                  {canEdit && (
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(s)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                      >
                        <Power className="w-3.5 h-3.5" />
                        {s.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? `Sửa môn ${editing.subjectName}` : 'Thêm môn học mới'}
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
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mã môn</label>
                <input
                  type="text"
                  required
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="Ví dụ: TOAN, VAN, ANH"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên môn học</label>
                <input
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Ví dụ: Toán học"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trạng thái</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="active">Kích hoạt</option>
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
                  {submitting ? 'Đang lưu...' : 'Lưu môn học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
