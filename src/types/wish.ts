export type OrnamentColor = 'pink' | 'mint' | 'lavender' | 'gold';

export type PresetPhotoKey =
  | 'winter-alley'
  | 'glowing-mushroom'
  | 'candy-pine'
  | 'wishing-tree'
  | 'felt-snowman'
  | 'lantern-elf';

export interface WishCard {
  id: string;
  sender: string;
  recipient?: string;
  message: string;
  caption: string;
  photoUrl: string; // HTTPS URL, /.local-wishes/photos/..., data:image/..., or preset://<key>
  ornamentColor: OrnamentColor;
  createdAt: string;
  dateLabel: string;
  likes: number;
  isUserCreated?: boolean;
  isSharedTarget?: boolean;
}

export interface VignetteSpotInfo {
  id: string;
  act: 1 | 2 | 3;
  u: number;
  title: string;
  subtitle: string;
  hint: string;
  wishIndex: number;
}

export interface CreateWishInput {
  sender: string;
  recipient?: string;
  message: string;
  caption?: string;
  ornamentColor: OrnamentColor;
  photoDataUrl?: string;
  presetKey?: PresetPhotoKey;
}

export interface JourneyCardDraft {
  caption: string;
  message: string;
  ornamentColor: OrnamentColor;
  photoDataUrl?: string;
  presetKey?: PresetPhotoKey;
}

export interface CreateJourneyInput {
  sender: string;
  recipient?: string;
  title?: string;
  cards: JourneyCardDraft[];
}

export interface JourneyWorld {
  id: string;
  sender: string;
  recipient?: string;
  title?: string;
  cards: WishCard[];
  createdAt: string;
}
