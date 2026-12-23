import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nouvellePartie } from './partie';
import type { Reponse, Requete } from './protocole';
import { reglesParDefaut } from './regles';
import type { Coup } from './types';

/** Le worker tourne ici dans le fil de test : on simule `self` et on charge le dico par une URL data:. */
describe('travailleur', () => {
  it('répond aux messages init, contient, verifier, ordinateur, meilleurs', async () => {
    const recues = new Map<number, Reponse>();
    const attentes = new Map<number, () => void>();
    const faux = {
      onmessage: null as ((ev: { data: Requete }) => void) | null,
      postMessage(r: Reponse) {
        recues.set(r.id, r);
        attentes.get(r.id)?.();
      },
    };
    (globalThis as { self?: unknown }).self = faux;
    await import('./travailleur');
    const demander = (r: Requete) =>
      new Promise<Reponse>((ok) => {
        attentes.set(r.id, () => ok(recues.get(r.id)!));
        faux.onmessage!({ data: r });
      });

    const octets = readFileSync(new URL('../../public/dico/mots.bin', import.meta.url));
    let binaire = '';
    for (let i = 0; i < octets.length; i += 8192) binaire += String.fromCharCode(...octets.subarray(i, i + 8192));
    const url = `data:application/octet-stream;base64,${btoa(binaire)}`;

    const init = await demander({ id: 1, type: 'init', url });
    expect(init.ok).toBe(true);
    expect(await demander({ id: 2, type: 'contient', mot: 'CHEVAUX' })).toEqual({ id: 2, ok: true, resultat: true });

    const p = nouvellePartie(reglesParDefaut(), [{ nom: 'A', ordinateur: true, niveau: 3 }, { nom: 'B', ordinateur: false }], 8);
    const o1 = await demander({ id: 3, type: 'ordinateur', partie: p });
    const o2 = await demander({ id: 4, type: 'ordinateur', partie: structuredClone(p) });
    expect(o1.ok).toBe(true);
    if (!o1.ok || !o2.ok) return;
    expect(o2.resultat).toEqual(o1.resultat); // reproductible
    const coup = o1.resultat as Coup;
    if (coup.type === 'pose') {
      const v = await demander({ id: 5, type: 'verifier', partie: p, poses: coup.poses });
      expect(v.ok && (v.resultat as { ok: boolean }).ok).toBe(true);
    }
    const m = await demander({ id: 6, type: 'meilleurs', partie: p, n: 3 });
    expect(m.ok && (m.resultat as unknown[]).length).toBe(3);

    const err = await demander({ id: 7, type: 'ordinateur', partie: { ...p, terminee: true } });
    expect(err.ok).toBe(false);
  });
});
