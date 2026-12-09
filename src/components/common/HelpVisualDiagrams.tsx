import React from 'react';

export const EditorZonesDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 254"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Mapa visual de las zonas de trabajo de Nexus Game Engine"
  >
    <rect x="8" y="8" width="624" height="32" rx="6" fill="#1b2234" stroke="#3b82f6" strokeWidth="1.2" />
    <text x="18" y="28" fill="#93c5fd" fontSize="10.5" fontWeight="700">
      BARRA SUPERIOR: Proyecto · Escenas / Menús · Herramientas (V/W/S/E/H) · Vista Previa · Exportar
    </text>

    <rect x="8" y="48" width="154" height="132" rx="6" fill="#171923" stroke="#10b981" strokeWidth="1.2" />
    <text x="18" y="67" fill="#34d399" fontSize="10.5" fontWeight="700">IZQUIERDA</text>
    <text x="18" y="85" fill="#d4d4d8" fontSize="9.5">• Recursos (PNG/GLB/MP3)</text>
    <text x="18" y="101" fill="#d4d4d8" fontSize="9.5">• Jerarquía de Escena</text>
    <text x="18" y="117" fill="#d4d4d8" fontSize="9.5">• Prefabs Reutilizables</text>
    <text x="18" y="133" fill="#d4d4d8" fontSize="9.5">• Ocultar / Bloquear</text>
    <rect x="16" y="146" width="138" height="22" rx="4" fill="#065f46" opacity="0.45" />
    <text x="23" y="160" fill="#a7f3d0" fontSize="9" fontWeight="600">Arrastra recursos al centro</text>

    <rect x="170" y="48" width="300" height="132" rx="6" fill="#0c0e14" stroke="#38bdf8" strokeWidth="1.2" />
    <line x1="182" y1="114" x2="458" y2="114" stroke="#1e293b" strokeDasharray="4 4" />
    <line x1="320" y1="56" x2="320" y2="172" stroke="#1e293b" strokeDasharray="4 4" />
    <text x="182" y="67" fill="#38bdf8" fontSize="10.5" fontWeight="700">LIENZO 2D / VISOR 3D INTERACTIVO</text>
    <rect x="212" y="84" width="52" height="52" rx="6" fill="#2563eb" opacity="0.3" stroke="#60a5fa" />
    <circle cx="238" cy="106" r="10" fill="#60a5fa" />
    <text x="220" y="149" fill="#93c5fd" fontSize="9">Jugador</text>
    <rect x="316" y="92" width="90" height="36" rx="5" fill="#0891b2" opacity="0.3" stroke="#22d3ee" />
    <text x="329" y="114" fill="#cffafe" fontSize="9.5" fontWeight="600">Menú UI / HUD</text>
    <text x="182" y="169" fill="#94a3b8" fontSize="9">Zoom rueda · Orbitar 3D · Vista Arriba / Lateral / Alambre</text>

    <rect x="478" y="48" width="154" height="132" rx="6" fill="#171923" stroke="#a855f7" strokeWidth="1.2" />
    <text x="488" y="67" fill="#d8b4fe" fontSize="10.5" fontWeight="700">INSPECTOR</text>
    <text x="488" y="85" fill="#d4d4d8" fontSize="9.5">• Posición, Rotación, Escala</text>
    <text x="488" y="101" fill="#d4d4d8" fontSize="9.5">• Colisión 2D/3D Smart</text>
    <text x="488" y="117" fill="#d4d4d8" fontSize="9.5">• Comportamientos Pro</text>
    <text x="488" y="133" fill="#d4d4d8" fontSize="9.5">• Anclaje Óseo (Huesos)</text>
    <text x="488" y="149" fill="#d4d4d8" fontSize="9.5">• Estados FSM y Física</text>

    <rect x="8" y="188" width="624" height="58" rx="6" fill="#171a22" stroke="#f59e0b" strokeWidth="1.2" />
    <text x="18" y="207" fill="#fcd34d" fontSize="10.5" fontWeight="700">
      DOCK INFERIOR: Tu caja de herramientas de lógica, diseño y sonido
    </text>
    <text x="18" y="224" fill="#e4e4e7" fontSize="9.5">
      • Mecánicas (CUANDO → SI → ENTONCES) · Código e Interfaces (Diseñador Visual UI) · Variables
    </text>
    <text x="18" y="238" fill="#cbd5e1" fontSize="9.5">
      • Diálogos · Animador FSM · Audio + Sintetizador WAV · Partículas VFX · Mundo Abierto
    </text>
  </svg>
);

