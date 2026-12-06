import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { and, count, desc, eq, or } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  classes,
  lessonRecords,
  reports,
  schoolSettings,
  schoolYears,
  subjects,
  users,
  weeks,
} from './src/db/schema.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  calculateTotalScore,
  classifyScore,
  computeSubjectAnalysis,
  DEFAULT_RANKING_RULES,
  DEFAULT_SCORING_RULES,
  validateComponentScores,
} from './src/lib/scoring.ts';
import { generate39Weeks, getSemesterForWeek } from './src/lib/weeks.ts';
import {
  attachUser,
  clearSessionCookie,
  hashPassword,
  requireAuth,
  requireRole,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthRequest,
} from './src/server/auth.ts';
import { buildDashboardSummary, buildGroundedAiContext, fetchFilteredData } from './src/server/analytics.ts';
import { AiUnavailableError, generateGroundedText } from './src/server/gemini.ts';
import { ensureDatabaseInitialized } from './src/server/seed.ts';
import type { RankingCriteriaRule, ScoringConfig, UserRole } from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '5mb' }));

// CSRF protection for cookie-authenticated mutations: require X-Requested-With or Authorization Bearer
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'SmartClassbookAI';
    const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
    if (!hasCustomHeader && !hasBearer) {
      return res.status(403).json({ error: 'Yêu cầu thiếu tiêu đề xác thực hợp lệ.' });
    }
  }
  next();
});

// Lazy DB initialization on first API request
app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureDatabaseInitialized();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    res.status(503).json({
      error: 'Không thể kết nối hoặc khởi tạo cơ sở dữ liệu. Vui lòng thử lại sau.',
    });
  }
});

app.use('/api', attachUser);

async function writeAuditLog(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string
) {
  try {
    await db.insert(auditLogs).values({
      userId: req.dbUser?.id ?? null,
      userName: req.dbUser?.fullName ?? 'Hệ thống',
      userRole: req.dbUser?.role ?? 'SYSTEM',
      action,
      entityType,
      entityId: String(entityId),
      details,
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

// =======================
// AUTH ROUTES
// =======================
app.get('/api/auth/me', async (req: AuthRequest, res: Response) => {
  if (!req.dbUser) {
    return res.json({ user: null });
  }
  let className: string | null = null;
  if (req.dbUser.classId) {
    const cls = await db
      .select()
      .from(classes)
      .where(eq(classes.id, req.dbUser.classId))
      .limit(1);
    className = cls[0]?.className ?? null;
  }
  return res.json({ user: { ...req.dbUser, className } });
});

app.post('/api/auth/stop-impersonate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const imp = req.dbUser?.impersonatedBy;
    if (!imp) {
      return res.status(400).json({ error: 'Phiên hiện tại không ở chế độ truy cập tài khoản khác.' });
    }
    const adminRows = await db
      .select()
      .from(users)
      .where(eq(users.id, imp.id))
      .limit(1);
    const adminUser = adminRows[0];
    if (!adminUser || adminUser.role !== 'ADMIN' || adminUser.status !== 'active') {
      return res.status(403).json({ error: 'Không thể khôi phục tài khoản Quản trị viên.' });
    }

    const token = signSessionToken(adminUser.id, adminUser.uid);
    setSessionCookie(res, token);

    await writeAuditLog(
      req,
      'IMPERSONATE_STOP',
      'user',
      adminUser.id,
      `Quay lại tài khoản ADMIN ${adminUser.fullName}`
    );

    return res.json({
      token,
      user: {
        id: adminUser.id,
        uid: adminUser.uid,
        username: adminUser.username,
        fullName: adminUser.fullName,
        email: adminUser.email,
        phone: adminUser.phone,
        role: adminUser.role,
        classId: adminUser.classId,
        className: null,
        status: adminUser.status,
        mustChangePassword: adminUser.mustChangePassword,
        impersonatedBy: null,
      },
    });
  } catch (err) {
    console.error('Stop impersonate error:', err);
    return res.status(500).json({ error: 'Không thể quay lại tài khoản Admin.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const identifier = String(req.body?.identifier ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (!identifier || !password) {
      return res.status(400).json({
        error: 'Vui lòng nhập tên đăng nhập/email/SĐT và mật khẩu.',
      });
    }

    const found = await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.username, identifier),
          eq(users.email, identifier),
          eq(users.phone, identifier)
        )
      )
      .limit(1);

    const user = found[0];
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({
        error: 'Thông tin đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        error: 'Tài khoản này đã bị khóa. Vui lòng liên hệ Quản trị viên.',
      });
    }

    const token = signSessionToken(user.id, user.uid);
    setSessionCookie(res, token);

    let className: string | null = null;
    if (user.classId) {
      const cls = await db.select().from(classes).where(eq(classes.id, user.classId)).limit(1);
      className = cls[0]?.className ?? null;
    }

    return res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        classId: user.classId,
        className,
        status: user.status,
        mustChangePassword: user.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Đăng nhập thất bại. Vui lòng thử lại.' });
  }
});

app.post('/api/auth/google', async (req: Request, res: Response) => {
  try {
    const idToken = String(req.body?.idToken ?? '').trim();
    if (!idToken) {
      return res.status(400).json({ error: 'Thiếu mã xác thực Google.' });
    }
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email || '';
    if (!email) {
      return res.status(400).json({ error: 'Tài khoản Google không có địa chỉ email.' });
    }

    const found = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, decoded.uid), eq(users.email, email)))
      .limit(1);

    const user = found[0];
    if (!user) {
      return res.status(403).json({
        error:
          'Email Google này chưa được Quản trị viên cấp tài khoản trong hệ thống. Vui lòng liên hệ ADMIN hoặc đăng nhập bằng tài khoản được cấp.',
      });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa.' });
    }

    const token = signSessionToken(user.id, user.uid);
    setSessionCookie(res, token);

    let className: string | null = null;
    if (user.classId) {
      const cls = await db.select().from(classes).where(eq(classes.id, user.classId)).limit(1);
      className = cls[0]?.className ?? null;
    }

    return res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        classId: user.classId,
        className,
        status: user.status,
        mustChangePassword: user.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Google login error:', err);
    return res.status(401).json({ error: 'Xác thực Google thất bại.' });
  }
});

app.post('/api/auth/logout', (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ success: true });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin mật khẩu.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Mật khẩu mới và xác nhận mật khẩu không khớp.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    }

    const userRow = await db
      .select()
      .from(users)
      .where(eq(users.id, req.dbUser!.id))
      .limit(1);

    if (!userRow[0] || !verifyPassword(currentPassword, userRow[0].passwordHash)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id));

    await writeAuditLog(req, 'CHANGE_PASSWORD', 'user', req.dbUser!.id, 'Người dùng đổi mật khẩu');
    return res.json({ success: true, message: 'Đổi mật khẩu thành công.' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Không thể đổi mật khẩu.' });
  }
});

