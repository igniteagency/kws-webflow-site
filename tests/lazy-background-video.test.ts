import { describe, expect, it } from 'bun:test';
import {
  installLazyBackgroundVideo,
  isEligibleLazyVideo,
  isLazyVideoEnabled,
  KWS_SITE_ID,
  shouldSkipAutoplay,
  type LazyVideoConfig,
} from '../src/utils/lazy-background-video';

function makeFakeSource(src: string) {
  const attrs = new Map<string, string>([['src', src]]);
  return {
    tagName: 'SOURCE',
    nodeType: 1,
    attrs,
    getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
  };
}

function makeFakeVideo(opts: { wrapperClass: string; sources: string[]; autoplay?: boolean; preload?: string }) {
  const attrs = new Map<string, string>();
  if (opts.autoplay !== false) attrs.set('autoplay', '');
  if (opts.preload !== undefined) attrs.set('preload', opts.preload);
  const sourceEls = opts.sources.map(makeFakeSource);
  let loadCalls = 0;
  let playCalls = 0;
  let pauseCalls = 0;
  let paused = true;
  const video: any = {
    tagName: 'VIDEO',
    nodeType: 1,
    get paused() {
      return paused;
    },
    getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
    hasAttribute: (k: string) => attrs.has(k),
    closest: (sel: string) => {
      const parts = sel.split(',').map((s) => s.trim());
      const hasClass = (cls: string) => opts.wrapperClass.split(/\s+/).includes(cls);
      return parts.some((p) => {
        if (p === '.halftone_video.w-background-video') {
          return hasClass('halftone_video') && hasClass('w-background-video');
        }
        if (p.startsWith('.')) return hasClass(p.slice(1));
        return false;
      })
        ? {}
        : null;
    },
    querySelectorAll: (sel: string) => {
      if (sel === 'source[src]') return sourceEls.filter((s) => s.attrs.has('src'));
      return [];
    },
    load: () => {
      loadCalls += 1;
    },
    play: () => {
      playCalls += 1;
      paused = false;
      return Promise.resolve();
    },
    pause: () => {
      pauseCalls += 1;
      paused = true;
    },
  };
  sourceEls.forEach((s: any) => {
    s.parentElement = video;
  });
  return {
    video,
    attrs,
    sourceEls,
    counts: () => ({ loadCalls, playCalls, pauseCalls, paused }),
  };
}

describe('lazy-background-video', () => {
  it('enforces exact siteId and host allow-list', () => {
    const ok: LazyVideoConfig = { enabled: true, siteId: KWS_SITE_ID };
    expect(isLazyVideoEnabled(ok, KWS_SITE_ID, 'www.kws.nsw.edu.au')).toBe(true);
    expect(isLazyVideoEnabled(ok, KWS_SITE_ID, 'kws.nsw.edu.au')).toBe(true);
    expect(isLazyVideoEnabled(ok, KWS_SITE_ID, 'kinross-wolaroi-school.webflow.io')).toBe(true);
    expect(isLazyVideoEnabled(ok, KWS_SITE_ID, 'evil.example.com')).toBe(false);
    expect(isLazyVideoEnabled({ ...ok, enabled: false }, KWS_SITE_ID, 'www.kws.nsw.edu.au')).toBe(false);
    expect(isLazyVideoEnabled(ok, 'wrong', 'www.kws.nsw.edu.au')).toBe(false);
  });

  it('targets halftone background videos and leaves hero videos native', () => {
    const halftone = makeFakeVideo({
      wrapperClass: 'halftone_video w-background-video w-background-video-atom',
      sources: ['https://cdn.example/a.mp4'],
    });
    const hero = makeFakeVideo({
      wrapperClass: 'hero_bg_graphic w-background-video w-background-video-atom',
      sources: ['https://cdn.example/hero.mp4'],
    });
    expect(isEligibleLazyVideo(halftone.video)).toBe(true);
    expect(isEligibleLazyVideo(hero.video)).toBe(false);
  });

  it('detects prefers-reduced-motion and Save-Data', () => {
    expect(shouldSkipAutoplay({ matchMedia: () => ({ matches: true }), navigator: {} } as any)).toBe(true);
    expect(
      shouldSkipAutoplay({ matchMedia: () => ({ matches: false }), navigator: { connection: { saveData: true } } } as any)
    ).toBe(true);
    expect(
      shouldSkipAutoplay({ matchMedia: () => ({ matches: false }), navigator: { connection: { saveData: false } } } as any)
    ).toBe(false);
  });

  it('defers sources until intersection, pauses offscreen, and restores cleanly on stop', () => {
    const halftone = makeFakeVideo({
      wrapperClass: 'halftone_video w-background-video',
      sources: ['https://cdn.example/halftone.mp4', 'https://cdn.example/halftone.webm'],
    });
    const hero = makeFakeVideo({
      wrapperClass: 'hero_bg_graphic w-background-video',
      sources: ['https://cdn.example/hero.mp4'],
    });

    let ioCb: ((entries: any[]) => void) | null = null;
    let moDisconnected = false;
    let ioDisconnected = false;

    class FakeMO {
      observe() {}
      disconnect() {
        moDisconnected = true;
      }
    }
    class FakeIO {
      constructor(cb: any) {
        ioCb = cb;
      }
      observe() {}
      disconnect() {
        ioDisconnected = true;
      }
    }

    const doc: any = {
      hidden: false,
      documentElement: {
        nodeType: 1,
        tagName: 'HTML',
        dataset: { wfSite: KWS_SITE_ID },
        querySelectorAll: () => [halftone.video, hero.video],
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    const win: any = {
      KWS_LAZY_VIDEO: { enabled: true, siteId: KWS_SITE_ID },
      location: { hostname: 'www.kws.nsw.edu.au' },
      matchMedia: () => ({ matches: false }),
      navigator: {},
      MutationObserver: FakeMO,
      IntersectionObserver: FakeIO,
    };

    const stop = installLazyBackgroundVideo(win, doc);
    expect(typeof stop).toBe('function');

    // Hero stays completely untouched
    expect(hero.sourceEls[0].getAttribute('src')).toBe('https://cdn.example/hero.mp4');
    expect(hero.attrs.get('data-kws-lazy-video')).toBeUndefined();

    // Halftone sources are deferred
    expect(halftone.sourceEls[0].getAttribute('src')).toBeNull();
    expect(halftone.sourceEls[1].getAttribute('src')).toBeNull();
    expect(halftone.attrs.get('preload')).toBe('none');
    expect(halftone.attrs.get('autoplay')).toBeUndefined();
    expect(halftone.attrs.get('data-kws-lazy-video')).toBe('deferred');

    // Entering viewport restores sources and plays
    ioCb!([{ target: halftone.video, isIntersecting: true }]);
    expect(halftone.sourceEls[0].getAttribute('src')).toBe('https://cdn.example/halftone.mp4');
    expect(halftone.attrs.get('data-kws-lazy-video')).toBe('loaded');
    expect(halftone.counts().loadCalls).toBe(1);
    expect(halftone.counts().playCalls).toBe(1);
    expect(halftone.counts().paused).toBe(false);

    // Leaving viewport pauses
    ioCb!([{ target: halftone.video, isIntersecting: false }]);
    expect(halftone.counts().pauseCalls).toBe(1);
    expect(halftone.counts().paused).toBe(true);

    // Stop restores attributes and disconnects observers
    stop!();
    expect(moDisconnected).toBe(true);
    expect(ioDisconnected).toBe(true);
    expect(halftone.attrs.get('data-kws-lazy-video')).toBeUndefined();
    expect(halftone.attrs.get('autoplay')).toBe('');
  });
});
