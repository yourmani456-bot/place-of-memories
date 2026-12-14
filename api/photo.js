const { getAccessToken } = require('./_gdrive');

const SAFE_THUMB_RE = /^https:\/\/lh[0-9]*\.googleusercontent\.com\/[a-zA-Z0-9_\/.=&%-]+$/;

exports.handler = async function (event) {
  const qs = event.queryStringParameters || {};
  const fileId = qs.id;
  if (!fileId || !/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    return { statusCode: 400, body: 'Invalid file id' };
  }
  const rawThumb = typeof qs.t === 'string' ? qs.t : '';
  try {
    let imgResp = null;

    if (rawThumb && SAFE_THUMB_RE.test(rawThumb)) {
      const fastUrl = rawThumb.replace(/=s\d+$/, '=s900');
      imgResp = await fetch(fastUrl);
    }

    let meta = {};
    if (!imgResp || !imgResp.ok) {
      const token = await getAccessToken();
      const metaResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?fields=size,mimeType,thumbnailLink`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      meta = metaResp.ok ? await metaResp.json() : {};
      const fileSize = parseInt(meta.size || '0', 10);

      if (meta.thumbnailLink) {
        imgResp = await fetch(meta.thumbnailLink.replace(/=s\d+$/, '=s900'));
        if (!imgResp.ok) {
          imgResp = await fetch(meta.thumbnailLink.replace(/=s\d+$/, '=s1200'));
        }
      }
      if ((!imgResp || !imgResp.ok) && (fileSize === 0 || fileSize <= 4000000)) {
        imgResp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
    }

    if (!imgResp || !imgResp.ok) {
      return { statusCode: 404, body: 'Image unavailable' };
    }

    const buf = Buffer.from(await imgResp.arrayBuffer());
    return {
      statusCode: 200,
      headers: {
        'Content-Type': imgResp.headers.get('content-type') || meta.mimeType || 'image/jpeg',
        'Access-Control-Allow-Origin': '*',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable'
      },
      body: buf.toString('base64'),
      isBase64Encoded: true
    };
  } catch (err) {
    return { statusCode: 500, body: 'Error loading image' };
  }
};
