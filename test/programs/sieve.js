// Algorithms: prime sieve, collatz lengths, matrix product, string building.
const out = [];
const flags = [];
const A = [1, 2, 3, 4];
const B = [5, 6, 7, 8];
const C = [0, 0, 0, 0];

function sieve(n) {
  flags.length = 0;
  for (let i = 0; i <= n; i++) flags.push(1);
  flags[0] = 0;
  flags[1] = 0;
  for (let i = 2; i * i <= n; i++) {
    if (flags[i] === 1) {
      for (let j = i * i; j <= n; j += i) flags[j] = 0;
    }
  }
  let count = 0;
  for (let i = 0; i <= n; i++) if (flags[i] === 1) count++;
  return count;
}

function collatz(n) {
  let steps = 0;
  while (n !== 1) {
    n = n % 2 === 0 ? n / 2 : 3 * n + 1;
    steps++;
  }
  return steps;
}

function matmul() {
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      let s = 0;
      for (let k = 0; k < 2; k++) s += A[r * 2 + k] * B[k * 2 + c];
      C[r * 2 + c] = s;
    }
  }
}

sprite("T", () => {
  whenFlagClicked(() => {
    out.push(sieve(100), sieve(1000));
    out.push(collatz(27), collatz(97));
    matmul();
    out.push(C[0], C[1], C[2], C[3]);
    let best = 0;
    let arg = 0;
    for (let n = 1; n < 30; n++) {
      const c = collatz(n);
      if (c > best) {
        best = c;
        arg = n;
      }
    }
    out.push(arg, best);
  });
});
