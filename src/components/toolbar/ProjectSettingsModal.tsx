import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Gamepad2,
  KeyRound,
  Link2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Unplug,
  X,
} from 'lucide-react';
import type { TouchControlsConfig } from '../../engine/core/types';
import {
  RESOLUTION_PRESETS,
  type NexusProject,
  type ProjectSettings,
  type ResolutionPresetId,
  type StageOrientation,
} from '../../project/models/project';
import { clamp } from '../../utils/format';
import { NumericInput } from '../common/NumericInput';

export type McpClientPreset = 'claude' | 'cursor' | 'windsurf' | 'http';

export interface McpClientSettings {
  enabled: boolean;
  token: string;
  clientPreset: McpClientPreset;
  customJson?: string;
  verifiedAt?: number | null;
}

export interface McpServerStatus {
  ok?: boolean;
  enabled: boolean;
  tokenConfigured: boolean;
  clientPreset: McpClientPreset;
  protocolVersion: string;
  toolCount: number;
  connectedEditors: number;
  lastActivityAt: number | null;
}

interface ProjectSettingsModalProps {
  open: boolean;
  project: NexusProject;
  mcpConfig?: McpClientSettings;
  onSaveMcpConfig?: (next: McpClientSettings) => void;
  onClose: () => void;
  onSave: (name: string, settings: ProjectSettings) => void;
}

const DEFAULT_TOUCH_CONFIG: TouchControlsConfig = {
  enabledByDefault: false,
  mode: 'fixed',
  deadzone: 0.14,
  joystickSize: 120,
  showJumpButton: true,
  showActionButton: true,
  showDashButton: false,
};

function buildMcpClientSnippet(
  preset: McpClientPreset,
  endpointUrl: string,
  token: string
): string {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  if (preset === 'claude') {
    return JSON.stringify(
      {
        mcpServers: {
          'nexus-game-engine': {
            type: 'http',
            url: endpointUrl,
            headers,
          },
        },
      },
      null,
      2
    );
  }
  if (preset === 'cursor') {
    return JSON.stringify(
      {
        mcpServers: {
          'nexus-game-engine': {
            url: endpointUrl,
            headers,
          },
        },
      },
      null,
      2
    );
  }
  if (preset === 'windsurf') {
    return JSON.stringify(
      {
        mcpServers: {
          'nexus-game-engine': {
            serverUrl: endpointUrl,
            headers,
          },
        },
      },
      null,
      2
    );
  }
  return JSON.stringify(
    {
      transport: 'http-jsonrpc-2.0',
      endpoint: endpointUrl,
      headers,
      sampleInitialize: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'ai-client', version: '1.0.0' },
        },
      },
    },
    null,
    2
  );
}