export const GameFlow0To100Diagram: React.FC = () => (
  <svg
    viewBox="0 0 640 118"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Ruta paso a paso de 0 a 100 para crear un juego completo"
  >
    {[
      { x: 10, title: '1. Recursos', sub: 'PNG, GLB, MP3', color: '#3b82f6' },
      { x: 136, title: '2. Mundo 2D/3D', sub: 'Suelos y Colisiones', color: '#10b981' },
      { x: 262, title: '3. Personaje', sub: 'Control, Huesos, FSM', color: '#8b5cf6' },
      { x: 388, title: '4. Reglas y UI', sub: 'Sin código o JS', color: '#06b6d4' },
      { x: 514, title: '5. Publicar', sub: 'Preview + ZIP HTML5', color: '#f59e0b' },
    ].map((step, idx) => (
      <g key={step.title}>
        <rect
          x={step.x}
          y="16"
          width="116"
          height="84"
          rx="8"
          fill="#171923"
          stroke={step.color}
          strokeWidth="1.5"
        />
        <rect x={step.x} y="16" width="116" height="24" rx="8" fill={step.color} opacity="0.22" />
        <text x={step.x + 8} y="32" fill="#ffffff" fontSize="10" fontWeight="700">
          {step.title}
        </text>
        <text x={step.x + 8} y="58" fill="#cbd5e1" fontSize="9">
          {step.sub}
        </text>
        <text x={step.x + 8} y="82" fill={step.color} fontSize="9" fontWeight="700">
          {(idx + 1) * 20}% listo
        </text>
        {idx < 4 && (
          <path
            d={`M ${step.x + 117} 58 L ${step.x + 125} 58`}
            stroke="#64748b"
            strokeWidth="2"
            markerEnd="url(#nxArrow)"
          />
        )}
      </g>
    ))}
    <defs>
      <marker id="nxArrow" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
        <path d="M0,0 L6,3 L0,6 Z" fill="#94a3b8" />
      </marker>
    </defs>
  </svg>
);

export const CollidersSmartDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 164"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Comparativa de colisionador inteligente 2D Smart-Alpha y 3D Malla Exacta"
  >
    {/* Izquierda: 2D */}
    <rect x="12" y="12" width="300" height="140" rx="8" fill="#161922" stroke="#2563eb" strokeWidth="1.2" />
    <text x="24" y="32" fill="#60a5fa" fontSize="11" fontWeight="700">
      2D: Contorno PNG Inteligente (smart_alpha)
    </text>
    {/* Caja vacía vieja vs ajuste pixel */}
    <rect x="34" y="48" width="90" height="86" fill="none" stroke="#ef4444" strokeDasharray="4 3" />
    <circle cx="79" cy="76" r="14" fill="#38bdf8" />
    <rect x="65" y="92" width="28" height="36" rx="6" fill="#38bdf8" />
    <text x="34" y="145" fill="#fca5a5" fontSize="9.5">Caja normal: choca con aire</text>

    <path d="M138 92 L166 92" stroke="#94a3b8" strokeWidth="2" />
    <rect x="180" y="48" width="90" height="86" fill="none" stroke="#334155" />
    <circle cx="225" cy="76" r="14" fill="#10b981" />
    <rect x="211" y="92" width="28" height="36" rx="6" fill="#10b981" />
    <rect x="208" y="60" width="34" height="70" rx="6" fill="none" stroke="#34d399" strokeWidth="2" />
    <text x="176" y="145" fill="#6ee7b7" fontSize="9.5">smart_alpha: ajuste al cuerpo real</text>

    {/* Derecha: 3D */}
    <rect x="328" y="12" width="300" height="140" rx="8" fill="#161922" stroke="#8b5cf6" strokeWidth="1.2" />
    <text x="340" y="32" fill="#c4b5fd" fontSize="11" fontWeight="700">
      3D: Malla Exacta Inteligente (mesh_exact)
    </text>
    {/* Arco hueco 3D */}
    <rect x="352" y="54" width="22" height="72" fill="#6366f1" opacity="0.65" stroke="#a5b4fc" />
    <rect x="444" y="54" width="22" height="72" fill="#6366f1" opacity="0.65" stroke="#a5b4fc" />
    <rect x="352" y="46" width="114" height="18" fill="#6366f1" opacity="0.75" stroke="#a5b4fc" />
    {/* Jugador pasando por debajo */}
    <circle cx="409" cy="108" r="12" fill="#10b981" />
    <path d="M388 122 L430 122" stroke="#34d399" strokeWidth="2" />
    <text x="348" y="145" fill="#6ee7b7" fontSize="9.5">Arcos, túneles y puentes dejan pasar sin bloquear</text>
    <text x="488" y="76" fill="#e4e4e7" fontSize="9.5">• Cápsula para</text>
    <text x="488" y="90" fill="#e4e4e7" fontSize="9.5">  jugador sin</text>
    <text x="488" y="104" fill="#e4e4e7" fontSize="9.5">  trepar muros</text>
  </svg>
);

