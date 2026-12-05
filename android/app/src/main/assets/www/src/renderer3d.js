// PALTU! Chess Universe — Photorealistic PBR 3D Renderer (Blender GLB + RoomEnvironment IBL + Procedural Wood/Marble/Carbon + 7 Stand Styles)
import { STUDIO_OPTIONS, DEFAULT_COSMETICS } from "./studio.js";

const THREE_CDN = "three";
const ORBIT_CDN = "three/addons/controls/OrbitControls.js";
const GLTF_CDN = "three/addons/loaders/GLTFLoader.js";
const ROOM_CDN = "three/addons/environments/RoomEnvironment.js";

export class Paltu3DRenderer {
  constructor(container) {
    this.container = container;
    this.THREE = null;
    this.controls = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.raycaster = null;
    this.squareMeshes = [];
    this.highlightGroup = null;
    this.pieceGroup = null;
    this.aimGroup = null;
    this.bowlGroup = null;
    this.backdropGroup = null;
    this.skyDome = null;
    this.pieceMeshes = new Map();
    this.bowlTransitions = new Map();
    this.flipped = false;
    this.ready = false;
    this.boardPlane = null;
    this.highContrast = false;
    this.cosmetics = { ...DEFAULT_COSMETICS };
    this.floorMesh = null;
    this.outerRimMesh = null;
    this.innerRimMesh = null;
    this.glbTemplates = {};
    this.autoRotate = false;
    this.rafId = null;
    this.texCache = {};
  }

  makeProceduralTexture(kind) {
    if (this.texCache[kind]) return this.texCache[kind];
    const T = this.THREE;
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 256);

    if (kind === "wood") {
      for (let y = 0; y < 256; y += 2) {
        const wave = Math.sin(y * 0.14) * 14 + Math.cos(y * 0.04) * 10;
        const v = Math.round(212 + Math.sin((y + wave) * 0.25) * 28);
        ctx.fillStyle = `rgb(${v},${v - 8},${v - 16})`;
        ctx.fillRect(0, y, 256, 2);
      }
    } else if (kind === "marble") {
      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "rgba(120,120,130,0.22)";
      for (let k = 0; k < 14; k++) {
        ctx.lineWidth = 1 + (k % 3);
        ctx.beginPath();
        let x = (k * 37) % 256, y = 0;
        ctx.moveTo(x, y);
        while (y < 256) {
          y += 18;
          x += Math.sin(y * 0.06 + k) * 20;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (kind === "carbon") {
      ctx.fillStyle = "#d4d4d8";
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 8) {
          ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? "#ffffff" : "#9ca3af";
          ctx.fillRect(x, y, 7, 7);
        }
      }
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    this.texCache[kind] = tex;
    return tex;
  }

  async preloadBlenderModels() {
    try {
      const { GLTFLoader } = await import(GLTF_CDN);
      const loader = new GLTFLoader();
      const types = ["P", "R", "N", "B", "Q", "K"];
      await Promise.all(types.map(async (sym) => {
        try {
          const gltf = await loader.loadAsync(`/models/${sym}.glb`);
          this.glbTemplates[sym] = gltf.scene;
        } catch (err) {
          console.warn(`GLB ${sym} fallback:`, err);
        }
      }));
      try {
        const hg = await loader.loadAsync("/models/player_human.glb");
        this.humanTemplate = hg.scene;
        this.humanTemplate.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      } catch (err) {
        console.warn("Human GLB fallback:", err);
      }
    } catch (e) {
      console.warn("GLTFLoader unavailable:", e);
    }
  }

  async init() {
    if (this.ready) return true;
    try {
      this.THREE = await import(THREE_CDN);
    } catch (e) {
      return false;
    }
    const T = this.THREE;
    const w = this.container.clientWidth || 380;
    const h = this.container.clientHeight || 380;

    try {
      this.renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    } catch {
      return false;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x1c140e);
    this.scene.fog = new T.Fog(0x1c140e, 22, 42);

    // Real studio HDR reflections (PMREM + RoomEnvironment) -> Gold, Glass, Wood & Marble gleam realistically!
    try {
      const { RoomEnvironment } = await import(ROOM_CDN);
      const pmrem = new T.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {}

    this.camera = new T.PerspectiveCamera(48, w / h, 0.1, 100);
    this.camera.position.set(0, 12.2, 11.2);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new T.HemisphereLight(0xfff7ed, 0x292524, 0.55));
    const keyLight = new T.DirectionalLight(0xfff4e0, 1.5);
    keyLight.position.set(6, 14, 7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -7.5;
    keyLight.shadow.camera.right = 7.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new T.DirectionalLight(0xbae6fd, 0.55);
    rimLight.position.set(-7, 6, -6);
    this.scene.add(rimLight);

    try {
      const { OrbitControls } = await import(ORBIT_CDN);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.enablePan = false;
      this.controls.minDistance = 6.2;
      this.controls.maxDistance = 24.0;
      this.controls.minPolarAngle = 0.25;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
      this.controls.enableRotate = true;
      this.controls.enableZoom = true;
      this.controls.enablePan = false;
      this.controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_ROTATE };
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    } catch {}

    this.raycaster = new T.Raycaster();
    this.boardPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);

    const floor = this.floorMesh = new T.Mesh(
      new T.CircleGeometry(24, 48),
      new T.MeshPhysicalMaterial({ color: 0x2c1e14, roughness: 0.72, clearcoat: 0.18 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.36;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const outerRim = this.outerRimMesh = new T.Mesh(
      new T.BoxGeometry(8.9, 0.30, 8.9),
      new T.MeshPhysicalMaterial({ color: 0x3f200d, roughness: 0.35, clearcoat: 0.55 })
    );
    outerRim.position.y = -0.21;
    outerRim.receiveShadow = true;
    outerRim.castShadow = true;
    this.scene.add(outerRim);

    const innerRim = this.innerRimMesh = new T.Mesh(
      new T.BoxGeometry(8.26, 0.31, 8.26),
      new T.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.55 })
    );
    innerRim.position.y = -0.19;
    innerRim.receiveShadow = true;
    this.scene.add(innerRim);

    const sqGeo = new T.BoxGeometry(1, 0.09, 1);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const mat = new T.MeshPhysicalMaterial({
          color: isLight ? 0xe7c697 : 0x5c3317,
          roughness: 0.34,
          clearcoat: 0.48
        });
        const sq = new T.Mesh(sqGeo, mat);
        sq.position.set(c - 3.5, -0.045, r - 3.5);
        sq.receiveShadow = true;
        sq.userData = { r, c, isLight };
        this.scene.add(sq);
        this.squareMeshes.push(sq);
      }
    }

