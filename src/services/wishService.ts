import { DEFAULT_WISHES } from '../data/defaultWishes';
import type { CreateWishInput, WishCard } from '../types/wish';

const LOCAL_STORAGE_KEY = 'winter_wonderland_user_wishes_v1';

function readBrowserWishes(): WishCard[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBrowserWish(wish: WishCard) {
  try {
    const current = readBrowserWishes().filter((w) => w.id !== wish.id);
    current.unshift(wish);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(current.slice(0, 24)));
  } catch {
    // Ignore storage quota issues
  }
}

export function extractSharedWishIdFromUrl(): string | null {
  const pathMatch = window.location.pathname.match(/^\/w\/([a-zA-Z0-9_-]+)/);
  if (pathMatch) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('w');
  if (queryId) return queryId;
  return null;
}

export function decodeInlineWishFromUrl(): WishCard | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('card');
    if (!encoded) return null;
    const json = decodeURIComponent(escape(atob(encoded)));
    const data = JSON.parse(json);
    if (data && data.id && data.message) {
      return {
        ...data,
        isSharedTarget: true,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function loadInitialWishes(): Promise<{
  wishes: WishCard[];
  sharedWish: WishCard | null;
}> {
  const sharedId = extractSharedWishIdFromUrl();
  const inlineWish = decodeInlineWishFromUrl();
  const browserWishes = readBrowserWishes();

  let remoteWishes: WishCard[] = [];
  try {
    const res = await fetch('/api/wishes', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.wishes)) {
        remoteWishes = data.wishes;
      }
    }
  } catch {
    // Fallback gracefully to local + seeded wishes
  }

  let sharedWish: WishCard | null = inlineWish;

  if (sharedId && !sharedWish) {
    // First look in fetched remote or browser wishes
    const found =
      remoteWishes.find((w) => w.id === sharedId) ||
      browserWishes.find((w) => w.id === sharedId) ||
      DEFAULT_WISHES.find((w) => w.id === sharedId);

    if (found) {
      sharedWish = { ...found, isSharedTarget: true };
    } else {
      try {
        const singleRes = await fetch(`/api/wishes/${encodeURIComponent(sharedId)}`, {
          cache: 'no-store',
        });
        if (singleRes.ok) {
          const singleData = await singleRes.json();
          if (singleData?.wish) {
            sharedWish = { ...singleData.wish, isSharedTarget: true };
          }
        }
      } catch {
        // Ignore network errors
      }
    }
  }

  // Deduplicate and merge: sharedWish first -> remoteWishes -> browserWishes -> DEFAULT_WISHES
  const map = new Map<string, WishCard>();
  if (sharedWish) {
    map.set(sharedWish.id, sharedWish);
  }
  for (const w of remoteWishes) {
    if (!map.has(w.id)) map.set(w.id, w);
  }
  for (const w of browserWishes) {
    if (!map.has(w.id)) map.set(w.id, w);
  }
  for (const w of DEFAULT_WISHES) {
    if (!map.has(w.id)) map.set(w.id, w);
  }

  return {
    wishes: Array.from(map.values()),
    sharedWish,
  };
}

export async function createWish(input: CreateWishInput): Promise<{
  wish: WishCard;
  shareUrl: string;
  storageMode: string;
}> {
  try {
    const res = await fetch('/api/wishes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (res.ok) {
      const data = await res.json();
      const wish: WishCard = { ...data.wish, isUserCreated: true };
      saveBrowserWish(wish);
      const sharePath = data.sharePath || `/w/${wish.id}`;
      return {
        wish,
        shareUrl: `${window.location.origin}${sharePath}`,
        storageMode: data.storageMode || 'vercel-blob',
      };
    }

    // If 503 (e.g., deployed on static preview without BLOB_READ_WRITE_TOKEN yet), create browser-portable fallback
    if (res.status !== 503) {
      const errData = await res.json().catch(() => ({}));
      if (errData?.error) {
        throw new Error(errData.error);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('图片体积')) {
      throw err;
    }
  }

  // Graceful browser-local + URL-portable fallback
  const id = Math.random().toString(36).slice(2, 8);
  const now = new Date();
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const sender = input.sender.trim() || '冬日旅人';
  const wish: WishCard = {
    id,
    sender,
    recipient: input.recipient?.trim() || undefined,
    message: input.message.trim(),
    caption: input.caption?.trim() || `来自 ${sender} 的冬日来信`,
    photoUrl: input.photoDataUrl || `preset://${input.presetKey || 'winter-alley'}`,
    ornamentColor: input.ornamentColor,
    createdAt: now.toISOString(),
    dateLabel: `${months[now.getMonth()]} ${now.getDate()} · ${now.getFullYear()}`,
    likes: 1,
    isUserCreated: true,
  };
  saveBrowserWish(wish);

  // Build compact portable payload (uses preset key if photoDataUrl is huge so URL stays sharable)
  const portablePayload = {
    ...wish,
    photoUrl: wish.photoUrl.startsWith('data:')
      ? `preset://${input.presetKey || 'wishing-tree'}`
      : wish.photoUrl,
  };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(portablePayload))));
  return {
    wish,
    shareUrl: `${window.location.origin}/w/${id}?card=${encodeURIComponent(encoded)}`,
    storageMode: 'browser-local',
  };
}

export async function likeWishCard(id: string): Promise<number | null> {
  try {
    const res = await fetch(`/api/wishes/${encodeURIComponent(id)}`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      return data?.wish?.likes ?? null;
    }
  } catch {
    // Ignore offline errors
  }
  return null;
}
