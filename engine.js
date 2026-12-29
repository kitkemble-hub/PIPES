/* Pipe Works — level generation, connectivity, and scoring.
 * Shared by the browser game and the Node solvability check.
 */
(function (root) {
  "use strict";

  const N = 1;
  const E = 2;
  const S = 4;
  const W = 8;

  const DIRS = [
    { bit: N, dx: 0, dy: -1, opp: S, name: "n" },
    { bit: E, dx: 1, dy: 0, opp: W, name: "e" },
    { bit: S, dx: 0, dy: 1, opp: N, name: "s" },
    { bit: W, dx: -1, dy: 0, opp: E, name: "w" },
  ];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function rng() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function rotateMask(mask, turns) {
    let m = mask & 15;
    const t = ((turns % 4) + 4) % 4;
    for (let i = 0; i < t; i++) {
      m = ((m << 1) | (m >> 3)) & 15;
    }
    return m;
  }

  function popcount(mask) {
    let n = 0;
    let m = mask & 15;
    while (m) {
      n += m & 1;
      m >>= 1;
    }
    return n;
  }

  function gridSizeFor(level) {
    if (level <= 2) return 4;
    if (level <= 5) return 5;
    if (level <= 9) return 6;
    return 7;
  }

  function lockCountFor(level, size) {
    if (level < 4) return 0;
    const interior = Math.max(0, size * size - 2);
    const wanted = Math.min(1 + Math.floor((level - 4) / 3), Math.floor(interior * 0.18));
    return Math.max(0, wanted);
  }

  function timeLimitFor(level, size) {
    const bySize = { 4: 50, 5: 58, 6: 66, 7: 74 };
    const base = bySize[size] || 60;
    const decay = Math.max(0, level - 3) * 1.15;
    return Math.max(28, Math.round(base - decay));
  }

  function cloneCells(cells) {
    return cells.map(function (row) {
      return row.map(function (cell) {
        return {
          solution: cell.solution,
          rotation: cell.rotation,
          locked: cell.locked,
          kind: cell.kind,
        };
      });
    });
  }

  function maskOf(cell) {
    return rotateMask(cell.solution, cell.rotation);
  }

  function inBounds(size, x, y) {
    return x >= 0 && y >= 0 && x < size && y < size;
  }

  function generateSpanningTree(size, rng) {
    const edges = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) row.push(0);
      edges.push(row);
    }

    const visited = [];
    for (let y = 0; y < size; y++) {
      visited.push(new Array(size).fill(false));
    }

    const startX = Math.floor(rng() * size);
    const startY = Math.floor(rng() * size);

    function walk(x, y) {
      visited[y][x] = true;
      const opts = shuffle(DIRS.slice(), rng);
      for (let i = 0; i < opts.length; i++) {
        const d = opts[i];
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (!inBounds(size, nx, ny) || visited[ny][nx]) continue;
        edges[y][x] |= d.bit;
        edges[ny][nx] |= d.opp;
        walk(nx, ny);
      }
    }

    walk(startX, startY);
    return edges;
  }

  function computeFlow(level) {
    const size = level.size;
    const filled = [];
    const depth = [];
    const parent = [];
    for (let y = 0; y < size; y++) {
      filled.push(new Array(size).fill(false));
      depth.push(new Array(size).fill(-1));
      parent.push(new Array(size).fill(null));
    }

    const src = level.source;
    const sourceMask = maskOf(level.cells[src.y][src.x]);
    const order = [];

    if ((sourceMask & W) === 0) {
      return {
        filled: filled,
        depth: depth,
        order: order,
        reachedDrain: false,
        filledCount: 0,
      };
    }

    const queue = [{ x: src.x, y: src.y }];
    filled[src.y][src.x] = true;
    depth[src.y][src.x] = 0;
    order.push({ x: src.x, y: src.y, depth: 0 });

    while (queue.length) {
      const cur = queue.shift();
      const curMask = maskOf(level.cells[cur.y][cur.x]);
      for (let i = 0; i < DIRS.length; i++) {
        const d = DIRS[i];
        if ((curMask & d.bit) === 0) continue;
        const nx = cur.x + d.dx;
        const ny = cur.y + d.dy;
        if (!inBounds(size, nx, ny) || filled[ny][nx]) continue;
        const nextMask = maskOf(level.cells[ny][nx]);
        if ((nextMask & d.opp) === 0) continue;
        filled[ny][nx] = true;
        depth[ny][nx] = depth[cur.y][cur.x] + 1;
        parent[ny][nx] = { x: cur.x, y: cur.y };
        queue.push({ x: nx, y: ny });
        order.push({ x: nx, y: ny, depth: depth[ny][nx] });
      }
    }

    const drain = level.drain;
    const drainMask = maskOf(level.cells[drain.y][drain.x]);
    const reachedDrain = filled[drain.y][drain.x] && (drainMask & E) !== 0;
    let filledCount = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (filled[y][x]) filledCount++;
      }
    }

    return {
      filled: filled,
      depth: depth,
      parent: parent,
      order: order,
      reachedDrain: reachedDrain,
      filledCount: filledCount,
    };
  }

  function isSolved(level) {
    return computeFlow(level).reachedDrain;
  }

  function applySolution(level) {
    for (let y = 0; y < level.size; y++) {
      for (let x = 0; x < level.size; x++) {
        level.cells[y][x].rotation = 0;
      }
    }
    return level;
  }

  function scramble(level, rng) {
    const size = level.size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const cell = level.cells[y][x];
        if (cell.locked) {
          cell.rotation = 0;
          continue;
        }
        cell.rotation = 1 + Math.floor(rng() * 3);
      }
    }
  }

  function pickLocks(level, count, rng) {
    if (count <= 0) return;
    const candidates = [];
    for (let y = 0; y < level.size; y++) {
      for (let x = 0; x < level.size; x++) {
        const cell = level.cells[y][x];
        if (cell.kind === "source" || cell.kind === "drain") continue;
        candidates.push({ x: x, y: y });
      }
    }
    shuffle(candidates, rng);
    const n = Math.min(count, candidates.length);
    for (let i = 0; i < n; i++) {
      const c = candidates[i];
      level.cells[c.y][c.x].locked = true;
      level.cells[c.y][c.x].rotation = 0;
    }
  }

  function solutionIsPlayable(level) {
    const solved = {
      number: level.number,
      size: level.size,
      source: level.source,
      drain: level.drain,
      cells: cloneCells(level.cells),
      timeLimit: level.timeLimit,
      seed: level.seed,
    };
    applySolution(solved);
    if (!isSolved(solved)) return false;

    const source = solved.cells[solved.source.y][solved.source.x];
    const drain = solved.cells[solved.drain.y][solved.drain.x];
    if ((maskOf(source) & W) === 0 || (maskOf(drain) & E) === 0) return false;

    for (let y = 0; y < solved.size; y++) {
      for (let x = 0; x < solved.size; x++) {
        const cell = level.cells[y][x];
        if (cell.locked && cell.rotation !== 0) return false;
        if (cell.locked && maskOf(cell) !== cell.solution) return false;
      }
    }
    return true;
  }

  function generateLevel(levelNumber, seed) {
    const level = Math.max(1, levelNumber | 0);
    const size = gridSizeFor(level);
    const rng = mulberry32((seed == null ? (level * 2654435761 + 1013904223) : seed) >>> 0);

    let sourceY = Math.floor(rng() * size);
    let drainY = Math.floor(rng() * size);
    if (size > 3 && sourceY === drainY && rng() < 0.55) {
      drainY = (drainY + 1 + Math.floor(rng() * (size - 1))) % size;
    }

    const source = { x: 0, y: sourceY };
    const drain = { x: size - 1, y: drainY };

    for (let attempt = 0; attempt < 80; attempt++) {
      const edges = generateSpanningTree(size, rng);
      const cells = [];
      for (let y = 0; y < size; y++) {
        const row = [];
        for (let x = 0; x < size; x++) {
          let solution = edges[y][x];
          let kind = "pipe";
          if (x === source.x && y === source.y) {
            solution |= W;
            kind = "source";
          }
          if (x === drain.x && y === drain.y) {
            solution |= E;
            kind = "drain";
          }
          row.push({
            solution: solution,
            rotation: 0,
            locked: kind !== "pipe",
            kind: kind,
          });
        }
        cells.push(row);
      }

      const built = {
        number: level,
        size: size,
        source: source,
        drain: drain,
        cells: cells,
        timeLimit: timeLimitFor(level, size),
        seed: seed,
      };

      pickLocks(built, lockCountFor(level, size), rng);
      applySolution(built);
      if (!solutionIsPlayable(built)) continue;

      scramble(built, rng);
      if (!solutionIsPlayable(built)) continue;
      if (!isSolved(built)) return built;
    }

    throw new Error("Pipe Works could not generate a solvable level");
  }

  function scoreClear(levelNumber, remainingSeconds, rotations) {
    const base = 400 + levelNumber * 120;
    const timeBonus = Math.max(0, Math.round(remainingSeconds)) * 18;
    const efficiency = Math.max(0, 90 - rotations) * 4;
    return {
      base: base,
      timeBonus: timeBonus,
      efficiency: efficiency,
      total: base + timeBonus + efficiency,
    };
  }

  const api = {
    N: N,
    E: E,
    S: S,
    W: W,
    DIRS: DIRS,
    mulberry32: mulberry32,
    rotateMask: rotateMask,
    popcount: popcount,
    gridSizeFor: gridSizeFor,
    lockCountFor: lockCountFor,
    timeLimitFor: timeLimitFor,
    maskOf: maskOf,
    computeFlow: computeFlow,
    isSolved: isSolved,
    applySolution: applySolution,
    generateLevel: generateLevel,
    scoreClear: scoreClear,
    cloneCells: cloneCells,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.PipeEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
