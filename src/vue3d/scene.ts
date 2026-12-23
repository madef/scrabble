// Scène 3D : plateau, tuiles, chevalet, et manipulation des lettres (souris et doigt).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fichier } from '../version';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { Bougie } from './bougie';
import { Orbe } from './orbe';
import type { Regles } from '../moteur/regles';
import { valeurLettre } from '../moteur/regles';
import type { Grille, Pose } from '../moteur/types';
import { atlasTuiles, textureFeutre, textureOmbreContact, texturePlateau, type AtlasTuiles } from './textures';

const CREUX = 0.045; // profondeur des cases (environ un cinquième de la hauteur d'une tuile)
const SURFACE = -CREUX; // fond des cases, où reposent les tuiles

interface TuileVue {
  objet: THREE.Mesh;
  lettre: string; // lettre du chevalet ('?' pour joker)
  affichee: string; // lettre visible (joker choisi)
  /** où est la tuile : sur le chevalet (index), ou posée provisoirement sur une case */
  ou: { chevalet: number } | { ligne: number; colonne: number };
  cible: THREE.Vector3;
  cibleRot: THREE.Euler;
}

export interface EvenementsVue {
  /** les poses provisoires ont changé */
  posesChangees(poses: Pose[]): void;
  /** une tuile joker vient d'être posée : demander la lettre (null = annuler) */
  demanderJoker(): Promise<string | null>;
  /** appui sur une lettre déjà jouée */
  appuiLong?(ligne: number, colonne: number): void;
  /** la caméra a bougé (pour replacer ce qui est dessiné par-dessus le plateau) */
  cameraBougee?(): void;
}

export class Vue3D {
  readonly rendu: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controles: OrbitControls;
  private regles!: Regles;
  private geoTuile!: THREE.BufferGeometry;
  private geoChevalet!: THREE.BufferGeometry;
  private matBois!: THREE.MeshPhysicalMaterial;
  private plateau = new THREE.Group();
  private posees = new THREE.Group(); // tuiles définitivement posées
  private chevaletGroupe = new THREE.Group();
  private tuilesJoueur: TuileVue[] = [];
  private occupees = new Set<string>();
  private surbrillance!: THREE.Mesh;
  private dernierCoup = new THREE.Group();
  private rayon = new THREE.Raycaster();
  private glisse: { t: TuileVue; decalage: THREE.Vector3; depart: { x: number; y: number }; bouge: boolean } | null = null;
  private selection: TuileVue | null = null;
  private planGlisse = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
  private horloge = new THREE.Timer();
  private animations: Array<(dt: number) => boolean> = [];
  private vueDeDessus = false;
  verrouille = false; // pendant le tour de l'ordinateur
  /** place prise par l'interface en haut et en bas de l'écran (px) */
  marges = { haut: 80, bas: 84 };
  /** téléphone ou tablette : textures plus petites */
  readonly leger = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  private matsTuile = new Map<string, THREE.MeshPhysicalMaterial>();

