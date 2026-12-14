const { getAccessToken } = require('./_gdrive');

module.exports = async function handler(req, res) {
  const fileId = req.query && req.query.id;
  if (!fileId || !/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    return res.status(400).send('Invalid file id');
  }
  try {
    const token = await getAccessToken();
    const metaResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=size,mimeType,thumbnailLink`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const meta = metaResp.ok ? await metaResp.json() : {};
    const fileSize = parseInt(meta.size || '0', 10);

    let imgResp = null;
    // Fast HD 1200px wall preview (~100KB vs 3-4MB raw) for instant 3D museum loading
    if (meta.thumbnailLink) {
      const hdThumb = meta.thumbnailLink.replace(/=s\d+$/, '=s1200');
      imgResp = await fetch(hdThumb);
      if (!imgResp.ok) {
        imgResp = await fetch(meta.thumbnailLink.replace(/=s\d+$/, '=s1600'));
      }
    }
    // Fallback to raw media if thumbnailLink is unavailable and file <= 4.0MB
    if ((!imgResp || !imgResp.ok) && (fileSize === 0 || fileSize <= 4000000)) {
      imgResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
    if (!imgResp || !imgResp.ok) return res.status(404).send('Image unavailable');

    const buf = Buffer.from(await imgResp.arrayBuffer());
    res.setHeader('Content-Type', imgResp.headers.get('content-type') || meta.mimeType || 'image/jpeg');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(500).send('Error loading image');
  }
};
