export const CELL_SIZE = 0.05;

// Five-centimeter occupancy cells include clearance for the player.
export class NavigationGrid {
  constructor(x0, z0, x1, z1, v) {
    this.x0 = x0;
    this.z0 = z0;
    this.nx = Math.ceil((x1 - x0) / CELL_SIZE);
    this.nz = Math.ceil((z1 - z0) / CELL_SIZE);
    this.t = new Uint8Array(this.nx * this.nz);
    if (v) this.t.fill(1);
  }
  livre(x, z) {
    const i = Math.floor((x - this.x0) / CELL_SIZE),
      j = Math.floor((z - this.z0) / CELL_SIZE);
    return i >= 0 && j >= 0 && i < this.nx && j < this.nz && !this.t[i + j * this.nx];
  }
  pinta(x0, z0, x1, z1, v, teste) {
    const a = Math.max(0, Math.ceil((x0 - this.x0) / CELL_SIZE - 0.5)),
      b = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / CELL_SIZE - 0.5)),
      c = Math.max(0, Math.ceil((z0 - this.z0) / CELL_SIZE - 0.5)),
      d = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / CELL_SIZE - 0.5));
    if (!teste) {
      if (b >= a) for (let j = c; j <= d; j++) this.t.fill(v, a + j * this.nx, b + j * this.nx + 1);
      return;
    }
    for (let j = c; j <= d; j++)
      for (let i = a; i <= b; i++)
        if (teste(this.x0 + (i + 0.5) * CELL_SIZE, this.z0 + (j + 0.5) * CELL_SIZE))
          this.t[i + j * this.nx] = v;
  }
  circulo(x, z, r, v = 1) {
    this.pinta(x - r, z - r, x + r, z + r, v, (a, b) => (a - x) ** 2 + (b - z) ** 2 < r * r);
  }
  barra(a, b, c, d, r, v = 1) {
    const l = (c - a) ** 2 + (d - b) ** 2 || 1e-9;
    this.pinta(
      Math.min(a, c) - r,
      Math.min(b, d) - r,
      Math.max(a, c) + r,
      Math.max(b, d) + r,
      v,
      (x, z) => {
        const u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l));
        return (x - a - (c - a) * u) ** 2 + (z - b - (d - b) * u) ** 2 < r * r;
      },
    );
  }
  poligono(p, v = 1) {
    // Fill between each pair of outline crossings on the scanline.
    const Z = p.map((q) => q[1]),
      c = Math.max(0, Math.ceil((Math.min(...Z) - this.z0) / CELL_SIZE - 0.5)),
      d = Math.min(this.nz - 1, Math.floor((Math.max(...Z) - this.z0) / CELL_SIZE - 0.5));
    for (let j = c; j <= d; j++) {
      const z = this.z0 + (j + 0.5) * CELL_SIZE,
        xs = [];
      for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
        const [a, b] = p[i],
          [e, f] = p[k];
        if (b > z !== f > z) xs.push(((e - a) * (z - b)) / (f - b) + a);
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil((xs[i] - this.x0) / CELL_SIZE - 0.5)),
          b = Math.min(this.nx - 1, Math.floor((xs[i + 1] - this.x0) / CELL_SIZE - 0.5));
        if (b >= a) this.t.fill(v, a + j * this.nx, b + j * this.nx + 1);
      }
    }
  }
  // Search distances from a point, in strides of s cells within a w-meter window.
  alcance(x, z, s, w, destino) {
    const { nx, nz, t } = this,
      ci = Math.floor((x - this.x0) / CELL_SIZE / s),
      cj = Math.floor((z - this.z0) / CELL_SIZE / s),
      R = Math.ceil(w / CELL_SIZE / s),
      i0 = Math.max(0, ci - R),
      j0 = Math.max(0, cj - R),
      W = Math.min(Math.floor((nx - 1) / s), ci + R) - i0 + 1,
      H = Math.min(Math.floor((nz - 1) / s), cj + R) - j0 + 1,
      D = new Int32Array(W * H).fill(-1),
      meio = s >> 1;
    const ok = (i, j) => {
        const a = (i + i0) * s + meio,
          b = (j + j0) * s + meio;
        return a < nx && b < nz && !t[a + b * nx];
      },
      r = {
        D,
        W,
        H,
        cel: (x, z) => {
          const i = Math.floor((x - this.x0) / CELL_SIZE / s) - i0,
            j = Math.floor((z - this.z0) / CELL_SIZE / s) - j0;
          return i < 0 || j < 0 || i >= W || j >= H ? -1 : i + j * W;
        },
        ponto: (k) => [
          this.x0 + (((k % W) + i0) * s + meio + 0.5) * CELL_SIZE,
          this.z0 + ((Math.floor(k / W) + j0) * s + meio + 0.5) * CELL_SIZE,
        ],
        passo: s,
      };
    let ini = r.cel(x, z);
    if (ini < 0) return r;
    if (!ok(ini % W, Math.floor(ini / W))) {
      let m = 1e9,
        q = -1;
      for (let a = -9; a <= 9; a++)
        for (let b = -9; b <= 9; b++) {
          const i = (ini % W) + a,
            j = Math.floor(ini / W) + b;
          if (i >= 0 && j >= 0 && i < W && j < H && a * a + b * b < m && ok(i, j)) {
            m = a * a + b * b;
            q = i + j * W;
          }
        }
      if (q < 0) return r;
      ini = q;
    }
    // Stop when the destination is reached. Keep searching if it is blocked so the caller can use a nearby cell.
    const fim = destino ? r.cel(...destino) : -1,
      F = Array.from({ length: 16 }, () => []);
    F[0].push(ini);
    D[ini] = 0;
    let resta = 1;
    const visita = (m, e) => {
      if (D[m] < 0 || D[m] > e) {
        D[m] = e;
        F[e & 15].push(m);
        resta++;
      }
    };
    for (let d = 0; resta > 0; d++) {
      const f = F[d & 15];
      for (let n = 0; n < f.length; n++) {
        const k = f[n];
        resta--;
        if (D[k] !== d) continue;
        if (k === fim) return r;
        // Require both adjacent cells to be free before taking a diagonal around a corner.
        const i = k % W,
          j = (k - i) / W,
          esq = i > 0 && ok(i - 1, j),
          dir = i + 1 < W && ok(i + 1, j),
          cima = j > 0 && ok(i, j - 1),
          baixo = j + 1 < H && ok(i, j + 1);
        if (esq) visita(k - 1, d + 10);
        if (dir) visita(k + 1, d + 10);
        if (cima) visita(k - W, d + 10);
        if (baixo) visita(k + W, d + 10);
        if (esq && cima && ok(i - 1, j - 1)) visita(k - W - 1, d + 14);
        if (esq && baixo && ok(i - 1, j + 1)) visita(k + W - 1, d + 14);
        if (dir && cima && ok(i + 1, j - 1)) visita(k - W + 1, d + 14);
        if (dir && baixo && ok(i + 1, j + 1)) visita(k + W + 1, d + 14);
      }
      f.length = 0;
    }
    return r;
  }
  reta(a, b) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.ceil(d / 0.04);
    for (let i = 0; i <= n; i++)
      if (!this.livre(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
    return true;
  }
  // Trace the route from the start of the search to cell k.
  volta(r, k, ini) {
    const p = [r.ponto(k)];
    let d = r.D[k];
    while (d > 0) {
      const i = k % r.W,
        j = (k - i) / r.W;
      let m = d,
        q = -1;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const x = i + a,
            y = j + b;
          if (x < 0 || y < 0 || x >= r.W || y >= r.H) continue;
          const e = r.D[x + y * r.W];
          if (e >= 0 && e < m && d - e === (a && b ? 14 : 10)) {
            m = e;
            q = x + y * r.W;
          }
        }
      if (q < 0) break;
      k = q;
      d = m;
      p.push(r.ponto(k));
    }
    p.push(ini);
    p.reverse();
    const s = [p[0]];
    let i = 0;
    while (i < p.length - 1) {
      let j = Math.min(p.length - 1, i + 60);
      while (j > i + 1 && !this.reta(p[i], p[j])) j--;
      s.push(p[j]);
      i = j;
    }
    return s.slice(1);
  }
}

export function findRoute(map, streetMap, position, x, z) {
  const distance = Math.hypot(x - position.x, z - position.z);
  const stride = map === streetMap && distance > 14 ? 4 : 1;
  const search = map.alcance(position.x, position.z, stride, stride > 1 ? 400 : 17, [x, z]);
  let cell = search.cel(x, z);
  if (cell < 0) return null;

  if (search.D[cell] < 0) {
    const target = cell;
    let best = 1e9;
    cell = -1;
    for (let offsetX = -14; offsetX <= 14; offsetX++) {
      for (let offsetZ = -14; offsetZ <= 14; offsetZ++) {
        const column = (target % search.W) + offsetX;
        const row = Math.floor(target / search.W) + offsetZ;
        const candidate = column + row * search.W;
        const distanceSquared = offsetX * offsetX + offsetZ * offsetZ;
        if (
          column >= 0 &&
          row >= 0 &&
          column < search.W &&
          row < search.H &&
          search.D[candidate] >= 0 &&
          distanceSquared < best
        ) {
          best = distanceSquared;
          cell = candidate;
        }
      }
    }
  }

  return cell < 0 ? null : map.volta(search, cell, [position.x, position.z]);
}
