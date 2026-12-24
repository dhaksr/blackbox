/* The rules of 2048, with no page code. A square board is a list of numbers, row by row, 0 being empty. */
(function (root) {
  'use strict';
  // n is the number of squares each way; goal is the tile that wins. Nine
  // squares can never hold a 2048, so the small board has a goal within reach.
  var LEVELS = {
    easy: { name: 'Easy', n: 5, goal: 2048 },
    medium: { name: 'Medium', n: 4, goal: 2048 },
    hard: { name: 'Hard', n: 3, goal: 256 }
  };

  // For each direction, the squares of each line, starting from the wall the tiles slide to.
  var made = {};
  function linesOf(n) {
    if (made[n]) return made[n];
    var lines = { left: [], right: [], up: [], down: [] };
    for (var i = 0; i < n; i++) {
      var row = [], col = [];
      for (var j = 0; j < n; j++) { row.push(i * n + j); col.push(j * n + i); }
      lines.left.push(row);
      lines.right.push(row.slice().reverse());
      lines.up.push(col);
      lines.down.push(col.slice().reverse());
    }
    return (made[n] = lines);
  }

  /**
   * Slides everything one way. Two equal tiles that meet join once per move.
   * steps lists where each tile went; two steps with the same "to" joined there.
   */
  function move(board, dir) {
    var next = board.map(function () { return 0; });
    var steps = [], joined = [], gained = 0, moved = false;
    linesOf(Math.sqrt(board.length))[dir].forEach(function (line) {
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
    return ['left', 'right', 'up', 'down'].some(function (dir) { return move(board, dir).moved; });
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

  function start(n, random) {
    var board = [];
    for (var i = 0; i < n * n; i++) board.push(0);
    addTile(board, random);
    addTile(board, random);
    return board;
  }

  /** Whether saved data is a board of n by n that could come from a game. */
  function validBoard(board, n) {
    return Array.isArray(board) && board.length === n * n &&
      board.some(function (v) { return v !== 0; }) &&
      board.every(function (v) {
        // The largest tile that can ever be made fills the board with one of each below it.
        return v === 0 || (Number.isInteger(v) && v >= 2 && v <= Math.pow(2, n * n + 1) && (v & (v - 1)) === 0);
      });
  }

  root.Game2048 = { LEVELS: LEVELS, move: move, canMove: canMove, addTile: addTile, start: start, validBoard: validBoard };
})(typeof window === 'undefined' ? globalThis : window);
