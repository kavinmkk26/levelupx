import { Router } from 'express';
import { eq, asc, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  mockTests,
  pyqDocuments,
  questionBank,
  subjects,
  syllabus,
  units,
} from '../db/schema.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();

const subjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(24),
  description: z.string().trim().max(1000).optional().default(''),
  isEnabled: z.boolean().optional().default(true),
});

const unitSchema = z.object({
  unitNumber: z.number().int().min(1).max(30),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default(''),
});

const syllabusSchema = z.object({
  unitId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(5).max(8000),
  keyTopics: z.array(z.string().trim().min(1).max(100)).max(30).optional().default([]),
});

// List subjects (students see only enabled; admins see all)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isAdmin = req.authUser?.role === 'ADMIN';
    const subjectRows = isAdmin
      ? await db.select().from(subjects).orderBy(asc(subjects.name))
      : await db.select().from(subjects).where(eq(subjects.isEnabled, true)).orderBy(asc(subjects.name));

    const enriched = await Promise.all(
      subjectRows.map(async (s) => {
        const [{ unitCount }] = await db
          .select({ unitCount: sql<number>`count(*)::int` })
          .from(units)
          .where(eq(units.subjectId, s.id));
        const [{ pyqCount }] = await db
          .select({ pyqCount: sql<number>`count(*)::int` })
          .from(pyqDocuments)
          .where(eq(pyqDocuments.subjectId, s.id));
        const [{ qCount }] = await db
          .select({ qCount: sql<number>`count(*)::int` })
          .from(questionBank)
          .where(eq(questionBank.subjectId, s.id));
        const [{ testCount }] = await db
          .select({ testCount: sql<number>`count(*)::int` })
          .from(mockTests)
          .where(eq(mockTests.subjectId, s.id));

        return {
          ...s,
          unitCount,
          pyqCount,
          questionBankCount: qCount,
          mockTestCount: testCount,
        };
      }),
    );

    res.json({ subjects: enriched });
  } catch (error) {
    console.error('List subjects error:', error);
    res.status(500).json({ error: 'Unable to load subjects.' });
  }
});

// Get full subject detail including units and syllabus
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    const [subject] = await db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    if (!subject.isEnabled && req.authUser?.role !== 'ADMIN') {
      res.status(403).json({ error: 'This subject is currently unavailable.' });
      return;
    }

    const unitRows = await db
      .select()
      .from(units)
      .where(eq(units.subjectId, id))
      .orderBy(asc(units.unitNumber));

    const syllabusRows = await db
      .select()
      .from(syllabus)
      .where(eq(syllabus.subjectId, id))
      .orderBy(asc(syllabus.id));

    const pyqCountRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(pyqDocuments)
      .where(eq(pyqDocuments.subjectId, id));

    const qCountRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(questionBank)
      .where(eq(questionBank.subjectId, id));

    res.json({
      subject,
      units: unitRows,
      syllabus: syllabusRows,
      pyqCount: pyqCountRow[0]?.count ?? 0,
      questionBankCount: qCountRow[0]?.count ?? 0,
    });
  } catch (error) {
    console.error('Subject detail error:', error);
    res.status(500).json({ error: 'Unable to load subject details.' });
  }
});

// Admin: create subject
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const parsed = subjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subject data.' });
      return;
    }

    const [created] = await db
      .insert(subjects)
      .values({
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
        description: parsed.data.description,
        isEnabled: parsed.data.isEnabled,
      })
      .returning();

    res.status(201).json({ subject: created });
  } catch (error: unknown) {
    console.error('Create subject error:', error);
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'A subject with that code already exists.' });
      return;
    }
    res.status(500).json({ error: 'Could not create subject.' });
  }
});

// Admin: update subject
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    const parsed = subjectSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update data.' });
      return;
    }

    const updateValues: Partial<typeof subjects.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updateValues.name = parsed.data.name;
    if (parsed.data.code !== undefined) updateValues.code = parsed.data.code.toUpperCase();
    if (parsed.data.description !== undefined) updateValues.description = parsed.data.description;
    if (parsed.data.isEnabled !== undefined) updateValues.isEnabled = parsed.data.isEnabled;

    const [updated] = await db
      .update(subjects)
      .set(updateValues)
      .where(eq(subjects.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    res.json({ subject: updated });
  } catch (error) {
    console.error('Update subject error:', error);
    res.status(500).json({ error: 'Could not update subject.' });
  }
});

// Admin: safe delete subject
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    const [{ testCount }] = await db
      .select({ testCount: sql<number>`count(*)::int` })
      .from(mockTests)
      .where(eq(mockTests.subjectId, id));

    if (testCount > 0) {
      res.status(409).json({
        error: 'Cannot delete a subject with existing mock tests. Disable it instead to preserve exam history.',
      });
      return;
    }

    const [deleted] = await db.delete(subjects).where(eq(subjects.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    res.json({ message: 'Subject deleted.' });
  } catch (error) {
    console.error('Delete subject error:', error);
    res.status(500).json({ error: 'Could not delete subject.' });
  }
});

// Admin: add unit
router.post('/:id/units', requireAuth, requireAdmin, async (req, res) => {
  try {
    const subjectId = Number(req.params.id);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    const parsed = unitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid unit data.' });
      return;
    }

    const [created] = await db
      .insert(units)
      .values({
        subjectId,
        unitNumber: parsed.data.unitNumber,
        title: parsed.data.title,
        description: parsed.data.description,
      })
      .returning();

    res.status(201).json({ unit: created });
  } catch (error: unknown) {
    console.error('Create unit error:', error);
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'That unit number already exists for this subject.' });
      return;
    }
    res.status(500).json({ error: 'Could not create unit.' });
  }
});

router.delete('/units/:unitId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const unitId = Number(req.params.unitId);
    if (!Number.isInteger(unitId) || unitId <= 0) {
      res.status(400).json({ error: 'Invalid unit ID.' });
      return;
    }
    await db.delete(units).where(eq(units.id, unitId));
    res.json({ message: 'Unit deleted.' });
  } catch (error) {
    console.error('Delete unit error:', error);
    res.status(500).json({ error: 'Could not delete unit.' });
  }
});

// Admin: add syllabus entry
router.post('/:id/syllabus', requireAuth, requireAdmin, async (req, res) => {
  try {
    const subjectId = Number(req.params.id);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }

    const parsed = syllabusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid syllabus data.' });
      return;
    }

    const [created] = await db
      .insert(syllabus)
      .values({
        subjectId,
        unitId: parsed.data.unitId ?? null,
        title: parsed.data.title,
        content: parsed.data.content,
        keyTopics: parsed.data.keyTopics,
      })
      .returning();

    res.status(201).json({ syllabus: created });
  } catch (error) {
    console.error('Create syllabus error:', error);
    res.status(500).json({ error: 'Could not add syllabus entry.' });
  }
});

router.delete('/syllabus/:syllabusId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const syllabusId = Number(req.params.syllabusId);
    if (!Number.isInteger(syllabusId) || syllabusId <= 0) {
      res.status(400).json({ error: 'Invalid syllabus ID.' });
      return;
    }
    await db.delete(syllabus).where(eq(syllabus.id, syllabusId));
    res.json({ message: 'Syllabus entry deleted.' });
  } catch (error) {
    console.error('Delete syllabus error:', error);
    res.status(500).json({ error: 'Could not delete syllabus entry.' });
  }
});

export default router;
