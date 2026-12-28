import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Plus, Shield, Trash2, User } from 'lucide-react';
import { useWarehouse } from '../context/WarehouseContext';
import type { UserRole } from '../types/warehouse';

export function UtilisateursScreen() {
  const { users, session, createUserAccount, deleteUserAccount } = useWarehouse();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('user');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (session?.role !== 'admin') {
    return (
      <div className="cad-card-danger rounded-2xl p-8 text-center">
        <p className="text-sm font-semibold text-red-200">
          Accès réservé aux administrateurs.
        </p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await createUserAccount(username, password, role);
      if (!res.ok) {
        setError(res.error || 'Création impossible.');
        return;
      }
      setUsername('');
      setPassword('');
      setRole('user');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Create Account Form */}
      <form onSubmit={handleSubmit} className="cad-card-cyan rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="cad-blueprint-title text-lg font-semibold text-white">
            Créer un Compte
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Les opérateurs se connectent avec leur nom et mot de passe.
          </p>
          <p className="text-[11px] text-amber-200/90 mt-2 rounded-lg bg-amber-400/10 border border-amber-400/30 px-2.5 py-1.5 leading-relaxed">
            Remarque : les nouveaux comptes créés ici restent enregistrés sur cet appareil tant que
            l&apos;onglet <span className="font-mono">users</span> n&apos;est pas activé dans Google Apps Script.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Nom d&apos;utilisateur
          </label>
          <div className="relative">
            <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400" />
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ex : YASSINE BENANI"
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Mot de passe (min 6 caractères)
          </label>
          <div className="relative">
            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full h-11 pl-10 pr-11 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Masquer' : 'Afficher'}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-sky-300 cursor-pointer"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Rôle</label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setRole('user')}
              className={`h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                role === 'user'
                  ? 'bg-sky-400/20 border border-sky-400 text-sky-200'
                  : 'bg-[#040B16] border border-sky-400/20 text-slate-400 hover:text-white'
              }`}
            >
              <User size={16} />
              <span>User</span>
            </button>
            <button
              type="button"
              onClick={() => setRole('admin')}
              className={`h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                role === 'admin'
                  ? 'cad-card-active text-amber-200'
                  : 'bg-[#040B16] border border-sky-400/20 text-slate-400 hover:text-white'
              }`}
            >
              <Shield size={16} />
              <span>Admin</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/40 px-3.5 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Plus size={17} />
          <span>Ajouter Utilisateur</span>
        </button>
      </form>

      {/* Active Accounts List */}
      <section className="cad-card rounded-2xl p-5 space-y-3">
        <h2 className="cad-blueprint-title text-lg font-semibold text-white">
          Comptes Actifs ({users.length})
        </h2>

        <div className="divide-y divide-sky-400/12">
          {users.map((u) => (
            <div
              key={u.id}
              className="py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    u.role === 'admin'
                      ? 'bg-amber-400/15 border border-amber-400/45 text-amber-300'
                      : 'bg-sky-400/12 border border-sky-400/30 text-sky-300'
                  }`}
                >
                  {u.isPrimary ? <Lock size={16} /> : u.role === 'admin' ? <Shield size={16} /> : <User size={16} />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {u.username}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {u.isPrimary ? 'Admin Principal' : u.role === 'admin' ? 'Admin' : 'User'}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">{u.email}</span>
                  </div>
                </div>
              </div>

              {!u.isPrimary ? (
                confirmDeleteId === u.id ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="h-8 px-2.5 rounded-lg border border-slate-600 text-slate-300 text-xs font-medium cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteUserAccount(u.id);
                        setConfirmDeleteId(null);
                      }}
                      className="h-8 px-2.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-semibold cursor-pointer"
                    >
                      Supprimer
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(u.id)}
                    aria-label={`Supprimer ${u.username}`}
                    className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-red-300/80 hover:text-red-200 hover:bg-red-500/15 transition cursor-pointer"
                  >
                    <Trash2 size={17} />
                  </button>
                )
              ) : (
                <span className="text-xs font-medium text-emerald-300 shrink-0">Actif</span>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