// =======================
// PUBLIC READ ROUTES (Guest Read-Only + Authenticated)
// =======================
app.get('/api/meta', async (_req: Request, res: Response) => {
  try {
    const [settingsRows, yearsRows] = await Promise.all([
      db.select().from(schoolSettings).limit(1),
      db.select().from(schoolYears).orderBy(desc(schoolYears.name)),
    ]);
    const settings = settingsRows[0];
    const defaultYear =
      yearsRows.find((y) => y.name === settings?.currentSchoolYear) || yearsRows[0];
    const weekRows = defaultYear
      ? await db
          .select()
          .from(weeks)
          .where(eq(weeks.schoolYearId, defaultYear.id))
          .orderBy(weeks.weekNumber)
      : [];

    res.json({
      settings,
      schoolYears: yearsRows,
      weeks: weekRows,
    });
  } catch (err) {
    console.error('Meta fetch error:', err);
    res.status(500).json({ error: 'Không thể tải cấu hình hệ thống.' });
  }
});

app.get('/api/dashboard', async (req: Request, res: Response) => {
  try {
    const filter = {
      schoolYear: req.query.schoolYear ? String(req.query.schoolYear) : undefined,
      semester: req.query.semester ? Number(req.query.semester) : undefined,
      grade: req.query.grade ? Number(req.query.grade) : undefined,
      weekNumber: req.query.weekNumber ? Number(req.query.weekNumber) : undefined,
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      classId: req.query.classId ? Number(req.query.classId) : undefined,
    };
    const summary = await buildDashboardSummary(filter);
    res.json(summary);
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Không thể tổng hợp dữ liệu bảng điều khiển.' });
  }
});

app.get('/api/subject-analysis', async (req: Request, res: Response) => {
  try {
    const filter = {
      schoolYear: req.query.schoolYear ? String(req.query.schoolYear) : undefined,
      semester: req.query.semester ? Number(req.query.semester) : undefined,
      grade: req.query.grade ? Number(req.query.grade) : undefined,
      weekNumber: req.query.weekNumber ? Number(req.query.weekNumber) : undefined,
      classId: req.query.classId ? Number(req.query.classId) : undefined,
    };
    const data = await fetchFilteredData(filter);
    const analysis = computeSubjectAnalysis(data.records, data.subjects);
    res.json({ subjects: analysis, records: data.records });
  } catch (err) {
    console.error('Subject analysis error:', err);
    res.status(500).json({ error: 'Không thể phân tích dữ liệu môn học.' });
  }
});

app.get('/api/classes', async (req: Request, res: Response) => {
  try {
    const schoolYear = req.query.schoolYear ? String(req.query.schoolYear) : undefined;
    const rows = schoolYear
      ? await db.select().from(classes).where(eq(classes.schoolYear, schoolYear)).orderBy(classes.className)
      : await db.select().from(classes).orderBy(classes.className);

    // Join LPHT full name safely (no email/phone/passwordHash leaked!)
    const allUsers = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.role, 'LPHT'));
    const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));

    const result = rows.map((c) => ({
      id: c.id,
      className: c.className,
      grade: c.grade,
      schoolYear: c.schoolYear,
      homeroomTeacher: c.homeroomTeacher,
      lphtUserId: c.lphtUserId,
      lphtName: c.lphtUserId ? userMap.get(c.lphtUserId) ?? null : null,
      studentCount: c.studentCount,
      status: c.status,
    }));

    res.json({ classes: result });
  } catch (err) {
    console.error('Get classes error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách lớp.' });
  }
});

app.get('/api/subjects', async (_req: Request, res: Response) => {
  try {
    const rows = await db.select().from(subjects).orderBy(subjects.subjectName);
    res.json({ subjects: rows });
  } catch (err) {
    console.error('Get subjects error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách môn học.' });
  }
});

app.get('/api/lesson-records', async (req: Request, res: Response) => {
  try {
    const filter = {
      schoolYear: req.query.schoolYear ? String(req.query.schoolYear) : undefined,
      semester: req.query.semester ? Number(req.query.semester) : undefined,
      grade: req.query.grade ? Number(req.query.grade) : undefined,
      weekNumber: req.query.weekNumber ? Number(req.query.weekNumber) : undefined,
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      classId: req.query.classId ? Number(req.query.classId) : undefined,
    };
    const data = await fetchFilteredData(filter);
    res.json({ records: data.records });
  } catch (err) {
    console.error('Get lesson records error:', err);
    res.status(500).json({ error: 'Không thể tải dữ liệu Sổ đầu bài.' });
  }
});

app.get('/api/reports', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(reports).orderBy(desc(reports.createdAt));
    const visible = req.dbUser ? rows : rows.filter((r) => r.isPublic);
    res.json({
      reports: visible.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Get reports error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách báo cáo.' });
  }
});

