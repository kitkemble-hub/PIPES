const Engine = require("./engine.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function solvedCopy(level) {
  const copy = {
    number: level.number,
    size: level.size,
    source: level.source,
    drain: level.drain,
    cells: Engine.cloneCells(level.cells),
    timeLimit: level.timeLimit,
    seed: level.seed,
  };
  Engine.applySolution(copy);
  return copy;
}

const sizesSeen = new Set();
let generated = 0;

for (let level = 1; level <= 30; level++) {
  for (let n = 0; n < 80; n++) {
    const seed = (level * 10007 + n * 9176 + 13) >>> 0;
    const puzzle = Engine.generateLevel(level, seed);
    generated++;
    sizesSeen.add(puzzle.size);

    assert(puzzle.size === Engine.gridSizeFor(level), "size mismatch on level " + level);
    assert(!Engine.isSolved(puzzle), "level " + level + " seed " + seed + " started already solved");

    const source = puzzle.cells[puzzle.source.y][puzzle.source.x];
    const drain = puzzle.cells[puzzle.drain.y][puzzle.drain.x];
    assert(source.kind === "source" && source.locked, "source must stay locked");
    assert(drain.kind === "drain" && drain.locked, "drain must stay locked");
    assert((Engine.maskOf(source) & Engine.W) !== 0, "source opening does not face the inlet");
    assert((Engine.maskOf(drain) & Engine.E) !== 0, "drain opening does not face the outlet");

    for (let y = 0; y < puzzle.size; y++) {
      for (let x = 0; x < puzzle.size; x++) {
        const cell = puzzle.cells[y][x];
        if (!cell.locked) continue;
        assert(cell.rotation === 0, "locked tile is not in the solved orientation");
        assert(Engine.maskOf(cell) === cell.solution, "locked tile mask does not match its solution");
      }
    }

    const solved = solvedCopy(puzzle);
    const flow = Engine.computeFlow(solved);
    assert(flow.reachedDrain, "level " + level + " seed " + seed + " solution fails the game win check");
    assert(Engine.isSolved(solved), "level " + level + " seed " + seed + " is not solvable");
  }
}

assert(generated >= 2000, "expected at least 2000 generated levels");
assert(sizesSeen.has(4) && sizesSeen.has(5) && sizesSeen.has(6) && sizesSeen.has(7), "missing a grid size");

const award = Engine.scoreClear(3, 12.2, 10);
assert(award.total > 0, "score should be positive");
console.log("ok", generated, "levels solvable under the game win check");
