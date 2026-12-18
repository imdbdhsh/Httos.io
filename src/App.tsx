import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine.ts';
import { AboutModal } from './components/AboutModal.tsx';
import { GameView } from './components/GameView.tsx';
import { GarageView } from './components/GarageView.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { ServerBrowser } from './components/ServerBrowser.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { TankEditor } from './components/TankEditor.tsx';
import { DEFAULT_SAVE_DATA } from './game/constants.ts';
import { validateAndSanitizeTankConfig } from './game/tanks.ts';
import { MultiplayerClient } from './network/multiplayerClient.ts';
import { loadSaveData, persistSaveData } from './storage/saveSystem.ts';
import type {
  ArenaConfig,
  ChatMessage,
  GameMode,
  PlayerSaveData,
  TankClassConfig,
} from './types/game.ts';

type AppScreen = 'menu' | 'playing' | 'editor' | 'garage' | 'servers' | 'settings' | 'about';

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
  const [isOnline, setIsOnline] = useState(false);
  const [onlineIsOwner, setOnlineIsOwner] = useState(false);
  const [onlineArenaConfig, setOnlineArenaConfig] = useState<ArenaConfig | null>(null);
  const [onlineMyTankId, setOnlineMyTankId] = useState<string | null>(null);
  const [onlineChat, setOnlineChat] = useState<ChatMessage[]>([]);
  const [testTankConfig, setTestTankConfig] = useState<TankClassConfig | undefined>(undefined);
  const [editorDraft, setEditorDraft] = useState<TankClassConfig | null>(() => loadPersistedEditorDraft());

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
    setOnlineArenaConfig(null);
    setOnlineMyTankId(null);
    setTestTankConfig(undefined);
    setActiveMode(mode);
    setScreen('playing');
  }, []);

  const handleTestTank = useCallback((config: TankClassConfig) => {
    updateEditorDraft(config);
    setIsOnline(false);
    setOnlineArenaConfig(null);
    setOnlineMyTankId(null);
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
      initialChat: ChatMessage[];
    }) => {
      setIsOnline(true);
      setOnlineIsOwner(payload.isOwner);
      setOnlineArenaConfig(payload.arenaConfig);
      setOnlineMyTankId(payload.myTankId);
      setOnlineChat(payload.initialChat);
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
      kills: number;
      durationSec: number;
      tankName: string;
      mode: GameMode;
      online: boolean;
    }) => {
      updateSave((prev) => ({
        ...prev,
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
            ...result,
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
        mpClient={mpClientRef.current}
        onlineArenaConfig={onlineArenaConfig}
        onlineMyTankId={onlineMyTankId}
        onlineChat={onlineChat}
        save={save}
        testTankConfig={testTankConfig}
        onUpdateSave={updateSave}
        onExitToMenu={() => {
          if (isOnline && mpClientRef.current) {
            mpClientRef.current.leaveLobby();
          }
          setIsOnline(false);
          setOnlineIsOwner(false);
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

  if (screen === 'garage') {
    return (
      <GarageView
        save={save}
        onUpdateSave={updateSave}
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
    <MainMenu
      save={save}
      onUpdateSave={updateSave}
      onPlayOffline={handlePlayOffline}
      onOpenOnline={() => setScreen('servers')}
      onOpenEditor={() => setScreen('editor')}
      onOpenGarage={() => setScreen('garage')}
      onOpenSettings={() => setScreen('settings')}
      onOpenAbout={() => setScreen('about')}
    />
  );
}
