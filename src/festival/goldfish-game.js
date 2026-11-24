// 금붕어 뜨기 on the screen: the tub seen from above on a canvas, the fish of
// a round (goldfish-sim.js), rain on the water, the paper scoop under the
// pointer and the bowl the catch goes into. It knows nothing of the room: the
// sheet (goldfish.js) starts a round and hears how it ended.
import { FISH, GOLDFISH } from "../../shared/goldfish.js";
import { POI, WATER, createRound, drift, step, stop } from "./goldfish-sim.js";

/** The tub around the water, in metres: the white rim and the blue wall outside it. */
const RIM = 0.026;
const WALL = 0.03;
/** On a touch screen the scoop rides this many CSS pixels above the finger, so the finger does not hide it. */
const FINGER = 54;
/** Rain rings a second on the water. */
const RAIN = 7;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * sound(key, { volume, rate })  plays a recording of the game's (audio.js)
 * onEnd({ caught, ms, why })    the round is over: why "torn", "time", "empty" or "closed"
 */
export function createScoopGame({ sound = () => {}, onEnd = () => {} } = {}) {
  const node = el("div", "gf");
  const canvas = el("canvas", "gf-water");
  canvas.setAttribute("aria-label", "금붕어 수조. 누르면 포이가 물에 들어가고, 떼면 들어 올립니다.");
  canvas.setAttribute("role", "img");
  const hud = el("div", "gf-hud");
  const clock = el("p", "gf-clock");
  const score = el("p", "gf-score");
  const paper = el("div", "gf-paper");
  paper.setAttribute("role", "meter");
  paper.setAttribute("aria-label", "포이 종이");
  paper.setAttribute("aria-valuemin", "0");
  paper.setAttribute("aria-valuemax", "100");
  const paperTrack = el("span", "gf-track");
  const paperFill = el("i");
  paperTrack.append(paperFill);
  paper.append(el("small", "", "종이"), paperTrack);
  hud.append(clock, score, paper);
  const bowl = el("div", "gf-bowl");
  const bowlCanvas = el("canvas");
  const bowlCount = el("b", "gf-bowl-count", "0");
  bowl.append(bowlCanvas, bowlCount);
  const panel = el("div", "gf-panel");
  panel.hidden = true;
  node.append(canvas, hud, bowl, panel);

  const ctx = canvas.getContext("2d");
  const bowlCtx = bowlCanvas.getContext("2d");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let round = null;
  let playing = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let view = { w: 1, h: 1, dpr: 1, s: 1, ox: 0, oy: 0, turned: false };
  const pointer = { x: -1, y: -1, down: false, id: null, touch: false, inside: false };
  const ripples = [];
  const drops = [];
  const flying = [];
  const pops = [];
  const inBowl = [];
  let tear = null;
  let shake = 0;
  let rainAt = 0;

  // The tub's metres to the canvas and back. On a tall screen the tub stands on end.
  const toScreen = (u, v) =>
    view.turned ? [view.ox + v * view.s, view.oy + u * view.s] : [view.ox + u * view.s, view.oy + (WATER.across - v) * view.s];
  const toWater = (x, y) =>
    view.turned ? [(y - view.oy) / view.s, (x - view.ox) / view.s] : [(x - view.ox) / view.s, WATER.across - (y - view.oy) / view.s];
  /** The way "along the tub" points on the screen, for drawing a fish heading `angle`. */
  const screenAngle = (angle) => (view.turned ? Math.atan2(Math.cos(angle), Math.sin(angle)) : Math.atan2(-Math.sin(angle), Math.cos(angle)));

  function layout() {
    const box = node.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, box.width);
    const h = Math.max(1, box.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const turned = h > w * 1.05;
    const edge = RIM + WALL;
    const long = WATER.long + edge * 2;
    const across = WATER.across + edge * 2;
    // Room above for the clock and below for the bowl.
    const top = turned ? 64 : 56;
    const bottom = turned ? 96 : 24;
    const side = turned ? 12 : 120;
    const fit = turned
      ? Math.min((w - side * 2) / across, (h - top - bottom) / long)
      : Math.min((w - side * 2) / long, (h - top - bottom) / across);
    const s = Math.max(40, fit);
    const ow = (turned ? WATER.across : WATER.long) * s;
    const oh = (turned ? WATER.long : WATER.across) * s;
    view = { w, h, dpr, s, turned, ox: (w - ow) / 2, oy: top + (h - top - bottom - oh) / 2 };
    node.classList.toggle("turned", turned);
    const size = turned ? 84 : 104;
    bowlCanvas.width = bowlCanvas.height = Math.round(size * dpr);
    bowl.style.setProperty("--bowl", size + "px");
  }

  // ------------------------------------------------------------------ input
  function aim(event) {
    const box = canvas.getBoundingClientRect();
    pointer.touch = event.pointerType !== "mouse";
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top - (pointer.touch ? FINGER : 0);
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (!playing || pointer.id !== null) return;
    event.preventDefault();
    pointer.id = event.pointerId;
    canvas.setPointerCapture?.(event.pointerId);
    aim(event);
    pointer.down = true;
    pointer.inside = true;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (pointer.id !== null && event.pointerId !== pointer.id) return;
    if (pointer.id === null && event.pointerType !== "mouse") return;
    aim(event);
    pointer.inside = true;
  });
  const release = (event) => {
    if (event.pointerId !== pointer.id) return;
    pointer.id = null;
    pointer.down = false;
    if (pointer.touch) pointer.inside = false;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && pointer.id === null) pointer.inside = false;
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  // ------------------------------------------------------------------ effects
  function ring(u, v, size, strength = 1) {
    if (ripples.length > 60) ripples.shift();
    ripples.push({ u, v, age: 0, life: 0.9 + size * 8, size, strength });
  }
  function splash(u, v, count, power) {
    if (reduced) count = Math.ceil(count / 3);
    for (let n = 0; n < count; n += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.4 + Math.random() * 0.8);
      drops.push({ u, v, du: Math.cos(angle) * speed, dv: Math.sin(angle) * speed, up: 0.6 + Math.random() * 0.8, age: 0, life: 0.35 + Math.random() * 0.3 });
    }
  }
  function bowlPoint() {
    const box = bowl.getBoundingClientRect();
    const home = canvas.getBoundingClientRect();
    return [box.left - home.left + box.width / 2, box.top - home.top + box.height / 2];
  }

  function hear(happened) {
    for (const what of happened) {
      if (what.type === "dip") {
        ring(what.u, what.v, 0.03, 1.2);
        splash(what.u, what.v, 6, 0.25);
        sound("dripB", { volume: 0.45, rate: 0.75 });
      }
      if (what.type === "lift") {
        ring(what.u, what.v, 0.04, 1);
        splash(what.u, what.v, 8, 0.3);
        sound("dripA", { volume: 0.45, rate: 1.05 });
      }
      if (what.type === "catch") {
        const fish = round.fish[what.fish];
        ring(what.u, what.v, 0.05, 1.4);
        splash(what.u, what.v, 14, 0.45);
        flying.push({ fish, from: toScreen(what.u, what.v), age: 0, life: reduced ? 0.15 : 0.55 });
        pops.push({ text: `+${what.points}`, at: toScreen(what.u, what.v), age: 0, gold: what.kind === "gold" });
        sound("dripC", { volume: 0.7, rate: what.kind === "gold" ? 1.5 : 1.25 });
        if (what.kind !== "red") sound("canClink", { volume: 0.25, rate: what.kind === "gold" ? 1.6 : 1.2 });
      }
      if (what.type === "tear") {
        tear = { u: what.u, v: what.v, age: 0, seed: Math.random() * 1000 };
        shake = reduced ? 0 : 0.35;
        ring(what.u, what.v, 0.06, 1.6);
        splash(what.u, what.v, 18, 0.5);
        if (what.fish !== null) pops.push({ text: "앗!", at: toScreen(what.u, what.v), age: 0, gold: false });
        sound("noren", { volume: 0.9, rate: 1.7 });
        sound("dripB", { volume: 0.6, rate: 0.6 });
      }
      if (what.type === "refill") {
        // The keeper's handful lands by the wall it swims in from.
        for (const id of what.fish) ring(round.fish[id].u, round.fish[id].v, 0.035, 1.1);
        sound("dripA", { volume: 0.35, rate: 0.85 });
      }
      if (what.type === "end") finish(what.why);
    }
  }

  function finish(why) {
    if (!playing) return;
    playing = false;
    pointer.down = false;
    pointer.id = null;
    if (why === "closed") stop(round);
    if (why === "time" || why === "empty") sound("clap", { volume: 0.35, rate: 1.1 });
    drawHud();
    onEnd({ caught: { ...round.caught }, ms: Math.round(round.ms), why });
  }

  // ------------------------------------------------------------------ drawing
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawTub() {
    const { s, ox, oy, turned } = view;
    const ww = (turned ? WATER.across : WATER.long) * s;
    const wh = (turned ? WATER.long : WATER.across) * s;
    const rim = RIM * s;
    const wall = WALL * s;
    // The ground and the pallet the tub stands on, lit by the bulb over it.
    const glow = ctx.createRadialGradient(ox + ww / 2, oy + wh / 2, 0, ox + ww / 2, oy + wh / 2, Math.max(view.w, view.h) * 0.75);
    glow.addColorStop(0, "#3b3128");
    glow.addColorStop(1, "#0c0d14");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(ox - rim - wall + 6, oy - rim - wall + 10, ww + 2 * (rim + wall), wh + 2 * (rim + wall), rim * 1.6);
    ctx.fill();
    // Blue plastic wall, white rim, pale floor.
    const blue = ctx.createLinearGradient(0, oy - rim - wall, 0, oy + wh + rim + wall);
    blue.addColorStop(0, "#3d83e0");
    blue.addColorStop(1, "#1f4fa8");
    ctx.fillStyle = blue;
    roundRect(ox - rim - wall, oy - rim - wall, ww + 2 * (rim + wall), wh + 2 * (rim + wall), rim * 1.6);
    ctx.fill();
    ctx.fillStyle = "#eef2f8";
    roundRect(ox - rim, oy - rim, ww + 2 * rim, wh + 2 * rim, rim);
    ctx.fill();
    const floor = ctx.createLinearGradient(ox, oy, ox, oy + wh);
    floor.addColorStop(0, "#7fc6ea");
    floor.addColorStop(1, "#5fb0dc");
    ctx.fillStyle = floor;
    roundRect(ox, oy, ww, wh, rim * 0.5);
    ctx.fill();
  }

  /** The light of the bulb on the water and the flicker on the floor. */
  function drawLight() {
    const { s, ox, oy, turned } = view;
    const ww = (turned ? WATER.across : WATER.long) * s;
    const wh = (turned ? WATER.long : WATER.across) * s;
    ctx.save();
    roundRect(ox, oy, ww, wh, RIM * s * 0.5);
    ctx.clip();
    if (!reduced) {
      ctx.globalAlpha = 0.09;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1, s * 0.004);
      for (let n = 0; n < 7; n += 1) {
        ctx.beginPath();
        for (let k = 0; k <= 24; k += 1) {
          const u = (k / 24) * WATER.long;
          const v = ((n + 0.5) / 7) * WATER.across + Math.sin(u * 13 + time * 1.3 + n * 1.7) * 0.012 + Math.sin(u * 29 - time * 0.9) * 0.005;
          const [x, y] = toScreen(u, v);
          if (k) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const [bx, by] = toScreen(WATER.long * 0.5, WATER.across * 0.62);
    const warm = ctx.createRadialGradient(bx, by, 0, bx, by, Math.max(ww, wh) * 0.6);
    warm.addColorStop(0, "rgba(255, 214, 150, 0.32)");
    warm.addColorStop(0.5, "rgba(255, 190, 120, 0.08)");
    warm.addColorStop(1, "rgba(0, 18, 50, 0.38)");
    ctx.fillStyle = warm;
    ctx.fillRect(ox, oy, ww, wh);
    // The bulb itself, mirrored in the water.
    const wobble = reduced ? 0 : Math.sin(time * 2.1) * 0.004;
    const [rx, ry] = toScreen(WATER.long * 0.5 + wobble, WATER.across * 0.62);
    const shine = ctx.createRadialGradient(rx, ry, 0, rx, ry, s * 0.06);
    shine.addColorStop(0, "rgba(255, 246, 220, 0.85)");
    shine.addColorStop(0.35, "rgba(255, 220, 160, 0.25)");
    shine.addColorStop(1, "rgba(255, 220, 160, 0)");
    ctx.fillStyle = shine;
    ctx.fillRect(rx - s * 0.06, ry - s * 0.06, s * 0.12, s * 0.12);
    ctx.restore();
  }

  /** One fish on `g`, `len` pixels from nose to tail, its nose toward `angle`. */
  function drawFish(g, one, x, y, angle, len, alpha = 1) {
    const { coat } = one;
    const swing = reduced ? 0 : Math.sin(one.phase) * (0.25 + one.speed * 2);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.globalAlpha = alpha;
    // Tail: two soft lobes that swing.
    g.save();
    g.translate(-len * 0.38, 0);
    g.rotate(swing * 0.8);
    g.fillStyle = coat.fin;
    g.globalAlpha = alpha * 0.85;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-len * 0.3, -len * 0.32, -len * 0.48, -len * 0.22);
    g.quadraticCurveTo(-len * 0.34, 0, -len * 0.48, len * 0.22);
    g.quadraticCurveTo(-len * 0.3, len * 0.32, 0, 0);
    g.fill();
    g.restore();
    g.globalAlpha = alpha;
    // Side fins.
    g.fillStyle = coat.fin;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.ellipse(len * 0.1, side * len * 0.16, len * 0.1, len * 0.05, side * (0.9 + swing * 0.3), 0, Math.PI * 2);
      g.fill();
    }
    // Body: round at the head, narrowing to the tail, bending with the swim.
    const bend = swing * len * 0.08;
    const body = g.createLinearGradient(0, -len * 0.18, 0, len * 0.18);
    body.addColorStop(0, coat.body);
    body.addColorStop(0.5, coat.belly);
    body.addColorStop(1, coat.body);
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(len * 0.36, 0);
    g.bezierCurveTo(len * 0.34, -len * 0.2, len * 0.02, -len * 0.21, -len * 0.2, -len * 0.1 + bend);
    g.quadraticCurveTo(-len * 0.4, -len * 0.04 + bend, -len * 0.42, bend);
    g.quadraticCurveTo(-len * 0.4, len * 0.04 + bend, -len * 0.2, len * 0.1 + bend);
    g.bezierCurveTo(len * 0.02, len * 0.21, len * 0.34, len * 0.2, len * 0.36, 0);
    g.fill();
    if (coat.spots) {
      g.fillStyle = coat.spots;
      g.beginPath();
      g.ellipse(len * 0.12, -len * 0.04, len * 0.09, len * 0.07, 0.4, 0, Math.PI * 2);
      g.ellipse(-len * 0.12, len * 0.05, len * 0.08, len * 0.05, -0.3, 0, Math.PI * 2);
      g.fill();
    }
    // Back line.
    g.strokeStyle = "rgba(0,0,0,0.18)";
    g.lineWidth = Math.max(1, len * 0.03);
    g.beginPath();
    g.moveTo(len * 0.22, 0);
    g.quadraticCurveTo(0, bend * 0.5, -len * 0.3, bend);
    g.stroke();
    // Eyes: a 데메킨's stand out from the head.
    const eye = coat.eyes ? len * 0.075 : len * 0.04;
    const eyeOut = coat.eyes ? len * 0.17 : len * 0.12;
    for (const side of [-1, 1]) {
      g.fillStyle = coat.eyes ? "#2e2c38" : "#ffffff";
      g.beginPath();
      g.arc(len * 0.24, side * eyeOut, eye, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#111";
      g.beginPath();
      g.arc(len * 0.25, side * eyeOut, eye * 0.55, 0, Math.PI * 2);
      g.fill();
    }
    if (coat.shine) {
      g.globalCompositeOperation = "lighter";
      g.fillStyle = `rgba(255, 240, 160, ${0.25 + 0.15 * Math.sin(time * 4 + one.phase)})`;
      g.beginPath();
      g.ellipse(len * 0.05, 0, len * 0.34, len * 0.16, 0, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = "source-over";
    }
    g.restore();
  }

  function drawSchool() {
    for (const one of round.fish) {
      if (one.gone) continue;
      const [x, y] = toScreen(one.u, one.v);
      const angle = screenAngle(one.heading);
      // A shadow on the floor, a little off to the side the bulb is not.
      const drop = view.s * (0.006 + one.depth * 0.008);
      ctx.fillStyle = "rgba(10, 40, 80, 0.13)";
      ctx.beginPath();
      ctx.ellipse(x + drop * 0.5, y + drop, one.size * view.s * 0.3, one.size * view.s * 0.1, angle, 0, Math.PI * 2);
      ctx.fill();
      drawFish(ctx, one, x, y, angle, one.size * view.s, 0.78 + 0.22 * (1 - one.depth));
    }
  }

  function drawRipples(dt) {
    ctx.save();
    const { s, ox, oy, turned } = view;
    roundRect(ox, oy, (turned ? WATER.across : WATER.long) * s, (turned ? WATER.long : WATER.across) * s, RIM * s * 0.5);
    ctx.clip();
    for (let n = ripples.length - 1; n >= 0; n -= 1) {
      const ripple = ripples[n];
      ripple.age += dt;
      const k = ripple.age / ripple.life;
      if (k >= 1) {
        ripples.splice(n, 1);
        continue;
      }
      const [x, y] = toScreen(ripple.u, ripple.v);
      const radius = (ripple.size * 0.3 + k * ripple.size * 2.2) * s;
      ctx.strokeStyle = `rgba(235, 248, 255, ${(1 - k) * 0.45 * ripple.strength})`;
      ctx.lineWidth = Math.max(1, s * 0.003 * (1 - k * 0.5));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (ripple.size > 0.02) {
        ctx.beginPath();
        ctx.arc(x, y, radius * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawDrops(dt) {
    for (let n = drops.length - 1; n >= 0; n -= 1) {
      const drop = drops[n];
      drop.age += dt;
      if (drop.age >= drop.life) {
        if (Math.random() < 0.3) ring(drop.u, drop.v, 0.008, 0.6);
        drops.splice(n, 1);
        continue;
      }
      drop.u += drop.du * dt;
      drop.v += drop.dv * dt;
      const k = drop.age / drop.life;
      const lift = Math.sin(k * Math.PI) * drop.up * view.s * 0.03;
      const [x, y] = toScreen(drop.u, drop.v);
      ctx.fillStyle = `rgba(225, 245, 255, ${0.9 - k * 0.6})`;
      ctx.beginPath();
      ctx.arc(x, y - lift, Math.max(1.2, view.s * 0.0035), 0, Math.PI * 2);      ctx.fill();
    }
  }

  function drawPoi() {
    const { poi } = round;
    const [x, y] = toScreen(poi.u, poi.v);
    const r = POI.radius * view.s;
    const under = poi.wet;
    const lift = (1 - under) * view.s * 0.012;
    ctx.save();
    ctx.translate(x, y - lift);
    // The handle points to the guest.
    const toward = view.turned ? 0 : Math.PI / 2;
    if (!under) {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.arc(view.s * 0.01, lift + view.s * 0.014, r * 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.rotate(toward);
    ctx.fillStyle = "#f5f1ea";
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1;
    roundRect(r * 0.86, -r * 0.13, r * 2.1, r * 0.26, r * 0.1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // The paper: dry white, then grey and see-through as it soaks, with holes when it is about to go.
    const strength = poi.paper;
    if (!poi.torn) {
      ctx.fillStyle = `rgba(250, 250, 246, ${0.88 - under * 0.42 - (1 - strength) * 0.18})`;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      if (strength < 0.45) {
        ctx.fillStyle = "rgba(60, 110, 150, 0.55)";
        const holes = Math.ceil((0.45 - strength) * 14);
        for (let n = 0; n < holes; n += 1) {
          const a = n * 2.4 + 0.7;
          const d = r * (0.2 + ((n * 37) % 10) / 16);
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.09, r * 0.06, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (tear) {
      // Shreds hanging off the frame.
      ctx.fillStyle = "rgba(245, 245, 240, 0.7)";
      for (let n = 0; n < 7; n += 1) {
        const a = n * 0.9 + tear.seed;
        const sag = Math.min(1, tear.age * 3);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a + 0.35) * r, Math.sin(a + 0.35) * r);
        ctx.lineTo(Math.cos(a + 0.18) * r * (0.55 - sag * 0.2), Math.sin(a + 0.18) * r * (0.55 - sag * 0.2) + sag * r * 0.15);
        ctx.fill();
      }
    }
    // The frame.
    ctx.strokeStyle = "#e8433a";
    ctx.lineWidth = Math.max(2, r * 0.13);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.97, Math.PI * 1.1, Math.PI * 1.6);
    ctx.stroke();
    ctx.restore();
    if (under > 0.05) {
      // Under the water: the water's tint over it.
      ctx.fillStyle = `rgba(70, 150, 200, ${under * 0.28})`;
      ctx.beginPath();
      ctx.arc(x, y - lift, r * 1.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFlying(dt) {
    const [bx, by] = bowlPoint();
    for (let n = flying.length - 1; n >= 0; n -= 1) {
      const fly = flying[n];
      fly.age += dt;
      const k = Math.min(1, fly.age / fly.life);
      const ease = 1 - (1 - k) ** 2;
      const x = fly.from[0] + (bx - fly.from[0]) * ease;
      const y = fly.from[1] + (by - fly.from[1]) * ease - Math.sin(k * Math.PI) * view.s * 0.12;
      fly.fish.phase += dt * 30;
      drawFish(ctx, fly.fish, x, y, Math.atan2(by - fly.from[1], bx - fly.from[0]) + Math.sin(fly.age * 30) * 0.5, fly.fish.size * view.s * (1 - k * 0.45));
      if (k >= 1) {
        flying.splice(n, 1);
        inBowl.push({ fish: fly.fish, angle: Math.random() * Math.PI * 2, at: time });
        bowl.classList.remove("plop");
        void bowl.offsetWidth;
        bowl.classList.add("plop");
        drawHud();
      }
    }
  }

  function drawPops(dt) {
    for (let n = pops.length - 1; n >= 0; n -= 1) {
      const pop = pops[n];
      pop.age += dt;
      if (pop.age > 1.1) {
        pops.splice(n, 1);
        continue;
      }
      const size = Math.max(18, view.s * 0.04) * (pop.gold ? 1.4 : 1);
      ctx.font = `800 ${size}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(20, 20, 30, 0.6)";
      ctx.fillStyle = pop.gold ? "#ffd84a" : "#fff6e6";
      ctx.globalAlpha = Math.min(1, (1.1 - pop.age) * 3);
      const y = pop.at[1] - pop.age * view.s * 0.08 - view.s * 0.04;
      ctx.strokeText(pop.text, pop.at[0], y);
      ctx.fillText(pop.text, pop.at[0], y);
      ctx.globalAlpha = 1;
    }
  }

  function drawBowl() {
    const size = bowlCanvas.width;
    const c = bowlCtx;
    c.clearRect(0, 0, size, size);
    const r = size * 0.42;
    const mid = size / 2;
    const water = c.createRadialGradient(mid, mid * 0.9, 0, mid, mid, r);
    water.addColorStop(0, "#a8dcf4");
    water.addColorStop(1, "#5aa6d6");
    c.fillStyle = water;
    c.beginPath();
    c.arc(mid, mid, r, 0, Math.PI * 2);
    c.fill();
    inBowl.forEach((item, n) => {
      const age = time - item.at;
      const orbit = r * (0.25 + (n % 3) * 0.17);
      const a = item.angle + age * (0.6 + (n % 2) * 0.3) * (n % 2 ? -1 : 1);
      const wobble = Math.max(0, 1 - age * 2) * Math.sin(age * 40) * 0.4;
      const x = mid + Math.cos(a) * orbit;
      const y = mid + Math.sin(a) * orbit;
      item.fish.phase += 0.15;
      drawFish(c, item.fish, x, y, a + (n % 2 ? -Math.PI / 2 : Math.PI / 2) + wobble, size * 0.3);
    });
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = size * 0.05;
    c.beginPath();
    c.arc(mid, mid, r, 0, Math.PI * 2);
    c.stroke();
  }

  function drawHud() {
    if (!round) return;
    const left = Math.max(0, Math.ceil((GOLDFISH.roundMs - round.ms) / 1000));
    clock.textContent = `${left}초`;
    clock.classList.toggle("hurry", playing && left <= 10);
    const fish = round.caught.red + round.caught.black + round.caught.gold;
    const points = Object.entries(round.caught).reduce((sum, [kind, n]) => sum + n * FISH[kind].points, 0);
    score.textContent = `${fish}마리 · ${points}점`;
    const strength = Math.round(round.poi.paper * 100);
    paperFill.style.width = strength + "%";
    paper.classList.toggle("weak", strength < 30);
    paper.setAttribute("aria-valuenow", String(strength));
    bowlCount.textContent = String(inBowl.length + (playing ? 0 : flying.length));
  }

  function draw(dt) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      ctx.translate(Math.sin(time * 70) * shake * 14, Math.cos(time * 53) * shake * 8);
    }
    drawTub();
    if (!round) return;
    const submerged = round.poi.wet > 0.5;
    if (submerged && pointer.inside) drawPoi();
    drawSchool();
    drawLight();
    drawRipples(dt);
    if ((!submerged && (pointer.inside || round.poi.torn)) || (!pointer.inside && round.poi.torn)) drawPoi();
    drawDrops(dt);
    drawFlying(dt);
    drawPops(dt);
    if (tear) tear.age += dt;
  }

  function tick(at) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (at - last) / 1000 : 0);
    last = at;
    time += dt;
    if (round && playing) {
      const [u, v] = pointer.inside ? toWater(pointer.x, pointer.y) : [round.poi.u, -1];
      const input = { u, v, down: pointer.down };
      // Small steps keep the school smooth on a slow frame.
      const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
      for (let n = 0; n < steps && playing; n += 1) hear(step(round, dt / steps, input));
    } else if (round) drift(round, dt);
    rainAt += dt * RAIN * (reduced ? 0.4 : 1);
    while (rainAt >= 1) {
      rainAt -= 1;
      ring(Math.random() * WATER.long, Math.random() * WATER.across, 0.006 + Math.random() * 0.01, 0.8);
    }
    draw(dt);
    drawBowl();
    if (playing) drawHud();
  }

  const resize = new ResizeObserver(() => {
    layout();
    draw(0);
  });
  resize.observe(node);

  return {
    node,
    /** Fills the tub for a look before the round: the fish swim, nothing counts. */
    show(seed = Date.now()) {
      round = createRound(seed);
      round.over = "waiting";
      inBowl.length = 0;
      flying.length = 0;
      tear = null;
      drawHud();
      if (!frame) frame = requestAnimationFrame(tick);
    },
    /** The round begins with the tub as it is. */
    begin() {
      if (!round || round.ms > 0) this.show();
      round.over = null;
      round.ms = 0;
      playing = true;
      last = 0;
      drawHud();
    },
    /** Ends a round that is on (the sheet closed, the page hid): what it caught so far counts. */
    end(why = "closed") {
      finish(why);
    },
    get playing() {
      return playing;
    },
    /** Puts `content` over the tub (the start and the result), or takes it away with null. */
    panel(content) {
      panel.hidden = !content;
      panel.replaceChildren(...(content ? [content] : []));
    },
    /** What is on the screen, in CSS pixels of the page, for the browser test. */
    describe() {
      const box = canvas.getBoundingClientRect();
      const at = (u, v) => {
        const [x, y] = toScreen(u, v);
        return { x: Math.round(box.left + x), y: Math.round(box.top + y) };
      };
      return {
        playing,
        turned: view.turned,
        ms: round ? Math.round(round.ms) : 0,
        paper: round ? Math.round(round.poi.paper * 1000) / 1000 : 1,
        torn: round?.poi.torn ?? false,
        down: round?.poi.down ?? false,
        poi: round ? at(round.poi.u, round.poi.v) : null,
        caught: round ? { ...round.caught } : null,
        over: round?.over ?? null,
        fish: round ? round.fish.filter((one) => !one.gone).map((one) => ({ id: one.id, kind: one.kind, ...at(one.u, one.v) })) : [],
        water: { from: at(0, WATER.across), to: at(WATER.long, 0) },
        finger: FINGER,
      };
    },
    dispose() {
      cancelAnimationFrame(frame);
      frame = 0;
      resize.disconnect();
    },
  };
}
