import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ErrorBoundary } from '../shared/ErrorBoundary';
import { AiPanel } from '../ai/AiPanel';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { canRunAi } from '@/lib/permissions';

export function AppLayout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const role = useAuthStore(state => state.user?.role);
  const openAi = useAiPanel(state => state.openAi);

  // Ctrl/⌘ + K opens the AI investigator from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && canRunAi(role)) {
        e.preventDefault();
        openAi();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [role, openAi]);

  // Close the phone menu after navigating.
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-base">
      {/* Wide screens: the sidebar is always there */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      {/* Phones and tablets: the sidebar slides in from the menu button */}
      {menuOpen && (
        <div className="fixed inset-0 z-[150] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <div className="relative h-full w-fit">
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <div className="relative flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setMenuOpen(true)} />
        <main className="flex-1 overflow-y-auto bg-base p-4 sm:p-8">
          {/* key resets the boundary when you navigate, so other pages still work after a crash */}
          <ErrorBoundary key={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      <AiPanel />
    </div>
  );
}
