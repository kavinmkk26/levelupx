import crypto from 'node:crypto';
import { del, get, put } from '@vercel/blob';
import path from 'node:path';
import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  extractedQuestions,
  pyqDocuments,
  questionBank,
  subjects,
  type PYQAnalysisReport,
} from '../db/schema.ts';
import {
  extractJsonText,
  formatGeminiError,
  GEMINI_MODEL,
  getGeminiClient,
  runWithRetry,
} from '../lib/gemini.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.mimetype !== 'application/pdf' || ext !== '.pdf') {
      cb(new Error('Only PDF files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function hasPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

async function readStoredPdf(pathname: string): Promise<Buffer | null> {
  const blob = await get(pathname, { access: 'private' });
  if (!blob) return null;
  return Buffer.from(await new Response(blob.stream).arrayBuffer());
}

router.use(requireAuth, requireAdmin);

router.get('/', async (req, res) => {
  try {
    const subjectIdParam = req.query.subjectId ? Number(req.query.subjectId) : null;
    const rows = subjectIdParam && Number.isInteger(subjectIdParam)
      ? await db
          .select({
            id: pyqDocuments.id,
            subjectId: pyqDocuments.subjectId,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            title: pyqDocuments.title,
            originalFilename: pyqDocuments.originalFilename,
            fileSizeBytes: pyqDocuments.fileSizeBytes,
            academicYear: pyqDocuments.academicYear,
            processingStatus: pyqDocuments.processingStatus,
            errorMessage: pyqDocuments.errorMessage,
            analysisReport: pyqDocuments.analysisReport,
            createdAt: pyqDocuments.createdAt,
          })
          .from(pyqDocuments)
          .innerJoin(subjects, eq(pyqDocuments.subjectId, subjects.id))
          .where(eq(pyqDocuments.subjectId, subjectIdParam))
          .orderBy(desc(pyqDocuments.createdAt))
      : await db
          .select({
            id: pyqDocuments.id,
            subjectId: pyqDocuments.subjectId,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            title: pyqDocuments.title,
            originalFilename: pyqDocuments.originalFilename,
            fileSizeBytes: pyqDocuments.fileSizeBytes,
            academicYear: pyqDocuments.academicYear,
            processingStatus: pyqDocuments.processingStatus,
            errorMessage: pyqDocuments.errorMessage,
            analysisReport: pyqDocuments.analysisReport,
            createdAt: pyqDocuments.createdAt,
          })
          .from(pyqDocuments)
          .innerJoin(subjects, eq(pyqDocuments.subjectId, subjects.id))
          .orderBy(desc(pyqDocuments.createdAt));

    res.json({ documents: rows });
  } catch (error) {
    console.error('List PYQ error:', error);
    res.status(500).json({ error: 'Unable to load PYQ documents.' });
  }
});

router.post('/upload', upload.array('files', 5), async (req: AuthenticatedRequest, res) => {
  const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? [];
  try {
    const subjectId = Number(req.body?.subjectId);
    const academicYear = String(req.body?.academicYear ?? '').trim();
    const titlePrefix = String(req.body?.title ?? '').trim();

    if (!Number.isInteger(subjectId) || subjectId <= 0 || !academicYear) {
      res.status(400).json({ error: 'Subject and academic year are required.' });
      return;
    }

    if (uploadedFiles.length === 0) {
      res.status(400).json({ error: 'Please select one PDF document to upload per request.' });
      return;
    }

    const [subj] = await db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1);
    if (!subj) {
      res.status(404).json({ error: 'Selected subject not found.' });
      return;
    }

    const inserted = [];
    for (const file of uploadedFiles) {
      if (!hasPdfMagicBytes(file.buffer)) continue;

      const storedPath = `pyq/${crypto.randomUUID()}.pdf`;
      await put(storedPath, file.buffer, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/pdf',
      });

      const cleanTitle =
        uploadedFiles.length === 1 && titlePrefix
          ? titlePrefix
          : file.originalname.replace(/\.pdf$/i, '').slice(0, 140);

      const [doc] = await db
        .insert(pyqDocuments)
        .values({
          subjectId,
          uploadedById: req.authUser?.id ?? null,
          title: cleanTitle,
          originalFilename: path.basename(file.originalname).slice(0, 200),
          storedFilename: storedPath,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          academicYear: academicYear.slice(0, 24),
          processingStatus: 'UPLOADED',
        })
        .returning();

      inserted.push(doc);
    }

    if (inserted.length === 0) {
      res.status(400).json({ error: 'No valid PDF files detected. Verify the file header is a genuine PDF.' });
      return;
    }

    res.status(201).json({ documents: inserted });
  } catch (error) {
    console.error('PYQ upload error:', error);
    res.status(500).json({ error: 'Failed to upload PYQ document.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const [doc] = await db.select().from(pyqDocuments).where(eq(pyqDocuments.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    try {
      await del(doc.storedFilename);
    } catch (storageError) {
      console.error('Unable to delete stored PYQ blob:', storageError);
    }

    await db.delete(pyqDocuments).where(eq(pyqDocuments.id, id));
    res.json({ message: 'PYQ document deleted.' });
  } catch (error) {
    console.error('Delete PYQ error:', error);
    res.status(500).json({ error: 'Could not delete document.' });
  }
});

router.post('/:id/analyze', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid document ID.' });
    return;
  }

  try {
    const [doc] = await db.select().from(pyqDocuments).where(eq(pyqDocuments.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'PYQ document not found.' });
      return;
    }

    const pdfBuffer = await readStoredPdf(doc.storedFilename);
    if (!pdfBuffer) {
      res.status(404).json({ error: 'Stored PDF file is missing from cloud storage.' });
      return;
    }

    await db
      .update(pyqDocuments)
      .set({ processingStatus: 'PROCESSING', errorMessage: null, updatedAt: new Date() })
      .where(eq(pyqDocuments.id, id));

    const pdfBase64 = pdfBuffer.toString('base64');
    const ai = getGeminiClient();

    const interaction = await runWithRetry(
      () =>
        ai.interactions.create({
          model: GEMINI_MODEL,
          generation_config: { thinking_level: 'minimal' },
          system_instruction:
            'You are an academic examination paper analyzer. Read all pages of the attached PDF (including scanned or image-based pages). Extract every identifiable exam question with accurate question number, mark value, unit/topic classification, question type (MCQ or DESCRIPTIVE), options if MCQ, correct answer or concise key points, difficulty (EASY, MEDIUM, HARD), concepts, and whether it appears repeated/high-frequency. Also produce a structured analysis report summarizing topic frequency, unit distribution, mark distribution, repeated patterns, important concepts, difficulty distribution, and common question styles.',
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: pdfBase64,
            },
            {
              type: 'text',
              text: `Analyze this previous-year question paper titled "${doc.title}" (${doc.academicYear}) and extract questions plus the full examination pattern analysis report in strict JSON.`,
            },
          ],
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
                      questionNumber: { type: 'string' },
                      prompt: { type: 'string' },
                      marks: { type: 'integer' },
                      questionType: { type: 'string', enum: ['MCQ', 'DESCRIPTIVE'] },
                      options: { type: 'array', items: { type: 'string' } },
                      correctAnswer: { type: 'string' },
                      explanation: { type: 'string' },
                      unitLabel: { type: 'string' },
                      topic: { type: 'string' },
                      difficulty: { type: 'string', enum: ['EASY', 'MEDIUM', 'HARD'] },
                      concepts: { type: 'array', items: { type: 'string' } },
                      isRepeated: { type: 'boolean' },
                    },
                    required: ['questionNumber', 'prompt', 'marks', 'questionType', 'topic', 'difficulty'],
                  },
                },
                analysisReport: {
                  type: 'object',
                  properties: {
                    summary: { type: 'string' },
                    frequentlyAskedTopics: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          topic: { type: 'string' },
                          count: { type: 'integer' },
                          importance: { type: 'string' },
                        },
                        required: ['topic', 'count', 'importance'],
                      },
                    },
                    unitDistribution: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          unit: { type: 'string' },
                          questionCount: { type: 'integer' },
                          totalMarks: { type: 'integer' },
                        },
                        required: ['unit', 'questionCount', 'totalMarks'],
                      },
                    },
                    markDistribution: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          marks: { type: 'integer' },
                          count: { type: 'integer' },
                        },
                        required: ['marks', 'count'],
                      },
                    },
                    repeatedPatterns: { type: 'array', items: { type: 'string' } },
                    importantConcepts: { type: 'array', items: { type: 'string' } },
                    difficultyDistribution: {
                      type: 'object',
                      properties: {
                        EASY: { type: 'integer' },
                        MEDIUM: { type: 'integer' },
                        HARD: { type: 'integer' },
                      },
                      required: ['EASY', 'MEDIUM', 'HARD'],
                    },
                    questionStyles: { type: 'array', items: { type: 'string' } },
                  },
                  required: [
                    'summary',
                    'frequentlyAskedTopics',
                    'unitDistribution',
                    'markDistribution',
                    'repeatedPatterns',
                    'importantConcepts',
                    'difficultyDistribution',
                    'questionStyles',
                  ],
                },
              },
              required: ['questions', 'analysisReport'],
            },
          },
        }),
      2,
      60000,
    );

    const parsed = JSON.parse(extractJsonText(interaction.output_text)) as {
      questions: Array<{
        questionNumber: string;
        prompt: string;
        marks: number;
        questionType: 'MCQ' | 'DESCRIPTIVE';
        options?: string[];
        correctAnswer?: string;
        explanation?: string;
        unitLabel?: string;
        topic: string;
        difficulty: 'EASY' | 'MEDIUM' | 'HARD';
        concepts?: string[];
        isRepeated?: boolean;
      }>;
      analysisReport: PYQAnalysisReport;
    };

    // Clear previous pending extracted entries for re-analysis
    await db.delete(extractedQuestions).where(eq(extractedQuestions.pyqDocumentId, id));

    const validQuestions = (parsed.questions ?? []).filter((q) => q.prompt?.trim() && q.marks > 0);
    if (validQuestions.length > 0) {
      await db.insert(extractedQuestions).values(
        validQuestions.map((q) => ({
          pyqDocumentId: id,
          subjectId: doc.subjectId,
          questionNumber: String(q.questionNumber || '').slice(0, 20),
          prompt: q.prompt.trim(),
          marks: Math.max(1, Math.min(20, Math.round(q.marks))),
          questionType: q.questionType === 'MCQ' ? 'MCQ' : 'DESCRIPTIVE',
          options: Array.isArray(q.options) ? q.options.slice(0, 6) : [],
          correctAnswer: String(q.correctAnswer ?? ''),
          explanation: String(q.explanation ?? ''),
          unitLabel: String(q.unitLabel || 'General').slice(0, 120),
          topic: String(q.topic || 'General').slice(0, 120),
          difficulty: q.difficulty === 'EASY' || q.difficulty === 'HARD' ? q.difficulty : 'MEDIUM',
          concepts: Array.isArray(q.concepts) ? q.concepts.slice(0, 10) : [],
          isRepeated: Boolean(q.isRepeated),
          reviewStatus: 'PENDING_REVIEW',
        })),
      );
    }

    const [updated] = await db
      .update(pyqDocuments)
      .set({
        processingStatus: 'PROCESSED',
        errorMessage: null,
        analysisReport: parsed.analysisReport,
        updatedAt: new Date(),
      })
      .where(eq(pyqDocuments.id, id))
      .returning();

    res.json({
      document: updated,
      extractedCount: validQuestions.length,
    });
  } catch (error) {
    console.error('PYQ analyze error:', error);
    const message = formatGeminiError(error);
    await db
      .update(pyqDocuments)
      .set({ processingStatus: 'FAILED', errorMessage: message, updatedAt: new Date() })
      .where(eq(pyqDocuments.id, id));

    res.status(502).json({ error: message });
  }
});

