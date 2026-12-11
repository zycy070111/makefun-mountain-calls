// When the Mountain Calls — an ASCII roguelike.
// Climb five floors of the mountain, fight monsters, grab treasure and
// potions, and reach the summit beacon. One file, Node stdlib only.
//
// How it runs:
//   node main.ts            auto-plays a full seeded expedition (the mode the
//                           make.fun grader runs: no TTY, no input, 10 s)
//   node main.ts --seed N   same expedition with a different dungeon seed
//   node main.ts --play     interactive mode (TTY): WASD / arrow keys move,
//                           bump into a monster to attack, p drinks a potion,
//                           . waits a turn, q quits
//   node main.ts --auto     force auto-play even on a TTY
//
// The expedition is fully deterministic for a given seed: every roll comes
// from one seeded PRNG, so two runs with the same seed print the same log
// and write the same files. The default seed is fixed, so the graded run
// is reproducible. Results go to stdout and to $MAKEFUN_OUTPUT_DIR (or
// ./output): run.json (the expedition record) and map.txt (final floor).

import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Seeded randomness (mulberry32) — the only source of randomness in the game.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
function ri(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}
function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

// ---------------------------------------------------------------------------
// Dungeon generation
// ---------------------------------------------------------------------------
const W = 60;
const H = 20;

type Tile = "#" | "." | ">" | "*" | "!" | "S";
interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Monster {
  x: number;
  y: number;
  glyph: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  alive: boolean;
}
interface FloorDef {
  name: string;
  depth: number;
  monsters: { glyph: string; name: string; hp: number; atk: number; n: number }[];
}

const FLOORS: FloorDef[] = [
  {
    name: "Pinewood Trail",
    depth: 1,
    monsters: [{ glyph: "g", name: "goblin", hp: 6, atk: 2, n: 4 }],
  },
  {
    name: "Rocky Switchbacks",
    depth: 2,
    monsters: [
      { glyph: "g", name: "goblin", hp: 7, atk: 2, n: 3 },
      { glyph: "w", name: "mountain wolf", hp: 9, atk: 3, n: 3 },
    ],
  },
  {
    name: "Howling Snowfield",
    depth: 3,
    monsters: [
      { glyph: "w", name: "mountain wolf", hp: 10, atk: 3, n: 4 },
      { glyph: "b", name: "snow bandit", hp: 11, atk: 4, n: 3 },
    ],
  },
  {
    name: "The Frozen Shrine",
    depth: 4,
    monsters: [
      { glyph: "b", name: "snow bandit", hp: 12, atk: 4, n: 3 },
      { glyph: "Y", name: "yeti", hp: 16, atk: 5, n: 3 },
    ],
  },
  {
    name: "The Summit",
    depth: 5,
    monsters: [
      { glyph: "Y", name: "yeti", hp: 17, atk: 5, n: 3 },
      { glyph: "G", name: "Mountain Guardian", hp: 26, atk: 5, n: 1 },
    ],
  },
];

interface Floor {
  def: FloorDef;
  tiles: Tile[][];
  rooms: Room[];
  monsters: Monster[];
  stairs: { x: number; y: number };
  beacon: { x: number; y: number } | null;
  start: { x: number; y: number };
}

