import React, { useEffect, useState } from 'react';
import { Heart, RotateCw, X } from 'lucide-react';
import type { WishCard } from '../types/wish';
import { resolveWishPhotoUrl } from '../utils/polaroidArt';
import { musicBoxAudio } from '../utils/musicBoxAudio';
import { likeWishCard } from '../services/wishService';

interface PolaroidModalProps {
  wish: WishCard | null;
  sourceLabel?: string;
  isPlazaMode: boolean;
  onClose: () => void;
  onWishLiked?: (id: string, newLikes: number) => void;
}

const ACCENT_DOT: Record<WishCard['ornamentColor'], string> = {
  pink: '#f29cb3',
  mint: '#88cfc3',
  lavender: '#b9a2e6',
  gold: '#e6b865',
};

export const PolaroidModal: React.FC<PolaroidModalProps> = ({
  wish,
  onClose,
  onWishLiked,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(1);

  useEffect(() => {
    if (wish) {
      setFlipped(false);
      setLiked(false);
      setLikeCount(wish.likes || 1);
    }
  }, [wish]);

  if (!wish) return null;

  const handleFlip = () => {
    musicBoxAudio.playCardFlip();
    setFlipped((prev) => !prev);
  };

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (liked) return;
    setLiked(true);
    const optimistic = likeCount + 1;
    setLikeCount(optimistic);
    musicBoxAudio.playStarPerchChime();
    onWishLiked?.(wish.id, optimistic);
    const remoteLikes = await likeWishCard(wish.id);
    if (typeof remoteLikes === 'number') {
      setLikeCount(remoteLikes);
      onWishLiked?.(wish.id, remoteLikes);
    }
  };

  const photoSrc = resolveWishPhotoUrl(wish.photoUrl);
  const accentColor = ACCENT_DOT[wish.ornamentColor] || ACCENT_DOT.pink;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="polaroid-stage" onClick={(e) => e.stopPropagation()}>
        <div
          className={`polaroid-3d-card ${flipped ? 'is-flipped' : ''}`}
          onClick={handleFlip}
          role="button"
          tabIndex={0}
          aria-label="点击翻面查看拍立得祝福"
        >
          {/* FRONT: Classic Creamy Polaroid Photo Frame */}
          <div className="polaroid-face polaroid-front">
            <div className="polaroid-clothespin" aria-hidden="true" />
            <button
              className="polaroid-close-btn"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="关闭贺卡"
            >
              <X size={16} />
            </button>

            <div className="polaroid-photo-frame">
              <img src={photoSrc} alt={wish.caption} className="polaroid-photo-img" />
              <div className="polaroid-photo-gloss" />
            </div>

            <div className="polaroid-front-footer">
              <div className="polaroid-caption-row">
                <span
                  className="polaroid-color-dot"
                  style={{ backgroundColor: accentColor }}
                />
                <h3 className="polaroid-caption-text">{wish.caption}</h3>
              </div>

              <div className="polaroid-meta-row">
                <span className="polaroid-date-hand">{wish.dateLabel}</span>
                <span className="polaroid-from-mini">From · {wish.sender}</span>
              </div>

              <div className="polaroid-flip-prompt">
                <RotateCw size={16} strokeWidth={2.2} />
                <span>翻到背面看祝福</span>
              </div>
            </div>
          </div>

          {/* BACK: Warm Textured Handwritten Christmas Letter */}
          <div className="polaroid-face polaroid-back">
            <div className="polaroid-clothespin" aria-hidden="true" />
            <button
              className="polaroid-close-btn"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="关闭贺卡"
            >
              <X size={16} />
            </button>

            <div className="letter-stamp" style={{ borderColor: accentColor }}>
              <span>WINTER</span>
              <strong>2026</strong>
            </div>

            <div className="letter-content">
              <p className="letter-to">
                To：{wish.recipient || '走进这片雪国的你'}
              </p>

              <div className="letter-body-scroll">
                <p className="letter-message">{wish.message}</p>
              </div>

              <div className="letter-signature">
                <span className="letter-from">—— {wish.sender}</span>
                <span className="letter-date">{wish.dateLabel}</span>
              </div>
            </div>

            <div className="letter-actions-row" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`warm-like-btn ${liked ? 'is-liked' : ''}`}
                onClick={handleLike}
              >
                <Heart size={15} fill={liked ? '#e86f88' : 'none'} />
                <span>{liked ? '已点亮暖心微光' : '点亮同频微光'}</span>
                <strong>{likeCount}</strong>
              </button>

              <button type="button" className="flip-back-link" onClick={handleFlip}>
                <RotateCw size={14} />
                <span>翻回正面</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
