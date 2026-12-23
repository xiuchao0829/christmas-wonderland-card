import React, { useRef, useState } from 'react';
import { Check, Copy, ImagePlus, Send, Sparkles, X } from 'lucide-react';
import type { OrnamentColor, PresetPhotoKey, WishCard } from '../types/wish';
import {
  PRESET_ART_OPTIONS,
  compressPhotoToDataUrl,
  getPresetIllustrationUrl,
} from '../utils/polaroidArt';
import { createWish } from '../services/wishService';

interface WishComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWishCreated: (wish: WishCard, shareUrl: string) => void;
}

const COLOR_CHOICES: Array<{ key: OrnamentColor; label: string; hex: string }> = [
  { key: 'pink', label: '樱花粉', hex: '#f4a9be' },
  { key: 'gold', label: '香槟金', hex: '#f3cf82' },
  { key: 'mint', label: '薄荷青', hex: '#a3ddd3' },
  { key: 'lavender', label: '香芋紫', hex: '#c8b3ec' },
];

const INSPIRATION_TEMPLATES = [
  '愿今年所有的遗憾，都是明年惊喜的铺垫。祝你冬日温暖，圣诞快乐！',
  '把这颗亮晶晶的小星星寄给你，愿你推开每一扇窗都能遇见漫天温柔。',
  '虽然隔着屏幕，还是想邀你一起逛逛这片童话雪国。新的一年平安喜乐呀！',
];