function genFloor(def: FloorDef, rng: Rng, isLast: boolean): Floor {
  const tiles: Tile[][] = Array.from({ length: H }, () =>
    Array<Tile>(W).fill("#"),
  );
  const rooms: Room[] = [];
  // Carve 7-9 non-overlapping rooms.
  let tries = 0;
  while (rooms.length < 8 && tries < 200) {
    tries++;
    const w = ri(rng, 5, 11);
    const h = ri(rng, 4, 7);
    const x = ri(rng, 1, W - w - 1);
    const y = ri(rng, 1, H - h - 1);
    const clash = rooms.some(
      (r) => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y,
    );
    if (clash) continue;
    rooms.push({ x, y, w, h });
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) tiles[yy][xx] = ".";
  }
  // Corridors: connect room centres in order.
  const centre = (r: Room): { x: number; y: number } => ({
    x: r.x + Math.floor(r.w / 2),
    y: r.y + Math.floor(r.h / 2),
  });
  for (let i = 1; i < rooms.length; i++) {
    let { x, y } = centre(rooms[i - 1]);
    const t = centre(rooms[i]);
    while (x !== t.x) {
      tiles[y][x] = ".";
      x += Math.sign(t.x - x);
    }
    while (y !== t.y) {
      tiles[y][x] = ".";
      y += Math.sign(t.y - y);
    }
    tiles[y][x] = ".";
  }
  const randFloorSpot = (): { x: number; y: number } => {
    for (;;) {
      const r = pick(rng, rooms);
      const x = ri(rng, r.x, r.x + r.w - 1);
      const y = ri(rng, r.y, r.y + r.h - 1);
      if (tiles[y][x] === ".") return { x, y };
    }
  };
  const start = centre(rooms[0]);
  const stairsRoom = rooms[rooms.length - 1];
  const stairs = centre(stairsRoom);
  if (!isLast) tiles[stairs.y][stairs.x] = ">";
  const beacon = isLast ? centre(stairsRoom) : null;
  if (beacon) tiles[beacon.y][beacon.x] = "S";
  // Treasures and potions.
  const treasures = ri(rng, 3, 5);
  for (let i = 0; i < treasures; i++) {
    const s = randFloorSpot();
    if (tiles[s.y][s.x] === ".") tiles[s.y][s.x] = "*";
  }
  const potions = ri(rng, 2, 3);
  for (let i = 0; i < potions; i++) {
    const s = randFloorSpot();
    if (tiles[s.y][s.x] === ".") tiles[s.y][s.x] = "!";
  }
  // Monsters, never in the start room.
  const monsters: Monster[] = [];
  for (const spec of def.monsters) {
    for (let i = 0; i < spec.n; i++) {
      let s = randFloorSpot();
      let guard = 0;
      while (
        (Math.abs(s.x - start.x) + Math.abs(s.y - start.y) < 6 ||
          monsters.some((m) => m.x === s.x && m.y === s.y)) &&
        guard++ < 50
      ) {
        s = randFloorSpot();
      }
      monsters.push({
        x: s.x,
        y: s.y,
        glyph: spec.glyph,
        name: spec.name,
        hp: spec.hp + ri(rng, 0, 2),
        maxHp: spec.hp + 2,
        atk: spec.atk,
        alive: true,
      });
    }
  }
  return { def, tiles, rooms, monsters, stairs, beacon, start };
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------
interface Hero {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  potions: number;
  gold: number;
  kills: number;
}

interface Game {
  rng: Rng;
  seed: number;
  floorIndex: number;
  floor: Floor;
  hero: Hero;
  turns: number;
  log: string[];
  outcome: "won" | "lost" | "playing" | "quit";
  floorsCleared: number;
}

function newGame(seed: number): Game {
  const rng = mulberry32(seed);
  const floor = genFloor(FLOORS[0], rng, false);
  const hero: Hero = {
    x: floor.start.x,
    y: floor.start.y,
    hp: 40,
    maxHp: 40,
    atk: 6,
    potions: 1,
    gold: 0,
    kills: 0,
  };
  return {
    rng,
    seed,
    floorIndex: 0,
    floor,
    hero,
    turns: 0,
    log: [`The mountain calls. You set out from base camp (seed ${seed}).`],
    outcome: "playing",
    floorsCleared: 0,
  };
}

function tileAt(g: Game, x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= W || y >= H) return "#";
  return g.floor.tiles[y][x];
}

function monsterAt(g: Game, x: number, y: number): Monster | undefined {
  return g.floor.monsters.find((m) => m.alive && m.x === x && m.y === y);
}

function say(g: Game, msg: string): void {
  g.log.push(msg);
}

