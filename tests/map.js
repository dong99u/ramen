// 지도: the walkable ground and what stands on it, for the tests that hold a
// table of places to the map (tests/demae.test.js). The walls are read from
// the models and the contract, never written down again here.
import { readFileSync } from "node:fs";
import { STANDS, standBox } from "../shared/rally.js";
import { STREET, onStreet } from "../shared/street.js";
import { colBoxes } from "../tools/col-boxes.mjs";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));

/** A guest's body on the ground: a disc this wide (src/config.js `AVATAR.radius`). */
export const RADIUS = 0.27;
const CELL = 0.1;

/** Every upright box a walking guest is stopped by: the col_ boxes of the alley, the cart and the festival, the park's, and the stamp stands. */
export async function mapWalls() {
  const park = Object.entries(world.park.boxes).map(([name, box]) => ({ name, ...box }));
  const stands = STANDS.map((stand) => ({ name: "stamp_stand_" + stand.id, ...standBox(stand) }));
  return [...(await colBoxes("alley")), ...(await colBoxes("yatai")), ...(await colBoxes("festival")), ...park, ...stands];
}

/** Metres from (x, z) to an upright box: 0 inside it. */
export const gapTo = (box, x, z) => Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));

/**
 * The ground a guest's body can stand on, as a 0.1 m grid over the walkable
 * outline with every box of `walls` taken out (a box whose foot is off the
 * ground stops nobody's feet). `metresFrom(spot)` answers a function of a
 * spot: the metres of the shortest walk between the two over the grid, in
 * straight and diagonal steps, or Infinity where there is none.
 */
export function walkGrid(walls) {
  const minX = Math.min(...STREET.map((rect) => rect.minX));
  const minZ = Math.min(...STREET.map((rect) => rect.minZ));
  const cols = Math.ceil((Math.max(...STREET.map((rect) => rect.maxX)) - minX) / CELL) + 1;
  const rows = Math.ceil((Math.max(...STREET.map((rect) => rect.maxZ)) - minZ) / CELL) + 1;
  const open = new Uint8Array(cols * rows);
  const solid = walls.filter((box) => (box.minY ?? 0) < 0.3);
  for (let row = 0; row < rows; row += 1)
    for (let col = 0; col < cols; col += 1) {
      const [x, z] = [minX + col * CELL, minZ + row * CELL];
      open[row * cols + col] = onStreet(x, z) && !solid.some((box) => gapTo(box, x, z) < RADIUS) ? 1 : 0;
    }
  const cellOf = ({ x, z }) => Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL);
  /** The open cell at a spot, or beside it: spots sit between grid points. */
  const openAt = (spot) => [0, 1, -1, cols, -cols, cols + 1, cols - 1, -cols + 1, -cols - 1].map((step) => cellOf(spot) + step).find((cell) => open[cell] === 1) ?? -1;
  const steps = [
    [1, CELL], [-1, CELL], [cols, CELL], [-cols, CELL],
    [cols + 1, CELL * Math.SQRT2], [cols - 1, CELL * Math.SQRT2], [-cols + 1, CELL * Math.SQRT2], [-cols - 1, CELL * Math.SQRT2],
  ];
  return {
    open: (spot) => openAt(spot) >= 0,
    metresFrom(from) {
      const far = new Float64Array(cols * rows).fill(Infinity);
      const start = openAt(from);
      if (start < 0) return () => Infinity;
      // Dijkstra over a small binary heap.
      const heap = [[0, start]];
      far[start] = 0;
      const push = (item) => {
        let n = heap.push(item) - 1;
        while (n > 0 && heap[(n - 1) >> 1][0] > heap[n][0]) {
          [heap[(n - 1) >> 1], heap[n]] = [heap[n], heap[(n - 1) >> 1]];
          n = (n - 1) >> 1;
        }
      };
      const pop = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          for (let n = 0; ; ) {
            const [l, r] = [2 * n + 1, 2 * n + 2];
            let least = n;
            if (l < heap.length && heap[l][0] < heap[least][0]) least = l;
            if (r < heap.length && heap[r][0] < heap[least][0]) least = r;
            if (least === n) break;
            [heap[least], heap[n]] = [heap[n], heap[least]];
            n = least;
          }
        }
        return top;
      };
      while (heap.length) {
        const [gone, at] = pop();
        if (gone > far[at]) continue;
        const col = at % cols;
        for (const [step, cost] of steps) {
          const next = at + step;
          if (next < 0 || next >= open.length || !open[next]) continue;
          if (Math.abs((next % cols) - col) > 1) continue;
          // A diagonal step cuts no corner: both cells beside it are open.
          if (cost > CELL && (!open[at + (step > 0 ? cols : -cols)] || !open[at + ((next % cols) - col)])) continue;
          if (gone + cost < far[next]) {
            far[next] = gone + cost;
            push([gone + cost, next]);
          }
        }
      }
      return (to) => {
        const cell = openAt(to);
        return cell < 0 ? Infinity : far[cell];
      };
    },
  };
}
