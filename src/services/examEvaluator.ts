import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  examinationSessions,
  mockTests,
  results,
  studentAnswers,
  studentProgress,
  testQuestions,
  type SectionResultBreakdown,
} from '../db/schema.ts';
import { extractJsonText, GEMINI_FAST_MODEL, getGeminiClient, runWithRetry } from '../lib/gemini.ts';
import { OFFICIAL_BLUEPRINT } from '../shared/blueprint.ts';

interface DescriptiveEvalItem {
  questionId: number;
  marksAwarded: number;
  feedback: string;
}

export async function finalizeAndEvaluateSession(
  sessionId: number,
  reason: 'SUBMITTED' | 'AUTO_SUBMITTED',
) {
  const [session] = await db
    .select()
    .from(examinationSessions)
    .where(eq(examinationSessions.id, sessionId))
    .limit(1);

  if (!session) {
    throw new Error('Examination session not found.');
  }

  // Return existing result if already finalized (idempotent)
  const [existingResult] = await db
    .select()
    .from(results)
    .where(eq(results.sessionId, sessionId))
    .limit(1);

  if (existingResult) {
    return existingResult;
  }

  const [mockTest] = await db
    .select()
    .from(mockTests)
    .where(eq(mockTests.id, session.mockTestId))
    .limit(1);

  if (!mockTest) {
    throw new Error('Associated mock test not found.');
  }

  const questions = await db
    .select()
    .from(testQuestions)
    .where(eq(testQuestions.mockTestId, mockTest.id));

  const savedAnswers = await db
    .select()
    .from(studentAnswers)
    .where(eq(studentAnswers.sessionId, sessionId));

  const answerMap = new Map(savedAnswers.map((a) => [a.testQuestionId, a]));

  const descriptiveToGrade: Array<{
    questionId: number;
    marks: number;
    prompt: string;
    rubric: string;
    modelAnswer: string;
    studentAnswer: string;
  }> = [];

  for (const q of questions) {
    const ans = answerMap.get(q.id);
    if (q.questionType === 'DESCRIPTIVE' && ans?.descriptiveText?.trim()) {
      descriptiveToGrade.push({
        questionId: q.id,
        marks: q.marks,
        prompt: q.prompt,
        rubric: q.rubric || 'Award marks proportionally for accurate key concepts, clarity, and completeness.',
        modelAnswer: q.correctAnswer,
        studentAnswer: ans.descriptiveText.trim(),
      });
    }
  }

  // Optional Gemini-assisted descriptive grading (strictly labeled AI-estimated)
  const aiGrades = new Map<number, DescriptiveEvalItem>();
  let aiEvaluationNote: string | null = null;
  let hasAiEstimatedMarks = false;

  if (descriptiveToGrade.length > 0) {
    try {
      const ai = getGeminiClient();
      const interaction = await runWithRetry(
        () =>
          ai.interactions.create({
            model: GEMINI_FAST_MODEL,
            system_instruction:
              'You are an academic examiner grading descriptive answers strictly against the provided marking rubric and model answer. Award fair marks between 0 and max marks (increments of 0.5 allowed). Provide concise, constructive feedback explaining what earned credit and what was missed.',
            input: JSON.stringify(descriptiveToGrade),
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  evaluations: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        questionId: { type: 'integer' },
                        marksAwarded: { type: 'number' },
                        feedback: { type: 'string' },
                      },
                      required: ['questionId', 'marksAwarded', 'feedback'],
                    },
                  },
                },
                required: ['evaluations'],
              },
            },
          }),
        2,
        45000,
      );

      const parsed = JSON.parse(extractJsonText(interaction.output_text)) as {
        evaluations: DescriptiveEvalItem[];
      };

      for (const item of parsed.evaluations ?? []) {
        const qMeta = descriptiveToGrade.find((d) => d.questionId === item.questionId);
        if (!qMeta) continue;
        const clamped = Math.max(0, Math.min(qMeta.marks, Math.round(item.marksAwarded * 2) / 2));
        aiGrades.set(item.questionId, {
          questionId: item.questionId,
          marksAwarded: clamped,
          feedback: String(item.feedback || '').slice(0, 600),
        });
      }
      if (aiGrades.size > 0) {
        hasAiEstimatedMarks = true;
        aiEvaluationNote = 'Descriptive question marks are AI-estimated using the examination marking rubric.';
      }
    } catch (error) {
      console.error('Gemini descriptive grading skipped:', error);
      aiEvaluationNote =
        'Objective questions were graded automatically. AI evaluation for descriptive answers was unavailable at submission time.';
    }
  }

  let obtainedMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  const sectionBuckets = new Map<number, SectionResultBreakdown>();
  for (const s of OFFICIAL_BLUEPRINT) {
    if (mockTest.selectedSections.includes(s.marks)) {
      sectionBuckets.set(s.marks, {
        marks: s.marks,
        label: `${s.marks} Mark${s.marks > 1 ? 's' : ''}`,
        questionCount: 0,
        attemptedCount: 0,
        correctCount: 0,
        obtainedMarks: 0,
        maxMarks: 0,
      });
    }
  }

  const topicStats = new Map<string, { earned: number; max: number }>();

  for (const q of questions) {
    const ans = answerMap.get(q.id);
    const bucket = sectionBuckets.get(q.marks) ?? {
      marks: q.marks,
      label: `${q.marks} Mark${q.marks > 1 ? 's' : ''}`,
      questionCount: 0,
      attemptedCount: 0,
      correctCount: 0,
      obtainedMarks: 0,
      maxMarks: 0,
    };
    bucket.questionCount += 1;
    bucket.maxMarks += q.marks;

    let awarded = 0;
    let isCorrect: boolean | null = false;
    let isAiEstimated = false;
    let feedback: string | null = null;

    const normalizedTopic = q.topic || 'General';
    const currentTopic = topicStats.get(normalizedTopic) ?? { earned: 0, max: 0 };
    currentTopic.max += q.marks;

    if (q.questionType === 'MCQ') {
      const selected = ans?.selectedOption?.trim() ?? '';
      if (!selected) {
        unansweredCount += 1;
        isCorrect = null;
        feedback = 'Question left unanswered.';
      } else {
        bucket.attemptedCount += 1;
        const normalizedCorrect = q.correctAnswer.trim().toLowerCase();
        const normalizedSelected = selected.toLowerCase();
        const match =
          normalizedSelected === normalizedCorrect ||
          normalizedSelected.startsWith(`${normalizedCorrect})`) ||
          normalizedSelected.startsWith(`${normalizedCorrect}.`) ||
          normalizedCorrect.startsWith(`${normalizedSelected})`);

        if (match) {
          awarded = q.marks;
          isCorrect = true;
          correctCount += 1;
          bucket.correctCount += 1;
          feedback = 'Correct option selected.';
        } else {
          incorrectCount += 1;
          isCorrect = false;
          feedback = 'Incorrect option selected.';
        }
      }
    } else {
      const text = ans?.descriptiveText?.trim() ?? '';
      if (!text) {
        unansweredCount += 1;
        isCorrect = null;
        feedback = 'No written answer submitted.';
      } else {
        bucket.attemptedCount += 1;
        const grade = aiGrades.get(q.id);
        if (grade) {
          awarded = grade.marksAwarded;
          isAiEstimated = true;
          isCorrect = awarded >= q.marks * 0.6;
          if (isCorrect) {
            correctCount += 1;
            bucket.correctCount += 1;
          } else {
            incorrectCount += 1;
          }
          feedback = grade.feedback;
        } else {
          awarded = 0;
          isAiEstimated = false;
          isCorrect = null;
          feedback = 'Pending manual review (AI rubric evaluation unavailable).';
        }
      }
    }

    obtainedMarks += awarded;
    bucket.obtainedMarks = Math.round((bucket.obtainedMarks + awarded) * 100) / 100;
    currentTopic.earned += awarded;
    topicStats.set(normalizedTopic, currentTopic);
    sectionBuckets.set(q.marks, bucket);

    if (ans) {
      await db
        .update(studentAnswers)
        .set({
          marksAwarded: awarded.toFixed(2),
          isCorrect,
          isAiEstimated,
          evaluationFeedback: feedback,
          updatedAt: new Date(),
        })
        .where(eq(studentAnswers.id, ans.id));
    } else {
      await db.insert(studentAnswers).values({
        sessionId,
        testQuestionId: q.id,
        selectedOption: null,
        descriptiveText: null,
        isMarkedForReview: false,
        marksAwarded: '0.00',
        maxMarks: q.marks,
        isCorrect: null,
        isAiEstimated: false,
        evaluationFeedback: 'Question left unanswered.',
      });
    }
  }

  const submittedAt = new Date();
  const timeTakenSeconds = Math.max(
    1,
    Math.min(
      mockTest.durationMinutes * 60,
      Math.floor((submittedAt.getTime() - session.startedAt.getTime()) / 1000),
    ),
  );

  const percentage =
    mockTest.maxMarks > 0 ? Math.round((obtainedMarks / mockTest.maxMarks) * 10000) / 100 : 0;

  await db
    .update(examinationSessions)
    .set({
      status: reason,
      submittedAt,
      timeTakenSeconds,
      updatedAt: submittedAt,
    })
    .where(eq(examinationSessions.id, sessionId));

  const [createdResult] = await db
    .insert(results)
    .values({
      sessionId,
      mockTestId: mockTest.id,
      studentId: session.studentId,
      subjectId: mockTest.subjectId,
      obtainedMarks: obtainedMarks.toFixed(2),
      maxMarks: mockTest.maxMarks,
      percentage: percentage.toFixed(2),
      correctCount,
      incorrectCount,
      unansweredCount,
      timeTakenSeconds,
      sectionBreakdown: Array.from(sectionBuckets.values()).sort((a, b) => a.marks - b.marks),
      hasAiEstimatedMarks,
      aiEvaluationNote,
    })
    .returning();

  // Recompute real student_progress record for this student + subject
  await recomputeStudentProgress(session.studentId, mockTest.subjectId);

  return createdResult;
}

