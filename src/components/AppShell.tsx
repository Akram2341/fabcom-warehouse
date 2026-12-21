import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Home,
  LayoutGrid,
  LogOut,
  MoreVertical,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useWarehouse } from '../context/WarehouseContext';
import type { ScreenId } from '../types/warehouse';

interface NavItem {
  id: ScreenId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'entrepots', label: 'Entrepôts', shortLabel: 'Entrepôts', icon: Warehouse },
  { id: 'emplacements', label: 'Emplacements', shortLabel: 'Places', icon: LayoutGrid },
  { id: 'recherche', label: 'Recherche', shortLabel: 'Recherche', icon: Search },
  { id: 'parametres', label: 'Paramètres', shortLabel: 'Paramètres', icon: Settings },
  {
    id: 'historique',
    label: 'Historique & Export Excel',
    shortLabel: 'Historique',
    icon: FileSpreadsheet,
  },
  { id: 'utilisateurs', label: 'Utilisateurs', shortLabel: 'Utilisateurs', icon: Users, adminOnly: true },
];

const SCREEN_TITLES: Record<ScreenId, string> = {
  home: 'Home',
  entrepots: 'Entrepôts',
  emplacements: 'Emplacements',
  recherche: 'Recherche',
  parametres: 'Paramètres',
  historique: 'Historique & Export Excel',
  utilisateurs: 'Utilisateurs',
};

interface AppShellProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  children: React.ReactNode;
}

export function AppShell({ activeScreen, onNavigate, children }: AppShellProps) {
  const { session, isOnline, refreshData, logout, toastMessage, clearToast } = useWarehouse();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isAdmin = session?.role === 'admin';
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const mobileBottomItems = visibleItems.slice(0, 4);

  const handleSelect = (id: ScreenId) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen min-h-dvh w-full overflow-x-hidden flex flex-col lg:flex-row">
      {/* Desktop persistent left rail (subtle CAD navigation on large screens) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[#060E1D] border-r border-sky-400/20 px-4 py-5">
        <div className="px-2 pb-5 mb-4 border-b border-sky-400/15">
          <div className="cad-blueprint-title text-2xl font-bold tracking-[0.12em] text-sky-300">
            FABCOM
          </div>
          <div className="text-[11px] tracking-[0.18em] text-slate-400 mt-0.5">
            GESTION DE STOCK
          </div>
        </div>

        <nav className="flex-1 space-y-1" aria-label="Navigation principale">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'cad-card-active text-amber-200'
                    : 'text-slate-300 hover:bg-sky-400/8 hover:text-white border border-transparent'
                }`}
              >
                <Icon size={18} className={active ? 'text-amber-400' : 'text-sky-400/85'} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-sky-400/15 space-y-3">
          <div className="px-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <span className="truncate">{session?.username}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
              {isAdmin ? (
                <span className="text-amber-300 font-medium inline-flex items-center gap-1">
                  <Shield size={12} /> Admin
                </span>
              ) : (
                <span>Opérateur</span>
              )}
              <span aria-hidden="true">·</span>
              <span className={isOnline ? 'text-emerald-300' : 'text-amber-300'}>
                {isOnline ? 'En ligne' : 'Hors ligne'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/18 text-red-200 text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut size={16} />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 w-full">
        {/* Global Top AppBar */}
        <header className="sticky top-0 z-30 pt-[max(32px,env(safe-area-inset-top))] lg:pt-0 pl-safe pr-safe bg-[#060E1D]/95 backdrop-blur-md border-b border-sky-400/20">
          <div className="h-14 px-3 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white truncate whitespace-nowrap">
                {SCREEN_TITLES[activeScreen]}
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                <span className={isOnline ? 'text-emerald-300' : 'text-amber-300'}>
                  {isOnline ? 'En ligne' : 'Hors ligne'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <span className="hidden md:inline-block text-xs font-medium text-slate-300 mr-1 max-w-[160px] truncate">
                {session?.username}
              </span>
              <button
                type="button"
                onClick={refreshData}
                title="Actualiser"
                aria-label="Actualiser les données"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-300 hover:text-sky-300 hover:bg-sky-400/10 transition cursor-pointer"
              >
                <RefreshCw size={18} />
              </button>
              <button
                type="button"
                onClick={logout}
                title="Déconnexion"
                aria-label="Déconnexion"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-300 hover:text-red-300 hover:bg-red-500/10 transition cursor-pointer"
              >
                <LogOut size={18} />
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                title="Menu"
                aria-label="Ouvrir le menu latéral"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-sky-300 hover:bg-sky-400/12 border border-sky-400/25 transition cursor-pointer"
              >
                <MoreVertical size={18} />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-[max(8rem,calc(4.5rem+env(safe-area-inset-bottom,0px)))] lg:pb-8">
          {children}
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Navigation rapide mobile"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 pb-[max(48px,env(safe-area-inset-bottom))] pl-safe pr-safe bg-[#060E1D]/95 backdrop-blur-md border-t border-sky-400/20"
        >
          <div className="h-14 grid grid-cols-4">
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition cursor-pointer ${
                    active ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon size={18} className={active ? 'text-amber-400' : 'text-slate-400'} />
                  <span className="whitespace-nowrap">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Right-Side 3-Dots (⋮) Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Menu FABCOM">
          <div
            className="absolute inset-0 bg-[#02060E]/70 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-[min(320px,86vw)] h-full bg-[#060E1D] border-l border-sky-400/40 shadow-[-12px_0_40px_rgba(0,0,0,0.6)] flex flex-col pt-[max(32px,env(safe-area-inset-top))] pb-[max(48px,env(safe-area-inset-bottom))] px-5 pr-[calc(1.25rem+env(safe-area-inset-right,0px))] animate-drawer-right">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-sky-400/20">
              <div>
                <div className="cad-blueprint-title text-2xl font-bold tracking-[0.12em] text-sky-300">
                  FABCOM
                </div>
                <div className="text-[11px] tracking-[0.16em] text-slate-400 mt-0.5">
                  GESTION DE STOCK
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Fermer le menu"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-sky-400/10 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="cad-card rounded-xl p-3.5 my-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white truncate">
                  {session?.username}
                </span>
                {isAdmin && (
                  <span className="text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 shrink-0">
                    <Shield size={12} /> Admin
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1">
                <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className={isOnline ? 'text-emerald-300' : 'text-amber-300'}>
                  {isOnline ? 'En ligne' : 'Hors ligne'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{session?.email}</span>
              </div>
            </div>

            <nav className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'cad-card-active text-amber-200'
                        : 'text-slate-200 hover:bg-sky-400/10 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon size={18} className={active ? 'text-amber-400' : 'text-sky-400'} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.adminOnly && (
                      <span className="text-[11px] text-amber-300/90 shrink-0">Admin</span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-4 mt-4 border-t border-sky-400/20 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full min-h-[46px] rounded-xl border border-red-500/45 bg-red-500/12 hover:bg-red-500/20 text-red-200 font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogOut size={17} />
                <span>Déconnexion</span>
              </button>
              <p className="text-center text-[11px] text-slate-500">
                Created by AKRAM MAZZAL · GDS
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-[calc(4.5rem+max(48px,env(safe-area-inset-bottom,0px)))] lg:bottom-6 right-4 z-50 animate-sheet-up">
          <div className="cad-card-cyan rounded-xl px-4 py-2.5 flex items-center gap-3 text-sm text-sky-100 shadow-xl">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Fermer la notification"
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
