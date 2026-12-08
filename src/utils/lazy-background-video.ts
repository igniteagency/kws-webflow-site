export interface LazyVideoConfig {
  enabled: boolean;
  siteId: string;
  rootMargin?: string;
}

export const KWS_SITE_ID = '6667ea89d7a7ebd13f0823f6';

export const KWS_ALLOWED_HOSTS = [
  'www.kws.nsw.edu.au',
  'kws.nsw.edu.au',
  'kinross-wolaroi-school.webflow.io',
] as const;

/** Scoped strictly to below-the-fold halftone background videos; hero videos remain native. */
export const LAZY_VIDEO_WRAPPER_SELECTOR = '.halftone_video.w-background-video';

export function isLazyVideoEnabled(
  config: LazyVideoConfig | undefined,
  siteId: string | undefined,
  hostname: string
): config is LazyVideoConfig {
  return (
    config?.enabled === true &&
    config.siteId === KWS_SITE_ID &&
    siteId === KWS_SITE_ID &&
    (KWS_ALLOWED_HOSTS as readonly string[]).includes(hostname)
  );
}

export function shouldSkipAutoplay(win: Window): boolean {
  try {
    if (win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return true;
    const conn = (win.navigator as Navigator & { connection?: { saveData?: boolean } })?.connection;
    if (conn?.saveData === true) return true;
  } catch {
    // Ignore restricted environment reads.
  }
  return false;
}

export function isEligibleLazyVideo(video: HTMLVideoElement): boolean {
  if (!video.closest(LAZY_VIDEO_WRAPPER_SELECTOR)) return false;
  if (video.closest('.hero_bg_graphic, header')) return false;
  return true;
}

type SavedSource = { el: HTMLSourceElement; src: string };

type DeferredState = {
  sources: SavedSource[];
  hadAutoplay: boolean;
  originalPreload: string | null;
  activated: boolean;
};

export type LazyVideoWindow = Window &
  Pick<typeof globalThis, 'MutationObserver' | 'IntersectionObserver'> & {
    KWS_LAZY_VIDEO?: LazyVideoConfig;
    KWS_LAZY_VIDEO_STOP?: () => void;
  };

/** Call synchronously from site <head> so offscreen halftone videos defer before fetch. */
export function installLazyBackgroundVideo(
  win: LazyVideoWindow,
  doc: Document
): (() => void) | undefined {
  const config = win.KWS_LAZY_VIDEO;
  if (
    !isLazyVideoEnabled(config, doc.documentElement.dataset.wfSite, win.location.hostname) ||
    !win.MutationObserver ||
    !win.IntersectionObserver
  )
    return;
  if (win.KWS_LAZY_VIDEO_STOP) return win.KWS_LAZY_VIDEO_STOP;

  const tracked = new Map<HTMLVideoElement, DeferredState>();
  const intersecting = new Set<HTMLVideoElement>();
  let stopped = false;

  const activateVideo = (video: HTMLVideoElement, state: DeferredState) => {
    if (state.activated) return;
    state.activated = true;
    for (const { el, src } of state.sources) {
      if (!el.getAttribute('src')) el.setAttribute('src', src);
    }
    if (state.hadAutoplay) video.setAttribute('autoplay', '');
    video.setAttribute('preload', 'auto');
    video.setAttribute('data-kws-lazy-video', 'loaded');
    try {
      video.load();
      const p = video.play?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignore autoplay rejection.
    }
  };

  const restoreVideo = (video: HTMLVideoElement, state: DeferredState) => {
    for (const { el, src } of state.sources) {
      if (!el.getAttribute('src')) el.setAttribute('src', src);
    }
    if (state.hadAutoplay) video.setAttribute('autoplay', '');
    if (state.originalPreload === null) video.removeAttribute('preload');
    else video.setAttribute('preload', state.originalPreload);
    video.removeAttribute('data-kws-lazy-video');
    if (!state.activated) {
      try {
        video.load();
        const p = video.play?.();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // Ignore.
      }
    }
  };

  const io = new win.IntersectionObserver(
    (entries) => {
      if (stopped) return;
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        const state = tracked.get(video);
        if (!state) continue;
        if (entry.isIntersecting) {
          intersecting.add(video);
          if (shouldSkipAutoplay(win)) continue;
          if (!state.activated) {
            activateVideo(video, state);
          } else if (!doc.hidden && video.paused) {
            const p = video.play?.();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } else {
          intersecting.delete(video);
          if (state.activated && !video.paused) {
            try {
              video.pause();
            } catch {
              // Ignore.
            }
          }
        }
      }
    },
    { rootMargin: config.rootMargin || '400px 0px' }
  );

  const deferVideo = (video: HTMLVideoElement) => {
    if (stopped || !isEligibleLazyVideo(video)) return;
    const existing = tracked.get(video);
    if (existing) {
      if (existing.activated) return;
      // Catch any <source> elements parsed after the opening <video> tag.
      const sources = Array.from(video.querySelectorAll<HTMLSourceElement>('source[src]'));
      for (const el of sources) {
        const src = el.getAttribute('src');
        if (src) {
          existing.sources.push({ el, src });
          el.removeAttribute('src');
        }
      }
      return;
    }
    const state: DeferredState = {
      sources: [],
      hadAutoplay: video.hasAttribute('autoplay'),
      originalPreload: video.getAttribute('preload'),
      activated: false,
    };
    const sources = Array.from(video.querySelectorAll<HTMLSourceElement>('source[src]'));
    for (const el of sources) {
      const src = el.getAttribute('src');
      if (src) {
        state.sources.push({ el, src });
        el.removeAttribute('src');
      }
    }
    video.removeAttribute('autoplay');
    video.setAttribute('preload', 'none');
    video.setAttribute('data-kws-lazy-video', 'deferred');
    tracked.set(video, state);
    io.observe(video);
  };

  const scanNode = (node: Node) => {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (el.tagName === 'VIDEO') {
      deferVideo(el as HTMLVideoElement);
    } else if (el.tagName === 'SOURCE' && el.parentElement?.tagName === 'VIDEO') {
      deferVideo(el.parentElement as HTMLVideoElement);
    } else if (typeof el.querySelectorAll === 'function') {
      el.querySelectorAll<HTMLVideoElement>(`${LAZY_VIDEO_WRAPPER_SELECTOR} video`).forEach(
        deferVideo
      );
    }
  };

  const mo = new win.MutationObserver((records) => {
    if (stopped) return;
    for (const record of records) {
      if (record.type !== 'childList') continue;
      record.addedNodes.forEach(scanNode);
    }
  });
  mo.observe(doc.documentElement, { childList: true, subtree: true });
  scanNode(doc.documentElement);

  const onVisibilityChange = () => {
    if (stopped) return;
    if (doc.hidden) {
      tracked.forEach((state, video) => {
        if (state.activated && !video.paused) video.pause?.();
      });
    } else if (!shouldSkipAutoplay(win)) {
      intersecting.forEach((video) => {
        const state = tracked.get(video);
        if (state?.activated && video.paused) {
          const p = video.play?.();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      });
    }
  };
  doc.addEventListener?.('visibilitychange', onVisibilityChange);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    mo.disconnect();
    io.disconnect();
    doc.removeEventListener?.('visibilitychange', onVisibilityChange);
    tracked.forEach((state, video) => restoreVideo(video, state));
    tracked.clear();
    intersecting.clear();
  };
  win.KWS_LAZY_VIDEO_STOP = stop;
  return stop;
}
