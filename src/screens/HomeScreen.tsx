import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  PackageOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ProductIcon } from '../components/ProductIcon';
import { useWarehouse } from '../context/WarehouseContext';
import type { ScreenId } from '../types/warehouse';
import {
  buildEmplacementCapacityMap,
  formatNumberFR,
  formatRelativeTime,
  normalizeText,
} from '../utils/warehouseLogic';

interface HomeScreenProps {
  onJumpToSearch: (query: string) => void;
  onNavigate: (screen: ScreenId, options?: { emplacementFilter?: 'all' | 'surplus' | 'same_lot' }) => void;
}

export function HomeScreen({ onJumpToSearch, onNavigate }: HomeScreenProps) {
  const {
    inventory,
    orders,
    warehouses,
    session,
    createProductionOrder,
    markOrderDone,
    deleteOrder,
    setModalOpen,
  } = useWarehouse();
  const isAdmin = session?.role === 'admin';

  const [showOrderModal, setShowOrderModal] = useState(false);

  useEffect(() => {
    setModalOpen('new_order', showOrderModal);
    return () => setModalOpen('new_order', false);
  }, [showOrderModal, setModalOpen]);
  const [destination, setDestination] = useState('');
  const [orderWarehouse, setOrderWarehouse] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [markingOrderId, setMarkingOrderId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [openProductDropdownIdx, setOpenProductDropdownIdx] = useState<number | null>(null);
  const [draftItems, setDraftItems] = useState<Array<{ nom_produit: string; quantite_demandee: string }>>([
    { nom_produit: '', quantite_demandee: '' },
  ]);

  const emptyCount = useMemo(
    () => inventory.filter((r) => r.qte_total === 0).length,
    [inventory]
  );
  const surplusCount = useMemo(() => {
    const grouped = new Map<string, typeof inventory>();
    for (const r of inventory) {
      const key = `${normalizeText(r.entrepot)}|${normalizeText(r.tab_name || r.etage)}`;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(r);
      else grouped.set(key, [r]);
    }
    let count = 0;
    for (const rows of grouped.values()) {
      for (const st of buildEmplacementCapacityMap(rows).values()) {
        if (st.isFullOrOver) count += 1;
      }
    }
    return count;
  }, [inventory]);

  const existingProductNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of inventory) {
      if (r.nom_produit.trim()) set.add(r.nom_produit.trim().toUpperCase());
    }
    return Array.from(set).sort();
  }, [inventory]);

  const familyCounters = useMemo(() => {
    const sumBy = (pred: (norm: string) => boolean) =>
      inventory.reduce((acc, r) => (pred(normalizeText(r.nom_produit)) ? acc + r.qte_total : acc), 0);

    return [
      {
        label: 'BAC L3 (Tous)',
        iconName: 'BAC L3 BLEU A/T',
        searchQuery: 'BAC L3',
        total: sumBy((n) => n.includes('BAC') && n.includes('L3')),
        accentClass: 'text-sky-300',
        barColor: 'bg-sky-400',
      },
      {
        label: 'BAC L2 GRIS',
        iconName: 'BAC L2 GRIS A/T',
        searchQuery: 'BAC L2 GRIS',
        total: sumBy((n) => n.includes('BAC') && n.includes('L2') && (n.includes('GRIS') || /\bGR\b/.test(n))),
        accentClass: 'text-slate-200',
        barColor: 'bg-slate-400',
      },
      {
        label: 'COUV L4 NOIRE STD S/Q',
        iconName: 'COUV L4 NOIRE STD S/Q',
        searchQuery: 'COUV L4 NOIRE S/Q',
        total: sumBy(
          (n) =>
            n.includes('COUV') &&
            n.includes('L4') &&
            (n.includes('NOIR') || /\bNE\b/.test(n)) &&
            (n.includes('S/Q') || /S\s*\/\s*OEIL/.test(n) || n.includes('SANS OEIL'))
        ),
        accentClass: 'text-amber-300',
        barColor: 'bg-amber-400',
      },
      {
        label: 'COUV L4 NOIRE STD A/Q',
        iconName: 'COUV L4 NOIRE STD A/Q',
        searchQuery: 'COUV L4 NOIRE A/Q',
        total: sumBy(
          (n) =>
            n.includes('COUV') &&
            n.includes('L4') &&
            (n.includes('NOIR') || /\bNE\b/.test(n)) &&
            !n.includes('S/Q') &&
            !/S\s*\/\s*OEIL/.test(n) &&
            !n.includes('SANS OEIL') &&
            (n.includes('A/Q') || /A\s*\/\s*OEIL/.test(n) || n.includes('AVEC OEIL') || n.includes('VOYANT'))
        ),
        accentClass: 'text-emerald-300',
        barColor: 'bg-emerald-400',
      },
    ];
  }, [inventory]);

  const maxFamilyTotal = Math.max(1, ...familyCounters.map((f) => f.total));

  const activeOrders = useMemo(() => orders.filter((o) => o.status === 'en_cours'), [orders]);
  const doneOrders = useMemo(() => orders.filter((o) => o.status === 'termine'), [orders]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim() || savingOrder) return;
    const valid = draftItems
      .filter((it) => it.nom_produit.trim())
      .map((it) => ({
        nom_produit: it.nom_produit.trim(),
        quantite_demandee: it.quantite_demandee ? Math.max(1, Number(it.quantite_demandee) || 0) : undefined,
      }));
    if (valid.length === 0) return;
    setSavingOrder(true);
    try {
      await createProductionOrder(destination, valid, orderWarehouse || warehouses[0]?.name || '');
      setDestination('');
      setDraftItems([{ nom_produit: '', quantite_demandee: '' }]);
      setOpenProductDropdownIdx(null);
      setShowOrderModal(false);
    } finally {
      setSavingOrder(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Alert Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-label="Alertes stock">
        <button
          type="button"
          onClick={() => onNavigate('emplacements', { emplacementFilter: 'all' })}
          className="text-left rounded-2xl p-4 sm:p-5 bg-[#121622] border border-amber-400/45 hover:border-amber-400/80 transition cursor-pointer flex items-center justify-between gap-4"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <PackageOpen size={15} />
              <span>Emplacements Vides</span>
            </div>
            <div className="cad-blueprint-title text-3xl sm:text-4xl font-bold text-amber-300 font-mono tabular-nums mt-2">
              {emptyCount}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Rangées à 0 unité · prêtes au remplissage
            </p>
          </div>
          <div className="text-xs font-medium text-amber-200/90 flex items-center gap-1 shrink-0">
            <span>Voir</span>
            <ArrowRight size={14} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('emplacements', { emplacementFilter: 'surplus' })}
          className="text-left rounded-2xl p-4 sm:p-5 cad-card-danger hover:border-red-400/80 transition cursor-pointer flex items-center justify-between gap-4"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-red-300">
              <AlertTriangle size={15} />
              <span>Rangées en Surplus</span>
            </div>
            <div className="cad-blueprint-title text-3xl sm:text-4xl font-bold text-red-300 font-mono tabular-nums mt-2">
              {surplusCount}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Rangées pleines ou en surcharge
            </p>
          </div>
          <div className="text-xs font-medium text-red-200/90 flex items-center gap-1 shrink-0">
            <span>Vérifier</span>
            <ArrowRight size={14} />
          </div>
        </button>
      </section>

      {/* Commandes Production */}
      <section className="space-y-3" aria-label="Commandes Production">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="cad-blueprint-title text-lg font-semibold text-white">
              Commandes Production
            </h2>
            <p className="text-xs text-slate-400">
              {activeOrders.length} en cours · {doneOrders.length} terminée{doneOrders.length > 1 ? 's' : ''}
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                if (!orderWarehouse && warehouses[0]?.name) {
                  setOrderWarehouse(warehouses[0].name);
                }
                setShowOrderModal(true);
              }}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus size={16} />
              <span>Nouvelle commande</span>
            </button>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="cad-card rounded-2xl p-6 text-center text-sm text-slate-400">
            Aucune commande de production pour le moment.
          </div>
        ) : (
          <div className="space-y-3">
            {[...activeOrders, ...doneOrders.slice(0, 3)].map((order) => {
              const isDone = order.status === 'termine';
              return (
                <article
                  key={order.id}
                  className={`rounded-2xl p-4 sm:p-5 transition ${
                    isDone ? 'cad-card opacity-75' : 'cad-card-cyan'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-sky-400/15">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-semibold text-white">
                          {order.destination}
                        </h3>
                        {order.warehouse && (
                          <span className="px-2 py-0.5 rounded bg-sky-400/15 border border-sky-400/35 text-sky-200 font-mono text-[11px] font-semibold">
                            {order.warehouse}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                        <span>Par {order.createdBy}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(order.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={isDone ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                          {isDone ? 'Terminé' : 'En cours'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isDone ? (
                        <button
                          type="button"
                          disabled={markingOrderId === order.id}
                          onClick={async () => {
                            setMarkingOrderId(order.id);
                            try {
                              await markOrderDone(order.id);
                            } finally {
                              setMarkingOrderId(null);
                            }
                          }}
                          className="h-9 px-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/45 hover:bg-emerald-500/25 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 size={15} />
                          <span>{markingOrderId === order.id ? 'Envoi…' : 'Terminé'}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 px-1">
                          <CheckCircle2 size={15} />
                          Terminé
                        </span>
                      )}

                      {isAdmin && confirmDeleteOrderId !== order.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOrderId(order.id)}
                          className="h-9 px-3 rounded-xl bg-red-500/15 border border-red-400/50 hover:bg-red-500/25 text-red-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>Supprimer</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isAdmin && confirmDeleteOrderId === order.id && (
                    <div className="mt-2.5 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-400/45 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-red-200">
                        Supprimer définitivement la commande « {order.destination} » ?
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOrderId(null)}
                          className="h-8 px-3 rounded-lg border border-slate-600 bg-[#0A1324] text-slate-300 hover:text-white text-xs font-medium cursor-pointer"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteOrderId(null);
                            void deleteOrder(order.id);
                          }}
                          className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirmer
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="divide-y divide-sky-400/10 mt-1">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductIcon name={item.nom_produit} size={42} />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {item.nom_produit}
                            </div>
                            {item.quantite_demandee && (
                              <div className="text-xs text-slate-400 font-mono tabular-nums">
                                Demandé : {formatNumberFR(item.quantite_demandee)} u.
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJumpToSearch(item.nom_produit)}
                          className="h-9 px-3.5 rounded-xl bg-sky-400/12 border border-sky-400/40 hover:bg-sky-400/22 text-sky-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Chercher</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Family Counters */}
      <section className="space-y-3" aria-label="Familles de produits">
        <div>
          <h2 className="cad-blueprint-title text-lg font-semibold text-white">
            Familles de produits
          </h2>
          <p className="text-xs text-slate-400">
            Compteurs temps réel avec icônes 3D automatiques · Cliquez pour rechercher
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {familyCounters.map((fam) => {
            const barPct = Math.max(6, Math.round((fam.total / maxFamilyTotal) * 100));
            return (
              <button
                key={fam.label}
                type="button"
                onClick={() => onJumpToSearch(fam.searchQuery)}
                className="cad-card hover:border-sky-400/60 rounded-2xl p-4 text-left transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <ProductIcon name={fam.iconName} size={50} />
                  <span className="text-xs text-sky-300/80 flex items-center gap-1">
                    Voir <ArrowRight size={12} />
                  </span>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-300 leading-snug">
                    {fam.label}
                  </div>
                  <div className={`cad-blueprint-title text-2xl font-bold font-mono tabular-nums mt-1 ${fam.accentClass}`}>
                    {formatNumberFR(fam.total)}
                    <span className="text-xs font-sans font-normal text-slate-400 ml-1">u.</span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${fam.barColor}`}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Admin: Create Multi-Item Production Order Modal */}
      {showOrderModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Nouvelle commande production"
        >
          <div
            className="absolute inset-0 bg-[#02060E]/75 backdrop-blur-xs"
            onClick={() => {
              setOpenProductDropdownIdx(null);
              setShowOrderModal(false);
            }}
          />
          <form
            onSubmit={handleCreateOrder}
            className="relative z-10 w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0A1324] border border-sky-400/45 shadow-2xl animate-sheet-up overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-sky-400/20 flex items-center justify-between">
              <h3 className="cad-blueprint-title text-lg font-semibold text-white">
                Nouvelle Commande Production
              </h3>
              <button
                type="button"
                onClick={() => {
                  setOpenProductDropdownIdx(null);
                  setShowOrderModal(false);
                }}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                aria-label="Fermer"
              >
                <X size={18} />
              </button>
            </div>

            <div
              className={`p-5 overflow-y-auto space-y-4 ${
                openProductDropdownIdx !== null ? 'pb-44' : ''
              }`}
            >
              {warehouses.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Entrepôt
                  </label>
                  <select
                    value={orderWarehouse || warehouses[0]?.name || ''}
                    onChange={(e) => setOrderWarehouse(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400 cursor-pointer"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.name}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Destination / Poste
                </label>
                <input
                  type="text"
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex : Ligne Assemblage L3 — Poste 4"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Lignes produits ({draftItems.length})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftItems((prev) => [...prev, { nom_produit: '', quantite_demandee: '' }])
                    }
                    className="text-xs font-medium text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Ajouter une ligne
                  </button>
                </div>

                {draftItems.map((line, idx) => {
                  const queryNorm = normalizeText(line.nom_produit);
                  const filteredOptions = queryNorm
                    ? existingProductNames.filter((n) => normalizeText(n).includes(queryNorm))
                    : existingProductNames;
                  const isOpen = openProductDropdownIdx === idx;
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          required
                          autoComplete="off"
                          list="order-products-list"
                          value={line.nom_produit}
                          onFocus={() => setOpenProductDropdownIdx(idx)}
                          onBlur={() => {
                            window.setTimeout(() => {
                              setOpenProductDropdownIdx((cur) => (cur === idx ? null : cur));
                            }, 160);
                          }}
                          onChange={(e) => {
                            setOpenProductDropdownIdx(idx);
                            setDraftItems((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, nom_produit: e.target.value } : it
                              )
                            );
                          }}
                          placeholder="Choisir ou saisir un produit…"
                          className="w-full h-10 pl-3 pr-9 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label="Afficher la liste des produits"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setOpenProductDropdownIdx(isOpen ? null : idx)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-sky-300/80 hover:text-sky-200 hover:bg-sky-400/10 cursor-pointer"
                        >
                          <ChevronDown
                            size={15}
                            className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          />
                        </button>

                        {isOpen && filteredOptions.length > 0 && (
                          <div
                            role="listbox"
                            className="absolute left-0 right-0 top-11 z-30 max-h-48 overflow-y-auto rounded-xl bg-[#060E1E] border border-sky-400/45 shadow-2xl divide-y divide-sky-400/10"
                          >
                            {filteredOptions.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                role="option"
                                aria-selected={normalizeText(line.nom_produit) === normalizeText(opt)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setDraftItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, nom_produit: opt } : it
                                    )
                                  );
                                  setOpenProductDropdownIdx(null);
                                }}
                                className="w-full px-3 py-2 text-left text-xs text-slate-100 hover:bg-sky-400/15 hover:text-white flex items-center gap-2 cursor-pointer"
                              >
                                <ProductIcon name={opt} size={20} />
                                <span className="truncate">{opt}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={line.quantite_demandee}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, quantite_demandee: e.target.value } : it
                            )
                          )
                        }
                        placeholder="Qté"
                        className="w-24 h-10 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
                      />
                      {draftItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenProductDropdownIdx(null);
                            setDraftItems((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          aria-label="Supprimer cette ligne"
                          className="w-9 h-10 rounded-xl flex items-center justify-center text-red-300 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  );
                })}
                <datalist id="order-products-list">
                  {existingProductNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-sky-400/20 bg-[#071020] flex justify-end gap-3">
              <button
                type="button"
                disabled={savingOrder}
                onClick={() => {
                  setOpenProductDropdownIdx(null);
                  setShowOrderModal(false);
                }}
                className="h-10 px-4 rounded-xl border border-slate-600 text-slate-300 text-sm cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingOrder}
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingOrder ? 'Envoi…' : 'Créer la commande'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
