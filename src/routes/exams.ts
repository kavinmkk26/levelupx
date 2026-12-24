import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  examinationSessions,
  mockTests,
  pyqDocuments,
  questionBank,
  results,
  studentAnswers,
  subjects,
  syllabus,
  testQuestions,
  units,
  users,
} from '../db/schema.ts';
import {
  extractJsonText,
  formatGeminiError,
  GEMINI_FAST_MODEL,
  getGeminiClient,
  runWithRetry,
} from '../lib/gemini.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { finalizeAndEvaluateSession } from '../services/examEvaluator.ts';
import { getBlueprintForSections } from '../shared/blueprint.ts';

const router = Router();

const generateSchema = z.object({
  subjectId: z.number().int().positive(),
  selectedSections: z.array(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5)])).min(1),
  durationMinutes: z.number().int().min(10).max(240).optional(),
  difficultyPreference: z.enum(['BALANCED', 'EASY', 'MEDIUM', 'HARD']).optional().default('BALANCED'),
  title: z.string().trim().min(2).max(160).optional(),
  publishImmediately: z.boolean().optional().default(true),
});

interface GeneratedQuestion {
  marks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  rubric: string;
  topic: string;
  unitLabel: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
}

router.use(requireAuth);

// List available published mock tests (admin sees all)
router.get('/tests', async (req: AuthenticatedRequest, res) => {
  try {
    const isAdmin = req.authUser?.role === 'ADMIN';
    const rows = isAdmin
      ? await db
          .select({
            id: mockTests.id,
            subjectId: mockTests.subjectId,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            title: mockTests.title,
            description: mockTests.description,
            selectedSections: mockTests.selectedSections,
            totalQuestions: mockTests.totalQuestions,
            maxMarks: mockTests.maxMarks,
            durationMinutes: mockTests.durationMinutes,
            difficultyPreference: mockTests.difficultyPreference,
            status: mockTests.status,
            createdAt: mockTests.createdAt,
          })
          .from(mockTests)
          .innerJoin(subjects, eq(mockTests.subjectId, subjects.id))
          .orderBy(desc(mockTests.createdAt))
      : await db
          .select({
            id: mockTests.id,
            subjectId: mockTests.subjectId,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            title: mockTests.title,
            description: mockTests.description,
            selectedSections: mockTests.selectedSections,
            totalQuestions: mockTests.totalQuestions,
            maxMarks: mockTests.maxMarks,
            durationMinutes: mockTests.durationMinutes,
            difficultyPreference: mockTests.difficultyPreference,
            status: mockTests.status,
            createdAt: mockTests.createdAt,
          })
          .from(mockTests)
          .innerJoin(subjects, eq(mockTests.subjectId, subjects.id))
          .where(and(eq(mockTests.status, 'PUBLISHED'), eq(subjects.isEnabled, true)))
          .orderBy(desc(mockTests.createdAt));

    res.json({ tests: rows });
  } catch (error) {
    console.error('List tests error:', error);
    res.status(500).json({ error: 'Unable to load mock examinations.' });
  }
});

