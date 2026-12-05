// PALTU Chess — 3D Renderer (Three.js procedural Staunton pieces + 3D topple + raycasting + recording)
// Gracefully reports unavailable if WebGL fails so 2D fallback activates automatically.

const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

export class Paltu3DRenderer {
  constructor(container) {
    this.container = container;
    this.THREE = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.raycaster = null;
    this.squareMeshes = [];
    this.highlightGroup = null;
    this.pieceGroup = null;
    this.aimGroup = null;
    this.pieceMeshes = new Map();
    this.flipped = false;
    this.ready = false;
    this.boardPlane = null;
    this.highContrast = false;
  }

  async init() {
    if (this.ready) return true;
    try {
      this.THREE = await import(THREE_CDN);
    } catch (e) {
      console.warn("Three.js CDN load failed, falling back to 2D:", e);
      return false;
    }
    const T = this.THREE;
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 360;

    try {
      this.renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    } catch {
      return false;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x241f1c);

    this.camera = new T.PerspectiveCamera(42, w / h, 0.1, 100);
    this.setCameraOrientation(false);

    const amb = new T.AmbientLight(0xffffff, 0.65);
    this.scene.add(amb);
    const dir = new T.DirectionalLight(0xfffbeb, 1.15);
    dir.position.set(5, 11, 6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    this.scene.add(dir);
    const rim = new T.DirectionalLight(0x38bdf8, 0.45);
    rim.position.set(-6, 5, -6);
    this.scene.add(rim);

    this.raycaster = new T.Raycaster();
    this.boardPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);

    // Outer wooden/slate board frame
    const frameGeo = new T.BoxGeometry(8.6, 0.36, 8.6);
    const frameMat = new T.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55, metalness: 0.15 });
    const frame = new T.Mesh(frameGeo, frameMat);
    frame.position.y = -0.22;
    frame.receiveShadow = true;
    this.scene.add(frame);

    // 64 Squares (world coords: x in [-4, 4], z in [-4, 4], square center at c-3.5, r-3.5)
    const sqGeo = new T.BoxGeometry(1, 0.08, 1);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const mat = new T.MeshStandardMaterial({
          color: isLight ? 0xf5f5f4 : 0x1c1917,
          roughness: 0.6
        });
        const sq = new T.Mesh(sqGeo, mat);
        sq.position.set(c - 3.5, -0.04, r - 3.5);
        sq.receiveShadow = true;
        sq.userData = { r, c, isLight };
        this.scene.add(sq);
        this.squareMeshes.push(sq);
      }
    }

    this.highlightGroup = new T.Group();
    this.pieceGroup = new T.Group();
    this.aimGroup = new T.Group();
    this.scene.add(this.highlightGroup, this.pieceGroup, this.aimGroup);

    this.ready = true;
    return true;
  }

  setHighContrast(hc) {
    this.highContrast = hc;
    if (!this.ready) return;
    for (const sq of this.squareMeshes) {
      const { isLight } = sq.userData;
      sq.material.color.setHex(hc ? (isLight ? 0xffffff : 0x18181b) : (isLight ? 0xf5f5f4 : 0x1c1917));
    }
    this.render();
  }

  setCameraOrientation(flipped) {
    this.flipped = flipped;
    if (!this.camera) return;
    const zSign = flipped ? -1 : 1;
    this.camera.position.set(0, 9.2, zSign * 7.6);
    this.camera.lookAt(0, 0, 0);
    if (this.ready) this.render();
  }

  resize() {
    if (!this.ready) return;
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 360;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.render();
  }

  buildStauntonMesh(owner, type) {
    const T = this.THREE;
    const group = new T.Group();
    const mat = new T.MeshStandardMaterial({
      color: owner === "w" ? 0xfef3c7 : 0x18181b,
      roughness: owner === "w" ? 0.32 : 0.38,
      metalness: owner === "w" ? 0.08 : 0.22
    });
    const accentMat = new T.MeshStandardMaterial({
      color: owner === "w" ? 0x38bdf8 : 0xf97316,
      roughness: 0.35,
      metalness: 0.4
    });

    // Base plinth
    const base = new T.Mesh(new T.CylinderGeometry(0.32, 0.37, 0.14, 20), mat);
    base.position.y = 0.07;
    base.castShadow = true;
    group.add(base);

    const ring = new T.Mesh(new T.CylinderGeometry(0.35, 0.36, 0.04, 20), accentMat);
    ring.position.y = 0.02;
    group.add(ring);

    if (type === "P") {
      const body = new T.Mesh(new T.CylinderGeometry(0.14, 0.26, 0.42, 16), mat);
      body.position.y = 0.35; body.castShadow = true;
      const head = new T.Mesh(new T.SphereGeometry(0.17, 16, 12), mat);
      head.position.y = 0.62; head.castShadow = true;
      group.add(body, head);
    } else if (type === "R") {
      const tower = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 0.56, 16), mat);
      tower.position.y = 0.42; tower.castShadow = true;
      const crown = new T.Mesh(new T.CylinderGeometry(0.26, 0.23, 0.14, 8), mat);
      crown.position.y = 0.75; crown.castShadow = true;
      group.add(tower, crown);
    } else if (type === "N") {
      const neck = new T.Mesh(new T.BoxGeometry(0.24, 0.48, 0.32), mat);
      neck.position.set(0, 0.38, 0.02); neck.rotation.x = -0.2; neck.castShadow = true;
      const snout = new T.Mesh(new T.BoxGeometry(0.2, 0.2, 0.36), mat);
      snout.position.set(0, 0.62, (owner === "w" ? -0.1 : 0.1));
      snout.rotation.x = owner === "w" ? 0.3 : -0.3; snout.castShadow = true;
      group.add(neck, snout);
    } else if (type === "B") {
      const body = new T.Mesh(new T.CylinderGeometry(0.13, 0.25, 0.58, 16), mat);
      body.position.y = 0.43; body.castShadow = true;
      const mitre = new T.Mesh(new T.ConeGeometry(0.18, 0.32, 16), mat);
      mitre.position.y = 0.84; mitre.castShadow = true;
      const tip = new T.Mesh(new T.SphereGeometry(0.06, 10, 10), accentMat);
      tip.position.y = 1.02;
      group.add(body, mitre, tip);
    } else if (type === "Q") {
      const body = new T.Mesh(new T.CylinderGeometry(0.15, 0.28, 0.72, 18), mat);
      body.position.y = 0.50; body.castShadow = true;
      const crown = new T.Mesh(new T.TorusGeometry(0.18, 0.045, 8, 18), accentMat);
      crown.rotation.x = Math.PI / 2; crown.position.y = 0.88;
      const orb = new T.Mesh(new T.SphereGeometry(0.12, 14, 12), mat);
      orb.position.y = 0.96; orb.castShadow = true;
      group.add(body, crown, orb);
    } else if (type === "K") {
      const body = new T.Mesh(new T.CylinderGeometry(0.17, 0.30, 0.80, 18), mat);
      body.position.y = 0.54; body.castShadow = true;
      const crossV = new T.Mesh(new T.BoxGeometry(0.08, 0.26, 0.08), accentMat);
      crossV.position.y = 1.06;
      const crossH = new T.Mesh(new T.BoxGeometry(0.22, 0.08, 0.08), accentMat);
      crossH.position.y = 1.09;
      group.add(body, crossV, crossH);
    }
    return group;
  }

  syncRealBoard(board, selected, legalMoves = []) {
    if (!this.ready) return;
    const T = this.THREE;
    this.highlightGroup.clear();
    this.pieceGroup.clear();
    this.aimGroup.clear();

    if (selected) {
      const selRing = new T.Mesh(
        new T.RingGeometry(0.36, 0.47, 24),
        new T.MeshBasicMaterial({ color: 0xeab308, side: T.DoubleSide })
      );
      selRing.rotation.x = -Math.PI / 2;
      selRing.position.set(selected[1] - 3.5, 0.02, selected[0] - 3.5);
      this.highlightGroup.add(selRing);
    }

    for (const mv of legalMoves) {
      const [tr, tc] = mv.to;
      const dot = new T.Mesh(
        mv.capture ? new T.RingGeometry(0.32, 0.44, 24) : new T.CircleGeometry(0.16, 18),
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
    this.render();
  }

  syncPhysicsBoard(pieces, dragPreview = null, boardSize = 640) {
    if (!this.ready) return;
    const T = this.THREE;
    this.highlightGroup.clear();
    this.aimGroup.clear();

    const activeIds = new Set();
    for (const p of pieces) {
      if (p.state === "ELIMINATED_EDGE") continue;
      activeIds.add(p.id);
      let mesh = this.pieceMeshes.get(p.id);
      if (!mesh) {
        mesh = this.buildStauntonMesh(p.owner, p.type);
        this.pieceMeshes.set(p.id, mesh);
        this.pieceGroup.add(mesh);
      }
      const wx = (p.x / boardSize) * 8 - 4;
      const wz = (p.y / boardSize) * 8 - 4;
      mesh.position.set(wx, p.state === "ELIMINATED_FALLEN" ? 0.22 : 0, wz);
      mesh.rotation.set(0, 0, 0);
      if (p.state === "ELIMINATED_FALLEN") {
        // Real 3D topple onto side!
        const angle = (p.tiltDeg || 82) * (Math.PI / 180);
        mesh.rotation.z = (p.originalCol % 2 === 0 ? 1 : -1) * angle;
        mesh.rotation.x = 0.25;
      }
    }

    for (const [id, mesh] of this.pieceMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.pieceGroup.remove(mesh);
        this.pieceMeshes.delete(id);
      }
    }

    if (dragPreview) {
      const { piece, curX, curY, aim } = dragPreview;
      const px = (piece.x / boardSize) * 8 - 4;
      const pz = (piece.y / boardSize) * 8 - 4;
      const cx = (curX / boardSize) * 8 - 4;
      const cz = (curY / boardSize) * 8 - 4;

      const pullPts = [new T.Vector3(px, 0.12, pz), new T.Vector3(cx, 0.12, cz)];
      const pullLine = new T.Line(
        new T.BufferGeometry().setFromPoints(pullPts),
        new T.LineBasicMaterial({ color: 0x94a3b8 })
      );
      this.aimGroup.add(pullLine);

      if (aim && aim.valid) {
        const len = 0.6 + aim.power * 2.4;
        const tx = px + aim.dirX * len;
        const tz = pz + aim.dirY * len;
        const col = aim.power > 0.7 ? 0xef4444 : 0x22c55e;
        const aimLine = new T.Line(
          new T.BufferGeometry().setFromPoints([new T.Vector3(px, 0.16, pz), new T.Vector3(tx, 0.16, tz)]),
          new T.LineBasicMaterial({ color: col })
        );
        const head = new T.Mesh(new T.SphereGeometry(0.12, 12, 12), new T.MeshBasicMaterial({ color: col }));
        head.position.set(tx, 0.16, tz);
        this.aimGroup.add(aimLine, head);
      }
    }
    this.render();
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
    const hit = new T.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.boardPlane, hit)) return null;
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