  constructor(private conteneur: HTMLElement, private ev: EvenementsVue) {
    this.rendu = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, this.leger ? 1.5 : 2));
    this.rendu.toneMapping = THREE.AgXToneMapping;
    this.rendu.toneMappingExposure = 1.05;
    this.rendu.shadowMap.enabled = true;
    this.rendu.shadowMap.type = THREE.VSMShadowMap;
    conteneur.appendChild(this.rendu.domElement);
    this.rendu.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(32, 1, 1, 160);
    this.controles = new OrbitControls(this.camera, this.rendu.domElement);
    this.controles.enableDamping = true;
    this.controles.minPolarAngle = 0.0;
    this.controles.maxPolarAngle = 1.3;
    this.controles.minDistance = 8;
    this.controles.maxDistance = 60;
    this.controles.enablePan = true;
    this.controles.screenSpacePanning = false;
    // un doigt hors des lettres : tourner (un peu) ; deux doigts : zoom et déplacement.
    // Rotation bornée : jamais assez pour voir la face des lettres de l'ordinateur.
    this.controles.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controles.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controles.minAzimuthAngle = -0.6;
    this.controles.addEventListener('change', () => this.ev.cameraBougee?.());
    this.controles.maxAzimuthAngle = 0.6;

    this.scene.background = new THREE.Color('#2a2420');
    this.scene.environmentIntensity = 0.6;

    // lumière principale : une fenêtre haute sur la gauche, ombres douces
    // lumière froide et douce du vitrail, derrière le plateau ; les bougies apportent le chaud
    const soleil = new THREE.DirectionalLight('#fff0dc', 2.0);
    soleil.position.set(-6, 22, -16);
    soleil.castShadow = true;
    soleil.shadow.mapSize.set(this.leger ? 1024 : 2048, this.leger ? 1024 : 2048);
    soleil.shadow.camera.left = soleil.shadow.camera.bottom = -15;
    soleil.shadow.camera.right = soleil.shadow.camera.top = 15;
    soleil.shadow.camera.near = 5;
    soleil.shadow.camera.far = 60;
    soleil.shadow.radius = 5;
    soleil.shadow.blurSamples = this.leger ? 8 : 16;
    soleil.shadow.bias = -0.0006;
    this.scene.add(soleil);

    this.scene.add(this.plateau, this.posees, this.chevaletGroupe, this.dernierCoup);

    const surb = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.96),
      new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.45, depthWrite: false }),
    );
    surb.rotation.x = -Math.PI / 2;
    surb.visible = false;
    this.surbrillance = surb;
    this.scene.add(surb);

    const el = this.rendu.domElement;
    el.addEventListener('pointerdown', (e) => this.appui(e), { capture: true });
    el.addEventListener('pointermove', (e) => this.deplacement(e));
    el.addEventListener('pointerup', (e) => this.relache(e));
    el.addEventListener('pointercancel', (e) => this.relache(e));
    new ResizeObserver(() => this.redimensionner()).observe(conteneur);
    this.rendu.setAnimationLoop(() => this.image());
  }

  async charger() {
    const chargeur = new GLTFLoader();
    const [tuile, chevalet] = await Promise.all([
      chargeur.loadAsync(fichier('modeles/tuile.glb')),
      chargeur.loadAsync(fichier('modeles/chevalet.glb')),
    ]);
    this.geoTuile = (tuile.scene.getObjectByProperty('type', 'Mesh') as THREE.Mesh).geometry;
    this.geoChevalet = (chevalet.scene.getObjectByProperty('type', 'Mesh') as THREE.Mesh).geometry;
    const tl = new THREE.TextureLoader();
    const aniso = this.rendu.capabilities.getMaxAnisotropy();
    const charge = async (nom: string, couleur = false) => {
      const t = await tl.loadAsync(fichier(`textures/${nom}.jpg`));
      if (couleur) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      return t;
    };
    const [hdr, fond, nC, nN, nR, lN, lR] = await Promise.all([
      new HDRLoader().loadAsync(fichier('textures/salle-lumiere.hdr')),
      Promise.resolve(null),
      charge('noyer-couleur', true), charge('noyer-normale'), charge('noyer-rugosite'),
      charge('lin-normale'), charge('lin-rugosite'),
    ]);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.rendu);
    this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
    // grande salle du château (rendue dans Blender) : la cheminée et la table d'honneur derrière le plateau
    const ROTATION = Math.PI / 2;
    this.scene.environmentRotation.y = ROTATION;
    // pas de décor : la pièce est dans le noir, seules la table et les bougies comptent
    this.scene.background = new THREE.Color('#070506');
    void fond;

    this.matBois = new THREE.MeshPhysicalMaterial({
      map: nC,
      normalMap: nN,
      roughnessMap: nR,
      roughness: 0.9,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      normalScale: new THREE.Vector2(0.8, 0.8),
    });
    this.linNormale = lN;
    this.linRugosite = lR;

    // tapis de jeu en feutrine bordeaux, sur une table aux bords arrondis
    const feutre = textureFeutre();
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(66, 1.6, 48).translate(0, -0.8, 0).rotateX(Math.PI / 2),
      new THREE.MeshPhysicalMaterial({
        color: '#3e0c12',
        map: feutre.couleur,
        normalMap: feutre.relief,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.95,
        sheen: 0.5,
        sheenColor: new THREE.Color('#7a2a33'),
        sheenRoughness: 0.8,
      }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.set(0, -0.62, 2);
    table.receiveShadow = true;
    this.scene.add(table);
    // objets sur la table et bougies : chargés après, sans retarder la partie
    void this.chargerDecor();
  }

  // ------------------------------------------------------------------ décor : objets et bougies
  private bougies: Bougie[] = [];
  private async chargerDecor() {
    // bougies posées sur la table, autour du plateau : ce sont elles qui éclairent la partie
    // deux groupes de bougies de tailles différentes ; une seule lumière par groupe (plus léger)
    for (const [x, z, h, r, p] of [
      [-13.5, -14.5, 6.5, 0.5, 190],
      [-15.2, -13.2, 4.0, 0.62, 0],
      [-12.4, -12.6, 2.4, 0.7, 0],
      [14.5, -15.0, 5.2, 0.5, 170],
      [16.0, -13.4, 3.0, 0.66, 0],
      [-17.5, 6.5, 3.4, 0.6, 120],
    ] as const) {
      const b = new Bougie(x, -0.62, z, h, r, p);
      this.scene.add(b.groupe);
      this.bougies.push(b);
    }
    this.orbe = new Orbe(17.5, -0.62, 5.5);
    this.scene.add(this.orbe.groupe);
  }
  private orbe: Orbe | null = null;
  private tempsFlammes = 0;
  private animerFlammes(dt: number) {
    this.tempsFlammes += dt;
    for (const b of this.bougies) b.animer(this.tempsFlammes, this.camera);
    this.orbe?.animer(this.tempsFlammes);
  }
  private linNormale!: THREE.Texture;
  private geoOmbre = new THREE.PlaneGeometry(1.25, 1.25).rotateX(-Math.PI / 2);
  private matOmbre = new THREE.MeshBasicMaterial({ map: textureOmbreContact(), transparent: true, opacity: 0.7, depthWrite: false, color: '#000' });
  private linRugosite!: THREE.Texture;

  // ------------------------------------------------------------------ plateau
  construirePlateau(regles: Regles) {
    this.regles = regles;
    this.plateau.clear();
    const n = regles.taille;
    const bord = 0.75;
    const cote = n + 2 * bord;
    // socle en bois, chants arrondis
    const forme = new THREE.Shape();
    const h = cote / 2;
    const ra = 0.35;
    forme.moveTo(-h + ra, -h);
    forme.lineTo(h - ra, -h);
    forme.quadraticCurveTo(h, -h, h, -h + ra);
    forme.lineTo(h, h - ra);
    forme.quadraticCurveTo(h, h, h - ra, h);
    forme.lineTo(-h + ra, h);
    forme.quadraticCurveTo(-h, h, -h, h - ra);
    forme.lineTo(-h, -h + ra);
    forme.quadraticCurveTo(-h, -h, -h + ra, -h);
    const geoSocle = new THREE.ExtrudeGeometry(forme, {
      depth: 0.5,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 5,
      curveSegments: 8,
    });
    geoSocle.rotateX(-Math.PI / 2);
    geoSocle.translate(0, -0.6, 0);
    // UV : projection du dessus pour le bois
    const pos = geoSocle.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / 18 + pos.getY(i) / 40;
      uv[i * 2 + 1] = pos.getZ(i) / 18;
    }
    geoSocle.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const socle = new THREE.Mesh(geoSocle, this.matBois);
    socle.castShadow = socle.receiveShadow = true;
    this.plateau.add(socle);
    // cadre : même contour, évidé au-dessus de la grille, qui monte jusqu'au haut des arêtes
    const cadreForme = forme.clone();
    const m = n / 2 + 0.1;
    const trou = new THREE.Path();
    trou.moveTo(-m, -m);
    trou.lineTo(-m, m);
    trou.lineTo(m, m);
    trou.lineTo(m, -m);
    trou.lineTo(-m, -m);
    cadreForme.holes.push(trou);
    const geoCadre = new THREE.ExtrudeGeometry(cadreForme, {
      depth: CREUX + 0.02,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
      curveSegments: 8,
    });
    geoCadre.rotateX(-Math.PI / 2);
    const pc = geoCadre.attributes.position as THREE.BufferAttribute;
    const uvc = new Float32Array(pc.count * 2);
    for (let i = 0; i < pc.count; i++) {
      uvc[i * 2] = pc.getX(i) / 18 + pc.getY(i) / 40;
      uvc[i * 2 + 1] = pc.getZ(i) / 18;
    }
    geoCadre.setAttribute('uv', new THREE.BufferAttribute(uvc, 2));
    const cadreBois = new THREE.Mesh(geoCadre, this.matBois);
    cadreBois.position.y = SURFACE - 0.02; // du fond des cases jusqu'un peu au-dessus des arêtes
    cadreBois.castShadow = cadreBois.receiveShadow = true;
    this.plateau.add(cadreBois);

    // surface de jeu, légèrement en creux par rapport au cadre
    const { carte, relief } = texturePlateau(regles, this.rendu.capabilities.getMaxAnisotropy(), this.leger);
    for (const m of this.matsTuile.values()) m.dispose();
    this.matsTuile.clear();
    this.atlas = atlasTuiles((l) => valeurLettre(regles, l), this.leger, this.rendu.capabilities.getMaxAnisotropy());
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(n, n),
      new THREE.MeshPhysicalMaterial({
        map: carte,
        bumpMap: relief,
        bumpScale: 3,
        normalMap: (() => { const t = this.linNormale.clone(); t.repeat.set(n / 3, n / 3); t.needsUpdate = true; return t; })(),
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: (() => { const t = this.linRugosite.clone(); t.repeat.set(n / 3, n / 3); t.needsUpdate = true; return t; })(),
        roughness: 1,
        sheen: 0.5,
        sheenRoughness: 0.7,
        sheenColor: new THREE.Color('#d8e2d8'),
      }),
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = SURFACE;
    surface.receiveShadow = true;
    surface.name = 'surface';
    this.plateau.add(surface);
    // arêtes entre les cases : chaque case est un petit logement où la tuile se cale
    const morceaux: THREE.BufferGeometry[] = [];
    const largeur = 0.06;
    for (let k = 0; k <= n; k++) {
      const x = k - n / 2;
      morceaux.push(new THREE.BoxGeometry(largeur, CREUX, n).translate(x, SURFACE + CREUX / 2, 0));
      morceaux.push(new THREE.BoxGeometry(n, CREUX, largeur).translate(0, SURFACE + CREUX / 2, x));
    }
    const aretes = new THREE.Mesh(
      mergeGeometries(morceaux),
      new THREE.MeshStandardMaterial({ color: '#1f2e26', roughness: 0.6 }),
    );
    aretes.castShadow = aretes.receiveShadow = true;
    this.plateau.add(aretes);
    // listel doré autour de la grille
    const listel = new THREE.Mesh(
      new THREE.RingGeometry(0, 1, 4, 1),
      new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: 0.8, roughness: 0.35 }),
    );
    const cadre = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const barre = new THREE.Mesh(new THREE.BoxGeometry(n + 0.16, 0.04, 0.08), listel.material);
      const a = (i * Math.PI) / 2;
      barre.position.set(Math.sin(a) * (n / 2 + 0.04), 0.005, Math.cos(a) * (n / 2 + 0.04));
      barre.rotation.y = a;
      barre.castShadow = true;
      cadre.add(barre);
    }
    this.plateau.add(cadre);
    // le socle s'arrête juste sous le fond des cases
    socle.position.y = SURFACE; // dessus du socle 2 cm sous le fond des cases : pas de scintillement

    this.construireChevalet();
    this.construireChevaletAdverse();
    this.cadrer();
  }

  private construireChevalet() {
    this.chevaletGroupe.clear();
    const c = new THREE.Mesh(this.geoChevalet, this.matBois);
    c.castShadow = c.receiveShadow = true;
    const n = this.regles.taille;
    const longueur = Math.max(this.regles.chevalet, 7) * 1.08 + 1.0;
    c.scale.set(longueur / 8.6, 1, 1);
    c.rotation.y = Math.PI; // la marche du chevalet face au joueur
    this.chevaletGroupe.add(c);
    this.longueurChevalet = longueur;
    this.placerChevalet(n);
  }

  private chevaletAdverse = new THREE.Group();
  private tuilesAdverses: THREE.Mesh[] = [];
  private construireChevaletAdverse() {
    this.chevaletAdverse.clear();
    if (!this.chevaletAdverse.parent) this.scene.add(this.chevaletAdverse);
    const c = new THREE.Mesh(this.geoChevalet, this.matBois);
    c.castShadow = c.receiveShadow = true;
    c.scale.set(this.longueurChevalet / 8.6, 1, 1);
    this.chevaletAdverse.add(c);
    // en face du joueur, de l'autre côté du plateau, la marche tournée vers l'ordinateur
    this.chevaletAdverse.position.set(0, -0.6, -(this.regles.taille / 2 + 1.75));
  }

  /** Tuiles de l'ordinateur, vues de dos sur son chevalet. */
  afficherChevaletAdverse(nombre: number) {
    for (const t of this.tuilesAdverses) this.chevaletAdverse.remove(t);
    this.tuilesAdverses = [];
    for (let i = 0; i < nombre; i++) {
      const t = this.nouvelleTuile('', true);
      // même pose que sur le chevalet du joueur, mais retournée (on en voit le dos)
      const x = (i - (nombre - 1) / 2) * 1.06;
      t.position.set(-x, 0.22 + 0.46 * Math.cos(0.32), -(0.75 - 0.46 * Math.sin(0.32)));
      t.rotation.set(Math.PI / 2 - 0.32, Math.PI, 0, 'YXZ'); // debout, face tournée vers l'ordinateur
      this.chevaletAdverse.add(t);
      this.tuilesAdverses.push(t);
    }
  }

  private longueurChevalet = 8.6;
  /** taille du chevalet : plus grand sur un écran en hauteur, pour que les lettres restent lisibles */
  private ech = 1.35;
  private inclinaison = 0.32;
  private placerChevalet(n = this.regles.taille) {
    const asp = (this.conteneur.clientWidth || 1) / (this.conteneur.clientHeight || 1);
    this.ech = asp < 0.9 ? Math.min(2.2, (n * 0.86) / this.longueurChevalet) : 1.35; // plus près de l'œil : un peu moins large que le plateau
    this.inclinaison = asp < 0.9 ? 0.95 : 0.32;
    this.chevaletGroupe.scale.setScalar(this.ech);
    // devant le plateau, posé sur la nappe
    this.chevaletGroupe.position.set(0, -0.6, n / 2 + 0.9 + 0.9 * this.ech);
    for (const t of this.tuilesJoueur) if ('chevalet' in t.ou) this.versChevalet(t, t.ou.chevalet);
  }

  /** position d'une case dans le monde */
  centreCase(l: number, c: number) {
    const n = this.regles.taille;
    return new THREE.Vector3(c - (n - 1) / 2, SURFACE, l - (n - 1) / 2);
  }

  private caseSous(p: THREE.Vector3): [number, number] | null {
    const n = this.regles.taille;
    const c = Math.round(p.x + (n - 1) / 2);
    const l = Math.round(p.z + (n - 1) / 2);
    if (l < 0 || c < 0 || l >= n || c >= n) return null;
    return [l, c];
  }

  private emplacementChevalet(i: number, total = this.regles.chevalet) {
    const pas = 1.06 * this.ech;
    const x = (i - (total - 1) / 2) * pas;
    const g = this.chevaletGroupe.position;
    // posée sur la marche du chevalet, appuyée contre le dos incliné
    return {
      pos: new THREE.Vector3(
        x,
        g.y + (0.22 + 0.46 * Math.cos(this.inclinaison)) * this.ech,
        g.z + (0.75 - 0.46 * Math.sin(this.inclinaison)) * this.ech,
      ),
      rot: new THREE.Euler(Math.PI / 2 - this.inclinaison, 0, 0),
    };
  }

  // ------------------------------------------------------------------ tuiles
  private atlas!: AtlasTuiles;
  private materiauTuile(lettre: string, joker: boolean) {
    const cle = `${lettre}|${joker}`;
    let m = this.matsTuile.get(cle);
    if (!m) {
      const a = this.atlas;
      const [col, lig] = a.cellule(lettre, joker);
      const morceau = (t: THREE.Texture) => {
        const x = t.clone(); // partage la même image : une seule texture en mémoire graphique
        x.repeat.set(1 / a.colonnes, 1 / a.lignes);
        x.offset.set(col / a.colonnes, lig / a.lignes);
        return x;
      };
      // ivoire satiné, légèrement translucide sur les bords
      m = new THREE.MeshPhysicalMaterial({
        map: morceau(a.carte),
        normalMap: morceau(a.normale),
        roughness: 0.34,
        clearcoat: 0.5,
        clearcoatRoughness: 0.18,
        sheen: 0.25,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color('#fff6e4'),
      });
      this.matsTuile.set(cle, m);
    }
    return m;
  }

  private nouvelleTuile(lettre: string, joker: boolean) {
    const t = new THREE.Mesh(this.geoTuile, this.materiauTuile(lettre, joker));
    t.castShadow = true;
    t.receiveShadow = true;
    return t;
  }

  /** Tuiles déjà jouées. dernieres = cases du dernier coup (mises en évidence). */
  private matsLisere = new Map<string, THREE.MeshBasicMaterial>();
  private geoBande = new THREE.RingGeometry(0.455 * Math.SQRT2, 0.535 * Math.SQRT2, 4, 1, Math.PI / 4).rotateX(Math.PI / 2);
  /** Liseré de couleur autour d'une tuile : il suit sa forme et ne dépasse que sur le bord. */
  private lisere(couleur: string, largeur: number, mat?: THREE.MeshBasicMaterial) {
    let m = mat ?? this.matsLisere.get(couleur);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: couleur, side: THREE.BackSide });
      this.matsLisere.set(couleur, m);
    }
    const coque = new THREE.Mesh(this.geoTuile, m);
    coque.scale.set(1 + largeur, 0.9, 1 + largeur);
    coque.name = 'lisere';
    // les arêtes du plateau autour de la case prennent la même couleur (bande à plat, au niveau des arêtes)
    const bande = new THREE.Mesh(this.geoBande, m);
    bande.scale.set(1 / (1 + largeur), 1, 1 / (1 + largeur));
    bande.position.y = (CREUX + 0.004) / 0.9;
    coque.add(bande);
    return coque;
  }

  private volantes: THREE.Mesh[] = [];
  afficherGrille(grille: Grille, dernieres: Array<[number, number]> = [], duMot: Array<[number, number]> = []) {
    this.montrerFantomes(null);
    for (const t of this.volantes) this.scene.remove(t);
    this.volantes = [];
    this.posees.clear();
    this.dernierCoup.clear();
    this.occupees.clear();
    grille.forEach((ligne, l) =>
      ligne.forEach((cas, c) => {
        if (!cas) return;
        this.occupees.add(`${l},${c}`);
        const t = this.nouvelleTuile(cas.lettre, cas.joker);
        t.userData.case = [l, c];
        if (dernieres.some(([a, b]) => a === l && b === c)) {
          // lettre posée au dernier coup : liseré doré bien visible, tuile à peine teintée
          const m = (t.material as THREE.MeshPhysicalMaterial).clone();
          m.color.set('#fff0c8');
          t.material = m;
          t.add(this.lisere('#ffab1f', 0.1));
        } else if (duMot.some(([a, b]) => a === l && b === c)) {
          // lettre déjà là qui complète le mot du dernier coup : liseré fin et pâle
          t.add(this.lisere('#c9b27a', 0.05));
        }
        const p = this.centreCase(l, c);
        t.position.copy(p);
        const ombre = new THREE.Mesh(this.geoOmbre, this.matOmbre);
        ombre.position.copy(p).setY(SURFACE + 0.003);
        this.posees.add(ombre);
        t.rotation.y = ((l * 31 + c * 17) % 7 - 3) * 0.006; // pose pas parfaitement droite
        t.position.x += (((l * 13 + c * 7) % 5) - 2) * 0.006;
        this.posees.add(t);
      }),
    );
  }

  /** Lettres du joueur humain sur son chevalet (toutes les poses provisoires sont annulées). */
  afficherChevalet(lettres: string[]) {
    for (const t of this.tuilesJoueur) this.scene.remove(t.objet);
    this.tuilesJoueur = [];
    this.selection = null;
    lettres.forEach((lettre, i) => {
      const o = this.nouvelleTuile(lettre === '?' ? '' : lettre, lettre === '?');
      const { pos, rot } = this.emplacementChevalet(i, lettres.length);
      o.position.copy(pos).add(new THREE.Vector3(0, 0.8, 0.6));
      o.rotation.copy(rot);
      this.scene.add(o);
      this.tuilesJoueur.push({ objet: o, lettre, affichee: lettre, ou: { chevalet: i }, cible: pos, cibleRot: rot });
    });
    this.signaler();
  }

  /** Remet toutes les tuiles posées provisoirement sur le chevalet. */
  rappeler() {
    const libres = this.tuilesJoueur.filter((t) => !('chevalet' in t.ou));
    for (const t of libres) this.versChevalet(t, this.premierEmplacementLibre());
    this.signaler();
  }

  melanger() {
    const surChev = this.tuilesJoueur.filter((t) => 'chevalet' in t.ou);
    const places = surChev.map((t) => (t.ou as { chevalet: number }).chevalet);
    for (let i = places.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [places[i], places[j]] = [places[j], places[i]];
    }
    surChev.forEach((t, i) => this.versChevalet(t, places[i]));
  }

  /** Les poses provisoires, au format du moteur. */
  poses(): Pose[] {
    return this.tuilesJoueur
      .filter((t) => !('chevalet' in t.ou))
      .map((t) => {
        const o = t.ou as { ligne: number; colonne: number };
        return { ligne: o.ligne, colonne: o.colonne, lettre: t.affichee, joker: t.lettre === '?' };
      });
  }

  /** Lettres restées sur le chevalet, dans l'ordre affiché. */
  ordreChevalet(): string[] {
    return this.tuilesJoueur
      .filter((t) => 'chevalet' in t.ou)
      .sort((a, b) => (a.ou as { chevalet: number }).chevalet - (b.ou as { chevalet: number }).chevalet)
      .map((t) => t.lettre);
  }

  /** Anime la pose des tuiles de l'ordinateur (elles arrivent du haut, l'une après l'autre). */
  async animerPoseAdverse(poses: Pose[]) {
    const promesses = poses.map(
      (p, i) =>
        new Promise<void>((fin) => {
          const t = this.nouvelleTuile(p.lettre, p.joker);
          const arrivee = this.centreCase(p.ligne, p.colonne);
          // départ : une tuile du chevalet de l'ordinateur (qui disparaît de son chevalet)
          const source = this.tuilesAdverses[i % Math.max(1, this.tuilesAdverses.length)];
          const depart = new THREE.Vector3();
          const qDepart = new THREE.Quaternion();
          if (source) {
            source.getWorldPosition(depart);
            source.getWorldQuaternion(qDepart);
          } else depart.set(0, 1, -(this.regles.taille / 2 + 2));
          const qArrivee = new THREE.Quaternion();
          const haut = depart.clone().add(new THREE.Vector3(0, 0.9, 0));
          const axeY = new THREE.Vector3(0, 1, 0);
          const tourne = new THREE.Quaternion();
          const sens = i % 2 ? 1 : -1;
          t.position.copy(depart);
          t.quaternion.copy(qDepart);
          t.visible = false;
          this.scene.add(t);
          const sortie = 0.3; // la tuile sort du chevalet
          const vol = 0.85; // elle vole en tournant jusqu'à sa case
          const rebond = 0.35; // et se cale avec un petit rebond
          let temps = -i * 0.38;
          const lisse = (k: number) => k * k * (3 - 2 * k);
          this.animations.push((dt) => {
            temps += dt;
            if (temps < 0) return true;
            if (source && source.visible) source.visible = false;
            t.visible = true;
            if (temps < sortie) {
              const k = lisse(temps / sortie);
              t.position.lerpVectors(depart, haut, k);
              t.position.x += Math.sin(temps * 40) * 0.03 * (1 - k); // petit tremblement en sortant
              return true;
            }
            if (temps < sortie + vol) {
              const k = (temps - sortie) / vol;
              const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
              t.position.lerpVectors(haut, arrivee, e);
              t.position.y += Math.sin(e * Math.PI) * 2.6;
              // retournement : on voyait le dos de la tuile, elle montre sa lettre en vol, avec un tour sur elle-même
              tourne.setFromAxisAngle(axeY, sens * (1 - e) * Math.PI * 2);
              t.quaternion.slerpQuaternions(qDepart, qArrivee, Math.min(1, e * 1.25)).premultiply(tourne);
              const etire = 1 + Math.sin(e * Math.PI) * 0.08;
              t.scale.set(1 / Math.sqrt(etire), etire, 1 / Math.sqrt(etire));
              return true;
            }
            const k = Math.min(1, (temps - sortie - vol) / rebond);
            // atterrissage : écrasement puis petit saut amorti
            const amorti = Math.exp(-5 * k);
            t.position.copy(arrivee);
            t.position.y += Math.abs(Math.sin(k * Math.PI * 2)) * 0.18 * amorti;
            const ecrase = 1 - Math.cos(k * Math.PI * 3) * 0.12 * amorti;
            t.scale.set(1 + (1 - ecrase) * 0.5, ecrase, 1 + (1 - ecrase) * 0.5);
            t.quaternion.copy(qArrivee);
            if (k >= 1) {
              t.scale.set(1, 1, 1);
              this.volantes.push(t); // reste en place jusqu'au prochain affichage de la grille
              fin();
              return false;
            }
            return true;
          });
        }),
    );
    await Promise.all(promesses);
  }

  private premierEmplacementLibre(): number {
    const pris = new Set(this.tuilesJoueur.filter((t) => 'chevalet' in t.ou).map((t) => (t.ou as { chevalet: number }).chevalet));
    for (let i = 0; i < this.regles.chevalet; i++) if (!pris.has(i)) return i;
    return this.tuilesJoueur.length;
  }

  private versChevalet(t: TuileVue, i: number) {
    const { pos, rot } = this.emplacementChevalet(i, Math.max(this.tuilesJoueur.length, 1));
    if (t.lettre === '?' && t.affichee !== '?') {
      t.affichee = '?';
      t.objet.material = this.materiauTuile('', true);
    }
    t.ou = { chevalet: i };
    t.cible = pos;
    t.cibleRot = rot;
  }

  private versCase(t: TuileVue, l: number, c: number) {
    t.ou = { ligne: l, colonne: c };
    t.cible = this.centreCase(l, c);
    t.cibleRot = new THREE.Euler(0, 0, 0);
  }

  private caseLibre(l: number, c: number, sauf?: TuileVue) {
    if (this.occupees.has(`${l},${c}`)) return false;
    return !this.tuilesJoueur.some((t) => t !== sauf && 'ligne' in t.ou && t.ou.ligne === l && t.ou.colonne === c);
  }

  /** Liseré bleu qui pulse autour des lettres posées mais pas encore validées. */
  private matEnAttente = new THREE.MeshBasicMaterial({ color: '#4fc8ff', side: THREE.BackSide });
  private marquerEnAttente() {
    for (const t of this.tuilesJoueur) {
      const deja = t.objet.getObjectByName('lisere');
      const pose = !('chevalet' in t.ou);
      if (pose && !deja) t.objet.add(this.lisere('', 0.12, this.matEnAttente));
      if (!pose && deja) t.objet.remove(deja);
    }
  }

  private signaler() {
    this.marquerEnAttente();
    this.ev.posesChangees(this.poses());
  }

  // ------------------------------------------------------------------ pointeur
  private pointeur(e: PointerEvent) {
    const r = this.rendu.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private appui(e: PointerEvent) {
    if (this.verrouille || !e.isPrimary || e.button > 0) return;
    this.rayon.setFromCamera(this.pointeur(e), this.camera);
    const touche = this.rayon.intersectObjects(this.tuilesJoueur.map((t) => t.objet), false)[0];
    if (touche) {
      const t = this.tuilesJoueur.find((x) => x.objet === touche.object)!;
      e.stopImmediatePropagation();
      this.controles.enabled = false;
      this.rendu.domElement.setPointerCapture(e.pointerId);
      const p = new THREE.Vector3();
      this.rayon.ray.intersectPlane(this.planGlisse, p);
      this.glisse = { t, decalage: t.objet.position.clone().sub(p).setY(0), depart: { x: e.clientX, y: e.clientY }, bouge: false };
      return;
    }
    // simple appui sur une lettre déjà jouée (si le doigt glisse, c'est une rotation : on ne fait rien)
    const jouee = this.rayon.intersectObjects(this.posees.children.filter((o) => o.userData.case), false)[0];
    if (jouee && this.ev.appuiLong) {
      const [l, c] = jouee.object.userData.case as [number, number];
      const depart = { x: e.clientX, y: e.clientY, t: performance.now() };
      const el = this.rendu.domElement;
      const fin = (u: PointerEvent) => {
        el.removeEventListener('pointerup', fin);
        el.removeEventListener('pointercancel', annuler);
        if (Math.hypot(u.clientX - depart.x, u.clientY - depart.y) < 8 && performance.now() - depart.t < 600) this.ev.appuiLong?.(l, c);
      };
      const annuler = () => {
        el.removeEventListener('pointerup', fin);
        el.removeEventListener('pointercancel', annuler);
      };
      el.addEventListener('pointerup', fin);
      el.addEventListener('pointercancel', annuler);
    }
    // appui sur une case alors qu'une tuile est sélectionnée : on la pose
    if (this.selection) {
      const s = this.rayon.intersectObject(this.plateau.getObjectByName('surface')!, false)[0];
      if (s) {
        const cas = this.caseSous(s.point);
        if (cas && this.caseLibre(cas[0], cas[1], this.selection)) {
          e.stopImmediatePropagation();
          void this.poserSur(this.selection, cas[0], cas[1]);
          this.selectionner(null);
        }
      }
    }
  }

  private deplacement(e: PointerEvent) {
    if (!this.glisse) return;
    const g = this.glisse;
    if (!g.bouge && Math.hypot(e.clientX - g.depart.x, e.clientY - g.depart.y) < 6) return;
    g.bouge = true;
    this.selectionner(null);
    this.rayon.setFromCamera(this.pointeur(e), this.camera);
    const p = new THREE.Vector3();
    if (!this.rayon.ray.intersectPlane(this.planGlisse, p)) return;
    p.add(g.decalage.multiplyScalar(0.9)); // le décalage se résorbe : la tuile vient sous le doigt
    g.t.cible = p.clone().setY(0.6);
    g.t.cibleRot = new THREE.Euler(0, 0, 0);
    const cas = this.caseSous(p);
    if (cas && this.caseLibre(cas[0], cas[1], g.t)) {
      this.surbrillance.visible = true;
      this.surbrillance.position.copy(this.centreCase(cas[0], cas[1])).setY(SURFACE + 0.004);
    } else this.surbrillance.visible = false;
  }

  private relache(e: PointerEvent) {
    const g = this.glisse;
    if (!g) return;
    this.glisse = null;
    this.controles.enabled = true;
    this.surbrillance.visible = false;
    try {
      this.rendu.domElement.releasePointerCapture(e.pointerId);
    } catch {
      /* déjà relâché */
    }
    if (!g.bouge) {
      // simple appui : sélection (ou retour au chevalet si elle était sur le plateau)
      if (!('chevalet' in g.t.ou)) {
        this.versChevalet(g.t, this.premierEmplacementLibre());
        this.signaler();
      } else this.selectionner(this.selection === g.t ? null : g.t);
      return;
    }
    const p = g.t.cible;
    const cas = this.caseSous(p);
    if (cas && this.caseLibre(cas[0], cas[1], g.t)) {
      void this.poserSur(g.t, cas[0], cas[1]);
      return;
    }
    // lâchée près du chevalet : on la range à l'endroit visé (réordonner)
    const zc = this.chevaletGroupe.position.z;
    if (Math.abs(p.z - zc) < 1.8 * this.ech) {
      const surChev = this.tuilesJoueur.filter((t) => t !== g.t && 'chevalet' in t.ou);
      surChev.sort((a, b) => (a.ou as { chevalet: number }).chevalet - (b.ou as { chevalet: number }).chevalet);
      const total = this.tuilesJoueur.length;
      let rang = Math.round(p.x / (1.06 * this.ech) + (total - 1) / 2);
      rang = Math.max(0, Math.min(surChev.length, rang));
      surChev.splice(rang, 0, g.t);
      surChev.forEach((t, i) => this.versChevalet(t, i));
      this.signaler();
      return;
    }
    // vue de dessus : le chevalet est la barre 2D en bas de l'écran ; une lettre lâchée hors d'une case libre y retourne
    if (this.vueDeDessus && !('chevalet' in g.t.ou)) {
      this.versChevalet(g.t, this.premierEmplacementLibre());
      this.signaler();
      return;
    }
    // ailleurs : retour à sa place
    if ('chevalet' in g.t.ou) this.versChevalet(g.t, g.t.ou.chevalet);
    else this.versCase(g.t, g.t.ou.ligne, g.t.ou.colonne);
  }

  private async poserSur(t: TuileVue, l: number, c: number) {
    const etaitChevalet = 'chevalet' in t.ou;
    this.versCase(t, l, c);
    if (t.lettre === '?' && etaitChevalet) {
      const choix = await this.ev.demanderJoker();
      if (!choix) {
        this.versChevalet(t, this.premierEmplacementLibre());
        this.signaler();
        return;
      }
      t.affichee = choix;
      t.objet.material = this.materiauTuile(choix, true);
    }
    this.signaler();
  }

  private selectionner(t: TuileVue | null) {
    if (this.selection) (this.selection.objet.material as THREE.MeshPhysicalMaterial).emissive?.set(0x000000);
    this.selection = t;
    // un léger soulèvement suffit à montrer la sélection
    for (const x of this.tuilesJoueur) {
      if ('chevalet' in x.ou) {
        const { pos } = this.emplacementChevalet(x.ou.chevalet, this.tuilesJoueur.length);
        x.cible = x === t ? pos.clone().add(new THREE.Vector3(0, 0.35, 0.1)) : pos;
      }
    }
  }

  // ------------------------------------------------------------------ caméra
  basculerVue(dessus?: boolean) {
    this.vueDeDessus = dessus ?? !this.vueDeDessus;
    // vue de dessus : la vue pour jouer, fixe ; on ne tourne autour du plateau qu'en vue 3D
    this.controles.enableRotate = !this.vueDeDessus;
    this.chevaletGroupe.visible = !this.vueDeDessus;
    this.chevaletAdverse.visible = !this.vueDeDessus;
    this.cadrer();
    return this.vueDeDessus;
  }
  get dessus() {
    return this.vueDeDessus;
  }

  // ------------------------------------------------------------------ chevalet en 2D (vue de dessus)
  /** Lettres restées sur le chevalet, avec leur place. */
  tuilesChevalet(): Array<{ index: number; lettre: string }> {
    return this.tuilesJoueur
      .filter((t) => 'chevalet' in t.ou)
      .map((t) => ({ index: (t.ou as { chevalet: number }).chevalet, lettre: t.lettre }))
      .sort((a, b) => a.index - b.index);
  }

  private caseEcran(x: number, y: number): [number, number] | null {
    const r = this.rendu.domElement.getBoundingClientRect();
    this.rayon.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    const s = this.rayon.intersectObject(this.plateau.getObjectByName('surface')!, false)[0];
    return s ? this.caseSous(s.point) : null;
  }

  /** Surligne la case sous le doigt pendant qu'on glisse une lettre du chevalet 2D (null = effacer). */
  survolEcran(x: number | null, y = 0) {
    const cas = x === null ? null : this.caseEcran(x, y);
    if (cas && this.caseLibre(cas[0], cas[1])) {
      this.surbrillance.visible = true;
      this.surbrillance.position.copy(this.centreCase(cas[0], cas[1])).setY(SURFACE + 0.004);
    } else this.surbrillance.visible = false;
  }

  /** Lâcher d'une lettre du chevalet 2D : vrai si elle a trouvé une case libre. */
  poserDepuisEcran(index: number, x: number, y: number): boolean {
    this.surbrillance.visible = false;
    const t = this.tuilesJoueur.find((u) => 'chevalet' in u.ou && u.ou.chevalet === index);
    const cas = this.caseEcran(x, y);
    if (!t || !cas || !this.caseLibre(cas[0], cas[1], t)) return false;
    // la tuile part de sa place à l'écran : elle apparaît là où on l'a lâchée
    t.objet.position.copy(this.centreCase(cas[0], cas[1])).setY(0.8);
    t.objet.scale.setScalar(1);
    void this.poserSur(t, cas[0], cas[1]);
    return true;
  }

  /** Sélection d'une lettre du chevalet 2D (un appui sur une case la posera). */
  selectionnerIndex(index: number | null) {
    const t = index === null ? null : this.tuilesJoueur.find((u) => 'chevalet' in u.ou && u.ou.chevalet === index) ?? null;
    this.selectionner(t);
  }
  get indexSelectionne() {
    return this.selection && 'chevalet' in this.selection.ou ? this.selection.ou.chevalet : null;
  }

  cadrer() {
    if (!this.regles) return;
    const n = this.regles.taille;
    const W = this.conteneur.clientWidth || 1;
    const H = this.conteneur.clientHeight || 1;
    const utile = Math.max(100, H - this.marges.haut - this.marges.bas);
    // décale le centre de l'image vers le milieu de la zone utile
    this.camera.setViewOffset(W, H, 0, (this.marges.bas - this.marges.haut) / 2, W, H);
    const asp = W / utile;
    const echelle = utile / H; // la zone utile ne couvre qu'une partie de la hauteur
    // on veut voir le plateau + le chevalet
    const largeur = n + 2;
    // vue de dessus : le plateau seul (le chevalet est dessiné en 2D en bas de l'écran)
    const profondeur = this.vueDeDessus ? n + 2 : n + 4.2 + 2.2 * this.ech;
    const vfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * echelle);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * asp);
    // vue inclinée « assis à la table » : assez basse pour voir la salle et ceux qui regardent
    const polaire = this.vueDeDessus ? 0.12 : asp < 0.9 ? 0.5 : 0.8;
    const dH = largeur / 2 / Math.tan(hfov / 2);
    const dV = (profondeur * Math.cos(polaire * 0.8)) / 2 / Math.tan(vfov / 2);
    const d = Math.max(dH, dV) * 1.04;
    const cible = this.vueDeDessus ? new THREE.Vector3(0, 0, 0.2) : new THREE.Vector3(0, 0, -0.3 + 0.8 * this.ech);
    const pos = new THREE.Vector3(0, Math.cos(polaire) * d, Math.sin(polaire) * d).add(cible);
    if (!this.introFaite) {
      // ouverture : on part des bougies, au ras de la table, puis on monte vers le plateau
      this.introFaite = true;
      this.camera.position.set(-20, 7, d * 0.95);
      this.controles.target.set(0, 2, -6);
      this.finIntro = performance.now() + 3200;
      this.animerCamera(pos, cible, 3.2);
      return;
    }
    // un recadrage pendant l'ouverture (taille de l'écran, marges) la prolonge au lieu de la couper
    const reste = (this.finIntro - performance.now()) / 1000;
    this.animerCamera(pos, cible, Math.max(0.6, reste));
  }
  private introFaite = false;
  private finIntro = 0;

  private jetonCamera = 0;
  private animerCamera(pos: THREE.Vector3, cible: THREE.Vector3, duree = 0.6) {
    const p0 = this.camera.position.clone();
    const c0 = this.controles.target.clone();
    if (p0.lengthSq() === 0) {
      this.camera.position.copy(pos);
      this.controles.target.copy(cible);
      return;
    }
    let k = 0;
    const jeton = ++this.jetonCamera;
    this.animations.push((dt) => {
      if (jeton !== this.jetonCamera) return false; // un cadrage plus récent a pris la main
      k = Math.min(1, k + dt / duree);
      const e = k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(p0, pos, e);
      this.controles.target.lerpVectors(c0, cible, e);
      return k < 1;
    });
  }

  private redimensionner() {
    const w = this.conteneur.clientWidth;
    const h = this.conteneur.clientHeight;
    if (!w || !h) return;
    this.rendu.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.regles) this.placerChevalet();
    this.cadrer();
  }

  // ------------------------------------------------------------------ boucle
  private image() {
    this.horloge.update();
    const dt = Math.min(0.05, this.horloge.getDelta());
    this.animations = this.animations.filter((a) => a(dt));
    this.animerFlammes(dt);
    this.matEnAttente.color.setHSL(0.55, 1, 0.55 + 0.2 * Math.sin(this.tempsFlammes * 5)); // pulse doucement
    const k = 1 - Math.pow(0.0005, dt); // amorti indépendant de la cadence
    for (const t of this.tuilesJoueur) {
      // vue de dessus : les lettres du chevalet sont montrées en 2D, pas en 3D
      t.objet.visible = !(this.vueDeDessus && 'chevalet' in t.ou && this.glisse?.t !== t);
      t.objet.position.lerp(t.cible, k);
      const e = 'chevalet' in t.ou && !(this.glisse && this.glisse.t === t) ? this.ech : 1;
      t.objet.scale.lerp(new THREE.Vector3(e, e, e), k);
      const q = new THREE.Quaternion().setFromEuler(t.cibleRot);
      t.objet.quaternion.slerp(q, k);
    }
    this.controles.update();
    this.rendu.render(this.scene, this.camera);
  }

  /** Position à l'écran (px) d'une case ou d'une tuile du chevalet — pour les essais automatiques. */
  ecran(cible: { ligne: number; colonne: number } | { chevalet: number }) {
    const p = 'chevalet' in cible
      ? this.tuilesJoueur.find((t) => 'chevalet' in t.ou && t.ou.chevalet === cible.chevalet)!.objet.position.clone()
      : this.centreCase(cible.ligne, cible.colonne).setY(0.1);
    p.project(this.camera);
    const r = this.rendu.domElement.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  // ------------------------------------------------------------------ aide du mode débutant
  private fantomes = new THREE.Group();
  /** Montre un coup en transparence sur le plateau (null = effacer). */
  montrerFantomes(poses: Pose[] | null) {
    if (!this.fantomes.parent) this.scene.add(this.fantomes);
    this.fantomes.clear();
    if (!poses) return;
    poses.forEach((p, i) => {
      const m = this.materiauTuile(p.lettre, p.joker).clone();
      m.transparent = true;
      m.opacity = 0;
      m.depthWrite = false;
      const t = new THREE.Mesh(this.geoTuile, m);
      t.position.copy(this.centreCase(p.ligne, p.colonne)).setY(SURFACE + 0.02);
      this.fantomes.add(t);
      let temps = -i * 0.08;
      this.animations.push((dt) => {
        if (t.parent !== this.fantomes) return false;
        temps += dt;
        if (temps < 0) return true;
        m.opacity = 0.42 + Math.sin(temps * 3.2) * 0.14; // respire doucement
        t.position.y = SURFACE + 0.02 + Math.max(0, 0.25 - temps) * 2;
        return true;
      });
    });
  }

  /** Pose les tuiles du chevalet aux places d'un coup proposé (les poses en cours reviennent d'abord au chevalet). */
  poserCoup(poses: Pose[]) {
    this.montrerFantomes(null);
    for (const t of this.tuilesJoueur) if (!('chevalet' in t.ou)) this.versChevalet(t, this.premierEmplacementLibre());
    const libres = new Set(this.tuilesJoueur);
    for (const p of poses) {
      const voulue = p.joker ? '?' : p.lettre;
      const t = [...libres].find((x) => x.lettre === voulue);
      if (!t) continue;
      libres.delete(t);
      this.versCase(t, p.ligne, p.colonne);
      if (p.joker) {
        t.affichee = p.lettre;
        t.objet.material = this.materiauTuile(p.lettre, true);
      }
    }
    this.signaler();
  }

  /** Capture (pour les maquettes et les tests) */
  capture(): string {
    this.rendu.render(this.scene, this.camera);
    return this.rendu.domElement.toDataURL('image/png');
  }
}
