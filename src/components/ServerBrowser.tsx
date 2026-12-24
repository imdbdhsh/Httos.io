import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Crown,
  Globe,
  Laptop,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Unlock,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_TEAM_COLOR_IDS,
  DEFAULT_ARENA_SIZES,
  DEFAULT_BOT_COUNTS,
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  HARD_MAX_PLAYER_LEVEL,
  LEVEL_LIMIT_PRESETS,
  SHAPE_PRESET_LABELS,
  TEAM_COLORS,
} from '../game/constants.ts';
import { computeEffectiveLevelLimit } from '../game/packs.ts';
import {
  type HostInfo,
  type LobbyStatePayload,
  MultiplayerClient,
  fetchHostInfo,
  fetchServerList,
} from '../network/multiplayerClient.ts';
import type {
  ArenaConfig,
  ChatMessage,
  GameMode,
  LobbyPlayerInfo,
  LobbySettings,
  PlayerSaveData,
  ServerListing,
  ShapeSpawnPreset,
  TeamColorId,
} from '../types/game.ts';

interface ServerBrowserProps {
  save: PlayerSaveData;
  mpClient: MultiplayerClient;
  onBack: () => void;
  onEnterOnlineGame: (payload: {
    roomId: string;
    arenaConfig: ArenaConfig;
    myTankId: string;
    isOwner: boolean;
    isAdmin: boolean;
    isOfficial: boolean;
    players: LobbyPlayerInfo[];
    bannedPlayers: Array<{ id: string; name: string }>;
    initialChat: ChatMessage[];
  }) => void;
}