export const WishComposerModal: React.FC<WishComposerModalProps> = ({
  isOpen,
  onClose,
  onWishCreated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sender, setSender] = useState('');
  const [recipient, setRecipient] = useState('');
  const [caption, setCaption] = useState('');
  const [message, setMessage] = useState('');
  const [ornamentColor, setOrnamentColor] = useState<OrnamentColor>('pink');
  const [presetKey, setPresetKey] = useState<PresetPhotoKey>('wishing-tree');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    wish: WishCard;
    shareUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const activePreviewUrl = uploadedDataUrl || getPresetIllustrationUrl(presetKey);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setUploadedDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片处理失败，请换一张试试');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setErrorMsg('请写下一段你想送出的圣诞祝福语');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createWish({
        sender: sender.trim() || '冬日旅人',
        recipient: recipient.trim() || undefined,
        caption: caption.trim() || undefined,
        message: message.trim(),
        ornamentColor,
        photoDataUrl: uploadedDataUrl || undefined,
        presetKey,
      });
      setCreatedResult({ wish: res.wish, shareUrl: res.shareUrl });
      onWishCreated(res.wish, res.shareUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成祝福失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyShare = async () => {
    if (!createdResult) return;
    const shareText = `✨ 我在童话冬日雪国的圣诞树上为你挂了一张拍立得贺卡，快来看看吧：\n${createdResult.shareUrl}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    } catch {
      // Fallback selection copy
      const input = document.createElement('textarea');
      input.value = shareText;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleResetAndClose = () => {
    setCreatedResult(null);
    setCopied(false);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={handleResetAndClose}>
      <div className="composer-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="composer-close-btn"
          onClick={handleResetAndClose}
          aria-label="关闭窗口"
        >
          <X size={18} />
        </button>

        {createdResult ? (
          <div className="share-success-panel">
            <div className="share-badge-icon">
              <Sparkles size={22} />
            </div>
            <h2 className="share-title">你的祝福已飞上许愿圣诞树！</h2>
            <p className="share-desc">
              无需注册登录，把下面的专属短链发给朋友，TA 点开就能走进这片 3D 雪国，在终点圣诞树主位拆开你的照片与手写祝福。
            </p>

            <div className="share-mini-preview">
              <img
                src={activePreviewUrl}
                alt="拍立得预览"
                className="share-mini-thumb"
              />
              <div className="share-mini-text">
                <strong>
                  {createdResult.wish.recipient
                    ? `To ${createdResult.wish.recipient}`
                    : createdResult.wish.caption}
                </strong>
                <p>{createdResult.wish.message}</p>
                <span>From · {createdResult.wish.sender}</span>
              </div>
            </div>

            <div className="share-url-box">
              <input
                type="text"
                readOnly
                value={createdResult.shareUrl}
                className="share-url-input"
                onClick={(e) => (e.target as HTMLInputElement).select()}
              />
              <button
                type="button"
                className="share-copy-btn"
                onClick={handleCopyShare}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                <span>{copied ? '已复制邀请口令' : '一键复制分享链接'}</span>
              </button>
            </div>

            <button
              type="button"
              className="share-done-btn"
              onClick={handleResetAndClose}
            >
              回到许愿圣诞树广场欣赏
            </button>
          </div>
        ) : (
          <form className="composer-form" onSubmit={handleSubmit}>
            <div className="composer-header">
              <span className="composer-eyebrow">✨ 免注册 · 生成专属 3D 雪国短链</span>
              <h2>制作一张圣诞拍立得挂上大树</h2>
            </div>

            <div className="composer-grid">
              {/* Left / Top: Live Polaroid Preview + Upload */}
              <div className="composer-preview-col">
                <div className="mini-polaroid-preview">
                  <div className="mini-polaroid-img-wrap">
                    <img src={activePreviewUrl} alt="封面预览" />
                  </div>
                  <div className="mini-polaroid-caption">
                    <span>{caption.trim() || `来自 ${sender.trim() || '冬日旅人'} 的冬日来信`}</span>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />

                <button
                  type="button"
                  className="upload-photo-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={16} />
                  <span>{uploadedDataUrl ? '更换上传的照片' : '上传一张照片做封面'}</span>
                </button>

                <div className="preset-picker-label">或选用童话雪国插画封面：</div>
                <div className="preset-chips">
                  {PRESET_ART_OPTIONS.map((opt) => {
                    const active = !uploadedDataUrl && presetKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`preset-chip ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          setUploadedDataUrl(null);
                          setPresetKey(opt.key);
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right / Bottom: Handwritten Message & Ornament Color */}
              <div className="composer-fields-col">
                <div className="field-row-two">
                  <label className="field-block">
                    <span>送给谁（可选）</span>
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="如：最可爱的你"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                    />
                  </label>
                  <label className="field-block">
                    <span>你的署名</span>
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="如：阿梨"
                      value={sender}
                      onChange={(e) => setSender(e.target.value)}
                    />
                  </label>
                </div>

                <label className="field-block">
                  <span>拍立得正面小标题（可选）</span>
                  <input
                    type="text"
                    maxLength={32}
                    placeholder="如：今年冬天的第一场雪"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                  />
                </label>

                <label className="field-block">
                  <div className="field-label-between">
                    <span>手写祝福语 *</span>
                    <small>{message.length}/220</small>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={220}
                    required
                    placeholder="写下想对 TA 说的圣诞悄悄话..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </label>

                <div className="inspiration-row">
                  <span>灵感小句：</span>
                  {INSPIRATION_TEMPLATES.map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      className="inspiration-pill"
                      onClick={() => setMessage(tpl)}
                    >
                      范例 {i + 1}
                    </button>
                  ))}
                </div>

                <div className="color-picker-block">
                  <span>挑选树上发光挂球配色：</span>
                  <div className="color-swatches">
                    {COLOR_CHOICES.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`color-swatch-btn ${ornamentColor === c.key ? 'is-selected' : ''}`}
                        onClick={() => setOrnamentColor(c.key)}
                      >
                        <i style={{ backgroundColor: c.hex }} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {errorMsg && <div className="composer-error">{errorMsg}</div>}

                <button
                  type="submit"
                  className="submit-wish-btn"
                  disabled={submitting}
                >
                  <Send size={16} />
                  <span>
                    {submitting ? '正在把贺卡挂上圣诞树...' : '挂上许愿圣诞树 · 生成分享短链'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
