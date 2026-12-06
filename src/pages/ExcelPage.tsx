import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useFeedback } from '../components/Toast.tsx';
import { api } from '../services/api.ts';
import type { ExcelValidatedRow, LessonRecord, SchoolSettings } from '../types/index.ts';
import {
  downloadExcelTemplate,
  EXCEL_13_COLUMNS,
  exportLessonRecordsExcel,
  parseExcelFile,
} from '../utils/excel.ts';

interface ExcelPageProps {
  settings: SchoolSettings | null;
  onImportDone: () => void;
}

export const ExcelPage: React.FC<ExcelPageProps> = ({ settings, onImportDone }) => {
  const { showToast } = useFeedback();

  const [checking, setChecking] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [validRows, setValidRows] = useState<ExcelValidatedRow[]>([]);
  const [duplicates, setDuplicates] = useState<ExcelValidatedRow[]>([]);
  const [dupDecisions, setDupDecisions] = useState<Record<number, 'skip' | 'update'>>({});

  const schoolName = settings?.schoolName || 'Trường THPT Nguyễn Du';
  const schoolYear = settings?.currentSchoolYear || '2025-2026';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setChecking(true);
    setErrors([]);
    setValidRows([]);
    setDuplicates([]);
    setDupDecisions({});

    try {
      const parsed = await parseExcelFile(file);
      if (parsed.missingHeaders.length > 0) {
        setErrors([
          `Tệp Excel thiếu cột bắt buộc: ${parsed.missingHeaders.join(', ')}. Vui lòng tải file mẫu chuẩn 13 cột.`,
        ]);
        return;
      }
      if (parsed.rows.length === 0) {
        setErrors(['Tệp Excel không có dòng dữ liệu nào.']);
        return;
      }

      const checkRes = await api.checkExcelImport(parsed.rows);
      setErrors(checkRes.errors);
      setValidRows(checkRes.validRows as unknown as ExcelValidatedRow[]);
      const dups = checkRes.duplicates as unknown as ExcelValidatedRow[];
      setDuplicates(dups);

      const defaultDec: Record<number, 'skip' | 'update'> = {};
      dups.forEach((d) => {
        defaultDec[d.rowIndex] = 'skip';
      });
      setDupDecisions(defaultDec);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc tệp Excel.', 'error');
    } finally {
      setChecking(false);
      e.target.value = '';
    }
  };

  const handleBulkDupDecision = (decision: 'skip' | 'update') => {
    const next: Record<number, 'skip' | 'update'> = {};
    duplicates.forEach((d) => {
      next[d.rowIndex] = decision;
    });
    setDupDecisions(next);
  };

  const handleCancelImport = () => {
    setErrors([]);
    setValidRows([]);
    setDuplicates([]);
    setDupDecisions({});
    showToast('Đã hủy phiên import Excel.', 'info');
  };

  const handleCommit = async () => {
    const updateRows = duplicates.filter((d) => dupDecisions[d.rowIndex] === 'update');
    if (validRows.length === 0 && updateRows.length === 0) {
      showToast('Không có dòng dữ liệu mới hoặc cập nhật nào được chọn.', 'info');
      return;
    }

    setCommitting(true);
    try {
      const res = await api.commitExcelImport(
        validRows as unknown as Array<Record<string, unknown>>,
        updateRows as unknown as Array<Record<string, unknown>>
      );
      showToast(
        `Import thành công: thêm mới ${res.insertedCount} tiết, cập nhật ${res.updatedCount} tiết.`,
        'success'
      );
      setValidRows([]);
      setDuplicates([]);
      setErrors([]);
      onImportDone();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu dữ liệu import.', 'error');
    } finally {
      setCommitting(false);
    }
  };

  const handleExportAll = async () => {
    try {
      const res = await api.getLessonRecords({ schoolYear });
      exportLessonRecordsExcel(
        res.records as LessonRecord[],
        `SoDauBai_${schoolYear}.xlsx`
      );
      showToast('Đã xuất file Excel Sổ đầu bài.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xuất Excel thất bại.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Import / Export Excel Sổ đầu bài</h1>
        <p className="text-sm text-slate-500 mt-1">
          Nhập hàng loạt dữ liệu chuẩn 13 cột, tự động kiểm tra lỗi và phát hiện trùng Lớp + Ngày + Tiết + Môn học
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            Bước 1: Tải file mẫu chuẩn 13 cột
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Cấu trúc: {EXCEL_13_COLUMNS.join(' · ')}. Không cần nhập Tổng điểm và Xếp loại — hệ thống tự tính chính xác.
          </p>
          <button
            type="button"
            onClick={() => downloadExcelTemplate(schoolName, schoolYear)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-800 inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-blue-700" />
            Tải file Excel mẫu (13 cột)
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Upload className="w-5 h-5 text-emerald-700" />
            Bước 2: Chọn tệp Excel để kiểm tra & nhập
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Hỗ trợ định dạng .xlsx, .xls. Có thể xuất toàn bộ dữ liệu Sổ đầu bài hiện tại ra Excel bất kỳ lúc nào.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              {checking ? 'Đang kiểm tra...' : 'Chọn tệp Excel (.xlsx)'}
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
                disabled={checking}
              />
            </label>
            <button
              type="button"
              onClick={handleExportAll}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Xuất Sổ đầu bài
            </button>
          </div>
        </div>
      </div>

      {/* Validation Errors */}
      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 font-bold text-red-900 text-sm">
            <AlertCircle className="w-4 h-4 text-red-700" />
            Phát hiện {errors.length} lỗi dữ liệu trong tệp Excel
          </div>
          <ul className="list-disc pl-5 text-xs text-red-800 space-y-1 max-h-52 overflow-y-auto">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Valid New Rows Summary */}
      {(validRows.length > 0 || duplicates.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Kết quả kiểm tra: {validRows.length} dòng hợp lệ mới · {duplicates.length} dòng trùng khóa
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelImport}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy import
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {committing ? 'Đang lưu...' : 'Xác nhận lưu vào Database'}
              </button>
            </div>
          </div>

          {duplicates.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-amber-800">
                  Phát hiện dữ liệu trùng (Khóa: Lớp + Ngày + Tiết + Môn học)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleBulkDupDecision('skip')}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
                  >
                    Bỏ qua tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkDupDecision('update')}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-800 hover:bg-blue-100"
                  >
                    Cập nhật tất cả
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Dòng</th>
                      <th className="py-2.5 px-3">Lớp · Ngày · Tiết · Môn</th>
                      <th className="py-2.5 px-3">Điểm cũ</th>
                      <th className="py-2.5 px-3">Điểm mới (Excel)</th>
                      <th className="py-2.5 px-3 text-right">Xử lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {duplicates.map((d) => (
                      <tr key={d.rowIndex}>
                        <td className="py-2.5 px-3 font-mono-num">Dòng {d.rowIndex}</td>
                        <td className="py-2.5 px-3 font-medium">
                          {d.className} · {d.date} · Tiết {d.period} · {d.subjectName}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num">
                          {d.existingSummary?.totalScore.toFixed(1)} ({d.existingSummary?.classification})
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-blue-700">
                          {d.totalScore.toFixed(1)} ({d.classification})
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <select
                            value={dupDecisions[d.rowIndex] || 'skip'}
                            onChange={(e) =>
                              setDupDecisions((prev) => ({
                                ...prev,
                                [d.rowIndex]: e.target.value as 'skip' | 'update',
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="skip">Bỏ qua</option>
                            <option value="update">Cập nhật</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