// =======================
// LESSON RECORDS MUTATIONS (ADMIN + CAN_BO_DOAN + LPHT own class only!)
// =======================
app.post('/api/lesson-records', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const settingsRows = await db.select().from(schoolSettings).limit(1);
    const settings = settingsRows[0];
    const rules: ScoringConfig = settings?.scoringRules || DEFAULT_SCORING_RULES;

    const requestedClassId = Number(req.body?.classId);
    let effectiveClassId = requestedClassId;

    // CRITICAL LPHT ENFORCEMENT: Verify assigned class directly from PostgreSQL
    if (user.role === 'LPHT') {
      const freshUser = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
      const assignedClassId = freshUser[0]?.classId;
      if (!assignedClassId) {
        return res.status(403).json({
          error: 'Tài khoản Lớp phó học tập chưa được phân công lớp phụ trách.',
        });
      }
      if (requestedClassId && requestedClassId !== assignedClassId) {
        return res.status(403).json({
          error: 'Bạn chỉ có quyền cập nhật Sổ đầu bài của lớp được phân công.',
        });
      }
      effectiveClassId = assignedClassId;
    }

    if (!effectiveClassId || Number.isNaN(effectiveClassId)) {
      return res.status(400).json({ error: 'Vui lòng chọn lớp học.' });
    }

    const weekNumber = Number(req.body?.weekNumber);
    const period = Number(req.body?.period);
    const subjectId = Number(req.body?.subjectId);
    const date = String(req.body?.date ?? '').trim();
    const schoolYear = String(req.body?.schoolYear ?? settings?.currentSchoolYear ?? '2025-2026');
    const schoolName = String(req.body?.schoolName ?? settings?.schoolName ?? 'Trường THPT Nguyễn Du');
    const note = String(req.body?.note ?? '').trim();

    const studyScore = Number(req.body?.studyScore);
    const disciplineScore = Number(req.body?.disciplineScore);
    const hygieneScore = Number(req.body?.hygieneScore);
    const attendanceScore = Number(req.body?.attendanceScore);

    if (!date) return res.status(400).json({ error: 'Vui lòng chọn ngày học.' });
    if (!weekNumber || weekNumber < 1 || weekNumber > 39) {
      return res.status(400).json({ error: 'Tuần học phải nằm trong khoảng 1–39.' });
    }
    if (!period || period < 1 || period > 10) {
      return res.status(400).json({ error: 'Tiết học phải nằm trong khoảng 1–10.' });
    }
    if (!subjectId) return res.status(400).json({ error: 'Vui lòng chọn môn học.' });

    const scoreErr = validateComponentScores(
      studyScore,
      disciplineScore,
      hygieneScore,
      attendanceScore,
      rules
    );
    if (scoreErr) {
      return res.status(400).json({ error: scoreErr });
    }

    const semester = req.body?.semester ? Number(req.body.semester) : getSemesterForWeek(weekNumber);
    const totalScore = calculateTotalScore(
      studyScore,
      disciplineScore,
      hygieneScore,
      attendanceScore
    );
    const classification = classifyScore(totalScore, rules);

    // Check duplicate key: classId + date + period + subjectId
    const existing = await db
      .select()
      .from(lessonRecords)
      .where(
        and(
          eq(lessonRecords.classId, effectiveClassId),
          eq(lessonRecords.date, date),
          eq(lessonRecords.period, period),
          eq(lessonRecords.subjectId, subjectId)
        )
      )
      .limit(1);

    if (existing[0]) {
      return res.status(409).json({
        error: 'Đã tồn tại tiết Sổ đầu bài trùng Lớp + Ngày + Tiết + Môn học.',
        duplicateId: existing[0].id,
      });
    }

    const inserted = await db
      .insert(lessonRecords)
      .values({
        schoolYear,
        schoolName,
        semester,
        weekNumber,
        classId: effectiveClassId,
        date,
        period,
        subjectId,
        studyScore,
        disciplineScore,
        hygieneScore,
        attendanceScore,
        totalScore,
        classification,
        note,
        isDemo: false,
        createdBy: user.id,
      })
      .returning();

    await writeAuditLog(
      req,
      'CREATE',
      'lesson_record',
      inserted[0].id,
      `Thêm tiết ${period} ngày ${date} (Lớp ID ${effectiveClassId}, Tổng ${totalScore})`
    );

    return res.status(201).json({ record: inserted[0] });
  } catch (err) {
    console.error('Create lesson record error:', err);
    return res.status(500).json({ error: 'Không thể lưu bản ghi Sổ đầu bài.' });
  }
});

app.put('/api/lesson-records/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID bản ghi không hợp lệ.' });

    const existingRows = await db
      .select()
      .from(lessonRecords)
      .where(eq(lessonRecords.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy bản ghi.' });

    const user = req.dbUser!;
    if (user.role === 'LPHT') {
      const freshUser = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
      const assignedClassId = freshUser[0]?.classId;
      if (!assignedClassId || existing.classId !== assignedClassId) {
        return res.status(403).json({
          error: 'Bạn chỉ có quyền cập nhật Sổ đầu bài của lớp được phân công.',
        });
      }
      if (req.body?.classId && Number(req.body.classId) !== assignedClassId) {
        return res.status(403).json({
          error: 'Bạn không thể chuyển bản ghi sang lớp khác.',
        });
      }
    }

    const settingsRows = await db.select().from(schoolSettings).limit(1);
    const rules: ScoringConfig = settingsRows[0]?.scoringRules || DEFAULT_SCORING_RULES;

    const classId = user.role === 'LPHT' ? existing.classId : Number(req.body?.classId ?? existing.classId);
    const weekNumber = Number(req.body?.weekNumber ?? existing.weekNumber);
    const semester = Number(req.body?.semester ?? getSemesterForWeek(weekNumber));
    const date = String(req.body?.date ?? existing.date).trim();
    const period = Number(req.body?.period ?? existing.period);
    const subjectId = Number(req.body?.subjectId ?? existing.subjectId);
    const studyScore = Number(req.body?.studyScore ?? existing.studyScore);
    const disciplineScore = Number(req.body?.disciplineScore ?? existing.disciplineScore);
    const hygieneScore = Number(req.body?.hygieneScore ?? existing.hygieneScore);
    const attendanceScore = Number(req.body?.attendanceScore ?? existing.attendanceScore);
    const note = req.body?.note !== undefined ? String(req.body.note).trim() : existing.note;

    const scoreErr = validateComponentScores(
      studyScore,
      disciplineScore,
      hygieneScore,
      attendanceScore,
      rules
    );
    if (scoreErr) return res.status(400).json({ error: scoreErr });

    const totalScore = calculateTotalScore(
      studyScore,
      disciplineScore,
      hygieneScore,
      attendanceScore
    );
    const classification = classifyScore(totalScore, rules);

    const updated = await db
      .update(lessonRecords)
      .set({
        classId,
        weekNumber,
        semester,
        date,
        period,
        subjectId,
        studyScore,
        disciplineScore,
        hygieneScore,
        attendanceScore,
        totalScore,
        classification,
        note,
        updatedAt: new Date(),
      })
      .where(eq(lessonRecords.id, id))
      .returning();

    await writeAuditLog(req, 'UPDATE', 'lesson_record', id, `Cập nhật bản ghi Sổ đầu bài #${id}`);
    return res.json({ record: updated[0] });
  } catch (err) {
    console.error('Update lesson record error:', err);
    return res.status(500).json({ error: 'Không thể cập nhật bản ghi.' });
  }
});

app.delete('/api/lesson-records/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID không hợp lệ.' });

    const existingRows = await db
      .select()
      .from(lessonRecords)
      .where(eq(lessonRecords.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy bản ghi.' });

    const user = req.dbUser!;
    if (user.role === 'LPHT') {
      const freshUser = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
      const assignedClassId = freshUser[0]?.classId;
      if (!assignedClassId || existing.classId !== assignedClassId) {
        return res.status(403).json({
          error: 'Bạn chỉ có quyền xóa Sổ đầu bài của lớp được phân công.',
        });
      }
    }

    await db.delete(lessonRecords).where(eq(lessonRecords.id, id));
    await writeAuditLog(req, 'DELETE', 'lesson_record', id, `Xóa bản ghi Sổ đầu bài #${id}`);
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete lesson record error:', err);
    return res.status(500).json({ error: 'Không thể xóa bản ghi.' });
  }
});

