import React, { useRef, useState } from 'react';
import { Check, Copy, ImagePlus, Plus, Send, Sparkles, X } from 'lucide-react';
import type {
  JourneyCardDraft,
  JourneyWorld,
  OrnamentColor,
  PresetPhotoKey,
} from '../types/wish';
import { createJourneyWorld } from '../services/journeyService';
import {
  compressPhotoToDataUrl,
  resolveWishPhotoUrl,
} from '../utils/polaroidArt';

interface JourneyCreatorModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (journey: JourneyWorld, shareUrl: string) => void;
}

const DEFAULT_PRESETS: PresetPhotoKey[] = [
  'winter-alley',
  'felt-snowman',
  'lantern-elf',
  'glowing-mushroom',
  'candy-pine',
  'wishing-tree',
];

const DEFAULT_COLORS: OrnamentColor[] = [
  'pink',
  'gold',
  'lavender',
  'mint',
  'gold',
  'pink',
];

const DEFAULT_CAPTIONS = [
  '冬日记忆',
  '冬日来信',
  '雪国奇遇',
  '冬日暖意',
  '圣诞心愿',
  '岁末祝福',
];

const DEFAULT_MESSAGES = [
  '雪落下来的时候，第一件事就是想把这份温暖寄给你。圣诞快乐！',
  '愿这个冬天所有的温柔与惊喜，都如约奔向你。',
  '穿过发光的雪国森林，把最真挚的祝福藏在圣诞树下送给你。',
  '愿你岁岁常欢愉，冬日有暖阳，所愿皆成真。',
  '谢谢你这一年的陪伴，新的一年也要一起去看更多风景呀！',
  '点亮这棵许愿圣诞树，祝你平安喜乐，圣诞快乐！',
];

function makeInitialDrafts(): JourneyCardDraft[] {
  return [0, 1, 2].map((i) => ({
    caption: DEFAULT_CAPTIONS[i],
    message: DEFAULT_MESSAGES[i],
    ornamentColor: DEFAULT_COLORS[i],
    presetKey: DEFAULT_PRESETS[i],
  }));
}

function getDraftPhotoSrc(card: JourneyCardDraft): string {
  return (
    card.photoDataUrl ||
    resolveWishPhotoUrl(`preset://${card.presetKey || 'winter-alley'}`)
  );
}

