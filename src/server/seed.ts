import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  lessonRecords,
  reports,
  schoolSettings,
  schoolYears,
  subjects,
  users,
  weeks,
} from '../db/schema.ts';
import {
  calculateTotalScore,
  classifyScore,
  DEFAULT_RANKING_RULES,
  DEFAULT_SCORING_RULES,
} from '../lib/scoring.ts';
import { generate39Weeks, getSemesterForWeek } from '../lib/weeks.ts';
import { hashPassword } from './auth.ts';

let initPromise: Promise<void> | null = null;

export async function ensureDatabaseInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = runInit().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

async function runInit(): Promise<void> {
  // 1. Ensure school_settings exists
  const settingsCount = await db.select({ value: count() }).from(schoolSettings);
  if ((settingsCount[0]?.value ?? 0) === 0) {
    await db.insert(schoolSettings).values({
      schoolName: 'Trường THPT Nguyễn Du',
      youthUnionName: 'Đoàn trường THPT Nguyễn Du',
      currentSchoolYear: '2025-2026',
      currentWeek: 12,
      rankingRules: DEFAULT_RANKING_RULES,
      scoringRules: DEFAULT_SCORING_RULES,
    });
  }

  // 2. Ensure school_years & 39 weeks exist
  const yearCount = await db.select({ value: count() }).from(schoolYears);
  if ((yearCount[0]?.value ?? 0) === 0) {
    const insertedYear = await db
      .insert(schoolYears)
      .values({
        name: '2025-2026',
        startDate: '2025-09-08',
        endDate: '2026-06-05',
        status: 'active',
        isDefault: true,
      })
      .returning();

    if (insertedYear[0]) {
      const weekRows = generate39Weeks(insertedYear[0].id, insertedYear[0].startDate);
      await db.insert(weeks).values(weekRows).onConflictDoNothing();
    }
  }

  // 3. Ensure initial Admin and sample staff/LPHT accounts exist if users table is empty
  const userCount = await db.select({ value: count() }).from(users);
  if ((userCount[0]?.value ?? 0) === 0) {
    const adminPass = process.env.INITIAL_ADMIN_PASSWORD || 'admin';
    const defaultStaffPass = process.env.INITIAL_STAFF_PASSWORD || '123456';

    const insertedUsers = await db
      .insert(users)
      .values([
        {
          uid: 'local-admin-1',
          username: 'Admin',
          fullName: 'Quản trị hệ thống',
          email: 'admin@thpt.edu.vn',
          phone: '0900000000',
          passwordHash: hashPassword(adminPass),
          role: 'ADMIN',
          classId: null,
          status: 'active',
          mustChangePassword: true,
        },
        {
          uid: 'local-doan-1',
          username: 'canbodoan',
          fullName: 'Nguyễn Minh Tuấn',
          email: 'canbodoan@thpt.edu.vn',
          phone: '0901000001',
          passwordHash: hashPassword(defaultStaffPass),
          role: 'CAN_BO_DOAN',
          classId: null,
          status: 'active',
          mustChangePassword: false,
        },
        {
          uid: 'local-lpht-12a1',
          username: 'lpht12a1',
          fullName: 'Trần Thảo Vy',
          email: 'lpht12a1@thpt.edu.vn',
          phone: '0901000002',
          passwordHash: hashPassword(defaultStaffPass),
          role: 'LPHT',
          classId: null,
          status: 'active',
          mustChangePassword: false,
        },
        {
          uid: 'local-lpht-12a2',
          username: 'lpht12a2',
          fullName: 'Lê Hoàng Nam',
          email: 'lpht12a2@thpt.edu.vn',
          phone: '0901000003',
          passwordHash: hashPassword(defaultStaffPass),
          role: 'LPHT',
          classId: null,
          status: 'active',
          mustChangePassword: false,
        },
      ])
      .returning();

    const lpht12a1 = insertedUsers.find((u) => u.username === 'lpht12a1');
    const lpht12a2 = insertedUsers.find((u) => u.username === 'lpht12a2');

    // 4. Ensure initial classes exist if classes table is empty
    const classCount = await db.select({ value: count() }).from(classes);
    let createdClasses: Array<typeof classes.$inferSelect> = [];
    if ((classCount[0]?.value ?? 0) === 0) {
      createdClasses = await db
        .insert(classes)
        .values([
          {
            className: '12/2A',
            grade: 12,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Cô Phạm Thu Hà',
            lphtUserId: lpht12a1?.id ?? null,
            studentCount: 44,
            status: 'active',
          },
          {
            className: '12/2B',
            grade: 12,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Thầy Đặng Quốc Bảo',
            lphtUserId: lpht12a2?.id ?? null,
            studentCount: 43,
            status: 'active',
          },
          {
            className: '11/2A',
            grade: 11,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Cô Nguyễn Lan Anh',
            lphtUserId: null,
            studentCount: 45,
            status: 'active',
          },
          {
            className: '11/2B',
            grade: 11,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Thầy Võ Thành Long',
            lphtUserId: null,
            studentCount: 42,
            status: 'active',
          },
          {
            className: '10/2A',
            grade: 10,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Cô Trần Ngọc Mai',
            lphtUserId: null,
            studentCount: 46,
            status: 'active',
          },
          {
            className: '10/2B',
            grade: 10,
            schoolYear: '2025-2026',
            homeroomTeacher: 'Thầy Bùi Hữu Phước',
            lphtUserId: null,
            studentCount: 44,
            status: 'active',
          },
        ])
        .returning();

      const c12a1 = createdClasses.find((c) => c.className === '12/2A');
      const c12a2 = createdClasses.find((c) => c.className === '12/2B');
      if (lpht12a1 && c12a1) {
        await db.update(users).set({ classId: c12a1.id }).where(eq(users.id, lpht12a1.id));
      }
      if (lpht12a2 && c12a2) {
        await db.update(users).set({ classId: c12a2.id }).where(eq(users.id, lpht12a2.id));
      }
    }

    // 5. Ensure subjects exist
    const subjectCount = await db.select({ value: count() }).from(subjects);
    let createdSubjects: Array<typeof subjects.$inferSelect> = [];
    if ((subjectCount[0]?.value ?? 0) === 0) {
      createdSubjects = await db
        .insert(subjects)
        .values([
          { subjectCode: 'TOAN', subjectName: 'Toán học', status: 'active' },
          { subjectCode: 'VAN', subjectName: 'Ngữ văn', status: 'active' },
          { subjectCode: 'ANH', subjectName: 'Tiếng Anh', status: 'active' },
          { subjectCode: 'LY', subjectName: 'Vật lí', status: 'active' },
          { subjectCode: 'HOA', subjectName: 'Hóa học', status: 'active' },
          { subjectCode: 'SINH', subjectName: 'Sinh học', status: 'active' },
          { subjectCode: 'SU', subjectName: 'Lịch sử', status: 'active' },
          { subjectCode: 'DIA', subjectName: 'Địa lí', status: 'active' },
          { subjectCode: 'GDCD', subjectName: 'GDCD', status: 'active' },
          { subjectCode: 'TIN', subjectName: 'Tin học', status: 'active' },
        ])
        .returning();
    }

    // 6. Seed realistic demo lesson_records (marked isDemo: true) so initial analytics work immediately
    const recordCount = await db.select({ value: count() }).from(lessonRecords);
    if (
      (recordCount[0]?.value ?? 0) === 0 &&
      createdClasses.length > 0 &&
      createdSubjects.length > 0
    ) {
      const sampleWeeks = [9, 10, 11, 12];
      const baseProfiles: Record<
        string,
        Array<{ study: number; disc: number; hyg: number; att: number; note: string }>
      > = {
        '12/2A': [
          { study: 3, disc: 3, hyg: 2, att: 2, note: 'Tiết học sôi nổi, chuẩn bị bài đầy đủ' },
          { study: 2.8, disc: 3, hyg: 2, att: 2, note: 'Học sinh tích cực phát biểu' },
          { study: 3, disc: 2.8, hyg: 2, att: 2, note: 'Tốt toàn diện' },
          { study: 2.9, disc: 3, hyg: 2, att: 2, note: 'Hoàn thành tốt bài tập trên lớp' },
        ],
        '12/2B': [
          { study: 2.6, disc: 2.5, hyg: 2, att: 2, note: 'Cần giữ trật tự cuối tiết' },
          { study: 2.5, disc: 2.4, hyg: 1.8, att: 2, note: 'Một vài em nói chuyện riêng' },
          { study: 2.2, disc: 2.0, hyg: 1.8, att: 1.8, note: 'Điểm học tập giảm, nhắc nhở làm bài tập' },
          { study: 2.0, disc: 1.9, hyg: 1.5, att: 1.6, note: 'Chưa chuẩn bị bài cũ, mất tập trung' },
        ],
        '11/2A': [
          { study: 2.8, disc: 2.9, hyg: 2, att: 2, note: 'Lớp nghiêm túc, vệ sinh sạch' },
          { study: 2.7, disc: 2.8, hyg: 2, att: 2, note: 'Thực hành tốt' },
          { study: 2.9, disc: 2.9, hyg: 2, att: 2, note: 'Tiết dạy đạt hiệu quả cao' },
          { study: 3, disc: 2.8, hyg: 2, att: 2, note: 'Chủ động thảo luận nhóm' },
        ],
        '11/2B': [
          { study: 2.2, disc: 2.0, hyg: 1.5, att: 1.5, note: 'Vệ sinh bảng chưa sạch' },
          { study: 1.5, disc: 1.4, hyg: 1.0, att: 1.0, note: 'Nhiều học sinh thiếu sách giáo khoa, ồn ào' },
          { study: 2.4, disc: 2.2, hyg: 1.8, att: 1.8, note: 'Có tiến bộ hơn tuần trước' },
          { study: 1.4, disc: 1.2, hyg: 1.2, att: 1.0, note: 'Vi phạm nội quy giờ học, cần GVCN nhắc nhở' },
        ],
        '10/2A': [
          { study: 2.7, disc: 2.8, hyg: 2, att: 2, note: 'Nề nếp ổn định' },
          { study: 2.6, disc: 2.7, hyg: 2, att: 2, note: 'Tiết học đạt yêu cầu' },
          { study: 2.8, disc: 2.8, hyg: 1.9, att: 2, note: 'Tích cực xây dựng bài' },
          { study: 2.8, disc: 2.9, hyg: 2, att: 2, note: 'Lớp giữ kỉ luật tốt' },
        ],
        '10/2B': [
          { study: 2.4, disc: 2.3, hyg: 1.8, att: 1.8, note: 'Một em đi học muộn' },
          { study: 2.5, disc: 2.4, hyg: 1.8, att: 1.9, note: 'Hoạt động nhóm khá tốt' },
          { study: 2.3, disc: 2.2, hyg: 1.7, att: 1.8, note: 'Cần cải thiện tốc độ ghi chép' },
          { study: 2.1, disc: 2.0, hyg: 1.6, att: 1.7, note: 'Vắng 2 học sinh chưa rõ lí do' },
        ],
      };

      const rowsToInsert: Array<typeof lessonRecords.$inferInsert> = [];
      for (const w of sampleWeeks) {
        const wIdx = w - 9;
        for (let cIdx = 0; cIdx < createdClasses.length; cIdx++) {
          const cls = createdClasses[cIdx];
          const prof = baseProfiles[cls.className]?.[wIdx] || {
            study: 2.5,
            disc: 2.5,
            hygiene: 1.8,
            hyg: 1.8,
            att: 1.8,
            note: 'Bình thường',
          };
          for (let lessonIdx = 0; lessonIdx < 4; lessonIdx++) {
            const subj = createdSubjects[(cIdx * 2 + lessonIdx + w) % createdSubjects.length];
            const dateObj = new Date('2025-11-03');
            dateObj.setDate(dateObj.getDate() + wIdx * 7 + lessonIdx);
            const dateStr = dateObj.toISOString().slice(0, 10);

            const jitter = lessonIdx === 3 && cls.className === '11/2B' ? -0.4 : lessonIdx === 0 ? 0.1 : 0;
            const studyScore = Math.max(0, Math.min(3, Math.round((prof.study + jitter) * 10) / 10));
            const disciplineScore = Math.max(0, Math.min(3, Math.round((prof.disc + jitter) * 10) / 10));
            const hygieneScore = Math.max(0, Math.min(2, prof.hyg));
            const attendanceScore = Math.max(0, Math.min(2, prof.att));
            const totalScore = calculateTotalScore(
              studyScore,
              disciplineScore,
              hygieneScore,
              attendanceScore
            );
            const classification = classifyScore(totalScore);

            rowsToInsert.push({
              schoolYear: '2025-2026',
              schoolName: 'Trường THPT Nguyễn Du',
              semester: getSemesterForWeek(w),
              weekNumber: w,
              classId: cls.id,
              date: dateStr,
              period: lessonIdx + 1,
              subjectId: subj.id,
              studyScore,
              disciplineScore,
              hygieneScore,
              attendanceScore,
              totalScore,
              classification,
              note: prof.note,
              isDemo: true,
              createdBy: insertedUsers[0].id,
            });
          }
        }
      }

      if (rowsToInsert.length > 0) {
        await db.insert(lessonRecords).values(rowsToInsert).onConflictDoNothing();
      }

      // Seed one public summary report
      await db.insert(reports).values({
        title: 'Báo cáo tổng hợp thi đua Tuần 12 - Khối THPT',
        scopeType: 'week',
        scopeValue: 'Tuần 12',
        schoolYear: '2025-2026',
        content: `1. Tình hình chung\nTrong Tuần 12 năm học 2025-2026, nề nếp dạy và học tại các khối lớp cơ bản ổn định.\n\n2. Các lớp nổi bật\nLớp 12/2A và 11/2A duy trì phong độ cao với tỷ lệ tiết Tốt vượt trội.\n\n3. Các lớp cần lưu ý\nLớp 12/2B có dấu hiệu giảm điểm Học tập và Kỉ luật liên tiếp; lớp 11/2B phát sinh tiết Chưa đạt cần GVCN phối hợp nhắc nhở.`,
        isPublic: true,
        isAiGenerated: false,
        createdBy: insertedUsers[0].id,
      });
    }
  }
}