// Excel Import check & commit (ADMIN & CAN_BO_DOAN only)
app.post(
  '/api/lesson-records/import/check',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        return res.status(400).json({ error: 'Tệp Excel không có dữ liệu.' });
      }

      const settingsRows = await db.select().from(schoolSettings).limit(1);
      const rules: ScoringConfig = settingsRows[0]?.scoringRules || DEFAULT_SCORING_RULES;

      const allClasses = await db.select().from(classes);
      const allSubjects = await db.select().from(subjects);
      const existingRecords = await db.select().from(lessonRecords);

      const classByName = new Map(
        allClasses.map((c) => [`${c.className.toLowerCase()}::${c.schoolYear}`, c])
      );
      const classByNameOnly = new Map(allClasses.map((c) => [c.className.toLowerCase(), c]));
      const subjectByKey = new Map<string, typeof subjects.$inferSelect>();
      for (const s of allSubjects) {
        subjectByKey.set(s.subjectName.toLowerCase(), s);
        subjectByKey.set(s.subjectCode.toLowerCase(), s);
      }

      const existingKeyMap = new Map(
        existingRecords.map((r) => [
          `${r.classId}::${r.date}::${r.period}::${r.subjectId}`,
          r,
        ])
      );

      const errors: string[] = [];
      const validRows: Array<Record<string, unknown>> = [];
      const duplicates: Array<Record<string, unknown>> = [];
      const seenInFile = new Set<string>();

      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i];
        const line = Number(raw.rowIndex ?? i + 2);
        const schoolYear = String(raw.schoolYear ?? '').trim();
        const schoolName = String(raw.schoolName ?? settingsRows[0]?.schoolName ?? '').trim();
        const semester = Number(raw.semester);
        const weekNumber = Number(raw.weekNumber);
        const className = String(raw.className ?? '').trim();
        const date = String(raw.date ?? '').trim();
        const period = Number(raw.period);
        const subjectText = String(raw.subjectName ?? '').trim();
        const studyScore = Number(raw.studyScore);
        const disciplineScore = Number(raw.disciplineScore);
        const hygieneScore = Number(raw.hygieneScore);
        const attendanceScore = Number(raw.attendanceScore);
        const note = String(raw.note ?? '').trim();

        if (!schoolYear) {
          errors.push(`Dòng ${line}: Chưa có thông tin Năm học.`);
          continue;
        }
        if (!semester || (semester !== 1 && semester !== 2)) {
          errors.push(`Dòng ${line}: Học kỳ phải là 1 hoặc 2.`);
          continue;
        }
        if (!weekNumber || weekNumber < 1 || weekNumber > 39) {
          errors.push(`Dòng ${line}: Tuần phải nằm trong khoảng 1–39.`);
          continue;
        }
        if (!className) {
          errors.push(`Dòng ${line}: Chưa có thông tin lớp.`);
          continue;
        }
        const cls =
          classByName.get(`${className.toLowerCase()}::${schoolYear}`) ||
          classByNameOnly.get(className.toLowerCase());
        if (!cls) {
          errors.push(`Dòng ${line}: Lớp "${className}" chưa được khai báo trong hệ thống.`);
          continue;
        }
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          errors.push(`Dòng ${line}: Ngày "${date}" không hợp lệ (cần định dạng YYYY-MM-DD).`);
          continue;
        }
        if (!period || period < 1 || period > 10) {
          errors.push(`Dòng ${line}: Tiết học phải nằm trong khoảng 1–10.`);
          continue;
        }
        if (!subjectText) {
          errors.push(`Dòng ${line}: Chưa có thông tin Môn học.`);
          continue;
        }
        const subj = subjectByKey.get(subjectText.toLowerCase());
        if (!subj) {
          errors.push(`Dòng ${line}: Môn học "${subjectText}" chưa có trong danh mục môn học.`);
          continue;
        }

        const scoreErr = validateComponentScores(
          studyScore,
          disciplineScore,
          hygieneScore,
          attendanceScore,
          rules
        );
        if (scoreErr) {
          errors.push(`Dòng ${line}: ${scoreErr}`);
          continue;
        }

        const totalScore = calculateTotalScore(
          studyScore,
          disciplineScore,
          hygieneScore,
          attendanceScore
        );
        const classification = classifyScore(totalScore, rules);

        const dedupKey = `${cls.id}::${date}::${period}::${subj.id}`;
        if (seenInFile.has(dedupKey)) {
          errors.push(
            `Dòng ${line}: Trùng dữ liệu ngay trong file Excel (${cls.className}, ${date}, Tiết ${period}, ${subj.subjectName}).`
          );
          continue;
        }
        seenInFile.add(dedupKey);

        const prepared = {
          rowIndex: line,
          schoolYear,
          schoolName: schoolName || settingsRows[0]?.schoolName || 'Trường THPT',
          semester,
          weekNumber,
          classId: cls.id,
          className: cls.className,
          date,
          period,
          subjectId: subj.id,
          subjectName: subj.subjectName,
          studyScore,
          disciplineScore,
          hygieneScore,
          attendanceScore,
          totalScore,
          classification,
          note,
        };

        const existing = existingKeyMap.get(dedupKey);
        if (existing) {
          duplicates.push({
            ...prepared,
            duplicateRecordId: existing.id,
            existingSummary: {
              totalScore: existing.totalScore,
              classification: existing.classification,
              note: existing.note,
            },
          });
        } else {
          validRows.push(prepared);
        }
      }

      return res.json({
        errors,
        validRows,
        duplicates,
      });
    } catch (err) {
      console.error('Excel check error:', err);
      return res.status(500).json({ error: 'Không thể kiểm tra dữ liệu Excel.' });
    }
  }
);

