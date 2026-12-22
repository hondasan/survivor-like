import * as THREE from 'three';

const TEXTURE_KEYS = [
  'player_vagabond',
  'player_astrologer',
  'player_prophet',
  'enemy_hollow',
  'enemy_rot_hound',
  'enemy_soldier',
  'enemy_omen',
  'enemy_monk',
  'enemy_wraith',
  'boss_crucible',
  'boss_scion',
  'boss_godskin',
  'boss_demigod',
  'enemy_scarab',
  'obj_chest',
  'obj_grace',
  'obj_pot',
  'ground_tile',
  'stone_tile',
  'erdtree_backdrop',
] as const;

function createFallbackTexture(label: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  if (label === 'ground_tile') {
    ctx.fillStyle = '#25261e';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#2e3026';
    for (let i = 0; i < 16; i++) {
      ctx.fillRect((i * 29) % 128, (i * 47) % 128, 22, 22);
    }
  } else if (label === 'stone_tile') {
    ctx.fillStyle = '#4a4740';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#2f2d28';
    ctx.strokeRect(4, 4, 56, 56);
    ctx.strokeRect(68, 68, 56, 56);
  } else if (label === 'erdtree_backdrop') {
    const grad = ctx.createRadialGradient(64, 56, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255, 224, 130, 0.95)');
    grad.addColorStop(0.5, 'rgba(200, 155, 65, 0.45)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  } else {
    ctx.fillStyle = label.startsWith('boss_') ? '#994b3b' : label.startsWith('player_') ? '#c8a96e' : '#7b746a';
    ctx.beginPath();
    ctx.arc(64, 42, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(42, 62, 44, 54);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AssetLoader {
  private textures = new Map<string, THREE.Texture>();
  private aspectRatios = new Map<string, number>();

  async loadAll(onProgress?: (ratio: number) => void): Promise<void> {
    const loader = new THREE.TextureLoader();
    let loaded = 0;
    const total = TEXTURE_KEYS.length;

    await Promise.all(
      TEXTURE_KEYS.map(
        (key) =>
          new Promise<void>((resolve) => {
            const url = `./assets/${key}.webp`;
            loader.load(
              url,
              (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                if (key === 'ground_tile' || key === 'stone_tile') {
                  tex.wrapS = THREE.RepeatWrapping;
                  tex.wrapT = THREE.RepeatWrapping;
                } else {
                  tex.wrapS = THREE.ClampToEdgeWrapping;
                  tex.wrapT = THREE.ClampToEdgeWrapping;
                }
                const img = tex.image as HTMLImageElement | undefined;
                if (img && img.width > 0 && img.height > 0) {
                  this.aspectRatios.set(key, img.width / img.height);
                } else {
                  this.aspectRatios.set(key, 1);
                }
                this.textures.set(key, tex);
                loaded++;
                onProgress?.(loaded / total);
                resolve();
              },
              undefined,
              () => {
                const fallback = createFallbackTexture(key);
                this.textures.set(key, fallback);
                this.aspectRatios.set(key, 1);
                loaded++;
                onProgress?.(loaded / total);
                resolve();
              }
            );
          })
      )
    );
  }

  getTexture(key: string): THREE.Texture {
    const found = this.textures.get(key);
    if (found) return found;
    const fb = createFallbackTexture(key);
    this.textures.set(key, fb);
    return fb;
  }

  getAspectRatio(key: string): number {
    return this.aspectRatios.get(key) ?? 0.72;
  }
}
