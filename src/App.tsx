import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine.ts';
import { AboutModal } from './components/AboutModal.tsx';
import { GameView } from './components/GameView.tsx';
import { GarageView } from './components/GarageView.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { ServerBrowser } from './components/ServerBrowser.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { ShapeEditor } from './components/ShapeEditor.tsx';
import { StartingTankModal } from './components/StartingTankModal.tsx';
import { TankEditor } from './components/TankEditor.tsx';
import { DEFAULT_SAVE_DATA } from './game/constants.ts';
import { addOrUpdateShapeInPack, createGamePack, restoreVanillaShapeInPack } from './game/packs.ts';
import { resolveActiveShapeTypes } from './game/shapes.ts';
import { validateAndSanitizeTankConfig } from './game/tanks.ts';
import { MultiplayerClient } from './network/multiplayerClient.ts';
import { loadSaveData, persistSaveData } from './storage/saveSystem.ts';
import type {
  ArenaConfig,
  ChatMessage,
  CustomShapeConfig,
  GameMode,
  LobbyPlayerInfo,
  PlayerSaveData,
  TankClassConfig,
} from './types/game.ts';

type AppScreen = 'menu' | 'playing' | 'editor' | 'shape_editor' | 'garage' | 'servers' | 'settings' | 'about';

const EDITOR_DRAFT_KEY = 'httos_io_editor_draft_v1';