app.post(
  '/api/lesson-records/import/commit',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const insertRows = Array.isArray(req.body?.insertRows) ? req.body.insertRows : [];
      const updateRows = Array.isArray(req.body?.updateRows) ? req.body.updateRows : [];

      const settingsRows = await db.select().from(schoolSettings).limit(1);
      const rules: ScoringConfig = settingsRows[0]?.scoringRules || DEFAULT_SCORING_RULES;

      let insertedCount = 0;
      let updatedCount = 0;

      for (const item of insertRows) {
        const studyScore = Number(item.studyScore);
        const disciplineScore = Number(item.disciplineScore);
        const hygieneScore = Number(item.hygieneScore);
        const attendanceScore = Number(item.attendanceScore);
        if (
          validateComponentScores(studyScore, disciplineScore, hygieneScore, attendanceScore, rules)
        ) {
          continue;
        }
        const totalScore = calculateTotalScore(
          studyScore,
          disciplineScore,
          hygieneScore,
          attendanceScore
        );
        const classification = classifyScore(totalScore, rules);

        await db
          .insert(lessonRecords)
          .values({
            schoolYear: String(item.schoolYear),
            schoolName: String(item.schoolName),
            semester: Number(item.semester),
            weekNumber: Number(item.weekNumber),
            classId: Number(item.classId),
            date: String(item.date),
            period: Number(item.period),
            subjectId: Number(item.subjectId),
            studyScore,
            disciplineScore,
            hygieneScore,
            attendanceScore,
            totalScore,
            classification,
            note: String(item.note ?? ''),
            isDemo: false,
            createdBy: req.dbUser!.id,
          })
          .onConflictDoNothing();
        insertedCount++;
      }

      for (const item of updateRows) {
        const dupId = Number(item.duplicateRecordId);
        if (!dupId) continue;
        const studyScore = Number(item.studyScore);
        const disciplineScore = Number(item.disciplineScore);
        const hygieneScore = Number(item.hygieneScore);
        const attendanceScore = Number(item.attendanceScore);
        if (
          validateComponentScores(studyScore, disciplineScore, hygieneScore, attendanceScore, rules)
        ) {
          continue;
        }
        const totalScore = calculateTotalScore(
          studyScore,
          disciplineScore,
          hygieneScore,
          attendanceScore
        );
        const classification = classifyScore(totalScore, rules);

        await db
          .update(lessonRecords)
          .set({
            schoolYear: String(item.schoolYear),
            schoolName: String(item.schoolName),
            semester: Number(item.semester),
            weekNumber: Number(item.weekNumber),
            studyScore,
            disciplineScore,
            hygieneScore,
            attendanceScore,
            totalScore,
            classification,
            note: String(item.note ?? ''),
            updatedAt: new Date(),
          })
          .where(eq(lessonRecords.id, dupId));
        updatedCount++;
      }

      await writeAuditLog(
        req,
        'IMPORT_EXCEL',
        'lesson_record',
        'batch',
        `Import Excel: thêm mới ${insertedCount} tiết, cập nhật ${updatedCount} tiết`
      );

      return res.json({ insertedCount, updatedCount });
    } catch (err) {
      console.error('Import commit error:', err);
      return res.status(500).json({ error: 'Không thể lưu dữ liệu import Excel.' });
    }
  }
);

// =======================
// CLASSES MANAGEMENT (ADMIN & CAN_BO_DOAN)
// =======================
app.post(
  '/api/classes',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const className = String(req.body?.className ?? '').trim();
      const grade = Number(req.body?.grade);
      const schoolYear = String(req.body?.schoolYear ?? '2025-2026').trim();
      const homeroomTeacher = String(req.body?.homeroomTeacher ?? '').trim();
      const lphtUserId = req.body?.lphtUserId ? Number(req.body.lphtUserId) : null;
      const studentCount = Number(req.body?.studentCount ?? 40);
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      if (!className || ![10, 11, 12].includes(grade) || !homeroomTeacher) {
        return res.status(400).json({
          error: 'Vui lòng nhập đầy đủ Tên lớp, Khối (10/11/12) và Giáo viên chủ nhiệm.',
        });
      }

      const inserted = await db
        .insert(classes)
        .values({
          className,
          grade,
          schoolYear,
          homeroomTeacher,
          lphtUserId,
          studentCount,
          status,
        })
        .returning();

      if (lphtUserId && inserted[0]) {
        await db.update(users).set({ classId: inserted[0].id }).where(eq(users.id, lphtUserId));
      }

      await writeAuditLog(req, 'CREATE', 'class', inserted[0].id, `Tạo lớp ${className}`);
      return res.status(201).json({ schoolClass: inserted[0] });
    } catch (err) {
      console.error('Create class error:', err);
      return res.status(500).json({ error: 'Không thể tạo lớp (có thể tên lớp đã tồn tại).' });
    }
  }
);

app.put(
  '/api/classes/:id',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!id) return res.status(400).json({ error: 'ID lớp không hợp lệ.' });

      const existingRows = await db.select().from(classes).where(eq(classes.id, id)).limit(1);
      if (!existingRows[0]) return res.status(404).json({ error: 'Không tìm thấy lớp.' });

      const className = String(req.body?.className ?? existingRows[0].className).trim();
      const grade = Number(req.body?.grade ?? existingRows[0].grade);
      const homeroomTeacher = String(
        req.body?.homeroomTeacher ?? existingRows[0].homeroomTeacher
      ).trim();
      const lphtUserId =
        req.body?.lphtUserId !== undefined
          ? req.body.lphtUserId
            ? Number(req.body.lphtUserId)
            : null
          : existingRows[0].lphtUserId;
      const studentCount = Number(req.body?.studentCount ?? existingRows[0].studentCount);
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      const updated = await db
        .update(classes)
        .set({
          className,
          grade,
          homeroomTeacher,
          lphtUserId,
          studentCount,
          status,
          updatedAt: new Date(),
        })
        .where(eq(classes.id, id))
        .returning();

      // Sync LPHT class_id assignment cleanly
      if (existingRows[0].lphtUserId && existingRows[0].lphtUserId !== lphtUserId) {
        await db
          .update(users)
          .set({ classId: null })
          .where(eq(users.id, existingRows[0].lphtUserId));
      }
      if (lphtUserId) {
        await db.update(users).set({ classId: id }).where(eq(users.id, lphtUserId));
      }

      await writeAuditLog(req, 'UPDATE', 'class', id, `Cập nhật lớp ${className}`);
      return res.json({ schoolClass: updated[0] });
    } catch (err) {
      console.error('Update class error:', err);
      return res.status(500).json({ error: 'Không thể cập nhật thông tin lớp.' });
    }
  }
);

app.delete(
  '/api/classes/:id',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const usedCount = await db
        .select({ value: count() })
        .from(lessonRecords)
        .where(eq(lessonRecords.classId, id));

      if ((usedCount[0]?.value ?? 0) > 0) {
        await db
          .update(classes)
          .set({ status: 'inactive', updatedAt: new Date() })
          .where(eq(classes.id, id));
        return res.json({
          softDeleted: true,
          message:
            'Lớp đã có dữ liệu Sổ đầu bài nên hệ thống chuyển sang trạng thái Vô hiệu hóa để bảo toàn lịch sử.',
        });
      }

      await db.update(users).set({ classId: null }).where(eq(users.classId, id));
      await db.delete(classes).where(eq(classes.id, id));
      await writeAuditLog(req, 'DELETE', 'class', id, `Xóa lớp #${id}`);
      return res.json({ success: true });
    } catch (err) {
      console.error('Delete class error:', err);
      return res.status(500).json({ error: 'Không thể xóa lớp.' });
    }
  }
);

// Helper endpoint for ADMIN & CAN_BO_DOAN to list LPHT candidates (safe fields only)
app.get(
  '/api/lpht-candidates',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          classId: users.classId,
          status: users.status,
        })
        .from(users)
        .where(eq(users.role, 'LPHT'));
      res.json({ lphts: rows });
    } catch (err) {
      console.error('LPHT candidates error:', err);
      res.status(500).json({ error: 'Không thể tải danh sách LPHT.' });
    }
  }
);

