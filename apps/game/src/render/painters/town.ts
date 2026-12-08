/**
 * The town's buildings in three-quarter view, painted with the kit (`kit.ts`). Each keeps the
 * sprite size, anchor and the spots the world layer animates (the sawmill's blade, chimney smoke,
 * flags, glows), so `drawBuilding` and its extras line up as before.
 */
import { makeSprite } from '../ctx';
import {
  TAU,
  back,
  beam,
  deck,
  post,
  pyramidRoof,
  ridgeTent,
  rope,
  roofPlane,
  roofSnow,
  trim,
  icicles,
  barrel,
  boards,
  chimney,
  crate,
  doorAt,
  drift,
  fillPath,
  gableHouse,
  groundShadow,
  lantern,
  logEnds,
  longHouse,
  path,
  shade,
  snowLip,
  stones,
  windowAt,
  woodpile,
  type Pt,
  type Quad,
} from './kit';

type G = CanvasRenderingContext2D;

/** A steel bench top in three-quarter view (the sawmill's saw table). */
function bench(g: G, x: number, y: number, w: number, d: number): void {
  const top: Quad = [[x, y], [x + w, y], back([x + w, y], d), back([x, y], d)];
  const tg = g.createLinearGradient(0, y - d * 0.4, 0, y);
  tg.addColorStop(0, '#c3ccd6');
  tg.addColorStop(1, '#8792a0');
  fillPath(g, top, tg);
  g.fillStyle = '#4f5965';
  g.fillRect(x, y, w, 3);
  g.fillStyle = '#3a2416';
  for (const lx of [x + 2, x + w - 4]) g.fillRect(lx, y + 3, 2.4, 14);
}

