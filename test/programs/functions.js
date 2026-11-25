// Functions: return values, recursion (direct and mutual), defaults, early return.
const out = [];

function fact(n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}

function fib(n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

function isEven(n) {
  if (n === 0) return true;
  return isOdd(n - 1);
}

function isOdd(n) {
  if (n === 0) return false;
  return isEven(n - 1);
}

function gcd(a, b) {
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a;
}

function firstOver(limit) {
  for (let i = 0; i < 100; i++) {
    if (i * i > limit) return i;
  }
  return -1;
}

function add3(a, b = 10, c = 100) {
  return a + b + c;
}

function sumTo(n) {
  let total = 0;
  for (let i = 1; i <= n; i++) total += i;
  return total;
}

function ackermann(m, n) {
  if (m === 0) return n + 1;
  if (n === 0) return ackermann(m - 1, 1);
  return ackermann(m - 1, ackermann(m, n - 1));
}

function hanoi(n, from, to, via) {
  if (n === 0) return 0;
  let moves = hanoi(n - 1, from, via, to);
  moves++;
  moves += hanoi(n - 1, via, to, from);
  return moves;
}

sprite("T", () => {
  whenFlagClicked(() => {
    out.push(fact(10), fib(12), isEven(10), isOdd(7), isEven(7));
    out.push(gcd(48, 18), gcd(17, 5));
    out.push(firstOver(50), firstOver(100000));
    out.push(add3(1), add3(1, 2), add3(1, 2, 3));
    out.push(sumTo(100), sumTo(sumTo(3)));
    out.push(fact(3) + fact(4) * fib(5));
    out.push(ackermann(2, 3), hanoi(6, 1, 3, 2));
  });
});