// =======================
// SUBJECTS MANAGEMENT (ADMIN & CAN_BO_DOAN)
// =======================
app.post(
  '/api/subjects',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const subjectCode = String(req.body?.subjectCode ?? '').trim().toUpperCase();
      const subjectName = String(req.body?.subjectName ?? '').trim();
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      if (!subjectCode || !subjectName) {
        return res.status(400).json({ error: 'Vui lòng nhập Mã môn và Tên môn học.' });
      }

      const inserted = await db
        .insert(subjects)
        .values({ subjectCode, subjectName, status })
        .returning();

      await writeAuditLog(req, 'CREATE', 'subject', inserted[0].id, `Thêm môn ${subjectName}`);
      return res.status(201).json({ subject: inserted[0] });
    } catch (err) {
      console.error('Create subject error:', err);
      return res.status(500).json({ error: 'Không thể tạo môn học (Mã môn có thể đã tồn tại).' });
    }
  }
);

app.put(
  '/api/subjects/:id',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
      if (!existing[0]) return res.status(404).json({ error: 'Không tìm thấy môn học.' });

      const subjectCode = String(req.body?.subjectCode ?? existing[0].subjectCode)
        .trim()
        .toUpperCase();
      const subjectName = String(req.body?.subjectName ?? existing[0].subjectName).trim();
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      const updated = await db
        .update(subjects)
        .set({ subjectCode, subjectName, status, updatedAt: new Date() })
        .where(eq(subjects.id, id))
        .returning();

      await writeAuditLog(req, 'UPDATE', 'subject', id, `Cập nhật môn ${subjectName}`);
      return res.json({ subject: updated[0] });
    } catch (err) {
      console.error('Update subject error:', err);
      return res.status(500).json({ error: 'Không thể cập nhật môn học.' });
    }
  }
);

app.delete(
  '/api/subjects/:id',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const usedCount = await db
        .select({ value: count() })
        .from(lessonRecords)
        .where(eq(lessonRecords.subjectId, id));

      if ((usedCount[0]?.value ?? 0) > 0) {
        await db
          .update(subjects)
          .set({ status: 'inactive', updatedAt: new Date() })
          .where(eq(subjects.id, id));
        return res.json({
          softDeleted: true,
          message:
            'Môn học đã được sử dụng trong Sổ đầu bài nên hệ thống chuyển sang trạng thái Vô hiệu hóa để bảo toàn lịch sử.',
        });
      }

      await db.delete(subjects).where(eq(subjects.id, id));
      await writeAuditLog(req, 'DELETE', 'subject', id, `Xóa môn học #${id}`);
      return res.json({ success: true });
    } catch (err) {
      console.error('Delete subject error:', err);
      return res.status(500).json({ error: 'Không thể xóa môn học.' });
    }
  }
);

// =======================
// USER MANAGEMENT (ADMIN ONLY)
// =======================
app.get('/api/users', requireRole('ADMIN'), async (_req: AuthRequest, res: Response) => {
  try {
    const [userRows, classRows] = await Promise.all([
      db.select().from(users).orderBy(users.id),
      db.select().from(classes),
    ]);
    const classMap = new Map(classRows.map((c) => [c.id, c.className]));

    const safeUsers = userRows.map((u) => ({
      id: u.id,
      uid: u.uid,
      username: u.username,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      classId: u.classId,
      className: u.classId ? classMap.get(u.classId) ?? null : null,
      status: u.status,
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt.toISOString(),
    }));
    res.json({ users: safeUsers });
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách người dùng.' });
  }
});

app.post('/api/users', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = req.body?.email ? String(req.body.email).trim() : null;
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const username = req.body?.username ? String(req.body.username).trim() : null;
    const role = String(req.body?.role ?? 'LPHT') as UserRole;
    const classId = role === 'LPHT' && req.body?.classId ? Number(req.body.classId) : null;
    const initialPassword = String(req.body?.password || '123456');

    if (!fullName || (!email && !phone && !username)) {
      return res.status(400).json({
        error: 'Vui lòng nhập Họ tên và ít nhất một thông tin đăng nhập (Email, SĐT hoặc Tên đăng nhập).',
      });
    }
    if (!['ADMIN', 'CAN_BO_DOAN', 'LPHT'].includes(role)) {
      return res.status(400).json({ error: 'Vai trò không hợp lệ.' });
    }

    const uid = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        username,
        fullName,
        email,
        phone,
        passwordHash: hashPassword(initialPassword),
        role,
        classId,
        status: 'active',
        mustChangePassword: true,
      })
      .returning();

    if (role === 'LPHT' && classId && inserted[0]) {
      await db.update(classes).set({ lphtUserId: inserted[0].id }).where(eq(classes.id, classId));
    }

    await writeAuditLog(req, 'CREATE', 'user', inserted[0].id, `Tạo tài khoản ${fullName} (${role})`);
    const created = inserted[0];
    return res.status(201).json({
      user: {
        id: created.id,
        uid: created.uid,
        username: created.username,
        fullName: created.fullName,
        email: created.email,
        phone: created.phone,
        role: created.role,
        classId: created.classId,
        status: created.status,
        mustChangePassword: created.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Create user error:', err);
    return res.status(500).json({ error: 'Không thể tạo tài khoản (có thể bị trùng thông tin).' });
  }
});

app.put('/api/users/:id', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy người dùng.' });

    const fullName = String(req.body?.fullName ?? existing.fullName).trim();
    const email = req.body?.email !== undefined ? (req.body.email ? String(req.body.email).trim() : null) : existing.email;
    const phone = req.body?.phone !== undefined ? (req.body.phone ? String(req.body.phone).trim() : null) : existing.phone;
    const role = (req.body?.role ?? existing.role) as UserRole;
    const status = req.body?.status === 'locked' ? 'locked' : 'active';
    const classId =
      role === 'LPHT'
        ? req.body?.classId !== undefined
          ? req.body.classId
            ? Number(req.body.classId)
            : null
          : existing.classId
        : null;

    const updated = await db
      .update(users)
      .set({
        fullName,
        email,
        phone,
        role,
        classId,
        status,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    // Update class.lphtUserId mapping
    if (existing.classId && existing.classId !== classId) {
      await db
        .update(classes)
        .set({ lphtUserId: null })
        .where(eq(classes.id, existing.classId));
    }
    if (role === 'LPHT' && classId) {
      await db.update(classes).set({ lphtUserId: id }).where(eq(classes.id, classId));
    }

    await writeAuditLog(req, 'UPDATE', 'user', id, `Cập nhật tài khoản ${fullName}`);
    const u = updated[0];
    return res.json({
      user: {
        id: u.id,
        uid: u.uid,
        username: u.username,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        role: u.role,
        classId: u.classId,
        status: u.status,
        mustChangePassword: u.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Update user error:', err);
    return res.status(500).json({ error: 'Không thể cập nhật tài khoản.' });
  }
});

app.post(
  '/api/users/:id/reset-password',
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const newPassword = String(req.body?.newPassword || '123456');
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'Mật khẩu đặt lại phải có ít nhất 6 ký tự.' });
      }

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(newPassword),
          mustChangePassword: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id));

      await writeAuditLog(req, 'RESET_PASSWORD', 'user', id, `Đặt lại mật khẩu cho user #${id}`);
      return res.json({ success: true, message: 'Đã đặt lại mật khẩu thành công.' });
    } catch (err) {
      console.error('Reset password error:', err);
      return res.status(500).json({ error: 'Không thể đặt lại mật khẩu.' });
    }
  }
);

