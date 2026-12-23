declare const __VERSION__: string;
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';
/** Adresse d'un fichier de public/, avec la version pour ne jamais servir un ancien fichier en cache. */
export const fichier = (chemin: string) => `${import.meta.env.BASE_URL}${chemin}?v=${VERSION}`;
