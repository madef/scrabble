import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

// Version de la mise en ligne : ajoutée aux adresses des modèles, textures et dictionnaire (fichiers de public/,
// que Vite ne renomme pas) pour que navigateur et Cloudflare prennent toujours la dernière version.
function version() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim() + '-' + Date.now().toString(36);
  } catch {
    return Date.now().toString(36);
  }
}

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version()) },
});
