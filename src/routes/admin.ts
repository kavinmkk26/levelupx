import { Router } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  examinationSessions,
  mockTests,
  questionBank,
  results,
  subjects,
  users,
} from '../db/schema.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireAdmin);

// Admin dashboard KPIs and reports
router.get('/reports', async (_req, res) => {
  try {
    const [{ totalStudents }] = await db
      .select({ totalStudents: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'STUDENT'));

    const [{ activeStudents }] = await db
      .select({ activeStudents: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), eq(users.isActive, true)));

    const [{ totalExams }] = await db
      .select({ totalExams: sql<number>`count(*)::int` })
      .from(results);

    const [{ avgPct }] = await db
      .select({ avgPct: sql<string>`COALESCE(AVG(percentage), 0)::text` })
      .from(results);

    const [{ questionCount }] = await db
      .select({ questionCount: sql<number>`count(*)::int` })
      .from(questionBank);

    const subjectStats = await db
      .select({
        subjectId: subjects.id,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        attempts: sql<number>`COUNT(${results.id})::int`,
        averagePercentage: sql<string>`COALESCE(ROUND(AVG(${results.percentage})::numeric, 1), 0)::text`,
      })
      .from(subjects)
      .leftJoin(results, eq(results.subjectId, subjects.id))
      .groupBy(subjects.id, subjects.name, subjects.code)
      .orderBy(subjects.name);

    const recentActivity = await db
      .select({
        resultId: results.id,
        sessionId: results.sessionId,
        studentName: users.fullName,
        subjectName: subjects.name,
        testTitle: mockTests.title,
        obtainedMarks: results.obtainedMarks,
        maxMarks: results.maxMarks,
        percentage: results.percentage,
        createdAt: results.createdAt,
      })
      .from(results)
      .innerJoin(users, eq(results.studentId, users.id))
      .innerJoin(subjects, eq(results.subjectId, subjects.id))
      .innerJoin(mockTests, eq(results.mockTestId, mockTests.id))
      .orderBy(desc(results.createdAt))
      .limit(15);

    res.json({
      kpis: {
        totalStudents,
        activeStudents,
        totalExams,
        averagePerformance: Math.round(Number(avgPct) * 10) / 10,
        questionBankCount: questionCount,
      },
      subjectStats: subjectStats.map((s) => ({
        ...s,
        averagePercentage: Number(s.averagePercentage),
      })),
      recentActivity,
    });
  } catch (error) {
    console.error('Admin reports error:', error);
    res.status(500).json({ error: 'Unable to load administrative reports.' });
  }
});

// Student management
router.get('/students', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = q
      ? await db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            username: users.username,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(
            and(
              eq(users.role, 'STUDENT'),
              or(
                ilike(users.fullName, `%${q}%`),
                ilike(users.email, `%${q}%`),
                ilike(users.username, `%${q}%`),
              ),
            ),
          )
          .orderBy(desc(users.createdAt))
      : await db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            username: users.username,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(eq(users.role, 'STUDENT'))
          .orderBy(desc(users.createdAt));

    const enriched = await Promise.all(
      rows.map(async (s) => {
        const [{ examCount, avgPct }] = await db
          .select({
            examCount: sql<number>`count(*)::int`,
            avgPct: sql<string>`COALESCE(ROUND(AVG(percentage)::numeric, 1), 0)::text`,
          })
          .from(results)
          .where(eq(results.studentId, s.id));
        return {
          ...s,
          examCount,
          averagePercentage: Number(avgPct),
        };
      }),
    );

    res.json({ students: enriched });
  } catch (error) {
    console.error('List students error:', error);
    res.status(500).json({ error: 'Unable to load students.' });
  }
});

router.get('/students/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const [student] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        username: users.username,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'STUDENT')))
      .limit(1);

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const history = await db
      .select({
        resultId: results.id,
        sessionId: results.sessionId,
        testTitle: mockTests.title,
        subjectName: subjects.name,
        obtainedMarks: results.obtainedMarks,
        maxMarks: results.maxMarks,
        percentage: results.percentage,
        createdAt: results.createdAt,
      })
      .from(results)
      .innerJoin(mockTests, eq(results.mockTestId, mockTests.id))
      .innerJoin(subjects, eq(results.subjectId, subjects.id))
      .where(eq(results.studentId, id))
      .orderBy(desc(results.createdAt));

    res.json({ student, history });
  } catch (error) {
    console.error('Student detail error:', error);
    res.status(500).json({ error: 'Unable to load student profile.' });
  }
});

router.patch('/students/:id/status', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const isActive = Boolean(req.body?.isActive);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.role, 'STUDENT')))
      .returning({
        id: users.id,
        fullName: users.fullName,
        isActive: users.isActive,
      });

    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json({ student: updated });
  } catch (error) {
    console.error('Toggle student status error:', error);
    res.status(500).json({ error: 'Could not update student status.' });
  }
});

