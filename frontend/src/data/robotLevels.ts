import { Direction, Point, RobotCommand } from '../types';

export interface RobotLevelConfig {
  level: number;
  title: string;
  conceptTag: string;
  instruction: string;
  gridSize: number;
  start: Point;
  startDir: Direction;
  target: Point;
  key?: Point;
  obstacles: Point[];
  maxSteps: number;
}

export const ROBOT_LEVELS: RobotLevelConfig[] = [
  {
    level: 1,
    title: 'Kalibrasi Kemudi',
    conceptTag: 'Urutan Instruksi',
    instruction:
      'Tombol Belok Kiri dan Belok Kanan hanya memutar arah hadap robot di tempat. Susun perintah agar robot berhenti tepat di petak Target C2.',
    gridSize: 5,
    start: { x: 0, y: 3 },
    startDir: 'E',
    target: { x: 2, y: 1 },
    obstacles: [
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 3, y: 3 },
    ],
    maxSteps: 6,
  },
  {
    level: 2,
    title: 'Lorong Zig-Zag',
    conceptTag: 'Orientasi Sudut Pandang',
    instruction:
      'Perhatikan sorot lampu depan robot. Saat robot menghadap ke bawah layar, Belok Kiri akan memutar moncong robot ke arah kanan layar.',
    gridSize: 5,
    start: { x: 1, y: 0 },
    startDir: 'S',
    target: { x: 4, y: 3 },
    obstacles: [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 0, y: 3 },
      { x: 1, y: 3 },
      { x: 4, y: 2 },
      { x: 2, y: 4 },
    ],
    maxSteps: 11,
  },
  {
    level: 3,
    title: 'Efisiensi Memori',
    conceptTag: 'Optimasi Rute Terpendek',
    instruction:
      'Ada jalur atas dan jalur bawah, tetapi memori robot dibatasi maksimal 8 perintah. Bandingkan jumlah langkah kedua jalur sebelum menekan Jalankan.',
    gridSize: 5,
    start: { x: 0, y: 2 },
    startDir: 'E',
    target: { x: 3, y: 2 },
    obstacles: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 4, y: 4 },
    ],
    maxSteps: 8,
  },
  {
    level: 4,
    title: 'Otorisasi Kunci Akses',
    conceptTag: 'Prasyarat Status (State)',
    instruction:
      'Gerbang Target di E3 masih terkunci rapat. Arahkan robot melewati Kartu Kunci di C1 terlebih dahulu untuk membuka segel gerbang.',
    gridSize: 5,
    start: { x: 0, y: 2 },
    startDir: 'E',
    target: { x: 4, y: 2 },
    key: { x: 2, y: 0 },
    obstacles: [
      { x: 1, y: 0 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 0, y: 3 },
      { x: 1, y: 4 },
    ],
    maxSteps: 13,
  },
  {
    level: 5,
    title: 'Ujian Labirin Presisi',
    conceptTag: 'Telusur Peta (Dry-Run)',
    instruction:
      'Ambil Kartu Kunci di B5 lalu temukan celah menuju Target A1 dalam maksimal 12 perintah. Hati-hati terhadap persimpangan buntu.',
    gridSize: 5,
    start: { x: 4, y: 4 },
    startDir: 'W',
    target: { x: 0, y: 0 },
    key: { x: 1, y: 4 },
    obstacles: [
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 4, y: 1 },
      { x: 2, y: 2 },
      { x: 0, y: 3 },
      { x: 3, y: 3 },
    ],
    maxSteps: 12,
  },
];

export function coordLabel(p: Point): string {
  const cols = ['A', 'B', 'C', 'D', 'E'];
  return `${cols[p.x] ?? '?'}${p.y + 1}`;
}

export function initialHeadingDeg(dir: Direction): number {
  switch (dir) {
    case 'N':
      return 0;
    case 'E':
      return 90;
    case 'S':
      return 180;
    case 'W':
      return 270;
  }
}

export interface RobotTraceFrame {
  stepIndex: number;
  x: number;
  y: number;
  dir: Direction;
  headingDeg: number;
  hasKey: boolean;
  action: 'init' | 'move' | 'turn' | 'bump';
  bumpDir?: Direction;
  impactPoint?: { x: number; y: number };
}

