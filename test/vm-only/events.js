// Broadcasts, clones (per-clone sprite variables) and motion through `me`.
const out = [];
let total = 0;

sprite("Counter", () => {
  let mine = 0;

  whenFlagClicked(() => {
    total = 0;
    mine = 0;
    for (let i = 0; i < 3; i++) createClone();
    broadcastAndWait("go");
    out.push(total);
    goToXY(10, 20);
    me.x += 5;
    me.y -= 30;
    me.direction = 45;
    out.push(me.x, me.y, me.direction);
    broadcastAndWait("ping");
    out.push(total);
  });

  whenCloneStarts(() => {
    mine = 10;
  });

  whenIReceive("go", () => {
    total += 1 + mine;
  });
});

sprite("Other", () => {
  whenIReceive("ping", () => {
    total = total * 2;
  });
});
