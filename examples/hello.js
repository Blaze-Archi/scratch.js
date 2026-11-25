// A tiny scratch.js program: lists, a recursive function, a spiral and a variable monitor.
let score = 0;
const squares = [];

monitor(score, { x: 5, y: 5, mode: 'large' });

function square(n) {
  return n * n;
}

function fib(n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

sprite('Pen', { x: 0, y: 0 }, () => {
  let angle = 0;

  whenFlagClicked(() => {
    eraseAll();
    squares.length = 0;
    for (let i = 0; i < 10; i++) {
      squares.push(square(i));
    }
    score = fib(10);
    say(`fib(10) = ${score}`, 2);
    goToXY(0, 0);
    penDown();
    for (let i = 0; i < 200; i++) {
      move(i / 10);
      turnRight(10);
    }
    penUp();
  });

  whenKeyPressed('space', () => {
    angle += 15;
    me.direction = angle;
    say(`I am ${Math.round(sensingOf('x position', 'Pen'))} px from the middle`);
  });
});