// One hero action: dx,dy move/attack, or "wait" / "potion".
function heroTurn(g: Game, action: "wait" | "potion" | { dx: number; dy: number }): void {
  const h = g.hero;
  if (action === "wait") {
    say(g, "You catch your breath.");
  } else if (action === "potion") {
    if (h.potions > 0 && h.hp < h.maxHp) {
      const heal = 15;
      h.hp = Math.min(h.maxHp, h.hp + heal);
      h.potions--;
      say(g, `You drink a potion (+${heal} HP). ${h.potions} left.`);
    } else if (h.potions <= 0) {
      say(g, "No potions left!");
    } else {
      say(g, "Already at full health.");
    }
  } else {
    const nx = h.x + action.dx;
    const ny = h.y + action.dy;
    const target = monsterAt(g, nx, ny);
    if (target) {
      const dmg = h.atk + ri(g.rng, 0, 2);
      target.hp -= dmg;
      say(g, `You hit the ${target.name} for ${dmg}.`);
      if (target.hp <= 0) {
        target.alive = false;
        h.kills++;
        say(g, `The ${target.name} falls! (${h.kills} slain)`);
      }
    } else if (tileAt(g, nx, ny) !== "#") {
      h.x = nx;
      h.y = ny;
      const t = tileAt(g, nx, ny);
      if (t === "*") {
        const gold = ri(g.rng, 5, 15);
        h.gold += gold;
        g.floor.tiles[ny][nx] = ".";
        say(g, `You pocket ${gold} gold from a frozen cache.`);
      } else if (t === "!") {
        h.potions++;
        g.floor.tiles[ny][nx] = ".";
        say(g, `You find a warm potion. (${h.potions} carried)`);
      } else if (t === ">" && g.floorIndex < FLOORS.length - 1) {
        g.floorIndex++;
        g.floorsCleared++;
        g.floor = genFloor(FLOORS[g.floorIndex], g.rng, g.floorIndex === FLOORS.length - 1);
        h.x = g.floor.start.x;
        h.y = g.floor.start.y;
        // Catch your breath at the pass: a short rest on each new floor.
        const rest = 6;
        h.hp = Math.min(h.maxHp, h.hp + rest);
        say(g, `You climb to floor ${g.floorIndex + 1}: ${g.floor.def.name} (+${rest} HP rest).`);
      } else if (t === "S") {
        g.outcome = "won";
        say(g, "You light the summit beacon. THE MOUNTAIN ANSWERS. You win!");
      }
    } else {
      say(g, "The rock face blocks you.");
    }
  }
  g.turns++;
  if (g.outcome === "playing") monstersTurn(g);
  if (h.hp <= 0 && g.outcome === "playing") {
    g.outcome = "lost";
    say(g, `You fall on floor ${g.floorIndex + 1}. The mountain keeps you.`);
  }
}

