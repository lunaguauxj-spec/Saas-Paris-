/**
 * Contrôle d'ancrage des réponses de SportIQ AI : chaque pourcentage cité dans la réponse doit
 * correspondre à une valeur renvoyée par le Probability Engine pendant la conversation
 * (ou à son complément, ou à l'écart entre deux valeurs). Sinon la réponse est signalée.
 */

/** Extrait les nombres d'un texte (formats 57,4 / 57.4 / 0,574). */
function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/-?\d+(?:[.,]\d+)?/g)) {
    const v = Number(m[0].replace(',', '.'));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/** Valeurs autorisées (en points de pourcentage) issues des résultats d'outils. */
export function allowedPercentages(toolOutputs: unknown[]): Set<string> {
  const vals: number[] = [];
  const visit = (v: unknown, key = '') => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (Math.abs(v) <= 1 && !/count|n$|_n|observations|samples|games|matches/i.test(key)) vals.push(v * 100);
      vals.push(v);
    } else if (typeof v === 'string') {
      for (const n of numbersIn(v)) vals.push(n);
    } else if (Array.isArray(v)) v.forEach((x) => visit(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, k);
  };
  toolOutputs.forEach((o) => visit(o));
  const pct = vals.filter((v) => v >= -100 && v <= 100);
  const set = new Set<string>();
  const add = (x: number) => {
    set.add(x.toFixed(1));
    set.add(Math.round(x).toFixed(1));
  };
  for (const v of pct) {
    add(v);
    add(100 - v);
  }
  // Écarts entre deux valeurs (ex. « 12,3 points d'écart ») — bornés pour rester tractables
  const top = [...new Set(pct.map((v) => Math.round(v * 10) / 10))].slice(0, 400);
  for (let i = 0; i < top.length; i++) for (let k = i + 1; k < top.length; k++) add(Math.abs(top[i] - top[k]));
  return set;
}

export interface GroundingResult {
  grounded: boolean;
  unverified: string[];
}

/** Vérifie les pourcentages de la réponse (nombres suivis de « % » ou « points »). */
export function checkGrounding(answer: string, allowed: Set<string>, userText = ''): GroundingResult {
  const userNums = new Set(numbersIn(userText).map((n) => n.toFixed(1)));
  const unverified: string[] = [];
  for (const m of answer.matchAll(/(\d+(?:[.,]\d+)?)\s?(%|pts?\b|points? de pourcentage)/gi)) {
    const v = Number(m[1].replace(',', '.'));
    const ok = [v.toFixed(1), (Math.round(v * 10) / 10).toFixed(1)].some((k) => allowed.has(k) || userNums.has(k));
    // tolérance d'arrondi à l'entier
    const intOk = Number.isInteger(v) && [...allowed].some((a) => Math.abs(Number(a) - v) < 0.51);
    if (!ok && !intOk) unverified.push(m[0]);
  }
  return { grounded: unverified.length === 0, unverified: [...new Set(unverified)] };
}
