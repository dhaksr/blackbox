/* The rules of 2048, with no page code. A board is 16 numbers, row by row, 0 being empty. */
(function (root) {
  'use strict';
  var N = 4;
  // For each direction, the squares of each line, starting from the wall the tiles slide to.
  var LINES = { left: [], right: [], up: [], down: [] };
  for (var i = 0; i < N; i++) {
    var row = [], col = [];
    for (var j = 0; j < N; j++) { row.push(i * N + j); col.push(j * N + i); }
    LINES.left.push(row);
    LINES.right.push(row.slice().reverse());
    LINES.up.push(col);
    LINES.down.push(col.slice().reverse());
  }

  /**
   * Slides everything one way. Two equal tiles that meet join once per move.
   * steps lists where each tile went; two steps with the same "to" joined there.
   */
  function move(board, dir) {
    var next = board.map(function () { return 0; });
    var steps = [], joined = [], gained = 0, moved = false;
    LINES[dir].forEach(function (line) {
      var at = 0, open = false; // open: the last tile placed may still be joined
      line.forEach(function (from) {
        var value = board[from];
        if (!value) return;
        var to;
        if (open && next[line[at - 1]] === value) {
          to = line[at - 1];
          next[to] = value * 2;
          gained += value * 2;
          joined.push(to);
          open = false;
        } else {
          to = line[at++];
          next[to] = value;
          open = true;
        }
        if (to !== from) moved = true;
        steps.push({ from: from, to: to });
      });
    });
    return { board: next, steps: steps, joined: joined, gained: gained, moved: moved };
  }

  function canMove(board) {
    return Object.keys(LINES).some(function (dir) { return move(board, dir).moved; });
  }

  /** Puts a 2 (nine times in ten) or a 4 on a random empty square; says which square, or -1. */
  function addTile(board, random) {
    var empty = [];
    board.forEach(function (v, i) { if (!v) empty.push(i); });
    if (!empty.length) return -1;
    var at = empty[Math.floor(random() * empty.length)];
    board[at] = random() < 0.9 ? 2 : 4;
    return at;
  }

  function start(random) {
    var board = [];
    for (var i = 0; i < N * N; i++) board.push(0);
    addTile(board, random);
    addTile(board, random);
    return board;
  }

  /** Whether saved data is a board that could come from a game. */
  function validBoard(board) {
    return Array.isArray(board) && board.length === N * N &&
      board.some(function (v) { return v !== 0; }) &&
      board.every(function (v) {
        // 131072 is the largest tile that can ever be made.
        return v === 0 || (Number.isInteger(v) && v >= 2 && v <= 131072 && (v & (v - 1)) === 0);
      });
  }

  root.Game2048 = { N: N, GOAL: 2048, move: move, canMove: canMove, addTile: addTile, start: start, validBoard: validBoard };
})(typeof window === 'undefined' ? globalThis : window);
