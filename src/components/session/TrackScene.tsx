"use client";

import { useEffect, useRef } from "react";
import styles from "./session.module.css";

type TrackProps = {
  progress: number;
  running: boolean;
  color: string;
  goal: boolean;
  segments: { color: string; share: number }[];
  untimedShare: number;
  freeSeconds: number;
};

const TOTAL_HEIGHT = 146;
const TRACK_Y = 110;
const jersey = "#d9f984";
const runnerFrames = [
  [
    "       hh    ",
    "      hhh    ",
    "      hssf   ",
    "       ss    ",
    "   l  jjj    ",
    "   lljjjj  f ",
    "     jjjj ff ",
    "     jjjjff  ",
    "     bbbb    ",
    "     bbb     ",
    "    ss ss    ",
    "   ss   ss   ",
    "  ss     s   ",
    " ww     ww   ",
  ],
  [
    "       hh    ",
    "      hhh    ",
    "      hssf   ",
    "       ss    ",
    "      jjj    ",
    "    ljjjj f  ",
    "     jjjjff  ",
    "     jjjj    ",
    "     bbbb    ",
    "      bbs    ",
    "     ss s    ",
    "     s ss    ",
    "      ss     ",
    "     www     ",
  ],
  [
    "       hh    ",
    "      hhh    ",
    "      hssf   ",
    "       ss    ",
    "      jjj f  ",
    "    ljjjjff  ",
    "   lljjjj    ",
    "     jjjj    ",
    "     bbbb    ",
    "    bbbss    ",
    "   ss   ss   ",
    "  ss     s   ",
    " ss      ss  ",
    "ww       ww  ",
  ],
  [
    "       hh    ",
    "      hhh    ",
    "      hssf   ",
    "       ss    ",
    "      jjj    ",
    "     ljjj f  ",
    "     jjjjff  ",
    "     jjjj    ",
    "     bbbb    ",
    "    bbbs     ",
    "     ss s    ",
    "      s ss   ",
    "     ss s    ",
    "    ww ww    ",
  ],
];
const standing = [
  "      hh    ",
  "     hhh    ",
  "     hssf   ",
  "      ss    ",
  "     jjjj   ",
  "     jjjj   ",
  "     ljjs   ",
  "     ljjs   ",
  "     bbbb   ",
  "     bbbb   ",
  "     s  s   ",
  "     s  s   ",
  "     s  s   ",
  "     ww ww  ",
];

