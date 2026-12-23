import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const SHORT_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function makeShortId(len = 6): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SHORT_ALPHABET[Math.floor(Math.random() * SHORT_ALPHABET.length)];
  }
  return out;
}

function localWishesPlugin(): Plugin {
  const rootDir = process.cwd();
  const baseDir = path.join(rootDir, '.local-wishes');
  const cardsDir = path.join(baseDir, 'cards');
  const photosDir = path.join(baseDir, 'photos');
  const journeysDir = path.join(baseDir, 'journeys');

  const ensureDirs = () => {
    fs.mkdirSync(cardsDir, { recursive: true });
    fs.mkdirSync(photosDir, { recursive: true });
    fs.mkdirSync(journeysDir, { recursive: true });
  };

  return {
    name: 'local-wishes-api',
    configureServer(server) {
      ensureDirs();

      server.middlewares.use((req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        const pathname = urlObj.pathname;

        if (pathname.startsWith('/.local-wishes/photos/')) {
          const filename = path.basename(pathname);
          const filePath = path.join(photosDir, filename);
          if (fs.existsSync(filePath)) {
            const ext = path.extname(filename).toLowerCase();
            const mime =
              ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
            res.setHeader('Content-Type', mime);
            fs.createReadStream(filePath).pipe(res);
            return;
          }
        }

        if (pathname === '/api/wishes') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');

          if (req.method === 'GET') {
            ensureDirs();
            const files = fs
              .readdirSync(cardsDir)
              .filter((f) => f.endsWith('.json'))
              .map((f) => {
                const full = path.join(cardsDir, f);
                return { full, mtime: fs.statSync(full).mtimeMs };
              })
              .sort((a, b) => b.mtime - a.mtime)
              .slice(0, 32);

            const wishes = files
              .map((item) => {
                try {
                  return JSON.parse(fs.readFileSync(item.full, 'utf-8'));
                } catch {
                  return null;
                }
              })
              .filter(Boolean);

            res.statusCode = 200;
            res.end(JSON.stringify({ wishes, storageMode: 'local-disk' }));
            return;
          }

          if (req.method === 'POST') {
            let raw = '';
            req.on('data', (chunk) => {
              raw += chunk;
            });
            req.on('end', () => {
              try {
                ensureDirs();
                const body = raw ? JSON.parse(raw) : {};
                const sender =
                  String(body.sender || '冬日旅人').trim().slice(0, 24) || '冬日旅人';
                const recipient =
                  String(body.recipient || '').trim().slice(0, 24) || undefined;
                const message = String(body.message || '').trim().slice(0, 240);
                const caption =
                  String(body.caption || '').trim().slice(0, 36) ||
                  `来自 ${sender} 的冬日来信`;
                const ornamentColor = ['pink', 'mint', 'lavender', 'gold'].includes(
                  String(body.ornamentColor)
                )
                  ? String(body.ornamentColor)
                  : 'pink';

                if (!message) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ error: '请写下一段圣诞祝福语' }));
                  return;
                }

                const id = makeShortId(6);
                let photoUrl = `preset://${String(body.presetKey || 'winter-alley')}`;

                const photoDataUrl =
                  typeof body.photoDataUrl === 'string' ? body.photoDataUrl : '';
                const match = photoDataUrl.match(
                  /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i
                );
                if (match) {
                  const rawExt = match[1].toLowerCase();
                  const ext =
                    rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
                  const buffer = Buffer.from(match[2], 'base64');
                  if (buffer.byteLength > 2_500_000) {
                    res.statusCode = 413;
                    res.end(JSON.stringify({ error: '图片体积过大，请压缩后再试' }));
                    return;
                  }
                  const photoFile = path.join(photosDir, `${id}.${ext}`);
                  fs.writeFileSync(photoFile, buffer);
                  photoUrl = `/.local-wishes/photos/${id}.${ext}`;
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

                fs.writeFileSync(
                  path.join(cardsDir, `${id}.json`),
                  JSON.stringify(wish, null, 2),
                  'utf-8'
                );

                res.statusCode = 201;
                res.end(
                  JSON.stringify({
                    wish,
                    sharePath: `/w/${id}`,
                    storageMode: 'local-disk',
                  })
                );
              } catch (err) {
                res.statusCode = 500;
                res.end(
                  JSON.stringify({
                    error: err instanceof Error ? err.message : 'Failed to save wish',
                  })
                );
              }
            });
            return;
          }
        }

        const idMatch = pathname.match(/^\/api\/wishes\/([a-zA-Z0-9]+)$/);
        if (idMatch) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          const id = idMatch[1].slice(0, 16);
          const cardPath = path.join(cardsDir, `${id}.json`);
          if (!fs.existsSync(cardPath)) {
            res.statusCode = 404;
            res.end(JSON.stringify({ error: 'Wish not found' }));
            return;
          }
          try {
            const wish = JSON.parse(fs.readFileSync(cardPath, 'utf-8'));
            if (req.method === 'GET') {
              res.statusCode = 200;
              res.end(JSON.stringify({ wish, storageMode: 'local-disk' }));
              return;
            }
            if (req.method === 'POST' || req.method === 'PATCH') {
              wish.likes = (Number(wish.likes) || 0) + 1;
              fs.writeFileSync(cardPath, JSON.stringify(wish, null, 2), 'utf-8');
              res.statusCode = 200;
              res.end(JSON.stringify({ wish }));
              return;
            }
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Failed to read wish',
              })
            );
            return;
          }
        }

        if (pathname === '/api/journeys' && req.method === 'POST') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk;
          });
          req.on('end', () => {
            try {
              ensureDirs();
              const body = raw ? JSON.parse(raw) : {};
              const sender =
                String(body.sender || '冬日旅人').trim().slice(0, 24) || '冬日旅人';
              const recipient =
                String(body.recipient || '').trim().slice(0, 24) || undefined;
              const title =
                String(body.title || '').trim().slice(0, 36) || undefined;
              const rawCards = Array.isArray(body.cards) ? body.cards.slice(0, 6) : [];
              if (rawCards.length < 3 || rawCards.length > 6) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: '请设置 3 到 6 张明信片' }));
                return;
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

              const cards = rawCards.map((item: Record<string, unknown>, idx: number) => {
                const message = String(item.message || '').trim().slice(0, 240);
                if (!message) {
                  throw new Error(`第 ${idx + 1} 张明信片还没有写祝福语`);
                }
                const caption =
                  String(item.caption || '').trim().slice(0, 36) ||
                  '冬日记忆';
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
                  const ext =
                    rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
                  const buffer = Buffer.from(match[2], 'base64');
                  const filename = `j_${id}_${idx}.${ext}`;
                  fs.writeFileSync(path.join(photosDir, filename), buffer);
                  photoUrl = `/.local-wishes/photos/${filename}`;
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
              });

              const journey = {
                id,
                sender,
                recipient,
                title,
                cards,
                createdAt: now.toISOString(),
              };

              fs.writeFileSync(
                path.join(journeysDir, `${id}.json`),
                JSON.stringify(journey, null, 2),
                'utf-8'
              );

              res.statusCode = 201;
              res.end(
                JSON.stringify({
                  journey,
                  sharePath: `/j/${id}`,
                  storageMode: 'local-disk',
                })
              );
            } catch (err) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  error: err instanceof Error ? err.message : 'Failed to save journey',
                })
              );
            }
          });
          return;
        }

        const journeyMatch = pathname.match(/^\/api\/journeys\/([a-zA-Z0-9]+)$/);
        if (journeyMatch && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          const id = journeyMatch[1].slice(0, 16);
          const journeyPath = path.join(journeysDir, `${id}.json`);
          if (!fs.existsSync(journeyPath)) {
            res.statusCode = 404;
            res.end(JSON.stringify({ error: 'Journey not found' }));
            return;
          }
          try {
            const journey = JSON.parse(fs.readFileSync(journeyPath, 'utf-8'));
            res.statusCode = 200;
            res.end(JSON.stringify({ journey, storageMode: 'local-disk' }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Failed to read journey',
              })
            );
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localWishesPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