    this.bowlGroup = new T.Group(); // holds both White Box (left) & Black Box (right)
    const makeBoxTray = (xPos, zPos, trimHex, feltHex) => {
      const g = new T.Group();
      g.position.set(xPos, -0.35, zPos);
      const wallMat = new T.MeshPhysicalMaterial({ color: 0x29180d, map: this.makeProceduralTexture("wood"), roughness: 0.35, clearcoat: 0.5 });
      const trimMat = new T.MeshStandardMaterial({ color: trimHex, roughness: 0.25, metalness: 0.72 });
      const feltMat = new T.MeshStandardMaterial({ color: feltHex, roughness: 0.88 });
      // Floor
      const fl = new T.Mesh(new T.BoxGeometry(1.56, 0.08, 4.30), feltMat);
      fl.position.y = 0.04; fl.receiveShadow = true;
      // 4 sleek walls (left, right, top, bottom)
      const wL = new T.Mesh(new T.BoxGeometry(0.10, 0.34, 4.46), wallMat); wL.position.set(-0.78, 0.17, 0); wL.castShadow = true;
      const wR = new T.Mesh(new T.BoxGeometry(0.10, 0.34, 4.46), wallMat); wR.position.set(0.78, 0.17, 0); wR.castShadow = true;
      const wT = new T.Mesh(new T.BoxGeometry(1.66, 0.34, 0.10), wallMat); wT.position.set(0, 0.17, -2.18); wT.castShadow = true;
      const wB = new T.Mesh(new T.BoxGeometry(1.66, 0.34, 0.10), wallMat); wB.position.set(0, 0.17, 2.18); wB.castShadow = true;
      // Top gold/silver accent rim
      const rL = new T.Mesh(new T.BoxGeometry(0.11, 0.04, 4.48), trimMat); rL.position.set(-0.78, 0.35, 0);
      const rR = new T.Mesh(new T.BoxGeometry(0.11, 0.04, 4.48), trimMat); rR.position.set(0.78, 0.35, 0);
      const rT = new T.Mesh(new T.BoxGeometry(1.68, 0.04, 0.11), trimMat); rT.position.set(0, 0.35, -2.18);
      const rB = new T.Mesh(new T.BoxGeometry(1.68, 0.04, 0.11), trimMat); rB.position.set(0, 0.35, 2.18);
      g.add(fl, wL, wR, wT, wB, rL, rR, rT, rB);
      return g;
    };
    this.whiteBox = makeBoxTray(-5.95, 1.1, 0xfacc15, 0x14532d);
    this.blackBox = makeBoxTray(5.95, -1.1, 0x38bdf8, 0x1e293b);
    this.bowlGroup.add(this.whiteBox, this.blackBox);
    this.scene.add(this.bowlGroup);

    this.backdropGroup = new T.Group();
    this.scene.add(this.backdropGroup);
    this.highlightGroup = new T.Group();
    this.pieceGroup = new T.Group();
    this.aimGroup = new T.Group();
    this.scene.add(this.highlightGroup, this.pieceGroup, this.aimGroup);