export interface CompiledRobotRun {
  frames: RobotTraceFrame[];
  visitedPoints: Point[];
  success: boolean;
  failedStepIndex: number | null;
  reason: string;
}

function rotateLeft(d: Direction): Direction {
  if (d === 'N') return 'W';
  if (d === 'W') return 'S';
  if (d === 'S') return 'E';
  return 'N';
}

function rotateRight(d: Direction): Direction {
  if (d === 'N') return 'E';
  if (d === 'E') return 'S';
  if (d === 'S') return 'W';
  return 'N';
}

function deltaForDir(d: Direction): Point {
  if (d === 'N') return { x: 0, y: -1 };
  if (d === 'E') return { x: 1, y: 0 };
  if (d === 'S') return { x: 0, y: 1 };
  return { x: -1, y: 0 };
}

export function compileRobotRun(
  lvl: RobotLevelConfig,
  commands: RobotCommand[]
): CompiledRobotRun {
  let x = lvl.start.x;
  let y = lvl.start.y;
  let dir: Direction = lvl.startDir;
  let headingDeg = initialHeadingDeg(lvl.startDir);
  let hasKey = !lvl.key;

  const frames: RobotTraceFrame[] = [
    {
      stepIndex: -1,
      x,
      y,
      dir,
      headingDeg,
      hasKey,
      action: 'init',
    },
  ];
  const visitedPoints: Point[] = [{ x, y }];

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    if (cmd === 'L') {
      dir = rotateLeft(dir);
      headingDeg -= 90;
      frames.push({
        stepIndex: i,
        x,
        y,
        dir,
        headingDeg,
        hasKey,
        action: 'turn',
      });
    } else if (cmd === 'R') {
      dir = rotateRight(dir);
      headingDeg += 90;
      frames.push({
        stepIndex: i,
        x,
        y,
        dir,
        headingDeg,
        hasKey,
        action: 'turn',
      });
    } else {
      const d = deltaForDir(dir);
      const nx = x + d.x;
      const ny = y + d.y;
      const outOfBounds = nx < 0 || nx >= lvl.gridSize || ny < 0 || ny >= lvl.gridSize;
      const hitObstacle =
        !outOfBounds && lvl.obstacles.some((obs) => obs.x === nx && obs.y === ny);

      if (outOfBounds || hitObstacle) {
        frames.push({
          stepIndex: i,
          x,
          y,
          dir,
          headingDeg,
          hasKey,
          action: 'bump',
          bumpDir: dir,
          impactPoint: {
            x: x + d.x * 0.5,
            y: y + d.y * 0.5,
          },
        });
        return {
          frames,
          visitedPoints,
          success: false,
          failedStepIndex: i,
          reason: outOfBounds
            ? `Langkah #${i + 1} (Maju): Robot menabrak tepi luar papan di dekat petak ${coordLabel({ x, y })}.`
            : `Langkah #${i + 1} (Maju): Jalur terhalang balok rintangan di petak ${coordLabel({ x: nx, y: ny })}.`,
        };
      }

      x = nx;
      y = ny;
      if (lvl.key && x === lvl.key.x && y === lvl.key.y) {
        hasKey = true;
      }
      visitedPoints.push({ x, y });
      frames.push({
        stepIndex: i,
        x,
        y,
        dir,
        headingDeg,
        hasKey,
        action: 'move',
      });
    }
  }

  const onTarget = x === lvl.target.x && y === lvl.target.y;
  if (!onTarget) {
    return {
      frames,
      visitedPoints,
      success: false,
      failedStepIndex: commands.length - 1,
      reason: `Program selesai di petak ${coordLabel({ x, y })}, belum berhenti tepat di Target ${coordLabel(lvl.target)}.`,
    };
  }

  if (!hasKey && lvl.key) {
    return {
      frames,
      visitedPoints,
      success: false,
      failedStepIndex: commands.length - 1,
      reason: `Robot tiba di ${coordLabel(lvl.target)}, tetapi Gerbang Target masih terkunci. Ambil Kunci di ${coordLabel(lvl.key)} lebih dulu.`,
    };
  }

  return {
    frames,
    visitedPoints,
    success: true,
    failedStepIndex: null,
    reason: `Target ${coordLabel(lvl.target)} berhasil dicapai dengan presisi!`,
  };
}
