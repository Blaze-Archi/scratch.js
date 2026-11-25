// A recursive fractal tree, drawn with the pen. Recursion compiles to a custom block
// that calls itself ("run without screen refresh", so the whole tree appears at once).
const ANGLE = 24;

/** Draw one branch and its two sub-branches, then walk back to where we started. */
function branch(length, depth) {
  if (depth === 0) return;
  setPenSize(depth * 1.4);
  setPenColor(depth > 2 ? rgb(92 + depth * 4, 58 + depth * 2, 34) : rgb(70, 170 + depth * 25, 90));
  penDown();
  move(length);
  turnLeft(ANGLE);
  branch(length * 0.74, depth - 1);
  turnRight(ANGLE * 2);
  branch(length * 0.74, depth - 1);
  turnLeft(ANGLE);
  penUp();
  move(-length);
}

stage({ backdrops: [{ name: 'night', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#16213a"/><circle cx="380" cy="70" r="26" fill="#f4f1d0"/></svg>' }] });

sprite('Gardener', { visible: false }, () => {
  whenFlagClicked(() => {
    eraseAll();
    goToXY(0, -175);
    pointInDirection(0);
    branch(78, 10);
  });
});