function scene(width: number) {
  const buffer = document.createElement("canvas");
  buffer.width = width;
  buffer.height = TOTAL_HEIGHT;
  const g = buffer.getContext("2d")!;
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), w, h);
  };
  // Work in whole pixels so the silhouettes stay crisp at narrow window sizes.
  const sky = g.createLinearGradient(0, 0, 0, 101);
  for (const [offset, color] of [
    [0, "#202b53"],
    [0.33, "#51547c"],
    [0.61, "#b08291"],
    [0.85, "#edb88e"],
    [1, "#cdb381"],
  ] as const)
    sky.addColorStop(offset, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, 105);
  let seed = 487;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < width / 6; i++) {
    const x = Math.floor(random() * width),
      y = Math.floor(random() * 51);
    box(x, y, 1, 1, i % 3 ? "#9894ae" : "#f1d8b4");
    if (i % 14 === 0) {
      box(x - 1, y, 3, 1, "#cfbec0");
      box(x, y - 1, 1, 3, "#e8d7c7");
    }
  }
  const moonX = Math.round(width * 0.72);
  const moonBands = [5, 9, 13, 15, 17, 17, 17, 17, 15, 13, 9, 5];
  moonBands.forEach((length, i) =>
    box(moonX - length / 2, 21 + i, length, 1, "#ffdeb0"),
  );
  for (let i = 0; i < 7; i++) {
    const x = random() * width,
      y = 37 + random() * 25;
    box(x, y, 14 + random() * 26, 1, "#c69da1");
    box(x + 8, y - 2, 13 + random() * 14, 2, "#b896a1");
  }
  const ridge = (
    base: number,
    amplitude: number,
    period: number,
    color: string,
    phase: number,
  ) => {
    for (let x = 0; x < width; x += 2) {
      const height =
        Math.abs(Math.sin(x / period + phase)) * amplitude +
        Math.abs(Math.sin(x / (period * 0.43) + phase)) * amplitude * 0.42;
      const y = Math.round(base - height);
      box(x, y, 2, 103 - y, color);
    }
  };
  ridge(87, 16, 39, "#79748d", 1.2);
  ridge(91, 14, 47, "#575c78", 3.7);
  for (let x = -3; x < width;) {
    const w = 4 + Math.floor(random() * 10),
      height = 4 + Math.floor(random() * 14);
    box(x, 88 - height, w, height, "#4a5368");
    if (w > 8) {
      box(x + 2, 86 - height, 3, 2, "#4a5368");
      if (random() > 0.5) box(x + 3, 83 - height, 1, 3, "#535971");
    }
    for (let wy = 90 - height; wy < 87; wy += 4)
      for (let wx = x + 2; wx < x + w - 1; wx += 3)
        if (random() > 0.51)
          box(wx, wy, 1, 1, random() > 0.45 ? "#eba984" : "#ac9194");
    x += w + 1 + Math.floor(random() * 3);
  }
  ridge(94, 9, 31, "#354958", 2.2);
  for (let x = 0; x < width; x += 4 + Math.floor(random() * 6)) {
    const h = Math.floor(4 + random() * 9);
    box(x, 94 - h, 1, h, "#293e46");
    box(x - 1, 97 - h, 3, h - 3, "#293e46");
    box(x - 2, 99 - h, 5, Math.max(1, h - 4), "#293e46");
  }
  box(0, 93, width, 14, "#354940");
  box(0, 96, width, 2, "#526050");
  box(0, 100, width, 1, "#8c8a69");
  // Stadium floodlights double as recognizable landmarks along the route.
  for (const ratio of [0.13, 0.52, 0.91]) {
    const x = Math.round(width * ratio);
    box(x, 57, 1, 38, "#384651");
    box(x - 1, 61, 3, 1, "#4d5960");
    box(x - 5, 55, 11, 3, "#3d4852");
    for (let i = 0; i < 5; i++) box(x - 4 + i * 2, 55, 1, 2, "#ffe3a1");
  }
  for (let x = 0; x < width; x += 17) box(x, 97, 1, 9, "#36423d");
  box(0, 99, width, 1, "#687061");
  box(0, 104, width, 1, "#798270");
  box(0, 106, width, 4, "#8c715d");
  box(0, 109, width, 1, "#e3b58a");
  box(0, 110, width, 36, "#916456");
  box(0, 112, width, 10, "#b57963");
  box(0, 115, width, 1, "#c1856c");
  box(0, 122, width, 1, "#e0af8c");
  box(0, 123, width, 8, "#9e695b");
  box(0, 131, width, 1, "#d4a082");
  box(0, 132, width, 13, "#80594f");
  box(0, 144, width, 1, "#bd9074");
  for (let x = -40; x < width + 30; x += 61) {
    for (let y = 110; y < 145; y++)
      if (y % 12 !== 1) box(x - (y - 110) * 0.54, y, 1, 1, "#c49376");
  }
  return buffer;
}