export const ServerBrowser: React.FC<ServerBrowserProps> = ({
  save,
  mpClient,
  onBack,
  onEnterOnlineGame,
}) => {
  const [servers, setServers] = useState<ServerListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | GameMode>('all');
  const [sortBy, setSortBy] = useState<'players' | 'ping'>('players');
  const [customAddr, setCustomAddr] = useState(() => {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem('httos_io_custom_server') || '' : '';
    } catch {
      return '';
    }
  });

  const [showCreate, setShowCreate] = useState(false);
  const [showHostGuide, setShowHostGuide] = useState(false);
  const [hostInfo, setHostInfo] = useState<HostInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [passwordPrompt, setPasswordPrompt] = useState<{ roomId: string; name: string } | null>(null);
  const [joinPassword, setJoinPassword] = useState('');

  const [lobby, setLobby] = useState<LobbyStatePayload | null>(null);
  const [chatText, setChatText] = useState('');

  const [newLobby, setNewLobby] = useState<LobbySettings>({
    name: `${save.playerName || 'Player'}'s Room`,
    mode: 'ffa',
    maxPlayers: 16,
    hasPassword: false,
    password: '',
    mapSize: 'medium',
    xpMultiplier: 1.5,
    shapeSpawnRate: 1.1,
    shapePreset: save.ui.shapePreset,
    rareShapeMultiplier: save.ui.rareShapeMultiplier,
    botCount: DEFAULT_BOT_COUNTS.fallback,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: false,
    allowAdminMode: true,
    noCheats: false,
    maxLevel: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    levelCapEnabled: true,
    instantMaxLevel: false,
    infiniteLevels: false,
    activePackId: null,
    activePackName: null,
    activePackIds: [],
    activePackMeta: [],
    activePackTanks: [],
    activePackShapes: [],
    activePackTypes: [],
    activeDeletedShapeIds: [],
    activeDeletedTankIds: [],
    activeContentEnabled: { tanks: true, shapes: true, types: true, upgrades: true },
    teamBalancing: true,
    isPublic: true,
    region: 'US-East',
    teamColors: ['red', 'blue', 'green', 'purple'],
  });

  const rebuildSelectedPacks = (nextIds: string[]) => {
    const selectedPacks = save.packs.filter((pk) => nextIds.includes(pk.id));
    const mergedTanks = selectedPacks.flatMap((pk) => pk.tanks.filter((t) => t.isCustom));
    const seenTankIds = new Set<string>();
    const dedupedTanks = mergedTanks.filter((t) => {
      if (seenTankIds.has(t.id)) return false;
      seenTankIds.add(t.id);
      return true;
    });

    const mergedShapes = selectedPacks.flatMap((pk) => pk.shapes ?? []);
    const seenShapeIds = new Set<string>();
    const dedupedShapes = mergedShapes.filter((s) => {
      if (seenShapeIds.has(s.id)) return false;
      seenShapeIds.add(s.id);
      return true;
    });

    const mergedTypes = selectedPacks.flatMap((pk) => pk.types ?? []);
    const seenTypeIds = new Set<string>();
    const dedupedTypes = mergedTypes.filter((t) => {
      if (seenTypeIds.has(t.id)) return false;
      seenTypeIds.add(t.id);
      return true;
    });

    const deletedShapeIds = Array.from(new Set(selectedPacks.flatMap((pk) => pk.deletedStockShapeIds ?? [])));
    const deletedTankIds = Array.from(new Set(selectedPacks.flatMap((pk) => pk.deletedStockTankIds ?? [])));

    const meta = selectedPacks.map((pk) => ({
      id: pk.id,
      name: pk.name,
      version: pk.version,
      tankCount: pk.tanks.filter((t) => t.isCustom).length,
      shapeCount: (pk.shapes ?? []).length,
      typeCount: (pk.types ?? []).length,
      isGamePack: true,
    }));
    setNewLobby((p) => ({
      ...p,
      activePackIds: selectedPacks.map((pk) => pk.id),
      activePackId: selectedPacks[0]?.id ?? null,
      activePackName:
        selectedPacks.length === 1
          ? selectedPacks[0].name
          : selectedPacks.length > 1
          ? `${selectedPacks.length} Game Packs`
          : null,
      activePackMeta: meta,
      activePackTanks: dedupedTanks,
      activePackShapes: dedupedShapes,
      activePackTypes: dedupedTypes,
      activeDeletedShapeIds: deletedShapeIds,
      activeDeletedTankIds: deletedTankIds,
    }));
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const openHostGuideModal = () => {
    setShowHostGuide(true);
    fetchHostInfo()
      .then((info) => {
        setHostInfo(info);
        if (info.noCheatsDefault) {
          setNewLobby((p) => ({
            ...p,
            noCheats: true,
            allowAdminMode: false,
            allowCustomTanks: false,
            instantMaxLevel: false,
            infiniteLevels: false,
          }));
        }
      })
      .catch(() => setHostInfo(null));
  };

  const refreshServers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchServerList(customAddr);
      setServers(list);
    } catch {
      setErrorMsg('Could not load servers.');
    } finally {
      setLoading(false);
    }
  }, [customAddr]);

  useEffect(() => {
    refreshServers();
  }, [refreshServers]);

  useEffect(() => {
    mpClient.setEvents({
      onLobbyState: (state) => {
        setLobby(state);
        setShowCreate(false);
      },
      onChat: (msg) => {
        setLobby((prev) => (prev ? { ...prev, chat: [...prev.chat, msg].slice(-40) } : prev));
      },
      onGameStarted: ({
        roomId,
        arenaConfig,
        myTankId,
        isAdmin,
        isOwner,
        activePackTanks,
        activePackShapes,
        activePackTypes,
        activeDeletedShapeIds,
        activeContentEnabled,
      }) => {
        const officialRoom = roomId.startsWith('official_');
        const ownerBool = Boolean(isOwner ?? lobby?.ownerId === mpClient.clientId);
        const meInLobby = lobby?.players.find((p) => p.id === mpClient.clientId);
        onEnterOnlineGame({
          roomId,
          arenaConfig: {
            ...arenaConfig,
            ...(activePackTanks ? { activePackTanks } : {}),
            ...(activePackShapes ? { activePackShapes } : {}),
            ...(activePackTypes ? { activePackTypes } : {}),
            ...(activeDeletedShapeIds ? { activeDeletedShapeIds } : {}),
            ...(activeContentEnabled ? { activeContentEnabled } : {}),
          },
          myTankId,
          isOwner: ownerBool,
          isAdmin: Boolean(isAdmin ?? (ownerBool || meInLobby?.isAdmin)),
          isOfficial: officialRoom,
          players: lobby?.players ?? [],
          bannedPlayers: lobby?.bannedPlayers ?? [],
          initialChat: lobby?.chat ?? [],
        });
      },
      onKicked: (msg) => {
        setLobby(null);
        setErrorMsg(msg);
        refreshServers();
      },
      onMissingPack: (packs) => {
        if (packs.length > 0) {
          const summary = packs.map((pk) => `${pk.name} (v${pk.version})`).join(', ');
          setErrorMsg(`Missing/outdated custom pack: ${summary}. Server will sync active tank definitions.`);
        }
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
    });
  }, [mpClient, onEnterOnlineGame, lobby?.chat, lobby?.ownerId, lobby?.players, lobby?.bannedPlayers, refreshServers]);

  const handleJoinServer = async (srv: ServerListing, password?: string) => {
    if (srv.hasPassword && password === undefined) {
      setPasswordPrompt({ roomId: srv.id, name: srv.name });
      return;
    }
    setErrorMsg(null);
    try {
      await mpClient.connect(customAddr);
      const clientPackVersions: Record<string, number> = {};
      for (const pk of save.packs) {
        clientPackVersions[pk.id] = pk.version;
      }
      mpClient.joinLobby(
        srv.id,
        save.playerName || 'Player',
        save.selectedColor,
        'tank',
        password,
        undefined,
        clientPackVersions,
      );
      setPasswordPrompt(null);
      setJoinPassword('');
    } catch {
      setErrorMsg('Could not connect to server.');
    }
  };

  const handleCreateLobby = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await mpClient.connect(customAddr);
      mpClient.createLobby(
        save.playerName || 'Host',
        newLobby,
        'tank',
        undefined,
      );
    } catch {
      setErrorMsg('Could not create lobby.');
    }
  };

  const filteredServers = servers
    .filter((s) => (modeFilter === 'all' ? true : s.mode === modeFilter))
    .filter(
      (s) =>
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.region.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sortBy === 'players' ? b.playerCount - a.playerCount : a.ping - b.ping,
    );

  // Lobby Waiting Room
  if (lobby) {
    const isOwner = lobby.ownerId === mpClient.clientId;
    const me = lobby.players.find((p) => p.id === mpClient.clientId);
    const isAdmin = isOwner || Boolean(me?.isAdmin);
    const bannedList = lobby.bannedPlayers ?? [];
    return (
      <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                mpClient.leaveLobby();
                setLobby(null);
                refreshServers();
              }}
              className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Leave</span>
            </button>
            <div>
              <h1 className="font-display text-lg font-bold flex items-center gap-2">
                <span>{lobby.settings.name}</span>
                {lobby.locked && <Lock className="w-4 h-4 text-amber-500" />}
                {Boolean(lobby.settings.activePackTanks && lobby.settings.activePackTanks.length > 0) && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold tracking-wide uppercase">
                    CUSTOM
                  </span>
                )}
                {lobby.settings.noCheats && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold tracking-wide uppercase">
                    NO CHEATS
                  </span>
                )}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lobby.settings.mode.toUpperCase()} · {lobby.settings.mapSize} · {lobby.settings.xpMultiplier}x XP · Bots: {lobby.settings.botCount} · {lobby.settings.infiniteLevels ? '∞ Levels' : `Max Lv ${lobby.settings.effectiveLevelLimit ?? lobby.settings.maxLevel}`}
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => mpClient.lockLobby(!lobby.locked)}
                className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
              >
                {lobby.locked ? <Unlock className="w-4 h-4 text-amber-500" /> : <Lock className="w-4 h-4" />}
                <span>{lobby.locked ? 'Unlock' : 'Lock'}</span>
              </button>
              <button
                type="button"
                onClick={() => mpClient.startGame()}
                className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold flex items-center gap-1.5"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start</span>
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Players */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <h2 className="font-display font-bold text-sm">
              Players: {lobby.players.length} / {lobby.settings.maxPlayers}
            </h2>
            <div className="flex flex-col gap-2">
              {lobby.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{ backgroundColor: TEAM_COLORS[p.teamColor].fill }}
                    />
                    <span className="font-semibold text-sm">{p.name}</span>
                    {p.isOwner ? (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300 flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" /> Host
                      </span>
                    ) : p.isAdmin ? (
                      <span className="text-[11px] font-bold text-sky-600 dark:text-sky-300 flex items-center gap-1">
                        <Shield className="w-3.5 h-3.5" /> Admin
                      </span>
                    ) : null}
                  </div>

                  {isAdmin && p.id !== mpClient.clientId && !p.isOwner && (isOwner || !p.isAdmin) && (
                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => mpClient.setAdmin(p.id, !p.isAdmin)}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-bold ${
                              p.isAdmin
                                ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200 hover:bg-sky-500/30'
                                : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {p.isAdmin ? 'Remove Admin' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => mpClient.transferOwner(p.id)}
                            className="px-2.5 py-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] font-semibold"
                          >
                            Make Host
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => mpClient.kickPlayer(p.id)}
                        className="px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-semibold text-amber-700 dark:text-amber-200 flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" /> Kick
                      </button>
                      <button
                        type="button"
                        onClick={() => mpClient.banPlayer(p.id)}
                        className="px-2.5 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-600 dark:text-rose-200 flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" /> Ban
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {isAdmin && bannedList.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
                <h3 className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  Banned Players ({bannedList.length})
                </h3>
                <div className="flex flex-col gap-1.5">
                  {bannedList.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-rose-500/8 border border-rose-500/25 text-xs"
                    >
                      <span className="font-semibold">{b.name}</span>
                      <button
                        type="button"
                        onClick={() => mpClient.unbanPlayer(b.id)}
                        className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold hover:border-emerald-500"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isOwner && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-auto pt-2">
                Waiting for host to start...
              </p>
            )}
          </div>

          {/* Chat */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <h2 className="font-display font-bold text-sm">Chat</h2>
            <div className="flex-1 min-h-[220px] max-h-80 overflow-y-auto bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-1.5 text-xs">
              {lobby.chat.length === 0 ? (
                <span className="text-slate-400">No messages yet.</span>
              ) : (
                lobby.chat.map((m) => (
                  <div key={m.id} className="flex items-baseline gap-1.5">
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">
                      {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <div className="min-w-0 break-words">
                      <span className="font-bold" style={{ color: TEAM_COLORS[m.teamColor].fill }}>
                        {m.sender}:{' '}
                      </span>
                      <span>{m.text}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                mpClient.sendChat(chatText.trim());
                setChatText('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                maxLength={140}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Message..."
                className="flex-1 h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
              />
              <button
                type="submit"
                className="px-4 h-9 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <h1 className="font-display text-xl font-bold">Servers</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openHostGuideModal}
            className="h-10 px-3.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 text-xs font-bold flex items-center gap-1.5"
          >
            <Laptop className="w-4 h-4" />
            <span>Host on Your Device</span>
          </button>
          <button
            type="button"
            onClick={refreshServers}
            className="h-10 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-10 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create Lobby</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-4">
        {/* Online Lobbies Down Notice */}
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-amber-500/15 border border-amber-500/45 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Notice:</strong> Online lobbies are currently down and may never actually come online. You can still self-host a server (including a <strong>No Cheats</strong> lobby) on your own device using the <strong>Host on Your Device</strong> button above.
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-700 dark:text-rose-200 font-semibold">
            {errorMsg}
          </div>
        )}

        {/* Search & Filter */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search servers..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
            />
          </div>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | GameMode)}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
          >
            <option value="all">All Modes</option>
            <option value="ffa">Free For All</option>
            <option value="two_teams">2 Teams</option>
            <option value="four_teams">4 Teams</option>
            <option value="sandbox">Sandbox</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'players' | 'ping')}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
          >
            <option value="players">Players</option>
            <option value="ping">Ping</option>
          </select>
          <div className="md:col-span-4 flex gap-2">
            <input
              type="text"
              value={customAddr}
              onChange={(e) => {
                setCustomAddr(e.target.value);
                try {
                  window.localStorage.setItem('httos_io_custom_server', e.target.value);
                } catch {
                  // Ignore storage quota errors
                }
              }}
              placeholder="Server IP / URL (optional)"
              className="flex-1 h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
            />
            <button
              type="button"
              onClick={refreshServers}
              className="px-3 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold whitespace-nowrap border border-slate-200 dark:border-slate-700"
            >
              Connect
            </button>
          </div>
        </div>

        {/* Server List */}
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading servers...</div>
        ) : filteredServers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
            No servers found. Create a lobby above!
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredServers.map((srv) => (
              <div
                key={srv.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
                    <h3 className="font-display font-bold text-base">{srv.name}</h3>
                    {srv.hasCustomTanks && (
                      <span
                        data-testid={`server-custom-badge-${srv.id}`}
                        title={
                          srv.activePackName
                            ? `Active Pack: ${srv.activePackName} (${srv.customTankCount} custom tanks)`
                            : `${srv.customTankCount} custom tank${srv.customTankCount === 1 ? '' : 's'} active`
                        }
                        className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold tracking-wider uppercase shadow-xs"
                      >
                        CUSTOM
                      </span>
                    )}
                    {srv.noCheats && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold tracking-wider uppercase shadow-xs">
                        NO CHEATS
                      </span>
                    )}
                    {srv.hasPassword && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="text-sky-600 dark:text-sky-300 font-semibold">{srv.mode.replace('_', ' ').toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.mapSize}</span>
                    <span aria-hidden="true">·</span>
                    <span>Max Lv {srv.effectiveLevelLimit ?? DEFAULT_CONFIGURED_LEVEL_LIMIT}</span>
                    {srv.hasCustomTanks && srv.activePackName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">
                          Pack: {srv.activePackName} ({srv.customTankCount})
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{srv.bossSpawn ? 'Bosses ON' : 'Bosses OFF'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right font-mono text-xs tabular-nums">
                    <div className="font-bold flex items-center justify-end gap-1">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>{srv.playerCount} / {srv.maxPlayers}</span>
                    </div>
                    <div className="text-emerald-600 dark:text-emerald-400">{srv.ping} ms</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJoinServer(srv)}
                    className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-sm"
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Password Prompt Modal */}
      {passwordPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = servers.find((s) => s.id === passwordPrompt.roomId);
              if (target) handleJoinServer(target, joinPassword);
            }}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 flex flex-col gap-4"
          >
            <h3 className="font-display font-bold text-lg">Password for {passwordPrompt.name}</h3>
            <input
              type="password"
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="Password..."
              className="h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordPrompt(null)}
                className="px-4 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 h-9 rounded-lg bg-sky-500 text-white text-xs font-bold"
              >
                Join
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Lobby Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateLobby}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Create Lobby</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Server:</label>
                <input
                  type="text"
                  required
                  maxLength={36}
                  value={newLobby.name}
                  onChange={(e) => setNewLobby((p) => ({ ...p, name: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Mode:</label>
                <select
                  value={newLobby.mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as GameMode;
                    setNewLobby((p) => ({
                      ...p,
                      mode: nextMode,
                      botCount: nextMode === 'sandbox' ? 0 : p.botCount === 0 ? DEFAULT_BOT_COUNTS.fallback : p.botCount,
                    }));
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ffa">Free For All</option>
                  <option value="two_teams">2 Teams</option>
                  <option value="four_teams">4 Teams</option>
                  <option value="sandbox">Sandbox</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Max Players: {newLobby.maxPlayers}</label>
                <input
                  type="range"
                  min={2}
                  max={40}
                  value={newLobby.maxPlayers}
                  onChange={(e) => setNewLobby((p) => ({ ...p, maxPlayers: Number(e.target.value) }))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Bots: {newLobby.botCount}</label>
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={newLobby.botCount}
                  onChange={(e) => setNewLobby((p) => ({ ...p, botCount: Number(e.target.value) }))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Map Size</label>
                <select
                  value={newLobby.mapSize}
                  onChange={(e) => setNewLobby((p) => ({ ...p, mapSize: e.target.value as LobbySettings['mapSize'] }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="small">Small ({DEFAULT_ARENA_SIZES.small}px)</option>
                  <option value="medium">Medium ({DEFAULT_ARENA_SIZES.medium}px)</option>
                  <option value="large">Large ({DEFAULT_ARENA_SIZES.large}px)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">XP Rate: {newLobby.xpMultiplier}x</label>
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.5}
                  value={newLobby.xpMultiplier}
                  onChange={(e) => setNewLobby((p) => ({ ...p, xpMultiplier: Number(e.target.value) }))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Shape Preset</label>
                <select
                  value={newLobby.shapePreset ?? 'standard'}
                  onChange={(e) => setNewLobby((p) => ({ ...p, shapePreset: e.target.value as ShapeSpawnPreset }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  {(Object.keys(SHAPE_PRESET_LABELS) as ShapeSpawnPreset[]).map((preset) => (
                    <option key={preset} value={preset}>
                      {SHAPE_PRESET_LABELS[preset]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-semibold mb-1">Password (optional)</label>
                <input
                  type="password"
                  value={newLobby.password || ''}
                  onChange={(e) =>
                    setNewLobby((p) => ({
                      ...p,
                      password: e.target.value,
                      hasPassword: e.target.value.trim().length > 0,
                    }))
                  }
                  placeholder="Optional"
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                />
              </div>

              {/* Maximum Player Level Controls */}
              {(() => {
                const chosenPackTanks =
                  !newLobby.noCheats && newLobby.allowCustomTanks
                    ? (newLobby.activePackTanks ?? [])
                    : [];
                const previewLimit = computeEffectiveLevelLimit(
                  newLobby.configuredLevelLimit ?? newLobby.maxLevel ?? DEFAULT_CONFIGURED_LEVEL_LIMIT,
                  chosenPackTanks,
                );
                return (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Maximum Player Level
                      </span>
                      <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                        {!newLobby.noCheats && newLobby.infiniteLevels
                          ? `Effective: ∞ (upgrades capped at Lv ${previewLimit.effectiveLevelLimit})`
                          : `Effective: Lv ${newLobby.mode === 'sandbox' && newLobby.levelCapEnabled === false ? HARD_MAX_PLAYER_LEVEL : previewLimit.effectiveLevelLimit}`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {LEVEL_LIMIT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setNewLobby((p) => ({
                              ...p,
                              maxLevel: preset,
                              configuredLevelLimit: preset,
                            }))
                          }
                          className={`px-2.5 py-1 rounded-md font-mono font-bold border ${
                            (newLobby.configuredLevelLimit ?? newLobby.maxLevel) === preset
                              ? 'bg-sky-500 text-white border-sky-500'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                      <input
                        type="number"
                        aria-label="Custom maximum player level"
                        min={15}
                        max={HARD_MAX_PLAYER_LEVEL}
                        value={newLobby.configuredLevelLimit ?? newLobby.maxLevel}
                        onChange={(e) => {
                          const v = Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(Number(e.target.value) || DEFAULT_CONFIGURED_LEVEL_LIMIT)));
                          setNewLobby((p) => ({ ...p, maxLevel: v, configuredLevelLimit: v }));
                        }}
                        className="w-20 h-7 px-2 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                      />
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={200}
                      step={1}
                      value={Math.min(200, newLobby.configuredLevelLimit ?? newLobby.maxLevel)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setNewLobby((p) => ({ ...p, maxLevel: v, configuredLevelLimit: v }));
                      }}
                      className="w-full accent-sky-500"
                    />
                    {previewLimit.autoExpanded && newLobby.levelCapEnabled !== false && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        Auto-expanded from {previewLimit.configuredLevelLimit} to {previewLimit.effectiveLevelLimit} for custom tanks in the selected pack.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Game Pack Selector (All non-NoCheats Custom Lobbies) */}
              {!newLobby.noCheats && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-amber-500/8 border border-amber-500/30 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-amber-800 dark:text-amber-200">
                      Game Packs (Tanks, Shapes &amp; Types)
                    </label>
                    <button
                      type="button"
                      onClick={() => rebuildSelectedPacks([])}
                      className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Vanilla Only
                    </button>
                  </div>
                  {save.packs.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      No Game Packs yet. Create one in the Garage to distribute custom tanks, shapes, and Types to players.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                      {save.packs.map((pk) => {
                        const selected = (newLobby.activePackIds ?? []).includes(pk.id);
                        return (
                          <label
                            key={pk.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer text-xs ${
                              selected
                                ? 'bg-amber-500/15 border-amber-500/50 text-slate-900 dark:text-white font-semibold'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={(e) => {
                                  const prevIds = newLobby.activePackIds ?? [];
                                  const nextIds = e.target.checked
                                    ? Array.from(new Set([...prevIds, pk.id]))
                                    : prevIds.filter((id) => id !== pk.id);
                                  rebuildSelectedPacks(nextIds);
                                }}
                                className="accent-amber-500"
                              />
                              <span className="truncate">{pk.name}</span>
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                              {pk.tanks.length}T · {(pk.shapes ?? []).length}S
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {/* Server Content Toggles */}
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Categories:</span>
                    {(['tanks', 'shapes', 'types', 'upgrades'] as const).map((cat) => {
                      const toggles = newLobby.activeContentEnabled ?? { tanks: true, shapes: true, types: true, upgrades: true };
                      return (
                        <label key={cat} className="flex items-center gap-1 cursor-pointer capitalize">
                          <input
                            type="checkbox"
                            checked={toggles[cat]}
                            onChange={(e) =>
                              setNewLobby((p) => ({
                                ...p,
                                activeContentEnabled: {
                                  ...(p.activeContentEnabled ?? { tanks: true, shapes: true, types: true, upgrades: true }),
                                  [cat]: e.target.checked,
                                },
                              }))
                            }
                            className="accent-amber-500"
                          />
                          <span>{cat}</span>
                        </label>
                      );
                    })}
                  </div>

                  {/* Rare Shapes & Types Multiplier */}
                  <label className="flex items-center gap-3 pt-1 text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      Rare Shape / Type Roll: <strong className="font-mono">{(newLobby.rareShapeMultiplier ?? 1).toFixed(1)}×</strong>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={newLobby.rareShapeMultiplier ?? 1}
                      onChange={(e) => setNewLobby((p) => ({ ...p, rareShapeMultiplier: Number(e.target.value) }))}
                      className="flex-1 accent-amber-500"
                    />
                  </label>
                </div>
              )}

              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newLobby.bossSpawn)}
                    onChange={(e) => setNewLobby((p) => ({ ...p, bossSpawn: e.target.checked }))}
                    className="accent-sky-500"
                  />
                  <span className="font-medium">Bosses</span>
                </label>

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newLobby.noCheats)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setNewLobby((p) => ({
                        ...p,
                        noCheats: enabled,
                        allowAdminMode: enabled ? false : p.allowAdminMode,
                        allowCustomTanks: enabled ? false : p.allowCustomTanks,
                        instantMaxLevel: enabled ? false : p.instantMaxLevel,
                        infiniteLevels: enabled ? false : p.infiniteLevels,
                        activePackId: enabled ? null : p.activePackId,
                        activePackName: enabled ? null : p.activePackName,
                        activePackTanks: enabled ? [] : p.activePackTanks,
                      }));
                    }}
                    className="accent-emerald-600"
                  />
                  <span className="font-bold text-emerald-800 dark:text-emerald-200">No Cheats Lobby</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border ${
                    !newLobby.noCheats
                      ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 cursor-pointer'
                      : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(newLobby.noCheats)}
                    checked={!newLobby.noCheats && Boolean(newLobby.allowCustomTanks)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      const defaultPack = save.packs.find((pk) => pk.id === save.activePackId) ?? save.packs[0];
                      setNewLobby((p) => ({
                        ...p,
                        allowCustomTanks: enabled,
                        activePackIds: enabled && defaultPack ? [defaultPack.id] : [],
                        activePackId: enabled && defaultPack ? defaultPack.id : null,
                        activePackName: enabled && defaultPack ? defaultPack.name : null,
                        activePackMeta:
                          enabled && defaultPack
                            ? [{ id: defaultPack.id, name: defaultPack.name, version: defaultPack.version, tankCount: defaultPack.tanks.filter((t) => t.isCustom).length }]
                            : [],
                        activePackTanks: enabled && defaultPack ? defaultPack.tanks : [],
                      }));
                    }}
                    className="accent-sky-500"
                  />
                  <span className="font-medium">Allow Custom Tanks</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border ${
                    !newLobby.noCheats
                      ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 cursor-pointer'
                      : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(newLobby.noCheats)}
                    checked={!newLobby.noCheats && newLobby.allowAdminMode !== false}
                    onChange={(e) => setNewLobby((p) => ({ ...p, allowAdminMode: e.target.checked }))}
                    className="accent-sky-500"
                  />
                  <span className="font-medium">Admin Mode</span>
                </label>

                {!newLobby.noCheats && (
                  <label className="flex items-center gap-2 p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/35 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(newLobby.infiniteLevels)}
                      onChange={(e) => setNewLobby((p) => ({ ...p, infiniteLevels: e.target.checked }))}
                      className="accent-indigo-500"
                    />
                    <span className="font-bold text-indigo-800 dark:text-indigo-200">Infinite Levels</span>
                  </label>
                )}

                {newLobby.mode === 'sandbox' && !newLobby.noCheats && (
                  <>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newLobby.levelCapEnabled !== false}
                        onChange={(e) => setNewLobby((p) => ({ ...p, levelCapEnabled: e.target.checked }))}
                        className="accent-sky-500"
                      />
                      <span className="font-medium">Level Cap Enabled</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(newLobby.instantMaxLevel)}
                        onChange={(e) => setNewLobby((p) => ({ ...p, instantMaxLevel: e.target.checked }))}
                        className="accent-sky-500"
                      />
                      <span className="font-medium">Instant Max Level</span>
                    </label>
                  </>
                )}

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newLobby.friendlyFire)}
                    onChange={(e) => setNewLobby((p) => ({ ...p, friendlyFire: e.target.checked }))}
                    className="accent-sky-500"
                  />
                  <span className="font-medium">Friendly Fire</span>
                </label>

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newLobby.isPublic)}
                    onChange={(e) => setNewLobby((p) => ({ ...p, isPublic: e.target.checked }))}
                    className="accent-sky-500"
                  />
                  <span className="font-medium">Public</span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Team Colors</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_TEAM_COLOR_IDS.map((cid: TeamColorId) => {
                    const selected = newLobby.teamColors.includes(cid);
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() =>
                          setNewLobby((p) => {
                            const has = p.teamColors.includes(cid);
                            const next = has
                              ? p.teamColors.filter((c) => c !== cid)
                              : [...p.teamColors, cid];
                            return { ...p, teamColors: next.length >= 2 ? next : p.teamColors };
                          })
                        }
                        className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 ${
                          selected
                            ? 'border-sky-500 bg-sky-500/12 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: TEAM_COLORS[cid].fill }} />
                        <span>{TEAM_COLORS[cid].name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Self-Host on Your Device Modal */}
      {showHostGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 my-auto text-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold flex items-center gap-2">
                <Laptop className="w-5 h-5 text-sky-500" />
                <span>Host on Your Device</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowHostGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Run your own Httos.io server right from your PC or laptop so friends on your Wi-Fi or LAN can join with full Owner/Admin controls.
            </p>

            {hostInfo && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex flex-col gap-2 text-xs">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  Detected Local Server Address (Port {hostInfo.port})
                </div>
                {hostInfo.lanAddresses.length > 0 ? (
                  hostInfo.lanAddresses.map((addr) => {
                    const url = `http://${addr}:${hostInfo.port}`;
                    return (
                      <div key={addr} className="flex items-center justify-between gap-2 font-mono bg-white/80 dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="truncate">{url}</span>
                        <button
                          type="button"
                          onClick={() => copyText(addr, url)}
                          className="shrink-0 px-2 py-1 rounded bg-sky-500 text-white font-sans font-bold flex items-center gap-1"
                        >
                          {copiedKey === addr ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === addr ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="font-mono text-slate-600 dark:text-slate-300">
                    http://localhost:{hostInfo.port}
                  </div>
                )}
              </div>
            )}

            <ol className="list-decimal list-inside space-y-2 text-xs text-slate-700 dark:text-slate-300">
              <li>Make sure Node.js 20+ is installed on your computer.</li>
              <li>Open a terminal inside your Httos.io project folder and run one of these commands:</li>
            </ol>

            <div className="flex flex-col gap-2 text-xs">
              {[
                { key: 'prod', label: 'Build & Start (Standard)', cmd: 'npm run build && npm start' },
                { key: 'dev', label: 'Quick Start (Standard Dev)', cmd: 'npx tsx server.ts' },
                { key: 'prod_nc', label: 'Build & Start (No Cheats Lobby)', cmd: 'NO_CHEATS=1 npm run build && NO_CHEATS=1 npm start' },
                { key: 'dev_nc', label: 'Quick Start (No Cheats Dev)', cmd: 'NO_CHEATS=1 npx tsx server.ts' },
              ].map((item) => (
                <div key={item.key} className="rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-1.5">
                  <span className={`text-[11px] font-semibold ${item.key.endsWith('_nc') ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {item.label}
                  </span>
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <code className="truncate text-sky-700 dark:text-sky-300">{item.cmd}</code>
                    <button
                      type="button"
                      onClick={() => copyText(item.key, item.cmd)}
                      className="shrink-0 px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 font-sans font-bold flex items-center gap-1"
                    >
                      {copiedKey === item.key ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              3. Share the local address above with friends on the same network, or have them paste it into <strong>Server IP / URL</strong> and click <strong>Connect</strong>.
            </p>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowHostGuide(false)}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
