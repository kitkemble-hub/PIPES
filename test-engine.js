const Engine = require("./engine.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let generated = 0;
for (let level = 1; level <= 40; level++) {
  for (let n = 0; n < 25; n++) {
    const seed = (level * 10007 + n * 9176 + 13) >>> 0;
    const puzzle = Engine.generateLevel(level, seed);
    generated++;
    assert(puzzle.size === Engine.gridSizeFor(level), "size mismatch");
    assert(!Engine.isSolved(puzzle), "level " + level + " seed " + seed + " started solved");
    Engine.applySolution(puzzle);
    const flow = Engine.computeFlow(puzzle);
    assert(flow.reachedDrain, "level " + level + " seed " + seed + " unsolvable");
    assert(puzzle.cells[puzzle.source.y][puzzle.source.x].kind === "source", "missing source");
    assert(puzzle.cells[puzzle.drain.y][puzzle.drain.x].kind === "drain", "missing drain");
  }
}

const award = Engine.scoreClear(3, 12.2, 10);
assert(award.total > 0, "score should be positive");
console.log("ok", generated, "levels solvable and scrambled");