function loadPersistedEditorDraft(): TankClassConfig | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(EDITOR_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const check = validateAndSanitizeTankConfig(parsed);
    return check.valid && check.config ? check.config : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [save, setSave] = useState<PlayerSaveData>(() => structuredClone(DEFAULT_SAVE_DATA));
  const [saveLoaded, setSaveLoaded] = useState(false);

  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return 'playing';
    }
    return 'menu';
  });

  const [activeMode, setActiveMode] = useState<GameMode>('ffa');
  const [pendingStartMode, setPendingStartMode] = useState<GameMode | null>(null);
  const [startingTankId, setStartingTankId] = useState<string | undefined>(undefined);
  const [isOnline, setIsOnline] = useState(false);
  const [onlineIsOwner, setOnlineIsOwner] = useState(false);
  const [onlineIsAdmin, setOnlineIsAdmin] = useState(false);
  const [onlineIsOfficial, setOnlineIsOfficial] = useState(false);
  const [onlineLobbyPlayers, setOnlineLobbyPlayers] = useState<LobbyPlayerInfo[]>([]);
  const [onlineBannedPlayers, setOnlineBannedPlayers] = useState<Array<{ id: string; name: string }>>([]);
  const [onlineArenaConfig, setOnlineArenaConfig] = useState<ArenaConfig | null>(null);
  const [onlineMyTankId, setOnlineMyTankId] = useState<string | null>(null);
  const [onlineChat, setOnlineChat] = useState<ChatMessage[]>([]);
  const [testTankConfig, setTestTankConfig] = useState<TankClassConfig | undefined>(undefined);
  const [editorDraft, setEditorDraft] = useState<TankClassConfig | null>(() => loadPersistedEditorDraft());
  const [shapeEditorDraft, setShapeEditorDraft] = useState<CustomShapeConfig | null>(null);

  const updateEditorDraft = useCallback((next: TankClassConfig | null) => {
    setEditorDraft(next);
    try {
      if (typeof window !== 'undefined') {
        if (next) {
          window.localStorage.setItem(EDITOR_DRAFT_KEY, JSON.stringify(next));
        } else {
          window.localStorage.removeItem(EDITOR_DRAFT_KEY);
        }
      }
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const mpClientRef = useRef<MultiplayerClient | null>(null);
  if (!mpClientRef.current) {
    mpClientRef.current = new MultiplayerClient();
  }

  useEffect(() => {
    loadSaveData().then((loaded) => {
      setSave(loaded);
      soundEngine.updateSettings(loaded.audio);
      setSaveLoaded(true);
    });
  }, []);

  const updateSave = useCallback((updater: (prev: PlayerSaveData) => PlayerSaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      soundEngine.updateSettings(next.audio);
      persistSaveData(next).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = save.ui.uiTheme || 'light';
  }, [save.ui.uiTheme]);

  useEffect(() => {
    if (screen !== 'playing') {
      document.body.dataset.state = 'title';
    }
  }, [screen]);

  const handlePlayOffline = useCallback((mode: GameMode) => {
    setIsOnline(false);
    setOnlineIsOwner(false);
    setOnlineIsAdmin(false);
    setOnlineIsOfficial(false);
    setOnlineArenaConfig(null);
    setOnlineMyTankId(null);
    setTestTankConfig(undefined);
    if (mode === 'test_arena') {
      setStartingTankId(undefined);
      setActiveMode(mode);
      setScreen('playing');
    } else {
      setPendingStartMode(mode);
    }
  }, []);

  const handleConfirmStartingTank = useCallback(
    (chosenTankId: string) => {
      if (!pendingStartMode) return;
      setStartingTankId(chosenTankId);
      setActiveMode(pendingStartMode);
      setPendingStartMode(null);
      setScreen('playing');
    },
    [pendingStartMode],
  );

  const handleTestTank = useCallback((config: TankClassConfig) => {
    updateEditorDraft(config);
    setIsOnline(false);
    setOnlineArenaConfig(null);
    setOnlineMyTankId(null);
    setStartingTankId(undefined);
    setTestTankConfig(config);
    setActiveMode('test_arena');
    setScreen('playing');
  }, [updateEditorDraft]);

  const handleEnterOnlineGame = useCallback(
    (payload: {
      roomId: string;
      arenaConfig: ArenaConfig;
      myTankId: string;
      isOwner: boolean;
      isAdmin: boolean;
      isOfficial: boolean;
      players: LobbyPlayerInfo[];
      bannedPlayers: Array<{ id: string; name: string }>;
      initialChat: ChatMessage[];
    }) => {
      setIsOnline(true);
      setOnlineIsOwner(payload.isOwner);
      setOnlineIsAdmin(payload.isAdmin);
      setOnlineIsOfficial(payload.isOfficial);
      setOnlineLobbyPlayers(payload.players);
      setOnlineBannedPlayers(payload.bannedPlayers);
      setOnlineArenaConfig(payload.arenaConfig);
      setOnlineMyTankId(payload.myTankId);
      setOnlineChat(payload.initialChat);
      setStartingTankId(undefined);
      setTestTankConfig(undefined);
      setActiveMode(payload.arenaConfig.mode);
      setScreen('playing');
    },
    [],
  );

  const handleRecordMatch = useCallback(
    (result: {
      score: number;
      level: number;
      xp?: number;
      kills: number;
      durationSec: number;
      tankName: string;
      mode: GameMode;
      online: boolean;
    }) => {
      updateSave((prev) => ({
        ...prev,
        ...(result.mode !== 'test_arena'
          ? {
              lastMatchXp: Math.max(0, Math.round(result.xp ?? 0)),
              lastMatchLevel: Math.max(1, Math.round(result.level)),
            }
          : {}),
        stats: {
          totalKills: prev.stats.totalKills + result.kills,
          totalDeaths: prev.stats.totalDeaths + 1,
          highScore: Math.max(prev.stats.highScore, result.score),
          gamesPlayed: prev.stats.gamesPlayed + 1,
        },
        matchHistory: [
          {
            id: `m_${Date.now()}`,
            date: Date.now(),
            score: result.score,
            level: result.level,
            kills: result.kills,
            durationSec: result.durationSec,
            tankName: result.tankName,
            mode: result.mode,
            online: result.online,
          },
          ...prev.matchHistory,
        ].slice(0, 25),
      }));
    },
    [updateSave],
  );

  if (!saveLoaded && screen === 'menu') {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-slate-600 dark:text-slate-400 text-sm font-medium">
        Loading Httos.io...
      </div>
    );
  }

  if (screen === 'playing') {
    return (
      <GameView
        mode={activeMode}
        online={isOnline}
        onlineIsOwner={onlineIsOwner}
        onlineIsAdmin={onlineIsAdmin}
        onlineIsOfficial={onlineIsOfficial}
        onlineLobbyPlayers={onlineLobbyPlayers}
        onlineBannedPlayers={onlineBannedPlayers}
        mpClient={mpClientRef.current}
        onlineArenaConfig={onlineArenaConfig}
        onlineMyTankId={onlineMyTankId}
        onlineChat={onlineChat}
        save={save}
        startingTankId={startingTankId}
        testTankConfig={testTankConfig}
        onUpdateSave={updateSave}
        onExitToMenu={() => {
          if (isOnline && mpClientRef.current) {
            mpClientRef.current.leaveLobby();
          }
          setIsOnline(false);
          setOnlineIsOwner(false);
          setOnlineIsAdmin(false);
          setOnlineIsOfficial(false);
          setOnlineLobbyPlayers([]);
          setOnlineBannedPlayers([]);
          setStartingTankId(undefined);
          setScreen('menu');
        }}
        onReturnToEditor={() => {
          setTestTankConfig(undefined);
          setScreen('editor');
        }}
        onRecordMatch={handleRecordMatch}
      />
    );
  }

  if (screen === 'editor') {
    return (
      <TankEditor
        save={save}
        draft={editorDraft}
        onDraftChange={updateEditorDraft}
        onUpdateSave={updateSave}
        onTestTank={handleTestTank}
        onBack={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'shape_editor') {
    const activePack = save.packs.find((p) => p.id === save.activePackId) ?? save.packs[0] ?? null;
    const availableTypes = resolveActiveShapeTypes(activePack?.types ?? save.customShapeTypes ?? [], activePack?.deletedTypeIds ?? []);
    return (
      <ShapeEditor
        initialShape={shapeEditorDraft}
        activePackName={activePack?.name ?? 'Default Game Pack'}
        availableTypes={availableTypes}
        onSave={(savedShape) => {
          updateSave((prev) => {
            let packs = [...prev.packs];
            let target = packs.find((p) => p.id === prev.activePackId) ?? packs[0];
            if (!target) {
              target = createGamePack('My Game Pack', 'Custom tanks and shapes.', { includeVanilla: true });
              packs.push(target);
            }
            const updatedPack = addOrUpdateShapeInPack(target, { ...savedShape, packId: target.id });
            packs = packs.map((p) => (p.id === updatedPack.id ? updatedPack : p));
            return {
              ...prev,
              packs,
              activePackId: updatedPack.id,
              loadedPackIds: Array.from(new Set([...prev.loadedPackIds, updatedPack.id])),
              customShapes: updatedPack.shapes ?? [],
            };
          });
          setShapeEditorDraft(savedShape);
        }}
        onRestoreVanilla={(restored) => {
          if (!restored.replacesStockKind) return;
          updateSave((prev) => {
            const target = prev.packs.find((p) => p.id === prev.activePackId) ?? prev.packs[0];
            if (!target) return prev;
            const updated = restoreVanillaShapeInPack(target, restored.replacesStockKind!);
            return {
              ...prev,
              packs: prev.packs.map((p) => (p.id === updated.id ? updated : p)),
              customShapes: updated.shapes ?? [],
            };
          });
        }}
        onClose={() => setScreen('garage')}
      />
    );
  }

  if (screen === 'garage') {
    return (
      <GarageView
        save={save}
        onUpdateSave={updateSave}
        onEditTank={(tank) => {
          if (tank.isCustom) {
            updateEditorDraft(tank);
          } else {
            const copy: TankClassConfig = {
              ...structuredClone(tank),
              id: `custom_${tank.id}_${Date.now().toString(36)}`,
              name: `${tank.name} Edit`,
              isCustom: true,
              packId: save.activePackId ?? undefined,
            };
            updateEditorDraft(copy);
          }
          setScreen('editor');
        }}
        onEditShape={(shape) => {
          setShapeEditorDraft(shape);
          setScreen('shape_editor');
        }}
        onBack={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'servers') {
    return (
      <ServerBrowser
        save={save}
        mpClient={mpClientRef.current}
        onBack={() => setScreen('menu')}
        onEnterOnlineGame={handleEnterOnlineGame}
      />
    );
  }

  if (screen === 'settings') {
    return (
      <SettingsModal
        save={save}
        onUpdateSave={updateSave}
        onBack={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'about') {
    return <AboutModal onBack={() => setScreen('menu')} />;
  }

  return (
    <>
      <MainMenu
        save={save}
        onUpdateSave={updateSave}
        onPlayOffline={handlePlayOffline}
        onOpenOnline={() => setScreen('servers')}
        onOpenGarage={() => setScreen('garage')}
        onOpenSettings={() => setScreen('settings')}
        onOpenAbout={() => setScreen('about')}
      />
      {pendingStartMode && (
        <StartingTankModal
          mode={pendingStartMode}
          teamColor={save.selectedColor}
          customTanks={pendingStartMode === 'sandbox' ? save.customTanks : []}
          onStart={handleConfirmStartingTank}
          onCancel={() => setPendingStartMode(null)}
        />
      )}
    </>
  );
}
