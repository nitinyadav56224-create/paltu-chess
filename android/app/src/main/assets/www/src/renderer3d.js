import { STUDIO_OPTIONS, DEFAULT_COSMETICS } from "./studio.js";
// PALTU Chess — 3D Renderer v2: Realistic Orbit, Flying-to-Bowl Elimination, Warm Table & 3D Staunton Polish

const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
const ORBIT_CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js";
const GLTF_CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js";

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
    this.pieceMeshes = new Map();
    this.bowlTransitions = new Map(); // id -> { startPos, endPos, startTime, rotZ, rotX }
    this.flipped = false;
    this.ready = false;
    this.boardPlane = null;
    this.highContrast = false;
    this.cosmetics = { ...DEFAULT_COSMETICS };
    this.glbTemplates = {};
    this.autoRotate = false;
    this.floorMesh = null;
    this.outerRimMesh = null;
    this.rafId = null;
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
          console.warn(`GLB ${sym} load fallback:`, err);
        }
      }));
    } catch (e) {
      console.warn("GLTFLoader unavailable, using procedural:", e);
    }
  }

  async init() {
    if (this.ready) return true;
    try {
      this.THREE = await import(THREE_CDN);
    } catch (e) {
      console.warn("Three.js load failed:", e);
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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x1f1a17);
    this.scene.fog = new T.Fog(0x1f1a17, 22, 42);

    this.camera = new T.PerspectiveCamera(46, w / h, 0.1, 100);
    this.camera.position.set(1.0, 10.8, 9.6);
    this.camera.lookAt(0, 0, 0);

    // Realistic studio + warm natural lighting
    this.scene.add(new T.HemisphereLight(0xfff7ed, 0x292524, 0.72));
    const keyLight = new T.DirectionalLight(0xfffbeb, 1.35);
    keyLight.position.set(6, 13, 7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -7.5;
    keyLight.shadow.camera.right = 7.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new T.DirectionalLight(0xbae6fd, 0.45);
    rimLight.position.set(-7, 6, -6);
    this.scene.add(rimLight);

    // OrbitControls with realistic damping & safe polar angles
    try {
      const { OrbitControls } = await import(ORBIT_CDN);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.enablePan = false;
      this.controls.minDistance = 6.2;
      this.controls.maxDistance = 17.5;
      this.controls.minPolarAngle = 0.25;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.14;
      this.controls.target.set(0.65, 0, 0);
      this.controls.update();
    } catch (e) {
      console.warn("OrbitControls failed:", e);
    }

    this.raycaster = new T.Raycaster();
    this.boardPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);

    // Warm tabletop floor beneath board & side bowl
    const floor = this.floorMesh = new T.Mesh(
      new T.CircleGeometry(22, 48),
      new T.MeshStandardMaterial({ color: 0x2a231e, roughness: 0.88, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.36;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Outer classic blue-trimmed folding board frame (like the reference video!)
    const outerRim = this.outerRimMesh = new T.Mesh(
      new T.BoxGeometry(8.9, 0.28, 8.9),
      new T.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.48, metalness: 0.12 })
    );
    outerRim.position.y = -0.21;
    outerRim.receiveShadow = true;
    outerRim.castShadow = true;
    this.scene.add(outerRim);

    const innerRim = new T.Mesh(
      new T.BoxGeometry(8.3, 0.30, 8.3),
      new T.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.55 })
    );
    innerRim.position.y = -0.19;
    innerRim.receiveShadow = true;
    this.scene.add(innerRim);

    // 64 Crisp Tournament Squares
    const sqGeo = new T.BoxGeometry(1, 0.09, 1);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const mat = new T.MeshStandardMaterial({
          color: isLight ? 0xf5f5f4 : 0x1c1917,
          roughness: isLight ? 0.55 : 0.45,
          metalness: 0.05
        });
        const sq = new T.Mesh(sqGeo, mat);
        sq.position.set(c - 3.5, -0.045, r - 3.5);
        sq.receiveShadow = true;
        sq.userData = { r, c, isLight };
        this.scene.add(sq);
        this.squareMeshes.push(sq);
      }
    }

    // 3D Black Side Bowl (where knocked-down pieces land off the board!)
    this.bowlGroup = new T.Group();
    this.bowlGroup.position.set(5.1, -0.35, 0.4);
    const bowlPoints = [
      new T.Vector2(0.0, 0.02),
      new T.Vector2(0.95, 0.04),
      new T.Vector2(1.42, 0.35),
      new T.Vector2(1.65, 0.88),
      new T.Vector2(1.56, 0.90),
      new T.Vector2(1.33, 0.38),
      new T.Vector2(0.90, 0.10),
      new T.Vector2(0.0, 0.08)
    ];
    const bowlMesh = new T.Mesh(
      new T.LatheGeometry(bowlPoints, 32),
      new T.MeshStandardMaterial({ color: 0x141414, roughness: 0.42, metalness: 0.12, side: T.DoubleSide })
    );
    bowlMesh.castShadow = true;
    bowlMesh.receiveShadow = true;
    this.bowlGroup.add(bowlMesh);
    this.scene.add(this.bowlGroup);

    this.highlightGroup = new T.Group();
    this.pieceGroup = new T.Group();
    this.aimGroup = new T.Group();
    this.scene.add(this.highlightGroup, this.pieceGroup, this.aimGroup);

    await this.preloadBlenderModels();
    this.ready = true;
    this.startLoop();
    return true;
  }

  startLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const loop = () => {
      if (!this.ready) return;
      if (this.controls) { this.controls.autoRotate = this.autoRotate; this.controls.autoRotateSpeed = 1.4; this.controls.update(); }

      // Two-stage animation:
      // 1) 0..380ms: Visibly TOPPLE / FALL over in impact direction right on the board!
      // 2) 380..920ms: Automatically lift & fly out off the board into the 3D Side Bowl!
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
          mesh.position.y = 0.24 + (tr.endPos.y - 0.24) * ease + arcY;
          mesh.rotation.z = tr.fallRotZ;
          mesh.rotation.x = tr.fallRotX + 0.35 * ease;
        }
      }

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setOrbitEnabled(enabled) {
    if (this.controls) this.controls.enabled = enabled;
  }

  resetCamera(flipped = false) {
    this.flipped = flipped;
    if (!this.camera) return;
    const zSign = flipped ? -1 : 1;
    this.camera.position.set(1.0 * zSign, 10.8, 9.6 * zSign);
    if (this.controls) {
      this.controls.target.set(0.65, 0, 0);
      this.controls.update();
    } else {
      this.camera.lookAt(0, 0, 0);
    }
  }

  setCameraOrientation(flipped) {
    if (this.flipped !== flipped) this.resetCamera(flipped);
  }


  applyCosmetics(cfg) {
    this.cosmetics = { ...DEFAULT_COSMETICS, ...(cfg || {}) };
    if (!this.ready) return;
    const bt = STUDIO_OPTIONS.boardThemes.find((x) => x.id === this.cosmetics.boardTheme) || STUDIO_OPTIONS.boardThemes[0];
    const env = STUDIO_OPTIONS.environments.find((x) => x.id === this.cosmetics.environment) || STUDIO_OPTIONS.environments[0];
    this.scene.background.setHex(env.bg);
    if (this.scene.fog) this.scene.fog.color.setHex(env.bg);
    if (this.floorMesh) this.floorMesh.material.color.setHex(env.floor);
    if (this.outerRimMesh) this.outerRimMesh.material.color.setHex(bt.rim);
    if (!this.highContrast) {
      for (const sq of this.squareMeshes) {
        sq.material.color.setHex(sq.userData.isLight ? bt.light : bt.dark);
      }
    }
    this.pieceMeshes.clear();
    if (this.pieceGroup) this.pieceGroup.clear();
  }

  setHighContrast(hc) {
    this.highContrast = hc;
    if (!this.ready) return;
    for (const sq of this.squareMeshes) {
      const { isLight } = sq.userData;
      sq.material.color.setHex(hc ? (isLight ? 0xffffff : 0x09090b) : (isLight ? 0xf5f5f4 : 0x1c1917));
    }
  }

  resize() {
    if (!this.ready) return;
    const w = this.container.clientWidth || 380;
    const h = this.container.clientHeight || 380;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  buildStauntonMesh(owner, type) {
    const T = this.THREE;
    const group = new T.Group();
    const colList = STUDIO_OPTIONS.teamColors[owner];
    const colId = owner === "w" ? this.cosmetics.whiteColor : this.cosmetics.blackColor;
    const picked = colList.find((c) => c.id === colId) || colList[0];
    const isRoyal = this.cosmetics.pieceSkin === "royal";
    const mat = new T.MeshStandardMaterial({
      color: picked.hex,
      roughness: isRoyal ? 0.18 : 0.30,
      metalness: isRoyal ? 0.42 : 0.10
    });
    const accentMat = new T.MeshStandardMaterial({
      color: picked.accent,
      roughness: 0.55
    });

    if (this.cosmetics.pieceSkin === "blender" && this.glbTemplates[type]) {
      const clone = this.glbTemplates[type].clone(true);
      clone.traverse((child) => {
        if (child.isMesh) {
          child.material = mat;
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      // Blender Z-up -> Three.js Y-up handled by GLTF exporter; orient Knight facing opponent
      if (type === "N") clone.rotation.y = owner === "w" ? 0 : Math.PI;
      const felt = new T.Mesh(new T.CylinderGeometry(0.365, 0.365, 0.025, 24), accentMat);
      felt.position.y = 0.012;
      group.add(clone, felt);
      return group;
    }

    const base = new T.Mesh(new T.CylinderGeometry(0.30, 0.37, 0.14, 24), mat);
    base.position.y = 0.07; base.castShadow = true; base.receiveShadow = true;
    const felt = new T.Mesh(new T.CylinderGeometry(0.372, 0.372, 0.025, 24), accentMat);
    felt.position.y = 0.012;
    group.add(base, felt);

    if (this.cosmetics.pieceSkin === "modern") {
      const hMap = { P: 0.52, N: 0.66, B: 0.72, R: 0.64, Q: 0.86, K: 0.96 };
      const h = hMap[type] || 0.6;
      const col = new T.Mesh(new T.CylinderGeometry(0.22, 0.28, h, 24), mat);
      col.position.y = 0.14 + h / 2; col.castShadow = true;
      const cap = new T.Mesh(new T.CylinderGeometry(0.23, 0.23, 0.05, 24), accentMat);
      cap.position.y = 0.14 + h;
      group.add(col, cap);
      return group;
    }

    if (type === "P") {
      const body = new T.Mesh(new T.CylinderGeometry(0.13, 0.25, 0.44, 20), mat);
      body.position.y = 0.36; body.castShadow = true;
      const collar = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.04, 18), mat);
      collar.position.y = 0.56;
      const head = new T.Mesh(new T.SphereGeometry(0.165, 18, 14), mat);
      head.position.y = 0.68; head.castShadow = true;
      group.add(body, collar, head);
    } else if (type === "R") {
      const tower = new T.Mesh(new T.CylinderGeometry(0.21, 0.26, 0.58, 20), mat);
      tower.position.y = 0.43; tower.castShadow = true;
      const crown = new T.Mesh(new T.CylinderGeometry(0.25, 0.22, 0.15, 12), mat);
      crown.position.y = 0.77; crown.castShadow = true;
      group.add(tower, crown);
    } else if (type === "N") {
      const neck = new T.Mesh(new T.BoxGeometry(0.24, 0.48, 0.30), mat);
      neck.position.set(0, 0.38, 0.02); neck.rotation.x = -0.18; neck.castShadow = true;
      const snout = new T.Mesh(new T.BoxGeometry(0.19, 0.19, 0.36), mat);
      snout.position.set(0, 0.62, owner === "w" ? -0.10 : 0.10);
      snout.rotation.x = owner === "w" ? 0.3 : -0.3; snout.castShadow = true;
      group.add(neck, snout);
    } else if (type === "B") {
      const body = new T.Mesh(new T.CylinderGeometry(0.12, 0.25, 0.60, 20), mat);
      body.position.y = 0.44; body.castShadow = true;
      const mitre = new T.Mesh(new T.ConeGeometry(0.18, 0.32, 20), mat);
      mitre.position.y = 0.85; mitre.castShadow = true;
      const tip = new T.Mesh(new T.SphereGeometry(0.06, 12, 12), mat);
      tip.position.y = 1.03;
      group.add(body, mitre, tip);
    } else if (type === "Q") {
      const body = new T.Mesh(new T.CylinderGeometry(0.14, 0.28, 0.74, 22), mat);
      body.position.y = 0.51; body.castShadow = true;
      const crown = new T.Mesh(new T.TorusGeometry(0.17, 0.045, 10, 20), mat);
      crown.rotation.x = Math.PI / 2; crown.position.y = 0.89;
      const orb = new T.Mesh(new T.SphereGeometry(0.12, 16, 14), mat);
      orb.position.y = 0.98; orb.castShadow = true;
      group.add(body, crown, orb);
    } else if (type === "K") {
      const body = new T.Mesh(new T.CylinderGeometry(0.16, 0.30, 0.82, 22), mat);
      body.position.y = 0.55; body.castShadow = true;
      const crossV = new T.Mesh(new T.BoxGeometry(0.08, 0.26, 0.08), mat);
      crossV.position.y = 1.08; crossV.castShadow = true;
      const crossH = new T.Mesh(new T.BoxGeometry(0.22, 0.08, 0.08), mat);
      crossH.position.y = 1.11; crossH.castShadow = true;
      group.add(body, crossV, crossH);
    }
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
      const selRing = new T.Mesh(
        new T.RingGeometry(0.36, 0.47, 28),
        new T.MeshBasicMaterial({ color: 0xeab308, side: T.DoubleSide })
      );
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

    let bowlSlot = 0;
    for (const p of pieces) {
      let mesh = this.pieceMeshes.get(p.id);
      if (!mesh) {
        mesh = this.buildStauntonMesh(p.owner, p.type);
        this.pieceMeshes.set(p.id, mesh);
        this.pieceGroup.add(mesh);
      }

      if (p.state === "ACTIVE_UPRIGHT") {
        // Restored/Revived or active upright on board
        this.bowlTransitions.delete(p.id);
        const wx = (p.x / boardSize) * 8 - 4;
        const wz = (p.y / boardSize) * 8 - 4;
        mesh.position.set(wx, 0, wz);
        mesh.rotation.set(0, 0, 0);
      } else {
        // Knocked down or edge-eliminated -> flies OFF the board cleanly into the 3D Black Side Bowl!
        if (!this.bowlTransitions.has(p.id)) {
          const angle = bowlSlot * 2.1;
          const rad = 0.25 + (bowlSlot % 5) * 0.14;
          const hx = p.hitDirX || 0.7;
          const hy = p.hitDirY || -0.7;
          const endPos = {
            x: 5.1 + Math.cos(angle) * rad,
            y: -0.14 + Math.floor(bowlSlot / 6) * 0.12,
            z: 0.4 + Math.sin(angle) * rad
          };
          this.bowlTransitions.set(p.id, {
            startPos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            endPos,
            slideX: hx * 0.38,
            slideZ: hy * 0.38,
            startTime: performance.now(),
            fallRotZ: -hx * 1.48,
            fallRotX: hy * 1.48
          });
        }
        bowlSlot++;
      }
    }

    if (dragPreview) {
      const { piece, curX, curY, aim } = dragPreview;
      const px = (piece.x / boardSize) * 8 - 4;
      const pz = (piece.y / boardSize) * 8 - 4;
      const cx = (curX / boardSize) * 8 - 4;
      const cz = (curY / boardSize) * 8 - 4;

      const pullLine = new T.Line(
        new T.BufferGeometry().setFromPoints([new T.Vector3(px, 0.12, pz), new T.Vector3(cx, 0.12, cz)]),
        new T.LineBasicMaterial({ color: 0xd6d3d1 })
      );
      this.aimGroup.add(pullLine);

      if (aim && aim.valid) {
        const len = 0.65 + aim.power * 2.5;
        const tx = px + aim.dirX * len;
        const tz = pz + aim.dirY * len;
        const col = aim.power > 0.7 ? 0xef4444 : 0x22c55e;
        const aimLine = new T.Line(
          new T.BufferGeometry().setFromPoints([new T.Vector3(px, 0.16, pz), new T.Vector3(tx, 0.16, tz)]),
          new T.LineBasicMaterial({ color: col })
        );
        const head = new T.Mesh(new T.SphereGeometry(0.13, 14, 14), new T.MeshBasicMaterial({ color: col }));
        head.position.set(tx, 0.16, tz);
        this.aimGroup.add(aimLine, head);
      }
    }
  }

  pickBoardCoords(clientX, clientY) {
    if (!this.ready) return null;
    const T = this.THREE;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new T.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE_VecOrRay(this.raycaster, this.boardPlane, T);
    if (!hit) return null;
    const c = Math.floor(hit.x + 4);
    const r = Math.floor(hit.z + 4);
    return {
      worldX: hit.x,
      worldZ: hit.z,
      px: ((hit.x + 4) / 8) * 640,
      py: ((hit.z + 4) / 8) * 640,
      r: (r >= 0 && r < 8) ? r : -1,
      c: (c >= 0 && c < 8) ? c : -1
    };
  }

  getCanvas() {
    return this.renderer ? this.renderer.domElement : null;
  }

  render() {
    if (this.ready && this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

function THREE_VecOrRay(raycaster, plane, T) {
  const hit = new T.Vector3();
  return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
}