    await this.preloadBlenderModels();
    this.applyCosmetics(this.cosmetics);
    this.ready = true;
    this.startLoop();
    return true;
  }


  buildSkyGradientTex(bottomHex, topHex) {
    const T = this.THREE;
    const c = document.createElement("canvas");
    c.width = 4; c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, topHex);
    g.addColorStop(0.55, bottomHex);
    g.addColorStop(1, bottomHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }



  buildPlayerAvatar(side, isCyber) {
    const T = this.THREE;
    const isWhite = side === "w";
    const root = new T.Group();
    if (isWhite) {
      root.position.set(0, -2.05, 6.65);
      root.rotation.y = Math.PI; // Facing board (-Z)
    } else {
      root.position.set(0, -2.05, -6.65); // Facing board (+Z)
    }

    const outfitCol = isWhite ? (this.cosmetics.p1Outfit || "#1e3a8a") : (this.cosmetics.p2Outfit || "#7f1d1d");
    const trimCol = isWhite ? (this.cosmetics.p1Trim || "#facc15") : (this.cosmetics.p2Trim || "#38bdf8");
    const skinCol = isWhite ? (this.cosmetics.p1Skin || "#e0a982") : (this.cosmetics.p2Skin || "#b87a52");

    if (this.humanTemplate) {
      const clone = this.humanTemplate.clone(true);
      clone.scale.setScalar(1.42);
      // Orient Blender +Y forward to Three.js +Z forward (glTF exports Blender +Y -> -Z, so rotate Y PI!)
      clone.rotation.y = Math.PI;
      clone.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          const mn = (o.material.name || "").toLowerCase();
          if (mn.includes("suit")) o.material.color.set(outfitCol);
          else if (mn.includes("trim")) o.material.color.set(trimCol);
          else if (mn.includes("skin")) o.material.color.set(skinCol);
        }
      });
      root.add(clone);
      const bodyPivot = clone.getObjectByName("BodyPivot") || clone;
      const headPivot = clone.getObjectByName("HeadPivot") || clone;
      const shoulder = clone.getObjectByName("R_Shoulder") || clone;
      const elbow = clone.getObjectByName("R_Elbow") || clone;
      const hand = clone.getObjectByName("R_Hand") || clone;
      return {
        root, bodyPivot, headPivot, shoulder, elbow, hand,
        isGLB: true, anim: null, phase: isWhite ? 0 : 1.7
      };
    }

    // Fallback if GLB not yet loaded
    const bodyPivot = new T.Group();
    root.add(bodyPivot);
    return { root, bodyPivot, headPivot: bodyPivot, shoulder: bodyPivot, elbow: bodyPivot, hand: bodyPivot, isGLB: false, anim: null, phase: 0 };
  }

  triggerPlayerMoveHand(side, fromX, fromZ, toX, toZ, targetSquareKey = null) {
    const av = this.playerAvatars?.[side];
    if (!av) return;
    av.anim = {
      start: performance.now(),
      dur: 760,
      fromX, fromZ, toX, toZ,
      targetSquareKey
    };
  }
  triggerPlayerReach(side, worldX = 0, worldZ = 0) {
    this.triggerPlayerMoveHand(side, worldX * 0.6, worldZ * 0.6, worldX, worldZ, null);
  }
  triggerOpponentReach(worldX = 0, worldZ = 0) { this.triggerPlayerReach("b", worldX, worldZ); }

  buildChairMesh(woodMat, cushionMat) {
    const T = this.THREE;
    const g = new T.Group();
    const seat = new T.Mesh(new T.BoxGeometry(2.3, 0.28, 2.2), cushionMat);
    seat.position.y = -2.25; seat.castShadow = true;
    const back = new T.Mesh(new T.BoxGeometry(2.3, 2.6, 0.28), cushionMat);
    back.position.set(0, -0.85, 1.0); back.rotation.x = 0.08; back.castShadow = true;
    const frame = new T.Mesh(new T.BoxGeometry(2.42, 0.16, 2.32), woodMat);
    frame.position.y = -2.42;
    g.add(seat, back, frame);
    for (const [lx, lz] of [[-1.05, -0.98], [1.05, -0.98], [-1.05, 0.98], [1.05, 0.98]]) {
      const leg = new T.Mesh(new T.CylinderGeometry(0.11, 0.08, 1.85, 10), woodMat);
      leg.position.set(lx, -3.38, lz);
      g.add(leg);
    }
    // Armrests
    for (const ax of [-1.14, 1.14]) {
      const arm = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 1.9), woodMat);
      arm.position.set(ax, -1.45, 0.05);
      const post = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.85, 8), woodMat);
      post.position.set(ax, -1.9, -0.75);
      g.add(arm, post);
    }
    return g;
  }


  buildArchitecture(env) {
    const T = this.THREE;
    if (this.cosmetics.tableProp === "minimal") return;
    const id = env?.id || "warm_studio";
    const wallWood = new T.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.72 });
    const wainscot = new T.MeshStandardMaterial({ color: 0x24140c, roughness: 0.65 });
    const stoneMat = new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
    const marbleMat = new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.08 });
    const goldMat = new T.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.82 });
    const leafMat = new T.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
    const potMat = new T.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.65 });

    const addPlant = (px, pz) => {
      const pot = new T.Mesh(new T.CylinderGeometry(0.55, 0.38, 0.9, 14), potMat);
      pot.position.set(px, -3.85, pz);
      const trunk = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 1.4, 8), wallWood);
      trunk.position.set(px, -2.85, pz);
      this.backdropGroup.add(pot, trunk);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const leaf = new T.Mesh(new T.SphereGeometry(0.46, 10, 8), leafMat);
        leaf.scale.set(1.2, 0.55, 0.8);
        leaf.position.set(px + Math.cos(a) * 0.45, -2.1 + (i % 2) * 0.25, pz + Math.sin(a) * 0.45);
        this.backdropGroup.add(leaf);
      }
    };

    if (id === "warm_studio") {
      // Cozy Room Walls (Back + Left + Right so user sees real room interior while orbiting!)
      const backWall = new T.Mesh(new T.BoxGeometry(30, 14, 0.4), wallWood);
      backWall.position.set(0, 2.5, -13.5);
      const leftWall = new T.Mesh(new T.BoxGeometry(0.4, 14, 28), wallWood);
      leftWall.position.set(-15.0, 2.5, 0);
      const rightWall = new T.Mesh(new T.BoxGeometry(0.4, 14, 28), wallWood);
      rightWall.position.set(15.0, 2.5, 0);
      // Lower Wainscoting Trim
      const trimB = new T.Mesh(new T.BoxGeometry(30, 3.2, 0.52), wainscot);
      trimB.position.set(0, -2.7, -13.45);
      this.backdropGroup.add(backWall, leftWall, rightWall, trimB);

      // Glowing Night Window on Back-Left Wall
      const winFrame = new T.Mesh(new T.BoxGeometry(5.6, 5.2, 0.25), wainscot);
      winFrame.position.set(-6.5, 3.2, -13.2);
      const winGlass = new T.Mesh(new T.PlaneGeometry(5.0, 4.6), new T.MeshBasicMaterial({ color: 0x1e3a5f }));
      winGlass.position.set(-6.5, 3.2, -13.06);
      const moon = new T.Mesh(new T.CircleGeometry(0.55, 20), new T.MeshBasicMaterial({ color: 0xfef08a }));
      moon.position.set(-5.2, 4.3, -13.04);
      this.backdropGroup.add(winFrame, winGlass, moon);

      // Tall Bookshelf with Colorful Books on Back-Right Wall
      const shelf = new T.Mesh(new T.BoxGeometry(5.2, 7.6, 1.1), wainscot);
      shelf.position.set(6.5, -0.4, -12.7);
      this.backdropGroup.add(shelf);
      const bookCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xf97316];
      for (let row = 0; row < 4; row++) {
        const sy = -2.4 + row * 1.45;
        for (let b = 0; b < 8; b++) {
          const bk = new T.Mesh(
            new T.BoxGeometry(0.32, 0.95 + (b % 3) * 0.12, 0.72),
            new T.MeshStandardMaterial({ color: bookCols[(row + b) % bookCols.length], roughness: 0.65 })
          );
          bk.position.set(4.5 + b * 0.55, sy, -12.35);
          this.backdropGroup.add(bk);
        }
      }
      // Warm Glowing Wall Lamp Sconces + Potted Corner Plants
      for (const sx of [-11.5, 11.5]) {
        const sconce = new T.Mesh(new T.SphereGeometry(0.35, 12, 12), new T.MeshBasicMaterial({ color: 0xfde68a }));
        sconce.position.set(sx, 3.5, -13.0);
        this.backdropGroup.add(sconce);
      }
      addPlant(-12.5, -11.2);
      addPlant(12.5, -11.2);
    } else if (id === "royal_hall") {
      // Grand Palace Hall: Marble Columns, Golden Capitals, Wall Arches & Overhead Chandelier!
      const palaceWall = new T.Mesh(new T.BoxGeometry(34, 16, 0.5), new T.MeshStandardMaterial({ color: 0x31102f, roughness: 0.65 }));
      palaceWall.position.set(0, 3.5, -14.5);
      this.backdropGroup.add(palaceWall);
      for (const [cx, cz] of [[-12, -12], [-4, -13], [4, -13], [12, -12], [-13, 0], [13, 0]]) {
        const col = new T.Mesh(new T.CylinderGeometry(0.58, 0.68, 12.5, 20), marbleMat);
        col.position.set(cx, 1.8, cz);
        const cap = new T.Mesh(new T.BoxGeometry(1.6, 0.45, 1.6), goldMat);
        cap.position.set(cx, 8.0, cz);
        const base = new T.Mesh(new T.BoxGeometry(1.6, 0.45, 1.6), goldMat);
        base.position.set(cx, -4.1, cz);
        this.backdropGroup.add(col, cap, base);
      }
      // Royal Hanging Chandelier Ring above center!
      const chandRing = new T.Mesh(new T.TorusGeometry(2.8, 0.12, 12, 32), goldMat);
      chandRing.rotation.x = Math.PI / 2;
      chandRing.position.set(0, 8.8, 0);
      this.backdropGroup.add(chandRing);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const bulb = new T.Mesh(new T.SphereGeometry(0.22, 10, 10), new T.MeshBasicMaterial({ color: 0xfef08a }));
        bulb.position.set(Math.cos(a) * 2.8, 9.0, Math.sin(a) * 2.8);
        this.backdropGroup.add(bulb);
      }
      addPlant(-10.5, 8.5);
      addPlant(10.5, 8.5);
    } else if (id === "emerald_garden") {
      // Open Rooftop Garden Terrace: Stone Balustrade Railings + Terrace Trees + String Lights!
      for (const [rx, rz, rw, rd] of [[0, -12.5, 26, 0.45], [-13, 0, 0.45, 25], [13, 0, 0.45, 25]]) {
        const rail = new T.Mesh(new T.BoxGeometry(rw, 0.3, rd), stoneMat);
        rail.position.set(rx, -1.8, rz);
        const curb = new T.Mesh(new T.BoxGeometry(rw, 0.7, rd), stoneMat);
        curb.position.set(rx, -3.95, rz);
        this.backdropGroup.add(rail, curb);
      }
      for (let x = -11; x <= 11; x += 2.75) {
        const bal = new T.Mesh(new T.CylinderGeometry(0.14, 0.16, 1.9, 10), stoneMat);
        bal.position.set(x, -2.8, -12.5);
        this.backdropGroup.add(bal);
      }
      // Warm Bistro String Lights across Terrace!
      for (let i = -5; i <= 5; i++) {
        const bulb = new T.Mesh(new T.SphereGeometry(0.18, 10, 10), new T.MeshBasicMaterial({ color: 0xfef08a }));
        bulb.position.set(i * 2.2, 6.2 - Math.cos(i * 0.25) * 0.6, -11.5);
        this.backdropGroup.add(bulb);
      }
      addPlant(-11.2, -10.5); addPlant(11.2, -10.5);
      addPlant(-11.2, 9.0); addPlant(11.2, 9.0);
    } else if (id === "cyber_grid") {
      // Esports Neon Arena Archways & Pillars
      const neonBlue = new T.MeshBasicMaterial({ color: 0x38bdf8 });
      const arch = new T.Mesh(new T.TorusGeometry(11.5, 0.18, 10, 48, Math.PI), neonBlue);
      arch.position.set(0, -1.5, -11.5);
      this.backdropGroup.add(arch);
    }
  }

  buildRoomProps(env, propMode) {
    const T = this.THREE;
    if (propMode === "minimal") return;

    const isCyber = propMode === "cyber_lounge" || env.grid;
    const tableWood = new T.MeshPhysicalMaterial({
      color: isCyber ? 0x0f172a : 0x3b2314,
      map: isCyber ? null : this.makeProceduralTexture("wood"),
      roughness: isCyber ? 0.25 : 0.42,
      metalness: isCyber ? 0.55 : 0.08,
      clearcoat: 0.5
    });
    const brassMat = new T.MeshStandardMaterial({
      color: isCyber ? 0x38bdf8 : 0xd4af37,
      roughness: 0.22,
      metalness: 0.85,
      emissive: isCyber ? 0x0284c7 : 0x000000,
      emissiveIntensity: isCyber ? 0.5 : 0
    });
    const cushionMat = new T.MeshStandardMaterial({
      color: isCyber ? 0x1e293b : 0x451a03,
      roughness: 0.72
    });

    // 1. Luxury Chess Table Slab + Trim + 4 Legs + Room Floor & Rug
    const tableTop = new T.Mesh(new T.BoxGeometry(15.4, 0.36, 11.4), tableWood);
    tableTop.position.set(0, -0.58, 0);
    tableTop.receiveShadow = true; tableTop.castShadow = true;
    const tableTrim = new T.Mesh(new T.BoxGeometry(15.56, 0.10, 11.56), brassMat);
    tableTrim.position.set(0, -0.58, 0);
    this.backdropGroup.add(tableTop, tableTrim);

    for (const [lx, lz] of [[-6.8, -4.9], [6.8, -4.9], [-6.8, 4.9], [6.8, 4.9]]) {
      const leg = new T.Mesh(new T.CylinderGeometry(0.28, 0.18, 3.65, 14), tableWood);
      leg.position.set(lx, -2.5, lz);
      this.backdropGroup.add(leg);
    }

    // Room Floor & Woven Rug beneath table
    const roomFloor = new T.Mesh(
      new T.CircleGeometry(28, 48),
      new T.MeshStandardMaterial({ color: isCyber ? 0x060a14 : 0x1a1410, roughness: 0.85 })
    );
    roomFloor.rotation.x = -Math.PI / 2;
    roomFloor.position.y = -4.32;
    roomFloor.receiveShadow = true;
    const rug = new T.Mesh(
      new T.BoxGeometry(19.5, 0.06, 17.5),
      new T.MeshStandardMaterial({ color: isCyber ? 0x0c1a30 : 0x3b1717, roughness: 0.92 })
    );
    rug.position.y = -4.29;
    this.backdropGroup.add(roomFloor, rug);

    // 2. Two Grandmaster Chairs facing each other across the table!
    if (propMode === "lounge" || propMode === "cyber_lounge" || propMode === "tournament") {
      const chairWhite = this.buildChairMesh(tableWood, cushionMat);
      chairWhite.position.set(0, 0, 6.8);
      const chairBlack = this.buildChairMesh(tableWood, cushionMat);
      chairBlack.position.set(0, 0, -6.8);
      chairBlack.rotation.y = Math.PI;
      this.backdropGroup.add(chairWhite, chairBlack);
      if (this.cosmetics.tableProp !== 'minimal' && this.cosmetics.playerMode !== 'none') {
        const avW = this.buildPlayerAvatar("w", isCyber);
        const avB = this.buildPlayerAvatar("b", isCyber);
        this.playerAvatars = { w: avW, b: avB };
        this.backdropGroup.add(avW.root, avB.root);
      } else { this.playerAvatars = null; }
    }

    // 3. Brass Dual-Dial Chess Clock (at back-left of table!)
    const clockBody = new T.Mesh(new T.BoxGeometry(1.55, 0.68, 0.45), tableWood);
    clockBody.position.set(-5.8, -0.02, -3.2);
    clockBody.rotation.y = 0.28;
    clockBody.castShadow = true;
    for (const dx of [-0.38, 0.38]) {
      const dial = new T.Mesh(new T.CylinderGeometry(0.23, 0.23, 0.04, 20), new T.MeshBasicMaterial({ color: 0xfef3c7 }));
      dial.rotation.x = Math.PI / 2;
      dial.position.set(dx, 0.04, 0.23);
      clockBody.add(dial);
      const ring = new T.Mesh(new T.TorusGeometry(0.23, 0.025, 8, 20), brassMat);
      ring.position.set(dx, 0.04, 0.24);
      clockBody.add(ring);
    }
    this.backdropGroup.add(clockBody);

    // 4. Warm Studio Banker's Lamp (back-right corner casting cozy golden glow!)
    const lampBase = new T.Mesh(new T.CylinderGeometry(0.42, 0.50, 0.14, 20), brassMat);
    lampBase.position.set(5.9, -0.29, -4.3);
    const stem = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.9, 12), brassMat);
    stem.position.set(5.9, 0.72, -4.3);
    const shade = new T.Mesh(
      new T.ConeGeometry(0.65, 0.55, 20),
      new T.MeshStandardMaterial({ color: isCyber ? 0x0ea5e9 : 0x15803d, emissive: isCyber ? 0x0284c7 : 0x064e3b, emissiveIntensity: 0.45, roughness: 0.3 })
    );
    shade.position.set(5.65, 1.65, -4.05);
    const lampGlow = new T.PointLight(isCyber ? 0x38bdf8 : 0xffb347, 3.2, 11);
    lampGlow.position.set(5.5, 1.35, -3.9);
    this.backdropGroup.add(lampBase, stem, shade, lampGlow);

    // 5. Espresso / Chai Cup on wooden coaster (front-left corner!)
    const coaster = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.04, 20), tableWood);
    coaster.position.set(-5.9, -0.34, 4.1);
    const cup = new T.Mesh(
      new T.CylinderGeometry(0.28, 0.22, 0.46, 20),
      new T.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.15, clearcoat: 0.9 })
    );
    cup.position.set(-5.9, -0.09, 4.1); cup.castShadow = true;
    const coffee = new T.Mesh(new T.CircleGeometry(0.24, 18), new T.MeshStandardMaterial({ color: 0x3f1d0b, roughness: 0.2 }));
    coffee.rotation.x = -Math.PI / 2; coffee.position.set(-5.9, 0.13, 4.1);
    this.backdropGroup.add(coaster, cup, coffee);


    // 7. Floating 3D Arena Crest Sign ("PALTU! CHESS") in the upper sky
    const cCanvas = document.createElement("canvas");
    cCanvas.width = 512; cCanvas.height = 128;
    const cCtx = cCanvas.getContext("2d");
    cCtx.fillStyle = isCyber ? "#09152b" : "#1c130d";
    cCtx.fillRect(0, 0, 512, 128);
    cCtx.strokeStyle = isCyber ? "#38bdf8" : "#facc15";
    cCtx.lineWidth = 8;
    cCtx.strokeRect(6, 6, 500, 116);
    cCtx.fillStyle = isCyber ? "#7dd3fc" : "#fde047";
    cCtx.font = "bold 46px system-ui, sans-serif";
    cCtx.textAlign = "center"; cCtx.textBaseline = "middle";
    cCtx.fillText("♟️ PALTU! CHESS 3D", 256, 64);
    const cTex = new T.CanvasTexture(cCanvas);
    const crest = new T.Mesh(
      new T.BoxGeometry(6.8, 1.65, 0.18),
      [
        brassMat, brassMat, brassMat, brassMat,
        new T.MeshBasicMaterial({ map: cTex }),
        new T.MeshBasicMaterial({ map: cTex })
      ]
    );
    crest.position.set(0, 4.4, -10.2);
    this.backdropGroup.add(crest);

    // 6. Tournament Hall Ambient Pillars (distant architectural depth!)
    if (propMode === "tournament" || propMode === "cyber_lounge") {
      for (const [px, pz] of [[-11, -9], [11, -9], [-11, 9], [11, 9]]) {
        const pil = new T.Mesh(new T.CylinderGeometry(0.45, 0.55, 9, 16), tableWood);
        pil.position.set(px, 0.1, pz);
        const cap = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 0.25, 16), brassMat);
        cap.position.set(px, 4.6, pz);
        this.backdropGroup.add(pil, cap);
      }
    }
  }

  rebuildBackdrop(env, customBg, customFloor) {
    if (!this.backdropGroup) return;
    const T = this.THREE;
    this.curEnv = env;
    this.backdropGroup.clear();
    const bgHex = env.id === "custom" ? customBg : env.bg;
    const topHex = env.id === "custom" ? customFloor : env.top;
    const floorHex = env.id === "custom" ? customFloor : env.floor;

    this.scene.background = new T.Color(bgHex);
    if (this.scene.fog) this.scene.fog.color.set(bgHex);

    // Panoramic 3D Gradient Sky Dome
    const dome = new T.Mesh(
      new T.SphereGeometry(28, 32, 20),
      new T.MeshBasicMaterial({ map: this.buildSkyGradientTex(bgHex, topHex), side: T.BackSide, depthWrite: false })
    );
    this.backdropGroup.add(dome);

    // Rich Textured Tabletop Surface
    if (this.floorMesh) {
      this.floorMesh.visible = (this.cosmetics.tableProp === 'minimal');
      this.floorMesh.material.color.set(floorHex);
      this.floorMesh.material.map = (env.tex === "wood" || env.tex === "marble") ? this.makeProceduralTexture(env.tex) : null;
      this.floorMesh.material.roughness = env.tex === "marble" ? 0.22 : 0.62;
      this.floorMesh.material.needsUpdate = true;
    }

    // Glowing Halo Ring around board on table
    const halo = new T.Mesh(
      new T.RingGeometry(6.9, 7.12, 64),
      new T.MeshBasicMaterial({ color: env.accent, transparent: true, opacity: 0.45, side: T.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.34;
    this.backdropGroup.add(halo);

    // Optional Cyber Grid
    if (env.grid) {
      const grid = new T.GridHelper(34, 34, env.accent, 0x1e293b);
      grid.position.y = -4.24;
      this.backdropGroup.add(grid);
    }

    // Floating Atmospheric Bokeh / Star Particles (makes 3D depth pop immediately!)
    const count = env.stars ? 260 : 80;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 7.5 + (i % 15) * 0.9;
      pos[i * 3] = Math.cos(ang) * rad;
      pos[i * 3 + 1] = 0.4 + ((i * 7) % 100) * 0.11;
      pos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const ptsGeo = new T.BufferGeometry();
    ptsGeo.setAttribute("position", new T.BufferAttribute(pos, 3));
    const pts = new T.Points(
      ptsGeo,
      new T.PointsMaterial({ color: env.stars ? "#ffffff" : env.accent, size: env.stars ? 0.14 : 0.22, transparent: true, opacity: 0.72 })
    );
    this.backdropGroup.add(pts);
    this.buildRoomProps(env, this.cosmetics.tableProp || 'lounge');
    this.buildArchitecture(env);
  }

  applyCosmetics(cfg) {
    this.cosmetics = { ...DEFAULT_COSMETICS, ...(cfg || {}) };
    if (!this.ready && !this.scene) return;
    const T = this.THREE;
    const bt = STUDIO_OPTIONS.boardThemes.find((x) => x.id === this.cosmetics.boardTheme) || STUDIO_OPTIONS.boardThemes[0];
    const env = STUDIO_OPTIONS.environments.find((x) => x.id === this.cosmetics.environment) || STUDIO_OPTIONS.environments[0];
    const lightCol = this.cosmetics.boardTheme === "custom" ? this.cosmetics.customLight : bt.light;
    const darkCol = this.cosmetics.boardTheme === "custom" ? this.cosmetics.customDark : bt.dark;
    const rimCol = this.cosmetics.boardTheme === "custom" ? this.cosmetics.customRim : bt.rim;

    this.rebuildBackdrop(env, this.cosmetics.customEnvBg || "#1c140e", this.cosmetics.customEnvFloor || "#3b2618");
    if (this.outerRimMesh) this.outerRimMesh.material.color.set(rimCol);

    const tex = (bt.tex === "wood" || bt.tex === "marble" || bt.tex === "carbon") ? this.makeProceduralTexture(bt.tex) : null;
    if (!this.highContrast) {
      for (const sq of this.squareMeshes) {
        sq.material.color.set(sq.userData.isLight ? lightCol : darkCol);
        sq.material.map = tex;
        sq.material.roughness = bt.tex === "glass" ? 0.08 : bt.tex === "marble" ? 0.16 : 0.34;
        sq.material.clearcoat = bt.tex === "glass" ? 1.0 : bt.tex === "marble" ? 0.85 : 0.45;
        sq.material.transparent = bt.tex === "glass";
        sq.material.opacity = bt.tex === "glass" ? 0.86 : 1.0;
        sq.material.needsUpdate = true;
      }
    }
    this.pieceMeshes.clear();
    if (this.pieceGroup) this.pieceGroup.clear();
  }

  startLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const loop = () => {
      if (!this.ready) return;
      if (this.controls) {
        this.controls.autoRotate = this.autoRotate;
        this.controls.autoRotateSpeed = 1.4;
      if (this.playerAvatars) {
        const now = performance.now();
        for (const side of ["w", "b"]) {
          const av = this.playerAvatars[side];
          if (!av || !av.isGLB) continue;
          const t = now * 0.002 + av.phase;
          let lean = Math.sin(t) * 0.02;
          let shPitch = 0.05;
          let shYaw = 0;
          let elPitch = 0.15;
          let headYaw = Math.sin(t * 0.6) * 0.06;

          if (av.anim) {
            const p = (now - av.anim.start) / av.anim.dur;
            if (p >= 1) {
              av.anim = null;
            } else {
              // 3-phase human chess move: 0..0.3 reach source, 0.3..0.75 carry piece from->to, 0.75..1.0 retract!
              const dirSign = side === "w" ? 1 : -1;
              let wx = av.anim.toX, wz = av.anim.toZ, reachAmt = 1;
              if (p < 0.3) {
                const k = p / 0.3;
                wx = av.anim.fromX; wz = av.anim.fromZ;
                reachAmt = Math.sin(k * Math.PI * 0.5);
              } else if (p < 0.75) {
                const k = (p - 0.3) / 0.45;
                wx = av.anim.fromX + (av.anim.toX - av.anim.fromX) * k;
                wz = av.anim.fromZ + (av.anim.toZ - av.anim.fromZ) * k;
                reachAmt = 1.0;
                // Visually glide & lift the target piece mesh underneath the hand!
                if (av.anim.targetSquareKey) {
                  const pm = this.pieceMeshes.find((m) => m.userData.sqKey === av.anim.targetSquareKey);
                  if (pm) {
                    pm.position.set(wx, Math.sin(k * Math.PI) * 0.45, wz);
                  }
                }
              } else {
                const k = 1 - (p - 0.75) / 0.25;
                wx = av.anim.toX; wz = av.anim.toZ;
                reachAmt = k;
              }
              const depthReach = Math.max(0.25, Math.min(1.15, (6.5 - dirSign * wz) / 9.0));
              lean = (0.28 + depthReach * 0.22) * reachAmt;
              shPitch = -(0.55 + depthReach * 0.65) * reachAmt;
              shYaw = Math.max(-0.55, Math.min(0.55, dirSign * wx * 0.12)) * reachAmt;
              elPitch = (0.35 + (1 - depthReach) * 0.35) * reachAmt;
              headYaw = shYaw * 0.5;
            }
          }
          // Blender Z-up -> glTF rotation axes
          av.bodyPivot.rotation.x += (-lean - av.bodyPivot.rotation.x) * 0.2;
          av.shoulder.rotation.x += (-shPitch - av.shoulder.rotation.x) * 0.22;
          av.shoulder.rotation.z += (shYaw - av.shoulder.rotation.z) * 0.22;
          av.elbow.rotation.x += (-elPitch - av.elbow.rotation.x) * 0.22;
          av.headPivot.rotation.z += (headYaw - av.headPivot.rotation.z) * 0.15;
        }
      }
      if (this.controls) {
        this.controls.autoRotate = this.autoRotate;
        this.controls.autoRotateSpeed = 1.4;
      if (this.playerAvatars) {
        const now = performance.now();
        for (const side of ["w", "b"]) {
          const av = this.playerAvatars[side];
          if (!av) continue;
          const reaching = now < av.reachUntil;
          const t = now * 0.002 + av.phase;
          const goalLean = reaching ? 0.34 : Math.sin(t) * 0.025;
          const goalArmX = reaching ? -0.92 : 0.05 * Math.sin(t);
          const goalArmY = reaching ? av.targetYaw : 0;
          av.bodyPivot.rotation.x += (goalLean - av.bodyPivot.rotation.x) * 0.14;
          av.armPivot.rotation.x += (goalArmX - av.armPivot.rotation.x) * 0.18;
          av.armPivot.rotation.y += (goalArmY - av.armPivot.rotation.y) * 0.16;
          av.headPivot.rotation.y += ((reaching ? av.targetYaw * 0.6 : Math.sin(t * 0.6) * 0.08) - av.headPivot.rotation.y) * 0.1;
        }
      }
        this.controls.update();
      }
      const now = performance.now();
      for (const [id, tr] of this.bowlTransitions.entries()) {
        const mesh = this.pieceMeshes.get(id);
        if (!mesh) continue;
        const elapsed = now - tr.startTime;
        if (elapsed <= 380) {
          const ft = elapsed / 380;
          const fe = 1 - Math.pow(1 - ft, 2);
          mesh.position.x = tr.startPos.x + tr.slideX * fe;
          mesh.position.z = tr.startPos.z + tr.slideZ * fe;
          mesh.position.y = 0.24 * fe;
          mesh.rotation.z = tr.fallRotZ * fe;
          mesh.rotation.x = tr.fallRotX * fe;
        } else {
          const t = Math.min(1, (elapsed - 380) / 540);
          const ease = 1 - Math.pow(1 - t, 3);
          const sx = tr.startPos.x + tr.slideX;
          const sz = tr.startPos.z + tr.slideZ;
          const arcY = Math.sin(t * Math.PI) * 2.2;
          mesh.position.x = sx + (tr.endPos.x - sx) * ease;
          mesh.position.z = sz + (tr.endPos.z - sz) * ease;
          mesh.position.y = 0.24 + (-0.27 - 0.24) * ease + arcY;
          mesh.rotation.z = tr.fallRotZ * (1 - 0.85 * ease);
          mesh.rotation.x = tr.fallRotX * (1 - 0.85 * ease);
        }
      }
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setOrbitEnabled(enabled) { if (this.controls) this.controls.enabled = enabled; }
  setCameraPreset(preset = "classic", flipped = false) {
    this.camPreset = preset;
    this.flipped = flipped;
    if (!this.camera) return;
    const zSign = flipped ? -1 : 1;
    if (preset === "top") {
      this.camera.position.set(0, 14.8, 0.08 * zSign);
    } else if (preset === "pov") {
      this.camera.position.set(0, 5.6, 9.4 * zSign);
    } else if (preset === "side") {
      this.camera.position.set(12.2 * zSign, 7.8, 0);
    } else {
      this.camera.position.set(0, 12.2, 11.2 * zSign);
    }
    if (this.controls) {
      const prevDamp = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.target.set(0, 0, 0);
      this.camera.lookAt(0, 0, 0);
      this.controls.update();
      this.controls.enableDamping = prevDamp;
    } else {
      this.camera.lookAt(0, 0, 0);
    }
  }
  zoomStep(scale = 0.85) {
    if (!this.camera) return;
    const T = this.THREE;
    const tgt = this.controls ? this.controls.target : new T.Vector3(0, 0, 0);
    const dir = new T.Vector3().subVectors(this.camera.position, tgt);
    const nextLen = Math.max(5.5, Math.min(22.0, dir.length() * scale));
    dir.setLength(nextLen);
    this.camera.position.copy(tgt).add(dir);
    if (this.controls) this.controls.update();
  }
  resetCamera(flipped = false) { this.setCameraPreset(this.camPreset || "classic", flipped); }
  setCameraOrientation(flipped) { if (this.flipped !== flipped) this.resetCamera(flipped); }
  setHighContrast(hc) {
    this.highContrast = hc;
    if (!this.ready) return;
    if (hc) {
      for (const sq of this.squareMeshes) sq.material.color.setHex(sq.userData.isLight ? 0xffffff : 0x09090b);
    } else this.applyCosmetics(this.cosmetics);
  }
  resize() {
    if (!this.ready) return;
    const w = this.container.clientWidth || 380;
    const h = this.container.clientHeight || 380;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  buildBasePedestal(owner, accentHex) {
    const T = this.THREE;
    const style = this.cosmetics.baseStyle || "classic_ring";
    if (style === "no_base") return { mesh: null, yOffset: 0 };

    if (style === "wooden_base") {
      const m = new T.Mesh(
        new T.BoxGeometry(0.76, 0.11, 0.76),
        new T.MeshPhysicalMaterial({ color: owner === "w" ? 0xd4a373 : 0x451a03, map: this.makeProceduralTexture("wood"), roughness: 0.38, clearcoat: 0.4 })
      );
      m.position.y = 0.055; m.castShadow = true; m.receiveShadow = true;
      return { mesh: m, yOffset: 0.11 };
    }
    if (style === "marble_base") {
      const m = new T.Mesh(
        new T.CylinderGeometry(0.41, 0.43, 0.09, 28),
        new T.MeshPhysicalMaterial({ color: owner === "w" ? 0xf8fafc : 0x1e293b, map: this.makeProceduralTexture("marble"), roughness: 0.15, clearcoat: 0.9 })
      );
      m.position.y = 0.045; m.castShadow = true;
      return { mesh: m, yOffset: 0.09 };
    }
    if (style === "crystal_base") {
      const m = new T.Mesh(
        new T.CylinderGeometry(0.40, 0.42, 0.09, 24),
        new T.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.05, metalness: 0.05, transparent: true, opacity: 0.65, clearcoat: 1.0 })
      );
      m.position.y = 0.045;
      return { mesh: m, yOffset: 0.09 };
    }
    if (style === "neon_glow") {
      const m = new T.Mesh(
        new T.TorusGeometry(0.38, 0.035, 10, 28),
        new T.MeshStandardMaterial({ color: owner === "w" ? 0x38bdf8 : 0xf97316, emissive: owner === "w" ? 0x0284c7 : 0xea580c, emissiveIntensity: 1.8 })
      );
      m.rotation.x = Math.PI / 2; m.position.y = 0.03;
      return { mesh: m, yOffset: 0.02 };
    }
    const ringCol = style === "gold_ring" ? "#facc15" : accentHex;
    const m = new T.Mesh(
      new T.CylinderGeometry(0.38, 0.38, 0.035, 28),
      new T.MeshStandardMaterial({ color: ringCol, roughness: style === "gold_ring" ? 0.18 : 0.55, metalness: style === "gold_ring" ? 0.85 : 0.1 })
    );
    m.position.y = 0.018;
    return { mesh: m, yOffset: 0.035 };
  }

  buildStauntonMesh(owner, type) {
    const T = this.THREE;
    const group = new T.Group();
    const skin = STUDIO_OPTIONS.pieceSkins.find((s) => s.id === this.cosmetics.pieceSkin) || STUDIO_OPTIONS.pieceSkins[0];
    const colList = STUDIO_OPTIONS.teamColors[owner];
    const colId = owner === "w" ? this.cosmetics.whiteColor : this.cosmetics.blackColor;
    const picked = colList.find((c) => c.id === colId) || colList[0];
    const hex = colId === "custom" ? (owner === "w" ? this.cosmetics.customWhiteHex : this.cosmetics.customBlackHex) : picked.hex;

    let mat;
    if (skin.finish === "crystal") {
      mat = new T.MeshPhysicalMaterial({ color: hex, roughness: 0.06, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.78 });
    } else if (skin.finish === "metallic") {
      mat = new T.MeshPhysicalMaterial({ color: hex, roughness: 0.18, metalness: 0.82, clearcoat: 0.75 });
    } else if (skin.finish === "wood") {
      mat = new T.MeshPhysicalMaterial({ color: hex, map: this.makeProceduralTexture("wood"), roughness: 0.36, clearcoat: 0.45 });
    } else {
      mat = new T.MeshPhysicalMaterial({ color: hex, roughness: 0.38, clearcoat: 0.25 });
    }

    const baseInfo = this.buildBasePedestal(owner, picked.accent);
    if (baseInfo.mesh) group.add(baseInfo.mesh);

    if (skin.geom === "blender" && this.glbTemplates[type]) {
      const clone = this.glbTemplates[type].clone(true);
      clone.traverse((child) => {
        if (child.isMesh) {
          child.material = mat;
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      if (type === "N") clone.rotation.y = owner === "w" ? 0 : Math.PI;
      clone.position.y = baseInfo.yOffset;
      group.add(clone);
      return group;
    }

    // Modern cylinder fallback / skin
    const hMap = { P: 0.52, N: 0.66, B: 0.72, R: 0.64, Q: 0.86, K: 0.96 };
    const h = hMap[type] || 0.6;
    const col = new T.Mesh(new T.CylinderGeometry(0.22, 0.28, h, 24), mat);
    col.position.y = baseInfo.yOffset + h / 2; col.castShadow = true;
    const cap = new T.Mesh(new T.CylinderGeometry(0.23, 0.23, 0.05, 24), new T.MeshStandardMaterial({ color: picked.accent, metalness: 0.5, roughness: 0.3 }));
    cap.position.y = baseInfo.yOffset + h;
    group.add(col, cap);
    return group;
  }

  syncRealBoard(board, selected, legalMoves = []) {
    if (!this.ready) return;
    const T = this.THREE;
    this.bowlGroup.visible = false;
    this.bowlTransitions.clear();
    this.highlightGroup.clear();
    this.pieceGroup.clear();
    this.pieceMeshes.clear();
    this.aimGroup.clear();

    if (selected) {
      const selRing = new T.Mesh(new T.RingGeometry(0.36, 0.47, 28), new T.MeshBasicMaterial({ color: 0xeab308, side: T.DoubleSide }));
      selRing.rotation.x = -Math.PI / 2;
      selRing.position.set(selected[1] - 3.5, 0.02, selected[0] - 3.5);
      this.highlightGroup.add(selRing);
    }
    for (const mv of legalMoves) {
      const [tr, tc] = mv.to;
      const dot = new T.Mesh(
        mv.capture ? new T.RingGeometry(0.32, 0.45, 28) : new T.CircleGeometry(0.16, 20),
        new T.MeshBasicMaterial({ color: mv.capture ? 0xef4444 : 0xeab308, side: T.DoubleSide })
      );
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(tc - 3.5, 0.025, tr - 3.5);
      this.highlightGroup.add(dot);
    }
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const mesh = this.buildStauntonMesh(p[0], p[1]);
        mesh.position.set(c - 3.5, 0, r - 3.5);
        this.pieceGroup.add(mesh);
      }
    }
  }

  syncPhysicsBoard(pieces, dragPreview = null, boardSize = 640) {
    if (!this.ready) return;
    const T = this.THREE;
    this.bowlGroup.visible = true;
    this.highlightGroup.clear();
    this.aimGroup.clear();

    let wSlot = 0, bSlot = 0;
    for (const p of pieces) {
      let mesh = this.pieceMeshes.get(p.id);
      if (!mesh) {
        mesh = this.buildStauntonMesh(p.owner, p.type);
        this.pieceMeshes.set(p.id, mesh);
        this.pieceGroup.add(mesh);
      }
      if (p.state === "ACTIVE_UPRIGHT") {
        this.bowlTransitions.delete(p.id);
        mesh.position.set((p.x / boardSize) * 8 - 4, 0, (p.y / boardSize) * 8 - 4);
        mesh.rotation.set(0, 0, 0);
      } else {
        const slot = p.owner === "w" ? wSlot++ : bSlot++;
        if (!this.bowlTransitions.has(p.id)) {
          const colIdx = slot % 2;
          const rowIdx = Math.floor(slot / 2) % 8;
          const boxX = p.owner === "w" ? -5.95 : 5.95;
          const boxZ = p.owner === "w" ? 1.1 : -1.1;
          const endX = boxX + (colIdx === 0 ? -0.34 : 0.34);
          const endZ = boxZ - 1.75 + rowIdx * 0.50;
          const hx = p.hitDirX || (p.owner === "w" ? -0.7 : 0.7);
          const hy = p.hitDirY || -0.5;
          this.bowlTransitions.set(p.id, {
            startPos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            endPos: { x: endX, y: -0.22, z: endZ },
            slideX: hx * 0.35, slideZ: hy * 0.35, startTime: performance.now(),
            fallRotZ: -hx * 1.45, fallRotX: hy * 1.45
          });
        }
      }
    }

    if (dragPreview) {
      const { piece, curX, curY, aim } = dragPreview;
      const px = (piece.x / boardSize) * 8 - 4, pz = (piece.y / boardSize) * 8 - 4;
      const cx = (curX / boardSize) * 8 - 4, cz = (curY / boardSize) * 8 - 4;
      this.aimGroup.add(new T.Line(
        new T.BufferGeometry().setFromPoints([new T.Vector3(px, 0.12, pz), new T.Vector3(cx, 0.12, cz)]),
        new T.LineBasicMaterial({ color: 0xd6d3d1 })
      ));
      if (aim && aim.valid) {
        const len = 0.65 + aim.power * 2.5;
        const tx = px + aim.dirX * len, tz = pz + aim.dirY * len;
        const col = aim.power > 0.7 ? 0xef4444 : 0x22c55e;
        this.aimGroup.add(new T.Line(
          new T.BufferGeometry().setFromPoints([new T.Vector3(px, 0.16, pz), new T.Vector3(tx, 0.16, tz)]),
          new T.LineBasicMaterial({ color: col })
        ));
        const head = new T.Mesh(new T.SphereGeometry(0.13, 14, 14), new T.MeshBasicMaterial({ color: col }));
        head.position.set(tx, 0.16, tz);
        this.aimGroup.add(head);
      }
    }
  }

  pickBoardCoords(clientX, clientY) {
    if (!this.ready) return null;
    const T = this.THREE;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new T.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new T.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.boardPlane, hit)) return null;
    const c = Math.floor(hit.x + 4), r = Math.floor(hit.z + 4);
    return { worldX: hit.x, worldZ: hit.z, px: ((hit.x + 4) / 8) * 640, py: ((hit.z + 4) / 8) * 640, r: (r >= 0 && r < 8) ? r : -1, c: (c >= 0 && c < 8) ? c : -1 };
  }

  getCanvas() { return this.renderer ? this.renderer.domElement : null; }
  render() { if (this.ready && this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera); }
}
