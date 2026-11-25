// Control flow: loops, break/continue, switch, do-while, logical operators.
const out = [];
let calls = 0;

function bump(v) {
  calls++;
  return v;
}

function classify(n) {
  switch (n % 4) {
    case 0:
      return "zero";
    case 1:
    case 2:
      return "low";
    default:
      return "high";
  }
}

sprite("T", () => {
  whenFlagClicked(() => {
    // while with break
    let i = 0;
    while (true) {
      i++;
      if (i > 6) break;
    }
    out.push(i);
    // for with continue
    let evens = 0;
    for (let k = 0; k < 10; k++) {
      if (k % 2 === 1) continue;
      evens += k;
    }
    out.push(evens);
    // nested loops, inner break only
    let pairs = 0;
    for (let p = 0; p < 4; p++) {
      for (let q = 0; q < 4; q++) {
        if (q > p) break;
        pairs++;
      }
    }
    out.push(pairs);
    // do-while
    let d = 0;
    do {
      d += 3;
    } while (d < 10);
    out.push(d);
    let once = 0;
    do {
      once++;
    } while (false);
    out.push(once);
    // counting down and steps
    let down = "";
    for (let j = 5; j >= 1; j--) down += j;
    out.push(down);
    let stepped = 0;
    for (let j = 0; j < 20; j += 3) stepped++;
    out.push(stepped);
    // switch
    for (let n = 0; n < 6; n++) out.push(classify(n));
    // short-circuit with side effects
    calls = 0;
    const t = true;
    const f = false;
    if (t || bump(true)) out.push("or-skip");
    if (f && bump(true)) out.push("never");
    out.push(calls);
    if (f || bump(true)) out.push("or-eval");
    out.push(calls);
    let v = 0 || 5;
    let w = 3 && 4;
    out.push(v, w);
    out.push(i > 3 ? "big" : "small", i < 3 ? bump(1) : bump(2), calls);
    // while with a condition that calls a function
    let m = 0;
    while (bump(m) < 4) m++;
    out.push(m, calls);
    // if/else chains
    for (let n = -1; n <= 1; n++) {
      if (n < 0) out.push("neg");
      else if (n === 0) out.push("zero");
      else out.push("pos");
    }
  });
});
