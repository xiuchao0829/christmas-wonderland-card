import type { VercelRequest, VercelResponse } from '@vercel/node';
import { list } from '@vercel/blob';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ error: 'Vercel Blob token not configured' });
  }

  const id = String(req.query.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  if (!id) {
    return res.status(400).json({ error: 'Invalid journey id' });
  }

  try {
    const { blobs } = await list({
      prefix: `journeys/worlds/${id}.json`,
      limit: 1,
    });
    const target = blobs.find((b) => b.pathname === `journeys/worlds/${id}.json`);
    if (!target) {
      return res.status(404).json({ error: 'Journey not found' });
    }
    const response = await fetch(target.url);
    if (!response.ok) {
      return res.status(404).json({ error: 'Journey not found' });
    }
    const journey = await response.json();
    // Immutable greeting card ID: cache at Vercel Edge CDN for fast opening & quota savings
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json({ journey, storageMode: 'vercel-blob' });
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load journey',
    });
  }
}
