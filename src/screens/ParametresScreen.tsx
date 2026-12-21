import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  Upload,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { ProductIcon } from '../components/ProductIcon';
import { useWarehouse } from '../context/WarehouseContext';
import {
  downloadExcelTemplate,
  parseExcelFile,
  type ParsedExcelResult,
} from '../utils/excelService';
import { ASSEMBLAGE_ZONES, computeTotal, formatNumberFR } from '../utils/warehouseLogic';

export function ParametresScreen() {
  const {
    warehouses,
    inventory,
    session,
    addWarehouse,
    addFloorToWarehouse,
    addInventoryRow,
    importInventoryRows,
    sheetsUrl,
    sheetsStatus,
    sheetsError,
    syncFromSheets,
    showToast,
  } = useWarehouse();

  const [urlDraft, setUrlDraft] = useState(sheetsUrl);

  useEffect(() => {
    setUrlDraft(sheetsUrl);
  }, [sheetsUrl]);

  // Excel import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    result: ParsedExcelResult;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // New warehouse state
  const [newWhName, setNewWhName] = useState('');
  const [newWhFloors, setNewWhFloors] = useState(1);
  const [whError, setWhError] = useState<string | null>(null);

  // New row state
  const [entrepot, setEntrepot] = useState(warehouses[0]?.name || 'ASSEMBLAGE');
  const [etage, setEtage] = useState('Étage 1');
  const [zone, setZone] = useState('Z.H');
  const [codeRangee, setCodeRangee] = useState('R-08');
  const [nomProduit, setNomProduit] = useState('');
  const [codeLot, setCodeLot] = useState('');
  const [capaciteMax, setCapaciteMax] = useState(12);
  const [qteParPalette, setQteParPalette] = useState(60);
  const [nbreDeP, setNbreDeP] = useState(1);
  const [ajoutPieces, setAjoutPieces] = useState(0);

  const selectedWhObj = useMemo(
    () => warehouses.find((w) => w.name.toUpperCase() === entrepot.toUpperCase()) || warehouses[0],
    [warehouses, entrepot]
  );

  useEffect(() => {
    if (selectedWhObj && selectedWhObj.name.toUpperCase() !== entrepot.toUpperCase()) {
      setEntrepot(selectedWhObj.name);
    }
  }, [selectedWhObj, entrepot]);

  const availableFloors = useMemo(() => {
    if (selectedWhObj?.floorList && selectedWhObj.floorList.length > 0) {
      return selectedWhObj.floorList.map((fl) => fl.floor_name.trim() || '');
    }
    const count = selectedWhObj?.floors || 1;
    return Array.from({ length: count }, (_, i) => `Étage ${i + 1}`);
  }, [selectedWhObj]);

  const effectiveEtage = availableFloors.includes(etage)
    ? etage
    : (availableFloors[0] ?? 'Étage 1');

  const productSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const r of inventory) {
      if (r.nom_produit.trim()) set.add(r.nom_produit.trim().toUpperCase());
    }
    return Array.from(set).sort().slice(0, 12);
  }, [inventory]);

  const liveTotal = computeTotal(qteParPalette, nbreDeP, ajoutPieces);

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setImporting(true);
    try {
      const result = await parseExcelFile(file, session?.username || 'IMPORT');
      if (result.rows.length === 0) {
        setImportError(
          'Aucune ligne produit détectée. Vérifiez que votre fichier contient une colonne nom_produit / produit.'
        );
        setPendingImport(null);
      } else {
        setPendingImport({ fileName: file.name, result });
      }
    } catch {
      setImportError('Impossible de lire ce fichier Excel (.xlsx ou .csv).');
      setPendingImport(null);
    } finally {
      setImporting(false);
    }
  };

  const confirmImport = (mode: 'replace' | 'merge') => {
    if (!pendingImport) return;
    importInventoryRows(pendingImport.result.rows, mode, pendingImport.fileName);
    setPendingImport(null);
  };

  const handleCreateWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    setWhError(null);
    const res = addWarehouse(newWhName, newWhFloors);
    if (!res.ok) {
      setWhError(res.error || 'Création impossible.');
      return;
    }
    setNewWhName('');
    setNewWhFloors(1);
  };

  const handleAddRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomProduit.trim()) {
      showToast('Veuillez saisir le nom du produit');
      return;
    }
    addInventoryRow({
      entrepot,
      etage: effectiveEtage,
      zone,
      code_rangee: codeRangee,
      nom_produit: nomProduit,
      code_lot: codeLot,
      capacite_max: capaciteMax,
      qte_par_palette: qteParPalette,
      nbre_de_p: nbreDeP,
      ajout_pieces: ajoutPieces,
    });
    setNomProduit('');
    setCodeLot('');
    setAjoutPieces(0);
  };

  return (
    <div className="space-y-6">
      {/* Google Sheets Web App Connection Card */}
      <section className="cad-card-cyan rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Link2 size={20} />
            </div>
            <div>
              <h2 className="cad-blueprint-title text-lg font-semibold text-white">
                Connexion Google Sheets
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Synchronisation directe des entrepôts, étages, plans (map_url), KPIs et mises à jour de stock.
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold whitespace-nowrap ${
              sheetsStatus === 'connected'
                ? 'text-emerald-300'
                : sheetsStatus === 'loading'
                  ? 'text-sky-300'
                  : 'text-amber-300'
            }`}
          >
            {sheetsStatus === 'connected'
              ? 'Connecté'
              : sheetsStatus === 'loading'
                ? 'Synchronisation…'
                : sheetsStatus === 'auth_required'
                  ? 'Accès requis'
                  : 'En attente'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono text-xs focus:outline-none focus:border-sky-400"
          />
          <button
            type="button"
            disabled={sheetsStatus === 'loading'}
            onClick={() => void syncFromSheets(urlDraft, false)}
            className="h-11 px-4 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={14} className={sheetsStatus === 'loading' ? 'animate-spin' : ''} />
            <span>Synchroniser</span>
          </button>
        </div>

        {sheetsError && (sheetsStatus === 'auth_required' || sheetsStatus === 'error') && (
          <div className="rounded-xl bg-amber-400/10 border border-amber-400/40 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
            {sheetsError}
          </div>
        )}
      </section>

      {/* 1-Tap Excel Import Card */}
      <section className="cad-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h2 className="cad-blueprint-title text-lg font-semibold text-white">
                Importer Excel (.xlsx / .csv)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Chargez directement votre fichier (ex : ASSEMBLAGE Étage 1+2.xlsx) avec détection auto des colonnes et étages.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={downloadExcelTemplate}
            className="h-9 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 hover:border-sky-400 text-sky-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download size={14} />
            <span>Modèle Excel</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFilePicked}
          className="hidden"
        />

        <button
          type="button"
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="w-full h-12 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/55 text-emerald-200 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
        >
          <Upload size={18} />
          <span>{importing ? 'Lecture du fichier…' : 'Choisir un fichier Excel (.xlsx / .csv)'}</span>
        </button>

        {importError && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200">
            {importError}
          </div>
        )}

        {pendingImport && (
          <div className="rounded-xl bg-[#040B16] border border-amber-400/50 p-4 space-y-3">
            <div className="text-sm font-semibold text-white">
              Fichier prêt : {pendingImport.fileName}
            </div>
            <div className="text-xs text-slate-300 space-y-1">
              <div>
                Lignes détectées :{' '}
                <strong className="text-amber-300 font-mono tabular-nums">
                  {pendingImport.result.rows.length}
                </strong>
              </div>
              <div>Feuilles lues : {pendingImport.result.sheetsRead.join(', ')}</div>
              <div>Entrepôts : {pendingImport.result.warehousesFound.join(', ')}</div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => confirmImport('replace')}
                className="h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040B16] text-xs font-bold cursor-pointer"
              >
                Remplacer tout le stock
              </button>
              <button
                type="button"
                onClick={() => confirmImport('merge')}
                className="h-10 px-4 rounded-xl bg-sky-400/18 border border-sky-400/50 hover:bg-sky-400/28 text-sky-200 text-xs font-semibold cursor-pointer"
              >
                Ajouter au stock existant
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="h-10 px-3 rounded-xl text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Nouvel Entrepôt */}
        <form onSubmit={handleCreateWarehouse} className="cad-card rounded-2xl p-5 space-y-4">
          <h2 className="cad-blueprint-title text-lg font-semibold text-white">
            Nouvel Entrepôt
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nom de l&apos;entrepôt
            </label>
            <input
              type="text"
              value={newWhName}
              onChange={(e) => setNewWhName(e.target.value)}
              placeholder="Ex : DÉPÔT B"
              className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nombre d&apos;Étages (1 à 4)
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((num) => {
                const active = newWhFloors === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setNewWhFloors(num)}
                    className={`h-10 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-sky-400/22 border border-sky-400 text-sky-200'
                        : 'bg-[#040B16] border border-sky-400/20 text-slate-400 hover:text-white'
                    }`}
                  >
                    {num === 1 ? 'Étage 1' : num}
                  </button>
                );
              })}
            </div>
          </div>

          {whError && (
            <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/35 rounded-xl px-3 py-2">
              {whError}
            </div>
          )}

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus size={17} />
            <span>Créer l&apos;Entrepôt</span>
          </button>
        </form>

        {/* Configured Warehouses List with + Étage */}
        <section className="cad-card rounded-2xl p-5 space-y-3">
          <h2 className="cad-blueprint-title text-lg font-semibold text-white">
            Entrepôts Configurés ({warehouses.length})
          </h2>
          <div className="divide-y divide-sky-400/12">
            {warehouses.map((wh) => {
              const rowCount = inventory.filter(
                (r) => r.entrepot.toUpperCase() === wh.name.toUpperCase()
              ).length;
              const canAddFloor = wh.floors < 4;
              return (
                <div
                  key={wh.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <WarehouseIcon size={18} className="text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {wh.name}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {wh.floors} Étage{wh.floors > 1 ? 's' : ''} · {rowCount} rangée{rowCount > 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>

                  {canAddFloor ? (
                    <button
                      type="button"
                      onClick={() => addFloorToWarehouse(wh.id)}
                      className="h-9 px-3 rounded-xl bg-sky-400/12 border border-sky-400/40 hover:bg-sky-400/22 text-sky-200 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Layers size={13} />
                      <span>+ Étage</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                      Max (4)
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Ajouter une Rangée */}
      <form onSubmit={handleAddRow} className="cad-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {nomProduit.trim() && <ProductIcon name={nomProduit} size={42} />}
            <div>
              <h2 className="cad-blueprint-title text-lg font-semibold text-white">
                Ajouter une Rangée
              </h2>
              <p className="text-xs text-slate-400">
                Prévisualisation totale :{' '}
                <strong className="text-sky-300 font-mono tabular-nums">
                  {formatNumberFR(liveTotal)} u.
                </strong>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Entrepôt</label>
            <select
              value={entrepot}
              onChange={(e) => setEntrepot(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Étage</label>
            <select
              value={effectiveEtage}
              onChange={(e) => setEtage(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
            >
              {availableFloors.map((fl, idx) => (
                <option key={`${fl}_${idx}`} value={fl}>
                  {fl || 'Étage unique'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Zone</label>
            <input
              type="text"
              list="zone-suggestions"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Z.H"
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono text-sm focus:outline-none focus:border-sky-400"
            />
            <datalist id="zone-suggestions">
              {ASSEMBLAGE_ZONES.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Code rangée</label>
            <input
              type="text"
              value={codeRangee}
              onChange={(e) => setCodeRangee(e.target.value)}
              placeholder="R-08"
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-300">
            Nom du produit
          </label>
          <input
            type="text"
            required
            value={nomProduit}
            onChange={(e) => setNomProduit(e.target.value)}
            placeholder="Ex : BAC L3 GRIS A/T"
            className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
          />
          {productSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {productSuggestions.map((prod) => (
                <button
                  key={prod}
                  type="button"
                  onClick={() => setNomProduit(prod)}
                  className="px-2.5 py-1 rounded-lg bg-[#040B16] border border-sky-400/20 hover:border-sky-400/60 text-xs text-slate-300 hover:text-sky-200 transition cursor-pointer"
                >
                  {prod}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Code Lot (JJMMAA)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={codeLot}
              onChange={(e) => setCodeLot(e.target.value)}
              placeholder="181226"
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Capacité max
            </label>
            <input
              type="number"
              min={0}
              value={capaciteMax}
              onChange={(e) => setCapaciteMax(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Qté / palette
            </label>
            <input
              type="number"
              min={0}
              value={qteParPalette}
              onChange={(e) => setQteParPalette(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nbre palettes
            </label>
            <input
              type="number"
              min={0}
              value={nbreDeP}
              onChange={(e) => setNbreDeP(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Ajout pièces
            </label>
            <input
              type="number"
              min={0}
              value={ajoutPieces}
              onChange={(e) => setAjoutPieces(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-11 px-3 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full sm:w-auto h-11 px-6 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus size={17} />
          <span>Ajouter la Rangée</span>
        </button>
      </form>
    </div>
  );
}
