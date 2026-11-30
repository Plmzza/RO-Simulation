// Character sprite for the equipment window: draws the job with the worn headgears / garment,
// using the renderer and data in ../costume (loaded only when this is first used).
const BASE = '../costume';
let ready = null;          // Promise<{ loader, composer, views, hair }>
let seq = 0;

function init() {
  if (ready) return ready;
  const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); });
  ready = Promise.all([
    import(`${BASE}/src/index.js`),
    json(`${BASE}/resolver.json`),
    json(`${BASE}/manifest.json`).catch(() => null),
    json('../data/views.json'),
    json(`${BASE}/sim-data.json`).then((d) => d.hair).catch(() => ({})),
  ]).then(([m, res, man, views, hair]) => {
    const resolver = new m.ResourceResolver(res, BASE);
    if (man) resolver.setManifest(man);
    return {
      loader: new m.AssetLoader(resolver),
      composer: new m.CharacterComposer({ canvasWidth: 240, canvasHeight: 240, originX: 120, originY: 190 }),   // drawn big, then cropped + centred
      views, hair, jobs: res.jobs || {},
    };
  });
  ready.catch((e) => console.warn('sprite renderer unavailable:', e));
  return ready;
}

/** hair styles for a gender: [[style, [[palette, '#rgb'], …]], …] */
export async function hairStyles(gender) {
  try { return (await init()).hair[String(gender)] || []; } catch { return []; }
}

/** gender a job's sprite only exists for (Bard / Dancer lines etc.): 1 male, 0 female, -1 both */
export async function genderLock(jobId) {
  try { const l = (await init()).jobs[String(jobId)]?.gender_lock; return l === 0 || l === 1 ? l : -1; } catch { return -1; }
}

/** draw `src` into `canvas` with the opaque pixels centred (scaled down only if they do not fit) */
function blitCentred(src, canvas) {
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return false;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, pad = 2;
  const k = Math.min(1, (canvas.width - 2 * pad) / bw, (canvas.height - 2 * pad) / bh);
  const dw = Math.round(bw * k), dh = Math.round(bh * k);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, x0, y0, bw, bh, Math.floor((canvas.width - dw) / 2), Math.floor((canvas.height - dh) / 2), dw, dh);
  return true;
}

/** view ids of what is worn: costume slots take priority over the normal ones */
function viewsOf(worn, views) {
  const v = (id) => (id && views[id]) || 0;
  return {
    headgear: [v(worn.costumeTop) || v(worn.headTop), v(worn.costumeMid) || v(worn.headMid), v(worn.costumeLow) || v(worn.headLow)],
    garment: v(worn.costumeGarment) || v(worn.garment),
  };
}

/**
 * Draw into `canvas`. `worn` = slot → item id; `look` = { gender, hair, color }.
 * Calls onDone(true) once drawn, onDone(false) when the renderer or the job sprite is missing.
 */
export async function drawCharacter(canvas, jobId, worn, look, onDone) {
  const my = ++seq;
  try {
    const { loader, composer, views, jobs } = await init();
    const lock = jobs[String(jobId)]?.gender_lock;
    if (lock === 0 || lock === 1) look = { ...look, gender: lock };
    const { headgear, garment } = viewsOf(worn, views);
    const char = await loader.loadCharacter({
      job: jobId, gender: look.gender, outfit: 0, head: look.hair, headPalette: look.color, bodyPalette: -1,
      headdir: 0, headgear, garment, mount: 0, mado: 0, action: 0, enableShadow: false,
    });
    if (my !== seq || !canvas.isConnected) return;
    if (!char.body) { onDone?.(false); return; }          // no body sprite for this job (e.g. Hyper Novice): keep the job picture
    if (canvas.width !== 100 || canvas.height !== 130) { canvas.width = 100; canvas.height = 130; }
    const big = document.createElement('canvas');
    composer.renderCharacter(big, char, 0, 0, 0);
    onDone?.(blitCentred(big, canvas));
  } catch (e) {
    if (my === seq) { console.warn('sprite:', e); onDone?.(false); }
  }
}
