const crypto = require('crypto');

let cachedToken = null;
let cachedExpiry = 0;

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && now < cachedExpiry - 60) return cachedToken;

  const email = (process.env.GDRIVE_CLIENT_EMAIL || '').trim();
  const rawKey = process.env.GDRIVE_PRIVATE_KEY || '';
  if (!email || !rawKey) {
    throw new Error('Missing GDRIVE_CLIENT_EMAIL or GDRIVE_PRIVATE_KEY environment variables');
  }
  const privateKey = rawKey.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  }));

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(privateKey, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const jwt = `${header}.${claim}.${signature}`;
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error('Google Drive auth failed: ' + (data.error_description || data.error || resp.status));
  }
  cachedToken = data.access_token;
  cachedExpiry = now + (data.expires_in || 3600);
  return cachedToken;
}

async function listFolderItems(folderId, token, onlyFolders = false) {
  const mimeCond = onlyFolders
    ? "mimeType = 'application/vnd.google-apps.folder'"
    : "mimeType contains 'image/'";
  const q = encodeURIComponent(`'${folderId}' in parents and ${mimeCond} and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,thumbnailLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=name&pageSize=100`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) throw new Error('Drive list failed: ' + resp.status);
  const data = await resp.json();
  return data.files || [];
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = { getAccessToken, listFolderItems, safeEqual };
