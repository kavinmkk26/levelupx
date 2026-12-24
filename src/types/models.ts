export type UserRole = 'STUDENT' | 'ADMIN';

export interface UserProfile {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface SubjectSummary {
  id: number;
  name: string;
  code: string;
  description: string;
  isEnabled: boolean;
  unitCount: number;
  pyqCount: number;
  questionBankCount: number;
  mockTestCount: number;
}

export interface UnitItem {
  id: number;
  subjectId: number;
  unitNumber: number;
  title: string;
  description: string;
}

export interface SyllabusItem {
  id: number;
  subjectId: number;
  unitId: number | null;
  title: string;
  content: string;
  keyTopics: string[];
}

export interface MockTestItem {
  id: number;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  title: string;
  description: string;
  selectedSections: number[];
  totalQuestions: number;
  maxMarks: number;
  durationMinutes: number;
  difficultyPreference: string;
  status: 'DRAFT' | 'PUBLISHED' | 'REJECTED';
  createdAt: string;
}

export interface ExamQuestionClient {
  id: number;
  orderIndex: number;
  marks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  prompt: string;
  options: string[];
  topic: string;
  unitLabel: string;
  difficulty: string;
}

export interface SavedAnswerClient {
  testQuestionId: number;
  selectedOption: string | null;
  descriptiveText: string | null;
  isMarkedForReview: boolean;
  savedAt?: string;
}

export interface SectionResultBreakdown {
  marks: number;
  label: string;
  questionCount: number;
  attemptedCount: number;
  correctCount: number;
  obtainedMarks: number;
  maxMarks: number;
}

export interface ResultSummary {
  id: number;
  sessionId: number;
  mockTestId: number;
  studentId: number;
  studentName: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  testTitle: string;
  obtainedMarks: string | number;
  maxMarks: number;
  percentage: string | number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  timeTakenSeconds: number;
  sectionBreakdown: SectionResultBreakdown[];
  hasAiEstimatedMarks: boolean;
  aiEvaluationNote: string | null;
  createdAt: string;
}

export interface ReviewQuestionItem {
  id: number;
  orderIndex: number;
  marks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  rubric: string;
  topic: string;
  unitLabel: string;
  difficulty: string;
  selectedOption: string | null;
  descriptiveText: string | null;
  marksAwarded: number;
  isCorrect: boolean | null;
  isAiEstimated: boolean;
  evaluationFeedback: string;
}

export interface DashboardAnalytics {
  summary: {
    totalExams: number;
    averageMarks: number;
    highestMarks: number;
    overallPercentage: number;
    accuracyPercentage: number;
  };
  strongTopics: string[];
  weakTopics: string[];
  subjectPerformance: Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    totalTests: number;
    averagePercentage: number;
    highestMarks: number;
    accuracy: number;
  }>;
  weeklyActivity: Array<{ day: string; tests: number; avgPct: number }>;
  monthlyPerformance: Array<{ month: string; tests: number; avgPct: number }>;
  scoreTrend: Array<{
    label: string;
    title: string;
    percentage: number;
    marks: number;
    maxMarks: number;
    date: string;
  }>;
  recentExams: Array<{
    id: number;
    sessionId: number;
    testTitle: string;
    subjectName: string;
    subjectCode: string;
    obtainedMarks: string;
    maxMarks: number;
    percentage: string;
    timeTakenSeconds: number;
    createdAt: string;
  }>;
  allExams: Array<{
    id: number;
    sessionId: number;
    testTitle: string;
    subjectName: string;
    subjectCode: string;
    obtainedMarks: string;
    maxMarks: number;
    percentage: string;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    timeTakenSeconds: number;
    createdAt: string;
  }>;
}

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

export interface PYQDocumentItem {
  id: number;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  title: string;
  originalFilename: string;
  fileSizeBytes: number;
  academicYear: string;
  processingStatus: 'UPLOADED' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  errorMessage: string | null;
  analysisReport: PYQAnalysisReport | null;
  createdAt: string;
}

export interface ExtractedQuestionItem {
  id: number;
  pyqDocumentId: number;
  questionNumber: string;
  prompt: string;
  marks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  options: string[];
  correctAnswer: string;
  explanation: string;
  unitLabel: string;
  topic: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  concepts: string[];
  isRepeated: boolean;
  reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
}

export type AppRoute =
  | 'dashboard'
  | 'subjects'
  | 'mock-tests'
  | 'exam'
  | 'results'
  | 'analytics'
  | 'admin'
  | 'security';