export const BoneSocketDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 156"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Diagrama de esqueleto integrado dentro del personaje y anclaje en mano"
  >
    <rect x="12" y="12" width="286" height="132" rx="8" fill="#151822" stroke="#10b981" strokeWidth="1.2" />
    <text x="24" y="32" fill="#6ee7b7" fontSize="11" fontWeight="700">
      1. Esqueleto DENTRO del personaje
    </text>
    {/* Silueta personaje */}
    <rect x="52" y="42" width="84" height="92" rx="10" fill="#1e293b" stroke="#38bdf8" strokeDasharray="4 3" />
    <circle cx="94" cy="58" r="10" fill="#38bdf8" />
    <line x1="94" y1="68" x2="94" y2="104" stroke="#facc15" strokeWidth="3" />
    <line x1="94" y1="78" x2="122" y2="92" stroke="#facc15" strokeWidth="2.5" />
    <circle cx="124" cy="94" r="4" fill="#22c55e" />
    {/* Espada anclada */}
    <rect x="124" y="70" width="6" height="28" rx="2" fill="#e2e8f0" stroke="#38bdf8" />
    <text x="150" y="64" fill="#e4e4e7" fontSize="10" fontWeight="600">Socket: Mano_Der</text>
    <text x="150" y="80" fill="#94a3b8" fontSize="9.5">Adjunto: Espada / Palo</text>
    <text x="150" y="96" fill="#94a3b8" fontSize="9.5">Offset X/Y/Z + Rotación</text>
    <text x="150" y="114" fill="#6ee7b7" fontSize="9.5">✓ Sigue animaciones GLB</text>

    <rect x="312" y="12" width="316" height="132" rx="8" fill="#151822" stroke="#38bdf8" strokeWidth="1.2" />
    <text x="324" y="32" fill="#7dd3fc" fontSize="11" fontWeight="700">
      2. Cómo usar Anclaje en 3 clics
    </text>
    <text x="324" y="54" fill="#e4e4e7" fontSize="10">① Selecciona tu personaje (ej. Player) en el escenario.</text>
    <text x="324" y="74" fill="#e4e4e7" fontSize="10">② En el Inspector abre "Anclaje Óseo (Equipables)".</text>
    <text x="324" y="94" fill="#e4e4e7" fontSize="10">③ Elige hueso (Mano Der, Cabeza, Espalda) y objeto/prefab.</text>
    <text x="324" y="114" fill="#6ee7b7" fontSize="10">
      ④ Pulsa "Anclar aquí" → el objeto aparece en la mano al instante.
    </text>
    <text x="324" y="132" fill="#94a3b8" fontSize="9.5">
      Tip: Puedes ocultar/desocultar el objeto equipado desde Mecánicas.
    </text>
  </svg>
);

