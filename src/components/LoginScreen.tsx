import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useWarehouse } from '../context/WarehouseContext';

function BlueprintBatteryMark() {
  return (
    <svg width="88" height="88" viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon
        points="48,6 84,27 84,69 48,90 12,69 12,27"
        fill="#08172E"
        fillOpacity="0.85"
        stroke="#38BDF8"
        strokeWidth="1.5"
      />
      <polygon
        points="48,11 79,29 79,67 48,85 17,67 17,29"
        fill="none"
        stroke="#38BDF8"
        strokeOpacity="0.3"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      {/* Isometric battery wireframe */}
      <polygon points="24,42 48,56 48,73 24,59" fill="#0B223F" stroke="#38BDF8" strokeWidth="1.3" strokeLinejoin="round" />
      <polygon points="48,56 72,42 72,59 48,73" fill="#081A33" stroke="#38BDF8" strokeWidth="1.3" strokeLinejoin="round" />
      <polygon points="24,42 48,28 72,42 48,56" fill="#0F2C52" stroke="#38BDF8" strokeWidth="1.4" strokeLinejoin="round" />
      {/* Vent caps */}
      <ellipse cx="40" cy="39" rx="2.4" ry="1.4" fill="#38BDF8" fillOpacity="0.4" stroke="#7DD3FC" strokeWidth="0.9" />
      <ellipse cx="46" cy="35.6" rx="2.4" ry="1.4" fill="#38BDF8" fillOpacity="0.4" stroke="#7DD3FC" strokeWidth="0.9" />
      <ellipse cx="52" cy="32.2" rx="2.4" ry="1.4" fill="#38BDF8" fillOpacity="0.4" stroke="#7DD3FC" strokeWidth="0.9" />
      {/* Optical magic eye green highlight */}
      <ellipse cx="55" cy="44" rx="4.2" ry="2.5" fill="#064E3B" stroke="#34D399" strokeWidth="1.2" />
      <ellipse cx="55" cy="44" rx="2" ry="1.2" fill="#10B981" />
      {/* Terminal posts */}
      <rect x="30" y="34" width="4.5" height="6" rx="1" fill="#7DD3FC" fillOpacity="0.55" stroke="#BAE6FD" strokeWidth="0.9" />
      <rect x="61.5" y="34" width="4.5" height="6" rx="1" fill="#7DD3FC" fillOpacity="0.55" stroke="#BAE6FD" strokeWidth="0.9" />
    </svg>
  );
}

export function LoginScreen() {
  const { login, isOnline } = useWarehouse();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await login(username, password);
      if (!res.ok) {
        setError(res.error || 'Connexion impossible.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen min-h-dvh w-full overflow-x-hidden pt-safe pb-safe flex flex-col items-center justify-center px-4 py-10 relative">
      {/* Subtle CAD crosshairs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="hidden md:block absolute top-16 left-16 w-6 h-6 border-t border-l border-sky-400/35" />
        <div className="hidden md:block absolute top-16 right-16 w-6 h-6 border-t border-r border-sky-400/35" />
        <div className="hidden md:block absolute bottom-16 left-16 w-6 h-6 border-b border-l border-sky-400/35" />
        <div className="hidden md:block absolute bottom-16 right-16 w-6 h-6 border-b border-r border-sky-400/35" />
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[280px] rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="w-full max-w-[440px] relative z-10 flex flex-col items-center">
        <div className="mb-3">
          <BlueprintBatteryMark />
        </div>

        <h1 className="cad-blueprint-title text-4xl sm:text-[42px] font-bold tracking-[0.14em] text-sky-300 drop-shadow-[0_0_20px_rgba(56,189,248,0.35)] text-center">
          FABCOM
        </h1>
        <div className="flex items-center gap-3 w-full max-w-[280px] mt-1 mb-4">
          <span className="flex-1 h-px bg-sky-400/40" />
          <span className="text-xs font-medium tracking-[0.22em] text-sky-100/90 whitespace-nowrap">
            GESTION DE STOCK
          </span>
          <span className="flex-1 h-px bg-sky-400/40" />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 mb-6">
          <span
            className={`inline-block w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
          />
          <span className={isOnline ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
            {isOnline ? 'En ligne' : 'Hors ligne'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Entrepôt Batterie</span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="w-full cad-card-cyan rounded-2xl p-6 sm:p-7 relative"
        >
          {/* Amber blueprint corner brackets */}
          <span className="pointer-events-none absolute -top-px -left-px w-4 h-4 border-t-2 border-l-2 border-amber-400/80 rounded-tl-2xl" />
          <span className="pointer-events-none absolute -top-px -right-px w-4 h-4 border-t-2 border-r-2 border-amber-400/80 rounded-tr-2xl" />
          <span className="pointer-events-none absolute -bottom-px -left-px w-4 h-4 border-b-2 border-l-2 border-amber-400/80 rounded-bl-2xl" />
          <span className="pointer-events-none absolute -bottom-px -right-px w-4 h-4 border-b-2 border-r-2 border-amber-400/80 rounded-br-2xl" />

          <div className="text-center mb-6">
            <h2 className="cad-blueprint-title text-xl font-semibold text-white tracking-wider">
              CONNEXION
            </h2>
            <p className="text-xs text-slate-400 mt-1">Authentification Opérateur</p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-sm font-medium text-slate-200 mb-2"
              >
                Nom d&apos;utilisateur
              </label>
              <div className="relative">
                <User
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400/80 pointer-events-none"
                />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ex : AKRAM MAZZAL"
                  className="w-full h-12 pl-11 pr-4 rounded-xl bg-[#040B16] border border-sky-400/35 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-200 mb-2"
              >
                Mot de passe
              </label>
              <div className="relative">
                <Lock
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400/80 pointer-events-none"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Votre mot de passe"
                  className="w-full h-12 pl-11 pr-12 rounded-xl bg-[#040B16] border border-sky-400/35 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-sky-300 transition cursor-pointer"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/12 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 mt-2 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_-6px_rgba(56,189,248,0.6)] active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? 'Connexion…' : 'Se connecter'}</span>
              <ArrowRight size={18} />
            </button>
          </div>
        </form>

        <p className="mt-6 text-xs text-slate-500">
          Created by AKRAM MAZZAL · GDS
        </p>
      </div>
    </div>
  );
}
