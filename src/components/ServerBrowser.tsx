import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Crown,
  Globe,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Unlock,
  UserX,
  Users,
} from 'lucide-react';
import { ALL_TEAM_COLOR_IDS, SHAPE_PRESET_LABELS, TEAM_COLORS } from '../game/constants.ts';
import {
  type LobbyStatePayload,
  MultiplayerClient,
  fetchServerList,
} from '../network/multiplayerClient.ts';
import type {
  ArenaConfig,
  ChatMessage,
  GameMode,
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
  const [customAddr, setCustomAddr] = useState('');

  const [showCreate, setShowCreate] = useState(false);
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
    botCount: 6,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: true,
    maxLevel: 45,
    teamBalancing: true,
    isPublic: true,
    region: 'US-East',
    teamColors: ['red', 'blue', 'green', 'purple'],
  });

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
      onGameStarted: ({ roomId, arenaConfig, myTankId }) => {
        onEnterOnlineGame({
          roomId,
          arenaConfig,
          myTankId,
          isOwner: lobby?.ownerId === mpClient.clientId,
          initialChat: lobby?.chat ?? [],
        });
      },
      onKicked: (msg) => {
        setLobby(null);
        setErrorMsg(msg);
        refreshServers();
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
    });
  }, [mpClient, onEnterOnlineGame, lobby?.chat, lobby?.ownerId, refreshServers]);

  const selectedCustom = save.customTanks.find((t) => t.id === save.selectedTankId);

  const handleJoinServer = async (srv: ServerListing, password?: string) => {
    if (srv.hasPassword && password === undefined) {
      setPasswordPrompt({ roomId: srv.id, name: srv.name });
      return;
    }
    setErrorMsg(null);
    try {
      await mpClient.connect(customAddr);
      mpClient.joinLobby(
        srv.id,
        save.playerName || 'Player',
        save.selectedColor,
        save.selectedTankId,
        password,
        selectedCustom,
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
        save.selectedTankId,
        selectedCustom,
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
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lobby.settings.mode.toUpperCase()} · {lobby.settings.mapSize} · {lobby.settings.xpMultiplier}x XP · Bots: {lobby.settings.botCount}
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
                    {p.isOwner && (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300 flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" /> Host
                      </span>
                    )}
                  </div>

                  {isOwner && p.id !== mpClient.clientId && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => mpClient.transferOwner(p.id)}
                        className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] font-semibold"
                      >
                        Make Host
                      </button>
                      <button
                        type="button"
                        onClick={() => mpClient.kickPlayer(p.id)}
                        className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-600 dark:text-rose-200 flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" /> Kick
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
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
                  <div key={m.id}>
                    <span className="font-bold" style={{ color: TEAM_COLORS[m.teamColor].fill }}>
                      {m.sender}:{' '}
                    </span>
                    <span>{m.text}</span>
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshServers}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create Lobby</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-4">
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
              onChange={(e) => setCustomAddr(e.target.value)}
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
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
                    <h3 className="font-display font-bold text-base">{srv.name}</h3>
                    {srv.hasPassword && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="text-sky-600 dark:text-sky-300 font-semibold">{srv.mode.replace('_', ' ').toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.mapSize}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.allowCustomTanks ? 'Custom Tanks' : 'Standard Tanks'}</span>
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
                      botCount: nextMode === 'sandbox' ? 0 : p.botCount === 0 ? 6 : p.botCount,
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
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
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

              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {(
                  [
                    ['bossSpawn', 'Bosses'],
                    ['allowCustomTanks', 'Custom Tanks'],
                    ['friendlyFire', 'Friendly Fire'],
                    ['isPublic', 'Public'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(newLobby[key])}
                      onChange={(e) => setNewLobby((p) => ({ ...p, [key]: e.target.checked }))}
                      className="accent-sky-500"
                    />
                    <span className="font-medium">{label}</span>
                  </label>
                ))}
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
    </div>
  );
};