export const UiCanvasPipelineDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 150"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Flujo del diseñador visual de menús UI y animaciones sin código"
  >
    {[
      {
        x: 12,
        w: 192,
        title: '1. Diseñador Visual UI',
        l1: 'Arrastra Títulos, Botones,',
        l2: 'Barras de Vida y Audio.',
        l3: 'Elige animaciones de entrada/bucle.',
        c: '#06b6d4',
      },
      {
        x: 224,
        w: 192,
        title: '2. Acciones Sin Código',
        l1: 'Conecta cada botón a:',
        l2: 'Cargar Nivel, Pausa, Reiniciar,',
        l3: 'Sumar Variable o Disparar Regla.',
        c: '#10b981',
      },
      {
        x: 436,
        w: 192,
        title: '3. Paridad Total',
        l1: 'Pulsa "Insertar en escena".',
        l2: 'Se ve idéntico en el Editor,',
        l3: 'Vista Previa y Export HTML5.',
        c: '#8b5cf6',
      },
    ].map((box, i) => (
      <g key={box.title}>
        <rect x={box.x} y="14" width={box.w} height="122" rx="8" fill="#161923" stroke={box.c} strokeWidth="1.4" />
        <rect x={box.x} y="14" width={box.w} height="26" rx="8" fill={box.c} opacity="0.22" />
        <text x={box.x + 12} y="31" fill="#fff" fontSize="11" fontWeight="700">{box.title}</text>
        <text x={box.x + 12} y="60" fill="#e4e4e7" fontSize="10">{box.l1}</text>
        <text x={box.x + 12} y="78" fill="#cbd5e1" fontSize="10">{box.l2}</text>
        <text x={box.x + 12} y="96" fill="#94a3b8" fontSize="10">{box.l3}</text>
        <text x={box.x + 12} y="122" fill={box.c} fontSize="9.5" fontWeight="700">
          {i === 0 ? 'Pestaña Código e Interfaces' : i === 1 ? 'Cero HTML obligatorio' : 'También editable en HTML/CSS'}
        </text>
      </g>
    ))}
  </svg>
);

export const RulesPipelineDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 148"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Diagrama del sistema ilimitado de reglas CUANDO SI ENTONCES y SI NO"
  >
    <rect x="12" y="16" width="144" height="116" rx="8" fill="#151923" stroke="#10b981" strokeWidth="1.4" />
    <text x="24" y="36" fill="#34d399" fontSize="11" fontWeight="800">CUANDO (Disparador)</text>
    <text x="24" y="56" fill="#e4e4e7" fontSize="9.5">• Al tocar objeto / área</text>
    <text x="24" y="72" fill="#e4e4e7" fontSize="9.5">• Al pulsar tecla / clic</text>
    <text x="24" y="88" fill="#e4e4e7" fontSize="9.5">• Al aterrizar / crear</text>
    <text x="24" y="104" fill="#e4e4e7" fontSize="9.5">• Fin oleada / Victoria</text>
    <text x="24" y="120" fill="#6ee7b7" fontSize="9">Cooldown · Solo una vez</text>

    <path d="M158 74 L174 74" stroke="#94a3b8" strokeWidth="2" />

    <rect x="176" y="16" width="144" height="116" rx="8" fill="#151923" stroke="#f59e0b" strokeWidth="1.4" />
    <text x="188" y="36" fill="#fbbf24" fontSize="11" fontWeight="800">SI (Condiciones Y/O/NO)</text>
    <text x="188" y="56" fill="#e4e4e7" fontSize="9.5">• Variable &gt;= valor</text>
    <text x="188" y="72" fill="#e4e4e7" fontSize="9.5">• Tiene etiqueta / grupo</text>
    <text x="188" y="88" fill="#e4e4e7" fontSize="9.5">• Ve a jugador (FOV)</text>
    <text x="188" y="104" fill="#e4e4e7" fontSize="9.5">• Distancia menor a...</text>
    <text x="188" y="120" fill="#fcd34d" fontSize="9">Grupos anidados Y / O / NO</text>

    <path d="M322 74 L338 74" stroke="#94a3b8" strokeWidth="2" />

    <rect x="340" y="16" width="144" height="116" rx="8" fill="#151923" stroke="#38bdf8" strokeWidth="1.4" />
    <text x="352" y="36" fill="#38bdf8" fontSize="11" fontWeight="800">ENTONCES (Acciones)</text>
    <text x="352" y="56" fill="#e4e4e7" fontSize="9.5">• Mostrar / Ocultar objeto</text>
    <text x="352" y="72" fill="#e4e4e7" fontSize="9.5">• Crear / Destruir / Tween</text>
    <text x="352" y="88" fill="#e4e4e7" fontSize="9.5">• Reproducir anim / sonido</text>
    <text x="352" y="104" fill="#e4e4e7" fontSize="9.5">• Abrir UI / Diálogo</text>
    <text x="352" y="120" fill="#7dd3fc" fontSize="9">Esperas + Bucles PARA CADA</text>

    <path d="M486 74 L502 74" stroke="#94a3b8" strokeWidth="2" />

    <rect x="504" y="16" width="124" height="116" rx="8" fill="#151923" stroke="#a855f7" strokeWidth="1.4" />
    <text x="514" y="36" fill="#d8b4fe" fontSize="11" fontWeight="800">SI NO (ELSE)</text>
    <text x="514" y="58" fill="#e4e4e7" fontSize="9.5">Se ejecuta cuando</text>
    <text x="514" y="74" fill="#e4e4e7" fontSize="9.5">la condición SI</text>
    <text x="514" y="90" fill="#e4e4e7" fontSize="9.5">no se cumple.</text>
    <text x="514" y="114" fill="#c4b5fd" fontSize="9">Ramas ELSE / ELSE IF</text>
  </svg>
);

