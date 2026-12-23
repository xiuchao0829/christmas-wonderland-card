import type { CreateJourneyInput, JourneyWorld } from '../types/wish';

const LOCAL_JOURNEYS_KEY = 'winter_wonderland_journeys_v1';
const MY_JOURNEY_IDS_KEY = 'winter_wonderland_my_journey_ids_v1';

export function markJourneyAsMine(id: string): void {
  try {
    const raw = localStorage.getItem(MY_JOURNEY_IDS_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(id)) {
      list.unshift(id);
      localStorage.setItem(MY_JOURNEY_IDS_KEY, JSON.stringify(list.slice(0, 50)));
    }
  } catch {
    // Ignore storage errors
  }
}

export function isMyCreatedJourney(id: string): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'guest') return false;
    const raw = localStorage.getItem(MY_JOURNEY_IDS_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw);
    return Array.isArray(list) && list.includes(id);
  } catch {
    return false;
  }
}

function readLocalJourneys(): Record<string, JourneyWorld> {
  try {
    const raw = localStorage.getItem(LOCAL_JOURNEYS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalJourney(journey: JourneyWorld) {
  try {
    const all = readLocalJourneys();
    all[journey.id] = journey;
    localStorage.setItem(LOCAL_JOURNEYS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function extractJourneyIdFromUrl(): string | null {
  const pathMatch = window.location.pathname.match(/^\/j\/([a-zA-Z0-9_-]+)/);
  if (pathMatch) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('j');
  if (queryId) return queryId;
  return null;
}

export async function loadJourneyFromUrl(): Promise<JourneyWorld | null> {
  const id = extractJourneyIdFromUrl();
  if (!id) return null;

  try {
    const res = await fetch(`/api/journeys/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.journey && Array.isArray(data.journey.cards)) {
        return data.journey as JourneyWorld;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  const local = readLocalJourneys()[id];
  return local || null;
}

export async function createJourneyWorld(input: CreateJourneyInput): Promise<{
  journey: JourneyWorld;
  shareUrl: string;
  storageMode: 'vercel-blob' | 'local-disk' | 'browser-local';
}> {
  try {
    const res = await fetch('/api/journeys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (res.ok) {
      const data = await res.json();
      const journey = data.journey as JourneyWorld;
      saveLocalJourney(journey);
      markJourneyAsMine(journey.id);
      const sharePath = data.sharePath || `/j/${journey.id}`;
      return {
        journey,
        shareUrl: `${window.location.origin}${sharePath}`,
        storageMode: data.storageMode || 'vercel-blob',
      };
    }

    const errData = await res.json().catch(() => ({}));
    if (res.status === 503) {
      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      if (!isLocalhost) {
        throw new Error(
          '云端图片存储尚未开启：请在 Vercel 项目后台 Storage 中创建并关联 Blob Store'
        );
      }
    }
    if (res.status === 400 || res.status === 413) {
      throw new Error(errData.error || '提交失败，请检查内容');
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('明信片') ||
        err.message.includes('图片') ||
        err.message.includes('Blob') ||
        err.message.includes('云端'))
    ) {
      throw err;
    }
    // Network / local preview server unavailable -> fallback to browser-local
  }

  const id = `j${Math.random().toString(36).slice(2, 7)}`;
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

  const journey: JourneyWorld = {
    id,
    sender: input.sender.trim() || '冬日旅人',
    recipient: input.recipient?.trim() || undefined,
    title: input.title?.trim() || undefined,
    createdAt: now.toISOString(),
    cards: input.cards.map((c, idx) => ({
      id: `${id}_${idx + 1}`,
      sender: input.sender.trim() || '冬日旅人',
      recipient: input.recipient?.trim() || undefined,
      caption: c.caption.trim() || '冬日记忆',
      message: c.message.trim(),
      photoUrl:
        c.photoDataUrl || `preset://${c.presetKey || defaultPresets[idx % defaultPresets.length]}`,
      ornamentColor: c.ornamentColor,
      createdAt: now.toISOString(),
      dateLabel,
      likes: 1,
      isUserCreated: true,
    })),
  };

  saveLocalJourney(journey);
  markJourneyAsMine(journey.id);
  return {
    journey,
    shareUrl: `${window.location.origin}/j/${id}`,
    storageMode: 'browser-local',
  };
}
