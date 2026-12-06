import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const NEXUS_MCP_PROTOCOL_VERSION = '2024-11-05';

export const NEXUS_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'nexus_get_project_state',
    description:
      'Obtiene el resumen completo en tiempo real del proyecto abierto (modo 2D/3D, escena activa, escenas y objetos).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'nexus_list_scenes',
    description: 'Lista todas las escenas del proyecto actual con su tipo, contexto y cantidad de objetos.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'nexus_select_scene',
    description: 'Cambia la escena activa en el editor e inspecciona sus propiedades.',
    inputSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string', description: 'ID o nombre de la escena.' },
      },
      required: ['sceneId'],
    },
  },
  {
    name: 'nexus_create_scene',
    description: 'Crea una nueva escena en el proyecto (menu, level, pause, victory, defeat, shop, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        kind: {
          type: 'string',
          enum: ['menu', 'level', 'pause', 'victory', 'defeat', 'shop', 'dialog', 'world', 'custom'],
        },
        backgroundColor: { type: 'string' },
        makeInitial: { type: 'boolean' },
      },
      required: ['name'],
    },
  },
  {
    name: 'nexus_list_objects',
    description: 'Lista todos los objetos de la escena activa o de una escena específica.',
    inputSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string' },
      },
    },
  },
  {
    name: 'nexus_create_object',
    description:
      'Crea un objeto en la escena activa (sprite, rectangle, circle, tilemap, text, light_2d, mesh_3d, camera_3d, light_3d, ui_button, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        name: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
        color: { type: 'string' },
        shape: { type: 'string' },
        parentId: { type: 'string' },
      },
      required: ['type'],
    },
  },
  {
    name: 'nexus_update_object',
    description: 'Actualiza transform, propiedades 2D/3D, visibilidad o padre de un objeto por ID o nombre.',
    inputSchema: {
      type: 'object',
      properties: {
        objectId: { type: 'string' },
        name: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
        rotation: { type: 'number' },
        visible: { type: 'boolean' },
        parentId: { type: ['string', 'null'] },
        color: { type: 'string' },
      },
      required: ['objectId'],
    },
  },
  {
    name: 'nexus_delete_object',
    description: 'Elimina un objeto de la escena activa por ID o nombre.',
    inputSchema: {
      type: 'object',
      properties: {
        objectId: { type: 'string' },
      },
      required: ['objectId'],
    },
  },
  {
    name: 'nexus_set_camera_2d',
    description:
      'Configura la cámara 2D inteligente (follow_smooth, follow_side, follow_isometric, deadzone, room_snap) y los límites del mundo expandible.',
    inputSchema: {
      type: 'object',
      properties: {
        mode2d: {
          type: 'string',
          enum: ['fixed', 'follow_smooth', 'follow_side', 'follow_isometric', 'deadzone', 'room_snap'],
        },
        followObjectId: { type: ['string', 'null'] },
        zoom2d: { type: 'number' },
        lerp: { type: 'number' },
        deadzoneW: { type: 'number' },
        deadzoneH: { type: 'number' },
        offsetX: { type: 'number' },
        offsetY: { type: 'number' },
        lookAheadX: { type: 'number' },
        lookAheadY: { type: 'number' },
        clampToBounds: { type: 'boolean' },
        worldMinX: { type: 'number' },
        worldMinY: { type: 'number' },
        worldWidth: { type: 'number' },
        worldHeight: { type: 'number' },
        isometricGrid: { type: 'boolean' },
      },
    },
  },
  {
    name: 'nexus_attach_mechanic',
    description:
      'Agrega o actualiza un comportamiento/mecánica en un objeto (ej. player_platformer, player_topdown, vehicle_arcade, solid, collectible).',
    inputSchema: {
      type: 'object',
      properties: {
        objectId: { type: 'string' },
        behaviorType: { type: 'string' },
        config: { type: 'object' },
      },
      required: ['objectId', 'behaviorType'],
    },
  },
  {
    name: 'nexus_create_script',
    description: 'Crea o actualiza un script JS o interfaz HTML en el proyecto y opcionalmente lo vincula a un objeto o escena.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: ['logic', 'interface'] },
        code: { type: 'string' },
        attachToObjectId: { type: 'string' },
        attachToScene: { type: 'boolean' },
      },
      required: ['name', 'code'],
    },
  },
  {
    name: 'nexus_run_command_dsl',
    description:
      'Ejecuta comandos DSL o JSON de Comandos 2.0 directamente sobre el proyecto abierto (crear objetos, mecánicas, jerarquías, terrenos, scripts).',
    inputSchema: {
      type: 'object',
      properties: {
        commandText: { type: 'string' },
      },
      required: ['commandText'],
    },
  },
  {
    name: 'nexus_list_plugins',
    description: 'Lista los plugins instalados en el motor con sus herramientas y comandos disponibles.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'nexus_run_plugin_tool',
    description: 'Ejecuta una herramienta de un plugin instalado en el motor.',
    inputSchema: {
      type: 'object',
      properties: {
        pluginId: { type: 'string' },
        toolId: { type: 'string' },
      },
      required: ['pluginId', 'toolId'],
    },
  },
];