router.get('/:id/extracted', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const rows = await db
      .select()
      .from(extractedQuestions)
      .where(eq(extractedQuestions.pyqDocumentId, id))
      .orderBy(extractedQuestions.id);

    res.json({ questions: rows });
  } catch (error) {
    console.error('Get extracted questions error:', error);
    res.status(500).json({ error: 'Unable to load extracted questions.' });
  }
});

const reviewSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'EDIT']),
  prompt: z.string().trim().min(3).optional(),
  marks: z.number().int().min(1).max(20).optional(),
  topic: z.string().trim().min(1).max(120).optional(),
  unitLabel: z.string().trim().max(120).optional(),
  correctAnswer: z.string().max(4000).optional(),
  explanation: z.string().max(4000).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
});

router.patch('/extracted/:questionId', async (req: AuthenticatedRequest, res) => {
  try {
    const questionId = Number(req.params.questionId);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }

    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review action.' });
      return;
    }

    const [item] = await db
      .select()
      .from(extractedQuestions)
      .where(eq(extractedQuestions.id, questionId))
      .limit(1);

    if (!item) {
      res.status(404).json({ error: 'Extracted question not found.' });
      return;
    }

    const updateValues: Partial<typeof extractedQuestions.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.prompt !== undefined) updateValues.prompt = parsed.data.prompt;
    if (parsed.data.marks !== undefined) updateValues.marks = parsed.data.marks;
    if (parsed.data.topic !== undefined) updateValues.topic = parsed.data.topic;
    if (parsed.data.unitLabel !== undefined) updateValues.unitLabel = parsed.data.unitLabel;
    if (parsed.data.correctAnswer !== undefined) updateValues.correctAnswer = parsed.data.correctAnswer;
    if (parsed.data.explanation !== undefined) updateValues.explanation = parsed.data.explanation;
    if (parsed.data.difficulty !== undefined) updateValues.difficulty = parsed.data.difficulty;

    if (parsed.data.action === 'APPROVE') {
      updateValues.reviewStatus = 'APPROVED';
    } else if (parsed.data.action === 'REJECT') {
      updateValues.reviewStatus = 'REJECTED';
    }

    const [updated] = await db
      .update(extractedQuestions)
      .set(updateValues)
      .where(eq(extractedQuestions.id, questionId))
      .returning();

    if (parsed.data.action === 'APPROVE') {
      const [existingBank] = await db
        .select({ id: questionBank.id })
        .from(questionBank)
        .where(eq(questionBank.sourceExtractedId, questionId))
        .limit(1);

      if (!existingBank) {
        await db.insert(questionBank).values({
          subjectId: updated.subjectId,
          unitId: updated.unitId,
          sourcePyqId: updated.pyqDocumentId,
          sourceExtractedId: updated.id,
          prompt: updated.prompt,
          marks: updated.marks,
          questionType: updated.questionType,
          options: updated.options,
          correctAnswer: updated.correctAnswer,
          explanation: updated.explanation,
          rubric: '',
          topic: updated.topic,
          difficulty: updated.difficulty,
          isApproved: true,
          createdById: req.authUser?.id ?? null,
        });
      }
    }

    res.json({ question: updated });
  } catch (error) {
    console.error('Review extracted question error:', error);
    res.status(500).json({ error: 'Could not update extracted question.' });
  }
});

export default router;