// Generate a blueprint-validated mock exam using Gemini
router.post('/generate', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = generateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid mock test configuration.' });
      return;
    }

    const blueprint = getBlueprintForSections(parsed.data.selectedSections);
    if (blueprint.sections.length === 0) {
      res.status(400).json({ error: 'Select at least one valid mark section (1, 2, 3, or 5).' });
      return;
    }

    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, parsed.data.subjectId))
      .limit(1);

    if (!subject) {
      res.status(404).json({ error: 'Selected subject not found.' });
      return;
    }
    if (!subject.isEnabled && req.authUser?.role !== 'ADMIN') {
      res.status(403).json({ error: 'This subject is currently disabled.' });
      return;
    }

    const unitRows = await db.select().from(units).where(eq(units.subjectId, subject.id));
    const syllabusRows = await db.select().from(syllabus).where(eq(syllabus.subjectId, subject.id));
    const bankSample = await db
      .select({
        prompt: questionBank.prompt,
        marks: questionBank.marks,
        topic: questionBank.topic,
        difficulty: questionBank.difficulty,
      })
      .from(questionBank)
      .where(and(eq(questionBank.subjectId, subject.id), eq(questionBank.isApproved, true)))
      .limit(20);

    const pyqSummaries = await db
      .select({
        title: pyqDocuments.title,
        academicYear: pyqDocuments.academicYear,
        analysisReport: pyqDocuments.analysisReport,
      })
      .from(pyqDocuments)
      .where(eq(pyqDocuments.subjectId, subject.id))
      .limit(5);

    const sectionSpecs = blueprint.sections
      .map(
        (s) =>
          `- EXACTLY ${s.questionCount} question(s) with marks=${s.marks} and questionType="${s.questionType}" (section subtotal: ${s.totalMarks} marks)`,
      )
      .join('\n');

    const contextPayload = {
      subject: { name: subject.name, code: subject.code, description: subject.description },
      units: unitRows.map((u) => ({ number: u.unitNumber, title: u.title, description: u.description })),
      syllabus: syllabusRows.map((sy) => ({ title: sy.title, content: sy.content.slice(0, 600), topics: sy.keyTopics })),
      approvedQuestionStyles: bankSample,
      pyqPatterns: pyqSummaries.map((p) => ({
        title: p.title,
        year: p.academicYear,
        topics: p.analysisReport?.frequentlyAskedTopics?.slice(0, 8) ?? [],
        styles: p.analysisReport?.questionStyles?.slice(0, 5) ?? [],
      })),
    };

    const ai = getGeminiClient();
    const interaction = await runWithRetry(
      () =>
        ai.interactions.create({
          model: GEMINI_FAST_MODEL,
          system_instruction:
            'You are a university examination paper setter creating original mock examination questions. Strictly obey the requested exact question counts and mark values. Do NOT copy reference questions verbatim—create fresh, academically accurate questions matching the subject syllabus and difficulty preference. Keep model answers, explanations, and rubrics concise (2–4 sentences max) so generation completes swiftly. For every 1-mark MCQ, provide exactly 4 concise distinct options (without duplicate A/B/C/D prefixes) and set correctAnswer to the exact text of the winning option. For descriptive questions (2, 3, 5 marks), provide options as an empty array.',
          input: `Create a mock examination for ${subject.name} (${subject.code}).
Difficulty preference: ${parsed.data.difficultyPreference}.
Required EXACT blueprint (Total: ${blueprint.totalQuestions} questions, ${blueprint.maxMarks} marks):
${sectionSpecs}

Subject reference context:
${JSON.stringify(contextPayload)}

Return strictly valid JSON matching the schema with EXACTLY ${blueprint.totalQuestions} items ordered by mark value (1, 2, 3, 5).`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      marks: { type: 'integer', enum: [1, 2, 3, 5] },
                      questionType: { type: 'string', enum: ['MCQ', 'DESCRIPTIVE'] },
                      prompt: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctAnswer: { type: 'string' },
                      explanation: { type: 'string' },
                      rubric: { type: 'string' },
                      topic: { type: 'string' },
                      unitLabel: { type: 'string' },
                      difficulty: { type: 'string', enum: ['EASY', 'MEDIUM', 'HARD'] },
                    },
                    required: [
                      'marks',
                      'questionType',
                      'prompt',
                      'options',
                      'correctAnswer',
                      'explanation',
                      'topic',
                      'difficulty',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        }),
      2,
      110000,
    );

    const aiData = JSON.parse(extractJsonText(interaction.output_text)) as {
      questions: GeneratedQuestion[];
    };

    const rawQuestions = Array.isArray(aiData.questions) ? aiData.questions : [];

    // Strict backend validation of question counts, marks, options, and totals
    if (rawQuestions.length !== blueprint.totalQuestions) {
      res.status(502).json({
        error: `Generated paper failed blueprint validation: expected ${blueprint.totalQuestions} questions, received ${rawQuestions.length}. Please retry.`,
      });
      return;
    }

    const totalMarks = rawQuestions.reduce((acc, q) => acc + Number(q.marks), 0);
    if (totalMarks !== blueprint.maxMarks) {
      res.status(502).json({
        error: `Generated paper failed marks validation: expected ${blueprint.maxMarks} marks, received ${totalMarks}. Please retry.`,
      });
      return;
    }

    for (const sec of blueprint.sections) {
      const secItems = rawQuestions.filter((q) => q.marks === sec.marks);
      if (secItems.length !== sec.questionCount) {
        res.status(502).json({
          error: `Section validation failed for ${sec.marks}-mark section: expected ${sec.questionCount} questions, received ${secItems.length}.`,
        });
        return;
      }
      for (const item of secItems) {
        if (!item.prompt?.trim() || !item.correctAnswer?.trim()) {
          res.status(502).json({ error: 'Generated question missing required prompt or answer key.' });
          return;
        }
        if (sec.questionType === 'MCQ' && (!Array.isArray(item.options) || item.options.length < 4)) {
          res.status(502).json({ error: 'Generated MCQ question missing 4 valid options.' });
          return;
        }
      }
    }

    // Order cleanly by blueprint section marks ascending
    const ordered = [...rawQuestions].sort((a, b) => a.marks - b.marks);
    const durationMinutes = parsed.data.durationMinutes ?? blueprint.suggestedMinutes;
    const isAdmin = req.authUser?.role === 'ADMIN';
    const title =
      parsed.data.title ||
      `${subject.code} Mock Exam (${blueprint.totalQuestions}Q / ${blueprint.maxMarks}M)`;

    const [createdTest] = await db
      .insert(mockTests)
      .values({
        subjectId: subject.id,
        createdById: req.authUser!.id,
        title,
        description: `${blueprint.sections.map((s) => `${s.questionCount}×${s.marks}M`).join(' · ')} · ${parsed.data.difficultyPreference}`,
        selectedSections: blueprint.selectedMarks,
        totalQuestions: blueprint.totalQuestions,
        maxMarks: blueprint.maxMarks,
        durationMinutes,
        difficultyPreference: parsed.data.difficultyPreference,
        status: isAdmin ? (parsed.data.publishImmediately ? 'PUBLISHED' : 'DRAFT') : 'PUBLISHED',
        isGeneratedByStudent: !isAdmin,
      })
      .returning();

    await db.insert(testQuestions).values(
      ordered.map((q, idx) => ({
        mockTestId: createdTest.id,
        orderIndex: idx + 1,
        marks: q.marks,
        questionType: q.marks === 1 ? 'MCQ' : 'DESCRIPTIVE',
        prompt: q.prompt.trim(),
        options: q.marks === 1 ? q.options.slice(0, 4) : [],
        correctAnswer: q.correctAnswer.trim(),
        explanation: String(q.explanation || '').trim(),
        rubric: String(q.rubric || '').trim(),
        topic: String(q.topic || 'General').slice(0, 120),
        unitLabel: String(q.unitLabel || 'General').slice(0, 120),
        difficulty: q.difficulty === 'EASY' || q.difficulty === 'HARD' ? q.difficulty : 'MEDIUM',
      })),
    );

    res.status(201).json({ mockTest: createdTest });
  } catch (error) {
    console.error('Mock generation error:', error);
    res.status(502).json({ error: formatGeminiError(error) });
  }
});