export const ExportPackageDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 132"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Estructura del paquete HTML5 exportado y opciones de instalación local"
  >
    <rect x="12" y="14" width="380" height="104" rx="8" fill="#151923" stroke="#3b82f6" strokeWidth="1.3" />
    <text x="24" y="34" fill="#93c5fd" fontSize="11" fontWeight="700">
      Paquete .ZIP HTML5 Autocontenido (Offline Listo)
    </text>
    <rect x="24" y="46" width="110" height="58" rx="6" fill="#1e293b" stroke="#60a5fa" />
    <text x="34" y="64" fill="#fff" fontSize="10" fontWeight="700">index.html</text>
    <text x="34" y="80" fill="#cbd5e1" fontSize="9">Menús UI + Canvas</text>
    <text x="34" y="94" fill="#60a5fa" fontSize="9">Playgama / Poki</text>

    <rect x="144" y="46" width="118" height="58" rx="6" fill="#1e293b" stroke="#34d399" />
    <text x="154" y="64" fill="#fff" fontSize="10" fontWeight="700">nexus-runtime.js</text>
    <text x="154" y="80" fill="#cbd5e1" fontSize="9">Motor 2D o 3D</text>
    <text x="154" y="94" fill="#34d399" fontSize="9">Misma física y reglas</text>

    <rect x="272" y="46" width="108" height="58" rx="6" fill="#1e293b" stroke="#f59e0b" />
    <text x="282" y="64" fill="#fff" fontSize="10" fontWeight="700">assets/ local</text>
    <text x="282" y="80" fill="#cbd5e1" fontSize="9">Sprites, GLB, WAV</text>
    <text x="282" y="94" fill="#fbbf24" fontSize="9">Sin internet requerido</text>

    <rect x="406" y="14" width="222" height="104" rx="8" fill="#151923" stroke="#10b981" strokeWidth="1.3" />
    <text x="418" y="34" fill="#6ee7b7" fontSize="11" fontWeight="700">
      Uso Offline en tu PC (PWA)
    </text>
    <text x="418" y="56" fill="#e4e4e7" fontSize="10">Pulsa "Instalar en local" en el</text>
    <text x="418" y="72" fill="#e4e4e7" fontSize="10">Gestor de Proyectos para abrir</text>
    <text x="418" y="88" fill="#e4e4e7" fontSize="10">Nexus como app de escritorio.</text>
    <text x="418" y="106" fill="#34d399" fontSize="9.5">Guardado seguro en IndexedDB</text>
  </svg>
);