export interface McpBridgeConfig {
  enabled: boolean;
  token: string;
  clientPreset: 'claude' | 'cursor' | 'windsurf' | 'http';
  updatedAt: number;
}

export interface ConnectedEditorSession {
  editorId: string;
  projectName: string;
  mode: '2d' | '3d';
  activeSceneId: string;
  sceneCount: number;
  objectCount: number;
  snapshot?: Record<string, unknown>;
  connectedAt: number;
  lastHeartbeatAt: number;
  sseRes?: Response;
}

interface PendingToolCall {
  resolve: (value: { ok: boolean; result?: unknown; error?: string }) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

export class NexusMcpBridge {
  private config: McpBridgeConfig = {
    enabled: false,
    token: '',
    clientPreset: 'claude',
    updatedAt: Date.now(),
  };

  private editors = new Map<string, ConnectedEditorSession>();
  private pendingCalls = new Map<string, PendingToolCall>();
  private lastActivityAt: number | null = null;
  private callCounter = 1;

  getConfig(): McpBridgeConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<McpBridgeConfig>): McpBridgeConfig {
    this.config = {
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : this.config.enabled,
      token: patch.token !== undefined ? String(patch.token).trim() : this.config.token,
      clientPreset: patch.clientPreset ?? this.config.clientPreset,
      updatedAt: Date.now(),
    };
    return this.getConfig();
  }

  registerEditor(session: Omit<ConnectedEditorSession, 'connectedAt' | 'lastHeartbeatAt'>): void {
    const existing = this.editors.get(session.editorId);
    const now = Date.now();
    this.editors.set(session.editorId, {
      ...existing,
      ...session,
      connectedAt: existing?.connectedAt ?? now,
      lastHeartbeatAt: now,
    });
    this.lastActivityAt = now;
  }

  attachEditorSse(editorId: string, res: Response): void {
    const now = Date.now();
    const existing = this.editors.get(editorId);
    this.editors.set(editorId, {
      editorId,
      projectName: existing?.projectName ?? 'Proyecto NEXUS',
      mode: existing?.mode ?? '2d',
      activeSceneId: existing?.activeSceneId ?? '',
      sceneCount: existing?.sceneCount ?? 1,
      objectCount: existing?.objectCount ?? 0,
      snapshot: existing?.snapshot,
      connectedAt: existing?.connectedAt ?? now,
      lastHeartbeatAt: now,
      sseRes: res,
    });
    this.lastActivityAt = now;
  }

  detachEditorSse(editorId: string, res?: Response): void {
    const existing = this.editors.get(editorId);
    if (!existing) return;
    if (!res || existing.sseRes === res) {
      this.editors.delete(editorId);
    }
  }

  listConnectedEditors(): Array<Omit<ConnectedEditorSession, 'sseRes'>> {
    const now = Date.now();
    const out: Array<Omit<ConnectedEditorSession, 'sseRes'>> = [];
    for (const [id, ed] of this.editors.entries()) {
      if (now - ed.lastHeartbeatAt > 120_000 && !ed.sseRes) {
        this.editors.delete(id);
        continue;
      }
      const { sseRes: _omit, ...summary } = ed;
      out.push(summary);
    }
    return out;
  }

  getStatus() {
    const editors = this.listConnectedEditors();
    return {
      ok: true,
      enabled: this.config.enabled,
      tokenConfigured: Boolean(this.config.token),
      clientPreset: this.config.clientPreset,
      protocolVersion: NEXUS_MCP_PROTOCOL_VERSION,
      toolCount: NEXUS_MCP_TOOLS.length,
      connectedEditors: editors.length,
      activeEditor: editors[0] ?? null,
      lastActivityAt: this.lastActivityAt,
    };
  }

