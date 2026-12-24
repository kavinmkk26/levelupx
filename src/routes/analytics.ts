import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { mockTests, results, studentProgress, subjects } from '../db/schema.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  try {
    const studentId = req.authUser!.id;

    const allResults = await db
      .select({
        id: results.id,
        sessionId: results.sessionId,
        mockTestId: results.mockTestId,
        testTitle: mockTests.title,
        subjectId: results.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        obtainedMarks: results.obtainedMarks,
        maxMarks: results.maxMarks,
        percentage: results.percentage,
        correctCount: results.correctCount,
        incorrectCount: results.incorrectCount,
        unansweredCount: results.unansweredCount,
        timeTakenSeconds: results.timeTakenSeconds,
        createdAt: results.createdAt,
      })
      .from(results)
      .innerJoin(mockTests, eq(results.mockTestId, mockTests.id))
      .innerJoin(subjects, eq(results.subjectId, subjects.id))
      .where(eq(results.studentId, studentId))
      .orderBy(desc(results.createdAt));

    const progressRows = await db
      .select({
        subjectId: studentProgress.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        totalTests: studentProgress.totalTests,
        averagePercentage: studentProgress.averagePercentage,
        highestMarks: studentProgress.highestMarks,
        totalCorrect: studentProgress.totalCorrect,
        totalAttempted: studentProgress.totalAttempted,
        strongTopics: studentProgress.strongTopics,
        weakTopics: studentProgress.weakTopics,
      })
      .from(studentProgress)
      .innerJoin(subjects, eq(studentProgress.subjectId, subjects.id))
      .where(eq(studentProgress.studentId, studentId));

    const totalExams = allResults.length;
    const averageMarks =
      totalExams > 0
        ? allResults.reduce((acc, r) => acc + Number(r.obtainedMarks), 0) / totalExams
        : 0;
    const highestMarks =
      totalExams > 0 ? Math.max(...allResults.map((r) => Number(r.obtainedMarks))) : 0;
    const overallPercentage =
      totalExams > 0
        ? allResults.reduce((acc, r) => acc + Number(r.percentage), 0) / totalExams
        : 0;

    const totalCorrect = allResults.reduce((acc, r) => acc + r.correctCount, 0);
    const totalAttempted = allResults.reduce(
      (acc, r) => acc + r.correctCount + r.incorrectCount,
      0,
    );
    const accuracyPercentage = totalAttempted > 0 ? (totalCorrect / totalAttempted) * 100 : 0;

    // Weekly activity over last 7 days
    const weeklyMap = new Map<string, { day: string; tests: number; avgPct: number; sumPct: number }>();
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      weeklyMap.set(key, { day: label, tests: 0, avgPct: 0, sumPct: 0 });
    }

    for (const r of allResults) {
      const key = new Date(r.createdAt).toISOString().slice(0, 10);
      const entry = weeklyMap.get(key);
      if (entry) {
        entry.tests += 1;
        entry.sumPct += Number(r.percentage);
        entry.avgPct = Math.round((entry.sumPct / entry.tests) * 10) / 10;
      }
    }

    // Score trend (chronological last 12 tests)
    const scoreTrend = [...allResults]
      .slice(0, 12)
      .reverse()
      .map((r, i) => ({
        label: `T${i + 1}`,
        title: r.testTitle,
        percentage: Number(r.percentage),
        marks: Number(r.obtainedMarks),
        maxMarks: r.maxMarks,
        date: new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }));

    // Monthly trend
    const monthlyMap = new Map<string, { month: string; tests: number; sumPct: number; avgPct: number }>();
    for (const r of [...allResults].reverse()) {
      const d = new Date(r.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const entry = monthlyMap.get(key) ?? { month: label, tests: 0, sumPct: 0, avgPct: 0 };
      entry.tests += 1;
      entry.sumPct += Number(r.percentage);
      entry.avgPct = Math.round((entry.sumPct / entry.tests) * 10) / 10;
      monthlyMap.set(key, entry);
    }

    const strongTopics = Array.from(new Set(progressRows.flatMap((p) => p.strongTopics ?? []))).slice(0, 8);
    const weakTopics = Array.from(new Set(progressRows.flatMap((p) => p.weakTopics ?? []))).slice(0, 8);

    res.json({
      summary: {
        totalExams,
        averageMarks: Math.round(averageMarks * 10) / 10,
        highestMarks: Math.round(highestMarks * 10) / 10,
        overallPercentage: Math.round(overallPercentage * 10) / 10,
        accuracyPercentage: Math.round(accuracyPercentage * 10) / 10,
      },
      strongTopics,
      weakTopics,
      subjectPerformance: progressRows.map((p) => ({
        subjectId: p.subjectId,
        subjectName: p.subjectName,
        subjectCode: p.subjectCode,
        totalTests: p.totalTests,
        averagePercentage: Number(p.averagePercentage),
        highestMarks: Number(p.highestMarks),
        accuracy:
          p.totalAttempted > 0
            ? Math.round((p.totalCorrect / p.totalAttempted) * 1000) / 10
            : 0,
      })),
      weeklyActivity: Array.from(weeklyMap.values()),
      monthlyPerformance: Array.from(monthlyMap.values()),
      scoreTrend,
      recentExams: allResults.slice(0, 6),
      allExams: allResults,
    });
  } catch (error) {
    console.error('Analytics dashboard error:', error);
    res.status(500).json({ error: 'Unable to load performance analytics.' });
  }
});

export default router;
