import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ClassificationLabel } from '../components/ClassificationLabel.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import { api, type FilterParams } from '../services/api.ts';
import type { DashboardSummary, SchoolClass, SchoolYear } from '../types/index.ts';

interface DashboardPageProps {
  filter: FilterParams;
  onFilterChange: (next: FilterParams) => void;
  schoolYears: SchoolYear[];
  classes: SchoolClass[];
  onNavigateClass?: (classId: number) => void;
}

const PIE_COLORS = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  filter,
  onFilterChange,
  schoolYears,
  classes,
  onNavigateClass,
}) => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDashboard(filter)
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  const handleGenerateInsight = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await api.getSmartInsight(filter);
      setAiInsight(res.insight);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const pieData = summary
    ? [
        { name: 'Tốt', value: summary.goodCount },
        { name: 'Khá', value: summary.fairCount },
        { name: 'Đạt', value: summary.passCount },
        { name: 'Chưa đạt', value: summary.poorCount },
      ].filter((d) => d.value > 0)
    : [];

  const radarData = summary
    ? [
        {
          subject: 'Học tập (max 3)',
          score: Number(((summary.avgStudy / 3) * 100).toFixed(1)),
          raw: summary.avgStudy,
        },
        {
          subject: 'Kỉ luật (max 3)',
          score: Number(((summary.avgDiscipline / 3) * 100).toFixed(1)),
          raw: summary.avgDiscipline,
        },
        {
          subject: 'Vệ sinh (max 2)',
          score: Number(((summary.avgHygiene / 2) * 100).toFixed(1)),
          raw: summary.avgHygiene,
        },
        {
          subject: 'Chuyên cần (max 2)',
          score: Number(((summary.avgAttendance / 2) * 100).toFixed(1)),
          raw: summary.avgAttendance,
        },
      ]
    : [];

  const top3 = summary ? summary.rankings.filter((r) => r.totalLessons > 0).slice(0, 3) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan thi đua Sổ đầu bài</h1>
          <p className="text-sm text-slate-500 mt-1">
            Số liệu được tổng hợp trực tiếp từ cơ sở dữ liệu theo bộ lọc hiện hành
          </p>
        </div>
      </div>

      <FilterBar
        filter={filter}
        onChange={onFilterChange}
        schoolYears={schoolYears}
        classes={classes}
        showDateRange
      />

      {error && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse p-5" />
          ))}
        </div>
      ) : summary ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Tổng số lớp</div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
                {summary.totalClasses}
              </div>
              <div className="mt-1 text-xs text-slate-500">Đang hoạt động</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Tổng số tiết</div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
                {summary.totalLessons}
              </div>
              <div className="mt-1 text-xs text-slate-500">Đã ghi nhận</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Điểm trung bình</div>
              <div className="mt-2 text-2xl font-bold text-blue-700 font-mono-num">
                {summary.avgTotal.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Thang 10 điểm</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-emerald-700 font-medium">Tỷ lệ Tốt</div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 font-mono-num">
                {summary.goodRate}%
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{summary.goodCount} tiết</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-blue-700 font-medium">Tỷ lệ Khá</div>
              <div className="mt-2 text-2xl font-bold text-blue-700 font-mono-num">
                {summary.fairRate}%
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{summary.fairCount} tiết</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-amber-700 font-medium">Tỷ lệ Đạt</div>
              <div className="mt-2 text-2xl font-bold text-amber-700 font-mono-num">
                {summary.passRate}%
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{summary.passCount} tiết</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 col-span-2 md:col-span-1">
              <div className="text-xs text-red-700 font-medium">Chưa đạt</div>
              <div className="mt-2 text-2xl font-bold text-red-700 font-mono-num">
                {summary.poorRate}%
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{summary.poorCount} tiết</div>
            </div>
          </div>

          {/* Top 3 Classes + Smart Insight */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-600" />
                  <h2 className="text-base font-bold text-slate-900">Top 3 lớp dẫn đầu</h2>
                </div>
                <span className="text-xs text-slate-500">Theo quy tắc xếp hạng</span>
              </div>

              {top3.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Chưa có dữ liệu tiết học trong phạm vi lọc.
                </div>
              ) : (
                <div className="space-y-3">
                  {top3.map((cls) => (
                    <button
                      type="button"
                      key={cls.classId}
                      onClick={() => onNavigateClass?.(cls.classId)}
                      className="w-full text-left flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num text-sm font-bold ${
                            cls.rank === 1
                              ? 'bg-amber-100 text-amber-800'
                              : cls.rank === 2
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-orange-100 text-orange-800'
                          }`}
                        >
                          #{cls.rank}
                        </span>
                        <div>
                          <div className="font-semibold text-slate-900 text-sm">
                            Lớp {cls.className}
                          </div>
                          <div className="text-xs text-slate-500">
                            GVCN: {cls.homeroomTeacher} · {cls.totalLessons} tiết
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-bold text-blue-700 font-mono-num">
                          {cls.avgTotal.toFixed(2)}
                        </div>
                        <div className="text-xs text-emerald-700 tabular-nums">
                          {cls.goodRate}% Tốt
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Smart Insight Area */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <Bot className="w-5 h-5 text-blue-700" />
                    <h2 className="text-base font-bold text-slate-900">Smart Insight</h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateInsight}
                    disabled={aiLoading}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                    {aiLoading ? 'Đang phân tích...' : 'Phân tích AI từ số liệu'}
                  </button>
                </div>

                {/* Automated formula-based insight always visible */}
                <div className="text-sm text-slate-700 leading-relaxed space-y-2">
                  {summary.totalLessons === 0 ? (
                    <p className="text-slate-500">Chưa đủ dữ liệu để đưa ra kết luận.</p>
                  ) : (
                    <>
                      <p>
                        Toàn phạm vi ghi nhận <strong className="tabular-nums">{summary.totalLessons}</strong> tiết học với điểm trung bình{' '}
                        <strong className="text-blue-700 tabular-nums">{summary.avgTotal.toFixed(2)}/10</strong>, tỷ lệ tiết Tốt đạt{' '}
                        <strong className="text-emerald-700 tabular-nums">{summary.goodRate}%</strong>.
                        {top3[0] && (
                          <>
                            {' '}
                            Lớp dẫn đầu hiện tại là <strong>{top3[0].className}</strong> ({top3[0].avgTotal.toFixed(2)} điểm).
                          </>
                        )}
                      </p>
                      {summary.warnings.length > 0 && (
                        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>
                            Phát hiện <strong>{summary.warnings.length}</strong> cảnh báo cần lưu ý (ví dụ: lớp{' '}
                            <strong>{summary.warnings[0].className}</strong> — {summary.warnings[0].issue}).
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {aiError && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700">
                    {aiError}
                  </div>
                )}

                {aiInsight && (
                  <div className="mt-4 pt-4 border-t border-slate-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed max-h-60 overflow-y-auto">
                    {aiInsight}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4 Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Line Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Xu hướng điểm trung bình theo tuần</h3>
                <span className="text-xs text-slate-500">Line Chart</span>
              </div>
              <div className="h-72 w-full">
                {summary.weeklyTrend.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    Chưa có dữ liệu theo tuần
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={summary.weeklyTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="avgTotal"
                        name="ĐTB Tổng"
                        stroke="#1d4ed8"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Bar Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">So sánh điểm trung bình giữa các lớp</h3>
                <span className="text-xs text-slate-500">Bar Chart</span>
              </div>
              <div className="h-72 w-full">
                {summary.rankings.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    Chưa có dữ liệu lớp
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.rankings}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="className" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="avgTotal" name="ĐTB Tổng" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Pie Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Cơ cấu xếp loại tiết học</h3>
                <span className="text-xs text-slate-500">Pie Chart</span>
              </div>
              <div className="h-72 w-full">
                {pieData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    Chưa có dữ liệu xếp loại
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={90}
                        label={({ name, percent }) => `${name} (${Math.round((percent || 0) * 100)}%)`}
                      >
                        {pieData.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={
                              entry.name === 'Tốt'
                                ? PIE_COLORS[0]
                                : entry.name === 'Khá'
                                ? PIE_COLORS[1]
                                : entry.name === 'Đạt'
                                ? PIE_COLORS[2]
                                : PIE_COLORS[3]
                            }
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Radar Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Mức độ đạt chuẩn 4 tiêu chí (%)</h3>
                <span className="text-xs text-slate-500">Radar Chart</span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#e2e8f0" />
                    <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Radar
                      name="Tỷ lệ đạt (%)"
                      dataKey="score"
                      stroke="#1d4ed8"
                      fill="#2563eb"
                      fillOpacity={0.25}
                    />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Ranking Table Summary */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-700" />
                <h2 className="text-base font-bold text-slate-900">Bảng xếp hạng thi đua</h2>
              </div>
              <span className="text-xs text-slate-500">{summary.rankings.length} lớp</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="py-3 px-4">Hạng</th>
                    <th className="py-3 px-4">Lớp</th>
                    <th className="py-3 px-4">GVCN</th>
                    <th className="py-3 px-4 text-right">Số tiết</th>
                    <th className="py-3 px-4 text-right">ĐTB Tổng</th>
                    <th className="py-3 px-4 text-right">Học tập</th>
                    <th className="py-3 px-4 text-right">Kỉ luật</th>
                    <th className="py-3 px-4 text-right">Vệ sinh</th>
                    <th className="py-3 px-4 text-right">Chuyên cần</th>
                    <th className="py-3 px-4 text-right">Tốt (%)</th>
                    <th className="py-3 px-4 text-right">Xu hướng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.rankings.map((r) => (
                    <tr
                      key={r.classId}
                      onClick={() => onNavigateClass?.(r.classId)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-num font-bold text-slate-900">#{r.rank}</td>
                      <td className="py-3 px-4 font-semibold text-blue-700">{r.className}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{r.homeroomTeacher}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.totalLessons}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        {r.avgTotal.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.avgStudy.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.avgDiscipline.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.avgHygiene.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.avgAttendance.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-medium">
                        {r.goodRate}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        {r.trendDirection === 'up' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                            <TrendingUp className="w-3.5 h-3.5" /> +{r.trendDelta}
                          </span>
                        ) : r.trendDirection === 'down' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-red-700 font-medium">
                            <TrendingDown className="w-3.5 h-3.5" /> {r.trendDelta}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Ổn định</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="mt-3 text-sm text-slate-500">Chưa có dữ liệu thống kê.</p>
        </div>
      )}
    </div>
  );
};
