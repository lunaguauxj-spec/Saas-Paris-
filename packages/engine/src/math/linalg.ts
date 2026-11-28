/**
 * Algèbre linéaire dense minimale (matrices symétriques définies positives).
 * Les matrices sont stockées en Float64Array ligne par ligne (n×n).
 */
export class SymMatrix {
  readonly n: number;
  readonly data: Float64Array;

  constructor(n: number, data?: Float64Array) {
    this.n = n;
    this.data = data ?? new Float64Array(n * n);
  }

  get(i: number, j: number): number {
    return this.data[i * this.n + j];
  }

  set(i: number, j: number, v: number): void {
    this.data[i * this.n + j] = v;
  }

  add(i: number, j: number, v: number): void {
    this.data[i * this.n + j] += v;
  }

  clone(): SymMatrix {
    return new SymMatrix(this.n, new Float64Array(this.data));
  }

  toArray(): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < this.n; i++) out.push(Array.from(this.data.subarray(i * this.n, (i + 1) * this.n)));
    return out;
  }

  static fromArray(a: number[][]): SymMatrix {
    const n = a.length;
    const m = new SymMatrix(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.set(i, j, a[i][j]);
    return m;
  }
}

/**
 * Décomposition de Cholesky A = L Lᵀ. Ajoute une petite régularisation (jitter) si la matrice
 * n'est pas numériquement définie positive. Renvoie L (triangulaire inférieure).
 */
export function cholesky(A: SymMatrix): SymMatrix {
  const n = A.n;
  let jitter = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const L = new SymMatrix(n);
    const a = A.data;
    const l = L.data;
    let ok = true;
    for (let j = 0; j < n && ok; j++) {
      let sum = a[j * n + j] + jitter;
      for (let k = 0; k < j; k++) sum -= l[j * n + k] * l[j * n + k];
      if (!(sum > 0)) {
        ok = false;
        break;
      }
      const ljj = Math.sqrt(sum);
      l[j * n + j] = ljj;
      for (let i = j + 1; i < n; i++) {
        let s = a[i * n + j];
        for (let k = 0; k < j; k++) s -= l[i * n + k] * l[j * n + k];
        l[i * n + j] = s / ljj;
      }
    }
    if (ok) return L;
    let maxDiag = 0;
    for (let i = 0; i < n; i++) maxDiag = Math.max(maxDiag, Math.abs(a[i * n + i]));
    jitter = jitter === 0 ? Math.max(1e-10, maxDiag * 1e-10) : jitter * 100;
  }
  throw new Error('cholesky: matrice non définie positive');
}

/** Résout L Lᵀ x = b à partir du facteur de Cholesky L. */
export function choleskySolve(L: SymMatrix, b: ArrayLike<number>): Float64Array {
  const n = L.n;
  const l = L.data;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i * n + k] * y[k];
    y[i] = s / l[i * n + i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= l[k * n + i] * x[k];
    x[i] = s / l[i * n + i];
  }
  return x;
}

/** Inverse d'une matrice SPD via Cholesky. */
export function spdInverse(A: SymMatrix): SymMatrix {
  const L = cholesky(A);
  const n = A.n;
  const inv = new SymMatrix(n);
  const e = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    e.fill(0);
    e[j] = 1;
    const col = choleskySolve(L, e);
    for (let i = 0; i < n; i++) inv.set(i, j, col[i]);
  }
  return inv;
}

/** Forme quadratique xᵀ A y. */
export function quadForm(A: SymMatrix, x: ArrayLike<number>, y: ArrayLike<number> = x): number {
  const n = A.n;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    if (xi === 0) continue;
    for (let j = 0; j < n; j++) s += xi * A.data[i * n + j] * y[j];
  }
  return s;
}

/** Forme quadratique pour des vecteurs creux {index: coefficient}. */
/** Matrice accessible en lecture (dense ou diagonale). */
export interface MatrixLike {
  readonly n: number;
  get(i: number, j: number): number;
}

/** Matrice diagonale (covariance approchée des grands modèles). */
export class DiagMatrix implements MatrixLike {
  constructor(readonly diag: Float64Array) {}
  get n(): number {
    return this.diag.length;
  }
  get(i: number, j: number): number {
    return i === j ? this.diag[i] : 0;
  }
}

export function sparseQuadForm(A: MatrixLike, x: Map<number, number>, y: Map<number, number> = x): number {
  let s = 0;
  for (const [i, xi] of x) for (const [j, yj] of y) s += xi * A.get(i, j) * yj;
  return s;
}

/** Tire un vecteur gaussien N(mean, cov) à partir d'un facteur de Cholesky de la covariance. */
export function sampleMvn(mean: ArrayLike<number>, L: SymMatrix, normal: () => number): Float64Array {
  const n = L.n;
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = normal();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = mean[i];
    for (let k = 0; k <= i; k++) s += L.data[i * n + k] * z[k];
    out[i] = s;
  }
  return out;
}