export const JourneyCreatorModal: React.FC<JourneyCreatorModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [sender, setSender] = useState('');
  const [recipient, setRecipient] = useState('');
  const [cards, setCards] = useState<JourneyCardDraft[]>(makeInitialDrafts);
  const [editingPhotoIdx, setEditingPhotoIdx] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    journey: JourneyWorld;
    shareUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [wechatGuideOpen, setWechatGuideOpen] = useState(false);

  const singleFileRef = useRef<HTMLInputElement | null>(null);
  const batchFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const updateCard = (idx: number, patch: Partial<JourneyCardDraft>) => {
    setCards((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleAddCard = () => {
    if (cards.length >= 6) return;
    const i = cards.length;
    setCards((prev) => [
      ...prev,
      {
        caption: DEFAULT_CAPTIONS[i],
        message: DEFAULT_MESSAGES[i],
        ornamentColor: DEFAULT_COLORS[i],
        presetKey: DEFAULT_PRESETS[i],
      },
    ]);
  };

  const handleRemoveCard = (idx: number) => {
    if (cards.length <= 3) return;
    setCards((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSingleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      updateCard(editingPhotoIdx, { photoDataUrl: dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片处理失败');
    }
  };

  const handleBatchFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6);
    e.target.value = '';
    if (!files.length) return;
    setError(null);
    try {
      const compressed = await Promise.all(files.map((f) => compressPhotoToDataUrl(f)));
      setCards((prev) => {
        const targetLen = Math.min(6, Math.max(prev.length, compressed.length, 3));
        return Array.from({ length: targetLen }, (_, i) => {
          const existing = prev[i] || {
            caption: DEFAULT_CAPTIONS[i],
            message: DEFAULT_MESSAGES[i],
            ornamentColor: DEFAULT_COLORS[i],
            presetKey: DEFAULT_PRESETS[i],
          };
          return compressed[i]
            ? { ...existing, photoDataUrl: compressed[i] }
            : existing;
        });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '部分图片处理失败');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    for (let i = 0; i < cards.length; i++) {
      if (!cards[i].message.trim()) {
        setError(`请填写第 ${i + 1} 张明信片的祝福语`);
        return;
      }
    }
    setSubmitting(true);
    const cleanSender = sender.trim() || '冬日旅人';
    try {
      const res = await createJourneyWorld({
        sender: cleanSender,
        recipient: recipient.trim() || undefined,
        cards: cards.map((c) => ({
          ...c,
          caption: c.caption.trim() || `来自 ${cleanSender} 的冬日来信`,
        })),
      });
      setCreatedResult({ journey: res.journey, shareUrl: res.shareUrl });
      onCreated(res.journey, res.shareUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!createdResult) return;
    try {
      await navigator.clipboard.writeText(createdResult.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const input = document.createElement('textarea');
      input.value = createdResult.shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleDirectShare = async () => {
    if (!createdResult) return;
    const isWeChat = /MicroMessenger/i.test(navigator.userAgent);
    const shareTitle = `${createdResult.journey.sender} 给你寄来了一张 3D 圣诞雪国贺卡`;
    const shareText = `雪国小路上藏着为你留下的 ${createdResult.journey.cards.length} 张拍立得明信片，点开拆信吧✨`;

    if (isWeChat) {
      // Switch current URL to the created card so WeChat's top-right "..." forwards this exact card
      try {
        const u = new URL(createdResult.shareUrl);
        window.history.replaceState(null, '', `${u.pathname}${u.search}`);
      } catch {
        // Ignore history restrictions
      }
      setWechatGuideOpen(true);
      return;
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: createdResult.shareUrl,
        });
        return;
      } catch {
        // User cancelled or share failed -> fallback to copy
      }
    }

    await handleCopy();
  };

  const handleClose = () => {
    setCreatedResult(null);
    setCopied(false);
    setWechatGuideOpen(false);
    setError(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div
        className="composer-card simple-journey-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="composer-close-btn"
          onClick={handleClose}
          aria-label="关闭"
        >
          <X size={18} />
        </button>

        {createdResult ? (
          <div className="simple-share-done">
            <div className="share-badge-icon">
              <Sparkles size={20} />
            </div>
            <h3>专属圣诞世界已生成</h3>
            <p>
              发给好友即可进入这片雪国，沿途拆开你的{' '}
              <strong>{createdResult.journey.cards.length} 张明信片</strong>
            </p>

            <div className="simple-share-thumbs">
              {createdResult.journey.cards.map((c) => (
                <img
                  key={c.id}
                  src={resolveWishPhotoUrl(c.photoUrl)}
                  alt={c.caption}
                />
              ))}
            </div>

            <div className="simple-url-row">
              <input
                type="text"
                readOnly
                value={createdResult.shareUrl}
                onFocus={(e) => e.target.select()}
              />
            </div>

            <div className="simple-share-actions">
              <button
                type="button"
                className="simple-copy-outline-btn"
                onClick={handleCopy}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? '已复制链接' : '复制分享链接'}</span>
              </button>
              <button
                type="button"
                className="submit-wish-btn simple-direct-share-btn"
                onClick={handleDirectShare}
              >
                <Send size={15} />
                <span>直接分享给好友</span>
              </button>
            </div>

            <a href={createdResult.shareUrl} className="journey-preview-link-btn">
              打开这张贺卡链接预览 →
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="simple-journey-form">
            <div className="simple-journey-head">
              <h2>定制我的圣诞贺卡</h2>
              <button
                type="button"
                className="simple-batch-btn"
                onClick={() => batchFileRef.current?.click()}
              >
                <ImagePlus size={14} />
                <span>批量选图</span>
              </button>
            </div>

            {/* Hidden file inputs */}
            <input
              ref={singleFileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleSingleFileChange}
            />
            <input
              ref={batchFileRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleBatchFilesChange}
            />

            {/* Compact Sender / Recipient Row */}
            <div className="simple-name-row">
              <input
                type="text"
                maxLength={20}
                placeholder="你的署名（如：阿梨）"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
              />
              <input
                type="text"
                maxLength={20}
                placeholder="送给谁（选填）"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </div>

            {/* Clean 3-6 Postcards List: Photo on left, Message on right */}
            <div className="simple-cards-list">
              {cards.map((card, idx) => (
                <div key={idx} className="simple-card-row">
                  <button
                    type="button"
                    className="simple-photo-box"
                    onClick={() => {
                      setEditingPhotoIdx(idx);
                      singleFileRef.current?.click();
                    }}
                    title="点击上传照片"
                  >
                    <img src={getDraftPhotoSrc(card)} alt={`明信片 ${idx + 1}`} />
                    <span className="simple-photo-tag">
                      {card.photoDataUrl ? '换图' : '传图'}
                    </span>
                  </button>

                  <div className="simple-card-inputs">
                    <input
                      type="text"
                      className="simple-caption-input"
                      maxLength={30}
                      placeholder="正面标题（如：冬日记忆）"
                      value={card.caption}
                      onChange={(e) => updateCard(idx, { caption: e.target.value })}
                    />
                    <textarea
                      rows={2}
                      maxLength={180}
                      placeholder="写下背面祝福语..."
                      value={card.message}
                      onChange={(e) => updateCard(idx, { message: e.target.value })}
                    />
                  </div>

                  {cards.length > 3 && (
                    <button
                      type="button"
                      className="simple-row-del"
                      onClick={() => handleRemoveCard(idx)}
                      aria-label="删除"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}

              {cards.length < 6 && (
                <button
                  type="button"
                  className="simple-add-row-btn"
                  onClick={handleAddCard}
                >
                  <Plus size={15} />
                  <span>加一张明信片（{cards.length}/6）</span>
                </button>
              )}
            </div>

            {error && <div className="composer-error">{error}</div>}

            <button
              type="submit"
              className="submit-wish-btn simple-submit-btn"
              disabled={submitting}
            >
              <Sparkles size={16} />
              <span>{submitting ? '正在生成...' : '生成分享链接'}</span>
            </button>
          </form>
        )}
      </div>

      {/* WeChat Top-Right Share Guide Overlay */}
      {wechatGuideOpen && (
        <div
          className="wechat-share-guide"
          onClick={() => setWechatGuideOpen(false)}
        >
          <div className="wechat-guide-arrow">↗</div>
          <div className="wechat-guide-card">
            <strong>点击右上角「···」</strong>
            <span>选择「发送给朋友」即可直接分享这张专属圣诞贺卡</span>
            <small>轻触任意处关闭</small>
          </div>
        </div>
      )}
    </div>
  );
};
