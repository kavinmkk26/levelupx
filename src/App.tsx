import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastStack } from './components/ui/Toast.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { StudyAssistant } from './components/assistant/StudyAssistant.tsx';
import { AuthPortal } from './pages/AuthPortal.tsx';
import { ChangePasswordView } from './pages/ForcePasswordChange.tsx';
import { StudentDashboard } from './pages/StudentDashboard.tsx';
import { SubjectsPage } from './pages/SubjectsPage.tsx';
import { MockTestConfigurator } from './pages/MockTestConfigurator.tsx';
import { ExamInterface } from './pages/ExamInterface.tsx';
import { ResultsPage } from './pages/ResultsPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { AdminDashboard } from './pages/AdminDashboard.tsx';
import { apiRequest } from './services/api.ts';
import type { AppRoute, SubjectSummary } from './types/models.ts';

function LevelUpWorkspace() {
  const { user } = useAuth();
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [resultSessionId, setResultSessionId] = useState<number | null>(null);
  const [preselectedSubjectId, setPreselectedSubjectId] = useState<number | null>(null);
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);

  useEffect(() => {
    if (user) {
      setRoute(user.role === 'ADMIN' ? 'admin' : 'dashboard');
      apiRequest<{ subjects: SubjectSummary[] }>('/api/subjects')
        .then((res) => setSubjects(res.subjects ?? []))
        .catch(() => setSubjects([]));
    }
  }, [user?.id, user?.role]);

  if (!user) {
    return <AuthPortal />;
  }

  if (user.mustChangePassword) {
    return <ChangePasswordView mandatory />;
  }

  function handleStartExam(sessionId: number) {
    setActiveSessionId(sessionId);
    setRoute('exam');
  }

  function handleExamSubmitted(sessionId: number) {
    setActiveSessionId(null);
    setResultSessionId(sessionId);
    setRoute('results');
  }

  function handleViewResult(sessionId: number) {
    setResultSessionId(sessionId);
    setRoute('results');
  }

  if (route === 'exam' && activeSessionId) {
    return (
      <>
        <ExamInterface
          sessionId={activeSessionId}
          onSubmitted={handleExamSubmitted}
          onExit={() => {
            setActiveSessionId(null);
            setRoute('mock-tests');
          }}
        />
        <StudyAssistant activeExamSessionId={activeSessionId} subjects={subjects} />
      </>
    );
  }

  const pageTitles: Record<AppRoute, string> = {
    dashboard: 'Dashboard',
    subjects: 'Subjects',
    'mock-tests': 'Mock Examinations',
    exam: 'Examination',
    results: 'Examination Results',
    analytics: 'Performance Analytics',
    admin: 'Administration Console',
    security: 'Password & Security',
  };

  return (
    <>
      <AppShell
        activeRoute={route}
        onNavigate={(next) => {
          if (next === 'admin' && user.role !== 'ADMIN') return;
          setRoute(next);
        }}
        pageTitle={pageTitles[route]}
      >
        {route === 'dashboard' && user.role === 'STUDENT' && (
          <StudentDashboard
            onStartMockTest={() => {
              setPreselectedSubjectId(null);
              setRoute('mock-tests');
            }}
            onViewResult={handleViewResult}
            onOpenAnalytics={() => setRoute('analytics')}
          />
        )}
        {route === 'subjects' && user.role === 'STUDENT' && (
          <SubjectsPage
            onStartForSubject={(id) => {
              setPreselectedSubjectId(id);
              setRoute('mock-tests');
            }}
          />
        )}
        {route === 'mock-tests' && user.role === 'STUDENT' && (
          <MockTestConfigurator
            initialSubjectId={preselectedSubjectId}
            onStartSession={handleStartExam}
            onViewResult={handleViewResult}
          />
        )}
        {route === 'results' && resultSessionId && (
          <ResultsPage
            sessionId={resultSessionId}
            onBack={() => setRoute(user.role === 'ADMIN' ? 'admin' : 'dashboard')}
          />
        )}
        {route === 'analytics' && user.role === 'STUDENT' && (
          <AnalyticsPage onViewResult={handleViewResult} />
        )}
        {route === 'admin' && user.role === 'ADMIN' && <AdminDashboard />}
        {route === 'security' && <ChangePasswordView />}
      </AppShell>

      {user.role === 'STUDENT' && (
        <StudyAssistant activeExamSessionId={activeSessionId} subjects={subjects} />
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastStack />
      <LevelUpWorkspace />
    </AuthProvider>
  );
}
