import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Shield,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { AppRoute } from '../../types/models.ts';
import { BrandMark } from '../ui/BrandMark.tsx';

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  pageTitle: string;
  actionButton?: ReactNode;
  children: ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Array<'STUDENT' | 'ADMIN'>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['STUDENT'] },
  { id: 'mock-tests', label: 'Mock Exams', icon: ClipboardList, roles: ['STUDENT'] },
  { id: 'subjects', label: 'Subjects', icon: BookOpen, roles: ['STUDENT'] },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, roles: ['STUDENT'] },
  { id: 'admin', label: 'Administration', icon: Shield, roles: ['ADMIN'] },
  { id: 'security', label: 'Password', icon: Lock, roles: ['STUDENT', 'ADMIN'] },
];

export function AppShell({
  activeRoute,
  onNavigate,
  pageTitle,
  actionButton,
  children,
}: AppShellProps) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : false,
  );

  function go(route: AppRoute) {
    onNavigate(route);
    setMobileOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#080B10] text-[#F4FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[248px] shrink-0 flex-col bg-[#0A1017] border-r border-[rgba(0,229,255,0.12)]">
        <div className="h-16 px-5 flex items-center border-b border-[rgba(0,229,255,0.12)]">
          <button
            type="button"
            onClick={() => go(user?.role === 'ADMIN' ? 'admin' : 'dashboard')}
            className="text-left focus:outline-none"
          >
            <BrandMark />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#00E5FF]/12 text-[#00E5FF] border border-[#00E5FF]/25'
                    : 'text-[#94A3B8] hover:text-[#F4FAFC] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[rgba(0,229,255,0.12)]">
          <div className="mb-3 px-1">
            <p className="text-sm font-medium text-[#F4FAFC] truncate">{user?.fullName}</p>
            <p className="text-xs text-[#94A3B8] truncate">
              {user?.role === 'ADMIN' ? 'Administrator' : 'Student'} · {user?.username}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-[#F4FAFC] border border-[rgba(0,229,255,0.15)] hover:border-[#00E5FF]/35 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[264px] max-w-[80vw] bg-[#0A1017] border-r border-[rgba(0,229,255,0.18)] flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[rgba(0,229,255,0.12)]">
              <BrandMark compact />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="text-[#94A3B8] hover:text-[#F4FAFC]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#00E5FF]/12 text-[#00E5FF] border border-[#00E5FF]/25'
                        : 'text-[#94A3B8] hover:text-[#F4FAFC] border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[rgba(0,229,255,0.12)]">
              <p className="text-sm font-medium text-[#F4FAFC] truncate mb-0.5">{user?.fullName}</p>
              <p className="text-xs text-[#94A3B8] truncate mb-3">{user?.email}</p>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-[#F4FAFC] border border-[rgba(0,229,255,0.15)]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 border-b border-[rgba(0,229,255,0.12)] bg-[#080B10]/95 backdrop-blur flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#94A3B8] hover:text-[#F4FAFC]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display font-semibold text-base sm:text-lg text-[#F4FAFC] truncate">
              {pageTitle}
            </h1>
          </div>
          {actionButton && <div className="shrink-0">{actionButton}</div>}
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
