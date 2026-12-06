import { jsPDF } from 'jspdf';
import type { ClassRankingItem } from '../types/index.ts';

interface PdfReportInput {
  schoolName: string;
  youthUnionName: string;
  title: string;
  timeframe: string;
  rankings: ClassRankingItem[];
  content: string;
}

/**
 * Renders Vietnamese Unicode text crisply onto high-DPI offscreen canvases
 * and exports a multi-page A4 PDF via jsPDF without broken diacritics.
 */
export function exportReportPdf(input: PdfReportInput) {
  const PAGE_W = 1240; // ~A4 at 150dpi
  const PAGE_H = 1754;
  const MARGIN = 80;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  const pages: HTMLCanvasElement[] = [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    pages.push(canvas);
    return ctx;
  };

  let ctx = createPage();
  let y = MARGIN;

  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE_H - MARGIN) {
      ctx = createPage();
      y = MARGIN;
    }
  };

  // Header block
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(input.schoolName.toUpperCase(), MARGIN, y);
  y += 30;
  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(input.youthUnionName, MARGIN, y);

  ctx.textAlign = 'right';
  ctx.fillText(`Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}`, PAGE_W - MARGIN, y - 30);
  ctx.textAlign = 'left';

  y += 28;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y);
  ctx.lineTo(PAGE_W - MARGIN, y);
  ctx.stroke();

  y += 48;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('BÁO CÁO TỔNG HỢP THI ĐUA LỚP', PAGE_W / 2, y);
  y += 36;
  ctx.fillStyle = '#1d4ed8';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(input.title, PAGE_W / 2, y);
  y += 30;
  ctx.fillStyle = '#475569';
  ctx.font = '400 19px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`Phạm vi / Thời gian: ${input.timeframe}`, PAGE_W / 2, y);
  ctx.textAlign = 'left';
  y += 48;

  // Ranking Table
  if (input.rankings.length > 0) {
    ensureSpace(120);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('I. BẢNG XẾP HẠNG THI ĐUA', MARGIN, y);
    y += 24;

    const cols = [
      { label: 'Hạng', w: 70 },
      { label: 'Lớp', w: 95 },
      { label: 'Số tiết', w: 85 },
      { label: 'ĐTB', w: 95 },
      { label: 'Học tập', w: 105 },
      { label: 'Kỉ luật', w: 105 },
      { label: 'Vệ sinh', w: 105 },
      { label: 'Chuyên cần', w: 130 },
      { label: 'Tỷ lệ Tốt', w: 140 },
      { label: 'Chưa đạt', w: 150 },
    ];

    // Table header
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN, y, CONTENT_W, 42);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(MARGIN, y, CONTENT_W, 42);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px "DM Sans", system-ui, sans-serif';
    let x = MARGIN + 10;
    for (const c of cols) {
      ctx.fillText(c.label, x, y + 27);
      x += c.w;
    }
    y += 42;

    for (const r of input.rankings.slice(0, 20)) {
      ensureSpace(40);
      ctx.fillStyle = r.rank <= 3 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(MARGIN, y, CONTENT_W, 38);
      ctx.strokeStyle = '#e2e8f0';
      ctx.strokeRect(MARGIN, y, CONTENT_W, 38);

      ctx.fillStyle = '#1e293b';
      ctx.font = '500 17px "DM Sans", system-ui, sans-serif';
      const vals = [
        `#${r.rank}`,
        r.className,
        String(r.totalLessons),
        r.avgTotal.toFixed(2),
        r.avgStudy.toFixed(2),
        r.avgDiscipline.toFixed(2),
        r.avgHygiene.toFixed(2),
        r.avgAttendance.toFixed(2),
        `${r.goodRate}%`,
        `${r.poorRate}%`,
      ];
      let cx = MARGIN + 10;
      vals.forEach((v, idx) => {
        ctx.fillText(v, cx, y + 25);
        cx += cols[idx].w;
      });
      y += 38;
    }
    y += 38;
  }

  // Narrative Content
  ensureSpace(80);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('II. NHẬN XÉT, PHÂN TÍCH VÀ ĐỀ XUẤT', MARGIN, y);
  y += 36;

  ctx.font = '400 20px "DM Sans", system-ui, sans-serif';
  const paragraphs = input.content.split('\n');
  for (const rawLine of paragraphs) {
    const line = rawLine.trim();
    if (!line) {
      y += 16;
      continue;
    }
    const isHeading = /^\d+\.\s/.test(line) || line.startsWith('**');
    const cleanLine = line.replace(/\*\*/g, '');
    ctx.font = isHeading
      ? '700 21px "Plus Jakarta Sans", system-ui, sans-serif'
      : '400 20px "DM Sans", system-ui, sans-serif';
    ctx.fillStyle = isHeading ? '#0f172a' : '#334155';

    // Word wrap
    const words = cleanLine.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > CONTENT_W) {
        ensureSpace(32);
        ctx.fillText(current, MARGIN, y);
        y += 30;
        current = word;
      } else {
        current = test;
      }
    }
    if (current) {
      ensureSpace(32);
      ctx.fillText(current, MARGIN, y);
      y += 32;
    }
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  });

  const safeName = input.title.replace(/[^a-zA-Z0-9\u00C0-\u1EF9]+/g, '_').slice(0, 40);
  pdf.save(`${safeName || 'BaoCao_ThiDua'}.pdf`);
}