// Question Bank CRUD
const qBankSchema = z.object({
  subjectId: z.number().int().positive(),
  prompt: z.string().trim().min(5).max(4000),
  marks: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5)]),
  questionType: z.enum(['MCQ', 'DESCRIPTIVE']),
  options: z.array(z.string()).max(6).optional().default([]),
  correctAnswer: z.string().trim().min(1).max(4000),
  explanation: z.string().max(4000).optional().default(''),
  rubric: z.string().max(2000).optional().default(''),
  topic: z.string().trim().min(1).max(120).optional().default('General'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional().default('MEDIUM'),
});

router.get('/question-bank', async (req, res) => {
  try {
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
    const marks = req.query.marks ? Number(req.query.marks) : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions = [];
    if (subjectId && Number.isInteger(subjectId)) conditions.push(eq(questionBank.subjectId, subjectId));
    if (marks && [1, 2, 3, 5].includes(marks)) conditions.push(eq(questionBank.marks, marks));
    if (q) conditions.push(or(ilike(questionBank.prompt, `%${q}%`), ilike(questionBank.topic, `%${q}%`)));

    const baseQuery = db
      .select({
        id: questionBank.id,
        subjectId: questionBank.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        prompt: questionBank.prompt,
        marks: questionBank.marks,
        questionType: questionBank.questionType,
        options: questionBank.options,
        correctAnswer: questionBank.correctAnswer,
        explanation: questionBank.explanation,
        rubric: questionBank.rubric,
        topic: questionBank.topic,
        difficulty: questionBank.difficulty,
        isApproved: questionBank.isApproved,
        createdAt: questionBank.createdAt,
      })
      .from(questionBank)
      .innerJoin(subjects, eq(questionBank.subjectId, subjects.id));

    const rows =
      conditions.length > 0
        ? await baseQuery.where(and(...conditions)).orderBy(desc(questionBank.createdAt)).limit(200)
        : await baseQuery.orderBy(desc(questionBank.createdAt)).limit(200);

    res.json({ questions: rows });
  } catch (error) {
    console.error('List question bank error:', error);
    res.status(500).json({ error: 'Unable to load question bank.' });
  }
});

router.post('/question-bank', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = qBankSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid question data.' });
      return;
    }

    const [created] = await db
      .insert(questionBank)
      .values({
        ...parsed.data,
        isApproved: true,
        createdById: req.authUser?.id ?? null,
      })
      .returning();

    res.status(201).json({ question: created });
  } catch (error) {
    console.error('Create question bank error:', error);
    res.status(500).json({ error: 'Could not add question.' });
  }
});

router.put('/question-bank/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }

    const parsed = qBankSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update data.' });
      return;
    }

    const [updated] = await db
      .update(questionBank)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(questionBank.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    res.json({ question: updated });
  } catch (error) {
    console.error('Update question bank error:', error);
    res.status(500).json({ error: 'Could not update question.' });
  }
});

router.delete('/question-bank/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    await db.delete(questionBank).where(eq(questionBank.id, id));
    res.json({ message: 'Question deleted.' });
  } catch (error) {
    console.error('Delete question bank error:', error);
    res.status(500).json({ error: 'Could not delete question.' });
  }
});

// Mock test publish / reject / delete
router.patch('/mock-tests/:id/status', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(id) || !['DRAFT', 'PUBLISHED', 'REJECTED'].includes(status)) {
      res.status(400).json({ error: 'Invalid test ID or status.' });
      return;
    }

    const [updated] = await db
      .update(mockTests)
      .set({ status, updatedAt: new Date() })
      .where(eq(mockTests.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Mock test not found.' });
      return;
    }
    res.json({ mockTest: updated });
  } catch (error) {
    console.error('Update mock test status error:', error);
    res.status(500).json({ error: 'Could not update mock test status.' });
  }
});

router.delete('/mock-tests/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid test ID.' });
      return;
    }
    const [{ sessionCount }] = await db
      .select({ sessionCount: sql<number>`count(*)::int` })
      .from(examinationSessions)
      .where(eq(examinationSessions.mockTestId, id));

    if (sessionCount > 0) {
      res.status(409).json({
        error: 'Cannot delete a mock test that students have already attempted. Set status to Rejected instead.',
      });
      return;
    }

    await db.delete(mockTests).where(eq(mockTests.id, id));
    res.json({ message: 'Mock test deleted.' });
  } catch (error) {
    console.error('Delete mock test error:', error);
    res.status(500).json({ error: 'Could not delete mock test.' });
  }
});

export default router;
