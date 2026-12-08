import { describe, expect, it } from 'bun:test';
import {
  calculateSourceWidth,
  getAssetId,
  isDeliveryEnabled,
  KWS_SITE_ID,
  resolveDimensions,
  updateImageSizes,
  type DeliveryConfig,
} from '../src/utils/responsive-delivery';
import { KWS_ASSET_DIMENSIONS } from '../src/utils/responsive-delivery-dims';

function makeFakeImg(opts: {
  cls: string;
  src: string;
  srcset?: string;
  sizes?: string;
  loading?: string;
  w?: number;
  h?: number;
  objectFit?: string;
  closestMatch?: string | null;
  parentClasses?: string[];
  parentTags?: string[];
  visible?: boolean;
}) {
  const attrs = new Map<string, string>();
  attrs.set('class', opts.cls);
  attrs.set('src', opts.src);
  if (opts.srcset !== undefined) attrs.set('srcset', opts.srcset);
  if (opts.sizes !== undefined) attrs.set('sizes', opts.sizes);
  if (opts.loading !== undefined) attrs.set('loading', opts.loading);
  const classSet = new Set(opts.cls.split(/\s+/).filter(Boolean));
  const parents = (opts.parentClasses || []).map((c, idx) => ({
    tagName: (opts.parentTags?.[idx] || 'DIV').toUpperCase(),
    getAttribute: (n: string) => (n === 'class' ? c : null),
    parentElement: null as any,
  }));
  for (let i = 0; i < parents.length - 1; i++) {
    parents[i].parentElement = parents[i + 1];
  }
  const img: any = {
    tagName: 'IMG',
    clientWidth: opts.w ?? 300,
    clientHeight: opts.h ?? 300,
    parentElement: parents[0] || null,
    getAttribute: (n: string) => (attrs.has(n) ? attrs.get(n)! : null),
    setAttribute: (n: string, v: string) => attrs.set(n, v),
    removeAttribute: (n: string) => attrs.delete(n),
    matches: (sel: string) =>
      sel.split(',').some((s) => {
        const m = s.trim().match(/^img\.(.+)$/);
        return m ? classSet.has(m[1]) : false;
      }),
    closest: (sel: string) => (opts.closestMatch && sel.includes(opts.closestMatch) ? {} : null),
    getClientRects: () => (opts.visible === false ? [] : [{}]),
    checkVisibility: () => opts.visible !== false,
    getBoundingClientRect: () => ({
      width: opts.w ?? 300,
      height: opts.h ?? 300,
    }),
  };
  const win: any = {
    getComputedStyle: () => ({ objectFit: opts.objectFit || 'cover', display: 'block', visibility: 'visible' }),
  };
  return { img, win, attrs };
}

