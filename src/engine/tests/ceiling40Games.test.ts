import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameMechanic, GameObjectData, ProjectVariable, SceneData } from '../core/types';
import { createGameObject } from '../objects/factory';
import { createSimulationState, stepSimulation, type InputState } from '../runtime/stepGameSimulation';
import { createSimulation3DState } from '../physics3d/physics3d';

function inp(overrides: Partial<InputState> = {}): InputState {
  return { left: false, right: false, up: false, down: false, jump: false, ...overrides };
}

function mkVar(name: string, type: ProjectVariable['type'], initialValue: ProjectVariable['initialValue']): ProjectVariable {
  return { id: `v_${name}`, name, scope: 'global', type, initialValue };
}

function run2D(objects: GameObjectData[], mechanics: GameMechanic[], vars: ProjectVariable[] = [], setupScene?: (s: SceneData) => void) {
  const scene: SceneData = {
    id: 'sc_40',
    name: 'Test40',
    kind: 'level',
    backgroundColor: '#0f172a',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects,
    mechanics,
  };
  setupScene?.(scene);
  return createSimulationState(scene, vars, { scripts: [] });
}

test('Prueba de Techo: 40 géneros distintos 100% visuales sin scripts JS (Parte 1: 1-20)', () => {
  // 1. Plataformas 2D clásico (salto + aterrizaje + recoger moneda)
  {
    const hero = createGameObject('circle', [], { name: 'Hero', x: 200, y: 200 });
    hero.components.push({ id: 'c1', type: 'player_platformer', enabled: true, config: { jumpForce: 420 } });
    const floor = createGameObject('rectangle', [hero], { name: 'Floor', x: 200, y: 280, width: 400, height: 40 });
    floor.components.push({ id: 'c2', type: 'solid', enabled: true, config: {} });
    const coin = createGameObject('circle', [hero, floor], { name: 'Coin', x: 200, y: 200 });
    const sim = run2D([hero, floor, coin], [
      {
        id: 'r1', name: 'JumpScore', enabled: true, priority: 10,
        trigger: { event: 'movement.jumped', sourceObjectId: hero.id }, conditions: [],
        actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'saltos', amount: 1 } }],
      },
      {
        id: 'r2', name: 'Collect', enabled: true, priority: 10,
        trigger: { event: 'collision.enter', sourceObjectId: hero.id, target: coin.id }, conditions: [],
        actions: [
          { id: 'a2', type: 'variable.add', parameters: { variable: 'puntos', amount: 10 } },
          { id: 'a3', type: 'object.hide', parameters: { target: coin.id } },
        ],
      },
    ], [mkVar('saltos', 'number', 0), mkVar('puntos', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.ok((sim.variables.get('puntos') as number) >= 10, '1. Plataformas recoge moneda');
  }

  // 2. Metroidvania (llave en inventario + puerta con ConditionGroup ELSE)
  {
    const hero = createGameObject('circle', [], { name: 'Samus', x: 100, y: 100 });
    const door = createGameObject('rectangle', [hero], { name: 'Puerta', x: 100, y: 100 });
    const sim = run2D([hero, door], [
      {
        id: 'r1', name: 'AbrirPuerta', enabled: true, priority: 10,
        trigger: { event: 'input.pressed', key: 'KeyE' },
        conditions: [],
        conditionGroup: {
          id: 'g1', combinator: 'all',
          conditions: [{ id: 'c1', type: 'inventory.hasItem', itemId: 'llave_azul', amount: 1 }],
        },
        actions: [{ id: 'a1', type: 'object.hide', parameters: { target: door.id } }],
        elseActions: [{ id: 'a2', type: 'variable.set', parameters: { variable: 'bloqueado', value: true } }],
      },
    ], [mkVar('bloqueado', 'boolean', false)]);
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['KeyE'], pressedKeys: ['KeyE'] }));
    assert.equal(sim.variables.get('bloqueado'), true);
    stepSimulation(sim, 1 / 60, inp());
    sim.rulesStore.inventory.set('llave_azul', { qty: 1, equipped: false });
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['KeyE'], pressedKeys: ['KeyE'] }));
    assert.equal(sim.scene.objects.find((o) => o.id === door.id)?.visible, false, '2. Metroidvania abre puerta');
  }

  // 3. Top-Down Adventure / Zelda-like (cofre + story flag + diálogo)
  {
    const hero = createGameObject('circle', [], { name: 'Link', x: 100, y: 100 });
    const sim = run2D([hero], [
      {
        id: 'r1', name: 'Cofre', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'story.setFlag', parameters: { flag: 'cofre_abierto', value: true } },
          { id: 'a2', type: 'inventory.addItem', parameters: { itemId: 'espada_maestra', amount: 1 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.storyFlags.has('cofre_abierto'), true);
    assert.equal(sim.rulesStore.inventory.get('espada_maestra')?.qty, 1, '3. Top-Down cofre');
  }

  // 4. RPG Misiones y Tienda
  {
    const hero = createGameObject('circle', [], { name: 'HeroRPG', x: 100, y: 100 });
    const sim = run2D([hero], [
      {
        id: 'r1', name: 'QuestFlow', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'q1', type: 'quest.start', parameters: { questId: 'caza', title: 'Caza', goal: 3 } },
          { id: 'q2', type: 'quest.update', parameters: { questId: 'caza', delta: 3 } },
          { id: 'q3', type: 'quest.complete', parameters: { questId: 'caza' } },
          { id: 'b1', type: 'economy.buy', parameters: { itemId: 'escudo', price: 30, currencyVar: 'oro' } },
        ],
      },
    ], [mkVar('oro', 'number', 100)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.quests.get('caza')?.state, 'completed');
    assert.equal(sim.variables.get('oro'), 70, '4. RPG Misiones y Tienda');
  }

  // 5. Roguelike Mazmorra Procedural
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'GenDungeon', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [{ id: 'a1', type: 'world.generateProcedural', parameters: { seed: '999', cols: 8, rows: 6, outputVar: 'mapa' } }],
      },
    ], [mkVar('mapa', 'list', [])]);
    stepSimulation(sim, 1 / 60, inp());
    const grid = sim.variables.get('mapa') as string[];
    assert.ok(Array.isArray(grid) && grid.length === 6 && grid[0].length === 8, '5. Roguelike matriz 8x6 generada');
  }

  // 6. Bullet Hell / Shoot 'em up
  {
    const ship = createGameObject('rectangle', [], { name: 'Nave', x: 200, y: 400 });
    const sim = run2D([ship], [
      {
        id: 'r1', name: 'Disparar', enabled: true, priority: 10,
        trigger: { event: 'input.pressed', key: 'Space' }, conditions: [],
        actions: [{ id: 'a1', type: 'combat.shoot', parameters: { target: ship.id, speed: 500, damage: 15, angle: -90 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['Space'], pressedKeys: ['Space'] }));
    assert.ok(sim.scene.objects.length >= 2, '6. Bullet Hell dispara proyectil');
  }

  // 7. Twin-stick / Vampire Survivors (Wave spawner + forEach)
  {
    const mob = createGameObject('circle', [], { name: 'Mob', x: 500, y: 500 });
    mob.tags = ['Enemy'];
    const sim = run2D([mob], [
      {
        id: 'r1', name: 'SpawnWave', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [{ id: 'a1', type: 'world.spawnWave', parameters: { target: mob.id, count: 4, waveNumber: 2, radius: 120 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.lastWaveNumber, 2);
    assert.ok(sim.scene.objects.length >= 5, '7. Survivors spawn oleada');
  }

  // 8. Tower Defense (rotateToward + shoot + upgrade ELSE IF)
  {
    const tower = createGameObject('circle', [], { name: 'Torre', x: 100, y: 100 });
    const mob = createGameObject('circle', [tower], { name: 'Mob', x: 300, y: 100 });
    const sim = run2D([tower, mob], [
      {
        id: 'r1', name: 'TowerFire', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'object.rotateToward', parameters: { target: tower.id, lookAtTarget: mob.id } },
          { id: 'a2', type: 'combat.shoot', parameters: { target: tower.id, speed: 400, damage: 20, angle: 0 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.ok(sim.scene.objects.length >= 3, '8. Tower Defense dispara');
  }

  // 9. Beat 'em up / Hack & Slash (input.combo + combat.damageArea + knockback)
  {
    const hero = createGameObject('rectangle', [], { name: 'Brawler', x: 100, y: 100 });
    const foe = createGameObject('rectangle', [hero], { name: 'Maton', x: 140, y: 100 });
    const sim = run2D([hero, foe], [
      {
        id: 'r1', name: 'ComboEspecial', enabled: true, priority: 10,
        trigger: { event: 'input.combo', keyCombo: 'KeyJ+KeyK' }, conditions: [],
        actions: [
          { id: 'a1', type: 'combat.damageArea', parameters: { target: hero.id, radius: 100, damage: 45 } },
          { id: 'a2', type: 'combat.knockback', parameters: { target: foe.id, fx: 200, fy: 0 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ pressedKeys: ['KeyJ', 'KeyK'], justPressedKeys: ['KeyK'] }));
    assert.equal(sim.bodies.get(foe.id)?.health, 55, '9. Beat em up combo daño en área');
  }

  // 10. Juego de Lucha 1v1 (Subrutina con $param + victoria)
  {
    const fighter = createGameObject('rectangle', [], { name: 'Ryu', x: 100, y: 100 });
    const sim = run2D([fighter], [
      {
        id: 'sub', name: 'Golpe', enabled: true, priority: 1, subroutineName: 'aplicarGolpe',
        trigger: { event: 'rule.subroutine', ruleName: 'aplicarGolpe' }, conditions: [],
        actions: [{ id: 's1', type: 'variable.add', parameters: { variable: 'dano_total', amount: '$param.pwr' } }],
      },
      {
        id: 'call', name: 'Hadouken', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'c1', type: 'rule.call', parameters: { ruleName: 'aplicarGolpe', params: 'pwr=75' } },
          { id: 'c2', type: 'game.victory', parameters: { message: 'K.O.!' } },
        ],
      },
    ], [mkVar('dano_total', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('dano_total'), 75);
    assert.equal(sim.rulesStore.gameOutcome, 'victory', '10. Lucha 1v1 KO');
  }

  // 11. Stealth / Sigilo (ai.flee + ambientLight)
  {
    const guard = createGameObject('circle', [], { name: 'Guardia', x: 300, y: 300 });
    const sim = run2D([guard], [
      {
        id: 'r1', name: 'SigiloSetup', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'world.setAmbientLight', parameters: { color: '#1e1b4b', intensity: 0.2 } },
          { id: 'a2', type: 'ai.flee', parameters: { target: guard.id, awayFrom: guard.id } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.scene.lighting?.ambientIntensity, 0.2, '11. Stealth oscurece luz');
  }

  // 12. Survival Horror (batería + linterna)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'LinternaToggle', enabled: true, priority: 10,
        trigger: { event: 'input.pressed', key: 'KeyF' },
        conditions: [{ id: 'c1', type: 'variable.compare', variable: 'bateria', operator: '>', value: 0 }],
        actions: [{ id: 'a1', type: 'variable.set', parameters: { variable: 'linterna', value: true } }],
      },
    ], [mkVar('bateria', 'number', 80), mkVar('linterna', 'boolean', false)]);
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['KeyF'], pressedKeys: ['KeyF'] }));
    assert.equal(sim.variables.get('linterna'), true, '12. Survival Horror linterna');
  }

  // 13. Supervivencia y Crafteo
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'CraftearPico', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'inventory.addItem', parameters: { itemId: 'madera', amount: 3 } },
          { id: 'a2', type: 'inventory.addItem', parameters: { itemId: 'piedra', amount: 2 } },
          { id: 'a3', type: 'economy.craft', parameters: { ingredients: 'madera:2,piedra:1', resultItemId: 'pico_piedra', resultAmount: 1 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.inventory.get('pico_piedra')?.qty, 1);
    assert.equal(sim.rulesStore.inventory.get('madera')?.qty, 1, '13. Crafteo consume y crea');
  }

  // 14. Tycoon / Idle Clicker
  {
    const btn = createGameObject('ui_button', [], { name: 'BtnProd', x: 200, y: 200 });
    const sim = run2D([btn], [
      {
        id: 'r1', name: 'Click', enabled: true, priority: 10,
        trigger: { event: 'ui.click', target: btn.id }, conditions: [],
        actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'oro', amount: 25 } }],
      },
    ], [mkVar('oro', 'number', 0)]);
    sim.clickedObjectIds.push(btn.id);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('oro'), 25, '14. Tycoon clic produce oro');
  }

  // 15. Farming / Granja (Ciclo Día/Noche + Clima)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'ClimaGranja', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'world.setDayNight', parameters: { timeOfDay: 18, speed: 2 } },
          { id: 'a2', type: 'world.setWeather', parameters: { weather: 'rain' } },
        ],
      },
    ]);
    stepSimulation(sim, 0.05, inp());
    stepSimulation(sim, 0.05, inp());
    assert.equal(sim.rulesStore.weather, 'rain');
    assert.ok(sim.rulesStore.worldTimeOfDay > 18, '15. Farming ciclo día/noche');
  }

  // 16. Juego de Ritmo (music.beat 120 BPM)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'Compas', enabled: true, priority: 10,
        trigger: { event: 'music.beat', bpm: 120 }, conditions: [],
        actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'beats', amount: 1 } }],
      },
    ], [mkVar('beats', 'number', 0)]);
    for (let i = 0; i < 60; i++) stepSimulation(sim, 1 / 60, inp()); // 1 second -> 2 beats @ 120 BPM
    assert.ok((sim.variables.get('beats') as number) >= 2, '16. Ritmo 120 BPM detecta compases');
  }

  // 17. Puzzle Sokoban (object.move + cambio de nivel)
  {
    const box = createGameObject('rectangle', [], { name: 'Caja', x: 100, y: 100 });
    const sim = run2D([box], [
      {
        id: 'r1', name: 'Empujar', enabled: true, priority: 10,
        trigger: { event: 'input.pressed', key: 'ArrowRight' }, conditions: [],
        actions: [{ id: 'a1', type: 'object.move', parameters: { target: box.id, dx: 32, dy: 0 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['ArrowRight'], pressedKeys: ['ArrowRight'] }));
    assert.equal(sim.scene.objects.find((o) => o.id === box.id)?.transform.x, 132, '17. Sokoban mueve caja');
  }

  // 18. Match-3 / Listas (list.add + list.sort + list.remove)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'ListOps', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'list.add', parameters: { variable: 'gemas', value: 'rubi' } },
          { id: 'a2', type: 'list.add', parameters: { variable: 'gemas', value: 'zafiro' } },
          { id: 'a3', type: 'list.remove', parameters: { variable: 'gemas', index: 0 } },
        ],
      },
    ], [mkVar('gemas', 'list', [])]);
    stepSimulation(sim, 1 / 60, inp());
    assert.deepEqual(sim.variables.get('gemas'), ['zafiro'], '18. Match-3 manipula listas');
  }

  // 19. Física Sandbox / Demolición (physics.explosion + camera.shake)
  {
    const crate = createGameObject('rectangle', [], { name: 'Caja', x: 250, y: 200 });
    crate.components.push({ id: 'c1', type: 'player_topdown', enabled: true, config: {} });
    const sim = run2D([crate], [
      {
        id: 'r1', name: 'Boom', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'physics.explosion', parameters: { target: crate.id, x: 200, y: 200, force: 300, radius: 200 } },
          { id: 'a2', type: 'camera.shake', parameters: { intensity: 12, duration: 0.4 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.ok(sim.shakeTimeRemaining > 0, '19. Sandbox explosión sacude cámara');
  }

  // 20. Pinball / Breakout (physics.setVelocity + loopCount)
  {
    const ball = createGameObject('circle', [], { name: 'Bola', x: 200, y: 200 });
    const sim = run2D([ball], [
      {
        id: 'r1', name: 'LanzarBola', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'physics.setVelocity', parameters: { target: ball.id, vx: 300, vy: -240 } },
          {
            id: 'a2', type: 'flow.loopCount', parameters: { count: 5 },
            children: [{ id: 'ch1', type: 'variable.add', parameters: { variable: 'bloques', amount: 1 } }],
          },
        ],
      },
    ], [mkVar('bloques', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('bloques'), 5);
    assert.equal(sim.bodies.get(ball.id)?.vx, 300, '20. Pinball/Breakout velocidad');
  }
});

test('Prueba de Techo: 40 géneros distintos 100% visuales sin scripts JS (Parte 2: 21-40)', () => {
  // 21. Flappy / Endless Runner (salto aéreo + objeto spawn)
  {
    const bird = createGameObject('circle', [], { name: 'Pajaro', x: 150, y: 200 });
    const pipe = createGameObject('rectangle', [bird], { name: 'Tubo', x: 800, y: 300 });
    const sim = run2D([bird, pipe], [
      {
        id: 'r1', name: 'Flap', enabled: true, priority: 10,
        trigger: { event: 'input.pressed', key: 'Space' }, conditions: [],
        actions: [
          { id: 'a1', type: 'physics.setVelocity', parameters: { target: bird.id, vx: 0, vy: -320 } },
          { id: 'a2', type: 'object.spawn', parameters: { target: pipe.id } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ justPressedKeys: ['Space'], pressedKeys: ['Space'] }));
    assert.equal(sim.bodies.get(bird.id)?.vy, -320);
    assert.equal(sim.scene.objects.length, 3, '21. Flappy Runner impulsa y spawnea');
  }

  // 22. Golf / Parabólico (physics.impulse + hoyo)
  {
    const ball = createGameObject('circle', [], { name: 'GolfBall', x: 100, y: 200 });
    const sim = run2D([ball], [
      {
        id: 'r1', name: 'Putt', enabled: true, priority: 10,
        trigger: { event: 'mouse.clickGlobal' }, conditions: [],
        actions: [{ id: 'a1', type: 'physics.impulse', parameters: { target: ball.id, ix: 220, iy: -180 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ pointerJustPressed: true, pointerDown: true, pointerX: 200, pointerY: 150 }));
    assert.equal(sim.bodies.get(ball.id)?.vx, 220, '22. Golf aplica impulso');
  }

  // 23. Carreras 2D (table vueltas + victoria)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'Vueltas', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'table.writeRow', parameters: { tableName: 'carrera', rowIndex: 0, column: 'vuelta', value: 3 } },
          { id: 'a2', type: 'flow.ifElse', parameters: {},
            conditions: [{ id: 'c1', type: 'variable.compare', variable: 'carrera[0].vuelta', operator: '>=', value: 3 }],
            children: [{ id: 'g1', type: 'game.victory', parameters: { message: '1er Lugar!' } }],
            elseChildren: [],
          },
        ],
      },
    ], [mkVar('carrera', 'table', [{ vuelta: 1 }])]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.gameOutcome, 'victory', '23. Carreras 3 vueltas -> victoria');
  }

  // 24. Deckbuilder / Cartas (list.shuffle + variable.set desde lista)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'Mazo', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'list.shuffle', parameters: { variable: 'mazo' } },
          { id: 'a2', type: 'list.get', parameters: { variable: 'mazo', index: 0, outputVar: 'carta_actual' } },
        ],
      },
    ], [mkVar('mazo', 'list', ['ataque', 'defensa', 'curacion']), mkVar('carta_actual', 'string', '')]);
    stepSimulation(sim, 1 / 60, inp());
    assert.ok(['ataque', 'defensa', 'curacion'].includes(String(sim.variables.get('carta_actual'))), '24. Deckbuilder roba carta');
  }

  // 25. Trivia / Quiz (elseIfBranches + text string conditions)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'EvaluarRespuesta', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' },
        conditions: [{ id: 'c1', type: 'text.equalsIgnoreCase', variable: 'resp', value: 'MADRID' }],
        actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'aciertos', amount: 1 } }],
        elseIfBranches: [
          {
            id: 'eb1',
            conditions: [{ id: 'c2', type: 'text.contains', variable: 'resp', value: 'mad' }],
            actions: [{ id: 'a2', type: 'variable.add', parameters: { variable: 'aciertos', amount: 0.5 } }],
          },
        ],
        elseActions: [{ id: 'a3', type: 'variable.add', parameters: { variable: 'errores', amount: 1 } }],
      },
    ], [mkVar('resp', 'string', 'madrid'), mkVar('aciertos', 'number', 0), mkVar('errores', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('aciertos'), 1, '25. Trivia valida texto sin importar mayúsculas');
  }

  // 26. Novela Visual / Historia Ramificada
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'EleccionHistoria', enabled: true, priority: 10,
        trigger: { event: 'dialogue.choice' }, conditions: [],
        actions: [
          { id: 'a1', type: 'story.setFlag', parameters: { flag: 'alianza_elfos', value: true } },
          { id: 'a2', type: 'ui.subtitle', parameters: { text: 'Has sellado la alianza.', duration: 3 } },
        ],
      },
    ]);
    sim.rulesStore.eventQueue.push({ event: 'dialogue.choice' });
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.storyFlags.has('alianza_elfos'), true, '26. Novela Visual guarda elección');
  }

  // 27. Tilemap Miner / Constructor (tile.set + tile.destroy)
  {
    const tm = createGameObject('tilemap', [], { name: 'MapaMina', x: 0, y: 0 });
    tm.tilemap = {
      assetId: null,
      tileWidth: 32,
      tileHeight: 32,
      cols: 8,
      rows: 8,
      tilesetCols: 4,
      tilesetRows: 4,
      selectedTileIndex: 0,
      cells: {},
    };
    const sim = run2D([tm], [
      {
        id: 'r1', name: 'PicarYConstruir', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'tile.set', parameters: { target: tm.id, col: 2, row: 3, tileId: 1 } },
          { id: 'a2', type: 'tile.set', parameters: { target: tm.id, col: 4, row: 1, tileId: 2 } },
          { id: 'a3', type: 'tile.destroy', parameters: { target: tm.id, col: 4, row: 1 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    const cells = sim.scene.objects[0].tilemap!.cells;
    assert.equal(cells['2,3'], 1);
    assert.equal(cells['4,1'], undefined, '27. Tilemap coloca y destruye celda');
  }

  // 28. Pesca / Probabilidad con Semilla + table.writeRow
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'Pescar', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' },
        conditions: [{ id: 'c1', type: 'random.seededChance', value: 100, seed: '42' }],
        actions: [
          { id: 'a1', type: 'table.writeRow', parameters: { tableName: 'capturas', rowIndex: 0, column: 'trucha', value: 1 } },
        ],
      },
    ], [mkVar('capturas', 'table', [])]);
    stepSimulation(sim, 1 / 60, inp());
    const rows = sim.variables.get('capturas') as Array<Record<string, unknown>>;
    assert.equal(rows[0]?.trucha, 1, '28. Pesca captura con semilla');
  }

  // 29. Simulador Económico + Guardado Multi-Ranura (saveSlot -> loadSlot)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'GuardarYCargar', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'storage.saveSlot', parameters: { slotId: 'eco_1' } },
          { id: 'a2', type: 'variable.set', parameters: { variable: 'capital', value: 0 } },
          { id: 'a3', type: 'storage.loadSlot', parameters: { slotId: 'eco_1' } },
        ],
      },
    ], [mkVar('capital', 'number', 500)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('capital'), 500, '29. Save/Load multi-ranura restaura capital');
  }

  // 30. Pet Virtual / Tamagotchi (estado + efecto temporal)
  {
    const pet = createGameObject('circle', [], { name: 'Mascota', x: 200, y: 200 });
    const sim = run2D([pet], [
      {
        id: 'r1', name: 'EstadoFeliz', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'state.set', parameters: { target: pet.id, state: 'feliz' } },
          { id: 'a2', type: 'combat.applyStatus', parameters: { target: pet.id, status: 'energia', duration: 10 } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.scene.objects[0].stateMachine?.currentState, 'feliz');
    assert.ok((sim.rulesStore.statusEffects.get(pet.id)?.get('energia') ?? 0) > 0, '30. Pet Virtual estado y buff');
  }

  // 31. Cocina Rápida (sequence + wait + notify)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'Receta', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          {
            id: 'seq1', type: 'flow.sequence', parameters: {},
            children: [
              { id: 's1', type: 'variable.set', parameters: { variable: 'plato', value: 'cocinando' } },
              { id: 's2', type: 'wait', parameters: { seconds: 0.05 } },
              { id: 's3', type: 'variable.set', parameters: { variable: 'plato', value: 'listo' } },
            ],
          },
        ],
      },
    ], [mkVar('plato', 'string', 'crudo')]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('plato'), 'cocinando');
    for (let i = 0; i < 6; i++) stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.variables.get('plato'), 'listo', '31. Cocina secuencia con espera termina');
  }

  // 32. Juego Móvil Táctil (touch.swipe + input.setTouchVisible)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'SwipeDash', enabled: true, priority: 10,
        trigger: { event: 'touch.swipe', swipeDir: 'right' }, conditions: [],
        actions: [
          { id: 'a1', type: 'variable.add', parameters: { variable: 'dashes', amount: 1 } },
          { id: 'a2', type: 'input.setTouchVisible', parameters: { visible: true } },
        ],
      },
    ], [mkVar('dashes', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp({ swipeDir: 'right' }));
    assert.equal(sim.variables.get('dashes'), 1);
    assert.equal(sim.rulesStore.touchControlsVisible, true, '32. Móvil detecta swipe');
  }

  // 33. Arcade Mando / Gamepad (gamepad.button + object.move)
  {
    const ship = createGameObject('circle', [], { name: 'NaveGamepad', x: 100, y: 100 });
    const sim = run2D([ship], [
      {
        id: 'r1', name: 'PadBtn0', enabled: true, priority: 10,
        trigger: { event: 'gamepad.button', buttonIndex: 0 }, conditions: [],
        actions: [{ id: 'a1', type: 'object.move', parameters: { target: ship.id, dx: 40, dy: 0 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ gamepadConnected: true, gamepadButtons: [true, false] }));
    assert.equal(sim.scene.objects[0].transform.x, 140, '33. Gamepad mueve nave');
  }

  // 34. Francotirador / Puntero (mouse.rightClick + combat.damageArea)
  {
    const target = createGameObject('circle', [], { name: 'Diana', x: 300, y: 300 });
    const sim = run2D([target], [
      {
        id: 'r1', name: 'ZoomDisparo', enabled: true, priority: 10,
        trigger: { event: 'mouse.rightClick' }, conditions: [],
        actions: [{ id: 'a1', type: 'health.damage', parameters: { target: target.id, amount: 50 } }],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp({ mouseRightJustPressed: true }));
    assert.equal(sim.bodies.get(target.id)?.health, 50, '34. Francotirador clic derecho daña objetivo');
  }

  // 35. Portal Web Game (portal.unlockAchievement + portal.showAd + portal.purchase)
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'PortalLogro', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'portal.unlockAchievement', parameters: { achievementId: 'campeon', title: 'Campeón' } },
          { id: 'a2', type: 'portal.showAd', parameters: { adType: 'rewarded' } },
        ],
      },
      {
        id: 'r2', name: 'RecompensaAnuncio', enabled: true, priority: 10,
        trigger: { event: 'portal.rewarded' }, conditions: [],
        actions: [{ id: 'a3', type: 'variable.add', parameters: { variable: 'monedas', amount: 100 } }],
      },
    ], [mkVar('monedas', 'number', 0)]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.achievements[0]?.id, 'campeon');
    assert.equal(sim.variables.get('monedas'), 100, '35. Portal logro y anuncio recompensado');
  }

  // 36. Multijugador Lobby / Sala Sin Código
  {
    const sim = run2D([], [
      {
        id: 'r1', name: 'LobbyOnline', enabled: true, priority: 10, executionMode: 'once',
        trigger: { event: 'scene.start' }, conditions: [],
        actions: [
          { id: 'a1', type: 'net.joinRoom', parameters: { roomId: 'arena_pro', maxPlayers: 8 } },
          { id: 'a2', type: 'net.chat', parameters: { message: 'GLHF!' } },
        ],
      },
    ]);
    stepSimulation(sim, 1 / 60, inp());
    assert.equal(sim.rulesStore.netState.roomId, 'arena_pro');
    assert.equal(sim.rulesStore.netState.connected, true, '36. Multijugador sala conectada');
  }

  // 37. 3D Arena de Combate (createSimulation3DState + combat.shoot + health.damage)
  {
    const p3 = createGameObject('mesh_3d', [], { name: 'Hero3D', shape3d: 'box', x3d: 0, y3d: 1, z3d: 0 });
    const e3 = createGameObject('mesh_3d', [p3], { name: 'Enemy3D', shape3d: 'box', x3d: 4, y3d: 1, z3d: 0 });
    const s3 = createSimulation3DState({
      id: 'sc3d_1', name: 'Arena3D', kind: 'level', backgroundColor: '#0f172a', gridVisible: true, gridSize: 1, snapToGrid: true,
      objects: [p3, e3],
      mechanics: [
        {
          id: 'm1', name: 'Hit3D', enabled: true, priority: 10, executionMode: 'once',
          trigger: { event: 'scene.start' }, conditions: [],
          actions: [
            { id: 'a1', type: 'health.damage', parameters: { target: e3.id, amount: 35 } },
            { id: 'a2', type: 'variable.add', parameters: { variable: 'puntos', amount: 100 } },
          ],
        },
      ],
    }, []);
    s3.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
    assert.equal(s3.objects.find((o) => o.id === e3.id)?.hp, 65);
    assert.equal(s3.variables.get('puntos'), 100, '37. 3D Arena daña enemigo sin scripts');
  }

  // 38. 3D Plataformas y Salto (movement.jumped + variable.add)
  {
    const floor = createGameObject('mesh_3d', [], { name: 'Suelo', shape3d: 'plane', x3d: 0, y3d: 0, z3d: 0 });
    floor.transform3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 20, sy: 0.5, sz: 20 };
    const p3 = createGameObject('mesh_3d', [floor], { name: 'Saltador3D', shape3d: 'box', x3d: 0, y3d: 1.0, z3d: 0 });
    p3.physics3d = { enabled: true, bodyType: 'dynamic', shape: 'box', mass: 1, gravityScale: 1, restitution: 0, friction: 0.7 };
    p3.components.push({ id: 'cp3', type: 'player_3d', enabled: true, config: { speed: 6, jumpForce: 9 } });
    const vars = new Map<string, number>([['saltos3d', 0]]);
    const s3 = createSimulation3DState({
      id: 'sc3d_2', name: 'Plat3D', kind: 'level', backgroundColor: '#0f172a', gridVisible: true, gridSize: 1, snapToGrid: true,
      objects: [floor, p3],
      mechanics: [
        {
          id: 'm1', name: 'ContarSalto3D', enabled: true, priority: 10,
          trigger: { event: 'movement.jumped' }, conditions: [],
          actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'saltos3d', amount: 1 } }],
        },
      ],
    }, [], vars);
    for (let i = 0; i < 15; i++) s3.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
    s3.step({ dt: 1 / 60, heldKeys: new Set(['Space']), justPressedKeys: new Set(['Space']) });
    assert.ok((s3.variables.get('saltos3d') as number) >= 1, '38. 3D Plataformas detecta salto');
  }

  // 39. 3D Constructor Voxel + Subrutina + SaveSlot
  {
    const p3 = createGameObject('mesh_3d', [], { name: 'Builder', shape3d: 'box', x3d: 0, y3d: 1, z3d: 0 });
    const blk = createGameObject('mesh_3d', [p3], { name: 'Blk', shape3d: 'box', x3d: 2, y3d: 1, z3d: 0 });
    const s3 = createSimulation3DState({
      id: 'sc3d_3', name: 'Voxel3D', kind: 'level', backgroundColor: '#0f172a', gridVisible: true, gridSize: 1, snapToGrid: true,
      objects: [p3, blk],
      mechanics: [
        {
          id: 'sub', name: 'RegBlk', enabled: true, priority: 1, subroutineName: 'reg',
          trigger: { event: 'rule.subroutine', ruleName: 'reg' }, conditions: [],
          actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'bloques', amount: 1 } }],
        },
        {
          id: 'place', name: 'Place', enabled: true, priority: 10,
          trigger: { event: 'input.pressed', key: 'KeyB' }, conditions: [],
          actions: [
            { id: 'a2', type: 'object.spawn', parameters: { target: blk.id, atObjectId: p3.id } },
            { id: 'a3', type: 'rule.call', parameters: { ruleName: 'reg' } },
            { id: 'a4', type: 'storage.saveSlot', parameters: { slotId: 'vox_1' } },
          ],
        },
      ],
    }, []);
    s3.step({ dt: 1 / 60, heldKeys: new Set(['KeyB']), justPressedKeys: new Set(['KeyB']) });
    assert.equal(s3.variables.get('bloques'), 1);
    assert.ok(s3.rulesStore.saveSlots.vox_1 !== undefined, '39. 3D Voxel coloca bloque y guarda ranura');
  }

  // 40. 3D Mundo Abierto con Vehículo y Clima
  {
    const hero = createGameObject('mesh_3d', [], { name: 'Driver', shape3d: 'box', x3d: 0, y3d: 1, z3d: 0 });
    const car = createGameObject('mesh_3d', [hero], { name: 'Rover', shape3d: 'box', x3d: 2, y3d: 1, z3d: 0 });
    car.vehicle = {
      enabled: true, vehicleKind: 'car', maxTorque: 24, maxSpeed: 24, maxSteerDeg: 32,
      suspensionRestLen: 0.35, suspensionStiffness: 30, suspensionDamping: 4,
      wheelRadius: 0.36, wheelBase: 2.6, trackWidth: 1.7, driveType: 'awd',
      seatOffset: { x: 0, y: 0.6, z: 0 },
    };
    const s3 = createSimulation3DState({
      id: 'sc3d_4', name: 'OpenWorld3D', kind: 'level', backgroundColor: '#0f172a', gridVisible: true, gridSize: 1, snapToGrid: true,
      objects: [hero, car],
      mechanics: [
        {
          id: 'm1', name: 'ClimaYSubir', enabled: true, priority: 10, executionMode: 'once',
          trigger: { event: 'scene.start' }, conditions: [],
          actions: [
            { id: 'a1', type: 'world.setWeather', parameters: { weather: 'storm' } },
            { id: 'a2', type: 'vehicle.enterExit', parameters: { actorId: hero.id, vehicleId: car.id } },
            { id: 'a3', type: 'quest.start', parameters: { questId: 'explorar', title: 'Explorar', goal: 1 } },
            { id: 'a4', type: 'quest.complete', parameters: { questId: 'explorar' } },
          ],
        },
      ],
    }, []);
    s3.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
    assert.equal(s3.rulesStore.weather, 'storm');
    assert.equal(s3.getMountedVehicleId(), car.id);
    assert.equal(s3.rulesStore.quests.get('explorar')?.state, 'completed', '40. 3D Mundo Abierto vehículo, clima y misión');
  }
});
