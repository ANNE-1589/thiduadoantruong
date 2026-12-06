import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, LogIn, Pencil, Plus, Unlock, X } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { getRoleLabel } from '../lib/rbac.ts';
import { api } from '../services/api.ts';
import type { SchoolClass, UserProfile, UserRole } from '../types/index.ts';

interface UsersPageProps {
  classes: SchoolClass[];
  onRefreshClasses: () => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({ classes, onRefreshClasses }) => {
  const { user: currentUser, impersonateUser } = useAuth();
  const { showToast, confirm } = useFeedback();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<UserRole>('LPHT');
  const [classId, setClassId] = useState<string>('');
  const [password, setPassword] = useState('123456');
  const [submitting, setSubmitting] = useState(false);

  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetPassValue, setResetPassValue] = useState('123456');

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await api.getUsers();
      setUsers(res.users);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tải danh sách người dùng.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setUsername('');
    setRole('LPHT');
    setClassId(classes[0]?.id ? String(classes[0].id) : '');
    setPassword('123456');
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setFullName(u.fullName);
    setEmail(u.email || '');
    setPhone(u.phone || '');
    setUsername(u.username || '');
    setRole(u.role);
    setClassId(u.classId ? String(u.classId) : '');
    setModalOpen(true);
  };

  const handleToggleLock = async (u: UserProfile) => {
    const nextStatus = u.status === 'active' ? 'locked' : 'active';
    const ok = await confirm({
      title: nextStatus === 'locked' ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
      message: `Xác nhận ${nextStatus === 'locked' ? 'khóa' : 'mở khóa'} tài khoản của ${u.fullName}?`,
      confirmLabel: 'Xác nhận',
      danger: nextStatus === 'locked',
    });
    if (!ok) return;
    try {
      await api.updateUser(u.id, { status: nextStatus });
      showToast('Đã cập nhật trạng thái tài khoản.', 'success');
      loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editing) {
        await api.updateUser(editing.id, {
          fullName: fullName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          role,
          classId: role === 'LPHT' && classId ? Number(classId) : null,
        });
        showToast('Cập nhật tài khoản thành công.', 'success');
      } else {
        await api.createUser({
          fullName: fullName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          username: username.trim() || null,
          role,
          classId: role === 'LPHT' && classId ? Number(classId) : null,
          password: password || '123456',
        });
        showToast('Tạo tài khoản mới thành công.', 'success');
      }
      setModalOpen(false);
      loadUsers();
      onRefreshClasses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu tài khoản.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.resetUserPassword(resetTarget.id, resetPassValue);
      showToast(`Đã đặt lại mật khẩu cho ${resetTarget.fullName}.`, 'success');
      setResetTarget(null);
      setResetPassValue('123456');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.', 'error');
    }
  };

  const handleImpersonate = async (u: UserProfile) => {
    try {
      const switched = await impersonateUser(u.id);
      showToast(
        `Đang truy cập dưới quyền tài khoản ${switched.fullName} (${getRoleLabel(switched.role)}).`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể truy cập tài khoản.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý người dùng</h1>
          <p className="text-sm text-slate-500 mt-1">
            Phân quyền ADMIN, Cán bộ Đoàn và Lớp phó học tập (GVCN không có tài khoản đăng nhập)
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Thêm tài khoản
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Họ tên</th>
                <th className="py-3 px-4">SĐT / Email</th>
                <th className="py-3 px-4">Vai trò</th>
                <th className="py-3 px-4">Lớp phụ trách</th>
                <th className="py-3 px-4">Mật khẩu</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Đang tải danh sách tài khoản...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{u.fullName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div>{u.email || u.username || '—'}</div>
                      {u.phone && <div className="font-mono-num">{u.phone}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-blue-700">
                      {getRoleLabel(u.role)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {u.role === 'LPHT' ? u.className || 'Chưa gán lớp' : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-slate-400">••••••••</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          u.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {u.status === 'active' ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      {u.status === 'active' && u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => handleImpersonate(u)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 inline-flex items-center gap-1"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          Truy cập
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setResetPassValue('123456');
                        }}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Đặt lại MK
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLock(u)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                      >
                        {u.status === 'active' ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Khóa
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            Mở khóa
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? 'Cập nhật tài khoản' : 'Tạo tài khoản mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Số điện thoại</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              {!editing && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên đăng nhập (tuỳ chọn)
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mật khẩu ban đầu
                    </label>
                    <input
                      type="text"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vai trò</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="ADMIN">Quản trị viên (ADMIN)</option>
                  <option value="CAN_BO_DOAN">Cán bộ Đoàn</option>
                  <option value="LPHT">Lớp phó học tập (LPHT)</option>
                </select>
              </div>
              {role === 'LPHT' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Gán lớp phụ trách cho LPHT
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="">Chọn lớp phụ trách</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.className} (Khối {c.grade})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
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
                  {submitting ? 'Đang lưu...' : 'Lưu tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Đặt lại mật khẩu</h3>
            <p className="text-xs text-slate-500 mt-1">
              Tài khoản: <strong>{resetTarget.fullName}</strong> (Admin không xem được mật khẩu cũ)
            </p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mật khẩu mới (tối thiểu 6 ký tự)
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={resetPassValue}
                  onChange={(e) => setResetPassValue(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
                >
                  Đặt lại mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