  private safeTokenMatch(candidate: string, expected: string): boolean {
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  verifyAuthHeader(authHeader?: string | null, queryToken?: string | null): boolean {
    const expected = this.config.token.trim();
    if (!expected) return true;
    const raw = String(authHeader || '').trim();
    const bearer = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : raw;
    if (bearer && this.safeTokenMatch(bearer, expected)) return true;
    if (queryToken && this.safeTokenMatch(String(queryToken).trim(), expected)) return true;
    return false;
  }

  resolveToolResult(callId: string, ok: boolean, result?: unknown, error?: string): boolean {
    const pending = this.pendingCalls.get(callId);
    if (!pending) return false;
    clearTimeout(pending.timeoutId);
    this.pendingCalls.delete(callId);
    pending.resolve({ ok, result, error });
    return true;
  }

  private getActiveSseEditor(): ConnectedEditorSession | null {
    let newest: ConnectedEditorSession | null = null;
    for (const ed of this.editors.values()) {
      if (!ed.sseRes || ed.sseRes.writableEnded) continue;
      if (!newest || ed.lastHeartbeatAt > newest.lastHeartbeatAt) {
        newest = ed;
      }
    }
    return newest;
  }

  async dispatchToolCall(
    toolName: string,
    args: Record<string, unknown>,
    timeoutMs = 10_000
  ): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    const editor = this.getActiveSseEditor();
    this.lastActivityAt = Date.now();
    if (!editor || !editor.sseRes) {
      if (toolName === 'nexus_get_project_state') {
        const anyEditor = this.listConnectedEditors()[0];
        if (anyEditor?.snapshot) {
          return { ok: true, result: anyEditor.snapshot };
        }
      }
      return {
        ok: false,
        error:
          'No hay ningún editor NEXUS conectado por SSE en tiempo real. Abre un proyecto en el editor para habilitar el puente MCP.',
      };
    }

    const callId = `mcp_${Date.now().toString(36)}_${this.callCounter++}`;
    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        this.pendingCalls.delete(callId);
        resolve({
          ok: false,
          error: `Tiempo de espera agotado ejecutando herramienta MCP "${toolName}".`,
        });
      }, timeoutMs);

      this.pendingCalls.set(callId, { resolve, timeoutId });
      const payload = JSON.stringify({ callId, tool: toolName, args });
      editor.sseRes!.write(`event: mcp_tool_call\ndata: ${payload}\n\n`);
    });
  }

  async handleJsonRpc(
    body: unknown,
    headers?: { authorization?: string | null; queryToken?: string | null }
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    if (!this.config.enabled) {
      return {
        status: 503,
        body: {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32000, message: 'El servidor MCP está deshabilitado en Configuración del proyecto.' },
        },
      };
    }

    if (!this.verifyAuthHeader(headers?.authorization, headers?.queryToken)) {
      return {
        status: 401,
        body: {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: 'Token Bearer MCP inválido o faltante.' },
        },
      };
    }

    const req = (body ?? {}) as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    const id = req.id !== undefined ? req.id : null;
    const method = String(req.method || '');

    if (method === 'initialize') {
      this.lastActivityAt = Date.now();
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: NEXUS_MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: {
              name: 'nexus-game-engine-mcp',
              version: '1.0.0',
            },
          },
        },
      };
    }

    if (method === 'notifications/initialized' || method === 'initialized') {
      return {
        status: 200,
        body: { jsonrpc: '2.0', id, result: {} },
      };
    }

    if (method === 'ping') {
      return {
        status: 200,
        body: { jsonrpc: '2.0', id, result: {} },
      };
    }

    if (method === 'tools/list') {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            tools: NEXUS_MCP_TOOLS,
          },
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = String(req.params?.name || '');
      const args =
        req.params?.arguments && typeof req.params.arguments === 'object'
          ? (req.params.arguments as Record<string, unknown>)
          : {};
      if (!NEXUS_MCP_TOOLS.some((t) => t.name === toolName)) {
        return {
          status: 200,
          body: {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Herramienta MCP desconocida: ${toolName}` },
          },
        };
      }

      const exec = await this.dispatchToolCall(toolName, args);
      if (!exec.ok) {
        return {
          status: 200,
          body: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: exec.error || 'Error ejecutando herramienta MCP.' }],
            },
          },
        };
      }
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text:
                  typeof exec.result === 'string'
                    ? exec.result
                    : JSON.stringify(exec.result, null, 2),
              },
            ],
            structuredContent: exec.result,
          },
        },
      };
    }

    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Método MCP no soportado: ${method}` },
      },
    };
  }
}