export const Pro3dSystemsDiagram: React.FC = () => (
  <svg
    viewBox="0 0 640 164"
    className="w-full rounded-lg border border-[#2d3240] bg-[#101218]"
    role="img"
    aria-label="Diagrama visual de Huellas 2.0, Soft-Body en malla real y Optimización Mundo Abierto"
  >
    {/* Tarjeta 1: Huellas 2.0 */}
    <rect x="10" y="12" width="198" height="140" rx="8" fill="#151923" stroke="#10b981" strokeWidth="1.3" />
    <text x="20" y="31" fill="#6ee7b7" fontSize="10.5" fontWeight="700">
      1. Huellas 2.0 + Brújula + Polvo
    </text>
    <circle cx="52" cy="76" r="24" fill="#0f172a" stroke="#34d399" strokeWidth="1.2" />
    <line x1="52" y1="76" x2="66" y2="58" stroke="#fbbf24" strokeWidth="2.5" />
    <circle cx="52" cy="76" r="3" fill="#34d399" />
    <rect x="92" y="54" width="14" height="22" rx="5" fill="#38bdf8" opacity="0.85" />
    <rect x="112" y="66" width="14" height="22" rx="5" fill="#60a5fa" opacity="0.85" />
    <circle cx="150" cy="74" r="7" fill="#cbd5e1" opacity="0.45" />
    <circle cx="164" cy="68" r="5" fill="#e2e8f0" opacity="0.35" />
    <text x="20" y="116" fill="#e4e4e7" fontSize="9.2">• Brújula visual + 0°/90°/180°</text>
    <text x="20" y="130" fill="#e4e4e7" fontSize="9.2">• Humanoide (I/D), 4 Patas, Vehículo</text>
    <text x="20" y="144" fill="#6ee7b7" fontSize="9">PNG propio por cada pie/pata/rueda</text>

    {/* Tarjeta 2: Soft-Body sobre malla real */}
    <rect x="221" y="12" width="198" height="140" rx="8" fill="#151923" stroke="#a855f7" strokeWidth="1.3" />
    <text x="231" y="31" fill="#d8b4fe" fontSize="10.5" fontWeight="700">
      2. Soft-Body en Malla Real
    </text>
    <path d="M244 54 L322 54 L334 94 Q286 86 240 96 Z" fill="#6d28d9" opacity="0.35" stroke="#c084fc" strokeWidth="1.4" />
    <circle cx="244" cy="54" r="3.5" fill="#facc15" />
    <circle cx="283" cy="54" r="3.5" fill="#facc15" />
    <circle cx="322" cy="54" r="3.5" fill="#facc15" />
    <path d="M352 54 Q374 88 398 58" fill="none" stroke="#38bdf8" strokeWidth="3" />
    <circle cx="352" cy="54" r="3" fill="#facc15" />
    <circle cx="398" cy="58" r="3" fill="#facc15" />
    <text x="231" y="116" fill="#e4e4e7" fontSize="9.2">• Deforma el objeto/plano elegido</text>
    <text x="231" y="130" fill="#e4e4e7" fontSize="9.2">• Tela, Soga o Cadena con huesos</text>
    <text x="231" y="144" fill="#d8b4fe" fontSize="9">Estudio Visual con Anclas + Viento</text>

    {/* Tarjeta 3: Mundo Abierto 60 FPS */}
    <rect x="432" y="12" width="198" height="140" rx="8" fill="#151923" stroke="#38bdf8" strokeWidth="1.3" />
    <text x="442" y="31" fill="#7dd3fc" fontSize="10.5" fontWeight="700">
      3. Mundo Abierto 60 FPS
    </text>
    <polygon points="462,92 536,52 536,102" fill="#0284c7" opacity="0.22" stroke="#38bdf8" strokeDasharray="3 2" />
    <circle cx="462" cy="92" r="4.5" fill="#38bdf8" />
    <rect x="498" y="66" width="14" height="18" rx="2" fill="#22c55e" opacity="0.85" />
    <rect x="516" y="72" width="12" height="14" rx="2" fill="#22c55e" opacity="0.85" />
    <rect x="564" y="64" width="14" height="18" rx="2" fill="#334155" stroke="#475569" strokeDasharray="2 2" />
    <text x="582" y="76" fill="#94a3b8" fontSize="8.5">Oculto</text>
    <text x="442" y="116" fill="#e4e4e7" fontSize="9.2">• Chunks 18×18m (hierba y árboles)</text>
    <text x="442" y="130" fill="#e4e4e7" fontSize="9.2">• Culling fuera de cámara + LOD</text>
    <text x="442" y="144" fill="#7dd3fc" fontSize="9">Perfil 1-clic en Optimización 3D</text>
  </svg>
);

