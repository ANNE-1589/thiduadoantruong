import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { DEFAULT_RANKING_RULES, DEFAULT_SCORING_RULES } from '../lib/scoring.ts';
import { api } from '../services/api.ts';
import type { RankingCriteriaRule, SchoolSettings, SchoolYear } from '../types/index.ts';

interface SettingsPageProps {
  settings: SchoolSettings | null;
  schoolYears: SchoolYear[];
  onRefreshMeta: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  schoolYears,
  onRefreshMeta,
}) => {
  const { showToast, confirm } = useFeedback();

  const [schoolName, setSchoolName] = useState(settings?.schoolName || 'Trường THPT Nguyễn Du');
  const [youthUnionName, setYouthUnionName] = useState(
    settings?.youthUnionName || 'Đoàn trường THPT Nguyễn Du'
  );
  const [currentSchoolYear, setCurrentSchoolYear] = useState(
    settings?.currentSchoolYear || '2025-2026'
  );
  const [currentWeek, setCurrentWeek] = useState(settings?.currentWeek || 12);
  const [rankingRules, setRankingRules] = useState<RankingCriteriaRule[]>(
    settings?.rankingRules || DEFAULT_RANKING_RULES
  );
  const [saving, setSaving] = useState(false);

  const [newYearName, setNewYearName] = useState('');
  const [newYearStart, setNewYearStart] = useState('2026-09-07');
  const [newYearEnd, setNewYearEnd] = useState('2027-05-31');

  const moveRule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= rankingRules.length) return;
    const copy = [...rankingRules];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setRankingRules(copy);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateSettings({
        schoolName,
        youthUnionName,
        currentSchoolYear,
        currentWeek,
        rankingRules,
        scoringRules: settings?.scoringRules || DEFAULT_SCORING_RULES,
      });
      showToast('Đã lưu cấu hình hệ thống.', 'success');
      onRefreshMeta();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu cấu hình.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSchoolYear({
        name: newYearName.trim(),
        startDate: newYearStart,
        endDate: newYearEnd,
      });
      showToast(`Đã tạo năm học ${newYearName} kèm 39 tuần học.`, 'success');
      setNewYearName('');
      onRefreshMeta();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tạo năm học mới.', 'error');
    }
  };

  const handleClearDemo = async () => {
    const ok = await confirm({
      title: 'Xóa dữ liệu demo khởi tạo',
      message:
        'Thao tác này sẽ xóa toàn bộ các bản ghi Sổ đầu bài demo ban đầu (giữ nguyên dữ liệu thật do người dùng nhập).',
      confirmLabel: 'Xóa dữ liệu demo',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.clearDemoData();
      showToast(res.message, 'success');
      onRefreshMeta();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa dữ liệu demo.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt hệ thống (ADMIN)</h1>
        <p className="text-sm text-slate-500 mt-1">
          Cấu hình thông tin trường, năm học 39 tuần, thứ tự ưu tiên xếp hạng và quy tắc tính điểm
        </p>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
      >
        <h2 className="text-base font-bold text-slate-900">Thông tin chung & Tuần hiện tại</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên trường</label>
            <input
              type="text"
              required
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Đơn vị / Đoàn trường</label>
            <input
              type="text"
              required
              value={youthUnionName}
              onChange={(e) => setYouthUnionName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Năm học mặc định</label>
            <select
              value={currentSchoolYear}
              onChange={(e) => setCurrentSchoolYear(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              {schoolYears.map((y) => (
                <option key={y.id} value={y.name}>
                  {y.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tuần hiện tại (1–39)</label>
            <select
              value={currentWeek}
              onChange={(e) => setCurrentWeek(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              {Array.from({ length: 39 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>
                  Tuần {w}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Cấu hình thứ tự ưu tiên xếp hạng (Tie-breaker)
          </h3>
          <div className="space-y-2">
            {rankingRules.map((rule, idx) => (
              <div
                key={rule.key}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-xs font-bold text-slate-500">#{idx + 1}</span>
                  <span className="text-sm font-medium text-slate-800">{rule.label}</span>
                  <span className="text-xs text-slate-500">
                    ({rule.direction === 'desc' ? 'Cao hơn xếp trên' : 'Thấp hơn xếp trên'})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveRule(idx, -1)}
                    disabled={idx === 0}
                    className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
                    aria-label="Lên"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveRule(idx, 1)}
                    disabled={idx === rankingRules.length - 1}
                    className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
                    aria-label="Xuống"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <form
          onSubmit={handleCreateYear}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-base font-bold text-slate-900">Khởi tạo năm học mới (39 tuần)</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên năm học</label>
            <input
              type="text"
              required
              value={newYearName}
              onChange={(e) => setNewYearName(e.target.value)}
              placeholder="Ví dụ: 2026-2027"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ngày khai giảng</label>
              <input
                type="date"
                required
                value={newYearStart}
                onChange={(e) => setNewYearStart(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ngày kết thúc</label>
              <input
                type="date"
                required
                value={newYearEnd}
                onChange={(e) => setNewYearEnd(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Tạo năm học & 39 tuần
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Quản lý dữ liệu khởi tạo</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Hệ thống tách biệt dữ liệu demo ban đầu với dữ liệu thật do nhà trường nhập. Sau khi kiểm thử xong, Quản trị viên có thể xóa sạch dữ liệu demo chỉ với một lần nhấn.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearDemo}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-red-200 hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 self-start"
          >
            <Trash2 className="w-4 h-4" />
            Xóa toàn bộ dữ liệu demo
          </button>
        </div>
      </div>
    </div>
  );
};
