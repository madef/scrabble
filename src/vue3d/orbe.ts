// Objet magique original posé sur la table : une petite boule de cristal sur un pied en laiton,
// avec une lueur bleutée qui tourne lentement à l'intérieur et éclaire doucement la feutrine.
import * as THREE from 'three';

function lueur(couleur: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, couleur);
  g.addColorStop(0.4, 'rgba(120,170,255,0.35)');
  g.addColorStop(1, 'rgba(60,90,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Orbe {
  readonly groupe = new THREE.Group();
  private volutes: THREE.Sprite[] = [];
  private lumiere: THREE.PointLight;
  private coeur: THREE.Sprite;

  constructor(x: number, y: number, z: number, r = 1.15) {
    const laiton = new THREE.MeshPhysicalMaterial({ color: '#b8873e', metalness: 1, roughness: 0.3, clearcoat: 0.3 });
    // pied : socle large, tige fine, coupelle qui épouse la boule
    const profil = [
      [0, 0], [r * 0.95, 0], [r * 1.0, 0.1], [r * 0.8, 0.22], [r * 0.3, 0.34], [r * 0.2, 0.7], [r * 0.28, 0.82],
      [r * 0.62, 0.98], [r * 0.7, 1.16], [r * 0.62, 1.18], [r * 0.5, 1.02], [0, 0.95],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const pied = new THREE.Mesh(new THREE.LatheGeometry(profil, 48), laiton);
    pied.castShadow = pied.receiveShadow = true;
    this.groupe.add(pied);

    const centre = 1.0 + r * 0.92;
    // le verre : très lisse, reflète les bougies ; un peu transparent pour laisser voir la lueur
    const verre = new THREE.Mesh(
      new THREE.SphereGeometry(r, 48, 32),
      new THREE.MeshPhysicalMaterial({
        color: '#9fb6e8',
        roughness: 0.03,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        transparent: true,
        opacity: 0.38,
        envMapIntensity: 2.2,
        depthWrite: false,
      }),
    );
    verre.position.y = centre;
    verre.renderOrder = 3;
    this.groupe.add(verre);

    // l'intérieur : un cœur lumineux et des volutes qui tournent
    const tx = lueur('rgba(235,245,255,1)');
    const sprite = (taille: number, opacite: number) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, opacity: opacite, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(taille);
      return s;
    };
    this.coeur = sprite(r * 1.3, 0.9);
    this.coeur.position.y = centre;
    this.groupe.add(this.coeur);
    for (let i = 0; i < 5; i++) {
      const v = sprite(r * (0.45 + 0.12 * i), 0.55);
      this.groupe.add(v);
      this.volutes.push(v);
    }
    this.lumiere = new THREE.PointLight('#8fb2ff', 60, 22, 1.8);
    this.lumiere.position.y = centre;
    this.groupe.add(this.lumiere);
    this.groupe.position.set(x, y, z);
    this.groupe.userData.centre = centre;
    this.groupe.userData.rayon = r;
  }

  animer(temps: number) {
    const centre = this.groupe.userData.centre as number;
    const r = this.groupe.userData.rayon as number;
    this.volutes.forEach((v, i) => {
      const a = temps * (0.35 + i * 0.11) + i * 1.9;
      const rayon = r * (0.25 + 0.1 * Math.sin(temps * 0.5 + i));
      v.position.set(Math.cos(a) * rayon, centre + Math.sin(a * 1.3 + i) * r * 0.28, Math.sin(a) * rayon);
      v.material.opacity = 0.35 + 0.25 * Math.sin(temps * 0.9 + i * 2.1);
    });
    const pouls = 0.85 + 0.15 * Math.sin(temps * 0.8);
    this.coeur.material.opacity = 0.6 * pouls;
    this.lumiere.intensity = 60 * pouls;
  }
}
