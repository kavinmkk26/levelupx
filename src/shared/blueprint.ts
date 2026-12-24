export interface BlueprintSection {
  marks: 1 | 2 | 3 | 5;
  label: string;
  questionCount: number;
  totalMarks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  suggestedMinutes: number;
}

export const OFFICIAL_BLUEPRINT: readonly BlueprintSection[] = [
  { marks: 1, label: 'Section A — 1 Mark Objective', questionCount: 15, totalMarks: 15, questionType: 'MCQ', suggestedMinutes: 20 },
  { marks: 2, label: 'Section B — 2 Marks Short Answer', questionCount: 6, totalMarks: 12, questionType: 'DESCRIPTIVE', suggestedMinutes: 24 },
  { marks: 3, label: 'Section C — 3 Marks Analytical', questionCount: 6, totalMarks: 18, questionType: 'DESCRIPTIVE', suggestedMinutes: 36 },
  { marks: 5, label: 'Section D — 5 Marks Comprehensive', questionCount: 5, totalMarks: 25, questionType: 'DESCRIPTIVE', suggestedMinutes: 50 },
] as const;

export const TOTAL_BLUEPRINT_QUESTIONS = 32;
export const TOTAL_BLUEPRINT_MARKS = 70;

export function getBlueprintForSections(selectedMarks: number[]) {
  const uniqueMarks = Array.from(new Set(selectedMarks))
    .filter((m): m is 1 | 2 | 3 | 5 => m === 1 || m === 2 || m === 3 || m === 5)
    .sort((a, b) => a - b);

  const sections = OFFICIAL_BLUEPRINT.filter((s) => uniqueMarks.includes(s.marks));
  const totalQuestions = sections.reduce((sum, s) => sum + s.questionCount, 0);
  const maxMarks = sections.reduce((sum, s) => sum + s.totalMarks, 0);
  const suggestedMinutes = sections.reduce((sum, s) => sum + s.suggestedMinutes, 0);

  return {
    selectedMarks: uniqueMarks,
    sections,
    totalQuestions,
    maxMarks,
    suggestedMinutes,
  };
}