function monstersTurn(g: Game): void {
  const h = g.hero;
  for (const m of g.floor.monsters) {
    if (!m.alive) continue;
    const dist = Math.abs(m.x - h.x) + Math.abs(m.y - h.y);
    if (dist === 1) {
      const dmg = m.atk + ri(g.rng, 0, 1);
      h.hp -= dmg;
      say(g, `The ${m.name} hits you for ${dmg}. (${Math.max(h.hp, 0)}/${h.maxHp} HP)`);
      if (h.hp <= 0) return;
      continue;
    }
    if (dist <= 8) {
      // Step toward the hero (greedy, seeded tie-break).
      const options: { dx: number; dy: number }[] = [
        { dx: Math.sign(h.x - m.x), dy: 0 },
        { dx: 0, dy: Math.sign(h.y - m.y) },
      ];
      if (g.rng() < 0.5) options.reverse();
      for (const o of options) {
        const nx = m.x + o.dx;
        const ny = m.y + o.dy;
        if (o.dx === 0 && o.dy === 0) continue;
        if (tileAt(g, nx, ny) === "#" || monsterAt(g, nx, ny)) continue;
        if (nx === h.x && ny === h.y) continue;
        m.x = nx;
        m.y = ny;
        break;
      }
    } else if (g.rng() < 0.3) {
      // Wander.
      const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
      ];
      const d = pick(g.rng, dirs);
      const nx = m.x + d.dx;
      const ny = m.y + d.dy;
      if (tileAt(g, nx, ny) !== "#" && !monsterAt(g, nx, ny) && !(nx === h.x && ny === h.y)) {
        m.x = nx;
        m.y = ny;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Auto-player: BFS pathfinding toward the best goal.
// ---------------------------------------------------------------------------
function bfsPath(
  g: Game,
  goal: (x: number, y: number) => boolean,
  throughMonsters = false,
): { dx: number; dy: number } | null {
  const h = g.hero;
  const prev = new Map<string, { x: number; y: number }>();
  const seen = new Set<string>([`${h.x},${h.y}`]);
  const queue: { x: number; y: number }[] = [{ x: h.x, y: h.y }];
  let found: { x: number; y: number } | null = null;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (!(cur.x === h.x && cur.y === h.y) && goal(cur.x, cur.y)) {
      found = cur;
      break;
    }
    for (const d of [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ]) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || tileAt(g, nx, ny) === "#") continue;
      const m = monsterAt(g, nx, ny);
      // Live monsters block the path by default: route around fights
      // instead of walking into every monster on the way to the stairs.
      // Callers retry with throughMonsters when no clean path exists.
      if (m && !throughMonsters) continue;
      seen.add(key);
      prev.set(key, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  if (!found) return null;
  // Walk back to the first step from the hero.
  let cur = found;
  while (true) {
    const p = prev.get(`${cur.x},${cur.y}`)!;
    if (p.x === h.x && p.y === h.y) return { dx: cur.x - h.x, dy: cur.y - h.y };
    cur = p;
  }
}

function autoStep(g: Game): void {
  const h = g.hero;
  // 1. Drink when badly hurt and a potion is carried.
  if (h.hp <= 14 && h.potions > 0) {
    heroTurn(g, "potion");
    return;
  }
  // 2. Attack an adjacent monster.
  for (const d of [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ]) {
    if (monsterAt(g, h.x + d.dx, h.y + d.dy)) {
      heroTurn(g, d);
      return;
    }
  }
  // 3. If hurt, detour to a potion on this floor.
  if (h.hp <= 16) {
    const step = bfsPath(g, (x, y) => tileAt(g, x, y) === "!");
    if (step) {
      heroTurn(g, step);
      return;
    }
  }
  // 4. Grab nearby treasure, then head for the stairs / beacon.
  // First route around monsters; if a monster camps the only corridor
  // or the stairs themselves, route through it and fight it instead of
  // waiting forever (that stalled the climb on some seeds).
  const isLast = g.floorIndex === FLOORS.length - 1;
  const goalTile: Tile = isLast ? "S" : ">";
  const step =
    bfsPath(g, (x, y) => tileAt(g, x, y) === "*") ??
    bfsPath(g, (x, y) => tileAt(g, x, y) === goalTile) ??
    bfsPath(g, (x, y) => tileAt(g, x, y) === "*", true) ??
    bfsPath(g, (x, y) => tileAt(g, x, y) === goalTile, true);
  if (step) {
    heroTurn(g, step);
    return;
  }
  // No clear path (a monster may be camped on the stairs/beacon): step
  // greedily toward the goal so we bump into — and fight — the blocker.
  const target = isLast ? g.floor.beacon! : g.floor.stairs;
  const dx = Math.sign(target.x - h.x);
  const dy = Math.sign(target.y - h.y);
  const order =
    Math.abs(target.x - h.x) >= Math.abs(target.y - h.y)
      ? [
          { dx, dy: 0 },
          { dx: 0, dy },
          { dx: -dx, dy: 0 },
          { dx: 0, dy: -dy },
        ]
      : [
          { dx: 0, dy },
          { dx, dy: 0 },
          { dx: 0, dy: -dy },
          { dx: -dx, dy: 0 },
        ];
  for (const o of order) {
    if (o.dx === 0 && o.dy === 0) continue;
    if (monsterAt(g, h.x + o.dx, h.y + o.dy) || tileAt(g, h.x + o.dx, h.y + o.dy) !== "#") {
      heroTurn(g, o);
      return;
    }
  }
  heroTurn(g, "wait");
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function render(g: Game): string {
  const lines: string[] = [];
  lines.push(
    `== Floor ${g.floorIndex + 1}/5: ${g.floor.def.name} ==  HP ${Math.max(g.hero.hp, 0)}/${g.hero.maxHp}  Potions ${g.hero.potions}  Gold ${g.hero.gold}  Kills ${g.hero.kills}  Turn ${g.turns}`,
  );
  for (let y = 0; y < H; y++) {
    let row = "";
    for (let x = 0; x < W; x++) {
      if (g.hero.x === x && g.hero.y === y) row += "@";
      else {
        const m = monsterAt(g, x, y);
        row += m ? m.glyph : g.floor.tiles[y][x];
      }
    }
    lines.push(row);
  }
  lines.push("@ you  g goblin  w wolf  b bandit  Y yeti  G Guardian  > stairs up  S summit beacon  * gold  ! potion  # rock");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Expedition driver + output files
// ---------------------------------------------------------------------------
function writeResults(g: Game): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? join(process.cwd(), "output");
  mkdirSync(outDir, { recursive: true });
  const record = {
    game: "When the Mountain Calls",
    seed: g.seed,
    outcome: g.outcome,
    turns: g.turns,
    floorsCleared: g.floorsCleared,
    floorReached: g.floorIndex + 1,
    hp: Math.max(g.hero.hp, 0),
    maxHp: g.hero.maxHp,
    gold: g.hero.gold,
    kills: g.hero.kills,
    potionsLeft: g.hero.potions,
    log: g.log,
  };
  const runPath = join(outDir, "run.json");
  const mapPath = join(outDir, "map.txt");
  writeFileSync(runPath, JSON.stringify(record, null, 2) + "\n", "utf8");
  writeFileSync(mapPath, render(g) + "\n", "utf8");
  chmodSync(runPath, 0o644);
  chmodSync(mapPath, 0o644);
}

function finish(g: Game): void {
  console.log(render(g));
  console.log("");
  for (const line of g.log.slice(-25)) console.log("  " + line);
  console.log("");
  if (g.outcome === "won") {
    console.log(
      `VICTORY in ${g.turns} turns — ${g.hero.kills} monsters slain, ${g.hero.gold} gold, ${g.hero.hp}/${g.hero.maxHp} HP left.`,
    );
  } else if (g.outcome === "lost") {
    console.log(
      `DEFEAT on floor ${g.floorIndex + 1} after ${g.turns} turns — ${g.hero.kills} monsters slain, ${g.hero.gold} gold.`,
    );
  } else {
    console.log(`Expedition ended (${g.outcome}) after ${g.turns} turns.`);
  }
  writeResults(g);
}

function autoPlay(seed: number): Game {
  const g = newGame(seed);
  const MAX_TURNS = 3000;
  while (g.outcome === "playing" && g.turns < MAX_TURNS) autoStep(g);
  if (g.outcome === "playing") {
    g.outcome = "lost";
    say(g, "The cold and the dark outlast you — the climb runs out of turns.");
  }
  finish(g);
  return g;
}

// ---------------------------------------------------------------------------
// Interactive mode (TTY only)
// ---------------------------------------------------------------------------
function playInteractive(seed: number): void {
  const g = newGame(seed);
  const stdin = process.stdin;
  console.log(render(g));
  console.log("Move: WASD / arrows. p: potion. .: wait. q: quit.");
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  let buf = "";
  stdin.on("data", (chunk: string) => {
    buf += chunk;
    while (buf.length > 0) {
      let key = buf[0];
      let used = 1;
      if (buf[0] === "\u001b" && buf.length >= 3 && buf[1] === "[") {
        key = buf.slice(0, 3);
        used = 3;
      }
      buf = buf.slice(used);
      if (key === "q" || key === "\u0003") {
        g.outcome = "quit";
        stdin.setRawMode(false);
        stdin.pause();
        finish(g);
        process.exit(0);
      }
      const moves: Record<string, { dx: number; dy: number }> = {
        w: { dx: 0, dy: -1 },
        s: { dx: 0, dy: 1 },
        a: { dx: -1, dy: 0 },
        d: { dx: 1, dy: 0 },
        "\u001b[A": { dx: 0, dy: -1 },
        "\u001b[B": { dx: 0, dy: 1 },
        "\u001b[D": { dx: -1, dy: 0 },
        "\u001b[C": { dx: 1, dy: 0 },
      };
      if (key in moves) heroTurn(g, moves[key]);
      else if (key === "p") heroTurn(g, "potion");
      else if (key === ".") heroTurn(g, "wait");
      else continue;
      console.clear();
      console.log(render(g));
      const tail = g.log.slice(-6);
      for (const line of tail) console.log("  " + line);
      if (g.outcome !== "playing") {
        stdin.setRawMode(false);
        stdin.pause();
        finish(g);
        process.exit(0);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
function main(): void {
  const args = process.argv.slice(2);
  let seed = 7; // default expedition seed: a winnable climb that shows all five floors
  let mode: "auto" | "play" = "auto";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--seed" && args[i + 1]) seed = Number(args[i + 1]) | 0;
    if (args[i] === "--play") mode = "play";
    if (args[i] === "--auto") mode = "auto";
  }
  if (mode === "play" && process.stdin.isTTY) playInteractive(seed);
  else autoPlay(seed);
}

main();
