// Ce que le jeu accepte comme mot : le dictionnaire complet, corrigé par les joueurs (mots ajoutés ou retirés,
// partagés par tous via le serveur), et la liste des mots courants que l'ordinateur des niveaux 1 et 2 s'impose.
import type { Dictionnaire } from './dico';

export interface Ajustements {
  ajoutes: string[];
  retires: string[];
}

export class Lexique {
  private ajoutes = new Set<string>();
  private retires = new Set<string>();

  constructor(
    readonly complet: Dictionnaire,
    readonly courants: Dictionnaire | null = null,
    ajustements?: Ajustements,
    readonly faciles: Dictionnaire | null = null,
  ) {
    if (ajustements) this.ajuster(ajustements);
  }

  ajuster(a: Ajustements) {
    this.ajoutes = new Set(a.ajoutes);
    this.retires = new Set(a.retires);
  }

  get aDesRetraits() {
    return this.retires.size > 0;
  }

  /** Mot accepté dans une partie. */
  contient(mot: string): boolean {
    if (this.retires.has(mot)) return false;
    return this.ajoutes.has(mot) || this.complet.contient(mot);
  }

  /** Mot assez courant pour l'ordinateur des niveaux simples (un mot ajouté par les joueurs compte comme courant). */
  courant(mot: string): boolean {
    if (!this.contient(mot)) return false;
    return this.ajoutes.has(mot) || !this.courants || this.courants.contient(mot);
  }

  /** Mot très courant : vocabulaire de l'ordinateur débutant. */
  facile(mot: string): boolean {
    if (!this.contient(mot)) return false;
    return this.ajoutes.has(mot) || !this.faciles || this.faciles.contient(mot);
  }

  /** Origine d'un mot, pour la page d'administration. */
  statut(mot: string) {
    return {
      dictionnaire: this.complet.contient(mot),
      courant: this.courants?.contient(mot) ?? false,
      facile: this.faciles?.contient(mot) ?? false,
      ajoute: this.ajoutes.has(mot),
      retire: this.retires.has(mot),
      accepte: this.contient(mot),
    };
  }
}
