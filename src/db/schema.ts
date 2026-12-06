import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface RankingCriteriaRule {
  key: 'avgTotal' | 'goodRate' | 'avgDiscipline' | 'avgStudy' | 'poorRate';
  label: string;
  direction: 'desc' | 'asc';
  enabled: boolean;
}

export interface ScoringConfig {
  studyMax: number;
  disciplineMax: number;
  hygieneMax: number;
  attendanceMax: number;
  goodMin: number;
  fairMin: number;
  passMin: number;
}

export const schoolYears = pgTable('school_years', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  status: text('status').notNull().default('active'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const weeks = pgTable(
  'weeks',
  {
    id: serial('id').primaryKey(),
    schoolYearId: integer('school_year_id')
      .references(() => schoolYears.id, { onDelete: 'cascade' })
      .notNull(),
    weekNumber: integer('week_number').notNull(),
    semester: integer('semester').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    label: text('label').notNull(),
  },
  (table) => [
    uniqueIndex('weeks_year_number_idx').on(table.schoolYearId, table.weekNumber),
  ]
);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('LPHT'), // 'ADMIN' | 'CAN_BO_DOAN' | 'LPHT'
  classId: integer('class_id'),
  status: text('status').notNull().default('active'), // 'active' | 'locked'
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classes = pgTable(
  'classes',
  {
    id: serial('id').primaryKey(),
    className: text('class_name').notNull(),
    grade: integer('grade').notNull(), // 10 | 11 | 12
    schoolYear: text('school_year').notNull(),
    homeroomTeacher: text('homeroom_teacher').notNull(),
    lphtUserId: integer('lpht_user_id'),
    studentCount: integer('student_count').notNull().default(40),
    status: text('status').notNull().default('active'), // 'active' | 'inactive'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('classes_name_year_idx').on(table.className, table.schoolYear),
  ]
);

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  subjectCode: text('subject_code').notNull().unique(),
  subjectName: text('subject_name').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'inactive'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const lessonRecords = pgTable(
  'lesson_records',
  {
    id: serial('id').primaryKey(),
    schoolYear: text('school_year').notNull(),
    schoolName: text('school_name').notNull(),
    semester: integer('semester').notNull(),
    weekNumber: integer('week_number').notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'restrict' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    period: integer('period').notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'restrict' })
      .notNull(),
    studyScore: doublePrecision('study_score').notNull(),
    disciplineScore: doublePrecision('discipline_score').notNull(),
    hygieneScore: doublePrecision('hygiene_score').notNull(),
    attendanceScore: doublePrecision('attendance_score').notNull(),
    totalScore: doublePrecision('total_score').notNull(),
    classification: text('classification').notNull(), // 'Tốt' | 'Khá' | 'Đạt' | 'Chưa đạt'
    note: text('note').default('').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('lesson_records_dedup_idx').on(
      table.classId,
      table.date,
      table.period,
      table.subjectId
    ),
  ]
);

export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  schoolName: text('school_name').notNull().default('Trường THPT Nguyễn Du'),
  youthUnionName: text('youth_union_name').notNull().default('Đoàn trường THPT Nguyễn Du'),
  currentSchoolYear: text('current_school_year').notNull().default('2025-2026'),
  currentWeek: integer('current_week').notNull().default(12),
  rankingRules: jsonb('ranking_rules').$type<RankingCriteriaRule[]>().notNull(),
  scoringRules: jsonb('scoring_rules').$type<ScoringConfig>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  scopeType: text('scope_type').notNull(), // 'week' | 'month' | 'semester' | 'grade' | 'school'
  scopeValue: text('scope_value').notNull(),
  schoolYear: text('school_year').notNull(),
  content: text('content').notNull(),
  statsSnapshot: jsonb('stats_snapshot').$type<Record<string, unknown>>(),
  isPublic: boolean('is_public').notNull().default(true),
  isAiGenerated: boolean('is_ai_generated').notNull().default(false),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id'),
  userName: text('user_name').notNull(),
  userRole: text('user_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const schoolYearsRelations = relations(schoolYears, ({ many }) => ({
  weeks: many(weeks),
}));

export const weeksRelations = relations(weeks, ({ one }) => ({
  schoolYear: one(schoolYears, {
    fields: [weeks.schoolYearId],
    references: [schoolYears.id],
  }),
}));

export const classesRelations = relations(classes, ({ many }) => ({
  lessonRecords: many(lessonRecords),
}));

export const subjectsRelations = relations(subjects, ({ many }) => ({
  lessonRecords: many(lessonRecords),
}));

export const lessonRecordsRelations = relations(lessonRecords, ({ one }) => ({
  classInfo: one(classes, {
    fields: [lessonRecords.classId],
    references: [classes.id],
  }),
  subject: one(subjects, {
    fields: [lessonRecords.subjectId],
    references: [subjects.id],
  }),
  author: one(users, {
    fields: [lessonRecords.createdBy],
    references: [users.id],
  }),
}));