export function attachMcpRoutes(
  app: {
    get: (path: string, handler: (req: Request, res: Response) => void) => void;
    post: (path: string, handler: (req: Request, res: Response) => void) => void;
  },
  bridge: NexusMcpBridge
): void {
  app.get('/api/mcp/status', (_req, res) => {
    res.json(bridge.getStatus());
  });

  app.post('/api/mcp/config', (req, res) => {
    const body = (req.body ?? {}) as Partial<McpBridgeConfig>;
    const current = bridge.getConfig();
    if (current.token) {
      const incomingAuth = req.header('authorization') ?? req.header('x-nexus-mcp-token');
      const remoteAddr = String(req.socket?.remoteAddress || '');
      const isLoopback = remoteAddr === '127.0.0.1' || remoteAddr === '::1' || remoteAddr === '::ffff:127.0.0.1';
      if (!isLoopback && !bridge.verifyAuthHeader(incomingAuth)) {
        res.status(401).json({ ok: false, error: 'Token MCP requerido para cambiar configuración.' });
        return;
      }
    }
    let generatedToken: string | undefined;
    const nextPatch: Partial<McpBridgeConfig> = { ...body };
    const willEnable = nextPatch.enabled !== undefined ? Boolean(nextPatch.enabled) : current.enabled;
    const nextToken = nextPatch.token !== undefined ? String(nextPatch.token).trim() : current.token;
    if (willEnable && !nextToken) {
      generatedToken = crypto.randomBytes(24).toString('hex');
      nextPatch.token = generatedToken;
    }
    const updated = bridge.updateConfig(nextPatch);
    res.json({
      ok: true,
      config: {
        enabled: updated.enabled,
        tokenConfigured: Boolean(updated.token),
        clientPreset: updated.clientPreset,
        updatedAt: updated.updatedAt,
      },
      ...(generatedToken ? { generatedToken } : {}),
      status: bridge.getStatus(),
    });
  });

  app.post('/api/mcp/register-editor', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const editorId = String(body.editorId || 'editor_default').trim() || 'editor_default';
    bridge.registerEditor({
      editorId,
      projectName: String(body.projectName || 'Proyecto NEXUS'),
      mode: body.mode === '3d' ? '3d' : '2d',
      activeSceneId: String(body.activeSceneId || ''),
      sceneCount: Number(body.sceneCount || 1),
      objectCount: Number(body.objectCount || 0),
      snapshot:
        body.snapshot && typeof body.snapshot === 'object'
          ? (body.snapshot as Record<string, unknown>)
          : undefined,
    });
    res.json({ ok: true, status: bridge.getStatus() });
  });

  app.get('/api/mcp/events', (req, res) => {
    const editorId = String(req.query.editorId || 'editor_default').trim() || 'editor_default';
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    bridge.attachEditorSse(editorId, res);
    res.write(`event: connected\ndata: ${JSON.stringify({ editorId, ts: Date.now() })}\n\n`);

    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepalive);
      bridge.detachEditorSse(editorId, res);
    });
  });

  app.post('/api/mcp/tool-result', (req, res) => {
    const body = (req.body ?? {}) as {
      callId?: string;
      ok?: boolean;
      result?: unknown;
      error?: string;
    };
    if (!body.callId) {
      res.status(400).json({ ok: false, error: 'callId requerido' });
      return;
    }
    const resolved = bridge.resolveToolResult(
      body.callId,
      Boolean(body.ok),
      body.result,
      body.error
    );
    res.json({ ok: resolved });
  });

  app.post('/api/mcp', async (req, res) => {
    const reply = await bridge.handleJsonRpc(req.body, {
      authorization: req.header('authorization') ?? req.header('x-nexus-mcp-token'),
      queryToken: typeof req.query.token === 'string' ? req.query.token : null,
    });
    res.status(reply.status).json(reply.body);
  });
}
