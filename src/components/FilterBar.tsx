import React from 'react';
import { RotateCcw } from 'lucide-react';
import { getWeeksBySemester } from '../lib/weeks.ts';
import type { FilterParams } from '../services/api.ts';
import type { SchoolClass, SchoolYear } from '../types/index.ts';

interface FilterBarProps {
  filter: FilterParams;
  onChange: (next: FilterParams) => void;
  schoolYears: SchoolYear[];
  classes?: SchoolClass[];
  showClassFilter?: boolean;
  showDateRange?: boolean;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filter,
  onChange,
  schoolYears,
  classes = [],
  showClassFilter = false,
  showDateRange = false,
}) => {
  const weekOptions = getWeeksBySemester(filter.semester);

  const handleReset = () => {
    const defYear = schoolYears.find((y) => y.isDefault)?.name || schoolYears[0]?.name;
    onChange({ schoolYear: defYear });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Năm học</label>
          <select
            value={filter.schoolYear || ''}
            onChange={(e) => onChange({ ...filter, schoolYear: e.target.value || undefined })}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {schoolYears.map((y) => (
              <option key={y.id} value={y.name}>
                {y.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Học kỳ</label>
          <select
            value={filter.semester || ''}
            onChange={(e) => {
              const sem = e.target.value ? Number(e.target.value) : undefined;
              onChange({ ...filter, semester: sem, weekNumber: undefined });
            }}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">Cả năm (Tuần 1–39)</option>
            <option value="1">Học kỳ I (Tuần 1–19)</option>
            <option value="2">Học kỳ II (Tuần 20–39)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Khối lớp</label>
          <select
            value={filter.grade || ''}
            onChange={(e) =>
              onChange({
                ...filter,
                grade: e.target.value ? Number(e.target.value) : undefined,
                classId: undefined,
              })
            }
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">Toàn trường (10, 11, 12)</option>
            <option value="12">Khối 12</option>
            <option value="11">Khối 11</option>
            <option value="10">Khối 10</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tuần học</label>
          <select
            value={filter.weekNumber || ''}
            onChange={(e) =>
              onChange({
                ...filter,
                weekNumber: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">Tất cả các tuần</option>
            {weekOptions.map((w) => (
              <option key={w} value={w}>
                Tuần {w}
              </option>
            ))}
          </select>
        </div>

        {showClassFilter && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Lớp</label>
            <select
              value={filter.classId || ''}
              onChange={(e) =>
                onChange({
                  ...filter,
                  classId: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Tất cả các lớp</option>
              {classes
                .filter((c) => (!filter.grade ? true : c.grade === filter.grade))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.className}
                  </option>
                ))}
            </select>
          </div>
        )}

        {showDateRange && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Từ ngày</label>
              <input
                type="date"
                value={filter.startDate || ''}
                onChange={(e) =>
                  onChange({ ...filter, startDate: e.target.value || undefined })
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Đến ngày</label>
              <input
                type="date"
                value={filter.endDate || ''}
                onChange={(e) =>
                  onChange({ ...filter, endDate: e.target.value || undefined })
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800"
              />
            </div>
          </>
        )}

        <div className="flex items-center">
          <button
            type="button"
            onClick={handleReset}
            className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Đặt lại lọc
          </button>
        </div>
      </div>
    </div>
  );
};