app.post(
  '/api/users/:id/impersonate',
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const targetId = Number(req.params.id);
      if (!targetId) return res.status(400).json({ error: 'ID tài khoản không hợp lệ.' });

      const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      const target = targetRows[0];
      if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản người dùng.' });
      if (target.status !== 'active') {
        return res.status(400).json({ error: 'Không thể truy cập tài khoản đang bị khóa.' });
      }

      const originalAdminId = req.dbUser!.impersonatedBy?.id ?? req.dbUser!.id;
      const originalAdminName = req.dbUser!.impersonatedBy?.fullName ?? req.dbUser!.fullName;
      const isSameAsOriginal = target.id === originalAdminId;

      const token = isSameAsOriginal
        ? signSessionToken(target.id, target.uid)
        : signSessionToken(target.id, target.uid, originalAdminId);
      setSessionCookie(res, token);

      let className: string | null = null;
      if (target.classId) {
        const cls = await db
          .select()
          .from(classes)
          .where(eq(classes.id, target.classId))
          .limit(1);
        className = cls[0]?.className ?? null;
      }

      await writeAuditLog(
        req,
        'IMPERSONATE_START',
        'user',
        target.id,
        `ADMIN (${originalAdminName}) truy cập tài khoản ${target.fullName} (${target.role})`
      );

      return res.json({
        token,
        user: {
          id: target.id,
          uid: target.uid,
          username: target.username,
          fullName: target.fullName,
          email: target.email,
          phone: target.phone,
          role: target.role,
          classId: target.classId,
          className,
          status: target.status,
          mustChangePassword: target.mustChangePassword,
          impersonatedBy: isSameAsOriginal
            ? null
            : { id: originalAdminId, fullName: originalAdminName },
        },
      });
    } catch (err) {
      console.error('Impersonate user error:', err);
      return res.status(500).json({ error: 'Không thể truy cập tài khoản này.' });
    }
  }
);

// =======================
// SETTINGS & SCHOOL YEARS (ADMIN ONLY)
// =======================
app.put('/api/settings', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const existingRows = await db.select().from(schoolSettings).limit(1);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Chưa có cấu hình.' });

    const schoolName = String(req.body?.schoolName ?? existing.schoolName).trim();
    const youthUnionName = String(req.body?.youthUnionName ?? existing.youthUnionName).trim();
    const currentSchoolYear = String(req.body?.currentSchoolYear ?? existing.currentSchoolYear).trim();
    const currentWeek = Number(req.body?.currentWeek ?? existing.currentWeek);
    const rankingRules = (req.body?.rankingRules ?? existing.rankingRules) as RankingCriteriaRule[];
    const scoringRules = (req.body?.scoringRules ?? existing.scoringRules) as ScoringConfig;

    const updated = await db
      .update(schoolSettings)
      .set({
        schoolName,
        youthUnionName,
        currentSchoolYear,
        currentWeek,
        rankingRules: rankingRules || DEFAULT_RANKING_RULES,
        scoringRules: scoringRules || DEFAULT_SCORING_RULES,
        updatedAt: new Date(),
      })
      .where(eq(schoolSettings.id, existing.id))
      .returning();

    await writeAuditLog(req, 'UPDATE', 'settings', existing.id, 'Cập nhật cấu hình hệ thống');
    return res.json({ settings: updated[0] });
  } catch (err) {
    console.error('Update settings error:', err);
    return res.status(500).json({ error: 'Không thể lưu cài đặt.' });
  }
});

app.post('/api/school-years', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();
    if (!name || !startDate || !endDate) {
      return res.status(400).json({ error: 'Vui lòng nhập Tên năm học, Ngày bắt đầu và Ngày kết thúc.' });
    }

    const inserted = await db
      .insert(schoolYears)
      .values({ name, startDate, endDate, status: 'active', isDefault: false })
      .returning();

    if (inserted[0]) {
      const weekRows = generate39Weeks(inserted[0].id, startDate);
      await db.insert(weeks).values(weekRows).onConflictDoNothing();
    }

    await writeAuditLog(req, 'CREATE', 'school_year', inserted[0].id, `Tạo năm học ${name} (39 tuần)`);
    return res.status(201).json({ schoolYear: inserted[0] });
  } catch (err) {
    console.error('Create school year error:', err);
    return res.status(500).json({ error: 'Không thể tạo năm học mới.' });
  }
});

app.delete('/api/admin/demo-data', requireRole('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(lessonRecords).where(eq(lessonRecords.isDemo, true));
    await writeAuditLog(req, 'DELETE', 'demo_data', 'all', 'Đã xóa toàn bộ bản ghi Sổ đầu bài demo');
    return res.json({ success: true, message: 'Đã xóa toàn bộ dữ liệu demo khỏi Sổ đầu bài.' });
  } catch (err) {
    console.error('Clear demo data error:', err);
    return res.status(500).json({ error: 'Không thể xóa dữ liệu demo.' });
  }
});

app.get('/api/audit-logs', requireRole('ADMIN'), async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);
    res.json({
      logs: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Không thể tải nhật ký hệ thống.' });
  }
});

// =======================
// REPORTS CRUD
// =======================
app.post(
  '/api/reports',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const scopeType = String(req.body?.scopeType ?? 'week');
      const scopeValue = String(req.body?.scopeValue ?? '').trim();
      const schoolYear = String(req.body?.schoolYear ?? '2025-2026');
      const content = String(req.body?.content ?? '').trim();
      const isPublic = req.body?.isPublic !== false;
      const isAiGenerated = Boolean(req.body?.isAiGenerated);
      const statsSnapshot = req.body?.statsSnapshot ?? null;

      if (!title || !content) {
        return res.status(400).json({ error: 'Vui lòng nhập tiêu đề và nội dung báo cáo.' });
      }

      const inserted = await db
        .insert(reports)
        .values({
          title,
          scopeType,
          scopeValue,
          schoolYear,
          content,
          statsSnapshot,
          isPublic,
          isAiGenerated,
          createdBy: req.dbUser!.id,
        })
        .returning();

      await writeAuditLog(req, 'CREATE', 'report', inserted[0].id, `Lưu báo cáo: ${title}`);
      return res.status(201).json({ report: inserted[0] });
    } catch (err) {
      console.error('Save report error:', err);
      return res.status(500).json({ error: 'Không thể lưu báo cáo.' });
    }
  }
);

