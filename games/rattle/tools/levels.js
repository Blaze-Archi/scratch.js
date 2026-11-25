// Rattle Run levels. Each one: name, theme, vehicle, and build(L) laying out the course with
// the builder in builder.js. Coordinates in px, y up; the start ground is at y = 0.
import { LevelBuilder } from './builder.js';

export const LEVELS = [
  {
    name: 'FIRST GEAR',
    theme: 'meadow',
    vehicle: 'pebble',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(720).bump(380, 54).flat(160).kicker(130, 30).flat(24).landing(220, -30).flat(160)
        .bump(170, 20).bump(170, 24).bump(170, 20).flat(120).curve(300, 70).flat(420).end();
      L.deco('sign', 150, 0, { text: 'GO' });
      L.deco('tree', -120, 0).deco('tree', 420, 0, { s: 0.8 }).deco('bush', 1150, 0).deco('tree', 1700, 0, { s: 1.1 });
      L.finish(2560, 70);
    },
  },
  {
    name: 'HOP SKIP',
    theme: 'meadow',
    vehicle: 'pickup',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(920).kicker(140, 34).flat(10).end();
      L.path(810, 22).landing(240, -22).flat(380).kicker(160, 52).flat(10).end();
      L.path(1810, 30).landing(280, -30).flat(220).to(2350, 22).flat(50).to(2440, 44).flat(40).to(2520, 66).flat(240).curve(240, -66).flat(420).end();
      L.deco('sign', 400, 0, { text: '!' }).deco('sign', 1300, 0, { text: '!' });
      L.deco('tree', 1000, 0).deco('bush', 1180, 0).deco('tree', 2200, 0, { s: 0.9 });
      L.finish(3150, 0);
    },
  },
  {
    name: 'SEESAW',
    theme: 'meadow',
    vehicle: 'buggy',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(1040).end();
      L.path(980, 0).flat(500).end();
      L.seesaw(800, 30, 404, 9, 10, 0);
      L.deco('pit', 800, -200);
      L.path(1840, 0).flat(700).end();
      L.seesaw(1660, 28, 384, 9, 10, 0);
      L.deco('sign', 450, 0, { text: '!' }).deco('tree', 1200, 0).deco('bush', 2050, 0);
      L.finish(2400, 0);
    },
  },
  {
    name: 'CRATE ESCAPE',
    theme: 'meadow',
    vehicle: 'pebble',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(1180).curve(160, -40).flat(240).curve(180, 40).flat(380).kicker(120, 24).flat(8).end();
      L.path(1860, 10).landing(200, -10).flat(700).end();
      // smash through at speed (a slow push just shoves them)
      for (let i = 0; i < 2; i++) {
        L.crate(420, i * 30.5, 30);
        L.crate(451, i * 30.5, 30);
      }
      L.cratePile(1000, -40, 3, 28);
      for (let i = 0; i < 3; i++) L.crate(1480, i * 26.5, 26);
      L.deco('tree', 200, 0).deco('bush', 760, 0).deco('sign', 1600, 0, { text: '!' }).deco('tree', 2200, 0);
      L.finish(2560, 0);
    },
  },



  // ---------------------------------------------------------------- desert
  {
    name: 'DUNE HOPPER',
    theme: 'desert',
    vehicle: 'buggy',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(600).bump(320, 56).bump(300, 74).bump(280, 52).flat(240).curve(220, 50).flat(60).kicker(120, 26).flat(6).end();
      L.path(1790, 40).landing(320, -40).flat(160).bump(300, 66).bump(260, 44).flat(520).end();
      L.deco('tree', 150, 0).deco('sign', 1250, 0, { text: '!' }).deco('tree', 2300, 0).deco('bush', 2700, 0);
      L.finish(3100, 0);
    },
  },
  {
    name: 'ROPE BRIDGE',
    theme: 'desert',
    vehicle: 'pebble',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(900).end();
      L.bridge(480, 0, 860, 0, 7);
      L.path(860, 0).flat(240).bump(260, 40).flat(120).end();
      L.bridge(1480, 0, 1760, -30, 5);
      L.path(1760, -30).flat(220).curve(260, 30).flat(520).end();
      L.deco('sign', 360, 0, { text: '!' }).deco('tree', 1000, 0).deco('bush', 2250, 0).deco('tree', 2500, 0);
      L.finish(2560, 0);
    },
  },
  {
    name: 'ROCK CRAWL',
    theme: 'desert',
    vehicle: 'rover',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(720).curve(200, 40).flat(60).curve(160, -20).flat(260).curve(200, 80).flat(100).curve(220, -80).flat(1000).end();
      L.rock(780, 20, 96, 22);
      L.rock(1520, 0, 120, 28);
      L.rock(1700, 0, 90, 20);
      L.rock(1860, 0, 140, 34);
      L.deco('tree', 120, 0).deco('sign', 650, 20, { text: '!' }).deco('tree', 1300, 0).deco('bush', 2200, 0);
      L.finish(2320, 0);
    },
  },

  {
    name: 'MESA LIFT',
    theme: 'desert',
    vehicle: 'tractor',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(900).end();
      L.lift(540, 0, 190, 112, 3);
      L.path(600, 190).flat(520).curve(300, -110).flat(160).curve(240, -80).flat(560).end();
      L.deco('sign', 380, 0, { text: '!' }).deco('tree', 800, 190).deco('bush', 1600, 0).deco('tree', 2000, 0);
      L.finish(2200, 0);
    },
  },
  // ---------------------------------------------------------------- snow
  {
    name: 'ICE RINK',
    theme: 'snow',
    vehicle: 'pickup',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(700).curve(260, 70).flat(60).end();
      L.path(600, 70, 'ice').flat(40).curve(320, -100).flat(300).end();
      L.path(1260, -30).flat(160).curve(200, 40).flat(60).kicker(110, 24).flat(6).end();
      L.path(1980, 30, 'ice').landing(260, -30).flat(220).end();
      L.path(2460, 0).flat(700).end();
      L.deco('tree', 200, 0).deco('sign', 560, 70, { text: '!' }).deco('tree', 1350, -30).deco('tree', 2700, 0);
      L.finish(2900, 0);
    },
  },
  {
    name: 'LOG JAM',
    theme: 'snow',
    vehicle: 'monster',
    build(L) {
      L.start(40, 0);
      // logs bedded in little dips: big tyres roll over them
      const g = L.path(-420, 0).flat(700);
      const logs = [];
      for (let i = 0; i < 3; i++) {
        g.dip(44, 12);
        logs.push(g.x - 22);
        g.flat(110);
      }
      g.curve(400, 90).flat(200);
      g.dip(44, 12);
      logs.push(g.x - 22);
      g.flat(160).curve(400, -90).flat(140);
      for (let i = 0; i < 2; i++) {
        g.dip(44, 12);
        logs.push(g.x - 22);
        g.flat(90);
      }
      g.flat(600).end();
      for (const x of logs) L.ball(x, L.groundAt(x) + 0.5, 15, 0.9, 'log');
      L.deco('tree', 150, 0).deco('tree', 1150, 90).deco('tree', 2300, 0).deco('bush', 2450, 0);
      L.finish(2400, 0);
    },
  },


  {
    name: 'CRUMBLE',
    theme: 'snow',
    vehicle: 'buggy',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(1000).end();
      for (let i = 0; i < 6; i++) L.crumble(584 + i * 66, -28, 62, 28, 0.45);
      L.path(984, 0).flat(400).curve(220, 50).flat(40).kicker(100, 18).flat(6).end();
      for (let i = 0; i < 5; i++) L.crumble(1860 + i * 62, 30, 58, 26, 0.3);
      L.path(2170, 56).landing(200, -56).flat(600).end();
      L.deco('sign', 500, 0, { text: '!' }).deco('tree', 1200, 0).deco('tree', 2500, 0);
      L.finish(2700, 0);
    },
  },
  {
    name: 'LONG HAUL',
    theme: 'snow',
    vehicle: 'bus',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(900).end();
      L.path(522, 0).flat(300).end();
      L.path(864, 0).flat(200).curve(260, 80).flat(200).end();
      L.path(1568, 80).flat(160).curve(300, -80).flat(240).end();
      L.path(2312, 0).flat(140).end();
      L.path(2496, 0).flat(700).end();
      L.deco('tree', 100, 0).deco('sign', 400, 0, { text: '!' }).deco('tree', 1300, 80).deco('tree', 2800, 0);
      L.finish(3000, 0);
    },
  },
  // ---------------------------------------------------------------- night
  {
    name: 'SWING SET',
    theme: 'night',
    vehicle: 'pebble',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(900).end();
      L.swing(560, 0, 150, 170);
      L.path(640, 0).flat(260).end();
      L.swing(1000, 0, 180, 170);
      L.path(1094, 0).flat(500).end();
      L.deco('tree', 150, 0).deco('tree', 780, 0).deco('tree', 1400, 0);
      L.finish(1450, 0);
    },
  },
  {
    name: 'GOING UP',
    theme: 'night',
    vehicle: 'rover',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(900).end();
      L.lift(540, 0, 150, 112, 2.5);
      L.path(600, 150).flat(300).curve(160, 60).flat(160).end();
      L.lift(1280, 210, 20, 112, 2.5);
      L.path(1340, 20).flat(240).curve(200, 120).flat(140).curve(240, -140).flat(600).end();
      L.deco('tree', 150, 0).deco('sign', 400, 0, { text: '!' }).deco('tree', 800, 150).deco('tree', 2200, 0);
      L.finish(2400, 0);
    },
  },
  {
    name: 'SCOOT',
    theme: 'night',
    vehicle: 'moto',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(700).bump(220, 30).flat(100).bump(260, 44).flat(160).kicker(110, 24).flat(6).end();
      L.path(1276, 10).landing(220, -10).flat(200).bump(240, 18).bump(240, 20).flat(160).curve(260, 60).flat(500).end();
      L.deco('tree', 100, 0).deco('tree', 700, 0).deco('sign', 960, 0, { text: '!' }).deco('tree', 2000, 0);
      L.finish(2560, 60);
    },
  },
  {
    name: 'GRAND TOUR',
    theme: 'night',
    vehicle: 'monster',
    build(L) {
      L.start(40, 0);
      L.path(-420, 0).flat(800).end();
      L.bridge(380, 0, 720, 0, 6);
      L.path(720, 0).flat(282).end();
      L.seesaw(1180, 28, 400, 9, 10, 0);
      L.path(1358, 0).flat(420).kicker(110, 30).flat(6).end();
      L.path(2080, 10).landing(240, -10).flat(500).curve(280, 120).flat(200).curve(260, -120).flat(600).end();
      L.cratePile(2560, 0, 3, 30);
      L.deco('sign', 300, 0, { text: '!' }).deco('tree', 900, 0).deco('sign', 1700, 0, { text: '!' }).deco('tree', 2300, 0).deco('tree', 3300, 120);
      L.finish(3900, 0);
    },
  },

];

export function buildLevel(def) {
  const L = new LevelBuilder(def);
  def.build(L);
  return L;
}
