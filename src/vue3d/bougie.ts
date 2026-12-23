// Bougie réaliste : cire translucide creusée au sommet avec coulures, mèche, flamme en couches qui vacille
// et ondule, halo, petit bougeoir en laiton, et une lumière qui éclaire la table au rythme de la flamme.
import * as THREE from 'three';

function toile(l: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = l;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Textures partagées par toutes les bougies. */
const textures = (() => {
  let cache: Record<string, THREE.Texture> | null = null;
  return () => {
    if (cache) return cache;
    const goutte = (stops: Array<[number, string]>, largeur = 0.5) => {
      const [c, ctx] = toile(64, 128);
      const g = ctx.createRadialGradient(32, 92, 1, 32, 80, 52);
      for (const [p, coul] of stops) g.addColorStop(p, coul);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(32, 4);
      ctx.bezierCurveTo(32 + 64 * largeur, 52, 32 + 52 * largeur, 100, 32, 124);
      ctx.bezierCurveTo(32 - 52 * largeur, 100, 32 - 64 * largeur, 52, 32, 4);
      ctx.fill();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    // corps de la flamme : orangé, transparent sur les bords
    const corps = goutte([[0, 'rgba(255,235,170,1)'], [0.35, 'rgba(255,170,60,0.9)'], [0.75, 'rgba(255,100,20,0.35)'], [1, 'rgba(255,60,0,0)']], 0.42);
    // cœur : blanc chaud, plus petit
    const coeur = goutte([[0, 'rgba(255,255,250,1)'], [0.5, 'rgba(255,245,210,0.8)'], [1, 'rgba(255,220,150,0)']], 0.36);
    // base bleutée de la flamme
    const [cb, xb] = toile(64, 64);
    const gb = xb.createRadialGradient(32, 32, 1, 32, 32, 30);
    gb.addColorStop(0, 'rgba(120,160,255,0.9)');
    gb.addColorStop(1, 'rgba(60,90,255,0)');
    xb.fillStyle = gb;
    xb.fillRect(0, 0, 64, 64);
    const base = new THREE.CanvasTexture(cb);
    // halo : grande lueur ronde et douce
    const [ch, xh] = toile(128, 128);
    const gh = xh.createRadialGradient(64, 64, 2, 64, 64, 64);
    gh.addColorStop(0, 'rgba(255,200,120,0.55)');
    gh.addColorStop(0.25, 'rgba(255,170,80,0.18)');
    gh.addColorStop(1, 'rgba(255,140,40,0)');
    xh.fillStyle = gh;
    xh.fillRect(0, 0, 128, 128);
    const halo = new THREE.CanvasTexture(ch);
    halo.colorSpace = THREE.SRGBColorSpace;
    // cire : plus claire et plus chaude vers le haut (la flamme éclaire la cire par l'intérieur)
    const [cc, xc] = toile(8, 256);
    const gc = xc.createLinearGradient(0, 0, 0, 256);
    gc.addColorStop(0, '#ffd9a0');
    gc.addColorStop(0.08, '#8a5a2a');
    gc.addColorStop(0.25, '#1a0e05');
    gc.addColorStop(1, '#000000');
    xc.fillStyle = gc;
    xc.fillRect(0, 0, 8, 256);
    const lueurCire = new THREE.CanvasTexture(cc);
    lueurCire.colorSpace = THREE.SRGBColorSpace;
    cache = { corps, coeur, base, halo, lueurCire };
    return cache;
  };
})();

export class Bougie {
  readonly groupe = new THREE.Group();
  readonly lumiere: THREE.PointLight;
  private flamme = new THREE.Group();
  private corps: THREE.Sprite;
  private coeur: THREE.Sprite;
  private base: THREE.Sprite;
  private halo: THREE.Sprite;
  private cire: THREE.MeshPhysicalMaterial;
  private phase = Math.random() * 100;
  private hauteurFlamme: number;

  /** x, z : position sur la table ; y : dessus de la table ; h : hauteur de la cire ; r : rayon. */
  constructor(x: number, y: number, z: number, h: number, r = 0.55, private puissance = 230) {
    const tx = textures();
    // bougeoir : coupelle en laiton
    const laiton = new THREE.MeshPhysicalMaterial({ color: '#b8873e', metalness: 1, roughness: 0.32, clearcoat: 0.3 });
    const profilBougeoir = [
      [0.0, 0.0], [r * 2.3, 0.0], [r * 2.4, 0.08], [r * 2.25, 0.18], [r * 1.25, 0.24], [r * 1.15, 0.5], [r * 1.3, 0.62], [r * 1.05, 0.66], [0, 0.66],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const bougeoir = new THREE.Mesh(new THREE.LatheGeometry(profilBougeoir, 40), laiton);
    bougeoir.castShadow = bougeoir.receiveShadow = true;
    this.groupe.add(bougeoir);
    const y0 = 0.62;

    // cire : un cylindre au bord arrondi, creusé au sommet par la fonte
    const profil: THREE.Vector2[] = [];
    profil.push(new THREE.Vector2(0, h - 0.18)); // fond du creux
    for (let i = 0; i <= 8; i++) {
      const a = i / 8;
      profil.push(new THREE.Vector2(r * 0.85 * a, h - 0.18 + 0.16 * a * a));
    }
    profil.push(new THREE.Vector2(r * 0.95, h + 0.02)); // bord, un peu irrégulier
    profil.push(new THREE.Vector2(r, h - 0.06));
    profil.push(new THREE.Vector2(r * 1.02, h * 0.5));
    profil.push(new THREE.Vector2(r * 1.04, 0.02));
    profil.push(new THREE.Vector2(0, 0));
    const geoCire = new THREE.LatheGeometry(profil, 48);
    // irrégularités : la cire n'est jamais parfaitement ronde
    const pos = geoCire.attributes.position as THREE.BufferAttribute;
    const uv = geoCire.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const py = pos.getY(i);
      const ang = Math.atan2(pz, px);
      const ondule = 1 + 0.025 * Math.sin(ang * 3 + py * 0.7 + this.phase) + 0.015 * Math.sin(ang * 7 + py * 2.1);
      pos.setXYZ(i, px * ondule, py, pz * ondule);
      uv.setXY(i, uv.getX(i), 1 - py / (h + 0.05)); // v : 0 en haut, 1 en bas, pour la lueur
    }
    geoCire.computeVertexNormals();
    this.cire = new THREE.MeshPhysicalMaterial({
      color: '#e6d6b8',
      roughness: 0.55,
      sheen: 0.15,
      sheenColor: new THREE.Color('#fff6ea'),
      sheenRoughness: 0.6,
      emissive: new THREE.Color('#ff9a40'),
      emissiveMap: tx.lueurCire,
      emissiveIntensity: 0.5,
      transmission: 0.0,
    });
    const cire = new THREE.Mesh(geoCire, this.cire);
    cire.position.y = y0;
    cire.castShadow = true;
    cire.receiveShadow = true;
    this.groupe.add(cire);

    // coulures de cire le long du bord
    const geoGoutte = new THREE.CapsuleGeometry(0.045, 1, 4, 10);
    for (let i = 0; i < 4; i++) {
      const a = this.phase * 1.7 + i * 1.9;
      const longueur = 0.25 + ((i * 37 + this.phase * 13) % 10) / 10 * Math.min(0.9, h * 0.2);
      const g = new THREE.Mesh(geoGoutte, this.cire);
      g.scale.set(1.3, longueur, 0.7);
      g.position.set(Math.cos(a) * r * 0.99, y0 + h - 0.05 - longueur / 2, Math.sin(a) * r * 0.99);
      g.rotation.y = -a; // aplatie contre la cire
      g.castShadow = true;
      this.groupe.add(g);
    }

    // mèche : noire, légèrement courbée, extrémité rougeoyante
    const meche = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: '#16110c', roughness: 0.9, emissive: '#ff4010', emissiveIntensity: 0.15 }),
    );
    meche.position.set(0, y0 + h - 0.05, 0);
    meche.rotation.z = 0.12;
    this.groupe.add(meche);

    // flamme : base bleue, corps orangé, cœur blanc, halo
    const sprite = (map: THREE.Texture, couleur: string, opacite = 1) =>
      new THREE.Sprite(new THREE.SpriteMaterial({ map, color: couleur, transparent: true, opacity: opacite, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.hauteurFlamme = y0 + h + 0.55;
    this.base = sprite(tx.base, '#ffffff', 0.7);
    this.corps = sprite(tx.corps, '#ffffff');
    this.coeur = sprite(tx.coeur, '#ffffff');
    this.halo = sprite(tx.halo, '#ffffff', 0.9);
    this.base.scale.set(0.3, 0.3, 1);
    this.base.position.y = -0.38;
    this.halo.scale.set(6, 6, 1);
    this.halo.position.y = -0.1;
    this.flamme.add(this.halo, this.corps, this.coeur, this.base);
    this.flamme.position.y = this.hauteurFlamme;
    this.groupe.add(this.flamme);

    this.lumiere = new THREE.PointLight('#ffad5a', 0, 50, 1.6);
    this.lumiere.position.y = this.hauteurFlamme + 0.2;
    this.groupe.add(this.lumiere);
    this.groupe.position.set(x, y, z);
  }

  animer(temps: number) {
    const t = temps * 7 + this.phase;
    // vacillement : plusieurs sinus de fréquences sans rapport simple, et de rares à-coups
    const sursaut = Math.max(0, Math.sin(t * 0.37) - 0.92) * 4;
    const v = 0.84 + 0.08 * Math.sin(t) + 0.05 * Math.sin(t * 2.7 + 1.3) + 0.03 * Math.sin(t * 6.1) - sursaut * 0.25;
    // ondulation : la flamme se penche un peu, comme dans un léger courant d'air
    const penche = 0.06 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3 + 0.7) + sursaut * 0.08;
    this.corps.scale.set(0.42 + 0.05 * v, 1.25 * v + 0.15, 1);
    this.corps.position.set(penche * 0.6, 0.0, 0);
    this.coeur.scale.set(0.2, 0.55 * v, 1);
    this.coeur.position.set(penche * 0.3, -0.18, 0);
    this.corps.material.rotation = -penche * 0.8;
    this.coeur.material.rotation = -penche * 0.5;
    this.halo.material.opacity = 0.55 + 0.35 * v;
    this.lumiere.intensity = this.puissance * v;
    this.lumiere.position.x = penche * 0.5;
    this.cire.emissiveIntensity = 0.3 + 0.25 * v; // seul le haut de la cire s'illumine
  }
}