app.delete(
  '/api/reports/:id',
  requireRole('ADMIN', 'CAN_BO_DOAN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(reports).where(eq(reports.id, id));
      return res.json({ success: true });
    } catch (err) {
      console.error('Delete report error:', err);
      return res.status(500).json({ error: 'Không thể xóa báo cáo.' });
    }
  }
);

// =======================
// GEMINI AI ROUTES (Server-side only, grounded strictly on DB calculations)
// =======================
const AI_SYSTEM_INSTRUCTION = `Bạn là trợ lý phân tích thi đua giáo dục THPT cho hệ thống SMART CLASSBOOK AI.
Quy tắc BẮT BUỘC:
1. Chỉ sử dụng các số liệu được cung cấp trong ngữ cảnh JSON bên dưới (đã được hệ thống tính toán từ PostgreSQL).
2. TUYỆT ĐỐI KHÔNG tự bịa đặt số liệu, không tự tính lại sai khác với bảng xếp hạng đã cho.
3. Nếu dữ liệu không đủ để trả lời câu hỏi cụ thể, trả lời chính xác: "Chưa đủ dữ liệu để đưa ra kết luận."
4. Trả lời bằng tiếng Việt rõ ràng, súc tích, chuyên nghiệp, phù hợp môi trường sư phạm THPT.`;

app.post('/api/ai/insight', async (req: AuthRequest, res: Response) => {
  try {
    const filter = {
      schoolYear: req.body?.schoolYear ? String(req.body.schoolYear) : undefined,
      semester: req.body?.semester ? Number(req.body.semester) : undefined,
      grade: req.body?.grade ? Number(req.body.grade) : undefined,
      weekNumber: req.body?.weekNumber ? Number(req.body.weekNumber) : undefined,
    };

    const context = await buildGroundedAiContext(filter);
    if (context.overview.totalLessons === 0) {
      return res.json({
        insight: 'Chưa đủ dữ liệu để đưa ra kết luận. Vui lòng nhập hoặc import dữ liệu Sổ đầu bài.',
      });
    }

    const prompt = `Dựa trên dữ liệu thống kê Sổ đầu bài dưới đây, hãy viết Smart Insight ngắn gọn gồm 5 mục rõ ràng:
1. Nhận xét tổng quan
2. Điểm nổi bật (top lớp dẫn đầu)
3. Xu hướng tăng/giảm theo tuần
4. Vấn đề cần lưu ý (dựa trên cảnh báo và các tiết điểm thấp)
5. Đề xuất cải thiện cụ thể cho nhà trường/Đoàn trường.

Dữ liệu thực tế (JSON):
${JSON.stringify(context)}`;

    const text = await generateGroundedText(AI_SYSTEM_INSTRUCTION, prompt);
    return res.json({ insight: text });
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return res.status(503).json({
        aiUnavailable: true,
        error: err.message,
      });
    }
    console.error('AI insight error:', err);
    return res.status(503).json({
      aiUnavailable: true,
      error:
        'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.',
    });
  }
});

app.post('/api/ai/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      return res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
    }
    const filter = {
      schoolYear: req.body?.schoolYear ? String(req.body.schoolYear) : undefined,
      semester: req.body?.semester ? Number(req.body.semester) : undefined,
      grade: req.body?.grade ? Number(req.body.grade) : undefined,
      weekNumber: req.body?.weekNumber ? Number(req.body.weekNumber) : undefined,
    };

    const context = await buildGroundedAiContext(filter);
    const prompt = `Câu hỏi của người dùng (${req.dbUser!.fullName}): "${question}"

Dữ liệu thực tế từ hệ thống (JSON):
${JSON.stringify(context)}

Hãy trả lời trực tiếp, chính xác theo số liệu trong JSON. Nếu câu hỏi đề cập lớp/tuần/môn chưa có dữ liệu trong JSON, trả lời đúng câu: "Chưa đủ dữ liệu để đưa ra kết luận."`;

    const answer = await generateGroundedText(AI_SYSTEM_INSTRUCTION, prompt);
    return res.json({ answer });
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return res.status(503).json({
        aiUnavailable: true,
        error: err.message,
      });
    }
    console.error('AI chat error:', err);
    return res.status(503).json({
      aiUnavailable: true,
      error:
        'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.',
    });
  }
});

app.post('/api/ai/report', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const scopeType = String(req.body?.scopeType ?? 'week');
    const scopeLabel = String(req.body?.scopeLabel ?? 'Tuần hiện tại');
    const filter = {
      schoolYear: req.body?.schoolYear ? String(req.body.schoolYear) : undefined,
      semester: req.body?.semester ? Number(req.body.semester) : undefined,
      grade: req.body?.grade ? Number(req.body.grade) : undefined,
      weekNumber: req.body?.weekNumber ? Number(req.body.weekNumber) : undefined,
      startDate: req.body?.startDate ? String(req.body.startDate) : undefined,
      endDate: req.body?.endDate ? String(req.body.endDate) : undefined,
    };

    const context = await buildGroundedAiContext(filter);
    if (context.overview.totalLessons === 0) {
      return res.status(400).json({
        error: 'Chưa đủ dữ liệu để đưa ra kết luận cho phạm vi đã chọn.',
      });
    }

    const prompt = `Hãy soạn thảo Báo cáo tổng hợp thi đua lớp cho phạm vi: ${scopeLabel} (Loại: ${scopeType}).
Cấu trúc BẮT BUỘC gồm đúng 7 phần đánh số:
1. Tình hình chung
2. Các lớp nổi bật
3. Các lớp tăng/giảm
4. Phân tích 4 tiêu chí (Học tập, Kỉ luật, Vệ sinh, Chuyên cần)
5. Vấn đề cần lưu ý
6. Đề xuất
7. Kết luận

Dữ liệu thực tế từ hệ thống (JSON):
${JSON.stringify(context)}`;

    const content = await generateGroundedText(AI_SYSTEM_INSTRUCTION, prompt);
    return res.json({
      content,
      statsSnapshot: context,
    });
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return res.status(503).json({
        aiUnavailable: true,
        error: err.message,
      });
    }
    console.error('AI report error:', err);
    return res.status(503).json({
      aiUnavailable: true,
      error:
        'Tính năng AI hiện chưa khả dụng. Các chức năng quản lý và thống kê dữ liệu vẫn hoạt động bình thường.',
    });
  }
});

// =======================
// VITE / STATIC SERVING
// =======================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Classbook AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