// Start (or resume) an examination session
router.post('/tests/:testId/start', async (req: AuthenticatedRequest, res) => {
  try {
    const testId = Number(req.params.testId);
    if (!Number.isInteger(testId) || testId <= 0) {
      res.status(400).json({ error: 'Invalid test ID.' });
      return;
    }

    const [test] = await db.select().from(mockTests).where(eq(mockTests.id, testId)).limit(1);
    if (!test) {
      res.status(404).json({ error: 'Mock examination not found.' });
      return;
    }
    if (test.status !== 'PUBLISHED' && req.authUser?.role !== 'ADMIN') {
      res.status(403).json({ error: 'This examination is not published.' });
      return;
    }

    // Resume existing in-progress session if not expired
    const [existing] = await db
      .select()
      .from(examinationSessions)
      .where(
        and(
          eq(examinationSessions.mockTestId, testId),
          eq(examinationSessions.studentId, req.authUser!.id),
          eq(examinationSessions.status, 'IN_PROGRESS'),
        ),
      )
      .limit(1);

    if (existing) {
      if (existing.expiresAt.getTime() <= Date.now()) {
        await finalizeAndEvaluateSession(existing.id, 'AUTO_SUBMITTED');
      } else {
        res.json({ session: existing });
        return;
      }
    }

    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + test.durationMinutes * 60 * 1000);

    const [session] = await db
      .insert(examinationSessions)
      .values({
        mockTestId: test.id,
        studentId: req.authUser!.id,
        status: 'IN_PROGRESS',
        startedAt,
        expiresAt,
        currentQuestionIndex: 0,
      })
      .returning();

    res.status(201).json({ session });
  } catch (error) {
    console.error('Start exam session error:', error);
    res.status(500).json({ error: 'Could not start examination session.' });
  }
});

