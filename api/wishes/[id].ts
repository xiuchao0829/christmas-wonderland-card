import type { VercelRequest, VercelResponse } from '@vercel/node';
import { list, put } from '@vercel/blob';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ error: 'Vercel Blob token not configured' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = String(rawId || '').replace(/[^a-z0-9]/gi, '').slice(0, 16);
  if (!id) {
    return res.status(400).json({ error: 'Invalid wish id' });
  }

  const pathname = `wishes/cards/${id}.json`;

  try {
    const { blobs } = await list({ prefix: pathname, limit: 2 });
    const match = blobs.find((b) => b.pathname === pathname);
    if (!match) {
      return res.status(404).json({ error: 'Wish not found' });
    }

    const response = await fetch(match.url);
    if (!response.ok) {
      return res.status(404).json({ error: 'Wish not readable' });
    }
    const wish = await response.json();

    if (req.method === 'GET') {
      return res.status(200).json({ wish, storageMode: 'vercel-blob' });
    }

    if (req.method === 'POST' || req.method === 'PATCH') {
      wish.likes = (Number(wish.likes) || 0) + 1;
      await put(pathname, JSON.stringify(wish), {
        access: 'public',
        addRandomSuffix: false,
        contentType: 'application/json; charset=utf-8',
      });
      return res.status(200).json({ wish });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load wish',
    });
  }
}
