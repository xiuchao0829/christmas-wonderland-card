import type { VercelRequest, VercelResponse } from '@vercel/node';
import { put } from '@vercel/blob';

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

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const sender = String(body.sender || '冬日旅人').trim().slice(0, 24) || '冬日旅人';
    const recipient = String(body.recipient || '').trim().slice(0, 24) || undefined;
    const title = String(body.title || '').trim().slice(0, 36) || undefined;
    const rawCards = Array.isArray(body.cards) ? body.cards.slice(0, 6) : [];

    if (rawCards.length < 3 || rawCards.length > 6) {
      return res.status(400).json({ error: '请设置 3 到 6 张明信片' });
    }

    const id = makeShortId(6);
    const now = new Date();
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const dateLabel = `${months[now.getMonth()]} ${now.getDate()} · ${now.getFullYear()}`;
    const defaultPresets = [
      'winter-alley',
      'felt-snowman',
      'lantern-elf',
      'glowing-mushroom',
      'candy-pine',
      'wishing-tree',
    ];

    const cards = await Promise.all(
      rawCards.map(async (item: Record<string, unknown>, idx: number) => {
        const message = String(item.message || '').trim().slice(0, 240);
        if (!message) {
          throw new Error(`第 ${idx + 1} 张明信片还没有写祝福语`);
        }
        const caption =
          String(item.caption || '').trim().slice(0, 36) || '冬日记忆';
        const ornamentColor = ['pink', 'mint', 'lavender', 'gold'].includes(
          String(item.ornamentColor)
        )
          ? String(item.ornamentColor)
          : (['pink', 'gold', 'mint', 'lavender'] as const)[idx % 4];

        let photoUrl = `preset://${String(item.presetKey || defaultPresets[idx % defaultPresets.length])}`;
        const photoDataUrl =
          typeof item.photoDataUrl === 'string' ? item.photoDataUrl : '';
        const match = photoDataUrl.match(
          /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i
        );
        if (match) {
          const rawExt = match[1].toLowerCase();
          const ext = rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
          const contentType =
            ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
          const buffer = Buffer.from(match[2], 'base64');
          if (buffer.byteLength > 2_500_000) {
            throw new Error(`第 ${idx + 1} 张图片体积过大，请压缩后再试`);
          }
          const photoBlob = await put(`journeys/photos/${id}_${idx}.${ext}`, buffer, {
            access: 'public',
            addRandomSuffix: false,
            contentType,
          });
          photoUrl = photoBlob.url;
        }

        return {
          id: `${id}_${idx + 1}`,
          sender,
          recipient,
          message,
          caption,
          photoUrl,
          ornamentColor,
          createdAt: now.toISOString(),
          dateLabel,
          likes: 1,
          isUserCreated: true,
        };
      })
    );

    const journey = {
      id,
      sender,
      recipient,
      title,
      cards,
      createdAt: now.toISOString(),
    };

    await put(`journeys/worlds/${id}.json`, JSON.stringify(journey), {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'application/json; charset=utf-8',
    });

    return res.status(201).json({
      journey,
      sharePath: `/j/${id}`,
      storageMode: 'vercel-blob',
    });
  } catch (error) {
    return res.status(400).json({
      error: error instanceof Error ? error.message : 'Failed to create journey',
    });
  }
}