// Get session payload (never exposes answer keys while IN_PROGRESS)
router.get('/sessions/:sessionId', async (req: AuthenticatedRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const [session] = await db
      .select()
      .from(examinationSessions)
      .where(eq(examinationSessions.id, sessionId))
      .limit(1);

    if (!session) {
      res.status(404).json({ error: 'Examination session not found.' });
      return;
    }
    if (session.studentId !== req.authUser!.id && req.authUser!.role !== 'ADMIN') {
      res.status(403).json({ error: 'You cannot access another student’s examination session.' });
      return;
    }

    // Auto-submit if expired on server clock
    if (session.status === 'IN_PROGRESS' && session.expiresAt.getTime() <= Date.now()) {
      await finalizeAndEvaluateSession(session.id, 'AUTO_SUBMITTED');
      res.json({ status: 'AUTO_SUBMITTED', redirectedToResults: true, sessionId: session.id });
      return;
    }

    const [test] = await db
      .select({
        id: mockTests.id,
        title: mockTests.title,
        subjectId: mockTests.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        totalQuestions: mockTests.totalQuestions,
        maxMarks: mockTests.maxMarks,
        durationMinutes: mockTests.durationMinutes,
        selectedSections: mockTests.selectedSections,
      })
      .from(mockTests)
      .innerJoin(subjects, eq(mockTests.subjectId, subjects.id))
      .where(eq(mockTests.id, session.mockTestId))
      .limit(1);

    // Strip answer keys & rubrics while exam is active
    const questions = await db
      .select({
        id: testQuestions.id,
        orderIndex: testQuestions.orderIndex,
        marks: testQuestions.marks,
        questionType: testQuestions.questionType,
        prompt: testQuestions.prompt,
        options: testQuestions.options,
        topic: testQuestions.topic,
        unitLabel: testQuestions.unitLabel,
        difficulty: testQuestions.difficulty,
      })
      .from(testQuestions)
      .where(eq(testQuestions.mockTestId, session.mockTestId))
      .orderBy(testQuestions.orderIndex);

    const answers = await db
      .select({
        testQuestionId: studentAnswers.testQuestionId,
        selectedOption: studentAnswers.selectedOption,
        descriptiveText: studentAnswers.descriptiveText,
        isMarkedForReview: studentAnswers.isMarkedForReview,
        savedAt: studentAnswers.savedAt,
      })
      .from(studentAnswers)
      .where(eq(studentAnswers.sessionId, session.id));

    res.json({
      session,
      test,
      questions,
      answers,
      serverNow: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Get session error:', error);
    res.status(500).json({ error: 'Unable to load examination session.' });
  }
});

// Save a single answer automatically
const saveAnswerSchema = z.object({
  testQuestionId: z.number().int().positive(),
  selectedOption: z.string().max(1000).nullable().optional(),
  descriptiveText: z.string().max(12000).nullable().optional(),
  isMarkedForReview: z.boolean().optional(),
  currentQuestionIndex: z.number().int().min(0).optional(),
});

router.put('/sessions/:sessionId/answer', async (req: AuthenticatedRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const parsed = saveAnswerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid answer payload.' });
      return;
    }

    const [session] = await db
      .select()
      .from(examinationSessions)
      .where(eq(examinationSessions.id, sessionId))
      .limit(1);

    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.studentId !== req.authUser!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (session.status !== 'IN_PROGRESS') {
      res.status(409).json({ error: 'Examination has already been submitted.' });
      return;
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      await finalizeAndEvaluateSession(session.id, 'AUTO_SUBMITTED');
      res.status(409).json({ error: 'Time has expired. Your examination has been auto-submitted.', autoSubmitted: true });
      return;
    }

    const [question] = await db
      .select({ id: testQuestions.id, marks: testQuestions.marks, mockTestId: testQuestions.mockTestId })
      .from(testQuestions)
      .where(eq(testQuestions.id, parsed.data.testQuestionId))
      .limit(1);

    if (!question || question.mockTestId !== session.mockTestId) {
      res.status(400).json({ error: 'Question does not belong to this examination.' });
      return;
    }

    const [saved] = await db
      .insert(studentAnswers)
      .values({
        sessionId,
        testQuestionId: question.id,
        selectedOption: parsed.data.selectedOption ?? null,
        descriptiveText: parsed.data.descriptiveText ?? null,
        isMarkedForReview: parsed.data.isMarkedForReview ?? false,
        maxMarks: question.marks,
        savedAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [studentAnswers.sessionId, studentAnswers.testQuestionId],
        set: {
          selectedOption: parsed.data.selectedOption ?? null,
          descriptiveText: parsed.data.descriptiveText ?? null,
          isMarkedForReview: parsed.data.isMarkedForReview ?? false,
          savedAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (parsed.data.currentQuestionIndex !== undefined) {
      await db
        .update(examinationSessions)
        .set({ currentQuestionIndex: parsed.data.currentQuestionIndex, updatedAt: new Date() })
        .where(eq(examinationSessions.id, sessionId));
    }

    res.json({ answer: saved, savedAt: saved.savedAt });
  } catch (error) {
    console.error('Save answer error:', error);
    res.status(500).json({ error: 'Failed to save answer.' });
  }
});

// Submit examination
router.post('/sessions/:sessionId/submit', async (req: AuthenticatedRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const [session] = await db
      .select()
      .from(examinationSessions)
      .where(eq(examinationSessions.id, sessionId))
      .limit(1);

    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.studentId !== req.authUser!.id && req.authUser!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const reason =
      req.body?.autoSubmit === true || session.expiresAt.getTime() <= Date.now()
        ? 'AUTO_SUBMITTED'
        : 'SUBMITTED';

    const result = await finalizeAndEvaluateSession(sessionId, reason);
    res.json({ result });
  } catch (error) {
    console.error('Submit exam error:', error);
    res.status(500).json({ error: 'Failed to submit examination.' });
  }
});

// List student's own active & completed sessions
router.get('/history', async (req: AuthenticatedRequest, res) => {
  try {
    const active = await db
      .select({
        sessionId: examinationSessions.id,
        mockTestId: mockTests.id,
        testTitle: mockTests.title,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        maxMarks: mockTests.maxMarks,
        totalQuestions: mockTests.totalQuestions,
        expiresAt: examinationSessions.expiresAt,
        startedAt: examinationSessions.startedAt,
      })
      .from(examinationSessions)
      .innerJoin(mockTests, eq(examinationSessions.mockTestId, mockTests.id))
      .innerJoin(subjects, eq(mockTests.subjectId, subjects.id))
      .where(
        and(
          eq(examinationSessions.studentId, req.authUser!.id),
          eq(examinationSessions.status, 'IN_PROGRESS'),
        ),
      )
      .orderBy(desc(examinationSessions.startedAt));

    const completed = await db
      .select({
        resultId: results.id,
        sessionId: results.sessionId,
        mockTestId: results.mockTestId,
        testTitle: mockTests.title,
        subjectId: subjects.id,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        obtainedMarks: results.obtainedMarks,
        maxMarks: results.maxMarks,
        percentage: results.percentage,
        correctCount: results.correctCount,
        incorrectCount: results.incorrectCount,
        unansweredCount: results.unansweredCount,
        timeTakenSeconds: results.timeTakenSeconds,
        hasAiEstimatedMarks: results.hasAiEstimatedMarks,
        createdAt: results.createdAt,
      })
      .from(results)
      .innerJoin(mockTests, eq(results.mockTestId, mockTests.id))
      .innerJoin(subjects, eq(results.subjectId, subjects.id))
      .where(eq(results.studentId, req.authUser!.id))
      .orderBy(desc(results.createdAt));

    res.json({ activeSessions: active, completedResults: completed });
  } catch (error) {
    console.error('Exam history error:', error);
    res.status(500).json({ error: 'Unable to load examination history.' });
  }
});

// Fetch detailed result review (strict ownership enforcement)
router.get('/results/:sessionId', async (req: AuthenticatedRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const [resultRow] = await db
      .select({
        id: results.id,
        sessionId: results.sessionId,
        mockTestId: results.mockTestId,
        studentId: results.studentId,
        studentName: users.fullName,
        subjectId: results.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        testTitle: mockTests.title,
        obtainedMarks: results.obtainedMarks,
        maxMarks: results.maxMarks,
        percentage: results.percentage,
        correctCount: results.correctCount,
        incorrectCount: results.incorrectCount,
        unansweredCount: results.unansweredCount,
        timeTakenSeconds: results.timeTakenSeconds,
        sectionBreakdown: results.sectionBreakdown,
        hasAiEstimatedMarks: results.hasAiEstimatedMarks,
        aiEvaluationNote: results.aiEvaluationNote,
        createdAt: results.createdAt,
      })
      .from(results)
      .innerJoin(users, eq(results.studentId, users.id))
      .innerJoin(subjects, eq(results.subjectId, subjects.id))
      .innerJoin(mockTests, eq(results.mockTestId, mockTests.id))
      .where(eq(results.sessionId, sessionId))
      .limit(1);

    if (!resultRow) {
      res.status(404).json({ error: 'Examination result not found.' });
      return;
    }
    if (resultRow.studentId !== req.authUser!.id && req.authUser!.role !== 'ADMIN') {
      res.status(403).json({ error: 'You cannot view another student’s result.' });
      return;
    }

    const questions = await db
      .select()
      .from(testQuestions)
      .where(eq(testQuestions.mockTestId, resultRow.mockTestId))
      .orderBy(testQuestions.orderIndex);

    const answers = await db
      .select()
      .from(studentAnswers)
      .where(eq(studentAnswers.sessionId, sessionId));

    const answerMap = new Map(answers.map((a) => [a.testQuestionId, a]));

    const review = questions.map((q) => {
      const a = answerMap.get(q.id);
      return {
        id: q.id,
        orderIndex: q.orderIndex,
        marks: q.marks,
        questionType: q.questionType,
        prompt: q.prompt,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        rubric: q.rubric,
        topic: q.topic,
        unitLabel: q.unitLabel,
        difficulty: q.difficulty,
        selectedOption: a?.selectedOption ?? null,
        descriptiveText: a?.descriptiveText ?? null,
        marksAwarded: Number(a?.marksAwarded ?? 0),
        isCorrect: a?.isCorrect ?? null,
        isAiEstimated: a?.isAiEstimated ?? false,
        evaluationFeedback: a?.evaluationFeedback ?? '',
      };
    });

    res.json({ result: resultRow, review });
  } catch (error) {
    console.error('Get result error:', error);
    res.status(500).json({ error: 'Unable to load examination results.' });
  }
});

export default router;
