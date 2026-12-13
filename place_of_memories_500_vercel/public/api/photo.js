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
    // Serve exact untouched original whenever <= 4.0MB (safely under Vercel Hobby's 4.5MB response limit)
    if (fileSize > 0 && fileSize <= 4000000) {
      imgResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
    // For huge >4.0MB DSLR files, fetch Google's crisp 2400px thumbnail WITHOUT Bearer header
    if ((!imgResp || !imgResp.ok) && meta.thumbnailLink) {
      const ultraThumb = meta.thumbnailLink.replace(/=s\d+$/, '=s2400');
      imgResp = await fetch(ultraThumb);
      if (!imgResp.ok) {
        imgResp = await fetch(meta.thumbnailLink.replace(/=s\d+$/, '=s1600'));
      }
    }
    if (!imgResp || !imgResp.ok) {
      imgResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
    if (!imgResp.ok) return res.status(404).send('Image unavailable');

    const buf = Buffer.from(await imgResp.arrayBuffer());
    res.setHeader('Content-Type', imgResp.headers.get('content-type') || meta.mimeType || 'image/jpeg');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(500).send('Error loading image');
  }
};