export function paintTown() {
  const sawmill = makeSprite(160, 136, 80, 122, (g) => {
    const cx = 80;
    const b = 122;
    groundShadow(g, cx + 6, b, 74, 15);
    woodpile(g, cx - 74, b - 1, 4, 6.4, '#a8743f');
    gableHouse(g, {
      x: cx - 38,
      b,
      w: 68,
      h: 50,
      d: 22,
      rise: 34,
      wall: 'boards',
      wallCol: '#a83a2e',
      roof: 'shingle',
      roofCol: '#3e5670',
      trimCol: '#f3efe6',
      found: 6,
      courses: 7,
      seed: 101,
      front: (g) => {
        doorAt(g, cx - 14, b - 1, 18, 30, { arch: true });
        windowAt(g, cx + 10, b - 38, 12, 11);
        logEnds(g, cx - 39, b - 6, b - 50, 7, '#b88552');
        logEnds(g, cx + 31, b - 6, b - 50, 7, '#a87648');
      },
    });
    bench(g, cx + 40, b - 30, 30, 10);
    // a log on the bench, its fresh end pale
    g.fillStyle = '#7a4e2c';
    g.fillRect(cx + 34, b - 37, 22, 7);
    g.fillStyle = '#e8c08a';
    g.beginPath();
    g.ellipse(cx + 34, b - 33.5, 2.6, 3.6, 0, 0, TAU);
    g.fill();
    drift(g, cx - 42, cx - 10, b, 6, 3);
    drift(g, cx + 12, cx + 32, b, 5, 4);
  });

  const barracks = makeSprite(196, 146, 98, 132, (g) => {
    const cx = 98;
    const b = 132;
    groundShadow(g, cx + 4, b, 92, 16);
    longHouse(g, {
      x: cx - 82,
      b,
      w: 140,
      h: 46,
      d: 34,
      rise: 22,
      wall: 'boards',
      wallCol: '#35507e',
      roof: 'shingle',
      roofCol: '#b8302a',
      trimCol: '#f3efe6',
      found: 7,
      courses: 6,
      seed: 202,
      front: (g) => {
        doorAt(g, cx - 13, b - 1, 26, 34, { col: '#5a3218' });
        windowAt(g, cx - 64, b - 36, 16, 14, { shutters: '#7a2e22' });
        windowAt(g, cx + 30, b - 36, 16, 14, { shutters: '#7a2e22' });
        // round shields between the windows
        for (const [x, col] of [
          [cx - 30, '#3f6fa8'],
          [cx + 18, '#a8443f'],
        ] as const) {
          const gr = g.createRadialGradient(x - 2, b - 30, 1, x, b - 28, 8);
          gr.addColorStop(0, shade(col, 0.3));
          gr.addColorStop(1, shade(col, -0.3));
          g.fillStyle = '#4a2f1c';
          g.beginPath();
          g.arc(x, b - 28, 8.4, 0, TAU);
          g.fill();
          g.fillStyle = gr;
          g.beginPath();
          g.arc(x, b - 28, 6.8, 0, TAU);
          g.fill();
          g.fillStyle = '#e2b553';
          g.beginPath();
          g.arc(x, b - 28, 2.2, 0, TAU);
          g.fill();
        }
        logEnds(g, cx - 83, b - 7, b - 46, 6, '#b07c4c');
        logEnds(g, cx + 57, b - 7, b - 46, 6, '#a06e42');
        lantern(g, cx - 18, b - 42, 0.9);
        lantern(g, cx + 18, b - 42, 0.9);
      },
    });
    // the banner pole on the ridge (the flag waves on top of it)
    g.fillStyle = '#4a3020';
    g.fillRect(cx, b - 132, 3.4, 52);
    g.fillStyle = '#d6b25a';
    g.beginPath();
    g.arc(cx + 1.7, b - 132, 2.6, 0, TAU);
    g.fill();
    // a spear rack by the door, and a barrel
    g.strokeStyle = '#8a603c';
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const x = cx + 66 + k * 6;
      g.beginPath();
      g.moveTo(x, b - 2);
      g.lineTo(x + 1, b - 46);
      g.stroke();
      g.fillStyle = '#dfe6ec';
      g.beginPath();
      g.moveTo(x - 2, b - 46);
      g.lineTo(x + 1, b - 56);
      g.lineTo(x + 4, b - 46);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#5a3c26';
    g.fillRect(cx + 62, b - 22, 22, 3);
    barrel(g, cx - 88, b, 14, 18);
    crate(g, cx + 84, b, 12);
    drift(g, cx - 82, cx - 20, b, 6, 7);
    drift(g, cx + 14, cx + 58, b, 5, 8);
    snowLip(g, [cx - 95, b - 18], [cx - 81, b - 18], 2);
  });

  const hunter = makeSprite(170, 136, 85, 122, (g) => {
    const cx = 85;
    const b = 122;
    groundShadow(g, cx + 6, b, 78, 15);
    // a fur stretched on a frame, left
    g.strokeStyle = '#5a3a22';
    g.lineWidth = 2;
    g.strokeRect(cx - 80, b - 34, 26, 30);
    const fur = g.createRadialGradient(cx - 67, b - 20, 2, cx - 67, b - 19, 14);
    fur.addColorStop(0, '#c49a6a');
    fur.addColorStop(1, '#7a5634');
    g.fillStyle = fur;
    g.beginPath();
    g.ellipse(cx - 67, b - 19, 10, 13, 0, 0, TAU);
    g.fill();
    chimney(g, cx - 12, b - 94, 11, 30);
    const h = gableHouse(g, {
      x: cx - 46,
      b,
      w: 80,
      h: 50,
      d: 24,
      rise: 30,
      wall: 'boards',
      wallCol: '#3d7a52',
      roof: 'shingle',
      roofCol: '#c4502c',
      trimCol: '#f3efe6',
      found: 6,
      courses: 7,
      seed: 303,
      front: (g) => {
        doorAt(g, cx - 18, b - 1, 20, 31);
        windowAt(g, cx + 10, b - 42, 15, 13, { shutters: '#5b3a24' });
        logEnds(g, cx - 47, b - 6, b - 50, 7, '#b08050');
        logEnds(g, cx + 35, b - 6, b - 50, 7, '#a06f44');
        lantern(g, cx - 24, b - 40, 0.85);
      },
    });
    // antlers over the gable
    g.strokeStyle = '#efe2c6';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    const ay = h.apex[1] + 22;
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx - 6, ay);
      g.quadraticCurveTo(cx - 6 + sx * 6, ay - 8, cx - 6 + sx * 11, ay - 14);
      g.moveTo(cx - 6 + sx * 5, ay - 6);
      g.lineTo(cx - 6 + sx * 11, ay - 5);
      g.moveTo(cx - 6 + sx * 8, ay - 10);
      g.lineTo(cx - 6 + sx * 4, ay - 15);
      g.stroke();
    }
    g.fillStyle = '#6a4a2c';
    g.beginPath();
    g.arc(cx - 6, ay, 3, 0, TAU);
    g.fill();
    // the drying rack and its meat (the flag flies at its top right)
    g.strokeStyle = '#6a4628';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx + 46, b);
    g.lineTo(cx + 46, b - 48);
    g.moveTo(cx + 74, b);
    g.lineTo(cx + 74, b - 48);
    g.moveTo(cx + 42, b - 45);
    g.lineTo(cx + 78, b - 45);
    g.stroke();
    for (let k = 0; k < 3; k++) {
      const x = cx + 52 + k * 9;
      g.strokeStyle = '#3a2416';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x, b - 45);
      g.lineTo(x, b - 40);
      g.stroke();
      const mg = g.createLinearGradient(x - 4, 0, x + 4, 0);
      mg.addColorStop(0, '#d8644a');
      mg.addColorStop(1, '#8a2a1e');
      g.fillStyle = mg;
      g.beginPath();
      g.ellipse(x, b - 32, 3.8, 7.5, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#f2e2cc';
      g.fillRect(x - 0.8, b - 41, 1.6, 3);
    }
    snowLip(g, [cx + 42, b - 46], [cx + 78, b - 46], 2);
    drift(g, cx - 48, cx - 20, b, 6, 11);
    drift(g, cx + 4, cx + 34, b, 5, 12);
  });

  const workshop = makeSprite(176, 144, 88, 128, (g) => {
    const cx = 88;
    const b = 128;
    groundShadow(g, cx + 6, b, 82, 15);
    gableHouse(g, {
      x: cx - 56,
      b,
      w: 84,
      h: 50,
      d: 22,
      rise: 30,
      wall: 'boards',
      wallCol: '#2e8088',
      roof: 'slate',
      roofCol: '#3b4250',
      trimCol: '#f3efe6',
      found: 7,
      seed: 404,
      front: (g) => {
        doorAt(g, cx - 34, b - 1, 30, 34, { col: '#5e3519' });
        // tools on the door
        g.fillStyle = '#d9e0e6';
        g.fillRect(cx - 27, b - 28, 2, 14);
        g.fillRect(cx - 31, b - 29, 10, 3);
        g.fillRect(cx - 14, b - 26, 2, 12);
        g.beginPath();
        g.arc(cx - 13, b - 28, 3.4, 0, TAU);
        g.fill();
        windowAt(g, cx + 6, b - 42, 14, 13);
        // a cog sign in the gable
        const gx = cx - 14;
        const gy = b - 62;
        g.fillStyle = '#e3a33a';
        g.beginPath();
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8;
          const rad = k % 2 ? 6.5 : 8.5;
          g.lineTo(gx + Math.cos(a) * rad, gy + Math.sin(a) * rad);
        }
        g.closePath();
        g.fill();
        g.fillStyle = '#6a3d1c';
        g.beginPath();
        g.arc(gx, gy, 3, 0, TAU);
        g.fill();
      },
    });
    // the stone forge, right: a tall chimney (smoke leaves at its top) and a glowing mouth
    const fx = cx + 30;
    stones(
      g,
      [
        [fx, b],
        [fx + 34, b],
        [fx + 34, b - 34],
        [fx, b - 34],
      ],
      5,
      '#8d959e',
      405,
    );
    const fside: Quad = [
      [fx + 34, b],
      back([fx + 34, b], 14),
      back([fx + 34, b - 34], 14),
      [fx + 34, b - 34],
    ];
    stones(g, fside, 5, '#7a828a', 406);
    fillPath(g, fside, 'rgba(16,24,44,0.3)');
    fillPath(
      g,
      [[fx, b - 34], [fx + 34, b - 34], back([fx + 34, b - 34], 14), back([fx, b - 34], 14)],
      '#a9b1ba',
    );
    snowLip(g, back([fx, b - 34], 14), back([fx + 34, b - 34], 14), 2.4);
    chimney(g, cx + 46, b - 112, 12, 80);
    const mouth = g.createRadialGradient(cx + 50, b - 16, 1, cx + 50, b - 14, 12);
    mouth.addColorStop(0, '#fff2b0');
    mouth.addColorStop(0.5, '#ffa53a');
    mouth.addColorStop(1, '#a8341a');
    g.fillStyle = '#2a1e18';
    g.beginPath();
    g.moveTo(cx + 38, b - 4);
    g.lineTo(cx + 38, b - 16);
    g.arc(cx + 50, b - 16, 12, Math.PI, 0);
    g.lineTo(cx + 62, b - 4);
    g.closePath();
    g.fill();
    g.fillStyle = mouth;
    g.beginPath();
    g.moveTo(cx + 41, b - 4);
    g.lineTo(cx + 41, b - 16);
    g.arc(cx + 50, b - 16, 9, Math.PI, 0);
    g.lineTo(cx + 59, b - 4);
    g.closePath();
    g.fill();
    // an anvil on a stump, left
    g.fillStyle = '#6a4628';
    g.fillRect(cx - 78, b - 12, 14, 12);
    const an = g.createLinearGradient(0, b - 22, 0, b - 12);
    an.addColorStop(0, '#8e98a4');
    an.addColorStop(1, '#3b434d');
    g.fillStyle = an;
    g.beginPath();
    g.moveTo(cx - 84, b - 22);
    g.lineTo(cx - 60, b - 22);
    g.lineTo(cx - 64, b - 17);
    g.lineTo(cx - 67, b - 12);
    g.lineTo(cx - 75, b - 12);
    g.lineTo(cx - 78, b - 17);
    g.quadraticCurveTo(cx - 84, b - 18, cx - 84, b - 22);
    g.fill();
    snowLip(g, [cx - 84, b - 22], [cx - 60, b - 22], 1.6);
    drift(g, cx - 58, cx - 36, b, 5, 13);
  });

  const storehouse = makeSprite(196, 140, 98, 126, (g) => {
    const cx = 98;
    const b = 126;
    groundShadow(g, cx + 4, b, 92, 16);
    longHouse(g, {
      x: cx - 84,
      b,
      w: 130,
      h: 48,
      d: 32,
      rise: 24,
      wall: 'boards',
      wallCol: '#d29c30',
      roof: 'shingle',
      roofCol: '#3d6ea8',
      trimCol: '#f3efe6',
      found: 6,
      courses: 6,
      seed: 505,
      front: (g) => {
        // the big double barn door with its cross braces
        const dx = cx - 40;
        g.fillStyle = '#3a2213';
        g.fillRect(dx - 3, b - 41, 40, 41);
        boards(
          g,
          [
            [dx, b],
            [dx + 34, b],
            [dx + 34, b - 38],
            [dx, b - 38],
          ],
          6,
          '#7a4a26',
          506,
        );
        g.strokeStyle = '#4a2c17';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(dx + 1, b - 37);
        g.lineTo(dx + 16, b - 1);
        g.moveTo(dx + 16, b - 37);
        g.lineTo(dx + 1, b - 1);
        g.moveTo(dx + 18, b - 37);
        g.lineTo(dx + 33, b - 1);
        g.moveTo(dx + 33, b - 37);
        g.lineTo(dx + 18, b - 1);
        g.stroke();
        g.fillStyle = '#3a2213';
        g.fillRect(dx + 16.4, b - 38, 1.6, 38);
        windowAt(g, cx + 14, b - 38, 14, 12, { shutters: '#5d3b25' });
        lantern(g, cx + 2, b - 40, 0.9);
        logEnds(g, cx - 85, b - 6, b - 48, 6, '#b2804e');
        logEnds(g, cx + 45, b - 6, b - 48, 6, '#a27046');
      },
    });
    crate(g, cx + 54, b, 14);
    crate(g, cx + 70, b, 12);
    crate(g, cx + 60, b - 14, 11);
    barrel(g, cx + 88, b, 13, 17);
    drift(g, cx - 84, cx - 46, b, 6, 14);
  });

  const cookhouse = makeSprite(176, 150, 88, 134, (g) => {
    const cx = 88;
    const b = 134;
    groundShadow(g, cx + 4, b, 82, 15);
    chimney(g, cx - 40, b - 128, 13, 60);
    gableHouse(g, {
      x: cx - 52,
      b,
      w: 84,
      h: 52,
      d: 22,
      rise: 32,
      wall: 'plaster',
      wallCol: '#efe2c8',
      roof: 'shingle',
      roofCol: '#c8582a',
      found: 14,
      courses: 6,
      seed: 606,
      front: (g) => {
        doorAt(g, cx - 34, b - 1, 20, 32, { arch: true, col: '#6a3a1c' });
        windowAt(g, cx - 4, b - 42, 22, 16);
        // a ladle sign in the gable
        g.fillStyle = '#e7dccb';
        g.beginPath();
        g.arc(cx - 10, b - 62, 7, 0, TAU);
        g.fill();
        g.strokeStyle = '#6a4a2c';
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(cx - 10, b - 66);
        g.lineTo(cx - 10, b - 58);
        g.stroke();
        g.fillStyle = '#6a4a2c';
        g.beginPath();
        g.arc(cx - 10, b - 57, 2.4, 0, TAU);
        g.fill();
        logEnds(g, cx - 53, b - 14, b - 52, 6, '#b8864f');
        logEnds(g, cx + 33, b - 14, b - 52, 6, '#a87848');
      },
    });
    // the stew pot over a fire on a tripod, right (steam rises from it)
    g.strokeStyle = '#3b3027';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(cx + 50, b);
    g.lineTo(cx + 62, b - 30);
    g.lineTo(cx + 74, b);
    g.moveTo(cx + 62, b - 30);
    g.lineTo(cx + 62, b - 22);
    g.stroke();
    const fire = g.createRadialGradient(cx + 62, b - 4, 1, cx + 62, b - 4, 9);
    fire.addColorStop(0, '#fff1b0');
    fire.addColorStop(0.5, '#ff9a36');
    fire.addColorStop(1, 'rgba(255,90,30,0)');
    g.fillStyle = fire;
    g.beginPath();
    g.arc(cx + 62, b - 6, 9, 0, TAU);
    g.fill();
    const pot = g.createLinearGradient(cx + 54, 0, cx + 70, 0);
    pot.addColorStop(0, '#5a6068');
    pot.addColorStop(1, '#1f2329');
    g.fillStyle = pot;
    g.beginPath();
    g.moveTo(cx + 53, b - 21);
    g.lineTo(cx + 71, b - 21);
    g.quadraticCurveTo(cx + 71, b - 8, cx + 62, b - 8);
    g.quadraticCurveTo(cx + 53, b - 8, cx + 53, b - 21);
    g.fill();
    g.fillStyle = '#c4703a';
    g.beginPath();
    g.ellipse(cx + 62, b - 21, 8.5, 2.4, 0, 0, TAU);
    g.fill();
    woodpile(g, cx + 36, b, 2, 4.4);
    drift(g, cx - 54, cx - 36, b, 5, 15);
  });

  const wagon = makeSprite(200, 150, 100, 136, (g) => {
    const cx = 100;
    const b = 136;
    groundShadow(g, cx + 2, b, 94, 16);
    gableHouse(g, {
      x: cx - 92,
      b,
      w: 92,
      h: 56,
      d: 26,
      rise: 40,
      wall: 'boards',
      wallCol: '#8a6bb4',
      roof: 'shingle',
      roofCol: '#4f6a86',
      trimCol: '#f3efe6',
      found: 6,
      seed: 707,
      front: (g) => {
        // the barn door, white braces on red
        const dx = cx - 66;
        g.fillStyle = '#3a1a12';
        g.fillRect(dx - 3, b - 45, 46, 45);
        boards(
          g,
          [
            [dx, b],
            [dx + 40, b],
            [dx + 40, b - 42],
            [dx, b - 42],
          ],
          7,
          '#7a2e22',
          708,
        );
        g.strokeStyle = '#efe6d8';
        g.lineWidth = 2.6;
        g.strokeRect(dx + 1, b - 41, 38, 40);
        g.beginPath();
        g.moveTo(dx + 1, b - 41);
        g.lineTo(dx + 39, b - 1);
        g.moveTo(dx + 39, b - 41);
        g.lineTo(dx + 1, b - 1);
        g.stroke();
        // the hayloft window
        windowAt(g, cx - 52, b - 78, 12, 12, { lit: false, frame: '#efe6d8', sill: false });
      },
    });
    // the covered wagon on runners, right
    const wx = cx + 6;
    const wb = b - 12;
    g.strokeStyle = '#4a2c17';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(wx - 4, b - 2);
    g.lineTo(wx + 86, b - 2);
    g.quadraticCurveTo(wx + 94, b - 2, wx + 92, b - 9);
    g.stroke();
    for (const lx of [wx + 6, wx + 34, wx + 62, wx + 82]) {
      g.beginPath();
      g.moveTo(lx, b - 2);
      g.lineTo(lx, wb);
      g.stroke();
    }
    boards(
      g,
      [
        [wx, wb],
        [wx + 86, wb],
        [wx + 86, wb - 14],
        [wx, wb - 14],
      ],
      9,
      '#9a6a3c',
      709,
    );
    const cover = g.createLinearGradient(0, wb - 52, 0, wb - 12);
    cover.addColorStop(0, '#f6efe0');
    cover.addColorStop(1, '#c8b896');
    g.fillStyle = cover;
    g.beginPath();
    g.moveTo(wx + 4, wb - 14);
    g.bezierCurveTo(wx + 4, wb - 58, wx + 82, wb - 58, wx + 82, wb - 14);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(120,96,60,0.5)';
    g.lineWidth = 1.2;
    for (const t of [0.25, 0.5, 0.75]) {
      const x = wx + 4 + 78 * t;
      g.beginPath();
      g.moveTo(x, wb - 14);
      g.quadraticCurveTo(x + (t - 0.5) * 12, wb - 40, x, wb - 47 + Math.abs(t - 0.5) * 18);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(wx + 14, wb - 44);
    g.bezierCurveTo(wx + 26, wb - 56, wx + 60, wb - 56, wx + 72, wb - 44);
    g.quadraticCurveTo(wx + 43, wb - 50, wx + 14, wb - 44);
    g.fill();
    barrel(g, wx + 94, b, 11, 15);
    drift(g, cx - 92, cx - 70, b, 6, 16);
  });

  const hall = makeSprite(184, 186, 92, 172, (g) => {
    const cx = 92;
    const b = 172;
    groundShadow(g, cx + 4, b, 86, 16);
    const h = gableHouse(g, {
      finial: false,
      x: cx - 66,
      b,
      w: 120,
      h: 64,
      d: 28,
      rise: 50,
      wall: 'boards',
      wallCol: '#5f97cf',
      roof: 'slate',
      roofCol: '#d9a63a',
      trimCol: '#f3efe6',
      found: 12,
      courses: 7,
      seed: 808,
      front: (g) => {
        doorAt(g, cx - 18, b - 1, 28, 42, { arch: true, open: true });
        windowAt(g, cx - 54, b - 50, 18, 18, { arch: true });
        windowAt(g, cx + 22, b - 50, 18, 18, { arch: true });
        windowAt(g, cx - 12, b - 82, 16, 14, { arch: true });
        logEnds(g, cx - 67, b - 12, b - 62, 7, '#b07e4c');
        logEnds(g, cx + 55, b - 12, b - 62, 7, '#a06e42');
        // a string of lights under the eaves
        g.strokeStyle = 'rgba(40,30,20,0.7)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(cx - 64, b - 60);
        g.quadraticCurveTo(cx - 34, b - 52, cx - 6, b - 60);
        g.quadraticCurveTo(cx + 24, b - 52, cx + 52, b - 60);
        g.stroke();
        const cols = ['#ffd25a', '#ff7a5a', '#7ad0ff', '#ffd25a', '#9cf08a', '#ff7a5a', '#ffd25a'];
        cols.forEach((c, k) => {
          const t = (k + 0.5) / cols.length;
          const x = cx - 64 + 116 * t;
          const y = b - 60 + Math.sin(t * Math.PI * 2) ** 2 * 7;
          g.fillStyle = c;
          g.beginPath();
          g.arc(x, y + 1.5, 1.8, 0, TAU);
          g.fill();
        });
      },
    });
    // the lantern tower on the ridge (its light breathes in the world layer)
    const tx = cx;
    const ty = h.apex[1] + 8;
    boards(
      g,
      [
        [tx - 8, ty],
        [tx + 8, ty],
        [tx + 8, b - 128],
        [tx - 8, b - 128],
      ],
      3,
      '#7a4e2c',
      809,
    );
    fillPath(
      g,
      [[tx + 8, ty], back([tx + 8, ty], 8), back([tx + 8, b - 128], 8), [tx + 8, b - 128]],
      '#4e301a',
    );
    const lg = g.createRadialGradient(tx, b - 138, 1, tx, b - 138, 8);
    lg.addColorStop(0, '#fff8d8');
    lg.addColorStop(1, '#ffb347');
    g.fillStyle = '#3a2213';
    g.fillRect(tx - 9, b - 147, 18, 18);
    g.fillStyle = lg;
    g.fillRect(tx - 6.5, b - 145, 13, 14);
    g.fillStyle = '#3a2213';
    g.fillRect(tx - 0.8, b - 145, 1.6, 14);
    g.fillStyle = '#3e4c63';
    g.beginPath();
    g.moveTo(tx - 13, b - 146);
    g.lineTo(tx, b - 166);
    g.lineTo(tx + 13, b - 146);
    g.closePath();
    g.fill();
    snowLip(g, [tx - 13, b - 146], [tx, b - 166], 2.2);
    snowLip(g, [tx, b - 166], [tx + 13, b - 146], 2.2);
    g.fillStyle = '#d6b25a';
    g.fillRect(tx - 0.8, b - 172, 1.6, 7);
    drift(g, cx - 66, cx - 22, b, 7, 17);
    drift(g, cx + 12, cx + 54, b, 6, 18);
  });

  const petlodge = makeSprite(188, 140, 94, 128, (g) => {
    const cx = 94;
    const b = 128;
    groundShadow(g, cx, b, 88, 15);
    gableHouse(g, {
      x: cx - 74,
      b,
      w: 96,
      h: 46,
      d: 24,
      rise: 34,
      over: 8,
      wall: 'boards',
      wallCol: '#da7a62',
      roof: 'thatch',
      roofCol: '#e0b25a',
      trimCol: '#f3efe6',
      found: 6,
      courses: 6,
      seed: 909,
      front: (g) => {
        doorAt(g, cx - 54, b - 1, 22, 30, { arch: true, col: '#6a3f1e' });
        windowAt(g, cx - 18, b - 38, 16, 13);
        // a round window in the gable
        g.fillStyle = '#3a2213';
        g.beginPath();
        g.arc(cx - 26, b - 64, 7, 0, TAU);
        g.fill();
        g.fillStyle = '#ffd27a';
        g.beginPath();
        g.arc(cx - 26, b - 64, 5, 0, TAU);
        g.fill();
        logEnds(g, cx - 75, b - 6, b - 46, 6, '#b8885a');
        logEnds(g, cx + 21, b - 6, b - 46, 6, '#a8784c');
      },
    });
    // the paw sign on its post
    g.fillStyle = '#5a3c26';
    g.fillRect(cx + 42, b - 66, 4, 66);
    g.fillStyle = '#ece0c8';
    g.beginPath();
    g.roundRect(cx + 30, b - 82, 28, 22, 4);
    g.fill();
    g.strokeStyle = '#7a5434';
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = '#6a4628';
    g.beginPath();
    g.ellipse(cx + 44, b - 68, 5, 4, 0, 0, TAU);
    g.fill();
    for (const [x, y] of [
      [-6, -76],
      [-2, -79],
      [2, -79],
      [6, -76],
    ] as const) {
      g.beginPath();
      g.arc(cx + 44 + x, b + y, 1.9, 0, TAU);
      g.fill();
    }
    snowLip(g, [cx + 30, b - 82], [cx + 58, b - 82], 2);
    // a kennel, a food bowl and hay
    gableHouse(g, {
      finial: false,
      x: cx + 54,
      b,
      w: 26,
      h: 16,
      d: 10,
      rise: 12,
      over: 2,
      wall: 'plaster',
      wallCol: '#f1e4c6',
      roof: 'shingle',
      roofCol: '#c8402e',
      trimCol: '#f3efe6',
      seed: 910,
      icicles: false,
      front: (g) => {
        g.fillStyle = '#2a1a10';
        g.beginPath();
        g.moveTo(cx + 61, b);
        g.lineTo(cx + 61, b - 7);
        g.arc(cx + 67, b - 7, 6, Math.PI, 0);
        g.lineTo(cx + 73, b);
        g.closePath();
        g.fill();
      },
    });
    g.fillStyle = '#3f6fa8';
    g.beginPath();
    g.ellipse(cx + 32, b - 4, 8, 3.4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c4452e';
    g.beginPath();
    g.ellipse(cx + 32, b - 6, 5.5, 2, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#e6c46a';
    g.beginPath();
    g.moveTo(cx - 90, b);
    g.lineTo(cx - 86, b - 14);
    g.lineTo(cx - 80, b - 9);
    g.lineTo(cx - 75, b - 17);
    g.lineTo(cx - 70, b);
    g.closePath();
    g.fill();
    drift(g, cx - 30, cx + 20, b, 5, 19);
  });

  const fishhut = makeSprite(130, 110, 65, 96, (g) => {
    const cx = 65;
    const b = 96;
    groundShadow(g, cx, b, 60, 12);
    // the ice hole, right
    g.fillStyle = '#dfeaf4';
    g.beginPath();
    g.ellipse(cx + 34, b - 6, 22, 8, 0, 0, TAU);
    g.fill();
    const water = g.createRadialGradient(cx + 34, b - 6, 2, cx + 34, b - 6, 16);
    water.addColorStop(0, '#0e3552');
    water.addColorStop(1, '#2a6a92');
    g.fillStyle = water;
    g.beginPath();
    g.ellipse(cx + 34, b - 6, 15, 5, 0, 0, TAU);
    g.fill();
    gableHouse(g, {
      x: cx - 42,
      b,
      w: 54,
      h: 34,
      d: 18,
      rise: 24,
      wall: 'boards',
      wallCol: '#2aa0aa',
      roof: 'shingle',
      roofCol: '#c8402e',
      trimCol: '#f3efe6',
      found: 4,
      seed: 1010,
      front: (g) => {
        doorAt(g, cx - 26, b - 1, 14, 22);
        windowAt(g, cx - 6, b - 26, 10, 9);
      },
    });
    // the rod bent over the hole, a float in the water
    g.strokeStyle = '#6a4628';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + 8, b - 2);
    g.quadraticCurveTo(cx + 30, b - 46, cx + 48, b - 38);
    g.stroke();
    g.strokeStyle = 'rgba(230,240,250,0.8)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(cx + 48, b - 38);
    g.lineTo(cx + 38, b - 7);
    g.stroke();
    g.fillStyle = '#ff5a3a';
    g.beginPath();
    g.arc(cx + 38, b - 7, 1.8, 0, TAU);
    g.fill();
    barrel(g, cx - 50, b, 10, 13);
  });

  const lab = makeSprite(180, 160, 90, 146, (g) => {
    const cx = 90;
    const b = 146;
    groundShadow(g, cx + 4, b, 84, 16);
    const x = cx - 60;
    const w = 112;
    const top = b - 72;
    const d = 24;
    const front: Quad = [
      [x, b],
      [x + w, b],
      [x + w, top],
      [x, top],
    ];
    const side: Quad = [[x + w, b], back([x + w, b], d), back([x + w, top], d), [x + w, top]];
    stones(g, side, 9, '#7d8894', 1101);
    fillPath(g, side, 'rgba(16,24,44,0.32)');
    stones(g, front, 9, '#98a3ae', 1102);
    // the flat roof and its parapet
    fillPath(
      g,
      [[x - 3, top], [x + w + 3, top], back([x + w + 3, top], d), back([x - 3, top], d)],
      '#c9d2db',
    );
    fillPath(
      g,
      [
        [x - 3, top],
        [x + w + 3, top],
        [x + w + 3, top + 5],
        [x - 3, top + 5],
      ],
      '#6f7a86',
    );
    snowLip(g, [x - 3, top], [x + w + 3, top], 3);
    // the metal chimney (smoke leaves its top)
    const cg = g.createLinearGradient(cx + 44, 0, cx + 58, 0);
    cg.addColorStop(0, '#a7b1bc');
    cg.addColorStop(1, '#4a535e');
    g.fillStyle = cg;
    g.fillRect(cx + 45, b - 122, 12, 50);
    g.fillStyle = '#3b434d';
    g.fillRect(cx + 43, b - 126, 16, 5);
    snowLip(g, [cx + 43, b - 126], [cx + 59, b - 126], 2.2);
    // the glass dome on its drum, ribs and a cold inner light
    g.fillStyle = '#6f7a86';
    g.fillRect(cx - 40, b - 82, 80, 8);
    const dome = g.createRadialGradient(cx - 12, b - 104, 4, cx, b - 82, 42);
    dome.addColorStop(0, '#effcff');
    dome.addColorStop(0.35, '#a8e6ff');
    dome.addColorStop(1, '#3f8fc0');
    g.fillStyle = dome;
    g.beginPath();
    g.arc(cx, b - 82, 38, Math.PI, 0);
    g.closePath();
    g.fill();
    g.strokeStyle = '#c27a42';
    g.lineWidth = 2;
    for (const a of [0.18, 0.36, 0.5, 0.64, 0.82]) {
      g.beginPath();
      g.ellipse(cx, b - 82, Math.abs(Math.cos(a * Math.PI)) * 38, 38, 0, Math.PI, 0);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(cx, b - 98, 33, 6, 0, Math.PI, 0);
    g.stroke();
    g.beginPath();
    g.arc(cx, b - 82, 38, Math.PI, 0);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(cx - 18, b - 102, 6, 12, 0.5, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(cx - 16, b - 116);
    g.quadraticCurveTo(cx, b - 124, cx + 16, b - 116);
    g.quadraticCurveTo(cx, b - 118, cx - 16, b - 116);
    g.fill();
    // a cold-lit door and windows
    windowAt(g, cx - 48, b - 56, 16, 18, { arch: true, lit: false, frame: '#5f6a76' });
    windowAt(g, cx + 30, b - 56, 16, 18, { arch: true, lit: false, frame: '#5f6a76' });
    const door = g.createLinearGradient(0, b - 44, 0, b);
    door.addColorStop(0, '#d8f6ff');
    door.addColorStop(1, '#5fb8e6');
    g.fillStyle = '#4a5562';
    g.beginPath();
    g.moveTo(cx - 17, b);
    g.lineTo(cx - 17, b - 30);
    g.arc(cx, b - 30, 17, Math.PI, 0);
    g.lineTo(cx + 17, b);
    g.closePath();
    g.fill();
    g.fillStyle = door;
    g.beginPath();
    g.moveTo(cx - 13, b);
    g.lineTo(cx - 13, b - 30);
    g.arc(cx, b - 30, 13, Math.PI, 0);
    g.lineTo(cx + 13, b);
    g.closePath();
    g.fill();
    drift(g, x, cx - 20, b, 6, 21);
    drift(g, cx + 20, x + w, b, 6, 22);
  });

  const herohall = makeSprite(196, 176, 98, 162, (g) => {
    const cx = 98;
    const b = 162;
    groundShadow(g, cx + 4, b, 92, 16);
    // stone steps
    for (let k = 0; k < 3; k++) {
      const y = b - k * 5;
      const x0 = cx - 82 + k * 6;
      const w = 156 - k * 12;
      fillPath(
        g,
        [[x0, y], [x0 + w, y], back([x0 + w, y], 30 - k * 4), back([x0, y], 30 - k * 4)],
        k % 2 ? '#c7cfd8' : '#d8dee5',
      );
      g.fillStyle = '#8d97a3';
      g.fillRect(x0, y, w, 5);
      snowLip(g, back([x0, y], 30 - k * 4), back([x0 + w, y], 30 - k * 4), 1.6);
    }
    const hb = b - 15;
    gableHouse(g, {
      finial: false,
      x: cx - 64,
      b: hb,
      w: 120,
      h: 68,
      d: 26,
      rise: 36,
      over: 8,
      wall: 'stone',
      wallCol: '#c3cad2',
      roof: 'slate',
      roofCol: '#3048a8',
      seed: 1201,
      icicles: true,
      front: (g) => {
        // the door, deep in the wall
        doorAt(g, cx - 18, hb, 32, 46, { arch: true, open: true });
        // banners between the columns
        for (const x of [cx - 40, cx + 24]) {
          const bg = g.createLinearGradient(x - 7, 0, x + 7, 0);
          bg.addColorStop(0, '#3b6fb8');
          bg.addColorStop(1, '#1f4380');
          g.fillStyle = bg;
          g.beginPath();
          g.moveTo(x - 7, hb - 62);
          g.lineTo(x + 7, hb - 62);
          g.lineTo(x + 7, hb - 24);
          g.lineTo(x, hb - 30);
          g.lineTo(x - 7, hb - 24);
          g.closePath();
          g.fill();
          g.fillStyle = '#ffd25a';
          g.beginPath();
          g.arc(x, hb - 48, 3.4, 0, TAU);
          g.fill();
          g.fillRect(x - 8, hb - 64, 16, 2);
        }
        // columns across the front
        for (const x of [cx - 60, cx - 30, cx + 12, cx + 42]) {
          const col = g.createLinearGradient(x, 0, x + 12, 0);
          col.addColorStop(0, '#ffffff');
          col.addColorStop(0.4, '#e3e8ee');
          col.addColorStop(1, '#9aa5b2');
          g.fillStyle = col;
          g.fillRect(x, hb - 64, 12, 62);
          g.strokeStyle = 'rgba(120,132,148,0.45)';
          g.lineWidth = 0.7;
          for (const fx of [3, 6, 9]) {
            g.beginPath();
            g.moveTo(x + fx, hb - 62);
            g.lineTo(x + fx, hb - 4);
            g.stroke();
          }
          g.fillStyle = '#b6bfca';
          g.fillRect(x - 2, hb - 68, 16, 5);
          g.fillRect(x - 2, hb - 5, 16, 5);
        }
        // a gold star crest in the pediment
        g.fillStyle = '#ffd25a';
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rad = k % 2 ? 4.6 : 10;
          g.lineTo(cx - 4 + Math.cos(a) * rad, hb - 84 + Math.sin(a) * rad);
        }
        g.closePath();
        g.fill();
      },
    });
    // a statue on the roof top
    const sx = cx - 4;
    const sy = hb - 104;
    g.fillStyle = '#b6bfca';
    g.fillRect(sx - 7, sy - 4, 14, 6);
    const st = g.createLinearGradient(sx - 5, 0, sx + 5, 0);
    st.addColorStop(0, '#f2f5f8');
    st.addColorStop(1, '#8e99a6');
    g.fillStyle = st;
    g.beginPath();
    g.moveTo(sx - 5, sy - 4);
    g.lineTo(sx - 3, sy - 22);
    g.lineTo(sx + 3, sy - 22);
    g.lineTo(sx + 5, sy - 4);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(sx, sy - 26, 4.6, 0, TAU);
    g.fill();
    g.strokeStyle = '#d6dde4';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(sx + 3, sy - 18);
    g.lineTo(sx + 9, sy - 30);
    g.stroke();
  });

  const shelter = makeSprite(170, 130, 85, 116, (g) => {
    const cx = 85;
    const b = 116;
    groundShadow(g, cx + 4, b, 78, 15);
    // a felt yurt: a lattice wall under a domed roof, lit from the left
    const R = 64;
    const wallTop = b - 34;
    const wg = g.createLinearGradient(cx - R, 0, cx + R, 0);
    wg.addColorStop(0, '#e8d9b8');
    wg.addColorStop(0.45, '#d4c09a');
    wg.addColorStop(1, '#8a7756');
    g.fillStyle = wg;
    g.beginPath();
    g.moveTo(cx - R, b - 4);
    g.lineTo(cx - R, wallTop);
    g.ellipse(cx, wallTop, R, 12, 0, Math.PI, 0, true);
    g.lineTo(cx + R, b - 4);
    g.ellipse(cx, b - 4, R, 12, 0, 0, Math.PI);
    g.closePath();
    g.fill();
    // red bands round the wall
    g.strokeStyle = '#a8443a';
    g.lineWidth = 2.4;
    for (const y of [wallTop + 8, b - 10]) {
      g.beginPath();
      g.ellipse(cx, y, R, 12, 0, 0.05, Math.PI - 0.05);
      g.stroke();
    }
    // the dome
    const dg = g.createRadialGradient(cx - 26, b - 84, 6, cx, b - 50, 80);
    dg.addColorStop(0, '#f6ecd6');
    dg.addColorStop(0.5, '#d8c49e');
    dg.addColorStop(1, '#7d6a4c');
    g.fillStyle = dg;
    g.beginPath();
    g.moveTo(cx - R - 3, wallTop + 2);
    g.bezierCurveTo(cx - R + 4, b - 92, cx + R - 4, b - 92, cx + R + 3, wallTop + 2);
    g.ellipse(cx, wallTop + 2, R + 3, 12, 0, 0, Math.PI);
    g.closePath();
    g.fill();
    // roof ribs
    g.strokeStyle = 'rgba(110,86,52,0.4)';
    g.lineWidth = 1.2;
    for (let k = -3; k <= 3; k++) {
      const x = cx + k * 19;
      g.beginPath();
      g.moveTo(cx + k * 3, b - 96);
      g.quadraticCurveTo(cx + k * 14, b - 80, x, wallTop + 10 - Math.abs(k) * 1.5);
      g.stroke();
    }
    // snow on the dome
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(cx - 46, b - 74);
    g.bezierCurveTo(cx - 30, b - 98, cx + 30, b - 98, cx + 46, b - 74);
    g.bezierCurveTo(cx + 26, b - 82, cx + 8, b - 76, cx - 4, b - 80);
    g.bezierCurveTo(cx - 20, b - 84, cx - 34, b - 76, cx - 46, b - 74);
    g.fill();
    // the crown ring and poles (the flag flies from the left pole)
    g.fillStyle = '#5a3c26';
    g.beginPath();
    g.ellipse(cx, b - 94, 10, 3.4, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#6a4628';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(cx - 4, b - 94);
    g.lineTo(cx - 8, b - 102);
    g.moveTo(cx + 4, b - 94);
    g.lineTo(cx + 8, b - 102);
    g.stroke();
    // the carved door
    g.fillStyle = '#6a3a1e';
    g.fillRect(cx - 14, b - 40, 28, 38);
    boards(
      g,
      [
        [cx - 11, b - 3],
        [cx + 11, b - 3],
        [cx + 11, b - 37],
        [cx - 11, b - 37],
      ],
      3,
      '#c4452e',
      1301,
    );
    g.strokeStyle = '#ffd25a';
    g.lineWidth = 1.2;
    g.strokeRect(cx - 8, b - 33, 16, 26);
    g.beginPath();
    g.moveTo(cx, b - 30);
    g.lineTo(cx - 5, b - 20);
    g.lineTo(cx, b - 10);
    g.lineTo(cx + 5, b - 20);
    g.closePath();
    g.stroke();
    lantern(g, cx + 22, b - 40, 0.85);
    woodpile(g, cx + 42, b - 2, 3, 4.2);
    drift(g, cx - 64, cx - 18, b - 2, 6, 23);
  });

  const infirmary = makeSprite(170, 132, 85, 118, (g) => {
    const cx = 85;
    const b = 118;
    groundShadow(g, cx + 4, b, 80, 15);
    const apex = ridgeTent(g, {
      x: cx - 66,
      b,
      w: 112,
      h: 82,
      d: 30,
      col: '#eef2f6',
      trim: '#d0453a',
      wall: 22,
    });
    // the door flap, rolled up
    g.fillStyle = '#3a4a5c';
    g.beginPath();
    g.moveTo(cx - 24, b);
    g.lineTo(cx - 10, b - 44);
    g.lineTo(cx + 4, b);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,200,110,0.6)';
    g.beginPath();
    g.moveTo(cx - 18, b);
    g.lineTo(cx - 10, b - 30);
    g.lineTo(cx - 2, b);
    g.closePath();
    g.fill();
    g.fillStyle = '#e2e8ee';
    g.beginPath();
    g.ellipse(cx - 10, b - 44, 9, 3, 0, 0, TAU);
    g.fill();
    // the heart sign
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx - 10, b - 58, 9, 0, TAU);
    g.fill();
    g.fillStyle = '#e8553e';
    g.beginPath();
    g.moveTo(cx - 10, b - 52);
    g.bezierCurveTo(cx - 19, b - 58, cx - 15, b - 66, cx - 10, b - 61);
    g.bezierCurveTo(cx - 5, b - 66, cx - 1, b - 58, cx - 10, b - 52);
    g.fill();
    // the flag pole on the apex
    g.fillStyle = '#5a3c26';
    g.fillRect(apex[0] - 1, apex[1] - 20, 2, 20);
    g.fillStyle = '#3fb8ea';
    g.beginPath();
    g.moveTo(apex[0] + 1, apex[1] - 20);
    g.lineTo(apex[0] + 14, apex[1] - 16);
    g.lineTo(apex[0] + 1, apex[1] - 12);
    g.closePath();
    g.fill();
    rope(g, [cx - 66, b - 22], [cx - 80, b - 2]);
    rope(g, [cx + 46, b - 22], [cx + 76, b - 6]);
    crate(g, cx + 50, b, 12, '#a8c0d4');
    drift(g, cx - 66, cx - 26, b, 5, 24);
  });

  const medtent = makeSprite(184, 136, 92, 124, (g) => {
    const cx = 92;
    const b = 124;
    groundShadow(g, cx + 2, b, 86, 15);
    ridgeTent(g, { x: cx - 74, b, w: 120, h: 84, d: 30, col: '#f4f7fa', trim: '#2f9a8f', wall: 12 });
    // the open flap and a warm lamp inside
    const inner = g.createLinearGradient(0, b - 54, 0, b);
    inner.addColorStop(0, '#6a4a2a');
    inner.addColorStop(1, '#2e1c10');
    g.fillStyle = inner;
    g.beginPath();
    g.moveTo(cx - 32, b);
    g.lineTo(cx - 14, b - 56);
    g.lineTo(cx + 4, b);
    g.closePath();
    g.fill();
    const lamp = g.createRadialGradient(cx - 14, b - 20, 0, cx - 14, b - 20, 12);
    lamp.addColorStop(0, '#ffe6a8');
    lamp.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = lamp;
    g.beginPath();
    g.arc(cx - 14, b - 20, 12, 0, TAU);
    g.fill();
    // a heart-and-leaf sign over the door
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx - 14, b - 66, 9.5, 0, TAU);
    g.fill();
    g.strokeStyle = '#2f9a8f';
    g.lineWidth = 1.6;
    g.stroke();
    g.fillStyle = '#2f9a8f';
    g.beginPath();
    g.moveTo(cx - 14, b - 60);
    g.bezierCurveTo(cx - 23, b - 66, cx - 20, b - 74, cx - 14, b - 69);
    g.bezierCurveTo(cx - 8, b - 74, cx - 5, b - 66, cx - 14, b - 60);
    g.fill();
    rope(g, [cx - 74, b - 12], [cx - 88, b - 2]);
    rope(g, [cx + 46, b - 12], [cx + 86, b - 6]);
    // a cot with a blanket, and a herb pot
    g.fillStyle = '#7a5434';
    g.fillRect(cx + 50, b - 14, 32, 4);
    g.fillRect(cx + 52, b - 10, 3, 9);
    g.fillRect(cx + 77, b - 10, 3, 9);
    const bl = g.createLinearGradient(0, b - 21, 0, b - 13);
    bl.addColorStop(0, '#7ab0dc');
    bl.addColorStop(1, '#3d6fa0');
    g.fillStyle = bl;
    g.beginPath();
    g.roundRect(cx + 52, b - 21, 26, 7.5, 3);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(cx + 52, b - 22, 9, 6, 2.5);
    g.fill();
    g.fillStyle = '#8a5a36';
    g.beginPath();
    g.moveTo(cx - 80, b);
    g.lineTo(cx - 84, b - 14);
    g.lineTo(cx - 64, b - 14);
    g.lineTo(cx - 68, b);
    g.closePath();
    g.fill();
    g.fillStyle = '#5fbf6a';
    for (const [x, y, a] of [
      [-78, -20, -0.4],
      [-73, -24, 0],
      [-68, -19, 0.4],
    ] as const) {
      g.beginPath();
      g.ellipse(cx + x, b + y, 3.6, 7, a, 0, TAU);
      g.fill();
    }
  });

  const coalshed = makeSprite(176, 146, 88, 132, (g) => {
    const cx = 88;
    const b = 132;
    groundShadow(g, cx + 4, b, 82, 15);
    const x = cx - 74;
    const w = 128;
    const d = 30;
    // the back wall and the right wall, boards in shade
    const bw: Quad = [back([x, b], d), back([x + w, b], d), back([x + w, b - 56], d), back([x, b - 70], d)];
    boards(g, bw, 14, '#6a4628', 1401);
    fillPath(g, bw, 'rgba(16,24,44,0.42)');
    const rw: Quad = [[x + w, b], back([x + w, b], d), back([x + w, b - 56], d), [x + w, b - 56]];
    boards(g, rw, 4, '#7a5230', 1402);
    fillPath(g, rw, 'rgba(16,24,44,0.3)');
    // the coal heap inside, glossy lumps
    const heap = g.createLinearGradient(0, b - 40, 0, b);
    heap.addColorStop(0, '#3a3f48');
    heap.addColorStop(1, '#16191e');
    g.fillStyle = heap;
    g.beginPath();
    g.moveTo(x + 6, b);
    g.quadraticCurveTo(x + 30, b - 46, x + 66, b - 40);
    g.quadraticCurveTo(x + 100, b - 34, x + w - 6, b);
    g.closePath();
    g.fill();
    for (let k = 0; k < 26; k++) {
      const u = (k * 37) % 100;
      const v = (k * 53) % 100;
      const lx = x + 14 + u * 1.0;
      const ly = b - 4 - (v / 100) * (34 - Math.abs(u - 50) * 0.5);
      g.fillStyle = '#2a2e35';
      g.beginPath();
      g.arc(lx, ly, 3.6, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(190,210,230,0.55)';
      g.beginPath();
      g.arc(lx - 1.2, ly - 1.2, 1, 0, TAU);
      g.fill();
    }
    // posts and the slanted metal roof
    post(g, x + 3, b, b - 70, 6, '#6a4628');
    post(g, x + w - 3, b, b - 56, 6, '#6a4628');
    const rf: Quad = [
      [x - 8, b - 72],
      [x + w + 8, b - 58],
      back([x + w + 8, b - 58], d + 4),
      back([x - 8, b - 72], d + 4),
    ];
    roofPlane(g, rf, 'metal', '#62788f', 3, 1403, 0.05);
    roofSnow(g, rf, 0.45, 1404);
    trim(g, rf[0], rf[1], 3, '#3b4654');
    snowLip(g, rf[0], rf[1], 2.6);
    icicles(g, [x - 8, b - 69], [x + w + 8, b - 55], 9, 8, 1405);
    // the cart and a shovel
    const kx = cx + 20;
    const cg = g.createLinearGradient(0, b - 26, 0, b - 8);
    cg.addColorStop(0, '#8792a0');
    cg.addColorStop(1, '#3d4550');
    g.fillStyle = cg;
    g.beginPath();
    g.moveTo(kx, b - 26);
    g.lineTo(kx + 40, b - 26);
    g.lineTo(kx + 35, b - 9);
    g.lineTo(kx + 5, b - 9);
    g.closePath();
    g.fill();
    g.fillStyle = '#20242a';
    g.beginPath();
    g.ellipse(kx + 20, b - 26, 19, 4, 0, Math.PI, 0);
    g.fill();
    for (const wx of [kx + 10, kx + 30]) {
      g.fillStyle = '#1e2126';
      g.beginPath();
      g.arc(wx, b - 6, 5, 0, TAU);
      g.fill();
      g.fillStyle = '#8792a0';
      g.beginPath();
      g.arc(wx, b - 6, 1.8, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#7a5232';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x - 6, b - 2);
    g.lineTo(x + 2, b - 44);
    g.stroke();
    g.fillStyle = '#8792a0';
    g.beginPath();
    g.moveTo(x - 10, b - 2);
    g.lineTo(x - 2, b - 2);
    g.lineTo(x - 4, b - 12);
    g.lineTo(x - 9, b - 12);
    g.closePath();
    g.fill();
  });

  const tower = makeSprite(110, 176, 55, 164, (g) => {
    const cx = 55;
    const b = 164;
    groundShadow(g, cx + 2, b, 40, 10);
    // four legs (the back two in shade), cross braces
    const legs = (x0: number, x1: number, dark: boolean) => {
      beam(g, [x0, b - 2], [x1, b - 96], 5, dark ? '#4e3420' : '#7a5232');
    };
    legs(cx - 18, cx - 10, true);
    legs(cx + 30, cx + 24, true);
    beam(g, [cx - 14, b - 50], [cx + 26, b - 72], 2.6, '#5a3c26');
    beam(g, [cx - 12, b - 72], [cx + 26, b - 50], 2.6, '#5a3c26');
    legs(cx - 30, cx - 18, false);
    legs(cx + 22, cx + 14, false);
    beam(g, [cx - 28, b - 20], [cx + 20, b - 50], 3, '#6a4628');
    beam(g, [cx - 26, b - 50], [cx + 22, b - 20], 3, '#6a4628');
    beam(g, [cx - 22, b - 70], [cx + 16, b - 88], 3, '#6a4628');
    beam(g, [cx - 20, b - 88], [cx + 16, b - 70], 3, '#6a4628');
    // the platform and its rail
    deck(g, cx - 34, b - 104, 64, 16, 6, '#8a603c');
    for (const x of [cx - 32, cx + 26]) post(g, x, b - 104, b - 126, 4, '#6a4628');
    g.fillStyle = '#6a4628';
    g.fillRect(cx - 34, b - 116, 64, 3);
    // the fire basket (the flame burns above it)
    g.fillStyle = '#2b2d31';
    g.beginPath();
    g.moveTo(cx - 13, b - 112);
    g.lineTo(cx + 13, b - 112);
    g.lineTo(cx + 8, b - 102);
    g.lineTo(cx - 8, b - 102);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff9a3a';
    g.fillRect(cx - 10, b - 113, 20, 2);
    // the pointed roof
    pyramidRoof(g, cx - 40, cx + 34, b - 124, b - 152, 14, '#b8432c');
  });

  const outpost = makeSprite(176, 186, 88, 172, (g) => {
    const cx = 88;
    const b = 172;
    groundShadow(g, cx, b, 80, 13);
    // a small tent and a map table at the foot
    ridgeTent(g, { x: cx - 80, b, w: 34, h: 28, d: 14, col: '#e8dcc6', trim: '#a8443a' });
    // the legs and braces
    beam(g, [cx - 26, b - 2], [cx - 14, b - 112], 4.4, '#4e3420');
    beam(g, [cx + 32, b - 2], [cx + 22, b - 112], 4.4, '#4e3420');
    beam(g, [cx - 34, b - 2], [cx - 20, b - 112], 5.4, '#7a5232');
    beam(g, [cx + 26, b - 2], [cx + 16, b - 112], 5.4, '#7a5232');
    beam(g, [cx - 32, b - 22], [cx + 24, b - 72], 2.6, '#6a4628');
    beam(g, [cx + 24, b - 22], [cx - 28, b - 72], 2.6, '#6a4628');
    beam(g, [cx - 27, b - 72], [cx + 19, b - 108], 2.6, '#6a4628');
    beam(g, [cx + 19, b - 72], [cx - 23, b - 108], 2.6, '#6a4628');
    deck(g, cx - 34, b - 122, 64, 14, 5, '#8a603c');
    // the lookout hut and its pointed roof (the flag flies from the top)
    const hx = cx - 22;
    boards(
      g,
      [
        [hx, b - 122],
        [hx + 40, b - 122],
        [hx + 40, b - 148],
        [hx, b - 148],
      ],
      6,
      '#7a5232',
      1501,
    );
    fillPath(
      g,
      [[hx + 40, b - 122], back([hx + 40, b - 122], 12), back([hx + 40, b - 148], 12), [hx + 40, b - 148]],
      '#4e3420',
    );
    g.fillStyle = '#20160e';
    g.fillRect(hx + 6, b - 144, 28, 12);
    windowAt(g, hx + 9, b - 143, 22, 9, { sill: false, panes: 0 });
    pyramidRoof(g, hx - 8, hx + 48, b - 146, b - 168, 12, '#2e7f8e');
    // a brass spyglass out of the window
    g.strokeStyle = '#c9a24a';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + 6, b - 136);
    g.lineTo(cx + 34, b - 144);
    g.stroke();
    g.fillStyle = '#f0d27a';
    g.beginPath();
    g.arc(cx + 35, b - 144, 3, 0, TAU);
    g.fill();
    g.fillStyle = '#7a5434';
    g.fillRect(cx + 42, b - 18, 30, 4);
    g.fillRect(cx + 44, b - 14, 3, 12);
    g.fillRect(cx + 67, b - 14, 3, 12);
    g.fillStyle = '#e8dcc6';
    g.save();
    g.translate(cx + 57, b - 22);
    g.rotate(-0.08);
    g.fillRect(-12, -4, 24, 6);
    g.restore();
    g.strokeStyle = '#c4452e';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx + 48, b - 24);
    g.lineTo(cx + 54, b - 21);
    g.lineTo(cx + 62, b - 25);
    g.stroke();
  });

  const palisade = makeSprite(204, 146, 102, 132, (g) => {
    const cx = 102;
    const b = 132;
    groundShadow(g, cx, b, 96, 14);
    // sharpened logs either side of the gate, each round and snow-capped
    const run = (x0: number, n: number, seed: number) => {
      for (let k = 0; k < n; k++) {
        const x = x0 + k * 11 + 5;
        const hgt = 56 + ((k * 7 + seed) % 3) * 4;
        post(g, x, b - 2, b - hgt, 10, '#86592f');
        const tip = g.createLinearGradient(x - 5, 0, x + 5, 0);
        tip.addColorStop(0, '#e8c08a');
        tip.addColorStop(1, '#8a5a30');
        g.fillStyle = tip;
        g.beginPath();
        g.moveTo(x - 5, b - hgt);
        g.lineTo(x, b - hgt - 11);
        g.lineTo(x + 5, b - hgt);
        g.closePath();
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(x - 3.4, b - hgt - 3.6);
        g.lineTo(x, b - hgt - 10.5);
        g.lineTo(x + 2.2, b - hgt - 5.8);
        g.quadraticCurveTo(x, b - hgt - 4.6, x - 3.4, b - hgt - 3.6);
        g.fill();
      }
      for (const y of [b - 40, b - 20]) beam(g, [x0, y], [x0 + n * 11, y], 3.6, '#4a2f1c');
    };
    run(cx - 96, 6, 1);
    run(cx + 32, 6, 2);
    // the gate towers with little roofs and torches
    for (const x of [cx - 34, cx + 20]) {
      post(g, x + 7, b - 2, b - 96, 14, '#7a5232');
      g.fillStyle = '#4a2f1c';
      g.fillRect(x - 2, b - 98, 18, 4);
      pyramidRoof(g, x - 4, x + 18, b - 98, b - 112, 6, '#b8432c');
    }
    // the gate: two plank doors under a beam, iron bands
    beam(g, [cx - 24, b - 82], [cx + 24, b - 82], 6, '#5a3c26');
    boards(
      g,
      [
        [cx - 20, b - 2],
        [cx + 20, b - 2],
        [cx + 20, b - 76],
        [cx - 20, b - 76],
      ],
      8,
      '#8a603c',
      1601,
    );
    g.fillStyle = '#2a1a10';
    g.fillRect(cx - 0.8, b - 76, 1.6, 74);
    for (const y of [b - 58, b - 24]) {
      const ib = g.createLinearGradient(0, y - 2, 0, y + 2);
      ib.addColorStop(0, '#b8c2cc');
      ib.addColorStop(1, '#5a646e');
      g.fillStyle = ib;
      g.fillRect(cx - 19, y - 2, 38, 4);
      g.fillStyle = '#3b434d';
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.arc(cx - 15 + k * 7.5, y, 1, 0, TAU);
        g.fill();
      }
    }
    for (const x of [cx - 27, cx + 27]) {
      g.fillStyle = '#3a2414';
      g.fillRect(x - 1.5, b - 80, 3, 12);
      const fl = g.createRadialGradient(x, b - 84, 1, x, b - 84, 7);
      fl.addColorStop(0, '#fff1c2');
      fl.addColorStop(0.5, '#ff9a3a');
      fl.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = fl;
      g.beginPath();
      g.arc(x, b - 84, 7, 0, TAU);
      g.fill();
    }
    drift(g, cx - 96, cx - 40, b - 2, 6, 25);
    drift(g, cx + 32, cx + 96, b - 2, 6, 26);
  });

  const yard = makeSprite(184, 150, 92, 136, (g) => {
    // A training ground: a stone-rimmed sand arena, an armoury under a red roof with painted
    // shields, a banner pole with bunting, an archery target and two braziers. The soldiers, the
    // dummy they strike, the arrows and the fire are drawn live (render/world/yard.ts).
    const cx = 92;
    const b = 136;
    const ay = b - 20; // the arena's centre
    groundShadow(g, cx, b - 14, 90, 26, 0.24);

    // ---- behind the arena: the armoury (left)
    const x0 = cx - 84;
    const x1 = cx - 36;
    const wallQ: Quad = [
      [x0, b - 40],
      [x1, b - 40],
      [x1, b - 76],
      [x0, b - 76],
    ];
    boards(g, wallQ, 7, '#4e3422', 1811);
    fillPath(g, wallQ, 'rgba(10,14,24,0.28)');
    for (const x of [x0, x1]) post(g, x, b - 38, b - 80, 5, '#6e4a2c');
    // painted shields on the wall: blue, red, green, each with a gold rim and boss
    const shield = (x: number, y: number, r: number, col: string, mark: string) => {
      const sg = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r);
      sg.addColorStop(0, shade(col, 0.3));
      sg.addColorStop(1, shade(col, -0.25));
      g.fillStyle = sg;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.strokeStyle = '#e8c25a';
      g.lineWidth = 1.6;
      g.stroke();
      g.fillStyle = mark;
      g.fillRect(x - 0.9, y - r + 1.5, 1.8, r * 2 - 3);
      g.fillRect(x - r + 1.5, y - 0.9, r * 2 - 3, 1.8);
      const bs = g.createRadialGradient(x - 1, y - 1, 0.3, x, y, 3);
      bs.addColorStop(0, '#fff3c0');
      bs.addColorStop(1, '#a8781e');
      g.fillStyle = bs;
      g.beginPath();
      g.arc(x, y, 2.6, 0, TAU);
      g.fill();
    };
    shield(x0 + 10, b - 62, 7.5, '#2f62b0', 'rgba(255,255,255,0.75)');
    shield(x0 + 24, b - 64, 8, '#c4372c', 'rgba(255,226,140,0.85)');
    shield(x0 + 38, b - 62, 7.5, '#2f8a56', 'rgba(255,255,255,0.75)');
    // crossed swords under the shields, spears in a rack
    for (const [ax0, ay0, ax1, ay1] of [
      [x0 + 12, b - 42, x0 + 30, b - 54],
      [x0 + 30, b - 42, x0 + 12, b - 54],
    ] as const) {
      g.strokeStyle = '#d8e2ea';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(ax0, ay0);
      g.lineTo(ax1, ay1);
      g.stroke();
      g.fillStyle = '#c99a3a';
      g.fillRect(ax0 - 2, ay0 - 1, 4, 2);
    }
    for (let k = 0; k < 3; k++) {
      const x = x1 - 9 + k * 3.2;
      g.strokeStyle = '#8a603c';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x - 1, b - 40);
      g.lineTo(x + 2, b - 74);
      g.stroke();
      g.fillStyle = '#e6edf2';
      g.beginPath();
      g.moveTo(x + 0.6, b - 74);
      g.lineTo(x + 2.4, b - 81);
      g.lineTo(x + 4, b - 74);
      g.closePath();
      g.fill();
    }
    // the lean-to roof: red shingles under snow, icicles
    const roofQ: Quad = [
      [x0 - 7, b - 76],
      [x1 + 7, b - 76],
      back([x1 + 7, b - 84], 12),
      back([x0 - 7, b - 84], 12),
    ];
    roofPlane(g, roofQ, 'shingle', '#c0412e', 3, 1812, 0.06);
    roofSnow(g, roofQ, 0.5, 1813);
    trim(g, roofQ[0], roofQ[1], 2.4, '#7a2a1e');
    snowLip(g, roofQ[0], roofQ[1], 2.4);
    icicles(g, roofQ[0], roofQ[1], 6, 6, 1814);

    // ---- the banner pole (its flag waves live) and the bunting
    const px = cx + 16;
    post(g, px, b - 40, b - 124, 3.6, '#5a3c26');
    const fin = g.createRadialGradient(px - 1, b - 127, 0.3, px, b - 126, 3.4);
    fin.addColorStop(0, '#fff3c0');
    fin.addColorStop(1, '#b8861e');
    g.fillStyle = fin;
    g.beginPath();
    g.arc(px, b - 126, 3, 0, TAU);
    g.fill();
    const flags = ['#e2483a', '#f2c24a', '#3c8ee0', '#43b06a', '#f4f0e6'];
    const bunting = (ax: number, ay0: number, bx: number, by: number, n: number, seed: number) => {
      const sag = 7;
      const at = (u: number): [number, number] => [
        ax + (bx - ax) * u,
        ay0 + (by - ay0) * u + Math.sin(u * Math.PI) * sag,
      ];
      g.strokeStyle = 'rgba(70,52,36,0.9)';
      g.lineWidth = 0.9;
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const [x, y] = at(k / 16);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n;
        const [x, y] = at(u);
        g.fillStyle = flags[(k + seed) % flags.length]!;
        g.beginPath();
        g.moveTo(x - 2.6, y);
        g.lineTo(x + 2.6, y);
        g.lineTo(x, y + 6);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(x - 2.4, y, 2.4, 1);
      }
    };
    bunting(x1 + 6, b - 78, px, b - 104, 7, 0);

    // ---- the archery target on its easel (right) and a hay bale
    const tx = cx + 60;
    const ty = b - 62;
    beam(g, [tx + 4, b - 40], [tx + 2, ty - 18], 2.6, '#4e3422');
    beam(g, [tx - 10, b - 38], [tx, ty - 18], 2.8, '#6e4a2c');
    beam(g, [tx + 12, b - 38], [tx, ty - 18], 2.8, '#6e4a2c');
    bunting(px, b - 104, tx, ty - 18, 6, 2);
    // a thick straw boss, then the painted face
    const st = g.createRadialGradient(tx - 4, ty - 4, 2, tx, ty, 18);
    st.addColorStop(0, '#f2dc9a');
    st.addColorStop(1, '#a8823e');
    g.fillStyle = st;
    g.beginPath();
    g.ellipse(tx + 1.2, ty + 0.8, 17, 17.5, 0, 0, TAU);
    g.fill();
    for (const [r, c] of [
      [15, '#f6f1e4'],
      [12, '#2a2d36'],
      [9, '#2f7fd0'],
      [6, '#d8382c'],
      [3, '#f6c63a'],
    ] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(tx, ty, r * 0.92, r, 0, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(tx - 5, ty - 6, 5, 3, -0.6, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(tx, ty - 16.5, 9, 2.4, 0, Math.PI, 0);
    g.fill();
    // hay bale
    const hx = cx + 76;
    const hb = b - 34;
    const hq: Quad = [
      [hx - 8, hb],
      [hx + 8, hb],
      [hx + 8, hb - 10],
      [hx - 8, hb - 10],
    ];
    fillPath(g, hq, '#d9b45a');
    fillPath(g, [hq[1], back(hq[1], 8), back(hq[2], 8), hq[2]], '#a8823a');
    fillPath(g, [hq[3], hq[2], back(hq[2], 8), back(hq[3], 8)], '#ecd185');
    g.strokeStyle = 'rgba(120,80,30,0.6)';
    g.lineWidth = 0.8;
    for (const x of [hx - 3, hx + 3]) {
      g.beginPath();
      g.moveTo(x, hb);
      g.lineTo(x, hb - 10);
      g.stroke();
    }
    snowLip(g, hq[3], hq[2], 1.8);

    // ---- the fence behind: dark red rails on posts with brass caps
    const ring = (a: number, r = 1): [number, number] => [
      cx + Math.cos(a) * 86 * r,
      ay + Math.sin(a) * 24 * r,
    ];
    const rail = '#8e2e26';
    const backPts: [number, number][] = [];
    for (let k = 0; k <= 10; k++) backPts.push(ring(Math.PI * (1.04 + (0.92 * k) / 10)));
    for (const dy of [-18, -9]) {
      g.strokeStyle = shade(rail, -0.3);
      g.lineWidth = 2.6;
      g.beginPath();
      backPts.forEach(([x, y], i) => (i ? g.lineTo(x, y + dy) : g.moveTo(x, y + dy)));
      g.stroke();
      g.strokeStyle = shade(rail, 0.15);
      g.lineWidth = 1;
      g.beginPath();
      backPts.forEach(([x, y], i) => (i ? g.lineTo(x, y + dy - 0.8) : g.moveTo(x, y + dy - 0.8)));
      g.stroke();
    }
    const cap = (x: number, y: number) => {
      const cg = g.createRadialGradient(x - 0.8, y - 0.8, 0.2, x, y, 2.6);
      cg.addColorStop(0, '#fff0b8');
      cg.addColorStop(1, '#a8781e');
      g.fillStyle = cg;
      g.beginPath();
      g.arc(x, y, 2.4, 0, TAU);
      g.fill();
    };
    for (const [x, y] of backPts) {
      post(g, x, y + 1, y - 22, 4, '#5a2a22');
      cap(x, y - 23);
    }

    // ---- the arena: a ring of cut stone round raked sand
    const stone = g.createLinearGradient(0, ay - 26, 0, ay + 26);
    stone.addColorStop(0, '#c9d0d8');
    stone.addColorStop(1, '#7c8590');
    g.fillStyle = stone;
    g.beginPath();
    g.ellipse(cx, ay + 2, 88, 25, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#5c646e';
    g.beginPath();
    g.ellipse(cx, ay + 4.5, 88, 25, 0, 0, Math.PI);
    g.ellipse(cx, ay + 2, 88, 25, 0, Math.PI, 0, true);
    g.fill();
    // stone joints round the rim
    g.strokeStyle = 'rgba(40,46,56,0.45)';
    g.lineWidth = 0.9;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * TAU;
      const [ox, oy] = [cx + Math.cos(a) * 88, ay + 2 + Math.sin(a) * 25];
      const [ix, iy] = [cx + Math.cos(a) * 79, ay + 1 + Math.sin(a) * 20];
      g.beginPath();
      g.moveTo(ox, oy);
      g.lineTo(ix, iy);
      g.stroke();
    }
    const sand = g.createRadialGradient(cx - 18, ay - 6, 4, cx, ay, 84);
    sand.addColorStop(0, '#f2dfb4');
    sand.addColorStop(0.7, '#dcc08c');
    sand.addColorStop(1, '#bfa070');
    g.fillStyle = sand;
    g.beginPath();
    g.ellipse(cx, ay + 1, 79, 20, 0, 0, TAU);
    g.fill();
    // raked lines and the painted sparring circle
    g.strokeStyle = 'rgba(150,118,72,0.35)';
    g.lineWidth = 0.8;
    for (let k = 1; k <= 5; k++) {
      g.beginPath();
      g.ellipse(cx, ay + 1, 79 - k * 12, 20 - k * 3, 0, 0.15, Math.PI - 0.15);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,248,232,0.85)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.ellipse(cx + 8, ay + 4, 30, 8, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = 'rgba(200,64,48,0.75)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(cx + 8, ay + 4, 26, 6.6, 0, 0, TAU);
    g.stroke();
    // snow heaped on the back of the rim
    drift(g, cx - 86, cx - 50, ay - 12, 4, 1815);
    drift(g, cx + 44, cx + 84, ay - 10, 4, 1816);
    // highlight on the front of the rim
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(cx, ay + 2, 87, 24, 0, 0.2, Math.PI - 0.2);
    g.stroke();

    // ---- front corners: iron braziers on stone footings (their fire burns live)
    for (const bx of [cx - 74, cx + 74]) {
      const by = b - 4;
      const fg = g.createLinearGradient(bx - 7, 0, bx + 7, 0);
      fg.addColorStop(0, '#b8c0ca');
      fg.addColorStop(1, '#5e6670');
      g.fillStyle = fg;
      g.beginPath();
      g.roundRect(bx - 7, by - 6, 14, 7, 2);
      g.fill();
      g.strokeStyle = '#2a2d33';
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(bx - 5, by - 6);
      g.lineTo(bx - 2, by - 24);
      g.moveTo(bx + 5, by - 6);
      g.lineTo(bx + 2, by - 24);
      g.moveTo(bx, by - 6);
      g.lineTo(bx, by - 24);
      g.stroke();
      const bowl = g.createLinearGradient(0, by - 30, 0, by - 22);
      bowl.addColorStop(0, '#4a4f58');
      bowl.addColorStop(1, '#1e2126');
      g.fillStyle = bowl;
      g.beginPath();
      g.moveTo(bx - 8, by - 29);
      g.lineTo(bx + 8, by - 29);
      g.lineTo(bx + 5, by - 22);
      g.lineTo(bx - 5, by - 22);
      g.closePath();
      g.fill();
      g.fillStyle = '#e8c25a';
      g.fillRect(bx - 8, by - 30, 16, 1.6);
      g.fillStyle = '#ff9a3a';
      g.beginPath();
      g.ellipse(bx, by - 29, 6.5, 1.8, 0, 0, TAU);
      g.fill();
    }
  });

  const camp = makeSprite(180, 150, 90, 132, (g) => {
    // A war camp: a stake palisade with a barred gate under a painted crest and two torches, a
    // tall war standard, two striped pavilions with lamp-lit doorways, and a stone-ringed campfire
    // with a roasting spit. The fire, the flags, the torch flames, the roast and the soldiers are
    // drawn live (render/world/camp.ts `CAMP`), on the spots marked here.
    const cx = 90;
    const b = 132;
    const fy = b - 7; // the fire's foot
    groundShadow(g, cx, b - 6, 88, 22, 0.26);
    // trodden earth round the fire
    g.save();
    g.translate(cx, b - 8);
    g.scale(1, 0.27);
    const dirt = g.createRadialGradient(0, 0, 4, 0, 0, 62);
    dirt.addColorStop(0, 'rgba(122,86,56,0.62)');
    dirt.addColorStop(0.6, 'rgba(122,86,56,0.3)');
    dirt.addColorStop(1, 'rgba(122,86,56,0)');
    g.fillStyle = dirt;
    g.beginPath();
    g.arc(0, 0, 62, 0, TAU);
    g.fill();
    g.restore();

    // ---- the war standard's pole (its banner flies live), behind the gate
    post(g, cx, b - 70, b - 124, 3.8, '#5a3c26');
    const fin = g.createLinearGradient(cx - 3, 0, cx + 3, 0);
    fin.addColorStop(0, '#fff3c0');
    fin.addColorStop(1, '#b8861e');
    fillPath(
      g,
      [
        [cx, b - 134],
        [cx + 3.2, b - 127],
        [cx, b - 123.5],
        [cx - 3.2, b - 127],
      ],
      fin,
    );

    // ---- the palisade: sharpened stakes with bark, knots and snow on the points
    for (let k = 0; k < 15; k++) {
      const dx = -79.8 + k * 11.4;
      if (Math.abs(dx) < 15) continue; // the gate
      const x = cx + dx;
      const top = b - 20 - (44 + ((k * 7) % 4) * 2);
      post(g, x, b - 18, top, 9.2, k % 2 ? '#7a5030' : '#6c4628');
      g.strokeStyle = 'rgba(40,24,12,0.38)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x - 1.8, top + 6);
      g.lineTo(x - 1.3, b - 24);
      g.moveTo(x + 2.1, top + 11);
      g.lineTo(x + 2.4, b - 30);
      g.stroke();
      g.fillStyle = 'rgba(40,24,12,0.5)';
      g.beginPath();
      g.ellipse(x + 0.4, top + 15 + (k % 3) * 7, 1.3, 1.9, 0, 0, TAU);
      g.fill();
      fillPath(
        g,
        [
          [x - 4.6, top],
          [x, top - 9],
          [x, top],
        ],
        '#dcb68a',
      );
      fillPath(
        g,
        [
          [x, top],
          [x, top - 9],
          [x + 4.6, top],
        ],
        '#94683e',
      );
      fillPath(
        g,
        [
          [x - 2.8, top - 3.4],
          [x, top - 8.8],
          [x + 1.9, top - 4.8],
          [x + 0.2, top - 3],
        ],
        '#ffffff',
      );
    }
    // two rails bound to the stakes with rope
    for (const s of [-1, 1])
      for (const yy of [b - 33, b - 57]) {
        beam(g, [cx + s * 20, yy], [cx + s * 86, yy], 3.8, '#4a2f1c');
        g.strokeStyle = 'rgba(196,168,118,0.7)';
        g.lineWidth = 0.8;
        for (let k = 2; k < 8; k++) {
          const x = cx + s * (k * 11.4);
          g.beginPath();
          g.moveTo(x - 2.4, yy - 2.6);
          g.lineTo(x + 2.4, yy + 2.2);
          g.moveTo(x - 2.4, yy + 2.2);
          g.lineTo(x + 2.4, yy - 2.6);
          g.stroke();
        }
      }
    fillPath(
      g,
      [
        [cx - 86, b - 20],
        [cx + 86, b - 20],
        [cx + 86, b - 16],
        [cx - 86, b - 16],
      ],
      'rgba(16,24,44,0.26)',
    );

    // ---- the gate: two barred doors under an arch, iron bands and ring pulls
    const gx0 = cx - 13;
    const gx1 = cx + 13;
    const gb = b - 19;
    const gt = b - 74;
    const archY = (x: number) => gt - 1 + 5 * ((x - cx) / 13) ** 2;
    const dg = g.createLinearGradient(gx0, 0, gx1, 0);
    dg.addColorStop(0, '#80583a');
    dg.addColorStop(0.5, '#6a4628');
    dg.addColorStop(1, '#4a301a');
    g.fillStyle = dg;
    g.beginPath();
    g.moveTo(gx0, gb);
    g.lineTo(gx0, gt + 4);
    g.quadraticCurveTo(cx, gt - 6, gx1, gt + 4);
    g.lineTo(gx1, gb);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(30,18,10,0.55)';
    g.lineWidth = 0.8;
    for (let k = 1; k < 6; k++) {
      const x = gx0 + (k * 26) / 6;
      g.beginPath();
      g.moveTo(x, gb);
      g.lineTo(x, archY(x) + 1);
      g.stroke();
    }
    g.strokeStyle = 'rgba(20,12,6,0.8)';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(cx, gb);
    g.lineTo(cx, archY(cx));
    g.stroke();
    for (const yy of [gb - 13, gt + 13]) {
      g.fillStyle = '#353a42';
      g.fillRect(gx0, yy, 26, 2.8);
      g.fillStyle = '#7a838e';
      g.fillRect(gx0, yy, 26, 0.8);
      g.fillStyle = '#b4bcc6';
      for (let k = 0; k < 6; k++) g.fillRect(gx0 + 2 + k * 4.4, yy + 1, 1.1, 1.1);
    }
    g.strokeStyle = '#d4ac52';
    g.lineWidth = 1.1;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(cx + s * 3.4, b - 45, 2.1, 0, TAU);
      g.stroke();
    }
    drift(g, gx0, gx1, gb, 3, 1961);
    // the gate posts, banded in iron, and the lintel
    for (const s of [-1, 1]) {
      const x = cx + s * 16.5;
      post(g, x, b - 17, b - 90, 8.4, '#6a4428');
      fillPath(
        g,
        [
          [x - 4.2, b - 90],
          [x, b - 99],
          [x, b - 90],
        ],
        '#d8b282',
      );
      fillPath(
        g,
        [
          [x, b - 90],
          [x, b - 99],
          [x + 4.2, b - 90],
        ],
        '#8e643c',
      );
      fillPath(
        g,
        [
          [x - 2.6, b - 93.4],
          [x, b - 98.6],
          [x + 1.8, b - 94.6],
          [x + 0.2, b - 93],
        ],
        '#ffffff',
      );
      g.fillStyle = '#353a42';
      g.fillRect(x - 4.2, b - 40, 8.4, 2.2);
      g.fillRect(x - 4.2, b - 66, 8.4, 2.2);
    }
    beam(g, [cx - 23, b - 81], [cx + 23, b - 81], 5.2, '#5a3a20');
    snowLip(g, [cx - 23, b - 84], [cx + 23, b - 84], 2.2);
    // the camp's crest over the gate: a red roundel, crossed swords, a gold rim and boss
    const crest = g.createRadialGradient(cx - 3, b - 86, 1, cx, b - 82, 10);
    crest.addColorStop(0, '#ec6a5a');
    crest.addColorStop(1, '#8a2219');
    g.fillStyle = crest;
    g.beginPath();
    g.arc(cx, b - 82, 9.2, 0, TAU);
    g.fill();
    g.strokeStyle = '#f0c85a';
    g.lineWidth = 1.9;
    g.stroke();
    for (const s of [-1, 1]) {
      g.strokeStyle = '#eef3f7';
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(cx - s * 5.6, b - 76.6);
      g.lineTo(cx + s * 5.2, b - 87.6);
      g.stroke();
      g.strokeStyle = '#e0b448';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(cx - s * 6.6, b - 79.4);
      g.lineTo(cx - s * 3, b - 77.4);
      g.stroke();
    }
    const boss = g.createRadialGradient(cx - 0.8, b - 82.8, 0.2, cx, b - 82, 2.8);
    boss.addColorStop(0, '#fff3c0');
    boss.addColorStop(1, '#a8781e');
    g.fillStyle = boss;
    g.beginPath();
    g.arc(cx, b - 82, 2.4, 0, TAU);
    g.fill();
    // a torch on each post (the flames are live): an iron arm, a stick, a pitch-black head
    for (const s of [-1, 1]) {
      const tx = cx + s * 22;
      g.strokeStyle = '#2b2f36';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(cx + s * 20.4, b - 61);
      g.lineTo(tx, b - 63);
      g.stroke();
      g.strokeStyle = '#5a3c26';
      g.lineWidth = 2.3;
      g.beginPath();
      g.moveTo(tx - s * 0.7, b - 58);
      g.lineTo(tx, b - 71);
      g.stroke();
      g.fillStyle = '#2b2f36';
      g.fillRect(tx - 2.3, b - 64.5, 4.6, 1.6);
      g.fillStyle = '#3a2a1e';
      g.beginPath();
      g.ellipse(tx, b - 72.5, 2.7, 3.2, 0, 0, TAU);
      g.fill();
    }

    // ---- right of the gate: a spear rack with a shield leaning on it
    post(g, cx + 22.5, b - 18, b - 42, 2, '#5a3c26');
    post(g, cx + 32.5, b - 18, b - 42, 2, '#4e3422');
    beam(g, [cx + 21, b - 40], [cx + 34, b - 40], 2.2, '#5a3c26');
    for (let k = 0; k < 3; k++) {
      const x = cx + 24 + k * 3.6;
      g.strokeStyle = '#8a603c';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, b - 18);
      g.lineTo(x + 1.6, b - 60);
      g.stroke();
      g.fillStyle = '#e6edf2';
      g.beginPath();
      g.moveTo(x + 0.2, b - 60);
      g.lineTo(x + 1.9, b - 67);
      g.lineTo(x + 3.4, b - 60);
      g.closePath();
      g.fill();
    }
    const sh = g.createRadialGradient(cx + 26, b - 30, 0.5, cx + 27.5, b - 28, 6.4);
    sh.addColorStop(0, '#5a92e0');
    sh.addColorStop(1, '#1f4a8e');
    g.fillStyle = sh;
    g.beginPath();
    g.ellipse(cx + 27.5, b - 27.5, 5.4, 6.2, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#e8c25a';
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = '#f0d27a';
    g.beginPath();
    g.arc(cx + 27.5, b - 27.5, 1.6, 0, TAU);
    g.fill();

    // ---- two striped pavilions: lamp-lit doorways, a scalloped valance, ropes and pennant poles
    const pavilion = (x: number, trimCol: string, rope0: number, seed: number) => {
      const w = 46;
      const h = 38;
      const wall = 5;
      const col = '#f3e8d2';
      const apex = ridgeTent(g, { x, b, w, h, d: 18, col, wall });
      const ax = apex[0];
      const face: Pt[] = [[x, b], [x + w, b], [x + w, b - wall], apex, [x, b - wall]];
      g.save();
      path(g, face);
      g.clip();
      const sg = g.createLinearGradient(x, apex[1], x + w * 0.7, b);
      sg.addColorStop(0, shade(trimCol, 0.2));
      sg.addColorStop(1, shade(trimCol, -0.14));
      g.fillStyle = sg;
      for (const k of [1, 3, 5]) {
        g.beginPath();
        g.moveTo(ax, apex[1]);
        g.lineTo(x + (w * k) / 7, b + 1);
        g.lineTo(x + (w * (k + 1)) / 7, b + 1);
        g.closePath();
        g.fill();
      }
      // the valance: a band round the low wall with gold scallops
      g.fillStyle = shade(trimCol, -0.22);
      g.fillRect(x, b - wall, w, wall);
      g.fillStyle = '#f0c85a';
      for (let k = 0; k < 8; k++) {
        g.beginPath();
        g.arc(x + 3 + (k * (w - 6)) / 7, b - wall, 2.1, 0, Math.PI);
        g.fill();
      }
      g.restore();
      // the doorway: a warm, lamp-lit inside between flaps tied back
      const dTop = apex[1] + 10;
      const dw = 9;
      const inside = g.createLinearGradient(0, dTop, 0, b);
      inside.addColorStop(0, '#4a200e');
      inside.addColorStop(0.5, '#b4561a');
      inside.addColorStop(1, '#ffb050');
      fillPath(
        g,
        [
          [ax, dTop],
          [ax + dw, b],
          [ax - dw, b],
        ],
        inside,
      );
      g.fillStyle = '#5a3a24';
      g.fillRect(ax - 6, b - 4, 12, 2.4); // a cot inside
      for (const s of [-1, 1]) {
        g.fillStyle = s < 0 ? shade(col, 0.04) : shade(col, -0.16);
        g.beginPath();
        g.moveTo(ax, dTop - 1);
        g.quadraticCurveTo(ax + s * (dw - 1), b - 18, ax + s * (dw + 3.6), b);
        g.lineTo(ax + s * (dw + 0.4), b);
        g.quadraticCurveTo(ax + s * (dw - 4), b - 12, ax, dTop + 3);
        g.closePath();
        g.fill();
        g.fillStyle = trimCol;
        g.fillRect(ax + s * (dw + 0.6) - 1.4, b - 11, 2.8, 1.8);
      }
      // the roof edge: trim colour with a thin gold line inside
      g.lineJoin = 'round';
      g.strokeStyle = trimCol;
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(x, b - wall);
      g.lineTo(ax, apex[1]);
      g.lineTo(x + w, b - wall);
      g.stroke();
      g.strokeStyle = 'rgba(240,200,90,0.9)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x + 3, b - wall - 1.5);
      g.lineTo(ax, apex[1] + 3.2);
      g.lineTo(x + w - 3, b - wall - 1.5);
      g.stroke();
      // the pennant pole on the ridge, a gold knob, and a guy rope to a peg
      g.strokeStyle = '#4a3220';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(ax, apex[1] + 1);
      g.lineTo(ax, apex[1] - 13);
      g.stroke();
      g.fillStyle = '#f0c85a';
      g.beginPath();
      g.arc(ax, apex[1] - 13.5, 1.6, 0, TAU);
      g.fill();
      rope(g, [x + rope0 * w + (rope0 ? -5 : 5), b - 13], [x + rope0 * w + (rope0 ? 9 : -7), b + 3]);
      drift(g, x, x + w, b, 3, seed);
    };
    pavilion(cx - 78, '#c8402f', 0, 1962);
    pavilion(cx + 30, '#2f6fb8', 1, 1963);

    // firelight on everything near the fire
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const warm = g.createRadialGradient(cx, b - 16, 4, cx, b - 16, 80);
    warm.addColorStop(0, 'rgba(255,140,50,0.3)');
    warm.addColorStop(0.45, 'rgba(255,120,40,0.1)');
    warm.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = warm;
    g.fillRect(0, 0, 180, 150);
    g.restore();

    // ---- in front: a war drum (left) and a stack of firewood (right)
    const dx = cx - 41;
    const dy = b + 6;
    const drum = g.createLinearGradient(dx - 6, 0, dx + 6, 0);
    drum.addColorStop(0, '#d0503a');
    drum.addColorStop(0.45, '#a8322a');
    drum.addColorStop(1, '#5e1812');
    g.fillStyle = drum;
    g.fillRect(dx - 6, dy - 9, 12, 9);
    g.beginPath();
    g.ellipse(dx, dy, 6, 2.2, 0, 0, Math.PI);
    g.fill();
    g.strokeStyle = '#f0c85a';
    g.lineWidth = 0.9;
    g.beginPath();
    for (let k = 0; k <= 6; k++) g.lineTo(dx - 6 + k * 2, dy - (k % 2 ? 1.5 : 7.5));
    g.stroke();
    g.fillStyle = '#efe2c4';
    g.beginPath();
    g.ellipse(dx, dy - 9, 6, 2.2, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#5a3c26';
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(dx - 5, dy - 13);
    g.lineTo(dx + 2, dy - 9.5);
    g.moveTo(dx + 5, dy - 13.5);
    g.lineTo(dx - 1.5, dy - 9.6);
    g.stroke();
    woodpile(g, cx + 29, b + 5, 3, 2.4, '#9a6a3c');

    // ---- the fire pit: ash, a bed of embers, crossed logs, a ring of fire-lit stones, the spit's forks
    g.fillStyle = '#3a3430';
    g.beginPath();
    g.ellipse(cx, fy, 13, 4.6, 0, 0, TAU);
    g.fill();
    g.save();
    g.translate(cx, fy);
    g.scale(1, 0.4);
    const bed = g.createRadialGradient(0, 0, 0, 0, 0, 11);
    bed.addColorStop(0, '#ffe08a');
    bed.addColorStop(0.45, '#ff7a26');
    bed.addColorStop(1, 'rgba(150,40,12,0)');
    g.fillStyle = bed;
    g.beginPath();
    g.arc(0, 0, 11, 0, TAU);
    g.fill();
    g.restore();
    beam(g, [cx - 10, fy + 1], [cx + 9, fy - 3], 3.4, '#5a3c26');
    beam(g, [cx - 9, fy - 3], [cx + 10, fy + 1], 3.4, '#4a3020');
    g.fillStyle = '#ff9a3a';
    for (const [x, y] of [
      [cx - 10, fy + 1],
      [cx + 10, fy + 1],
    ] as const) {
      g.beginPath();
      g.arc(x, y, 1.3, 0, TAU);
      g.fill();
    }
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      const x = cx + Math.cos(a) * 14;
      const y = fy + Math.sin(a) * 5;
      const sg = g.createLinearGradient(0, y - 2.4, 0, y + 2.4);
      sg.addColorStop(0, '#b0b4ba');
      sg.addColorStop(1, '#4e545c');
      g.fillStyle = sg;
      g.beginPath();
      g.ellipse(x, y, 3.3, 2.3, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,176,96,0.7)';
      g.beginPath();
      g.ellipse(x, y - 1, 2.1, 0.9, 0, 0, TAU);
      g.fill();
    }
    for (const s of [-1, 1]) {
      const x = cx + s * 13;
      post(g, x, fy + 3, fy - 19, 2.2, '#5a3c26');
      g.strokeStyle = '#5a3c26';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x - 2.6, fy - 24);
      g.lineTo(x, fy - 19);
      g.lineTo(x + 2.6, fy - 24);
      g.stroke();
    }
  });

  return {
    sawmill,
    barracks,
    hunter,
    workshop,
    storehouse,
    cookhouse,
    wagon,
    hall,
    petlodge,
    fishhut,
    lab,
    herohall,
    shelter,
    infirmary,
    medtent,
    coalshed,
    tower,
    outpost,
    palisade,
    yard,
    camp,
  };
}
