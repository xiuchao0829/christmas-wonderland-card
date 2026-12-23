import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronsUp,
  MailOpen,
  Star,
  Eye,
  EyeOff,
  Gift,
  Link2,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  WinterWonderlandEngine,
  type EngineTelemetry,
} from './world/WinterWonderlandEngine';
import { ACT_MOODS } from './world/splinePath';
import { DEFAULT_WISHES } from './data/defaultWishes';
import { loadInitialWishes } from './services/wishService';
import { extractJourneyIdFromUrl, loadJourneyFromUrl } from './services/journeyService';
import type { JourneyWorld, WishCard } from './types/wish';
import { PolaroidModal } from './components/PolaroidModal';
import { WishComposerModal } from './components/WishComposerModal';
import { JourneyCreatorModal } from './components/JourneyCreatorModal';
import { musicBoxAudio } from './utils/musicBoxAudio';

export const App: React.FC = () => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WinterWonderlandEngine | null>(null);

  const [wishes, setWishes] = useState<WishCard[]>(DEFAULT_WISHES);
  const [sharedWish, setSharedWish] = useState<WishCard | null>(null);
  const [activeJourney, setActiveJourney] = useState<JourneyWorld | null>(null);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [journeyCreatorOpen, setJourneyCreatorOpen] = useState(false);
  const [ready, setReady] = useState(false);

  const [telemetry, setTelemetry] = useState<EngineTelemetry>({
    u: 0.008,
    mode: 'walk',
    lighting: false,
    actId: 1,
    actName: ACT_MOODS[0].name,
    actSubtitle: '暖窗灯火、红缆车与雪帽邮筒来信',
    activeCallout: null,
  });

  const [selectedWish, setSelectedWish] = useState<{
    wish: WishCard;
    sourceLabel?: string;
  } | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const composeOnArrival = useRef(false);
  useEffect(() => {
    if (composeOnArrival.current && telemetry.mode === 'plaza' && !telemetry.lighting) {
      composeOnArrival.current = false;
      setJourneyCreatorOpen(true);
    }
  }, [telemetry.mode, telemetry.lighting]);
  const [lastShareUrl, setLastShareUrl] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);

  // Load custom journey or community wishes asynchronously without blocking 3D scene startup
  useEffect(() => {
    let cancelled = false;
    const hasJourneyId = !!extractJourneyIdFromUrl();

    if (hasJourneyId) {
      loadJourneyFromUrl().then((journey) => {
        if (cancelled || !journey) return;
        setActiveJourney(journey);
        setEnvelopeOpen(true);
        engineRef.current?.setJourneyCards(journey.cards);
      });
    } else {
      loadInitialWishes().then(({ wishes: loaded, sharedWish: target }) => {
        if (cancelled) return;
        setWishes(loaded);
        setSharedWish(target);
        engineRef.current?.updateWishes(loaded, target?.id ?? null);
      });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Mount Three.js Dream Architecture World Engine after first paint so loading veil renders immediately
  useEffect(() => {
    if (!canvasHostRef.current) return;
    let disposed = false;
    let engine: WinterWonderlandEngine | null = null;

    const rafId = requestAnimationFrame(() => {
      if (disposed || !canvasHostRef.current) return;
      engine = new WinterWonderlandEngine(
        canvasHostRef.current,
        wishes,
        sharedWish?.id ?? null,
        {
          onTelemetry: (next) => setTelemetry(next),
          onSelectWish: (wish, sourceLabel) => {
            setSelectedWish({ wish, sourceLabel });
          },
        }
      );
      engineRef.current = engine;
      if (activeJourney) {
        engine.setJourneyCards(activeJourney.cards);
      }
      setReady(true);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      engine?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wallpaper / Hide HUD keyboard shortcut `H`
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((document.activeElement?.tagName || '').toUpperCase())) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setHudHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleToggleAudio = () => {
    const nextMuted = musicBoxAudio.toggleMute();
    setMuted(nextMuted);
  };

  const handleWishCreated = (newWish: WishCard, shareUrl: string) => {
    setLastShareUrl(shareUrl);
    setWishes((prev) => [newWish, ...prev.filter((w) => w.id !== newWish.id)]);
    setSharedWish(newWish);
    // Update URL cleanly without page reload so user can also copy browser address bar directly!
    try {
      const url = new URL(shareUrl);
      window.history.replaceState({}, '', `${url.pathname}${url.search}`);
    } catch {
      // Ignore history replace errors
    }
    engineRef.current?.flyNewWishToTree(newWish);
  };

  const handleWishLiked = (id: string, newLikes: number) => {
    setWishes((prev) =>
      prev.map((w) => (w.id === id ? { ...w, likes: newLikes } : w))
    );
  };

  const chooseScene = (id: number) => {
    composeOnArrival.current = false;
    if (id === 4) engineRef.current?.jumpToPlaza();
    else engineRef.current?.jumpToWalk([0.008, 0.388, 0.572][id - 1]);
  };

  return (
    <div className="wonderland-root">
      {/* Full-Bleed 3D Miniature Winter World Canvas */}
      <div ref={canvasHostRef} className="wonderland-canvas-host" />

      {/* Loading veil while wishes initialize */}
      {!ready && (
        <div className="loading-veil">
          <Star className="loading-star-icon" size={32} fill="currentColor" />
          <p>正在点亮冬日童话雪国…</p>
        </div>
      )}

      {/* Subtle Wallpaper Toggle Button when HUD is hidden */}
      {hudHidden && (
        <button
          type="button"
          className="hud-restore-fab"
          onClick={() => setHudHidden(false)}
          aria-label="显示界面" title="恢复界面显示 (快捷键 H)"
        >
          <Eye size={16} />
        </button>
      )}

      {/* Minimal Cinematic HUD */}
      {ready && !hudHidden && (
        <>
          <header className={telemetry.lighting ? 'hud-topbar watching' : 'hud-topbar'}>
            <div className="hud-controls-group">
              {/* Hide creator button on exclusive greeting card URLs (`/j/:id`) during walk */}
              {!activeJourney && (
                <button
                  type="button"
                  className="hud-pill-btn hud-custom-world-btn"
                  onClick={() => setJourneyCreatorOpen(true)}
                  title="上传 3～6 张明信片，制作专属 3D 圣诞贺卡"
                >
                  <Sparkles size={15} />
                  <span>制作圣诞贺卡</span>
                </button>
              )}

              {telemetry.mode !== 'walk' && (
                <button
                  type="button"
                  className="hud-pill-btn"
                  onClick={() => chooseScene(1)}
                  title="回到第一幕重新漫游"
                >
                  <RotateCcw size={15} />
                  <span>回到起点</span>
                </button>
              )}

              <button
                type="button"
                className="hud-icon-btn"
                onClick={handleToggleAudio}
                title={muted ? '开启童话八音盒' : '静音'}
                aria-label="切换音乐"
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                type="button"
                className="hud-icon-btn"
                onClick={() => setHudHidden(true)}
                title="隐藏界面欣赏纯享雪景 (快捷键 H)"
                aria-label="纯净壁纸模式"
              >
                <EyeOff size={16} />
              </button>
            </div>
          </header>

          {/* Recipient Gift Banner on `/j/:id`: shown only at start before walking */}
          {activeJourney &&
            !bannerDismissed &&
            telemetry.mode === 'walk' &&
            telemetry.u < 0.032 &&
            !envelopeOpen && (
              <div className="shared-wish-banner">
                <Sparkles size={15} className="shared-banner-icon" />
                <span>
                  来自 <strong>{activeJourney.sender}</strong> 的圣诞贺卡 · 沿途藏着{' '}
                  <strong>{activeJourney.cards.length}</strong> 张明信片
                </span>
                <button
                  type="button"
                  className="banner-dismiss-btn"
                  onClick={() => setBannerDismissed(true)}
                  aria-label="关闭提示"
                >
                  <X size={14} />
                </button>
              </div>
            )}

          {/* Friend's Shared Link Welcome Banner (`/w/:id`) */}
          {!activeJourney && sharedWish && telemetry.mode === 'walk' && (
            <div className="shared-wish-banner">
              <Sparkles size={15} className="shared-banner-icon" />
              <span>
                <strong>{sharedWish.sender}</strong> 在许愿树上给你留了一封信
              </span>
              <button
                type="button"
                className="shared-jump-btn"
                onClick={() => engineRef.current?.jumpToPlaza()}
              >
                去点亮许愿树
              </button>
            </div>
          )}

          {/* Prominent Onboarding Finger-Swipe Guide at Start of Walk */}
          {telemetry.mode === 'walk' &&
            telemetry.u < 0.032 &&
            !envelopeOpen &&
            !selectedWish &&
            !journeyCreatorOpen &&
            !composerOpen && (
              <div className="swipe-onboarding-overlay" aria-hidden="true">
                <div className="swipe-gesture-stage">
                  <div className="swipe-track">
                    <ChevronsUp size={18} className="swipe-track-arrows" />
                    <div className="swipe-finger-dot" />
                  </div>
                  <svg
                    className="swipe-hand-svg"
                    viewBox="0 0 36 44"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M15.5 6.5C15.5 4.84315 16.8431 3.5 18.5 3.5C20.1569 3.5 21.5 4.84315 21.5 6.5V19.2L23.4 18.3C24.7 17.7 26.2 18.2 26.9 19.4L29.6 24.1C31.2 26.9 30.8 30.4 28.6 32.8L25.4 36.4C24.1 37.8 22.3 38.6 20.4 38.6H15.2C12.3 38.6 9.8 36.7 8.9 33.9L6.7 26.8C6.2 25.3 7.0 23.7 8.5 23.2C9.8 22.8 11.2 23.4 11.8 24.6L13.5 28.0V19.5V6.5H15.5Z"
                      fill="#FFFDF9"
                      stroke="#7A485B"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <div className="swipe-onboarding-pill">
                  <strong>手指向上滑动 · 向前漫游</strong>
                  <span>电脑端可滚动鼠标滚轮</span>
                </div>
              </div>
            )}

          <footer className="hud-bottom-dock">
            {telemetry.mode === 'walk' ? (
              telemetry.u >= 0.032 && (
                <div className="walk-guide-bar">
                  <ChevronsUp size={16} className="walk-guide-arrow" />
                  <span>手指上滑前行 · 下滑后退</span>
                  {telemetry.activeCallout && !selectedWish && !composerOpen && (
                    <button type="button" className="letter-button" title={telemetry.activeCallout.hint}
                      onClick={() => {
                        const spot = telemetry.activeCallout;
                        if (spot) {
                          musicBoxAudio.playCardFlip();
                          setSelectedWish({ wish: spot.wish, sourceLabel: spot.title });
                        }
                      }}>
                      <MailOpen size={15} /> 拆开来信
                    </button>
                  )}
                  {telemetry.u >= .8 && !sharedWish && (
                    <button type="button" className="walk-quick-write-btn" onClick={() => chooseScene(4)}>
                      <Star size={14} /> 点亮许愿树
                    </button>
                  )}
                  {!activeJourney && !sharedWish && !telemetry.activeCallout && telemetry.u > 0.55 && telemetry.u < .8 && (
                    <button
                      type="button"
                      className="walk-quick-write-btn"
                      onClick={() => setJourneyCreatorOpen(true)}
                    >
                      <Gift size={14} />
                      <span>制作贺卡</span>
                    </button>
                  )}
                </div>
              )
            ) : (
              !telemetry.lighting && <div className="plaza-dock">
                <p className="plaza-orbit-tip">
                  拖动环绕，滚动或双指缩放，点光圈里的贺卡读信
                </p>
                <div className="plaza-cta-row">
                  <button type="button" className="relight-btn"
                    onClick={() => engineRef.current?.replayLighting()}
                    title="再次点亮圣诞树">
                    <Star size={16} fill="currentColor" /> 再次点亮
                  </button>
                  <button
                    type="button"
                    className="write-wish-primary-btn"
                    onClick={() => setJourneyCreatorOpen(true)}
                  >
                    <Gift size={17} />
                    <span>
                      {activeJourney ? '我也做一张贺卡' : '制作贺卡送好友'}
                    </span>
                  </button>

                  {!activeJourney && lastShareUrl && (
                    <button
                      type="button"
                      className="copy-last-link-btn"
                      onClick={async () => {
                        await navigator.clipboard.writeText(lastShareUrl).catch(() => {});
                        setLinkCopied(true);
                        setTimeout(() => setLinkCopied(false), 2200);
                      }}
                    >
                      <Link2 size={15} />
                      <span>{linkCopied ? '已复制链接' : '复制贺卡链接'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </footer>
        </>
      )}

      {/* 3D Flipping Polaroid Greeting Card Modal */}
      <PolaroidModal
        wish={selectedWish?.wish ?? null}
        sourceLabel={selectedWish?.sourceLabel}
        isPlazaMode={telemetry.mode === 'plaza'}
        onClose={() => {
          engineRef.current?.returnToPath();
          setSelectedWish(null);
        }}
        onWishLiked={handleWishLiked}
      />

      {/* Upload Photo & Write Wish Short-Link Studio */}
      <WishComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        onWishCreated={handleWishCreated}
      />

      {/* Recipient Greeting Card Envelope Cover Intro */}
      {activeJourney && envelopeOpen && (
        <div
          className="modal-backdrop envelope-backdrop"
          onClick={() => {
            musicBoxAudio.playCardFlip();
            setEnvelopeOpen(false);
          }}
        >
          <div className="envelope-intro-card" onClick={(e) => e.stopPropagation()}>
            <div className="envelope-wax-seal">
              <Star size={20} fill="currentColor" />
            </div>
            <p className="envelope-to">
              To：{activeJourney.recipient || '走进这片雪国的你'}
            </p>
            <h2 className="envelope-title">
              <span>{activeJourney.sender}</span> 寄来了一张圣诞雪国贺卡
            </h2>
            <p className="envelope-desc">
              雪国小路上藏着 {activeJourney.cards.length} 张为你留下的拍立得明信片，一路走到终点点亮圣诞树与漫天烟花吧。
            </p>
            <button
              type="button"
              className="submit-wish-btn envelope-open-btn"
              onClick={() => {
                musicBoxAudio.playCardFlip();
                setEnvelopeOpen(false);
              }}
            >
              <MailOpen size={17} />
              <span>拆开贺卡 · 进入雪国</span>
            </button>
          </div>
        </div>
      )}

      {/* Custom 3-6 Postcard World Creator Modal */}
      <JourneyCreatorModal
        open={journeyCreatorOpen}
        onClose={() => setJourneyCreatorOpen(false)}
        onCreated={(_journey, shareUrl) => {
          setLastShareUrl(shareUrl);
        }}
      />
    </div>
  );
};
