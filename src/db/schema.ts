import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('STUDENT'), // 'STUDENT' | 'ADMIN'
    isActive: boolean('is_active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role').on(table.role),
    index('idx_users_email').on(table.email),
    index('idx_users_username').on(table.username),
  ],
);

export const subjects = pgTable(
  'subjects',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    code: text('code').notNull().unique(),
    description: text('description').notNull().default(''),
    isEnabled: boolean('is_enabled').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_subjects_enabled').on(table.isEnabled)],
);

export const units = pgTable(
  'units',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    unitNumber: integer('unit_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_units_subject_number').on(table.subjectId, table.unitNumber),
    index('idx_units_subject').on(table.subjectId),
  ],
);

export const syllabus = pgTable(
  'syllabus',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    keyTopics: jsonb('key_topics').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_syllabus_subject').on(table.subjectId)],
);

export interface PYQAnalysisReport {
  summary: string;
  frequentlyAskedTopics: Array<{ topic: string; count: number; importance: string }>;
  unitDistribution: Array<{ unit: string; questionCount: number; totalMarks: number }>;
  markDistribution: Array<{ marks: number; count: number }>;
  repeatedPatterns: string[];
  importantConcepts: string[];
  difficultyDistribution: { EASY: number; MEDIUM: number; HARD: number };
  questionStyles: string[];
}

export const pyqDocuments = pgTable(
  'pyq_documents',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    uploadedById: integer('uploaded_by_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    originalFilename: text('original_filename').notNull(),
    storedFilename: text('stored_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    academicYear: text('academic_year').notNull(),
    processingStatus: text('processing_status').notNull().default('UPLOADED'), // 'UPLOADED' | 'PROCESSING' | 'PROCESSED' | 'FAILED'
    errorMessage: text('error_message'),
    analysisReport: jsonb('analysis_report').$type<PYQAnalysisReport | null>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_pyq_subject').on(table.subjectId),
    index('idx_pyq_status').on(table.processingStatus),
  ],
);

export const extractedQuestions = pgTable(
  'extracted_questions',
  {
    id: serial('id').primaryKey(),
    pyqDocumentId: integer('pyq_document_id')
      .references(() => pyqDocuments.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
    questionNumber: text('question_number').notNull().default(''),
    prompt: text('prompt').notNull(),
    marks: integer('marks').notNull(),
    questionType: text('question_type').notNull().default('DESCRIPTIVE'), // 'MCQ' | 'DESCRIPTIVE'
    options: jsonb('options').$type<string[]>().notNull().default([]),
    correctAnswer: text('correct_answer').notNull().default(''),
    explanation: text('explanation').notNull().default(''),
    unitLabel: text('unit_label').notNull().default('General'),
    topic: text('topic').notNull().default('General'),
    difficulty: text('difficulty').notNull().default('MEDIUM'), // 'EASY' | 'MEDIUM' | 'HARD'
    concepts: jsonb('concepts').$type<string[]>().notNull().default([]),
    isRepeated: boolean('is_repeated').notNull().default(false),
    reviewStatus: text('review_status').notNull().default('PENDING_REVIEW'), // 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_extracted_doc').on(table.pyqDocumentId),
    index('idx_extracted_status').on(table.reviewStatus),
  ],
);

export const questionBank = pgTable(
  'question_bank',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
    sourcePyqId: integer('source_pyq_id').references(() => pyqDocuments.id, { onDelete: 'set null' }),
    sourceExtractedId: integer('source_extracted_id').references(() => extractedQuestions.id, { onDelete: 'set null' }),
    prompt: text('prompt').notNull(),
    marks: integer('marks').notNull(),
    questionType: text('question_type').notNull().default('DESCRIPTIVE'), // 'MCQ' | 'DESCRIPTIVE'
    options: jsonb('options').$type<string[]>().notNull().default([]),
    correctAnswer: text('correct_answer').notNull().default(''),
    explanation: text('explanation').notNull().default(''),
    rubric: text('rubric').notNull().default(''),
    topic: text('topic').notNull().default('General'),
    difficulty: text('difficulty').notNull().default('MEDIUM'),
    isApproved: boolean('is_approved').notNull().default(true),
    createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_qbank_subject_marks').on(table.subjectId, table.marks),
    index('idx_qbank_approved').on(table.isApproved),
  ],
);

export const mockTests = pgTable(
  'mock_tests',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    selectedSections: jsonb('selected_sections').$type<number[]>().notNull(),
    totalQuestions: integer('total_questions').notNull(),
    maxMarks: integer('max_marks').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    difficultyPreference: text('difficulty_preference').notNull().default('BALANCED'),
    status: text('status').notNull().default('PUBLISHED'), // 'DRAFT' | 'PUBLISHED' | 'REJECTED'
    isGeneratedByStudent: boolean('is_generated_by_student').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_mocktests_subject').on(table.subjectId),
    index('idx_mocktests_status').on(table.status),
  ],
);

