const { getAccessToken, safeEqual } = require('./_gdrive');

module.exports = async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const secretPin = process.env.DOWNLOAD_PIN;
  if (!secretPin) return res.status(500).json({ error: 'DOWNLOAD_PIN not configured in Vercel Environment Variables' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const { fileId, fileName, pin, verifyOnly } = body || {};
  if (typeof pin !== 'string' || pin.length === 0 || pin.length > 32 || !safeEqual(pin.trim(), secretPin.trim())) {
    await new Promise(r => setTimeout(r, 600));
    return res.status(401).json({ error: 'Invalid PIN' });
  }
  if (verifyOnly === true) {
    return res.status(200).json({ ok: true });
  }
  if (!fileId || !/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    return res.status(400).json({ error: 'Invalid file id' });
  }

  try {
    const token = await getAccessToken();
    const metaResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=size,mimeType,thumbnailLink`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const meta = metaResp.ok ? await metaResp.json() : {};
    const fileSize = Number(meta.size || 0);

    let imgResp;
    // Stay safely under Vercel Hobby 4.5 MB serverless response limit
    if (fileSize > 4200000 && meta.thumbnailLink) {
      const hiResUrl = meta.thumbnailLink.replace(/=s\d+$/, '=s3200');
      imgResp = await fetch(hiResUrl);
    } else {
      imgResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
    if (!imgResp.ok) return res.status(404).json({ error: 'Original file unavailable' });

    const buf = Buffer.from(await imgResp.arrayBuffer());
    const safeName = String(fileName || 'manihas_photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', imgResp.headers.get('content-type') || meta.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(500).json({ error: 'Download failed: ' + err.message });
  }
};