export async function recomputeStudentProgress(studentId: number, subjectId: number) {
  const studentResults = await db
    .select()
    .from(results)
    .where(and(eq(results.studentId, studentId), eq(results.subjectId, subjectId)));

  if (studentResults.length === 0) return;

  const totalTests = studentResults.length;
  const averagePercentage =
    studentResults.reduce((acc, r) => acc + Number(r.percentage), 0) / totalTests;
  const highestMarks = Math.max(...studentResults.map((r) => Number(r.obtainedMarks)));
  const totalCorrect = studentResults.reduce((acc, r) => acc + r.correctCount, 0);
  const totalAttempted = studentResults.reduce(
    (acc, r) => acc + r.correctCount + r.incorrectCount,
    0,
  );

  // Compute real topic strength from graded answers across this subject
  const topicPerf = new Map<string, { earned: number; max: number }>();
  for (const resRow of studentResults) {
    const answers = await db
      .select({
        marksAwarded: studentAnswers.marksAwarded,
        maxMarks: studentAnswers.maxMarks,
        topic: testQuestions.topic,
      })
      .from(studentAnswers)
      .innerJoin(testQuestions, eq(studentAnswers.testQuestionId, testQuestions.id))
      .where(eq(studentAnswers.sessionId, resRow.sessionId));

    for (const a of answers) {
      const t = a.topic || 'General';
      const entry = topicPerf.get(t) ?? { earned: 0, max: 0 };
      entry.earned += Number(a.marksAwarded ?? 0);
      entry.max += a.maxMarks;
      topicPerf.set(t, entry);
    }
  }

  const strongTopics: string[] = [];
  const weakTopics: string[] = [];
  for (const [topic, stat] of topicPerf.entries()) {
    if (stat.max <= 0) continue;
    const ratio = stat.earned / stat.max;
    if (ratio >= 0.7) {
      strongTopics.push(topic);
    } else if (ratio < 0.5) {
      weakTopics.push(topic);
    }
  }

  await db
    .insert(studentProgress)
    .values({
      studentId,
      subjectId,
      totalTests,
      averagePercentage: averagePercentage.toFixed(2),
      highestMarks: highestMarks.toFixed(2),
      totalCorrect,
      totalAttempted,
      strongTopics: strongTopics.slice(0, 6),
      weakTopics: weakTopics.slice(0, 6),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [studentProgress.studentId, studentProgress.subjectId],
      set: {
        totalTests,
        averagePercentage: averagePercentage.toFixed(2),
        highestMarks: highestMarks.toFixed(2),
        totalCorrect,
        totalAttempted,
        strongTopics: strongTopics.slice(0, 6),
        weakTopics: weakTopics.slice(0, 6),
        updatedAt: new Date(),
      },
    });
}