export const ProjectSettingsModal: React.FC<ProjectSettingsModalProps> = ({
  open,
  project,
  mcpConfig,
  onSaveMcpConfig,
  onClose,
  onSave,
}) => {
  const [modalTab, setModalTab] = useState<'general' | 'mcp'>('general');
  const [name, setName] = useState(project.name);
  const [width, setWidth] = useState(project.settings.width);
  const [height, setHeight] = useState(project.settings.height);
  const [orientation, setOrientation] = useState<StageOrientation>(
    project.settings.orientation
  );
  const [backgroundColor, setBackgroundColor] = useState(project.settings.backgroundColor);
  const [presetId, setPresetId] = useState<ResolutionPresetId>('custom');
  const [touchControls, setTouchControls] = useState<TouchControlsConfig>({
    ...DEFAULT_TOUCH_CONFIG,
    ...project.settings.touchControls,
  });

  const [mcpEnabled, setMcpEnabled] = useState(mcpConfig?.enabled ?? true);
  const [mcpToken, setMcpToken] = useState(mcpConfig?.token ?? '');
  const [mcpPreset, setMcpPreset] = useState<McpClientPreset>(mcpConfig?.clientPreset ?? 'claude');
  const [mcpCustomJson, setMcpCustomJson] = useState(mcpConfig?.customJson ?? '');
  const [mcpCopied, setMcpCopied] = useState(false);
  const [mcpServerStatus, setMcpServerStatus] = useState<McpServerStatus | null>(null);
  const [mcpTestState, setMcpTestState] = useState<{
    status: 'idle' | 'testing' | 'ok' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  const endpointUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'http://localhost:3000/api/mcp';
    return `${window.location.origin}/api/mcp`;
  }, []);

  const generatedMcpJson = useMemo(
    () => buildMcpClientSnippet(mcpPreset, endpointUrl, mcpToken),
    [mcpPreset, endpointUrl, mcpToken]
  );

  const fetchMcpStatus = async () => {
    try {
      const res = await fetch('/api/mcp/status');
      if (!res.ok) return;
      const data = (await res.json()) as McpServerStatus;
      setMcpServerStatus(data);
    } catch {
      // Ignore transient offline error
    }
  };

  useEffect(() => {
    if (!open) return;
    setName(project.name);
    setWidth(project.settings.width);
    setHeight(project.settings.height);
    setOrientation(project.settings.orientation);
    setBackgroundColor(project.settings.backgroundColor);
    setTouchControls({
      ...DEFAULT_TOUCH_CONFIG,
      ...project.settings.touchControls,
    });
    const matched = RESOLUTION_PRESETS.find(
      (p) =>
        p.id !== 'custom' &&
        p.width === project.settings.width &&
        p.height === project.settings.height
    );
    setPresetId(matched ? matched.id : 'custom');

    setMcpEnabled(mcpConfig?.enabled ?? true);
    setMcpToken(mcpConfig?.token ?? '');
    setMcpPreset(mcpConfig?.clientPreset ?? 'claude');
    setMcpCustomJson(
      mcpConfig?.customJson?.trim() ||
        buildMcpClientSnippet(mcpConfig?.clientPreset ?? 'claude', endpointUrl, mcpConfig?.token ?? '')
    );
    setMcpTestState({ status: 'idle', message: '' });
    void fetchMcpStatus();
  }, [open, project, mcpConfig, endpointUrl]);

  if (!open) return null;

  const handlePresetChange = (id: ResolutionPresetId) => {
    setPresetId(id);
    const preset = RESOLUTION_PRESETS.find((p) => p.id === id);
    if (preset && id !== 'custom') {
      setWidth(preset.width);
      setHeight(preset.height);
      setOrientation(preset.orientation);
    }
  };

  const handleGenerateToken = () => {
    const rand = `nx_mcp_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    setMcpToken(rand);
    setMcpCustomJson(buildMcpClientSnippet(mcpPreset, endpointUrl, rand));
  };

  const applyEditedJsonConfig = (rawJson: string) => {
    setMcpCustomJson(rawJson);
    try {
      const parsed = JSON.parse(rawJson) as {
        mcpServers?: Record<string, { url?: string; serverUrl?: string; headers?: Record<string, string> }>;
        headers?: Record<string, string>;
      };
      const firstServer = parsed.mcpServers ? Object.values(parsed.mcpServers)[0] : undefined;
      const auth =
        firstServer?.headers?.Authorization ??
        firstServer?.headers?.authorization ??
        parsed.headers?.Authorization ??
        '';
      if (typeof auth === 'string' && auth.trim()) {
        const extracted = auth.replace(/^Bearer\s+/i, '').trim();
        setMcpToken(extracted);
      }
    } catch {
      // Allow free editing while user types JSON
    }
  };

  const handleSaveAndVerifyMcp = async (verifyAfterSave: boolean) => {
    const nextCfg: McpClientSettings = {
      enabled: mcpEnabled,
      token: mcpToken.trim(),
      clientPreset: mcpPreset,
      customJson: mcpCustomJson,
      verifiedAt: mcpConfig?.verifiedAt ?? null,
    };

    try {
      setMcpTestState({
        status: 'testing',
        message: verifyAfterSave ? 'Probando vinculación MCP JSON-RPC...' : 'Guardando configuración MCP...',
      });

      const cfgRes = await fetch('/api/mcp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextCfg.enabled,
          token: nextCfg.token,
          clientPreset: nextCfg.clientPreset,
        }),
      });
      if (!cfgRes.ok) {
        throw new Error('No se pudo actualizar la configuración del puente MCP en el servidor.');
      }

      if (verifyAfterSave) {
        if (!nextCfg.enabled) {
          throw new Error('Activa primero el puente MCP para vincularlo.');
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (nextCfg.token) headers.Authorization = `Bearer ${nextCfg.token}`;

        const initRes = await fetch('/api/mcp', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2024-11-05', clientInfo: { name: 'nexus-settings-check', version: '1.0' } },
          }),
        });
        if (!initRes.ok) {
          throw new Error(`Fallo en handshake MCP (HTTP ${initRes.status}).`);
        }

        const listRes = await fetch('/api/mcp', {
          method: 'POST',
          headers,
          body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
        });
        const listData = (await listRes.json()) as {
          result?: { tools?: unknown[] };
          error?: { message?: string };
        };
        if (listData.error) {
          throw new Error(listData.error.message || 'Error listando herramientas MCP.');
        }

        const stRes = await fetch('/api/mcp/status');
        const stData = (await stRes.json()) as McpServerStatus;
        setMcpServerStatus(stData);

        const count = listData.result?.tools?.length ?? stData.toolCount ?? 0;
        nextCfg.verifiedAt = Date.now();
        onSaveMcpConfig?.(nextCfg);
        setMcpTestState({
          status: 'ok',
          message:
            stData.connectedEditors > 0
              ? `Vinculado en tiempo real · ${count} herramientas MCP listas y editor conectado.`
              : `Servidor MCP activo (${count} herramientas). Guarda y mantén el editor abierto para llamadas en vivo.`,
        });
      } else {
        await fetchMcpStatus();
        onSaveMcpConfig?.(nextCfg);
        setMcpTestState({
          status: 'ok',
          message: 'Configuración MCP guardada correctamente.',
        });
      }
    } catch (err) {
      setMcpTestState({
        status: 'error',
        message: err instanceof Error ? err.message : 'No se pudo verificar MCP.',
      });
    }
  };

  const handleCopyMcpConfig = async () => {
    const text = mcpCustomJson.trim() || generatedMcpJson;
    try {
      await navigator.clipboard.writeText(text);
      setMcpCopied(true);
      setTimeout(() => setMcpCopied(false), 1800);
    } catch {
      // Ignore clipboard permissions error
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = name.trim() || project.name;
    const safeW = clamp(Math.round(Number(width) || 1280), 64, 8192);
    const safeH = clamp(Math.round(Number(height) || 720), 64, 8192);
    onSave(safeName, {
      width: safeW,
      height: safeH,
      orientation: safeW >= safeH ? 'horizontal' : 'vertical',
      backgroundColor,
      touchControls,
    });
    onSaveMcpConfig?.({
      enabled: mcpEnabled,
      token: mcpToken.trim(),
      clientPreset: mcpPreset,
      customJson: mcpCustomJson,
      verifiedAt: mcpConfig?.verifiedAt ?? null,
    });
    onClose();
  };

  const isMcpLinked =
    Boolean(mcpEnabled) &&
    Boolean(mcpServerStatus?.enabled ?? mcpEnabled) &&
    (Boolean(mcpServerStatus && mcpServerStatus.connectedEditors > 0) || Boolean(mcpConfig?.verifiedAt));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proj-settings-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-lg border border-[#32323c] bg-[#1b1b1f] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#303038] px-5 py-3">
          <h2 id="proj-settings-title" className="text-sm font-semibold text-zinc-100">
            Configuración y opciones del motor
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="rounded p-1 text-zinc-400 hover:bg-[#2c2c33] hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b border-[#2d2d36] bg-[#15151a] px-4 pt-2 gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'general'}
            onClick={() => setModalTab('general')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-t border-b-2 py-2 text-xs font-semibold ${
              modalTab === 'general'
                ? 'border-blue-500 bg-[#1b1b1f] text-zinc-100'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>General y Pantalla</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'mcp'}
            onClick={() => {
              setModalTab('mcp');
              void fetchMcpStatus();
            }}
            data-testid="settings-tab-mcp"
            className={`inline-flex items-center justify-center gap-1.5 rounded-t border-b-2 py-2 text-xs font-semibold ${
              modalTab === 'mcp'
                ? 'border-cyan-500 bg-[#1b1b1f] text-cyan-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Link2 className="h-3.5 w-3.5 text-cyan-400" />
            <span>Integración MCP (IA)</span>
            <span
              className={`h-2 w-2 rounded-full ${
                isMcpLinked ? 'bg-emerald-400' : 'bg-zinc-500'
              }`}
            />
          </button>
        </div>

        {modalTab === 'general' ? (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-4 text-xs">
            <div>
              <label htmlFor="ps-name" className="mb-1.5 block font-medium text-zinc-300">
                Nombre del proyecto
              </label>
              <input
                id="ps-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-[#383844] bg-[#232328] px-3 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ps-preset" className="mb-1.5 block font-medium text-zinc-300">
                Resolución predefinida
              </label>
              <select
                id="ps-preset"
                value={presetId}
                onChange={(e) => handlePresetChange(e.target.value as ResolutionPresetId)}
                className="w-full rounded border border-[#383844] bg-[#232328] px-2.5 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                {RESOLUTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ps-width" className="mb-1.5 block font-medium text-zinc-300">
                  Ancho del escenario
                </label>
                <NumericInput
                  id="ps-width"
                  min={64}
                  max={8192}
                  precision={0}
                  value={width}
                  onChange={(val) => {
                    setPresetId('custom');
                    setWidth(val);
                    setOrientation(val >= height ? 'horizontal' : 'vertical');
                  }}
                  className="w-full rounded border border-[#383844] bg-[#232328] px-3 py-2 font-mono text-xs tabular-nums text-zinc-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ps-height" className="mb-1.5 block font-medium text-zinc-300">
                  Alto del escenario
                </label>
                <NumericInput
                  id="ps-height"
                  min={64}
                  max={8192}
                  precision={0}
                  value={height}
                  onChange={(val) => {
                    setPresetId('custom');
                    setHeight(val);
                    setOrientation(width >= val ? 'horizontal' : 'vertical');
                  }}
                  className="w-full rounded border border-[#383844] bg-[#232328] px-3 py-2 font-mono text-xs tabular-nums text-zinc-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block font-medium text-zinc-300">Orientación</span>
              <div className="grid grid-cols-2 gap-1 rounded border border-[#383844] bg-[#232328] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setOrientation('horizontal');
                    if (width < height) {
                      setWidth(height);
                      setHeight(width);
                    }
                  }}
                  className={`rounded py-1.5 text-xs font-medium ${
                    orientation === 'horizontal'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Horizontal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrientation('vertical');
                    if (width > height) {
                      setWidth(height);
                      setHeight(width);
                    }
                  }}
                  className={`rounded py-1.5 text-xs font-medium ${
                    orientation === 'vertical'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Vertical
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="ps-bg" className="mb-1.5 block font-medium text-zinc-300">
                Color de fondo predeterminado
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="ps-bg"
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded border border-[#383844] bg-[#232328] p-0.5"
                />
                <input
                  type="text"
                  aria-label="Hexadecimal de fondo"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                  className="w-28 rounded border border-[#383844] bg-[#232328] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-[#30303a] bg-[#16161b] p-3">
              <div className="flex items-center gap-2 font-semibold text-zinc-200">
                <Gamepad2 className="h-4 w-4 text-sky-400" />
                <span>Joystick virtual móvil y controles táctiles</span>
              </div>

              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={touchControls.enabledByDefault}
                  onChange={(e) =>
                    setTouchControls((prev) => ({ ...prev, enabledByDefault: e.target.checked }))
                  }
                  className="accent-sky-500"
                />
                <span>Habilitar joystick táctil automáticamente en móviles y tablets (oculto en PC)</span>
              </label>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="ps-joy-mode" className="mb-1 block text-[11px] text-zinc-400">
                    Modo palanca
                  </label>
                  <select
                    id="ps-joy-mode"
                    value={touchControls.mode}
                    onChange={(e) =>
                      setTouchControls((prev) => ({
                        ...prev,
                        mode: e.target.value as 'fixed' | 'floating',
                      }))
                    }
                    className="w-full rounded border border-[#383844] bg-[#232328] px-2 py-1.5 text-[11px] text-zinc-100"
                  >
                    <option value="fixed">Fijo</option>
                    <option value="floating">Flotante</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ps-joy-dz" className="mb-1 block text-[11px] text-zinc-400">
                    Zona muerta
                  </label>
                  <NumericInput
                    id="ps-joy-dz"
                    min={0}
                    max={0.5}
                    step={0.02}
                    precision={2}
                    value={touchControls.deadzone ?? 0.16}
                    onChange={(deadzone) => setTouchControls((prev) => ({ ...prev, deadzone }))}
                    className="w-full rounded border border-[#383844] bg-[#232328] px-2 py-1.5 font-mono text-[11px] text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="ps-joy-size" className="mb-1 block text-[11px] text-zinc-400">
                    Tamaño (px)
                  </label>
                  <NumericInput
                    id="ps-joy-size"
                    min={80}
                    max={180}
                    step={4}
                    precision={0}
                    value={touchControls.joystickSize ?? 112}
                    onChange={(joystickSize) =>
                      setTouchControls((prev) => ({ ...prev, joystickSize }))
                    }
                    className="w-full rounded border border-[#383844] bg-[#232328] px-2 py-1.5 font-mono text-[11px] text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] text-zinc-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={touchControls.showJumpButton}
                    onChange={(e) =>
                      setTouchControls((prev) => ({ ...prev, showJumpButton: e.target.checked }))
                    }
                    className="accent-sky-500"
                  />
                  <span>Botón Saltar</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={touchControls.showActionButton}
                    onChange={(e) =>
                      setTouchControls((prev) => ({ ...prev, showActionButton: e.target.checked }))
                    }
                    className="accent-sky-500"
                  />
                  <span>Botón Acción</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={touchControls.showDashButton}
                    onChange={(e) =>
                      setTouchControls((prev) => ({ ...prev, showDashButton: e.target.checked }))
                    }
                    className="accent-sky-500"
                  />
                  <span>Botón Dash</span>
                </label>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-h-[70vh] space-y-3 overflow-y-auto px-5 py-4 text-xs" data-testid="mcp-settings-panel">
            {/* Estado en tiempo real */}
            <div
              data-testid="mcp-status-banner"
              className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                isMcpLinked
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {isMcpLinked ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Unplug className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">
                    {isMcpLinked
                      ? `Vinculado en tiempo real (${mcpServerStatus?.toolCount ?? 14} herramientas activas)`
                      : 'Pendiente de vincular o probar conexión'}
                  </div>
                  <div className="text-[10px] opacity-85">
                    Editores conectados: {mcpServerStatus?.connectedEditors ?? 0} · Protocolo MCP {mcpServerStatus?.protocolVersion ?? '2024-11-05'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void fetchMcpStatus()}
                title="Actualizar estado MCP"
                className="rounded border border-white/15 bg-black/20 p-1 hover:bg-black/35"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="flex items-center gap-2 rounded border border-[#30303a] bg-[#16161b] px-3 py-2 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={mcpEnabled}
                onChange={(e) => setMcpEnabled(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Habilitar servidor MCP para acceso IA en tiempo real</span>
            </label>

            <div className="space-y-1.5">
              <label htmlFor="mcp-endpoint-url" className="block text-[11px] font-medium text-zinc-400">
                Endpoint HTTP JSON-RPC MCP
              </label>
              <input
                id="mcp-endpoint-url"
                type="text"
                readOnly
                value={endpointUrl}
                className="w-full rounded border border-[#343440] bg-[#121216] px-2.5 py-1.5 font-mono text-[11px] text-cyan-300"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mcp-token-input" className="block text-[11px] font-medium text-zinc-400">
                Token Bearer opcional (para clientes IA externos)
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-zinc-500" />
                  <input
                    id="mcp-token-input"
                    type="text"
                    value={mcpToken}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMcpToken(val);
                      setMcpCustomJson(buildMcpClientSnippet(mcpPreset, endpointUrl, val));
                    }}
                    placeholder="Sin token o genera uno seguro..."
                    className="w-full rounded border border-[#343440] bg-[#141418] py-1.5 pr-2.5 pl-8 font-mono text-[11px] text-zinc-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleGenerateToken}
                  className="shrink-0 rounded border border-[#383846] bg-[#24242d] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-[#2f2f3b]"
                >
                  Generar
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-300">
                  Configuración lista para copiar o pegar en tu cliente IA
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyMcpConfig()}
                  data-testid="mcp-copy-config-btn"
                  className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-600/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-600/30"
                >
                  {mcpCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copiar JSON</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1 rounded border border-[#30303a] bg-[#141418] p-0.5">
                {(
                  [
                    ['claude', 'Claude'],
                    ['cursor', 'Cursor'],
                    ['windsurf', 'Windsurf'],
                    ['http', 'HTTP RPC'],
                  ] as Array<[McpClientPreset, string]>
                ).map(([presetKey, label]) => (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => {
                      setMcpPreset(presetKey);
                      setMcpCustomJson(buildMcpClientSnippet(presetKey, endpointUrl, mcpToken));
                    }}
                    className={`rounded py-1 text-[10px] font-semibold ${
                      mcpPreset === presetKey
                        ? 'bg-cyan-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <textarea
                aria-label="Configuración JSON MCP"
                data-testid="mcp-config-textarea"
                value={mcpCustomJson || generatedMcpJson}
                onChange={(e) => applyEditedJsonConfig(e.target.value)}
                rows={7}
                spellCheck={false}
                className="w-full rounded border border-[#343440] bg-[#101014] p-2 font-mono text-[10px] leading-relaxed text-zinc-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {mcpTestState.message && (
              <div
                data-testid="mcp-test-message"
                className={`rounded border px-2.5 py-1.5 text-[11px] ${
                  mcpTestState.status === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : mcpTestState.status === 'error'
                      ? 'border-red-500/40 bg-red-500/10 text-red-200'
                      : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                }`}
              >
                {mcpTestState.message}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveAndVerifyMcp(false)}
                data-testid="mcp-save-btn"
                className="rounded border border-[#383846] bg-[#24242d] px-3 py-1.5 text-[11px] font-semibold text-zinc-100 hover:bg-[#30303c]"
              >
                Guardar configuración
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAndVerifyMcp(true)}
                data-testid="mcp-verify-btn"
                className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Guardar y Vincular en vivo</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[#303038] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#3a3a45] bg-[#232328] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[#2c2c33]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="rounded bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            Aplicar cambios
          </button>
        </div>
      </form>
    </div>
  );
};