describe('responsive-delivery', () => {
  it('extracts valid 24-hex Webflow asset IDs', () => {
    expect(
      getAssetId('https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden.webp')
    ).toBe('668d5b170d6d267a2b3b86ff');
    expect(getAssetId('data:image/png;base64,abc')).toBeNull();
    expect(getAssetId('https://example.com/short.jpg')).toBeNull();
  });

  it('computes cover vs contain widths and hover zoom accurately', () => {
    // Landscape 3:2 image inside 310x310 square cover box -> needs 310 * 1.5 = 465px
    expect(calculateSourceWidth(310, 310, 310, 310, 1.5, 1, 'cover')).toBe(465);
    // Tall 432x540 card with 3:2 landscape image and 1.35x hover zoom -> 540*1.35*1.5 = 1094px
    expect(calculateSourceWidth(432, 540, 432, 540, 1.5, 1.35, 'cover')).toBe(1094);
    // Contain logo 77x93 with aspect 1.0 -> min(77, 93) = 77px
    expect(calculateSourceWidth(77, 93, 77, 93, 1.0, 1, 'contain')).toBe(77);
    // Invalid dimensions return null
    expect(calculateSourceWidth(0, 300, 0, 300, 1.5)).toBeNull();
  });

  it('enforces exact siteId and host allow-list (fails closed)', () => {
    const cfg: DeliveryConfig = { enabled: true, siteId: KWS_SITE_ID };
    expect(isDeliveryEnabled(cfg, KWS_SITE_ID, 'www.kws.nsw.edu.au')).toBe(true);
    expect(isDeliveryEnabled(cfg, KWS_SITE_ID, 'kws.nsw.edu.au')).toBe(true);
    expect(isDeliveryEnabled(cfg, KWS_SITE_ID, 'kinross-wolaroi-school.webflow.io')).toBe(true);
    expect(isDeliveryEnabled(cfg, KWS_SITE_ID, 'evil.example.com')).toBe(false);
    expect(isDeliveryEnabled({ ...cfg, enabled: false }, KWS_SITE_ID, 'www.kws.nsw.edu.au')).toBe(false);
    expect(isDeliveryEnabled(cfg, '000000000000000000000000', 'www.kws.nsw.edu.au')).toBe(false);
  });

  it('updates approved card images while keeping heroes, dialogs, SVGs, AVIFs and unknown IDs native', () => {
    const cfg: DeliveryConfig = { enabled: true, siteId: KWS_SITE_ID };
    const srcset =
      'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden-p-500.webp 500w, https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden-p-800.webp 800w, https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden.webp 1920w';
    const src =
      'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden.webp';

    // Approved news card
    const ok = makeFakeImg({ cls: 'news-slider_article-item_image', src, srcset, sizes: '100vw', loading: 'lazy', w: 271, h: 271 });
    expect(updateImageSizes(ok.img, cfg, KWS_ASSET_DIMENSIONS, ok.win)).toBe(true);
    const dims = resolveDimensions(KWS_ASSET_DIMENSIONS['668d5b170d6d267a2b3b86ff'])!;
    const expectedW = Math.ceil(Math.max(271, 271 * (dims.width / dims.height)) - 1e-9);
    expect(ok.attrs.get('sizes')).toBe(`${expectedW}px`);
    expect(ok.attrs.get('data-kws-original-sizes')).toBe('100vw');

    // Approved parallax image NOT inside hero
    const par = makeFakeImg({ cls: 'image-parallax_image', src, srcset, sizes: '100vw', loading: 'lazy', w: 609, h: 838, parentClasses: ['_2-col-info-block_component'] });
    expect(updateImageSizes(par.img, cfg, KWS_ASSET_DIMENSIONS, par.win)).toBe(true);

    // Rejected: inside hero
    const hero = makeFakeImg({ cls: 'image-parallax_image', src, srcset, sizes: '100vw', loading: 'lazy', w: 1440, h: 900, parentClasses: ['section_hero'] });
    expect(updateImageSizes(hero.img, cfg, KWS_ASSET_DIMENSIONS, hero.win)).toBe(false);
    expect(hero.attrs.get('sizes')).toBe('100vw');

    // Rejected: inside dialog
    const dlg = makeFakeImg({ cls: 'news-slider_article-item_image', src, srcset, sizes: '100vw', loading: 'lazy', closestMatch: 'dialog' });
    expect(updateImageSizes(dlg.img, cfg, KWS_ASSET_DIMENSIONS, dlg.win)).toBe(false);

    // Rejected: unknown asset ID
    const unk = makeFakeImg({
      cls: 'news-slider_article-item_image',
      src: 'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/ffffffffffffffffffffffff_new.webp',
      srcset: 'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/ffffffffffffffffffffffff_new-p-500.webp 500w',
      sizes: '100vw',
      loading: 'lazy',
    });
    expect(updateImageSizes(unk.img, cfg, KWS_ASSET_DIMENSIONS, unk.win)).toBe(false);

    // Approved contain logo
    const logoId = '6a71464c1dff583d3252731e';
    const logo = makeFakeImg({
      cls: 'footer-main_affiliations_images_image',
      src: `https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/${logoId}_isnws-logo_2.png`,
      srcset: `https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/${logoId}_isnws-logo_2-p-500.png 500w, https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/${logoId}_isnws-logo_2.png 1079w`,
      sizes: '100vw',
      loading: 'lazy',
      w: 77,
      h: 93,
      objectFit: 'contain',
    });
    expect(updateImageSizes(logo.img, cfg, KWS_ASSET_DIMENSIONS, logo.win)).toBe(true);
    expect(parseInt(logo.attrs.get('sizes')!, 10)).toBeLessThanOrEqual(77);
  });

  it('keeps accurate sizes across GSAP autoAlpha:0 (visibility:hidden) and transient display:none', () => {
    const cfg: DeliveryConfig = { enabled: true, siteId: KWS_SITE_ID };
    const srcset =
      'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden-p-500.webp 500w, https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden.webp 1920w';
    const src =
      'https://cdn.prod.website-files.com/6667ea89d7a7ebd13f0823f6/668d5b170d6d267a2b3b86ff_students-in-garden.webp';

    const card = makeFakeImg({ cls: 'team_card-image', src, srcset, sizes: '100vw', loading: 'lazy', w: 401, h: 401 });
    // Simulate checkVisibility respecting checkVisibilityCSS:true returning false under visibility:hidden
    let cssVisibilityHidden = false;
    let displayNone = false;
    card.img.checkVisibility = (opts?: { checkVisibilityCSS?: boolean }) => {
      if (displayNone) return false;
      if (opts?.checkVisibilityCSS && cssVisibilityHidden) return false;
      return true;
    };
    card.img.getClientRects = () => (displayNone ? [] : [{}]);

    expect(updateImageSizes(card.img, cfg, KWS_ASSET_DIMENSIONS, card.win)).toBe(true);
    const measured = card.attrs.get('sizes');
    expect(measured).not.toBe('100vw');

    // GSAP autoAlpha:0 sets visibility:hidden while preserving layout box
    cssVisibilityHidden = true;
    expect(updateImageSizes(card.img, cfg, KWS_ASSET_DIMENSIONS, card.win)).toBe(true);
    expect(card.attrs.get('sizes')).toBe(measured);

    // Transient display:none does not revert an already-measured image back to 100vw
    displayNone = true;
    expect(updateImageSizes(card.img, cfg, KWS_ASSET_DIMENSIONS, card.win)).toBe(false);
    expect(card.attrs.get('sizes')).toBe(measured);
  });
});
