import { Router } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  aiConversationHistory,
  examinationSessions,
  subjects,
} from '../db/schema.ts';
import { formatGeminiError, GEMINI_FAST_MODEL, getGeminiClient, runWithRetry } from '../lib/gemini.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  subjectId: z.number().int().positive().nullable().optional(),
  activeSessionId: z.number().int().positive().nullable().optional(),
});

router.get('/history', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiConversationHistory)
      .where(eq(aiConversationHistory.studentId, req.authUser!.id))
      .orderBy(asc(aiConversationHistory.id))
      .limit(60);

    res.json({ history: rows });
  } catch (error) {
    console.error('Assistant history error:', error);
    res.status(500).json({ error: 'Unable to load chat history.' });
  }
});

router.post('/chat', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message.' });
      return;
    }

    const studentId = req.authUser!.id;
    const { message, subjectId, activeSessionId } = parsed.data;

    // Check if the student currently has an active in-progress examination
    const [activeSession] = activeSessionId
      ? await db
          .select({ id: examinationSessions.id, status: examinationSessions.status })
          .from(examinationSessions)
          .where(
            and(
              eq(examinationSessions.id, activeSessionId),
              eq(examinationSessions.studentId, studentId),
              eq(examinationSessions.status, 'IN_PROGRESS'),
            ),
          )
          .limit(1)
      : await db
          .select({ id: examinationSessions.id, status: examinationSessions.status })
          .from(examinationSessions)
          .where(
            and(
              eq(examinationSessions.studentId, studentId),
              eq(examinationSessions.status, 'IN_PROGRESS'),
            ),
          )
          .limit(1);

    await db.insert(aiConversationHistory).values({
      studentId,
      subjectId: subjectId ?? null,
      sessionId: activeSession?.id ?? null,
      role: 'user',
      message,
      blockedForExamIntegrity: false,
    });

    // Strict exam integrity safeguard during active examination
    if (activeSession) {
      const refusal =
        'You currently have an examination in progress. To preserve academic integrity, the Study Assistant cannot solve questions, provide hints, or reveal answers until your examination is submitted. You may return here afterward to review concepts and explanations.';

      const [savedRefusal] = await db
        .insert(aiConversationHistory)
        .values({
          studentId,
          subjectId: subjectId ?? null,
          sessionId: activeSession.id,
          role: 'assistant',
          message: refusal,
          blockedForExamIntegrity: true,
        })
        .returning();

      res.json({ reply: savedRefusal.message, blockedForExamIntegrity: true });
      return;
    }

    let subjectContext = '';
    if (subjectId) {
      const [subj] = await db
        .select({ name: subjects.name, code: subjects.code, description: subjects.description })
        .from(subjects)
        .where(eq(subjects.id, subjectId))
        .limit(1);
      if (subj) {
        subjectContext = `Active subject context: ${subj.name} (${subj.code}). ${subj.description}`;
      }
    }

    const recentHistory = await db
      .select({ role: aiConversationHistory.role, message: aiConversationHistory.message })
      .from(aiConversationHistory)
      .where(eq(aiConversationHistory.studentId, studentId))
      .orderBy(asc(aiConversationHistory.id))
      .limit(16);

    const historyTranscript = recentHistory
      .map((h) => `${h.role === 'user' ? 'Student' : 'Tutor'}: ${h.message}`)
      .join('\n');

    const ai = getGeminiClient();
    const interaction = await runWithRetry(
      () =>
        ai.interactions.create({
          model: GEMINI_FAST_MODEL,
          system_instruction:
            `You are the LEVEL UP academic study tutor. Help students understand concepts clearly with concise examples, summaries, and practical study suggestions. Use calm, encouraging academic language. Do not invent fake exam scores. ${subjectContext}`,
          input: `Recent conversation:\n${historyTranscript}\n\nRespond to the student's latest message clearly and concisely.`,
          store: false,
        }),
      2,
      25000,
    );

    const replyText = interaction.output_text?.trim() || 'I could not formulate a response right now. Please try rephrasing your question.';

    const [savedReply] = await db
      .insert(aiConversationHistory)
      .values({
        studentId,
        subjectId: subjectId ?? null,
        sessionId: null,
        role: 'assistant',
        message: replyText,
        blockedForExamIntegrity: false,
      })
      .returning();

    res.json({ reply: savedReply.message, blockedForExamIntegrity: false });
  } catch (error) {
    console.error('Assistant chat error:', error);
    res.status(502).json({ error: formatGeminiError(error) });
  }
});

router.delete('/history', async (req: AuthenticatedRequest, res) => {
  try {
    await db
      .delete(aiConversationHistory)
      .where(eq(aiConversationHistory.studentId, req.authUser!.id));
    res.json({ message: 'Conversation cleared.' });
  } catch (error) {
    console.error('Clear assistant history error:', error);
    res.status(500).json({ error: 'Could not clear history.' });
  }
});

export default router;