export const testQuestions = pgTable(
  'test_questions',
  {
    id: serial('id').primaryKey(),
    mockTestId: integer('mock_test_id')
      .references(() => mockTests.id, { onDelete: 'cascade' })
      .notNull(),
    questionBankId: integer('question_bank_id').references(() => questionBank.id, { onDelete: 'set null' }),
    orderIndex: integer('order_index').notNull(),
    marks: integer('marks').notNull(),
    questionType: text('question_type').notNull(), // 'MCQ' | 'DESCRIPTIVE'
    prompt: text('prompt').notNull(),
    options: jsonb('options').$type<string[]>().notNull().default([]),
    correctAnswer: text('correct_answer').notNull(),
    explanation: text('explanation').notNull().default(''),
    rubric: text('rubric').notNull().default(''),
    topic: text('topic').notNull().default('General'),
    unitLabel: text('unit_label').notNull().default('General'),
    difficulty: text('difficulty').notNull().default('MEDIUM'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_test_questions_test').on(table.mockTestId),
    uniqueIndex('idx_test_questions_order').on(table.mockTestId, table.orderIndex),
  ],
);

export const examinationSessions = pgTable(
  'examination_sessions',
  {
    id: serial('id').primaryKey(),
    mockTestId: integer('mock_test_id')
      .references(() => mockTests.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('IN_PROGRESS'), // 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED'
    startedAt: timestamp('started_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    submittedAt: timestamp('submitted_at'),
    currentQuestionIndex: integer('current_question_index').notNull().default(0),
    timeTakenSeconds: integer('time_taken_seconds'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_sessions_student').on(table.studentId),
    index('idx_sessions_status').on(table.status),
  ],
);

export const studentAnswers = pgTable(
  'student_answers',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => examinationSessions.id, { onDelete: 'cascade' })
      .notNull(),
    testQuestionId: integer('test_question_id')
      .references(() => testQuestions.id, { onDelete: 'cascade' })
      .notNull(),
    selectedOption: text('selected_option'),
    descriptiveText: text('descriptive_text'),
    isMarkedForReview: boolean('is_marked_for_review').notNull().default(false),
    marksAwarded: numeric('marks_awarded', { precision: 6, scale: 2 }),
    maxMarks: integer('max_marks').notNull(),
    isCorrect: boolean('is_correct'),
    isAiEstimated: boolean('is_ai_estimated').notNull().default(false),
    evaluationFeedback: text('evaluation_feedback'),
    savedAt: timestamp('saved_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_answers_session_question').on(table.sessionId, table.testQuestionId),
    index('idx_answers_session').on(table.sessionId),
  ],
);

export interface SectionResultBreakdown {
  marks: number;
  label: string;
  questionCount: number;
  attemptedCount: number;
  correctCount: number;
  obtainedMarks: number;
  maxMarks: number;
}

export const results = pgTable(
  'results',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => examinationSessions.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    mockTestId: integer('mock_test_id')
      .references(() => mockTests.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    obtainedMarks: numeric('obtained_marks', { precision: 6, scale: 2 }).notNull(),
    maxMarks: integer('max_marks').notNull(),
    percentage: numeric('percentage', { precision: 5, scale: 2 }).notNull(),
    correctCount: integer('correct_count').notNull(),
    incorrectCount: integer('incorrect_count').notNull(),
    unansweredCount: integer('unanswered_count').notNull(),
    timeTakenSeconds: integer('time_taken_seconds').notNull(),
    sectionBreakdown: jsonb('section_breakdown').$type<SectionResultBreakdown[]>().notNull(),
    hasAiEstimatedMarks: boolean('has_ai_estimated_marks').notNull().default(false),
    aiEvaluationNote: text('ai_evaluation_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_results_student').on(table.studentId),
    index('idx_results_subject').on(table.subjectId),
  ],
);

export const studentProgress = pgTable(
  'student_progress',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    totalTests: integer('total_tests').notNull().default(0),
    averagePercentage: numeric('average_percentage', { precision: 5, scale: 2 }).notNull().default('0'),
    highestMarks: numeric('highest_marks', { precision: 6, scale: 2 }).notNull().default('0'),
    totalCorrect: integer('total_correct').notNull().default(0),
    totalAttempted: integer('total_attempted').notNull().default(0),
    strongTopics: jsonb('strong_topics').$type<string[]>().notNull().default([]),
    weakTopics: jsonb('weak_topics').$type<string[]>().notNull().default([]),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_progress_student_subject').on(table.studentId, table.subjectId)],
);

export const aiConversationHistory = pgTable(
  'ai_conversation_history',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    sessionId: integer('session_id').references(() => examinationSessions.id, { onDelete: 'set null' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    message: text('message').notNull(),
    blockedForExamIntegrity: boolean('blocked_for_exam_integrity').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_ai_history_student').on(table.studentId)],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(examinationSessions),
  results: many(results),
  progress: many(studentProgress),
  conversations: many(aiConversationHistory),
}));

export const subjectsRelations = relations(subjects, ({ many }) => ({
  units: many(units),
  syllabusItems: many(syllabus),
  pyqDocuments: many(pyqDocuments),
  questionBank: many(questionBank),
  mockTests: many(mockTests),
}));
