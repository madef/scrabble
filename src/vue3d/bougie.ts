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

/** Flamme dessinée par shader : forme de goutte qui ondule, cœur blanc, corps orangé, base bleue, zone sombre à la mèche. */
function materiauFlamme(phase: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uPhase: { value: phase }, uV: { value: 1 }, uPenche: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uT, uPhase, uV, uPenche;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bruit(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float y = vUv.y / (0.72 + 0.28 * uV);           // la flamme s'allonge et se tasse
        float x = vUv.x - 0.5;
        // ondulation qui monte le long de la flamme, de plus en plus ample vers la pointe
        float n = bruit(vec2(y * 3.0 - uT * 2.6, uPhase)) - 0.5;
        float n2 = bruit(vec2(y * 7.0 - uT * 5.0, uPhase + 9.0)) - 0.5;
        x += (n * 0.22 + n2 * 0.07 + uPenche) * y * y;
        float w = 0.21 * sin(3.14159 * pow(clamp(y, 0.0, 1.0), 0.58));  // goutte : ventre en bas, pointe en haut
        float d = abs(x) / max(w, 0.0001);
        float a = smoothstep(1.0, 0.25, d) * step(y, 1.0);
        vec3 orange = vec3(1.0, 0.42, 0.06), jaune = vec3(1.0, 0.82, 0.35), blanc = vec3(1.0, 0.97, 0.88);
        vec3 c = mix(orange, jaune, smoothstep(0.95, 0.3, d));
        c = mix(c, blanc, smoothstep(0.55, 0.0, d) * smoothstep(0.85, 0.2, y));
        c = mix(c, vec3(1.0, 0.3, 0.03), smoothstep(0.6, 1.0, y) * 0.6);   // pointe plus rouge
        float base = smoothstep(0.16, 0.0, y);
        c = mix(c, vec3(0.15, 0.35, 1.0), base * 0.85);                     // base bleue
        a *= mix(1.0, 0.45, smoothstep(0.3, 0.0, y) * smoothstep(0.6, 0.0, d)); // zone sombre autour de la mèche
        a *= smoothstep(1.0, 0.75, y);
        gl_FragColor = vec4(c * a * 1.6, a);
      }`,
  });
}

export class Bougie {
  readonly groupe = new THREE.Group();
  readonly lumiere: THREE.PointLight;
  private flamme = new THREE.Group();
  private plan: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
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

    // flaque de cire fondue, brillante, au fond du creux
    const flaque = new THREE.Mesh(
      new THREE.CircleGeometry(r * 0.78, 24).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: '#f6e2b8', roughness: 0.08, clearcoat: 1, emissive: '#ff9a3c', emissiveIntensity: 0.55 }),
    );
    flaque.position.y = y0 + h - 0.1;
    this.groupe.add(flaque);

    // coulures de cire le long du bord
    const geoGoutte = new THREE.CapsuleGeometry(0.045, 1, 4, 10);
    for (let i = 0; i < 4; i++) {
      const a = this.phase * 1.7 + i * 1.9;
      const longueur = 0.25 + ((i * 37 + this.phase * 13) % 10) / 10 * Math.min(0.9, h * 0.2);
      const g = new THREE.Mesh(geoGoutte, this.cire);
      g.scale.set(1, longueur, 1);
      // à moitié noyée dans la cire : une goutte ronde qui descend le long du bord
      g.position.set(Math.cos(a) * r * 0.985, y0 + h - 0.12 - longueur / 2, Math.sin(a) * r * 0.985);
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
    this.halo = sprite(tx.halo, '#ffffff', 0.9);
    this.halo.scale.set(6, 6, 1);
    this.halo.position.y = 0.2;
    this.plan = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.3).translate(0, 1.15, 0), materiauFlamme(this.phase));
    this.plan.position.y = -0.5;
    this.plan.renderOrder = 2;
    this.flamme.add(this.halo, this.plan);
    this.flamme.position.y = this.hauteurFlamme;
    this.groupe.add(this.flamme);

    this.lumiere = new THREE.PointLight('#ffad5a', 0, 50, 1.6);
    this.lumiere.position.y = this.hauteurFlamme + 0.2;
    this.groupe.add(this.lumiere);
    this.groupe.position.set(x, y, z);
  }

  animer(temps: number, camera?: THREE.Camera) {
    const t = temps * 7 + this.phase;
    // vacillement : plusieurs sinus de fréquences sans rapport simple, et de rares à-coups
    const sursaut = Math.max(0, Math.sin(t * 0.37) - 0.92) * 4;
    const v = 0.84 + 0.08 * Math.sin(t) + 0.05 * Math.sin(t * 2.7 + 1.3) + 0.03 * Math.sin(t * 6.1) - sursaut * 0.25;
    // ondulation : la flamme se penche un peu, comme dans un léger courant d'air
    const penche = 0.06 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3 + 0.7) + sursaut * 0.08;
    const u = this.plan.material.uniforms;
    u.uT.value = temps;
    u.uV.value = v;
    u.uPenche.value = penche * 1.5;
    if (camera) this.plan.quaternion.copy(camera.quaternion); // toujours face à l'œil
    this.halo.material.opacity = 0.55 + 0.35 * v;
    this.lumiere.intensity = this.puissance * v;
    this.lumiere.visible = this.puissance > 0;
    this.lumiere.position.x = penche * 0.5;
    this.cire.emissiveIntensity = 0.3 + 0.25 * v; // seul le haut de la cire s'illumine
  }
}
