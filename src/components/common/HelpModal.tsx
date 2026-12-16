import React, { useEffect, useMemo, useState } from 'react';
import {
  Bone,
  BookOpen,
  Box,
  Download,
  HelpCircle,
  Layers,
  Layout,
  Music,
  Rocket,
  Search,
  Workflow,
  X,
} from 'lucide-react';
import {
  BoneSocketDiagram,
  CollidersSmartDiagram,
  EditorZonesDiagram,
  ExportPackageDiagram,
  GameFlow0To100Diagram,
  Pro3dSystemsDiagram,
  RulesPipelineDiagram,
  UiCanvasPipelineDiagram,
} from './HelpVisualDiagrams';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

type HelpTabId =
  | 'quickstart'
  | 'scenes'
  | 'bones'
  | 'ui'
  | 'mechanics'
  | 'audio'
  | 'pro3d'
  | 'forge'
  | 'export';

interface HelpTabDef {
  id: HelpTabId;
  step: string;
  label: string;
  keywords: string;
  summary: string;
  icon: React.FC<{ className?: string }>;
}

const HELP_TABS: HelpTabDef[] = [
  {
    id: 'quickstart',
    step: '0%',
    label: 'Inicio y Mapa Visual',
    keywords: 'inicio rapido mapa editor paneles recursos lienzo inspector dock empezar primer juego',
    summary: 'Conoce cada zona del editor y arma tu primer nivel jugable en 5 pasos.',
    icon: Rocket,
  },
  {
    id: 'scenes',
    step: '20%',
    label: 'Escenas, Capas y Colisiones',
    keywords: 'escenas capas prefabs ocultar desocultar smart_alpha mesh_exact capsula cubo trepar paredes escala',
    summary: 'Colisionadores inteligentes 2D/3D, prefabs y ocultar/desocultar optimizado.',
    icon: Layers,
  },
  {
    id: 'bones',
    step: '35%',
    label: 'Anclaje Óseo, FSM y Tweens',
    keywords: 'huesos esqueleto anclaje espada palo mano socket fsm maquina estados manito seleccionar tween nadar swim SwimIdle flotar agua',
    summary: 'Equipa armas u objetos en la mano del personaje y configura transiciones FSM (incluido SwimIdle / Nadar en agua).',
    icon: Bone,
  },
  {
    id: 'ui',
    step: '50%',
    label: 'Menús UI y Animaciones Sin Código',
    keywords: 'menu ui interfaz botones hud barra vida puntos diseno visual animaciones css html',
    summary: 'Diseña menús, HUDs y botones animados arrastrando bloques sin programar.',
    icon: Layout,
  },
  {
    id: 'mechanics',
    step: '65%',
    label: 'Mecánicas, Reglas y Variables',
    keywords: 'reglas cuando si entonces else if bucles para cada subrutina cooldown lista tabla vector dialogos',
    summary: 'Reglas ilimitadas con ramas SI NO, bucles, grupos Y/O/NO, variables y diálogos.',
    icon: Workflow,
  },
  {
    id: 'audio',
    step: '75%',
    label: 'Audio Pro y Sintetizador WAV',
    keywords: 'audio musica sfx wav sintetizador mezclador maestro canales zona disparador mp3',
    summary: 'Importa MP3/WAV, mezcla 4 canales y genera efectos retro/modernos en .WAV.',
    icon: Music,
  },
  {
    id: 'pro3d',
    step: '90%',
    label: 'Motor 3D, Terreno, Agua y Mundo Abierto',
    keywords: '3d rotar alambre vista arriba lateral terreno agua ocean_beach mar olas espuma orilla playa cascada rio csg soft body tela soga cadena estudio anclas huellas brujula animal vehiculo polvo vehiculos navmesh ia vfx particulas lod mundo abierto chunks culling 60 fps camara interiores techo pared raycast opacidad esfera dinamica empujar rodar rebote cielo dia noche dayCycleSpeed',
    summary: 'Agua inteligente con espuma en orilla y presets de cascada, ciclo día/noche, Soft-Body real y Mundo Abierto a 60 FPS.',
    icon: Box,
  },
  {
    id: 'forge',
    step: '95%',
    label: 'NEXUS Forge y Tarjetas con Código',
    keywords: 'forge composicion capacidades puertos adaptadores variaciones semilla bloqueos bots simulacion tarjetas codigo javascript custom card diff procedencia duplicados ya existe en escena recuadro ctrl+clic agrupar tarjeta padre descontraer entrar desagrupar vehiculo levitante hover',
    summary: 'Lienzo Blueprint sin duplicados, selección múltiple con Tarjetas Padre, tarjetas JS con puertos (Vehículo Levitante) y compilación nativa.',
    icon: Workflow,
  },
  {
    id: 'export',
    step: '100%',
    label: 'Exportar HTML5, GamePix, Playboost y JS',
    keywords: 'exportar html5 zip gamepix sdk v3 lifecycle happyTime sadMoment ads interstitial reward playboost nexusportal poki crazygames playgama instalar local pwa scripts javascript gamepad tactil atajos',
    summary: 'Exporta con SDK oficial de GamePix v3, Playboost, portales HTML5, PWA offline o amplía con Scripts JS.',
    icon: Download,
  },
];

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  const [activeTab, setActiveTab] = useState<HelpTabId>('quickstart');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const matchingTabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return HELP_TABS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.keywords.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nexus-help-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[88vh] max-h-[780px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#32323c] bg-[#18181c] text-zinc-100 shadow-2xl">
        {/* Cabecera con buscador */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2e2e36] bg-[#1e1e24] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/40 bg-blue-600/20">
              <BookOpen className="h-4 w-4 text-blue-400" />
            </div>
            <div>
              <h2 id="nexus-help-title" className="text-sm font-bold text-zinc-100">
                Manual Visual 0→100 de NEXUS GAME ENGINE
              </h2>
              <p className="text-[11px] text-zinc-400">
                Aprende todas las herramientas con esquemas claros y sin código obligatorio.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="search"
                aria-label="Buscar tema en la ayuda"
                placeholder="Buscar tema (ej. hueso, UI, colisión, 3D)..."
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const hit = HELP_TABS.find(
                      (t) =>
                        t.label.toLowerCase().includes(q) ||
                        t.summary.toLowerCase().includes(q) ||
                        t.keywords.toLowerCase().includes(q)
                    );
                    if (hit) setActiveTab(hit.id);
                  }
                }}
                className="w-64 rounded-md border border-[#343440] bg-[#121216] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar guía de ayuda"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-[#2c2c34] hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Ruta progresiva */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <nav
            aria-label="Capítulos de ayuda 0 a 100"
            role="tablist"
            className="flex w-72 shrink-0 flex-col gap-1 overflow-y-auto border-r border-[#2b2b33] bg-[#151519] p-3"
          >
            <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Ruta de Aprendizaje (0 → 100)
            </div>
            {HELP_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isMatch = matchingTabs.some((m) => m.id === tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : isMatch
                        ? 'border border-cyan-500/40 bg-cyan-950/30 text-cyan-200 hover:bg-cyan-900/30'
                        : 'text-zinc-300 hover:bg-[#24242b] hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="leading-snug">{tab.label}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      isActive ? 'bg-blue-800 text-blue-100' : 'bg-[#23232c] text-zinc-400'
                    }`}
                  >
                    {tab.step}
                  </span>
                </button>
              );
            })}

            <div className="mt-auto rounded-lg border border-[#2d2d36] bg-[#1b1b21] p-3 text-[11px] leading-relaxed text-zinc-400">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-200">
                <HelpCircle className="h-3.5 w-3.5 text-blue-400" />
                Regla de Oro
              </div>
              Lo que ves y pruebas en <strong>Vista Previa</strong> viaja idéntico en el paquete al pulsar <strong>Exportar HTML5</strong>.
            </div>
          </nav>

          {/* Contenido del capítulo */}
          <div className="flex-1 overflow-y-auto px-6 py-5 text-xs leading-relaxed text-zinc-300">
            {searchQuery.trim() && (
              <div className="mb-4 rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3">
                <div className="text-[11px] font-semibold text-cyan-300">
                  Resultados para &ldquo;{searchQuery}&rdquo; ({matchingTabs.length}):
                </div>
                {matchingTabs.length === 0 ? (
                  <p className="mt-1 text-[11px] text-zinc-400">
                    No hay coincidencias exactas. Prueba palabras como <em>hueso</em>, <em>UI</em>, <em>audio</em>, <em>reglas</em>, <em>3D</em> o <em>exportar</em>.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {matchingTabs.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActiveTab(m.id)}
                        className={`rounded px-2 py-1 text-[11px] font-medium ${
                          activeTab === m.id
                            ? 'bg-cyan-600 text-white'
                            : 'bg-[#1f2430] text-cyan-200 hover:bg-[#2a3142]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'quickstart' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    De 0 a tu Primer Juego Completo
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Sigue este mapa visual. No necesitas saber programación para construir niveles 2D o 3D completos.
                  </p>
                </div>

                <GameFlow0To100Diagram />
                <EditorZonesDiagram />

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3">
                    <span className="font-bold text-blue-400">1. Crea proyecto y sube Recursos:</span>{' '}
                    Elige modo <strong>2D</strong> o <strong>3D</strong>. Importa tus imágenes (PNG/SVG), modelos 3D (<code>.glb/.gltf</code>) y audios (<code>.mp3/.wav</code>).
                  </div>
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3">
                    <span className="font-bold text-emerald-400">2. Construye el escenario:</span>{' '}
                    Arrastra tus recursos al centro. Ajusta posición, rotación y escala; activa <strong>Sólido</strong> en suelos y muros.
                  </div>
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3">
                    <span className="font-bold text-purple-400">3. Da vida al personaje:</span>{' '}
                    Añade comportamiento <em>Jugador Plataformas</em>, <em>Top-Down</em> o <em>3D Tercera Persona</em> y ajusta su colisión.
                  </div>
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3">
                    <span className="font-bold text-amber-400">4. Crea Menús, Reglas y Exporta:</span>{' '}
                    Diseña el menú sin código en <strong>Código e Interfaces</strong>, pon puntos/enemigos en <strong>Mecánicas</strong> y pulsa <strong>Vista previa</strong> o <strong>Exportar</strong>.
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'scenes' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Escenas, Colisionadores Inteligentes y Objetos Ocultos
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Logra físicas precisas sin que tu personaje choque con bordes vacíos ni trepe paredes, y optimiza escenas ocultando objetos hasta que hagan falta.
                  </p>
                </div>

                <CollidersSmartDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-blue-300">Colisiones de Jugador (Sin trepar paredes)</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>En 3D usa forma <strong>Cápsula</strong> o <strong>Cubo</strong> ajustada al cuerpo del personaje; el motor separa colisiones laterales de escalones para que no escale muros verticales.</li>
                      <li>En arcos, puentes o modelos <code>.glb</code> complejos elige <strong>Malla Exacta Inteligente (mesh_exact)</strong> para que los huecos reales sean atravesables.</li>
                      <li>En 2D activa <strong>Contorno PNG Inteligente (smart_alpha)</strong> y ajusta el tamaño exacto de tu personaje.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">Ocultar / Desocultar para Optimizar</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>Marca cualquier objeto o jefe del mapa como <strong>Oculto al inicio</strong> (ojo en Escena o propiedad <em>Visible</em>).</li>
                      <li>Mientras está oculto, el motor no lo dibuja ni consume recursos de render/físicas.</li>
                      <li>Cuando el jugador toque un activador o se cumpla una condición en <strong>Mecánicas</strong>, usa la acción <strong>Mostrar objeto</strong> / <strong>Ocultar objeto</strong> para hacerlo aparecer al instante.</li>
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                  <h4 className="font-semibold text-zinc-100">Escenas, Prefabs y Capas</h4>
                  <p className="mt-1">
                    Usa la barra superior de escenas (<strong>+ Nueva escena</strong>) para separar Menú Principal, Nivel 1, Nivel 2 y Victoria. Guarda enemigos, monedas o trampas como <strong>Prefab</strong> para reutilizarlos en todo tu juego manteniendo posición, escala y colisión sincronizadas.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'bones' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Anclaje Óseo (Equipar Objetos en Manos), FSM y Tweens
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Equipa espadas, palos, linternas o escudos en cualquier hueso o punto de imagen del personaje y controla sus animaciones visualmente.
                  </p>
                </div>

                <BoneSocketDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">Anclar un Objeto o Prefab a la Mano</h4>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                      <li>Selecciona tu personaje (ej. <strong>Player</strong>) en la escena.</li>
                      <li>En el <strong>Inspector</strong> despliega <strong>Anclaje Óseo (Huesos y Equipables)</strong>; verás el esqueleto integrado dentro del visor del personaje.</li>
                      <li>Elige la extremidad (<em>Mano Derecha</em>, <em>Mano Izquierda</em>, <em>Cabeza</em>, <em>Espalda</em>).</li>
                      <li>Selecciona cualquier objeto de la escena, un <strong>Prefab creado</strong> (ej. <em>palo</em>) o una plantilla rápida de espada/antorcha y pulsa <strong>Anclar</strong>.</li>
                      <li>Ajusta desplazamiento <em>X/Y/Z</em> y rotación; puedes alternar su visibilidad luego con acciones de Mecánicas.</li>
                    </ol>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-purple-300">Máquina de Estados (FSM), Natación y Tweens</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>En la pestaña inferior <strong>Animador / FSM</strong> crea nodos de estado (<em>Idle</em>, <em>Run</em>, <em>Jump</em>, <em>SwimIdle</em>, <em>Swim</em>) y conecta transiciones con condiciones como <code>speed &gt; 0.1</code>, <code>inWater</code> o <code>swimSpeed &gt; 0.1</code>.</li>
                      <li><strong>Agua vinculada a la FSM:</strong> al haber agua en el mapa, el personaje detecta inmersión (<em>flotando quieto</em> en <code>SwimIdle</code> y <em>nadando</em> al desplazarse) evitando reproducir animación de caminar bajo el agua.</li>
                      <li>Usa <strong>Mover Lienzo (Manito)</strong> para desplazarte, <strong>Seleccionar</strong> para editar tarjetas y <strong>Tweens</strong> en <em>Animación / FX</em> para interpolar posición, rotación, escala u opacidad.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'ui' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Diseñador Visual de Menús UI y Animaciones Sin Código
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Crea pantallas de título, HUDs de vida y puntuación, menús de pausa con controles de audio y ventanas animadas arrastrando elementos en un lienzo visual.
                  </p>
                </div>

                <UiCanvasPipelineDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/15 p-3.5">
                    <h4 className="font-semibold text-cyan-300">Paso a paso sin programar</h4>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                      <li>Abre el dock inferior → <strong>Código e Interfaces</strong> → pulsa <strong>+ Interfaz</strong>.</li>
                      <li>Se abrirá la pestaña <strong>Diseñador Visual</strong> con plantillas listas (Menú Principal, HUD Vida+Puntos, Pausa, Victoria).</li>
                      <li>Añade <em>Títulos</em>, <em>Botones</em>, <em>Contadores de Variable</em>, <em>Barras de Vida</em> o <em>Sliders de Audio</em> con un clic y arrástralos en el lienzo.</li>
                      <li>Selecciona un botón y elige su acción directa: <em>Ir al siguiente nivel</em>, <em>Cargar escena</em>, <em>Pausar</em>, <em>Sumar variable</em> o <em>Disparar evento de Mecánicas</em>.</li>
                      <li>En la subpestaña <strong>Animación</strong> elige entrada (Pop, Deslizar, Fade), bucle continuo (Flotar, Pulso, Brillo) y efecto Hover.</li>
                      <li>Pulsa <strong>Insertar en escena como gráfico seleccionable</strong> para colocarlo en tu nivel.</li>
                    </ol>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-amber-300">Modo Código Avanzado (HTML / CSS / JS)</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>Todo diseño visual genera automáticamente HTML+CSS limpio que puedes inspeccionar o ampliar en las pestañas <strong>HTML</strong>, <strong>CSS Animado</strong> y <strong>JS Eventos</strong>.</li>
                      <li>Atributos reactivos disponibles: <code>data-nexus-var=&quot;puntos&quot;</code>, <code>data-nexus-progress=&quot;vida&quot;</code>, <code>data-nexus-action=&quot;scene.load&quot;</code>, <code>data-nexus-audio-bus=&quot;music&quot;</code>.</li>
                      <li><strong>Misma fidelidad visual:</strong> los estilos quedan aislados por widget para que el menú se vea exactamente igual en el Editor, en Vista Previa y en el Export HTML5.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'mechanics' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Sistema Ilimitado de Mecánicas, Reglas y Variables
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Crea desde plataformas y shooters hasta RPGs o supervivencia conectando disparadores, condiciones compuestas y acciones sin tocar código.
                  </p>
                </div>

                <RulesPipelineDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">Estructuras Avanzadas en Reglas</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>SI / SI NO (ELSE) y ELSE IF:</strong> define qué ocurre cuando se cumple una condición y qué hacer en caso contrario.</li>
                      <li><strong>Grupos Y / O / NO:</strong> combina múltiples condiciones anidadas sin límites.</li>
                      <li><strong>Control de flujo:</strong> repite N veces, ejecuta <strong>PARA CADA</strong> objeto con etiqueta/grupo, añade esperas secuenciales, enfriamientos (<em>cooldown</em>), solo una vez o llama a otra regla como subrutina.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-amber-300">Variables, Datos y Diálogos</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Variables globales y locales:</strong> Números, Texto, Booleanos, Listas, Tablas, Vectores (X,Y) y Colores con guardado persistente opcional.</li>
                      <li><strong>Comportamientos por objeto:</strong> añade Plataformas Pro, Top-Down, Enemigo IA, Torreta, Vehículo, Misiones RPG, Tienda, Crafteo, Sigilo o Día/Noche desde el Inspector.</li>
                      <li><strong>Diálogos ramificados y Tablas:</strong> crea conversaciones con opciones y retratos en la pestaña <em>Diálogos</em> y catálogos en <em>Datos / i18n</em>.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Audio Pro: Archivos de tu PC, Mezclador y Sintetizador .WAV
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Gestiona música ambiental, efectos espaciales y volúmenes por canal. Todo se empaqueta automáticamente al exportar.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">1. Importar audio y Música por escena</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>Pulsa <strong>+ Audio</strong> en Recursos para subir MP3, WAV, OGG, M4A, FLAC o WebM desde tu equipo.</li>
                      <li>En el Inspector de la escena o en la pestaña <strong>Audio</strong> asigna la <em>Música de fondo</em>, activa <strong>Bucle</strong> y <em>Mantener pista entre escenas</em> para transiciones sin cortes.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-blue-300">2. Mezclador 4 Canales y Disparadores</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>Regula por separado <strong>Maestro</strong>, <strong>Música</strong>, <strong>SFX</strong> e <strong>Interfaz (UI)</strong>.</li>
                      <li>Usa <em>Disparador de Sonido</em> o <em>Zona de Música</em> en objetos para cambiar de banda sonora al entrar en cuevas, jefes o tiendas.</li>
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-purple-500/30 bg-purple-950/20 p-3.5">
                  <h4 className="font-semibold text-purple-300">3. Sintetizador SFX (.WAV) Integrado</h4>
                  <p className="mt-1">
                    En la pestaña inferior <strong>Audio</strong> abre el sintetizador para crear efectos de <em>Salto</em>, <em>Moneda</em>, <em>Láser</em>, <em>Explosión</em> o <em>Clic UI</em> al momento. Pulsa <strong>Preescuchar</strong> y guárdalo como archivo <code>.wav</code> real dentro de tus Recursos.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'pro3d' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Motor 3D Pro: Huellas 2.0, Soft-Body Real y Mundo Abierto 60 FPS
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Construye mundos 3D con físicas deformables sobre tus propios objetos, rastros detallados y optimización automática por cámara y chunks.
                  </p>
                </div>

                <Pro3dSystemsDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">Huellas 3D 2.0 (Humanoide, Animal y Vehículo)</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Brújula visual y flecha 3D:</strong> orienta exactamente hacia dónde apuntan tus pisadas (<code>0°</code>, <code>90°</code>, <code>-90°</code>, <code>180°</code>) viendo la flecha en tiempo real sobre el suelo.</li>
                      <li><strong>3 modos de locomoción:</strong> <em>Humanoide</em> (pie izquierdo y derecho con PNG independiente), <em>Animal 4 patas</em> (DI→TD→DD→TI) y <em>Vehículo</em> (4 ruedas o moto).</li>
                      <li><strong>Polvo suave al pisar:</strong> activa <em>Polvo al pisar</em> para emitir nubes difuminadas de polvo con cada huella.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-purple-300">Agua Inteligente, Espuma de Playa y Soft-Body</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Mar, Olas, Espuma en Orilla y Cascadas:</strong> añade agua con presets (<em>Mar / Playa</em> con espuma animada contra terreno y objetos, <em>Río</em>, <em>Cascada</em>, <em>Lago</em>, <em>Pantano</em>) y texturas personalizables de superficie, espuma y salpicadura.</li>
                      <li><strong>Soft-Body sobre malla real:</strong> activa <em>Soft-Body</em> en tu plano, cilindro, bandera o modelo GLB y usa el <em>Estudio Visual Soft-Body</em> para fijar anclas, ráfagas de viento y huesos dinámicos.</li>
                      <li><strong>Domo de Cielo Día/Noche y Vehículos 4R:</strong> configura la velocidad del ciclo solar (<code>dayCycleSpeed</code>) y vehículos con suspensión Ackermann.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-sky-300">Cámara en Interiores y Mundo Abierto (60 FPS)</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Fade Raycast en interiores:</strong> en el objeto <em>Cámara 3D</em> activa <em>Desvanecer techos/paredes en interiores</em> y elige la escala de opacidad (desde <strong>Ninguna 0%</strong> hasta <strong>100%</strong>) para volver semitransparentes los muros o techos entre cámara y personaje sin ocultar edificios cercanos.</li>
                      <li><strong>Chunks 18×18m y Perfil 60 FPS:</strong> la vegetación y los modelos usan volumen exacto relativo al objeto para no desaparecer al acercar la cámara ni recortar interiores.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-amber-300">Física Dinámica 3D, NavMesh IA y VFX</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Empuje, rebote y rodado real:</strong> añade física <strong>Dinámica</strong> a esferas o cajas para que el jugador, enemigos, vehículos y vehículos levitantes las empujen, reboten contra muros según su restitución y giren al rodar por el terreno.</li>
                      <li><strong>NavMesh IA y VFX:</strong> hornea rutas automáticas A* evitando obstáculos y combina partículas con paridad 1:1 al exportar a HTML5.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'forge' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    NEXUS Forge: Lienzo Blueprint Inteligente, Tarjetas Padre y Tarjetas JS
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Interconecta todas las mecánicas del motor en un lienzo visual estilo Blueprint con menú contextual inteligente sin duplicados, agrupación en Tarjetas Padre y tarjetas personalizadas con código JS y puertos tipados.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-cyan-300">1. Menú de Cable Inteligente Sin Duplicados</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Cableado contextual en la punta:</strong> arrastra desde cualquier pin de salida o entrada al lienzo para abrir el menú con las tarjetas compatibles según lo que ya conectaste antes.</li>
                      <li><strong>Cero duplicados y puentes inteligentes:</strong> si ya existe un <em>Jugador</em>, <em>Enemigo</em>, cámara principal o terreno en la escena, Forge enlaza la cadena existente (incluso con puente de 1 salto, p. ej. <em>Enemigo + Daño por contacto</em>) en lugar de crear otro duplicado.</li>
                      <li><strong>Flujo positivo y auto-corrección:</strong> los pines válidos brillan en <strong>verde</strong> o <strong>cian</strong>, los cables muestran pulsos en flujo positivo y <strong>Corregir / Auto-cablear</strong> completa dependencias.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-violet-300">2. Selección Múltiple y Tarjetas Padre</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Recuadro y Ctrl+Clic:</strong> arrastra con el <strong>botón izquierdo</strong> sobre el fondo para trazar un recuadro de selección (y desplaza el lienzo con clic derecho/central o <strong>Mano H</strong>), o usa <strong>Ctrl+Clic</strong> para sumar/restar tarjetas y moverlas juntas.</li>
                      <li><strong>Agrupar en Tarjeta Padre:</strong> pulsa <strong>Agrupar</strong> para encapsular una mecánica completa (ej. todo el sistema del Jugador o Enemigo) manteniendo visibles sus puertos frontera conectados al exterior o a otras Tarjetas Padre.</li>
                      <li><strong>Descontraer, Entrar y Desagrupar:</strong> expande la tarjeta madre in situ (<em>Descontraer</em>), haz doble clic o pulsa <em>Entrar</em> para editar solo sus tarjetas internas con túneles puente hacia el exterior, o usa <em>Desagrupar</em> sin perder cables.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">3. Tarjetas JS con Puertos y Vehículo Levitante</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Editor IDE con Pantalla completa y Bot Offline:</strong> crea tarjetas JS con resaltado de sintaxis, autocompletado de puertos y un <em>Bot Corrector Offline</em> que detecta y repara errores al instante.</li>
                      <li><strong>Plantilla Vehículo Levitante:</strong> levita a altura configurable sobre el terreno conectado sin tocar el suelo, se balancea al girar y acelerar, monta/desmonta con tecla <strong>E</strong> y empuja dinámicamente los objetos de su ruta (2D, 3D y HTML5).</li>
                      <li><strong>Helpers de puertos en runtime:</strong> lee tus conexiones desde script con <code>nexus.getLinkedObject(self, &apos;puerto&apos;)</code>, <code>nexus.getLinkedObjects(...)</code> y <code>nexus.world.getSurfaceHeight(x, z, surfaces)</code>.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-blue-300">4. Compilación Transaccional con Diff y Procedencia</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>Proyecto nativo real:</strong> al pulsar <strong>Aplicar al proyecto</strong> verás un resumen exacto (<em>diff</em>) de qué objetos, variables, scripts y mecánicas se crean o actualizan.</li>
                      <li><strong>Protección de ediciones externas:</strong> si luego editas un objeto o regla directamente en el editor, Forge lo detecta y ofrece <strong>Adoptar</strong>, <strong>Desvincular</strong> o <strong>Regenerar</strong> sin sobrescribir silenciosamente.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'export' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Exportar HTML5, Instalación Local, Scripts JS y Atajos
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Lleva tu juego a la web, a portales con SDK o ejecútalo sin internet en tu propio equipo.
                  </p>
                </div>

                <ExportPackageDiagram />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-blue-300">GamePix SDK v3, Playboost, Portales y Controles</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li><strong>GamePix SDK v3 integrado:</strong> selecciona <strong>GamePix</strong> en Exportar para inyectar automáticamente <code>gamepix.sdk.js</code>, eventos de ciclo de vida (<code>loading</code>, <code>loaded</code>, <code>gameStart</code>), anuncios (<code>interstitial</code> / <code>reward</code>), <code>happyMoment</code>/<code>sadMoment</code>, pausa de audio automática y <code>window.NexusPortal</code>.</li>
                      <li><strong>Playboost y otros portales:</strong> publica directo en <strong>Playboost</strong> o genera <code>.zip</code> autónomo para <strong>HTML5 Estándar, itch.io, Poki, CrazyGames, Playgama, Yandex y GameDistribution</strong> con Joystick 360° y soporte Gamepad.</li>
                      <li><strong>Instalar en local:</strong> desde el Gestor de Proyectos pulsa <strong>Instalar en local</strong> para usar Nexus offline como aplicación de escritorio.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                    <h4 className="font-semibold text-emerald-300">Scripts JS (.js) Opcionales</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4">
                      <li>Si quieres programar mecánicas personalizadas, usa <code>onStart(self, nexus)</code>, <code>onUpdate(self, dt, nexus)</code> y <code>onCollisionEnter(self, other, nexus)</code>.</li>
                      <li>Declara parámetros editables con <code>// @param speed:number=120</code> para ajustarlos desde el Inspector.</li>
                      <li>Usa <code>Ctrl+Espacio</code> para autocompletar API de Nexus, pulsa <strong>Pantalla completa</strong> (<code>F11</code>) y usa el <strong>Bot Corrector Offline</strong> o <strong>Formatear</strong> para corregir sintaxis, hooks y sandbox al instante.</li>
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-[#2c2c35] bg-[#1d1d23] p-3.5">
                  <h4 className="font-semibold text-zinc-100">Atajos rápidos del Editor</h4>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      ['V / W / S / E', 'Seleccionar / Mover / Escalar / Rotar'],
                      ['H / B', 'Navegar lienzo / Pincel de Tiles'],
                      ['Ctrl + S', 'Guardar proyecto ahora'],
                      ['Ctrl + Z / Y', 'Deshacer / Rehacer'],
                      ['Ctrl + D', 'Duplicar selección'],
                      ['Supr / Retroceso', 'Eliminar selección'],
                    ].map(([keys, desc]) => (
                      <div key={keys} className="rounded border border-[#2d2d36] bg-[#141418] p-2">
                        <kbd className="inline-block rounded bg-[#262630] px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-300">
                          {keys}
                        </kbd>
                        <div className="mt-1 text-[11px] text-zinc-400">{desc}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between border-t border-[#2e2e36] bg-[#1b1b21] px-5 py-3">
          <span className="text-[11px] text-zinc-400">
            Pulsa <kbd className="rounded bg-[#262630] px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">Esc</kbd> para volver al trabajo.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
