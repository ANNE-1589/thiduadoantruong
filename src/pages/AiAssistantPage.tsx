import React, { useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import { FilterBar } from '../components/FilterBar.tsx';
import { api, type FilterParams } from '../services/api.ts';
import type { SchoolYear } from '../types/index.ts';

interface AiAssistantPageProps {
  filter: FilterParams;
  onFilterChange: (next: FilterParams) => void;
  schoolYears: SchoolYear[];
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTED_QUESTIONS = [
  'Lớp nào đứng đầu tuần này?',
  'Lớp nào có xu hướng giảm?',
  'So sánh 12/2A và 12/2B.',
  'Tiêu chí nào yếu nhất của khối 12?',
  'Lớp nào có nhiều tiết Chưa đạt nhất?',
  'Hãy phân tích tình hình thi đua hiện tại.',
  'Lớp 11/2B cần cải thiện điều gì?',
];

export const AiAssistantPage: React.FC<AiAssistantPageProps> = ({
  filter,
  onFilterChange,
  schoolYears,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: 'assistant',
      text: 'Xin chào! Tôi là Trợ lý AI phân tích thi đua Sổ đầu bài. Hãy đặt câu hỏi bằng tiếng Việt dựa trên dữ liệu thực tế của trường.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { id: Date.now(), role: 'user', text: q }]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.askAiAssistant(q, filter);
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'assistant', text: res.answer },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Trợ lý AI thi đua</h1>
        <p className="text-sm text-slate-500 mt-1">
          Hỏi đáp trực tiếp trên dữ liệu Sổ đầu bài thực tế từ cơ sở dữ liệu
        </p>
      </div>

      <FilterBar filter={filter} onChange={onFilterChange} schoolYears={schoolYears} />

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col min-h-[460px] max-h-[680px]">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => sendQuestion(q)}
              disabled={loading}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 text-xs font-medium text-slate-700 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${
                m.role === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  m.role === 'user'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-blue-700 border border-slate-200'
                }`}
              >
                {m.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-slate-500 pl-11">Đang tổng hợp số liệu và phân tích...</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="p-3.5 border-t border-slate-200 flex items-center gap-2.5 bg-white"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập câu hỏi phân tích thi đua bằng tiếng Việt..."
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 shrink-0"
          >
            <Send className="w-4 h-4" />
            Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
