/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { LoginScreen } from './components/LoginScreen';
import { RowEditorSheet } from './components/RowEditorSheet';
import { useWarehouse, WarehouseProvider } from './context/WarehouseContext';
import { EmplacementsScreen, type EmplacementFilter } from './screens/EmplacementsScreen';
import { EntrepotsScreen } from './screens/EntrepotsScreen';
import { HistoriqueScreen } from './screens/HistoriqueScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ParametresScreen } from './screens/ParametresScreen';
import { RechercheScreen } from './screens/RechercheScreen';
import { UtilisateursScreen } from './screens/UtilisateursScreen';
import type { InventoryRow, ScreenId } from './types/warehouse';

function WarehouseApp() {
  const { ready, session, updateInventoryRow, emptyInventoryRow, setModalOpen } = useWarehouse();
  const [activeScreen, setActiveScreen] = useState<ScreenId>('home');
  const [searchPrefill, setSearchPrefill] = useState('');
  const [emplacementFilter, setEmplacementFilter] = useState<EmplacementFilter>('all');
  const [editingRow, setEditingRow] = useState<InventoryRow | null>(null);

  useEffect(() => {
    setModalOpen('row_editor', editingRow !== null);
    return () => setModalOpen('row_editor', false);
  }, [editingRow, setModalOpen]);

  const handleCloseEditor = useCallback(() => setEditingRow(null), []);

  if (!ready) {
    return (
      <div className="min-h-screen min-h-dvh w-full flex items-center justify-center bg-[#040B16]">
        <div className="text-sm text-sky-300 font-medium">Chargement…</div>
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  const handleNavigate = (
    screen: ScreenId,
    options?: { emplacementFilter?: EmplacementFilter }
  ) => {
    if (screen === 'utilisateurs' && session.role !== 'admin') {
      setActiveScreen('home');
      return;
    }
    if (options?.emplacementFilter) {
      setEmplacementFilter(options.emplacementFilter);
    } else if (screen === 'emplacements') {
      setEmplacementFilter('all');
    }
    if (screen === 'recherche') {
      setSearchPrefill('');
    }
    setActiveScreen(screen);
  };

  const handleJumpToSearch = (query: string) => {
    setSearchPrefill(query);
    setActiveScreen('recherche');
  };

  return (
    <AppShell activeScreen={activeScreen} onNavigate={(s) => handleNavigate(s)}>
      {activeScreen === 'home' && (
        <HomeScreen onJumpToSearch={handleJumpToSearch} onNavigate={handleNavigate} />
      )}
      {activeScreen === 'entrepots' && <EntrepotsScreen onEditRow={setEditingRow} />}
      {activeScreen === 'emplacements' && (
        <EmplacementsScreen
          key={emplacementFilter}
          initialFilter={emplacementFilter}
          onEditRow={setEditingRow}
        />
      )}
      {activeScreen === 'recherche' && (
        <RechercheScreen initialQuery={searchPrefill} onEditRow={setEditingRow} />
      )}
      {activeScreen === 'parametres' && <ParametresScreen />}
      {activeScreen === 'historique' && <HistoriqueScreen />}
      {activeScreen === 'utilisateurs' && <UtilisateursScreen />}

      <RowEditorSheet
        row={editingRow}
        onClose={handleCloseEditor}
        onSave={updateInventoryRow}
        onEmpty={emptyInventoryRow}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <WarehouseProvider>
      <WarehouseApp />
    </WarehouseProvider>
  );
}