function drawFrame(
  g: CanvasRenderingContext2D,
  buffer: HTMLCanvasElement,
  options: TrackProps,
  frame: number,
  goalLights: number,
) {
  const width = buffer.width;
  g.drawImage(buffer, 0, 0);
  const start = Math.max(10, Math.round(width * 0.045)),
    finish = Math.round(width * 0.91);
  if (options.goal) {
    g.fillStyle = "#3b4047";
    g.fillRect(finish, 82, 2, 31);
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 5; x++) {
        g.fillStyle = (x + y) % 2 ? "#4b4b54" : "#f4e5c0";
        g.fillRect(finish + 2 + x * 2, 82 + y * 2, 2, 2);
      }
  }
  // Without a goal the runner roams the track. Rest days have no finish line or percentage.
  const position = options.goal
    ? Math.min(1, Math.max(0, options.progress))
    : (options.freeSeconds % 180) / 180;
  const x = Math.round(start + (finish - start) * position);
  let previousEnd = start;
  let fraction = 0;
  for (const segment of options.goal ? options.segments : []) {
    fraction += segment.share;
    const end = start + Math.round((x - start) * fraction);
    g.fillStyle = segment.color;
    g.fillRect(previousEnd, 120, Math.max(0, end - previousEnd), 2);
    previousEnd = end;
  }
  // A parallel dashed line measures untimed minutes independently of the chronological lane.
  const untimedWidth = options.goal
    ? Math.round((x - start) * options.untimedShare)
    : 0;
  g.fillStyle = "#e0d8b8";
  for (let offset = 0; offset < untimedWidth; offset += 4) {
    g.fillRect(start + offset, 126, Math.min(2, untimedWidth - offset), 1);
  }
  if (options.goal && options.progress >= 1) {
    [0.13, 0.52, 0.91].slice(0, goalLights).forEach((ratio) => {
      const lampX = Math.round(width * ratio);
      g.fillStyle = "rgba(255,232,151,.18)";
      g.fillRect(lampX - 7, 53, 15, 6);
      g.fillStyle = "#fff4b2";
      g.fillRect(lampX - 5, 55, 11, 2);
    });
  }
  g.fillStyle = "rgba(44,37,45,.48)";
  g.fillRect(x - 3, 118, 17, 2);
  const sprite = options.running
    ? runnerFrames[frame % runnerFrames.length]
    : standing;
  const palette: Record<string, string> = {
    h: "#2b2638",
    s: "#d69776",
    f: "#ffd2a2",
    j: options.color || jersey,
    l: "#778d6e",
    b: "#37384c",
    w: "#f8e8c0",
  };
  const scale = 2,
    top = TRACK_Y - 18 - (options.running && frame % 2 ? 1 : 0);
  sprite.forEach((row, ry) =>
    [...row].forEach((cell, rx) => {
      if (palette[cell]) {
        g.fillStyle = palette[cell];
        g.fillRect(x - 7 + rx * scale, top + ry * scale, scale, scale);
      }
    }),
  );
}

export function TrackScene(props: TrackProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const options = useRef(props);
  const redraw = useRef<() => void>(() => {});
  useEffect(() => {
    options.current = props;
    redraw.current();
  }, [props]);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let background: HTMLCanvasElement | null = null;
    let frame = 0;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lastProgress = options.current.progress;
    let celebrationAt = 0;
    const paint = () => {
      const p = options.current.progress;
      if (
        lastProgress < 1 &&
        p >= 1 &&
        options.current.running &&
        !motion.matches
      )
        celebrationAt = performance.now();
      lastProgress = p;
      const lit = celebrationAt
        ? Math.min(3, 1 + Math.floor((performance.now() - celebrationAt) / 300))
        : 3;
      if (background) drawFrame(ctx, background, options.current, frame, lit);
    };
    redraw.current = paint;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(
        80,
        Math.round((TOTAL_HEIGHT * rect.width) / Math.max(1, rect.height)),
      );
      if (background?.width === width) return;
      el.width = width;
      el.height = TOTAL_HEIGHT;
      background = scene(width);
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    let interval: number | undefined;
    const animate = () => {
      window.clearInterval(interval);
      if (!props.running || motion.matches || document.hidden) {
        frame = 0;
        paint();
        return;
      }
      interval = window.setInterval(() => {
        frame++;
        paint();
      }, 160);
    };
    animate();
    motion.addEventListener("change", animate);
    document.addEventListener("visibilitychange", animate);
    return () => {
      observer.disconnect();
      window.clearInterval(interval);
      motion.removeEventListener("change", animate);
      document.removeEventListener("visibilitychange", animate);
      redraw.current = () => {};
    };
  }, [props.running]);
  return (
    <canvas className={styles.trackCanvas} ref={canvas} aria-hidden="true" />
  );
}
