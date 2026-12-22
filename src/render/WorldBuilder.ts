import * as THREE from 'three';
import {
  FIELD_RADIUS,
  TERRAIN_SIZE,
  WORLD_OBSTACLES,
  getTerrainHeight,
} from '../game/terrain';
import type { AssetLoader } from './AssetLoader';

export interface BuiltWorld {
  update: (time: number, dt: number, elapsed?: number, hasBoss?: boolean) => void;
}

export function buildWorld(scene: THREE.Scene, assets: AssetLoader): BuiltWorld {
  // 空・霧（エルデンリングのリムグレイブ夕暮れ〜灰金色の空気感）
  const fogColor = new THREE.Color(0x161410);
  scene.background = new THREE.Color(0x101114);
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0105);

  // ライティング（3Dプレイヤー背面鎧・マントの輪郭と鉄光沢が美しく浮かぶバランス）
  const hemi = new THREE.HemisphereLight(0x9fb0c4, 0x3b3124, 1.32);
  scene.add(hemi);

  const erdtreeDir = new THREE.DirectionalLight(0xffd68e, 1.9);
  erdtreeDir.position.set(22, 58, -110);
  scene.add(erdtreeDir);

  const rimLight = new THREE.DirectionalLight(0xaec0d8, 1.15);
  rimLight.position.set(-28, 30, 62);
  scene.add(rimLight);

  const backFill = new THREE.DirectionalLight(0xc8ab78, 0.72);
  backFill.position.set(32, 18, 48);
  scene.add(backFill);

  // 起伏のある荒野地形
  const groundTex = assets.getTexture('ground_tile');
  groundTex.repeat.set(22, 22);

  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dist = Math.hypot(x, z);
    const edgeDark = Math.max(0.32, 1.0 - Math.max(0, dist - 55) / 48);
    // 参道付近はほんのり石畳の明るいトーン
    const onPath = Math.abs(x) < 6.5 && z < 8 && z > -78 ? 1.12 : 1.0;
    const tone = Math.min(1.0, edgeDark * onPath);
    colors[i * 3] = 0.88 * tone;
    colors[i * 3 + 1] = 0.84 * tone;
    colors[i * 3 + 2] = 0.72 * tone;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.05,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  scene.add(terrain);

  // 廃墟の石柱・壁・祝福の祭壇
  const stoneTex = assets.getTexture('stone_tile');
  stoneTex.repeat.set(2, 3);
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0xa69f90,
    roughness: 0.9,
    metalness: 0.08,
  });

  let graceFlame: THREE.Sprite | null = null;
  let graceLight: THREE.PointLight | null = null;

  for (const obs of WORLD_OBSTACLES) {
    const baseY = getTerrainHeight(obs.x, obs.z);
    if (obs.kind === 'grace_altar') {
      const altarGroup = new THREE.Group();
      altarGroup.position.set(obs.x, baseY, obs.z);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.75, 0.55, 8),
        stoneMat
      );
      base.position.y = 0.27;
      altarGroup.add(base);

      const graceMat = new THREE.SpriteMaterial({
        map: assets.getTexture('obj_grace'),
        transparent: true,
        depthWrite: false,
      });
      graceFlame = new THREE.Sprite(graceMat);
      graceFlame.scale.set(2.6, 3.1, 1);
      graceFlame.position.y = 1.85;
      altarGroup.add(graceFlame);

      graceLight = new THREE.PointLight(0xffcb6b, 6.5, 22, 1.5);
      graceLight.position.y = 2.4;
      altarGroup.add(graceLight);

      scene.add(altarGroup);
    } else if (obs.kind === 'pillar') {
      const group = new THREE.Group();
      group.position.set(obs.x, baseY, obs.z);
      group.rotation.y = obs.rotation;

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(obs.radius * 2.1, 0.85, obs.radius * 2.1),
        stoneMat
      );
      plinth.position.y = 0.35;
      group.add(plinth);

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(obs.radius * 0.72, obs.radius * 0.86, obs.height, 8),
        stoneMat
      );
      shaft.position.y = obs.height * 0.5 + 0.55;
      group.add(shaft);

      scene.add(group);
    } else if (obs.kind === 'ruin_wall') {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(obs.radius * 2.4, obs.height, obs.radius * 0.9),
        stoneMat
      );
      wall.position.set(obs.x, baseY + obs.height * 0.45, obs.z);
      wall.rotation.y = obs.rotation;
      scene.add(wall);
    } else {
      // broken_arch
      const group = new THREE.Group();
      group.position.set(obs.x, baseY, obs.z);
      group.rotation.y = obs.rotation;
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, obs.height, 1.1), stoneMat);
      pL.position.set(-1.35, obs.height * 0.45, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(1.1, obs.height * 0.78, 1.1), stoneMat);
      pR.position.set(1.35, obs.height * 0.36, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 1.25), stoneMat);
      top.position.set(-0.2, obs.height * 0.88, 0);
      top.rotation.z = -0.14;
      group.add(pL, pR, top);
      scene.add(group);
    }
  }

  // 外縁の黄金の霧の壁（エルデンリングのボス霧風）
  const fogWallMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 28.0 + uTime * 0.65) * 0.5 + 0.5;
        float wave2 = sin(vUv.x * 54.0 - uTime * 0.9 + vUv.y * 6.0) * 0.5 + 0.5;
        float vertical = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        float alpha = vertical * (0.24 + 0.16 * wave + 0.1 * wave2);
        vec3 col = mix(vec3(0.48, 0.36, 0.15), vec3(0.95, 0.78, 0.36), wave * 0.6 + wave2 * 0.4);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const fogWall = new THREE.Mesh(
    new THREE.CylinderGeometry(FIELD_RADIUS + 1.2, FIELD_RADIUS + 1.2, 22, 72, 1, true),
    fogWallMat
  );
  fogWall.position.y = 8.5;
  scene.add(fogWall);

  // 遠景にそびえ立つ巨大な黄金樹
  const erdtreeTex = assets.getTexture('erdtree_backdrop');
  const erdtreeMat = new THREE.MeshBasicMaterial({
    map: erdtreeTex,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.92,
  });
  const erdtreePlane = new THREE.Mesh(new THREE.PlaneGeometry(148, 148), erdtreeMat);
  erdtreePlane.position.set(0, 62, -162);
  scene.add(erdtreePlane);

  // 黄金樹の光の柱（遠景ランドマークの立体感補強）
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const glowBeam = new THREE.Mesh(new THREE.CylinderGeometry(16, 4.5, 150, 16, 1, true), glowMat);
  glowBeam.position.set(0, 72, -164);
  scene.add(glowBeam);

  // 舞い散る黄金の落ち葉パーティクル
  const leafCount = 340;
  const leafPositions = new Float32Array(leafCount * 3);
  const leafPhases = new Float32Array(leafCount);
  for (let i = 0; i < leafCount; i++) {
    leafPositions[i * 3] = (Math.random() - 0.5) * 150;
    leafPositions[i * 3 + 1] = Math.random() * 24 + 1;
    leafPositions[i * 3 + 2] = (Math.random() - 0.5) * 150;
    leafPhases[i] = Math.random() * Math.PI * 2;
  }
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPositions, 3));
  const leafMat = new THREE.PointsMaterial({
    color: 0xf0c970,
    size: 0.42,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leaves = new THREE.Points(leafGeo, leafMat);
  scene.add(leaves);

  const fogEarly = new THREE.Color(0x161410);
  const fogMid = new THREE.Color(0x211810);
  const fogLate = new THREE.Color(0x261111);
  const skyEarly = new THREE.Color(0x101114);
  const skyMid = new THREE.Color(0x1b140f);
  const skyLate = new THREE.Color(0x220e0f);
  const leafEarly = new THREE.Color(0xf0c970);
  const leafLate = new THREE.Color(0xff9c5a);
  const bgTmp = new THREE.Color();
  const fogTmp = new THREE.Color();

  return {
    update(time: number, dt: number, elapsed = 0, hasBoss = false) {
      fogWallMat.uniforms.uTime.value = time;

      // 経過時間に応じた空・霧・黄金樹のドラマチックな変化
      if (elapsed < 240) {
        const t = elapsed / 240;
        bgTmp.lerpColors(skyEarly, skyMid, t);
        fogTmp.lerpColors(fogEarly, fogMid, t);
      } else {
        const t = Math.min(1, (elapsed - 240) / 360);
        bgTmp.lerpColors(skyMid, skyLate, t);
        fogTmp.lerpColors(fogMid, fogLate, t);
      }
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(bgTmp);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(fogTmp);
      }

      if (graceFlame && graceLight) {
        graceFlame.scale.set(
          2.55 + Math.sin(time * 4.2) * 0.14,
          3.05 + Math.sin(time * 5.1) * 0.18,
          1
        );
        graceLight.intensity = 6.2 + Math.sin(time * 6.0) * 1.1;
      }

      erdtreeMat.opacity = hasBoss
        ? 0.98 + Math.sin(time * 3.0) * 0.04
        : 0.86 + Math.sin(time * 0.7) * 0.06;
      glowMat.opacity = hasBoss ? 0.22 + Math.sin(time * 2.5) * 0.05 : 0.12;
      leafMat.color.lerpColors(leafEarly, leafLate, hasBoss ? 0.2 : Math.min(1, elapsed / 600));

      const speedMult = hasBoss ? 1.85 : 1 + Math.min(0.8, elapsed / 600);
      const attr = leafGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < leafCount; i++) {
        let x = attr.getX(i) + Math.sin(time * 0.6 + leafPhases[i]) * 1.3 * speedMult * dt;
        let y = attr.getY(i) - (0.65 + (i % 5) * 0.12) * speedMult * dt;
        let z = attr.getZ(i) + 0.55 * speedMult * dt;
        if (y < 0.4) {
          y = 22 + Math.random() * 5;
          x = (Math.random() - 0.5) * 140;
          z = (Math.random() - 0.5) * 140;
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    },
  };
}
