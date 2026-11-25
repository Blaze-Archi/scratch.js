// Arithmetic, precedence, constant folding and Math.
const out = [];
const K = 3 * 4 + 1;
let a = 7;
let b = 2.5;

function hyp(x, y) {
  return Math.sqrt(x * x + y * y);
}

sprite("T", () => {
  whenFlagClicked(() => {
    out.push(K);
    out.push(a + b * 2 - (a - b) / 4);
    out.push(a % 3, 10 % 4, 7.5 % 2);
    out.push(2 ** 10, a ** 2, Math.pow(2, 0.5));
    out.push(-a, -(-a), +b);
    out.push(Math.floor(b), Math.ceil(b), Math.round(b), Math.round(-b), Math.abs(-a));
    out.push(Math.trunc(-2.7), Math.trunc(2.7), Math.sign(-4), Math.sign(0), Math.sign(9));
    out.push(Math.min(4, 2, 8), Math.max(4, 2, 8), Math.min(a, b));
    out.push(hyp(3, 4), hyp(a, b));
    out.push(Math.log(Math.E), Math.log10(1000), Math.exp(0), Math.log2(8));
    out.push(Math.sin(Math.PI / 6), Math.cos(0), Math.atan2(1, 1), Math.atan2(-1, -1), Math.atan2(0, -1) > 3);
    out.push(sind(30), cosd(60), atan2d(1, 0), atan2d(-1, 0), atan2d(0, 1));
    let x = 10;
    x += 5;
    x -= 2;
    x *= 3;
    x /= 2;
    out.push(x);
    x++;
    ++x;
    x--;
    out.push(x);
    let y = x++ + ++x;
    out.push(y, x);
    out.push(1 / 0 > 1000000, (7 / 2) | 0, ~~(-7 / 2));
    out.push(0.1 + 0.2, 1e21 > 1e20, 1e-7 * 2);
  });
});
