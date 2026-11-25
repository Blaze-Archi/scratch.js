// Strings, template literals and joining.
const out = [];
let name = "Clawd";

function greet(who, punct = "!") {
  return `hi ${who}${punct}`;
}

sprite("T", () => {
  whenFlagClicked(() => {
    out.push(greet(name), greet("you", "?"));
    out.push(name.length, name[0], name[4], name.charAt(1));
    out.push(name.includes("law"), name.includes("xyz"));
    out.push("a" + "b" + 3, 3 + 4 + "x", `${1 + 2}`);
    let s = "";
    for (let i = 0; i < 5; i++) {
      s += i;
    }
    out.push(s);
    let rev = "";
    for (const ch of "scratch") {
      rev = ch + rev;
    }
    out.push(rev);
    out.push(String(42).length, Number("12") + 1, parseInt("7.9"), parseFloat("2.5") * 2);
    out.push(join("a", 1, true), `${true} ${false}`);
    let n = 3.14159;
    out.push(n.toFixed(2));
  });
});
