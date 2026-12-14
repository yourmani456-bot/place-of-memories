const { getAccessToken, listFolderItems } = require('./_gdrive');

// 15 Personal Galleries x 25 Photos = 375 Framed Photographs across Floors 1-3
const FOLDER_MAP = [
  // Floor 1 (Ground Rotunda)
  { key: '01_signature',    gal: 'signature-hall', start: 1,   end: 25  },
  { key: '02_childhood',    gal: 'childhood',      start: 26,  end: 50  },
  { key: '03_friends',      gal: 'friends',        start: 51,  end: 75  },
  { key: '04_travel',       gal: 'travel',         start: 76,  end: 100 },
  { key: '05_family',       gal: 'family',         start: 101, end: 125 },
  // Floor 2 (Horizon Level)
  { key: '06_grand_cinema', gal: 'grand-cinema',   start: 126, end: 150 },
  { key: '07_adventures',   gal: 'adventures',     start: 151, end: 175 },
  { key: '08_portraits',    gal: 'portraits',      start: 176, end: 200 },
  { key: '09_celebrations', gal: 'celebrations',   start: 201, end: 225 },
  { key: '10_nightlife',    gal: 'nightlife',      start: 226, end: 250 },
  // Floor 3 (Skyline Level)
  { key: '11_sky_gallery',  gal: 'sky-gallery',    start: 251, end: 275 },
  { key: '12_milestones',   gal: 'milestones',     start: 276, end: 300 },
  { key: '13_nature',       gal: 'nature',         start: 301, end: 325 },
  { key: '14_campus',       gal: 'campus-days',    start: 326, end: 350 },
  { key: '15_favorites',    gal: 'favorites',      start: 351, end: 375 }
];

let warmManifestCache = null;
let warmManifestExpiry = 0;

async function buildManifest(rootId) {
  const now = Date.now();
  if (warmManifestCache && now < warmManifestExpiry) return warmManifestCache;

  const token = await getAccessToken();
  const topFolders = await listFolderItems(rootId, token, true);

  // Fetch Floor subfolders in parallel instead of sequentially
  const floorFolders = [];
  const directFolders = [];
  for (const f of topFolders) {
    const lower = f.name.toLowerCase();
    if (lower.includes('floor') || lower.includes('ground') || lower.includes('level')) {
      floorFolders.push(f);
    } else {
      directFolders.push(f);
    }
  }
  const nestedLists = await Promise.all(
    floorFolders.map(f => listFolderItems(f.id, token, true).catch(() => []))
  );
  const allGalleryFolders = [...directFolders, ...nestedLists.flat()];

  // Fetch all 15 gallery folders in parallel (8x faster, prevents 10s timeouts)
  const galleryResults = await Promise.all(
    FOLDER_MAP.map(async (cfg) => {
      const match = allGalleryFolders.find(f => {
        const ln = f.name.toLowerCase();
        return ln.includes(cfg.key) ||
          ln.includes(cfg.gal.replace('-', ' ')) ||
          ln.includes(cfg.gal.replace('-', '_'));
      });
      if (!match) return [];
      const imgs = await listFolderItems(match.id, token, false).catch(() => []);
      const out = [];
      let slotN = cfg.start;
      for (const img of imgs) {
        if (slotN > cfg.end) break;
        const caption = img.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        out.push({
          slotId: `slot_${String(slotN).padStart(3, '0')}`,
          galleryId: cfg.gal,
          fileId: img.id,
          name: img.name,
          caption: caption || `${cfg.gal} #${slotN}`
        });
        slotN++;
      }
      return out;
    })
  );

  const photos = galleryResults.flat();
  warmManifestCache = photos;
  warmManifestExpiry = now + 60000;
  return photos;
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');

  const rootId = process.env.GDRIVE_ROOT_FOLDER_ID;
  if (!rootId) return res.status(200).json({ photos: [], note: 'GDRIVE_ROOT_FOLDER_ID not set yet' });

  try {
    const photos = await buildManifest(rootId);
    return res.status(200).json({ photos });
  } catch (err) {
    return res.status(500).json({ error: err.message, photos: [] });
  }
};
