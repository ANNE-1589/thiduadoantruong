import React, { useEffect, useState } from 'react';
import { AlertTriangle, Award, BookOpen, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ClassificationLabel } from '../components/ClassificationLabel.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import { api, type FilterParams } from '../services/api.ts';
import type {
  DashboardSummary,
  LessonRecord,
  SchoolClass,
  SchoolYear,
  SubjectAnalysisItem,
} from '../types/index.ts';

export type AnalysisMode = 'class' | 'subject' | 'trend' | 'rankings' | 'warnings';

interface AnalysisPageProps {
  mode: AnalysisMode;
  filter: FilterParams;
  onFilterChange: (next: FilterParams) => void;
  schoolYears: SchoolYear[];
  classes: SchoolClass[];
  selectedClassId?: number | null;
  onSelectClassId?: (id: number) => void;
}

export const AnalysisPage: React.FC<AnalysisPageProps> = ({
  mode,
  filter,
  onFilterChange,
  schoolYears,
  classes,
  selectedClassId,
  onSelectClassId,
}) => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [subjectStats, setSubjectStats] = useState<SubjectAnalysisItem[]>([]);
  const [records, setRecords] = useState<LessonRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeClassId, setActiveClassId] = useState<number>(
    selectedClassId || classes[0]?.id || 0
  );
  const [activeSubjectId, setActiveSubjectId] = useState<number>(0);

  useEffect(() => {
    if (selectedClassId) setActiveClassId(selectedClassId);
    else if (!activeClassId && classes[0]) setActiveClassId(classes[0].id);
  }, [selectedClassId, classes, activeClassId]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    Promise.all([api.getDashboard(filter), api.getSubjectAnalysis(filter)])
      .then(([dashRes, subjRes]) => {
        if (!mounted) return;
        setSummary(dashRes);
        setSubjectStats(subjRes.subjects);
        setRecords(subjRes.records);
        if (!activeSubjectId && subjRes.subjects[0]) {
          setActiveSubjectId(subjRes.subjects[0].subjectId);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [filter]);

  if (loading && !summary) {
    return <div className="p-8 text-center text-sm text-slate-500">Đang tổng hợp phân tích...</div>;
  }

  // Class Analysis View
  if (mode === 'class') {
    const classRank = summary?.rankings.find((r) => r.classId === activeClassId);
    const classRecords = records.filter((r) => r.classId === activeClassId);
    const gradePeers = summary?.rankings.filter((r) => r.grade === classRank?.grade) || [];
    const gradeAvg =
      gradePeers.length > 0
        ? gradePeers.reduce((s, x) => s + x.avgTotal, 0) / gradePeers.length
        : 0;

    // Weekly trend for this class
    const byWeek = new Map<number, LessonRecord[]>();
    classRecords.forEach((r) => {
      const arr = byWeek.get(r.weekNumber) || [];
      arr.push(r);
      byWeek.set(r.weekNumber, arr);
    });
    const classWeekly = Array.from(byWeek.keys())
      .sort((a, b) => a - b)
      .map((w) => {
        const list = byWeek.get(w)!;
        return {
          label: `Tuần ${w}`,
          avgTotal: Number(
            (list.reduce((s, r) => s + r.totalScore, 0) / list.length).toFixed(2)
          ),
          gradeAvg: Number(gradeAvg.toFixed(2)),
        };
      });

    // Low scoring periods & subjects for this class
    const lowLessons = [...classRecords]
      .filter((r) => r.totalScore < 7.5)
      .sort((a, b) => a.totalScore - b.totalScore)
      .slice(0, 8);

    const subjMap = new Map<string, number[]>();
    classRecords.forEach((r) => {
      const k = r.subjectName || 'Khác';
      const arr = subjMap.get(k) || [];
      arr.push(r.totalScore);
      subjMap.set(k, arr);
    });
    const lowSubjects = Array.from(subjMap.entries())
      .map(([name, scores]) => ({
        name,
        avg: Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)),
        count: scores.length,
      }))
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 5);

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Phân tích chuyên sâu theo lớp</h1>
            <p className="text-sm text-slate-500 mt-1">
              Theo dõi phong độ 4 tiêu chí, xu hướng tuần và so sánh tương quan với khối
            </p>
          </div>
          <select
            value={activeClassId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setActiveClassId(id);
              onSelectClassId?.(id);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Lớp {c.className} (Khối {c.grade})
              </option>
            ))}
          </select>
        </div>

        <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

        {classRank ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Xếp hạng</div>
                <div className="mt-1.5 text-2xl font-bold text-blue-700 font-mono-num">
                  #{classRank.rank}
                </div>
                <div className="text-xs text-slate-500">{classRank.totalLessons} tiết</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">ĐTB Tổng</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono-num">
                  {classRank.avgTotal.toFixed(2)}
                </div>
                <div className="text-xs text-slate-500">TB Khối: {gradeAvg.toFixed(2)}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Học tập /3</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono-num">
                  {classRank.avgStudy.toFixed(2)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Kỉ luật /3</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono-num">
                  {classRank.avgDiscipline.toFixed(2)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Vệ sinh /2</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono-num">
                  {classRank.avgHygiene.toFixed(2)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Chuyên cần /2</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono-num">
                  {classRank.avgAttendance.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900 mb-4">
                  Biểu đồ theo tuần lớp {classRank.className} so với TB Khối {classRank.grade}
                </h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={classWeekly}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="avgTotal"
                        name={`Lớp ${classRank.className}`}
                        stroke="#1d4ed8"
                        strokeWidth={2.5}
                      />
                      <Line
                        type="monotone"
                        dataKey="gradeAvg"
                        name={`TB Khối ${classRank.grade}`}
                        stroke="#94a3b8"
                        strokeDasharray="5 5"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h3 className="text-base font-bold text-slate-900">Tỷ lệ xếp loại & Nhận xét</h3>
                <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800">
                    Tốt: <strong>{classRank.goodRate}%</strong> ({classRank.goodCount})
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 text-blue-800">
                    Khá: <strong>{classRank.fairRate}%</strong> ({classRank.fairCount})
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 text-amber-800">
                    Đạt: <strong>{classRank.passRate}%</strong> ({classRank.passCount})
                  </div>
                  <div className="p-3 rounded-xl bg-red-50 text-red-800">
                    Chưa đạt: <strong>{classRank.poorRate}%</strong> ({classRank.poorCount})
                  </div>
                </div>
                <div className="text-sm text-slate-700 leading-relaxed pt-2 border-t border-slate-100">
                  Lớp <strong>{classRank.className}</strong> đạt điểm trung bình{' '}
                  <strong>{classRank.avgTotal.toFixed(2)}</strong> (
                  {classRank.avgTotal >= gradeAvg ? 'cao hơn hoặc bằng' : 'thấp hơn'} trung bình Khối{' '}
                  {classRank.grade}: {gradeAvg.toFixed(2)}).{' '}
                  {classRank.poorCount > 0
                    ? `Cần chú ý khắc phục ${classRank.poorCount} tiết Chưa đạt.`
                    : 'Duy trì nề nếp ổn định, không có tiết Chưa đạt.'}
                </div>
                {lowSubjects.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-xs font-semibold text-slate-600 mb-2">
                      Các môn có điểm trung bình thấp nhất tại lớp:
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {lowSubjects.map((s) => (
                        <div key={s.name} className="flex justify-between">
                          <span>{s.name} ({s.count} tiết)</span>
                          <span className="font-mono-num font-semibold text-slate-900">{s.avg}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {lowLessons.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="text-base font-bold text-slate-900">Các tiết điểm thấp cần lưu ý</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="py-3 px-4">Tuần / Ngày</th>
                        <th className="py-3 px-4">Tiết</th>
                        <th className="py-3 px-4">Môn học</th>
                        <th className="py-3 px-4 text-right">Tổng điểm</th>
                        <th className="py-3 px-4">Xếp loại</th>
                        <th className="py-3 px-4">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lowLessons.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2.5 px-4 font-mono-num">
                            Tuần {l.weekNumber} · {l.date}
                          </td>
                          <td className="py-2.5 px-4">Tiết {l.period}</td>
                          <td className="py-2.5 px-4">{l.subjectName}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-bold text-red-700">
                            {l.totalScore.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4">
                            <ClassificationLabel value={l.classification} />
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">{l.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            Chưa có dữ liệu cho lớp này.
          </div>
        )}
      </div>
    );
  }

  // Subject Analysis View
  if (mode === 'subject') {
    const selectedSubjectRecords = records.filter((r) => r.subjectId === activeSubjectId);
    const byClass = new Map<string, number[]>();
    selectedSubjectRecords.forEach((r) => {
      const k = r.className || '';
      const arr = byClass.get(k) || [];
      arr.push(r.totalScore);
      byClass.set(k, arr);
    });
    const classComparison = Array.from(byClass.entries()).map(([className, vals]) => ({
      className,
      avgTotal: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)),
    }));

    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Phân tích theo môn học</h1>
          <p className="text-sm text-slate-500 mt-1">
            Đánh giá điểm trung bình, kỉ luật, học tập và tỷ lệ xếp loại của từng môn học
          </p>
        </div>

        <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Môn học</th>
                  <th className="py-3 px-4 text-right">Số tiết</th>
                  <th className="py-3 px-4 text-right">ĐTB Tổng</th>
                  <th className="py-3 px-4 text-right">Học tập</th>
                  <th className="py-3 px-4 text-right">Kỉ luật</th>
                  <th className="py-3 px-4 text-right">Tốt (%)</th>
                  <th className="py-3 px-4 text-right">Khá (%)</th>
                  <th className="py-3 px-4 text-right">Đạt (%)</th>
                  <th className="py-3 px-4 text-right">Chưa đạt (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectStats.map((s) => (
                  <tr
                    key={s.subjectId}
                    onClick={() => setActiveSubjectId(s.subjectId)}
                    className={`cursor-pointer hover:bg-slate-50 ${
                      activeSubjectId === s.subjectId ? 'bg-blue-50/50' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {s.subjectName} <span className="text-xs text-slate-400">({s.subjectCode})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">{s.totalLessons}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-blue-700">
                      {s.avgTotal.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">{s.avgStudy.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono-num">{s.avgDiscipline.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-emerald-700">{s.goodRate}%</td>
                    <td className="py-3 px-4 text-right font-mono-num text-blue-700">{s.fairRate}%</td>
                    <td className="py-3 px-4 text-right font-mono-num text-amber-700">{s.passRate}%</td>
                    <td className="py-3 px-4 text-right font-mono-num text-red-700">{s.poorRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {classComparison.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              So sánh điểm trung bình môn{' '}
              {subjectStats.find((x) => x.subjectId === activeSubjectId)?.subjectName} giữa các lớp
            </h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="className" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="avgTotal" name="ĐTB môn" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Trend View
  if (mode === 'trend') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Xu hướng thi đua theo tuần</h1>
          <p className="text-sm text-slate-500 mt-1">
            Diễn biến 4 tiêu chí và tỷ lệ tiết Tốt từ Tuần 1 đến Tuần 39
          </p>
        </div>

        <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-base font-bold text-slate-900 mb-4">Diễn biến 4 tiêu chí theo tuần</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={summary?.weeklyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 3.5]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="avgStudy" name="Học tập (0-3)" stroke="#1d4ed8" strokeWidth={2} />
                <Line type="monotone" dataKey="avgDiscipline" name="Kỉ luật (0-3)" stroke="#16a34a" strokeWidth={2} />
                <Line type="monotone" dataKey="avgHygiene" name="Vệ sinh (0-2)" stroke="#d97706" strokeWidth={2} />
                <Line type="monotone" dataKey="avgAttendance" name="Chuyên cần (0-2)" stroke="#7c3aed" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  // Warnings View
  if (mode === 'warnings') {
    const warnings = summary?.warnings || [];
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Cảnh báo thi đua thông minh</h1>
          <p className="text-sm text-slate-500 mt-1">
            Hệ thống tự động phát hiện lớp giảm điểm liên tục, nhiều tiết Chưa đạt hoặc giảm Kỉ luật/Học tập
          </p>
        </div>

        <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

        {warnings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <BookOpen className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Không ghi nhận cảnh báo bất thường trong phạm vi đã chọn.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {warnings.map((w) => (
              <div key={w.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 ${
                        w.severity === 'high' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <span className="font-bold text-slate-900">Lớp {w.className}</span>
                    <span className="text-xs text-slate-500">· Khối {w.grade}</span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      w.severity === 'high' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {w.severity === 'high' ? 'Mức độ cao' : 'Cần lưu ý'}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-800">{w.issue}</p>
                <div className="text-xs text-slate-500">
                  Thời gian: {w.timeframe} · Dữ liệu: {w.metricDetail}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Full Rankings View
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bảng xếp hạng thi đua</h1>
        <p className="text-sm text-slate-500 mt-1">
          Xếp hạng theo thứ tự ưu tiên: ĐTB giảm dần → Tỷ lệ Tốt → ĐTB Kỉ luật → ĐTB Học tập → Tỷ lệ Chưa đạt thấp
        </p>
      </div>

      <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Hạng</th>
                <th className="py-3 px-4">Lớp</th>
                <th className="py-3 px-4">Khối</th>
                <th className="py-3 px-4">GVCN</th>
                <th className="py-3 px-4 text-right">Số tiết</th>
                <th className="py-3 px-4 text-right">ĐTB Tổng</th>
                <th className="py-3 px-4 text-right">Tốt (%)</th>
                <th className="py-3 px-4 text-right">Kỉ luật</th>
                <th className="py-3 px-4 text-right">Học tập</th>
                <th className="py-3 px-4 text-right">Chưa đạt (%)</th>
                <th className="py-3 px-4 text-right">Xu hướng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(summary?.rankings || []).map((r) => (
                <tr key={r.classId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num font-bold">
                    {r.rank <= 3 ? (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <Award className="w-4 h-4" /> #{r.rank}
                      </span>
                    ) : (
                      `#${r.rank}`
                    )}
                  </td>
                  <td className="py-3 px-4 font-bold text-blue-700">{r.className}</td>
                  <td className="py-3 px-4">Khối {r.grade}</td>
                  <td className="py-3 px-4 text-slate-600">{r.homeroomTeacher}</td>
                  <td className="py-3 px-4 text-right font-mono-num">{r.totalLessons}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                    {r.avgTotal.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                    {r.goodRate}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">{r.avgDiscipline.toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono-num">{r.avgStudy.toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-red-700">{r.poorRate}%</td>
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
    </div>
  );
};
