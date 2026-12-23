// Déclaration minimale de node:fs pour les tests vitest (le projet n'installe pas @types/node).
declare module 'node:fs' {
  export function readFileSync(chemin: string | URL): Uint8Array;
}
