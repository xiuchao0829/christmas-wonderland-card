import type { VercelRequest, VercelResponse } from '@vercel/node';
import { list, put } from '@vercel/blob';

const SHORT_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function makeShortId(len = 6): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SHORT_ALPHABET[Math.floor(Math.random() * SHORT_ALPHABET.length)];
  }
  return out;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({
      error: 'Vercel Blob token not configured yet (BLOB_READ_WRITE_TOKEN).',
      storageMode: 'browser-local',
    });
  }

  if (req.method === 'GET') {
    try {
      const { blobs } = await list({
        prefix: 'wishes/cards/',
        limit: 40,
      });

      const sorted = blobs
        .filter((b) => b.pathname.endsWith('.json'))
        .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
        .slice(0, 32);

      const loaded = await Promise.all(
        sorted.map(async (blob) => {
          try {
            const response = await fetch(blob.url);
            if (!response.ok) return null;
            return await response.json();
          } catch {
            return null;
          }
        })
      );

      const wishes = loaded.filter(Boolean);
      return res.status(200).json({ wishes, storageMode: 'vercel-blob' });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list wishes',
      });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const sender = String(body.sender || '冬日旅人').trim().slice(0, 24) || '冬日旅人';
      const recipient = String(body.recipient || '').trim().slice(0, 24) || undefined;
      const message = String(body.message || '').trim().slice(0, 240);
      const caption =
        String(body.caption || '').trim().slice(0, 36) || `来自 ${sender} 的冬日来信`;
      const ornamentColor = ['pink', 'mint', 'lavender', 'gold'].includes(String(body.ornamentColor))
        ? String(body.ornamentColor)
        : 'pink';

      if (!message) {
        return res.status(400).json({ error: '请写下一段圣诞祝福语' });
      }

      const id = makeShortId(6);
      let photoUrl = `preset://${String(body.presetKey || 'winter-alley')}`;

      const photoDataUrl = typeof body.photoDataUrl === 'string' ? body.photoDataUrl : '';
      const match = photoDataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
      if (match) {
        const rawExt = match[1].toLowerCase();
        const ext = rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
        const contentType =
          ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        const buffer = Buffer.from(match[2], 'base64');

        if (buffer.byteLength > 2_500_000) {
          return res.status(413).json({ error: '图片体积过大，请压缩后再试' });
        }

        const photoBlob = await put(`wishes/photos/${id}.${ext}`, buffer, {
          access: 'public',
          addRandomSuffix: false,
          contentType,
        });
        photoUrl = photoBlob.url;
      }

      const now = new Date();
      const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
      ];

      const wish = {
        id,
        sender,
        recipient,
        message,
        caption,
        photoUrl,
        ornamentColor,
        createdAt: now.toISOString(),
        dateLabel: `${months[now.getMonth()]} ${now.getDate()} · ${now.getFullYear()}`,
        likes: 1,
        isUserCreated: true,
      };

      await put(`wishes/cards/${id}.json`, JSON.stringify(wish), {
        access: 'public',
        addRandomSuffix: false,
        contentType: 'application/json; charset=utf-8',
      });

      return res.status(201).json({
        wish,
        sharePath: `/w/${id}`,
        storageMode: 'vercel-blob',
      });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create wish',
      });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
