import React, { useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { StudentPortal } from './components/StudentPortal';
import { getSavedTheme, setSavedTheme } from './lib/storage';

function resolveRoute(): 'admin' | 'student' {
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'student';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<'admin' | 'student'>(() => resolveRoute());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getSavedTheme());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    setSavedTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
      setRoute(resolveRoute());
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="border-b-2 border-edge bg-surface px-3.5 sm:px-6 py-2.5">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <a
            href="/"
            onClick={(e) => navigate('/', e)}
            className="min-h-[44px] inline-flex items-center gap-2.5 font-extrabold text-base sm:text-lg tracking-tight text-ink"
          >
            <span className="w-8 h-8 rounded-md bg-telemetry text-white font-mono text-xs font-extrabold flex items-center justify-center border-2 border-frame">
              RPL
            </span>
            <span>Lab Logika RPL</span>
          </a>

          <nav aria-label="Navigasi Utama" className="flex items-center gap-2">
            <a
              href="/"
              onClick={(e) => navigate('/', e)}
              aria-current={route === 'student' ? 'page' : undefined}
              className={`min-h-[44px] px-3 py-2 rounded-md font-bold text-xs sm:text-sm inline-flex items-center border-2 ${
                route === 'student'
                  ? 'bg-telemetry text-white border-frame'
                  : 'bg-tray text-ink border-edge hover:bg-surface'
              }`}
            >
              Arena Siswa
            </a>
            <a
              href="/admin"
              onClick={(e) => navigate('/admin', e)}
              aria-current={route === 'admin' ? 'page' : undefined}
              className={`min-h-[44px] px-3 py-2 rounded-md font-bold text-xs sm:text-sm inline-flex items-center border-2 ${
                route === 'admin'
                  ? 'bg-telemetry text-white border-frame'
                  : 'bg-tray text-ink border-edge hover:bg-surface'
              }`}
            >
              Panel Guru
            </a>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={
                theme === 'light' ? 'Aktifkan Mode Lab Malam' : 'Aktifkan Mode Kelas Siang'
              }
              className="min-h-[44px] px-3 py-2 rounded-md border-2 border-edge bg-surface hover:bg-tray font-mono text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>{theme === 'light' ? 'Mode Malam' : 'Mode Siang'}</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 px-3.5 sm:px-6 py-5 sm:py-7">
        {route === 'admin' ? <AdminPortal /> : <StudentPortal />}
      </main>

      <footer className="border-t-2 border-edge/50 py-3.5 px-4 text-center text-xs text-muted">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Lab Logika RPL: Modul Pelatihan Pemecahan Masalah SMP</span>
          <span className="font-mono">Target Sesi: 5 Level</span>
        </div>
      </footer>
    </div>
  );
};

export default App;
